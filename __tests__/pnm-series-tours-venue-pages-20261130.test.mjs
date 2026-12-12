/**
 * SERIES, TOURS AND VENUE PAGES TELL THE TRUTH ABOUT TIME (2026-11-30).
 *
 * The live audit of Poker Near Me on 2026-11-29 found these, each pinned
 * here against the defect it describes:
 *
 *   1. /hub/poker-series opened on a series that ended in December 2025,
 *      labelled every finished series "Scheduled", and stamped the page
 *      "Snapshot 2026-03-29" on a catalog scraped that night.
 *   2. Tour pages printed a bundled 2026 list with no year and no past marker,
 *      the schedule endpoint answered total_stops: 0 for LIPS and RGPS, LIPS
 *      was called a charity series, and the year was hard-wired.
 *   3. 55 of 57 upcoming series pages said "a TBD Main Event buy-in with
 *      competitive prize pools" while their events carried both figures.
 *   4. The venue page's Related Series block could never show anything, and
 *      a home game's tables were all filed under "Today".
 *
 * Every behavioural test here fails on the code before this change.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

import {
  latestSeriesDataTimestamp,
  matchesSeriesStatusFilter,
  orderSeriesSoonestFirst,
  seriesDirectoryToday,
  seriesStatus,
  SERIES_STATUS_LABELS,
} from '../src/lib/poker-near-me/seriesDirectory.mjs';
import { parseSeriesVenueId, seriesBelongsToVenue } from '../src/lib/poker-near-me/seriesVenueMatch.mjs';
import { seriesHeadlineFigures } from '../src/lib/poker-near-me/seriesHeadline.mjs';
import { buildSeriesFactKernel, buildSeriesPaaQuestions } from '../src/lib/poker-near-me/venueAeo.mjs';
import { homeGameDays, homeGameWeekSchedule, weekdayKeyInZone } from '../src/lib/poker-near-me/homeGameWeekSchedule.mjs';
import {
  formatTourStopDates,
  isTourStopLive,
  tourPageSchedule,
  tourSeasonLabel,
  tourStopRange,
  upcomingRegistryEvents,
} from '../src/lib/poker-near-me/tourStopCalendar.mjs';
import {
  databaseTourStops,
  tourScheduleSourceIdentity,
  tourStopIdentityKey,
} from '../src/lib/poker/tourSchedule.mjs';
import * as tourScheduleData from '../src/lib/poker-near-me/tourScheduleData.mjs';
import * as dailyTournamentData from '../src/lib/poker-near-me/dailyTournamentData.mjs';
import * as seriesRouteIdentity from '../src/lib/poker-near-me/seriesRouteIdentity.mjs';
import * as seriesWindow from '../src/lib/poker-near-me/seriesWindow.mjs';
import * as seriesDirectory from '../src/lib/poker-near-me/seriesDirectory.mjs';
import * as seriesVenueMatch from '../src/lib/poker-near-me/seriesVenueMatch.mjs';
import * as tourStopCalendar from '../src/lib/poker-near-me/tourStopCalendar.mjs';
import { serviceRoleKeyDoubleFor, isServiceRoleKeySpecifier } from './helpers/service-role-key-double.mjs';
// 2026-12-11 (security wave 2): routes resolve their server key through src/lib/server/serviceRoleKey.js;
// these suites run as a configured server.
const SERVICE_ROLE_KEY_DOUBLE = serviceRoleKeyDoubleFor();


const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const registry = JSON.parse(read('data/tour-source-registry.json'));

// ── A tiny PostgREST stand-in: chainable, thenable, filters on eq() only ──
function stubClient(tables) {
  return {
    from(table) {
      const eqs = [];
      const result = () => {
        const rows = (tables[table] || []).filter((row) => eqs.every(([k, v]) => String(row[k]) === String(v)));
        return { data: rows, error: null };
      };
      const builder = {
        select() { return builder; }, or() { return builder; }, in() { return builder; },
        order() { return builder; }, limit() { return builder; }, gte() { return builder; },
        lte() { return builder; }, ilike() { return builder; }, not() { return builder; },
        eq(key, value) { eqs.push([key, value]); return builder; },
        range(from, to) { const r = result(); return Promise.resolve({ data: r.data.slice(from, to + 1), error: null }); },
        maybeSingle() { const r = result(); return Promise.resolve({ data: r.data[0] || null, error: null }); },
        then(resolve, reject) { return Promise.resolve(result()).then(resolve, reject); },
      };
      return builder;
    },
  };
}

function loadHandler(file, globals) {
  const source = read(file)
    .replace(/^import\s[\s\S]*?from\s+['"][^'"]+['"];?[ \t]*$/gm, '')
    .replace(/export default async function /g, 'async function ')
    .replace(/export (async )?function /g, '$1function ');
  const context = vm.createContext({
    ...SERVICE_ROLE_KEY_DOUBLE,
    console: { warn() {}, log() {}, error() {} },
    process: { env: {} },
    URL, Intl, Date, Math, JSON, Promise, Set, Map, Number, String, Array, Object, Error, RegExp, Boolean,
    applyRateLimit: () => true, LIMITS: { read: {} }, reportApiError() {},
    ...globals,
  });
  vm.runInContext(`${source}\n;this.__handler = handler;`, context);
  return context.__handler;
}

async function call(handler, query) {
  let status = 200;
  let body = null;
  const headers = {};
  await handler({ method: 'GET', query, headers: {} }, {
    setHeader(k, v) { headers[k] = v; },
    status(code) { status = code; return this; },
    json(value) { body = value; return this; },
    get headersSent() { return body !== null; },
  });
  return { status, body: JSON.parse(JSON.stringify(body)), headers };
}

// ════════════════════════════════════════════════════════════════════════
// 1. The series directory
// ════════════════════════════════════════════════════════════════════════

test('a finished series is Completed, never "Scheduled", and the default view hides it', () => {
  const today = '2026-11-29';
  const finished = { start_date: '2025-12-03', end_date: '2025-12-07' };
  const running = { start_date: '2026-11-16', end_date: '2026-12-23' };
  const upcoming = { start_date: '2026-12-09', end_date: '2026-12-13' };
  const undated = {};
  assert.equal(seriesStatus(finished, today), 'completed');
  assert.equal(seriesStatus(running, today), 'live');
  assert.equal(seriesStatus(upcoming, today), 'upcoming');
  assert.equal(seriesStatus(undated, today), 'undated');
  assert.equal(SERIES_STATUS_LABELS.completed, 'Completed');
  assert.equal(matchesSeriesStatusFilter(finished, 'current', today), false);
  assert.equal(matchesSeriesStatusFilter(running, 'current', today), true);
  assert.equal(matchesSeriesStatusFilter(upcoming, 'current', today), true);
  assert.equal(matchesSeriesStatusFilter(finished, 'completed', today), true);
  assert.equal(matchesSeriesStatusFilter(finished, 'all', today), true);

  const page = read('pages/hub/poker-series.js');
  assert.doesNotMatch(page, />\s*Scheduled\s*</, 'no card falls through to "Scheduled"');
  assert.match(page, /useState\(DEFAULT_SERIES_STATUS_FILTER\)/, 'the default status is live-and-upcoming');
  assert.match(page, /'\/api\/poker\/series\?upcoming=true&limit=999'/, 'the default fetch asks for current and upcoming only');
  assert.match(page, /<option value="completed">/, 'finished series are one filter away');
});

test('the directory opens soonest first: running, then upcoming, then undated, then finished', () => {
  const rows = [
    { id: 'old', start_date: '2025-12-03', end_date: '2025-12-07' },
    { id: 'later', start_date: '2027-01-11', end_date: '2027-01-24' },
    { id: 'undated' },
    { id: 'running-long', start_date: '2026-11-16', end_date: '2026-12-23' },
    { id: 'soon', start_date: '2026-12-03', end_date: '2026-12-06' },
    { id: 'running-ends-today', start_date: '2026-11-25', end_date: '2026-11-29' },
    { id: 'recent', start_date: '2026-11-01', end_date: '2026-11-08' },
  ];
  assert.deepEqual(orderSeriesSoonestFirst(rows, '2026-11-29').map((r) => r.id), [
    'running-ends-today', 'running-long', 'soon', 'later', 'undated', 'recent', 'old',
  ]);
  const page = read('pages/hub/poker-series.js');
  assert.match(page, /compareSeriesSoonestFirst\(a, b, directoryToday\)/);
  assert.match(page, /orderSeriesSoonestFirst\(rows, today\)/, 'the server preview uses the same order');
});

test('the directory day is the Central calendar day, not the UTC one', () => {
  // 03:40 UTC on Nov 30 is the evening of Nov 29 in Chicago.
  assert.equal(seriesDirectoryToday(new Date('2026-11-30T03:40:00Z')), '2026-11-29');
  assert.equal(seriesDirectoryToday('2026-11-30T12:00:00Z'), '2026-11-30');
});

test('the freshness stamp is the newest scrape time, from both tables, never the fetch time', () => {
  assert.equal(latestSeriesDataTimestamp([
    { last_scraped: '2026-03-29T03:37:42.803202+00:00' },
    { last_scraped: '2026-11-30T02:09:40.357763+00:00' },
    { updated_at: '2026-11-30T02:13:25.626686' }, // a zoneless database UTC value
    { created_at: '2026-11-30T09:00:00Z' }, // creation is not freshness
  ]), '2026-11-30T02:13:25.626Z');
  assert.equal(latestSeriesDataTimestamp([{ created_at: '2026-11-30T09:00:00Z' }]), null);

  const page = read('pages/hub/poker-series.js');
  assert.doesNotMatch(page, /meta\?\.lastUpdated \|\| seriesPayload\?\.meta\?\.generatedAt/,
    'the request time is never shown as the data time');
  assert.match(page, /lastUpdated: latestSeriesDataTimestamp\(allData\)/);
  assert.doesNotMatch(page, /Snapshot \{freshnessLabel\}/);
});

function seriesApiHandler(tables) {
  const dataNs = { ...dailyTournamentData };
  return loadHandler('pages/api/poker/series.js', {
    createClient: () => stubClient(tables),
    seriesJson: [], seriesSourceRegistry: {}, allVenuesData: [],
    wsopEvents: {}, wptEvents: {}, wsopCEvents: {}, msptEvents: {}, rgpsEvents: {}, venetianEvents: {},
    buildVenueIndex: () => ({}), cleanScrapedCity: (city) => city,
    getTodayCST: () => '2026-11-29',
    ...seriesWindow, ...seriesDirectory, ...seriesVenueMatch, ...seriesRouteIdentity,
    decodeScrapedTournamentText: dataNs.decodeScrapedTournamentText,
    fetchAllRows: dataNs.fetchAllRows,
  });
}

const evidence = {
  data_quality: 'manual_research',
  source_url: 'https://example.com/series',
  scrape_timestamp: '2026-11-20T00:00:00Z',
};

test('the series API reports when poker_series rows were scraped, and scopes to one room', async () => {
  const handler = seriesApiHandler({
    tournament_series: [
      { id: 7, name: 'Legacy Classic', venue_name: 'Grand Hall', state: 'NV', start_date: '2026-12-01', end_date: '2026-12-04', last_scraped: '2026-03-29T03:37:42+00:00', ...evidence },
    ],
    poker_series: [
      { id: 1367, series_name: '2026 Aria Poker Open', venue_name: 'Aria Casino', state: 'NV', start_date: '2026-11-29', end_date: '2026-12-20', last_scraped: '2026-11-30T02:09:40+00:00', series_uid: 'aria', ...evidence },
      { id: 1396, series_name: 'PGT High Roller Series', venue_name: 'Aria Casino', state: 'NV', start_date: '2026-11-28', end_date: '2026-12-02', last_scraped: '2026-11-29T20:00:00+00:00', series_uid: 'pgt', ...evidence },
      { id: 1364, series_name: '2026 Orleans Winter Open', venue_name: 'The Orleans Casino', state: 'NV', start_date: '2026-11-27', end_date: '2026-12-20', last_scraped: '2026-11-29T21:00:00+00:00', series_uid: 'orleans', ...evidence },
    ],
    poker_events: [],
    poker_venues: [{ id: 2036, name: 'Aria Casino', state: 'NV' }],
  });

  const all = await call(handler, { upcoming: 'true', limit: '999' });
  assert.equal(all.status, 200);
  assert.equal(all.body.meta.lastUpdated, '2026-11-30T02:09:40.000Z',
    'the poker_series scrape time reaches the stamp; before, only the March legacy rows could');

  const scoped = await call(handler, { upcoming: 'true', limit: '5', venue_id: '2036' });
  assert.equal(scoped.status, 200);
  assert.deepEqual(scoped.body.data.map((s) => s.name).sort(), ['2026 Aria Poker Open', 'PGT High Roller Series']);
  assert.equal(scoped.body.total, 2);

  const unknownRoom = await call(handler, { upcoming: 'true', venue_id: '999999' });
  assert.deepEqual(unknownRoom.body.data, []);

  const bad = await call(handler, { venue_id: 'abc' });
  assert.equal(bad.status, 400, 'a malformed venue id is refused, not answered with the national list');
});

test('a series belongs to a room by id or by its alias-resolved name, never by a blank one', () => {
  const aria = { id: 2036, name: 'Aria Casino', state: 'NV' };
  assert.equal(seriesBelongsToVenue({ venue: 'Aria Casino', state: 'NV' }, aria), true);
  assert.equal(seriesBelongsToVenue({ venue_name: 'ARIA Casino', state: 'NV' }, aria), true);
  assert.equal(seriesBelongsToVenue({ venue_id: 2036 }, aria), true);
  assert.equal(seriesBelongsToVenue({ venue: '', state: 'NV' }, aria), false);
  assert.equal(seriesBelongsToVenue({ venue: 'Aria Casino', state: 'NJ' }, aria), false);
  assert.equal(seriesBelongsToVenue({ venue: 'Wynn Las Vegas', state: 'NV' }, aria), false);
  assert.equal(parseSeriesVenueId('2036'), 2036);
  assert.equal(parseSeriesVenueId('2036;drop'), null);
  assert.equal(parseSeriesVenueId('0'), null);
});

// ════════════════════════════════════════════════════════════════════════
// 3. Series pages state the figures their events publish
// ════════════════════════════════════════════════════════════════════════

const ariaEvents = [
  { event_name: "No Limit Hold'em", buy_in: 250, guarantee: 10000, start_date: '2026-11-29' },
  { event_name: "No Limit Hold'em", buy_in: 250, guarantee: 10000, start_date: '2026-11-30' },
  { event_name: 'Turbo Satellite into BetMGM Championship', buy_in: 160, guarantee: null, start_date: '2026-12-16' },
  { event_name: 'BetMGM NLH Mystery Bounty', buy_in: 800, guarantee: 150000, start_date: '2026-12-16' },
  { event_name: 'Day 1A BetMGM NLH Championship', buy_in: 1100, guarantee: 300000, start_date: '2026-12-17', flight: 'Day 1A' },
  { event_name: 'Day 1B BetMGM NLH Championship', buy_in: 1100, guarantee: 300000, start_date: '2026-12-18', flight: 'Day 1B' },
  { event_name: 'Day 2 BetMGM NLH Championship', buy_in: 1100, guarantee: null, start_date: '2026-12-19', flight: 'Day 2' },
];

test('a series row without a main event reads it from its events, and flights share one guarantee', () => {
  const figures = seriesHeadlineFigures({ name: '2026 Aria Poker Open', events: ariaEvents });
  assert.equal(figures.mainEventBuyin, 1100);
  assert.equal(figures.mainEventGuaranteed, 300000);
  // 10K + 10K + 150K + ONE 300K for the three Championship days.
  assert.equal(figures.totalGuaranteed, 470000);
  assert.equal(figures.buyinMin, 160);
  assert.equal(figures.buyinMax, 1100);

  const kernel = buildSeriesFactKernel({ name: '2026 Aria Poker Open', events: ariaEvents }, 'Aria Casino', 'Nov 29 To Dec 20, 2026');
  assert.match(kernel, /\$1,100 Main Event buy-in with \$470,000 in total guarantees/);
  assert.doesNotMatch(kernel, /TBD|competitive prize pools/);

  // The camelCase server props shape carries the same events.
  const camel = { name: '2026 Aria Poker Open', events: ariaEvents.map((e) => ({ name: e.event_name, buyin: e.buy_in, guarantee: e.guarantee, startDate: e.start_date, flight: e.flight || null })) };
  assert.equal(seriesHeadlineFigures(camel).mainEventBuyin, 1100);
});

test('a parent row figure still wins, and nothing known says so plainly', () => {
  assert.equal(seriesHeadlineFigures({ main_event_buyin: 3000, events: ariaEvents }).mainEventBuyin, 3000);
  const empty = buildSeriesFactKernel({ name: 'Quiet Series', events: [] }, 'Somewhere', 'Dec 1 To Dec 3, 2026');
  assert.doesNotMatch(empty, /TBD|competitive prize pools/);
  assert.match(empty, /Buy-ins and guarantees are listed event by event/);
  const unnamed = buildSeriesFactKernel({ name: 'Daily Grind', events: ariaEvents.slice(0, 2) }, 'Aria', 'Nov 29, 2026');
  assert.match(unnamed, /Event buy-ins are \$250 with \$20,000 in total guarantees/);
  const faqs = buildSeriesPaaQuestions({ name: 'Quiet Series', events: [] }, 'Somewhere', 'Dec 1 To Dec 3, 2026');
  assert.doesNotMatch(faqs.map((f) => f.answer).join(' '), /to be announced\.|announced per event in prize/);
});

test('the series page uses the derived figures and carries no emoji', () => {
  const page = read('pages/hub/series/[id].js');
  assert.match(page, /seriesHeadlineFigures\(series\)/, 'the server summary');
  assert.match(page, /seriesHeadlineFigures\(headlineSeries\)/, 'the browser page');
  assert.doesNotMatch(page, /series\.main_event_buyin \? formatMoney\(series\.main_event_buyin\) : 'TBD'/);
  assert.doesNotMatch(page, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u, 'CLAUDE.md rule 7');
});

// ════════════════════════════════════════════════════════════════════════
// 4. The venue page
// ════════════════════════════════════════════════════════════════════════

test('Related Series asks for this room\'s current and upcoming series', () => {
  const page = read('pages/hub/venues/[id].js');
  assert.doesNotMatch(page, /fetch\('\/api\/poker\/series'\)/, 'the default list was the 70 earliest series ever');
  assert.match(page, /\/api\/poker\/series\?upcoming=true&limit=5&venue_id=/);
  assert.doesNotMatch(page, /last >= new Date\(\)\.toISOString\(\)\.slice\(0, 10\)/, 'no UTC day comparison');
});

test('a home game\'s tables sit on the days it plays, and today is the venue\'s day', () => {
  const midway = {
    venue_type: 'home_game', state: 'IL',
    typical_day: 'monday,wednesday,friday,saturday', typical_time: '19:00:00',
    settings: {
      tables: [{ stakes: '$1/$2', game_type: 'nlhe' }, { stakes: '$2/$5', game_type: 'nlhe' }],
      schedule_summary: 'Every Monday, Wednesday, Friday & Saturday, 7:00 PM',
    },
  };
  const grid = homeGameWeekSchedule(midway);
  assert.deepEqual(Object.entries(grid).filter(([, rows]) => rows.length).map(([day]) => day),
    ['monday', 'wednesday', 'friday', 'saturday']);
  assert.equal(grid.sunday.length, 0, 'a Sunday visit no longer shows every table as Today');
  assert.equal(grid.monday[0].game_name, 'NLHE $1/$2');
  assert.equal(grid.monday[0].start_time, '7:00 PM');

  assert.deepEqual(homeGameDays(null, 'Every Friday & Saturday night'), ['friday', 'saturday']);
  assert.equal(homeGameWeekSchedule({ ...midway, typical_day: null, settings: { tables: midway.settings.tables } }), null,
    'a group that names no day gets no weekday grid rather than a guessed one');

  // 04:00 UTC Monday is still Sunday evening in Chicago.
  assert.equal(weekdayKeyInZone(new Date('2026-11-30T04:00:00Z'), 'America/Chicago'), 'sunday');
  assert.equal(weekdayKeyInZone(new Date('2026-11-30T04:00:00Z'), 'UTC'), 'monday');

  const page = read('pages/hub/venues/[id].js');
  assert.doesNotMatch(page, /scheduleObj\[todayKey\]\.push/);
  assert.match(page, /setGameSchedule\(homeGameWeekSchedule\(venue\)\)/);
  assert.match(page, /weekdayKeyInZone\(new Date\(\), resolveVenueTimeZone\(venue\)\)/);
});

// ════════════════════════════════════════════════════════════════════════
// 2. Tours
// ════════════════════════════════════════════════════════════════════════

const hash = 'a'.repeat(64);
const lipsRow = (over) => ({
  tour_code: 'LIPS', data_quality: 'scraped_inferred', scrape_script: 'tour_stealth_scraper.py',
  scrape_html_hash: hash, scrape_timestamp: '2026-11-29T21:50:44Z',
  source_url: 'https://lipstour.com/schedule/', scrape_url: 'https://lipstour.com/schedule/',
  stop_city: null, stop_state: null, event_number: null, notes: 'Source-owned listing',
  ...over,
});
const lipsRows = [
  lipsRow({ id: 1, stop_name: 'Asian Poker Tour LIPS Championship and Series', stop_venue: 'APT Taiwan', stop_start_date: '2026-11-13', stop_end_date: '2026-11-29', start_date: '2026-11-13', event_name: 'Asian Poker Tour LIPS Championship and Series' }),
  lipsRow({ id: 2, stop_name: 'Venetian Poker - $800 NLHE Championship', stop_venue: 'The Venetian Resort Las Vegas', stop_start_date: '2026-12-10', stop_end_date: '2026-12-10', start_date: '2026-12-10', event_name: 'Venetian Poker - $800 NLHE Championship' }),
  lipsRow({ id: 3, stop_name: 'Costa Rica Poker Festival LIPS Ladies', stop_venue: 'Costa Rica Poker Festival', stop_start_date: '2027-01-25', stop_end_date: '2027-02-01', start_date: '2027-01-25', event_name: 'Costa Rica Poker Festival LIPS Ladies' }),
];
const lipsLiveRow = { tour_code: 'LIPS', is_active: true, official_website: 'https://lipstour.com', schedule_url: 'https://lipstour.com/schedule/', alternate_urls: null };

test('the schedule identity unions the bundled and live registry, so LIPS stops are accepted', () => {
  const bundled = registry.tours.LIPS;
  assert.equal(databaseTourStops(lipsRows, [{ ...bundled, tour_code: 'LIPS', schedule_url: bundled.source_urls?.primary, alternate_urls: Object.values(bundled.source_urls || {}) }]).length, 0,
    'the bundle alone names lipspoker.org, which is why the endpoint answered zero');
  const identity = tourScheduleSourceIdentity('LIPS', bundled, lipsLiveRow);
  assert.equal(databaseTourStops(lipsRows, [identity]).length, 3);
});

test('the tour-schedule endpoint returns LIPS stops instead of total_stops: 0', async () => {
  const handler = loadHandler('pages/api/poker/tour-schedule.js', {
    createClient: () => stubClient({ tour_stop_events: lipsRows, tour_source_registry: [lipsLiveRow] }),
    tourRegistry: registry,
    decodeScrapedTournamentText: dailyTournamentData.decodeScrapedTournamentText,
    fetchAllRows: dailyTournamentData.fetchAllRows,
    databaseTourStops, tourScheduleSourceIdentity, tourStopIdentityKey,
    tourCalendarToday: () => '2026-12-01',
    ...tourScheduleData,
  });
  const { status, body } = await call(handler, { tour_code: 'LIPS', all_stops: 'true' });
  assert.equal(status, 200);
  assert.equal(body.total_stops, 3);
  assert.equal(body.next_stop, 'Venetian Poker - $800 NLHE Championship');
  assert.equal(body.stops.find((s) => s.stop_venue === 'APT Taiwan').stop_type, 'past');
});

test('LIVE NOW needs today inside the stop and the stop to belong to the tour', () => {
  const apt = { tour: 'LIPS', name: 'APT', start_date: '2026-11-13', end_date: '2026-11-29' };
  assert.equal(isTourStopLive(apt, 'LIPS', '2026-11-29'), true, 'its final day, on the poker calendar');
  assert.equal(isTourStopLive(apt, 'LIPS', '2026-11-30'), false);
  assert.equal(isTourStopLive(apt, 'WPT', '2026-11-20'), false, 'another tour\'s stop never lights this card');
  assert.equal(isTourStopLive({ dates: 'Nov 13 - Nov 29' }, 'LIPS', '2026-11-20'), false, 'a yearless stop is undated');

  const page = read('pages/hub/poker-tours.js');
  assert.match(page, /isTourStopLive\(stop, tour\.tour_code, today\)/);
  assert.doesNotMatch(page, /2026 Season/, 'the season comes from the stops');
  assert.match(page, /tourSeasonLabel\(/);
});

test('tour pages show database stops first with the year, past ones marked; the bundle only as a future-only fallback', () => {
  const today = '2026-11-30';
  const db = databaseTourStops(lipsRows, [tourScheduleSourceIdentity('LIPS', registry.tours.LIPS, lipsLiveRow)]);
  const fromDb = tourPageSchedule({ databaseStops: db, registryStops: registry.tours.LIPS.stops_2026, today });
  assert.equal(fromDb.source, 'database');
  assert.deepEqual(fromDb.stops.map((s) => [s.venue, s.timing]), [
    ['The Venetian Resort Las Vegas', 'upcoming'],
    ['Costa Rica Poker Festival', 'upcoming'],
    ['APT Taiwan', 'past'],
  ]);
  assert.equal(fromDb.stops[0].dates, 'Dec 10, 2026');
  assert.equal(fromDb.stops[1].dates, 'Jan 25, 2027 - Feb 1, 2027');

  const fallback = tourPageSchedule({
    databaseStops: [],
    registryStops: [
      { name: 'Spring', dates: 'Apr 11 - Apr 12', start_date: '2026-04-11', end_date: '2026-04-12' },
      { name: 'Winter', dates: 'Dec 10 - Dec 18', start_date: '2026-12-10', end_date: '2026-12-18' },
      { name: 'Unknown', dates: 'Nov (TBD)' },
    ],
    today,
  });
  assert.deepEqual(fallback.stops.map((s) => s.name), ['Winter'], 'past and undated bundled stops are not a schedule');
  assert.equal(upcomingRegistryEvents([{ name: 'Old', start_date: '2026-05-26', end_date: '2026-05-28' }], today).length, 0);

  assert.equal(tourSeasonLabel(fromDb.stops, today), '2026-2027 Season');
  assert.equal(formatTourStopDates(tourStopRange({ start_date: '2026-11-13', end_date: '2026-11-29' })), 'Nov 13, 2026 - Nov 29, 2026');

  const page = read('pages/hub/tours/[code].js');
  assert.match(page, /tourPageSchedule\(\{/);
  assert.match(page, /readTourScheduleRowsForTour\(client, code\)/, 'the server reads the database schedule');
  assert.doesNotMatch(page, /registryEntry\.stops_2026\.slice\(0, 40\)\.map/, 'the undated, unfiltered bundle is no longer the schedule');
  assert.doesNotMatch(page, /new Date\(\)\.getFullYear\(\)\} Tour Stops/);
  assert.match(read('src/components/seo/TourPageSummary.js'), /stop\.timing === 'past' \? ' \(Past\)'/);
  assert.match(read('src/components/seo/TourPageSummary.js'), /tourFaqs\(\{ code, name, stops: stopList\.filter\(\(stop\) => stop\.timing !== 'past'\) \}\)/,
    'the visible FAQ counts upcoming stops, as the FAQPage graph does');
});

test('the bundled registry dates every stop it can, LIPS is not a charity, and no year is hard-wired', () => {
  const missing = [];
  for (const [code, tour] of Object.entries(registry.tours)) {
    for (const key of ['stops_2026', 'series_2026']) {
      for (const entry of tour[key] || []) {
        if (/TBD/i.test(entry.dates || '')) continue;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.start_date || '') || !/^\d{4}-\d{2}-\d{2}$/.test(entry.end_date || '')
          || entry.end_date < entry.start_date) missing.push(`${code} ${entry.name} ${entry.dates}`);
      }
    }
  }
  assert.deepEqual(missing, [], 'every dated bundled stop carries ISO start_date and end_date');
  assert.notEqual(registry.tours.LIPS.tour_type, 'charity');
  const tours = read('pages/api/poker/tours.js');
  assert.doesNotMatch(tours, /const SCHEDULE_YEAR = 2026/);
  assert.match(tours, /tourStopRange\(stop\)/);
  // The live tour page and the schedule endpoint read the type and the
  // publishing sites from the live catalog row too.
  assert.match(read('pages/hub/tours/[code].js'), /dbType = data\?\.tour_type \|\| null;/);
  assert.match(read('pages/api/poker/tour-schedule.js'), /tourScheduleSourceIdentity\(tour_code, registryTour, liveRegistryRow\)/);
});
