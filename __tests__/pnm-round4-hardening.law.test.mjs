import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  parseVenueHoursRange,
  getVenueOpenStatus,
} from '../src/lib/poker-near-me/openNow.mjs';
import {
  inferCurrencyForEvent,
  formatPokerMoney,
} from '../src/lib/poker-near-me/currencyFormat.mjs';
import {
  resolveNicknameQuery,
  parseSmartDiscoveryQuery,
} from '../src/lib/poker-near-me/smartSearch.mjs';
import { computePokerPassport } from '../src/lib/poker-near-me/passport.mjs';
import {
  normalizeTournamentGuarantee,
  detectItineraryConflicts,
  buildItineraryIcs,
} from '../src/lib/poker-near-me/tournamentValue.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8');

test('openNow parses 24h, daytime, overnight ranges and computes timezone-aware status', () => {
  assert.equal(parseVenueHoursRange('24 Hours').is24Hours, true);
  assert.equal(parseVenueHoursRange('Open 24/7').is24Hours, true);

  const overnight = parseVenueHoursRange('10:00 AM - 2:00 AM');
  assert.equal(overnight.overnight, true);
  assert.equal(overnight.openMin, 600);
  assert.equal(overnight.closeMin, 120);

  // 2026-12-02T22:00:00Z = 2:00 PM PST (America/Los_Angeles)
  const sampleNow = new Date('2026-12-02T22:00:00Z');
  const openRoom = getVenueOpenStatus({ timezone: 'America/Los_Angeles', hours_weekday: '10:00 AM - 2:00 AM' }, sampleNow);
  assert.equal(openRoom.state, 'open');
  assert.equal(openRoom.label, 'Open Now');

  // Closing within 30m: 2026-12-02T22:00:00Z = 2:00 PM PST, closes at 2:30 PM
  const closingSoon = getVenueOpenStatus({ timezone: 'America/Los_Angeles', hours_weekday: '9:00 AM - 2:30 PM' }, sampleNow);
  assert.equal(closingSoon.state, 'closing_soon');
  assert.match(closingSoon.label, /Closes In 30m/);

  // 24-hour casino
  const casino24 = getVenueOpenStatus({ timezone: 'America/Los_Angeles', hours_weekday: '24 Hours' }, sampleNow);
  assert.equal(casino24.state, 'open_24h');
  assert.equal(casino24.label, 'Open 24 Hours');

  // Missing hours never fabricates open/closed
  const unknown = getVenueOpenStatus({ timezone: 'America/Los_Angeles' }, sampleNow);
  assert.equal(unknown.state, 'unknown');
  assert.equal(unknown.label, null);
});

test('currencyFormat resolves international stops (CAD/EUR/GBP/AUD/USD) cleanly', () => {
  assert.equal(inferCurrencyForEvent({ city: 'Montreal', country: 'Canada' }), 'CAD');
  assert.equal(inferCurrencyForEvent({ name: 'EPT Barcelona Main Event', city: 'Barcelona' }), 'EUR');
  assert.equal(inferCurrencyForEvent({ city: 'London', country: 'UK' }), 'GBP');
  assert.equal(inferCurrencyForEvent({ city: 'Melbourne', country: 'Australia' }), 'AUD');
  assert.equal(inferCurrencyForEvent({ city: 'Las Vegas', state: 'NV' }), 'USD');

  assert.equal(formatPokerMoney(1100, { currency: 'CAD' }), 'CA$1,100');
  assert.equal(formatPokerMoney(5300, { currency: 'EUR' }), '€5,300');
  assert.equal(formatPokerMoney(1500000, { currency: 'USD', compact: true }), '$1.5M');
  assert.equal(formatPokerMoney(0), 'Free');
});

test('smartSearch resolves room nicknames and natural-language filter intents', () => {
  assert.equal(resolveNicknameQuery('the bike').resolved, 'Parkwest Bicycle Casino');
  assert.equal(resolveNicknameQuery('TCH').resolved, 'Texas Card House');
  assert.equal(resolveNicknameQuery('Lodge').resolved, 'The Lodge Card Club');

  const parsed = parseSmartDiscoveryQuery('PLO tournaments under $150 $10K GTD open 24 hours');
  assert.equal(parsed.gameFamily, 'PLO');
  assert.equal(parsed.maxBuyin, 150);
  assert.equal(parsed.minGuaranteed, 10000);
  assert.equal(parsed.open24h, true);
  assert.equal(parsed.tournamentIntent, true);
});

test('computePokerPassport aggregates rooms, states, and milestone badges accurately', () => {
  const passport = computePokerPassport([
    { venue_id: 1, venue_name: 'Bellagio', state: 'NV' },
    { venue_id: 1, venue_name: 'Bellagio', state: 'NV' },
    { venue_id: 2, venue_name: 'The Lodge', state: 'TX' },
    { venue_id: 3, venue_name: 'Commerce', state: 'CA' },
    { venue_id: 4, venue_name: 'Borgata', state: 'NJ' },
    { venue_id: 5, venue_name: 'Hard Rock', state: 'FL' },
  ]);
  assert.equal(passport.totalCheckins, 6);
  assert.equal(passport.uniqueRooms, 5);
  assert.equal(passport.uniqueStates, 5);
  assert.deepEqual(passport.statesList, ['CA', 'FL', 'NJ', 'NV', 'TX']);
  const earnedIds = passport.badges.filter((b) => b.earned).map((b) => b.id);
  assert.ok(earnedIds.includes('first-table'));
  assert.ok(earnedIds.includes('grinder-5'));
  assert.ok(earnedIds.includes('road-warrior'));
  assert.ok(earnedIds.includes('coast-to-coast'));
});

test('normalizeTournamentGuarantee repairs $1K Gtd buy-in echoes and itinerary detects conflicts & builds ICS', () => {
  // Exact live production bug: buy_in=60, guaranteed=60 on "$1K Gtd. NLH" -> 1000
  assert.equal(normalizeTournamentGuarantee(60, 60, '$1K Gtd. NLH'), 1000);
  assert.equal(normalizeTournamentGuarantee(null, 200, '$25K Guaranteed Deepstack'), 25000);
  assert.equal(normalizeTournamentGuarantee(60, 60, 'Daily NLH'), null);
  assert.equal(normalizeTournamentGuarantee(10000, 200, 'Daily NLH'), 10000);

  const conflicts = detectItineraryConflicts([
    { id: 'e1', event_name: 'Event #1 Flight A', start_date: '2026-12-10', start_time: '11:00 AM', buy_in: 400 },
    { id: 'e2', event_name: 'Event #2 PLO', start_date: '2026-12-10', start_time: '12:00 PM', buy_in: 600 },
    { id: 'e3', event_name: 'Event #3 Bounty', start_date: '2026-12-11', start_time: '2:00 PM', buy_in: 300 },
  ]);
  assert.equal(conflicts.hasConflicts, true);
  assert.equal(conflicts.conflictPairs.length, 1);

  const ics = buildItineraryIcs('WPT World Championship', [
    { id: 'e1', event_name: 'Event #1', start_date: '2026-12-10', start_time: '11:00 AM', buy_in: 400, venue_name: 'Wynn Las Vegas' },
  ]);
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /BEGIN:VEVENT\r\n/);
  assert.match(ics, /END:VCALENDAR\r\n$/);
});

test('Round 4 APIs, UI wiring, offline read, itinerary, passport, ops health & E2E remain wired', () => {
  const seriesApi = read('pages/api/poker/series.js');
  assert.match(seriesApi, /venue_id:\s*resolvedVenueId/);
  assert.match(seriesApi, /venue_slug:/);
  assert.match(seriesApi, /'9999-99-99'/);

  const liveTablesApi = read('pages/api/poker/live-tables.js');
  assert.match(liveTablesApi, /matchesCanonicalGameFilter/);
  assert.match(liveTablesApi, /total_venues_matching/);
  assert.match(liveTablesApi, /limit_applied/);

  const dailyApi = read('pages/api/poker/daily-tournaments.js');
  assert.match(dailyApi, /normalizeTournamentGuarantee/);

  const healthApi = read('pages/api/poker/scraper-health.js');
  assert.match(healthApi, /catalog_collectors/);

  const venuePage = read('pages/hub/venues/[id].js');
  assert.match(venuePage, /readPnmOfflineCache/);
  assert.match(venuePage, /VenueOfflineBanner/);
  assert.match(venuePage, /VenueMobileActionBar/);
  assert.match(venuePage, /getClockedOpenStatus/);

  const seriesPage = read('pages/hub/series/[id].js');
  assert.match(seriesPage, /FestivalItineraryBuilder/);
  assert.match(seriesPage, /formatPokerMoney/);

  const tourPage = read('pages/hub/tours/[code].js');
  assert.match(tourPage, /FestivalItineraryBuilder/);
  assert.match(tourPage, /formatPokerMoney/);

  const gso = read('src/components/poker-near-me/GlobalSearchOverlay.jsx');
  assert.match(gso, /resolveNicknameQuery/);
  assert.match(gso, /gso-quick-filter-chips/);

  const podSearch = read('src/components/poker-near-me/lobby/PodVenueSearchEngine.jsx');
  assert.match(podSearch, /pnm-desert-fallback-links/);
  assert.match(podSearch, /\/hub\/home-games/);
  assert.match(podSearch, /\/hub\/club-arena/);

  const favPanel = read('src/components/poker-near-me/FavoritesTabPanel.jsx');
  assert.match(favPanel, /PokerPassportCard/);
  assert.match(favPanel, /readPnmOfflineCache/);

  const alerts = read('src/components/poker-near-me/TournamentAlerts.jsx');
  assert.match(alerts, /fetch\('\/api\/poker\/tournament-alerts'/);
  assert.match(alerts, /\[10, 25, 50, 100, 150\]/);
  assert.match(alerts, /<MatchCalendarLinks event=\{t\}/);
  assert.match(alerts, /const href = calendarLinkForMatch\(event\)/);
  assert.match(alerts, /href=\{href\}/);
  assert.match(alerts, /buildWebcalFeedUrl\(href\)/);
  const alertWindow = read('src/lib/poker-near-me/alertWindow.mjs');
  assert.match(alertWindow, /tournamentSelectionQuery\(\[event\]\)/);
  assert.match(alertWindow, /\/api\/poker\/calendar-feed\?day=all&/);
  assert.doesNotMatch(alerts, /calendar-feed\?venue_id=/, 'a single match must never subscribe the entire room');

  const healthUi = read('src/components/poker-near-me/ScraperHealthDashboard.jsx');
  assert.match(healthUi, /document\.hidden/);
  assert.match(healthUi, /catalog-collectors-health/);
  assert.match(healthUi, /aria-expanded=\{showMetrics\}/);

  const reportModal = read('src/components/poker-near-me/ReportGameModal.jsx');
  assert.match(reportModal, /Please Sign In To Report A Live Game/);

  const e2eSpec = read('e2e/pnm-round4-smoke.spec.ts');
  assert.match(e2eSpec, /venue-mobile-action-bar/);
  const pwConfig = read('playwright.config.ts');
  assert.match(pwConfig, /pnm-round4-smoke/);
});
