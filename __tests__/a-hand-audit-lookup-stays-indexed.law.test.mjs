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
import { auditParsedHands } from '../src/lib/training/handAuditEngine.js';
import { MIN_LOOKUPS, SLOW_MEAN_MS, SOLVER_LOOKUP_SOURCE, slowSolverLookupEvent, watchSolverLookups } from '../src/lib/training/solverLookupWatch.mjs';

const NOW = Date.parse('2027-01-01T01:05:00Z');
const slow = { lookups: 220, totalMs: 220 * 1057 };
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
      { persist: false, watchLookups: async (s) => { stats.push({ ...s }); } });
    assert.equal(stats.length, 1);
    assert.equal(stats[0].lookups, 2, 'the same decision twice is one lookup');
    assert.ok(stats[0].totalMs >= 0);
  }
});

test('a slow audit opens one alert a day for the production-alerts fleet', async () => {
  const sent = [];
  assert.equal(await watchSolverLookups(slow, { record: async (e) => { sent.push(...e); } }), true);
  assert.deepEqual([sent[0].source, sent[0].alertname, sent[0].status],
    [SOLVER_LOOKUP_SOURCE, 'HandAuditSolverLookupSlow', 'firing']);
  assert.match(sent[0].payload.summary, /averaged 1057 ms over 220 calls/);
  assert.equal(slowSolverLookupEvent(slow, NOW).event_key, slowSolverLookupEvent(slow, NOW + 3_600_000).event_key);
  assert.notEqual(slowSolverLookupEvent(slow, NOW).event_key, slowSolverLookupEvent(slow, NOW + 86_400_000).event_key);
});

test('the stored alert is addressed to the fleet', async () => {
  const { ALERT_TASK_ID } = await import('../src/lib/operationalAlerts.mjs');
  const saved = { fetch: globalThis.fetch, url: process.env.NEXT_PUBLIC_SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY };
  let body;
  try {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.test';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'fixture';
    globalThis.fetch = async (_url, init) => { body = JSON.parse(init.body); return new Response('[1]', { status: 200 }); };
    assert.equal(await watchSolverLookups(slow), true);
  } finally {
    globalThis.fetch = saved.fetch;
    for (const [name, value] of [['NEXT_PUBLIC_SUPABASE_URL', saved.url], ['SUPABASE_SERVICE_ROLE_KEY', saved.key]]) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
  }
  assert.equal(body.p_events[0].payload.target_task_id, ALERT_TASK_ID);
});

test('quick lookups and a small audit say nothing, and a store that refuses never fails the audit', async () => {
  const never = async () => { assert.fail('no alert is owed'); };
  assert.equal(await watchSolverLookups({ lookups: 300, totalMs: 300 * 60 }, { record: never }), false);
  assert.equal(await watchSolverLookups({ lookups: 300, totalMs: 300 * SLOW_MEAN_MS }, { record: never }), false);
  assert.equal(await watchSolverLookups({ lookups: MIN_LOOKUPS - 1, totalMs: 60_000 }, { record: never }), false);
  assert.equal(await watchSolverLookups({ lookups: 0, totalMs: 0 }, { record: never }), false);
  const quiet = console.error; console.error = () => {};
  try { assert.equal(await watchSolverLookups(slow, { record: async () => { throw new Error('down'); } }), false); }
  finally { console.error = quiet; }
});
