/**
 * LAW: asking for a code twice never spends the first one (2026-12-18).
 * On 2026-12-17 two players tapped twice within eight seconds. The provider refused
 * the second request, the route logged a failed send, and its clean-up deleted
 * every pending marker for that number, including the one for the code the
 * player had just received: typing it was then refused.
 * Run: node --experimental-vm-modules --test __tests__/a-repeat-tap-never-kills-the-code-already-sent.law.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSmsStack, loadModule, response, fakeSupabase, strictLimiter } from './helpers/api-route-vm.mjs';
import { OTP_RESEND_SECONDS } from '../src/lib/phoneVerification.mjs';

const ALICE = '11111111-1111-4111-8111-111111111111';
const PHONE = '+13125551234';

async function route({ refuse = () => null, failures = {} } = {}) {
    const stack = await loadSmsStack();
    const tables = { sms_otp_codes: [], sms_otp_send_log: [], profiles: [], user_mfa_factors: [] };
    const limiter = strictLimiter();
    const db = fakeSupabase({
        tables, failures, rpc: { check_rate_limit_strict: limiter },
        authUsers: { [ALICE]: { id: ALICE, email: 'a@example.invalid', user_metadata: {} } },
    });
    let provider = 0;
    const real = stack.shared.phoneVerification;
    const phoneVerification = {
        ...real,
        twilioCredentials: () => ({ ...real.twilioCredentials(), verifyWhatsAppEnabled: true }),
        sendTwilioVerification: async (args) => {
            const code = refuse(++provider, tables);
            if (code) throw Object.assign(new Error(code), { code });
            return real.sendTwilioVerification(args);
        },
    };
    const mod = await loadModule('pages/api/sms/send-otp.js', {
        ...stack.shared, phoneVerification,
        supabaseServerClient: { createClient: () => db },
        apiRateLimit: { applyRateLimit: () => true, LIMITS: {}, durableCallerKey: () => 'a:unit' },
        apiErrorHandler: { reportApiError() {} },
    }, stack.context);
    return {
        tables, limiter, provider: () => provider,
        send: async (body = {}) => {
            const res = response();
            await mod.namespace.default({ method: 'POST', headers: { authorization: 'Bearer local-test-token-0000000000' }, body: { phone: PHONE, ...body }, socket: {} }, res);
            return res;
        },
        outcomes: () => (tables.sms_otp_send_log || []).map((r) => r.outcome),
    };
}

test('a repeat inside the resend interval asks nobody, spends no allowance and keeps the code', async () => {
    const r = await route();
    assert.equal((await r.send()).statusCode, 200);
    const spent = JSON.stringify([...r.limiter.counts]);
    const again = await r.send({ channel: 'call' });
    assert.equal(again.statusCode, 200);
    assert.equal(again.body.alreadySent, true);
    assert.ok(again.body.retryAfter > 0 && again.body.retryAfter <= OTP_RESEND_SECONDS + 1);
    assert.equal(r.provider(), 1, 'the provider was not asked again');
    assert.equal(JSON.stringify([...r.limiter.counts]), spent, 'no allowance was spent');
    assert.equal(r.tables.sms_otp_codes.length, 1, 'the first code is still redeemable');
    assert.deepEqual(r.outcomes(), ['sent']);
});

test('two taps that race: the refused one removes only its own marker and is not a failed send', async () => {
    const r = await route({
        // The first tap's marker lands while the second is with the provider.
        refuse: (_n, tables) => {
            tables.sms_otp_codes.push({ id: 'first', phone: PHONE, code: '__TWILIO_VERIFY__', user_id: ALICE, attempts: 0, created_at: new Date().toISOString(), expires_at: new Date(Date.now() + 600000).toISOString() });
            return 'too_many_requests';
        },
    });
    const res = await r.send();
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    assert.equal(res.body.alreadySent, true);
    assert.deepEqual(r.tables.sms_otp_codes.map((row) => row.id), ['first']);
    assert.deepEqual(r.outcomes(), ['rate_limited']);
});

test('a real delivery failure is still a failure, and the next tap tries again', async () => {
    const r = await route({ refuse: (n) => (n === 1 ? 'channel_unavailable' : null) });
    assert.notEqual((await r.send()).statusCode, 200);
    assert.equal(r.tables.sms_otp_codes.length, 0);
    assert.deepEqual(r.outcomes(), ['failed']);
    const retry = await r.send();
    assert.equal(retry.statusCode, 200);
    assert.notEqual(retry.body.alreadySent, true);
    assert.equal(r.provider(), 2);
});

test('after the interval a new code is really requested', async () => {
    const r = await route();
    await r.send();
    r.tables.sms_otp_codes[0].created_at = new Date(Date.now() - (OTP_RESEND_SECONDS + 1) * 1000).toISOString();
    assert.notEqual((await r.send()).body.alreadySent, true);
    assert.equal(r.provider(), 2);
});

test('another verified account owns this phone: refuse before creating any code or contacting a provider', async () => {
    for (const channel of ['sms', 'call', 'whatsapp']) {
        const r = await route();
        r.tables.profiles.push({ id: 'other', phone: PHONE, phone_verified: true });
        const res = await r.send({ phone: '(312) 555-1234', countryCode: '+1', channel });
        assert.equal(res.statusCode, 409);
        assert.equal(res.body.reason, 'phone_taken');
        assert.equal(res.body.error, 'This phone number is already registered to another verified account.');
        assert.equal(r.provider(), 0);
        assert.equal(r.tables.sms_otp_codes.length, 0);
        assert.deepEqual(r.outcomes(), []);
    }
});

test('the same account can verify again and an unverified entry cannot claim someone else’s number', async () => {
    const r = await route();
    r.tables.profiles.push({ id: ALICE, phone: PHONE, phone_verified: true }, { id: 'other', phone: PHONE, phone_verified: false });
    assert.equal((await r.send()).statusCode, 200);
    assert.equal(r.provider(), 1);
});

test('an unreadable ownership check stops every delivery before creating a challenge', async () => {
    const r = await route({ failures: { profiles: 'ownership unavailable' } });
    const res = await r.send();
    assert.equal(res.statusCode, 503);
    assert.equal(r.provider(), 0);
    assert.equal(r.tables.sms_otp_codes.length, 0);
});
