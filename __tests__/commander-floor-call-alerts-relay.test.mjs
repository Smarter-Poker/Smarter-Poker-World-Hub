/**
 * GUARD: __tests__/commander-floor-call-alerts-relay.test.mjs
 * Club Commander's urgent floor call phone alerts are swept every minute by
 * Open Claw through this hub relay (2026-12-11). Pins the CRON_SECRET check,
 * the relay ticket (purpose and exact body, verified the way Commander
 * verifies it), and the every-minute dispatcher entry.
 */
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verifyRelayTicket } from '../src/lib/relayTicket.js';
import handler, { RELAY_PURPOSE_FLOOR_CALL_ALERTS } from '../pages/api/internal/commander-floor-call-alerts.js';
import memberMessagesHandler, { RELAY_PURPOSE_MEMBER_MESSAGES } from '../pages/api/internal/commander-member-messages.js';

const root = path.resolve(import.meta.dirname, '..');
const dispatcher = fs.readFileSync(path.join(root, 'scripts', 'openclaw-cron-dispatcher.py'), 'utf8');

function call({ method = 'GET', auth } = {}) {
  const req = { method, headers: auth ? { authorization: auth } : {} };
  const res = {
    statusCode: 200, headers: {}, body: undefined,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    status(code) { this.statusCode = code; return this; },
    json(b) { this.body = b; return this; },
  };
  return { req, res };
}

test('the purpose matches the one Commander verifies', () => {
  assert.equal(RELAY_PURPOSE_FLOOR_CALL_ALERTS, 'commander-floor-call-alerts');
});

test('refuses without the CRON_SECRET bearer and never calls Commander', async () => {
  const saved = { ...process.env };
  const realFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => { called = true; throw new Error('no'); };
  try {
    process.env.CRON_SECRET = 'cron-secret-for-test';
    process.env.SUPABASE_JWT_SECRET = 'jwt-secret-for-test';
    const wrong = call({ auth: 'Bearer nope' });
    await handler(wrong.req, wrong.res);
    assert.equal(wrong.res.statusCode, 401);
    const post = call({ method: 'POST', auth: 'Bearer cron-secret-for-test' });
    await handler(post.req, post.res);
    assert.equal(post.res.statusCode, 405);
    assert.equal(called, false);
  } finally {
    globalThis.fetch = realFetch;
    process.env = saved;
  }
});

test('posts a relay ticket Commander accepts for this purpose and body, and returns its answer', async () => {
  const saved = { ...process.env };
  const realFetch = globalThis.fetch;
  let seen;
  globalThis.fetch = async (url, init) => {
    seen = { url, init };
    return new Response(JSON.stringify({ ok: true, sent: 2 }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  try {
    process.env.CRON_SECRET = 'cron-secret-for-test';
    process.env.SUPABASE_JWT_SECRET = 'jwt-secret-for-test';
    delete process.env.COMMANDER_FLOOR_CALL_ALERTS_URL;
    const { req, res } = call({ auth: 'Bearer cron-secret-for-test' });
    await handler(req, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.sent, 2);
    assert.equal(res.body.relay, 'hub');
    assert.equal(seen.url, 'https://commander.smarter.poker/api/internal/floor-call-alerts');
    assert.equal(seen.init.method, 'POST');
    const payload = JSON.parse(seen.init.body).payload;
    assert.equal(payload, '');
    const ticket = seen.init.headers['x-relay-ticket'];
    assert.equal(verifyRelayTicket(ticket, 'jwt-secret-for-test', 'commander-floor-call-alerts', payload).ok, true);
    assert.equal(verifyRelayTicket(ticket, 'jwt-secret-for-test', 'commander-weekly-owner-report', payload).ok, false);
  } finally {
    globalThis.fetch = realFetch;
    process.env = saved;
  }
});

test('the dispatcher runs the relay every minute and pages when it keeps failing', () => {
  assert.match(dispatcher, /\('\/api\/internal\/commander-floor-call-alerts',\s+dict\(minute='\*'\)\)/);
  assert.match(dispatcher, /CRITICAL_JOBS\s*=\s*\{[\s\S]*?'\/api\/internal\/commander-floor-call-alerts':\s*5/);
});

test('commander-member-messages relay enforces CRON_SECRET, signs purpose-bound ticket, and is scheduled hourly at :37', async () => {
  assert.equal(RELAY_PURPOSE_MEMBER_MESSAGES, 'commander-member-messages');
  const saved = { ...process.env };
  const realFetch = globalThis.fetch;
  let seen = null;
  globalThis.fetch = async (url, init) => {
    seen = { url, init };
    return new Response(JSON.stringify({ ok: true, sent: 4, suppressed_rg: 1 }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };
  try {
    process.env.CRON_SECRET = 'cron-secret-for-test';
    process.env.SUPABASE_JWT_SECRET = 'jwt-secret-for-test';
    delete process.env.COMMANDER_MEMBER_MESSAGES_URL;

    const unauth = call({ auth: 'Bearer wrong' });
    await memberMessagesHandler(unauth.req, unauth.res);
    assert.equal(unauth.res.statusCode, 401);
    assert.equal(seen, null);

    const post = call({ method: 'POST', auth: 'Bearer cron-secret-for-test' });
    await memberMessagesHandler(post.req, post.res);
    assert.equal(post.res.statusCode, 405);
    assert.equal(seen, null);

    const ok = call({ auth: 'Bearer cron-secret-for-test' });
    await memberMessagesHandler(ok.req, ok.res);
    assert.equal(ok.res.statusCode, 200);
    assert.equal(ok.res.body.sent, 4);
    assert.equal(ok.res.body.suppressed_rg, 1);
    assert.equal(ok.res.body.relay, 'hub');
    assert.equal(seen.url, 'https://commander.smarter.poker/api/internal/member-messages');
    const payload = JSON.parse(seen.init.body).payload;
    assert.equal(payload, '');
    const ticket = seen.init.headers['x-relay-ticket'];
    assert.equal(verifyRelayTicket(ticket, 'jwt-secret-for-test', 'commander-member-messages', payload).ok, true);
    assert.equal(verifyRelayTicket(ticket, 'jwt-secret-for-test', 'commander-floor-call-alerts', payload).ok, false);
  } finally {
    globalThis.fetch = realFetch;
    process.env = saved;
  }

  assert.match(dispatcher, /\('\/api\/internal\/commander-member-messages',\s+dict\(minute=37\)\)/);
  assert.match(dispatcher, /JOB_TIMEOUTS\s*=\s*\{[\s\S]*?'\/api\/internal\/commander-member-messages':\s*90/);
  assert.match(dispatcher, /CRITICAL_JOBS\s*=\s*\{[\s\S]*?'\/api\/internal\/commander-member-messages':\s*3/);
});
