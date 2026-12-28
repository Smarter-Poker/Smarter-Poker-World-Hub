import * as feedSync from '../src/lib/notifications/feedSync.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { persistNotificationReads } from '../src/lib/notificationReads.mjs';
import { serviceRoleKeyDoubleFor } from './helpers/service-role-key-double.mjs';

const feedSource = readFileSync('pages/api/notifications/feed.js', 'utf8');
const component = readFileSync('src/components/notifications/HubNotificationsFeed.jsx', 'utf8');
const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const stamp = n => `2026-09-26T12:00:00.${String(n).padStart(6, '0')}Z`;
const response = success => ({ ok: success, json: async () => ({ success }) });
const evaluate = (code, context, returned) => new Function(...Object.keys(context), `${code}\nreturn ${returned};`)(...Object.values(context));
const slice = (from, to) => component.slice(component.indexOf(from), component.indexOf(to, component.indexOf(from)));

async function apiFixture(file = 'pages/api/notifications/feed.js') {
    const state = { calls: [], rpcs: [], receipts: [], social: [], poker: [], reads: [], failedTable: null };
    const db = { async rpc(name, args) {
        state.rpcs.push({ name, args });
        if (name === 'record_club_join_interaction' && state.failReceipt) throw new Error('Unavailable');
        return { data: state.receipts, error: null };
    }, from(table) {
        const call = { table, filters: [], orders: [], ors: [], limit: null };
        state.calls.push(call);
        const q = {
            update(value) { call.update = value; return q; },
            ilike(key, value) {
                call.pattern = value;
                const search = value.slice(1, -1).replace(/\\([_%\\])/g, '$1').toLowerCase();
                call.filters.push(row => row[key]?.toLowerCase().includes(search)); return q;
            },
            select(_columns, options) { call.count = options?.count; return q; }, eq(key, value) { const path = key.split(/->>?/); call.filters.push(row => { const cell = path.reduce((v, k) => v?.[k], row); return (key.includes('->>') ? String(cell) : cell) === value; }); return q; },
            not(key, _operator, value) { call.filters.push(row => row[key] !== value); return q; },
            in(key, values) { call.filters.push(row => values.includes(row[key])); return q; },
            gte(key, value) { call.filters.push(row => row[key] >= value); return q; },
            lt(key, value) { call.filters.push(row => row[key] < value); return q; },
            lte(key, value) { call.filters.push(row => row[key] <= value); return q; },
            gt(key, value) { call.filters.push(row => row[key] > value); return q; },
            or(value) {
                call.ors.push(value);
                if (value.startsWith('type.eq.member_joined,and(')) {
                    call.filters.push(row => row.type === 'member_joined' || (row.type === 'club_invite_joined' &&
                        (row.data?.join_delivery || ['approved', 'active'].includes(row.data?.membership_status))));
                }
                if (value.startsWith('data->>join_dismissed.is.null')) call.filters.push(row => !row.data?.join_dismissed);
                if (value.startsWith('created_at.lt.')) {
                    const match = value.match(/^created_at\.lt\.(.*),and\(created_at\.eq\.(.*),id\.lt\.([^)]*)\)$/);
                    assert.ok(match, 'cursor must use a validated timestamp/UUID filter');
                    call.filters.push(row => row.created_at < match[1] || row.created_at === match[2] && row.id < match[3]);
                }
                return q;
            },
            order(key, opts) { call.orders.push([key, opts.ascending]); return q; },
            limit(value) { call.limit = value; return q; },
            maybeSingle() { call.single = true; return q; },
            then(resolve, reject) {
                if (state.failedTable === table) return Promise.resolve({ data: null, error: { message: 'Fixture Read Refused' } }).then(resolve, reject);
                let rows = [...({ personal_notifications: state.social, notifications: state.social, page_notifications: state.poker,
                    notification_reads: state.reads, page_followers: [{ user_id: 'fixture', page_type: 'venue', page_id: 'venue' }], profiles: [{ id: 'fixture', username: 'fixture' }, { id: uuid(99), username: 'fixture' }] }[table] || [])];
                for (const predicate of call.filters) rows = rows.filter(predicate);
                rows.sort((a, b) => {
                    for (const [key, asc] of call.orders) {
                        const diff = String(a[key]).localeCompare(String(b[key]));
                        if (diff) return asc ? diff : -diff;
                    }
                    return 0;
                });
                if (call.limit !== null) rows = rows.slice(0, call.limit);
                return Promise.resolve({ data: call.single ? rows[0] : rows, count: call.count ? rows.length : null, error: null }).then(resolve, reject);
            },
        };
        return q;
    } };
    const context = vm.createContext({ process: { env: { SUPABASE_SERVICE_ROLE_KEY: 'fixture-not-a-credential' } }, console: { warn() {} } });
    const module = new vm.SourceTextModule(file.endsWith('/feed.js') ? feedSource : readFileSync(file, 'utf8'), { context });
    const { FEED_VISIBLE_TYPE_OR_FILTER } = await import('../src/lib/notificationVisibility.mjs');
    const exports = { ...(await import('../src/lib/notifications/center.mjs')), createClient: () => db, callerSupabase: () => db, getServerUserWithFallback: async () => ({ user: state.guest ? null : { id: 'fixture' } }), reportApiError() {}, enrichOperationalResolution: async (_db, rows) => rows,
    // The real join-notice enricher: with no join notice in the rows it reads nothing.
    enrichClubJoinNotices: (await import('../src/lib/notifications/clubJoinNotice.mjs')).enrichClubJoinNotices, resolveNotificationRoute: () => '/fixture',
        invalidateFeedCache() {}, invalidateUnreadCache() {},
        ...(await import('../src/lib/notifications/recordJoinInteraction.mjs')),
        applyRateLimit: () => true, LIMITS: { read: {}, write: {} }, getMessengerUnreadSummary: async () => ({ total: 0, social: 0, clubs: {} }), FEED_VISIBLE_TYPE_OR_FILTER,
        // 2026-12-17: turned-off notification types are left out in SQL (src/lib/notifications/turnedOff.mjs).
        ...(await import('../src/lib/notifications/turnedOff.mjs')),
        ...(await import('../src/lib/notifications/operationalCopy.mjs')),
        // 2026-12-21: get-header-stats takes its cap from the budget its page also reads.
        ...(await import('../src/lib/requestPace/pacedRouteBudget.mjs')),
        // 2026-12-11 (security wave 2): the server-key resolver, as a configured server.
        ...serviceRoleKeyDoubleFor(() => ({ SUPABASE_SERVICE_ROLE_KEY: 'fixture-not-a-credential' })) };
    await module.link(() => new vm.SyntheticModule(Object.keys(exports), function () {
        for (const [key, value] of Object.entries(exports)) this.setExport(key, value);
    }, { context }));
    await module.evaluate();
    return { state, async request(query = {}, method = 'GET', body = {}) {
        const out = { statusCode: 200, headers: {}, status(value) { this.statusCode = value; return this; },
            setHeader(key, value) { this.headers[key] = value; }, json(value) { this.body = value; return this; } };
        await module.namespace.default({ method, query, body }, out);
        return out;
    } };
}

test('bounded notification pages reach older unread rows across both sources and equal timestamps', async () => {
    const f = await apiFixture();
    f.state.social = Array.from({ length: 65 }, (_, i) => ({ id: uuid(i + 1), user_id: 'fixture', type: 'system', created_at: stamp(100), read: i !== 0, is_read: i !== 0 }));
    f.state.poker = Array.from({ length: 35 }, (_, i) => ({ id: uuid(i + 101), page_type: 'venue', page_id: 'venue', created_at: stamp(i < 5 ? 101 : 100) }));
    let cursor, rows = [], pages = 0;
    do {
        const result = await f.request({ limit: '10', bust: '1', ...(cursor ? { cursor } : {}) });
        assert.equal(result.statusCode, 200);
        assert.ok(result.body.notifications.length <= 10);
        rows.push(...result.body.notifications);
        cursor = result.body.nextCursor;
        assert.ok(++pages <= 10, 'cursor must make progress');
    } while (cursor);
    assert.equal(rows.length, 100);
    assert.equal(new Set(rows.map(n => n.id)).size, 100);
    assert.ok(rows.some(n => n.id === uuid(1) && !n.read), 'oldest social unread must be reachable');
    assert.deepEqual(rows.slice(0, 5).map(n => n.id), Array.from({ length: 5 }, (_, i) => 'poker-' + uuid(105 - i)), 'microseconds remain ordered before source/UUID ties');
    assert.ok(f.state.calls.filter(c => ['personal_notifications', 'page_notifications'].includes(c.table)).every(c => c.limit === 11));
});

test('header notification count reaches beyond old caps with bounded receipt queries', async () => {
    const f = await apiFixture('pages/api/user/get-header-stats.js');
    f.state.social = [{ id: uuid(1), user_id: 'fixture', read: false, is_read: false }];
    f.state.poker = Array.from({ length: 1235 }, (_, i) => ({ id: uuid(i + 100), page_type: 'venue', page_id: 'venue' }));
    f.state.reads = f.state.poker.slice(0, 1150).map(n => ({ notification_id: n.id, user_id: 'fixture' }));
    const result = await f.request();
    assert.equal(result.statusCode, 200);
    assert.equal(result.body.notificationCount, 86);
    const pages = f.state.calls.filter(c => c.table === 'page_notifications');
    assert.equal(pages.length, 13);
    assert.ok(pages.every(c => c.limit === 100));
    assert.ok(f.state.calls.filter(c => c.table === 'notification_reads').every(c => c.limit <= 100));
});

for (const table of ['page_followers', 'page_notifications', 'notification_reads']) {
    test(`header preserves unavailable status when ${table} fails instead of fabricating a count`, async () => {
        const f = await apiFixture('pages/api/user/get-header-stats.js');
        f.state.poker = [{ id: uuid(1) }];
        f.state.failedTable = table;
        const result = await f.request();
        assert.equal(result.statusCode, 500);
        assert.equal(result.body.notificationCount, undefined);
    });
}

test('cursor validation refuses filter injection and invalid limits remain bounded', async () => {
    const f = await apiFixture();
    for (const cursor of ['invalid', JSON.stringify({ source: 'social', at: stamp(1), id: 'x),or(user_id.neq.fixture' })]) {
        assert.equal((await f.request({ cursor })).statusCode, 400);
    }
    assert.equal(f.state.calls.length, 0);
    await f.request({ limit: '100000', bust: '1' });
    assert.ok(f.state.calls.filter(c => ['personal_notifications', 'page_notifications'].includes(c.table)).every(c => c.limit === 101));
});

test('authoritative notification refresh bypasses browser and server caches and normalizes legacy read flags', async () => {
    const f = await apiFixture();
    f.state.social = [{ id: uuid(1), user_id: 'fixture', created_at: stamp(1), read: false, is_read: false }];
    const first = await f.request({ bust: '1' });
    assert.equal(first.headers['Cache-Control'], 'private, no-store');
    f.state.social[0].is_read = true;
    const next = await f.request({ bust: '1' });
    assert.equal(next.body.notifications[0].read, true);
    assert.equal(next.body.totalUnread, 0);
});

test('partial notification receipts await every launched write and retain acknowledged IDs', async () => {
    let settleLast;
    const waiting = new Promise(resolve => { settleLast = resolve; });
    let complete = false;
    const pending = persistNotificationReads(['social', 'poker-failed', 'poker-saved'], 'fixture', async (url, options) => {
        if (url.endsWith('mark-read')) return response(true);
        const body = JSON.parse(options.body);
        const ids = Array.isArray(body.notification_ids) ? body.notification_ids : [body.notification_id];
        if (ids.includes('failed')) {
            await waiting;
            return response(false);
        }
        return response(true);
    }).catch(error => { complete = true; return error; });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(complete, false, 'a fast failure cannot abandon a launched sibling receipt');
    settleLast();
    assert.deepEqual((await pending).savedIds.sort(), ['social']);
});

test('the actual notification read handler applies partial success, refreshes counts and requires explicit failure retry', async () => {
    const notificationsRef = { current: [{ id: 'social', read: false }, { id: 'poker-failed', read: false }] };
    let writes = 0, refreshes = 0, broadcasts = 0, fail = true;
    const context = {
        getAuthUser: () => ({ id: 'fixture' }), user: { id: 'fixture' }, document: { visibilityState: 'visible' },
        ...feedSync, processingReadIds: { current: new Set() }, failedReadIds: { current: new Set() }, notificationsRef, mounted: { current: true },
        getAccessToken: async () => 'fixture', persistNotificationReads: (ids, token) => persistNotificationReads(ids, token, async url => { writes++; return response(!fail || url.endsWith('mark-read')); }),
        feedRequestSequence: { current: 0 }, paginationRef: { current: { loading: false } }, setLoadingMore() {},
        setNotifications: rows => { notificationsRef.current = rows; }, localStorage: { setItem() {} }, notificationCache: () => '',
        eventBus: { emit() {} }, EventType: {}, busEmit: { dataMutated() {} }, broadcastSync: () => broadcasts++, BROADCAST_TAB_ID: 'tab', instanceId: 'feed',
        refreshNotifications: async () => { refreshes++; return { notificationCount: notificationsRef.current.filter(n => !n.read).length }; },
        publishCount() {}, window: { self: 1, top: 1 }, console: { warn() {} }, toast: { error() {} },
    };
    const read = evaluate(slice('    const markAsRead =', '    // Opening notifications'), context, 'markAsRead');
    assert.equal(await read(['social', 'poker-failed'], { automatic: true }), false);
    assert.deepEqual(notificationsRef.current.map(n => n.read), [true, false]);
    assert.equal(refreshes, 1); assert.equal(broadcasts, 1);
    await read(['poker-failed'], { automatic: true });
    assert.equal(writes, 2, 'rendering a partial success cannot start a retry loop');
    fail = false;
    assert.equal(await read(['poker-failed']), true);
    assert.equal(writes, 3); assert.equal(notificationsRef.current[1].read, true);
});

test('the actual feed client appends pages once, uses no-store, and ignores superseded pagination', async () => {
    const requests = [], notificationsRef = { current: [] }, paginationRef = { current: { cursor: null, loading: false } }, feedRequestSequence = { current: 0 };
    const context = { ...feedSync, accountId: 'fixture', useCallback: fn => fn, getAuthUser: () => ({ id: 'fixture' }), mounted: { current: true }, paginationRef,
        getAccessToken: async () => 'fixture', setUser() {}, setLoading() {}, setLoadingMore() {}, setNextCursor() {}, feedRequestSequence,
        fetch: (url, options) => new Promise(resolve => requests.push({ url, options, resolve })), isVisibleNotification: () => true, notificationsRef,
        setNotifications: rows => { notificationsRef.current = rows; }, notificationCache: () => '', localStorage: { setItem() {} }, toast: { error() {} }, console: { warn() {} } };
    const fetchFeed = evaluate(slice('    const fetchNotifications =', '    // ── Delete notification'), context, 'fetchNotifications');
    const done = (request, rows, cursor) => request.resolve({ ok: true, json: async () => ({ success: true, notifications: rows, nextCursor: cursor }) });
    const initial = fetchFeed(); await Promise.resolve(); done(requests[0], [{ id: 'one', read: true }], 'cursor-one'); await initial;
    const more = fetchFeed(undefined, { append: true }); await Promise.resolve();
    const duplicate = fetchFeed(undefined, { append: true }); await Promise.resolve();
    assert.equal(requests.length, 2); await duplicate;
    done(requests[1], [{ id: 'one', read: true }, { id: 'two', read: false }], 'cursor-two'); await more;
    assert.deepEqual(notificationsRef.current.map(n => n.id), ['one', 'two']);
    assert.equal(requests[1].options.cache, 'no-store'); assert.match(requests[1].url, /cursor=cursor-one/);
    const stale = fetchFeed(undefined, { append: true }); await Promise.resolve();
    const fresh = fetchFeed(); await Promise.resolve();
    done(requests[3], [{ id: 'new', read: true }], null); await fresh;
    done(requests[2], [{ id: 'stale', read: false }], null); await stale;
    assert.deepEqual(notificationsRef.current.map(n => n.id), ['new']);
});

// Exercise the real server resolver, including the retained screenshot shapes.
const { enrichOperationalResolution } = await import('../src/lib/notifications/operationalResolution.mjs');
const owner = '47965354-0e56-43ef-931c-ddaab82af765';
function resolutionFixture() {
    const incidentId = uuid(999);
    const alert = { fingerprint: 'episode', startsAt: '2026-10-19T13:56:31.364Z' };
    const state = { calls: [], failed: null, tables: {
        operational_alert_events: [
            { id: 1, alertname: 'Money Incident', source: 'owner-operational-notifications', payload: { original_notification: { user_id: owner, data: { incident_id: incidentId } } } },
            { id: 2, source: 'alertmanager', alertname: 'EngineDown', payload: { alert } },
            { id: 3, source: 'alertmanager', alertname: 'EngineDown', status: 'resolved', payload: { alert: { ...alert, startsAt: '2026-10-18T00:00:00Z', endsAt: '2026-10-18T00:01:00Z' } } },
            { id: 4, source: 'alertmanager', alertname: 'EngineDown', status: 'resolved', payload: { alert: { ...alert, endsAt: '2026-10-19T13:57:01.364Z' } } },
        ], ca_drift_incidents: [{ id: incidentId, status: 'resolved', resolved_at: '2026-10-19T23:23:00Z' }],
    } };
    const contains = (object, part) => Object.entries(part).every(([key, value]) => value && typeof value === 'object' ? contains(object?.[key], value) : object?.[key] === value);
    const db = { async rpc(name, args) {
        state.rpcs.push({ name, args });
        if (name === 'record_club_join_interaction' && state.failReceipt) throw new Error('Unavailable');
        return { data: state.receipts, error: null };
    }, from(table) {
        const call = { table, filters: [], orders: [], limit: null }; state.calls.push(call);
        const q = { select() { return q; }, eq(key, value) { const path = key.split(/->>?/); call.filters.push(row => { const cell = path.reduce((v, k) => v?.[k], row); return (key.includes('->>') ? String(cell) : cell) === value; }); return q; },
            ilike(key, value) { const path = key.split(/->>?/); const pat = new RegExp('^' + value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.') + '$', 'i'); call.filters.push(row => { const cell = path.reduce((v, k) => v?.[k], row); return cell != null && pat.test(String(cell)); }); return q; },
            gte(key, value) { call.filters.push(row => row[key] >= value); return q; },
            order(key, opts = {}) { call.orders.push([key, opts.ascending !== false]); return q; },
            in(key, values) { call.filters.push(row => values.includes(row[key])); return q; },
            contains(key, value) { call.filters.push(row => contains(row[key], value)); return q; }, limit(value) { call.limit = value; return q; },
            then(resolve, reject) { return Promise.resolve(state.failed === table ? { error: new Error('Read Refused') } :
                { data: [...(state.tables[table] || [])].filter(row => call.filters.every(filter => filter(row))).sort((a, b) => { for (const [k, asc] of call.orders) { if (a[k] !== b[k]) return (a[k] < b[k] ? -1 : 1) * (asc ? 1 : -1); } return 0; }).slice(0, call.limit) }).then(resolve, reject); } };
        return q;
    } };
    const rows = [1, 2].map((id) => ({ id: uuid(id), user_id: owner, type: 'system', title: 'Original Alert', actor_name: 'Original Alert', message: 'Original Incident Message', read: false,
        data: { source: 'owner-real-alert', inbox_id: id, alert: id === 1 ? 'Money Incident' : 'EngineDown' } }));
    return { state, db, rows };
}
test('retained original alerts resolve from money authority and the exact engine episode while preserving history/read state', async () => {
    const { state, db, rows } = resolutionFixture();
    const result = await enrichOperationalResolution(db, rows, owner);
    assert.deepEqual(result.map(row => row.operationalResolution), [
        { status: 'resolved', resolvedAt: '2026-10-19T23:23:00Z' },
        { status: 'resolved', resolvedAt: '2026-10-19T13:57:01.364Z' },
    ]);
    assert.ok(result.every(row => row.message === 'Original Incident Message' && row.read === false));
    assert.ok(rows.every(row => row.operationalResolution === undefined && row.title === 'Original Alert'));
    assert.ok(result.every(row => row.title === 'Original Alert (Resolved)' && row.actor_name === row.title));
    const repeat = await enrichOperationalResolution(db, result, owner);
    assert.ok(repeat.every(row => row.title === 'Original Alert (Resolved)'));
    assert.ok(state.calls.every(call => call.limit > 0 && call.limit <= rows.length));
    assert.match(component, /data-alert-status=\{n.operationalResolution.status\}/);
    assert.match(feedSource, /await enrichOperationalResolution\(supabase, enrichedRows, userId\)/);
});
test('another engine episode cannot resolve this original and absent money authority stays unknown', async () => {
    const { state, db, rows } = resolutionFixture();
    state.tables.operational_alert_events = state.tables.operational_alert_events.filter(row => row.id !== 4);
    state.tables.ca_drift_incidents = [];
    assert.deepEqual((await enrichOperationalResolution(db, rows, owner)).map(row => row.operationalResolution.status), ['unknown', 'unknown']);
});
test('resolution authority is restricted to authenticated owner rows and validated original inbox ids', async () => {
    const { state, db, rows } = resolutionFixture();
    assert.equal(await enrichOperationalResolution(db, rows, uuid(42)), rows);
    assert.equal(state.calls.length, 0);
    const invalid = rows.map(row => ({ ...row, data: { ...row.data, inbox_id: '1),or(id.gt.0' } }));
    assert.equal(await enrichOperationalResolution(db, invalid, owner), invalid);
    assert.equal(state.calls.length, 0);
    rows[0].user_id = uuid(42);
    const result = await enrichOperationalResolution(db, rows, owner);
    assert.equal(result[0].operationalResolution, undefined);
});
test('refused incident authority preserves original alerts with explicit unavailable status', async () => {
    const { state, db, rows } = resolutionFixture();
    state.failed = 'ca_drift_incidents';
    const result = await enrichOperationalResolution(db, rows, owner);
    assert.equal(result.length, rows.length);
    assert.equal(result[0].operationalResolution.status, 'unknown');
    assert.equal(result[0].message, rows[0].message);
    assert.equal(result[1].operationalResolution.status, 'resolved');
    state.failed = 'operational_alert_events';
    assert.ok((await enrichOperationalResolution(db, rows, owner)).every(row => row.operationalResolution.status === 'unknown'));
});

test('a detail refresh is scoped to requested, visible personal rows and never pages the entire feed', async () => {
    const f = await apiFixture();
    f.state.social = [1,2,3].map(i => ({ id: uuid(i), user_id: i === 2 ? 'other' : 'fixture',
        type: 'club_invite_joined', actor_id: uuid(99), data: {club_id:uuid(8)}, created_at: stamp(i) }));
    f.state.poker = [{ id: uuid(4), page_type: 'venue', page_id: 'venue', created_at: stamp(50) }];
    const result = await f.request({ ids: [uuid(1), uuid(2), uuid(1)].join(',') });
    assert.equal(result.statusCode, 200);
    assert.deepEqual(Array.from(result.body.notifications, n => n.id), [uuid(1)]);
    assert.equal(result.body.notifications[0].actor_name, 'fixture', 'retain exact case of the current username');
    assert.equal(result.body.nextCursor, null);
    assert.ok(!f.state.calls.some(c => c.table === 'page_followers'));
    for (const ids of ['', 'x', [uuid(1)], Array(31).fill(uuid(1)).join(',')]) {
        assert.equal((await f.request({ ids })).statusCode, 400);
    }
});

test('join history scopes by owner and dismissal before pagination, searches literal names and avoids page followers', async () => {
    const f = await apiFixture();
    const row = n => ({ id: uuid(n), user_id: 'fixture', type: 'member_joined', message: 'A_100% Joined North Club.', data: {}, created_at: stamp(n) });
    f.state.social = [row(1), row(2), { ...row(3), user_id: 'another' }, { ...row(4), type: 'system' },
        { ...row(5), data: { join_dismissed: true } }, { ...row(6), message: 'AA1000 Joined South Club.' }];
    for (const query of [{ history: 'hidden' }, { search: 'ignored' }, { history: 'joins', search: ['x', 'y'] },
        { history: 'joins', search: '*' }, { history: 'joins', search: 'a'.repeat(81) },
        { history: 'joins', cursor: JSON.stringify({ source: 'poker', at: stamp(1), id: uuid(1) }) }]) {
        assert.equal((await f.request(query)).statusCode, 400);
    }
    const query = { history: 'joins', search: 'a_100%', limit: '1' };
    const first = await f.request(query);
    assert.equal(first.statusCode, 200);
    assert.equal(first.body.notifications[0].id, uuid(2));
    assert.ok(first.body.nextCursor);
    assert.equal(f.state.calls.find(c => c.table === 'personal_notifications').pattern, '%a\\_100\\%%');
    const last = await f.request({ ...query, cursor: first.body.nextCursor });
    assert.equal(last.body.notifications[0].id, uuid(1));
    assert.equal(last.body.nextCursor, null);
    const dismissed = await f.request({ history: 'dismissed', search: 'North' });
    assert.deepEqual(Array.from(dismissed.body.notifications, n => n.id), [uuid(5)]);
    assert.ok(!f.state.calls.some(c => ['page_followers', 'page_notifications'].includes(c.table)));
    const injected = 'x),or(user_id.eq.another';
    await f.request({ history: 'joins', search: injected });
    assert.ok(f.state.calls.every(c => c.ors.every(or => !or.includes(injected))));
});

test('explicit join opens and dismissals record only acknowledged rows and never turn into a retry on reporting failure', async () => {
    const id = uuid(1);
    const read = await apiFixture('pages/api/notifications/mark-read.js');
    read.state.social = [{ id, user_id: 'fixture' }, { id: uuid(2), user_id: 'other' }];
    for (const body of [{ opened: true }, { opened: true, ids: [id] }, { opened: 'yes', notificationId: id }]) {
        assert.equal((await read.request({}, 'POST', body)).statusCode, 400);
    }
    assert.equal((await read.request({}, 'POST', { ids: [id] })).body.success, true);
    assert.equal((await read.request({}, 'POST', { notificationId: uuid(2), opened: true })).statusCode, 404);
    assert.equal(read.state.rpcs.length, 0);
    assert.equal((await read.request({}, 'POST', { notificationId: id, opened: true, userId: 'spoof' })).body.success, true);
    assert.deepEqual(JSON.parse(JSON.stringify(read.state.rpcs)), [{ name: 'record_club_join_interaction',
        args: { p_viewer: 'fixture', p_ids: [id], p_action: 'opened' } }]);
    const write = await apiFixture('pages/api/notifications/delete.js');
    const post = body => write.request({}, 'POST', body);
    assert.equal((await post({ id })).statusCode, 404);
    assert.deepEqual(write.state.rpcs.map(c => c.name), ['dismiss_personal_notifications']);
    write.state.receipts = [{ id }];
    write.state.failReceipt = true;
    assert.equal((await post({ ids: [id, uuid(2)], userId: 'spoof' })).body.deleted, 1);
    assert.deepEqual(JSON.parse(JSON.stringify(write.state.rpcs.at(-1))), { name: 'record_club_join_interaction',
        args: { p_viewer: 'fixture', p_ids: [id], p_action: 'dismissed' } });
});

test('restore fails closed on stale or ambiguous requests without a delete or a second interaction', async () => {
    const f = await apiFixture('pages/api/notifications/delete.js');
    const request = { action: 'restore', id: uuid(1), revision: '' };
    for (const body of [{ ...request, ids: [] }, { ...request, action: 'bad' }, { ...request, revision: 'not-an-id' }, { id: uuid(1), action: 'restore' }]) {
        assert.equal((await f.request({}, 'POST', body)).statusCode, 400);
    }
    assert.equal((await f.request({}, 'DELETE', request)).statusCode, 400);
    assert.equal(f.state.rpcs.length, 0);
    assert.equal((await f.request({}, 'POST', request)).statusCode, 409);
    f.state.receipts = [{ id: request.id }];
    assert.equal((await f.request({}, 'POST', { ...request, revision: uuid(2) })).body.restored, 1);
    assert.deepEqual(f.state.rpcs.map(c => [c.name, c.args.p_id, c.args.p_revision]), [
        ['restore_dismissed_join', uuid(1), ''], ['restore_dismissed_join', uuid(1), uuid(2)],
    ]);
});

test('Undo sticks below the measured header without adding a second inset inside the bell panel', () => {
    assert.match(component, /\.notifications-page\s*\{[^}]*overflow-x: clip;/);
    const undo = slice('{activeAccount && undoJoin && (', 'ref={undoButton}');
    assert.ok(undo.includes("position: 'sticky'"));
    assert.ok(undo.includes("top: isInIframe ? 0 : 'max(var(--sp-header-height, 0px), env(safe-area-inset-top, 0px))'"));
});

test('club, day and pinned receipt constraints apply before paging and cannot expand the authenticated scope', async () => {
    const f = await apiFixture();
    f.state.social = [1,2,3,4,5,6].map(n => ({ id:uuid(n), type:'member_joined', user_id:n === 5 ? 'other' : 'fixture',
        created_at:'2026-11-0'+n+'T00:00:00.000Z', data:{club_id:n === 4 ? uuid(22) : uuid(11)} }));
    const scope = {history:'joins',clubId:uuid(11),since:'2026-11-02T00:00:00.000Z',until:'2026-11-06T00:00:00.000Z',
        tracked:[1,2,4,5,6].map(uuid).join(','),limit:'1'};
    const first=await f.request(scope);
    assert.deepEqual(Array.from(first.body.notifications,n=>n.id), [uuid(2)]);
    assert.equal(first.body.nextCursor,null);
    assert.ok(Number.isFinite(first.body.serverTime));
    assert.deepEqual(Array.from((await f.request({...scope,ids:uuid(3)})).body.notifications),[]);
    assert.deepEqual(Array.from((await f.request({...scope,ids:uuid(2)})).body.notifications,n=>n.id),[uuid(2)]);
    for (const invalid of [{clubId:['x']},{clubId:'*'},{tracked:'*'},{tracked:Array(31).fill(uuid(1)).join(',')},
        {since:'2026-02-31T00:00:00.000Z'},{until:scope.since},{since:undefined},{history:''}]) {
        assert.equal((await f.request({...scope,...invalid})).statusCode,400);
    }
});

test('all inbox search validates the category, quotes punctuation and scopes both sources before pagination',async()=>{
    const f=await apiFixture();
    f.state.social=[1,2,3].map(i=>({id:uuid(i),user_id:i===1?'other':'fixture',type:'system',read:i===2,created_at:stamp(i)}));
    for (const query of [{inbox:'other'},{inbox:'all',history:'joins'},{inbox:['all']},{inbox:'pages',clubId:uuid(1)}])
        assert.equal((await f.request(query)).statusCode,400);
    const literal='x"),user_id.neq.fixture\\%_';
    const result=await f.request({inbox:'all',search:literal});
    assert.equal(result.statusCode,200);
    for (const table of ['personal_notifications','page_notifications']) {
        const call=f.state.calls.find(q=>q.table===table);
        const pattern='"%x\\"),user\\\\_id.neq.fixture\\\\\\\\\\\\%\\\\_%"';
        assert.ok(call.ors.includes('title.ilike.'+pattern+',message.ilike.'+pattern),table);
    }
    const unread=await f.request({inbox:'unread'});
    assert.deepEqual(Array.from(unread.body.notifications,row=>row.id),[uuid(3)]);
    assert.equal((await f.request({inbox:'pages'})).body.notifications.length,0);
});

test('mark-all derives its UUID list from the current caller and refuses stale, malformed and unauthenticated writes',async()=>{
    const f=await apiFixture('pages/api/notifications/center.js');
    f.state.social=Array.from({length:506},(_,i)=>({id:uuid(i+1),user_id:i===1?'other':'fixture',
        read:i===2,is_read:i===3,data:{join_dismissed:i===4}}));
    const mark={command:'mark',revision:2,userId:'other',ids:['foreign']};
    f.state.guest=true;
    assert.equal((await f.request({},'POST',mark)).statusCode,401);
    f.state.guest=false;
    for (const body of [{...mark,revision:'2'},{...mark,revision:-1},{...mark,command:'save',settings:{staff:'x'}},{...mark,command:'raw'}])
        assert.equal((await f.request({},'POST',body)).statusCode,400);
    assert.equal(f.state.rpcs.length,0);
    f.state.receipts={revision:3,conflict:false};
    assert.equal((await f.request({},'POST',mark)).statusCode,200);
    const {name,args}=f.state.rpcs[0];
    assert.equal(name,'notification_center_change');
    assert.equal(args.p_user,'fixture');
    assert.equal(args.p_command,'mark');
    assert.equal(args.p_revision,2);
    assert.equal(args.p_payload.length,502);
    assert.equal(new Set(args.p_payload).size,502);
    assert.ok([2,3,4,5].every(i=>!args.p_payload.includes(uuid(i))));
    f.state.receipts={revision:4,conflict:true};
    assert.equal((await f.request({},'POST',{command:'undo',revision:3})).statusCode,409);
    f.state.failedTable='personal_notifications';
    assert.equal((await f.request({},'POST',mark)).statusCode,503);
    assert.equal(f.state.rpcs.length,2);
});
