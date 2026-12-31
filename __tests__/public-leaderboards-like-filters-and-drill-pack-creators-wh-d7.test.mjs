/**
 * Security lane WH-D7 (2026-12-10). The contained Lows WH-D6 left open, each
 * run through its real handler against a stand-in database:
 *
 *   1. GET /api/poker/leaderboards published every ranked player's account id
 *      in a signed-out, CDN-shared answer. Entries now carry an opaque
 *      per-response key; a signed-in caller gets `is_viewer` on their own row
 *      in a private answer.
 *   2. GET /api/poker/game-predictions and /api/poker/peak-activity matched a
 *      venue name in ILIKE with its LIKE wildcards stripped, not escaped, and
 *      the timezone lookup wrapped a raw name in %...%. Names are now matched
 *      literally (\% \_ \\ escaped).
 *   3. POST /api/training/drill-pack signed a share link for any anonymous
 *      caller with a caller-chosen creator name. Sign-in is required and the
 *      creator name comes from the caller's profile.
 *   4. /api/club-arena/table-chat stored the Dealer display name with an emoji.
 *
 * Restricted cases fail on the code before the fix:
 *   API_ROUTE_VM_ROOT=<tree with the previous files> node --experimental-vm-modules --test <this file>
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createRouteContext, loadModule, response } from './helpers/api-route-vm.mjs';

const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CLUB = '44444444-4444-4444-8444-444444444444';
const TABLE = '55555555-5555-4555-8555-555555555555';
const ENV = { SUPABASE_SERVICE_ROLE_KEY: 'unit-test', NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.invalid' };

/** A stand-in that records every builder call and projects selected columns. */
function database(tables, log = []) {
    function from(table) {
        const state = { columns: null, filters: [], calls: [] };
        log.push({ table, calls: state.calls });
        const run = () => {
            const hit = (tables[table] || []).filter((row) => state.filters.every((fn) => fn(row)));
            const rows = hit.map((row) => (state.columns ? Object.fromEntries(state.columns.filter((c) => c in row).map((c) => [c, row[c]])) : { ...row }));
            return { data: state.single ? (rows[0] || null) : rows, error: null };
        };
        const api = new Proxy({}, {
            get(_t, prop) {
                if (prop === 'then') return (resolve, reject) => Promise.resolve().then(run).then(resolve, reject);
                return (...args) => {
                    state.calls.push([prop, ...args]);
                    if (prop === 'select') {
                        const flat = String(args[0] || '*').split(',').map((c) => c.trim()).filter(Boolean);
                        state.columns = flat.includes('*') ? null : flat;
                    } else if (prop === 'eq') {
                        state.filters.push((r) => String(r[args[0]]) === String(args[1]));
                    } else if (prop === 'in') {
                        state.filters.push((r) => args[1].map(String).includes(String(r[args[0]])));
                    } else if (prop === 'range' && args[0] > 0) {
                        state.filters.push(() => false);
                    } else if (prop === 'maybeSingle') {
                        state.single = true;
                    }
                    return api;
                };
            },
        });
        return api;
    }
    return { from, rpc: async () => ({ data: null, error: null }) };
}

const PROFILES = [
    { id: A, username: 'alice', display_name: 'Alice', avatar_url: 'https://x.invalid/a.png' },
    { id: B, username: 'bob', display_name: 'Bob', avatar_url: 'https://x.invalid/b.png' },
];
const CHECKINS = [
    { user_id: A, created_at: '2026-12-01T10:00:00Z' },
    { user_id: A, created_at: '2026-12-02T10:00:00Z' },
    { user_id: B, created_at: '2026-12-02T11:00:00Z' },
];

const globals = { Date, JSON, Object, Number, String, Array, Set, Map, Math, parseInt, Promise, Boolean, RegExp, Error };

async function leaderboards(query, { viewer = null, authorization } = {}) {
    const db = database({ venue_checkins: CHECKINS, venue_reviews: [], social_posts: [], hub_listed_profiles: PROFILES });
    const context = createRouteContext({ process: { env: ENV }, ...globals });
    const route = await loadModule('pages/api/poker/leaderboards.js', {
        supabaseServerClient: { createClient: () => db },
        apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {} } },
        apiErrorHandler: { reportApiError() {} },
        serverAuth: { getServerUserWithFallback: async () => (viewer ? { user: { id: viewer }, error: null } : { user: null, error: 'Invalid' }) },
    }, context);
    const res = response();
    await route.namespace.default({ method: 'GET', headers: authorization ? { authorization } : {}, query, url: '/x' }, res);
    return res;
}

for (const type of ['checkins', 'overall']) {
    test(`restricted: the signed-out ${type} leaderboard carries no account id (FAILS before the fix)`, async () => {
        const res = await leaderboards({ type });
        assert.equal(res.statusCode, 200, JSON.stringify(res.body));
        const text = JSON.stringify(res.body);
        assert.ok(!text.includes(A) && !text.includes(B), text);
        assert.match(String(res.headers['Cache-Control']), /^public/);
    });
}

test('legitimate: the signed-out leaderboard still names and ranks players with a unique key per row', async () => {
    const res = await leaderboards({ type: 'checkins' });
    assert.deepEqual(res.body.leaders.map((l) => [l.rank, l.user.username, l.user.display_name, l.count]), [[1, 'alice', 'Alice', 2], [2, 'bob', 'Bob', 1]]);
    assert.equal(new Set(res.body.leaders.map((l) => l.key)).size, 2);
    assert.ok(res.body.leaders.every((l) => l.is_viewer === undefined), 'a shared answer marks nobody');
});

test('legitimate: a signed-in viewer gets their own row marked in a private answer, still with no account ids (FAILS before the fix)', async () => {
    const res = await leaderboards({ type: 'overall' }, { viewer: B, authorization: 'Bearer caller-token' });
    assert.equal(res.statusCode, 200);
    assert.equal(res.headers['Cache-Control'], 'private, no-store');
    const mine = res.body.leaders.filter((l) => l.is_viewer === true);
    assert.equal(mine.length, 1);
    assert.equal(mine[0].user.username, 'bob');
    assert.ok(!JSON.stringify(res.body).includes(B));
});

test('restricted: a token that does not verify marks nobody and is never shared-cached', async () => {
    const res = await leaderboards({ type: 'overall' }, { viewer: null, authorization: 'Bearer forged' });
    assert.equal(res.statusCode, 200);
    assert.equal(res.headers['Cache-Control'], 'private, no-store');
    assert.ok(res.body.leaders.every((l) => l.is_viewer === undefined));
});

// --- ILIKE venue names -------------------------------------------------------

const VENUE = { id: 7, name: 'Bob_s 100% Poker', state: 'NV' };

async function pokerRoute(path, query) {
    const log = [];
    const db = database({ poker_venues: [VENUE], game_live_history: [], venue_live_history: [] }, log);
    const context = createRouteContext({ process: { env: ENV }, ...globals });
    const route = await loadModule(path, {
        supabaseServerClient: { createClient: () => db },
        'normalize-game': { gameShortLabel: (g) => g, normalizeGameName: (g) => g },
        apiErrorHandler: { reportApiError() {} },
        httpCache: { sendJsonWithEtag: (_req, res, body) => res.status(200).json(body) },
        apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {} } },
        dataTruth: {
            PNM_TRUTH_CONTRACT_VERSION: 'test',
            QUALIFIED_OBSERVED_SOURCES: ['observed'],
            historicalCoverage: () => ({ distinctDays: 0, qualifies: false }),
            tableCountFromRow: (r) => Number(r?.tables || 0),
        },
    }, context);
    const res = response();
    await route.namespace.default({ method: 'GET', headers: {}, query, url: '/x' }, res);
    const ilikes = log.flatMap((q) => q.calls.filter((c) => c[0] === 'ilike').map((c) => [q.table, c[1], c[2]]));
    return { res, ilikes };
}

for (const path of ['pages/api/poker/game-predictions.js', 'pages/api/poker/peak-activity.js']) {
    test(`restricted: ${path} matches a venue name literally, wildcards escaped (FAILS before the fix)`, async () => {
        const { ilikes } = await pokerRoute(path, { venue_id: '7' });
        const history = ilikes.find(([table, column]) => table.endsWith('live_history') && column === 'venue_name');
        assert.ok(history, JSON.stringify(ilikes));
        assert.equal(history[2], 'Bob\\_s 100\\% Poker');
    });
}

// --- drill packs -------------------------------------------------------------

async function drillPack(body, { user = null } = {}) {
    const minted = [];
    const db = database({ profiles: [{ id: A, display_name: 'Alice Coach', username: 'alice' }] });
    const context = createRouteContext({ process: { env: ENV }, ...globals });
    const route = await loadModule('pages/api/training/drill-pack.js', {
        apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
        trainingApiUtils: { withTiming() {}, withTrainingQueryTimeout: (promise) => promise },
        apiErrorHandler: { reportApiError() {} },
        TRAINING_LIBRARY: { default: [{ id: 'cash-002' }] },
        drillPackSigner: {
            signDrillPackToken: (payload) => { minted.push(payload); return `signed.${minted.length}`; },
            verifyDrillPackToken: () => ({ ok: true, pack: { ...minted.at(-1) } }),
        },
        supabaseServerClient: { createClient: () => db },
        // 2026-12-11: the creator's own profile is read with the creator's token.
        callerSupabase: { callerSupabase: () => db },
        serverAuth: { getServerUserWithFallback: async () => (user ? { user: { id: user }, error: null } : { user: null, error: 'No token' }) },
    }, context);
    const res = response();
    await route.namespace.default({ method: 'POST', headers: user ? { authorization: 'Bearer caller-token' } : {}, body, query: {}, url: '/x' }, res);
    return { res, minted };
}

test('restricted: a signed-out caller cannot mint a signed drill pack (FAILS before the fix)', async () => {
    const { res, minted } = await drillPack({ title: 'Official', gameId: 'cash-002', creatorName: 'Smarter.Poker Staff' });
    assert.equal(res.statusCode, 401, JSON.stringify(res.body));
    assert.equal(minted.length, 0);
});

test('restricted: the creator name comes from the signed-in profile, not the request body (FAILS before the fix)', async () => {
    const { res, minted } = await drillPack({ title: 'My Pack', gameId: 'cash-002', creatorName: 'Smarter.Poker Staff' }, { user: A });
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    assert.equal(minted[0].creatorName, 'Alice Coach');
    assert.equal(minted[0].title, 'My Pack');
    assert.ok(res.body.shareUrl.startsWith('https://smarter.poker/hub/training/arena/'));
});

// --- table chat dealer line ----------------------------------------------------

test('restricted: the table chat Dealer line is stored with a plain-text name (FAILS before the fix)', async () => {
    const writes = [];
    const db = {
        from(table) {
            const calls = [];
            const api = new Proxy({}, {
                get(_t, prop) {
                    if (prop === 'then') {
                        return (resolve) => {
                            if (table === 'tables') return resolve({ data: { id: TABLE, is_anonymous: false, club_id: CLUB }, error: null });
                            if (table === 'club_members') return resolve({ data: { role: 'owner', status: 'active', is_active: true }, error: null });
                            if (table === 'table_chat') return resolve({ data: { id: 'row-1' }, error: null });
                            return resolve({ data: null, error: null });
                        };
                    }
                    return (...args) => { calls.push([prop, ...args]); if (prop === 'insert') writes.push({ table, row: args[0] }); return api; };
                },
            });
            return api;
        },
        rpc: async () => ({ data: null, error: null }),
    };
    const context = createRouteContext({ process: { env: { ...ENV, SUPABASE_SERVICE_ROLE_KEY: 'unit-test-service-role-key-0123456789' } }, require: () => ({ checkIdempotency: () => false }), ...globals });
    const route = await loadModule('pages/api/club-arena/table-chat.js', {
        clubDataAuthorization: { isClubStaffMembership: (m) => Boolean(m && ['owner', 'admin'].includes(m.role)) },
        serverAuth: { getServerUserWithFallback: async () => ({ user: { id: A }, error: null }) },
        supabaseServerClient: { createClient: () => db },
        sanitize: { sanitizeNote: (value, max) => String(value).slice(0, max) },
        apiRateLimit: { applyRateLimit: () => true, LIMITS: {} },
        apiErrorHandler: { reportApiError() {} },
    }, context);
    const res = response();
    await route.namespace.default({ method: 'POST', headers: { authorization: 'Bearer caller-token' }, body: { action: 'dealer_msg', tableId: TABLE, clubId: CLUB, message: 'Break in five minutes' }, query: {}, url: '/x' }, res);
    assert.equal(res.statusCode, 201, JSON.stringify(res.body));
    const row = writes.find((w) => w.table === 'table_chat')?.row;
    assert.equal(row?.display_name, 'Dealer');
    assert.match(row.display_name, /^[\x20-\x7e]+$/);
});

// --- custom training game ids --------------------------------------------------

async function customTrain(gameId) {
    const reads = [];
    const context = createRouteContext({ process: { env: ENV }, console: { warn() {}, log() {}, error() {}, debug() {} }, ...globals });
    class SolverPolicyService {
        constructor() {}
        async readSolvedRows(args) { reads.push(args); return { rows: [] }; }
    }
    class CustomTrainingConfigError extends Error {}
    const route = await loadModule('pages/api/training/custom-train.js', {
        serverAuth: { getServerUserWithFallback: async () => ({ user: { id: A }, error: null }) },
        'node:crypto': { createHash: () => ({ update() { return this; }, digest: () => 'x' }), randomUUID: () => 'u' },
        supabaseServerClient: { createClient: () => database({}) },
        DeterministicGTOEngine: { DeterministicGTOEngine: class {} },
        deterministicEnginePatches: { applyDeterministicEnginePatches() {} },
        SolverPolicyService: { SolverPolicyService },
        apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {} } },
        trainingApiUtils: { sanitizeParam: (v, n) => (typeof v === 'string' ? v.slice(0, n) : ''), withTiming() {}, withTrainingQueryTimeout: (promise) => promise },
        apiErrorHandler: { reportApiError() {} },
        questionContract: { enforceTrainingQuestionContract: (q) => q, isTrainingQuestionValid: () => true },
        gradingReceipt: { createTrainingSessionId: () => 'session-1' },
        trainingAttemptDelivery: { isTrainingAttemptContractError: () => false, prepareTrainingAttemptDelivery() {}, recordTrainingQuestionsServedForAttempt() {} },
        questionSelectionContract: { trainingQuestionMatchesSelection: () => true, normalizeTrainingGameMode: () => 'full', normalizeTrainingHandSelection: () => 'all' },
        trainingPersistence: { trainingPersistenceUnavailableBody: () => ({}) },
        customTrainerConfigContract: {
            CustomTrainingConfigError,
            customTrainingBoardMatchesTexture: () => true,
            customTrainingAttemptConfig: () => ({}),
            customTrainingQuestionMatchesConfig: () => true,
            normalizeCustomTrainingConfig: () => ({ gameType: 'cash', position: 'BTN', stackDepth: 100, street: 'flop', boardTexture: 'any', questionsCount: 10, pioGameTypes: ['hu_cash'], villainPosition: 'any' }),
        },
        cacheTruthPersistence: { persistCanonicalTrainingQuestions: async () => [] },
        TRAINING_LIBRARY: { default: [{ id: 'cash-002' }] },
    }, context);
    const res = response();
    await route.namespace.default({ method: 'GET', headers: { authorization: 'Bearer caller-token' }, query: { gameId, level: '12', count: '10' }, url: '/x' }, res);
    return { res, reads };
}

test('restricted: Custom Training refuses a game id that is not in the catalog (FAILS before the fix)', async () => {
    const { res, reads } = await customTrain('made-up-game');
    assert.equal(res.statusCode, 404, JSON.stringify(res.body));
    assert.equal(reads.length, 0, 'no solver rows were read for an invented game');
});

test('legitimate: Custom Training still runs for a catalog game', async () => {
    const { res, reads } = await customTrain('cash-002');
    assert.equal(reads.length, 1);
    assert.equal(res.statusCode, 422);
    assert.equal(res.body.code, 'TRAINING_CUSTOM_EXACT_MATCH_UNAVAILABLE');
});

// --- node chain runouts ----------------------------------------------------------

test('restricted: runout lookups for different flops share one solver index read (FAILS before the fix)', async () => {
    const pages = [];
    const turnRow = {
        id: '11111111-1111-4111-8111-111111111111', scenario_hash: 'v31:tree:x:1', game_type: 'gto_v31_training_multistreet', stack_depth: 100, street: 'turn', quality_status: 'validated',
        strategy_matrix_v2: { nodes: [{ complete_public_state: { node: 'r:0:c', board: 'AsKd7c2h', root_board: 'AsKd7c', street: 'turn', chips_per_bb: 100, pot_chips: 600, to_call_chips: 0, acting_solver_player: 'OOP' }, node_context: { hero_position: 'BB', opponent_position: 'BTN', node_role: 'probe' }, action_specs: {} }] },
    };
    const db = {
        from(table) {
            const calls = [];
            const api = new Proxy({}, {
                get(_t, prop) {
                    if (prop === 'then') {
                        return (resolve) => {
                            const range = calls.find((c) => c[0] === 'range');
                            if (table === 'solved_spots_gold' && range) { pages.push(range[1]); return resolve({ data: range[1] === 0 ? [turnRow] : [], error: null }); }
                            return resolve({ data: [], error: null });
                        };
                    }
                    return (...args) => { calls.push([prop, ...args]); return api; };
                },
            });
            return api;
        },
    };
    const context = createRouteContext({ process: { env: ENV }, ...globals });
    const route = await loadModule('pages/api/training/node-chain.js', {
        supabaseServerClient: { createClient: () => db },
        apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {} } },
        trainingApiUtils: { sanitizeParam: (v, n) => (typeof v === 'string' ? v.slice(0, n) : ''), withTiming() {}, withTrainingQueryTimeout: (promise) => promise },
        apiErrorHandler: { reportApiError() {} },
        pioV31Spot: { readPioV31Spot: () => ({ ok: true, spot: { servingBlockers: [] } }) },
        pioV31WhyEngine: { buildPioV31RangeMatrix: () => ({ actions: [{ family: 'bet', frequencyPct: 40 }, { family: 'check', frequencyPct: 60 }] }) },
        wave9Logic: { classifyRunoutCard: () => 'blank' },
    }, context);
    for (const flop of ['2c3d4h', '5c6d7h', '8c9dTh', 'AsKd7c']) {
        const res = response();
        await route.namespace.default({ method: 'GET', headers: {}, query: { mode: 'runouts', flop }, url: '/x' }, res);
        assert.ok([200, 404].includes(res.statusCode), JSON.stringify(res.body));
        if (flop === 'AsKd7c') assert.equal(res.statusCode, 200);
    }
    assert.equal(pages.length, 1, `the solver index was read ${pages.length} times`);
});

// --- public home game listing ----------------------------------------------------

test('restricted: the public venue listing does not publish home game host account ids (FAILS before the fix)', async () => {
    const { readFile } = await import('node:fs/promises');
    const { resolve: resolvePath } = await import('node:path');
    const root = process.env.API_ROUTE_VM_ROOT ? resolvePath(process.env.API_ROUTE_VM_ROOT) : resolvePath(fileURLToPath(new URL('..', import.meta.url)));
    const source = await readFile(`${root}/pages/api/poker/venues.js`, 'utf8');
    const start = source.indexOf('async function fetchPublicHomeGroups(');
    const end = source.indexOf('// NOTE: the former `findDailyTournaments`', start);
    assert.ok(start > 0 && end > start);
    const projection = await import('../src/lib/home-games/publicVenueProjection.mjs');
    const group = { id: '22222222-2222-4222-8222-222222222222', name: 'Kitchen Table', city: 'Oak Park', state: 'IL', latitude: 41.9, longitude: -87.8, owner_id: A, settings: {}, is_active: true, inactivity_hidden_sent_at: null, is_private: false };
    const db = {
        from(table) {
            const q = new Proxy({}, {
                get(_t, prop) {
                    if (prop === 'then') return (resolve) => resolve({ data: table === 'commander_home_groups' ? [group] : [{ id: 'page', slug: 'kitchen-table', linked_entity_id: group.id, is_public: true }], error: null });
                    return () => q;
                },
            });
            return q;
        },
    };
    const { offeredGames, tournamentCard } = await import('../src/lib/home-games/venueSchedule.mjs');
    const run = new Function('venueTournaments', 'offeredGames', 'tournamentCard', 'getSupabase', 'HOME_GROUP_INACTIVITY_DAYS', 'publicHomeGroupsByLinkedPages', 'publicHomeGameSettings', 'publicDistanceToGroup', 'jitterCoord', 'shieldPublicHomeGameAddress', 'homeGameUrl',
        `${source.slice(start, end)}; return fetchPublicHomeGroups;`);
    const fetchPublicHomeGroups = run(async () => new Map(), offeredGames, tournamentCard, () => db, 45, projection.publicHomeGroupsByLinkedPages, projection.publicHomeGameSettings, () => ({ miles: null }), () => ({ lat: 41.9, lng: -87.8 }), (v) => v, () => '/hub/home-games/kitchen-table');
    const rows = await fetchPublicHomeGroups({ state: 'IL' });
    assert.equal(rows.length, 1);
    assert.equal(rows[0].name, 'Kitchen Table');
    assert.ok(!JSON.stringify(rows).includes(A), JSON.stringify(rows));
});
