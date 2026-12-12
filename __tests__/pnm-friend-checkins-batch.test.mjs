// Batched friend check-ins (2026-11-28).
//
// The Social Feed asked /api/poker/checkins?user_id=<friend> once per friend
// (up to 50 requests per load). `friend_ids=` answers every friend in one
// request. A check-in history is a physical location log, so the batched
// mode must apply the single-user branch's own authorization to EVERY id:
// the caller (from the JWT) or an accepted friend of the caller. Ids in the
// query only narrow the read; a non-friend id returns nothing.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');

const ME = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OUT = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'; // I sent the request, accepted
const IN = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'; // they sent it, accepted
const STRANGER = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const PENDING = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

async function compiled(path, dependencies) {
  const text = await readFile(new URL(`../${path}`, import.meta.url), 'utf8');
  const code = ts.transpileModule(text, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', code)((name) => {
    if (Object.hasOwn(dependencies, name)) return dependencies[name];
    throw new Error(`Unexpected import ${name} in ${path}`);
  }, mod, mod.exports);
  return mod.exports;
}

const FRIENDSHIPS = [
  { user_id: ME, friend_id: OUT, status: 'accepted' },
  { user_id: IN, friend_id: ME, status: 'accepted' },
  { user_id: ME, friend_id: PENDING, status: 'pending' },
];

function fakeDb(checkins) {
  const queries = [];
  const venues = [{ id: 7, name: 'Room Seven', city: 'Reno', state: 'NV' }];
  const tables = { friendships: FRIENDSHIPS, venue_checkins: checkins, poker_venues: venues };
  return {
    queries,
    from(table) {
      const q = { table, filters: [], orders: [] };
      queries.push(q);
      const run = () => {
        let rows = (tables[table] || []).slice();
        for (const [op, col, val] of q.filters) {
          if (op === 'eq') rows = rows.filter((r) => String(r[col]) === String(val));
          if (op === 'in') rows = rows.filter((r) => val.map(String).includes(String(r[col])));
          if (op === 'gte') rows = rows.filter((r) => r[col] >= val);
        }
        if (q.orders.length) rows.sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
        if (q.range) rows = rows.slice(q.range[0], q.range[1] + 1);
        if (q.limit) rows = rows.slice(0, q.limit);
        return { data: rows, error: null };
      };
      const builder = {
        select(cols) { q.select = cols; return builder; },
        eq(col, v) { q.filters.push(['eq', col, v]); return builder; },
        in(col, v) { q.filters.push(['in', col, v]); return builder; },
        gte(col, v) { q.filters.push(['gte', col, v]); return builder; },
        or(expr) { q.or = expr; return builder; },
        order(col, opts) { q.orders.push([col, opts]); return builder; },
        range(a, b) { q.range = [a, b]; return Promise.resolve(run()); },
        limit(n) {
          q.limit = n;
          if (q.or) {
            // The single-user branch's friendship check.
            const m = [...q.or.matchAll(/user_id\.eq\.([\w-]+),friend_id\.eq\.([\w-]+)/g)];
            const rows = FRIENDSHIPS.filter((f) => f.status === 'accepted' && m.some(([, u, fr]) => f.user_id === u && f.friend_id === fr));
            return Promise.resolve({ data: rows, error: null });
          }
          return Promise.resolve(run());
        },
        then(resolve, reject) { return Promise.resolve(run()).then(resolve, reject); },
      };
      return builder;
    },
  };
}

async function loadHandler(db, authUser) {
  return compiled('pages/api/poker/checkins.js', {
    '../../../src/lib/server/serviceRoleKey': { requireServiceRoleKey: () => 'isolated-test-server-key', sendServiceKeyMissing: () => false },
    '../../../src/lib/serverAuth': { getServerUserWithFallback: async () => (authUser ? { user: authUser, error: null } : { user: null, error: 'none' }) },
    '../../../src/lib/supabaseServerClient': { createClient: () => db },
    '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: {} },
    '../../../src/lib/cors': { applyCors: () => true },
    '../../../src/lib/apiErrorHandler': { reportApiError: () => {} },
    '../../../src/lib/inBatches.mjs': await import('../src/lib/inBatches.mjs'),
  });
}

function mockRes() {
  const res = { statusCode: 0, headers: {}, body: null, headersSent: false };
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (body) => { res.body = body; res.headersSent = true; return res; };
  res.setHeader = (k, v) => { res.headers[k] = v; };
  return res;
}

function checkinsFixture(now) {
  const iso = (msAgo) => new Date(now - msAgo).toISOString();
  return [
    { id: 'o1', user_id: OUT, venue_id: '7', created_at: iso(1000) },
    { id: 'o2', user_id: OUT, venue_id: '7', created_at: iso(3 * 86400000) },
    { id: 'i1', user_id: IN, venue_id: '7', created_at: iso(2000) },
    { id: 's1', user_id: STRANGER, venue_id: '7', created_at: iso(500) },
    { id: 'p1', user_id: PENDING, venue_id: '7', created_at: iso(700) },
    { id: 'm1', user_id: ME, venue_id: '7', created_at: iso(900) },
  ];
}

const AUTH = { authorization: 'Bearer token' };

test('friend_ids answers only the caller and accepted friends, in one checkins read', async () => {
  const now = Date.now();
  const db = fakeDb(checkinsFixture(now));
  const { default: handler } = await loadHandler(db, { id: ME });
  const res = mockRes();
  const since = new Date(now - 86400000).toISOString();
  await handler({ method: 'GET', headers: AUTH, query: { friend_ids: [OUT, IN, STRANGER, PENDING, ME, OUT.toUpperCase()].join(','), since } }, res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(Object.keys(res.body.users).sort(), [ME, OUT, IN].sort(), 'a stranger and a pending request are absent');
  assert.equal(res.body.users[STRANGER], undefined, 'a non-friend id returns nothing');
  assert.equal(res.body.users[PENDING], undefined, 'a pending friendship is not a friendship');
  assert.deepEqual(res.body.users[OUT].checkins.map((c) => c.id), ['o1'], 'since narrows the window');
  assert.equal(res.body.users[OUT].checkins[0].venue_name, 'Room Seven', 'venue names are attached like the single-user branch');
  assert.equal(res.body.users[IN].checkins[0].id, 'i1', 'friendship counts in either direction');
  const checkinReads = db.queries.filter((q) => q.table === 'venue_checkins');
  assert.equal(checkinReads.length, 1, 'one database read for every authorized friend');
  const ids = checkinReads[0].filters.find((f) => f[0] === 'in')[2];
  assert.ok(!ids.includes(STRANGER) && !ids.includes(PENDING), 'unauthorized ids are never even queried');
  for (const q of db.queries.filter((x) => x.table === 'friendships')) {
    assert.ok(q.filters.some(([op, col, v]) => op === 'eq' && ['user_id', 'friend_id'].includes(col) && v === ME), 'friendships are read against the JWT identity');
    assert.ok(q.filters.some(([op, col, v]) => op === 'eq' && col === 'status' && v === 'accepted'));
  }
  assert.equal(res.headers['Cache-Control'], 'private, no-store', 'a location log is never cached publicly');
});

test('friend_ids with only non-friends returns an empty map and reads no check-ins', async () => {
  const db = fakeDb(checkinsFixture(Date.now()));
  const { default: handler } = await loadHandler(db, { id: ME });
  const res = mockRes();
  await handler({ method: 'GET', headers: AUTH, query: { friend_ids: STRANGER } }, res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.users, {});
  assert.equal(db.queries.filter((q) => q.table === 'venue_checkins').length, 0);
});

test('friend_ids requires a signed-in caller and a valid, capped list', async () => {
  const db = fakeDb([]);
  const anon = await loadHandler(db, null);
  const noToken = mockRes();
  await anon.default({ method: 'GET', headers: {}, query: { friend_ids: OUT } }, noToken);
  assert.equal(noToken.statusCode, 401);
  const badToken = mockRes();
  await anon.default({ method: 'GET', headers: AUTH, query: { friend_ids: OUT } }, badToken);
  assert.equal(badToken.statusCode, 401);

  const mod = await loadHandler(db, { id: ME });
  for (const bad of ['', 'abc', `${OUT},not-a-uuid`, `${OUT}),or(user_id.neq.x`]) {
    const r = mockRes();
    await mod.default({ method: 'GET', headers: AUTH, query: { friend_ids: bad } }, r);
    assert.equal(r.statusCode, 400, `refuses friend_ids=${bad}`);
  }
  const many = Array.from({ length: mod.FRIEND_IDS_MAX + 1 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`);
  const tooMany = mockRes();
  await mod.default({ method: 'GET', headers: AUTH, query: { friend_ids: many.join(',') } }, tooMany);
  assert.equal(tooMany.statusCode, 400, 'an over-long list is refused, never silently truncated');
});

test('the single-user mode still answers its old shape and still refuses a stranger', async () => {
  const now = Date.now();
  const db = fakeDb(checkinsFixture(now));
  const { default: handler } = await loadHandler(db, { id: ME });
  const friend = mockRes();
  await handler({ method: 'GET', headers: AUTH, query: { user_id: OUT } }, friend);
  assert.equal(friend.statusCode, 200);
  assert.deepEqual(friend.body.checkins.map((c) => c.id), ['o1', 'o2']);
  assert.equal(friend.body.checkins[0].venue_name, 'Room Seven');
  const stranger = mockRes();
  await handler({ method: 'GET', headers: AUTH, query: { user_id: STRANGER } }, stranger);
  assert.equal(stranger.statusCode, 403);
});
