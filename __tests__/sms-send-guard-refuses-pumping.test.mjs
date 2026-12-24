/**
 * Security lane X1 (2026-12-11): SMS pumping / toll fraud.
 *
 * Every paid verification text or call goes through guardSmsSend()
 * (src/lib/smsSendGuard.mjs): allowed countries and line types first, then
 * durable counters per number (hour, day), per account, per caller address
 * and a platform-wide ceiling, refusing when a counter cannot be read.
 * Before this change send-otp texted any E.164 number (a Jamaican +1, a
 * premium-rate 900 number, a Nigerian mobile) to anyone signed in, with only
 * per-number and per-account hourly counters. Since 2026-12-19 Twilio (Verify
 * for phone verification, Messages for second-factor codes) carries every
 * code, and the same guard runs before it is asked.
 *
 * Run: node --experimental-vm-modules --test __tests__/sms-send-guard-refuses-pumping.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    checkSmsDestination,
    guardSmsSend,
    SMS_SEND_LIMITS,
    SMS_ALLOWED_COUNTRIES,
} from '../src/lib/smsSendGuard.mjs';
import { loadSmsStack, loadModule, response, fakeSupabase, strictLimiter } from './helpers/api-route-vm.mjs';

const USER = '11111111-1111-4111-8111-111111111111';

test('legitimate: US, Canadian and allowed overseas mobiles pass', () => {
    for (const phone of ['+13125551234', '+16135550123', '+447400123456', '+821012345678']) {
        assert.equal(checkSmsDestination(phone).ok, true, phone);
    }
    for (const cc of ['US', 'CA']) assert.ok(SMS_ALLOWED_COUNTRIES.includes(cc));
});

test('legitimate: low-risk developed markets can verify (owner direction 2026-12-24)', () => {
    // Czechia is the number that was refused before the list was widened.
    assert.equal(checkSmsDestination('+420601123456').ok, true);
    for (const cc of ['CZ', 'PL', 'JP', 'SG', 'IS']) assert.ok(SMS_ALLOWED_COUNTRIES.includes(cc), cc);
    for (const cc of ['JM', 'NG', 'IN', 'BR', 'RU', 'PK', 'IL']) assert.ok(!SMS_ALLOWED_COUNTRIES.includes(cc), cc);
});

test('restricted: pumping destinations are refused before anything is counted or sent', () => {
    const cases = [
        ['+18765551234', 'country'],   // Jamaica, a +1 number outside the US and Canada
        ['+12684641234', 'country'],   // Antigua
        ['+2348012345678', 'country'], // Nigeria
        ['+919812345678', 'country'],  // India (not on the allowlist)
        ['+80012345678', 'country'],   // international freephone, no country
        ['+19005551234', 'line_type'], // US premium rate
        ['+18005551234', 'line_type'], // US toll free
        ['+447000000000', 'line_type'], // UK personal-number redirect
        ['+15555550123', 'invalid'],   // 555 area code
        ['+1312', 'invalid'],
        ['not-a-number', 'invalid'],
    ];
    for (const [phone, reason] of cases) {
        const verdict = checkSmsDestination(phone);
        assert.equal(verdict.ok, false, phone);
        assert.equal(verdict.reason, reason, phone);
    }
});

test('restricted: per-number, per-account, per-address and platform-wide counters each refuse', async () => {
    const limiter = strictLimiter();
    const db = fakeSupabase({ rpc: { check_rate_limit_strict: limiter } });
    const base = { purpose: 'phone-verify', userId: USER, callerKey: 'a:one' };

    // Per number per hour.
    for (let i = 0; i < SMS_SEND_LIMITS.phoneHour; i += 1) {
        assert.equal((await guardSmsSend(db, { ...base, phone: '+13125550100' })).ok, true);
    }
    const phoneOver = await guardSmsSend(db, { ...base, phone: '+13125550100' });
    assert.equal(phoneOver.ok, false);
    assert.equal(phoneOver.status, 429);
    assert.equal(phoneOver.reason, 'limited_phone');

    // Per account per hour, across different numbers.
    const accountDb = fakeSupabase({ rpc: { check_rate_limit_strict: strictLimiter() } });
    let accountVerdict = null;
    for (let i = 0; i <= SMS_SEND_LIMITS.accountHour; i += 1) {
        accountVerdict = await guardSmsSend(accountDb, { ...base, callerKey: `a:${i}`, phone: `+1312555${String(200 + i).padStart(4, '0')}` });
    }
    assert.equal(accountVerdict.reason, 'limited_account');

    // Per caller address per hour, across accounts and numbers.
    const addressDb = fakeSupabase({ rpc: { check_rate_limit_strict: strictLimiter() } });
    let addressVerdict = null;
    for (let i = 0; i <= SMS_SEND_LIMITS.addressHour; i += 1) {
        addressVerdict = await guardSmsSend(addressDb, {
            purpose: 'phone-verify', userId: `user-${i}`, callerKey: 'a:same', phone: `+1312555${String(300 + i).padStart(4, '0')}`,
        });
    }
    assert.equal(addressVerdict.reason, 'limited_address');

    // Platform-wide hourly ceiling, across everyone.
    const globalDb = fakeSupabase({ rpc: { check_rate_limit_strict: strictLimiter() } });
    let globalVerdict = null;
    for (let i = 0; i <= SMS_SEND_LIMITS.globalHour; i += 1) {
        globalVerdict = await guardSmsSend(globalDb, {
            purpose: 'phone-verify', userId: `user-${i}`, callerKey: `a:${i}`, phone: `+1312555${String(1000 + i).padStart(4, '0')}`,
        });
    }
    assert.equal(globalVerdict.ok, false);
    assert.equal(globalVerdict.reason, 'limited_global');
    assert.equal(globalVerdict.status, 503);
});

test('restricted: the daily per-number cap holds across hours', async () => {
    // A counter that has already seen the hourly windows roll over: only the
    // day key is at its cap.
    const impl = ({ p_key, p_limit }) => ({ data: !(p_key.endsWith(':day') && p_key.includes(':phone:')) || p_limit > 99, error: null });
    const db = fakeSupabase({ rpc: { check_rate_limit_strict: impl } });
    const verdict = await guardSmsSend(db, { phone: '+13125550100', purpose: 'mfa', userId: USER, callerKey: 'a:x' });
    assert.equal(verdict.ok, false);
    assert.equal(verdict.reason, 'limited_phone');
    assert.equal(verdict.retryAfter, 86400);
});

test('fail closed: an unreadable counter, or no account and no address, refuses', async () => {
    const broken = fakeSupabase({ rpc: { check_rate_limit_strict: () => ({ data: null, error: { message: 'down' } }) } });
    const down = await guardSmsSend(broken, { phone: '+13125550100', purpose: 'mfa', userId: USER, callerKey: 'a:x' });
    assert.equal(down.ok, false);
    assert.equal(down.status, 503);
    const db = fakeSupabase({ rpc: { check_rate_limit_strict: strictLimiter() } });
    const anonymous = await guardSmsSend(db, { phone: '+13125550100', purpose: 'mfa', userId: null, callerKey: null });
    assert.equal(anonymous.ok, false);
    assert.equal(anonymous.status, 503);
});

async function sendRoute(db) {
    const stack = await loadSmsStack();
    const common = {
        ...stack.shared,
        supabaseServerClient: { createClient: () => db },
        apiRateLimit: { applyRateLimit: () => true, LIMITS: {}, durableCallerKey: () => 'a:unit-caller' },
        apiErrorHandler: { reportApiError() {} },
    };
    const send = await loadModule('pages/api/sms/send-otp.js', common, stack.context);
    const post = async (body, headers = {}) => {
        const res = response();
        await send.namespace.default({
            method: 'POST',
            headers: { authorization: 'Bearer local-test-token-0000000000', 'x-real-ip': '203.0.113.9', 'user-agent': 'UA/route', ...headers },
            body,
            socket: {},
        }, res);
        return res;
    };
    return { ...stack, post };
}

const routeDb = () => fakeSupabase({
    rpc: { check_rate_limit_strict: strictLimiter() },
    authUsers: { [USER]: { id: USER, email: 'player@example.invalid', user_metadata: {} } },
    tables: { sms_otp_codes: [], sms_otp_send_log: [] },
});

test('restricted: send-otp refuses a Caribbean +1 number: no code row, no text, no call', async () => {
    const db = routeDb();
    const { post, texts } = await sendRoute(db);
    for (const channel of ['sms', 'call']) {
        const res = await post({ phone: '+18765551234', channel });
        assert.equal(res.statusCode, 400, channel);
    }
    assert.equal(texts.length, 0);
    assert.equal(db.tables.sms_otp_codes.length, 0);
});

test('legitimate: send-otp sends a Czech code (+420) through Twilio Verify', async () => {
    const db = routeDb();
    const { post, texts } = await sendRoute(db);
    const res = await post({ phone: '601123456', countryCode: '+420' });
    assert.equal(res.statusCode, 200);
    assert.equal(texts.length, 1);
    assert.equal(texts[0].to, '+420601123456');
});

test('legitimate: send-otp sends a US code through Twilio Verify', async () => {
    const db = routeDb();
    const { post, texts } = await sendRoute(db);
    const res = await post({ phone: '3125551234', countryCode: '+1' });
    assert.equal(res.statusCode, 200);
    assert.equal(texts.length, 1);
    assert.equal(texts[0].to, '+13125551234');
    assert.equal(texts[0].channel, 'sms');
    assert.equal(db.tables.sms_otp_codes[0].code, '__TWILIO_VERIFY__');
});

test('code paths reach Twilio through REST (no twilio SDK dependency), never the retired provider', () => {
    for (const file of ['pages/api/sms/send-otp.js', 'pages/api/sms/verify-otp.js', 'src/lib/mfaSmsCode.js', 'pages/api/admin/health.js']) {
        const src = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
        assert.doesNotMatch(src, /from 'twilio'|import\('twilio'\)|commander\/twilio/, file);
        assert.doesNotMatch(src, /prelude/i, file);
    }
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    assert.equal(pkg.dependencies?.twilio, undefined);
    assert.ok(pkg.dependencies?.['libphonenumber-js']);
});
