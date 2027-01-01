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
import { PUSH_TYPES, notificationTypePrefKeyMap, notificationTypesForKeys } from '../src/lib/push/push-prefs.js';
import { isNotificationTypeTurnedOff, listTurnedOffNotificationTargets, resolveNotificationMuteTarget } from '../src/lib/notificationTypeMute.mjs';
import { prefIsOff, pushTypeAllowed, notificationRowPrefKey, SNOOZE_UNTIL_RE } from '../src/lib/push/push-prefs.js';
import { gateDecision } from '../src/lib/push/push-gate.js';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const USER = '11111111-1111-4111-8111-111111111111';
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

// ---------------------------------------------------------------------------
// 1. The map World Hub uses agrees with the shared database function.
// ---------------------------------------------------------------------------

// Pinned against a checked-in snapshot of public.fn_notification_type_pref_key
// (Club Arena migration 20261231222015). Not a live query: CI has no database
// identity for this suite. When Club Arena changes the function, refresh the
// snapshot from its migration in the same PR that changes this map.
const SNAPSHOT = JSON.parse(read('__tests__/fixtures/fn-notification-type-pref-key.snapshot.json')).map;

// Types World Hub knows and the database function does not. Empty since Club
// Arena 20261218051241 added the nine that were missing (the home_game_*
// aliases and the Trivia challenge types). A row of a type named here would
// NOT be stored turned off by the database trigger, so a new World Hub type
// must be added to Club Arena's notificationTypeMute.ts and
// fn_notification_type_pref_key, and the snapshot refreshed, in step.
//
// 2026-12-23: the two Kings Club offer notices were under no switch at all. The
// push gate reads this repository's map, so Bonuses off and quiet hours apply
// to them now; the database trigger learns them with the next Club Arena map
// change. Remove both lines when the snapshot is refreshed from it.
const KNOWN_WORLD_HUB_ONLY = {
    kings_club_ad_offer_unlocked: 'bonus',
    kings_club_reload_ready: 'bonus',
    // 2026-12-25: the sender itself never writes to a player who switched it off.
    micro_task_reminder: 'micro_task_reminder',
    micro_task_big_offer: 'micro_task_big_offer',
    // 2026-12-29: inbound SMS lead replies route to system alerts on World Hub.
    lead_sms_reply: 'system',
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

test('Member Attention Alerts have their own switch, apart from club news', () => {
    // Club Arena 20270101040852 gave the type its key first; until 2027-01-01
    // this map did not know it, so the switch showed in Club Arena only and a
    // push of this type passed the gate unnamed.
    const row = PUSH_TYPES.find((t) => t.key === 'member_attention');
    assert.equal(row?.label, 'Member Attention Alerts');
    assert.equal(row?.group, 'Poker and Clubs');
    assert.equal(SNAPSHOT.member_attention, 'member_attention');
    assert.equal(notificationTypePrefKeyMap().member_attention, 'member_attention');
    const gate = (prefs) => gateDecision({ prefs, legacy: null }, 'member_attention', { now: new Date('2027-01-01T18:00:00Z') });
    assert.equal(gate({ push_type_prefs: { member_attention: false } }).allowed, false);
    assert.equal(gate({ push_type_prefs: { club_announcement: false } }).allowed, true);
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
    return orMatchesWithOps(row, filter);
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
        ...(await import('../src/lib/notifications/operationalCopy.mjs')),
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
    assert.match(src, /withTurnedOffFilters\(callerSupabase\(req\)\.from\('personal_notifications'\)[\s\S]*?\.eq\('user_id', userId\), FEED_VISIBLE_TYPE_OR_FILTER, turnedOffKeys\)/);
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
    assert.deepEqual(listTurnedOffNotificationTargets(keys).map((t) => t.label), ['Daily Missions']);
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
    await assert.rejects(() => turnedOff.findTurnedOffNotificationIds(fakeDb(state), [uuid(1)]), /Notification Push Facts Unavailable/);
});

test('the push dispatcher suppresses a turned-off row before the preference gate and holds rows it could not check', () => {
    const src = read('pages/api/cron/push-dispatch.js');
    const check = src.indexOf('loadNotificationPushFacts(supabase, turnedOffCandidates)');
    const loop = src.indexOf('for (const row of rows) {', check);
    const gate = src.indexOf('const gate = gateDecision(', loop);
    assert.ok(check > 0 && loop > check && gate > loop);
    const body = src.slice(loop, gate);
    assert.match(body, /pushFacts\.get\(row\.related_entity_id\)\?\.turnedOff\) \{ suppress\(row, 'notification_turned_off'\); continue; \}/);
    assert.match(body, /if \(turnedOffUnconfirmed\) \{[\s\S]*?status: 'pending'[\s\S]*?failure_reason: 'turned_off_unconfirmed'/);
    assert.match(src, /const incomplete = [^;]*turnedOffUnconfirmed;/);
});

// ---------------------------------------------------------------------------
// 6. Snoozes, the phone switch and owner operations alerts (Club Arena
//    20261218051241): the same rule as public.fn_notification_pref_off and
//    public.fn_notification_row_pref_key.
// ---------------------------------------------------------------------------


const NOW = Date.parse('2026-12-18T12:00:00Z');

test('a switch is off for false or a snooze still running, and on for anything else', () => {
    const cases = [
        [false, true], [true, false], [undefined, false], [null, false], [0, false], ['false', false], ['junk', false],
        ['2026-12-18T13:00:00Z', true], ['2026-12-18T13:00Z', true], ['2026-12-18 13:00:00.123456+00', true],
        ['2026-12-18T14:30:00+0200', true], ['2026-12-18T13:00:00+05:00', false], ['2026-12-18T11:59:59Z', false],
        ['2026-12-18T12:00:00Z', false], ['2026-12-18', false], ['2026-12-18T13:00:00', false],
    ];
    for (const [value, off] of cases) assert.equal(prefIsOff(value, NOW), off, JSON.stringify(value));
    // The regex is the database's, character for character.
    assert.equal(SNOOZE_UNTIL_RE.source, String.raw`^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}(:?\d{2})?)$`);
});

test('owner operations alerts answer to ops_<kind>; anything else to its type key', () => {
    assert.equal(notificationRowPrefKey('system', { source: 'owner-real-alert', kind: 'db_cpu' }), 'ops_db_cpu');
    assert.equal(notificationRowPrefKey('system', { source: 'owner-real-alert', kind: 'DB-CPU' }), 'system');
    assert.equal(notificationRowPrefKey('system', { source: 'owner-real-alert', kind: 'x'.repeat(41) }), 'system');
    assert.equal(notificationRowPrefKey('system', { source: 'other', kind: 'db_cpu' }), 'system');
    assert.equal(notificationRowPrefKey('system', null), 'system');
    // The database checks the source and the kind, not the type.
    assert.equal(notificationRowPrefKey('daily_challenge', { source: 'owner-real-alert', kind: 'db_cpu' }), 'ops_db_cpu');
    assert.equal(notificationRowPrefKey(null, { source: 'owner-real-alert', kind: 'db_cpu' }), 'ops_db_cpu');
    assert.equal(notificationRowPrefKey('admin_test', null), null);
});

test('the push gate refuses a live snooze and a phone switch, allows an expired snooze, and uses the ops key', () => {
    const entry = (push_type_prefs) => ({ prefs: { push_enabled: true, mute_all: false, quiet_hours_start: 0, quiet_hours_end: 0, push_type_prefs }, legacy: null });
    const at = { now: new Date(NOW) };
    assert.deepEqual(gateDecision(entry({ like: '2026-12-18T13:00:00Z' }), 'post_like', at), { allowed: false, reason: 'type_disabled:like' });
    assert.equal(gateDecision(entry({ like: '2026-12-18T11:00:00Z' }), 'post_like', at).allowed, true);
    assert.deepEqual(gateDecision(entry({ 'phone:like': false }), 'like', at), { allowed: false, reason: 'phone_disabled:like' });
    assert.equal(gateDecision(entry({ 'phone:like': true }), 'like', at).allowed, true);
    // Owner alert: the system switch does not govern it, its ops switch does.
    assert.equal(gateDecision(entry({ system: false }), 'system', { ...at, prefKey: 'ops_db_cpu' }).allowed, true);
    assert.deepEqual(gateDecision(entry({ ops_db_cpu: false }), 'system', { ...at, prefKey: 'ops_db_cpu' }), { allowed: false, reason: 'type_disabled:ops_db_cpu' });
    assert.equal(gateDecision(entry({ ops_db_cpu: false }), 'system', at).allowed, true);
    assert.equal(pushTypeAllowed({ 'phone:ops_db_cpu': false }, 'ops_db_cpu', NOW), false);
});

test('hide logic: a live snooze hides, an expired one does not, phone switches never hide', () => {
    const keys = turnedOff.turnedOffKeysFromPrefs({
        daily_challenge: '2026-12-18T13:00:00Z', like: '2026-12-18T11:00:00Z', 'phone:comment': false,
        ops_db_cpu: false, ops_bad_kind: '2026-12-18T11:00:00Z', 'not a key': false,
    }, NOW);
    assert.deepEqual([...keys].sort(), ['daily_challenge', 'ops_db_cpu']);
    assert.equal(turnedOff.isTypeTurnedOff({ type: 'daily_challenge' }, keys), true);
    assert.equal(turnedOff.isTypeTurnedOff({ type: 'like' }, keys), false);
    assert.equal(turnedOff.isTypeTurnedOff({ type: 'comment' }, keys), false);
    assert.equal(turnedOff.isTypeTurnedOff({ type: 'system', data: { source: 'owner-real-alert', kind: 'db_cpu' } }, keys), true);
    assert.equal(turnedOff.isTypeTurnedOff({ type: 'system', data: { source: 'owner-real-alert', kind: 'disk' } }, keys), false);
    assert.equal(isNotificationTypeTurnedOff({ type: 'system', data: { source: 'owner-real-alert', kind: 'db_cpu' } }, keys), true);
    assert.equal(isNotificationTypeTurnedOff({ type: 'comment' }, keys), false);
});

test('the client reads a live snooze as off and ignores phone switches', async () => {
    const { fetchTurnedOffNotificationTypes } = await import('../src/lib/notificationTypeMute.mjs');
    const future = new Date(Date.now() + 3600_000).toISOString();
    const past = new Date(Date.now() - 3600_000).toISOString();
    const keys = await fetchTurnedOffNotificationTypes('tok', async () => ({ ok: true,
        json: async () => ({ prefs: { like: future, comment: past, bonus: false, 'phone:mention': false, ops_disk: false } }) }));
    assert.deepEqual([...keys].sort(), ['bonus', 'like', 'ops_disk']);
});

test('the SQL filters hide owner alerts by their ops switch and keep them when only system is off', () => {
    const rows = [
        { id: 'cpu', type: 'system', data: { source: 'owner-real-alert', kind: 'db_cpu' } },
        { id: 'disk', type: 'system', data: { source: 'owner-real-alert', kind: 'disk' } },
        { id: 'ownerattn', type: 'system', data: { source: 'owner-attention', alert_store: 'financial_alerts' } },
        { id: 'plain', type: 'system', data: { source: 'platform' } },
        { id: 'nodata', type: 'system', data: null },
        { id: 'like', type: 'like', data: null },
        { id: 'untyped', type: null, data: null },
    ];
    const apply = (keys) => {
        const ors = [];
        const q = { or(f) { ors.push(f); return q; } };
        turnedOff.withTurnedOffFilters(q, FEED_VISIBLE_TYPE_OR_FILTER, keys);
        return rows.filter((r) => ors.every((f) => orMatchesWithOps(r, f))).map((r) => r.id);
    };
    assert.deepEqual(apply(new Set(['ops_db_cpu'])), ['disk', 'ownerattn', 'plain', 'nodata', 'like', 'untyped']);
    assert.deepEqual(apply(new Set(['ops_money'])), ['cpu', 'disk', 'plain', 'nodata', 'like', 'untyped']);
    assert.deepEqual(apply(new Set(['system'])), ['cpu', 'disk', 'ownerattn', 'like', 'untyped']);
    assert.deepEqual(apply(new Set(['system', 'ops_disk'])), ['cpu', 'ownerattn', 'like', 'untyped']);
    assert.deepEqual(apply(new Set(['system', 'ops_disk', 'ops_money'])), ['cpu', 'like', 'untyped']);
    assert.deepEqual(apply(new Set()), ['cpu', 'disk', 'ownerattn', 'plain', 'nodata', 'like', 'untyped']);
    assert.equal(turnedOff.opsAlertOrFilter(new Set(['like'])), null);
});

// orMatches extended with the operands the ops filters use.
function orMatchesWithOps(row, filter) {
    const parts = filter.match(/and\((?:[^()]|\([^)]*\))*\)|[^,()]+(?:\([^)]*\))?/g);
    const field = (path) => {
        if (path === 'type') return row.type ?? null;
        const k = path.replace(/^data->>/, '');
        return row.data == null || row.data[k] === undefined ? null : String(row.data[k]);
    };
    const one = (part) => {
        let m;
        if ((m = part.match(/^and\((.*)\)$/))) return m[1].match(/[^,()]+(?:\([^)]*\))?/g).every(one);
        if ((m = part.match(/^(type|data->>\w+)\.is\.null$/))) return field(m[1]) === null;
        if ((m = part.match(/^(type|data->>\w+)\.not\.is\.null$/))) return field(m[1]) !== null;
        if ((m = part.match(/^(type|data->>\w+)\.eq\.(.+)$/))) return field(m[1]) !== null && field(m[1]) === m[2];
        if ((m = part.match(/^(type|data->>\w+)\.neq\.(.+)$/))) return field(m[1]) !== null && field(m[1]) !== m[2];
        if ((m = part.match(/^(type|data->>\w+)\.not\.in\.\((.*)\)$/))) return field(m[1]) !== null && !m[2].split(',').includes(field(m[1]));
        if ((m = part.match(/^(type|data->>\w+)\.in\.\((.*)\)$/))) return field(m[1]) !== null && m[2].split(',').includes(field(m[1]));
        throw new Error(`unexpected operand ${part}`);
    };
    return parts.some(one);
}

test('Settings PATCH accepts ops_<kind> keys and still refuses unknown and phone keys', async () => {
    const pushPrefs = await import('../src/lib/push/push-prefs.js');
    const rpcs = [];
    const db = {
        rpc: async (name, args) => { rpcs.push([name, args]); return { data: { [args.p_key]: false }, error: null }; },
        from: () => { const q = { update: () => q, eq: () => q, then: (r) => Promise.resolve({ error: null }).then(r) }; return q; },
    };
    const exports = { ...pushPrefs, createClient: () => db, applyRateLimit: () => true,
        getServerUserWithFallback: async () => ({ user: { id: USER } }) };
    const context = vm.createContext({ console: { warn() {} }, Intl });
    const mod = new vm.SourceTextModule(read('pages/api/notifications/push-types.js'), { context });
    await mod.link(() => new vm.SyntheticModule(Object.keys(exports), function () {
        for (const [k, v] of Object.entries(exports)) this.setExport(k, v);
    }, { context }));
    await mod.evaluate();
    const patch = async (body) => {
        const out = { statusCode: 200, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; }, setHeader() {} };
        await mod.namespace.default({ method: 'PATCH', body, headers: {} }, out);
        return out;
    };
    assert.equal((await patch({ key: 'ops_db_cpu', enabled: false })).statusCode, 200);
    assert.deepEqual(JSON.parse(JSON.stringify(rpcs.at(-1))), ['set_push_type_pref', { p_key: 'ops_db_cpu', p_enabled: false, p_user_id: USER }]);
    assert.equal((await patch({ push_type_prefs: { ops_disk: false } })).statusCode, 200);
    assert.equal((await patch({ key: 'phone:like', enabled: false })).statusCode, 400);
    assert.equal((await patch({ key: 'ops_Bad-Kind', enabled: false })).statusCode, 400);
    assert.equal((await patch({ key: 'ops_' + 'x'.repeat(41), enabled: false })).statusCode, 400);
    assert.equal((await patch({ key: 'not_a_type', enabled: false })).statusCode, 400);
    assert.equal(rpcs.length, 2);
    assert.doesNotMatch(read('pages/api/notifications/push-types.js'), /rpc\(\s*['"]set_notification_(snooze|phone_pref)/);
});

test('the dispatcher tells the gate the switch an owner alert answers to', () => {
    const src = read('pages/api/cron/push-dispatch.js');
    assert.match(src, /const factKey = row\.related_entity_id && !isAccountingPush\(row\) \? pushFacts\.get\(row\.related_entity_id\)\?\.prefKey : null;\s*if \(factKey\) gateOpts\.prefKey = factKey;\s*const gate = gateDecision\(entry, row\.event, gateOpts\);/);
});

test('loadNotificationPushFacts names the ops key, stored marker, and raw data payload per notification', async () => {
    const state = { calls: [], refuse: null, tables: { notifications: [
        { id: uuid(7), type: 'system', data: { source: 'owner-real-alert', kind: 'db_cpu' } },
        { id: uuid(8), type: 'like', data: { turned_off: true } },
        { id: uuid(10), type: 'system', data: { source: 'owner-attention', alert_store: 'financial_alerts' } },
    ] } };
    const facts = await turnedOff.loadNotificationPushFacts(fakeDb(state), [uuid(7), uuid(8), uuid(9), uuid(10)]);
    assert.deepEqual(Object.fromEntries(facts), {
        [uuid(7)]: { turnedOff: false, prefKey: 'ops_db_cpu', data: { source: 'owner-real-alert', kind: 'db_cpu' } },
        [uuid(8)]: { turnedOff: true, prefKey: 'like', data: { turned_off: true } },
        [uuid(10)]: { turnedOff: false, prefKey: 'ops_money', data: { source: 'owner-attention', alert_store: 'financial_alerts' } },
    });
});

test('ticket signup copies never occupy feed pages, unread counts, cached rows or realtime', () => {
    const filters = [];
    const q = { or(f) { filters.push(f); return q; } };
    turnedOff.withTurnedOffFilters(q, FEED_VISIBLE_TYPE_OR_FILTER, new Set());
    const ticket = { type: 'club_invite_joined', data: { userId: USER, clubId: uuid(1), inviteCode: 'CODE', riskLevel: 'low' } };
    const joined = { type: 'club_invite_joined', data: { referee_id: USER, club_id: uuid(1), membership_status: 'active' } };
    const keep = [joined, { type: 'club_invite_joined', data: { source: 'club_host_auto_welcome' } },
        { type: 'system', data: ticket.data }, { type: null, data: null }];
    const rows = [ticket, ...keep];
    assert.deepEqual(rows.filter(row => filters.every(f => orMatches(row, f))), keep);
    assert.deepEqual(rows.filter(row => isVisibleNotification(row, USER)), keep);
    const raw = notificationCache([joined, ticket, { id: 'other', type: 'like' }], USER);
    assert.deepEqual(readNotificationCache(raw, USER).map(row => row.id), ['other'],
        'join cards require current authorization, never cache either copy');
});

test('join feed visibility, dismissal and private cache are independent of push and sound', async () => {
    const filters = [];
    const q = { or(f) { filters.push(f); return q; } };
    turnedOff.withTurnedOffFilters(q, FEED_VISIBLE_TYPE_OR_FILTER, new Set());
    const row = { id: uuid(1), type: 'member_joined', data: { join_delivery: true, join_sound_off: true } };
    const hidden = { ...row, id: uuid(2), data: { ...row.data, in_app_disabled: true } };
    const dismissed = { ...row, id: uuid(3), data: { ...row.data, join_dismissed: true } };
    const rows = [row, hidden, dismissed];
    assert.deepEqual(rows.filter(n => filters.every(f => orMatches(n, f))), [row]);
    assert.deepEqual(rows.filter(n => isVisibleNotification(n, USER)), [row]);
    assert.equal(notificationCache(rows, USER), '[]');
    const cached = JSON.stringify([{ ...row, _cache_ts: 100, _cache_user: USER, _cache_version: 6, joinNotice: { ticket: { source: 'private' } } }]);
    assert.deepEqual(readNotificationCache(cached, USER, 101), []);
    const facts = await turnedOff.loadNotificationPushFacts(fakeDb({ calls: [], tables: { notifications: rows } }), rows.map(r => r.id));
    assert.equal(facts.get(row.id).soundOff, true);
    assert.equal(facts.get(hidden.id).turnedOff, false);
    assert.equal(facts.get(dismissed.id).turnedOff, true);
});

// ---------------------------------------------------------------------------
// 7. WH-P4-1: Long-press / per-row mute targets on World Hub isolate
//    owner-real-alert operational categories (`ops_<kind>`) from `system`
//    account security alerts and surface turned-off `ops_*` switches in
//    "Turned Off (N)" / "Manage Turned Off Types".
// ---------------------------------------------------------------------------

test('WH-P4-1: resolveNotificationMuteTarget isolates owner-real-alert ops_<kind> switches from system security alerts', () => {
    assert.deepEqual(
        resolveNotificationMuteTarget({
            type: 'system',
            data: { source: 'owner-real-alert', kind: 'hand_delay' },
        }),
        {
            key: 'ops_hand_delay',
            label: 'Ops Alerts: Delay Between Hands',
            desc: 'Owner operational alert category',
            group: 'Rewards and Account',
        }
    );
    assert.deepEqual(
        resolveNotificationMuteTarget({
            type: null,
            data: { source: 'owner-real-alert', kind: 'money' },
        }),
        {
            key: 'ops_money',
            label: 'Ops Alerts: Money',
            desc: 'Owner operational alert category',
            group: 'Rewards and Account',
        }
    );
    assert.deepEqual(
        resolveNotificationMuteTarget({
            type: 'daily_challenge',
            data: { source: 'owner-real-alert', kind: 'db_cpu' },
        }),
        {
            key: 'ops_db_cpu',
            label: 'Ops Alerts: Db Cpu',
            desc: 'Owner operational alert category',
            group: 'Rewards and Account',
        }
    );

    // Ordinary `system` alerts (or malformed `kind`) still resolve to `system`, never a broken `ops_*` key.
    assert.equal(resolveNotificationMuteTarget({ type: 'system', data: { source: 'platform' } })?.key, 'system');
    assert.equal(resolveNotificationMuteTarget({ type: 'system', data: null })?.key, 'system');
    assert.equal(
        resolveNotificationMuteTarget({ type: 'system', data: { source: 'owner-real-alert', kind: 'DB-CPU' } })?.key,
        'system'
    );
    assert.equal(
        resolveNotificationMuteTarget({ type: 'system', data: { source: 'owner-real-alert', kind: 'x'.repeat(41) } })?.key,
        'system'
    );
});

test('WH-P4-1: listTurnedOffNotificationTargets surfaces turned-off ops_* switches alongside PUSH_TYPES in Turned Off (N)', () => {
    const targets = listTurnedOffNotificationTargets(
        new Set(['ops_money', 'like', 'ops_hand_delay', 'ops_db_cpu', 'ops_Bad-Kind', 'not_a_key'])
    );
    assert.deepEqual(
        targets.map((t) => ({ key: t.key, label: t.label, group: t.group })),
        [
            { key: 'like', label: 'Post Likes', group: 'Social' },
            { key: 'ops_db_cpu', label: 'Ops Alerts: Db Cpu', group: 'Rewards and Account' },
            { key: 'ops_hand_delay', label: 'Ops Alerts: Delay Between Hands', group: 'Rewards and Account' },
            { key: 'ops_money', label: 'Ops Alerts: Money', group: 'Rewards and Account' },
        ]
    );
    assert.deepEqual(listTurnedOffNotificationTargets(new Set()), []);
    assert.deepEqual(listTurnedOffNotificationTargets(null), []);
});

test('WH-P5-4 & WH-P5-13: owner-attention classifies as ops_money everywhere and notificationTypeMute imports shared OPS_KIND_RE', async () => {
    const pushPrefs = await import('../src/lib/push/push-prefs.js');
    const muteMod = await import('../src/lib/notificationTypeMute.mjs');

    assert.equal(muteMod.OPS_KIND_RE, pushPrefs.OPS_KIND_RE, 'OPS_KIND_RE must be imported from push-prefs.js');
    assert.match(read('src/lib/notificationTypeMute.mjs'), /import\s*\{[^}]*\bOPS_KIND_RE\b[^}]*\}\s*from\s*['"]\.\/push\/push-prefs\.js['"]/);

    const ownerAttentionRow = {
        type: 'system',
        data: { source: 'owner-attention', alert_store: 'financial_alerts', alert_key: uuid(99) },
    };
    assert.equal(pushPrefs.notificationRowPrefKey(ownerAttentionRow.type, ownerAttentionRow.data), 'ops_money');
    assert.match(turnedOff.opsAlertOrFilter(new Set(['ops_money'])), /owner-attention/);
    assert.deepEqual(muteMod.resolveNotificationMuteTarget(ownerAttentionRow), {
        key: 'ops_money',
        label: 'Ops Alerts: Money',
        desc: 'Owner operational alert category',
        group: 'Rewards and Account',
    });
});
