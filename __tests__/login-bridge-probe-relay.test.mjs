/**
 * GUARD: __tests__/login-bridge-probe-relay.test.mjs
 * The Open Claw probe reaches Commander through this hub relay with a
 * SUPABASE_JWT_SECRET-signed ticket, not a CRON_SECRET copy (2026-09-04, the
 * copy drifted on its first day). Pins the relay's bearer check, the ticket
 * header, and the shared vector that keeps the two ticket.js copies identical.
 */
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mintProbeTicket, verifyProbeTicket } from '../src/lib/probeTicket.js';
import handler from '../pages/api/internal/login-bridge-probe.js';

const root = path.resolve(import.meta.dirname, '..');
const relay = fs.readFileSync(path.join(root, 'pages', 'api', 'internal', 'login-bridge-probe.js'), 'utf8');
const dispatcher = fs.readFileSync(path.join(root, 'scripts', 'openclaw-cron-dispatcher.py'), 'utf8');

test('the relay checks the CRON_SECRET bearer exactly like cron-auth-probe, and signs a ticket', () => {
  // 2026-12-10: both probes judge the bearer with the cron routes' own check
  // (header only, constant time, unset secret refuses) instead of `!==`.
  assert.match(relay, /authorised = validateCronAuth\(req\);[\s\S]*?if \(!authorised\) \{\s*return res\.status\(401\)/);
  assert.match(fs.readFileSync(path.join(root, 'pages', 'api', 'internal', 'cron-auth-probe.js'), 'utf8'), /authorised = validateCronAuth\(req\);/);
  assert.doesNotMatch(relay, /auth !== `Bearer/);
  assert.match(relay, /'x-probe-ticket': mintProbeTicket\(ticketSecret\)/);
  assert.match(relay, /process\.env\.SUPABASE_JWT_SECRET/);
  assert.doesNotMatch(relay, /supabase-js/, 'no database client in the relay');
});

test('the dispatcher schedules the relay path and pages on it', () => {
  assert.match(dispatcher, /\('\/api\/internal\/login-bridge-probe',\s+dict\(minute=22\)\)/);
  assert.match(dispatcher, /CRITICAL_JOBS\s*=\s*\{[\s\S]*?'\/api\/internal\/login-bridge-probe':\s*2/);
  assert.doesNotMatch(dispatcher, /\('\/api\/commander\/internal\/login-bridge-probe'/, 'the direct commander path needed a CRON_SECRET copy');
});

test('the ticket vector matches Commander byte for byte', () => {
  // Pinned identically in smarter-poker-commander tests/unit/loginBridgeProbeRoute.test.js.
  const t = mintProbeTicket('k', 1700000000000);
  assert.equal(t, 'v1.1700000000000.9ae520ae96223798a843414cee48929719c33d937ec319ea13e13512a55bdfb1');
  assert.deepEqual(verifyProbeTicket(t, 'k', 1700000000000), { ok: true, ts: 1700000000000 });
  assert.deepEqual(verifyProbeTicket(t, 'k', 1700000000000 + 6 * 60 * 1000), { ok: false, reason: 'expired' });
  assert.deepEqual(verifyProbeTicket(t, 'x', 1700000000000), { ok: false, reason: 'bad_signature' });
});

function createMockRes() {
  const headers = {};
  let statusCode = 200;
  let jsonBody = null;
  let serialized = '';
  const res = {
    setHeader(k, v) {
      headers[String(k).toLowerCase()] = v;
    },
    status(code) {
      statusCode = code;
      return res;
    },
    json(payload) {
      jsonBody = payload;
      serialized = JSON.stringify(payload);
      return res;
    },
    getHeaders: () => headers,
    getStatus: () => statusCode,
    getJson: () => jsonBody,
    getSerialized: () => serialized,
  };
  return res;
}

test('the relay forwards incoming x-request-id, echoes x-commander-version, and keeps failed_checks first', async () => {
  const prevCron = process.env.CRON_SECRET;
  const prevJwt = process.env.SUPABASE_JWT_SECRET;
  const prevFetch = globalThis.fetch;
  process.env.CRON_SECRET = 'relay-test-cron-secret';
  process.env.SUPABASE_JWT_SECRET = 'relay-test-jwt-secret';

  const seenCalls = [];
  globalThis.fetch = async (url, opts) => {
    seenCalls.push({ url, opts });
    return {
      status: 500,
      headers: new Headers({ 'x-commander-version': 'cmd-sha-1234abcd' }),
      text: async () =>
        JSON.stringify({
          ok: false,
          failed: 1,
          failed_checks: ['staff-session/verify accepts the signed session (200) (status=500)'],
          passed: 18,
          version: '1234abcd',
        }),
    };
  };

  try {
    const req = {
      method: 'GET',
      headers: {
        authorization: 'Bearer relay-test-cron-secret',
        'x-request-id': 'req-trace-abc-999',
      },
    };
    const res = createMockRes();
    await handler(req, res);

    assert.equal(seenCalls.length, 1);
    assert.equal(seenCalls[0].opts.headers['x-request-id'], 'req-trace-abc-999');
    assert.ok(seenCalls[0].opts.headers['x-probe-ticket']?.startsWith('v1.'));

    assert.equal(res.getStatus(), 500);
    assert.equal(res.getHeaders()['x-request-id'], 'req-trace-abc-999');
    assert.equal(res.getHeaders()['x-commander-version'], 'cmd-sha-1234abcd');

    const body = res.getJson();
    assert.equal(body.relay, 'hub');
    assert.equal(body.commander_status, 500);
    assert.equal(body.request_id, 'req-trace-abc-999');

    // failed_checks must remain ahead of relay/commander_status/request_id in serialized JSON
    // so OpenClaw's 120-char alert snippet still sees failed_checks immediately.
    const raw = res.getSerialized();
    const fcIdx = raw.indexOf('"failed_checks"');
    const relayIdx = raw.indexOf('"relay"');
    const reqIdIdx = raw.indexOf('"request_id"');
    assert.ok(fcIdx > 0 && fcIdx < 60, `failed_checks should be near the start of JSON: ${raw}`);
    assert.ok(fcIdx < relayIdx && fcIdx < reqIdIdx, `failed_checks must precede relay metadata: ${raw}`);
  } finally {
    globalThis.fetch = prevFetch;
    if (prevCron === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prevCron;
    if (prevJwt === undefined) delete process.env.SUPABASE_JWT_SECRET;
    else process.env.SUPABASE_JWT_SECRET = prevJwt;
  }
});

test('the relay mints a UUID x-request-id when none is provided and omits x-commander-version when absent', async () => {
  const prevCron = process.env.CRON_SECRET;
  const prevJwt = process.env.SUPABASE_JWT_SECRET;
  const prevFetch = globalThis.fetch;
  process.env.CRON_SECRET = 'relay-test-cron-secret';
  process.env.SUPABASE_JWT_SECRET = 'relay-test-jwt-secret';

  const seenCalls = [];
  globalThis.fetch = async (url, opts) => {
    seenCalls.push({ url, opts });
    return {
      status: 200,
      headers: new Headers(),
      text: async () => JSON.stringify({ ok: true, passed: 20, failed: 0 }),
    };
  };

  try {
    const req = {
      method: 'GET',
      headers: {
        authorization: 'Bearer relay-test-cron-secret',
      },
    };
    const res = createMockRes();
    await handler(req, res);

    assert.equal(seenCalls.length, 1);
    const forwardedId = seenCalls[0].opts.headers['x-request-id'];
    assert.match(forwardedId, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
    assert.equal(res.getHeaders()['x-request-id'], forwardedId);
    assert.equal(res.getHeaders()['x-commander-version'], undefined);
    assert.equal(res.getJson().request_id, forwardedId);
    assert.equal(res.getJson().commander_status, 200);
    assert.equal(res.getJson().relay, 'hub');
  } finally {
    globalThis.fetch = prevFetch;
    if (prevCron === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prevCron;
    if (prevJwt === undefined) delete process.env.SUPABASE_JWT_SECRET;
    else process.env.SUPABASE_JWT_SECRET = prevJwt;
  }
});
