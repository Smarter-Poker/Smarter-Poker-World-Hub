/**
 * GUARD: __tests__/commander-tournament-alerts-relay.test.mjs
 * Club Commander's tournament player reminders run on Open Claw through this
 * hub relay every five minutes (2026-12-14, Phase 6). Pins the CRON_SECRET
 * check, the relay ticket (purpose and exact empty body, verified the way
 * Commander verifies it), that no caller input reaches Commander, pass-through
 * of a failing status so it pages, and the dispatcher entries.
 */
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verifyRelayTicket } from '../src/lib/relayTicket.js';
import handler, { RELAY_PURPOSE_TOURNAMENT_ALERTS, config } from '../pages/api/internal/commander-tournament-alerts.js';

const root = path.resolve(import.meta.dirname, '..');
const dispatcher = fs.readFileSync(path.join(root, 'scripts', 'openclaw-cron-dispatcher.py'), 'utf8');

function call({ method = 'GET', auth, query = {}, body } = {}) {
  const req = { method, headers: auth ? { authorization: auth } : {}, query, body };
  const res = {
    statusCode: 200, headers: {}, body: undefined,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    status(code) { this.statusCode = code; return this; },
    json(b) { this.body = b; return this; },
  };
  return { req, res };
}

async function withEnv(fn) {
  const saved = { ...process.env };
  const realFetch = globalThis.fetch;
  try {
    process.env.CRON_SECRET = 'cron-secret-for-test';
    process.env.SUPABASE_JWT_SECRET = 'jwt-secret-for-test';
    await fn();
  } finally {
    globalThis.fetch = realFetch;
    process.env = saved;
  }
}

test('the purpose matches the one Commander verifies, and the route fits its time budget', () => {
  assert.equal(RELAY_PURPOSE_TOURNAMENT_ALERTS, 'commander-tournament-alerts');
  assert.equal(config.maxDuration, 30);
});

test('refuses without the CRON_SECRET bearer or with POST, and never calls Commander', async () => {
  await withEnv(async () => {
    let called = false;
    globalThis.fetch = async () => { called = true; throw new Error('no'); };
    const none = call();
    await handler(none.req, none.res);
    assert.equal(none.res.statusCode, 401);
    const wrong = call({ auth: 'Bearer nope' });
    await handler(wrong.req, wrong.res);
    assert.equal(wrong.res.statusCode, 401);
    const post = call({ method: 'POST', auth: 'Bearer cron-secret-for-test' });
    await handler(post.req, post.res);
    assert.equal(post.res.statusCode, 405);
    assert.equal(called, false);
  });
});

test('answers 503 without the ticket secret rather than calling Commander unsigned', async () => {
  await withEnv(async () => {
    delete process.env.SUPABASE_JWT_SECRET;
    let called = false;
    globalThis.fetch = async () => { called = true; throw new Error('no'); };
    const r = call({ auth: 'Bearer cron-secret-for-test' });
    await handler(r.req, r.res);
    assert.equal(r.res.statusCode, 503);
    assert.equal(called, false);
    assert.doesNotMatch(JSON.stringify(r.res.body), /jwt-secret-for-test|cron-secret-for-test/);
  });
});

test('signs the exact empty body, ignores caller input, and passes a failing run through', async () => {
  await withEnv(async () => {
    for (const upstreamStatus of [200, 500]) {
      let seen;
      globalThis.fetch = async (url, init) => {
        seen = { url, init };
        return { status: upstreamStatus, text: async () => JSON.stringify({ ok: upstreamStatus === 200, sent: 2 }) };
      };
      const r = call({ auth: 'Bearer cron-secret-for-test', query: { tournament: 'x' }, body: { payload: 'evil' } });
      await handler(r.req, r.res);
      assert.equal(r.res.statusCode, upstreamStatus);
      assert.equal(r.res.body.commander_status, upstreamStatus);
      assert.equal(r.res.body.relay, 'hub');
      assert.match(String(seen.url), /^https:\/\/commander\.smarter\.poker\/api\/internal\/tournament-alerts$/);
      assert.equal(seen.init.method, 'POST');
      assert.equal(seen.init.body, JSON.stringify({ payload: '' }));
      assert.equal(seen.init.headers.authorization, undefined);
      assert.doesNotMatch(JSON.stringify(seen.init.headers), /cron-secret-for-test|jwt-secret-for-test/);
      assert.doesNotMatch(JSON.stringify(r.res.body), /cron-secret-for-test|jwt-secret-for-test/);
      const v = verifyRelayTicket(seen.init.headers['x-relay-ticket'], 'jwt-secret-for-test', 'commander-tournament-alerts', '');
      assert.equal(v.ok, true);
      const wrongPurpose = verifyRelayTicket(seen.init.headers['x-relay-ticket'], 'jwt-secret-for-test', 'commander-tournament-watch', '');
      assert.equal(wrongPurpose.ok, false);
      const wrongBody = verifyRelayTicket(seen.init.headers['x-relay-ticket'], 'jwt-secret-for-test', 'commander-tournament-alerts', 'x');
      assert.equal(wrongBody.ok, false);
    }
  });
});

test('a timeout or unreachable Commander is a failure, not a success', async () => {
  await withEnv(async () => {
    globalThis.fetch = async () => { const e = new Error('aborted'); e.name = 'AbortError'; throw e; };
    const t = call({ auth: 'Bearer cron-secret-for-test' });
    await handler(t.req, t.res);
    assert.equal(t.res.statusCode, 504);
    globalThis.fetch = async () => { throw new Error('ECONNREFUSED'); };
    const u = call({ auth: 'Bearer cron-secret-for-test' });
    await handler(u.req, u.res);
    assert.equal(u.res.statusCode, 502);
  });
});

test('scheduled every five minutes, timed and critical in the dispatcher', () => {
  assert.match(dispatcher, /\('\/api\/internal\/commander-tournament-alerts',\s*dict\(minute='\*\/5'\)\)/);
  assert.match(dispatcher, /JOB_TIMEOUTS\s*=\s*\{[\s\S]*?'\/api\/internal\/commander-tournament-alerts':\s*45/);
  assert.match(dispatcher, /CRITICAL_JOBS\s*=\s*\{[\s\S]*?'\/api\/internal\/commander-tournament-alerts':\s*3/);
});
