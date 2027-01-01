/**
 * LAW — POKER NEAR ME <-> CLUB COMMANDER <-> SOCIAL CLUBS TRIANGLE (2026-12-03)
 *
 * End-to-end unit, handler, privacy, palette, and cross-surface wiring laws for:
 *   1. LiveClubFloorPanel Realtime subscriptions, ETA badges, watch alerts, friends here, seat change
 *   2. Club Arena 100-table cap consistency fix, redacted seat hydration, & slugless club fallback
 *   3. ClubWaitlistModal multi-game signup, anti-ghosting cap (max 3), check-in & +15m extend
 *   4. /api/poker/venues commander_only=true, live_summary hydration, stakes/sort, home-game address shield
 *   5. /api/poker/live-tables & /api/poker/live-games Commander live + public home-game bridge
 *   6. PNM Lobby Live Commander filter, live sort pills, Join Waitlist, Club Social Page links
 *   7. /hub/venues/[id] unified LiveClubFloorPanel, Floor Vibe strip, & dynamic OpenGraph tags
 *   8. /api/social/calendar-ics RFC 5545 validity & home-game address privacy + calendar links
 *   9. /embed/club/[slug] zero-config embeddable live floor board
 *  10. ActiveWaitlistPill + /api/social/my-active-waitlist cross-surface continuity
 *  11. PlayerPassportCard + /api/bankroll/import-commander-session idempotent sync
 *  12. Zero prohibited palette hues across all new/upgraded social/embed components
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as clubLiveSnapshot from '../src/lib/social/clubLiveSnapshot.mjs';
const {
  estimateWaitMinutes,
  resolveCanonicalClubSlug,
  resolveClubPageHref,
  MAX_ACTIVE_WEB_WAITLISTS,
  fetchLiveClubFloorDetail,
  fetchLiveSummariesForVenues,
} = clubLiveSnapshot;
import {
  shieldPublicHomeGameAddress,
  matchesStakesFilter,
  sortVenuesByLiveMetric,
  fetchCommanderLiveBridge,
} from '../src/lib/poker-near-me/commanderBridge.mjs';
import { loadSurface } from './social-poker-card-harness.mjs';
import * as playerSchedule from '../src/lib/home-games/playerSchedule.mjs';
import * as publicSchedule from '../src/lib/home-games/publicScheduleServer.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const maskComments = (src) =>
  src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

function hsl(hex) {
  let h = hex.slice(1);
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let hue =
    max === r
      ? 60 * (((g - b) / d) % 6)
      : max === g
        ? 60 * ((b - r) / d + 2)
        : 60 * ((r - g) / d + 4);
  if (hue < 0) hue += 360;
  return { h: hue, s, l };
}

function prohibitedHue(hex) {
  const { h, s, l } = hsl(hex);
  if (s < 0.3 || l < 0.12 || l > 0.95) return null;
  if (h >= 28 && h < 70) return 'yellow/gold/amber';
  if (h >= 255 && h < 345) return 'purple/violet/pink/magenta';
  return null;
}

function makeMockSupabase(fixtures) {
  const calls = [];
  const inserted = [];
  const updated = [];

  const supabase = {
    calls,
    inserted,
    updated,
    from(table) {
      const call = { table, ops: [] };
      calls.push(call);
      const execute = () => {
        const insertOp = call.ops.find(([op]) => op === 'insert');
        if (insertOp) {
          const payload = insertOp[1];
          const row = { id: `ins-${inserted.length + 1}`, ...payload };
          inserted.push({ table, row });
          if (Array.isArray(fixtures[table])) fixtures[table].push(row);
          const single = call.ops.some(([op]) => op === 'maybeSingle' || op === 'single');
          return { data: single ? row : [row], error: null };
        }
        const updateOp = call.ops.find(([op]) => op === 'update');
        let rows = Array.isArray(fixtures[table]) ? [...fixtures[table]] : [];
        let single = false;
        for (const [op, col, val] of call.ops) {
          if (op === 'eq') rows = rows.filter((r) => String(r[col]) === String(val));
          if (op === 'neq') rows = rows.filter((r) => String(r[col]) !== String(val));
          if (op === 'in') {
            const set = new Set((val || []).map(String));
            rows = rows.filter((r) => set.has(String(r[col])));
          }
          if (op === 'is') {
            rows = rows.filter((r) => (val === null ? r[col] == null : r[col] === val));
          }
          if (op === 'gte') {
            rows = rows.filter((r) => r[col] != null && String(r[col]) >= String(val));
          }
          if (op === 'limit' && Number.isFinite(col)) {
            rows = rows.slice(0, col);
          }
          if (op === 'maybeSingle' || op === 'single') single = true;
        }
        if (updateOp) {
          const patch = updateOp[1];
          const patched = rows.map((r) => Object.assign(r, patch));
          updated.push({ table, patch, count: patched.length });
          return { data: single ? patched[0] || null : patched, error: null };
        }
        return { data: single ? rows[0] || null : rows, error: null };
      };
      const builder = new Proxy(
        {},
        {
          get(_, key) {
            if (key === 'then') return (resolve) => resolve(execute());
            return (...args) => {
              call.ops.push([key, ...args]);
              return builder;
            };
          },
        }
      );
      return builder;
    },
  };
  return supabase;
}

function makeFakeRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    text: null,
    headersSent: false,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; this.headersSent = true; return this; },
    send(s) { this.text = s; this.headersSent = true; return this; },
  };
}

// 1. ETA calculation & canonical slug fallback
test('estimateWaitMinutes computes deterministic ETAs and resolveCanonicalClubSlug handles slugless clubs', () => {
  assert.equal(estimateWaitMinutes(0, 4), 0);
  assert.equal(estimateWaitMinutes(4, 2), 30);
  assert.equal(estimateWaitMinutes(1, 5), 5);
  assert.equal(estimateWaitMinutes(3, 0), 30); // forming list
  assert.equal(estimateWaitMinutes(100, 1), 180); // bounded ceiling

  assert.equal(resolveCanonicalClubSlug({ name: 'Midway Union', slug: null }), 'midway-union');
  assert.equal(resolveCanonicalClubSlug({ name: 'Texas Card House', slug: 'texas-card-house' }), 'texas-card-house');
  assert.equal(resolveClubPageHref({ id: 'uuid-99', name: 'Midway Union', slug: null }), '/hub/social-pages/uuid-99');
  assert.equal(resolveClubPageHref({ id: 'uuid-99', slug: 'midway-union' }), '/hub/social-pages/midway-union');
});

// 2. Club Arena 100-table cap consistency fix & redacted seat hydration
test('fetchLiveClubFloorDetail computes exact summary across >100 Club Arena tables and hydrates redacted seated players', async () => {
  const arenaTables = Array.from({ length: 125 }, (_, i) => ({
    id: `arena-tbl-${i + 1}`,
    club_id: 'club-big-union',
    name: `Arena Table ${i + 1}`,
    game_type: 'NLH',
    stakes: '1/2',
    max_players: 6,
    current_players: 4,
    status: 'running',
  }));
  const supabase = makeMockSupabase({
    tables: arenaTables,
    table_seats: [
      { id: 'ts-1', table_id: 'arena-tbl-1', user_id: 'u-arena-1', seat_number: 1, left_at: null },
      { id: 'ts-2', table_id: 'arena-tbl-1', user_id: 'u-arena-2', seat_number: 2, left_at: null },
    ],
    club_game_seats: [],
    profiles: [
      { id: 'u-arena-1', display_name: 'Phil Hellmuth', username: 'pokerbrat', avatar_url: null },
      { id: 'u-arena-2', display_name: 'Vanessa Selbst', username: 'vselbst', avatar_url: null },
    ],
    club_live_games: [],
  });

  const detail = await fetchLiveClubFloorDetail(supabase, {
    id: 'page-union',
    linked_entity_type: 'club',
    linked_entity_id: 'club-big-union',
  });

  // Summary reflects ALL 125 tables (matching /api/social/live-clubs), while display slice caps cleanly at 100
  assert.equal(detail.summary.tables_running, 125, 'summary must not drop tables past 100');
  assert.equal(detail.summary.total_seated, 500, 'total_seated summed across all 125 tables');
  assert.equal(detail.summary.open_seats, 250, 'open_seats summed across all 125 tables');
  assert.equal(detail.arena_tables_total, 125);
  assert.equal(detail.arena_tables_displayed, 100);
  assert.equal(detail.games.length, 100);

  // Hydrated seated players redacted to "First L." with zero last-name leaks
  const firstTable = detail.games[0];
  assert.equal(firstTable.seats.length, 2);
  assert.equal(firstTable.seats[0].player_name, 'Phil H.');
  assert.equal(firstTable.seats[1].player_name, 'Vanessa S.');
  assert.equal(firstTable.seats[0].player_id, null);
  const serialized = JSON.stringify(detail);
  assert.ok(!serialized.includes('Hellmuth'), 'full last name must never leak');
  assert.ok(!serialized.includes('Selbst'), 'full last name must never leak');
});

// 3. Anti-ghosting cap (max 3), multi-game signup, check-in, +15m extend on /api/social/pages/games
test('/api/social/pages/games enforces anti-ghosting cap (max 3), multi-game signup, check-in, and +15m extend', async () => {
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.invalid';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'fake-service-key';

  try {
    const nowIso = new Date().toISOString();
    const fixtures = {
      club_live_games: [
        { id: 'g1', page_id: 'pg1', max_seats: 9 },
        { id: 'g2', page_id: 'pg1', max_seats: 9 },
      ],
      social_page_followers: [{ page_id: 'pg1', user_id: 'user-cap', status: 'approved' }],
      club_game_seats: [
        { id: 'wl-1', game_id: 'g-other-1', player_id: 'user-cap', status: 'waitlist', waitlist_position: 1, reserved_at: nowIso },
        { id: 'wl-2', game_id: 'g-other-2', player_id: 'user-cap', status: 'waitlist', waitlist_position: 1, reserved_at: nowIso },
      ],
      commander_waitlist: [
        { id: 'cmd-wl-1', venue_id: 500, game_type: 'NLH', stakes: '1/3', player_id: 'user-cap', status: 'waiting', signup_method: 'web', created_at: nowIso, checked_in_at: null, position: 2 },
      ],
    };
    const supabase = makeMockSupabase(fixtures);
    const { module } = loadSurface('pages/api/social/pages/games.js', {
      mocks: {
        'src/lib/supabaseServerClient.js': { createClient: () => supabase },
        'src/lib/auth-middleware.js': { requireAuth: async () => ({ id: 'user-cap', user_metadata: { display_name: 'Alex Morgan' } }) },
        'src/lib/apiRateLimit.js': { applyRateLimit: () => true, LIMITS: { write: {} } },
        'src/lib/apiErrorHandler.js': { reportApiError: () => {} },
        'src/lib/social/clubLiveSnapshot.mjs': clubLiveSnapshot,
      },
    });

    // Already at 3 active entries (2 social + 1 commander) -> joining a 4th MUST be rejected with 409 WAITLIST_CAP_REACHED
    const resCap = makeFakeRes();
    await module.default({ method: 'POST', body: { action: 'join_waitlist', game_id: 'g1', player_name: 'Alex Morgan' }, headers: {} }, resCap);
    assert.equal(resCap.statusCode, 409);
    assert.equal(resCap.body.code, 'WAITLIST_CAP_REACHED');
    assert.equal(resCap.body.max_active, MAX_ACTIVE_WEB_WAITLISTS);

    // Check-in updates checked_in_at
    const resCheckin = makeFakeRes();
    await module.default({ method: 'POST', body: { action: 'checkin', entry_id: 'cmd-wl-1', source: 'commander', lat: 30.26, lng: -97.74 }, headers: {} }, resCheckin);
    assert.equal(resCheckin.statusCode, 200);
    assert.equal(resCheckin.body.success, true);
    assert.ok(resCheckin.body.checked_in_at);

    // Extend waitlist (+15m)
    const resExtend = makeFakeRes();
    await module.default({ method: 'POST', body: { action: 'extend_waitlist', entry_id: 'cmd-wl-1', source: 'commander' }, headers: {} }, resExtend);
    assert.equal(resExtend.statusCode, 200);
    assert.equal(resExtend.body.success, true);
    assert.ok(resExtend.body.extended_until);

    // Multi-game signup when player has room (clear 2 entries -> 1 active -> can join 2 more)
    fixtures.club_game_seats = [];
    const resMulti = makeFakeRes();
    await module.default({
      method: 'POST',
      body: {
        action: 'join_waitlist_multi',
        player_name: 'Alex Morgan',
        games: [
          { venue_id: 500, game_type: 'NLH', stakes: '2/5' },
          { venue_id: 500, game_type: 'PLO', stakes: '1/2' },
        ],
      },
      headers: {},
    }, resMulti);
    assert.equal(resMulti.statusCode, 201);
    assert.equal(resMulti.body.success, true);
    assert.equal(resMulti.body.joined.length, 2);
  } finally {
    if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
    if (prevKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevKey;
  }
});

// 4. Home-Game Exact-Address Privacy Shield, stakes filter, live sort, & zero-N+1 venue batch hydration
test('shieldPublicHomeGameAddress strips street address/gate_code, rounds coords, and sets address_redacted: true', () => {
  const shielded = shieldPublicHomeGameAddress({
    id: 'hg-1',
    name: 'Friday Night Action',
    venue_type: 'home_game',
    address: '742 Evergreen Terrace Apt 4B',
    exact_address: '742 Evergreen Terrace',
    gate_code: '#9944',
    zip: '62704',
    city: 'Austin',
    state: 'TX',
    latitude: 30.267153,
    longitude: -97.743057,
    settings: { neighborhood: 'South Congress' },
  });
  assert.equal(shielded.address, null);
  assert.equal(shielded.gate_code, undefined);
  assert.equal(shielded.exact_address, undefined);
  assert.equal(shielded.address_redacted, true);
  assert.equal(shielded.city, 'Austin');
  assert.equal(shielded.state, 'TX');
  assert.equal(shielded.neighborhood, 'South Congress');
  assert.equal(shielded.latitude, 30.27);
  assert.equal(shielded.longitude, -97.74);

  // Commercial casino keeps its street address untouched
  const casino = shieldPublicHomeGameAddress({ id: 10, venue_type: 'casino', address: '3600 S Las Vegas Blvd' });
  assert.equal(casino.address, '3600 S Las Vegas Blvd');
});

test('matchesStakesFilter & sortVenuesByLiveMetric filter and sort accurately, and fetchLiveSummariesForVenues batches with zero N+1', async () => {
  const v1 = { id: 1, name: 'Club A', commander_enabled: true, live_summary: { room_open: true, tables_running: 12, total_seated: 96, open_seats: 2, total_waiting: 18, games_summary: [{ game_type: 'PLO', stakes: '2/5', label: 'PLO $2/5' }] } };
  const v2 = { id: 2, name: 'Club B', commander_enabled: true, live_summary: { room_open: true, tables_running: 4, total_seated: 28, open_seats: 8, total_waiting: 0, games_summary: [{ game_type: 'NLH', stakes: '1/3', label: 'NLH $1/3', forming: true }] } };
  const v3 = { id: 3, name: 'Charity C', commander_enabled: true, is_today: true, live_summary: { room_open: true, tables_running: 1, total_seated: 9, open_seats: 0, total_waiting: 3, active_tournaments_count: 1, games_summary: [] } };

  assert.equal(matchesStakesFilter(v1, '2/5 PLO'), true);
  assert.equal(matchesStakesFilter(v2, '2/5 PLO'), false);
  assert.equal(matchesStakesFilter(v2, '1/3 NLH'), true);

  assert.deepEqual(sortVenuesByLiveMetric([v2, v3, v1], 'most_tables').map((v) => v.id), [1, 2, 3]);
  // v2 = 0m wait (open seats, 0 waiting), v1 = 23m wait (18W/12T), v3 = 45m wait (3W/1T)
  assert.deepEqual(sortVenuesByLiveMetric([v1, v3, v2], 'shortest_wait').map((v) => v.id), [2, 1, 3]);
  assert.equal(sortVenuesByLiveMetric([v1, v2, v3], 'starting_soon')[0].id, 3);

  const supabase = makeMockSupabase({
    social_pages: [
      { id: 'sp-1', slug: 'club-a', name: 'Club A', linked_venue_id: '1', is_public: true },
      { id: 'sp-2', slug: null, name: 'Midway Union', linked_venue_id: '2', is_public: true },
    ],
    commander_tables: [{ id: 't1', venue_id: 1, table_number: 1, max_seats: 9, status: 'in_use', mode: 'cash', game_type: 'PLO', stakes: '2/5' }],
    commander_table_sessions: [{ id: 's1', venue_id: 1, table_number: 1, seat_number: 1, player_name: 'Tom Dwan', status: 'active', started_at: new Date().toISOString() }],
    commander_waitlist: [],
    commander_tournaments: [],
    commander_high_hands: [],
    commander_venue_settings: [],
    venue_checkins: [],
    club_live_games: [],
    club_game_seats: [],
    tables: [],
  });

  const { liveByVenueId, socialByVenueId } = await fetchLiveSummariesForVenues(supabase, [v1, v2]);
  assert.equal(liveByVenueId.get('1').tables_running, 1);
  assert.equal(socialByVenueId.get('1').slug, 'club-a');
  assert.equal(socialByVenueId.get('2').slug, 'midway-union');
  assert.equal(supabase.calls.filter((c) => c.table === 'commander_tables').length, 1, 'zero N+1 batch query');
});

// 5. Commander live bridge for /api/poker/live-tables & /api/poker/live-games
test('fetchCommanderLiveBridge merges Commander floors & public home games with First L. redaction and address privacy', async () => {
  const today = new Date().toISOString().slice(0, 10);
  const supabase = makeMockSupabase({
    commander_tables: [
      { id: 'ct1', venue_id: 77, table_number: 1, table_name: 'Table 1', max_seats: 9, status: 'in_use', mode: 'cash', game_type: 'NLH', stakes: '1/3' },
    ],
    commander_table_sessions: [
      { id: 'cs1', venue_id: 77, table_number: 1, seat_number: 1, player_name: 'Jason Koon', status: 'active', started_at: new Date().toISOString() },
    ],
    commander_waitlist: [
      { id: 'cw1', venue_id: 77, game_type: 'NLH', stakes: '1/3', player_name: 'Bryn Kenney', status: 'waiting', signup_method: 'kiosk', created_at: new Date().toISOString() },
    ],
    commander_home_games: [
      { id: 'hg-ev-1', group_id: 'hg-grp-1', title: 'Friday $1/2 Cash', scheduled_date: today, start_time: '19:00', game_type: 'NLH', stakes: '1/2', rsvp_yes: 7, max_players: 9, status: 'confirmed' },
    ],
    poker_venues: [
      { id: 77, name: 'The Lodge Card Club', slug: 'lodge-card-club', city: 'Round Rock', state: 'TX', latitude: 30.51, longitude: -97.68, venue_type: 'poker_club', commander_enabled: true, is_active: true, is_suppressed: false },
    ],
    commander_home_groups: [
      { id: 'hg-grp-1', name: 'Austin Underground Home Game', city: 'Austin', state: 'TX', latitude: 30.26715, longitude: -97.74306, default_game_type: 'NLH', default_stakes: '1/2', is_active: true, is_private: false, inactivity_hidden_sent_at: null },
    ],
  });

  const bridge = await fetchCommanderLiveBridge(supabase);
  assert.equal(bridge.commanderVenues.length, 1);
  assert.equal(bridge.commanderVenues[0].source, 'commander');
  assert.equal(bridge.commanderVenues[0].is_commander_live, true);
  assert.equal(bridge.commanderVenues[0].games[0].tables_running, 1);
  assert.equal(bridge.commanderVenues[0].games[0].players_waiting, 1);
  assert.deepEqual(bridge.commanderVenues[0].games[0].seated_players, ['Jason K.']);
  assert.equal(bridge.homeGameVenues.length, 1);
  assert.equal(bridge.homeGameVenues[0].address_redacted, true);
  assert.equal(bridge.homeGameVenues[0].address, null);
  assert.equal(bridge.homeGameVenues[0].latitude, 30.27);

  const json = JSON.stringify(bridge);
  assert.ok(!json.includes('Koon'), 'full last name must never leak');
  assert.ok(!json.includes('Kenney'), 'full last name must never leak');
});

// 6. RFC 5545 .ics calendar export API
test('/api/social/calendar-ics emits valid RFC 5545 calendar data and never leaks home-game street addresses', async () => {
  const supabase = makeMockSupabase({
    commander_home_games: [
      { id: 'hg-ev-9', group_id: 'hg-grp-9', title: 'Saturday Deepstack', scheduled_date: '2026-12-12', start_time: '19:30', game_type: 'NLH', stakes: '1/3', max_players: 9, status: 'confirmed' },
    ],
    commander_home_groups: [
      { id: 'hg-grp-9', name: 'Oak Park Poker', city: 'Oak Park', state: 'IL', timezone: 'America/Chicago', is_active: true, is_private: false, inactivity_hidden_sent_at: null, default_game_type: 'NLH', default_stakes: '1/3', address: '999 Secret Street', gate_code: '#1234' },
    ],
  });
  const { module } = loadSurface('pages/api/social/calendar-ics.js', {
    mocks: {
      'src/lib/supabaseServerClient.js': { createClient: () => supabase },
      'src/lib/apiRateLimit.js': { applyRateLimit: () => true, LIMITS: { read: {} } },
      'src/lib/apiErrorHandler.js': { reportApiError: () => {} },
      'src/lib/home-games/playerSchedule.mjs': playerSchedule,
      'src/lib/home-games/publicScheduleServer.mjs': publicSchedule,
    },
  });

  const res = makeFakeRes();
  await module.default({ method: 'GET', query: { type: 'home_game', id: 'hg-ev-9' }, headers: {} }, res);
  assert.equal(res.statusCode, 200);
  assert.match(res.headers['content-type'], /^text\/calendar/);
  assert.equal(res.headers['cache-control'], 'private, no-store, max-age=0');
  assert.ok(res.text.includes('BEGIN:VCALENDAR'));
  assert.ok(res.text.includes('BEGIN:VEVENT'));
  assert.ok(res.text.includes('END:VEVENT'));
  assert.ok(res.text.includes('END:VCALENDAR'));
  assert.ok(res.text.includes('DTSTART:20261213T013000Z'), '7:30 PM in Oak Park, not 7:30 PM UTC');
  assert.ok(res.text.includes('Contact The Host Directly For The Address'));
  assert.ok(!res.text.includes('999 Secret Street'));
  assert.ok(!res.text.includes('#1234'));
});

// 7. Authenticated /api/social/my-active-waitlist
test('/api/social/my-active-waitlist returns live position + ETA for signed-in user with private no-store cache', async () => {
  const nowIso = new Date().toISOString();
  const supabase = makeMockSupabase({
    commander_waitlist: [
      { id: 'w-me-1', venue_id: 55, game_type: 'NLH', stakes: '2/5', player_id: 'uid-me', position: 3, signup_method: 'web', status: 'waiting', created_at: nowIso, checked_in_at: null },
    ],
    club_game_seats: [],
    poker_venues: [{ id: 55, name: 'TCH Austin', city: 'Austin', state: 'TX' }],
    social_pages: [{ id: 'sp-55', slug: 'tch-austin', name: 'TCH Austin', linked_venue_id: '55', is_public: true }],
    commander_tables: [
      { venue_id: 55, game_type: 'NLH', stakes: '2/5', status: 'in_use', mode: 'cash' },
      { venue_id: 55, game_type: 'NLH', stakes: '2/5', status: 'in_use', mode: 'cash' },
    ],
  });
  const { module } = loadSurface('pages/api/social/my-active-waitlist.js', {
    mocks: {
      'src/lib/supabaseServerClient.js': { createClient: () => supabase },
      'src/lib/auth-middleware.js': { requireAuth: async () => ({ id: 'uid-me' }) },
      'src/lib/apiRateLimit.js': { applyRateLimit: () => true, LIMITS: { read: {} } },
      'src/lib/apiErrorHandler.js': { reportApiError: () => {} },
      'src/lib/social/clubLiveSnapshot.mjs': clubLiveSnapshot,
    },
  });

  const res = makeFakeRes();
  await module.default({ method: 'GET', headers: { authorization: 'Bearer tok' } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['cache-control'], 'private, no-store, max-age=0');
  assert.equal(res.body.success, true);
  assert.equal(res.body.entries.length, 1);
  assert.equal(res.body.entries[0].position, 3);
  assert.equal(res.body.entries[0].estimated_wait_minutes, 23);
  assert.equal(res.body.entries[0].club_href, '/hub/social-pages/tch-austin');
});

// 8. Authenticated idempotent /api/bankroll/import-commander-session
test('/api/bankroll/import-commander-session validates schema and is idempotent on duplicate session_id', async () => {
  const fixtures = {
    bankroll_ledger: [],
    bankroll_locations: [],
  };
  const supabase = makeMockSupabase(fixtures);
  const { module } = loadSurface('pages/api/bankroll/import-commander-session.js', {
    mocks: {
      'src/lib/apiSupabase.js': { getServiceSupabase: () => supabase },
      'src/lib/serverAuth.js': { getServerUserWithFallback: async () => ({ user: { id: 'uid-br' }, error: null }) },
      'src/lib/apiRateLimit.js': { applyRateLimit: () => true, LIMITS: { write: {} } },
      'src/lib/apiErrorHandler.js': { reportApiError: () => {} },
    },
  });

  const reqPayload = {
    method: 'POST',
    headers: { authorization: 'Bearer tok' },
    body: {
      session_id: 'cmd-sess-42',
      venue_id: 77,
      venue_name: 'The Lodge Card Club',
      category: 'poker_cash',
      stakes: '1/3',
      game_type: 'NLH',
      buy_in: 300,
      cash_out: 725,
      entry_date: '2026-12-03',
    },
  };

  const res1 = makeFakeRes();
  await module.default(reqPayload, res1);
  assert.equal(res1.statusCode, 201);
  assert.equal(res1.headers['cache-control'], 'private, no-store, max-age=0');
  assert.equal(res1.body.already_imported, false);
  assert.equal(res1.body.net_result, 425);

  // Second submit with same session_id is idempotent
  const res2 = makeFakeRes();
  await module.default(reqPayload, res2);
  assert.equal(res2.statusCode, 200);
  assert.equal(res2.body.already_imported, true);
  assert.equal(fixtures.bankroll_ledger.length, 1);

  // Invalid category rejected with 400
  const resBad = makeFakeRes();
  await module.default({ ...reqPayload, body: { ...reqPayload.body, category: 'invalid_cat' } }, resBad);
  assert.equal(resBad.statusCode, 400);
});

// 9. Cross-surface wiring & anti-regression contracts
test('cross-surface wiring contracts across LiveClubFloorPanel, ClubWaitlistModal, PNM Lobby, Venue Detail, Embed, & Home Games', () => {
  const floorPanel = maskComments(read('src/components/social/LiveClubFloorPanel.jsx'));
  assert.match(floorPanel, /commander_tables/);
  assert.match(floorPanel, /commander_table_sessions/);
  assert.match(floorPanel, /commander_waitlist/);
  assert.match(floorPanel, /commander_high_hands/);
  assert.match(floorPanel, /club_games/);
  assert.match(floorPanel, /removeChannel/);
  assert.match(floorPanel, /estimateWaitMinutes/);
  assert.match(floorPanel, /\/api\/poker\/venue-alerts/);
  assert.match(floorPanel, /Request Seat Change/);
  assert.match(floorPanel, /\/api\/bankroll\/import-commander-session/);

  const wlModal = maskComments(read('src/components/social/ClubWaitlistModal.jsx'));
  assert.match(wlModal, /join_waitlist_multi/);
  assert.match(wlModal, /MAX_ACTIVE_WEB_WAITLISTS/);
  assert.match(wlModal, /I'm Here - Check In/);
  assert.match(wlModal, /Still On My Way \(\+15m\)/);
  assert.match(wlModal, /PlayerPassportCard/);

  const venuesApi = maskComments(read('pages/api/poker/venues.js'));
  assert.match(venuesApi, /commander_only/);
  assert.match(venuesApi, /fetchLiveSummariesForVenues/);
  assert.match(venuesApi, /shieldPublicHomeGameAddress/);
  assert.match(venuesApi, /sortVenuesByLiveMetric/);
  assert.match(venuesApi, /matchesStakesFilter/);

  const liveTablesApi = maskComments(read('pages/api/poker/live-tables.js'));
  assert.match(liveTablesApi, /fetchCommanderLiveBridge/);
  assert.match(liveTablesApi, /private,\s*no-store,\s*max-age=0/);

  const liveGamesApi = maskComments(read('pages/api/poker/live-games.js'));
  assert.match(liveGamesApi, /fetchCommanderLiveBridge/);
  assert.match(liveGamesApi, /private,\s*no-store,\s*max-age=0/);

  const searchEngine = maskComments(read('src/components/poker-near-me/lobby/PodVenueSearchEngine.jsx'));
  assert.match(searchEngine, /Live Commander/);
  assert.match(searchEngine, /Most Tables/);
  assert.match(searchEngine, /Shortest Wait/);
  assert.match(searchEngine, /Starting Soon/);

  const venueCard = maskComments(read('src/components/poker-near-me/VenueCard.js'));
  assert.match(venueCard, /Join Waitlist/);
  assert.match(venueCard, /Club Social Page/);
  assert.match(venueCard, /\/hub\/social-pages\//);

  const pnmLobby = maskComments(read('pages/hub/poker-near-me/lobby.js'));
  assert.match(pnmLobby, /<ClubWaitlistModal/);
  assert.match(pnmLobby, /<ActiveWaitlistPill/);
  assert.match(pnmLobby, /commander_only=true/);

  const venueDetail = maskComments(read('pages/hub/venues/[id].js'));
  assert.match(venueDetail, /<LiveClubFloorPanel/);
  assert.match(venueDetail, /<ClubWaitlistModal/);
  // The Floor Vibe strip is gone (2027-01-01): its four tags changed nothing and were saved nowhere.
  assert.doesNotMatch(venueDetail, /Floor Vibe/);

  const embedBoard = maskComments(read('pages/embed/club/[slug].js'));
  assert.match(embedBoard, /\/api\/social\/pages\/games/);
  assert.match(embedBoard, /Join Waitlist/);
  assert.match(embedBoard, /commander_tables/);

  const socialFeed = maskComments(read('pages/hub/social-media/index.js'));
  assert.match(socialFeed, /<ActiveWaitlistPill/);
  assert.match(socialFeed, /\{authorOnline && \(/);

  const socialPage = maskComments(read('pages/hub/social-pages/[pageId].js'));
  assert.match(socialPage, /<ActiveWaitlistPill/);

  const homeNearMe = maskComments(read('pages/hub/home-games/near-me.js'));
  assert.match(homeNearMe, /General Location · Contact The Host Directly For The Address/);
  assert.doesNotMatch(homeNearMe, /Address Revealed After Host Approval/);
  assert.doesNotMatch(homeNearMe, /\bg\.(?:address\b|location_notes\b)/);
  assert.match(homeNearMe, /\/api\/social\/calendar-ics/);
  assert.match(homeNearMe, /\/hub\/commander\/home-games\//);

  const cmdHomeDetail = maskComments(read('pages/hub/commander/home-games/[id].js'));
  assert.match(cmdHomeDetail, /\/api\/social\/calendar-ics/);
  assert.match(cmdHomeDetail, /Contact The Host Directly For The Address/);
});

// 10. Zero prohibited palette hues across all new & upgraded social/embed components
test('zero prohibited yellow, gold, amber, purple, violet, lavender, pink, or magenta hues in new & upgraded social/embed UI', () => {
  const files = [
    'src/components/social/LiveClubFloorPanel.jsx',
    'src/components/social/ClubWaitlistModal.jsx',
    'src/components/social/ActiveWaitlistPill.jsx',
    'src/components/social/PlayerPassportCard.jsx',
    'pages/embed/club/[slug].js',
  ];
  const offenders = [];
  for (const rel of files) {
    const src = maskComments(read(rel));
    for (const m of src.matchAll(/#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})(?![0-9a-fA-F\w])/g)) {
      const why = prohibitedHue(m[0]);
      if (why) offenders.push(`${rel}:${src.slice(0, m.index).split('\n').length} ${m[0]} (${why})`);
    }
    for (const m of src.matchAll(/\b(?:text|bg|border|from|via|to|ring|fill|stroke)-(?:yellow|amber|purple|violet|fuchsia|pink)-\d{2,3}\b/g)) {
      offenders.push(`${rel}:${src.slice(0, m.index).split('\n').length} ${m[0]}`);
    }
  }
  assert.deepEqual(offenders, [], `Prohibited hue(s) found:\n${offenders.join('\n')}`);
});

test('live listings honor paused, unreadable and conflicting publication decisions, never half a point',async()=>{
  const page={linked_entity_type:'home_group',linked_entity_id:'g',is_public:true,slug:'room'};
  const rows={commander_home_groups:[{id:'g',is_private:false,is_active:true,inactivity_hidden_sent_at:null,name:'Room',latitude:40.1234,longitude:null,created_at:new Date().toISOString()}],
    commander_home_games:[{id:'game',group_id:'g',status:'confirmed',scheduled_date:new Date(Date.now()+86400000).toISOString().slice(0,10),start_time:'19:00'}],
    social_pages:[page]};
  const db=makeMockSupabase(rows);
  const allowed=await fetchCommanderLiveBridge(db);
  assert.equal(allowed.homeGameVenues.length,1);
  assert.equal(allowed.homeGameVenues[0].latitude,null);
  assert.equal(allowed.homeGameVenues[0].longitude,null);
  rows.social_pages.push({...page,home_listing:{paused:true}});
  const paused=await fetchCommanderLiveBridge(db);
  assert.deepEqual(paused.homeGameVenues,[]);
  assert.deepEqual(paused.homeGamesFlat,[]);
  const failure=await fetchCommanderLiveBridge({from(name){if(name==='social_pages')throw Error('offline');return db.from(name);}});
  assert.equal(failure.degraded,true);
  assert.deepEqual(failure.homeGameVenues,[]);
  assert.deepEqual(failure.homeGamesFlat,[]);
  const live=read('pages/api/poker/live-tables.js');
  assert.match(live,/if \(commanderBridge\.homeGameVenues\?\.length\) \{[^]*?private, no-store[^]*?return res\.status\(200\)\.json\(livePayload\);[^]*?ltRouteCache\.set/);
});

import { jitterCoord, publicDistanceToGroup } from '../src/lib/home-games/geoPrivacy.js';

test('Home Game venue, discovery and social projections suppress legacy location text including encoded links', () => {
  const data = {
    venue_type: 'home_game', slug: '123-main-street', description: '25% off at 123%20Main%20Street',
    social_page_slug: '123-main-street', detailUrl: '/home-game/123-main-street',
    city: 'Oak Lawn', settings: { schedule_summary: '123 Main Pkwy', full_address: 'private' },
    cover_url: 'https://example.org/photos/123%2520Main%2520Street.jpg',
    daily_tournaments: [{ tournament_name: '41.75231, -87.72345' }],
    stakes_cash: ['$1/$2', 'https://maps.apple.com/?q=home'],
  };
  for (const view of [publicSchedule.publicLocationFilter(data), shieldPublicHomeGameAddress(data)]) {
    assert.equal(view.city, 'Oak Lawn');
    assert.deepEqual(view.stakes_cash, ['$1/$2']);
    assert.doesNotMatch(JSON.stringify(view), /123|41\.75231|apple\.com/);
    assert.match(view.description, /Contact The Host/);
  }
  assert.equal(shieldPublicHomeGameAddress(data).settings.full_address, undefined);
  assert.equal(data.settings.full_address, 'private');
});

test('Home Game public distances cannot distinguish two homes in one cell and reject invalid points', () => {
  for (const [lat, lng] of [[41.7,-87], [39,-90], [42.9,-88]]) {
    const a = publicDistanceToGroup('room', 41.76001, -87.76001, lat, lng);
    const b = publicDistanceToGroup('room', 41.76999, -87.76999, lat, lng);
    assert.deepEqual(a, b);
    assert.ok(Number.isInteger(a.miles));
  }
  for (const point of [['', 10], [true, 4], [91, 10], [5, -180.01], [12, []]]) {
    assert.deepEqual(jitterCoord('room', ...point), { lat: null, lng: null });
  }
});

import { privateHomeGameVenuePayload, privateHomeGameFloorPayload, homeGameVenuePayload } from '../src/lib/home-games/pageReadAccess.mjs';

test('Home Game venue and floor aliases apply location redaction even for approved viewers', async () => {
  const page = { id: 'room', name: '123 Main Street', avatar_url: 'https://maps.apple.com/?q=home', slug: '123-main-street' };
  const group = { id: 'group', city: 'Oak Lawn', default_stakes: '123 Main Street' };
  const db = { from: () => ({
    select() { return this; }, eq() { return this; }, in() { return this; }, gte() { return this; },
    order() { return this; }, range() { return { data: [] }; },
  }) };
  const approved = await homeGameVenuePayload(db, page, group);
  for (const item of [privateHomeGameVenuePayload(page), privateHomeGameFloorPayload(page), approved]) {
    assert.doesNotMatch(JSON.stringify(item), /123|maps\.apple/);
  }
  assert.equal(approved.venue.city, 'Oak Lawn');
  assert.match(approved.venue.about, /Contact The Host/);
});
