import test from 'node:test';
import assert from 'node:assert/strict';
import { createRouteContext, fakeSupabase, loadModule, response } from './helpers/api-route-vm.mjs';
import { listedPlayerMap } from '../src/lib/server/listedPlayers.mjs';
import * as messengerDisplayName from '../src/lib/messengerDisplayName.mjs';
import * as progressAccount from '../src/lib/trivia/progressAccount.mjs';
import * as publicLeaderboardNames from '../src/lib/trivia/publicLeaderboardNames.mjs';
import * as dailyLeaderboardHelper from '../src/lib/trivia/dailyLeaderboardHelper.mjs';

const player = { id: 'player', username: 'River' };
const hidden = { id: 'hidden', username: 'Deleted-123' };
const profiles = [player, hidden];
const tables = { profiles, hub_listed_profiles: [player] };
async function request(route, db, options, deps = {}, viewer = player) {
    const context = createRouteContext({
        process: { env: { SUPABASE_SERVICE_ROLE_KEY: 'unit-test', NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.invalid' } },
        require: () => ({ isUUID: () => true, applyRateLimit: () => true, checkIdempotency: () => false }),
    });
    const mod = await loadModule('pages/api/' + route + '.js', {
        serverAuth: { getServerUserWithFallback: async () => ({ user: viewer }) },
        supabaseServerClient: { createClient: () => db },
        apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {} } },
        apiErrorHandler: { reportApiError() {} },
        ...deps,
    }, context);
    const res = response();
    await mod.namespace.default({ method: 'GET', headers: { authorization: 'Bearer fixture' }, query: {}, ...options }, res);
    return res;
}

test('staff chip board fills its first place from the next page and still requires staff', async () => {
    const club_members = Array.from({ length: 101 }, (_, i) => ({
        club_id: 'room', user_id: String(i).padStart(3, '0'), chip_balance: 500 - i, status: 'active',
    }));
    let staff = false;
    const db = fakeSupabase({
        tables: { club_members, hub_listed_profiles: [{ id: '100', username: 'River' }] },
        rpc: { is_club_admin: async () => ({ data: staff }) },
    });
    const read = () => request('club-arena/club-leaderboard', db,
        { method: 'POST', body: { clubId: 'room', action: 'chips', limit: 1 } },
        { clubMembership: { CURRENT_MEMBER: ['active', 'approved'] } });
    assert.equal((await read()).statusCode, 403);
    staff = true;
    const res = await read();
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body.leaderboard.map(r => [r.rank, r.name, r.chips]), [[1, 'River', 400]]);
    assert.deepEqual(db.calls.writes, []);
});

test('sandbox excludes the higher scoring hidden account from the list and the personal rank', async () => {
    const sandbox_coach_results = profiles.flatMap(p => Array.from({ length: 25 }, (_, i) => ({
        user_id: p.id, is_correct: p === hidden || i < 20, created_at: '2026-12-29',
    })));
    const db = fakeSupabase({ tables: { ...tables, sandbox_coach_results } });
    const res = await request('sandbox/_routes/leaderboard', db, {}, {
        persistenceContract: { availabilityFailure() {} }, utcWeekWindow: { utcMondayStartIso: () => '2026-12-28' },
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.userRank, 1);
    assert.deepEqual(res.body.leaderboard.map(r => [r.username, r.accuracy_pct]), [['River', 80]]);
});

test('a later eligibility query failure never returns the first page as a complete board', async () => {
    const batches = [];
    const db = { from(table) {
        assert.equal(table, 'hub_listed_profiles');
        return { select() { return this; }, in(_, ids) {
            batches.push(ids.length);
            return batches.length === 1 ? { data: [player] } : { error: new Error('Unavailable') };
        } };
    } };
    await assert.rejects(listedPlayerMap(db, Array.from({ length: 101 }, (_, i) => String(i))), /Unavailable/);
    assert.deepEqual(batches, [100, 1]);
});

test('messenger restricts people and both message search scopes to listed senders', async () => {
    const db = fakeSupabase({ tables });
    const filters = [];
    const client = { from(table) {
        const q = db.from(table);
        q.or = expression => { filters.push(expression); return q; };
        return q;
    } };
    const deps = {
        messengerDisplayName,
        messengerWorkspace: { searchMessengerWorkspace: async () => profiles.map(p => ({ id: p.id, sender_id: p.id })) },
    };
    const found = await request('messenger/global-search', client, { method: 'POST', body: { people: true, query: '42' } }, deps, { id: 'viewer' });
    assert.equal(found.statusCode, 200);
    assert.deepEqual([...new Set(found.body.results.map(r => r.id))], ['player']);
    assert.match(filters[0], /player_number\.ilike\.42/);
    for (const path of ['global-search', 'search-messages']) {
        const res = await request('messenger/' + path, db, { method: 'POST', body: { conversationId: 'room', query: 'cards' } }, deps);
        assert.equal(res.statusCode, 200);
        assert.deepEqual(res.body.results.map(r => r.id), ['player']);
    }
});

test('time attack fills from the second page after repeated scores and never reads raw players', async () => {
    const scores = Array.from({ length: 101 }, (_, i) => ({
        id: String(i).padStart(3, '0'), user_id: i < 100 ? 'river' : 'turn', username: i < 100 ? 'River' : 'Turn',
        correct_count: 101 - i, mode: 'time-attack', server_verified: true,
    }));
    const db = fakeSupabase({ tables: { hub_listed_trivia_scores: scores, trivia_scores: [{ username: 'Deleted-123' }] } });
    const res = await request('trivia/leaderboard', db, { query: { panel: 'time-attack' } }, {
        publicLeaderboardNames, dailyLeaderboardHelper, progressAccount,
        authCookieHelper: { hasAuthCredentialHeader: () => false }, getTodayCST: { getTodayCST: () => '2026-12-30' },
    });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body.entries, [{ rank: 1, username: 'River', score: 101 }, { rank: 2, username: 'Turn', score: 1 }]);
    assert.match(res.headers['Cache-Control'], /no-store/);
});
