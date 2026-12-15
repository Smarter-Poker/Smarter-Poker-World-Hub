/**
 * Club Commander Poker Leagues Phase 7:
 * All-Time Career Leaderboard, Unified My Active Leagues Card on /hub/commander,
 * Public CSV Download & Bubble Watch Contract Tests.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildLeagueCsvDownloadUrl,
  buildVenueCareerLeaderboardUrl,
  normalizeCareerLeaders,
  normalizeBubbleWatch,
  translateLeagueUi,
} from '../src/lib/commanderLeagueDisplay.js';
import { prohibitedHue } from './hub-commander-smarterdesign.law.test.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const maskComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

function assertNoProhibitedPaletteHues(sourceText, label) {
  const offenders = [];
  for (const m of sourceText.matchAll(/#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})(?![0-9a-fA-F\w])/g)) {
    const why = prohibitedHue(m[0]);
    if (why) offenders.push(`${label}: ${m[0]} (${why})`);
  }
  for (const m of sourceText.matchAll(/\b(?:text|bg|border|from|via|to|ring|fill|stroke)-(?:yellow|amber|purple|violet|fuchsia|pink|emerald)-\d{2,3}\b/g)) {
    offenders.push(`${label}: ${m[0]}`);
  }
  assert.deepEqual(offenders, [], `${label} must contain zero prohibited hues`);
}

// ---------------------------------------------------------------------------
// 1. Pure Helpers: buildLeagueCsvDownloadUrl & buildVenueCareerLeaderboardUrl
// ---------------------------------------------------------------------------
test('buildLeagueCsvDownloadUrl and buildVenueCareerLeaderboardUrl build encoded Commander URLs safely', () => {
  assert.equal(
    buildLeagueCsvDownloadUrl('11111111-2222-4333-8444-555555555555'),
    'https://commander.smarter.poker/api/commander/public/league-standings?league_id=11111111-2222-4333-8444-555555555555&format=csv'
  );
  assert.equal(
    buildLeagueCsvDownloadUrl('league with spaces & /chars'),
    'https://commander.smarter.poker/api/commander/public/league-standings?league_id=league%20with%20spaces%20%26%20%2Fchars&format=csv'
  );
  assert.equal(buildLeagueCsvDownloadUrl(''), '');
  assert.equal(buildLeagueCsvDownloadUrl(null), '');

  assert.equal(
    buildVenueCareerLeaderboardUrl('venue-42'),
    'https://commander.smarter.poker/api/commander/public/league-career?venue_id=venue-42&limit=25'
  );
  assert.equal(
    buildVenueCareerLeaderboardUrl('venue-42', 20),
    'https://commander.smarter.poker/api/commander/public/league-career?venue_id=venue-42&limit=20'
  );
  assert.equal(
    buildVenueCareerLeaderboardUrl('venue-42', 15),
    'https://commander.smarter.poker/api/commander/public/league-career?venue_id=venue-42&limit=15'
  );
  assert.equal(
    buildVenueCareerLeaderboardUrl('venue-42', 999),
    'https://commander.smarter.poker/api/commander/public/league-career?venue_id=venue-42&limit=100'
  );
  assert.equal(buildVenueCareerLeaderboardUrl('  '), '');
  assert.equal(buildVenueCareerLeaderboardUrl(undefined), '');
});

// ---------------------------------------------------------------------------
// 2. Pure Helpers: normalizeCareerLeaders
// ---------------------------------------------------------------------------
test('normalizeCareerLeaders normalizes valid, wrapped, partial, and empty payloads safely', () => {
  assert.deepEqual(normalizeCareerLeaders(null), { seasons_counted: 0, leaders: [] });
  assert.deepEqual(normalizeCareerLeaders({}), { seasons_counted: 0, leaders: [] });

  const normalized = normalizeCareerLeaders({
    seasons_counted: 6,
    leaders: [
      {
        rank: 1,
        player_name: 'Elena Vargas',
        titles: 2,
        lifetime_points: 4820.6,
        career_wins: 11,
        career_final_tables: 24,
        best_season_points: 1120,
      },
      {
        player_name: 'Marcus Bell',
        titles: '1',
        points: 3910,
        wins: 7,
        final_tables: 18,
      },
      { player_name: '   ' },
      null,
    ],
  });

  assert.equal(normalized.seasons_counted, 6);
  assert.equal(normalized.leaders.length, 2);
  assert.deepEqual(normalized.leaders[0], {
    rank: 1,
    player_name: 'Elena Vargas',
    titles: 2,
    lifetime_points: 4821,
    career_wins: 11,
    career_final_tables: 24,
    best_season_points: 1120,
  });
  assert.deepEqual(normalized.leaders[1], {
    rank: 2,
    player_name: 'Marcus Bell',
    titles: 1,
    lifetime_points: 3910,
    career_wins: 7,
    career_final_tables: 18,
    best_season_points: 0,
  });

  const wrapped = normalizeCareerLeaders({
    data: {
      seasons_counted: 3,
      leaders: [{ rank: 1, player_name: 'Dana Cole', titles: 1, lifetime_points: 1400, career_wins: 4 }],
    },
  });
  assert.equal(wrapped.seasons_counted, 3);
  assert.equal(wrapped.leaders[0].player_name, 'Dana Cole');
});

// ---------------------------------------------------------------------------
// 3. Pure Helpers: normalizeBubbleWatch
// ---------------------------------------------------------------------------
test('normalizeBubbleWatch normalizes leader, top_climbers, newly_clinched, and bubble_players safely', () => {
  assert.deepEqual(normalizeBubbleWatch(null), {
    leader: null,
    top_climbers: [],
    newly_clinched: [],
    bubble_players: [],
  });

  const bw = normalizeBubbleWatch({
    leader: { player_name: 'Jordan Reid', rank: 1, points: 1450, events_played: 9, wins: 3 },
    top_climbers: [
      { player_name: 'Sam Patel', rank: 6, rank_delta: 5, points: 780 },
      { name: 'Chris Lane', delta: 3, points: 640 },
      { player_name: '' },
    ],
    newly_clinched: [
      'Jordan Reid',
      { player_name: 'Taylor Kim', rank: 2, points: 1320 },
    ],
    bubble_players: [
      { player_name: 'Alex Brooks', rank: 18, points: 510, points_from_cut: 0, qualified: true },
      { player_name: 'Morgan Shaw', rank: 19, points: 495, points_from_cut: 15, qualified: false },
    ],
  });

  assert.deepEqual(bw.leader, {
    player_name: 'Jordan Reid',
    rank: 1,
    points: 1450,
    events_played: 9,
    wins: 3,
  });
  assert.equal(bw.top_climbers.length, 2);
  assert.equal(bw.top_climbers[0].rank_delta, 5);
  assert.equal(bw.top_climbers[1].rank_delta, 3);
  assert.equal(bw.newly_clinched.length, 2);
  assert.equal(bw.newly_clinched[0].player_name, 'Jordan Reid');
  assert.equal(bw.bubble_players.length, 2);
  assert.equal(bw.bubble_players[1].points_from_cut, 15);

  assert.equal(translateLeagueUi('Download Standings CSV', 'es'), 'Descargar Clasificacion CSV');
  assert.equal(translateLeagueUi('All-Time Career Leaders', 'es'), 'Lideres Historicos De Carrera');
});

// ---------------------------------------------------------------------------
// 4. World Hub [id].js, leagues/index.js & commander/index.js Phase 7 Wiring
// ---------------------------------------------------------------------------
test('pages/hub/commander/leagues/[id].js wires CSV download, Bubble Watch strip, and All-Time Career Leaders', () => {
  const detailSrc = read('pages/hub/commander/leagues/[id].js');

  assert.match(detailSrc, /buildLeagueCsvDownloadUrl\(/);
  assert.match(detailSrc, /data-testid="download-standings-csv-btn"/);
  assert.match(detailSrc, /Download Standings CSV/);
  assert.match(detailSrc, /normalizeBubbleWatch\(/);
  assert.match(detailSrc, /data-testid="bubble-watch-strip"/);
  assert.match(detailSrc, /Biggest Movers & Bubble Watch/);
  assert.match(detailSrc, /buildVenueCareerLeaderboardUrl\(venueId,\s*20\)/);
  assert.match(detailSrc, /data-testid="all-time-career-leaders"/);
  assert.match(detailSrc, /All-Time Career Leaders/);
  assert.match(detailSrc, /useSWR\(mounted && open && venueId \? buildVenueCareerLeaderboardUrl\(venueId, 20\) : null/);
});

test('pages/hub/commander/leagues/index.js wires All-Time Venue Leaders with hydration-gated SWR', () => {
  const indexSrc = read('pages/hub/commander/leagues/index.js');

  assert.match(indexSrc, /buildVenueCareerLeaderboardUrl\(activeVenueId,\s*15\)/);
  assert.match(indexSrc, /normalizeCareerLeaders\(/);
  assert.match(indexSrc, /data-testid="all-time-venue-leaders"/);
  assert.match(indexSrc, /data-testid="all-time-venue-leaders-toggle"/);
  assert.match(indexSrc, /All-Time Venue Leaders/);
  assert.match(indexSrc, /useSWR\(mounted && open && activeVenueId \? buildVenueCareerLeaderboardUrl\(activeVenueId, 15\) : null/);
});

test('pages/hub/commander/index.js wires hydration-gated My Active Leagues summary card', () => {
  const homeSrc = read('pages/hub/commander/index.js');

  assert.match(homeSrc, /useSWR\(mounted && signedInUserId \? 'https:\/\/commander\.smarter\.poker\/api\/commander\/leagues\/active' : null/);
  assert.match(homeSrc, /data-testid="hub-home-my-active-leagues"/);
  assert.match(homeSrc, /My Active Leagues/);
  assert.match(homeSrc, /View My Season/);
  assert.match(homeSrc, /\/hub\/commander\/leagues\/\$\{league\.id\}/);
  assert.match(homeSrc, /mapMyLeagueRows\(/);
  assert.match(homeSrc, /formatMyLeagueRank\(/);
});

// ---------------------------------------------------------------------------
// 5. World Hub Laws: #SMARTERDESIGN Palette, Zero Em-Dashes, No Text < 12px
// ---------------------------------------------------------------------------
test('Phase 7 touched files comply with #SMARTERDESIGN palette, zero em-dashes, and 12px minimum text floor', () => {
  const files = [
    'src/lib/commanderLeagueDisplay.js',
    'pages/hub/commander/leagues/[id].js',
    'pages/hub/commander/leagues/index.js',
    'pages/hub/commander/index.js',
  ];

  for (const rel of files) {
    const src = read(rel);
    const masked = maskComments(src);
    assert.ok(!src.includes('\u2014'), `${rel} must contain zero em-dashes`);
    assertNoProhibitedPaletteHues(masked, rel);

    const sub12Matches = [...masked.matchAll(/\btext-\[(?:[1-9]|1[01])px\]/g)].map((m) => m[0]);
    assert.deepEqual(sub12Matches, [], `${rel} must contain zero text smaller than 12px`);
  }
});
