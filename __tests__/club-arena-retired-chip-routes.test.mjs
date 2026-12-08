/**
 * Executes the real POST /api/club-arena/transfer-chips and table-chips
 * handlers (helpers/route-harness.mjs). No network, no credentials.
 * Run: node --experimental-vm-modules --test __tests__/club-arena-retired-chip-routes.test.mjs
 *
 * WHY (security review F4.5 and F4.6, 2026-12-08). Both routes were retired in
 * practice (no first-party client calls either) but still ran:
 *   - transfer-chips moved chips between any two active members as the service
 *     role, outside the cashier's role and downline rules;
 *   - table-chips "unlock" never read the retired database function's answer,
 *     so it wrote a table_unlock history row for chips that never moved and
 *     answered success.
 * They are now tombstones: 410 for every request, with no database client.
 * The stubs below are complete enough for the OLD handlers to run, so with
 * ROUTE_SOURCE_REF=origin/main these tests show the transfer and the false
 * history row happening.
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import * as clubDataAuthorization from '../src/lib/club-arena/clubDataAuthorization.mjs';
import { fakeDb, fakeRes, loadRoute, ROOT } from './helpers/route-harness.mjs';

const CLUB = 'c0000000-0000-4000-8000-000000000001';
const TABLE = 'e0000000-0000-4000-8000-000000000001';
const PLAYER = 'a0000000-0000-4000-8000-000000000001';
const FRIEND = 'b0000000-0000-4000-8000-000000000002';

function world() {
  return fakeDb(
    {
      club_members: [
        { club_id: CLUB, user_id: PLAYER, role: 'player', status: 'active', chip_balance: 5000 },
        { club_id: CLUB, user_id: FRIEND, role: 'player', status: 'active', chip_balance: 0 },
      ],
      table_sessions: [],
      chip_transactions: [],
    },
    {
      rpc: {
        fn_transfer_chips: async () => ({ data: { success: true, from_balance: 4000, to_balance: 1000 }, error: null }),
        unlock_chips_from_table: async () => ({ data: { success: false, error: 'unlock_chips_from_table_retired' }, error: null }),
      },
    },
  );
}

async function post(routePath, body) {
  const db = world();
  const audits = [];
  const route = await loadRoute(routePath, {
    imports: {
      serverAuth: { getServerUserWithFallback: async () => ({ user: { id: PLAYER }, error: null }) },
      clubDataAuthorization,
      supabaseServerClient: { createClient: () => db },
      'settlement-lock': { checkSettlementLock: async () => ({ locked: false }), sendLockedResponse() {} },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {} } },
      notify: { notifyUser: async () => {} },
      apiErrorHandler: { reportApiError() {} },
    },
    requires: {
      idempotency: { checkIdempotency: () => false, cacheResponse() {} },
      auditLogger: { logAudit: async (_db, entry) => { audits.push(entry); }, extractIP: () => '203.0.113.1' },
      velocityCheck: { checkVelocity: async () => ({ passed: true }) },
    },
    globals: { process: { env: { SUPABASE_SERVICE_ROLE_KEY: 'test-only' } } },
  });
  const res = fakeRes();
  await route.default({ method: 'POST', headers: { authorization: 'Bearer test', 'content-type': 'application/json' }, body, query: {} }, res);
  return { res, db, audits };
}

test('restricted: a plain player calling transfer-chips gets 410 and no chips move', async () => {
  const { res, db } = await post('pages/api/club-arena/transfer-chips.js', { clubId: CLUB, toUserId: FRIEND, amount: 1000 });
  assert.equal(res.statusCode, 410);
  assert.equal(res.body.success, false);
  assert.deepEqual(db.rpcCalls, [], 'no database function may be called');
  assert.deepEqual(db.writes, [], 'no row may be written');
});

test('restricted: table-chips unlock gets 410 and writes no cashier history row', async () => {
  const { res, db, audits } = await post('pages/api/club-arena/table-chips.js', {
    clubId: CLUB, tableId: TABLE, userId: PLAYER, action: 'unlock', amount: 100000000,
  });
  assert.equal(res.statusCode, 410);
  assert.equal(res.body.success, false);
  assert.deepEqual(db.rpcCalls, []);
  assert.deepEqual(db.writes, [], 'no table_unlock row may be written for chips that never moved');
  assert.deepEqual(audits, []);
});

for (const action of ['lock', 'rebuy']) {
  test(`restricted: table-chips ${action} gets 410`, async () => {
    const { res, db } = await post('pages/api/club-arena/table-chips.js', { clubId: CLUB, tableId: TABLE, userId: PLAYER, action, amount: 100 });
    assert.equal(res.statusCode, 410);
    assert.deepEqual(db.writes, []);
  });
}

for (const name of ['transfer-chips', 'table-chips']) {
  test(`${name} is a tombstone: no import, no database client, no RPC`, async () => {
    if (process.env.ROUTE_SOURCE_REF) return; // the before-fix run exercises behaviour only
    const src = await readFile(`${ROOT}/pages/api/club-arena/${name}.js`, 'utf8');
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/.*$/gm, '$1');
    assert.doesNotMatch(code, /\bimport\b|\brequire\(|\.rpc\(|\.from\(|createClient/);
  });
}

test('legitimate: no first-party source calls either retired route', async () => {
  // The cashier (Club Arena client) calls the database cashier functions
  // directly; this pins that nothing in the Hub starts calling the tombstones.
  const { execFileSync } = await import('node:child_process');
  let out = '';
  try {
    out = execFileSync('git', ['grep', '-lE', "api/club-arena/(transfer-chips|table-chips)", '--', 'pages', 'src', 'public/sw-push.js'], { cwd: ROOT, encoding: 'utf8' });
  } catch (error) {
    if (error.status !== 1) throw error; // 1 = no match
  }
  const callers = out.split('\n').filter(Boolean).filter((f) => !/^pages\/api\/club-arena\/(transfer-chips|table-chips)\.js$/.test(f));
  assert.deepEqual(callers, []);
});
