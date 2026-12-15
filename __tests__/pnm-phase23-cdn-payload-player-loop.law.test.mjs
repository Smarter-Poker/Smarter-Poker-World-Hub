import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 23 Law 1: PNM cacheable APIs emit CDN-Cache-Control and Vercel-CDN-Cache-Control while preserving private no-store on degraded/_rt paths', () => {
  for (const rel of [
    'pages/api/poker/daily-tournaments.js',
    'pages/api/poker/events-calendar.js',
    'pages/api/poker/tours.js',
    'pages/api/poker/series.js',
  ]) {
    const src = read(rel);
    assert.match(src, /CDN-Cache-Control/, `${rel} must emit CDN-Cache-Control`);
    assert.match(src, /Vercel-CDN-Cache-Control/, `${rel} must emit Vercel-CDN-Cache-Control`);
  }
  const vercelJson = JSON.parse(read('vercel.json'));
  const dtHeader = (vercelJson.headers || []).find((h) => h.source === '/api/poker/daily-tournaments');
  assert.ok(dtHeader, 'vercel.json must configure /api/poker/daily-tournaments');
  assert.ok(
    Array.isArray(dtHeader.missing) && dtHeader.missing.some((m) => m.type === 'query' && m.key === '_rt'),
    'vercel.json /api/poker/daily-tournaments must bypass cache when _rt query param is present',
  );
});

test('Phase 23 Law 2: live-tables API enforces 15s clock-safe snapshot cache with early 304 short-circuit and daily-tournaments deduplicates logo into venueMeta', () => {
  const ltApi = read('pages/api/poker/live-tables.js');
  assert.match(ltApi, /LT_ROUTE_CACHE_TTL_MS\s*=\s*15\s*\*\s*1000/, 'live-tables must define 15s snapshot cache TTL');
  assert.match(ltApi, /Math\.abs\(Date\.now\(\)\s*-\s*cached\.time\)\s*<\s*LT_ROUTE_CACHE_TTL_MS/, 'live-tables cache check must be clock-safe');
  assert.match(ltApi, /inmEarly\s*&&\s*inmEarly\s*===\s*cached\.etag/, 'live-tables cache hit must short-circuit 304 early');

  const dtApi = read('pages/api/poker/daily-tournaments.js');
  assert.match(dtApi, /if\s*\(t\.logo_url\)\s*entry\.logo\s*=\s*t\.logo_url/, 'daily-tournaments must deduplicate logo_url into venueMeta');
  const dtPage = read('pages/hub/daily-tournaments.js');
  assert.match(dtPage, /hydrateVenueMetaPayload/, 'daily-tournaments page must hydrate venueMeta in both SWR and realtime refreshes');
  assert.match(dtPage, /etagFetchJson\(rtUrl\)/, 'daily-tournaments realtime refresh must use etagFetchJson');
});

test('Phase 23 Law 3: Tours, Series, and Compare roll out etagFetchJson, Series shows honest Schedule Pending, and Compare handles partial failures + Commander deep links + fee_pct', () => {
  const toursPage = read('pages/hub/poker-tours.js');
  const seriesPage = read('pages/hub/poker-series.js');
  const comparePage = read('pages/hub/poker-near-me/compare.js');

  assert.match(toursPage, /etagFetchJson\(url\)/, 'poker-tours.js must use etagFetchJson');
  assert.match(seriesPage, /etagFetchJson\(url/, 'poker-series.js must use etagFetchJson');
  assert.match(seriesPage, /data-testid="series-schedule-pending-badge"/, 'poker-series.js must show Schedule Pending when events_count is 0/null');
  assert.match(comparePage, /etagFetchJson\(`\/api\/poker\/live-tables/, 'compare.js must use etagFetchJson');
  assert.match(comparePage, /data-testid="compare-partial-feed-warning"/, 'compare.js must render non-blocking partial-feed retry banner');
  assert.match(comparePage, /data-testid="compare-commander-waitlist-link"/, 'compare.js must surface Join Waitlist on Commander rooms');
  assert.match(comparePage, /data-testid="compare-fee-pct"/, 'compare.js must surface lowest tournament fee_pct');
  assert.match(comparePage, /dynamic\(\(\) => import\('\.\.\/\.\.\/\.\.\/src\/components\/poker-near-me\/RoadTripCorridorPlanner'\)/, 'compare.js must code-split RoadTripCorridorPlanner');
});

test('Phase 23 Law 4: Daily Tournaments wires Player Radar defaults, Est. Finish Window, structured Report Outdated, Maps/Offline Plan, and keyboard/a11y', () => {
  const dtPage = read('pages/hub/daily-tournaments.js');
  assert.match(dtPage, /sp_pnm_player_radar_v1/, 'daily-tournaments must persist Player Radar defaults');
  assert.match(dtPage, /data-testid="daily-save-radar-btn"/, 'daily-tournaments must expose Save As Default Radar button');
  assert.match(dtPage, /data-testid="daily-est-duration-pill"/, 'daily-tournaments cards must render estimated finish window');
  assert.match(dtPage, /data-testid="daily-report-reason-select"/, 'Report Outdated modal must offer structured reason selector');
  assert.match(dtPage, /data-testid="daily-plan-save-offline-btn"/, 'Session Plan must expose Save Plan Offline');
  assert.match(dtPage, /data-testid="daily-plan-maps-link"/, 'Session Plan must expose 1-tap Open In Maps link');
  assert.match(dtPage, /aria-live="polite"/, 'daily-tournaments must announce filtered result count via aria-live');
});

test('Phase 23 Law 5: RoadTripCorridorPlanner wires multi-stop ICS export, shareable URL, and offline trip pack; events-calendar wires full URL sync + reduced-motion', () => {
  const corridor = read('src/components/poker-near-me/RoadTripCorridorPlanner.jsx');
  assert.match(corridor, /data-testid="corridor-export-ics-btn"/, 'RoadTripCorridorPlanner must expose multi-stop ICS export');
  assert.match(corridor, /data-testid="corridor-copy-link-btn"/, 'RoadTripCorridorPlanner must expose Copy Corridor Link');
  assert.match(corridor, /data-testid="corridor-save-offline-btn"/, 'RoadTripCorridorPlanner must expose Save Trip Offline');
  assert.match(corridor, /corridor_trip_v1/, 'RoadTripCorridorPlanner must persist offline corridor stops');

  const ecPage = read('pages/hub/events-calendar.js');
  assert.match(ecPage, /'day',\s*'view',\s*'state'/, 'events-calendar URL sync must include day, view, and state');
  assert.match(ecPage, /@media \(prefers-reduced-motion: reduce\)/, 'events-calendar must respect prefers-reduced-motion');
});

test('Phase 23 Law 6: Geo-SEO LocationPage exposes Commander Waitlist deep link outside card Link, and live verifier + Playwright smoke enforce expanded coverage', () => {
  const locPage = read('src/components/poker-near-me/PokerNearMeLocationPage.jsx');
  assert.match(locPage, /data-testid="location-commander-waitlist-link"/, 'PokerNearMeLocationPage must expose Join Waitlist link for Commander rooms');

  const verifier = read('scripts/pnm_post_deploy_verify.mjs');
  assert.match(verifier, /geoWeekendMdOk/, 'post-deploy verifier must probe Geo-SEO /this-weekend?format=md');
  assert.match(verifier, /coverageFloorsOk/, 'post-deploy verifier must enforce coverage floors');
  assert.match(verifier, /eventsCalendar:\s*eventsCalTel/, 'post-deploy verifier must track events-calendar telemetry');
  assert.match(verifier, /venues:\s*venuesTel/, 'post-deploy verifier must track venues telemetry');

  const smoke = read('scripts/pnm_playwright_smoke.mjs');
  assert.match(smoke, /compare_membership_and_corridor_wiring/, 'Playwright smoke must verify Compare membership + corridor ICS wiring');
  assert.match(smoke, /daily-save-radar-btn/, 'Playwright smoke must verify Daily Save Radar button');
});
