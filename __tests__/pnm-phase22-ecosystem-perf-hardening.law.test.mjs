import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { etagFetchJson, __resetEtagFetchCache } from '../src/lib/poker-near-me/offlineCache.js';
import { validTimeZone, isoDateInTimeZone } from '../src/lib/poker-near-me/pnmToday.mjs';

const REPO = process.cwd();
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8');

test('Phase 22 Law 1: pnmToday caches Intl.DateTimeFormat instances and etagFetchJson handles If-None-Match / HTTP 304 round-trips', async () => {
    const pnmTodaySrc = read('src/lib/poker-near-me/pnmToday.mjs');
    assert.match(pnmTodaySrc, /VALID_ZONE_CACHE\s*=\s*new Map\(\)/, 'pnmToday must cache validated IANA timezone strings');
    assert.match(pnmTodaySrc, /PARTS_FMT_CACHE\s*=\s*new Map\(\)/, 'pnmToday must cache Intl.DateTimeFormat instances');
    assert.equal(validTimeZone('America/Chicago'), 'America/Chicago');
    assert.equal(validTimeZone('Invalid/NotAZone'), null);
    assert.match(isoDateInTimeZone(new Date('2026-12-14T18:00:00Z'), 'America/Chicago'), /^\d{4}-\d{2}-\d{2}$/);

    __resetEtagFetchCache();
    const seenHeaders = [];
    let callCount = 0;
    const fakeFetch = async (_url, opts = {}) => {
        callCount += 1;
        seenHeaders.push(opts.headers || {});
        if (callCount === 1) {
            return {
                ok: true,
                status: 200,
                headers: { get: (k) => (k.toLowerCase() === 'etag' ? 'W/"dt-abc123"' : null) },
                json: async () => ({ success: true, tournaments: [{ id: 1 }] }),
            };
        }
        return {
            ok: false,
            status: 304,
            headers: { get: () => null },
            json: async () => null,
        };
    };
    const first = await etagFetchJson('/api/poker/daily-tournaments?day=Monday', {}, fakeFetch);
    assert.deepEqual(first, { success: true, tournaments: [{ id: 1 }] });
    const second = await etagFetchJson('/api/poker/daily-tournaments?day=Monday', {}, fakeFetch);
    assert.deepEqual(second, { success: true, tournaments: [{ id: 1 }] });
    assert.equal(seenHeaders[1]['If-None-Match'], 'W/"dt-abc123"');
});

test('Phase 22 Law 2: daily-tournaments and events-calendar APIs enforce routeCache, SQL date bounds, concurrent page fetches, and map bbox filtering', () => {
    const dtApi = read('pages/api/poker/daily-tournaments.js');
    const ecApi = read('pages/api/poker/events-calendar.js');

    assert.match(dtApi, /dtRouteCache\s*=\s*new Map\(\)/, 'daily-tournaments API must maintain process routeCache');
    assert.match(dtApi, /Math\.abs\(Date\.now\(\)\s*-\s*cached\.time\)\s*<\s*DT_CACHE_TTL_MS/, 'daily-tournaments routeCache must use clock-safe Math.abs TTL check');
    assert.match(dtApi, /buildTournamentQuery\('all'\),\s*\{\s*concurrency:\s*4\s*\}/, 'daily-tournaments day=all must paginate PostgREST concurrently');
    assert.match(dtApi, /commander_enabled:\s*Boolean\(t\.commander_enabled\)/, 'daily-tournaments must project commander_enabled');
    assert.match(dtApi, /const venueMeta = \{\};/, 'daily-tournaments must deduplicate venue slug and coordinates into venueMeta to stay under 2.5MB');
    const dtPage = read('pages/hub/daily-tournaments.js');
    assert.match(dtPage, /d\.venueMeta\[String\(row\.venue_id\)\]/, 'daily-tournaments page must hydrate venue_slug/lat/lng from payload.venueMeta');

    assert.match(ecApi, /'north',\s*'south',\s*'east',\s*'west'/, 'events-calendar KNOWN_EC_KEYS must include map bbox keys');
    assert.match(ecApi, /query\.gte\('event_date',\s*rangeStartKey\)\.lte\('event_date',\s*rangeEndKey\)/, 'events-calendar dated daily query must bound event_date in SQL');
    assert.match(ecApi, /\.gte\('start_date',\s*rangeStartKey\)\s*\n\s*\.lte\('start_date',\s*rangeEndKey\)/, 'events-calendar tour query must bound start_date in SQL');
    assert.match(ecApi, /viewportBounds\.south/, 'events-calendar must filter events by viewportBounds when present');
});

test('Phase 22 Law 3: live-tables countsOnly exposes observed/simulated split and all 9 unscheduled tours carry headquarters + typical_schedule', () => {
    const ltApi = read('pages/api/poker/live-tables.js');
    const toursApi = read('pages/api/poker/tours.js');
    const tourCard = read('src/components/poker-series/TourCard.js');
    const registry = JSON.parse(read('data/tour-source-registry.json'));

    assert.match(ltApi, /tables_running_observed:\s*knownLive\s*\?\s*\(v\.tables_running_observed\s*\?\?\s*0\)\s*:\s*null/, 'countsOnly must expose tables_running_observed');
    assert.match(ltApi, /tables_running_simulated:\s*knownLive\s*\?\s*\(v\.tables_running_simulated\s*\?\?\s*0\)\s*:\s*null/, 'countsOnly must expose tables_running_simulated');
    assert.match(toursApi, /typical_schedule:\s*tour\.typical_schedule\s*\|\|\s*null/, 'tours API must forward typical_schedule');
    assert.match(tourCard, /data-testid="tour-schedule-cadence"/, 'TourCard must display seasonal cadence note inside Schedule TBA');

    for (const code of ['CSOP', 'PLON', 'CPPT', 'TPO', 'CPT', 'LSPS', 'CCPS', 'PSPS', 'DPT']) {
        const entry = registry.tours?.[code];
        assert.ok(entry, `Registry must include ${code}`);
        assert.ok(entry.headquarters && entry.headquarters.length >= 4, `${code} must define headquarters`);
        assert.ok(entry.typical_schedule, `${code} must define typical_schedule`);
    }
});

test('Phase 22 Law 4: Commander venue offerings wire into Compare, RoadTripCorridorPlanner links to Session Plan, and offline cache persists offerings', () => {
    const compareSrc = read('pages/hub/poker-near-me/compare.js');
    const corridorSrc = read('src/components/poker-near-me/RoadTripCorridorPlanner.jsx');
    const offeringsSrc = read('src/lib/poker-near-me/venueOfferings.mjs');
    const venueDetailSrc = read('pages/hub/venues/[id].js');

    assert.match(compareSrc, /fetchVenueOfferings\(v\.id\)/, 'compare.js must fetch Commander venue offerings');
    assert.match(compareSrc, /data-testid="compare-membership-rewards"/, 'compare.js must render Memberships & Rewards row');
    assert.match(corridorSrc, /data-testid="corridor-open-session-plan"/, 'RoadTripCorridorPlanner must expose Open Corridor In Session Plan link');
    assert.match(offeringsSrc, /writePnmOfflineCache\(offlineKey,\s*normalized/, 'venueOfferings must persist normalized offerings to offline cache');
    assert.match(offeringsSrc, /readPnmOfflineCache\(offlineKey,\s*\{\s*allowExpiredWhenOffline:\s*true\s*\}\)/, 'venueOfferings must fall back to offline cache on network/5xx failure');
    assert.match(venueDetailSrc, /commander_enabled:\s*venue\.commander_enabled\s*===\s*true/, 'venues/[id] offlinePayload must preserve commander_enabled');
});

test('Phase 22 Law 5: daily-tournaments, events-calendar, and PokerNearMeFamilyNav wire full player loop, filter continuity, and @media print', () => {
    const dtPage = read('pages/hub/daily-tournaments.js');
    const ecPage = read('pages/hub/events-calendar.js');
    const navSrc = read('src/components/poker-near-me/PokerNearMeFamilyNav.jsx');
    const venueDetailSrc = read('pages/hub/venues/[id].js');

    assert.match(dtPage, /etagFetchJson\(url\)/, 'daily-tournaments must use ETag-conditional SWR fetching');
    assert.match(dtPage, /My Daily Session Plan/, 'daily-tournaments must sync My Session Plan via player-plans');
    assert.match(dtPage, /estDriveMin/, 'plannedConflicts must incorporate distance-based drive buffer');
    assert.match(dtPage, /data-testid="daily-post-session-prompt"/, 'My Session Plan must surface 1-tap post-session Bankroll prompt');
    assert.match(dtPage, /data-testid="daily-latereg-countdown"/, 'TournamentCard must render live late-reg countdown badge');
    assert.match(dtPage, /data-testid="daily-est-cash-pill"/, 'TournamentCard must render honestly labeled estimated cash pill');
    assert.match(dtPage, /data-testid="daily-commander-checkin-link"/, 'TournamentCard must link Commander rooms to check-in & reminders');
    assert.match(dtPage, /data-testid="daily-warmup-link"/, 'TournamentCard must offer structure-matched GTO/PKO/20BB warmup link');
    assert.match(dtPage, /data-testid="daily-report-outdated-btn"/, 'TournamentCard must expose Report Outdated button');

    assert.match(ecPage, /If-None-Match/, 'events-calendar must use ETag-conditional SWR fetching');
    assert.match(ecPage, /onSearchBounds=/, 'events-calendar VenueMap must wire Search This Area bounds handler');
    assert.match(ecPage, /@media print/, 'events-calendar must define @media print stylesheet');
    assert.match(venueDetailSrc, /@media print/, 'venues/[id] must define @media print stylesheet');
    assert.match(navSrc, /buildCarriedQuerySuffix/, 'PokerNearMeFamilyNav must carry filter query params across discovery routes');
});

test('Phase 22 Law 6: Geo-SEO location pages, AEO Markdown/llms.txt, post-deploy verify, and 8-route Playwright smoke stay wired', () => {
    const locPage = read('src/components/poker-near-me/PokerNearMeLocationPage.jsx');
    const cityPage = read('pages/hub/poker-near-me/in/[state]/[city].js');
    const mdSrc = read('src/lib/seo/markdownIngestion.mjs');
    const llmsTxt = read('public/llms.txt');
    const verifySrc = read('scripts/pnm_post_deploy_verify.mjs');
    const smokeSrc = read('scripts/pnm_playwright_smoke.mjs');

    assert.match(locPage, /<main id="main-content" className="pnm-location-listing__main">/, 'PokerNearMeLocationPage must expose main#main-content landmark');
    assert.match(locPage, /Compare Top Rooms/, 'PokerNearMeLocationPage must cross-link to Compare Top Rooms');
    assert.match(locPage, /data-testid="location-commander-badge"/, 'PokerNearMeLocationPage cards must surface Club Commander Live badge');
    assert.match(cityPage, /venues:\s*result\.venues/, 'City Geo-SEO GSSP must pass venues to intentRelatedLinks');
    assert.match(mdSrc, /## Related Live Poker Discovery Tools/, 'Location Markdown export must include Related Live Poker Discovery Tools');
    assert.match(llmsTxt, /\/hub\/poker-near-me\/in\/nv\/las-vegas\?format=md/, 'llms.txt must advertise Geo-SEO Markdown deep links');
    assert.match(verifySrc, /geoCitySeoOk/, 'post-deploy verify must assert Geo-SEO HTML + JSON-LD + cross-links');
    assert.match(verifySrc, /commanderOfferingsFeedOk/, 'post-deploy verify must assert Commander public venue-offerings feed');
    assert.match(smokeSrc, /\/hub\/poker-near-me\/in\/nv\/las-vegas/, 'Playwright smoke must cover /hub/poker-near-me/in/nv/las-vegas');
});
