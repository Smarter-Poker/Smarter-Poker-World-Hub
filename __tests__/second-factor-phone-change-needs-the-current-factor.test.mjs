/**
 * Review findings F2.3 and F2.13 (2026-12-08). The text-message second factor
 * followed profiles.phone, and /api/sms/verify-otp let a password-only session
 * point that column at any handset it could read a code on. These cases run
 * the real verify-otp, MFA verify and MFA disable handlers, the real SMS code
 * library and the real MFA cookie gate against a fake service client.
 * Run: node --experimental-vm-modules --test __tests__/second-factor-phone-change-needs-the-current-factor.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSmsStack, loadModule, response, fakeSupabase, strictLimiter } from './helpers/api-route-vm.mjs';

const USER = '11111111-1111-4111-8111-111111111111';
const EMAIL = 'player@example.invalid';
const OLD = '+13125550001';
const NEW = '+13125550002';

function world({ reward = {}, phone = OLD, verified = true, factor = { enabled: true, secret: `sms:${OLD}` }, failures = {} } = {}) {
    return fakeSupabase({
        failures,
        rpc: {
            ...reward,
            check_rate_limit_strict: strictLimiter(),
            fn_consume_mfa_backup_code: async () => ({ data: [{ consumed: false }], error: null }),
        },
        authUsers: { [USER]: { id: USER, email: EMAIL, user_metadata: {} } },
        tables: {
            sms_otp_codes: [],
            profiles: [{ id: USER, phone, phone_verified: verified, created_at: '2026-12-01T00:00:00Z' }],
            user_mfa_factors: factor ? [{ id: 'factor-1', user_id: USER, backup_codes: [], ...factor }] : [],
        },
    });
}

async function routes(db, paid = true) {
    const stack = await loadSmsStack();
    const common = {
        ...stack.shared,
        supabaseServerClient: { createClient: () => db },
        serverAuth: { getServerUserWithFallback: async () => ({ user: { id: USER, email: EMAIL }, error: null }) },
        apiRateLimit: { applyRateLimit: () => true, LIMITS: {}, durableCallerKey: () => 'a:unit-caller' },
        apiErrorHandler: { reportApiError() {} },
        mfaSmsCode: stack.mfaSmsCode,
        mfaGate: stack.mfaGate,
        adminMfaProof: stack.shared.adminMfaProof,
        antiAbuse: { isDisposableEmail: () => false },
        welcomePackage: { welcomePackageAlreadyPaid: async () => ({ paid, reason: 'test' }) },
        promoSignupToken: { isValidDeviceUuid: () => false, verifyPromoSignupToken: () => ({ valid: false }) },
        sendEmailVerification: { sendEmailVerification: async () => ({ ok: true }) },
        vipSignupPromo: { requestVipSignupChips: async () => ({ status: 'not_eligible' }) },
    };
    const loaded = {};
    for (const [name, path] of Object.entries({
        verifyOtp: 'pages/api/sms/verify-otp.js',
        mfaVerify: 'pages/api/auth/mfa/verify.js',
        mfaDisable: 'pages/api/auth/mfa/disable.js',
    })) {
        const route = await loadModule(path, common, stack.context);
        loaded[name] = async (body, headers = {}) => {
            const res = response();
            await route.namespace.default({ method: 'POST', headers: { authorization: 'Bearer local-test-token-0000000000', ...headers }, body, socket: {} }, res);
            return res;
        };
    }
    /** A code the NEW handset really received, as /api/sms/send-otp would store it. */
    const codeForNewPhone = () => {
        db.tables.sms_otp_codes.push({ id: 'new-phone-row', phone: NEW, user_id: USER, code: '4321', attempts: 0, expires_at: new Date(Date.now() + 600000).toISOString(), created_at: new Date().toISOString() });
        return '4321';
    };
    return { ...stack, ...loaded, codeForNewPhone };
}

const profile = db => db.tables.profiles[0];
const factor = db => db.tables.user_mfa_factors[0];

test('legitimate: a first phone verification needs no extra proof', async () => {
    const db = world({ phone: null, verified: false, factor: null });
    const r = await routes(db);
    const res = await r.verifyOtp({ phone: NEW, code: r.codeForNewPhone() });
    assert.equal(res.statusCode, 200);
    assert.equal(profile(db).phone, NEW);
    assert.equal(profile(db).phone_verified, true);
    assert.equal(r.emails.length, 0, 'a first verification is not a change, so no change notice');
});

test('restricted: with two-factor on, a session alone cannot move the number, and codes still go to the old one', async () => {
    const db = world();
    const r = await routes(db);
    const res = await r.verifyOtp({ phone: NEW, code: r.codeForNewPhone() });
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.code, 'CURRENT_FACTOR_REQUIRED');
    assert.equal(profile(db).phone, OLD);
    assert.equal(factor(db).secret, `sms:${OLD}`);

    // Even if profiles.phone is changed some other way, the factor keeps its number.
    profile(db).phone = NEW;
    const resolved = await r.sms.resolveFactorPhone(db, USER);
    assert.equal(resolved.phone, OLD);
    await r.sms.sendMfaCode(db, resolved.phone, { userId: USER });
    assert.equal(r.texts.at(-1).to, OLD);
});

test('restricted: a wrong current code does not move the number', async () => {
    const db = world();
    const r = await routes(db);
    await r.sms.sendMfaCode(db, OLD, { userId: USER });
    const real = r.lastCodeTo(OLD);
    const res = await r.verifyOtp({ phone: NEW, code: r.codeForNewPhone(), currentCode: (real[0] === '1' ? '2' : '1') + real.slice(1) });
    assert.equal(res.statusCode, 400);
    assert.equal(profile(db).phone, OLD);
});

test('legitimate: a code texted to the old number moves the factor, and the old number and email are told', async () => {
    const db = world();
    const r = await routes(db);
    await r.sms.sendMfaCode(db, OLD, { userId: USER });
    const res = await r.verifyOtp({ phone: NEW, code: r.codeForNewPhone(), currentCode: r.lastCodeTo(OLD) });
    assert.equal(res.statusCode, 200);
    assert.equal(profile(db).phone, NEW);
    assert.equal(factor(db).secret, `sms:${NEW}`);
    assert.equal((await r.sms.resolveFactorPhone(db, USER)).phone, NEW);
    // F2.12 (2026-12-10): the factor moved handsets, so every proof minted
    // against the old one is void.
    assert.equal(factor(db).proof_epoch, 1);
    assert.equal(r.emails.length, 1);
    assert.equal(r.emails[0].to, EMAIL);
    assert.equal(r.texts.at(-1).to, OLD);
    assert.match(r.texts.at(-1).body, /phone number on your Smarter\.Poker account was changed/);
});

test('legitimate: a fresh second-factor session moves the number; a stale one does not', async () => {
    const fresh = world();
    const a = await routes(fresh);
    const ok = await a.verifyOtp({ phone: NEW, code: a.codeForNewPhone() }, { cookie: a.signCookie('mfa_session', USER) });
    assert.equal(ok.statusCode, 200);
    assert.equal(factor(fresh).secret, `sms:${NEW}`);

    const stale = world();
    const b = await routes(stale);
    const old = await b.verifyOtp({ phone: NEW, code: b.codeForNewPhone() }, { cookie: b.signCookie('mfa_session', USER, Date.now() - 6 * 60 * 1000) });
    assert.equal(old.statusCode, 403);
    assert.equal(profile(stale).phone, OLD);
});

test('restricted then legitimate: a verified number without two-factor changes only with a code sent to it', async () => {
    const db = world({ factor: null });
    const r = await routes(db);
    const refused = await r.verifyOtp({ phone: NEW, code: r.codeForNewPhone() });
    assert.equal(refused.statusCode, 403);
    assert.equal(refused.body.code, 'CURRENT_PHONE_CODE_REQUIRED');
    assert.equal(profile(db).phone, OLD);
    assert.equal(db.tables.sms_otp_codes.find(row => row.id === 'new-phone-row').attempts, 0, 'the new number code was not used up');

    db.tables.sms_otp_codes.push({ id: 'old-phone-row', phone: OLD, user_id: USER, code: '8765', attempts: 0, expires_at: new Date(Date.now() + 600000).toISOString(), created_at: new Date().toISOString() });
    const moved = await r.verifyOtp({ phone: NEW, code: '4321', currentCode: '8765' });
    assert.equal(moved.statusCode, 200);
    assert.equal(profile(db).phone, NEW);
    assert.equal(r.emails.length, 1);
});

test('fail closed: an unreadable factor record refuses the change', async () => {
    const db = world({ failures: { 'user_mfa_factors:select': 'timeout' } });
    const r = await routes(db);
    const res = await r.verifyOtp({ phone: NEW, code: r.codeForNewPhone() });
    assert.equal(res.statusCode, 503);
    assert.equal(profile(db).phone, OLD);
});

test('enrolment binds the factor to the number that proved itself', async () => {
    const db = world({ factor: { enabled: false, secret: 'sms' } });
    const r = await routes(db);
    const sent = await r.sms.sendMfaCode(db, OLD, { userId: USER });
    const res = await r.mfaVerify({ code: r.lastCodeTo(OLD), challengeId: sent.challengeId });
    assert.equal(res.statusCode, 200);
    assert.equal(factor(db).enabled, true);
    assert.equal(factor(db).secret, `sms:${OLD}`);
    assert.equal(factor(db).proof_epoch, 1, 'enrolment voids proofs minted before (F2.12)');
});

test('turning two-factor off still needs a current code and tells the account holder', async () => {
    const db = world();
    const r = await routes(db);
    assert.equal((await r.mfaDisable({})).statusCode, 400);
    assert.equal(factor(db).enabled, true);
    const sent = await r.sms.sendMfaCode(db, OLD, { userId: USER });
    const res = await r.mfaDisable({ code: r.lastCodeTo(OLD), challengeId: sent.challengeId });
    assert.equal(res.statusCode, 200);
    assert.equal(factor(db).enabled, false);
    assert.equal(r.emails.length, 1);
    assert.match(r.texts.at(-1).body, /Two-factor sign-in was turned off/);
});


test('the verified phone gate is server-bound and fail-closed, and never replaces MFA or the Mint', async () => {
    for (const [binding, expected] of [
        [{ data: false }, 'already_claimed'],
        [{ data: null, error: {code:'timeout'} }, 'mint_refused'],
        [{ data: true }, 'granted'],
    ]) {
        const db = world({ phone: null, verified: false, factor: null, reward: {
            fn_prepare_phone_diamond_receipt: async () => binding,
            fn_ca_mint: async () => ({ data: { ok: true } }),
        }});
        const r = await routes(db, false);
        const res = await r.verifyOtp({ phone: NEW, code: r.codeForNewPhone() });
        assert.equal(res.statusCode, 200);
        assert.equal(res.body.packageStatus, expected);
        assert.equal(res.body.welcomeDiamonds, expected === 'granted' ? 500 : 0);
        const gate = db.calls.rpc.filter(call => call.name === 'fn_prepare_phone_diamond_receipt');
        assert.equal(gate.length, 1);
        assert.equal(gate[0].args.p_user_id, USER);
        assert.equal(Object.keys(gate[0].args).length, 1);
        assert.equal(db.calls.rpc.filter(call => call.name === 'fn_ca_mint').length, expected === 'granted' ? 1 : 0);
        assert.equal(profile(db).phone_verified, true);
    }
});
