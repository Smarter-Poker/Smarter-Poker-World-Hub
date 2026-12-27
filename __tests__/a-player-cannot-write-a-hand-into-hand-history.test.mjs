/**
 * Security lane W2-D (2026-12-10): POST /api/poker/engine/hand-history wrote a
 * caller-built row into the live Club Arena `hand_history` table (any
 * table_id, any players, winners and pot, as long as the caller listed
 * themselves) and then settled arena referral grants for every account the
 * caller named. hand_history drives club member stats, position stats, daily
 * missions, achievements and the "has played a hand" referral test.
 *
 * The route now answers GET only. A write is refused with 405 before any
 * sign-in or database work, and GET still returns only the caller's own hands.
 *
 * Shown failing on the old code with
 *   H2_SOURCE_ROOT=<origin/main checkout> node --experimental-vm-modules --test <this file>
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ON_FIXED_SOURCE, ROOT, SOURCE_ROOT, fakeReq, fakeRes, loadRoute } from './helpers/admin-second-factor-harness.mjs';

const ME = '33333333-3333-4333-8333-333333333333';
const VICTIM = '44444444-4444-4444-8444-444444444444';

function recordingDb() {
  const calls = [];
  const builder = (table) => {
    const chain = {
      table,
      ops: [],
      select(...a) { this.ops.push(['select', ...a]); return this; },
      insert(...a) { calls.push({ table, op: 'insert', row: a[0] }); this.ops.push(['insert', ...a]); return this; },
      eq(...a) { this.ops.push(['eq', ...a]); return this; },
      contains(...a) { this.ops.push(['contains', ...a]); return this; },
      order() { return this; },
      range() { return this; },
      then(resolve) { calls.push({ table, op: 'read', ops: this.ops }); return resolve({ data: [], error: null, count: 0 }); },
    };
    return chain;
  };
  return {
    calls,
    from: (table) => builder(table),
    rpc: async (name, args) => { calls.push({ op: 'rpc', name, args }); return { data: null, error: null }; },
  };
}

async function load(db, signedIn = ME) {
  const doubles = {
    '../../../../src/lib/serverAuth': {
      getServerUserWithFallback: async () => (signedIn ? { user: { id: signedIn }, error: null } : { user: null, error: { message: 'no' } }),
    },
    '../../../../src/lib/supabaseServerClient': { createClient: () => db },
    '../../../../src/lib/apiErrorHandler': { reportApiError: () => {} },
    '../../../../src/lib/club-arena/handHistoryForViewer.mjs': { maskHandRowsForViewer: async (_db, rows) => ({ rows }) },
    '../../../../src/lib/gates/serverFeatureGate': { readVipEntitlement: async () => ({ state: 'vip' }) },
    // Present only in the old source; kept so the old file links and the
    // failing-before run reports the real defect rather than a link error.
    '../../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: { write: {} } },
    '../../../../src/lib/growth/growthServer.mjs': {
      settleArenaReferrals: async (_db, id) => { db.calls.push({ op: 'settle', id }); return { ok: true }; },
    },
  };
  return loadRoute('pages/api/poker/engine/hand-history.js', { doubles });
}

const forgedHand = {
  handNumber: 1,
  players: [{ userId: ME, seat: 0, stack: 100 }, { userId: VICTIM, seat: 1, stack: 0 }],
  winners: [{ userId: ME, amount: 1_000_000 }],
  potTotal: 1_000_000,
};

test('a signed-in player cannot insert a hand or settle referrals through the route (FAILS before the fix)', async () => {
  const db = recordingDb();
  const route = await load(db);
  const res = fakeRes();
  await route.default(fakeReq({ method: 'POST', headers: { authorization: 'Bearer t' }, body: { tableId: 'any-table', hand: forgedHand } }), res);
  assert.equal(res.statusCode, 405);
  assert.equal(res.headers.allow, 'GET');
  assert.deepEqual(db.calls.filter((c) => c.op === 'insert'), [], 'no hand_history row is written');
  assert.deepEqual(db.calls.filter((c) => c.op === 'settle' || c.op === 'rpc'), [], 'no referral is settled for anyone');
});

test('every write method is refused before sign-in is even read', async () => {
  for (const method of ['PUT', 'PATCH', 'DELETE']) {
    const db = recordingDb();
    const route = await load(db, null);
    const res = fakeRes();
    await route.default(fakeReq({ method, body: { tableId: 't', hand: forgedHand } }), res);
    assert.equal(res.statusCode, 405, method);
    assert.deepEqual(db.calls, [], `${method} touches nothing`);
  }
});

test('GET still answers only the signed-in player\'s own hands', async () => {
  if (!ON_FIXED_SOURCE) return;
  const db = recordingDb();
  const route = await load(db);
  const res = fakeRes();
  await route.default(fakeReq({ method: 'GET', headers: { authorization: 'Bearer t' }, query: { tableId: 'table-1' } }), res);
  assert.equal(res.statusCode, 200);
  const read = db.calls.find((c) => c.op === 'read' && c.table === 'hand_history');
  assert.ok(read, 'hand_history was read');
  assert.ok(read.ops.some(([op, col, val]) => op === 'contains' && col === 'players' && String(val).includes(ME)), 'scoped to the caller');

  const unsigned = fakeRes();
  await route.default(fakeReq({ method: 'GET', query: { tableId: 'table-1' } }), unsigned);
  assert.equal(unsigned.statusCode, 401);
});

test('the route source carries no insert into hand_history and no referral settlement', () => {
  if (!ON_FIXED_SOURCE) return;
  const source = readFileSync(join(ROOT, 'pages/api/poker/engine/hand-history.js'), 'utf8');
  assert.doesNotMatch(source, /\.insert\(/);
  assert.doesNotMatch(source, /settleArenaReferrals/);
  void SOURCE_ROOT;
});
