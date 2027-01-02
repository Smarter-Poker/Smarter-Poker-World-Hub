/**
 * Route audit WH-D6 (2026-12-10), the contained fixes lane WH-D4 listed:
 *
 *   POST /api/poker/search-gaps, POST /api/poker/search-telemetry,
 *   POST /api/training/log-request    signed-out writes behind the in-memory
 *                                     limiter only (one bucket per serverless
 *                                     instance). The durable counter now
 *                                     decides whether the row is written.
 *   POST /api/poker/live-games        stored game_type, stakes, notes and
 *                                     wait_time as sent, for any venue number
 *   POST /api/poker/reviews           review_text and reviewer_name unbounded
 *   PATCH /api/poker/reviews          one account could add any number of
 *                                     helpful votes to one review
 *   GET /api/training/pvp-match,
 *   GET /api/training/leaderboard     account ids in the public, CDN-cached
 *                                     signed-out answer
 *   POST /api/ai/solve-question,
 *   POST /api/ai/batch-solve          threw on a string body that is not JSON
 *   GET /api/ai/odds                  answered with the engine's error text
 *
 * Every case runs the real handler. The durable limiter is the real
 * src/lib/apiRateLimit.js against a stand-in check_rate_limit_strict.
 * Run: node --experimental-vm-modules --test __tests__/signed-out-writes-reports-votes-and-ids-are-bounded-wh-d6.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import nodeCrypto from 'node:crypto';
import { createRouteContext, loadModule, response, strictLimiter } from './helpers/api-route-vm.mjs';
import * as discoverySearch from '../src/lib/poker-near-me/discoverySearch.mjs';
import * as postgrestInput from '../src/lib/security/postgrestInput.mjs';
import * as leaderboardPeriod from '../src/lib/training/leaderboardPeriod.mjs';
import * as leaderboardDimensions from '../src/lib/training/leaderboardDimensions.mjs';
import * as leaderboardQualification from '../src/lib/training/leaderboardQualification.mjs';

const PLAYER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const REVIEW = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
// VERCEL_ENV: the search and training event routes store only on the production site (isProductionRuntime).
const ENV = { SUPABASE_SERVICE_ROLE_KEY: 'unit-test', NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.invalid', CRON_SECRET: 'unit-test-cron-secret-0123456789', VERCEL_ENV: 'production' };

/** A stand-in that projects selected columns and applies filters and writes. */
function database(tables, rpc = {}) {
    const calls = { rpc: [], inserts: [], updates: [] };
    function from(table) {
        const state = { op: 'select', columns: null, filters: [], patch: null, rows: null, limit: null };
        const run = () => {
            const all = tables[table] || (tables[table] = []);
            if (state.op === 'insert') {
                const added = state.rows.map((r, i) => ({ id: `${table}-${all.length + i + 1}`, ...r }));
                all.push(...added);
                calls.inserts.push({ table, rows: added });
                return { data: project(added), error: null };
            }
            let hit = all.filter(row => state.filters.every(fn => fn(row)));
            if (state.op === 'update') {
                hit.forEach(r => Object.assign(r, state.patch));
                calls.updates.push({ table, patch: state.patch, count: hit.length });
            }
            if (state.limit != null) hit = hit.slice(0, state.limit);
            return { data: project(hit), error: null, count: hit.length };
        };
        const project = rows => rows.map(row => (state.columns
            ? Object.fromEntries(state.columns.filter(c => c in row).map(c => [c, row[c]]))
            : { ...row }));
        const api = {
            select(list) {
                const flat = String(list || '*').split(',').map(c => c.trim()).filter(Boolean);
                state.columns = flat.includes('*') || flat.length === 0 ? null : flat;
                return api;
            },
            insert(rows) { state.op = 'insert'; state.rows = Array.isArray(rows) ? rows : [rows]; return api; },
            update(patch) { state.op = 'update'; state.patch = patch; return api; },
            eq(c, v) { state.filters.push(r => String(r[c]) === String(v)); return api; },
            in(c, v) { state.filters.push(r => v.map(String).includes(String(r[c]))); return api; },
            gt() { return api; }, gte(c, v) { state.filters.push(r => r[c] >= v); return api; }, lt(c, v) { state.filters.push(r => r[c] < v); return api; }, or() { return api; }, ilike() { return api; },
            order() { return api; }, range() { return api; },
            limit(n) { state.limit = n; return api; },
            async maybeSingle() { const r = run(); return { ...r, data: r.data[0] ?? null }; },
            then(resolve, reject) { return Promise.resolve().then(run).then(resolve, reject); },
        };
        return api;
    }
    return {
        calls, tables, from,
        async rpc(name, args) {
            calls.rpc.push({ name, args });
            const impl = rpc[name];
            if (!impl) return { data: null, error: { message: `function ${name} not stubbed` } };
            return impl(args);
        },
        auth: { async getUser(token) { return token === 'player' ? { data: { user: { id: PLAYER } }, error: null } : { data: null, error: { message: 'invalid' } }; } },
    };
}

function routeContext(env = ENV, extra = {}) {
    return createRouteContext({
        process: { env, getBuiltinModule: name => (name === 'node:crypto' ? nodeCrypto : null) },
        Date, JSON, Object, Number, String, Array, Set, Map, Math, parseInt, parseFloat, Promise, Boolean, RegExp, Error, RangeError,
        ...extra,
    });
}

/** The real rate limit module, with the shared package's LIMITS stubbed. */
async function realRateLimit(context) {
    return loadModule('src/lib/apiRateLimit.js', { apiRateLimit: { LIMITS: { write: { max: 1e9 }, read: { max: 1e9 } } } }, context);
}

const signedOut = (ip, body) => ({ method: 'POST', headers: { 'x-real-ip': ip }, url: '/x', body, query: {} });
const count = (db, name) => db.calls.rpc.filter(c => c.name === name).length;

// ── POST /api/poker/search-gaps ────────────────────────────────────────────
async function searchGaps(db, env = ENV) {
    const context = routeContext(env);
    const route = await loadModule('pages/api/poker/search-gaps.js', {
        'supabase-js': { createClient: () => db },
        apiRateLimit: await realRateLimit(context),
        apiErrorHandler: { reportApiError() {} },
        discoverySearch: { ...discoverySearch },
    }, context);
    return async (ip, body = { surface: 'global-search', query: 'omaha in boise' }) => {
        const res = response();
        await route.namespace.default(signedOut(ip, body), res);
        return res;
    };
}

test('restricted: one address cannot record more than the durable cap of no-result searches', async () => {
    const db = database({}, { check_rate_limit_strict: strictLimiter(), pnm_record_search_gap: async () => ({ data: 1, error: null }) });
    const post = await searchGaps(db);
    const answers = [];
    for (let i = 0; i < 25; i++) answers.push(await post('203.0.113.9'));
    assert.equal(count(db, 'pnm_record_search_gap'), 20);
    assert.deepEqual(answers.slice(20).map(r => [r.statusCode, r.body.recorded]), Array(5).fill([202, false]));
});

test('legitimate: a search inside the cap is recorded, and another address is counted on its own', async () => {
    const db = database({}, { check_rate_limit_strict: strictLimiter(), pnm_record_search_gap: async () => ({ data: 3, error: null }) });
    const post = await searchGaps(db);
    const res = await post('203.0.113.9');
    assert.deepEqual([res.statusCode, res.body.recorded, res.body.count], [202, true, 3]);
    for (let i = 0; i < 25; i++) await post('203.0.113.9');
    assert.equal((await post('198.51.100.4')).body.recorded, true);
});

test('restricted: when the durable counter cannot be read nothing is recorded and the page gets no error', async () => {
    const db = database({}, { check_rate_limit_strict: async () => ({ data: null, error: { message: 'down' } }), pnm_record_search_gap: async () => ({ data: 1, error: null }) });
    const res = await (await searchGaps(db))('203.0.113.9');
    assert.deepEqual([res.statusCode, res.body.success, res.body.recorded], [202, true, false]);
    assert.equal(count(db, 'pnm_record_search_gap'), 0);
});

test('restricted: the durable key never contains the address itself', async () => {
    const db = database({}, { check_rate_limit_strict: strictLimiter(), pnm_record_search_gap: async () => ({ data: 1, error: null }) });
    await (await searchGaps(db))('203.0.113.9');
    const key = db.calls.rpc.find(c => c.name === 'check_rate_limit_strict').args.p_key;
    assert.match(key, /^pnm-search-gap:a:[0-9a-f]{32}$/);
    assert.equal(key.includes('203.0.113.9'), false);
});

// ── POST /api/poker/search-telemetry ───────────────────────────────────────
test('restricted: zero-result telemetry shares the same durable cap and still answers 204', async () => {
    const db = database({}, { check_rate_limit_strict: strictLimiter(), pnm_record_search_gap: async () => ({ data: 1, error: null }) });
    const context = routeContext(ENV, { console: { info() {}, warn() {} } });
    const route = await loadModule('pages/api/poker/search-telemetry.js', {
        'supabase-js': { createClient: () => db },
        apiRateLimit: await realRateLimit(context),
        discoverySearch: { ...discoverySearch },
    }, context);
    const statuses = new Set();
    for (let i = 0; i < 26; i++) {
        const res = { ...response(), end() { this.headersSent = true; return this; } };
        await route.namespace.default(signedOut('203.0.113.9', { event_type: 'zero_results', query_bucket: 'stud in fargo', surface: 'global_search' }), res);
        statuses.add(res.statusCode);
    }
    assert.deepEqual([...statuses], [204]);
    assert.equal(count(db, 'pnm_record_search_gap'), 20);
});

// ── POST /api/training/log-request ─────────────────────────────────────────
async function logRequest(db, user = null) {
    const context = routeContext();
    const route = await loadModule('pages/api/training/log-request.js', {
        serverAuth: { getServerUserWithFallback: async () => ({ user, error: user ? null : 'none' }) },
        supabaseServerClient: { createClient: () => db },
        apiRateLimit: await realRateLimit(context),
        trainingApiUtils: { withTiming() {}, withTrainingQueryTimeout: (promise) => promise },
    }, context);
    return async (ip, body, headers = {}) => {
        const res = { ...response(), end() { this.headersSent = true; return this; } };
        await route.namespace.default({ ...signedOut(ip, body), headers: { 'x-real-ip': ip, ...headers } }, res);
        return res;
    };
}

test('restricted: a signed-out caller cannot add more than the durable cap of training events', async () => {
    const db = database({}, { check_rate_limit_strict: strictLimiter() });
    const post = await logRequest(db);
    let last;
    for (let i = 0; i < 36; i++) last = await post('203.0.113.9', { ref: 'reels', vid: `v${i}` });
    assert.equal((db.tables.training_events || []).length, 30);
    assert.deepEqual([last.statusCode, last.body.ok, last.body.recorded], [200, true, false]);
});

test('restricted: a training event stores short strings only, never a nested object or a long list', async () => {
    const db = database({}, { check_rate_limit_strict: strictLimiter() });
    const post = await logRequest(db);
    await post('203.0.113.9', { ref: { $where: 'x'.repeat(50) }, vid: 'v1', tags: Array(40).fill({ deep: 'y' }), matchedGameIds: Array(30).fill('g'.repeat(200)) });
    const [row] = db.tables.training_events;
    assert.equal(row.event_data.source_ref, '');
    assert.equal(row.event_data.video_tags.length, 0);
    assert.equal(row.event_data.matched_game_ids.length, 20);
    assert.equal(row.event_data.matched_game_ids[0].length, 80);
});

test('legitimate: a signed-in Train This Spot click is recorded against the account and counted per account', async () => {
    const db = database({}, { check_rate_limit_strict: strictLimiter() });
    const post = await logRequest(db, { id: PLAYER });
    const res = await post('203.0.113.9', { ref: 'video-library', vid: 'abc', title: 'River Bluff', tags: 'river,bluff', matchedGameIds: ['cash-002'] }, { authorization: 'Bearer token' });
    assert.deepEqual([res.statusCode, res.body.ok], [200, true]);
    const [row] = db.tables.training_events;
    assert.equal(row.user_id, PLAYER);
    assert.deepEqual(JSON.parse(JSON.stringify(row.event_data)), { source_ref: 'video-library', video_id: 'abc', video_title: 'River Bluff', video_source: '', video_tags: ['river', 'bluff'], matched_game_ids: ['cash-002'] });
    assert.equal(db.calls.rpc[0].args.p_key, `train-this-spot:u:${PLAYER}`);
});

// ── POST /api/poker/live-games ─────────────────────────────────────────────
async function reportGame(body, db = database({ poker_venues: [{ id: 77, name: 'Fixture Card Room' }] })) {
    const context = routeContext(ENV, {
        require(name) { if (name.endsWith('cors')) return { applyCors: () => true }; throw new Error(`unexpected require: ${name}`); },
    });
    const route = await loadModule('pages/api/poker/live-games.js', {
        tableReportReward: { rewardAgreement: async () => 0, isAtRoom: () => false },
        awardGuard: { safeAward: async () => ({ ok: false }) },
        serverAuth: { getServerUserWithFallback: async () => ({ user: { id: PLAYER }, error: null }) },
        supabaseServerClient: { createClient: () => db },
        'poker-venue-directory-snapshot.json': { default: { venues: [{ id: 77, name: 'Fixture Card Room' }] } },
        apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {}, read: {} } },
        apiErrorHandler: { reportApiError() {} },
        commanderBridge: { fetchCommanderLiveBridge: async () => ({ commanderGamesFlat: [], homeGamesFlat: [] }) },
    }, context);
    const res = response();
    await route.namespace.default({ method: 'POST', headers: { authorization: 'Bearer token' }, query: {}, body }, res);
    return { res, db };
}

const goodReport = { venue_id: '77', game_type: 'NL Holdem', stakes: '1/3', table_count: 2, wait_time: 15, notes: 'Two tables,  one must-move' };

for (const [name, patch] of [
    ['a game type that is an object', { game_type: { toString: 'x' } }],
    ['a game type of markup', { game_type: '<img src=x onerror=alert(1)>' }],
    ['a game type longer than the bound', { game_type: 'N'.repeat(41) }],
    ['stakes longer than the bound', { stakes: '1/' + '2'.repeat(60) }],
    ['stakes that are an array', { stakes: ['1/2'] }],
    ['notes longer than the bound', { notes: 'n'.repeat(501) }],
    ['notes that are an object', { notes: { a: 1 } }],
    ['a table count out of range', { table_count: 100000 }],
    ['a table count that is not a number', { table_count: 'many' }],
    ['a wait time that is text', { wait_time: 'forever' }],
    ['a wait time out of range', { wait_time: 100000 }],
    ['a venue number that is not a whole number', { venue_id: '77 or 1=1' }],
]) {
    test(`restricted: a live game report with ${name} is refused and nothing is stored`, async () => {
        const { res, db } = await reportGame({ ...goodReport, ...patch });
        assert.equal(res.statusCode, 400, JSON.stringify(res.body));
        assert.equal((db.tables.live_games || []).length, 0);
    });
}

test('restricted: a live game report for a venue that does not exist is refused', async () => {
    const { res, db } = await reportGame({ ...goodReport, venue_id: 999999 });
    assert.equal(res.statusCode, 404);
    assert.equal((db.tables.live_games || []).length, 0);
});

test('legitimate: any signed-in player can still report a game at a listed room, and the stored row is exactly the cleaned report', async () => {
    const { res, db } = await reportGame({ ...goodReport, notes: 'Two tables,‮  one\u0000 must-move' });
    assert.equal(res.statusCode, 201, JSON.stringify(res.body));
    const [row] = db.tables.live_games;
    assert.deepEqual(
        { venue_id: row.venue_id, user_id: row.user_id, game_type: row.game_type, stakes: row.stakes, table_count: row.table_count, wait_time: row.wait_time, notes: row.notes },
        { venue_id: '77', user_id: PLAYER, game_type: 'NL Holdem', stakes: '1/3', table_count: 2, wait_time: 15, notes: 'Two tables, one must-move' },
    );
    assert.equal(res.body.success, true);
    assert.equal('user_id' in res.body.game, false);
});

test('legitimate: the venue page form (blank wait, blank notes, table count as text) is accepted', async () => {
    const { res, db } = await reportGame({ venue_id: 77, game_type: 'PLO8', stakes: '$2/$5', table_count: '1', wait_time: null, notes: null });
    assert.equal(res.statusCode, 201, JSON.stringify(res.body));
    assert.equal('wait_time' in db.tables.live_games[0], false);
    assert.equal('notes' in db.tables.live_games[0], false);
});

// ── /api/poker/reviews ─────────────────────────────────────────────────────
async function reviews(db, modelCalls = []) {
    const context = routeContext({ ...ENV, XAI_API_KEY: 'unit' }, {
        require(name) { if (name.endsWith('cors')) return { applyCors: () => true }; throw new Error(`unexpected require: ${name}`); },
    });
    const route = await loadModule('pages/api/poker/reviews.js', {
        serverAuth: { getServerUserWithFallback: async () => ({ user: { id: PLAYER }, error: null }) },
        supabaseServerClient: { createClient: () => db },
        apiRateLimit: await realRateLimit(context),
        postgrestInput: { ...postgrestInput },
        apiErrorHandler: { reportApiError() {} },
        grokClient: { getGrokClient: () => ({ chat: { completions: { create: async (req) => { modelCalls.push(req); return { choices: [{ message: { content: 'PASS' } }] }; } } } }) },
        // 2026-12-10 (W1-E): moderation goes through the shared helper.
        reviewModeration: await import('../src/lib/ai/reviewModeration.mjs'),
        httpCache: { sendJsonWithEtag: (_req, res, body) => res.status(200).json(body) },
    }, context);
    return async (method, body) => {
        const res = response();
        await route.namespace.default({ method, headers: { authorization: 'Bearer player', 'x-real-ip': '203.0.113.9' }, url: '/api/poker/reviews', query: {}, body }, res);
        return res;
    };
}

const reviewWorld = () => database(
    { poker_venues: [{ id: 77, name: 'Fixture Card Room' }], profiles: [{ id: PLAYER, can_review: true }], venue_reviews: [{ id: REVIEW, user_id: OTHER, venue_id: 77, helpful_count: 4, unhelpful_count: 0 }] },
    { check_rate_limit_strict: strictLimiter(), recalculate_venue_trust_score: async () => ({ data: null, error: null }) },
);

test('restricted: a review longer than the form allows is refused before the moderation model is called', async () => {
    const db = reviewWorld();
    const modelCalls = [];
    const res = await (await reviews(db, modelCalls))('POST', { venue_id: 77, rating: 5, review_text: 'x'.repeat(2001), reviewer_name: 'Rail' });
    assert.equal(res.statusCode, 400);
    assert.equal(modelCalls.length, 0);
    assert.equal(db.tables.venue_reviews.length, 1);
});

test('restricted: review text that is not text is refused, not a server error', async () => {
    const res = await (await reviews(reviewWorld()))('POST', { venue_id: 77, rating: 5, review_text: { trim: 1 } });
    assert.equal(res.statusCode, 400);
});

test('restricted: the shown reviewer name is stored at no more than its bound', async () => {
    const db = reviewWorld();
    const res = await (await reviews(db))('POST', { venue_id: 77, rating: 4, review_text: 'Good room', reviewer_name: 'N'.repeat(5000) });
    assert.equal(res.statusCode, 201, JSON.stringify(res.body));
    assert.equal(db.tables.venue_reviews[1].reviewer_name.length, 80);
});

test('legitimate: a full-length review is stored and moderated as before', async () => {
    const db = reviewWorld();
    const modelCalls = [];
    const text = 'g'.repeat(2000);
    const res = await (await reviews(db, modelCalls))('POST', { venue_id: 77, rating: 4, review_text: text, reviewer_name: 'Railbird' });
    assert.equal(res.statusCode, 201, JSON.stringify(res.body));
    assert.equal(db.tables.venue_reviews[1].review_text, text);
    assert.equal(db.tables.venue_reviews[1].reviewer_name, 'Railbird');
    assert.equal(modelCalls.length, 1);
});

test('restricted: one account voting on one review many times moves the count once', async () => {
    const db = reviewWorld();
    const call = await reviews(db);
    const answers = [];
    for (let i = 0; i < 6; i++) answers.push(await call('PATCH', { review_id: REVIEW, action: 'helpful' }));
    assert.equal(db.tables.venue_reviews[0].helpful_count, 5);
    assert.deepEqual(answers.map(r => r.statusCode), Array(6).fill(200));
    assert.deepEqual(answers.map(r => r.body.helpful_count), Array(6).fill(5));
    assert.equal(answers[5].body.already_voted, true);
});

test('restricted: a vote with a review id that is not an id is refused', async () => {
    const res = await (await reviews(reviewWorld()))('PATCH', { review_id: `${REVIEW},user_id.neq.x`, action: 'helpful' });
    assert.equal(res.statusCode, 400);
});

test('restricted: when the durable counter cannot be read a vote changes nothing', async () => {
    const db = reviewWorld();
    db.rpc = async () => ({ data: null, error: { message: 'down' } });
    const res = await (await reviews(db))('PATCH', { review_id: REVIEW, action: 'helpful' });
    assert.equal(res.statusCode, 200);
    assert.equal(db.tables.venue_reviews[0].helpful_count, 4);
});

// ── GET /api/training/pvp-match ────────────────────────────────────────────
async function pvpLobby(user) {
    const db = database({
        training_pvp_matches: [{ id: 'm1', match_code: 'ABC123', game_id: 'cash-002', status: 'waiting', challenger_id: OTHER, opponent_id: null, hand_count: 10, shot_clock_sec: 15, created_at: '2026-12-10T00:00:00Z' }],
        hub_listed_training_pvp_ratings: [{ user_id: OTHER, elo_rating: 1500, matches_played: 9, wins: 7, losses: 2, draws: 0, total_ev_loss_bb: 1, updated_at: '2026-12-10T00:00:00Z' }],
        hub_listed_profiles: [{ id: OTHER, username: 'shark', avatar_url: null }],
    });
    const context = routeContext();
    const route = await loadModule('pages/api/training/pvp-match.js', {
        'node:crypto': { default: nodeCrypto },
        supabaseServerClient: { createClient: () => db },
        apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {}, read: {} } },
        serverAuth: { getServerUserWithFallback: async () => ({ user, status: user ? 200 : 401 }) },
        trainingApiUtils: { sanitizeParam: v => v, withTiming() {}, withTrainingQueryTimeout: (promise) => promise },
        apiErrorHandler: { reportApiError() {} },
        wave8Logic: { computeEloUpdate: () => ({}) },
        gradingReceipt: { createSignedTrainingDuelToken: () => 't', verifyTrainingDuelToken: () => null },
    }, context);
    const res = { ...response(), removeHeader() {} };
    await route.namespace.default({ method: 'GET', headers: user ? { authorization: 'Bearer token' } : {}, query: {} }, res);
    return res;
}

test('restricted: the signed-out PvP lobby answer carries no account id', async () => {
    const res = await pvpLobby(null);
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    assert.equal(JSON.stringify(res.body).includes(OTHER), false, JSON.stringify(res.body));
    assert.equal(res.body.openRooms[0].challenger_username, 'shark');
    assert.equal(res.body.openRooms[0].match_code, 'ABC123');
    assert.deepEqual([res.body.leaderboard[0].username, res.body.leaderboard[0].elo_rating], ['shark', 1500]);
});

test('legitimate: a signed-in player still gets the ids the lobby uses to mark their own room', async () => {
    const res = await pvpLobby({ id: PLAYER });
    assert.equal(res.body.openRooms[0].challenger_id, OTHER);
    assert.equal(res.body.leaderboard[0].user_id, OTHER);
    assert.equal(res.body.viewerRating.user_id, PLAYER);
});

// ── GET /api/training/leaderboard ──────────────────────────────────────────
async function trainingLeaderboard(user) {
    const periodKey = leaderboardPeriod.getLeaderboardPeriodKey('alltime', new Date());
    const db = database({
        hub_listed_training_verified_leaderboard: [{ user_id: OTHER, period_type: 'alltime', period_key: periodKey, dimension_type: 'overall', sessions_completed: 3, questions_answered: 900, questions_correct: 800, accuracy: 88.9, gtow_score_avg: 80, best_streak: 12 }],
        hub_listed_profiles: [{ id: OTHER, username: 'shark', avatar_url: null }],
    }, { fn_training_verified_leaderboard_rank_v3: async () => ({ data: { myRank: null, myEntry: null }, error: null }) });
    const context = routeContext();
    const route = await loadModule('pages/api/training/leaderboard.js', {
        supabaseServerClient: { createClient: () => db },
        trainingApiUtils: { sanitizeParam: v => v, clampPagination: () => ({ limit: 20 }), withTiming() {} },
        apiErrorHandler: { reportApiError() {} },
        serverAuth: { getServerUserWithFallback: async () => ({ user, error: user ? null : 'none' }) },
        leaderboardPeriod: { ...leaderboardPeriod },
        leaderboardDimensions: { ...leaderboardDimensions },
        leaderboardQualification: { ...leaderboardQualification },
    }, context);
    const res = response();
    await route.namespace.default({ method: 'GET', headers: user ? { authorization: 'Bearer token' } : {}, query: { period: 'alltime' } }, res);
    return res;
}

test('restricted: the signed-out training leaderboard carries no account id', async () => {
    const res = await trainingLeaderboard(null);
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    assert.equal(res.body.leaderboard.length, 1);
    assert.equal(JSON.stringify(res.body).includes(OTHER), false, JSON.stringify(res.body));
    assert.deepEqual([res.body.leaderboard[0].rank, res.body.leaderboard[0].username, res.body.leaderboard[0].questionsCorrect], [1, 'shark', 800]);
});

test('legitimate: a signed-in player still gets ids, so pages can mark their own row', async () => {
    const res = await trainingLeaderboard({ id: PLAYER });
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    assert.equal(res.body.leaderboard[0].userId, OTHER);
});

// ── /api/ai/* ──────────────────────────────────────────────────────────────
const mcpServer = { executeMcpTool: async () => ({ content: [{ text: '{}' }] }), MCP_TOOLS: [], normalizeCardGroup: v => (typeof v === 'string' ? (v.match(/.{2}/g) || []) : []) };

for (const [file, deps] of [
    ['solve-question.js', { mcpServer }],
    ['batch-solve.js', { mcpServer, solvedSpotEngine: { computeValidatedSolvedSpot: () => ({}) } }],
]) {
    test(`restricted: /api/ai/${file.replace('.js', '')} answers 400 to a text body that is not JSON`, async () => {
        const route = await loadModule(`pages/api/ai/${file}`, deps, routeContext());
        const res = response();
        await route.namespace.default({ method: 'POST', headers: {}, query: {}, body: '{not json' }, res);
        assert.equal(res.statusCode, 400);
        assert.equal(res.body.error, 'The request body must be JSON.');
        assert.equal(res.headers['Cache-Control'], 'private, no-store');
    });

    test(`legitimate: /api/ai/${file.replace('.js', '')} still answers a JSON text body`, async () => {
        const route = await loadModule(`pages/api/ai/${file}`, deps, routeContext());
        const res = response();
        await route.namespace.default({ method: 'POST', headers: {}, query: {}, body: JSON.stringify({ q: 'pot 100 bet 50', spots: [{ tool: 'pot-odds-calculator', params: { pot: 100, bet: 50 } }] }) }, res);
        assert.equal(res.statusCode, 200, JSON.stringify(res.body));
        assert.equal(res.body.ok, true);
    });
}

test('restricted: a batch spot the engine rejects carries a fixed sentence, not the engine text', async () => {
    const route = await loadModule('pages/api/ai/batch-solve.js', {
        mcpServer: { ...mcpServer, executeMcpTool: async () => { throw new Error('ENGINE_INTERNAL at /var/task/src/lib/mcp/mcpServer.mjs:412'); } },
        solvedSpotEngine: { computeValidatedSolvedSpot: () => ({}) },
    }, routeContext());
    const res = response();
    await route.namespace.default({ method: 'POST', headers: {}, query: {}, body: { spots: [{ tool: 'x', params: {} }] } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(JSON.stringify(res.body).includes('ENGINE_INTERNAL'), false);
});

async function odds(engine, request) {
    // Exact enumeration (src/lib/poker/tools/poker-odds-calculator.mjs) is stubbed to
    // decline, so these cases still drive the engine double they are testing.
    const route = await loadModule('pages/api/ai/odds.js', { pokerOddsEngine: { calculateEquity: engine }, mcpServer, 'poker-odds-calculator': { exactSpotEquity: () => null } }, routeContext());
    const res = response();
    await route.namespace.default(request, res);
    return res;
}

test('restricted: /api/ai/odds answers 400 with a fixed sentence, never the engine text, and the failure is not cached', async () => {
    for (const thrown of [new RangeError('Invalid game, hand size, board or iteration count'), new TypeError("Cannot read properties of undefined (reading 'rank') at pokerOddsEngine.js:88")]) {
        const res = await odds(() => { throw thrown; }, { method: 'GET', headers: {}, query: { hands: 'AhKd,QcQd' } });
        assert.equal(res.statusCode, 400);
        assert.equal(res.body.error.includes(thrown.message), false);
        assert.match(res.body.error, /^The odds could not be calculated/);
        assert.equal(res.headers['Cache-Control'], 'private, no-store');
    }
});

test('legitimate: /api/ai/odds still answers a valid request', async () => {
    const res = await odds(() => [{ equity: 55, wins: 55, ties: 0, total: 100 }, { equity: 45, wins: 45, ties: 0, total: 100 }], { method: 'GET', headers: {}, query: { hands: 'AhKd,QcQd' } });
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    assert.equal(res.body.seats[0].equity_percent, 55);
});
