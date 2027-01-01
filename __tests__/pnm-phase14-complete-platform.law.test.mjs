import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildSeriesIcs, buildGoogleCalendarUrl, buildSingleEventIcs } from '../src/lib/poker-near-me/calendarExport.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 14 Law 1: tournament-schedule-daemon invokes live run_enrichment_pass(dry_run=False), reads every saved event page in order, and uses ordered pagination', () => {
  const src = read('scripts/tournament-schedule-daemon.py');
  assert.match(src, /run_enrichment_pass\(dry_run=False\)/, 'post-cycle enrichment must run LIVE (dry_run=False), never passing session_mgr as dry_run');
  assert.doesNotMatch(src, /run_enrichment_pass\(session_mgr\)/, 'must not pass truthy session_mgr into dry_run parameter');
  // The first version matched a page to a row by name and saved nothing for a month.
  assert.match(src, /rec\["best_scrape_url"\] = urllib\.parse\.urljoin\("https:\/\/www\.pokeratlas\.com", href\)/, 'each calendar row keeps its own event link');
  assert.match(src, /&order=id\.asc&limit=1000&offset=\{offset\}/, 'the late registration pass reads every page of saved events in order');
  assert.match(src, /if read >= 20 and matched == 0:/, 'a pass that recognises nothing is reported as a failure');
  assert.match(src, /is_active=eq\.true&order=id\.asc&limit=1000&offset=/, 'load_missing_venues must use deterministic order=id.asc pagination');
});

test('Phase 14 Law 2: daily-tournaments API compact projection preserves bounty_amount', () => {
  const api = read('pages/api/poker/daily-tournaments.js');
  assert.match(api, /bounty_amount:\s*t\.bounty_amount\s*\?\?\s*null/, 'compact daily-tournaments projection must preserve bounty_amount');
});

test('Phase 14 Law 3: calendarExport preserves venue_name fallback and exports buildSingleEventIcs wired on series/[id].js', () => {
  const series = { id: 's1', name: 'Spring Classic', venue_name: 'Bellagio', city: 'Las Vegas', state: 'NV', start_date: '2026-12-20', end_date: '2026-12-25' };
  const ics = buildSeriesIcs(series);
  assert.match(ics, /LOCATION:Bellagio\\, Las Vegas\\, NV/, 'buildSeriesIcs must preserve venue_name when venue is absent');
  const gcal = buildGoogleCalendarUrl(series);
  assert.match(gcal, /location=Bellagio/, 'buildGoogleCalendarUrl must preserve venue_name');

  const evIcs = buildSingleEventIcs({ id: 7, event_number: 7, event_name: 'Main Event', buy_in: 1100, guaranteed: 500000, start_date: '2026-12-22', game_type: 'NLH' }, series);
  assert.match(evIcs, /BEGIN:VEVENT/, 'buildSingleEventIcs must return valid VEVENT');
  assert.match(evIcs, /SUMMARY:\$1\\,100 Main Event - Spring Classic/, 'buildSingleEventIcs must include buy-in, event name, and series');
  assert.match(evIcs, /LOCATION:Bellagio\\, Las Vegas\\, NV/, 'buildSingleEventIcs must include series venue location');

  const seriesPage = read('pages/hub/series/[id].js');
  assert.match(seriesPage, /data-testid="series-event-export-ics"/, 'series detail page must expose per-event Add Event To Calendar button');
  assert.match(seriesPage, /buildSingleEventIcs/, 'series detail page must import and invoke buildSingleEventIcs');
});

test('Phase 14 Law 4: events-calendar applies dayOfWeek filter to mapEvents & selectedCalEvents and attaches detailUrl on map markers', () => {
  const cal = read('pages/hub/events-calendar.js');
  assert.match(cal, /}, \[events, dayOfWeek\]\);/, 'mapEvents must depend on and filter by dayOfWeek');
  assert.match(cal, /detailUrl,/, 'mapEvents markers must attach detailUrl for direct navigation');
  assert.match(cal, /}, \[selectedDateData, selectedCalDate, dayOfWeek\]\);/, 'selectedCalEvents must depend on and filter by dayOfWeek');
});

test('Phase 14 Law 5: tours/[code].js shows event filter bar whenever srcEvents.length > 1', () => {
  const tour = read('pages/hub/tours/[code].js');
  assert.match(tour, /\{srcEvents\.length > 1 && \(/, 'tour schedule filter bar must show whenever more than 1 event exists');
});

test('Phase 14 Law 6: daily-tournaments ships Subscribe Live Feed webcal link, Track In Bankroll tray CTA, Stack-Depth badge, and Bounty badge', () => {
  const daily = read('pages/hub/daily-tournaments.js');
  assert.match(daily, /data-testid="daily-subscribe-feed-link"/, 'Session Plan tray must expose Subscribe Live Feed webcal link');
  assert.match(daily, /webcal:\/\/smarter\.poker\/api\/poker\/calendar-feed\?/, 'Subscribe Live Feed must target live /api/poker/calendar-feed');
  assert.match(daily, /data-testid="daily-plan-bankroll-link"/, 'Session Plan tray must expose Track In Bankroll link');
  assert.match(daily, /data-testid="daily-stack-depth"/, 'TournamentCard must render Stack-Depth playability badge');
  assert.match(daily, /data-testid="daily-bounty-badge"/, 'TournamentCard must render Bounty badge when bounty_amount > 0');
});

test('Phase 14 Law 7: pnm_playwright_smoke.mjs verifies both Desktop (1280x900) and Mobile (390x844) viewports with zero horizontal overflow', () => {
  const smoke = read('scripts/pnm_playwright_smoke.mjs');
  assert.match(smoke, /width:\s*390,\s*height:\s*844/, 'smoke verifier must test 390x844 mobile viewport');
  assert.match(smoke, /mobileOverflows/, 'smoke verifier must track and fail on mobile horizontal overflow');
});
