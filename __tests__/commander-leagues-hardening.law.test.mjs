/**
 * Permanent Forensic Hardening Law Tests for Club Commander Poker Leagues (World Hub)
 *
 * Locks every P0/P1/P2 finding from the 2026-12-15 forensic hardening pass:
 *   1. Zero cross-origin `https://commander.smarter.poker/api/` browser fetch/sendBeacon calls.
 *   2. `/hub/commander` uses same-origin `/api/commander/leagues/my` only (never `leagues/active`).
 *   3. `NotificationPrefsPanel` aligns with `reminders_enabled`, `cutline_alerts_enabled`,
 *      `dispute_updates_enabled`, and displays a Retry error state on non-OK GET.
 *   4. `TeamCaptainRosterRequestPanel` sends `team_name` and `add_player | substitute_player | remove_player`.
 *   5. `resolveLeagueVenueId` resolves legacy `venue_id: null, venues: [id]` arrays.
 *   6. `normalizeBubbleWatch` accepts both `{ biggest_climbers, bubble_watch, gap_to_cut, position_vs_cut }`
 *      and `{ top_climbers, bubble_players }`.
 *   7. `normalizeCareerLeaders` accepts both `{ leaderboard, career_points, championship_titles }`
 *      and `{ leaders, lifetime_points, titles }`.
 *   8. `isPubliclyVisibleLeague` and `mapMyLeagueRows` reject `scoring_system.practice === true`.
 *   9. `/api/og/league/[id]` redacts `row.player_name` and gates `scoring_system.practice === true`.
 *  10. `/api/og/league-wrapped/[id]` matches shortened names cleanly without leaking full last names.
 *  11. `formatDivisionLabel('open') === ''` and `StandingRow` checks `wildcard_seat || wildcard` before `division`.
 *  12. `#SMARTERDESIGN` 12px font-size floor in `LeagueTrophyCase.jsx` and `leagues/[id].js`, plus Retry buttons.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import * as commanderLeagueDisplay from '../src/lib/commanderLeagueDisplay.js';
import * as leagueTrophyModel from '../src/lib/profile/leagueTrophyModel.js';
import * as leagueOgSvgMod from '../src/lib/og/leagueOgSvg.js';
import * as leagueWrappedSvgMod from '../src/lib/og/leagueWrappedSvg.js';
import { loadSurface } from './social-poker-card-harness.mjs';

const {
  buildLeagueCalendarUrl,
  buildLeagueCsvDownloadUrl,
  buildVenueCareerLeaderboardUrl,
  shortenPublicName,
  resolveLeagueVenueId,
  normalizeBubbleWatch,
  normalizeCareerLeaders,
  formatDivisionLabel,
  mapMyLeagueRows,
} = commanderLeagueDisplay;
const { isPubliclyVisibleLeague } = leagueTrophyModel;

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const maskComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

function makeRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
    send(s) { this.body = s; return this; },
    end() { return this; },
  };
}

// ---------------------------------------------------------------------------
// 1. Zero cross-origin https://commander.smarter.poker/api/ in browser surfaces
// ---------------------------------------------------------------------------
test('LAW: zero cross-origin commander.smarter.poker/api calls in hub commander league pages or URL builders', () => {
  const browserFiles = [
    'pages/hub/commander/index.js',
    'pages/hub/commander/leagues/index.js',
    'pages/hub/commander/leagues/[id].js',
    'src/lib/commanderLeagueDisplay.js',
  ];

  for (const rel of browserFiles) {
    const src = maskComments(read(rel));
    assert.ok(
      !src.includes('https://commander.smarter.poker/api/'),
      `${rel} must never issue cross-origin https://commander.smarter.poker/api/ requests`
    );
  }

  assert.equal(buildLeagueCalendarUrl('abc'), '/api/commander/public/league-calendar?league_id=abc');
  assert.equal(buildLeagueCsvDownloadUrl('abc'), '/api/commander/public/league-standings?league_id=abc&format=csv');
  assert.equal(buildVenueCareerLeaderboardUrl('1996', 20), '/api/commander/public/league-career?venue_id=1996&limit=20');
});

// ---------------------------------------------------------------------------
// 2. /hub/commander uses /api/commander/leagues/my only (never leagues/active)
// ---------------------------------------------------------------------------
test('LAW: pages/hub/commander/index.js fetches /api/commander/leagues/my and never leagues/active', () => {
  const src = maskComments(read('pages/hub/commander/index.js'));
  assert.match(src, /useSWR\(mounted && signedInUserId \? '\/api\/commander\/leagues\/my' : null/);
  assert.ok(!src.includes('/api/commander/leagues/active'), 'must never fetch leagues/active for My Active Leagues');
});

// ---------------------------------------------------------------------------
// 3 & 4. NotificationPrefsPanel & TeamCaptainRosterRequestPanel contracts
// ---------------------------------------------------------------------------
test('LAW: NotificationPrefsPanel and TeamCaptainRosterRequestPanel match Commander API contracts', () => {
  const src = maskComments(read('pages/hub/commander/leagues/[id].js'));

  // NotificationPrefsPanel contract + error retry
  assert.match(src, /\/api\/commander\/leagues\/notification-prefs/);
  assert.match(src, /reminders_enabled/);
  assert.match(src, /cutline_alerts_enabled/);
  assert.match(src, /dispute_updates_enabled/);
  assert.match(src, /data-testid="notification-prefs-retry"/);

  // TeamCaptainRosterRequestPanel contract
  assert.match(src, /\/api\/commander\/leagues\/roster-request/);
  assert.match(src, /team_name:\s*team/);
  assert.match(src, /value="add_player"/);
  assert.match(src, /value="substitute_player"/);
  assert.match(src, /value="remove_player"/);
  assert.match(src, /id="roster-team-name"/);
  assert.match(src, /disabled=\{sending \|\| !teamName\.trim\(\) \|\| !targetPlayer\.trim\(\)\}/);
});

// ---------------------------------------------------------------------------
// 5. Legacy venue_id = null resolution & venue option labeling
// ---------------------------------------------------------------------------
test('LAW: resolveLeagueVenueId handles venue_id=null with legacy venues[] array and index.js labels by venue_name', () => {
  assert.equal(resolveLeagueVenueId({ venue_id: null, venues: [1996] }), '1996');
  assert.equal(resolveLeagueVenueId({ venue_id: 42, venues: [1996] }), '42');
  assert.equal(resolveLeagueVenueId({ venue_id: null }, { venue_id: 88 }), '88');
  assert.equal(resolveLeagueVenueId({ venue_id: null, venues: [0, -1, '2044'] }), '2044');
  assert.equal(resolveLeagueVenueId({ venue_id: null, venues: [] }), '');

  const indexSrc = maskComments(read('pages/hub/commander/leagues/index.js'));
  const detailSrc = maskComments(read('pages/hub/commander/leagues/[id].js'));
  assert.match(indexSrc, /resolveLeagueVenueId\(l\)/);
  assert.match(indexSrc, /safeText\(l\?\.venue_name,\s*''\)\.trim\(\) \|\| `Venue #\$\{vid\}`/);
  assert.match(detailSrc, /resolveLeagueVenueId\(league,\s*summary\)/);
});

// ---------------------------------------------------------------------------
// 6. normalizeBubbleWatch alias resilience
// ---------------------------------------------------------------------------
test('LAW: normalizeBubbleWatch handles both Commander schema shapes', () => {
  const v2 = normalizeBubbleWatch({
    biggest_climbers: [
      { player_name: 'Sam P.', rank: 5, rank_delta: 4, points: 720 },
    ],
    bubble_watch: [
      { player_name: 'Alex B.', rank: 18, points: 515, gap_to_cut: 15, position_vs_cut: 'above' },
      { player_name: 'Morgan S.', rank: 19, points: 488, gap_to_cut: 12, position_vs_cut: 'below' },
    ],
  });
  assert.equal(v2.top_climbers.length, 1);
  assert.equal(v2.top_climbers[0].player_name, 'Sam P.');
  assert.equal(v2.bubble_players.length, 2);
  assert.equal(v2.bubble_players[0].points_from_cut, -15);
  assert.equal(v2.bubble_players[0].position_vs_cut, 'above');
  assert.equal(v2.bubble_players[1].points_from_cut, 12);
  assert.equal(v2.bubble_players[1].position_vs_cut, 'below');

  const v1 = normalizeBubbleWatch({
    top_climbers: [{ player_name: 'Chris L.', rank: 3, delta: 2, points: 900 }],
    bubble_players: [{ player_name: 'Jordan R.', rank: 17, points: 500, points_from_cut: 0 }],
  });
  assert.equal(v1.top_climbers[0].rank_delta, 2);
  assert.equal(v1.bubble_players[0].points_from_cut, 0);
});

// ---------------------------------------------------------------------------
// 7. normalizeCareerLeaders alias resilience
// ---------------------------------------------------------------------------
test('LAW: normalizeCareerLeaders accepts both leaderboard/career_points/championship_titles and leaders/lifetime_points/titles', () => {
  const fromAlias = normalizeCareerLeaders({
    seasons_counted: 5,
    leaderboard: [
      {
        rank: 1,
        player_name: 'Elena V.',
        championship_titles: 3,
        career_points: 5400,
        wins: 12,
        final_tables: 27,
      },
    ],
  });
  assert.equal(fromAlias.seasons_counted, 5);
  assert.equal(fromAlias.leaders.length, 1);
  assert.deepEqual(fromAlias.leaders[0], {
    rank: 1,
    player_name: 'Elena V.',
    titles: 3,
    lifetime_points: 5400,
    career_wins: 12,
    career_final_tables: 27,
    best_season_points: 0,
  });

  const fromCanonical = normalizeCareerLeaders({
    seasons_counted: 4,
    leaders: [
      {
        rank: 1,
        player_name: 'Marcus B.',
        titles: 2,
        lifetime_points: 4100,
        career_wins: 8,
        career_final_tables: 19,
        best_season_points: 1250,
      },
    ],
  });
  assert.equal(fromCanonical.leaders[0].titles, 2);
  assert.equal(fromCanonical.leaders[0].lifetime_points, 4100);
});

// ---------------------------------------------------------------------------
// 8. Practice-league gate in leagueTrophyModel & mapMyLeagueRows
// ---------------------------------------------------------------------------
test('LAW: isPubliclyVisibleLeague and mapMyLeagueRows exclude scoring_system.practice === true', () => {
  assert.equal(isPubliclyVisibleLeague({ status: 'active', scoring_system: { practice: true } }), false);
  assert.equal(isPubliclyVisibleLeague({ status: 'active', scoring_system: JSON.stringify({ practice: true }) }), false);
  assert.equal(isPubliclyVisibleLeague({ status: 'active', is_practice: true }), false);
  assert.equal(isPubliclyVisibleLeague({ status: 'active', scoring_system: { practice: false } }), true);

  const mapped = mapMyLeagueRows([
    { league_id: 'l-practice', status: 'active', scoring_system: { practice: true }, points: 200 },
    { league_id: 'l-real', status: 'active', scoring_system: { practice: false }, points: 300 },
  ]);
  assert.equal(mapped.length, 1);
  assert.equal(mapped[0].id, 'l-real');
});

// ---------------------------------------------------------------------------
// 9. /api/og/league/[id].js PII redaction & practice-league gate
// ---------------------------------------------------------------------------
test('LAW: /api/og/league/[id] redacts full last names on Supabase standings and hides practice leagues', async () => {
  const prevKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-key';

  const publicUuid = 'aaaaaaaa-1111-4222-8333-bbbbbbbbbbbb';
  const practiceUuid = 'cccccccc-1111-4222-8333-dddddddddddd';

  const makeMockSupabase = (leagueRow) => ({
    from(table) {
      return {
        select() { return this; },
        eq() { return this; },
        in() { return Promise.resolve({ data: [], error: null }); },
        order() { return this; },
        limit() {
          if (table === 'commander_league_standings') {
            return Promise.resolve({
              data: [{ rank: 1, player_name: 'Jonathan Henderson', points: 1450 }],
              error: null,
            });
          }
          return Promise.resolve({ data: [], error: null });
        },
        maybeSingle() {
          return Promise.resolve({ data: table === 'commander_leagues' ? leagueRow : null, error: null });
        },
      };
    },
  });

  try {
    // Public league: full last name must be redacted to "Jonathan H."
    const { module: pubMod } = loadSurface('pages/api/og/league/[id].js', {
      mocks: {
        'src/lib/apiRateLimit.js': { applyRateLimit: () => true, LIMITS: { read: {} } },
        'src/lib/supabaseServerClient.js': {
          createClient: () => makeMockSupabase({
            id: publicUuid,
            name: 'Dallas Weekly League',
            status: 'active',
            scoring_system: { formula_type: 'placement_table' },
          }),
        },
        'src/lib/apiErrorHandler.js': { reportApiError: () => {} },
        'src/lib/commanderLeagueDisplay.js': commanderLeagueDisplay,
        'src/lib/profile/leagueTrophyModel.js': leagueTrophyModel,
        'src/lib/og/leagueOgSvg.js': leagueOgSvgMod,
      },
    });
    const pubRes = makeRes();
    await pubMod.default({ method: 'GET', query: { id: publicUuid, format: 'svg' } }, pubRes);
    assert.equal(pubRes.statusCode, 200);
    assert.match(pubRes.body, /Jonathan H\./);
    assert.ok(!pubRes.body.includes('Henderson'), 'full last name must never leak into public OG card');

    // Practice league via scoring_system.practice === true: must render generic fallback, never league name or standings
    const { module: pracMod } = loadSurface('pages/api/og/league/[id].js', {
      mocks: {
        'src/lib/apiRateLimit.js': { applyRateLimit: () => true, LIMITS: { read: {} } },
        'src/lib/supabaseServerClient.js': {
          createClient: () => makeMockSupabase({
            id: practiceUuid,
            name: 'Secret Internal Practice League',
            status: 'active',
            scoring_system: { formula_type: 'placement_table', practice: true },
          }),
        },
        'src/lib/apiErrorHandler.js': { reportApiError: () => {} },
        'src/lib/commanderLeagueDisplay.js': commanderLeagueDisplay,
        'src/lib/profile/leagueTrophyModel.js': leagueTrophyModel,
        'src/lib/og/leagueOgSvg.js': leagueOgSvgMod,
      },
    });
    const pracRes = makeRes();
    await pracMod.default({ method: 'GET', query: { id: practiceUuid, format: 'svg' } }, pracRes);
    assert.equal(pracRes.statusCode, 200);
    assert.ok(!pracRes.body.includes('Secret Internal Practice League'), 'practice league must not render');
    assert.ok(!pracRes.body.includes('Jonathan'), 'practice league standings must not leak');
  } finally {
    if (prevKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevKey;
  }
});

// ---------------------------------------------------------------------------
// 10. /api/og/league-wrapped/[id].js shortened matching & full-name redaction
// ---------------------------------------------------------------------------
test('LAW: shortenPublicName & /api/og/league-wrapped/[id] match both shortened and legacy full names without leaking last names', async () => {
  assert.equal(shortenPublicName('John Doe'), 'John D.');
  assert.equal(shortenPublicName('John D.'), 'John D.');
  assert.equal(shortenPublicName('SharpGrinder'), 'SharpGrinder');
  assert.equal(shortenPublicName(''), '');

  const leagueUuid = '11111111-2222-4333-8444-555555555555';
  const mockFetch = async () => ({
    ok: true,
    json: async () => ({
      success: true,
      data: {
        league: { id: leagueUuid, name: 'Austin Masters', status: 'active' },
        summary: { total_players: 40 },
        standings: [
          { rank: 2, player_name: 'John D.', points: 1320, events_played: 8, wins: 2 },
        ],
      },
    }),
  });

  const { module } = loadSurface('pages/api/og/league-wrapped/[id].js', {
    globals: { fetch: mockFetch },
    mocks: {
      'src/lib/apiRateLimit.js': { applyRateLimit: () => true, LIMITS: { read: {} } },
      'src/lib/apiErrorHandler.js': { reportApiError: () => {} },
      'src/lib/commanderLeagueDisplay.js': commanderLeagueDisplay,
      'src/lib/og/leagueWrappedSvg.js': leagueWrappedSvgMod,
    },
  });

  // Shortened query matches shortened standing
  const shortRes = makeRes();
  await module.default({ method: 'GET', query: { id: leagueUuid, player: 'John D.', format: 'svg' } }, shortRes);
  assert.match(shortRes.body, /John D\./);
  assert.match(shortRes.body, /1,320 Pts/);

  // Legacy full-name query also matches and never renders the full last name
  const legacyRes = makeRes();
  await module.default({ method: 'GET', query: { id: leagueUuid, player: 'John Doe', format: 'svg' } }, legacyRes);
  assert.match(legacyRes.body, /John D\./);
  assert.match(legacyRes.body, /1,320 Pts/);
  assert.ok(!legacyRes.body.includes('John Doe'), 'full last name must never appear in Season Wrapped SVG');

  // Detail page shortens playerNameForCard before putting it in ?player=
  const detailSrc = maskComments(read('pages/hub/commander/leagues/[id].js'));
  assert.match(detailSrc, /const playerNameForCard = shortenPublicName\(/);
});

// ---------------------------------------------------------------------------
// 11. Bogus "Open" division badge suppressed & wildcard_seat precedence
// ---------------------------------------------------------------------------
test('LAW: formatDivisionLabel suppresses "open" and StandingRow prioritizes wildcard_seat || wildcard', () => {
  assert.equal(formatDivisionLabel('open', 'en'), '');
  assert.equal(formatDivisionLabel('Open', 'es'), '');
  assert.equal(formatDivisionLabel('', 'en'), '');
  assert.equal(formatDivisionLabel('wildcard', 'en'), 'Wildcard');
  assert.equal(formatDivisionLabel('championship', 'en'), 'Championship');

  const detailSrc = maskComments(read('pages/hub/commander/leagues/[id].js'));
  assert.match(detailSrc, /formatDivisionLabel\(\(entry\.wildcard_seat \|\| entry\.wildcard\) \? 'wildcard' : entry\.division, lang\)/);
});

// ---------------------------------------------------------------------------
// 12. #SMARTERDESIGN 12px font floor & Retry buttons on career leader errors
// ---------------------------------------------------------------------------
test('LAW: 12px font floor in LeagueTrophyCase.jsx and RankHistoryChart, plus Retry buttons on career leader errors', () => {
  const trophySrc = maskComments(read('src/components/profile/LeagueTrophyCase.jsx'));
  const detailSrc = maskComments(read('pages/hub/commander/leagues/[id].js'));
  const indexSrc = maskComments(read('pages/hub/commander/leagues/index.js'));

  assert.ok(!trophySrc.includes("fontSize: '11px'"), 'LeagueTrophyCase.jsx must contain zero 11px font sizes');
  assert.ok(!detailSrc.includes('fontSize="9"'), 'pages/hub/commander/leagues/[id].js must contain zero fontSize="9"');
  assert.match(detailSrc, /data-testid="all-time-career-leaders-retry"/);
  assert.match(indexSrc, /data-testid="all-time-venue-leaders-retry"/);
});
