import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  formatDistance,
  milesToKm,
  PNM_DISTANCE_UNIT_STORAGE_KEY,
} from '../src/lib/poker-near-me/constants.mjs';
import {
  exportPnmSetup,
  importPnmSetup,
  parseDistanceNumber,
  parseMoneyNumber,
  PNM_PERSONAL_PREFS_KEY,
  rankTopPicksTonight,
} from '../src/lib/poker-near-me/personalRanker.mjs';
import {
  computeLateRegCountdown,
  detectActiveSeriesConflict,
  detectHolidayScheduleWarning,
} from '../src/lib/poker-near-me/scheduleIntelligence.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function readRepo(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('Phase 7 Law 1: Compare never renders [object Object] for lateReg & all distance views honor useDistanceUnit + null-safe formatDistance', () => {
  // Null / empty / boolean coercion guard in constants.mjs
  assert.equal(formatDistance(null, 'mi'), '');
  assert.equal(formatDistance(undefined, 'mi'), '');
  assert.equal(formatDistance('', 'mi'), '');
  assert.equal(formatDistance(false, 'mi'), '');
  assert.equal(formatDistance(null, 'km'), '');
  assert.equal(milesToKm(null), null);
  assert.equal(milesToKm(''), null);
  assert.equal(milesToKm(false), null);
  assert.equal(formatDistance(0, 'mi'), '100 ft');
  assert.equal(formatDistance(10, 'km'), '16 km');

  // Compare page renders lateReg?.label (never interpolates object) and wires useDistanceUnit
  const compareSrc = readRepo('pages/hub/poker-near-me/compare.js');
  assert.match(compareSrc, /describeLateRegWindow\(t,\s*v\.timezone\)/);
  assert.match(compareSrc, /lateReg\?\.label\s*\?\s*`Late Reg: \$\{lateReg\.label\}`/);
  assert.doesNotMatch(compareSrc, /Late Reg: \$\{lateReg\}/);
  assert.match(compareSrc, /useDistanceUnit/);
  assert.match(compareSrc, /formatDistance\(distMi,\s*distanceUnit\)/);

  // Remaining PNM surfaces honor useDistanceUnit + formatDistance
  for (const rel of [
    'pages/hub/venues/[id].js',
    'pages/hub/events-calendar.js',
    'pages/hub/home-games.js',
  ]) {
    const src = readRepo(rel);
    assert.match(src, /useDistanceUnit/, `${rel} must import/call useDistanceUnit`);
    assert.match(src, /formatDistance\(/, `${rel} must format distances via formatDistance`);
  }

  // useDistanceUnit handles localStorage.clear() (e.key === null)
  const hookSrc = readRepo('src/hooks/useDistanceUnit.js');
  assert.match(hookSrc, /e\.key === null/);
});

test('Phase 7 Law 2: CalendarSubscribeMenu resolves relative URLs, enforces 44px trigger & keyboard focus', () => {
  const calSrc = readRepo('src/components/poker-near-me/CalendarSubscribeMenu.jsx');
  assert.match(calSrc, /resolveAbsoluteCalendarUrls/);
  assert.match(calSrc, /minHeight:\s*'44px'/);
  assert.doesNotMatch(calSrc, /buttonClassName\s*\?\s*undefined/);
  assert.match(calSrc, /triggerRef\.current\?\.focus/);
  assert.match(calSrc, /ArrowDown/);

  // Venue detail passes absolute httpsHref to CalendarSubscribeMenu
  const venueSrc = readRepo('pages/hub/venues/[id].js');
  assert.match(venueSrc, /httpsHref=\{`https:\/\/smarter\.poker\/api\/poker\/calendar-feed\?venue_id=/);
});

test('Phase 7 Law 3: personalRanker parses currency strings, rejects empty distance, validates import & TopPicksTonightCard wires Restore Setup + HomeMarketBar live sync', () => {
  assert.equal(parseMoneyNumber('$150'), 150);
  assert.equal(parseMoneyNumber('$1,250'), 1250);
  assert.equal(Number.isNaN(parseMoneyNumber('TBD')), true);
  assert.equal(Number.isNaN(parseDistanceNumber('')), true);
  assert.equal(Number.isNaN(parseDistanceNumber(-5)), true);
  assert.equal(parseDistanceNumber('12.4 mi'), 12.4);

  const ranked = rankTopPicksTonight(
    [
      { id: 1, tournament_name: 'Cheap NLH', buy_in: '$150', guaranteed: '$15,000', distance_mi: '' },
      { id: 2, tournament_name: 'High Roller', buy_in: '$2,500', guaranteed: '$50,000', distance_mi: 5 },
    ],
    { preferredGame: 'NLH', maxBuyin: 400, maxDistanceMi: 50 },
    5,
  );
  assert.equal(ranked[0].id, 1);

  // Validate importPnmSetup normalizes values and ignores disallowed keys
  const store = new Map();
  const mockStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
  };
  const payload = JSON.stringify({
    version: 1,
    keys: {
      [PNM_PERSONAL_PREFS_KEY]: JSON.stringify({ preferredGame: 'PLO', maxBuyin: '$600' }),
      [PNM_DISTANCE_UNIT_STORAGE_KEY]: 'KM',
      evil_unallowed_key: 'hacked',
    },
  });
  const imported = importPnmSetup(payload, mockStorage);
  assert.equal(imported.ok, true);
  assert.equal(imported.restored, 2);
  assert.equal(store.get(PNM_DISTANCE_UNIT_STORAGE_KEY), 'km');
  assert.equal(store.has('evil_unallowed_key'), false);
  assert.equal(importPnmSetup('not-json', mockStorage).ok, false);
  assert.ok(exportPnmSetup(mockStorage).includes('"version": 1'));

  const cardSrc = readRepo('src/components/poker-near-me/TopPicksTonightCard.jsx');
  assert.match(cardSrc, /importPnmSetup/);
  assert.match(cardSrc, /parseMoneyNumber/);
  assert.match(cardSrc, /data-testid="restore-pnm-setup-btn"/);
  assert.match(cardSrc, /trackPnmAttribution\('bankroll_prefill'/);

  const homeBarSrc = readRepo('src/components/poker-near-me/HomeMarketBar.jsx');
  assert.match(homeBarSrc, /PNM_DISTANCE_UNIT_EVENT/);
  assert.match(homeBarSrc, /PNM_HOME_MARKET_EVENT/);
});

test('Phase 7 Law 4: scheduleIntelligence uses IANA/local dates (not UTC rollover) & VenueDetail wires active series conflict, liveUpdatedAt & SSR SkipToMainLink', () => {
  // Dec 25 at 8:00 PM Las Vegas (2026-12-26T04:00:00Z) MUST still be Christmas in America/Los_Angeles
  const xmasEvening = detectHolidayScheduleWarning(new Date('2026-12-26T04:00:00Z'), 'America/Los_Angeles');
  assert.equal(xmasEvening?.holiday, 'Christmas');
  // Dec 23 at 8:00 PM Las Vegas (2026-12-24T04:00:00Z) MUST NOT be Christmas in America/Los_Angeles
  const dec23Evening = detectHolidayScheduleWarning(new Date('2026-12-24T04:00:00Z'), 'America/Los_Angeles');
  assert.equal(dec23Evening, null);

  // Active series conflict respects IANA timezone
  const conflict = detectActiveSeriesConflict(
    2499,
    [{ id: 77, venue_id: 2499, series_name: 'Winter Classic', start_date: '2026-12-25', end_date: '2026-12-25' }],
    new Date('2026-12-26T04:00:00Z'),
    'America/Los_Angeles',
  );
  assert.equal(conflict?.seriesId, 77);

  // computeLateRegCountdown parses string level formats like "Level 8" and rejects pre-start/closed
  const openReg = computeLateRegCountdown(
    { start_iso: '2026-12-06T20:00:00Z', late_reg_levels: 'Level 8', level_duration_minutes: 20 },
    new Date('2026-12-06T21:00:00Z'),
  );
  assert.equal(openReg?.open, true);
  assert.equal(openReg?.minutesRemaining, 100);
  assert.equal(
    computeLateRegCountdown(
      { start_iso: '2026-12-06T20:00:00Z', late_reg_minutes: 60 },
      new Date('2026-12-06T19:00:00Z'),
    ),
    null,
  );

  // VenueProvenanceDrawer reads real scheduleFreshness.verified_at & status fields
  const provSrc = readRepo('src/components/poker-near-me/VenueProvenanceDrawer.jsx');
  assert.match(provSrc, /scheduleFreshness\.verified_at/);
  assert.match(provSrc, /scheduleFreshness\.status === 'stale'/);

  // venues/[id].js wires SSR SkipToMainLink, liveUpdatedAt, and detectActiveSeriesConflict
  const venueSrc = readRepo('pages/hub/venues/[id].js');
  assert.match(venueSrc, /import SkipToMainLink from '\.\.\/\.\.\/\.\.\/src\/components\/poker-near-me\/SkipToMainLink'/);
  assert.match(venueSrc, /detectActiveSeriesConflict\(/);
  assert.match(venueSrc, /liveUpdatedAt=/);
});

test('Phase 7 Law 5: RFC-3966 tel: links, venue_id on Bankroll prefill links, call_waitlist attribution & global-search zero_results surface parity', () => {
  // No raw unnormalized tel: hrefs in PNM components
  for (const rel of [
    'pages/hub/venues/[id].js',
    'src/components/poker-near-me/VenueCard.js',
    'src/components/poker-near-me/GlobalSearchOverlay.jsx',
    'src/components/poker-near-me/mapPresentation.js',
  ]) {
    const src = readRepo(rel);
    assert.doesNotMatch(src, /href=\{'tel:' \+ venue\.phone\}/, `${rel} must normalize tel: digits`);
    assert.doesNotMatch(src, /href=\{`tel:\$\{phone\}`\}/, `${rel} must normalize tel: digits`);
  }

  // VenueMobileActionBar enforces >= 7 digits and emits first-class call_waitlist
  const barSrc = readRepo('src/components/poker-near-me/VenueMobileActionBar.jsx');
  assert.match(barSrc, /length >= 7/);
  assert.match(barSrc, /trackPnmAttribution\('call_waitlist'/);

  // attribution.js allows call_waitlist and falls back to fetch when sendBeacon returns false
  const attrSrc = readRepo('src/lib/poker-near-me/attribution.js');
  assert.match(attrSrc, /'call_waitlist'/);
  assert.match(attrSrc, /if \(sent\) return true;/);

  // GlobalSearchOverlay sends surface: 'global-search' matching discoverySearch.mjs SEARCH_GAP_SURFACES
  const gsoSrc = readRepo('src/components/poker-near-me/GlobalSearchOverlay.jsx');
  assert.match(gsoSrc, /surface:\s*'global-search'/);
  assert.doesNotMatch(gsoSrc, /surface:\s*'global_search'/);

  // Bankroll prefill links include venue_id
  const dtPanelSrc = readRepo('src/components/poker-near-me/DailyTournamentsTabPanel.jsx');
  assert.match(dtPanelSrc, /venue_id=\$\{encodeURIComponent\(String\(t\.venue_id\)\)\}/);
  const badgeSrc = readRepo('src/components/poker-near-me/VenuePersonalStatsBadge.jsx');
  assert.match(badgeSrc, /venue_id=\$\{encodeURIComponent\(String\(venueId\)\)\}/);
});

test('Phase 7 Law 6: Rate-limit/API/OG Cache-Control safety, PII-before-truncate, Series pre-limit filter, maxBuyin=0, offlineCache preservation & fail-closed post-deploy verifier', () => {
  // apiRateLimit sets Cache-Control: private, no-store on 429
  const rlSrc = readRepo('src/lib/apiRateLimit.js');
  assert.match(rlSrc, /res\.setHeader\('Cache-Control',\s*'private, no-store'\)/);

  // search-telemetry allows call_waitlist, redacts before truncating, blocks partial [redacted] in DB
  const stSrc = readRepo('pages/api/poker/search-telemetry.js');
  assert.match(stSrc, /'call_waitlist'/);
  assert.match(stSrc, /!safeBucket\.includes\('\[redacted\]'\)/);
  assert.match(stSrc, /rawSurface === 'global_search'\s*\?\s*'global-search'/);

  // OG cards enforce GET/HEAD + try/catch no-store + deduped chips / clamped badges
  for (const rel of ['pages/api/og/compare-card.js', 'pages/api/og/passport-card.js']) {
    const src = readRepo(rel);
    assert.match(src, /req\.method !== 'GET' && req\.method !== 'HEAD'/);
    assert.match(src, /'Cache-Control': 'private, no-store'/);
  }
  const ppSrc = readRepo('pages/api/og/passport-card.js');
  assert.match(ppSrc, /new Set\(/);
  assert.match(ppSrc, /clampInt\(searchParams\.get\('badges'\),\s*0,\s*totalBadges/);

  // calendar-feed series mode emits /hub/series/<id> and sets no-store on 405
  const cfSrc = readRepo('pages/api/poker/calendar-feed.js');
  assert.match(cfSrc, /https:\/\/smarter\.poker\/hub\/series\/\$\{encodeURIComponent/);
  assert.match(cfSrc, /series_id:\s*(?:parentRouteId|parent\.id)/);

  // series.js filters state/minGuaranteed BEFORE slice(0, parsedLimit)
  const serSrc = readRepo('pages/api/poker/series.js');
  const stateIdx = serSrc.indexOf("if (stateFilter && /^[A-Z]{2}$/.test(stateFilter))");
  const sliceIdx = serSrc.indexOf('let limited = decodedSeriesData.slice(0, parsedLimit)');
  assert.ok(stateIdx > 0 && sliceIdx > 0 && stateIdx < sliceIdx, 'series.js must filter state before slicing limit');

  // daily-tournaments.js honors maxBuyin=0 and includes includeGroups in ETag
  const dtSrc = readRepo('pages/api/poker/daily-tournaments.js');
  assert.match(dtSrc, /parsedMaxBuyin >= 0/);
  assert.match(dtSrc, /includeGroups,/);

  // offlineCache never overwrites valid cache when both fetches fail
  const ocSrc = readRepo('src/lib/poker-near-me/offlineCache.js');
  assert.match(ocSrc, /if \(!venuesOk && !tourneysOk\)/);

  // post-deploy verifier fails closed when commitSha missing and checks PNG magic bytes
  const pdvSrc = readRepo('scripts/pnm_post_deploy_verify.mjs');
  assert.match(pdvSrc, /if \(!expectedShaVerified \|\| !canary\.ok/);
  assert.match(pdvSrc, /PNG_MAGIC/);
});
