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

async function tableChat(body, { table = { id: TABLE, is_anonymous: false }, tableError = null } = {}) {
  const db = fakeDb({
    answer: (name, calls) => {
      if (name === 'tables') return tableError ? { data: null, error: { message: tableError } } : { data: table, error: null };
      if (name === 'club_members') return { data: { role: 'owner', status: 'active', is_active: true }, error: null };
      if (name === 'table_chat' && calls.some((c) => c[0] === 'insert')) return { data: { id: 'row-1' }, error: null };
      if (name === 'table_chat') return { data: [{ id: 'old-1', user_id: ME, display_name: 'Real Name', message: 'hello', message_type: 'player', created_at: '2026-12-01T00:00:00Z' }], error: null };
      if (name === 'table_chat_mutes') return { data: null, error: null };
      if (name === 'active_tables') return { data: { status: 'running', table_state: { seats: [{ player: { id: ME } }] } }, error: null };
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

const ANONYMOUS = { table: { id: TABLE, is_anonymous: true } };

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
  assert.deepEqual(rule.calls.slice(0, 2), [['select', 'id, is_anonymous'], ['eq', 'id', TABLE]]);
  assert.ok(dealer.db.queries.indexOf(rule) < dealer.db.queries.indexOf(dealer.inserts[0]));
});
