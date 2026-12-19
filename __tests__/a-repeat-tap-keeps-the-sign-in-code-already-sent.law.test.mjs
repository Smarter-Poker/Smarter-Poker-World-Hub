/**
 * LAW: asking twice for a sign-in text code keeps the first one (2026-12-18).
 * Prelude refuses a second send seconds after the first; the second-factor
 * routes passed that on as 429 "try again in a few minutes" although the code
 * had arrived and still worked. Same rule as phone verification codes
 * (a-repeat-tap-never-kills-the-code-already-sent.law.test.mjs).
 * Run: node --experimental-vm-modules --test __tests__/a-repeat-tap-keeps-the-sign-in-code-already-sent.law.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadSmsStack, loadModule, response, fakeSupabase, strictLimiter } from './helpers/api-route-vm.mjs';
import { OTP_RESEND_SECONDS, OTP_MAX_ATTEMPTS } from '../src/lib/phoneVerification.mjs';
import { SMS_SEND_LIMITS } from '../src/lib/smsSendGuard.mjs';

const USER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const PHONE = '+13125551234';
const KEY = `mfa:${PHONE}`;

/** The real route over the real code library; Prelude refuses like the live one. */
async function route(file = 'send-code', { enabled = true, refuse } = {}) {
    const stack = await loadSmsStack();
    const tables = {
        sms_otp_codes: [],
        profiles: [{ id: USER, phone: PHONE, phone_verified: true }],
        user_mfa_factors: enabled ? [{ user_id: USER, enabled: true, secret: `sms:${PHONE}` }] : [],
    };
    const limiter = strictLimiter();
    const db = fakeSupabase({ tables, rpc: { check_rate_limit_strict: limiter } });
    let provider = 0;
    let lastSend = 0;
    const real = stack.shared.phoneVerification;
    const tooSoon = () => (Date.now() - lastSend < OTP_RESEND_SECONDS * 1000 ? 'too_many_requests' : null);
    const shared = {
        ...stack.shared,
        phoneVerification: {
            ...real,
            sendPreludeVerification: async (args) => {
                const code = (refuse || tooSoon)(++provider, tables);
                if (code) throw Object.assign(new Error(code), { code });
                lastSend = Date.now();
                return real.sendPreludeVerification(args);
            },
        },
    };
    const mfaSmsCode = await loadModule('src/lib/mfaSmsCode.js', shared, stack.context);
    const mod = await loadModule(`pages/api/auth/mfa/${file}.js`, {
        ...shared, mfaSmsCode,
        supabaseServerClient: { createClient: () => db },
        serverAuth: { getServerUserWithFallback: async () => ({ user: { id: USER }, error: null }) },
        apiRateLimit: { applyRateLimit: () => true, LIMITS: {}, durableCallerKey: () => 'a:unit' },
        apiErrorHandler: { reportApiError() {} },
    }, stack.context);
    return {
        tables, db, sms: mfaSmsCode.namespace, stack,
        provider: () => provider,
        forgetLastSend: () => { lastSend = 0; },
        spent: () => JSON.stringify([...limiter.counts]),
        send: async () => {
            const res = response();
            await mod.namespace.default({ method: 'POST', headers: { authorization: 'Bearer local-test-token-0000000000' }, body: {}, socket: {} }, res);
            return res;
        },
    };
}

const age = (row, seconds) => { row.created_at = new Date(Date.now() - seconds * 1000).toISOString(); };

for (const [file, enabled] of [['send-code', true], ['setup', false]]) {
    test(`${file}: a repeat says the code was already sent, asks nobody, spends nothing, and the code still works`, async () => {
        const r = await route(file, { enabled });
        const first = await r.send();
        assert.equal(first.statusCode, 200);
        assert.equal(first.body.alreadySent, undefined);
        const spent = r.spent();

        const again = await r.send();
        assert.equal(again.statusCode, 200, JSON.stringify(again.body));
        assert.equal(again.body.alreadySent, true);
        assert.ok(again.body.retryAfter > 0 && again.body.retryAfter <= OTP_RESEND_SECONDS + 1);
        assert.match(again.body.message, /^A Code Was Just Sent\. .* \d+ Seconds\.$/);
        assert.equal(again.body.challengeId, first.body.challengeId, 'the challenge the code belongs to');
        assert.equal(again.body.phoneHint, first.body.phoneHint);
        assert.equal(again.body.codeLength, 6);
        assert.equal(r.provider(), 1, 'the provider was not asked again');
        assert.equal(r.stack.texts.length, 1, 'one text');
        assert.equal(r.spent(), spent, 'no allowance was spent');

        const checked = await r.sms.checkSmsCode(r.db, PHONE, r.stack.lastCodeTo(PHONE), again.body.challengeId, { userId: USER });
        assert.equal(checked.ok, true, 'the code already sent is accepted');
    });
}

test('two taps that race: the refused one answers with the first code and removes only its own row', async () => {
    const r = await route('send-code', {
        // The first tap's row lands while the second is with the provider.
        refuse: (_n, tables) => {
            tables.sms_otp_codes.push({ id: 'first', phone: KEY, code: '__PRELUDE_VERIFY__', user_id: USER, attempts: 0, created_at: new Date().toISOString(), expires_at: new Date(Date.now() + 600000).toISOString() });
            return 'too_many_requests';
        },
    });
    const res = await r.send();
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    assert.equal(res.body.alreadySent, true);
    assert.equal(res.body.challengeId, 'first');
    assert.deepEqual(r.tables.sms_otp_codes.map((row) => row.id), ['first']);
});

test('a refusal with no code behind it is still a 429, and a failed send is still a failure', async () => {
    const limited = await route('send-code', { refuse: () => 'too_many_requests' });
    const res = await limited.send();
    assert.equal(res.statusCode, 429);
    assert.equal(res.body.alreadySent, undefined);
    const failed = await route('send-code', { refuse: (n) => (n === 1 ? 'channel_unavailable' : null) });
    assert.equal((await failed.send()).statusCode, 502);
    const retry = await failed.send();
    assert.equal(retry.statusCode, 200);
    assert.equal(retry.body.alreadySent, undefined, 'a code that never left is not "already sent"');
    assert.equal(failed.provider(), 2);
});

test('only this account\'s own live sign-in code counts', async () => {
    const live = { code: '__PRELUDE_VERIFY__', attempts: 0, expires_at: new Date(Date.now() + 600000).toISOString(), created_at: new Date().toISOString() };
    for (const [why, row] of [
        ['another account', { phone: KEY, user_id: OTHER }],
        ['a phone verification code', { phone: PHONE, user_id: USER }],
        ['used up on wrong guesses', { phone: KEY, user_id: USER, attempts: OTP_MAX_ATTEMPTS }],
    ]) {
        const r = await route();
        r.tables.sms_otp_codes.push({ id: 'row', ...live, ...row });
        const res = await r.send();
        assert.equal(res.statusCode, 200, why);
        assert.equal(res.body.alreadySent, undefined, why);
        assert.equal(r.provider(), 1, why);
    }
});

test('the hourly cap still holds: after the interval each send is real, and the one over the cap is refused', async () => {
    const r = await route();
    for (let i = 0; i < SMS_SEND_LIMITS.phoneHour; i += 1) {
        const res = await r.send();
        assert.equal(res.statusCode, 200, `send ${i + 1}`);
        assert.equal(res.body.alreadySent, undefined, `send ${i + 1} is a new code`);
        r.tables.sms_otp_codes.forEach((row) => age(row, OTP_RESEND_SECONDS + 1));
        r.forgetLastSend();
    }
    const over = await r.send();
    assert.equal(over.statusCode, 429);
    assert.equal(r.provider(), SMS_SEND_LIMITS.phoneHour);
});

test('both screens show the server\'s answer and hold the button for the server\'s interval', () => {
    for (const [file, sends] of [['pages/auth/mfa.js', 1], ['src/components/settings/modals/TwoFactorAuthModal.js', 2]]) {
        const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
        assert.match(source, /const RESEND_COOLDOWN_SEC = OTP_RESEND_SECONDS;/, file);
        assert.match(source, /setCooldown\(json\.alreadySent \? json\.retryAfter : RESEND_COOLDOWN_SEC\);/, file);
        assert.equal(source.match(/json\.alreadySent \? json\.message :/g)?.length, sends, `${file}: every send says so`);
    }
});
