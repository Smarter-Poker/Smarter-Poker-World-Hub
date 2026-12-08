import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  classifyTournamentStructureSpeed,
  parseTournamentFeePct,
  sanitizePublicTournamentRow,
} from '../src/lib/poker-near-me/dailyTournamentData.mjs';
import { flattenDailyTournamentPayload } from '../src/lib/poker-near-me/discoverySearch.mjs';
import { parseSmartDiscoveryQuery } from '../src/lib/poker-near-me/smartSearch.mjs';
import {
  buildVenueNavigationLinks,
  extractVenueAmenities,
  fitsBankroll,
} from '../src/lib/poker-near-me/tournamentValue.mjs';
import { TRAVEL_HUB_PRESETS } from '../src/lib/poker-near-me/homeMarket.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('daily-tournaments sanitizer strips internal scraper columns and computes decision metrics', () => {
  const clean = sanitizePublicTournamentRow({
    id: 'row-1',
    tournament_name: '$120+$30 $5K Gtd NLH',
    buy_in: 150,
    guaranteed: 5000,
    starting_stack: 25000,
    level_duration_minutes: 30,
    scrape_html_hash: 'deadbeef'.repeat(8),
    scrape_batch_id: '00000000-0000-4000-8000-000000000000',
    scrape_timestamp: '2026-12-02T00:00:00Z',
    scrape_source: 'pokeratlas',
    human_verified: false,
    data_quality: 'scraped_verified',
  });

  assert.equal('scrape_html_hash' in clean, false);
  assert.equal('scrape_batch_id' in clean, false);
  assert.equal('scrape_timestamp' in clean, false);
  assert.equal('scrape_source' in clean, false);
  assert.equal('human_verified' in clean, false);
  assert.equal('data_quality' in clean, false);
  assert.equal(clean.fee_pct, 20);
  assert.equal(clean.entries_to_cover, 34);
  assert.equal(clean.structure_speed, 'Deepstack');

  assert.equal(parseTournamentFeePct(400, '$350+$50 NLH'), 12.5);
  assert.equal(classifyTournamentStructureSpeed(15000, 10), 'Hyper-Turbo');
  assert.equal(classifyTournamentStructureSpeed(15000, 15), 'Turbo');
  assert.equal(classifyTournamentStructureSpeed(20000, 20), 'Standard');
});

test('flattenDailyTournamentPayload prefers flat tournaments array and preserves legacy byTimeSlot', () => {
  assert.deepEqual(
    flattenDailyTournamentPayload({ tournaments: [{ id: 1 }, { id: 2 }] }),
    [{ id: 1 }, { id: 2 }],
  );
  assert.deepEqual(
    flattenDailyTournamentPayload({ byTimeSlot: { morning: [{ id: 3 }], evening: [{ id: 4 }] } }),
    [{ id: 3 }, { id: 4 }],
  );
});

test('natural-language smartSearch extracts day, corridor, state, game, and buy-in intent', () => {
  const q1 = parseSmartDiscoveryQuery('PLO tonight near Miami');
  assert.equal(q1.gameFamily, 'PLO');
  assert.equal(q1.dayIntent, 'tonight');
  assert.equal(q1.corridor, 'South Florida');
  assert.equal(q1.stateCode, 'FL');

  const q2 = parseSmartDiscoveryQuery('NLH tourney under $200 in Vegas Saturday');
  assert.equal(q2.gameFamily, 'NLH');
  assert.equal(q2.maxBuyin, 200);
  assert.equal(q2.dayIntent, 'Saturday');
  assert.equal(q2.corridor, 'Las Vegas');
  assert.equal(q2.stateCode, 'NV');
  assert.equal(q2.tournamentIntent, true);
});

test('bankroll fit, venue amenities, ride-share links, and travel hub presets work deterministically', () => {
  const fit = fitsBankroll(200, 12000, 'mtt');
  assert.equal(fit.fits, true);
  assert.equal(fit.buyInMultiple, 60);

  const stretch = fitsBankroll(500, 5000, 'cash');
  assert.equal(stretch.fits, false);
  assert.equal(stretch.recommendedMinBankroll, 12500);

  const amenities = extractVenueAmenities({
    venue_type: 'poker_club',
    state: 'TX',
    hours_weekday: 'Open 24/7',
    poker_tables: 30,
    commander_venue_id: 'cmd-1',
    has_tournaments: true,
  });
  const ids = amenities.map((a) => a.id);
  assert.ok(ids.includes('open_24_7'));
  assert.ok(ids.includes('time_rake'));
  assert.ok(ids.includes('large_room'));
  assert.ok(ids.includes('commander_live'));

  const nav = buildVenueNavigationLinks({ name: 'Bellagio', latitude: 36.1126, longitude: -115.1767 });
  assert.ok(nav.googleMaps.includes('36.1126'));
  assert.ok(nav.uber.includes('m.uber.com'));
  assert.ok(nav.lyft.includes('lyft.com'));

  assert.ok(TRAVEL_HUB_PRESETS.length >= 6);
  assert.ok(TRAVEL_HUB_PRESETS.some((p) => p.id === 'las-vegas' && p.state === 'NV'));
});

test('Round 5 APIs enforce payload budgets, venue linking, auth/MFA guards, and privacy', () => {
  const dailyApi = read('pages/api/poker/daily-tournaments.js');
  assert.match(dailyApi, /sanitizePublicTournamentRow/);
  assert.match(dailyApi, /include_groups/);
  assert.match(dailyApi, /stateCounts/);

  const liveApi = read('pages/api/poker/live-tables.js');
  assert.match(liveApi, /VENUE_META_BY_CORE/);
  assert.match(liveApi, /parseBoundingBox/);
  assert.match(liveApi, /compactMode/);
  assert.match(liveApi, /venue_slug:/);

  const seriesApi = read('pages/api/poker/series.js');
  assert.match(seriesApi, /normalizeVenueName/);
  assert.match(seriesApi, /if \(!entry\.series_name && entry\.name\)/);

  const scraperHealth = read('pages/api/poker/scraper-health.js');
  assert.match(scraperHealth, /directoryHygiene/);
  assert.match(scraperHealth, /if \(access\.authorized\)/);

  const bankrollVenue = read('pages/api/bankroll/venue-summary.js');
  assert.match(bankrollVenue, /guardBankrollRequest/);
  assert.match(bankrollVenue, /private, no-store/);

  const adminReports = read('pages/api/admin/venue-reports.js');
  assert.match(adminReports, /requirePlatformAdmin/);
  assert.match(adminReports, /requireMfaEnrolled/);
  assert.match(adminReports, /private, no-store/);

  const telemetryApi = read('pages/api/poker/search-telemetry.js');
  assert.match(telemetryApi, /ALLOWED_EVENTS/);
  assert.match(telemetryApi, /\[redacted\]/);
});

test('Round 5 UI surfaces, embed widget, compare page, and PWA catalog caching are wired end-to-end', () => {
  const venuePage = read('pages/hub/venues/[id].js');
  assert.match(venuePage, /VenuePersonalStatsBadge/);
  assert.match(venuePage, /VenueActivityTrendsChart/);

  const seriesPage = read('pages/hub/series/[id].js');
  assert.match(seriesPage, /get\('itinerary'\)/);

  const itinComp = read('src/components/poker-near-me/FestivalItineraryBuilder.jsx');
  assert.match(itinComp, /Copy Crew Share Link/);

  const mobileBar = read('src/components/poker-near-me/VenueMobileActionBar.jsx');
  assert.match(mobileBar, /navLinks\?\.uber/);

  const lobbyPage = read('pages/hub/poker-near-me/lobby.js');
  assert.match(lobbyPage, /HomeMarketBar/);

  const searchOverlay = read('src/components/poker-near-me/GlobalSearchOverlay.jsx');
  assert.match(searchOverlay, /parseSmartDiscoveryQuery/);

  const embedPage = read('pages/embed/poker-venue/[slug].js');
  assert.doesNotMatch(embedPage, /frame-ancestors \*/);
  assert.match(embedPage, /Powered By Smarter\.Poker/);

  const comparePage = read('pages/hub/poker-near-me/compare.js');
  assert.match(comparePage, /resolveCompareVenues/);
  assert.match(comparePage, /aria-live="polite"/);

  const nextCfg = read('next.config.js');
  assert.match(nextCfg, /pnm-offline-catalog/);
  assert.match(nextCfg, /source:\s*'\/embed\/:path\*'/);
  assert.match(nextCfg, /frame-ancestors 'self' https: http:/);
});
