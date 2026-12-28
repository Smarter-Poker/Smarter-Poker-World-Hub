/**
 * GitHub drops most scheduled runs of the Club Arena repository (December 27: 5 of 24 hourly production
 * audits, 5 of 24 hourly security audits). Open Claw keeps time and asks this route to start them.
 * The route starts a named check and can do nothing else.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test as nodeTest } from 'node:test';
import handler, { CHECKS } from '../pages/api/internal/scheduled-github-check.js';

const dispatcher = fs.readFileSync(new URL('../scripts/openclaw-cron-dispatcher.py', import.meta.url), 'utf8');
const route = '/api/internal/scheduled-github-check';
let sent;

/** Each case gets its own fake GitHub and fixture settings, and puts back what it found. */
const test = (name, run) => nodeTest(name, async () => {
  const realFetch = globalThis.fetch;
  const saved = { CRON_SECRET: process.env.CRON_SECRET, GH_PAT: process.env.GH_PAT };
  Object.assign(process.env, { CRON_SECRET: 'fixture-cron', GH_PAT: 'fixture-pat' });
  sent = [];
  globalThis.fetch = async (url, init) => (sent.push({ url, init }), { status: 204 });
  try {
    await run();
  } finally {
    globalThis.fetch = realFetch;
    for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
});

async function call({ check = 'production-integrity', secret = 'fixture-cron', method = 'GET' } = {}) {
  const res = {
    headers: {}, setHeader(k, v) { this.headers[k] = v; },
    status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; },
  };
  await handler({ method, query: { check }, headers: { authorization: `Bearer ${secret}` } }, res);
  return res;
}

test('each check sends exactly one repository_dispatch, and only the kind its workflow accepts', async () => {
  assert.deepEqual(Object.fromEntries(Object.entries(CHECKS).map(([k, v]) => [k, v.event_type])), {
    'production-integrity': 'audit-production-integrity',
    'schema-integrity': 'audit-schema-integrity',
    'estate-integrity': 'run-estate-integrity',
  });
  for (const check of Object.keys(CHECKS)) {
    sent = [];
    const res = await call({ check });
    assert.equal(res.code, 200);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].url, 'https://api.github.com/repos/Smarter-Software-PIQ/Smarter-Poker-Club-Arena/dispatches');
    assert.equal(sent[0].init.method, 'POST');
    const { repo: _repo, ...body } = CHECKS[check];
    assert.deepEqual(JSON.parse(sent[0].init.body), body);
  }
});

test('nothing outside the list, and nobody without the cron secret, starts anything', async () => {
  for (const check of ['publish-club-arena', 'constructor', '', undefined, ['production-integrity']]) {
    assert.equal((await call({ check: check ?? null })).code, 400);
  }
  assert.equal((await call({ secret: 'wrong' })).code, 401);
  assert.equal((await call({ method: 'DELETE' })).code, 405);
  delete process.env.CRON_SECRET;
  assert.equal((await call()).code, 503);
  assert.equal(sent.length, 0);
});

test('a refusal or silence from GitHub is a failure, is not retried, and never shows the credential', async () => {
  for (const fake of [async () => ({ status: 403 }), async () => ({ status: 200 }), async () => { throw new Error('fixture-pat'); }]) {
    let calls = 0;
    globalThis.fetch = async () => (calls += 1, fake());
    const res = await call();
    assert.equal(res.code, 502);
    assert.equal(calls, 1);
    assert.doesNotMatch(JSON.stringify(res.body), /fixture-pat/);
  }
  delete process.env.GH_PAT;
  assert.equal((await call()).code, 503);
});

test('Open Claw calls every check on time and pages when one cannot be started', () => {
  const jobs = dispatcher.slice(dispatcher.indexOf('\nALL_CRONS = ['), dispatcher.indexOf('\nOVERFLOW_CRONS = '));
  const critical = dispatcher.slice(dispatcher.indexOf('\nCRITICAL_JOBS = {'), dispatcher.indexOf('\n_critical_state = {}'));
  const cadence = { 'production-integrity': 'dict(minute=19)', 'schema-integrity': 'dict(minute=40)', 'estate-integrity': "dict(hour='*/4', minute=17)" };
  assert.deepEqual(Object.keys(cadence), Object.keys(CHECKS));
  for (const [check, when] of Object.entries(cadence)) {
    const entry = jobs.split('\n').filter((l) => l.includes(`'${route}?check=${check}'`));
    assert.equal(entry.length, 1, check);
    assert.ok(entry[0].includes(when), entry[0]);
    // A threshold and a runbook.
    assert.equal(critical.split(`'${route}?check=${check}':`).length - 1, 2, check);
  }
});
