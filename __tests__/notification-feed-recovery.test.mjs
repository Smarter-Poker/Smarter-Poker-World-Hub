import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { serviceRoleKeyDoubleFor, isServiceRoleKeySpecifier } from './helpers/service-role-key-double.mjs';
// 2026-12-11 (security wave 2): routes resolve their server key through src/lib/server/serviceRoleKey.js;
// these suites run as a configured server.
const SERVICE_ROLE_KEY_DOUBLE = serviceRoleKeyDoubleFor();


async function fixture(file = 'pages/api/notifications/feed.js') {
  const state = { userId: 'account-a', failedTable: null, calls: [], inserted: [],
    tables: {
      personal_notifications: [{ id: 'social', user_id: 'account-a', title: 'Seat Open', created_at: '2026-09-10T00:00:00Z', read: false }],
      page_followers: [{ page_type: 'venue', page_id: '123', user_id: 'account-a' }],
      page_notifications: [{ id: 'page', page_type: 'venue', page_id: '123', created_at: '2026-09-10T00:00:00Z' }],
      notification_reads: [], profiles: [],
    },
  };
  const client = { from(table) {
    const call = { table, filters: [], order: null, limit: null };
    state.calls.push(call);
    const chain = {
      select(columns, options) { call.count = options?.count; return chain; },
      eq(key, value) { call.filters.push(['eq', key, value]); return chain; },
      in(key, value) { call.filters.push(['in', key, value]); return chain; },
      not(key, operator, value) { call.filters.push(['not', key, value]); return chain; },
      or(value) { call.or = value; return chain; },
      order(key, options) { call.order = [key, options]; return chain; },
      limit(value) { call.limit = value; return chain; },
      range(from, to) { call.range = [from, to]; return chain; },
      gt(key, value) { call.filters.push(['gt', key, value]); return chain; },
      insert(rows) { call.insert = rows; return chain; },
      upsert(rows) { call.insert = rows; return chain; },
      maybeSingle() { call.single = true; return chain; },
      then(resolve, reject) {
        if (state.failedTable === table) return Promise.resolve({
          data: null, error: { code: '57014', message: 'Fixture Read Refused' },
        }).then(resolve, reject);
        if (call.insert) {
          state.inserted.push(...(Array.isArray(call.insert) ? call.insert : [call.insert]));
          return Promise.resolve({ data: call.insert, error: null }).then(resolve, reject);
        }
        let rows = [...(state.tables[table] || [])];
        for (const [op, key, value] of call.filters) {
          rows = rows.filter(row => op === 'eq' ? row[key] === value : op === 'not' ? row[key] !== value : op === 'gt' ? String(row[key]) > String(value) : value.includes(row[key]));
        }
        if (call.order) {
          const [key, options] = call.order;
          rows.sort((a, b) => String(a[key]).localeCompare(String(b[key])) * (options.ascending ? 1 : -1));
        }
        if (call.range != null) rows = rows.slice(call.range[0], call.range[1] + 1);
        if (call.limit != null) rows = rows.slice(0, call.limit);
        return Promise.resolve({ data: call.single ? (rows[0] || null) : rows,
          count: call.count ? rows.length : null, error: null }).then(resolve, reject);
      },
    };
    return chain;
  } };
  const context = vm.createContext({
    process: { env: { SUPABASE_SERVICE_ROLE_KEY: 'fixture-not-a-credential' } }, console: { warn() {}, error() {} },
    require: () => ({ applyCors: () => true }),
  });
  assert.ok(vm.SourceTextModule, 'run with node --experimental-vm-modules, as build-safety-gate CHECK 8 does');
  const module = new vm.SourceTextModule(readFileSync(file, 'utf8'), { context });
  const { FEED_VISIBLE_TYPE_OR_FILTER } = await import('../src/lib/notificationVisibility.mjs');
  const mocks = {
    ...SERVICE_ROLE_KEY_DOUBLE,
    createClient: () => client,
    // 2026-12-10: unread-count reads as the caller (src/lib/server/callerSupabase.js).
    callerSupabase: () => client,
    getServerUserWithFallback: async () => ({ user: state.userId ? { id: state.userId } : null }),
    reportApiError() {},
    enrichOperationalResolution: async (_db, rows) => rows,
    // The real join-notice enricher: with no join notice in the rows it reads nothing.
    enrichClubJoinNotices: (await import('../src/lib/notifications/clubJoinNotice.mjs')).enrichClubJoinNotices, resolveNotificationRoute: () => '/hub/poker-near-me',
    applyRateLimit: () => true,
    LIMITS: { write: {} },
    getMessengerUnreadSummary: async () => ({ total: 0, social: 0, clubs: {} }),
    FEED_VISIBLE_TYPE_OR_FILTER,
    // 2026-12-17: turned-off notification types are left out in SQL (src/lib/notifications/turnedOff.mjs).
    ...(await import('../src/lib/notifications/turnedOff.mjs')),
    ...(await import('../src/lib/notifications/operationalCopy.mjs')),
    // 2026-12-21: get-header-stats takes its cap from the budget its page also reads.
    ...(await import('../src/lib/requestPace/pacedRouteBudget.mjs')),
  };
  await module.link(() => new vm.SyntheticModule(Object.keys(mocks), function () {
    for (const [key, value] of Object.entries(mocks)) this.setExport(key, value);
  }, { context }));
  await module.evaluate();
  async function request(query = {}, method = 'GET', body = {}) {
    const res = { statusCode: null, payload: null, headers: {},
      status(value) { this.statusCode = value; return this; },
      json(value) { this.payload = value; return this; },
      setHeader(key, value) { this.headers[key] = value; },
    };
    await module.namespace.default({ method, query, body }, res);
    return res;
  }
  return { state, request };
}

for (const table of ['personal_notifications', 'page_followers', 'page_notifications', 'notification_reads']) {
  test('feed refuses and does not cache an authoritative ' + table + ' read error', async () => {
    const { state, request } = await fixture();
    state.failedTable = table;
    const refused = await request();
    assert.equal(refused.statusCode, 500);
    assert.equal(refused.payload.success, false);
    assert.equal(refused.payload.notifications, undefined);
    state.failedTable = null;
    const recovered = await request();
    assert.equal(recovered.statusCode, 200);
    assert.equal(recovered.headers['X-Cache'], 'MISS');
    assert.equal(recovered.payload.notifications.length, 2);
  });
}
test('a confirmed empty feed succeeds without querying unrelated page notifications', async () => {
  const { state, request } = await fixture();
  state.tables.personal_notifications = [];
  state.tables.page_followers = [];
  const result = await request();
  assert.equal(result.statusCode, 200);
  assert.equal(result.payload.notifications.length, 0);
  assert.equal(result.payload.totalUnread, 0);
  assert.equal(state.calls.some(call => call.table === 'page_notifications'), false);
});
test('bust=1 reads through the warm server cache', async () => {
  const { state, request } = await fixture();
  await request();
  state.tables.personal_notifications[0].read = true;
  const recovered = await request({ bust: '1' });
  assert.equal(recovered.headers['X-Cache'], 'MISS');
  assert.equal(recovered.payload.notifications.find(row => row.id === 'social').read, true);
});
test('feed cache and database filters follow authenticated identity', async () => {
  const { state, request } = await fixture();
  await request();
  state.userId = 'account-b';
  const result = await request({ user_id: 'account-a' });
  assert.equal(result.payload.notifications.length, 0);
  assert.equal(result.headers['X-Cache'], 'MISS');
  state.userId = null;
  assert.equal((await request()).statusCode, 401);
});
test('unsafe followed page ids cannot broaden the service-role feed query', async () => {
  const { state, request } = await fixture();
  state.tables.page_followers = [
    { page_type: 'venue', page_id: '123),or(id.gt.0', user_id: 'account-a' },
    { page_type: 'venue', page_id: '456', user_id: 'account-a' },
  ];
  await request();
  assert.equal(state.calls.find(call => call.table === 'page_notifications').or,
    'and(page_type.eq.venue,page_id.eq.456)');
});

for (const file of ['pages/api/notifications/feed.js', 'pages/api/notifications/list.js',
  'pages/api/notifications/unread-count.js', 'pages/api/user/get-header-stats.js']) {
  test(`${file} uses the personal destination view without reading the raw owner alert feed`, async () => {
    const { state, request } = await fixture(file);
    state.tables.page_followers = [];
    state.tables.profiles = [{ id: 'account-a', username: 'fixture' }];
    // If any service reader goes back to the raw table, this original would
    // reappear despite account RLS. The database view itself needs native proof.
    state.tables.notifications = [{ id: 'operational-original', user_id: 'account-a', read: false }];
    const result = await request();
    assert.ok(state.calls.some(call => call.table === 'personal_notifications'));
    assert.equal(state.calls.some(call => call.table === 'notifications'), false);
    if (file.endsWith('unread-count.js')) assert.equal(result.payload.count, 1);
    else if (file.endsWith('get-header-stats.js')) assert.equal(result.payload.notificationCount, 1);
    else assert.deepEqual(Array.from(result.payload.notifications, row => row.id), ['social']);
  });
}
test('mark-all covers the latest page signals shown by the unified feed', async () => {
  const { state, request } = await fixture('pages/api/poker/notifications.js');
  state.tables.page_notifications = Array.from({ length: 130 }, (_, i) => ({
    id: 'page-' + i, created_at: new Date(Date.UTC(2026, 8, 1, 0, i)).toISOString(),
  }));
  const result = await request({}, 'PUT', { mark_all: true, user_id: 'account-b' });
  assert.equal(result.statusCode, 200);
  assert.equal(state.inserted.length, 130);
  assert.ok(state.inserted.some(row => row.notification_id === 'page-129'));
  assert.ok(state.inserted.some(row => row.notification_id === 'page-0'));
  assert.ok(state.inserted.every(row => row.user_id === 'account-a'));
});

test('list reports an authoritative personal-view reader failure as unavailable, not an empty success', async () => {
  const { state, request } = await fixture('pages/api/notifications/list.js');
  state.failedTable = 'personal_notifications';
  const result = await request();
  assert.equal(result.statusCode, 503);
  assert.equal(result.payload.success, false);
  assert.equal(result.payload.error, 'Notifications Unavailable');
  assert.equal(result.payload.notifications, undefined);
});
