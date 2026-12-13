/**
 * Club Commander SMS relay (`POST /api/internal/commander-sms`).
 *
 * Exercises ticket verification (purpose + body digest), payload validation,
 * SSRF statusCallback pinning, fail-closed suppression RPC checks, Twilio
 * MessagingServiceSid / From dispatch, 21610 opt-out mapping, and PII/token
 * log redaction deterministically with zero live network calls.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
    mintRelayTicket,
    verifyRelayTicket,
    RELAY_PURPOSE_EMAIL,
    RELAY_PURPOSE_SMS,
} from '../src/lib/relayTicket.js';
import handler, {
    ALLOWED_STATUS_CALLBACK_URL,
    config,
    createCommanderSmsHandler,
    parseSmsRelayPayload,
} from '../pages/api/internal/commander-sms.js';

const TEST_JWT_SECRET = 'unit-sms-relay-secret';
const VALID_TO = '+15551234567';
const DEFAULT_CALLBACK = 'https://smarter.poker/api/webhooks/twilio-status';

function mockRes() {
    return {
        statusCode: 200,
        headers: {},
        body: null,
        setHeader(k, v) { this.headers[String(k).toLowerCase()] = v; },
        status(c) { this.statusCode = c; return this; },
        json(b) { this.body = b; return this; },
    };
}

function signedRequest(payloadObj, { secret = TEST_JWT_SECRET, purpose = RELAY_PURPOSE_SMS, bodyOverride } = {}) {
    const payload = typeof bodyOverride === 'string' ? bodyOverride : JSON.stringify(payloadObj);
    return {
        method: 'POST',
        headers: { 'x-relay-ticket': mintRelayTicket(secret, purpose, payload) },
        body: { payload },
    };
}

test('route config and RELAY_PURPOSE_SMS contract', () => {
    assert.equal(RELAY_PURPOSE_SMS, 'commander-sms');
    assert.equal(ALLOWED_STATUS_CALLBACK_URL, DEFAULT_CALLBACK);
    assert.deepEqual(config, { maxDuration: 30, api: { bodyParser: { sizeLimit: '32kb' } } });

    const digest = crypto.createHash('sha256').update('{"to":"+15551234567"}').digest('hex');
    const expected = crypto
        .createHmac('sha256', 'test-secret')
        .update(`commander-sms|1800000000000|${digest}`)
        .digest('hex');
    assert.equal(
        mintRelayTicket('test-secret', RELAY_PURPOSE_SMS, '{"to":"+15551234567"}', 1800000000000),
        `r1.1800000000000.${expected}`,
    );
    assert.equal(
        verifyRelayTicket(`r1.1800000000000.${expected}`, 'test-secret', RELAY_PURPOSE_EMAIL, '{"to":"+15551234567"}', 1800000000000).ok,
        false,
    );
});

test('405 on non-POST methods with Allow: POST and Cache-Control: no-store', async () => {
    const h = createCommanderSmsHandler({ env: { SUPABASE_JWT_SECRET: TEST_JWT_SECRET } });
    for (const method of ['GET', 'PUT', 'DELETE']) {
        const res = mockRes();
        await h({ method, headers: {}, body: {} }, res);
        assert.equal(res.statusCode, 405);
        assert.equal(res.headers.allow, 'POST');
        assert.equal(res.headers['cache-control'], 'no-store');
        assert.deepEqual(res.body, { ok: false, error: 'Method Not Allowed' });
    }
});

test('503 when SUPABASE_JWT_SECRET is missing', async () => {
    const h = createCommanderSmsHandler({ env: {} });
    const res = mockRes();
    await h(signedRequest({ to: VALID_TO, body: 'Hello' }), res);
    assert.equal(res.statusCode, 503);
    assert.equal(res.headers['cache-control'], 'no-store');
    assert.deepEqual(res.body, { ok: false, error: 'Relay Secret Is Not Configured' });
});

test('401 on missing, malformed, expired, tampered, empty-payload, or wrong-purpose tickets', async () => {
    let fetchCalled = false;
    const h = createCommanderSmsHandler({
        env: { SUPABASE_JWT_SECRET: TEST_JWT_SECRET },
        fetchImpl: async () => { fetchCalled = true; return { ok: true }; },
    });
    const payload = JSON.stringify({ to: VALID_TO, body: 'Hello' });
    const expiredTicket = mintRelayTicket(TEST_JWT_SECRET, RELAY_PURPOSE_SMS, payload, Date.now() - 6 * 60 * 1000);
    const emailPurposeTicket = mintRelayTicket(TEST_JWT_SECRET, RELAY_PURPOSE_EMAIL, payload);
    const tamperedBodyTicket = mintRelayTicket(TEST_JWT_SECRET, RELAY_PURPOSE_SMS, `${payload} `);
    const wrongSecretTicket = mintRelayTicket('other-secret', RELAY_PURPOSE_SMS, payload);

    for (const req of [
        { method: 'POST', headers: {}, body: { payload } },
        { method: 'POST', headers: { 'x-relay-ticket': 'not-a-ticket' }, body: { payload } },
        { method: 'POST', headers: { 'x-relay-ticket': expiredTicket }, body: { payload } },
        { method: 'POST', headers: { 'x-relay-ticket': emailPurposeTicket }, body: { payload } },
        { method: 'POST', headers: { 'x-relay-ticket': tamperedBodyTicket }, body: { payload } },
        { method: 'POST', headers: { 'x-relay-ticket': wrongSecretTicket }, body: { payload } },
        { method: 'POST', headers: { 'x-relay-ticket': [mintRelayTicket(TEST_JWT_SECRET, RELAY_PURPOSE_SMS, payload)] }, body: { payload } },
        { method: 'POST', headers: { 'x-relay-ticket': mintRelayTicket(TEST_JWT_SECRET, RELAY_PURPOSE_SMS, '') }, body: { payload: '' } },
    ]) {
        const res = mockRes();
        await h(req, res);
        assert.equal(res.statusCode, 401);
        assert.deepEqual(res.body, { ok: false, error: 'Unauthorized' });
    }
    assert.equal(fetchCalled, false);
});

test('parseSmsRelayPayload validates JSON, E.164 phone, sanitized body, and SSRF-safe statusCallback', () => {
    assert.ok(parseSmsRelayPayload('not-json').error);
    assert.ok(parseSmsRelayPayload('null').error);
    assert.ok(parseSmsRelayPayload('[]').error);
    assert.ok(parseSmsRelayPayload(123).error);

    for (const badPhone of ['', '15551234567', '+0551234567', '+123456', '+1234567890123456', '+1-555-123-4567', '+1 5551234567', 15551234567, null]) {
        assert.ok(parseSmsRelayPayload(JSON.stringify({ to: badPhone, body: 'Hi' })).error, `expected error for phone ${JSON.stringify(badPhone)}`);
    }

    for (const badBody of ['', '   ', '\x00\x07\x1b\x7f   ', 'x'.repeat(481), null, 42, { text: 'hi' }]) {
        assert.ok(parseSmsRelayPayload(JSON.stringify({ to: VALID_TO, body: badBody })).error, `expected error for body ${JSON.stringify(badBody)}`);
    }

    for (const badCallback of [
        'https://evil.example/hook',
        'http://169.254.169.254/latest/meta-data/',
        'http://smarter.poker/api/webhooks/twilio-status',
        'https://smarter.poker/api/webhooks/twilio-status?redirect=evil',
        'https://smarter.poker/api/webhooks/twilio-status/',
        'https://smarter.poker.evil.example/api/webhooks/twilio-status',
        '',
        123,
    ]) {
        assert.ok(
            parseSmsRelayPayload(JSON.stringify({ to: VALID_TO, body: 'Hi', statusCallback: badCallback })).error,
            `expected SSRF rejection for statusCallback ${JSON.stringify(badCallback)}`,
        );
    }

    const parsedDefault = parseSmsRelayPayload(JSON.stringify({
        to: ` ${VALID_TO} `,
        body: '  \x00Hello\x07\nLine 2\tOK\x7f  ',
    }));
    assert.deepEqual(parsedDefault, {
        message: {
            to: VALID_TO,
            body: 'Hello\nLine 2\tOK',
            statusCallback: DEFAULT_CALLBACK,
        },
    });

    const maxBody = 'a'.repeat(480);
    const parsedExact = parseSmsRelayPayload(JSON.stringify({
        to: VALID_TO,
        body: maxBody,
        statusCallback: DEFAULT_CALLBACK,
    }));
    assert.deepEqual(parsedExact, {
        message: {
            to: VALID_TO,
            body: maxBody,
            statusCallback: DEFAULT_CALLBACK,
        },
    });
});

test('400 on bad JSON, invalid phone, empty/oversized body, or SSRF statusCallback via handler', async () => {
    let fetchCalled = false;
    const h = createCommanderSmsHandler({
        env: { SUPABASE_JWT_SECRET: TEST_JWT_SECRET },
        getSupabaseFn: () => { throw new Error('must not reach suppression check on 400'); },
        fetchImpl: async () => { fetchCalled = true; return { ok: true }; },
    });

    for (const badPayload of [
        '{bad-json',
        JSON.stringify({ to: '5551234567', body: 'Hello' }),
        JSON.stringify({ to: VALID_TO, body: '' }),
        JSON.stringify({ to: VALID_TO, body: 'a'.repeat(481) }),
        JSON.stringify({ to: VALID_TO, body: 'Hello', statusCallback: 'https://evil.example/ssrf' }),
    ]) {
        const res = mockRes();
        await h(signedRequest(null, { bodyOverride: badPayload }), res);
        assert.equal(res.statusCode, 400);
        assert.equal(res.body.ok, false);
    }
    assert.equal(fetchCalled, false);
});

test('422 when fn_sms_number_is_suppressed returns true', async () => {
    const rpcCalls = [];
    let fetchCalled = false;
    const h = createCommanderSmsHandler({
        env: {
            SUPABASE_JWT_SECRET: TEST_JWT_SECRET,
            TWILIO_ACCOUNT_SID: 'AC123',
            TWILIO_AUTH_TOKEN: 'tok',
            TWILIO_PHONE_NUMBER: '+18885550000',
        },
        getSupabaseFn: () => ({
            rpc: async (fn, params) => {
                rpcCalls.push({ fn, params });
                return { data: true, error: null };
            },
        }),
        fetchImpl: async () => { fetchCalled = true; return { ok: true }; },
    });

    const res = mockRes();
    await h(signedRequest({ to: VALID_TO, body: 'Join our club' }), res);
    assert.equal(res.statusCode, 422);
    assert.deepEqual(res.body, {
        ok: false,
        suppressed: true,
        reason: 'sms_suppressed',
        error: 'Recipient Phone Number Is Suppressed',
    });
    assert.deepEqual(rpcCalls, [{ fn: 'fn_sms_number_is_suppressed', params: { p_phone: VALID_TO } }]);
    assert.equal(fetchCalled, false);
});

test('503 fail-closed when suppression RPC returns an error or throws', async () => {
    let fetchCalled = false;
    const warnCalls = [];
    const origWarn = console.warn;
    console.warn = (...args) => warnCalls.push(args);

    try {
        for (const sbImpl of [
            { rpc: async () => ({ data: null, error: { code: 'PGRST002', message: `DB failed for ${VALID_TO}` } }) },
            { rpc: async () => { throw new Error(`Connection refused for ${VALID_TO}`); } },
        ]) {
            const h = createCommanderSmsHandler({
                env: {
                    SUPABASE_JWT_SECRET: TEST_JWT_SECRET,
                    TWILIO_ACCOUNT_SID: 'AC123',
                    TWILIO_AUTH_TOKEN: 'tok',
                    TWILIO_PHONE_NUMBER: '+18885550000',
                },
                getSupabaseFn: () => sbImpl,
                fetchImpl: async () => { fetchCalled = true; return { ok: true }; },
            });

            const res = mockRes();
            await h(signedRequest({ to: VALID_TO, body: 'Invite https://smarter.poker/club-invite/secret-tok' }), res);
            assert.equal(res.statusCode, 503);
            assert.deepEqual(res.body, {
                ok: false,
                reason: 'suppression_check_unavailable',
                error: 'SMS Suppression Check Unavailable',
            });
        }
        assert.equal(fetchCalled, false);
        const logged = JSON.stringify(warnCalls);
        assert.equal(logged.includes(VALID_TO), false);
        assert.equal(logged.includes('secret-tok'), false);
    } finally {
        console.warn = origWarn;
    }
});

test('503 when Twilio credentials or sender are missing', async () => {
    const base = { SUPABASE_JWT_SECRET: TEST_JWT_SECRET };
    const configs = [
        { ...base, TWILIO_AUTH_TOKEN: 'tok', TWILIO_PHONE_NUMBER: '+18885550000' },
        { ...base, TWILIO_ACCOUNT_SID: 'AC123', TWILIO_PHONE_NUMBER: '+18885550000' },
        { ...base, TWILIO_ACCOUNT_SID: 'AC123', TWILIO_AUTH_TOKEN: 'tok' },
        { ...base, TWILIO_ACCOUNT_SID: '  ', TWILIO_AUTH_TOKEN: 'tok', TWILIO_MESSAGING_SERVICE_SID: 'MG123' },
    ];
    for (const env of configs) {
        const h = createCommanderSmsHandler({
            env,
            getSupabaseFn: () => ({ rpc: async () => ({ data: false, error: null }) }),
        });
        const res = mockRes();
        await h(signedRequest({ to: VALID_TO, body: 'Hello' }), res);
        assert.equal(res.statusCode, 503);
        assert.deepEqual(res.body, {
            ok: false,
            reason: 'twilio_unconfigured',
            error: 'SMS Provider Is Not Configured',
        });
    }
});

test('200 on Twilio success with From and with MessagingServiceSid, verifying Basic auth and StatusCallback', async () => {
    const calls = [];
    const fetchImpl = async (url, init) => {
        calls.push({ url, init });
        return {
            ok: true,
            status: 201,
            json: async () => ({ sid: 'SM_test_001', status: 'queued' }),
        };
    };

    // 1. With TWILIO_PHONE_NUMBER (From)
    const withFrom = createCommanderSmsHandler({
        env: {
            SUPABASE_JWT_SECRET: TEST_JWT_SECRET,
            TWILIO_ACCOUNT_SID: ' AC_123 ',
            TWILIO_AUTH_TOKEN: ' auth_tok ',
            TWILIO_PHONE_NUMBER: ' +18885550000 ',
        },
        getSupabaseFn: () => ({ rpc: async () => ({ data: false, error: null }) }),
        fetchImpl,
    });
    const res1 = mockRes();
    await withFrom(signedRequest({ to: VALID_TO, body: 'Welcome to Club!' }), res1);
    assert.equal(res1.statusCode, 200);
    assert.deepEqual(res1.body, { ok: true, messageId: 'SM_test_001', status: 'queued' });
    assert.equal(calls[0].url, 'https://api.twilio.com/2010-04-01/Accounts/AC_123/Messages.json');
    assert.equal(calls[0].init.method, 'POST');
    assert.equal(
        calls[0].init.headers.Authorization,
        `Basic ${Buffer.from('AC_123:auth_tok').toString('base64')}`,
    );
    assert.equal(calls[0].init.headers['Content-Type'], 'application/x-www-form-urlencoded');
    const params1 = new URLSearchParams(calls[0].init.body);
    assert.equal(params1.get('To'), VALID_TO);
    assert.equal(params1.get('From'), '+18885550000');
    assert.equal(params1.get('MessagingServiceSid'), null);
    assert.equal(params1.get('Body'), 'Welcome to Club!');
    assert.equal(params1.get('StatusCallback'), DEFAULT_CALLBACK);

    // 2. With TWILIO_MESSAGING_SERVICE_SID (takes precedence over From when both are set)
    const withMessagingService = createCommanderSmsHandler({
        env: {
            SUPABASE_JWT_SECRET: TEST_JWT_SECRET,
            TWILIO_ACCOUNT_SID: 'AC_456',
            TWILIO_AUTH_TOKEN: 'auth_tok2',
            TWILIO_MESSAGING_SERVICE_SID: ' MG_999 ',
            TWILIO_PHONE_NUMBER: '+18885550000',
        },
        getSupabaseFn: () => ({ rpc: async () => ({ data: false, error: null }) }),
        fetchImpl,
    });
    const res2 = mockRes();
    await withMessagingService(signedRequest({ to: VALID_TO, body: 'Invite link' }), res2);
    assert.equal(res2.statusCode, 200);
    assert.deepEqual(res2.body, { ok: true, messageId: 'SM_test_001', status: 'queued' });
    const params2 = new URLSearchParams(calls[1].init.body);
    assert.equal(params2.get('To'), VALID_TO);
    assert.equal(params2.get('MessagingServiceSid'), 'MG_999');
    assert.equal(params2.get('From'), null);
    assert.equal(params2.get('StatusCallback'), DEFAULT_CALLBACK);
});

test('422 on Twilio 21610 unsubscribed error and 502 on other Twilio errors without logging PII/body', async () => {
    const warnCalls = [];
    const errorCalls = [];
    const logCalls = [];
    const origWarn = console.warn;
    const origError = console.error;
    const origLog = console.log;
    console.warn = (...a) => warnCalls.push(a);
    console.error = (...a) => errorCalls.push(a);
    console.log = (...a) => logCalls.push(a);

    try {
        const makeHandler = (fetchImpl) => createCommanderSmsHandler({
            env: {
                SUPABASE_JWT_SECRET: TEST_JWT_SECRET,
                TWILIO_ACCOUNT_SID: 'AC123',
                TWILIO_AUTH_TOKEN: 'tok',
                TWILIO_PHONE_NUMBER: '+18885550000',
            },
            getSupabaseFn: () => ({ rpc: async () => ({ data: false, error: null }) }),
            fetchImpl,
        });

        // 21610 numeric and string
        for (const code of [21610, '21610']) {
            const h = makeHandler(async () => ({
                ok: false,
                status: 400,
                json: async () => ({ code, message: `Attempt to send to unsubscribed recipient ${VALID_TO}` }),
            }));
            const res = mockRes();
            await h(signedRequest({ to: VALID_TO, body: 'Token: secret-invite-token-xyz' }), res);
            assert.equal(res.statusCode, 422);
            assert.deepEqual(res.body, {
                ok: false,
                suppressed: true,
                reason: 'sms_suppressed',
                error: 'Recipient Phone Number Is Suppressed',
            });
            assert.equal(JSON.stringify(res.body).includes(VALID_TO), false);
        }

        // Other Twilio refusal (e.g. 30007)
        const h30007 = makeHandler(async () => ({
            ok: false,
            status: 400,
            json: async () => ({ code: 30007, message: `Carrier blocked message to ${VALID_TO}` }),
        }));
        const res502 = mockRes();
        await h30007(signedRequest({ to: VALID_TO, body: 'Token: secret-invite-token-xyz' }), res502);
        assert.equal(res502.statusCode, 502);
        assert.deepEqual(res502.body, { ok: false, error: 'SMS Provider Refused The Message' });

        // Network throw from fetchImpl
        const hThrow = makeHandler(async () => {
            throw new Error(`fetch failed for ${VALID_TO}`);
        });
        const resThrow = mockRes();
        await hThrow(signedRequest({ to: VALID_TO, body: 'Token: secret-invite-token-xyz' }), resThrow);
        assert.equal(resThrow.statusCode, 502);
        assert.deepEqual(resThrow.body, { ok: false, error: 'SMS Provider Refused The Message' });

        // Verify zero PII / message body leaked into any log
        const allLogs = JSON.stringify([...warnCalls, ...errorCalls, ...logCalls]);
        assert.equal(allLogs.includes(VALID_TO), false);
        assert.equal(allLogs.includes('secret-invite-token-xyz'), false);
        assert.equal(allLogs.includes('30007'), true);
    } finally {
        console.warn = origWarn;
        console.error = origError;
        console.log = origLog;
    }
});

test('default handler export fails closed (503) when only anon key is present and never dials Twilio without suppression check', async () => {
    const prevEnv = { ...process.env };
    const prevFetch = globalThis.fetch;
    let fetchCalled = false;
    try {
        process.env.SUPABASE_JWT_SECRET = TEST_JWT_SECRET;
        process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://unit.invalid';
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key-must-never-be-used';
        delete process.env.SUPABASE_SERVICE_ROLE_KEY;
        delete process.env.SUPABASE_SECRET_KEY;
        process.env.TWILIO_ACCOUNT_SID = 'AC_DEFAULT';
        process.env.TWILIO_AUTH_TOKEN = 'tok_default';
        process.env.TWILIO_PHONE_NUMBER = '+18885550000';
        delete process.env.TWILIO_MESSAGING_SERVICE_SID;

        globalThis.fetch = async () => {
            fetchCalled = true;
            return {
                ok: true,
                status: 201,
                json: async () => ({ sid: 'SM_should_not_run', status: 'accepted' }),
            };
        };

        const res = mockRes();
        await handler(signedRequest({ to: VALID_TO, body: 'Hello from default handler' }), res);
        assert.equal(res.statusCode, 503);
        assert.deepEqual(res.body, {
            ok: false,
            reason: 'suppression_check_unavailable',
            error: 'SMS Suppression Check Unavailable',
        });
        assert.equal(fetchCalled, false, 'must never dial Twilio when service-role suppression check is unavailable');
    } finally {
        globalThis.fetch = prevFetch;
        for (const k of Object.keys(process.env)) {
            if (!(k in prevEnv)) delete process.env[k];
        }
        Object.assign(process.env, prevEnv);
    }
});
