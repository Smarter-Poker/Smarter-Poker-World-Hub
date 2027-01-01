// Poker Near Me dates and tournament feeds (2026-11-29).
//
// The daily-tournaments API read "today" from New York's clock for every
// viewer and venue, served a closed room's schedule, served dated rows whose
// day was over, and listed one tournament twice when two collectors wrote it
// ("12:00PM" and "12:00 PM"). These tests run the real handlers against a
// fake database on fixed clocks; each scenario fails on the code before the
// fix. Clocks used:
//   SUNDAY_NIGHT  2026-11-30T05:30Z = Sun 9:30 PM Pacific, Sun 11:30 PM
//                 Central, Mon 12:30 AM Eastern.
//   SATURDAY_NIGHT 2026-11-29T03:30Z = Sat 9:30 PM Central (UTC is Sunday).
import assert from 'node:assert/strict';
import * as playerSchedule from '../src/lib/home-games/playerSchedule.mjs';
import * as geoPrivacy from '../src/lib/home-games/geoPrivacy.js';
import { homeGameUrl } from '../src/lib/home-games/urls.js';
// 2026-12-21: paced routes and their pages read one budget file (src/lib/requestPace/pacedRouteBudget.mjs).
import * as pacedRouteBudget from '../src/lib/requestPace/pacedRouteBudget.mjs';
import crypto from 'node:crypto';
import test, { mock } from 'node:test';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

import * as dailyTournamentData from '../src/lib/poker-near-me/dailyTournamentData.mjs';
import * as listedRooms from '../src/lib/poker-near-me/listedRooms.mjs';
import * as publicVenuePrivacy from '../src/lib/poker-near-me/publicVenuePrivacy.mjs';
import * as pnmToday from '../src/lib/poker-near-me/pnmToday.mjs';
import * as httpCache from '../src/lib/poker-near-me/httpCache.mjs';
import { isGroupPubliclyVisible } from '../src/lib/home-games/locationUtils.js';
import * as serving from '../src/lib/poker-near-me/dailyTournamentServing.mjs';
import * as seriesRouteIdentity from '../src/lib/poker-near-me/seriesRouteIdentity.mjs';
import * as localDiscovery from '../src/lib/poker-near-me/localDiscovery.mjs';
import * as commanderTournamentBridge from '../src/lib/poker-near-me/commanderTournamentBridge.mjs';
import { serviceRoleKeyDoubleFor, isServiceRoleKeySpecifier } from './helpers/service-role-key-double.mjs';
// 2026-12-11 (security wave 2): routes resolve their server key through src/lib/server/serviceRoleKey.js;
// these suites run as a configured server.
const SERVICE_ROLE_KEY_DOUBLE = serviceRoleKeyDoubleFor();


const require = createRequire(import.meta.url);
const ts = require('typescript');

const SUNDAY_NIGHT = '2026-11-30T05:30:00Z';
const SATURDAY_NIGHT = '2026-11-29T03:30:00Z';
const RECENT = '2026-11-28T12:00:00Z';

/* ------------------------------------------------------------------ *
 * Harness
 * ------------------------------------------------------------------ */

async function compiled(path, dependencies, sourceText) {
  const text = sourceText ?? await readFile(new URL(`../${path}`, import.meta.url), 'utf8');
  const code = ts.transpileModule(text, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', code)((name) => {
    if (Object.hasOwn(dependencies, name)) return dependencies[name];
    if (isServiceRoleKeySpecifier(name)) return SERVICE_ROLE_KEY_DOUBLE;
    throw new Error(`Unexpected import ${name} in ${path}`);
  }, mod, mod.exports);
  return mod.exports;
}

function get(row, path) {
  return String(path).split('.').reduce((value, key) => (value == null ? undefined : value[key]), row);
}

function matchesOrClause(row, clause) {
  return clause.split(',').some((part) => {
    const [col, op, ...rest] = part.split('.');
    const value = rest.join('.');
    const cell = get(row, col);
    if (op === 'is') return value === 'null' ? cell == null : String(cell) === value;
    if (op === 'eq') return String(cell) === value;
    if (op === 'ilike') return new RegExp(`^${value.replace(/%/g, '.*')}$`, 'i').test(String(cell ?? ''));
    throw new Error(`unsupported or-op ${op}`);
  });
}

/** Just enough PostgREST for these handlers, applied to in-memory tables. */
function fakeDb(tables) {
  const reads = [];
  const from = (table) => {
    const filters = [];
    const q = {
      table,
      select() { return q; },
      eq(col, val) { filters.push((r) => String(get(r, col)) === String(val)); return q; },
      neq(col, val) { filters.push((r) => String(get(r, col)) !== String(val)); return q; },
      is(col, val) { filters.push((r) => (val === null ? get(r, col) == null : get(r, col) === val)); return q; },
      not(col, op, val) {
        if (op === 'in') {
          const list = String(val).replace(/^\(|\)$/g, '').split(',');
          filters.push((r) => !list.includes(String(get(r, col))));
        } else if (op === 'is') {
          filters.push((r) => (val === null ? get(r, col) != null : get(r, col) !== val));
        } else throw new Error(`unsupported not-op ${op}`);
        return q;
      },
      in(col, vals) { const list = vals.map(String); filters.push((r) => list.includes(String(get(r, col)))); return q; },
      ilike(col, pattern) {
        const re = new RegExp(`^${String(pattern).replace(/%/g, '.*')}$`, 'i');
        filters.push((r) => re.test(String(get(r, col) ?? '')));
        return q;
      },
      gte(col, val) { filters.push((r) => get(r, col) >= val); return q; },
      lte(col, val) { filters.push((r) => get(r, col) <= val); return q; },
      or(clause) { filters.push((r) => matchesOrClause(r, clause)); return q; },
      order() { return q; },
      limit(n) { q._limit = n; return q; },
      rows() {
        reads.push(table);
        let rows = (tables[table] || []).filter((r) => filters.every((f) => f(r)));
        if (q._limit) rows = rows.slice(0, q._limit);
        return rows;
      },
      range(a, b) { return Promise.resolve({ data: q.rows().slice(a, b + 1), error: null }); },
      maybeSingle() { return Promise.resolve({ data: q.rows()[0] ?? null, error: null }); },
      then(resolve, reject) { return Promise.resolve({ data: q.rows(), error: null }).then(resolve, reject); },
    };
    return q;
  };
  return { from, reads };
}

function fakeRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    headersSent: false,
    setHeader(k, v) { this.headers[k] = v; },
    getHeader(k) { return this.headers[k]; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; this.headersSent = true; return this; },
    end() { this.headersSent = true; return this; },
  };
}

async function withClock(instant, run) {
  mock.timers.enable({ apis: ['Date'], now: Date.parse(instant) });
  try { return await run(); } finally { mock.timers.reset(); }
}

const listed = (v) => ({ is_active: true, is_suppressed: false, canonical_venue_id: null, venue_type: 'casino', ...v });

const VENUES = [
  listed({ id: 10, name: 'Strip Room', state: 'NV', city: 'Las Vegas', timezone: 'America/Los_Angeles' }),
  listed({ id: 20, name: 'Shore Room', state: 'NJ', city: 'Atlantic City', timezone: 'America/New_York' }),
  listed({ id: 40, name: 'Prairie Room', state: 'IL', city: 'Joliet', timezone: null }),
  { id: 30, name: 'Closed Room', state: 'MI', city: 'Detroit', timezone: 'America/Detroit', is_active: false, is_suppressed: true, canonical_venue_id: null, venue_type: 'casino' },
];

function row(id, venueId, fields) {
  const venue = VENUES.find((v) => v.id === venueId);
  return {
    id, venue_id: venueId, venue_name: venue.name, day_of_week: null, event_date: null,
    start_time: '7:00PM', buy_in: 100, game_type: 'NLH', tournament_name: 'NLH Tournament',
    data_quality: 'scraped_verified', scrape_source: 'pokeratlas', is_active: true, is_suppressed: false,
    is_recurring: false, flags: [], last_scraped: RECENT, scrape_timestamp: RECENT, ...fields,
  };
}

const SCHEDULE = [
  row('strip-sun-now', 10, { event_date: '2026-11-29', tournament_name: 'Sunday Deepstack' }),
  row('strip-sun-next', 10, { event_date: '2026-12-06', tournament_name: 'Sunday Deepstack' }),
  row('shore-sun-now', 20, { event_date: '2026-11-29', tournament_name: 'Shore Sunday' }),
  row('shore-sun-next', 20, { event_date: '2026-12-06', tournament_name: 'Shore Sunday' }),
  row('strip-sat-past', 10, { event_date: '2026-11-28', tournament_name: 'Saturday Special' }),
  row('closed-mon', 30, { event_date: '2026-11-30', tournament_name: 'Closed Room Monday' }),
  // One tournament, two collectors (Players Casino, 2026-11-29 audit).
  row('shore-dup-pa', 20, { event_date: '2026-12-02', start_time: '12:00PM', buy_in: 60, tournament_name: "No Limit Hold'em 12:00PM $60 Buy In", data_quality: 'scraped_verified', scrape_source: 'pokeratlas' }),
  row('shore-dup-site', 20, { event_date: '2026-12-02', start_time: '12:00 PM', buy_in: 60, tournament_name: "No Limit Hold'em 12:00 PM $60 Buy In", data_quality: 'scraped_inferred', scrape_source: 'website' }),
  row('strip-dated-late', 10, { event_date: '2026-11-29', start_time: '10:00PM', tournament_name: 'Late Turbo' }),
  row('strip-generated', 10, { event_date: '2026-11-29', flags: ['pnm_recurring_projection'], tournament_name: 'Generated' }),
  // Weekly templates at the Strip Room, read on Las Vegas's clock.
  row('strip-tpl-late', 10, { day_of_week: 'Sunday', is_recurring: true, start_time: '10:00PM', tournament_name: 'Late Turbo' }),
  row('strip-tpl-noon', 10, { day_of_week: 'sunday', is_recurring: true, start_time: '11:00AM', tournament_name: 'Noon Starter' }),
];

function dailyDeps(db) {
  return {
    'node:crypto': crypto,
    '../../../src/lib/apiErrorHandler': { reportApiError() {} },
    '../../../src/lib/supabaseServerClient': { createClient: () => db },
    '../../../data/tournament-venues.json': { venues: [] },
    '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
    '../../../src/lib/security/imageHosts.js': { safeImageUrl: () => null },
    '../../../src/lib/poker-near-me/dailyTournamentData.mjs': dailyTournamentData,
    '../../../src/lib/poker-near-me/listedRooms.mjs': listedRooms,
    '../../../src/lib/poker-near-me/publicVenuePrivacy.mjs': publicVenuePrivacy,
    '../../../src/lib/home-games/locationUtils.js': { isGroupPubliclyVisible },
    '../../../src/lib/poker-near-me/dailyTournamentServing.mjs': serving,
    '../../../src/lib/poker-near-me/pnmToday.mjs': pnmToday,
    '../../../src/lib/poker-near-me/localDiscovery.mjs': localDiscovery,
    '../../../src/lib/poker-near-me/commanderTournamentBridge.mjs': commanderTournamentBridge,
  };
}

async function callDaily(query, { schedule = SCHEDULE, instant = SUNDAY_NIGHT } = {}) {
  const db = fakeDb({ poker_venues: VENUES, venue_daily_tournaments: schedule, commander_home_games: [], social_pages: [] });
  const api = await compiled('pages/api/poker/daily-tournaments.js', dailyDeps(db));
  const res = fakeRes();
  await withClock(instant, () => api.default({ method: 'GET', query, headers: {} }, res));
  return { res, ids: (res.body?.tournaments || []).map((t) => t.id).sort(), db };
}

/* ------------------------------------------------------------------ *
 * 1. One shared "today"
 * ------------------------------------------------------------------ */

test('the shared today helper reads calendar dates in a zone, never from the UTC date', () => {
  const at = new Date(SATURDAY_NIGHT);
  assert.equal(at.toISOString().slice(0, 10), '2026-11-29', 'UTC already says Sunday');
  assert.equal(pnmToday.isoDateInTimeZone(at, 'America/Chicago'), '2026-11-28');
  assert.equal(pnmToday.isoDateInTimeZone(at), '2026-11-28', 'the platform default is Central');
  assert.equal(pnmToday.isoDateInTimeZone(at, 'Not/AZone'), null, 'a bad zone never throws');
  assert.equal(pnmToday.minutesInTimeZone(at, 'America/Chicago'), 21 * 60 + 30);
  assert.deepEqual(pnmToday.usTodayIsoDates(new Date(SUNDAY_NIGHT)), ['2026-11-29', '2026-11-30']);
  assert.equal(pnmToday.nextIsoDateForWeekday('friday', '2026-11-29'), '2026-12-04');
  assert.equal(pnmToday.nextIsoDateForWeekday('Sunday', '2026-11-29'), '2026-11-29', 'today counts');
  assert.equal(pnmToday.daysBetweenIsoDates('2026-11-28', '2026-11-28'), 0);
  assert.equal(pnmToday.daysBetweenIsoDates('2026-03-07', '2026-03-09'), 2, 'a DST change is still two days');
  assert.equal(pnmToday.addDaysToIsoDate('2026-12-31', 1), '2027-01-01');
  assert.equal(pnmToday.isIsoCalendarDate('2026-02-30'), false);
  assert.equal(pnmToday.venueTimeZone({ state: 'tx' }), 'America/Chicago', 'state fallback');
  assert.equal(pnmToday.venueTimeZone({ timezone: 'America/Denver', state: 'TX' }), 'America/Denver', 'own zone wins');
  assert.equal(pnmToday.scheduleTimeZoneForVenue({}), pnmToday.PNM_DEFAULT_TIME_ZONE);
});

test('a date-only string renders on its own day in whatever zone the viewer is in', () => {
  // Zone-independent: local midnight of the date, read back with local getters.
  // (The Central-viewer proof runs in a TZ child in pnm-dates-client-surfaces.)
  const local = pnmToday.isoDateToLocalDate('2026-12-05');
  assert.equal(local.getDate(), 5);
  assert.equal(local.getMonth(), 11);
  assert.equal(local.toLocaleDateString('en-US', { month: 'short' }), 'Dec');
  assert.equal(pnmToday.isoDateToLocalDate('2026-12-01').getDate(), 1, 'the 1st stays in its month');
  assert.equal(pnmToday.isoDateToLocalDate('2026-02-30'), null);
  const at = new Date(SATURDAY_NIGHT);
  const localIso = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
  assert.equal(pnmToday.viewerTodayIso(at), localIso, 'the viewer date is the local calendar date, not toISOString');
});

test('evening timestamps count on the local day, and the last bucket is today there', () => {
  const tally = pnmToday.countByLocalDay(
    ['2026-11-29T02:00:00Z', '2026-11-28T18:00:00Z', '2026-11-20T18:00:00Z'],
    { timeZone: 'America/Chicago', now: new Date(SATURDAY_NIGHT), days: 7 },
  );
  assert.equal(tally.days.at(-1).date, '2026-11-28');
  assert.equal(tally.days.at(-1).dayName, 'Sat');
  assert.equal(tally.days.at(-1).count, 2, '8 PM Saturday Central is Saturday, not Sunday');
  assert.equal(tally.days[0].date, '2026-11-22');
  assert.equal(tally.counted, 2, 'outside the seven days is not counted');
});

/* ------------------------------------------------------------------ *
 * 2. The serving rules on their own
 * ------------------------------------------------------------------ */

test('a request anchor is a viewer date, a weekday, today or all, and bad input is refused', () => {
  assert.deepEqual(serving.resolveDailyTournamentAnchor({ exactDate: '2026-11-29' }), { kind: 'date', date: '2026-11-29' });
  assert.deepEqual(serving.resolveDailyTournamentAnchor({ day: 'friday' }), { kind: 'weekday', weekday: 'Friday' });
  assert.deepEqual(serving.resolveDailyTournamentAnchor({}), { kind: 'today' });
  assert.deepEqual(serving.resolveDailyTournamentAnchor({ day: 'all' }), { kind: 'all' });
  assert.ok(serving.resolveDailyTournamentAnchor({ day: 'Funday' }).error);
  assert.ok(serving.resolveDailyTournamentAnchor({ exactDate: '2026-02-30' }).error);
  assert.ok(serving.resolveDailyTournamentAnchor({ exactDate: '2026-11-29', window: { after: 0, before: 60 } }).error);
  assert.deepEqual(serving.parseStartWindow('-30', '360'), { window: { after: -30, before: 360 } });
  assert.ok(serving.parseStartWindow('400', '10').error);
  assert.deepEqual(serving.parseStartWindow(undefined, undefined), { window: null });
  const sunday = serving.resolveDailyTournamentAnchor({ day: 'Sunday' });
  assert.deepEqual(serving.candidateAnchorDates(sunday, new Date(SUNDAY_NIGHT)), ['2026-11-29', '2026-12-06']);
});

test('the same tournament from two collectors is listed once, keeping the verified row', () => {
  const pa = SCHEDULE.find((r) => r.id === 'shore-dup-pa');
  const site = SCHEDULE.find((r) => r.id === 'shore-dup-site');
  assert.deepEqual(serving.collapseDuplicateDailyTournaments([site, pa]).rows.map((r) => r.id), ['shore-dup-pa']);
  // Different names, same slot, different collectors: one event (Players Casino 6 PM $150 Bounty).
  const bountySite = { ...site, id: 'b-site', tournament_name: "Bounty No Limit Hold'em 6:00 PM $150 Buy In", start_time: '6:00 PM', buy_in: 150 };
  const bountyPa = { ...pa, id: 'b-pa', tournament_name: 'NLH Bounty', start_time: '6:00PM', buy_in: 150 };
  assert.deepEqual(serving.collapseDuplicateDailyTournaments([bountySite, bountyPa]).rows.map((r) => r.id), ['b-pa']);
  // One collector, two different events in one slot: both stay.
  const other = { ...pa, id: 'pa-2', tournament_name: 'Ladies Event' };
  assert.equal(serving.collapseDuplicateDailyTournaments([pa, other]).rows.length, 2);
  // Same slot, different game from another collector: not a duplicate (Champions Poker).
  const plo = { ...site, id: 'plo', tournament_name: 'Turbo Pot Limit Omaha', game_type: 'PLO' };
  assert.equal(serving.collapseDuplicateDailyTournaments([pa, plo]).rows.length, 2);
  // A template and a one-off on another date never erase each other.
  const tpl = { ...pa, id: 'tpl', event_date: null, day_of_week: 'Wednesday', is_recurring: true };
  assert.equal(serving.collapseDuplicateDailyTournaments([pa, tpl]).rows.length, 2);
});

/* ------------------------------------------------------------------ *
 * 3. The daily-tournaments API
 * ------------------------------------------------------------------ */

test('a weekday is read on each venue clock: Sunday 9:30 PM Pacific is still Sunday in Las Vegas', async () => {
  const { res, ids } = await callDaily({ day: 'Sunday' });
  assert.equal(res.statusCode, 200);
  assert.ok(ids.includes('strip-sun-now'), 'Las Vegas Sunday is tonight');
  assert.ok(!ids.includes('strip-sun-next'), 'not next Sunday in Las Vegas');
  assert.ok(ids.includes('shore-sun-next'), 'Atlantic City Sunday is over, so it is next Sunday there');
  assert.ok(!ids.includes('shore-sun-now'));
  assert.equal(res.body.dateBasis, 'venue_local');
});

test('the viewer date binds every venue, and a date already over at a venue is not served', async () => {
  const { res, ids } = await callDaily({ exact_date: '2026-11-29' });
  assert.equal(res.statusCode, 200);
  assert.ok(ids.includes('strip-sun-now'));
  assert.ok(ids.includes('strip-dated-late'));
  assert.ok(!ids.includes('strip-tpl-late') && !ids.includes('strip-generated'));
  assert.ok(!ids.includes('shore-sun-now'), 'Atlantic City is already on Monday');
  assert.ok(res.body.tournaments.every((t) => t.event_date === '2026-11-29'));
  assert.equal(res.body.dateBasis, 'viewer_date');
});

test('day=all serves no closed room, no past date and one row per tournament', async () => {
  const { res, ids } = await callDaily({ day: 'all' });
  assert.equal(res.statusCode, 200);
  assert.ok(!ids.includes('closed-mon'), 'a retired room serves nothing');
  assert.ok(!ids.includes('strip-sat-past'), 'yesterday is not served');
  assert.ok(ids.includes('shore-dup-pa') && !ids.includes('shore-dup-site'), 'the verified copy is kept');
  assert.ok(ids.includes('strip-sun-now') && ids.includes('shore-sun-next'));
  assert.ok(!ids.includes('shore-sun-now'), 'Atlantic City Sunday is over');
  assert.equal(res.body.stats.dedup.unlisted_venue_suppressed, 1);
  assert.equal(res.body.stats.dedup.duplicates_removed, 1);
});

test('a state filter only resolves listed rooms', async () => {
  const { res, ids } = await callDaily({ day: 'all', state: 'MI' });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(ids, []);
});

test('Near Me Now: nearby venue ids and a start window on the venue clock, no row cap', async () => {
  const { res, ids } = await callDaily({ venue_ids: '10', starts_after_min: '-30', starts_before_min: '360' });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(ids, ['strip-dated-late'], 'only the 10 PM start is ahead of 9:30 PM in Las Vegas');
  const bad = await callDaily({ venue_ids: '10,abc' });
  assert.equal(bad.res.statusCode, 400);
  const mixed = await callDaily({ exact_date: '2026-11-29', starts_after_min: '0', starts_before_min: '60' });
  assert.equal(mixed.res.statusCode, 400);
});

test('a failed listed-venue read serves nothing rather than unverified rooms', async () => {
  const db = fakeDb({ poker_venues: VENUES, venue_daily_tournaments: SCHEDULE, commander_home_games: [], social_pages: [] });
  const from = db.from;
  db.from = (table) => {
    const q = from(table);
    if (table === 'poker_venues') q.then = (resolve) => Promise.resolve({ data: null, error: { message: 'down' } }).then(resolve);
    return q;
  };
  const api = await compiled('pages/api/poker/daily-tournaments.js', dailyDeps(db));
  const res = fakeRes();
  await withClock(SUNDAY_NIGHT, () => api.default({ method: 'GET', query: { day: 'all' }, headers: {} }, res));
  assert.equal(res.statusCode, 503);
  assert.deepEqual(res.body.tournaments, []);
});

/* ------------------------------------------------------------------ *
 * 4. Calendar and alert readers
 * ------------------------------------------------------------------ */

test('the events calendar serves no closed room and no date already over at its venue', async () => {
  const linked = {id:'page',linked_entity_type:'home_group',linked_entity_id:'room',is_public:true,slug:'room'};
  const group = {id:'room',name:'Club',state:'IL',is_active:true,is_private:false,inactivity_hidden_sent_at:null,created_at:RECENT,
    timezone:'America/Chicago',latitude:41.882639,longitude:-87.622879};
  const occurrence = {id:'event',title:'Club Night',group,format:'tournament',status:'confirmed',
    scheduled_date:'2026-12-01',start_time:'19:00:00',game_type:'nlh',buyin_min:30};
  const db = fakeDb({
    poker_venues: VENUES, venue_daily_tournaments: SCHEDULE, poker_series: [], tour_stop_events: [],
    commander_home_games: [occurrence], social_pages: [linked], poker_events: [],
  });
  const api = await compiled('pages/api/poker/events-calendar.js', {
    '../../../src/lib/apiErrorHandler': { reportApiError() {} },
    '../../../src/lib/supabaseServerClient': { createClient: () => db },
    '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: { read: {} } },
    '../../../src/lib/poker-near-me/dailyTournamentData.mjs': dailyTournamentData,
    '../../../src/lib/poker-near-me/seriesRouteIdentity.mjs': seriesRouteIdentity,
    '../../../src/lib/home-games/geoPrivacy': geoPrivacy,
    '../../../src/lib/home-games/playerSchedule.mjs': playerSchedule,
    '../../../src/lib/home-games/locationUtils.js': { isGroupPubliclyVisible },
    '../../../src/lib/poker-near-me/dailyTournamentServing.mjs': serving,
    '../../../src/lib/poker-near-me/listedRooms.mjs': listedRooms,
    '../../../src/lib/poker-near-me/pnmToday.mjs': pnmToday,
    '../../../src/lib/poker-near-me/commanderTournamentBridge.mjs': commanderTournamentBridge,
  });
  const res = fakeRes();
  await withClock(SUNDAY_NIGHT, () => api.default({ method: 'GET', query: { dateRange: 'week', type: 'daily', limit: '500' }, headers: {} }, res));
  assert.equal(res.statusCode, 200, JSON.stringify(res.body)?.slice(0, 300));
  const events = res.body.events || [];
  const ids = events.map((e) => e.daily_tournament_id);
  assert.equal(res.body.dateRange.start, '2026-11-29', 'the range starts on the Central date, not New York');
  assert.ok(!ids.includes('closed-mon'), 'a retired room is never on the calendar');
  assert.ok(ids.includes('strip-sun-now'), 'Las Vegas Sunday night is still on');
  assert.ok(!ids.includes('shore-sun-now'), 'Atlantic City Sunday is over');
  assert.ok(events.every((e) => !(e.venue_id === 20 && e.event_date < '2026-11-30')));
  const readHome = async ()=>{
    const reply=fakeRes();
    await withClock(SUNDAY_NIGHT,()=>api.default({method:'GET',headers:{},query:{dateRange:'week',eventType:'home_game'}},reply));
    assert.equal(reply.statusCode,200);
    return reply;
  };
  const visible=await readHome();
  assert.match(visible.headers['Cache-Control'],/no-store/);
  assert.equal(homeGameUrl(visible.body.events[0]),'/hub/home-games/room?seatEvent=event');
  assert.notEqual(visible.body.events[0].latitude,group.latitude);
  linked.home_listing={paused:true};
  assert.equal((await readHome()).body.events.length,0);

});

test('a venue calendar only serves published dates in the venue’s local window and refuses an unlisted room', async () => {
  const db = fakeDb({ poker_venues: VENUES, venue_daily_tournaments: [
    ...SCHEDULE,
    row('daily-template', 10, { event_date: '1970-01-01', day_of_week: 'Daily', is_recurring: true }),
    row('projected', 10, { event_date: '2026-11-30', flags: ['pnm_recurring_projection'] }),
    row('legacy', 10, { event_date: '2026-12-01', flags: { pnm_recurring_projection: true } }),
    row('suppressed', 10, { event_date: '2026-12-02', is_suppressed: true }),
    row('outside', 10, { event_date: '2026-12-07' }),
  ] });
  const from = db.from;
  db.from = table => {
    const q = from(table);
    if (table === 'venue_daily_tournaments') {
      q.select = fields => {
        assert.match(fields, /\bflags\b/, 'the database must return projection flags for filtering');
        return q;
      };
    }
    return q;
  };
  const deps = {
    '../../../src/lib/poker-near-me/publishedTournamentDate.mjs': await import('../src/lib/poker-near-me/publishedTournamentDate.mjs'),
    '../../../src/lib/supabaseServerClient': { createClient: () => db },
    '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: { read: {} } },
    '../../../src/lib/poker-near-me/listedRooms.mjs': listedRooms,
    '../../../src/lib/poker-near-me/pnmToday.mjs': pnmToday,
    '../../../src/lib/poker-near-me/dailyTournamentData.mjs': await import('../src/lib/poker-near-me/dailyTournamentData.mjs'),
    '../../../src/lib/poker-near-me/httpCache.mjs': httpCache,
  };
  const api = await compiled('pages/api/poker/venue-tournament-calendar.js', deps);
  const res = fakeRes();
  await withClock(SUNDAY_NIGHT, () => api.default({ method: 'GET', query: { venue_id: '10', days: '7' }, headers: {} }, res));
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.calendar_dates[0], '2026-11-29', 'Las Vegas is on Sunday; UTC said Monday');
  assert.ok(!res.body.dated_events.some((e) => e.id === 'strip-sat-past'), 'yesterday is not a dated event');
  assert.deepEqual(res.body.calendar_dates, ['2026-11-29', '2026-12-06']);
  assert.deepEqual(Object.values(res.body.calendar).flat().map(e => e.id), ['strip-sun-now', 'strip-dated-late', 'strip-sun-next']);
  assert.deepEqual(res.body.dated_events.map(e => e.id), ['strip-sun-now', 'strip-dated-late', 'strip-sun-next']);
  assert.ok(res.body.dated_events.every(e => !Object.hasOwn(e, 'flags')));
  assert.equal(res.body.stats.total_records, 3);
  assert.equal(res.body.stats.recurring_entries, 0);
  assert.deepEqual(Object.values(res.body.weekly_schedule).flat(), []);
  const closed = fakeRes();
  const api2 = await compiled('pages/api/poker/venue-tournament-calendar.js', deps);
  await withClock(SUNDAY_NIGHT, () => api2.default({ method: 'GET', query: { venue_id: '30' }, headers: {} }, closed));
  assert.equal(closed.statusCode, 404);
});

test('tournament alerts only match listed rooms on dates that are not over', async () => {
  const db = fakeDb({
    poker_venues: VENUES.map(v=>({...v,latitude:v.id===20 ? 39 : 36,longitude:-115})),
    venue_daily_tournaments: [...SCHEDULE,
      row('outside',20,{event_date:'2026-11-30',start_time:'1:00PM'}),
      row('removed',10,{event_date:'2026-11-30',flags:{cancelled:true}}),
    ].map(r=>({...r,pnm_reader_static_servable:true})),
    tournament_alert_preferences: [{ id: 'p', user_id: 'u1', center_lat:36,center_lng:-115,distance_mi:25, min_buyin: null, max_buyin: null, preferred_formats: [] }],
  });
  const api = await compiled('pages/api/poker/tournament-alerts.js', {
    '../../../src/lib/requestPace/pacedRouteBudget.mjs': pacedRouteBudget,
    '../../../src/lib/serverAuth': { getServerUserWithFallback: async () => ({ user: { id: 'u1' }, error: null }) },
    '../../../src/lib/supabaseServerClient': { createClient: () => db },
    '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
    '../../../src/lib/cors': { applyCors: () => true },
    '../../../src/lib/apiErrorHandler': { reportApiError() {} },
    '../../../src/lib/poker-near-me/listedRooms.mjs': listedRooms,
    '../../../src/lib/poker-near-me/alertWindow.mjs': await import('../src/lib/poker-near-me/alertWindow.mjs'),
    '../../../src/lib/poker-near-me/tournamentValue.mjs': await import('../src/lib/poker-near-me/tournamentValue.mjs'),
    '../../../src/lib/poker-near-me/localDiscovery.mjs': await import('../src/lib/poker-near-me/localDiscovery.mjs'),
    '../../../src/lib/poker-near-me/commanderTournamentBridge.mjs': commanderTournamentBridge,
  });
  const res = fakeRes();
  await withClock(SUNDAY_NIGHT, () => api.default({ method: 'GET', query: { match: 'true' }, headers: { authorization: 'Bearer t' } }, res));
  assert.equal(res.statusCode, 200);
  const ids = res.body.matches.map((m) => m.id);
  assert.ok(ids.length > 0);
  assert.ok(!ids.includes('closed-mon'), 'a retired room never triggers an alert');
  assert.ok(!ids.includes('strip-sat-past') && !ids.includes('shore-sun-now'), 'no date that is over');
  assert.ok(ids.includes('strip-dated-late'));
  assert.ok(!ids.includes('strip-tpl-late') && !ids.includes('strip-generated'));
  assert.ok(!ids.some(id=>['outside','removed','strip-sun-now','strip-sun-next'].includes(id)));
  assert.equal(res.body.distance_applied,true);
  const bad = fakeRes();
  await api.default({method:'GET',query:{match:'true',lat:36},headers:{authorization:'Bearer t'}},bad);
  assert.equal(bad.statusCode,400);
});

test('daily API changes location before pagination and never reuses a national result for GPS', async () => {
  const rooms = VENUES.map(room => room.id === 10 ? {...room, latitude:36.12, longitude:-115.17}
    : room.id === 20 ? {...room, latitude:39.36, longitude:-74.43} : room);
  const db = fakeDb({ poker_venues:rooms, venue_daily_tournaments:SCHEDULE, commander_home_games:[], social_pages:[] });
  const api = await compiled('pages/api/poker/daily-tournaments.js', dailyDeps(db));
  async function read(query) {
    const res = fakeRes();
    await withClock(SUNDAY_NIGHT, () => api.default({method:'GET',query:{day:'Sunday', ...query},headers:{}},res));
    return res;
  }
  const national = await read({});
  assert.ok(national.body.tournaments.some(t => t.venue_id === 10));
  assert.ok(national.body.tournaments.some(t => t.venue_id === 20));
  for (const [lat,lng,id] of [['36.12','-115.17',10],['39.36','-74.43',20]]) {
    const local = await read({lat,lng,radius:'25',limit:'1'});
    assert.equal(local.statusCode,200);
    assert.deepEqual(local.body.tournaments.map(t => t.venue_id),[id]);
  }
  const empty = await read({lat:'41.71',lng:'-87.75',radius:'25'});
  assert.deepEqual(empty.body.tournaments,[]);
  assert.equal((await read({lat:'41.71',radius:'25'})).statusCode,400);
});

test('Home Game tournaments require current publication and keep the exact Commander event across compact and full responses', async () => {
  const group = { id: 'group', name: 'Friday Game', club_code: 'GARAGE', city: 'Chicago', state: 'IL',
    is_active: true, is_private: false, inactivity_hidden_sent_at: null, created_at: RECENT, timezone: 'America/Los_Angeles',
    latitude: 41.882639, longitude: -87.622879 };
  const game = { id: 'occurrence', group, format: 'tournament', status: 'confirmed', game_type: 'nlh',
    scheduled_date: '2026-11-29', start_time: '22:00:00', title: 'Sunday Classic', buyin_min: 45 };
  const page = { id: 'p', linked_entity_type: 'home_group', linked_entity_id: 'group', slug: 'friday-game', is_public: true };
  const games = [game, { ...game, id: 'started', start_time: '21:00:00' }, { ...game, id: 'cancelled', status: 'cancelled' },
    { ...game, id: 'in-progress', status: 'in_progress' }, { ...game, id: 'eastern', timezone: 'America/New_York' }];
  for (const compact of ['0', '1']) {
    const pages = [{ ...page }];
    const db = fakeDb({ poker_venues: VENUES, venue_daily_tournaments: SCHEDULE, commander_home_games: games, social_pages: pages });
    const api = await compiled('pages/api/poker/daily-tournaments.js', dailyDeps(db));
    const run = async extra => {
      const res = fakeRes();
      await withClock(SUNDAY_NIGHT, () => api.default({ method: 'GET', headers: {},
        query: { day: 'all', compact, type: 'home_game', ...extra } }, res));
      assert.equal(res.statusCode, 200);
      return res;
    };
    const visible = await run();
    assert.match(visible.headers['Cache-Control'], /no-store/);
    assert.deepEqual(visible.body.tournaments.map(t => t.id), ['home_game_occurrence']);
    const row = visible.body.tournaments[0];
    assert.equal(homeGameUrl(row), '/hub/home-games/friday-game?seatEvent=occurrence');
    assert.equal(row.timezone, 'America/Los_Angeles');
    assert.doesNotMatch(JSON.stringify(visible.body), /41\.882639|87\.622879/);
    assert.equal((await run({ lat: '41.88', lng: '-87.62', radius: '10' })).body.tournaments.length, 1);
    assert.equal((await run({ lat: '40', lng: '-83', radius: '10' })).body.tournaments.length, 0);
    pages[0].home_listing = { paused: true };
    assert.equal((await run()).body.tournaments.length, 0, 'same URL cannot replay a cached listing');
  }
});

test('publication checks reject a conflicting page and cannot treat a failed lookup as an unlinked group', async () => {
  const game = { group: { id: 'g' } };
  const page = { linked_entity_type: 'home_group', linked_entity_id: 'g', is_public: true, slug: 'friday' };
  for (const hidden of [{ is_public: false }, { is_public: null }, { home_listing: { paused: true } }]) {
    const db = fakeDb({ social_pages: [page, { ...page, ...hidden }] });
    assert.deepEqual(await serving.listedHomeGameTournaments(db, [game]), []);
  }
  await assert.rejects(serving.listedHomeGameTournaments({ from() { throw new Error('down'); } }, [game]), /down/);
  const [unlinked] = await serving.listedHomeGameTournaments(fakeDb({ social_pages: [] }), [game]);
  assert.equal(unlinked.home_group_slug, null);
  assert.equal(homeGameUrl({ home_group_id: 'group', is_home_game: true, id: 'home_game_event' }), '/hub/venues/group');
  assert.equal(homeGameUrl({ slug: 'friday', seat_event_id: 'a/b' }), '/hub/home-games/friday?seatEvent=a%2Fb');
});
