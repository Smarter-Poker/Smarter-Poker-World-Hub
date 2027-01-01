// A HAND AUDIT'S SOLVER LOOKUP STAYS INDEXED, AND A SLOW ONE IS REPORTED (2027-01-01).
//
// The comment beside the lookup said "indexed solver signature". There was no
// index: each of an audit's hundreds of lookups read the whole question cache, and
// nothing reported it because the answers were right. The index is
// training_question_cache_solver_node_idx (Club Arena migration 20270101011222) on
// exactly the three keys below. A key added here without the index, or a key
// dropped, is what this refuses.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditParsedHands, MIN_WATCHED_LOOKUPS, SLOW_LOOKUP_MEAN_MS, SOLVER_LOOKUP_SOURCE, watchSolverLookups,
} from '../src/lib/training/handAuditEngine.js';
import { ALERT_TASK_ID } from '../src/lib/operationalAlerts.mjs';

const NOW = Date.parse('2027-01-01T01:05:00Z');
const slow = { lookups: 220, totalMs: 220 * 1057 };
const quick = { lookups: 300, totalMs: 300 * 60 };
const hand = (id, potBeforeBB) => ({
  id, format: 'cash', variant: 'holdem', gameType: 'nlh', tableSize: 6,
  hero: { id: 'hero', position: 'BTN', holeCards: ['Jh', 'Th'], stack: 100 },
  players: [{ id: 'hero', position: 'BTN', stack: 100 }, { id: 'villain', position: 'BB', stack: 100 }],
  streets: { preflop: { actions: [] },
    flop: { board: ['As', 'Ks', '2d'], actions: [{ isHero: true, action: 'check', amount: 0, potBeforeBB }] } },
});

// No row is a valid answer: only what the lookup asked for is under test.
function database(asked, { fail = false } = {}) {
  return { from(table) {
    const json = [];
    const q = { eq(column) { if (column.includes('->')) json.push(column); return q; },
      async limit() {
        if (table === 'training_question_cache') asked.push(json);
        return fail ? { data: null, error: new Error('refused') } : { data: [], error: null };
      },
      async maybeSingle() { return { data: null, error: null }; } };
    for (const m of ['select', 'like', 'in', 'order', 'contains', 'gte', 'lte', 'or', 'not', 'is', 'range']) q[m] = () => q;
    return q;
  } };
}

test('the lookup filters on exactly the three keys the index holds', async () => {
  const asked = [];
  await auditParsedHands(database(asked), 'hero', [hand('a', 6)], { persist: false, watchLookups: async () => {} });
  assert.deepEqual(asked, [[
    'question_data->scenario->>street',
    'question_data->scenario->>heroPosition',
    'question_data->scenario->>heroHand',
  ]]);
});

test('an audit reports how many lookups it made and how long they took, failed ones too', async () => {
  for (const fail of [false, true]) {
    const stats = [];
    await auditParsedHands(database([], { fail }), 'hero', [hand('a', 6), hand('b', 7), hand('c', 7)],
      { persist: false, watchLookups: async (_db, s) => { stats.push({ ...s }); } });
    assert.equal(stats.length, 1);
    assert.equal(stats[0].lookups, 2, 'the same decision twice is one lookup');
    assert.ok(stats[0].totalMs >= 0);
  }
});

/** The alert store's open rows for this source. */
const store = (open = [], error = null) => ({ from(table) {
  assert.equal(table, 'operational_alert_events');
  const q = { then: (done) => done({ data: error ? null : open, error }) };
  for (const m of ['select', 'eq', 'in', 'limit']) q[m] = () => q;
  return q;
} });
const watching = async (stats, open, error) => {
  const sent = [];
  await watchSolverLookups(store(open, error), stats, { nowMs: NOW, record: async (events) => { sent.push(...events); } });
  return sent;
};

test('slow lookups are one open alert until an audit is quick again', async () => {
  const [fired, ...more] = await watching(slow);
  assert.equal(more.length, 0);
  assert.deepEqual([fired.source, fired.alertname, fired.status], [SOLVER_LOOKUP_SOURCE, 'HandAuditSolverLookupSlow', 'firing']);
  assert.match(fired.payload.summary, /averaged 1057 ms over 220 calls/);
  const open = [{ id: 7, alertname: fired.alertname, payload: fired.payload }];
  assert.deepEqual(await watching(slow, open), [], 'still slow is not a second alert');
  const [closed] = await watching(quick, open);
  assert.deepEqual([closed.status, closed.payload.resolves_event_ids], ['resolved', [7]]);
});

test('quick lookups and a small audit say nothing', async () => {
  assert.deepEqual(await watching(quick), []);
  assert.deepEqual(await watching({ lookups: 300, totalMs: 300 * SLOW_LOOKUP_MEAN_MS }), []);
  const open = [{ id: 7, alertname: 'HandAuditSolverLookupSlow', payload: { subject: 'hand audit solver lookup' } }];
  assert.deepEqual(await watching({ lookups: MIN_WATCHED_LOOKUPS - 1, totalMs: 60_000 }, open), []);
  assert.deepEqual(await watching({ lookups: 0, totalMs: 0 }, open), []);
});

test('the stored alert is addressed to the fleet', async () => {
  const saved = { fetch: globalThis.fetch, url: process.env.NEXT_PUBLIC_SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY };
  let body;
  try {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.test';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'fixture';
    globalThis.fetch = async (_url, init) => { body = JSON.parse(init.body); return new Response('[1]', { status: 200 }); };
    assert.equal(await watchSolverLookups(store(), slow), 1);
  } finally {
    globalThis.fetch = saved.fetch;
    for (const [name, value] of [['NEXT_PUBLIC_SUPABASE_URL', saved.url], ['SUPABASE_SERVICE_ROLE_KEY', saved.key]]) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
  }
  assert.equal(body.p_events[0].payload.target_task_id, ALERT_TASK_ID);
});

test('a store that cannot be read or written never fails the audit', async () => {
  const quiet = console.error; console.error = () => {};
  try {
    assert.deepEqual(await watching(slow, [], new Error('down')), []);
    assert.equal(await watchSolverLookups(store(), slow, { record: async () => { throw new Error('down'); } }), 0);
  } finally { console.error = quiet; }
});
