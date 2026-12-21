/**
 * GUARD: __tests__/commander-cashier-jobs-relay.test.mjs
 * Club Commander's cashier probe (hourly) and cage reconciliation (nightly) run
 * on Open Claw through this hub relay (2026-12-18). Pins the CRON_SECRET check,
 * the probe ticket Commander verifies, pass-through of a failing status so it
 * pages, and the dispatcher entries.
 */
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verifyProbeTicket } from '../src/lib/probeTicket.js';
import { relayCommanderCashierJob } from '../src/lib/commanderCashierJobRelay.js';
import probe from '../pages/api/internal/commander-cashier-probe.js';
import reconciliation from '../pages/api/internal/commander-cage-reconciliation.js';

const dispatcher = fs.readFileSync(path.join(import.meta.dirname, '..', 'scripts', 'openclaw-cron-dispatcher.py'), 'utf8');
const JOBS = [[probe, 'cashier-probe'], [reconciliation, 'cage-reconciliation']];

function call({ method = 'GET', auth } = {}) {
  const res = {
    statusCode: 200, headers: {}, body: undefined,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    status(code) { this.statusCode = code; return this; },
    json(b) { this.body = b; return this; },
  };
  return { req: { method, headers: auth ? { authorization: auth } : {} }, res };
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

test('refuses without the CRON_SECRET bearer or with POST, and never calls Commander', async () => {
  await withEnv(async () => {
    let called = false;
    globalThis.fetch = async () => { called = true; throw new Error('no'); };
    for (const [handler] of JOBS) {
      for (const auth of [undefined, 'Bearer nope']) {
        const c = call({ auth });
        await handler(c.req, c.res);
        assert.equal(c.res.statusCode, 401);
      }
      const post = call({ method: 'POST', auth: 'Bearer cron-secret-for-test' });
      await handler(post.req, post.res);
      assert.equal(post.res.statusCode, 405);
    }
    assert.equal(called, false);
  });
});

test('calls the right Commander job with a ticket Commander accepts, and passes its status through', async () => {
  await withEnv(async () => {
    for (const [handler, job] of JOBS) {
      for (const status of [200, 500]) {
        let seen;
        globalThis.fetch = async (url, init) => {
          seen = { url: String(url), init };
          return { status, text: async () => JSON.stringify({ ok: status === 200, failure_code: 'REGISTER_FAILED' }) };
        };
        const c = call({ auth: 'Bearer cron-secret-for-test' });
        await handler(c.req, c.res);
        assert.equal(seen.url, `https://commander.smarter.poker/api/internal/${job}`);
        assert.equal(verifyProbeTicket(seen.init.headers['x-probe-ticket'], 'jwt-secret-for-test').ok, true);
        assert.equal(c.res.statusCode, status);
        assert.equal(c.res.body.failure_code, 'REGISTER_FAILED');
      }
    }
  });
});

test('an unreachable Commander is a failure, never a pass, and an unknown job cannot be relayed', async () => {
  await withEnv(async () => {
    globalThis.fetch = async () => { throw new Error('down'); };
    const c = call({ auth: 'Bearer cron-secret-for-test' });
    await probe(c.req, c.res);
    assert.equal(c.res.statusCode, 502);
    await assert.rejects(() => relayCommanderCashierJob(c.req, c.res, '../admin'));
  });
});

test('both jobs are scheduled, timed, critical and name their runbook', () => {
  assert.match(dispatcher, /\('\/api\/internal\/commander-cashier-probe',\s*dict\(minute=42\)\)/);
  assert.match(dispatcher, /\('\/api\/internal\/commander-cage-reconciliation',\s*dict\(hour=11, minute=10\)\)/);
  for (const job of ['cashier-probe', 'cage-reconciliation']) {
    const name = `'/api/internal/commander-${job}'`;
    assert.equal(dispatcher.split(`${name}:`).length - 1, 3, `${job}: timeout, critical threshold and runbook`);
  }
});
