// A DATABASE CALL CANCELLED AT ITS TIME LIMIT REACHES THE ALERT STORE (2026-12-31).
//
// Trivia's championship standings were cancelled on every request for eleven
// hours and nobody was told: the route logs to the console, and the near-limit
// watch reads statistics that leave out a statement that never finished.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calledFunction, withCancelledCallAlert } from '../src/lib/ops/cancelledCallAlert.mjs';
import { watchScheduledJobs } from '../src/lib/ops/scheduledJobWatch.mjs';
import { ALERT_TASK_ID, withDestination } from '../src/lib/operationalAlerts.mjs';

const RPC = 'https://x.supabase.co/rest/v1/rpc/slow_fn';
const NOW = Date.parse('2026-12-31T07:00:00Z');
const answer = (status, body) => async () => new Response(JSON.stringify(body), { status });
const cancelled = answer(500, { code: '57014', message: 'canceling statement due to statement timeout' });

function client(base, record) {
  const events = [];
  const seen = new Set();
  const call = withCancelledCallAlert(base, { now: () => NOW, seen,
    record: record || (async (e) => { events.push(...e); }) });
  return { call, events };
}

test('a cancelled call files one event for its function and hands back the same answer', async () => {
  const { call, events } = client(cancelled);
  const response = await call(RPC, { method: 'POST' });
  assert.equal(response.status, 500);
  assert.equal((await response.json()).code, '57014', 'the caller can still read the body');
  await call(RPC);
  assert.equal(events.length, 1, 'once a day for one function from one server');
  assert.equal(events[0].event_key, 'DatabaseCallCancelled:slow_fn:2026-12-31');
  assert.equal(events[0].status, 'firing');
  assert.equal(withDestination(events[0].payload).target_task_id, ALERT_TASK_ID);
});

test('nobody waits for the report, and the platform is asked to let it finish', async () => {
  let finish;
  const kept = [];
  const call = withCancelledCallAlert(cancelled, { now: () => NOW, seen: new Set(), defer: (work) => kept.push(work),
    record: () => new Promise((resolve) => { finish = resolve; }) });
  const started = Date.now();
  assert.equal((await call(RPC)).status, 500, 'answered while the store has not');
  assert.ok(Date.now() - started < 1000);
  assert.equal(kept.length, 1);
  finish();
  await kept[0];

  const asked = [];
  const key = Symbol.for('@vercel/request-context');
  globalThis[key] = { get: () => ({ waitUntil: (work) => asked.push(work) }) };
  try { await withCancelledCallAlert(cancelled, { now: () => NOW, seen: new Set(), record: async () => {} })(RPC); } finally { delete globalThis[key]; }
  assert.equal(asked.length, 1, 'on Vercel the function stays awake for it');
});

test('nothing else files an event', async () => {
  for (const [base, url] of [
    [answer(200, { code: '57014' }), RPC],
    [answer(500, { code: 'P0001' }), RPC],
    [answer(500, { code: '57014' }), 'https://x.supabase.co/rest/v1/profiles?id=eq.1'],
    [async () => new Response('<html>', { status: 500 }), RPC],
  ]) {
    const { call, events } = client(base);
    const response = await call(url);
    assert.ok(response.status);
    assert.deepEqual(events, []);
  }
});

test('a store that is down never changes the answer, and the next call reports again', async () => {
  let tries = 0;
  const { call } = client(cancelled, async () => { tries += 1; throw new Error('down'); });
  const quiet = console.error;
  console.error = () => {};
  try {
    assert.equal((await call(RPC)).status, 500);
    await new Promise((resolve) => { setImmediate(resolve); });
    assert.equal((await call(RPC)).status, 500);
    await new Promise((resolve) => { setImmediate(resolve); });
  } finally {
    console.error = quiet;
  }
  assert.equal(tries, 2);
});

test('a network failure is thrown to the caller as before', async () => {
  const { call, events } = client(async () => { throw new TypeError('fetch failed'); });
  await assert.rejects(call(RPC), /fetch failed/);
  assert.deepEqual(events, []);
});

test('the function is read from a string, a URL and a Request', () => {
  assert.equal(calledFunction(RPC), 'slow_fn');
  assert.equal(calledFunction(new URL(`${RPC}?a=1`)), 'slow_fn');
  assert.equal(calledFunction(new Request(RPC)), 'slow_fn');
  assert.equal(calledFunction('https://x.supabase.co/auth/v1/user'), null);
});

test('every server client reports', () => {
  const source = readFileSync(new URL('../src/lib/supabaseServerClient.js', import.meta.url), 'utf8');
  assert.equal(source.match(/sharedCreateClient\(url, \w+, reporting\(options\)\)/g)?.length, 2);
  assert.equal(source.match(/sharedCreateClient\(url/g).length, 2, 'no client is built without it');
});

test('the job watch closes a cancelled call after a quiet day, and not before', async () => {
  const hours = (n) => new Date(NOW - n * 3_600_000).toISOString();
  const rows = [
    { id: 7, alertname: 'DatabaseCallCancelled', payload: { subject: 'slow_fn' }, last_received_at: hours(23) },
    { id: 8, alertname: 'DatabaseCallCancelled', payload: { subject: 'mended_fn' }, last_received_at: hours(25) },
    { id: 9, alertname: 'SomebodyElses', payload: { subject: 'x' }, last_received_at: hours(99) },
  ];
  const filters = [];
  const query = {
    select: () => query, eq: () => query,
    in: (column, values) => { filters.push([column, values]); return query; },
    limit: async () => ({ data: rows.filter((r) => filters.every(([c, v]) => c !== 'alertname' || v.includes(r.alertname))) }),
  };
  const recorded = [];
  await watchScheduledJobs({ rpc: async () => ({ data: { success: true, failing: [], near_limit: [] } }), from: () => query },
    { nowMs: NOW, record: async (e) => recorded.push(...e) });
  assert.deepEqual(recorded.map((e) => [e.status, e.payload.subject, e.payload.resolves_event_ids]), [['resolved', 'mended_fn', [8]]]);
});
