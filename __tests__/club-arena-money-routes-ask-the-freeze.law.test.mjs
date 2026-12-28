/**
 * TWO RULES FOR EVERY ROUTE UNDER pages/api/club-arena (issues 1307 and 1607)
 *
 * 1. A route that writes a money or seat table with the service key, or calls a
 *    database function that does, first runs
 *        if (await refuseWhileFrozen(db, res, ...)) return;
 *    The service key is exempt from the zz_freeze_guard triggers, so nothing
 *    else stops it during the maintenance break. A write made as the player
 *    (their own token, anon key) is refused by the triggers and is not counted.
 * 2. No route deletes a settled money, audit, membership or club record.
 *
 * WHY IT BROKE. CHECK 18 (scripts/check-frozen-aware-money-routes.mjs) arrived
 * on 2026-09-01 with every existing route in a baseline it skips in silence, and
 * it looks for the helper's name anywhere in the file. And delete-club deleted
 * through a variable, .from(table).delete(), in a loop whose errors were thrown
 * away, which no search for a table name could see.
 *
 * This reads the syntax tree: a table or function name it cannot read is a
 * failure, and a database function nobody classified is a failure. It does not
 * follow a write into a library under src/lib.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import ts from 'typescript';
import { fakeDb, fakeRes, loadRoute } from './helpers/route-harness.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const DIR = 'pages/api/club-arena/';

/** The tables with the freeze trigger, and the other places a balance, a seat or a debt lives. */
const MONEY_AND_SEAT_TABLES = new Set([
  'table_seats', 'club_members', 'wallets', 'chip_transactions', 'wallet_transactions', 'chip_ledger',
  'union_wallets', 'agents', 'agent_commissions', 'cashout_requests', 'chip_escrow_holds',
  'rakeback_periods', 'rake_records', 'settlement_periods', 'settlement_invoices', 'bbj_pools',
  'spin_bonus_pools', 'club_transactions', 'promo_transactions',
]);
/** clubs also holds settings; only these columns are money. */
const CLUB_MONEY_COLUMNS = /\b(?:chip_treasury|promo_balance|chip_balance|chip_pool)\b/;

/** Never deleted by a route, whoever asks. */
const NEVER_DELETED = new Set([
  ...MONEY_AND_SEAT_TABLES,
  'clubs', 'settlement_locks', 'rakeback_distributions', 'rakeback_payments', 'commission_records',
  'bbj_contributions', 'bbj_winners', 'club_shop_purchases', 'diamond_transactions', 'hand_history', 'hand_histories',
  'promo_distributions',
  'audit_logs', 'audit_trail', 'action_audit_logs', 'anti_cheat_flags',
]);

/** Database functions that move money or seats. The route must ask the freeze first. */
const MONEY_FUNCTIONS = new Set([
  'fn_approve_cashout_atomic', 'fn_cancel_cashout_atomic', 'fn_request_cashout', 'fn_refund_shop_purchase',
  'fn_credit_chips', 'fn_debit_chips', 'fn_credit_treasury', 'fn_debit_treasury', 'fn_transfer_chips',
  'fn_clawback_chips_atomic', 'fn_spin_owner_command', 'fn_purchase_club_shop_item_diamonds_v2',
  'fn_union_promo_send', 'fn_union_send_to_club_atomic', 'fn_union_move_rake_to_chips_atomic',
  'fn_spin_reserve_wallet_fund_op', 'fn_union_fund_bbj_pool', 'fn_union_bbj_backup_transfer',
  'fn_union_settle_player_pnl_guarded', 'fn_union_close_club_tables_for_join',
  'fn_union_issue_weekly_invoices', 'fn_union_issue_weekly_invoices_as',
]);
/** Read in production on 2026-12-28: these read, or write nothing that holds money or a seat. */
const NOT_MONEY = new Set([
  'fn_platform_frozen', 'get_daily_commission_summary', 'sum_agent_volume', 'get_daily_chip_summary',
  'get_unique_players_24h', 'sum_chip_transactions', 'is_club_admin', 'fn_bbj_pool_for_club',
  'fn_ca_integrity_escalate_pair_for', 'fn_ca_integrity_review_queue_for', 'fn_ca_accept_terms_revision',
  'fn_ca_set_club_bbj_enabled_as', 'fn_ad_conversions', 'fn_ad_daily', 'fn_ad_retention_status', 'fn_ad_stats',
  'fn_ad_suppression', 'fn_prune_ad_events', 'fn_can_create_union', 'fn_shop_item_availability',
  'fn_union_club_player_pnl', 'fn_spin_owner_state', 'fn_ca_can_read_table_chat', 'increment_column',
  'fn_union_club_invoice', 'fn_bbj_contributions_by_day', 'fn_bbj_credited_report', 'fn_union_rake_by_club',
  'fn_union_rake_by_day', 'fn_union_rake_ledger_reconciliation', 'fn_club_commission_accrued',
  'fn_union_patch_settings',
]);
/** Moves chips, and asks fn_platform_frozen itself for the service key. */
const ASKS_FOR_ITSELF = new Set(['fn_claim_club_invite_chip_offers']);

/**
 * Routes that break rule 1 today. Found while closing issue 1307 and reported
 * there; not approved. The exact writes are listed, so a new one in the same
 * route fails, and a repaired one fails until its line here is deleted.
 */
const OPEN_ON_ISSUE_1307 = {
  // The function was retired on 2026-10-02 and moves nothing; the route still rewrites a settled row's notes.
  'clawback-chips.js': ['rpc fn_clawback_chips_atomic', 'update chip_transactions'],
  // Creating a union opens its two empty wallets.
  'manage-union.js': ['insert bbj_pools', 'insert union_wallets'],
  // Spends a player's Diamonds.
  'marketplace-purchase.js': ['rpc fn_purchase_club_shop_item_diamonds_v2'],
  // Notes a refused mint. The mint itself runs as the player and the database refuses it.
  'mint-chips.js': ['insert chip_transactions'],
  // Moves chips between clubs when a union period closes.
  'settle-period.js': ['insert settlement_periods', 'rpc fn_union_settle_player_pnl_guarded', 'update agents', 'update settlement_periods'],
  'settlement-history.js': ['update settlement_periods'],
  // Refunds every seat of the joining club's tables.
  'union-application.js': ['rpc fn_union_close_club_tables_for_join'],
  'union-invoice.js': ['rpc fn_union_issue_weekly_invoices', 'rpc fn_union_issue_weekly_invoices_as'],
};

const parse = (source) => ts.createSourceFile('route.js', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);

/** Every service-key write in a route, and where the freeze is asked. */
export function readRoute(source) {
  const file = parse(source);
  const writes = [];
  const guards = [];
  const playerClients = new Set();
  const visit = (node, look) => { look(node); ts.forEachChild(node, (child) => visit(child, look)); };

  // A client is the player's only when it is built with the player's token.
  visit(file, (node) => {
    if (!ts.isVariableDeclaration(node) || !node.initializer) return;
    const made = ts.isArrowFunction(node.initializer) ? node.initializer.body : node.initializer;
    if (ts.isCallExpression(made) && made.expression.getText() === 'createClient'
      && /Authorization/.test(made.getText()) && !/SERVICE_ROLE|SECRET_KEY/.test(made.getText())) {
      playerClients.add(node.name.getText());
    }
  });
  const isPlayer = (receiver) => playerClients.has((ts.isCallExpression(receiver) ? receiver.expression : receiver).getText());
  const named = (arg) => (arg && ts.isStringLiteralLike(arg) ? arg.text : null);

  visit(file, (node) => {
    // if (await refuseWhileFrozen(...)) return;
    if (ts.isIfStatement(node) && ts.isAwaitExpression(node.expression)
      && ts.isCallExpression(node.expression.expression)
      && node.expression.expression.expression.getText() === 'refuseWhileFrozen') {
      const then = ts.isBlock(node.thenStatement) ? node.thenStatement.statements[0] : node.thenStatement;
      if (then && ts.isReturnStatement(then)) guards.push(node.pos);
      return;
    }
    if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression)) return;
    const receiver = node.expression.expression;
    const method = node.expression.name.text;
    if (method === 'rpc' && !isPlayer(receiver)) {
      writes.push({ kind: 'rpc', name: named(node.arguments[0]), pos: node.pos });
    } else if (['insert', 'update', 'upsert', 'delete'].includes(method)) {
      if (!ts.isCallExpression(receiver) || !ts.isPropertyAccessExpression(receiver.expression)
        || receiver.expression.name.text !== 'from') return; // a hash, a Map
      if (isPlayer(receiver.expression.expression) && method !== 'delete') return;
      writes.push({ kind: method, name: named(receiver.arguments[0]), pos: node.pos, payload: node.arguments[0]?.getText() || '' });
    }
  });
  return { writes, guards };
}

const isMoneyWrite = (write) => {
  if (write.name === null) return true; // unreadable is not innocent
  if (write.kind === 'rpc') return MONEY_FUNCTIONS.has(write.name);
  if (write.name === 'clubs') return write.kind !== 'update' || CLUB_MONEY_COLUMNS.test(write.payload);
  return MONEY_AND_SEAT_TABLES.has(write.name);
};
const label = (write) => `${write.kind} ${write.name ?? '(name not readable)'}`;

export function unguardedWrites(source) {
  const { writes, guards } = readRoute(source);
  const first = Math.min(...guards, Infinity);
  return [...new Set(writes.filter((w) => isMoneyWrite(w) && w.pos < first).map(label))].sort();
}
export function forbiddenDeletes(source) {
  return readRoute(source).writes
    .filter((w) => w.kind === 'delete' && (w.name === null || NEVER_DELETED.has(w.name))).map(label);
}

const routes = readdirSync(ROOT + DIR).filter((name) => /\.[jt]s$/.test(name)).sort();
const read = (name) => readFileSync(ROOT + DIR + name, 'utf8');

test('every route that writes money or seats with the service key asks the freeze first', () => {
  assert.ok(routes.length > 40, `only ${routes.length} routes were read`);
  const found = Object.fromEntries(routes.map((name) => [name, unguardedWrites(read(name))]).filter(([, w]) => w.length));
  assert.deepEqual(found, OPEN_ON_ISSUE_1307,
    'Add `if (await refuseWhileFrozen(db, res, { route })) return;` before the first write. '
    + 'Never add a route to OPEN_ON_ISSUE_1307; delete its line when the route is repaired.');
});

test('every database function a route calls with the service key has been classified', () => {
  const known = new Set([...MONEY_FUNCTIONS, ...NOT_MONEY, ...ASKS_FOR_ITSELF]);
  const unknown = routes.flatMap((name) => readRoute(read(name)).writes
    .filter((w) => w.kind === 'rpc' && !known.has(w.name)).map((w) => `${name}: ${w.name}`));
  assert.deepEqual(unknown, [], 'Read what the function writes, then list it as money or not money.');
});

test('no route deletes a settled money, audit, membership or club record', () => {
  const found = routes.flatMap((name) => forbiddenDeletes(read(name)).map((w) => `${name}: ${w}`));
  assert.deepEqual(found, [], 'Settled records are never deleted. A club is retired (fn_retire_settled_club).');
});

test('the reader refuses the shapes that shipped', () => {
  const guard = 'if (await refuseWhileFrozen(db, res)) return;';
  const handler = (body) => `export default async function handler(req, res) { ${body} }`;
  const debit = "await db.rpc('fn_debit_chips', {});";
  assert.deepEqual(unguardedWrites(handler(debit)), ['rpc fn_debit_chips']);
  assert.deepEqual(unguardedWrites(handler(guard + debit)), []);
  assert.deepEqual(unguardedWrites(handler(debit + guard)), ['rpc fn_debit_chips'], 'asking after the write is not asking');
  assert.deepEqual(unguardedWrites(handler(`await refuseWhileFrozen(db, res); ${debit}`)), ['rpc fn_debit_chips'], 'an answer nobody reads');
  assert.deepEqual(unguardedWrites(handler(`/* refuseWhileFrozen */ ${debit}`)), ['rpc fn_debit_chips'], 'a comment is not a check');
  assert.deepEqual(unguardedWrites(handler("await db.from('clubs').update({ name });")), []);
  assert.deepEqual(unguardedWrites(handler("await db.from('clubs').update({ chip_treasury: 0 });")), ['update clubs']);
  const player = "const mine = createClient(url, anon, { global: { headers: { Authorization: t } } });";
  assert.deepEqual(unguardedWrites(handler(`${player} await mine.rpc('fn_debit_chips');`)), []);
  // delete-club, as it was: the table is a variable.
  assert.deepEqual(forbiddenDeletes(handler("for (const table of tables) await getSupabase().from(table).delete().eq('club_id', id);")), ['delete (name not readable)']);
  assert.deepEqual(forbiddenDeletes(handler("await db.from('rake_records').delete();")), ['delete rake_records']);
});

// ── The routes themselves, executed ────────────────────────────────────────

const CLUB = 'c0000000-0000-4000-8000-000000000001';
const OWNER = 'a0000000-0000-4000-8000-000000000001';
const KEY = '11111111-1111-4111-8111-111111111111';

async function call(name, { body = {}, method = 'POST', signedIn = true, frozen = false, headers = {} } = {}) {
  const db = fakeDb({
    clubs: [{ id: CLUB, name: 'Kings', owner_id: OWNER, union_id: null }],
    club_members: [{ club_id: CLUB, user_id: OWNER, role: 'owner', chip_balance: 50 }],
    unions: [], profiles: [{ id: OWNER, role: 'user' }], agent_commissions: [], rake_records: [{ club_id: CLUB }],
    chip_transactions: [{ club_id: CLUB }], social_pages: [], cashout_requests: [], chip_escrow_holds: [],
  }, { rpc: {
    fn_platform_frozen: async () => ({ data: frozen, error: null }),
    fn_spin_owner_command: async () => ({ data: { ok: true }, error: null }),
    fn_spin_owner_state: async () => ({ data: { active: true }, error: null }),
  } });
  db.auth = { getUser: async () => ({ data: { user: { id: OWNER } }, error: null }) };
  const platformFreeze = await import('../src/lib/club-arena/platformFreeze.js');
  const route = await loadRoute(`${DIR}${name}.js`, {
    imports: {
      serverAuth: { getServerUserWithFallback: async () => (signedIn ? { user: { id: OWNER }, error: null } : { user: null, error: new Error('no') }) },
      supabaseServerClient: { createClient: () => db },
      apiErrorHandler: { reportApiError() {} },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {} } },
      adminSecondFactor: { requirePlatformAuthoritySecondFactor: async () => true },
      platformFreeze,
      clubMetadataCache: { invalidateMessengerClubMetadataCache() {} },
    },
    requires: {
      RateLimiter: { applyRateLimit: () => true },
      idempotency: { checkIdempotency: () => false, cacheResponse() {} },
      auditLogger: { logAudit: async () => {}, extractIP: () => '' },
    },
    globals: { process: { env: { SUPABASE_SERVICE_ROLE_KEY: 'test-only' } } },
  });
  const res = fakeRes();
  await route.default({ method, headers: { ...(signedIn ? { authorization: 'Bearer t' } : {}), ...headers }, body, query: {} }, res);
  return { res, db };
}

test('the owner who asks to delete a club is told clubs are retired, and nothing is deleted', async () => {
  const { res, db } = await call('delete-club', { body: { clubId: CLUB, confirmName: 'Kings' } });
  assert.deepEqual(db.writes, []);
  assert.deepEqual(db.rpcCalls, []);
  assert.equal(res.statusCode, 410);
  assert.match(res.body.error, /Retired, Not Deleted/);
  assert.equal((await call('delete-club', { signedIn: false })).res.statusCode, 401);
});

for (const name of ['leave-club', 'rakeback']) {
  test(`${name} is a tombstone: 410, no database client`, async () => {
    const { res, db } = await call(name, { body: { clubId: CLUB, action: 'claim' } });
    assert.equal(res.statusCode, 410);
    assert.deepEqual([db.writes, db.rpcCalls], [[], []]);
    const code = read(`${name}.js`).replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(code, /\bimport\b|\brequire\(|createClient/);
  });
}

test('the Spin switch refuses during the break, still shows its state, and works after', async () => {
  const headers = { 'x-idempotency-key': KEY };
  for (const body of [
    { action: 'activate', clubId: CLUB, seedAmount: 200, offeredMaxStake: 1, sourceWallet: 'chip_treasury' },
    { action: 'deactivate', clubId: CLUB },
  ]) {
    const held = await call('spin-activation', { body, headers, frozen: true });
    assert.equal(held.res.statusCode, 503);
    assert.equal(held.res.body.requestResolved, undefined, 'the request id stays open for a retry');
    assert.equal(held.db.rpcCalls.some((c) => (c.name ?? c[0] ?? c.fn) === 'fn_spin_owner_command'), false);
    assert.equal((await call('spin-activation', { body, headers })).res.statusCode, 200);
  }
  assert.equal((await call('spin-activation', { body: { action: 'get_state', clubId: CLUB }, frozen: true })).res.statusCode, 200);
});

test('nothing in the Hub calls a retired route', () => {
  // git grep exits 1 when nothing matches, and that is the good answer.
  const { status, stdout } = spawnSync('git', ['grep', '-nE', '/api/club-arena/(delete-club|leave-club|rakeback)\\b', '--',
    'pages', 'src', 'public/sw-push.js', ':!pages/api/club-arena'], { cwd: ROOT, encoding: 'utf8' });
  assert.ok(status === 0 || status === 1, 'the search could not run');
  assert.equal(stdout, '');
});
