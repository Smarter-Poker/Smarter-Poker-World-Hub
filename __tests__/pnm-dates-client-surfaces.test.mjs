// Poker Near Me client date surfaces (2026-11-29).
//
// Each page or component below decided "today" or printed a date from the
// wrong clock. These tests render or call the real code on fixed clocks and
// fail on the code before the fix:
//   - Tournaments This Weekend asked for "Friday" by name; on a weekend that
//     meant NEXT Friday, and the page stamped those rows as this weekend.
//   - Near Me Now fetched the first 100 starts in the country, so by early
//     afternoon "the next 6 hours near you" was empty.
//   - The lobby's Home Games pod used the UTC date and dropped tonight's game
//     after about 6 PM Central.
//   - The home-game dashboard parsed '2026-12-05' as UTC and printed Dec 4.
//   - /hub/daily-tournaments published "0 Tournaments" in its server HTML,
//     described online play, and offered four states.
//   - The venue check-in activity chart grouped by the UTC day.
//
// Viewer-zone cases run in a CHILD process started with an explicit TZ. In
// the shared CI process several earlier suites replace process.env with a
// plain copy, after which assigning process.env.TZ changes nothing, so an
// in-process zone switch would silently prove nothing on a UTC runner.
import assert from 'node:assert/strict';
import test, { mock } from 'node:test';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import * as pnmToday from '../src/lib/poker-near-me/pnmToday.mjs';
import * as weekendSchedule from '../src/lib/poker-near-me/weekendSchedule.mjs';
import * as dailyTournamentData from '../src/lib/poker-near-me/dailyTournamentData.mjs';
import * as lobbyGames from '../src/lib/poker-near-me/lobbyGames.mjs';
import * as locationUtils from '../src/lib/home-games/locationUtils.js';

const require = createRequire(import.meta.url);
const React = require('react');
const ts = require('typescript');
const renderer = require('react-test-renderer');
const { renderToStaticMarkup } = require('react-dom/server');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const SATURDAY_NIGHT = '2026-11-29T03:30:00Z'; // Sat 9:30 PM Central, Sat 7:30 PM Pacific
const SUNDAY_LATE = '2026-11-30T06:30:00Z'; // Sun 10:30 PM Pacific, Mon 12:30 AM Central

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

/** Compile a JSX/ESM file; listed deps are real, anything else is inert chrome. */
async function compiled(path, dependencies = {}) {
  const text = await read(path);
  const code = ts.transpileModule(text, {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    fileName: path.replace(/\.js$/, '.jsx'),
  }).outputText;
  const chrome = new Proxy({}, { get: (_t, key) => (key === '__esModule' ? true : () => null) });
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', code)((name) => {
    if (name === 'react' || name === 'react/jsx-runtime') return require(name);
    if (Object.hasOwn(dependencies, name)) return dependencies[name];
    if (name.endsWith('/manualOrigin.mjs')) return require('../src/lib/poker-near-me/manualOrigin.mjs');
    if (name.endsWith('/lobbyGames.mjs')) return lobbyGames;
    if (name.endsWith('/useOriginPicker')) return {__esModule:true, default: () => ({manual:false, picker:null, open:assert.fail})};
    return chrome;
  }, mod, mod.exports);
  return mod.exports;
}

async function withClock(instant, run) {
  mock.timers.enable({ apis: ['Date'], now: Date.parse(instant) });
  try { return await run(); } finally { mock.timers.reset(); }
}

// The zone this process was started in for viewer-zone cases, or null.
const ZONE_CHILD = process.env.PNM_DATES_ZONE_CHILD || null;
/** A case that needs the viewer's runtime zone; it runs only in that child. */
function zoneTest(zone, name, fn) {
  if (ZONE_CHILD === zone) test(name, fn);
}
/** A case that runs in the ordinary (parent) process. */
function parentTest(name, fn) {
  if (!ZONE_CHILD) test(name, fn);
}
function runZoneChild(zone) {
  const env = { ...process.env, TZ: zone, PNM_DATES_ZONE_CHILD: zone };
  delete env.NODE_TEST_CONTEXT;
  // The parent reads the child's TAP summary, so the child is told to print TAP.
  // Node's default reporter differs by version and terminal (Node 24 in CI prints
  // the spec summary), and an unpinned reporter made this check fail on CI only.
  const child = spawnSync(process.execPath, ['--test-reporter=tap', fileURLToPath(import.meta.url)], { env, encoding: 'utf8', timeout: 120000 });
  assert.equal(child.status, 0, `viewer-zone cases failed in ${zone}:\n${child.stdout}\n${child.stderr}`);
  assert.match(child.stdout, /# pass [1-9]/, `the ${zone} child ran its cases`);
  assert.match(child.stdout, /# fail 0/);
}
parentTest('viewer-zone cases hold for a Pacific viewer (child process, TZ=America/Los_Angeles)', () => runZoneChild('America/Los_Angeles'));
parentTest('viewer-zone cases hold for a Central viewer (child process, TZ=America/Chicago)', () => runZoneChild('America/Chicago'));

/* ------------------------------------------------------------------ *
 * Tournaments This Weekend
 * ------------------------------------------------------------------ */

function weekendDeps(keys) {
  return {
    swr: { __esModule: true, default: (key) => { keys.push(key); return { data: undefined, isLoading: false }; } },
    'next/link': { __esModule: true, default: ({ href, children }) => React.createElement('a', { href }, children) },
    'next/router': { useRouter: () => ({ query: {}, back() {}, push() {} }) },
    '../../../src/lib/poker-near-me/weekendSchedule.mjs': weekendSchedule,
    '../../../src/lib/poker-near-me/pnmToday.mjs': pnmToday,
    // Room-count chrome is not under test here; inert stand-ins keep it out.
    '../../../src/lib/venueStatsContext.mjs': {
      useRoomLabel: () => '470+',
      useWithVenueStats: () => (render) => render(),
      withPageVenueStats: (Page) => Page,
    },
    '../../../src/lib/venueClaims.mjs': { currentRoomLabel: () => '470+' },
    '../../../src/lib/seo/eventSchemaHelpers.mjs': {
      DEFAULT_EVENT_IMAGE: 'https://smarter.poker/og.png',
      deriveEventEndDate: (start) => start,
      deriveOfferValidFrom: (start) => start,
    },
    '../../../src/config/hamburgerMenus': { getMenuConfig: () => ({ menuItems: [], bottomLinks: [] }) },
    '../../../src/lib/poker-near-me/structuredData': { buildDailyTournamentSchema: () => ({}), serializePokerJsonLd: () => '{}' },
    '../../../src/lib/seo/hubPageSchema': { datasetSchema: () => ({}), faqSchema: () => ({}), breadcrumbSchema: () => ({}) },
  };
}

parentTest('the weekend page asks for each weekend date exactly, never for a weekday name', async () => {
  const keys = [];
  const page = await compiled('pages/hub/tournaments/this-weekend.js', weekendDeps(keys));
  const info = weekendSchedule.getWeekendDates(new Date(SATURDAY_NIGHT));
  renderToStaticMarkup(React.createElement(page.default, { initialWeekendInfo: info, initialTodayIso: '2026-11-28', initialTournaments: [] }));
  const requested = keys.filter(Boolean);
  for (const date of ['2026-11-27', '2026-11-28', '2026-11-29']) {
    assert.ok(requested.includes(`/api/poker/daily-tournaments?exact_date=${date}`), `asks for ${date}`);
  }
  assert.ok(requested.every((key) => !/[?&]day=/.test(key)), 'no request by weekday name');
});

parentTest('a dated row on another weekend is not this weekend, even when its weekday is Friday', async () => {
  const page = await compiled('pages/hub/tournaments/this-weekend.js', weekendDeps([]));
  const weekend = ['2026-11-27', '2026-11-28', '2026-11-29'];
  const rows = [
    { id: 'this-fri', event_date: '2026-11-27', weekendDay: 'Friday' },
    { id: 'next-fri', event_date: '2026-12-04', weekendDay: 'Friday' },
    { id: 'undated', weekendDay: 'Saturday' },
  ];
  const kept = page.filterTonightWeekendTournaments(rows, { mode: 'weekend', weekendDates: weekend }).map((r) => r.id);
  assert.deepEqual(kept, ['this-fri', 'undated']);
  assert.equal(page.weekendDayRequestPath('2026-11-27'), '/api/poker/daily-tournaments?exact_date=2026-11-27');
  assert.equal(page.weekendDayRequestPath('Friday'), null);
});

parentTest('a failed schedule response is an error, not an empty weekend', async () => {
  const page = await compiled('pages/hub/tournaments/this-weekend.js', weekendDeps([]));
  const previous = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: false, status: 503, json: async () => ({ success: false, error: 'Daily tournament source incomplete', tournaments: [] }) });
  try {
    await assert.rejects(page.fetchWeekendSchedule('/api/poker/daily-tournaments?exact_date=2026-11-27'), /source incomplete/);
  } finally { globalThis.fetch = previous; }
});

zoneTest('America/Los_Angeles', 'after hydration the weekend is re-read on the viewer clock, not the cached server dates', async () => {
  assert.equal(new Date(SUNDAY_LATE).getDate(), 29, 'this child really runs on Pacific time');
  await withClock(SUNDAY_LATE, async () => {
    const keys = [];
    const page = await compiled('pages/hub/tournaments/this-weekend.js', weekendDeps(keys));
    // The edge-cached HTML was rendered in Central, where it is already Monday.
    const serverInfo = weekendSchedule.getWeekendDates(new Date(), 'America/Chicago');
    assert.equal(serverInfo.friday, '2026-12-04');
    let tree;
    await renderer.act(async () => {
      tree = renderer.create(React.createElement(page.default, { initialWeekendInfo: serverInfo, initialTodayIso: '2026-11-30', initialTournaments: [] }));
    });
    assert.ok(keys.includes('/api/poker/daily-tournaments?exact_date=2026-11-29'), 'the Pacific viewer is still on this Sunday');
    await renderer.act(async () => tree.unmount());
  });
});

parentTest('the weekend helper defaults to the platform zone and keeps its label', () => {
  const info = weekendSchedule.getWeekendDates(new Date('2026-11-30T05:30:00Z'));
  assert.equal(info.friday, '2026-11-27', 'Sunday 11:30 PM Central is still this weekend (New York said next)');
  assert.equal(info.referenceDay, 'Sunday');
  assert.equal(info.weekendRangeLabel, 'Nov 27 – 29, 2026');
  assert.equal(weekendSchedule.getWeekendDates(new Date('2026-10-30T12:00:00Z'), 'America/New_York').weekendRangeLabel, 'Oct 30 – Nov 1, 2026');
});

/* ------------------------------------------------------------------ *
 * Near Me Now
 * ------------------------------------------------------------------ */

function haversineMiles(lat1, lng1, lat2, lng2) {
  const r = (d) => (d * Math.PI) / 180;
  const a = Math.sin(r(lat2 - lat1) / 2) ** 2 + Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(r(lng2 - lng1) / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.sqrt(a));
}

parentTest('Near Me Now asks for its nearby rooms and a start window, with no row cap', async () => {
  const feed = await compiled('src/components/poker-near-me/NearMeNowFeed.jsx', {
    './pnm-utils': { haversineMiles, timeAgo: () => 'now', getZonedNow: () => null, resolveVenueTimeZone: () => null },
  });
  const calls = [];
  const previous = globalThis.fetch;
  globalThis.fetch = async (url) => { calls.push(String(url)); return { ok: true, status: 200, json: async () => ({ success: true, venues: {}, tournaments: [], promotions: [] }) }; };
  const venues = [
    { id: 2, name: 'Room Two', latitude: 39.54, longitude: -119.80 },
    { id: 1, name: 'Room One', latitude: 39.53, longitude: -119.81 },
    { id: 'sp-9', name: 'Social Page', latitude: 39.53, longitude: -119.82 },
    { id: 3, name: 'Far Room', latitude: 36.17, longitude: -115.14 },
  ];
  let tree;
  try {
    await renderer.act(async () => {
      tree = renderer.create(React.createElement(feed.default, { userLocation: { lat: 39.53, lng: -119.81 }, venues }));
    });
    for (let i = 0; i < 5; i++) await renderer.act(() => new Promise((r) => setImmediate(r)));
  } finally {
    globalThis.fetch = previous;
    await renderer.act(async () => tree?.unmount());
  }
  const tournamentCalls = calls.filter((url) => url.includes('/api/poker/daily-tournaments'));
  assert.equal(tournamentCalls.length, 1);
  const url = new URL(tournamentCalls[0], 'https://smarter.poker');
  assert.equal(url.searchParams.get('venue_ids'), '1,2', 'nearby catalog rooms only, sorted');
  assert.equal(url.searchParams.get('starts_after_min'), '-30');
  assert.equal(url.searchParams.get('starts_before_min'), '360');
  assert.equal(url.searchParams.get('limit'), null, 'no arbitrary national cap');

  const noFix = feed.nearMeTournamentRequestPath(venues, () => true, () => null, false);
  assert.equal(new URL(noFix, 'https://smarter.poker').searchParams.get('venue_ids'), null, 'without GPS only the window applies');
  assert.equal(feed.nearMeTournamentRequestPath([], () => false, () => null, true), null, 'nothing nearby asks for nothing');
});

/* ------------------------------------------------------------------ *
 * Home games
 * ------------------------------------------------------------------ */

zoneTest('America/Chicago', 'the Home Games pod uses the confirmed occurrence and the room calendar', async () => {
  assert.equal(new Date(SATURDAY_NIGHT).getDate(), 28, 'this child really runs on Central time');
  const pod = await compiled('src/components/poker-near-me/lobby/PodHomeGames.jsx', {
    '../../../lib/poker-near-me/pnmToday.mjs': pnmToday,
  });
  await withClock(SATURDAY_NIGHT, async () => {
    const group = { id: 'g', next_game_id: 'event', next_game_date: '2026-11-28', next_game_format: 'tournament',
      default_game_type: 'nlh', typical_buyin_min: 120, next_game_buyin_min: 45 };
    const tonight = pod.buildNextGameTournaments(group);
    assert.equal(tonight[0].id, 'event');
    assert.equal(tonight[0].buy_in, 45);
    assert.deepEqual(pod.buildNextGameTournaments({ ...group, next_game_format: 'cash' }), []);
    assert.deepEqual(pod.buildNextGameTournaments({ ...group, next_game_id: null }), []);
    assert.equal(pod.buildNextGameTournaments({ ...group, next_game_date: '2026-11-29', next_game_zone: 'Europe/London' })[0]._is_today, true);
    assert.equal(tonight.length, 1, 'UTC says Sunday; the viewer is on Saturday night');
    assert.equal(tonight[0]._is_today, true);
    assert.equal(tonight[0]._days_away, 0);
    const nextWeek = pod.buildNextGameTournaments({ ...group, next_game_date: '2026-12-05' });
    assert.equal(nextWeek[0]._days_away, 7);
    assert.deepEqual(pod.buildNextGameTournaments({ ...group, next_game_date: '2026-11-27' }), [], 'yesterday is gone');
  });
});

zoneTest('America/Chicago', 'the home-game dashboard prints a scheduled date on its own day', async () => {
  assert.equal(new Date('2026-12-05').getDate(), 4, 'the old parse: UTC midnight is Dec 4 in Central');
  const dashboard = await compiled('pages/hub/home-games/[slug]/dashboard.js', {
    '../../../../src/lib/poker-near-me/pnmToday.mjs': pnmToday,
  });
  await withClock(SATURDAY_NIGHT, async () => {
    assert.deepEqual(dashboard.eventDateBadge('2026-12-05'), { month: 'Dec', day: 5 });
    assert.deepEqual(dashboard.eventDateBadge('2026-12-01'), { month: 'Dec', day: 1 }, 'the 1st is not last month');
    assert.deepEqual(dashboard.eventDateBadge(null), { month: '-', day: '-' });
  });
  const source = await read('pages/hub/home-games/[slug]/dashboard.js');
  assert.doesNotMatch(source, /new Date\(ev\.scheduled_date\)/);
});

/* ------------------------------------------------------------------ *
 * /hub/daily-tournaments
 * ------------------------------------------------------------------ */

async function dailyPage(keys) {
  return compiled('pages/hub/daily-tournaments.js', {
    swr: { __esModule: true, default: (key) => { keys.push(key); return { isLoading: true, mutate() {} }; } },
    'next/link': { __esModule: true, default: ({ children }) => React.createElement('a', null, children) },
    'next/router': { useRouter: () => ({ pathname: '/hub/daily-tournaments', query: {} }) },
    '../../src/lib/home-games/locationUtils': locationUtils,
    '../../src/config/hamburgerMenus': { getMenuConfig: () => ({}) },
    '../../src/lib/poker-near-me/scheduleTemporal.mjs': { sourceVerificationTime: () => null },
    '../../src/lib/poker-near-me/structuredData': { buildDailyTournamentSchema: () => null, serializePokerJsonLd: () => 'null' },
    '../../src/lib/seo/hubPageSchema': { datasetSchema: () => ({}), faqSchema: () => ({}), breadcrumbSchema: () => ({}) },
    '../../src/lib/venueCount.mjs': { VENUE_COUNT_LABEL: '470+' },
  });
}

parentTest('the daily page server HTML says it is loading instead of publishing zero tournaments', async () => {
  const page = await dailyPage([]);
  const html = renderToStaticMarkup(React.createElement(page.default));
  assert.match(html, /Loading Tournament Schedules/);
  assert.doesNotMatch(html, /0 Tournaments At/);
  const source = await read('pages/hub/daily-tournaments.js');
  assert.doesNotMatch(source, /Compete against players worldwide/i, 'the description is about live rooms, not online play');
  assert.match(source, /description="Live poker tournaments running today at US casino poker rooms and card rooms\./);
});

zoneTest('America/Los_Angeles', 'the daily page sends the viewer date for a weekday tab', async () => {
  const keys = [];
  const page = await dailyPage(keys);
  await withClock(SUNDAY_LATE, async () => {
    let tree;
    await renderer.act(async () => { tree = renderer.create(React.createElement(page.default)); });
    const last = new URL(keys.filter(Boolean).at(-1), 'https://smarter.poker');
    assert.equal(last.searchParams.get('day'), 'Sunday');
    assert.equal(last.searchParams.get('exact_date'), '2026-11-29', 'Sunday night in Los Angeles, not Monday in New York');
    await renderer.act(async () => tree.unmount());
  });
  assert.equal(page.viewerDateForWeekday('Friday', new Date(2026, 10, 29, 22)), '2026-12-04');
  assert.equal(page.viewerDateForWeekday('Sunday', new Date(2026, 10, 29, 22)), '2026-11-29');
});

parentTest('the state filter lists the states the schedule actually serves', async () => {
  const page = await dailyPage([]);
  const first = page.mergeStateOptions([], { TX: [], IL: [], Unknown: [], MI: [] }, null);
  assert.deepEqual(first.map((o) => o.abbr), ['IL', 'MI', 'TX'], 'sorted by name, unknown dropped');
  assert.equal(first[0].name, 'Illinois');
  const filtered = page.mergeStateOptions(first, { MI: [] }, { abbr: 'MI', name: 'Michigan' });
  assert.equal(filtered, first, 'filtering to one state keeps the others listed');
  const source = await read('pages/hub/daily-tournaments.js');
  assert.doesNotMatch(source, /POPULAR_STATES/);
});

/* ------------------------------------------------------------------ *
 * Check-in activity
 * ------------------------------------------------------------------ */

parentTest('check-in activity counts an evening check-in on the venue day, and today is the last bar', async () => {
  const tables = {
    poker_venues: [{ id: 7, state: 'IL', timezone: null }],
    venue_checkins: [
      { id: 'a', venue_id: 7, created_at: '2026-11-29T02:00:00Z' }, // Sat 8 PM Central
      { id: 'b', venue_id: 7, created_at: '2026-11-28T15:00:00Z' }, // Sat 9 AM Central
    ],
  };
  const db = {
    from(table) {
      const filters = [];
      const q = {
        select() { return q; },
        eq(c, v) { filters.push((r) => String(r[c]) === String(v)); return q; },
        gte(c, v) { filters.push((r) => r[c] >= v); return q; },
        order() { return q; },
        rows() { return (tables[table] || []).filter((r) => filters.every((f) => f(r))); },
        range(a, b) { return Promise.resolve({ data: q.rows().slice(a, b + 1), error: null }); },
        maybeSingle() { return Promise.resolve({ data: q.rows()[0] ?? null, error: null }); },
      };
      return q;
    },
  };
  const api = await compiled('pages/api/poker/checkins/activity.js', {
    '../../../../src/lib/supabaseServerClient': { createClient: () => db },
    '../../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: { read: {} } },
    '../../../../src/lib/apiErrorHandler': { reportApiError() {} },
    '../../../../src/lib/poker-near-me/dailyTournamentData.mjs': dailyTournamentData,
    '../../../../src/lib/poker-near-me/pnmToday.mjs': pnmToday,
  });
  const res = { statusCode: 200, body: null, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
  await withClock(SATURDAY_NIGHT, () => api.default({ method: 'GET', query: { venue_id: '7' }, headers: {} }, res));
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.days.length, 7);
  assert.equal(res.body.days.at(-1).date, '2026-11-28', 'the venue is on Saturday; UTC said Sunday');
  assert.equal(res.body.days.at(-1).dayName, 'Sat');
  assert.equal(res.body.days.at(-1).count, 2);
  assert.equal(res.body.timezone, 'America/Chicago');
});
