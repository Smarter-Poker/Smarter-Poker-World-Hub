/**
 * A texted code belongs to the account that asked for it (2026-12-09).
 * Club Arena migration 20261208170409 (installed) added
 * sms_otp_codes.user_id. Before this change every reader matched a code on
 * the phone number alone, so the newest code for a number was whoever asked
 * last: a second account requesting a code for the same number displaced the
 * first account's code, and a code one account requested could be redeemed
 * (and its attempts spent) by another. Now /api/sms/send-otp and
 * sendMfaCode write user_id, and /api/sms/verify-otp and checkSmsCode match
 * on number AND account. These cases run the real routes and library against
 * a fake service client and a stub carrier (helpers/api-route-vm.mjs).
 * Run: node --experimental-vm-modules --test __tests__/sms-codes-belong-to-the-account-that-asked.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSmsStack, loadModule, response, fakeSupabase, strictLimiter } from './helpers/api-route-vm.mjs';

const ALICE = '11111111-1111-4111-8111-111111111111';
const BOB = '22222222-2222-4222-8222-222222222222';
const PHONE = '+13125551234';

function sharedTables() {
    return {
        sms_otp_codes: [],
        profiles: [
            { id: ALICE, phone: null, phone_verified: false, created_at: '2026-12-01T00:00:00Z' },
            { id: BOB, phone: null, phone_verified: false, created_at: '2026-12-01T00:00:00Z' },
        ],
        user_mfa_factors: [],
    };
}

/** One account's view: the same tables, signed in as `userId`. */
const dbAs = (tables, userId, limiter) => fakeSupabase({
    tables,
    rpc: { check_rate_limit_strict: limiter },
    authUsers: { [userId]: { id: userId, email: `${userId.slice(0, 4)}@example.invalid`, user_metadata: {} } },
});

async function phoneRoutes(claim = async () => ({ status: 'not_eligible' })) {
    const stack = await loadSmsStack();
    const tables = sharedTables();
    const limiter = strictLimiter();
    const dbs = { [ALICE]: dbAs(tables, ALICE, limiter), [BOB]: dbAs(tables, BOB, limiter) };
    let current = ALICE;
    const common = {
        ...stack.shared,
        supabaseServerClient: { createClient: () => new Proxy({}, { get: (_t, prop) => dbs[current][prop] }) },
        apiRateLimit: { applyRateLimit: () => true, LIMITS: {}, durableCallerKey: () => 'a:unit-caller' },
        apiErrorHandler: { reportApiError() {} },
        mfaSmsCode: stack.mfaSmsCode,
        mfaGate: stack.mfaGate,
        adminMfaProof: stack.shared.adminMfaProof,
        antiAbuse: { isDisposableEmail: () => false },
        welcomePackage: { welcomePackageAlreadyPaid: async () => ({ paid: true, reason: 'test' }) },
        promoSignupToken: { isValidDeviceUuid: () => false, verifyPromoSignupToken: () => ({ valid: false }) },
        sendEmailVerification: { sendEmailVerification: async () => ({ ok: true }) },
        vipSignupPromo: { requestVipSignupChips: () => claim(tables) },
    };
    const send = await loadModule('pages/api/sms/send-otp.js', common, stack.context);
    const verify = await loadModule('pages/api/sms/verify-otp.js', common, stack.context);
    const post = async (route, as, body) => {
        current = as;
        const res = response();
        await route.namespace.default({ method: 'POST', headers: { authorization: 'Bearer local-test-token-0000000000' }, body, socket: {} }, res);
        return res;
    };
    return {
        ...stack, tables,
        send: (as, body) => post(send, as, body),
        verify: (as, body) => post(verify, as, body),
    };
}

test('legitimate: an account requests a code and verifies it; the row records the account', async () => {
    const r = await phoneRoutes();
    assert.equal((await r.send(ALICE, { phone: PHONE })).statusCode, 200);
    assert.equal(r.tables.sms_otp_codes.length, 1);
    assert.equal(r.tables.sms_otp_codes[0].user_id, ALICE, 'send-otp writes the requesting account');
    const ok = await r.verify(ALICE, { phone: PHONE, code: r.lastCodeTo(PHONE) });
    assert.equal(ok.statusCode, 200, JSON.stringify(ok.body));
    assert.equal(r.tables.profiles.find((p) => p.id === ALICE).phone_verified, true);
});

test('restricted: another account cannot redeem a code someone else requested, nor spend its attempts', async () => {
    const r = await phoneRoutes();
    await r.send(ALICE, { phone: PHONE });
    const aliceCode = r.lastCodeTo(PHONE);
    const stolen = await r.verify(BOB, { phone: PHONE, code: aliceCode });
    assert.notEqual(stolen.statusCode, 200, JSON.stringify(stolen.body));
    assert.notEqual(r.tables.profiles.find((p) => p.id === BOB).phone_verified, true, 'Bob is not verified with Alice\'s code');
    assert.equal(r.tables.sms_otp_codes.find((row) => row.user_id === ALICE).attempts, 0, 'Alice\'s code was not touched');
    const ok = await r.verify(ALICE, { phone: PHONE, code: aliceCode });
    assert.equal(ok.statusCode, 200, 'Alice still verifies with her own code');
});

test('restricted: a later request by another account for the same number does not displace the first code', async () => {
    const r = await phoneRoutes();
    await r.send(ALICE, { phone: PHONE });
    const aliceCode = r.lastCodeTo(PHONE);
    await new Promise((resolve) => setTimeout(resolve, 5));
    await r.send(BOB, { phone: PHONE });
    const ok = await r.verify(ALICE, { phone: PHONE, code: aliceCode });
    assert.equal(ok.statusCode, 200, JSON.stringify(ok.body));
});

test('restricted: a code row with no account (written before this change) is never matched', async () => {
    const r = await phoneRoutes();
    r.tables.sms_otp_codes.push({ id: 'legacy', phone: PHONE, code: '123456', attempts: 0, expires_at: new Date(Date.now() + 600000).toISOString(), created_at: new Date().toISOString() });
    const res = await r.verify(ALICE, { phone: PHONE, code: '123456' });
    assert.notEqual(res.statusCode, 200);
});

test('second factor: sendMfaCode records the account, checkSmsCode matches it and refuses any other account', async () => {
    const { sms, lastCodeTo } = await loadSmsStack();
    const db = fakeSupabase({ rpc: { check_rate_limit_strict: strictLimiter() }, tables: { sms_otp_codes: [] } });
    const sent = await sms.sendMfaCode(db, PHONE, { userId: ALICE });
    assert.equal(sent.ok, true);
    assert.equal(db.tables.sms_otp_codes[0].user_id, ALICE);
    const code = lastCodeTo(PHONE);
    const bob = await sms.checkSmsCode(db, PHONE, code, sent.challengeId, { userId: BOB });
    assert.equal(bob.ok, false, 'another account cannot use it');
    assert.equal(db.tables.sms_otp_codes[0].attempts, 0, 'and spends none of its attempts');
    const nobody = await sms.checkSmsCode(db, PHONE, code, sent.challengeId);
    assert.equal(nobody.ok, false, 'no account is not a pass');
    assert.equal((await sms.checkSmsCode(db, PHONE, code, sent.challengeId, { userId: ALICE })).ok, true);
});

test('verification counts a newly posted signup credit once, including when VIP was paid first', async () => {
    const award = { user_id: ALICE, op_id: 'free', amount: 25, status: 'awarded', club_id: 'kings' };
    const leg = { id: 'l1', to_entity_id: ALICE, correlation_id: 'free', status: 'posted', to_type: 'player_wallet', club_id: 'kings', category: 'promo_send', amount: 25 };
    for (const [name, history, posted, claim, expected] of [
        ['phone trigger after paid VIP', [], [leg], { status: 'already_granted', amount: 0 }, 25],
        ['same free claim', [], [leg], { status: 'granted', amount: 25, operation: 'free' }, 25],
        ['separate paid and free claims', [], [leg, { ...leg, id: 'l2', correlation_id: 'paid' }], { status: 'granted', amount: 25, operation: 'paid', clubId: 'kings' }, 50],
        ['missing paid posting', [], [leg], { status: 'granted', amount: 25, operation: 'paid', clubId: 'kings' }, 25],
        ['previous award', [award], [leg], { status: 'already_granted' }, 0],
        ['no ledger posting', [], [], { status: 'already_granted' }, 0],
        ['wrong player', [], [{ ...leg, to_entity_id: BOB }], { status: 'already_granted' }, 0],
        ['unrelated operation', [], [{ ...leg, correlation_id: 'paid' }], { status: 'already_granted' }, 0],
        ['reversed', [], [{ ...leg, status: 'reversal' }], { status: 'already_granted' }, 0],
        ['ambiguous', [], [leg, leg], { status: 'already_granted' }, 0],
    ]) {
        const r = await phoneRoutes((tables) => {
            tables.sp_signup_welcome_back_awards = [award];
            tables.chip_ledger = posted;
            return claim;
        });
        r.tables.sp_signup_welcome_back_awards = history;
        await r.send(ALICE, { phone: PHONE });
        const result = await r.verify(ALICE, { phone: PHONE, code: r.lastCodeTo(PHONE) });
        assert.equal(result.statusCode, 200, name);
        assert.equal(result.body.promoChipsGranted, expected, name);
        if (expected) assert.equal(result.body.promoChipsStatus, 'granted', name);
    }
});

test('ownership changing after a code is sent still refuses the final verification', async () => {
    const r = await phoneRoutes();
    await r.send(ALICE, { phone: PHONE });
    Object.assign(r.tables.profiles.find(p => p.id === BOB), { phone: PHONE, phone_verified: true });
    const result = await r.verify(ALICE, { phone: PHONE, code: r.lastCodeTo(PHONE) });
    assert.equal(result.statusCode, 409);
    assert.equal(result.body.reason, 'phone_taken');
    assert.equal(r.tables.profiles.find(p => p.id === ALICE).phone_verified, false);
});
