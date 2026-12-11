/**
 * Route read-through, 2026-12-11 (.agent/audits/2026-12-11-route-readthrough.md).
 *
 * The 121 route files earlier lanes had checked by pattern were read in full.
 * These cases pin what that reading fixed. Each "restricted" case fails on the
 * tree before the fix; each "legitimate" case shows the ordinary request still
 * works. The real handlers run against stand-ins; nothing touches a network or
 * a database.
 *
 *   F4  poker-brain/decide            request sizes are bounded, no internal error text
 *   F6  public/home-games/.../follow  a banned or declined player is refused
 *   F7  public/live-games/[id]        one account cannot switch a game off; fields checked
 *   F8  public/live-games (POST)      published fields must be text
 *   F1, F2, F3, F5, F10               no database or engine error text in a response
 *
 * Run: node --experimental-vm-modules --test __tests__/route-readthrough-2026-12-11.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRouteContext, fakeSupabase, loadModule, response } from './helpers/api-route-vm.mjs';
import * as followPrivacy from '../src/lib/home-games/socialFollowPrivacy.mjs';
import * as inBatches from '../src/lib/inBatches.mjs';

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
        apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
        apiErrorHandler: { reportApiError() {} },
        publicVenuePrivacy: { redactPublicVenue: (venue) => venue },
        pushNotifications: { sendPushNotification: async () => ({ ok: true }) },
        socialFollowPrivacy: { ...followPrivacy },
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

function homeGameWorld({ memberStatus = null, active = true } = {}) {
    const db = fakeSupabase({
        tables: {
            social_pages: [{ id: 'page-1', slug: 'garage-game', page_type: 'home_game', is_public: true, follower_count: 4, name: 'Garage Game', linked_entity_id: 'group-1', linked_entity_type: 'home_group' }],
            commander_home_groups: [{ id: 'group-1', owner_id: OWNER, is_active: active, is_private: false, name: 'Garage Game' }],
            commander_home_members: memberStatus ? [{ group_id: 'group-1', user_id: USER, role: 'member', status: memberStatus }] : [],
            social_page_followers: [],
            notifications: [],
            profiles: [{ id: USER, display_name: 'Railbird' }],
        },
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

test('restricted: a home game that is no longer active takes no new followers', async () => {
    const db = homeGameWorld({ active: false });
    const res = await followGame(db);
    assert.equal(res.statusCode, 403, text(res.body));
    assert.equal(db.tables.social_page_followers.length, 0);
});

test('legitimate: an ordinary player still follows a public home game in one step', async () => {
    const db = homeGameWorld();
    const res = await followGame(db);
    assert.equal(res.statusCode, 201, text(res.body));
    assert.equal(res.body.is_following, true);
    const [row] = db.tables.social_page_followers;
    assert.deepEqual([row.page_id, row.user_id, row.status], ['page-1', USER, 'approved']);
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

// ── F4: /api/poker-brain/decide ─────────────────────────────────────────────

async function decide(body, { brain } = {}) {
    const seen = [];
    const route = await loadRoute('pages/api/poker-brain/decide.js', {
        db: fakeSupabase(),
        requires: {
            brain: brain || {
                getDecision: async (_id, engineState) => { seen.push(engineState); return { action: { type: 'fold' } }; },
            },
        },
    });
    const res = response();
    await route.default({ method: 'POST', headers: bearer, body }, res);
    return { res, seen, route };
}

test('restricted: a decide request cannot make the server build more seats or cards than a poker table has', async () => {
    const stacks = Object.fromEntries(Array.from({ length: 5000 }, (_, i) => [`seat${i}`, 100]));
    for (const body of [
        { holeCards: ['As', 'Kh'], numPlayers: 200_000 },
        { holeCards: ['As', 'Kh'], villainStacks: stacks },
    ]) {
        const { res, seen } = await decide(body);
        assert.equal(res.statusCode, 200, text(res.body));
        assert.ok(seen[0].players.length <= 10, `engine saw ${seen[0].players.length} players`);
    }
    const { seen } = await decide({ holeCards: Array.from({ length: 5000 }, () => 'As'), boardCards: Array.from({ length: 5000 }, () => 'Kd') });
    assert.ok(seen[0].players[0].holeCards.length <= 6);
    assert.ok(seen[0].communityCards.length <= 5);
});

test('restricted: a decision engine failure answers without the internal error text', async () => {
    const { res } = await decide({ holeCards: ['As', 'Kh'] }, {
        brain: { getDecision: async () => { throw new Error(SECRET_TEXT); } },
    });
    assert.equal(res.statusCode, 500);
    assert.equal(text(res.body).includes('private_table'), false, text(res.body));
});

test('legitimate: an ordinary six-handed decide request reaches the engine unchanged', async () => {
    const { res, seen } = await decide({ holeCards: ['As', 'Kh'], boardCards: ['Tc', '7d', '2s'], numPlayers: 6, stackSize: 200, potSize: 30, betToCall: 10 });
    assert.equal(res.statusCode, 200, text(res.body));
    assert.equal(res.body.action, 'FOLD');
    assert.equal(seen[0].players.length, 6);
    assert.deepEqual([...seen[0].players[0].holeCards], ['As', 'Kh']);
    assert.deepEqual([...seen[0].communityCards], ['Tc', '7d', '2s']);
});

test('the decide route is rate limited before it authenticates or runs the engine', () => {
    const source = fs.readFileSync(new URL('../pages/api/poker-brain/decide.js', import.meta.url), 'utf8');
    const limiter = source.indexOf("applyRateLimit(req, res, { max: 120, windowMs: 60_000, scope: 'poker-brain-decide' })");
    assert.ok(limiter > 0, 'the limiter call is present');
    assert.ok(limiter < source.indexOf('getServerUserWithFallback(req'), 'and runs before the session lookup');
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
