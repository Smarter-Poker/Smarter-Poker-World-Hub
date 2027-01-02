/**
 * Owner, 2027-01-01: live and active cash games show about how many tables are going, from
 * what was collected about each room. They had read "Live Count Unknown" on all 408 rooms
 * because the estimate came from a separate program, and the program had been switched off.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { roomClock, usualTablesByGame, usualTablesThroughTheDay, withUsualTables } from '../src/lib/poker-near-me/usualTables.mjs';
import { buildLiveCashGameIndex, findLiveCashGameEntry } from '../src/lib/poker-near-me/liveCashGameData.js';
import { venueLiveGameSections } from '../src/lib/poker-near-me/venueLiveGameSections.mjs';
import { cashGameFacts } from '../src/lib/poker-near-me/cashGameView.mjs';

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const room = { id: 7, name: 'Test Room', timezone: 'America/Chicago', hours: '24/7', venue_type: 'casino', poker_tables: 20 };
const runs = (...all) => all.map((runs_schedule, index) => ({ game_name: `${index + 1}/${index + 3} No Limit Holdem`, runs_schedule }));
const sum = (list) => list.reduce((total, count) => total + (count || 0), 0);
// Friday January 8 2027, 8 PM and the next 5 AM in Chicago.
const night = Date.parse('2027-01-09T02:00:00Z');
const dawn = Date.parse('2027-01-09T11:00:00Z');
const tuesday = Date.parse('2027-01-06T02:00:00Z');

test('tables rise and fall through the day and the week', () => {
  const games = runs('Always', 'Always', 'Always', 'One or two tables', 'Most evenings', 'Weekends');
  assert.equal(sum(usualTablesByGame(games, room, night)), 7);
  assert.ok(sum(usualTablesByGame(games, room, dawn)) < 4);
  assert.ok(sum(usualTablesByGame(games, room, tuesday)) < 7);
  const day = usualTablesThroughTheDay(games, room, night);
  assert.equal(day.length, 24);
  assert.equal(Math.max(...day), day[20]);
  assert.equal(sum(usualTablesByGame(games, room, night)), day[20], 'the chart and the count are one estimate');
});

test('it never says more than the listing supports', () => {
  assert.equal(sum(usualTablesByGame(runs('Always', 'Always', 'Always'), { ...room, poker_tables: 2 }, night)), 2, 'never more tables than the room has');
  assert.deepEqual(usualTablesByGame(runs('Occasionally', 'Rarely', 'Once per month', ''), room, night), [null, null, null, null], 'too little to go on is unknown, not a number');
  assert.equal(sum(usualTablesByGame(runs('Always'), { ...room, hours: 'Daily 10am-2am' }, dawn)), 0, 'a closed room has none');
  assert.deepEqual(usualTablesByGame(runs('Always'), { ...room, hours: 'Reported closed since November 12, 2026 (call before you go)' }, night), [null]);
  assert.deepEqual(usualTablesByGame(runs('Always'), { ...room, timezone: null }, night), [null], 'no clock, no count');
  assert.equal(usualTablesByGame(runs('Always'), room, dawn)[0], 1, 'a game that always runs is running');
  assert.deepEqual(roomClock('America/Chicago', Date.parse('2027-01-09T07:00:00Z')), { hour: 1, day: 5 }, '1 AM on Saturday is Friday night');
});

test('an estimate says it is one, and a room that reports its own count keeps it', () => {
  const rows = runs('Always', 'Rarely').map((row) => ({ ...row, bravo_slug: 'pa-test', source: 'pokeratlas', observation_kind: 'catalog', data_quality: 'catalog_verified', scrape_timestamp: new Date(night).toISOString() }));
  const [estimated, listed] = withUsualTables(rows, () => room, night);
  assert.equal(estimated.observation_kind, 'modeled');
  assert.equal(estimated.data_quality, 'modeled_estimate');
  assert.equal(estimated.players_waiting, null, 'nobody knows the waiting list');
  assert.equal(listed, rows[1]);
  assert.deepEqual(withUsualTables(rows, () => room, night, () => true), rows);
  const expired = [{ ...rows[0], data_quality: 'expired' }];
  assert.deepEqual(withUsualTables(expired, () => room, night), expired);
  const facts = cashGameFacts({ game: '1/3 No Limit Holdem', source: 'pokeratlas', observation_kind: 'estimated', is_simulated: true, tables_running: 3, scraped_at: estimated.scrape_timestamp }, { data_mode: 'estimated' }, night);
  assert.equal(facts.status, 'estimated');
  assert.equal(facts.tables, 3, 'the Live Games tab shows the estimate, though PokerAtlas listed the game');
});

test('the feed works the estimate out itself, so no stopped program can blank it', () => {
  const route = read('pages/api/poker/live-tables.js');
  assert.equal((route.match(/estimateListedRooms\((?:listed, liveRooms, listNow, learned|data \|\| \[\], reports, responseNow, learned)\)/g) || []).length, 2);
  const estimator = read('src/lib/poker-near-me/usualTables.mjs');
  assert.doesNotMatch(estimator, /supabase|fetch\(|Math\.random/);
  for (const file of ['src/components/poker-near-me/LiveGamesFeed.jsx', 'pages/hub/venues/[id].js']) assert.match(read(file), /USUAL_TABLES_NOTE/);
});

test('the whole way from the feed to the room page, the estimate survives', () => {
  // 2027-01-01: every half had a passing test, and the adapter between them dropped every
  // estimate because PokerAtlas listed the game, and dropped the hours with it.
  const at = new Date().toISOString();
  const game = (name, tables) => ({ game: name, tables_running: tables, source: 'pokeratlas', is_simulated: true, observation_kind: 'estimated', live_count_known: true, data_quality: 'modeled_estimate', scraped_at: at });
  const room = (tables) => ({ bravo_slug: 'pa-test-room', venue_name: 'Test Room', state: 'NV', last_updated: at, data_mode: 'estimated', is_simulated: true, live_count_known: true, games: [game('1/3 No Limit Holdem', tables), { game: '5/10 PLO', source: 'pokeratlas', observation_kind: 'catalog', data_quality: 'catalog_verified', live_count_known: false, tables_running: null, scraped_at: at }], usual_tables_by_hour: Array(24).fill(2) });
  const entry = (tables) => findLiveCashGameEntry({ name: 'Test Room', state: 'NV', pokeratlas_slug: 'test-room' }, buildLiveCashGameIndex({ venues: [room(tables)] }));
  const busy = entry(3);
  assert.equal(busy.tables_running, 3);
  assert.equal(busy.data_mode, 'estimated');
  assert.equal(busy.usual_tables_by_hour.length, 24);
  const shown = venueLiveGameSections(busy);
  assert.deepEqual(shown.estimated, [{ game: '1/3 No Limit Holdem', tables: 3 }]);
  assert.deepEqual(shown.spread.map((g) => g.game), ['5/10 PLO'], 'a game with no estimate still has no count');
  const quiet = venueLiveGameSections(entry(0));
  assert.equal(quiet.hasEstimate, true);
  assert.equal(quiet.spread.length, 2, 'a quiet hour does not make a game disappear');
});
