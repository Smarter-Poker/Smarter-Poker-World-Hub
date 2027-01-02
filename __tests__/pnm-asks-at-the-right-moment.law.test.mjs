// Nobody had ever reported tables when this was built (2027-01-01): zero reports, zero players.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { forgetHeading, rememberHeading, roomToAskAbout, roomToLog, tablesTold } from '../src/lib/poker-near-me/arrivalAsk.mjs';
import { estimateBasis, usualTablesByGame } from '../src/lib/poker-near-me/usualTables.mjs';
import { learnedScale } from '../src/lib/poker-near-me/learnedTables.mjs';
import { ESTIMATE_BASIS_NOTE } from '../src/lib/poker-near-me/usualTablesNote.mjs';
import { cashGameCountLabel, runsOnEventDays } from '../src/lib/poker-near-me/liveCashGameData.js';
import { roomsDue } from '../src/lib/poker-near-me/roomsDue.mjs';
import { buildLiveCashGameIndex } from '../src/lib/poker-near-me/liveCashGameData.js';
import { watchRoomFacts } from '../src/lib/ops/pokerNearMeWatch.mjs';
import { POKER_MAP_LEGEND_ITEMS } from '../src/components/poker-near-me/mapPresentation.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const memory = () => { const kept = new Map(); return { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) }; };
const MIN = 60_000;

test('a player who set off is asked when they could have arrived, once, and not the next day', () => {
  const store = memory();
  rememberHeading({ id: 1844, name: 'Horseshoe Hammond' }, 0, store);
  assert.equal(roomToAskAbout(5 * MIN, store), null, 'still driving');
  assert.deepEqual(roomToAskAbout(45 * MIN, store), { id: '1844', name: 'Horseshoe Hammond' });
  assert.equal(roomToAskAbout(7 * 60 * MIN, store), null, 'gone home');
  forgetHeading(store);
  assert.equal(roomToAskAbout(45 * MIN, store), null, 'answered');
  rememberHeading({ id: 'javascript:1', name: 'x' }, 0, store);
  assert.equal(roomToAskAbout(45 * MIN, store), null);
  assert.equal(roomToAskAbout(0, { getItem: () => '{broken' }), null);
});

test('every way to set off starts the question, and a check-in asks at once', () => {
  const page = read('pages/hub/venues/[id].js');
  assert.match(page, /if \(mode === 'directions'\) \{\s*rememberHeading\(venue\);/);
  assert.match(page, /ask=\{justCheckedIn \|\| ask === 'tables'\}/);
  assert.equal(read('src/components/poker-near-me/VenueMobileActionBar.jsx').match(/rememberHeading\(venue\)/g).length, 2);
  assert.match(read('src/components/poker-near-me/lobby/LobbyOverlay.jsx'), /<ArrivalAsk\/>/);
  assert.match(read('src/components/poker-near-me/ReportTables.jsx'), /tablesTold\(\)/);
});

const room = { id: 1, timezone: 'America/Chicago', hours: '24/7', poker_tables: 20 };
const friday8pm = Date.parse('2027-01-09T02:00:00Z');

test('a number says what stands behind it', () => {
  const steady = [{ game_name: '1/3 NLH', runs_schedule: 'Always' }];
  assert.equal(estimateBasis(steady, room), 'usual');
  assert.equal(estimateBasis(steady, { ...room, hours: '' }), 'rough');
  assert.equal(estimateBasis([{ game_name: '1/3 NLH', runs_schedule: 'During Busier Hours' }], room), 'rough');
  assert.equal(estimateBasis(steady, { ...room, usual_scale: 1.5 }), 'players');
  assert.deepEqual(Object.keys(ESTIMATE_BASIS_NOTE).sort(), ['players', 'rough', 'usual']);
  assert.match(read('pages/hub/venues/[id].js'), /ESTIMATE_BASIS_NOTE\[bravoLiveTables\.estimate_basis\]/);
});

test('when players keep finding something else entirely, no number is shown', () => {
  const games = [{ game_name: '1/3 NLH', runs_schedule: 'Always' }];
  const reports = [1, 2, 3, 4, 5].map((n) => ({ user_id: `p${n % 3}`, stakes: '1/3', game_type: 'NLH', table_count: 9, created_at: new Date(friday8pm).toISOString() }));
  assert.equal(learnedScale(reports, games, room).scale, 0);
  assert.deepEqual(usualTablesByGame(games, { ...room, usual_scale: 0 }, friday8pm), [null]);
  assert.match(read('pages/api/poker/live-tables.js'), /id in scales && \{ usual_scale/, 'a scale of zero is passed on, not dropped');
});

test('a room that runs on event days says so', () => {
  for (const hours of ['Event days 12:30pm-12:30am (confirm host and date)', 'Charity event weekends only (confirm dates with the organizer)', 'Annual charity event (see website for next date)', 'Times vary by host and event (check the regional calendar)']) assert.ok(runsOnEventDays(hours), hours);
  for (const hours of ['24/7', 'Daily 10am-4am', '', null, 'Sun 12pm-2am (closed for private events)']) assert.ok(!runsOnEventDays(hours), String(hours));
  assert.equal(cashGameCountLabel({ data_mode: 'catalog' }, 'Event days 12pm'), 'Runs On Event Days');
  assert.equal(cashGameCountLabel({ data_mode: 'catalog' }, '24/7'), 'Games Listed, Live Count Unknown');
});

test('staff see the rooms nobody has checked, and one alert while there are too many', async () => {
  const now = Date.parse('2027-06-01T15:02:00Z');
  const fresh = { name: 'A', hours: '24/7', phone: '1', stakes_cash: ['$1/$3'], last_verified_at: '2027-05-20' };
  const rooms = [{ ...fresh, id: 1 }, { ...fresh, id: 2, last_verified_at: null }, { ...fresh, id: 3, hours: '' }, { ...fresh, id: 4, last_verified_at: '2027-01-01' }];
  const due = roomsDue(rooms, now);
  assert.deepEqual([due.total, due.overdue, due.missing, due.rooms.map((r) => r.id)], [4, 2, 1, [2, 4, 3]]);
  let unread = 10;
  const counted = (count) => ({ error: null, count, lt: () => Promise.resolve({ error: null, count: unread }) });
  const db = (data) => ({ from: (table) => (table === 'venue_daily_tournaments'
    ? { select: () => ({ eq: () => ({ gte: () => Object.assign(Promise.resolve({ error: null, count: 100 }), counted(100)) }) }) }
    : { select: () => ({ eq: () => ({ in: () => ({ limit: async () => ({ data, error: null }) }) }) }) }) });
  const sent = []; let open = [];
  const run = (data, nowMs = now) => watchRoomFacts(db(data), { nowMs, record: async (rows) => sent.push(...rows), findOpen: async () => open });
  assert.deepEqual(await run(rooms, now + 10 * MIN), { skipped: true });
  await run(rooms); assert.equal(sent.at(-1).status, 'firing');
  open = ['a']; await run(rooms); assert.equal(sent.length, 1, 'one alert while it lasts');
  await run([rooms[0]]); assert.equal(sent.at(-1).status, 'resolved');
  open = []; unread = 41; await run([rooms[0]]); assert.match(sent.at(-1).payload.summary, /41 of 100 upcoming tournaments/);
  assert.match(read('pages/api/cron/critical-pager.js'), /await watchRoomFacts\(sb\)/);
});

test('the map key names what the map draws, and where the player is stays on the phone', () => {
  assert.deepEqual(POKER_MAP_LEGEND_ITEMS.map((item) => item.label), ['You Are Here', 'A Poker Room', 'A Room You Saved', 'Rooms Close Together']);
  const map = read('src/components/poker-near-me/VenueMap.jsx');
  const here = map.slice(map.indexOf('const showWhereIAm'), map.indexOf('recenterRef.current = viewCenter'));
  assert.match(here, /getCurrentPosition/);
  assert.doesNotMatch(here, /fetch\(|localStorage|sessionStorage|capturePokerNearMeEvent|trackPnm|setUserLocation/);
});

test('the sheet that shows a room is part of the page, never a download that can fail at the tap', () => {
  const page = read('pages/hub/poker-near-me/[pnmTab].js');
  assert.match(page, /^import FullScreenPageOverlay from '/m);
  assert.doesNotMatch(page, /import\('[^']*FullScreenPageOverlay'\)/);
});

test('every table fact the room page reads survives the trip from the feed', () => {
  // The feed sent what an estimate is based on and the page asked for it; the step between
  // passes only the fields it names, and dropped it without a word (live 2027-01-01).
  const page = read('pages/hub/venues/[id].js');
  const [entry] = Object.values(buildLiveCashGameIndex({ venues: [{ venue_id: 7, venue_name: 'River Room', estimate_basis: 'usual', games: [] }] }));
  assert.equal(entry.estimate_basis, 'usual');
  const wanted = new Set([...page.matchAll(/bravoLiveTables\??\.([a-z_]+)/g)].map((found) => found[1]));
  assert.ok(wanted.has('estimate_basis'));
  for (const field of wanted) assert.ok(field in entry, `${field} is read by the room page and never arrives`);
});

test('the session is asked about after the game, once, and not to somebody still at the table', () => {
  const kept = new Map();
  const store = { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value), removeItem: (key) => kept.delete(key) };
  const left = Date.parse('2027-01-02T00:00:00Z');
  const hour = 3600e3;
  rememberHeading({ id: 7, name: 'River Room' }, left, store);
  assert.equal(roomToLog(left + 2 * hour, store), null);
  assert.ok(roomToAskAbout(left + 2 * hour, store));
  tablesTold(left + 2 * hour, store);
  assert.equal(roomToAskAbout(left + 2 * hour, store), null, 'the tables are asked once');
  assert.deepEqual(roomToLog(left + 4 * hour, store), { id: '7', name: 'River Room' });
  assert.equal(roomToLog(left + 49 * hour, store), null);
  forgetHeading(store);
  assert.equal(roomToLog(left + 4 * hour, store), null);
});
