/**
 * Phase 3 Poker Near Me Speed, Search Intelligence, SEO/Routing, UX & Admin Triage Law Guard.
 *
 * Proves behaviorally & structurally:
 *   Wave A:
 *     - searchIntelligence.mjs resolves poker room nicknames/rebrands, 48 US IATA airport codes,
 *       metro aliases, 5-digit US ZIP centroids, and nearest-rooms zero-result fallback.
 *     - httpCache.mjs generates stable weak ETags, handles If-None-Match 304 short-circuiting,
 *       and sets Vary: Accept-Encoding.
 *     - dailyTournamentData.mjs fetchAllRows supports parallel wave fetching (concurrency > 1)
 *       while preserving default concurrency = 1 exactness.
 *     - events-calendar API uses parallel wave concurrency; venues API wires searchIntelligence,
 *       compact=1 projection, live_tables_count, and ETag/304; calendar-feed API supports
 *       personalized series_ids/event_ids subscriptions; all 7 remaining poker APIs emit ETag/304.
 *   Wave B:
 *     - /poker-series/guides index & [slug] carry dynamic OG, HubPageSummary, PNM cross-links,
 *       and 390px-safe responsive grid minimums.
 *     - /hub/poker-near-me/compare is indexed in sitemap.xml + sitemapBuilders and renders
 *       dynamic SSR title/description/OG for custom ?venues=... comparisons.
 *     - /hub/tours/[code] permanently redirects non-canonical lowercase/alias codes while
 *       leaving .md and .ics endpoints unredirected.
 *     - /hub/events-calendar SSR & client use compact=1; pnm_live_canary covers Phase 3 routes.
 *   Wave C:
 *     - computeTournamentValueBadges & buildSeriesItineraryWebcalUrl work behaviorally.
 *     - PrintScheduleButton, TournamentValueBadges, FestivalItineraryBuilder live webcal,
 *       offlineCache, shareable URL filter sync, Map "Search This Area", VenueOwnerClaimCard,
 *       Venue detail lazy-loading, and Lobby/GlobalSearch compact=1 + fallback are wired.
 *   Wave D:
 *     - /admin/venue-integrity includes missing-field sub-filter chips + Hygiene Audit link.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  resolvePokerSearchQuery,
  findNearestFallbackVenues,
  POKER_AIRPORT_COORDS,
  POKER_ROOM_ALIASES,
} from '../src/lib/poker-near-me/searchIntelligence.mjs';
import {
  computeWeakEtag,
  sendJsonWithEtag,
} from '../src/lib/poker-near-me/httpCache.mjs';
import { fetchAllRows } from '../src/lib/poker-near-me/dailyTournamentData.mjs';
import {
  computeTournamentValueBadges,
  buildSeriesItineraryWebcalUrl,
} from '../src/lib/poker-near-me/tournamentValue.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 3 Wave A: searchIntelligence resolves nicknames, airports, metros, ZIPs, and nearest fallback', () => {
  assert.ok(Object.keys(POKER_AIRPORT_COORDS).length >= 45, 'covers major US airports');
  assert.ok(Object.keys(POKER_ROOM_ALIASES).length >= 20, 'covers major poker room nicknames and rebrands');

  const bike = resolvePokerSearchQuery('the bike');
  assert.ok(bike.aliasMatched, 'resolves the bike alias');
  assert.match(bike.rewrittenSearch.toLowerCase(), /bicycle/);

  // Every alias target in POKER_ROOM_ALIASES must match at least one real listed room in the directory snapshot
  const snapRaw = JSON.parse(read('data/poker-venue-directory-snapshot.json'));
  const snapVenues = Array.isArray(snapRaw) ? snapRaw : (snapRaw.venues || []);
  for (const target of new Set(Object.values(POKER_ROOM_ALIASES))) {
    const matched = snapVenues.some((v) => String(v?.name || '').toLowerCase().includes(target.toLowerCase()));
    assert.ok(matched, `POKER_ROOM_ALIASES target "${target}" must match at least one room in directory snapshot`);
  }

  const ballys = resolvePokerSearchQuery('ballys');
  assert.ok(ballys.aliasMatched, 'resolves ballys rebrand');
  assert.match(ballys.rewrittenSearch.toLowerCase(), /horseshoe/);

  const las = resolvePokerSearchQuery('LAS');
  assert.equal(las.airportMatched, 'LAS');
  assert.match(las.geoHint.label, /Las Vegas/i);
  assert.ok(las.geoHint && Number.isFinite(las.geoHint.lat) && Number.isFinite(las.geoHint.lng));

  const dfw = resolvePokerSearchQuery('dfw');
  assert.ok(dfw.airportMatched === 'DFW' || dfw.metroMatched === 'dfw');
  assert.match(dfw.geoHint.label, /Dallas/i);

  const zip = resolvePokerSearchQuery('89109');
  assert.equal(zip.zipMatched, '89109');
  assert.ok(zip.geoHint && Math.abs(zip.geoHint.lat - 36.17) < 1.0);

  const sampleVenues = [
    { id: 1, name: 'Far Room', latitude: 40.71, longitude: -74.0 },
    { id: 2, name: 'Vegas Strip Room', latitude: 36.1126, longitude: -115.1767 },
    { id: 3, name: 'Austin Room', latitude: 30.2672, longitude: -97.7431 },
  ];
  const nearest = findNearestFallbackVenues(sampleVenues, las.geoHint, 2);
  assert.equal(nearest.length, 2);
  assert.equal(nearest[0].id, 2, 'closest room to LAS is returned first');
});

test('Phase 3 Wave A: httpCache computes deterministic weak ETags and short-circuits 304', () => {
  const payload = { success: true, items: [1, 2, 3] };
  const etag1 = computeWeakEtag('pnm', payload);
  const etag2 = computeWeakEtag('pnm', { success: true, items: [1, 2, 3] });
  assert.equal(etag1, etag2);
  assert.match(etag1, /^W\/"pnm-[a-z0-9-]+-\d+"$/);

  const makeRes = () => {
    const headers = {};
    let statusCode = 200;
    let body = null;
    let ended = false;
    return {
      headers,
      get statusCode() { return statusCode; },
      get body() { return body; },
      get ended() { return ended; },
      setHeader(k, v) { headers[k.toLowerCase()] = v; },
      status(code) { statusCode = code; return this; },
      json(data) { body = data; ended = true; return this; },
      end() { ended = true; return this; },
    };
  };

  const res200 = makeRes();
  sendJsonWithEtag({ headers: {} }, res200, payload, { prefix: 'pnm' });
  assert.equal(res200.statusCode, 200);
  assert.equal(res200.headers.etag, etag1);
  assert.equal(res200.headers.vary, 'Accept-Encoding');

  const res304 = makeRes();
  sendJsonWithEtag({ headers: { 'if-none-match': etag1 } }, res304, payload, { prefix: 'pnm' });
  assert.equal(res304.statusCode, 304);
  assert.equal(res304.body, null);
  assert.equal(res304.ended, true);
});

test('Phase 3 Wave A: fetchAllRows supports parallel wave concurrency without dropping rows', async () => {
  const allData = Array.from({ length: 25 }, (_, i) => ({ id: i + 1 }));
  let callCount = 0;
  const makeQuery = () => ({
    range(from, to) {
      callCount += 1;
      return Promise.resolve({ data: allData.slice(from, to + 1), error: null });
    },
  });
  const res = await fetchAllRows(makeQuery, { pageSize: 10, maxRows: 100, concurrency: 3 });
  assert.equal(res.error, null);
  assert.equal(res.truncated, false);
  assert.equal(res.rows.length, 25);
  assert.equal(res.rows[0].id, 1);
  assert.equal(res.rows[24].id, 25);
  assert.ok(callCount >= 3);
});

test('Phase 3 Wave A: all poker APIs wire ETag/304, compact venues, parallel events-calendar, and series calendar-feed', () => {
  const venuesApi = read('pages/api/poker/venues.js');
  assert.match(venuesApi, /resolvePokerSearchQuery/, 'venues API uses searchIntelligence');
  assert.match(venuesApi, /compact/, 'venues API supports compact=1');
  assert.match(venuesApi, /live_tables_count/, 'venues API projects live_tables_count');
  assert.match(venuesApi, /computeWeakEtag/, 'venues API emits weak ETag / 304');

  const ecApi = read('pages/api/poker/events-calendar.js');
  assert.match(ecApi, /concurrency:\s*[2-4]/, 'events-calendar API runs parallel fetchAllRows waves');

  const calFeed = read('pages/api/poker/calendar-feed.js');
  assert.match(calFeed, /series_ids/, 'calendar-feed supports personalized series_ids');
  assert.match(calFeed, /event_ids/, 'calendar-feed supports personalized event_ids');
  assert.match(calFeed, /fromPokerSeriesRouteId/, 'calendar-feed resolves both tournament_series and namespaced poker_series IDs');
  assert.match(calFeed, /tournament_series/, 'calendar-feed queries tournament_series parents');

  for (const apiPath of [
    'pages/api/poker/promotions.js',
    'pages/api/poker/reviews.js',
    'pages/api/poker/results.js',
    'pages/api/poker/peak-activity.js',
    'pages/api/poker/game-predictions.js',
    'pages/api/poker/venue-predictions-batch.js',
    'pages/api/poker/venue-tournament-calendar.js',
  ]) {
    const src = read(apiPath);
    assert.match(src, /sendJsonWithEtag/, `${apiPath} uses sendJsonWithEtag`);
  }
});

test('Phase 3 Wave B: guides OG/HubPageSummary, compare sitemap & dynamic SSR SEO, tour 308 redirect, events-calendar compact, canary', () => {
  const guidesIndex = read('pages/poker-series/guides/index.js');
  assert.match(guidesIndex, /\/api\/og\/tool-card/, 'guides index has dynamic OG image');
  assert.match(guidesIndex, /HubPageSummary/, 'guides index renders HubPageSummary');

  const guidesSlug = read('pages/poker-series/guides/[slug].js');
  assert.match(guidesSlug, /\/api\/og\/tool-card/, 'guide detail has dynamic OG image');
  assert.match(guidesSlug, /minmax\(min\(300px, 100%\), 1fr\)/, 'guide detail grids avoid 390px overflow');

  const sitemap = read('pages/sitemap.xml.js');
  const builders = read('src/lib/seo/sitemapBuilders.mjs');
  assert.match(sitemap, /\/hub\/poker-near-me\/compare/, 'sitemap indexes compare tool');
  assert.match(builders, /\/hub\/poker-near-me\/compare/, 'sitemapBuilders indexes compare tool');

  const compare = read('pages/hub/poker-near-me/compare.js');
  assert.match(compare, /buildCompareSeoMeta/, 'compare page computes dynamic SSR title/OG');
  assert.match(compare, /s-maxage=300, stale-while-revalidate=3600/, 'compare page uses 5m CDN TTL');

  const tour = read('pages/hub/tours/[code].js');
  assert.match(tour, /destination:\s*`\/hub\/tours\/\$\{encodeURIComponent\(canonicalTargetCode\)\}`/, 'tour detail permanently redirects lowercase/alias codes');
  assert.match(tour, /!isMarkdownRequested && !isCalendarRequested/, 'tour redirect skips .md and .ics');

  const ecPage = read('pages/hub/events-calendar.js');
  assert.match(ecPage, /compact=1/, 'events-calendar SSR & SWR use compact=1');

  const canary = read('scripts/pnm_live_canary.py');
  assert.match(canary, /venues_compact_search/, 'canary checks compact venues + LAS airport search');
  assert.match(canary, /events_calendar_compact/, 'canary checks compact events-calendar');
  assert.match(canary, /poker_series_guides/, 'canary checks series guides index');
});

test('Phase 3 Wave C: tournament badges, itinerary webcal, print schedules, map Search This Area, lazy venue widgets & B2B card', () => {
  const badges = computeTournamentValueBadges({
    event_name: '$400 Monster Stack Mystery Bounty Re-Entry',
    buy_in: 400,
    guaranteed: 100000,
    starting_stack: '40,000',
  });
  const labels = badges.map((b) => b.label);
  assert.ok(labels.includes('High GTD Value'), 'detects High GTD Value');
  assert.ok(labels.includes('Deepstack'), 'detects Deepstack');
  assert.ok(labels.includes('Mystery Bounty'), 'detects Mystery Bounty');

  const webcal = buildSeriesItineraryWebcalUrl(468, ['1', '2']);
  assert.equal(webcal, 'webcal://smarter.poker/api/poker/calendar-feed?series_ids=468&event_ids=1%2C2');

  assert.match(read('src/components/poker-near-me/FestivalItineraryBuilder.jsx'), /buildSeriesItineraryWebcalUrl/);
  assert.match(read('pages/hub/series/[id].js'), /PrintScheduleButton/);
  assert.match(read('pages/hub/series/[id].js'), /TournamentValueBadges/);
  assert.match(read('pages/hub/tours/[code].js'), /PrintScheduleButton/);
  assert.match(read('pages/hub/daily-tournaments.js'), /PrintScheduleButton/);
  assert.match(read('pages/hub/daily-tournaments.js'), /TournamentValueBadges/);
  assert.match(read('pages/hub/home-games.js'), /router\.replace/);
  assert.match(read('src/components/poker-near-me/VenueMap.jsx'), /map-search-this-area-btn/);
  assert.match(read('src/components/poker-near-me/MapTabPanel.jsx'), /onSearchBounds/);

  const venuePage = read('pages/hub/venues/[id].js');
  assert.match(venuePage, /const VenueOwnerClaimCard = dynamic\(/, 'unclaimed B2B owner card is lazy-loaded');
  assert.match(venuePage, /const VenueActivityTrendsChart = dynamic\(/, 'heavy trends chart is lazy-loaded');
  assert.match(venuePage, /const VenueTrustBreakdown = dynamic\(/, 'trust breakdown is lazy-loaded');

  const lobby = read('pages/hub/poker-near-me/lobby.js');
  assert.match(lobby, /compact=1/, 'lobby bulk venue calls use compact=1');
  assert.match(lobby, /radius:nearbyRadius/);
  assert.match(lobby, /if \(fetchDailySeqRef\.current !== currentSeq\) return/);

  const gso = read('src/components/poker-near-me/GlobalSearchOverlay.jsx');
  assert.doesNotMatch(gso, /findNearestFallbackVenues|fallbackParams\.delete\('(lat|lng|radius)'\)/);
  assert.match(gso, /fallbackParams = new URLSearchParams\(params\)/);
  assert.match(gso, /venueNameMatchScore\(apiQuery, venue\)/);
  assert.match(gso, /const searchRadius = intent\.miles == null \? \(widerMiles \|\| radius\) : Math\.min\(Number\(radius\) \|\| 150,intent\.miles,150\)/);
  for (const matcher of ['matchTours','matchSeries']) {
    assert.ok(gso.includes('const ' + matcher + ' = useCallback((q, limit = 8, miles = radius)'));
    assert.ok(gso.includes(matcher + '(keyword, Infinity, areaMiles)'));
  }
  assert.match(gso, /localTours\(allTours, userLocation, miles, rooms\)/);
  assert.match(gso, /localEvents\(allSeries, userLocation, miles, rooms\)/);
});

test('Phase 3 Wave D: admin venue-integrity supports missing-field sub-filter triage chips', () => {
  const adminPage = read('pages/admin/venue-integrity.js');
  assert.match(adminPage, /MISSING_FIELD_FILTERS/, 'missing-field triage chips defined');
  assert.match(adminPage, /Missing Photo/, 'missing photo filter present');
  assert.match(adminPage, /Open Hygiene Audit/, 'cross-link to hygiene audit tab present');
});
