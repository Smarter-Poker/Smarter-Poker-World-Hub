import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  rankTopPicksTonight,
  exportPnmSetup,
  importPnmSetup,
  normalizePersonalPrefs,
} from '../src/lib/poker-near-me/personalRanker.mjs';
import {
  detectHolidayScheduleWarning,
  detectActiveSeriesConflict,
  computeLateRegCountdown,
} from '../src/lib/poker-near-me/scheduleIntelligence.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 6 Law 1: Live Mi/Km useDistanceUnit hook is wired across VenueCard, LiveGamesFeed, and VenueCompare', () => {
  const hook = read('src/hooks/useDistanceUnit.js');
  assert.match(hook, /PNM_DISTANCE_UNIT_EVENT/);
  assert.match(hook, /PNM_DISTANCE_UNIT_STORAGE_KEY/);
  for (const rel of [
    'src/components/poker-near-me/VenueCard.js',
    'src/components/poker-near-me/LiveGamesFeed.jsx',
    'src/components/poker-near-me/VenueCompare.jsx',
  ]) {
    const src = read(rel);
    assert.match(src, /useDistanceUnit/, `${rel} must subscribe to useDistanceUnit`);
    assert.match(src, /formatDistance\(/, `${rel} must format distances with formatDistance()`);
  }
});

test('Phase 6 Law 2: Global / search shortcut, Call Waitlist & outbound attribution are wired', () => {
  for (const rel of ['pages/hub/poker-near-me/lobby.js', 'pages/hub/poker-near-me/[pnmTab].js']) {
    const src = read(rel);
    assert.match(src, /e\.key !== '\/'/, `${rel} must wire global / search shortcut`);
    assert.match(src, /setShowGlobalSearch\(true\)/, `${rel} / shortcut must open GlobalSearchOverlay`);
  }

  const bar = read('src/components/poker-near-me/VenueMobileActionBar.jsx');
  assert.match(bar, /data-testid="call-waitlist-btn"/);
  assert.match(bar, /trackPnmAttribution\('directions_click'/);
  assert.match(bar, /trackPnmAttribution\('bankroll_prefill'/);

  const attr = read('src/lib/poker-near-me/attribution.js');
  assert.match(attr, /navigator\.sendBeacon/);
  assert.match(attr, /\/api\/poker\/search-telemetry/);
});

test('Phase 6 Law 3: Android-safe CalendarSubscribeMenu & Compare OG PNG card are wired', () => {
  const menu = read('src/components/poker-near-me/CalendarSubscribeMenu.jsx');
  assert.match(menu, /calendar\.google\.com\/calendar\/render\?cid=/, 'CalendarSubscribeMenu must include Google Calendar Android/Web link');
  assert.match(menu, /Apple Calendar/);
  assert.match(menu, /Download \.ICS File/);

  const compareOg = read('pages/api/og/compare-card.js');
  assert.match(compareOg, /ImageResponse/);
  assert.match(compareOg, /runtime:\s*'edge'/);

  const comparePage = read('pages/hub/poker-near-me/compare.js');
  assert.match(comparePage, /\/api\/og\/compare-card\?/);
  assert.match(comparePage, /CalendarSubscribeMenu/);

  const venuePage = read('pages/hub/venues/[id].js');
  assert.match(venuePage, /CalendarSubscribeMenu/);
  assert.match(venuePage, /VenueProvenanceDrawer/);
});

test('Phase 6 Law 4: Zero-login Top Picks Tonight ranker & portable JSON backup/restore work deterministically', () => {
  const prefs = normalizePersonalPrefs({ preferredGame: 'PLO', maxBuyin: 300, maxDistanceMi: 25 });
  assert.deepEqual(prefs, { preferredGame: 'PLO', maxBuyin: 300, maxDistanceMi: 25 });

  const ranked = rankTopPicksTonight(
    [
      { id: 1, tournament_name: '$1,500 NLH High Roller', buy_in: 1500, guaranteed: 50000, distance_mi: 40 },
      { id: 2, tournament_name: '$200 PLO Deepstack', buy_in: 200, guaranteed: 25000, distance_mi: 8 },
      { id: 3, tournament_name: '$150 NLH Daily', buy_in: 150, guaranteed: 5000, distance_mi: 12 },
    ],
    prefs,
    3,
  );
  assert.equal(ranked[0].id, 2, 'Matching PLO + under-cap + nearby tournament must rank #1');

  const store = new Map([
    ['sp_pnm_distance_unit_v1', 'km'],
    ['sp_pnm_personal_prefs_v1', JSON.stringify(prefs)],
  ]);
  const mockStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
  };
  const exported = exportPnmSetup(mockStorage);
  const store2 = new Map();
  const mockStorage2 = {
    getItem: (k) => (store2.has(k) ? store2.get(k) : null),
    setItem: (k, v) => store2.set(k, String(v)),
  };
  const res = importPnmSetup(exported, mockStorage2);
  assert.equal(res.ok, true);
  assert.equal(res.restored, 2);
  assert.equal(store2.get('sp_pnm_distance_unit_v1'), 'km');
});

test('Phase 6 Law 5: Holiday warning, active-series conflict, and Late Reg countdown helpers work', () => {
  const xmas = detectHolidayScheduleWarning(new Date('2026-12-25T15:00:00Z'));
  assert.equal(xmas?.holiday, 'Christmas');
  const normal = detectHolidayScheduleWarning(new Date('2026-08-12T15:00:00Z'));
  assert.equal(normal, null);

  const conflict = detectActiveSeriesConflict(
    1828,
    [{ id: 99, venue_id: 1828, series_name: 'DeepStack Extravaganza', start_date: '2026-12-01', end_date: '2026-12-20' }],
    new Date('2026-12-10T18:00:00Z'),
  );
  assert.equal(conflict?.seriesName, 'DeepStack Extravaganza');

  const reg = computeLateRegCountdown(
    { start_iso: '2026-12-06T18:00:00Z', late_reg_levels: 6, level_duration_minutes: 20 },
    new Date('2026-12-06T18:45:00Z'),
  );
  assert.equal(reg?.open, true);
  assert.equal(reg?.minutesRemaining, 75);
  assert.match(reg?.label, /1h 15m Left/);
});

test('Phase 6 Law 6: Skip-to-Main-Content landmarks, Log Tournament actions & post-deploy verifier hold', () => {
  for (const rel of [
    'pages/hub/poker-near-me/compare.js',
    'pages/hub/daily-tournaments.js',
    'pages/hub/events-calendar.js',
    'pages/hub/home-games.js',
    'pages/hub/venues/[id].js',
  ]) {
    const src = read(rel);
    assert.match(src, /SkipToMainLink/, `${rel} must mount SkipToMainLink`);
    assert.match(src, /id="main-content"/, `${rel} must expose #main-content landmark`);
  }

  assert.match(read('pages/hub/daily-tournaments.js'), /data-testid="daily-log-tournament-link"/);
  assert.match(read('pages/hub/series/[id].js'), /series-event-log-btn-/);
  assert.match(read('scripts/pnm_post_deploy_verify.mjs'), /pnm_live_canary\.py/);
  assert.match(read('scripts/pnm_scraper_drift_guard.py'), /evaluate_tournament_drift/);
});
