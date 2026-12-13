/**
 * LAW — SOCIAL MEDIA LIVE CLUB CARDS, LIVE LOOK & WAITLISTS (2026-12-03)
 *
 * Pins the authoritative batched live club snapshot engine, PII redaction,
 * real non-zero waitlists, open-seat auto-selection, and anti-regression
 * contracts across all World Hub Social Media <-> Live Club surfaces.
 */
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  redactName,
  isTournamentTable,
  isExpiredWebWaitlistEntry,
  fetchLiveSnapshotsForPages,
  fetchLiveClubFloorDetail,
} from '../src/lib/social/clubLiveSnapshot.mjs';
import { loadSurface } from './social-poker-card-harness.mjs';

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

/**
 * Minimal in-memory Supabase query mock that records every table call
 * so tests can assert zero N+1 batching as well as exact output math.
 */
function makeMockSupabase(fixtures) {
  const calls = [];
  const inserted = [];

  const supabase = {
    calls,
    inserted,
    from(table) {
      const call = { table, ops: [] };
      calls.push(call);
      const execute = () => {
        const insertOp = call.ops.find(([op]) => op === 'insert');
        if (insertOp) {
          const payload = insertOp[1];
          const row = { id: `inserted-${inserted.length + 1}`, ...payload };
          inserted.push({ table, row });
          if (Array.isArray(fixtures[table])) fixtures[table].push(row);
          return { data: row, error: null };
        }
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
          if (op === 'maybeSingle' || op === 'single') single = true;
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

test('redactName formats full names to "First L." and never leaks last names', () => {
  assert.equal(redactName('Daniel Bekavac'), 'Daniel B.');
  assert.equal(redactName('  Sarah   Jane   Connor  '), 'Sarah C.');
  assert.equal(redactName('Phil'), 'Phil');
  assert.equal(redactName(''), 'Player');
  assert.equal(redactName(null), 'Player');
  assert.ok(!redactName('Daniel Bekavac').includes('Bekavac'));
});

test('isExpiredWebWaitlistEntry auto-excludes un-checked-in web entries older than 60m', () => {
  const now = Date.parse('2026-12-03T12:00:00Z');
  assert.equal(
    isExpiredWebWaitlistEntry(
      { signup_method: 'web', created_at: '2026-12-03T10:30:00Z', checked_in_at: null },
      now
    ),
    true
  );
  assert.equal(
    isExpiredWebWaitlistEntry(
      { signup_method: 'web', created_at: '2026-12-03T11:30:00Z', checked_in_at: null },
      now
    ),
    false
  );
  assert.equal(
    isExpiredWebWaitlistEntry(
      { signup_method: 'web', created_at: '2026-12-03T10:30:00Z', checked_in_at: '2026-12-03T11:00:00Z' },
      now
    ),
    false
  );
  assert.equal(
    isExpiredWebWaitlistEntry(
      { signup_method: 'kiosk', created_at: '2026-12-03T09:00:00Z', checked_in_at: null },
      now
    ),
    false
  );
});

test('fetchLiveSnapshotsForPages batches across multiple clubs with zero N+1, real waitlists, and strict PII redaction', async () => {
  const nowMs = Date.parse('2026-12-03T18:00:00Z');
  const pages = [
    { id: 'page-cmd-1', linked_venue_id: 101 },
    { id: 'page-cmd-2', linked_venue_id: 202 },
    { id: 'page-arena-3', linked_entity_type: 'club', linked_entity_id: 'club-33' },
  ];

  const supabase = makeMockSupabase({
    commander_tables: [
      // Cash table at venue 101
      { id: 't1', venue_id: 101, table_number: 1, table_name: 'Table 1', max_seats: 9, status: 'in_use', mode: 'cash', table_purpose: 'cash', game_type: 'NLH', stakes: '1/3' },
      // Tournament table at venue 101 — MUST be excluded from cash count
      { id: 't2', venue_id: 101, table_number: 2, table_name: 'Table 2', max_seats: 9, status: 'in_use', mode: 'tournament', table_purpose: 'tournament', game_type: 'NLH', stakes: 'MTT', tournament_id: 'mtt-1' },
      // Cash table at venue 202
      { id: 't3', venue_id: 202, table_number: 5, table_name: 'Feature 5', max_seats: 8, status: 'in_use', mode: 'cash', game_type: 'PLO', stakes: '2/5' },
    ],
    commander_table_sessions: [
      { id: 's1', venue_id: 101, table_number: 1, seat_number: 1, player_name: 'Michael Jordan', status: 'active', started_at: '2026-12-03T16:00:00Z' },
      { id: 's2', venue_id: 101, table_number: 1, seat_number: 2, player_name: 'Scottie Pippen', status: 'paused', started_at: '2026-12-03T16:15:00Z' },
      { id: 's3', venue_id: 202, table_number: 5, seat_number: 1, player_name: 'Phil Ivey', status: 'meal_break', started_at: '2026-12-03T17:00:00Z' },
    ],
    commander_waitlist: [
      // Active waiting for running NLH 1/3 at venue 101
      { id: 'w1', venue_id: 101, game_type: 'NLHE', stakes: '$1/3', player_name: 'Dennis Rodman', status: 'waiting', signup_method: 'web', created_at: '2026-12-03T17:40:00Z', checked_in_at: null, player_phone: '555-0101', player_id: 'secret-uid-1' },
      // Expired un-checked-in web waitlist (>60m) — MUST be auto-excluded
      { id: 'w2', venue_id: 101, game_type: 'NLH', stakes: '1/3', player_name: 'Expired Ghost', status: 'waiting', signup_method: 'web', created_at: '2026-12-03T15:00:00Z', checked_in_at: null },
      // Forming game at venue 101 (0 running tables yet)
      { id: 'w3', venue_id: 101, game_type: 'PLO', stakes: '2/5', player_name: 'Toni Kukoc', status: 'called', signup_method: 'kiosk', created_at: '2026-12-03T17:50:00Z' },
    ],
    commander_tournaments: [
      { id: 'tr1', venue_id: 101, broadcast_to_smarter: true, name: 'Nightly Freezeout', status: 'running', buyin_amount: 150 },
      { id: 'hidden', venue_id: 101, broadcast_to_smarter: false, name: 'Internal', status: 'running' },
    ],
    commander_high_hands: [
      { id: 'hh1', venue_id: 101, player_name: 'Steve Kerr', hand_description: 'Quad Aces', prize_amount: 500, created_at: '2026-12-03T17:00:00Z' },
    ],
    commander_venue_settings: [
      { venue_id: 101, room_open: true, venue_type: 'texas', show_player_names_on_display: true },
    ],
    venue_checkins: [
      { venue_id: '101', user_id: 'u1', created_at: '2026-12-03T17:00:00Z' },
      { venue_id: '101', user_id: 'u2', created_at: '2026-12-03T17:30:00Z' },
    ],
    club_live_games: [],
    club_game_seats: [],
    tables: [
      { id: 'ca-1', club_id: 'club-33', name: 'Arena 1/2', game_type: 'NLH', stakes: '1/2', max_players: 6, current_players: 4, status: 'running' },
    ],
  });

  const snaps = await fetchLiveSnapshotsForPages(supabase, pages, { nowMs });

  // Zero N+1: each table queried at most once across all 3 pages
  for (const tbl of ['commander_tables', 'commander_table_sessions', 'commander_waitlist', 'commander_tournaments', 'commander_venue_settings', 'venue_checkins', 'club_live_games', 'tables']) {
    const count = supabase.calls.filter((c) => c.table === tbl).length;
    assert.equal(count, 1, `expected single batched query for ${tbl}, got ${count}`);
  }

  const s101 = snaps.get('page-cmd-1');
  assert.equal(s101.tables_running, 1, 'tournament table excluded from cash floor');
  assert.equal(s101.total_seated, 2);
  assert.equal(s101.open_seats, 7);
  assert.equal(s101.total_waiting, 2, '1 active NLH 1/3 + 1 forming PLO 2/5 (expired web entry excluded)');
  assert.equal(s101.checkins_24h, 2);
  assert.equal(s101.active_tournaments_count, 1);
  assert.equal(s101.high_hands_count, 1);
  assert.equal(s101.room_open, true);

  // Forming game included in games_summary and waitlists
  const ploSummary = s101.games_summary.find((g) => g.game_type === 'PLO');
  assert.ok(ploSummary, 'forming PLO game appears in games_summary');
  assert.equal(ploSummary.forming, true);
  assert.equal(ploSummary.waitlist_count, 1);

  // Strict PII redaction: full last names, phone, and player_id NEVER appear
  const serialized = JSON.stringify(s101);
  assert.ok(serialized.includes('Dennis R.'), 'waitlist name redacted to First L.');
  assert.ok(serialized.includes('Toni K.'), 'forming waitlist name redacted to First L.');
  assert.ok(!serialized.includes('Rodman'), 'full last name must never leak');
  assert.ok(!serialized.includes('Kukoc'), 'full last name must never leak');
  assert.ok(!serialized.includes('555-0101'), 'player_phone must never leak');
  assert.ok(!serialized.includes('secret-uid-1'), 'player_id must never leak');

  // Club Arena bridged summary
  const sArena = snaps.get('page-arena-3');
  assert.equal(sArena.tables_running, 1);
  assert.equal(sArena.total_seated, 4);
  assert.equal(sArena.open_seats, 2);
  assert.equal(sArena.source, 'club_arena');
});

test('fetchLiveClubFloorDetail merges Commander + social games, attaches real non-zero waitlists, and redacts seated & dealer names', async () => {
  const nowMs = Date.parse('2026-12-03T18:00:00Z');
  const supabase = makeMockSupabase({
    club_live_games: [
      // Even with an existing social game row, Commander tables MUST still appear!
      { id: 'soc-1', page_id: 'pg-hybrid', game_name: 'Member Meetup', game_type: 'NLH', stakes: '1/2', max_seats: 9, status: 'open' },
    ],
    club_game_seats: [
      { id: 'ss-1', game_id: 'soc-1', seat_number: 1, player_id: 'u1', player_name: 'Alice', status: 'reserved' },
    ],
    profiles: [{ id: 'u1', avatar_url: null }],
    commander_tables: [
      { id: 'ct-1', venue_id: 500, table_number: 4, table_name: 'Table 4', max_seats: 9, status: 'in_use', mode: 'cash', game_type: 'NLH', stakes: '2/5' },
    ],
    commander_table_sessions: [
      { id: 'cs-1', venue_id: 500, table_number: 4, seat_number: 3, player_name: 'Doyle Brunson', status: 'active', started_at: '2026-12-03T17:00:00Z', time_allocated_minutes: 120, time_added_minutes: 0 },
    ],
    commander_dealer_rotations: [
      { table_number: 4, venue_id: 500, dealer_name: 'Johnny Chan', started_at: '2026-12-03T17:30:00Z', ended_at: null },
    ],
    commander_waitlist: [
      { id: 'cw-1', venue_id: 500, game_type: 'NLH', stakes: '2/5', player_name: 'Daniel Negreanu', status: 'waiting', signup_method: 'kiosk', created_at: '2026-12-03T17:45:00Z' },
      { id: 'cw-2', venue_id: 500, game_type: 'NLH', stakes: '2/5', player_name: 'Erik Seidel', status: 'waiting', signup_method: 'web', created_at: '2026-12-03T17:50:00Z' },
    ],
    commander_tournaments: [],
    commander_high_hands: [
      { id: 'chh-1', venue_id: 500, player_name: 'Stu Ungar', hand_description: 'Straight Flush', prize_amount: 1000, created_at: '2026-12-03T17:10:00Z' },
    ],
    commander_venue_settings: [{ venue_id: 500, room_open: true, venue_type: 'texas', show_player_names_on_display: true }],
    venue_checkins: [],
  });

  const detail = await fetchLiveClubFloorDetail(supabase, { id: 'pg-hybrid', linked_venue_id: 500 }, { nowMs });
  assert.equal(detail.games.length, 2, 'both Commander table and social game are merged');
  const cmdGame = detail.games.find((g) => g.source === 'commander');
  assert.ok(cmdGame, 'Commander table is not hidden by a club_live_games row');
  assert.equal(cmdGame.waitlist_count, 2, 'real non-zero waitlist count attached to running game');
  assert.equal(cmdGame.dealer_name, 'Johnny C.', 'dealer name redacted to First L.');
  assert.equal(cmdGame.seats[0].player_name, 'Doyle B.', 'seated player redacted to First L.');
  assert.equal(cmdGame.seats[0].player_id, null, 'Commander seat never exposes player_id');
  assert.equal(detail.high_hands[0].player_name, 'Stu U.', 'high hand player name redacted');

  const json = JSON.stringify(detail);
  for (const forbidden of ['Brunson', 'Chan', 'Negreanu', 'Seidel', 'Ungar']) {
    assert.ok(!json.includes(forbidden), `full last name ${forbidden} must never appear in public floor detail`);
  }
});

test('/api/social/pages/games POST action=take_seat auto-selects first open seat when seat_number is omitted', async () => {
  const fixtures = {
    club_live_games: [{ id: 'g1', page_id: 'pg1', max_seats: 9 }],
    social_page_followers: [{ page_id: 'pg1', user_id: 'user-1', status: 'approved' }],
    club_game_seats: [
      { id: 's1', game_id: 'g1', seat_number: 1, player_id: 'other-1', status: 'reserved' },
      { id: 's2', game_id: 'g1', seat_number: 2, player_id: 'other-2', status: 'reserved' },
    ],
  };
  const supabase = makeMockSupabase(fixtures);
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.invalid';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'fake-service-key';

  try {
    const { module } = loadSurface('pages/api/social/pages/games.js', {
      mocks: {
        'src/lib/supabaseServerClient.js': { createClient: () => supabase },
        'src/lib/auth-middleware.js': { requireAuth: async () => ({ id: 'user-1' }) },
        'src/lib/apiRateLimit.js': { applyRateLimit: () => true, LIMITS: { write: {} } },
        'src/lib/apiErrorHandler.js': { reportApiError: () => {} },
      },
    });
    const res = {
      statusCode: null,
      body: null,
      headers: {},
      setHeader(k, v) { this.headers[k] = v; },
      status(c) { this.statusCode = c; return this; },
      json(b) { this.body = b; return this; },
    };
    await module.default(
      {
        method: 'POST',
        body: { action: 'take_seat', game_id: 'g1', player_name: 'Test Player' },
        headers: {},
      },
      res
    );
    assert.equal(res.statusCode, 201);
    assert.equal(res.body.success, true);
    assert.equal(res.body.seat_number, 3, 'auto-selected seat 3 because seats 1 and 2 were occupied');
    assert.equal(supabase.inserted[0].row.seat_number, 3);
  } finally {
    if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
    if (prevKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevKey;
  }
});

test('anti-regression: PostCard links club posts to /hub/social-pages/, never hardcoding /hub/user/ for club posts', () => {
  const src = maskComments(read('pages/hub/social-media/index.js'));
  assert.match(src, /const clubSlugOrId = post\.clubPage\?\.slug \|\| post\.clubPage\?\.id \|\| post\.metadata\?\.source_page_id/);
  assert.match(src, /const authorHref = clubSlugOrId[\s\S]{0,120}\/hub\/social-pages\/\$\{clubSlugOrId\}/);
  assert.match(src, /<LiveClubsFeedStrip key=\{item\.key\} \/>/);
});

test('anti-regression: social-pages/[pageId].js never hides Commander waitlists with !g.source and never hardcodes seat_number: 1', () => {
  const src = maskComments(read('pages/hub/social-pages/[pageId].js'));
  assert.doesNotMatch(src, /!g\.source/, 'Commander waitlist buttons must never be hidden by !g.source');
  assert.doesNotMatch(src, /seat_number:\s*actionType === 'seat' \? 1/, 'take_seat must never hardcode seat_number: 1');
  assert.match(src, /<LiveClubFloorPanel/);
  assert.match(src, /<ClubWaitlistModal/);
  assert.match(src, /\/api\/poker\/checkins\/whos-here/);
});

test('anti-regression: games.js, live-clubs.js, public/venue/[id].js, and poker/pages.js follow live-data & privacy laws', () => {
  const gamesApi = maskComments(read('pages/api/social/pages/games.js'));
  assert.doesNotMatch(gamesApi, /waitlist_count:\s*0/, 'games.js must never hardcode waitlist_count: 0');
  assert.match(gamesApi, /Cache-Control.*private,\s*no-store/);
  assert.match(gamesApi, /fetchLiveClubFloorDetail/);

  const liveClubsApi = maskComments(read('pages/api/social/live-clubs.js'));
  assert.match(liveClubsApi, /Cache-Control.*private,\s*no-store/);
  assert.match(liveClubsApi, /redactPublicVenue/);

  const venueApi = maskComments(read('pages/api/public/venue/[id].js'));
  assert.doesNotMatch(venueApi, /\.from\(\s*['"`]commander_games['"`]\s*\)/, 'public venue API must not query retired commander_games');
  assert.match(venueApi, /Cache-Control.*private,\s*no-store/);
  assert.match(venueApi, /redactPublicVenue/);

  const pokerPagesApi = maskComments(read('pages/api/poker/pages.js'));
  assert.match(pokerPagesApi, /p\.is_social_page\s*\?\s*Math\.max/);
  assert.match(pokerPagesApi, /fetchLiveSnapshotsForPages/);
});

test('anti-regression: Commander player venue pages never call staff-only /api/commander/games/venue/ and subscribe to live floor tables', () => {
  for (const rel of ['pages/hub/commander/venues/[id].js', 'pages/hub/commander/venue/[id].js']) {
    const src = maskComments(read(rel));
    assert.doesNotMatch(src, /\/api\/commander\/games\/venue\//, `${rel} must not call staff-only /api/commander/games/venue/`);
    assert.match(src, /\/api\/public\/venue\//, `${rel} must fetch live floor from /api/public/venue/`);
    assert.match(src, /table:\s*'commander_tables'/, `${rel} must subscribe to commander_tables`);
    assert.match(src, /table:\s*'commander_table_sessions'/, `${rel} must subscribe to commander_table_sessions`);
    assert.match(src, /table:\s*'commander_waitlist'/, `${rel} must subscribe to commander_waitlist`);
  }
});

test('anti-regression: zero prohibited yellow, gold, amber, purple, violet, lavender, pink, or magenta hues in all new & upgraded live club UI components', () => {
  const files = [
    'src/components/social/ClubWaitlistModal.jsx',
    'src/components/social/LiveClubsFeedStrip.jsx',
    'src/components/social/LiveClubFloorPanel.jsx',
    'src/components/social/TrendingVenues.jsx',
    'src/components/social/ClubPagesView.jsx',
    'src/components/social/PublicGameBoard.jsx',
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

test('club schedule starts empty during SSR and never reuses another page or an invalid response', () => {
  const source = read('pages/hub/social-pages/[pageId].js');
  const helper = source.slice(source.indexOf('function currentClubSchedule('), source.indexOf('export default function SocialPageDetail'));
  const select = runInNewContext('(' + helper.trim() + ')');
  const currentClubSchedule = (...args) => structuredClone(select(...args));
  const empty = { tournaments: [], recentTournaments: [] };
  assert.deepEqual(currentClubSchedule(undefined, null), empty);
  assert.deepEqual(currentClubSchedule('a', null), empty);
  assert.deepEqual(currentClubSchedule('a', { pageId: 'a', data: {}, recent: true }), empty);
  const schedule = { pageId: 'a', data: [{ id: 'next' }], recent: [{ id: 'last' }] };
  assert.deepEqual(currentClubSchedule('b', schedule), empty);
  assert.deepEqual(currentClubSchedule('a', schedule), { tournaments: schedule.data, recentTournaments: schedule.recent });
  assert.match(read('pages/hub/social-pages/[pageId].js'), /currentClubSchedule\(schedulePage, schedule\)/);
});
