/**
 * Review finding F2.5 (2026-12-08). The hourly cap on text codes counted rows
 * that were deleted on use, on expiry and at the attempt cap, so burning five
 * guesses bought a fresh code; nothing limited guesses across codes; codes
 * were 4 digits; an unreadable counter read as "under the cap". These cases
 * run the real library and the real send and verify routes against a fake
 * service client and a stub carrier.
 * Run: node --experimental-vm-modules --test __tests__/sms-code-limits-survive-code-replacement.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { SMS_SEND_LIMITS } from '../src/lib/smsSendGuard.mjs';
import { loadSmsStack, loadModule, response, fakeSupabase, strictLimiter } from './helpers/api-route-vm.mjs';

const USER = '11111111-1111-4111-8111-111111111111';
const PHONE = '+13125551234';
const freshDb = (extra = {}) => fakeSupabase({ rpc: { check_rate_limit_strict: strictLimiter() }, tables: { sms_otp_codes: [] }, ...extra });
const wrong = code => (code[0] === '1' ? '2' : '1') + code.slice(1);

test('legitimate: request a code, mistype once, then succeed', async () => {
    const { sms, lastCodeTo } = await loadSmsStack();
    const db = freshDb();
    const sent = await sms.sendMfaCode(db, PHONE, { userId: USER });
    assert.equal(sent.ok, true);
    const code = lastCodeTo(PHONE);
    assert.equal((await sms.checkSmsCode(db, PHONE, wrong(code), sent.challengeId, { userId: USER })).ok, false);
    assert.equal((await sms.checkSmsCode(db, PHONE, code, sent.challengeId, { userId: USER })).ok, true);
});

test('a new second-factor code is 6 digits and the routes are told so', async () => {
    const { sms, lastCodeTo } = await loadSmsStack();
    const sent = await sms.sendMfaCode(freshDb(), PHONE, { userId: USER });
    assert.match(lastCodeTo(PHONE), /^\d{6}$/);
    assert.equal(sent.codeLength, 6);
});

// 2026-12-11: the hourly cap per number is SMS_SEND_LIMITS.phoneHour (3),
// set by the platform send guard (src/lib/smsSendGuard.mjs).
const CAP = SMS_SEND_LIMITS.phoneHour;

test('restricted: the code over the hourly cap is refused even after earlier codes were used up or deleted', async () => {
    const { sms, texts } = await loadSmsStack();
    const db = freshDb();
    for (let i = 0; i < CAP; i += 1) {
        assert.equal((await sms.sendMfaCode(db, PHONE, { userId: USER })).ok, true, `send ${i + 1}`);
        db.tables.sms_otp_codes = []; // consumed, exhausted or expired: the row is gone
    }
    const sixth = await sms.sendMfaCode(db, PHONE, { userId: USER });
    assert.equal(sixth.ok, false);
    assert.equal(sixth.status, 429);
    assert.equal(texts.length, CAP, 'no text over the cap is sent');
});

test('restricted: ten wrong checks lock the account across codes, even for the right code', async () => {
    const { sms, lastCodeTo } = await loadSmsStack();
    const db = freshDb();
    for (let round = 0; round < 2; round += 1) {
        const sent = await sms.sendMfaCode(db, PHONE, { userId: USER });
        const code = lastCodeTo(PHONE);
        for (let i = 0; i < 5; i += 1) {
            assert.equal((await sms.checkSmsCode(db, PHONE, wrong(code), sent.challengeId, { userId: USER })).ok, false);
        }
    }
    const sent = await sms.sendMfaCode(db, PHONE, { userId: USER });
    const locked = await sms.checkSmsCode(db, PHONE, lastCodeTo(PHONE), sent.challengeId, { userId: USER });
    assert.equal(locked.ok, false);
    assert.equal(locked.status, 429);
});

test('restricted: an exhausted code is left to expire, not deleted', async () => {
    const { sms, lastCodeTo } = await loadSmsStack();
    const db = freshDb();
    const sent = await sms.sendMfaCode(db, PHONE, { userId: USER });
    const code = lastCodeTo(PHONE);
    for (let i = 0; i < 6; i += 1) await sms.checkSmsCode(db, PHONE, wrong(code), sent.challengeId, { userId: USER });
    assert.equal(db.tables.sms_otp_codes.length, 1);
    const after = await sms.checkSmsCode(db, PHONE, code, sent.challengeId, { userId: USER });
    assert.equal(after.ok, false, 'the right code no longer works on an exhausted row');
});

test('fail closed: a counter that cannot be read refuses the send and the check', async () => {
    const { sms, texts } = await loadSmsStack();
    const down = fakeSupabase({ rpc: { check_rate_limit_strict: async () => ({ data: null, error: { message: 'timeout' } }) }, tables: { sms_otp_codes: [] } });
    const sent = await sms.sendMfaCode(down, PHONE, { userId: USER });
    assert.equal(sent.ok, false);
    assert.equal(sent.status, 503);
    assert.equal(texts.length, 0);
    down.tables.sms_otp_codes.push({ id: 'row-1', phone: `mfa:${PHONE}`, code: '123456', attempts: 0, expires_at: new Date(Date.now() + 60000).toISOString(), created_at: new Date().toISOString() });
    const checked = await sms.checkSmsCode(down, PHONE, '123456', null, { userId: USER });
    assert.equal(checked.ok, false);
    assert.equal(checked.status, 503);
});

// verify-otp again, on the same fake Twilio after a test has changed how it answers.
async function phoneRoutesVerify(db, stack) {
    return (await phoneRoutes(db, stack)).verify;
}
async function phoneRoutes(db, stack = null) {
    stack ||= await loadSmsStack();
    const common = {
        ...stack.shared,
        supabaseServerClient: { createClient: () => db },
        apiRateLimit: { applyRateLimit: () => true, LIMITS: {}, durableCallerKey: () => 'a:unit-caller' },
        apiErrorHandler: { reportApiError() {} },
        mfaSmsCode: stack.mfaSmsCode,
        mfaGate: stack.mfaGate,
        adminMfaProof: stack.shared.adminMfaProof,
        antiAbuse: { isDisposableEmail: () => false },
        welcomePackage: { welcomePackageAlreadyPaid: async () => ({ paid: true, reason: 'test' }) },
        promoSignupToken: { isValidDeviceUuid: () => false, verifyPromoSignupToken: () => ({ valid: false }) },
        sendEmailVerification: { sendEmailVerification: async () => ({ ok: true }) },
        vipSignupPromo: { requestVipSignupChips: async () => ({ status: 'not_eligible' }) },
    };
    const send = await loadModule('pages/api/sms/send-otp.js', common, stack.context);
    const verify = await loadModule('pages/api/sms/verify-otp.js', common, stack.context);
    const post = async (route, body, headers = {}) => {
        const res = response();
        await route.namespace.default({ method: 'POST', headers: { authorization: 'Bearer local-test-token-0000000000', ...headers }, body, socket: {} }, res);
        return res;
    };
    return { ...stack, send: body => post(send, body), verify: (body, headers) => post(verify, body, headers) };
}

const phoneDb = () => freshDb({
    authUsers: { [USER]: { id: USER, email: 'player@example.invalid', user_metadata: {} } },
    tables: { sms_otp_codes: [], profiles: [{ id: USER, phone: null, phone_verified: false, created_at: '2026-12-01T00:00:00Z' }], user_mfa_factors: [] },
});

test('restricted: the phone verification route refuses a code over the cap to one number after rows were deleted', async () => {
    const db = phoneDb();
    const { send, texts } = await phoneRoutes(db);
    for (let i = 0; i < CAP; i += 1) {
        assert.equal((await send({ phone: PHONE })).statusCode, 200, `send ${i + 1}`);
        db.tables.sms_otp_codes = [];
    }
    assert.equal((await send({ phone: PHONE })).statusCode, 429);
    assert.equal(texts.length, CAP);
});

test('legitimate and restricted: a first verification succeeds; ten wrong checks lock the account', async () => {
    const good = phoneDb();
    const first = await phoneRoutes(good);
    await first.send({ phone: PHONE });
    const ok = await first.verify({ phone: PHONE, code: first.lastCodeTo(PHONE) });
    assert.equal(ok.statusCode, 200);
    assert.equal(good.tables.profiles[0].phone_verified, true);

    const db = phoneDb();
    const { send, verify, lastCodeTo } = await phoneRoutes(db);
    for (let round = 0; round < 2; round += 1) {
        await send({ phone: PHONE });
        for (let i = 0; i < 5; i += 1) assert.equal((await verify({ phone: PHONE, code: wrong(lastCodeTo(PHONE)) })).statusCode, 400);
    }
    await send({ phone: PHONE });
    const locked = await verify({ phone: PHONE, code: lastCodeTo(PHONE) });
    assert.equal(locked.statusCode, 429);
    assert.equal(db.tables.profiles[0].phone_verified, false);
});

test('a Twilio outage is said to be one, and costs the player no attempt', async () => {
    const db = phoneDb();
    const routes = await phoneRoutes(db);
    await routes.send({ phone: PHONE });
    const real = routes.shared.phoneVerification.checkTwilioVerification;
    const fail = (code, status) => { routes.shared.phoneVerification.checkTwilioVerification = async () => { throw Object.assign(new Error('down'), { code, status }); }; };
    fail('network', 503);
    const down = await phoneRoutesVerify(db, routes);
    const res = await down({ phone: PHONE, code: '1234' });
    assert.equal(res.statusCode, 503);
    assert.equal(res.body.invalid, undefined);
    assert.equal(db.tables.sms_otp_codes[0].attempts, 0, 'the attempt is given back');
    fail('invalid', 400);
    const refused = await (await phoneRoutesVerify(db, routes))({ phone: PHONE, code: '1234' });
    assert.equal(refused.statusCode, 400);
    assert.equal(db.tables.sms_otp_codes[0].attempts, 1, 'a refused code still counts');
    routes.shared.phoneVerification.checkTwilioVerification = real;
});

test('two spellings of one phone are one phone, end to end', async () => {
    const db = phoneDb();
    const { send, verify, texts, lastCodeTo } = await phoneRoutes(db);
    const sent = await send({ phone: '+44 (0)7911 123456', countryCode: '+1' });
    assert.equal(sent.statusCode, 200);
    assert.equal(sent.body.phone, '+447911123456');
    assert.equal(texts.at(-1).to, '+447911123456');
    const ok = await verify({ phone: '07911 123456', countryCode: '+44', code: lastCodeTo('+447911123456') });
    assert.equal(ok.statusCode, 200);
    assert.equal(db.tables.profiles[0].phone, '+447911123456');
});
