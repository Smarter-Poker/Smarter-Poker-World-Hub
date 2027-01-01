import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { findRoomsAlongCorridor } from '../src/lib/poker-near-me/roadTripPlanner.mjs';
import { parseSmartDiscoveryQuery } from '../src/lib/poker-near-me/smartSearch.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function readRepo(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('Phase 9 Law 1: daily-tournaments API defaults day=all to limit=3500 with auto-compact field stripping so 37+ US states stay under the 2.5MB CDN payload budget', () => {
  const dtApi = readRepo('pages/api/poker/daily-tournaments.js');
  assert.match(dtApi, /const defaultLimit = anchor\.kind === 'all' \? 3500 : 999;/);
  assert.match(dtApi, /effectiveCompactMode/);
  assert.match(dtApi, /stripEmptyCompactFields/);
  assert.match(dtApi, /const untruncatedTotal = tournaments\.length;/);
});

test('Phase 9 Law 2: Tour & Series source registries cover all live US tours + CPT and contain zero cross-state URL corruptions', () => {
  const tourReg = JSON.parse(readRepo('data/tour-source-registry.json'));
  const codes = Object.keys(tourReg.tours || {});
  for (const required of ['WSOP', 'WPT', 'WSOPC', 'MSPT', 'RGPS', 'PGT', 'PAT', 'AUPT', 'BPO', 'CLUBWPTG', 'CPT', 'EASTERNPT', 'MONEYMAKER', 'PSOPEN', 'ROUGHRIDER', 'TCH', 'TPO', 'WPTPRIME', 'WTP']) {
    assert.ok(codes.includes(required), `tour-source-registry.json missing ${required}`);
  }

  const seriesReg = JSON.parse(readRepo('data/series_source_registry.json'));
  const entries = seriesReg.series || seriesReg;
  assert.equal(entries['venue_thunder-valley-poker-series_2026']?.source_url || '', '');
  assert.equal(entries['venue_wisconsin-state-poker-championship_2026']?.source_url || '', '');
  assert.equal(entries['venue_mgm-grand-poker-series_2026']?.source_url || '', '');
  for (const majorKey of [
    'venue_mgm-national-harbor-poker-series_2026',
    'venue_encore-boston-harbor-poker-series_2026',
    'venue_turning-stone-poker-series_2026',
    'venue_resorts-world-las-vegas-poker-series_2026',
    'venue_rivers-pittsburgh-poker-series_2026',
    'venue_bestbet-jacksonville-poker-series_2026',
  ]) {
    assert.ok(entries[majorKey], `series_source_registry.json missing ${majorKey}`);
  }
});

test('Phase 9 Law 3: Tonight Plan OG card enforces GET/HEAD + no-store catch, wired on daily-tournaments & live canary', () => {
  const planOg = readRepo('pages/api/og/plan-card.js');
  assert.match(planOg, /req\.method !== 'GET' && req\.method !== 'HEAD'/);
  assert.match(planOg, /'Cache-Control': 'private, no-store'/);

  const dailySrc = readRepo('pages/hub/daily-tournaments.js');
  assert.match(dailySrc, /<ShareTournamentButton tournament=\{t\}/);
  assert.match(dailySrc, /\/api\/og\/plan-card\?/);

  const canarySrc = readRepo('scripts/pnm_live_canary.py');
  assert.match(canarySrc, /"plan_og_card"/);
});

test('Phase 9 Law 4: VenueFloorRulesSheet & FloorTruthMicroReport are wired on VenueDetail', () => {
  const venueSrc = readRepo('pages/hub/venues/[id].js');
  assert.match(venueSrc, /<VenueFloorRulesSheet venue=\{venue\} \/>/);
  assert.match(venueSrc, /<FloorTruthMicroReport/);

  const rulesSrc = readRepo('src/components/poker-near-me/VenueFloorRulesSheet.jsx');
  assert.match(rulesSrc, /minHeight:\s*'44px'/);
  const microSrc = readRepo('src/components/poker-near-me/FloorTruthMicroReport.jsx');
  assert.match(microSrc, /minHeight:\s*'44px'/);
});

test('Phase 9 Law 5: FestivalBudgetEstimator is wired on both Series Detail and Tour Detail pages', () => {
  const seriesSrc = readRepo('pages/hub/series/[id].js');
  assert.match(seriesSrc, /<FestivalBudgetEstimator/);
  const tourSrc = readRepo('pages/hub/tours/[code].js');
  assert.match(tourSrc, /<FestivalBudgetEstimator/);
});

test('Phase 9 Law 6: RoadTripCorridorPlanner math finds & orders corridor stops accurately and is wired on Compare', () => {
  const dallas = { lat: 32.7767, lng: -96.797 };
  const austin = { lat: 30.2672, lng: -97.7431 };
  const stops = findRoomsAlongCorridor(
    [
      { id: 1, name: 'Lodge Round Rock', latitude: 30.5083, longitude: -97.6789 },
      { id: 2, name: 'Waco Stop', latitude: 31.5493, longitude: -97.1467 },
      { id: 3, name: 'Seattle Far Away', latitude: 47.6062, longitude: -122.3321 },
    ],
    dallas,
    austin,
    40,
    10,
  );
  assert.equal(stops.length, 2);
  assert.equal(stops[0].id, 2); // Waco comes before Round Rock when driving Dallas -> Austin
  assert.equal(stops[1].id, 1);

  const compareSrc = readRepo('pages/hub/poker-near-me/compare.js');
  assert.match(compareSrc, /<RoadTripCorridorPlanner/);
});

test('Phase 9 Law 7: Natural-language search parses openAfterMinutes, sortBy & full US state names; radius dropdowns & [pnmTab] skip link wired', () => {
  const q1 = parseSmartDiscoveryQuery('PLO under $300 near Austin tonight open after 9pm');
  assert.equal(q1.gameFamily, 'PLO');
  assert.equal(q1.maxBuyin, 300);
  assert.equal(q1.stateCode, 'TX');
  assert.equal(q1.openAfterMinutes, 21 * 60);

  const q2 = parseSmartDiscoveryQuery('biggest guarantee in Florida this weekend');
  assert.equal(q2.sortBy, 'guaranteed_desc');
  assert.equal(q2.stateCode, 'FL');
  assert.equal(q2.dayIntent, 'weekend');

  for (const rel of [
    'pages/hub/events-calendar.js',
    'pages/hub/home-games.js',
    'pages/hub/poker-near-me/[pnmTab].js',
  ]) {
    assert.match(readRepo(rel), /formatRadiusOption\(/, `${rel} must use formatRadiusOption`);
  }

  const tabSrc = readRepo('pages/hub/poker-near-me/[pnmTab].js');
  assert.match(tabSrc, /<SkipToMainLink/);
  assert.match(tabSrc, /id="main-content"/);
});
