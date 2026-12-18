/**
 * A turned-off notification type is never shown, counted or pushed (Dan,
 * 2026-12-17): "notifications shouldn't be shown as 'muted' if you shut one
 * off, they should just stop being received if the user doesn't want them."
 *
 * Why it broke: the per-type switch wrote notification_preferences
 * .push_type_prefs and only the push sender read it. Every list and count kept
 * the row and the UI painted a "Muted" pill on it. Club Arena PR #13641 makes
 * the shared database store such a row already read with data.turned_off =
 * true (it is never dropped: producers read their row back). These laws keep
 * every World Hub surface honouring both that marker and the player's current
 * switches, keep the null-safe PostgREST filter (a plain `not.eq.true` drops
 * every row whose data has no such key), and pin World Hub's type map against
 * the database function's map.
 *
 * Run with node --experimental-vm-modules (build-safety-gate does).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { serviceRoleKeyDoubleFor } from './helpers/service-role-key-double.mjs';
import * as turnedOff from '../src/lib/notifications/turnedOff.mjs';
import { FEED_VISIBLE_TYPE_OR_FILTER, isVisibleNotification, notificationCache, readNotificationCache } from '../src/lib/notificationVisibility.mjs';
import { notificationTypePrefKeyMap, notificationTypesForKeys } from '../src/lib/push/push-prefs.js';
import { isNotificationTypeTurnedOff, listTurnedOffNotificationTargets } from '../src/lib/notificationTypeMute.mjs';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const USER = '11111111-1111-4111-8111-111111111111';
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

// ---------------------------------------------------------------------------
// 1. The map World Hub uses agrees with the shared database function.
// ---------------------------------------------------------------------------

// Pinned against a checked-in snapshot of public.fn_notification_type_pref_key
// (Club Arena migration 20261218015640). Not a live query: CI has no database
// identity for this suite. When Club Arena changes the function, refresh the
// snapshot from its migration in the same PR that changes this map.
const SNAPSHOT = JSON.parse(read('__tests__/fixtures/fn-notification-type-pref-key.snapshot.json')).map;

// Types World Hub knows and the database function does not yet. A row of one
// of these is NOT stored turned off by the database trigger, so World Hub's
// own type filter is what hides it. Each must be added to Club Arena's
// src/lib/notificationTypeMute.ts and fn_notification_type_pref_key; remove it
// from here in the PR that refreshes the snapshot. This list may only shrink.
const KNOWN_WORLD_HUB_ONLY = {
    home_game_late: 'home_game_rsvp',
    home_game_live: 'live',
    home_game_new_followed: 'home_game_new',
    home_game_seat: 'home_game_rsvp',
    home_game_table: 'home_group_announcement',
    home_game_waitlist_promoted: 'home_game_rsvp',
    trivia_challenge_accepted: 'trivia_challenges',
    trivia_challenge_received: 'trivia_challenges',
    trivia_challenges: 'trivia_challenges',
};

test('every type the database function maps resolves to the same key in World Hub', () => {
    const wh = notificationTypePrefKeyMap();
    const conflicts = Object.entries(SNAPSHOT).filter(([type, key]) => wh[type] !== key)
        .map(([type, key]) => `${type}: database ${key}, World Hub ${wh[type] ?? 'none'}`);
    assert.deepEqual(conflicts, []);
});

test('World Hub types the database does not know are exactly the named gap', () => {
    const wh = notificationTypePrefKeyMap();
    const extra = Object.fromEntries(Object.entries(wh).filter(([type]) => !(type in SNAPSHOT)));
    assert.deepEqual(extra, KNOWN_WORLD_HUB_ONLY,
        'A new World Hub notification type must also be added to Club Arena (notificationTypeMute.ts and fn_notification_type_pref_key), or named here.');
});

test('diagnostic events have no switch on either side', () => {
    const wh = notificationTypePrefKeyMap();
    for (const t of ['admin_test', 'self_test', 'diagnostic']) {
        assert.equal(wh[t], undefined);
        assert.equal(SNAPSHOT[t], undefined);
    }
});

// ---------------------------------------------------------------------------
// 2. The PostgREST filters keep what they must keep.
// ---------------------------------------------------------------------------

// A faithful evaluator of the PostgREST `or` operands these routes send.
function orMatches(row, filter) {
    const parts = filter.match(/[^,()]+(?:\([^)]*\))?/g);
    return parts.some((part) => {
        let m;
        if (part === 'type.is.null') return row.type == null;
        if (part === 'type.not.is.null') return row.type != null;
        if ((m = part.match(/^type\.not\.in\.\((.*)\)$/))) return row.type != null && !m[1].split(',').includes(row.type);
        const text = row.data == null || row.data.turned_off === undefined ? null : String(row.data.turned_off);
        if (part === 'data->>turned_off.is.null') return text === null;
        // SQL `<>` with NULL is UNKNOWN: the row is not matched by this operand.
        if (part === 'data->>turned_off.neq.true') return text !== null && text !== 'true';
        throw new Error(`unexpected filter operand ${part}`);
    });
}

test('the turned-off data filter keeps rows with null data, no key or false, and drops only true', () => {
    assert.equal(turnedOff.NOT_TURNED_OFF_OR_FILTER, 'data->>turned_off.is.null,data->>turned_off.neq.true');
    const rows = [
        { id: 'null', data: null }, { id: 'empty', data: {} }, { id: 'other', data: { x: 1 } },
        { id: 'false', data: { turned_off: false } }, { id: 'true', data: { turned_off: true } },
        { id: 'string', data: { turned_off: 'true' } },
    ];
    assert.deepEqual(rows.filter((r) => orMatches(r, turnedOff.NOT_TURNED_OFF_OR_FILTER)).map((r) => r.id),
        ['null', 'empty', 'other', 'false']);
});

test('no reader filters turned_off with a bare not.eq, which would drop every row without the key', () => {
    for (const rel of ['pages/api/notifications/feed.js', 'pages/api/notifications/list.js',
        'pages/api/notifications/unread-count.js', 'pages/api/user/get-header-stats.js', 'src/lib/notifications/turnedOff.mjs']) {
        assert.doesNotMatch(read(rel), /\.not\(\s*['"]data->>turned_off['"]/, rel);
    }
});

test('the type filter adds every alias of a turned-off key and keeps NULL types', () => {
    const filter = turnedOff.visibleTypeOrFilter(FEED_VISIBLE_TYPE_OR_FILTER, new Set(['daily_challenge', 'cashier']));
    assert.match(filter, /^type\.is\.null,type\.not\.in\.\(/);
    for (const t of ['new_message', 'accounting_invoice_detail', 'daily_challenge', 'bankroll_challenge_ended', 'cashier', 'cashout_approved', 'diamond_spin_settlement']) {
        assert.ok(filter.includes(t), t);
    }
    assert.equal(orMatches({ type: null }, filter), true);
    assert.equal(orMatches({ type: 'daily_challenge' }, filter), false);
    assert.equal(orMatches({ type: 'like' }, filter), true);
    // Nothing turned off: the base filter is unchanged.
    assert.equal(turnedOff.visibleTypeOrFilter(FEED_VISIBLE_TYPE_OR_FILTER, new Set()), FEED_VISIBLE_TYPE_OR_FILTER);
    assert.deepEqual(notificationTypesForKeys(['not_a_key']), []);
});

test('only an explicit false turns a type off, and only for a real key', () => {
    assert.deepEqual([...turnedOff.turnedOffKeysFromPrefs({ daily_challenge: false, like: true, bogus: false })], ['daily_challenge']);
    assert.equal(turnedOff.turnedOffKeysFromPrefs(null).size, 0);
});

// ---------------------------------------------------------------------------
// 3. The routes, run for real against a fake database that applies filters.
// ---------------------------------------------------------------------------

function fakeDb(state) {
    return { from(table) {
        const call = { table, filters: [], count: false, single: false, limit: null };
        state.calls.push(call);
        const q = {
            select(_c, o) { call.count = Boolean(o?.count); return q; },
            eq(k, v) { call.filters.push((r) => (k === 'data->>turned_off' ? String(r.data?.turned_off) === String(v) : r[k] === v)); return q; },
            not(k, _op, v) { call.filters.push((r) => r[k] !== v); return q; },
            in(k, vs) { call.filters.push((r) => vs.includes(r[k])); return q; },
            or(f) { if (!f.startsWith('created_at')) call.filters.push((r) => orMatches(r, f)); return q; },
            lt() { return q; }, lte() { return q; }, gt() { return q; }, order() { return q; },
            limit(n) { call.limit = n; return q; },
            maybeSingle() { call.single = true; return q; },
            then(resolve, reject) {
                if (state.refuse === table) return Promise.resolve({ data: null, error: { message: 'refused' } }).then(resolve, reject);
                let rows = [...(state.tables[table] || [])];
                for (const f of call.filters) rows = rows.filter(f);
                if (call.limit !== null) rows = rows.slice(0, call.limit);
                const data = call.single ? (rows[0] || null) : rows;
                return Promise.resolve({ data, error: null, count: call.count ? rows.length : null }).then(resolve, reject);
            },
        };
        return q;
    } };
}

async function route(file, state) {
    const db = fakeDb(state);
    const exports = {
        ...serviceRoleKeyDoubleFor(() => ({ SUPABASE_SERVICE_ROLE_KEY: 'fixture-not-a-credential' })),
        createClient: () => db, callerSupabase: () => db,
        getServerUserWithFallback: async () => ({ user: { id: USER } }),
        reportApiError() {}, applyRateLimit: () => true, LIMITS: { read: {}, write: {} },
        enrichOperationalResolution: async (_db, rows) => rows,
        enrichClubJoinNotices: (await import('../src/lib/notifications/clubJoinNotice.mjs')).enrichClubJoinNotices,
        resolveNotificationRoute: () => '/hub',
        FEED_VISIBLE_TYPE_OR_FILTER, ...turnedOff,
    };
    const context = vm.createContext({ process: { env: { SUPABASE_SERVICE_ROLE_KEY: 'fixture-not-a-credential' } }, console: { warn() {}, error() {} } });
    const mod = new vm.SourceTextModule(read(file), { context });
    await mod.link((specifier) => new vm.SyntheticModule(Object.keys(exports), function () {
        for (const [k, v] of Object.entries(exports)) this.setExport(k, v);
    }, { context, identifier: specifier }));
    await mod.evaluate();
    const out = { statusCode: 200, body: null, headers: {},
        status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; }, setHeader(k, v) { this.headers[k] = v; } };
    await mod.namespace.default({ method: 'GET', query: {}, headers: {} }, out);
    return out;
}

function seeded() {
    return { calls: [], refuse: null, tables: {
        notification_preferences: [{ user_id: USER, push_type_prefs: { daily_challenge: false } }],
        page_followers: [], profiles: [],
        personal_notifications: [
            { id: uuid(1), user_id: USER, type: 'like', title: 'Ann', message: 'liked', data: null, read: false, is_read: false, created_at: '2026-12-17T10:00:03Z' },
            // stored turned off by the database trigger (a type turned off and back on)
            { id: uuid(2), user_id: USER, type: 'friend_request', title: 'Bo', message: 'x', data: { turned_off: true }, read: true, is_read: true, created_at: '2026-12-17T10:00:02Z' },
            // arrived before the switch: still unread, type now off
            { id: uuid(3), user_id: USER, type: 'daily_challenge', title: 'Daily Missions', message: 'reset', data: {}, read: false, is_read: false, created_at: '2026-12-17T10:00:01Z' },
            { id: uuid(4), user_id: USER, type: null, title: 'Untyped', message: 'x', data: null, read: false, is_read: false, created_at: '2026-12-17T10:00:00Z' },
        ],
    } };
}

test('unread-count never counts a turned-off row or a row of a turned-off type', async () => {
    const res = await route('pages/api/notifications/unread-count.js', seeded());
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.count, 2); // like + untyped
});

test('list never returns a turned-off row or a row of a turned-off type', async () => {
    const res = await route('pages/api/notifications/list.js', seeded());
    assert.equal(res.statusCode, 200);
    assert.deepEqual([...res.body.notifications.map((n) => n.id)], [uuid(1), uuid(4)]);
});

test('feed never returns a turned-off row or a row of a turned-off type', async () => {
    const res = await route('pages/api/notifications/feed.js', seeded());
    assert.equal(res.statusCode, 200);
    assert.deepEqual([...res.body.notifications.map((n) => n.id)], [uuid(1), uuid(4)]);
    assert.equal(res.body.totalUnread, 2);
});

test('a preference read that is refused is not "nothing is turned off"', async () => {
    for (const file of ['pages/api/notifications/unread-count.js', 'pages/api/notifications/list.js', 'pages/api/notifications/feed.js']) {
        const state = seeded();
        state.refuse = 'notification_preferences';
        const res = await route(file, state);
        assert.ok(res.statusCode >= 500, `${file} answered ${res.statusCode}`);
        assert.equal(res.body?.notifications, undefined, file);
        assert.equal(res.body?.count, undefined, file);
    }
});

test('the header badge reads with both turned-off filters', () => {
    const src = read('pages/api/user/get-header-stats.js');
    assert.match(src, /const turnedOffKeys = await loadTurnedOffKeys\(sb, userId\)/);
    assert.match(src, /\.or\(visibleTypeOrFilter\(FEED_VISIBLE_TYPE_OR_FILTER, turnedOffKeys\)\)\s*\.or\(NOT_TURNED_OFF_OR_FILTER\)/);
});

// ---------------------------------------------------------------------------
// 4. Client surfaces: no row of a turned-off type, no "Muted" pill.
// ---------------------------------------------------------------------------

test('Realtime payloads and cached lists never paint a row stored turned off', () => {
    const row = { id: 'a', type: 'like', data: { turned_off: true } };
    assert.equal(isVisibleNotification(row, USER), false);
    assert.equal(isVisibleNotification({ id: 'b', type: 'like', data: null }, USER), true);
    const raw = notificationCache([row, { id: 'b', type: 'like', data: null }], USER, 100);
    assert.deepEqual(readNotificationCache(raw, USER, 101).map((r) => r.id), ['b']);
});

test('a row of a turned-off type is left out by the client predicate', () => {
    const keys = new Set(['daily_challenge']);
    assert.equal(isNotificationTypeTurnedOff({ type: 'daily_challenge' }, keys), true);
    assert.equal(isNotificationTypeTurnedOff({ type: 'bankroll_challenge_ended' }, keys), true);
    assert.equal(isNotificationTypeTurnedOff({ type: 'like' }, keys), false);
    assert.equal(isNotificationTypeTurnedOff({ type: 'admin_test' }, keys), false);
    assert.deepEqual(listTurnedOffNotificationTargets(keys).map((t) => t.label), ['Daily Challenges']);
});

for (const rel of ['src/components/notifications/HubNotificationsFeed.jsx', 'pages/hub/social-media/index.js', 'src/components/club-arena/NotificationBell.js']) {
    test(`${rel} shows no Muted pill and manages Turned Off types with a way back on`, () => {
        const src = read(rel);
        assert.doesNotMatch(src, />\s*Muted\s*</, 'no row may be labelled Muted');
        assert.doesNotMatch(src, /`Muted \(/);
        assert.doesNotMatch(src, /Muted Notifications/);
        assert.match(src, /`Turned Off \(\$\{turnedOffCount\}\)`/);
        assert.match(src, /Turned Off Notifications/);
        assert.match(src, /Turn On/);
        assert.match(src, /isNotificationTypeTurnedOff\(n, mutedNotifKeys\)|isNotificationTypeTurnedOff\(n, mutedTypeKeys\)/);
    });
}

test('the notifications page counts unread from the rows it shows', () => {
    const src = read('src/components/notifications/HubNotificationsFeed.jsx');
    assert.match(src, /const shownNotifications = notifications\.filter\(n => !isNotificationTypeTurnedOff\(n, mutedTypeKeys\)\);\s*const unreadCount = shownNotifications\.filter/);
});

// ---------------------------------------------------------------------------
// 5. Push: a row stored turned off is never pushed, whatever prefs say now.
// ---------------------------------------------------------------------------

test('findTurnedOffNotificationIds returns only rows stored turned off, and refuses to guess', async () => {
    const state = { calls: [], refuse: null, tables: { notifications: [
        { id: uuid(1), data: { turned_off: true } }, { id: uuid(2), data: null }, { id: uuid(3), data: { turned_off: false } },
    ] } };
    const ids = await turnedOff.findTurnedOffNotificationIds(fakeDb(state), [uuid(1), uuid(2), uuid(3), 'not-a-uuid', uuid(1)]);
    assert.deepEqual([...ids], [uuid(1)]);
    state.refuse = 'notifications';
    await assert.rejects(() => turnedOff.findTurnedOffNotificationIds(fakeDb(state), [uuid(1)]), /Turned Off Check Unavailable/);
});

test('the push dispatcher suppresses a turned-off row before the preference gate and holds rows it could not check', () => {
    const src = read('pages/api/cron/push-dispatch.js');
    const check = src.indexOf('findTurnedOffNotificationIds(supabase, turnedOffCandidates)');
    const loop = src.indexOf('for (const row of rows) {', check);
    const gate = src.indexOf('const gate = gateDecision(', loop);
    assert.ok(check > 0 && loop > check && gate > loop);
    const body = src.slice(loop, gate);
    assert.match(body, /turnedOffIds\.has\(row\.related_entity_id\)\) \{ suppress\(row, 'notification_turned_off'\); continue; \}/);
    assert.match(body, /if \(turnedOffUnconfirmed\) \{[\s\S]*?status: 'pending'[\s\S]*?failure_reason: 'turned_off_unconfirmed'/);
    assert.match(src, /const incomplete = [^;]*turnedOffUnconfirmed;/);
});
