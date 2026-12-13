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
    resolveAllowedStatusCallbackUrl,
    resolveCommanderSmsSupabaseConfig,
} from '../pages/api/internal/commander-sms.js';

const TEST_JWT_SECRET = 'unit-sms-relay-secret';
const VALID_TO = '+15551234567';
const DEFAULT_CALLBACK = 'https://smarter.poker/api/webhooks/twilio-status';

function makeSupabaseMock({
    rpcResult = { data: false, error: null },
    rpcImpl = null,
    optOutRows = [],
    optOutError = null,
    optOutThrows = false,
    upsertCalls = [],
    upsertError = null,
    upsertThrows = false,
} = {}) {
    return {
        rpc: rpcImpl || (async () => rpcResult),
        from: (table) => {
            assert.equal(table, 'newsletter_subscribers');
            return {
                select() { return this; },
                eq() { return this; },
                limit: async () => {
                    if (optOutThrows) throw new Error(`opt-out query failed for ${VALID_TO}`);
                    return { data: optOutRows, error: optOutError };
                },
                upsert: async (payload, opts) => {
                    upsertCalls.push({ payload, opts });
                    if (upsertThrows) throw new Error(`upsert failed for ${VALID_TO}`);
                    return { data: null, error: upsertError };
                },
            };
        },
    };
}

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

test('503 fail-closed when suppression RPC returns an error, non-boolean, or throws', async () => {
    let fetchCalled = false;
    const warnCalls = [];
    const origWarn = console.warn;
    console.warn = (...args) => warnCalls.push(args);

    try {
        for (const sbImpl of [
            { rpc: async () => ({ data: null, error: { code: 'PGRST002', message: `DB failed for ${VALID_TO}` } }) },
            { rpc: async () => ({ data: null, error: null }) },
            { rpc: async () => ({ data: undefined, error: null }) },
            { rpc: async () => ({ data: 'false', error: null }) },
            { rpc: async () => ({ data: 0, error: null }) },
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

test('422 on newsletter_subscribers STOP opt-out and 503 fail-closed when opt-out query errors or throws', async () => {
    let fetchCalled = false;
    const env = {
        SUPABASE_JWT_SECRET: TEST_JWT_SECRET,
        TWILIO_ACCOUNT_SID: 'AC123',
        TWILIO_AUTH_TOKEN: 'tok',
        TWILIO_PHONE_NUMBER: '+18885550000',
    };

    const queries = [];
    const optOutSb = {
        rpc: async () => ({ data: false, error: null }),
        from: (table) => {
            const filters = [];
            const api = {
                select(cols) { queries.push({ table, cols }); return api; },
                eq(col, val) { filters.push([col, val]); return api; },
                limit: async (n) => {
                    queries[queries.length - 1].filters = filters;
                    queries[queries.length - 1].limit = n;
                    return { data: [{ id: 'sub-optout-1' }], error: null };
                },
            };
            return api;
        },
    };

    const hOptOut = createCommanderSmsHandler({
        env,
        getSupabaseFn: () => optOutSb,
        fetchImpl: async () => { fetchCalled = true; return { ok: true }; },
    });
    const res422 = mockRes();
    await hOptOut(signedRequest({ to: VALID_TO, body: 'Club update' }), res422);
    assert.equal(res422.statusCode, 422);
    assert.deepEqual(res422.body, {
        ok: false,
        suppressed: true,
        optedOut: true,
        reason: 'sms_opted_out',
        error: 'Recipient Opted Out Of SMS',
    });
    assert.deepEqual(queries, [{
        table: 'newsletter_subscribers',
        cols: 'id',
        filters: [['email', `sms:${VALID_TO}`], ['is_active', false]],
        limit: 1,
    }]);

    // Query error, non-array data, and thrown error all fail closed with 503
    for (const sb of [
        makeSupabaseMock({ optOutRows: null, optOutError: { code: 'PGRST500', message: 'timeout' } }),
        makeSupabaseMock({ optOutRows: null, optOutError: null }),
        makeSupabaseMock({ optOutThrows: true }),
    ]) {
        const h503 = createCommanderSmsHandler({
            env,
            getSupabaseFn: () => sb,
            fetchImpl: async () => { fetchCalled = true; return { ok: true }; },
        });
        const res503 = mockRes();
        await h503(signedRequest({ to: VALID_TO, body: 'Club update' }), res503);
        assert.equal(res503.statusCode, 503);
        assert.deepEqual(res503.body, {
            ok: false,
            reason: 'opt_out_check_unavailable',
            error: 'SMS Opt-Out Check Unavailable',
        });
    }
    assert.equal(fetchCalled, false);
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
            getSupabaseFn: () => makeSupabaseMock(),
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

test('200 on Twilio success with From and MessagingServiceSid returns both messageId and sid, trims SUPABASE_JWT_SECRET, and honors env StatusCallback', async () => {
    const calls = [];
    const fetchImpl = async (url, init) => {
        calls.push({ url, init });
        return {
            ok: true,
            status: 201,
            json: async () => ({ sid: 'SM_test_001', status: 'queued' }),
        };
    };

    // 1. With TWILIO_PHONE_NUMBER (From) and padded SUPABASE_JWT_SECRET
    const withFrom = createCommanderSmsHandler({
        env: {
            SUPABASE_JWT_SECRET: `  ${TEST_JWT_SECRET}\n`,
            TWILIO_ACCOUNT_SID: ' AC_123 ',
            TWILIO_AUTH_TOKEN: ' auth_tok ',
            TWILIO_PHONE_NUMBER: ' +18885550000 ',
        },
        getSupabaseFn: () => makeSupabaseMock(),
        fetchImpl,
    });
    const res1 = mockRes();
    await withFrom(signedRequest({ to: VALID_TO, body: 'Welcome to Club!' }), res1);
    assert.equal(res1.statusCode, 200);
    assert.deepEqual(res1.body, { ok: true, messageId: 'SM_test_001', sid: 'SM_test_001', status: 'queued' });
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

    // 2. With TWILIO_MESSAGING_SERVICE_SID and custom TWILIO_STATUS_CALLBACK_URL
    const customCallback = 'https://staging.smarter.poker/api/webhooks/twilio-status';
    const withMessagingService = createCommanderSmsHandler({
        env: {
            SUPABASE_JWT_SECRET: TEST_JWT_SECRET,
            TWILIO_ACCOUNT_SID: 'AC_456',
            TWILIO_AUTH_TOKEN: 'auth_tok2',
            TWILIO_MESSAGING_SERVICE_SID: ' MG_999 ',
            TWILIO_PHONE_NUMBER: '+18885550000',
            TWILIO_STATUS_CALLBACK_URL: `  ${customCallback}  `,
        },
        getSupabaseFn: () => makeSupabaseMock(),
        fetchImpl,
    });
    const res2 = mockRes();
    await withMessagingService(signedRequest({ to: VALID_TO, body: 'Invite link', statusCallback: customCallback }), res2);
    assert.equal(res2.statusCode, 200);
    assert.deepEqual(res2.body, { ok: true, messageId: 'SM_test_001', sid: 'SM_test_001', status: 'queued' });
    const params2 = new URLSearchParams(calls[1].init.body);
    assert.equal(params2.get('To'), VALID_TO);
    assert.equal(params2.get('MessagingServiceSid'), 'MG_999');
    assert.equal(params2.get('From'), null);
    assert.equal(params2.get('StatusCallback'), customCallback);

    // Rejects mismatched callback URL when custom TWILIO_STATUS_CALLBACK_URL is configured
    const resBadCb = mockRes();
    await withMessagingService(signedRequest({ to: VALID_TO, body: 'Invite link', statusCallback: 'https://evil.example/api/webhooks/twilio-status' }), resBadCb);
    assert.equal(resBadCb.statusCode, 400);
    assert.equal(resBadCb.body.error, 'Invalid Status Callback URL');

    // Env resolution helper validates HTTPS + exact path and defaults safely
    assert.equal(resolveAllowedStatusCallbackUrl({ TWILIO_STATUS_CALLBACK_URL: ` ${customCallback} ` }), customCallback);
    assert.equal(resolveAllowedStatusCallbackUrl({ DIGEST_PUBLIC_BASE_URL: 'https://preview.smarter.poker/' }), 'https://preview.smarter.poker/api/webhooks/twilio-status');
    assert.equal(resolveAllowedStatusCallbackUrl({ TWILIO_STATUS_CALLBACK_URL: 'http://insecure.example/api/webhooks/twilio-status' }), DEFAULT_CALLBACK);
    assert.equal(resolveAllowedStatusCallbackUrl({ TWILIO_STATUS_CALLBACK_URL: 'https://smarter.poker/api/webhooks/other' }), DEFAULT_CALLBACK);
    assert.equal(resolveAllowedStatusCallbackUrl({}), DEFAULT_CALLBACK);
});

test('502 twilio_invalid_response when Twilio returns 2xx without a valid sid', async () => {
    for (const badBody of [{}, { sid: '' }, { sid: '   ' }, { sid: null }, { sid: 12345 }]) {
        const h = createCommanderSmsHandler({
            env: {
                SUPABASE_JWT_SECRET: TEST_JWT_SECRET,
                TWILIO_ACCOUNT_SID: 'AC123',
                TWILIO_AUTH_TOKEN: 'tok',
                TWILIO_PHONE_NUMBER: '+18885550000',
            },
            getSupabaseFn: () => makeSupabaseMock(),
            fetchImpl: async () => ({
                ok: true,
                status: 201,
                json: async () => badBody,
            }),
        });
        const res = mockRes();
        await h(signedRequest({ to: VALID_TO, body: 'Hello' }), res);
        assert.equal(res.statusCode, 502);
        assert.deepEqual(res.body, {
            ok: false,
            reason: 'twilio_invalid_response',
            error: 'SMS Provider Returned Invalid Response',
        });
    }
});

test('422 on Twilio 21211/21610/21614 (persisting 21610 opt-out), 503 on 20003/20005, and 502 on other errors without logging PII/body', async () => {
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
        const makeHandler = (fetchImpl, sbOpts = {}) => createCommanderSmsHandler({
            env: {
                SUPABASE_JWT_SECRET: TEST_JWT_SECRET,
                TWILIO_ACCOUNT_SID: 'AC123',
                TWILIO_AUTH_TOKEN: 'tok',
                TWILIO_PHONE_NUMBER: '+18885550000',
            },
            getSupabaseFn: () => makeSupabaseMock(sbOpts),
            fetchImpl,
        });

        // 21610 numeric and string -> 422 + best-effort newsletter_subscribers persistence
        for (const code of [21610, '21610']) {
            const upsertCalls = [];
            const h = makeHandler(async () => ({
                ok: false,
                status: 400,
                json: async () => ({ code, message: `Attempt to send to unsubscribed recipient ${VALID_TO}` }),
            }), { upsertCalls });
            const res = mockRes();
            await h(signedRequest({ to: VALID_TO, body: 'Token: secret-invite-token-xyz' }), res);
            assert.equal(res.statusCode, 422);
            assert.deepEqual(res.body, {
                ok: false,
                suppressed: true,
                reason: 'sms_suppressed',
                code: 21610,
                error: 'Recipient Phone Number Is Suppressed',
            });
            assert.equal(upsertCalls.length, 1);
            assert.equal(upsertCalls[0].payload.email, `sms:${VALID_TO}`);
            assert.equal(upsertCalls[0].payload.is_active, false);
            assert.equal(upsertCalls[0].payload.source, 'twilio_21610_refusal');
            assert.equal(JSON.stringify(res.body).includes(VALID_TO), false);
        }

        // 21610 persistence throw must never alter the 422 response
        const h21610ThrowPersist = makeHandler(async () => ({
            ok: false,
            status: 400,
            json: async () => ({ code: 21610, message: 'unsubscribed' }),
        }), { upsertThrows: true });
        const res21610PersistErr = mockRes();
        await h21610ThrowPersist(signedRequest({ to: VALID_TO, body: 'Hello' }), res21610PersistErr);
        assert.equal(res21610PersistErr.statusCode, 422);
        assert.equal(res21610PersistErr.body.code, 21610);

        // 21211 (invalid number) and 21614 (not SMS-capable) -> 422
        for (const code of [21211, 21614]) {
            const upsertCalls = [];
            const h = makeHandler(async () => ({
                ok: false,
                status: 400,
                json: async () => ({ code, message: `Invalid destination ${VALID_TO}` }),
            }), { upsertCalls });
            const res = mockRes();
            await h(signedRequest({ to: VALID_TO, body: 'Hello' }), res);
            assert.equal(res.statusCode, 422);
            assert.deepEqual(res.body, {
                ok: false,
                suppressed: true,
                reason: 'sms_suppressed',
                code,
                error: 'Recipient Phone Number Is Suppressed',
            });
            assert.equal(upsertCalls.length, 0);
        }

        // 20003 (auth error) and 20005 (account not active) -> 503 twilio_account_unavailable
        for (const code of [20003, 20005]) {
            const h = makeHandler(async () => ({
                ok: false,
                status: 401,
                json: async () => ({ code, message: 'Account auth/status error' }),
            }));
            const res = mockRes();
            await h(signedRequest({ to: VALID_TO, body: 'Hello' }), res);
            assert.equal(res.statusCode, 503);
            assert.deepEqual(res.body, {
                ok: false,
                reason: 'twilio_account_unavailable',
                code,
                error: 'SMS Provider Account Unavailable',
            });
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

test('resolveCommanderSmsSupabaseConfig enforces SUPABASE_SECRET_KEY precedence, rejects publishable keys, and trims values', () => {
    const validSecret = 'sb_secret_AbCdEfGhIjKlMnOpQrSt1234';
    const legacyKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.legacy';

    assert.deepEqual(
        resolveCommanderSmsSupabaseConfig({
            NEXT_PUBLIC_SUPABASE_URL: '  https://example.supabase.co  ',
            SUPABASE_SECRET_KEY: `  ${validSecret}\n`,
            SUPABASE_SERVICE_ROLE_KEY: legacyKey,
        }),
        { url: 'https://example.supabase.co', key: validSecret, source: 'secret' },
    );

    // Malformed or publishable SUPABASE_SECRET_KEY falls back to non-publishable legacy service key
    assert.deepEqual(
        resolveCommanderSmsSupabaseConfig({
            NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
            SUPABASE_SECRET_KEY: 'sb_publishable_not_a_secret_key_12345',
            SUPABASE_SERVICE_ROLE_KEY: ` ${legacyKey} `,
        }),
        { url: 'https://example.supabase.co', key: legacyKey, source: 'legacy' },
    );

    // Publishable legacy service key is rejected
    assert.deepEqual(
        resolveCommanderSmsSupabaseConfig({
            SUPABASE_URL: ' https://fallback.supabase.co ',
            SUPABASE_SERVICE_ROLE_KEY: 'sb_publishable_should_be_rejected_123',
        }),
        { url: 'https://fallback.supabase.co', key: '', source: 'none' },
    );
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
