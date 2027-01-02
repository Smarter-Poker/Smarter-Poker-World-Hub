/**
 * Route audit WH-D4 (2026-12-10). Four answers to signed-out callers carried
 * an account id, and one carried a withheld address:
 *
 *   GET /api/public/live-games        every live_games column, so user_id
 *   GET /api/public/live-games/<id>   (the account that reported the game,
 *                                     tied to a card room and a time), the
 *                                     confirming accounts' ids, and the
 *                                     street address, phone and coordinates
 *                                     of an unverified self-registered
 *                                     listing, which publicVenuePrivacy.mjs
 *                                     withholds on every other public surface
 *   GET /api/poker/live-games         the same reporting account id
 *   POST /api/promo/validate-referral-code   the referrer's account id for
 *                                     any player number or crew code
 *
 * These cases run the real handlers against a stand-in database that returns
 * only the columns a query selects, as PostgREST does.
 * Run: node --experimental-vm-modules --test __tests__/public-answers-do-not-carry-account-ids-wh-d4.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRouteContext, loadModule, response } from './helpers/api-route-vm.mjs';
import * as venuePrivacy from '../src/lib/poker-near-me/publicVenuePrivacy.mjs';

const REPORTER = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const CONFIRMER = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const GAME = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const FUTURE = '2099-01-01T00:00:00Z';

/** Top-level column names of a PostgREST select list ('*' means every column). */
function columnsOf(list) {
    const flat = String(list || '*').replace(/\w+:\w+\((?:[^()]|\([^()]*\))*\)/g, '').split(',').map(c => c.trim()).filter(Boolean);
    return flat.includes('*') ? null : flat;
}

function database(tables) {
    function from(table) {
        const state = { columns: null, raw: '*', filters: [] };
        const run = () => {
            let rows = (tables[table] || []).filter(row => state.filters.every(fn => fn(row)));
            rows = rows.map(row => {
                const picked = state.columns ? Object.fromEntries(state.columns.filter(c => c in row).map(c => [c, row[c]])) : { ...row };
                if (table === 'live_games' && /confirmations:live_game_confirmations/.test(state.raw)) {
                    const wantsUserId = /user:profiles\(\s*id\b/.test(state.raw);
                    picked.confirmations = (tables.live_game_confirmations || []).filter(c => c.live_game_id === row.id).map(c => ({
                        id: c.id, action: c.action, seats_open: null, waitlist_size: null, notes: null, created_at: c.created_at,
                        user: { ...(wantsUserId ? { id: c.user_id } : {}), username: 'railbird', avatar_url: null },
                    }));
                }
                return picked;
            });
            return { data: rows, error: null, count: rows.length };
        };
        const api = {
            select(list) { state.raw = String(list || '*'); state.columns = columnsOf(list); return api; },
            eq(c, v) { state.filters.push(r => String(r[c]) === String(v)); return api; },
            in(c, v) { state.filters.push(r => v.map(String).includes(String(r[c]))); return api; },
            gt(c, v) { state.filters.push(r => r[c] > v); return api; },
            order() { return api; }, limit() { return api; }, range() { return api; },
            async maybeSingle() { const r = run(); return { ...r, data: r.data[0] ?? null }; },
            then(resolve, reject) { return Promise.resolve().then(run).then(resolve, reject); },
        };
        return api;
    }
    return { from, rpc: async () => ({ data: [], error: null }) };
}

const world = (venue) => database({
    live_games: [{ id: GAME, venue_id: 77, user_id: REPORTER, game_type: 'NLH', stakes: '1/3', table_count: 2, wait_time: 10, game_quality: 'good', notes: 'Two tables going', confirmation_count: 3, is_active: true, created_at: '2026-12-10T00:00:00Z', expires_at: FUTURE }],
    live_game_confirmations: [{ id: 'c1', live_game_id: GAME, user_id: CONFIRMER, action: 'confirm', created_at: '2026-12-10T00:10:00Z' }],
    poker_venues: [venue],
});

const cardRoom = { id: 77, name: 'Fixture Card Room', address: '1 Casino Way', city: 'Reno', state: 'NV', latitude: 39.5, longitude: -119.8, phone: '7753291000', website: 'https://fixture.example', source: 'scrape', data_quality: 'scraped_verified', email: 'owner@fixture.example', claimed_by: REPORTER };
const homeListing = { ...cardRoom, name: 'Garage Game', address: '22 Private Lane', source: 'self_registration', data_quality: 'unverified' };

async function liveGames(file, query, db) {
    const context = createRouteContext({
        process: { env: { SUPABASE_SERVICE_ROLE_KEY: 'unit-test', NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.invalid' } },
        Date, JSON, Object, Number, String, Array, Set, Math, parseInt, parseFloat,
    });
    const route = await loadModule(`pages/api/public/live-games/${file}`, {
        serverAuth: { getServerUserWithFallback: async () => ({ user: null, error: 'none' }) },
        supabase: { supabase: {} },
        supabaseServerClient: { createClient: () => db },
        apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {} } },
        apiErrorHandler: { reportApiError() {} },
        publicVenuePrivacy: { ...venuePrivacy },
    }, context);
    const res = response();
    await route.namespace.default({ method: 'GET', headers: {}, query }, res);
    return res;
}

const everyValue = value => JSON.stringify(value);

test('restricted: the public live games list never carries the reporting account', async () => {
    const res = await liveGames('index.js', {}, world(cardRoom));
    assert.equal(res.statusCode, 200, everyValue(res.body));
    assert.equal(res.body.games.length, 1);
    assert.equal('user_id' in res.body.games[0], false);
    assert.equal(everyValue(res.body).includes(REPORTER), false);
});

test('legitimate: the list still shows what a player needs to find the game', async () => {
    const [game] = (await liveGames('index.js', {}, world(cardRoom))).body.games;
    assert.deepEqual(
        { id: game.id, venue_id: game.venue_id, game_type: game.game_type, stakes: game.stakes, table_count: game.table_count, wait_time: game.wait_time, notes: game.notes, reported_at: game.reported_at },
        { id: GAME, venue_id: 77, game_type: 'NLH', stakes: '1/3', table_count: 2, wait_time: 10, notes: 'Two tables going', reported_at: '2026-12-10T00:00:00Z' },
    );
    assert.deepEqual(game.venue, { id: 77, name: 'Fixture Card Room', city: 'Reno', state: 'NV', latitude: 39.5, longitude: -119.8 });
});

test('restricted: the list withholds the coordinates of an unverified self-registered listing', async () => {
    const [game] = (await liveGames('index.js', {}, world(homeListing))).body.games;
    assert.equal(game.venue.latitude, null);
    assert.equal(game.venue.longitude, null);
    assert.equal(game.venue.city, 'Reno');
});

test('restricted: a single live game never carries the reporting or confirming account ids', async () => {
    const res = await liveGames('[id].js', { id: GAME }, world(cardRoom));
    assert.equal(res.statusCode, 200, everyValue(res.body));
    assert.equal('user_id' in res.body, false);
    assert.equal(everyValue(res.body).includes(REPORTER), false);
    assert.equal(everyValue(res.body).includes(CONFIRMER), false);
    assert.equal(res.body.confirmations[0].user.username, 'railbird');
});

test('legitimate: a single live game at a verified card room still shows its address and phone', async () => {
    const { venue } = (await liveGames('[id].js', { id: GAME }, world(cardRoom))).body;
    assert.equal(venue.address, '1 Casino Way');
    assert.equal(venue.phone, '7753291000');
    assert.equal(venue.latitude, 39.5);
    assert.equal('source' in venue || 'data_quality' in venue || 'email' in venue || 'claimed_by' in venue, false);
});

test('restricted: a single live game withholds the address, phone and coordinates of an unverified self-registered listing', async () => {
    const { venue } = (await liveGames('[id].js', { id: GAME }, world(homeListing))).body;
    assert.equal(venue.name, 'Garage Game');
    assert.equal(venue.address, null);
    assert.equal(venue.phone, null);
    assert.equal(venue.latitude, null);
    assert.equal(venue.longitude, null);
});

// ── /api/poker/live-games (the venue page and the Near Me Now feed) ─────────
async function pokerLiveGames(query) {
    const db = world(cardRoom);
    const context = createRouteContext({
        process: { env: { SUPABASE_SERVICE_ROLE_KEY: 'unit-test', NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.invalid' } },
        Date, JSON, Object, Number, String, Array, Set, Math, parseInt, Promise,
        require(name) { if (name.endsWith('cors')) return { applyCors: () => true }; throw new Error(`unexpected require: ${name}`); },
    });
    const route = await loadModule('pages/api/poker/live-games.js', {
        tableReportReward: { rewardAgreement: async () => 0, isAtRoom: () => false },
        awardGuard: { safeAward: async () => ({ ok: false }) },
        serverAuth: { getServerUserWithFallback: async () => ({ user: null, error: 'none' }) },
        supabaseServerClient: { createClient: () => db },
        'poker-venue-directory-snapshot.json': { default: { venues: [{ id: 77, name: 'Fixture Card Room' }] } },
        apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {}, read: {} } },
        apiErrorHandler: { reportApiError() {} },
        commanderBridge: { fetchCommanderLiveBridge: async () => ({ commanderGamesFlat: [], homeGamesFlat: [] }) },
    }, context);
    const res = response();
    await route.namespace.default({ method: 'GET', headers: {}, query }, res);
    return res;
}

for (const query of [{ venue_id: '77' }, { active: 'true' }]) {
    const label = JSON.stringify(query);

    test(`restricted: /api/poker/live-games ${label} never carries the reporting account`, async () => {
        const res = await pokerLiveGames(query);
        assert.equal(res.statusCode, 200, everyValue(res.body));
        assert.equal(res.body.games.length, 1);
        assert.equal('user_id' in res.body.games[0], false);
        assert.equal(everyValue(res.body).includes(REPORTER), false);
    });

    test(`legitimate: /api/poker/live-games ${label} still shows the game and its room`, async () => {
        const [game] = (await pokerLiveGames(query)).body.games;
        assert.deepEqual(
            { id: game.id, venue_id: game.venue_id, venue_name: game.venue_name, game_type: game.game_type, stakes: game.stakes, table_count: game.table_count, wait_time: game.wait_time, notes: game.notes, created_at: game.created_at },
            { id: GAME, venue_id: 77, venue_name: 'Fixture Card Room', game_type: 'NLH', stakes: '1/3', table_count: 2, wait_time: 10, notes: 'Two tables going', created_at: '2026-12-10T00:00:00Z' },
        );
    });
}

// ── /api/promo/validate-referral-code ──────────────────────────────────────
async function validateReferral(code) {
    const db = database({ profiles: [{ id: REPORTER, display_name: 'Dana Rivers', username: 'dana', player_number: '1255', referral_code: 'SP-56737B' }] });
    const context = createRouteContext({ process: { env: { SUPABASE_SERVICE_ROLE_KEY: 'unit-test', NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.invalid' } }, String, Number, JSON });
    const route = await loadModule('pages/api/promo/validate-referral-code.js', {
        supabaseServerClient: { createClient: () => db },
        apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {} } },
        apiErrorHandler: { reportApiError() {} },
    }, context);
    const res = response();
    await route.namespace.default({ method: 'POST', headers: {}, body: { code } }, res);
    return res;
}

for (const code of ['1255', 'sp-56737b']) {
    test(`restricted: validating referral code ${code} does not hand a signed-out caller the referrer's account id`, async () => {
        const res = await validateReferral(code);
        assert.equal(res.statusCode, 200, everyValue(res.body));
        assert.equal('referrerId' in res.body, false);
        assert.equal(everyValue(res.body).includes(REPORTER), false);
    });

    test(`legitimate: validating referral code ${code} still confirms it and shows the masked name`, async () => {
        const res = await validateReferral(code);
        assert.deepEqual(res.body, { valid: true, playerNumber: '1255', referrerName: 'Dana R.' });
    });
}
