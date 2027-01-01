/**
 * Route read-through, 2026-12-11 (.agent/audits/2026-12-11-route-readthrough.md).
 *
 * The 121 route files earlier lanes had checked by pattern were read in full.
 * These cases pin what that reading fixed. Each "restricted" case fails on the
 * tree before the fix; each "legitimate" case shows the ordinary request still
 * works. The real handlers run against stand-ins; nothing touches a network or
 * a database.
 *
 *   F4  poker-brain/decide            removed 2026-12-23 (live advice); see no-real-time-help-during-a-hand.law
 *   F6  public/home-games/.../follow  a banned or declined player is refused
 *   F6b public/home-games/.../follow  a Home Game follow is pending until the host approves; never self-upgraded
 *   F7  public/live-games/[id]        one account cannot switch a game off; fields checked
 *   F8  public/live-games (POST)      published fields must be text
 *   F1, F2, F3, F5, F10               no database or engine error text in a response
 *   F9  public/venue/[id], social/pages/games   a private Home Game answers its host and approved players only
 *
 * Run: node --experimental-vm-modules --test __tests__/route-readthrough-2026-12-11.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRouteContext, fakeSupabase, loadModule, response } from './helpers/api-route-vm.mjs';
import * as followPrivacy from '../src/lib/home-games/socialFollowPrivacy.mjs';
import * as playerBlocks from '../src/lib/home-games/playerBlocks.server.mjs';
import * as inBatches from '../src/lib/inBatches.mjs';
import * as pageReadAccess from '../src/lib/home-games/pageReadAccess.mjs';

const USER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const OWNER = '33333333-3333-4333-8333-333333333333';
const GAME = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const SECRET_TEXT = 'relation "private_table" violates policy p_secret';

const ENV = { SUPABASE_SERVICE_ROLE_KEY: 'unit-test', NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.invalid' };
const GLOBALS = { Date, JSON, Object, Number, String, Array, Set, Map, Math, Promise, Error, parseInt, parseFloat, isNaN };

async function loadRoute(path, { db, user = { id: USER }, requires = {}, extra = {} } = {}) {
    const context = createRouteContext({
        ...GLOBALS,
        process: { env: { ...ENV } },
        require: (specifier) => {
            const name = specifier.split('/').at(-1);
            if (!(name in requires)) throw new Error(`Unexpected require: ${specifier}`);
            return requires[name];
        },
    });
    const route = await loadModule(path, {
        serverAuth: { getServerUserWithFallback: async () => (user ? { user, error: null } : { user: null, error: 'none' }) },
        supabase: { supabase: {} },
        supabaseServerClient: { createClient: () => db },
        apiRateLimit: { applyRateLimit: () => true, verifiedAccountId: () => null, LIMITS: { read: {}, write: {} } },
        apiErrorHandler: { reportApiError() {} },
        publicVenuePrivacy: { redactPublicVenue: (venue) => venue },
        pushNotifications: { sendPushNotification: async () => ({ ok: true }) },
        socialFollowPrivacy: { ...followPrivacy },
        'playerBlocks.server': { ...playerBlocks },
        inBatches: { ...inBatches },
        ...extra,
    }, context);
    return route.namespace;
}

const bearer = { authorization: 'Bearer unit-test-token-unit-test-token' };
const text = (value) => JSON.stringify(value ?? null);

// ── F7: /api/public/live-games/[id] ─────────────────────────────────────────

function liveGameWorld() {
    return fakeSupabase({
        tables: {
            live_games: [{ id: GAME, user_id: OWNER, confirmation_count: 1, table_count: 1, is_active: true, notes: 'Two tables going' }],
            live_game_confirmations: [],
        },
    });
}

async function confirmGame(db, body, user = { id: USER }) {
    const route = await loadRoute('pages/api/public/live-games/[id].js', { db, user });
    const res = response();
    await route.default({ method: 'POST', headers: bearer, query: { id: GAME }, body }, res);
    return res;
}

test('restricted: one account reporting a live game expired twice does not switch it off', async () => {
    const db = liveGameWorld();
    for (let i = 0; i < 3; i += 1) {
        const res = await confirmGame(db, { action: 'expired' });
        assert.equal(res.statusCode, 200, text(res.body));
    }
    assert.equal(db.tables.live_games[0].is_active, true, 'one reporter is not "multiple people"');
});

test('legitimate: two different accounts reporting it expired still switch it off', async () => {
    const db = liveGameWorld();
    await confirmGame(db, { action: 'expired' }, { id: USER });
    assert.equal(db.tables.live_games[0].is_active, true);
    await confirmGame(db, { action: 'incorrect' }, { id: OTHER });
    assert.equal(db.tables.live_games[0].is_active, false);
});

test('restricted: a confirmation note that is not text, or a count that is not a small whole number, is refused before any write', async () => {
    for (const body of [
        { action: 'update', notes: { $ne: 1 } },
        { action: 'update', notes: ['a'] },
        { action: 'confirm', seats_open: -3 },
        { action: 'confirm', waitlist_size: 1e9 },
        { action: 'confirm', seats_open: { x: 1 } },
    ]) {
        const db = liveGameWorld();
        const res = await confirmGame(db, body);
        assert.equal(res.statusCode, 400, text(body));
        assert.equal(db.calls.writes.length, 0, `nothing is written for ${text(body)}`);
    }
});

test('restricted: an oversized note is cut before it is published on the game', async () => {
    const db = liveGameWorld();
    const res = await confirmGame(db, { action: 'update', notes: 'x'.repeat(50_000) });
    assert.equal(res.statusCode, 200, text(res.body));
    assert.equal(db.tables.live_games[0].notes.length, 1000);
    assert.equal(db.tables.live_game_confirmations[0].notes.length, 1000);
});

test('legitimate: an ordinary update still records the note, the counts and the new wait', async () => {
    const db = liveGameWorld();
    const res = await confirmGame(db, { action: 'update', notes: 'Must-move started', seats_open: 2, waitlist_size: 3 });
    assert.equal(res.statusCode, 200, text(res.body));
    assert.deepEqual(
        { notes: db.tables.live_games[0].notes, wait: db.tables.live_games[0].wait_time, count: db.tables.live_games[0].confirmation_count },
        { notes: 'Must-move started', wait: 30, count: 2 },
    );
    const logged = db.tables.live_game_confirmations[0];
    assert.deepEqual([logged.user_id, logged.seats_open, logged.waitlist_size], [USER, 2, 3]);
});

// ── F8: POST /api/public/live-games ─────────────────────────────────────────

async function reportGame(body) {
    const db = fakeSupabase({
        tables: { poker_venues: [{ id: 77, name: 'Fixture Card Room', latitude: null, longitude: null }], live_games: [] },
        rpc: { report_live_game: async () => ({ data: GAME, error: null }) },
    });
    const route = await loadRoute('pages/api/public/live-games/index.js', { db });
    const res = response();
    await route.default({ method: 'POST', headers: bearer, query: {}, body }, res);
    return { res, db };
}

test('restricted: a live game report whose published fields are not text never reaches the report function', async () => {
    for (const bad of [{ stakes: { a: 1 } }, { notes: ['x'] }, { game_quality: 5 }]) {
        const { res, db } = await reportGame({ venue_id: 77, game_type: 'nlh', stakes: '1/3', ...bad });
        assert.equal(res.statusCode, 400, text(bad));
        assert.equal(db.calls.rpc.length, 0);
    }
});

test('restricted: oversized published text is cut before it is stored', async () => {
    const { res, db } = await reportGame({ venue_id: 77, game_type: 'nlh', stakes: '9'.repeat(5000), notes: 'n'.repeat(50_000) });
    assert.equal(res.statusCode, 201, text(res.body));
    const args = db.calls.rpc[0].args;
    assert.deepEqual([args.p_stakes.length, args.p_notes.length], [40, 1000]);
});

test('legitimate: an ordinary live game report is passed through unchanged', async () => {
    const { res, db } = await reportGame({ venue_id: 77, game_type: 'nlh', stakes: '1/3', notes: 'Friendly game', game_quality: 'good' });
    assert.equal(res.statusCode, 201, text(res.body));
    const args = db.calls.rpc[0].args;
    assert.deepEqual(
        [args.p_user_id, args.p_stakes, args.p_notes, args.p_game_quality],
        [USER, '1/3', 'Friendly game', 'good'],
    );
});

// ── F6 and F5: /api/public/home-games/[slug]/follow ─────────────────────────

function homeGameWorld({ memberStatus = null, active = true, followerStatus = null, pageType = 'home_game' } = {}) {
    const db = fakeSupabase({
        tables: {
            social_pages: [pageType === 'home_game'
                ? { id: 'page-1', slug: 'garage-game', page_type: 'home_game', is_public: true, follower_count: 4, name: 'Garage Game', linked_entity_id: 'group-1', linked_entity_type: 'home_group' }
                : { id: 'page-1', slug: 'garage-game', page_type: pageType, is_public: true, follower_count: 4, name: 'Garage Club', linked_entity_id: null, linked_entity_type: null }],
            commander_home_groups: [{ id: 'group-1', owner_id: OWNER, is_active: active, is_private: false, inactivity_hidden_sent_at: null, name: 'Garage Game' }],
            commander_home_members: memberStatus ? [{ group_id: 'group-1', user_id: USER, role: 'member', status: memberStatus }] : [],
            social_page_followers: followerStatus ? [{ id: 'follow-1', page_id: 'page-1', user_id: USER, role: 'follower', status: followerStatus }] : [],
            notifications: [],
            profiles: [{ id: USER, display_name: 'Railbird' }],
        },
        rpc: { fn_players_are_blocked: async () => ({ data: false, error: null }) },
    });
    db.auth.getUser = async () => ({ data: { user: { id: USER } }, error: null });
    return db;
}

async function followGame(db, method = 'POST') {
    const route = await loadRoute('pages/api/public/home-games/[slug]/follow.js', { db });
    const res = response();
    await route.default({ method, headers: bearer, query: { slug: 'garage-game' } }, res);
    return res;
}

test('restricted: a player the host banned or declined cannot make themselves an approved follower', async () => {
    for (const status of ['banned', 'declined']) {
        const db = homeGameWorld({ memberStatus: status });
        const res = await followGame(db);
        assert.equal(res.statusCode, 403, `${status}: ${text(res.body)}`);
        assert.equal(db.tables.social_page_followers.length, 0);
    }
});

test('restricted: paused or unknown Home Game publication prevents new follows and allows leaving', async () => {
    for (const publication of [{ is_public: null }, { home_listing: { paused: true } }]) {
        const db = homeGameWorld();
        Object.assign(db.tables.social_pages[0], publication);
        assert.equal((await followGame(db)).statusCode, 404);
        assert.equal(db.tables.social_page_followers.length, 0);
        const existing = homeGameWorld({ followerStatus: 'approved' });
        Object.assign(existing.tables.social_pages[0], publication);
        assert.equal((await followGame(existing, 'DELETE')).statusCode, 200);
        assert.equal(existing.tables.social_page_followers.length, 0);
    }
});

test('restricted: stale public flags cannot reopen vouches or seat requests on a paused Home Game', async () => {
    for (const [file, method] of [['vouch.js', 'GET'], ['vouch.js', 'POST'], ['events/[eventId]/request-seat.js', 'POST']]) {
        const db = homeGameWorld();
        db.tables.social_pages[0].home_listing = { paused: true };
        const reads = [];
        const from = db.from;
        db.from = table => { reads.push(table); return from(table); };
        const route = await loadRoute(`pages/api/public/home-games/[slug]/${file}`, { db, extra: {
            messenger: { sendDirectMessageBetweenUsers: assert.fail },
            rpcBridge: { getUserScopedClient: assert.fail, mapRpcError: assert.fail },
            seatNotificationId: { homeGameSeatNotificationId: assert.fail },
        } });
        const res = response();
        await route.default({ method, headers: bearer, query: { slug: 'garage-game', eventId: GAME } }, res);
        assert.equal(res.statusCode, 404, file);
        assert.deepEqual(reads, ['social_pages'], file);
    }
});

test('restricted: a home game that is no longer active takes no new followers', async () => {
    const db = homeGameWorld({ active: false });
    const res = await followGame(db);
    assert.equal(res.statusCode, 403, text(res.body));
    assert.equal(db.tables.social_page_followers.length, 0);
});

// F6b (decided 2026-12-11): the public route behaves like /api/social/pages/follow.
test('restricted: following a Home Game records a pending request, not an approved follow', async () => {
    const db = homeGameWorld();
    const res = await followGame(db);
    assert.equal(res.statusCode, 201, text(res.body));
    assert.equal(res.body.is_following, false);
    assert.equal(res.body.pending, true);
    const [row] = db.tables.social_page_followers;
    assert.deepEqual([row.page_id, row.user_id, row.status], ['page-1', USER, 'pending']);
});

test('restricted: a follower cannot upgrade their own pending request to approved', async () => {
    const db = homeGameWorld({ followerStatus: 'pending' });
    const res = await followGame(db);
    assert.ok(res.statusCode < 300, text(res.body));
    assert.equal(res.body.is_following, false);
    assert.equal(res.body.pending, true);
    assert.deepEqual(db.tables.social_page_followers.map(row => row.status), ['pending']);
});

test('restricted: a rejected follow becomes a new request, not an approved follow', async () => {
    const db = homeGameWorld({ followerStatus: 'rejected' });
    const res = await followGame(db);
    assert.ok(res.statusCode < 300, text(res.body));
    assert.deepEqual(db.tables.social_page_followers.map(row => row.status), ['pending']);
    assert.equal(res.body.is_following, false);
});

test('legitimate: the follow state reports a pending request, and an approved follow stays approved', async () => {
    const pending = await followGame(homeGameWorld({ followerStatus: 'pending' }), 'GET');
    assert.equal(pending.statusCode, 200, text(pending.body));
    assert.deepEqual([pending.body.is_following, pending.body.pending], [false, true]);
    const db = homeGameWorld({ followerStatus: 'approved' });
    const again = await followGame(db);
    assert.equal(again.statusCode, 200, text(again.body));
    assert.equal(again.body.is_following, true);
    assert.deepEqual(db.tables.social_page_followers.map(row => row.status), ['approved']);
});

test('legitimate: a public club page still follows in one step', async () => {
    const db = homeGameWorld({ pageType: 'club' });
    const res = await followGame(db);
    assert.equal(res.statusCode, 201, text(res.body));
    assert.equal(res.body.is_following, true);
    assert.deepEqual(db.tables.social_page_followers.map(row => row.status), ['approved']);
});

test('legitimate: the host is told a follow request is waiting', async () => {
    const db = homeGameWorld();
    await followGame(db);
    const [note] = db.tables.notifications;
    assert.ok(note, 'host notification written');
    assert.equal(note.user_id, OWNER);
    assert.match(note.title, /Wants To Follow/);
});

test('restricted: a failed read on the follow and vouch routes answers without the database error text', async () => {
    for (const file of ['follow.js', 'vouch.js']) {
        const db = fakeSupabase({ failures: { social_pages: SECRET_TEXT } });
        db.auth.getUser = async () => ({ data: { user: { id: USER } }, error: null });
        const route = await loadRoute(`pages/api/public/home-games/[slug]/${file}`, { db });
        const res = response();
        await route.default({ method: 'GET', headers: bearer, query: { slug: 'garage-game' } }, res);
        assert.equal(res.statusCode, 500, file);
        assert.equal(text(res.body).includes('private_table'), false, `${file}: ${text(res.body)}`);
    }
});

// ── F1, F2, F3: database and engine error text stays out of responses ──────

test('restricted: a failed check-in lookup answers without the database error text', async () => {
    const db = fakeSupabase({ tables: { profiles: [{ id: USER, username: 'railbird' }] }, failures: { venue_checkins: SECRET_TEXT } });
    const route = await loadRoute('pages/api/poker/checkins.js', { db, requires: { cors: { applyCors: () => true } } });
    const res = response();
    await route.default({ method: 'POST', headers: bearer, query: {}, body: { venue_id: 77 } }, res);
    assert.equal(res.statusCode, 500);
    assert.equal(text(res.body).includes('private_table'), false, text(res.body));
});

test('restricted: the legacy tournament route answers without engine error text', async () => {
    for (const requires of [
        { RateLimiter: { applyRateLimit: () => true }, GameController: { getController: async () => { throw new Error(SECRET_TEXT); } } },
        { RateLimiter: { applyRateLimit: () => true }, GameController: { getController: async () => ({ listTournaments() { throw new Error(SECRET_TEXT); } }) } },
    ]) {
        const route = await loadRoute('pages/api/poker/engine/tournament.js', { db: fakeSupabase(), requires });
        const res = response();
        await route.default({ method: 'POST', headers: bearer, body: { action: 'list' } }, res);
        assert.equal(res.statusCode, 500);
        assert.equal(text(res.body).includes('private_table'), false, text(res.body));
        assert.equal('details' in res.body, false);
    }
});

test('restricted: venue alerts answer without database error text and refuse fields that are not short text', async () => {
    const failing = fakeSupabase({ failures: { venue_game_alerts: SECRET_TEXT } });
    let route = await loadRoute('pages/api/poker/venue-alerts.js', { db: failing });
    let res = response();
    await route.default({ method: 'POST', headers: bearer, body: { venue_name: 'Fixture Card Room', game_type: 'NLH 1/3' } }, res);
    assert.equal(res.statusCode, 500);
    assert.equal(text(res.body).includes('private_table'), false, text(res.body));

    for (const body of [
        { venue_name: { $like: '%' }, game_type: 'NLH' },
        { venue_name: 'Fixture Card Room', game_type: 'x'.repeat(5000) },
        { venue_name: 'Fixture Card Room', game_type: 'NLH', alert_via: ['push'] },
    ]) {
        const db = fakeSupabase({ tables: { venue_game_alerts: [] } });
        route = await loadRoute('pages/api/poker/venue-alerts.js', { db });
        res = response();
        await route.default({ method: 'POST', headers: bearer, body }, res);
        assert.equal(res.statusCode, 400, text(body));
        assert.equal(db.calls.writes.length, 0);
    }
});

test('legitimate: an ordinary venue alert is still saved for the caller', async () => {
    const db = fakeSupabase({ tables: { venue_game_alerts: [] } });
    const route = await loadRoute('pages/api/poker/venue-alerts.js', { db });
    const res = response();
    await route.default({ method: 'POST', headers: bearer, body: { venue_name: 'Fixture Card Room', game_type: 'NLH 1/3' } }, res);
    assert.equal(res.statusCode, 201, text(res.body));
    const [row] = db.tables.venue_game_alerts;
    assert.deepEqual([row.user_id, row.venue_name, row.game_type, row.alert_via], [USER, 'Fixture Card Room', 'NLH 1/3', 'push']);
});

// ── F10: share-card routes ──────────────────────────────────────────────────

test('restricted: no share-card route writes an error message into its response', () => {
    const dir = new URL('../pages/api/og/', import.meta.url);
    const files = fs.readdirSync(dir, { recursive: true }).filter((f) => String(f).endsWith('.js'));
    assert.ok(files.length >= 17, `read ${files.length} share-card routes`);
    const offenders = [];
    for (const file of files) {
        const source = fs.readFileSync(new URL(String(file), dir), 'utf8');
        for (const [, body] of source.matchAll(/new Response\(\s*(`[^`]*`|'[^']*'|"[^"]*")/g)) {
            if (/\berr(or)?\b[^`]*message|\$\{[^}]*\berr/.test(body)) offenders.push(`${file}: ${body.slice(0, 80)}`);
        }
    }
    assert.deepEqual(offenders, []);
});

// ── F9: a private Home Game on /api/public/venue/[id] and /api/social/pages/games ──

const PAGE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CLUB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const PRIVATE_FACTS = ['12 Private Lane', '555-0100', 'kitchen.example', 'Buzz 4B', 'Friday Bounty', '7pm', '1/2', 'Austin'];

function privateGameWorld({ groupPrivate = true, pagePublic = true, memberStatus = null, followerStatus = null, memberId = USER } = {}) {
    const db = fakeSupabase({
        tables: {
            poker_venues: [],
            social_pages: [
                {
                    id: PAGE, slug: 'kitchen-game', name: 'Kitchen Game', page_type: 'home_game', is_public: pagePublic, owner_id: OWNER,
                    linked_entity_type: 'home_group', linked_entity_id: 'group-9', linked_venue_id: null,
                    description: 'Buzz 4B and ask for Sam', phone: '555-0100', website: 'https://kitchen.example',
                    location_city: 'Austin', location_state: 'TX', avatar_url: 'https://img.fixture.invalid/kitchen.png', follower_count: 12,
                    metadata: { address: '12 Private Lane', geocoded_locations: { Austin: { lat: 30.25558, lng: -97.71446 } }, run_schedule: { friday: '7pm' } },
                },
                {
                    id: CLUB, slug: 'back-room-club', name: 'Back Room Club', page_type: 'club', is_public: false, owner_id: OWNER,
                    linked_entity_type: null, linked_entity_id: null, linked_venue_id: null,
                    description: 'Members club above the bakery', phone: '555-0199', website: 'https://backroom.example',
                    location_city: 'Dallas', location_state: 'TX', avatar_url: null, follower_count: 3,
                    metadata: { address: '9 Baker Street' },
                },
            ],
            commander_home_groups: [{
                id: 'group-9', owner_id: OWNER, is_active: true, is_private: groupPrivate, inactivity_hidden_sent_at: null, default_game_type: 'nlh', default_stakes: '1/2',
                city: 'Austin', state: 'TX', timezone: 'America/Chicago', created_at: new Date().toISOString(), latitude: 30.25558, longitude: -97.71446,
                settings: { tables: [{ game_type: 'nlh', stakes: '1/2' }], tournaments: [{ name: 'Friday Bounty', buy_in: 60 }] },
            }],
            commander_home_games: ['confirmed', 'cancelled', 'draft'].map(status => ({
                id: 'event-' + status, group_id: 'group-9', format: 'tournament', status, title: 'Sunday Classic',
                scheduled_date: '2099-01-04', start_time: '19:00', buyin_min: 55,
            })),
            commander_home_members: memberStatus ? [{ group_id: 'group-9', user_id: memberId, role: 'member', status: memberStatus }] : [],
            social_page_followers: followerStatus ? [{ page_id: PAGE, user_id: USER, role: 'follower', status: followerStatus }] : [],
            club_live_games: [{ id: 'game-1', page_id: PAGE, game_type: 'NLH', stakes: '1/2' }],
            club_game_seats: [{ id: 'seat-1', game_id: 'game-1', seat_number: 1, player_name: 'Sam K.' }],
            clubs: [], tournaments: [],
        },
    });
    // The stand-in has no ilike; an exact match is all these cases need.
    const from = db.from;
    db.from = (table) => { const api = from(table); api.ilike = (column, value) => api.eq(column, value);
        api.range = (first, last) => { assert.equal(first, 0); return api.limit(last + 1); };
        return api; };
    return db;
}

async function readVenue(db, { id = PAGE, user = null } = {}) {
    const route = await loadRoute('pages/api/public/venue/[id].js', {
        db, user,
        extra: {
            pageReadAccess: { ...pageReadAccess },
            publicOrigin: { canonicalPublicUrl: (path) => `https://smarter.poker${path}` },
            venueIntegrity: { isPublicCanonicalVenue: () => true },
            dailyTournamentData: { readVenueTournamentRows: async () => ({ rows: [] }), isServableDailyTournamentRow: () => true },
            scheduleDiscovery: { orderDiscoverySchedules: (rows) => rows },
            clubLiveSnapshot: { fetchLiveClubFloorDetail: async () => ({ games: [{ id: 'game-1', players: ['Sam K.'] }], waitlists: [], summary: null }) },
        },
    });
    const res = response();
    await route.default({ method: 'GET', headers: user ? bearer : {}, query: { id } }, res);
    return res;
}

function assertReduced(res, label) {
    assert.equal(res.statusCode, 200, label);
    const venue = res.body.data.venue;
    assert.equal(venue.name, 'Kitchen Game', label);
    assert.equal(venue.profile_photo_url, 'https://img.fixture.invalid/kitchen.png', label);
    assert.equal(venue.is_private, true, label);
    const sent = text(res.body);
    for (const fact of PRIVATE_FACTS) assert.equal(sent.includes(fact), false, `${label}: "${fact}" must not be sent`);
    assert.deepEqual(res.body.data.live_games, [], label);
    assert.deepEqual(res.body.data.upcoming_tournaments, [], label);
    assert.match(res.headers['Cache-Control'], /private, no-store/, label);
}

function assertFull(res, label) {
    assert.equal(res.statusCode, 200, label);
    const { venue, upcoming_tournaments: tournaments } = res.body.data;
    assert.equal(venue.address, '', label);
    assert.equal(venue.city, 'Austin', label);
    assert.equal(venue.state, 'TX', label);
    assert.equal(venue.location_precision, 'approximate', label);
    assert.equal(typeof venue.latitude, 'number', label);
    assert.equal(typeof venue.longitude, 'number', label);
    assert.match(venue.about, /contact the host/i, label);
    assert.doesNotMatch(text(res.body), /Private Lane|Buzz 4B|30.25558|-97.71446|Friday Bounty/, label);
    assert.equal(tournaments[0]?.id, 'event-confirmed', label);
    assert.equal(tournaments[0]?.scheduled_start, '2099-01-05T01:00:00.000Z', label);
    assert.deepEqual(venue.stakes_cash, ['1/2'], label);
    assert.equal(tournaments.length, 1, label);
    assert.equal(venue.is_private, undefined, label);
}

test('restricted: a private Home Game gives a caller with no session its name and picture only', async () => {
    assertReduced(await readVenue(privateGameWorld()), 'by id');
    assertReduced(await readVenue(privateGameWorld(), { id: 'kitchen-game' }), 'by slug');
});

test('restricted: a signed-in player the host has not approved gets the same reduced answer', async () => {
    assertReduced(await readVenue(privateGameWorld(), { user: { id: USER } }), 'stranger');
    for (const memberStatus of ['pending', 'declined', 'banned']) {
        assertReduced(await readVenue(privateGameWorld({ memberStatus }), { user: { id: USER } }), memberStatus);
    }
    // A page follow alone is not standing (before F6b the public Follow route approved anyone).
    assertReduced(await readVenue(privateGameWorld({ followerStatus: 'approved' }), { user: { id: USER } }), 'page follower');
    // Another player's approval is not this caller's.
    assertReduced(await readVenue(privateGameWorld({ memberStatus: 'approved', memberId: OTHER }), { user: { id: USER } }), 'someone else approved');
});

test('restricted: an unlisted Home Game page is private even when its group is not', async () => {
    assertReduced(await readVenue(privateGameWorld({ groupPrivate: false, pagePublic: false })), 'unlisted home game');
});

test('legitimate: the host and an approved player get the private Home Game schedule without an address', async () => {
    assertFull(await readVenue(privateGameWorld(), { user: { id: OWNER } }), 'host');
    assertFull(await readVenue(privateGameWorld({ memberStatus: 'approved' }), { user: { id: USER } }), 'approved player');
});

test('legitimate: a public Home Game answers everyone with a general location and recorded events', async () => {
    assertFull(await readVenue(privateGameWorld({ groupPrivate: false })), 'public home game, no session');
});

test('restricted: a Home Game venue requires current publication or current Commander access', async () => {
    const paused = privateGameWorld({ groupPrivate: false });
    paused.tables.social_pages[0].metadata.home_listing = { paused: true };
    assertReduced(await readVenue(paused), 'paused listing');
    assertReduced(await readVenue(privateGameWorld({ groupPrivate: false, pagePublic: null })), 'unknown listing');
    const expired = privateGameWorld({ groupPrivate: false, memberStatus: 'approved' });
    expired.tables.commander_home_groups[0].inactivity_hidden_sent_at = '2026-12-01T00:00:00Z';
    assertReduced(await readVenue(expired), 'hidden for inactivity');
    assertFull(await readVenue(expired, { user: { id: USER } }), 'approved member');
    expired.tables.commander_home_groups[0].inactivity_hidden_sent_at = null;
    expired.tables.commander_home_groups[0].created_at = '2000-01-01';
    assertFull(await readVenue(expired), 'quiet, and never hidden');
    const stale = privateGameWorld();
    stale.tables.social_pages[0].owner_id = OTHER;
    assertReduced(await readVenue(stale, { user: { id: OTHER } }), 'former host');
    stale.tables.commander_home_groups[0].is_active = false;
    assertReduced(await readVenue(stale, { user: { id: OWNER } }), 'inactive');
});

test('restricted: a Home Game venue row cannot bypass Commander through the ordinary venue path', async () => {
    const db = privateGameWorld({ groupPrivate: false });
    db.tables.poker_venues.push({ id: PAGE, venue_type: 'home_game', is_active: true, address: '12 Private Lane' });
    assertFull(await readVenue(db), 'linked home venue');
    db.tables.social_pages.length = 0;
    assert.equal((await readVenue(db)).statusCode, 404, 'orphan home venue');
});

test('restricted: a published Home Game never manufactures a date from a recurring plan', async () => {
    const db = privateGameWorld({ groupPrivate: false });
    db.tables.commander_home_games.length = 0;
    const res = await readVenue(db);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body.data.upcoming_tournaments, []);
    assert.equal(res.body.data.venue.has_tournaments, false);
});

test('legitimate: an unlisted page that is not a Home Game is still reachable by its link', async () => {
    for (const id of [CLUB, 'back-room-club']) {
        const res = await readVenue(privateGameWorld(), { id });
        assert.equal(res.statusCode, 200);
        assert.equal(res.body.data.venue.address, '9 Baker Street');
        assert.equal(res.body.data.venue.phone, '555-0199');
        assert.equal(res.body.data.venue.about, 'Members club above the bakery');
        assert.equal(res.body.data.venue.is_private, undefined);
        assert.match(res.headers['Cache-Control'], /^public, s-maxage=60/, 'a page that answers everyone the same stays cacheable');
    }
});

async function readFloor(db, { query = { page_id: PAGE }, user = null } = {}) {
    const route = await loadRoute('pages/api/social/pages/games.js', {
        db, user,
        extra: {
            pageReadAccess: { ...pageReadAccess },
            'auth-middleware': { requireAuth: async () => null },
            clubLiveSnapshot: {
                fetchLiveClubFloorDetail: async () => ({ games: [{ id: 'game-1', players: ['Sam K.'] }], waitlists: [{ id: 'w1' }], summary: { total_waiting: 1 }, high_hands: [], active_tournaments: [], room_open: true, source: 'social', venue_id: null }),
                resolveSocialPageBySlugOrId: async (client, ref) => (await client.from('social_pages').select('*').eq('slug', ref).maybeSingle()).data,
                resolveCanonicalClubSlug: (page) => page.slug,
                redactName: (name) => name,
                isExpiredWebWaitlistEntry: () => false,
                MAX_ACTIVE_WEB_WAITLISTS: 3,
            },
        },
    });
    const res = response();
    await route.default({ method: 'GET', headers: user ? bearer : {}, query }, res);
    return res;
}

test('restricted: a private Home Game floor is empty for a caller with no standing', async () => {
    for (const [label, options] of [
        ['no session, by page id', {}],
        ['no session, by slug', { query: { slug: 'kitchen-game' } }],
        ['signed-in stranger', { user: { id: USER } }],
    ]) {
        const res = await readFloor(privateGameWorld(), options);
        assert.equal(res.statusCode, 200, label);
        assert.deepEqual(res.body.data, [], label);
        assert.deepEqual(res.body.waitlists, [], label);
        assert.equal(res.body.room_open, false, label);
        assert.equal(res.body.is_private, true, label);
        assert.equal(res.body.page.name, 'Kitchen Game', label);
        assert.equal(text(res.body).includes('Sam K.'), false, label);
        assert.equal(text(res.body).includes('Austin'), false, label);
    }
    const single = await readFloor(privateGameWorld(), { query: { game_id: 'game-1' } });
    assert.equal(single.statusCode, 404);
    assert.equal(text(single.body).includes('Sam K.'), false);
});

test('legitimate: the host, an approved player and every other kind of page still get the floor', async () => {
    const host = await readFloor(privateGameWorld(), { user: { id: OWNER } });
    assert.equal(host.body.data.length, 1);
    const member = await readFloor(privateGameWorld({ memberStatus: 'approved' }), { user: { id: USER } });
    assert.equal(member.body.data.length, 1);
    assert.equal(member.body.is_private, undefined);
    const memberGame = await readFloor(privateGameWorld({ memberStatus: 'approved' }), { query: { game_id: 'game-1' }, user: { id: USER } });
    assert.equal(memberGame.statusCode, 200);
    assert.equal(memberGame.body.data.seats.length, 1);
    const publicGame = await readFloor(privateGameWorld({ groupPrivate: false }));
    assert.equal(publicGame.body.data.length, 1);
    const club = await readFloor(privateGameWorld(), { query: { page_id: CLUB } });
    assert.equal(club.body.data.length, 1);
    assert.equal(club.body.room_open, true);
});

// The screens that read those two routes send the session when there is one;
// without it the host and approved players would get the reduced answer too.
test('legitimate: every screen that reads a Home Game page or floor sends the session along', () => {
    const sends = 'headers: ((t) => (t ? { Authorization: `Bearer ${t}` } : {}))(getAccessToken())';
    const expected = {
        'src/components/social/ClubPageDashboard.jsx': 2,
        'src/components/social/LiveClubFloorPanel.jsx': 1,
        'src/components/social/ClubWaitlistModal.jsx': 1,
        'src/components/social/PublicGameBoard.jsx': 1,
        'pages/hub/social-pages/[pageId].js': 1,
        'pages/club/[id].js': 2,
        'pages/embed/club/[slug].js': 3,
        'pages/display/[slug].js': 2,
    };
    for (const [file, count] of Object.entries(expected)) {
        const source = fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
        assert.match(source, /import \{[^}]*\bgetAccessToken\b[^}]*\} from '[./]+\/src\/lib\/authUtils'|import \{[^}]*\bgetAccessToken\b[^}]*\} from '[./]+\/lib\/authUtils'/, `${file} imports getAccessToken`);
        const reads = source.split('\n').filter(line => /fetch\(/.test(line)
            && (/\/api\/public\/venue\/\$\{[^}]+\}`/.test(line) || /\/api\/social\/pages\/games\?(page_id|slug)=/.test(line) || /fetch\(url, \{ cache: 'no-store'/.test(line)));
        assert.equal(reads.length, count, `${file}: ${count} reads expected`);
        for (const line of reads) assert.equal(line.includes(sends), true, `${file}: ${line.trim().slice(0, 80)}`);
    }
});

