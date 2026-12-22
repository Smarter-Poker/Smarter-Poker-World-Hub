/**
 * Security lane WH-D5 (2026-12-10). Each case runs the REAL route file against
 * stand-in clients.
 *
 *   1. /api/horses/floor-admin fund_club: funding a club is a chip mint to a
 *      club treasury, so it has the mint route's single-operation ceiling.
 *   2. /api/admin/load-test: the target is this deployment's own origin.
 *   3. /api/admin/emergency-cleanup: retired, 410, touches nothing.
 *   4. /api/club-arena/table-chat: no chat line is written at, or read back
 *      from, an anonymous table, and an unreadable table is refused.
 *   5. Operator console: a role grant confers no more than the grantor holds;
 *      the audit log, the diamond and club money figures and full email
 *      addresses are read only with the permission that guards them elsewhere.
 *   6. /api/ai/icm and /api/ai/odds: the anonymous calculators take bounded lists.
 *
 * The restricted cases fail on the code before the fix:
 *   H2_SOURCE_ROOT=<checkout of 524e778e> node --experimental-vm-modules --test <this file>
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ON_FIXED_SOURCE, SOURCE_ROOT, fakeReq, fakeRes, loadRoute, withEnv } from './helpers/admin-second-factor-harness.mjs';

const ME = '11111111-1111-4111-8111-111111111111';
const CLUB = '44444444-4444-4444-8444-444444444444';
const TABLE = '55555555-5555-4555-8555-555555555555';
const OP_ID = '66666666-6666-4666-8666-666666666666';

/** A chainable stand-in for the Supabase client; every query is recorded. */
function fakeDb({ answer = () => ({ data: null, error: null }), rpc = () => ({ data: null, error: null }) } = {}) {
  const queries = [];
  const from = (table) => {
    const query = { table, calls: [] };
    queries.push(query);
    const builder = new Proxy({}, {
      get(_t, prop) {
        if (prop === 'then') return (resolve, reject) => Promise.resolve(answer(table, query.calls)).then(resolve, reject);
        return (...args) => { query.calls.push([prop, ...args]); return builder; };
      },
    });
    return builder;
  };
  return { queries, from, rpc: async (name, args) => { queries.push({ table: `rpc:${name}`, calls: [['rpc', args]] }); return rpc(name, args); } };
}

// ---------------------------------------------------------------- 1. fund_club

async function fundClub(amount) {
  const db = fakeDb({
    answer: (table) => (table === 'clubs' ? { data: { id: CLUB, name: 'Unit Club', status: 'active', chip_treasury: '0.00' }, error: null } : { data: null, error: null }),
    rpc: () => ({ data: { ok: true, replayed: false, treasury_after: '1.00' }, error: null }),
  });
  const real = [
    '../../../src/lib/horses/permissions.js',
    '../../../src/lib/horses/apiEnvelope.js',
    '../../../src/lib/horses/listShape.js',
    '../../../src/lib/horses/paged.js',
    '../../../src/lib/horses/validate.js',
    '../../../src/lib/horses/dbErrors.js',
    '../../../src/lib/horses/floorAdmin.js',
    '../../../src/lib/horses/mintCaps.js',
    '../../../src/lib/messenger/clubMetadataCache.mjs',
  ];
  const route = await loadRoute('pages/api/horses/floor-admin.js', {
    doubles: {
      '../../../src/lib/horses/operatorRoute.js': { withOperatorRoute: (_spec, handler) => handler },
      '../../../src/lib/horses/operatorAudit.js': { auditOperatorAction: async () => ({ ok: true }) },
      '../../../src/lib/horses/approvals.js': {
        requireApproval: async () => ({ required: false, approvalId: null, status: 'not_required' }),
        requiresApproval: () => ({ required: false }),
        markApprovalExecuted: async () => ({ ok: true }),
        approvalPendingResponse: () => { throw new Error('no approval is expected here'); },
      },
    },
    real,
  });
  const op = { user: { id: ME }, permissions: ['console.read', 'money.write'], requestId: 'unit' };
  let error = null;
  let result = null;
  try {
    result = await route.handle({ op, db, query: {}, requestId: 'unit', method: 'POST', req: fakeReq({ method: 'POST' }), res: fakeRes(),
      body: { action: 'fund_club', clubId: CLUB, amount, reason: 'A real reason for this funding', opId: OP_ID } });
  } catch (err) { error = err; }
  const minted = db.queries.filter((q) => q.table === 'rpc:fn_ca_fund_club');
  return { error, result, minted, db };
}

test('fund_club: an amount over the mint route single-operation ceiling is refused before anything is read or minted (FAILS before the fix)', async () => {
  const over = await fundClub('1000000000.01');
  assert.ok(over.error, 'the request is refused');
  assert.equal(over.error.status, 400);
  assert.equal(over.minted.length, 0, 'fn_ca_fund_club is never called');
  assert.equal(over.db.queries.length, 0, 'nothing was read either');

  const huge = await fundClub('999999999999999');
  assert.equal(huge.error?.status, 400);
  assert.equal(huge.minted.length, 0);
});

test('fund_club: an amount at or under the ceiling is funded exactly as before', async () => {
  const atCap = await fundClub('1000000000');
  assert.equal(atCap.error, null, atCap.error?.message);
  assert.equal(atCap.minted.length, 1);
  assert.deepEqual(atCap.minted[0].calls[0][1], { p_club_id: CLUB, p_amount: 1000000000, p_reason: 'A real reason for this funding', p_idempotency_key: OP_ID });
  const ordinary = await fundClub('2500.50');
  assert.equal(ordinary.result.funded, true);
  assert.equal(ordinary.minted[0].calls[0][1].p_amount, 2500.5);
});

test('fund_club and the mint read one ceiling, and an approved request over it is not run', async () => {
  if (!ON_FIXED_SOURCE) return;
  const { MINT_SINGLE_OPERATION_CAPS } = await import('../src/lib/horses/mintCaps.js');
  assert.deepEqual({ ...MINT_SINGLE_OPERATION_CAPS }, { chips: 1000000000, diamonds: 10000000 });
  assert.ok(Object.isFrozen(MINT_SINGLE_OPERATION_CAPS));
  assert.match(readFileSync(join(SOURCE_ROOT, 'pages/api/horses/mint.js'), 'utf8'), /const CAPS = MINT_SINGLE_OPERATION_CAPS;/);
  const { payloadFor } = await import('../src/lib/horses/approvals.js');
  const validate = payloadFor('fund_club');
  const base = { clubId: CLUB, reason: 'A real reason for this funding', opId: OP_ID };
  assert.equal(validate({ ...base, amount: '1000000000.01' }, OP_ID).reason, 'payload_amount_over_cap');
  assert.equal(validate({ ...base, amount: '1000000000' }, OP_ID).ok, true);
});

// ---------------------------------------------------------------- 2. load-test

const TOKEN = 'unit-test-admin-api-token-0123456789';

async function loadTest(body, env = {}) {
  const runs = [];
  const route = await loadRoute('pages/api/admin/load-test.js', {
    doubles: {
      // The wrapper is tested on its own; this file is about what it wraps.
      '../../../src/lib/adminSecondFactor.js': { withAdminSecondFactor: (handler) => handler },
      '../../../src/lib/operationalAlerts.mjs': { authorizedAlert: (req, expected) => req.headers.authorization === `Bearer ${expected}` },
      '../../../src/lib/loadTest': { runLoadTest: async (config) => { runs.push(config); return { ok: true }; }, getDefaultTestSuite: () => [] },
      '../../../src/lib/apiErrorHandler': { reportApiError: () => {} },
      '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: { write: {}, read: {} } },
    },
  });
  const handler = route.default;
  const res = fakeRes();
  await withEnv({ NODE_ENV: 'production', ADMIN_API_TOKEN: TOKEN, VERCEL_URL: undefined, VERCEL_BRANCH_URL: undefined, ...env }, async () => {
    await handler(fakeReq({ method: 'POST', headers: { authorization: `Bearer ${TOKEN}` }, body }), res);
  });
  return { res, runs };
}

test('load-test: a target outside this deployment is refused and no request is sent (FAILS before the fix)', async () => {
  const elsewhere = [
    'https://example.com/',
    'http://169.254.169.254/latest/meta-data/',
    'http://localhost:3000/api/health',
    'https://smarter.poker.evil.example/api/health',
    'https://smarter.poker@evil.example/api/health',
    'https://evil.example\\@smarter.poker/api/health',
    '//evil.example/api/health',
    '/\\evil.example/api/health',
    'http://smarter.poker/api/health',
    'file:///etc/passwd',
    { href: 'https://smarter.poker/' },
  ];
  for (const url of elsewhere) {
    const { res, runs } = await loadTest({ url });
    assert.equal(res.statusCode, 400, `${JSON.stringify(url)} is refused`);
    assert.equal(runs.length, 0, `${JSON.stringify(url)}: nothing was sent`);
  }
});

test('load-test: this deployment is still testable, by path or by its own address, with bounded counts and no redirect following', async () => {
  const byPath = await loadTest({ url: '/api/health', concurrency: 5, totalRequests: 20 });
  assert.equal(byPath.res.statusCode, 200, JSON.stringify(byPath.res.body));
  assert.equal(byPath.runs[0].url, 'https://smarter.poker/api/health');
  const byUrl = await loadTest({ url: 'https://smarter.poker/api/health?x=1', method: 'get' });
  assert.equal(byUrl.runs[0].url, 'https://smarter.poker/api/health?x=1');
  if (!ON_FIXED_SOURCE) return;
  assert.equal(byPath.runs[0].redirect, 'manual');
  assert.equal(byUrl.runs[0].method, 'GET');
  const preview = await loadTest({ url: 'https://hub-vanguard-abc123.vercel.app/api/health' }, { VERCEL_URL: 'hub-vanguard-abc123.vercel.app' });
  assert.equal(preview.res.statusCode, 200);
  const bounds = await loadTest({ url: '/api/health', concurrency: 0, totalRequests: 100000 });
  assert.deepEqual([bounds.runs[0].concurrency, bounds.runs[0].totalRequests], [10, 500]);
  const junk = await loadTest({ url: '/api/health', concurrency: 'abc', totalRequests: -4, headers: ['x'] });
  assert.deepEqual([junk.runs[0].concurrency, junk.runs[0].totalRequests, junk.runs[0].headers], [10, 50, {}]);
  assert.equal((await loadTest({ url: '/api/health', method: 'TRACE' })).res.statusCode, 400);
});

// ---------------------------------------------------------------- 3. emergency-cleanup

test('emergency-cleanup: retired. Both secrets present, it answers 410 and deletes nothing (FAILS before the fix)', async () => {
  const db = fakeDb({ answer: () => ({ data: [{ profile_id: ME, id: 'p1' }], error: null }) });
  const route = await loadRoute('pages/api/admin/emergency-cleanup.js', {
    doubles: {
      '../../../src/lib/adminSecondFactor.js': { withAdminSecondFactor: (handler) => handler },
      '../../../src/lib/operationalAlerts.mjs': { authorizedAlert: () => true },
      '../../../src/lib/supabaseServerClient': { createClient: () => db },
      '../../../src/lib/apiErrorHandler': { reportApiError: () => {} },
    },
  });
  const handler = route.default;
  const res = fakeRes();
  await withEnv({ CLEANUP_SECRET: 'unit-test-cleanup-secret', SUPABASE_SERVICE_ROLE_KEY: 'unit-test-service-role-key-0123456789' }, async () => {
    await handler(fakeReq({ method: 'POST', headers: { authorization: 'Bearer unit-test-cleanup-secret' } }), res);
  });
  assert.equal(res.statusCode, 410);
  assert.equal(db.queries.length, 0, 'no table was touched');
});

// ---------------------------------------------------------------- 4. table-chat

async function tableChat(body, { table = { id: TABLE, is_anonymous: false, club_id: CLUB }, tableError = null } = {}) {
  const db = fakeDb({
    // The history read asks the database's read rule as the caller (WH-D6).
    rpc: (name) => (name === 'fn_ca_can_read_table_chat' ? { data: true, error: null } : { data: null, error: null }),
    answer: (name, calls) => {
      if (name === 'tables') return tableError ? { data: null, error: { message: tableError } } : { data: table, error: null };
      if (name === 'club_members') return { data: { role: 'owner', status: 'active', is_active: true }, error: null };
      if (name === 'table_chat' && calls.some((c) => c[0] === 'insert')) return { data: { id: 'row-1' }, error: null };
      if (name === 'table_chat') return { data: [{ id: 'old-1', user_id: ME, display_name: 'Real Name', message: 'hello', message_type: 'player', created_at: '2026-12-01T00:00:00Z' }], error: null };
      if (name === 'table_chat_mutes') return { data: null, error: null };
      // WH-E1: the live seat is a table_seats row (active_tables carries no seats).
      if (name === 'table_seats') return { data: [{ id: 'seat-1' }], error: null };
      if (name === 'profiles') return { data: { display_name: 'Real Name', avatar_url: null }, error: null };
      return { data: null, error: null };
    },
  });
  const hadRequire = Object.hasOwn(globalThis, 'require');
  const before = globalThis.require;
  // The route reads its idempotency helper with require(); give it one.
  globalThis.require = () => ({ checkIdempotency: () => false });
  try {
    const route = await loadRoute('pages/api/club-arena/table-chat.js', {
      doubles: {
        '../../../src/lib/club-arena/clubDataAuthorization.mjs': { isClubStaffMembership: (m) => Boolean(m && ['owner', 'admin'].includes(m.role)) },
        '../../../src/lib/serverAuth': { getServerUserWithFallback: async () => ({ user: { id: ME }, error: null }) },
        '../../../src/lib/supabaseServerClient': { createClient: () => db },
        '../../../src/lib/club-arena/sanitize': { sanitizeNote: (value, max) => String(value).slice(0, max) },
        '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: {} },
        '../../../src/lib/apiErrorHandler': { reportApiError: () => {} },
      },
    });
    const res = fakeRes();
    await withEnv({ NEXT_PUBLIC_SUPABASE_URL: 'https://unit-test.invalid', SUPABASE_SERVICE_ROLE_KEY: 'unit-test-service-role-key-0123456789' }, async () => {
      await route.default(fakeReq({ method: 'POST', headers: { authorization: 'Bearer x' }, body }), res);
    });
    const inserts = db.queries.filter((q) => q.table === 'table_chat' && q.calls.some((c) => c[0] === 'insert'));
    return { res, inserts, db };
  } finally {
    if (hadRequire) globalThis.require = before; else delete globalThis.require;
  }
}

const ANONYMOUS = { table: { id: TABLE, is_anonymous: true, club_id: CLUB } };

test('table-chat: no chat line is written at an anonymous table, by a player or as the dealer (FAILS before the fix)', async () => {
  const dealer = await tableChat({ action: 'dealer_msg', tableId: TABLE, clubId: CLUB, message: 'Seat 3 is Dan' }, ANONYMOUS);
  assert.equal(dealer.res.statusCode, 403, JSON.stringify(dealer.res.body));
  assert.equal(dealer.res.body.code, 'anonymous_table_chat_refused');
  assert.equal(dealer.inserts.length, 0, 'no dealer line was written');

  const player = await tableChat({ action: 'send', tableId: TABLE, message: 'it is me' }, ANONYMOUS);
  assert.equal(player.res.statusCode, 403);
  assert.equal(player.inserts.length, 0, 'no player line was written');
});

test('table-chat: an anonymous table hands back no stored lines, so no author is named (FAILS before the fix)', async () => {
  const history = await tableChat({ action: 'history', tableId: TABLE }, ANONYMOUS);
  assert.equal(history.res.statusCode, 200);
  assert.deepEqual(history.res.body.messages, []);
  assert.ok(!JSON.stringify(history.res.body).includes('Real Name'));
  assert.ok(!history.db.queries.some((q) => q.table === 'table_chat'), 'the chat rows were not read at all');
});

test('table-chat: a table that cannot be read, is missing, or is not a table id is refused, never assumed open (FAILS before the fix)', async () => {
  const down = await tableChat({ action: 'dealer_msg', tableId: TABLE, clubId: CLUB, message: 'hello' }, { tableError: 'relation "secret_internal_table" does not exist' });
  assert.equal(down.res.statusCode, 503);
  assert.ok(!JSON.stringify(down.res.body).includes('secret_internal_table'));
  assert.equal(down.inserts.length, 0);
  const missing = await tableChat({ action: 'dealer_msg', tableId: TABLE, clubId: CLUB, message: 'hello' }, { table: null });
  assert.equal(missing.res.statusCode, 404);
  assert.equal(missing.inserts.length, 0);
  const notAnId = await tableChat({ action: 'dealer_msg', tableId: { eq: 'x' }, clubId: CLUB, message: 'hello' });
  assert.equal(notAnId.res.statusCode, 400);
  assert.equal(notAnId.inserts.length, 0);
});

test('table-chat: an ordinary table keeps its chat', async () => {
  const dealer = await tableChat({ action: 'dealer_msg', tableId: TABLE, clubId: CLUB, message: 'Break in five minutes' });
  assert.equal(dealer.res.statusCode, 201, JSON.stringify(dealer.res.body));
  assert.equal(dealer.inserts.length, 1);
  const history = await tableChat({ action: 'history', tableId: TABLE });
  assert.equal(history.res.statusCode, 200);
  assert.equal(history.res.body.messages.length, 1);
  if (!ON_FIXED_SOURCE) return;
  // The flag is read from the tables row by id, before any action runs.
  const rule = dealer.db.queries.find((q) => q.table === 'tables');
  // WH-D6 added club_id to the same read (the table must belong to the staff club).
  assert.deepEqual(rule.calls.slice(0, 2), [['select', 'id, is_anonymous, club_id'], ['eq', 'id', TABLE]]);
  assert.ok(dealer.db.queries.indexOf(rule) < dealer.db.queries.indexOf(dealer.inserts[0]));
});

// ---------------------------------------------------------------- 5. operator console permissions

/** Load a console route with its real libraries; only the wrapper and the audit writer are doubles. */
async function loadConsoleRoute(relativePath) {
  const source = readFileSync(join(SOURCE_ROOT, relativePath), 'utf8');
  const specifiers = [...source.matchAll(/^import[\s\S]*?from '([^']+)';$/gm)].map((m) => m[1]);
  const doubles = {
    '../../../src/lib/horses/operatorRoute.js': { withOperatorRoute: (_spec, handler) => handler },
    '../../../src/lib/horses/operatorAudit.js': { auditOperatorAction: async () => ({ ok: true }) },
  };
  return loadRoute(relativePath, { doubles, real: specifiers.filter((s) => !Object.hasOwn(doubles, s)) });
}

const ALL = ['console.read', 'audit.read', 'fleet.read', 'fleet.write', 'players.read', 'players.write', 'support.write',
  'moderation.write', 'clubs.read', 'clubs.write', 'money.read', 'money.write', 'cashier.write', 'promo.write', 'catalog.write',
  'content.write', 'settings.write', 'incidents.ack', 'avatars.generate', 'gdpr.erase', 'sql.execute', 'admin.manage'];
const READ_FLOOR = ['console.read', 'audit.read', 'fleet.read', 'players.read', 'clubs.read'];
const TARGET = '77777777-7777-4777-8777-777777777777';

async function grantRole({ permissions, roleKey, userId = TARGET, stored = null, storedError = null }) {
  const db = fakeDb({
    answer: (table) => {
      if (table === 'ca_operator_role_permissions') {
        return storedError ? { data: null, error: { message: storedError } } : { data: (stored || []).map((permission) => ({ permission })), error: null };
      }
      return { data: null, error: null };
    },
    rpc: () => ({ data: { ok: true, grant_id: 'g1' }, error: null }),
  });
  const route = await loadConsoleRoute('pages/api/horses/operator-admin.js');
  let error = null;
  try {
    await route.handle({ req: fakeReq({ method: 'POST' }), op: { user: { id: ME }, permissions }, db, method: 'POST', query: {},
      body: { action: 'grant_role', userId, roleKey, reason: 'A real reason for this grant' } });
  } catch (err) { error = err; }
  return { error, granted: db.queries.filter((q) => q.table === 'rpc:fn_ca_operator_grant') };
}

test('operator-admin: admin.manage alone cannot hand out a role that carries permissions the grantor does not hold (FAILS before the fix)', async () => {
  // A legacy admin narrowed to read_only keeps admin.manage (the recovery hatch) and nothing else above the read floor.
  const narrowed = [...READ_FLOOR, 'money.read', 'admin.manage'];
  for (const [who, userId] of [['itself', ME], ['another operator', TARGET]]) {
    const owner = await grantRole({ permissions: narrowed, roleKey: 'owner', userId });
    assert.equal(owner.error?.status, 403, `granting owner to ${who} is refused`);
    assert.equal(owner.error?.code, 'grant_above_own_permissions');
    assert.match(owner.error.message, /money\.write/);
    assert.equal(owner.granted.length, 0, 'fn_ca_operator_grant is never called');
  }
  const finance = await grantRole({ permissions: narrowed, roleKey: 'finance' });
  assert.equal(finance.error?.status, 403);
  assert.equal(finance.granted.length, 0);
  // The table the grant confers from decides, not only the code vocabulary.
  const widened = await grantRole({ permissions: narrowed, roleKey: 'read_only', stored: [...READ_FLOOR, 'sql.execute'] });
  assert.equal(widened.error?.status, 403);
  assert.match(widened.error.message, /sql\.execute/);
});

test('operator-admin: a grant inside the grantor own permissions goes through, and an unreadable role is refused', async () => {
  const owner = await grantRole({ permissions: ALL, roleKey: 'owner' });
  assert.equal(owner.error, null, owner.error?.message);
  assert.equal(owner.granted.length, 1);
  const lesser = await grantRole({ permissions: [...READ_FLOOR, 'money.read', 'admin.manage'], roleKey: 'read_only' });
  assert.equal(lesser.error, null, lesser.error?.message);
  assert.equal(lesser.granted.length, 1);
  if (!ON_FIXED_SOURCE) return;
  const down = await grantRole({ permissions: ALL, roleKey: 'owner', storedError: 'relation "secret_internal_table" does not exist' });
  assert.equal(down.error?.status, 503);
  assert.ok(!down.error.message.includes('secret_internal_table'));
  assert.equal(down.granted.length, 0);
});

async function antiAbuse(permissions, section) {
  const db = fakeDb({ answer: (table) => ({ data: table === 'profiles' ? [{ id: TARGET, username: 'whale', diamonds: 999999 }] : [], count: 0, error: null }) });
  const route = await loadConsoleRoute('pages/api/horses/anti-abuse.js');
  let error = null;
  let result = null;
  try { result = await route.handle({ db, op: { user: { id: ME }, permissions }, query: { section }, requestId: 'unit' }); } catch (err) { error = err; }
  return { error, result, tables: db.queries.map((q) => q.table) };
}

test('anti-abuse: the audit log needs audit.read and the diamond figures need money.read (FAILS before the fix)', async () => {
  const support = ['console.read', 'fleet.read', 'players.read', 'clubs.read', 'support.write', 'players.write'];
  const economy = await antiAbuse(support, 'economy');
  assert.equal(economy.error?.status, 403);
  assert.ok(!economy.tables.includes('diamond_transactions'));
  const audit = await antiAbuse(support, 'audit');
  assert.equal(audit.error?.status, 403);
  assert.ok(!audit.tables.includes('admin_audit_log'));
  const all = await antiAbuse(support, 'all');
  assert.equal(all.error, null);
  assert.equal(all.result.economy, undefined);
  assert.equal(all.result.audit, undefined);
  assert.deepEqual(all.result.withheldSections, ['audit', 'economy']);
  assert.ok(all.result.abuse, 'the signup log this permission is for is still served');
  assert.ok(!all.tables.includes('diamond_transactions') && !all.tables.includes('admin_audit_log'));
});

test('anti-abuse: an operator holding the permissions sees every section as before', async () => {
  const all = await antiAbuse([...READ_FLOOR, 'money.read'], 'all');
  assert.equal(all.error, null);
  assert.equal(all.result.economy.topHolders.length, 1);
  assert.ok(Array.isArray(all.result.audit));
  assert.ok(all.tables.includes('diamond_transactions') && all.tables.includes('admin_audit_log'));
});

async function fleetHorse(permissions) {
  const db = fakeDb({
    answer: (table) => (table === 'club_members' ? { data: [{ club_id: CLUB, role: 'member', status: 'active' }], count: 1, error: null } : { data: null, error: null }),
    rpc: () => ({ data: { rows: [], total: 0 }, error: null }),
  });
  const route = await loadConsoleRoute('pages/api/horses/fleet-admin.js');
  const result = await route.handle({ req: fakeReq(), res: fakeRes(), op: { user: { id: ME }, permissions }, db, body: {}, method: 'GET', requestId: 'unit',
    query: { section: 'horse', horseId: TARGET } });
  const select = db.queries.find((q) => q.table === 'club_members').calls.find((c) => c[0] === 'select')[1];
  return { result, select };
}

test('fleet-admin horse section: club chip balances are read only with money.read (FAILS before the fix)', async () => {
  const without = await fleetHorse(READ_FLOOR);
  assert.ok(!without.select.includes('chip_balance'), without.select);
  assert.equal(without.result.moneyVisible, false);
  const withMoney = await fleetHorse([...READ_FLOOR, 'money.read']);
  assert.ok(withMoney.select.includes('chip_balance'));
});

const PLAYER_EMAIL = 'private.person@example.test';

async function clubArena(permissions, query) {
  const db = fakeDb({
    answer: (table, calls) => {
      const single = calls.some((c) => c[0] === 'maybeSingle');
      if (table === 'profiles') {
        const row = { id: TARGET, display_name: null, username: null, email: PLAYER_EMAIL, player_number: 7 };
        return { data: single ? row : [row], error: null };
      }
      if (table === 'club_members') return { data: [{ club_id: CLUB, user_id: TARGET, role: 'member', status: 'active', chip_balance: '5.00' }], count: 1, error: null };
      if (table === 'cashout_requests') return { data: [{ id: 'c1', club_id: CLUB, player_id: TARGET, amount: 5, status: 'pending' }], count: 1, error: null };
      if (table === 'clubs') return { data: [{ id: CLUB, name: 'Unit Club', owner_id: TARGET }], count: 1, error: null };
      return { data: single ? null : [], count: 0, error: null };
    },
    rpc: () => ({ data: [], error: null }),
  });
  const route = await loadConsoleRoute('pages/api/horses/club-arena-admin.js');
  let error = null;
  let result = null;
  try { result = await route.handle({ req: fakeReq(), op: { user: { id: ME }, permissions }, db, body: {}, query, method: 'GET', requestId: 'unit' }); } catch (err) { error = err; }
  return { error, result, tables: db.queries.map((q) => q.table) };
}

test('club-arena-admin: an operator without players.write is never handed a full email address, in any section (FAILS before the fix)', async () => {
  for (const query of [{ section: 'club', clubId: CLUB }, { section: 'user', userId: TARGET }, { section: 'overview' }]) {
    const { result, error } = await clubArena(READ_FLOOR, query);
    assert.equal(error, null, error?.message);
    const text = JSON.stringify(result);
    assert.ok(!text.includes(PLAYER_EMAIL), `${query.section}: the address is not in the answer`);
    assert.ok(text.includes('p***@example.test'), `${query.section}: the masked form is`);
  }
  const user = await clubArena(READ_FLOOR, { section: 'user', userId: TARGET });
  assert.equal(user.result.profile.emailMasked, true);
});

test('club-arena-admin: players.write still sees the address, as the search section always allowed', async () => {
  const club = await clubArena([...READ_FLOOR, 'players.write'], { section: 'club', clubId: CLUB });
  assert.equal(club.result.members[0].email, PLAYER_EMAIL);
  const user = await clubArena([...READ_FLOOR, 'players.write'], { section: 'user', userId: TARGET });
  assert.equal(user.result.profile.email, PLAYER_EMAIL);
});

test('club-arena-admin: the ledger and revenue reports need money.read (FAILS before the fix)', async () => {
  for (const section of ['ledger', 'revenue']) {
    const refused = await clubArena(READ_FLOOR, { section });
    assert.equal(refused.error?.status, 403, section);
    assert.equal(refused.tables.length, 0, `${section}: nothing was read`);
    const allowed = await clubArena([...READ_FLOOR, 'money.read'], { section });
    assert.equal(allowed.error, null, allowed.error?.message);
  }
});

// ---------------------------------------------------------------- 6. anonymous calculators

test('ai/icm and ai/odds: a signed-out caller cannot hand the calculators an unbounded list (FAILS before the fix)', async () => {
  let icmRuns = 0;
  const icm = await loadRoute('pages/api/ai/icm.js', {
    // The route reads the shared ICM module (calculator audit, 2026-12-17); the
    // double counts its runs so the bound is proven to act before any work.
    doubles: {
      '../../../src/lib/poker/tools/icm-calculator.mjs': {
        solveIcm: ({ stacks, payouts }) => {
          icmRuns += 1;
          return {
            stacks, payouts, totalChips: stacks.reduce((a, b) => a + b, 0), totalPrizePool: payouts.reduce((a, b) => a + b, 0),
            method: 'exact', methodLabel: 'Exact Malmuth-Harville ICM', trials: 0,
            players: stacks.map((stack, i) => ({ seat: i + 1, stack, chipSharePct: 0, icmDollars: 1, icmSharePct: 0 })),
          };
        },
      },
    },
  });
  const big = fakeRes();
  await icm.default(fakeReq({ method: 'POST', body: { stacks: Array.from({ length: 501 }, (_v, i) => i + 1), payouts: [3, 2, 1] } }), big);
  assert.equal(big.statusCode, 400);
  assert.equal(icmRuns, 0, 'no simulation was run');
  const ordinary = fakeRes();
  await icm.default(fakeReq({ method: 'GET', query: { stacks: '50000,30000,20000', payouts: '5000,3000,2000' } }), ordinary);
  assert.equal(ordinary.statusCode, 200);
  assert.equal(ordinary.body.players.length, 3);
  assert.equal(icmRuns, 1);

  let oddsRuns = 0;
  const odds = await loadRoute('pages/api/ai/odds.js', {
    doubles: {
      '../../../src/lib/poker/pokerOddsEngine.js': { calculateEquity: ({ hands }) => { oddsRuns += 1; return hands.map(() => ({ equity: 50, wins: 1, ties: 0, total: 2 })); } },
      '../../../src/lib/mcp/mcpServer.mjs': { normalizeCardGroup: (value) => (typeof value === 'string' && value ? [value] : []) },
      // Exact enumeration is stubbed out so the test counts the engine's runs.
      '../../../src/lib/poker/tools/poker-odds-calculator.mjs': { exactSpotEquity: () => null },
    },
  });
  const many = fakeRes();
  await odds.default(fakeReq({ method: 'POST', body: { hands: Array.from({ length: 11 }, () => 'AhKd') } }), many);
  assert.equal(many.statusCode, 400);
  assert.equal(oddsRuns, 0, 'no simulation was run');
  const two = fakeRes();
  await odds.default(fakeReq({ method: 'GET', query: { hands: 'AhKd;QcQd' } }), two);
  assert.equal(two.statusCode, 200, JSON.stringify(two.body));
  assert.equal(two.body.seats.length, 2);
});
