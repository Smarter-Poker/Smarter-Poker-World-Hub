import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  classifyTournamentStructureSpeed,
  sanitizePublicTournamentRow,
} from '../src/lib/poker-near-me/dailyTournamentData.mjs';
import {
  datesForTimeWindow,
  parseBuyInBounds,
} from '../src/lib/poker-near-me/discoverySearch.mjs';
import {
  parseSmartDiscoveryQuery,
} from '../src/lib/poker-near-me/smartSearch.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('dailyTournamentData classifies speed from title keywords and recursively strips internal scraper fields from flights[]', () => {
  assert.equal(classifyTournamentStructureSpeed(null, null, 'Daily Hyper-Turbo NLH'), 'Hyper-Turbo');
  assert.equal(classifyTournamentStructureSpeed(null, null, 'Nightly Turbo Bounty'), 'Turbo');
  assert.equal(classifyTournamentStructureSpeed(null, null, 'Sunday Deepstack Championship'), 'Deepstack');
  assert.equal(classifyTournamentStructureSpeed(null, null, 'Mega Stack Freezeout'), 'Deepstack');
  assert.equal(classifyTournamentStructureSpeed(20000, 15, 'Standard NLH'), 'Turbo');
  assert.equal(classifyTournamentStructureSpeed(40000, 40, 'Standard NLH'), 'Deepstack');

  const dirtyRow = {
    id: 101,
    venue_id: 1828,
    tournament_name: 'Multi-Flight Main Event',
    buy_in: 200,
    guaranteed: 200, // bogus buy-in echo (< $500) -> normalized to null
    scrape_html_hash: 'secret-parent-hash',
    scrape_batch_id: 'batch-1',
    scrape_timestamp: '2026-12-01T00:00:00Z',
    scrape_source: 'pokeratlas',
    human_verified: false,
    data_quality: 'scraped_verified',
    flights: [
      {
        id: 102,
        tournament_name: 'Flight 1A Turbo',
        buy_in: 200,
        guaranteed: 200,
        scrape_html_hash: 'secret-flight-hash',
        scrape_batch_id: 'batch-2',
        scrape_timestamp: '2026-12-01T00:00:00Z',
        scrape_source: 'pokeratlas',
        human_verified: false,
        data_quality: 'scraped_verified',
      },
    ],
  };

  const clean = sanitizePublicTournamentRow(dirtyRow);
  const internalCols = [
    'scrape_html_hash',
    'scrape_batch_id',
    'scrape_timestamp',
    'scrape_source',
    'human_verified',
    'data_quality',
  ];
  for (const col of internalCols) {
    assert.equal(col in clean, false, `parent leaked ${col}`);
    assert.equal(col in clean.flights[0], false, `flight leaked ${col}`);
  }
  assert.equal(clean.guaranteed, null);
  assert.equal(clean.flights[0].guaranteed, null);
  assert.equal(clean.flights[0].structure_speed, 'Turbo');
});

test('discoverySearch and smartSearch handle GTD $10K+, weekend, and weekday windows without misparsing buy-in', () => {
  assert.equal(parseBuyInBounds('GTD $10K+'), null);
  assert.equal(parseBuyInBounds('$10K+ GTD'), null);
  const under150 = parseBuyInBounds('Tournaments Under $150');
  assert.equal(under150?.minBuyIn, null);
  assert.equal(under150?.maxBuyIn, 150);

  const gtdPrefix = parseSmartDiscoveryQuery('GTD $10K+');
  assert.equal(gtdPrefix.minGuaranteed, 10000);
  const gtdSuffix = parseSmartDiscoveryQuery('$10K+ GTD');
  assert.equal(gtdSuffix.minGuaranteed, 10000);

  const weekendDates = datesForTimeWindow('weekend', '2026-12-02'); // Wed Dec 2, 2026
  assert.deepEqual(weekendDates, ['2026-12-04', '2026-12-05', '2026-12-06']);
  const fridayDates = datesForTimeWindow('friday', '2026-12-02');
  assert.deepEqual(fridayDates, ['2026-12-04']);
});

test('venueMatching includes verified Venetian, PokerGO Studio, Maryland Live, Champions Club, TCH Las Colinas, and Hard Rock Cincinnati aliases', () => {
  const src = read('src/lib/poker-near-me/venueMatching.js');
  for (const alias of [
    'Venetian Las Vegas',
    'PokerGO Studio at ARIA Resort & Casino',
    'Maryland Live Casino',
    'Champions Club Texas',
    'Texas Card House Las Colinas',
    'Hard Rock Cincinnati',
  ]) {
    assert.ok(src.includes(alias), `venueMatching.js missing verified alias: ${alias}`);
  }
});

test('live-tables API fails closed with 400 on invalid params, recomputes counts under ?game=, and preserves truth contract in ?compact=1', () => {
  const src = read('pages/api/poker/live-tables.js');
  assert.match(src, /Invalid state parameter/);
  assert.match(src, /Invalid bbox parameter/);
  assert.match(src, /Invalid venue_id parameter/);
  assert.match(src, /Invalid limit parameter/);
  assert.match(src, /matchedGames\.reduce\(/);
  assert.match(src, /live_count_known:\s*knownLive/);
  assert.match(src, /is_simulated:\s*Boolean\(v\.is_simulated\)/);
});

test('series API validates strict numeric id, clamps limit, protects findVenueId against bogus substring matches, and reconciles single-ID responses', () => {
  const src = read('pages/api/poker/series.js');
  assert.match(src, /const numericId = \/\^\\d\+\$\/\.test\(idStr\)/);
  assert.match(src, /Math\.max\(1,\s*Math\.min\(parseInt\(limit,\s*10\)/);
  assert.match(src, /raw\.length < 4/);
  assert.match(src, /const canonicalTitle = decodedSeriesName \|\| decodedName/);
  assert.match(src, /const \{ data: psTwinRows, error: psTwinError \}/);
  assert.doesNotMatch(src, /eq\('series_uid',\s*tsRow\.series_uid\)\.maybeSingle\(\)/);
});

test('bankroll venue-summary API enforces SESSION_CATEGORIES, is_revision=false, integer cents, and paginated reads', () => {
  const src = read('pages/api/bankroll/venue-summary.js');
  assert.match(src, /SESSION_CATEGORIES/);
  assert.match(src, /entryCents/);
  assert.match(src, /centsToDollars/);
  assert.match(src, /fetchAllRows/);
  assert.match(src, /\.eq\('is_revision',\s*false\)/);
  assert.match(src, /\.in\('category',\s*SESSION_CATEGORIES\)/);
  assert.match(src, /winRatePct:\s*0/);
});

test('admin venue-reports API honors is_admin + roles, fails closed on invalid status/patch, clamps hours to 50 chars, guards closed reports, and closes live_help_tickets', () => {
  const src = read('pages/api/admin/venue-reports.js');
  assert.match(src, /!profile\.is_admin && !isRoleAdmin/);
  assert.match(src, /ALLOWED_PATCH_FIELDS.*address:\s*180/s);
  assert.match(src, /hours_weekday:\s*50/);
  assert.match(src, /hours_weekend:\s*50/);
  assert.match(src, /status\(409\)/);
  assert.match(src, /live_help_tickets/);
  assert.match(src, /ticket_id/);
  assert.match(src, /Invalid apply_venue_patch/);
});

test('scraper-health, search-telemetry, and daily-tournaments enforce null-safe ordering, error checks, phone redaction, and consistent schemas', () => {
  const health = read('pages/api/poker/scraper-health.js');
  assert.match(health, /\.not\('scrape_timestamp',\s*'is',\s*null\)/);
  assert.match(health, /nullsFirst:\s*false/);
  assert.match(health, /\.eq\('is_active',\s*true\)/);
  assert.match(health, /Array\.isArray\(v\?\.games_offered\)\s*&&\s*v\.games_offered\.length > 0/);
  assert.match(health, /tournRes\?\.error/);
  assert.match(health, /seriesRes\?\.error/);
  assert.match(health, /toursRes\?\.error/);

  const telemetry = read('pages/api/poker/search-telemetry.js');
  assert.match(telemetry, /typeof body\.result_count !== 'boolean'/);
  assert.match(telemetry, /\\\(\\d\{3\}\\\)/);

  const daily = read('pages/api/poker/daily-tournaments.js');
  const stateCountMatches = daily.match(/stateCounts:\s*\{\}/g) || [];
  assert.ok(stateCountMatches.length >= 4, `Expected >=4 error/empty stateCounts:{} in daily-tournaments.js, found ${stateCountMatches.length}`);
});

test('embed widget isolates CSP in next.config.js and never leaks unrelated casino tables onto home games', () => {
  const nextCfg = read('next.config.js');
  assert.match(nextCfg, /source:\s*'\/embed\/:path\*'/);
  assert.match(nextCfg, /frame-ancestors 'self' https: http:/);

  const embed = read('pages/embed/poker-venue/[slug].js');
  assert.doesNotMatch(embed, /setHeader\('Content-Security-Policy'/);
  assert.match(embed, /isNumericId/);
  assert.match(embed, /String\(lv\.venue_id\)\s*===\s*String\(v\.id\)/);
  assert.match(embed, /home_game_\$\{v\.id\}/);
});

test('compare page avoids bundling 925KB snapshot into client JS, exposes real amenities, empty-state recovery, and telemetry', () => {
  const compare = read('pages/hub/poker-near-me/compare.js');
  assert.doesNotMatch(compare, /import\s+directorySnapshot\s+from/);
  assert.match(compare, /getServerSideProps/);
  assert.match(compare, /extractVenueAmenities/);
  assert.match(compare, /Restore Featured Rooms/);
  assert.match(compare, /compare_opened/);
  assert.match(compare, /Number\(t\.buy_in\)\s*>\s*0/);
});

test('frontend PNM components reset cross-venue state, sort trends chronologically, support mobile scroll, sync HomeMarketBar, and wire tour/series itineraries', () => {
  const gso = read('src/components/poker-near-me/GlobalSearchOverlay.jsx');
  assert.match(gso, /intent\.buyIn\s*=\s*\{\s*minBuyIn:\s*null,\s*maxBuyIn:\s*Number\(smartParsed\.maxBuyin\)/);
  assert.match(gso, /gf === 'MIXED' \? 'Mixed'/);
  assert.match(gso, /savedSearchRef\.current\?\.query === submittedRaw/);
  // 2026-12-30: this pinned 'zero_results' here, which writes a second demand
  // row for the empty search recordSearchGap has already counted.
  assert.match(gso, /event_type:\s*'search_executed'/);
  assert.match(gso, /recordSearchGap\(\{\s*surface: 'global-search'/);
  assert.doesNotMatch(gso, /event_type:[^\n]*zero_results/);
  assert.doesNotMatch(gso, /'GTD \$10K\+'/);
  assert.doesNotMatch(gso, /'Open 24 Hours'/);

  const badge = read('src/components/poker-near-me/VenuePersonalStatsBadge.jsx');
  assert.match(badge, /setSummary\(null\)/);
  assert.match(badge, /view=log-session&category=cash&venue_name=/);
  assert.match(badge, /execCommand\('copy'\)/);

  const trends = read('src/components/poker-near-me/VenueActivityTrendsChart.jsx');
  assert.match(trends, /setData\(null\)/);
  assert.match(trends, /orderedHours/);

  const mobileBar = read('src/components/poker-near-me/VenueMobileActionBar.jsx');
  assert.match(mobileBar, /grid-auto-columns:\s*minmax\(0, 1fr\)/);
  assert.doesNotMatch(mobileBar, /scrollbar-width:\s*none/);
  assert.match(mobileBar, /<Link href=\{bankrollHref\}/);

  const hmBar = read('src/components/poker-near-me/HomeMarketBar.jsx');
  assert.match(hmBar, /\[currentCity,\s*currentState,\s*savedHome\]/);

  const lobby = read('pages/hub/poker-near-me/lobby.js');
  assert.match(lobby, /setPodSearchVenues\(null\)/);
  assert.match(lobby, /activePod === 'nearme' \|\| activePod === 'search' \|\| activePod === 'livegames'\)\s*&&\s*\(\s*<HomeMarketBar/s);

  const itin = read('src/components/poker-near-me/FestivalItineraryBuilder.jsx');
  assert.match(itin, /surface = 'series_detail'/);
  assert.match(itin, /execCommand\('copy'\)/);

  const seriesPage = read('pages/hub/series/[id].js');
  assert.match(seriesPage, /url\.searchParams\.delete\('itinerary'\)/);

  const toursPage = read('pages/hub/tours/[code].js');
  assert.match(toursPage, /get\('itinerary'\)/);
  assert.match(toursPage, /events=\{srcEvents\}/);
  assert.match(toursPage, /surface="tour_detail"/);
  assert.match(toursPage, /url\.searchParams\.delete\('itinerary'\)/);
});

test('Python collector daemon and live canary retain ZoneInfo import, HTML boundary guarantee isolation, and scraper_health_public gate', () => {
  const daemon = read('scripts/tournament-schedule-daemon.py');
  assert.match(daemon, /^from zoneinfo import ZoneInfo$/m);
  assert.ok(daemon.includes("re.sub(r'<[^>]+>', ' | ', str(text))"));

  const canary = read('scripts/pnm_live_canary.py');
  assert.match(canary, /scraper_health_public/);
  assert.ok(canary.includes('fam not in ("PLO", "PLO8", "BIG_O", "LIMIT_OMAHA")'));
});

test('venue detail slug routes resolve canonical numeric venue.id before sub-APIs and reviews API fails closed with 400 on non-numeric venue_id', () => {
  const venuePage = read('pages/hub/venues/[id].js');
  assert.match(venuePage, /venueId:\s*venue\?\.id != null \? String\(venue\.id\) : id/);
  assert.match(venuePage, /const routeId = queryId \|\| venueId;/);
  assert.match(venuePage, /const id = venue\?\.id != null\s*\n\s*\? String\(venue\.id\)/);

  const reviewsApi = read('pages/api/poker/reviews.js');
  const numericGuards = reviewsApi.match(/venue_id must be a numeric venue ID/g) || [];
  assert.ok(numericGuards.length >= 2, `Expected >=2 numeric venue_id 400 guards in reviews.js (POST & GET), found ${numericGuards.length}`);
});
