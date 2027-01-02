/**
 * Poker Near Me — Frontend UI, Wiring & UX Hardening Law Tests (2026-12-01).
 *
 * Permanently locks down every frontend bug, dead button, auth omission, and
 * field mismatch fixed in the Wave 2 deep audit so none of them can regress:
 *   1. Venue "Report A Game" sends Bearer Authorization + prompts sign-in cleanly
 *   2. Venue Check-In always clears checkinSubmitting in finally & rolls back on error
 *   3. Venue "Post Update" attaches Bearer Authorization and gates public display on admin
 *   4. Venue ?action=review unhides quiet reviews section & bumps reviewOpenRequest
 *   5. Venue Commander waitlist polling gated on venue?.commander_enabled + document.hidden
 *   6. SeasonalCalendar defaults to index 0 (current month), reads series_type / main_event_buyin / main_event_guaranteed
 *   7. Lobby merges home_groups, passes venues to TournamentAlerts, fixes inverted daily loading check,
 *      wires SeasonalCalendar onEventClick, and links saved series/tours directly to detail pages
 *   8. GlobalSearchOverlay merges home_groups in collectSearchVenuePages
 *   9. LocationEnableModal manual entry focuses real search inputs (never nonexistent .sidebar-search-input)
 *  10. MapTabPanel radius options match supported 150-mile max
 *  11. FavoritesTabPanel & VenuesTabPanel keep tour/series favorites unified & link directly
 *  12. Series & Tour detail Follow handlers read canonical smarter-poker-auth & roll back on failure
 *  13. DailyTournamentsTabPanel links venues, guards pokerAtlasUrl, excludes null buy-ins from Max Buy-In
 *  14. CityTripPlanner matches followed rooms by city AND state
 *  15. TournamentAlerts hydrates localStorage in useEffect (no SSR hydration mismatch)
 *  16. NewSeriesVenueCard uses word-boundary tour matching & omits $0 "Free Main"
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Venue detail page fixes Report A Game auth, Check-In lock/rollback, Post Update gating, and ?action=review', () => {
  const src = read('pages/hub/venues/[id].js');
  assert.match(src, /var reportToken = getAccessToken\(\);/, 'Report A Game reads canonical access token');
  assert.match(src, /'Authorization': 'Bearer ' \+ reportToken/, 'Report A Game sends Authorization header');
  assert.match(src, /finally\s*\{\s*setCheckinSubmitting\(false\);/, 'Check-In always resets checkinSubmitting in finally');
  assert.match(src, /setHasCheckedIn\(false\);\s*setCheckinConfirm\(false\);/, 'Check-In rolls back optimistic state on error');
  assert.match(src, /canPostOfficialUpdate/, 'Post Update button is gated on authorized admin role');
  assert.match(src, /action === 'review'[\s\S]{0,200}setReviewOpenRequest/, '?action=review bumps reviewOpenRequest');
  assert.match(src, /if \(!id \|\| !venue\?\.commander_enabled\) return;/, 'Commander waitlist polling is gated on commander_enabled');
});

test('SeasonalCalendar uses month index 0 and reads /api/poker/series field names', () => {
  const src = read('src/components/poker-near-me/SeasonalCalendar.jsx');
  assert.match(src, /useState\(0\)/, 'default expanded month is index 0 (current month)');
  assert.doesNotMatch(src, /useState\(today\.getMonth\(\)\)/, 'never passes calendar month 0..11 as loop index');
  assert.match(src, /e\.series_type \|\| e\.type \|\| e\.tour_type/, 'type filter reads series_type');
  assert.match(src, /e\.main_event_buyin \|\| e\.buy_in \|\| e\.buyin/, 'buy-in filter reads main_event_buyin');
  assert.match(src, /ev\.main_event_guaranteed \|\| ev\.total_guaranteed \|\| ev\.guaranteed/, 'GTD badge reads main_event_guaranteed / total_guaranteed');
});

test('Lobby and GlobalSearchOverlay merge home_groups and fix daily/alerts/calendar/favorites wiring', () => {
  const lobby = read('pages/hub/poker-near-me/lobby.js');
  assert.match(lobby, /Array\.isArray\(data\?\.home_groups\)/, 'lobby merges home_groups');
  assert.match(lobby, /if \(loading && dailyTournaments\.length === 0\)/, 'daily pod loading check is not inverted');
  assert.match(lobby, /<SeasonalCalendar[\s\S]{0,600}onEventClick=/, 'lobby SeasonalCalendar wires onEventClick');
  assert.match(lobby, /<TournamentAlerts dailyTournaments=\{dailyTournaments\} venues=\{venues\}/, 'lobby passes venues to TournamentAlerts');
  assert.match(lobby, /\/hub\/series\/\$\{encodeURIComponent\(rawId\)\}/, 'lobby favorites link directly to series detail');
  assert.match(lobby, /\/hub\/tours\/\$\{encodeURIComponent\(/, 'lobby favorites link directly to tour detail');

  const gso = read('src/components/poker-near-me/GlobalSearchOverlay.jsx');
  assert.match(gso, /Array\.isArray\(page\?\.home_groups\)/, 'GlobalSearchOverlay merges home_groups');
});

test('LocationEnableModal, MapTabPanel, FavoritesTabPanel, VenuesTabPanel, and Lobby pods are cleanly wired', () => {
  const tab = read('pages/hub/poker-near-me/[pnmTab].js');
  assert.doesNotMatch(tab, /\.sidebar-search-input/, 'dead .sidebar-search-input selector removed');

  const mapTab = read('src/components/poker-near-me/MapTabPanel.jsx');
  assert.doesNotMatch(mapTab, /value=\{200\}|value=\{250\}|value=\{500\}|value="Any"/, 'no-op radius options > 150 removed');

  const venuesTab = read('src/components/poker-near-me/VenuesTabPanel.jsx');
  assert.match(venuesTab, /const favKind = venue\.venue_type === 'series' \? 'series' : 'tour';/, 'tour cards use tour/series favorite namespace');

  const favTab = read('src/components/poker-near-me/FavoritesTabPanel.jsx');
  assert.match(favTab, /savedTourCodes/, 'FavoritesTabPanel surfaces saved tours');
  assert.match(favTab, /Compare Saved Rooms/, 'FavoritesTabPanel offers Compare Saved Rooms CTA');

  const podTours = read('src/components/poker-near-me/lobby/PodTours.jsx');
  assert.match(podTours, /const tourKey = t\.tour_code \|\| t\.id;/, 'PodTours uses canonical tour_code favorite key');
  assert.match(podTours, /scopeTourDirectory\(tours, tourState, tourSearch, null\)/, 'PodTours scopes each event to the state and query');
  assert.doesNotMatch(podTours, /t\.(regions|headquarters)/, 'a brand address cannot qualify an event');

  const podSeries = read('src/components/poker-near-me/lobby/PodSeries.jsx');
  assert.match(podSeries, /s\.series_name/, 'PodSeries searches series_name & venue fields');
});

test('Series/Tour follow rollback, DailyTournamentsTabPanel, CityTripPlanner, TournamentAlerts, and NewSeriesVenueCard invariants hold', () => {
  const seriesPage = read('pages/hub/series/[id].js');
  assert.match(seriesPage, /localStorage\.getItem\('smarter-poker-auth'\)/, 'series follow reads canonical smarter-poker-auth');
  assert.match(seriesPage, /rollbackFollow/, 'series follow rolls back on API failure');
  assert.match(seriesPage, /evt\.guarantee \|\| evt\.guaranteed/, 'series table GTD cell reads guarantee || guaranteed');

  const tourPage = read('pages/hub/tours/[code].js');
  assert.match(tourPage, /rollbackTourFollow/, 'tour follow rolls back on unauth or catch');
  assert.doesNotMatch(tourPage, /Live Schedule Scrape Pending/, 'internal scraper jargon removed from tour page');

  const dailyTab = read('src/components/poker-near-me/DailyTournamentsTabPanel.jsx');
  assert.match(dailyTab, /Number\(t\.buy_in\) > 0 && Number\(t\.buy_in\) <= Number\(dtMaxBuyin\)/, 'null buy-ins excluded from max buy-in filter');
  assert.match(dailyTab, /\/hub\/venues\/\$\{encodeURIComponent\(t\.venue_id\)\}/, 'daily tournament cards link to venue pages');
  assert.match(dailyTab, /\^https\?:\\\/\\\//, 'pokerAtlasUrl guarded against javascript: schemes');

  const planner = read('src/components/poker-near-me/CityTripPlanner.jsx');
  assert.match(planner, /placeState === checked\.state/, 'CityTripPlanner disambiguates followed rooms by state');

  const alerts = read('src/components/poker-near-me/TournamentAlerts.jsx');
  assert.match(alerts, /useState\(DEFAULT_ALERT_PREFS\)/, 'TournamentAlerts avoids SSR hydration mismatch');

  const seriesCard = read('src/components/poker-near-me/NewSeriesVenueCard.jsx');
  assert.match(seriesCard, /Number\(s\.main_event_buyin\) > 0/, 'NewSeriesVenueCard never renders Free Main for $0');
});
