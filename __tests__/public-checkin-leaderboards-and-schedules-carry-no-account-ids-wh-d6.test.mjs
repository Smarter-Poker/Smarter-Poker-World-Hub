/**
 * Route audit WH-D6 (2026-12-10). Signed-out, shared-cache answers that
 * published account ids:
 *
 *   GET /api/poker/checkins/global-leaderboard
 *   GET /api/poker/checkins/streak-leaderboard
 *       user_id, username, display name and avatar of the ten most frequent
 *       check-in accounts. Check-ins are presence data; the venue leaderboard
 *       already follows src/lib/poker-near-me/checkinLeaderboard.mjs (no
 *       user_id for anybody, only the caller and their friends named). These
 *       two are publicly cached, so they name nobody.
 *   GET /api/poker/venue-schedules
 *       select('*') published updated_by, the account id of the member who
 *       last edited a schedule entry.
 *
 * Every case runs the real handler.
 * Restricted cases fail on the code before the fix:
 *   API_ROUTE_VM_ROOT=<tree with the previous route files> node --experimental-vm-modules --test <this file>
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRouteContext, loadModule, response } from './helpers/api-route-vm.mjs';

const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ENV = { SUPABASE_SERVICE_ROLE_KEY: 'unit-test', NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.invalid' };

/** A stand-in that projects the selected columns. */
function database(tables) {
    function from(table) {
        const state = { columns: null, filters: [] };
        const run = () => {
            const hit = (tables[table] || []).filter((row) => state.filters.every((fn) => fn(row)));
            return { data: hit.map((row) => (state.columns ? Object.fromEntries(state.columns.filter((c) => c in row).map((c) => [c, row[c]])) : { ...row })), error: null };
        };
        const api = {
            select(list) {
                const flat = String(list || '*').split(',').map((c) => c.trim()).filter(Boolean);
                state.columns = flat.includes('*') ? null : flat;
                return api;
            },
            eq(c, v) { state.filters.push((r) => String(r[c]) === String(v)); return api; },
            in(c, v) { state.filters.push((r) => v.map(String).includes(String(r[c]))); return api; },
            gte() { return api; }, order() { return api; }, limit() { return api; }, range(a) { if (a > 0) state.filters.push(() => false); return api; },
            then(resolve, reject) { return Promise.resolve().then(run).then(resolve, reject); },
        };
        return api;
    }
    return { from };
}

const CHECKINS = [
    { user_id: A, user_name: 'Alice Legalname', created_at: '2026-12-01T10:00:00Z', venue_id: '7' },
    { user_id: A, user_name: 'Alice Legalname', created_at: '2026-12-02T10:00:00Z', venue_id: '7' },
    { user_id: B, user_name: 'Bob Legalname', created_at: '2026-12-02T11:00:00Z', venue_id: '7' },
];
const PROFILES = [
    { id: A, username: 'alice', display_name: 'Alice', avatar_url: 'https://x.invalid/a.png' },
    { id: B, username: 'bob', display_name: 'Bob', avatar_url: 'https://x.invalid/b.png' },
];

async function run(path, query, db, deps = {}, globals = {}) {
    const context = createRouteContext({ process: { env: ENV }, Date, JSON, Object, Number, String, Array, Set, Map, Math, parseInt, Promise, Boolean, RegExp, Error, ...globals });
    const leaderboardLib = await loadModule('src/lib/poker-near-me/checkinLeaderboard.mjs', {}, context);
    const route = await loadModule(path, {
        supabaseServerClient: { createClient: () => db },
        apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
        apiErrorHandler: { reportApiError() {} },
        checkinLeaderboard: leaderboardLib,
        ...deps,
    }, context);
    const res = response();
    await route.namespace.default({ method: 'GET', headers: {}, query, url: '/x' }, res);
    return res;
}

function assertNoIdentity(body) {
    const text = JSON.stringify(body);
    for (const leak of [A, B, 'alice', 'bob', 'Alice', 'Bob', 'Legalname', 'x.invalid']) {
        assert.ok(!text.includes(leak), `the answer names ${leak}: ${text}`);
    }
}

test('restricted: the global check-in leaderboard carries no account id, username, name or avatar (FAILS before the fix)', async () => {
    const res = await run('pages/api/poker/checkins/global-leaderboard.js', { period: 'month' }, database({ venue_checkins: CHECKINS, hub_listed_profiles: PROFILES }));
    assert.equal(res.statusCode, 200);
    assertNoIdentity(res.body);
});

test('legitimate: the global check-in leaderboard still ranks the counts', async () => {
    const res = await run('pages/api/poker/checkins/global-leaderboard.js', { period: 'month' }, database({ venue_checkins: CHECKINS, hub_listed_profiles: PROFILES }));
    assert.deepEqual(res.body.leaders.map((l) => [l.rank, l.count, l.full_name]), [[1, 2, 'Player'], [2, 1, 'Player']]);
    assert.equal(res.body.totalCheckins, 3);
});

test('restricted: the check-in streak leaderboard carries no account id, username, name or avatar (FAILS before the fix)', async () => {
    const res = await run('pages/api/poker/checkins/streak-leaderboard.js', {}, database({ venue_checkins: CHECKINS, hub_listed_profiles: PROFILES }));
    assert.equal(res.statusCode, 200);
    assertNoIdentity(res.body);
});

test('legitimate: the check-in streak leaderboard still reports streak lengths', async () => {
    const res = await run('pages/api/poker/checkins/streak-leaderboard.js', {}, database({ venue_checkins: CHECKINS, hub_listed_profiles: PROFILES }));
    assert.deepEqual(res.body.leaders.map((l) => [l.rank, l.longestStreak, l.totalDays]), [[1, 2, 2], [2, 1, 1]]);
});

const SCHEDULE = [{
    id: 1, venue_id: 7, day_of_week: 'monday', game_name: '1/3 NLH', start_time: '18:00', end_time: '02:00',
    notes: 'Bring ID', is_active: true, updated_by: A, created_at: '2026-11-01T00:00:00Z', updated_at: '2026-11-02T00:00:00Z', source_url: 'https://venue.invalid/schedule',
}];

async function schedules() {
    return run('pages/api/poker/venue-schedules.js', { venue_id: '7' }, database({ venue_game_schedules: SCHEDULE }), {
        venueContributionsServer: { contributionPrivate() {}, contributionBody() {}, contributionSession() {}, contributionId() {}, contributionUuid() {}, schedulePayload() {}, contributionRpc() {}, contributionError() {} },
    }, { require: () => ({ corsHeaders: () => ({}) }) });
}

test('restricted: the public venue schedule does not publish the editing account id (FAILS before the fix)', async () => {
    const res = await schedules();
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    assert.ok(!JSON.stringify(res.body).includes(A), JSON.stringify(res.body));
    assert.equal(res.body.schedule.monday[0].updated_by, undefined);
});

test('legitimate: the venue schedule keeps every field its page and the edit form use', async () => {
    const res = await schedules();
    const entry = res.body.schedule.monday[0];
    for (const key of ['id', 'game_name', 'start_time', 'end_time', 'notes', 'updated_at', 'source_url']) {
        assert.equal(entry[key], SCHEDULE[0][key], key);
    }
});

test('unlisted activity does not occupy a place or inflate the check-in total', async () => {
    const db = database({ venue_checkins: CHECKINS, profiles: PROFILES, hub_listed_profiles: [PROFILES[1]] });
    for (const route of ['global-leaderboard', 'streak-leaderboard', 'leaderboard']) {
        const res = await run('pages/api/poker/checkins/' + route + '.js', { period: 'all', venue_id: '7' }, db,
            { serverAuth: { getServerUserWithFallback: async () => ({ user: null }) } });
        assert.equal(res.statusCode, 200);
        assert.equal(res.body.leaders.length, 1);
        assert.equal(res.body.leaders[0].rank, 1);
        if (route !== 'streak-leaderboard') assert.equal(res.body.totalCheckins, 1);
        assertNoIdentity(res.body);
    }
});
