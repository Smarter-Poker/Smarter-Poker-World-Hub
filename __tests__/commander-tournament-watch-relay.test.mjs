/**
 * GUARD: __tests__/commander-tournament-watch-relay.test.mjs
 * Club Commander's tournament watch runs on Open Claw through this hub relay
 * (2026-12-14): hourly live checks and a nightly closeout check. Pins the
 * CRON_SECRET check, the relay ticket (purpose and exact body, verified the way
 * Commander verifies it), pass-through of a failing status so it pages, and
 * the dispatcher entries.
 */
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verifyRelayTicket } from '../src/lib/relayTicket.js';
import { RELAY_PURPOSE_TOURNAMENT_WATCH } from '../src/lib/commanderTournamentWatchRelay.js';
import live from '../pages/api/internal/commander-tournament-watch-live.js';
import money from '../pages/api/internal/commander-tournament-watch-money.js';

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

test('the purpose matches the one Commander verifies', () => {
  assert.equal(RELAY_PURPOSE_TOURNAMENT_WATCH, 'commander-tournament-watch');
});

test('refuses without the CRON_SECRET bearer or with POST, and never calls Commander', async () => {
  await withEnv(async () => {
    let called = false;
    globalThis.fetch = async () => { called = true; throw new Error('no'); };
    for (const handler of [live, money]) {
      const wrong = call({ auth: 'Bearer nope' });
      await handler(wrong.req, wrong.res);
      assert.equal(wrong.res.statusCode, 401);
      const post = call({ method: 'POST', auth: 'Bearer cron-secret-for-test' });
      await handler(post.req, post.res);
      assert.equal(post.res.statusCode, 405);
    }
    assert.equal(called, false);
  });
});

test('signs each mode for its exact body and passes a failing check through as a failure', async () => {
  await withEnv(async () => {
    for (const [handler, mode, upstreamStatus] of [[live, 'live', 200], [money, 'money', 500]]) {
      let seen;
      globalThis.fetch = async (url, init) => {
        seen = { url, init };
        return { status: upstreamStatus, text: async () => JSON.stringify({ ok: upstreamStatus === 200, mode }) };
      };
      const ok = call({ auth: 'Bearer cron-secret-for-test' });
      await handler(ok.req, ok.res);
      assert.equal(ok.res.statusCode, upstreamStatus);
      assert.equal(ok.res.body.mode, mode);
      assert.match(String(seen.url), /\/api\/internal\/tournament-watch$/);
      const payload = JSON.parse(seen.init.body).payload;
      assert.equal(payload, JSON.stringify({ mode }));
      const v = verifyRelayTicket(seen.init.headers['x-relay-ticket'], 'jwt-secret-for-test', 'commander-tournament-watch', payload);
      assert.equal(v.ok, true);
      const wrongBody = verifyRelayTicket(seen.init.headers['x-relay-ticket'], 'jwt-secret-for-test', 'commander-tournament-watch', JSON.stringify({ mode: 'other' }));
      assert.equal(wrongBody.ok, false);
    }
  });
});

test('both modes are scheduled, timed and critical in the dispatcher', () => {
  assert.match(dispatcher, /\('\/api\/internal\/commander-tournament-watch-live',\s*dict\(minute=13\)\)/);
  assert.match(dispatcher, /\('\/api\/internal\/commander-tournament-watch-money',\s*dict\(hour=9, minute=29\)\)/);
  assert.match(dispatcher, /CRITICAL_JOBS\s*=\s*\{[\s\S]*?'\/api\/internal\/commander-tournament-watch-live':\s*2/);
  assert.match(dispatcher, /CRITICAL_JOBS\s*=\s*\{[\s\S]*?'\/api\/internal\/commander-tournament-watch-money':\s*1/);
});
