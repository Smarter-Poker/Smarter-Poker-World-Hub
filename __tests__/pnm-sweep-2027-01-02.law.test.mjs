/**
 * LAW: what the full sweep of 2027-01-02 found, each held where it broke. The screens half is in
 * e2e/pnm-smarterdesign-render.spec.ts ("with no area chosen no screen says nothing was found").
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { agreeingReport } from '../src/lib/poker-near-me/tableReportReward.mjs';
import { describeLateRegWindow, minutesUntilDoorsClose } from '../src/lib/poker-near-me/tournamentValue.mjs';
import { tournamentsForIntent } from '../src/lib/poker-near-me/intentPages.mjs';
import { gateDecision } from '../src/lib/push/push-gate.js';

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('every dated tournament is its own row: none is folded into another', () => {
  const api = read('pages/api/poker/daily-tournaments.js');
  assert.doesNotMatch(api, /clusterKey|is_clustered|\bflights\b\s*:/);
  assert.match(api, /tournaments = dedupedTournaments\.map/);
});

test('near a point the nearest rooms come first, and the page is cut after that', () => {
  const api = read('pages/api/poker/venues.js');
  const sorted = api.indexOf('a.distance_mi - b.distance_mi');
  const cut = api.indexOf('core.slice(offset, offset + maxResults)');
  assert.ok(sorted > 0 && cut > sorted, 'sorted by distance, then cut');
  assert.match(api, /range\(nearPoint \? 0 : offset, nearPoint \? 999/);
});

test('two players who name one game differently still agree, and different stakes do not', () => {
  const at = new Date().toISOString();
  const report = (user_id, game_type, stakes = '1/3') => ({ user_id, table_count: 3, stakes, game_type, created_at: at });
  for (const words of ['NL Holdem', 'nlh', "No Limit Hold'em", 'NLH', 'no limit holdem']) assert.equal(agreeingReport(report('a', 'No Limit Holdem'), [report('b', words)])?.user_id, 'b', words);
  assert.equal(agreeingReport(report('a', 'PLO', '$1/$2'), [report('b', 'Pot Limit Omaha', '1-2')])?.user_id, 'b');
  assert.equal(agreeingReport(report('a', 'No Limit Holdem', '1/2'), [report('b', 'nlh', '1/2/5')]), null);
  assert.equal(agreeingReport(report('a', 'No Limit Holdem'), [report('b', 'PLO')]), null);
  assert.equal(agreeingReport(report('a', 'No Limit Holdem'), [report('b', 'Limit Holdem')]), null);
});

test('an evening event has not started at 4:30, and last night\u2019s is over', () => {
  const event = { event_date: '2027-01-08', start_time: '8:00 PM' };
  assert.equal(describeLateRegWindow(event, 'America/Los_Angeles', new Date('2027-01-09T00:30:00Z')).status, 'upcoming');
  const after = new Date('2027-01-09T09:30:00Z');
  assert.equal(describeLateRegWindow(event, 'America/Los_Angeles', after).status, 'started');
  assert.equal(minutesUntilDoorsClose(event, 'America/Los_Angeles', after), 0, 'nobody is sent on a drive to it');
  assert.doesNotMatch(read('pages/hub/poker-near-me/tournament/[id].js'), /T23:59:59Z/);
});

test('a public list of this week leaves out what is over', () => {
  const row = (id, event_date, start_time) => ({ id, venue_id: 1, venue_name: 'Room', tournament_name: 'Event ' + id, state: 'TX', city: 'Austin', venueType: 'card_room', buy_in: 50, event_date, start_time, venue_timezone: 'America/Chicago' });
  const rows = [row('1', '2027-01-09', '11:00 AM'), row('2', '2027-01-09', '11:00 PM'), row('3', '2027-01-10', '11:00 AM')];
  const pick = (now) => tournamentsForIntent(rows, { state: 'TX', intent: 'this-weekend', dates: ['2027-01-09', '2027-01-10'], now }).map((one) => one.id);
  assert.deepEqual(pick(new Date('2027-01-10T03:00:00Z')), ['2', '3']);
  for (const page of ['pages/hub/poker-near-me/in/[state]/[city]/[when].js', 'pages/hub/poker-near-me/in/[state]/tournaments/[intent].js']) assert.match(read(page), /now: new Date\(\)/, page);
});

test('a reminder the player set is delivered at night unless they chose quiet hours themselves', () => {
  const now = new Date('2027-01-09T04:35:00Z'); // 10:35 PM Central
  assert.equal(gateDecision({ prefs: null, legacy: null }, 'pnm_follow_update', { now }).reason, 'quiet_hours');
  assert.equal(gateDecision({ prefs: null, legacy: null }, 'pnm_follow_update', { now, askedFor: true }).allowed, true);
  assert.equal(gateDecision({ prefs: { mute_all: true }, legacy: null }, 'pnm_follow_update', { now, askedFor: true }).allowed, false);
  const chosen = { quiet_hours_start: 21, quiet_hours_end: 9, quiet_hours_tz: 'America/Chicago' };
  assert.equal(gateDecision({ prefs: chosen, legacy: null }, 'pnm_follow_update', { now, askedFor: true }).reason, 'quiet_hours');
  assert.match(read('pages/api/cron/push-dispatch.js'), /poker-near-me\\\/tournament\\\/\/\.test\(row\.url \|\| ''\)\) gateOpts\.askedFor = true/);
});

test('a calendar keeps whole days and says where it stops', async () => {
  const source = read('pages/api/poker/calendar-feed.js');
  const { wholeDays } = new Function('calendarDay', `const MAX_EVENTS = 4; ${source.match(/function wholeDays[\s\S]*?\n}/)[0]} return { wholeDays };`)((day) => day);
  const rows = ['a', 'a', 'b', 'b', 'b', 'c'].map((event_date) => ({ event_date }));
  assert.deepEqual([wholeDays(rows).rows.length, wholeDays(rows).through], [2, 'a']);
  assert.equal(wholeDays(rows.slice(0, 4)).through, null);
  assert.ok(Number(/const MAX_EVENTS = (\d+)/.exec(source)[1]) >= 1000);
  assert.match(source, /Shows dates through/);
});

test('one feed owns the table count, and a list that could not be read is not an empty one', () => {
  for (const page of ['pages/hub/poker-near-me/[pnmTab].js', 'pages/hub/poker-near-me/lobby.js']) assert.doesNotMatch(read(page), /\.current_tables\b/, page);
  assert.match(read('pages/hub/near-you.js'), /!rows \? <p>Could Not Be Loaded Just Now/);
  assert.match(read('pages/hub/poker-near-me/[pnmTab].js'), /a\.distance_mi \?\? 9999/);
});

test('a filter means the same thing on the page and in the answer', () => {
  assert.match(read('pages/api/poker/daily-tournaments.js'), /normType = String\(type\)\.toLowerCase\(\)\.trim\(\)\.replace/, '"Card Room" from the page is card_room');
  assert.match(read('pages/api/poker/series.js'), /!type \|\| s\.series_type === type/);
  assert.match(read('pages/api/poker/tours.js'), /allUpcoming\.filter\(stop => stop\.tour === t\.tour_code\)/);
});

test('our own pages read our own schedule as ourselves', () => {
  const source = read('src/lib/poker-near-me/intentPagesServer.mjs');
  assert.match(source, /isInternalSsrOrigin\(origin\) \? await internalSsrToken\(\) : null/, 'and the token goes to no other address');
});

test('no page offers an account for data nobody collects', () => {
  // Hourly room history has no rows and no writer, and a live waitlist exists only at rooms that run our software.
  const walk = (dir) => fs.readdirSync(new URL(`../${dir}`, import.meta.url), { withFileTypes: true })
    .flatMap((entry) => entry.isDirectory() ? walk(`${dir}/${entry.name}`) : /\.jsx?$/.test(entry.name) ? [`${dir}/${entry.name}`] : []);
  const pages = ['pages/hub/poker-near-me', 'pages/hub/venues', 'pages/poker-rooms', 'pages/auth', 'src/components/seo', 'src/components/poker-near-me'].flatMap(walk);
  assert.ok(pages.length > 50);
  const promise = /(Waitlists?,? (&|And|Alerts)|Unlock|See|Track)[^'"`\n]{0,40}Peak[- ]Hours?|Get Live Waitlist Alerts/;
  assert.deepEqual(pages.filter((path) => promise.test(read(path))), []);
  assert.doesNotMatch(read('src/data/vipWall.js'), /Peak Hours/);
});

test('the menu has no switch that nothing reads', () => {
  assert.doesNotMatch(read('src/config/hamburgerMenus.js'), /Newcomer-Friendly/);
});

test('the usual week adds up every room in its own time, and is the same estimate as the counts', async () => {
  const { usualTablesByGame, usualWeek } = await import('../src/lib/poker-near-me/usualTables.mjs');
  const room = { timezone: 'America/Los_Angeles', hours: 'Open 24 Hours', poker_tables: 4 };
  const games = [{ runs: 'Always' }, { runs: 'Friday And Saturday' }];
  const now = Date.parse('2027-01-02T20:00:00-08:00');
  const week = usualWeek([{ games, room }, { games, room: { ...room, timezone: 'America/New_York' } }, { games: [{ runs: 'Rarely' }], room }], now);
  assert.equal(week.rooms, 2, 'a listing that says too little adds nothing');
  assert.equal(week.cells.length, 168);
  const saturday = week.cells.find((cell) => cell.day === 6 && cell.hour === 20).tables;
  assert.equal(saturday, 2 * usualTablesByGame(games, room, now).reduce((sum, count) => sum + (count || 0), 0));
  assert.ok(saturday > week.cells.find((cell) => cell.day === 2 && cell.hour === 20).tables, 'a weekend game does not run on Tuesday');
  assert.equal(usualWeek([], now), null);
});

test('games being played are counted from the table counts on the page', () => {
  const lobby = read('pages/hub/poker-near-me/lobby.js');
  assert.match(lobby, /setLiveRooms\(j\.venues\)/);
  assert.match(lobby, /<GamesBeingPlayed rooms=\{liveRooms\}/);
  for (const gone of ['peak-activity', 'game-predictions', 'venue-predictions-batch', 'game-trends']) {
    assert.equal(fs.existsSync(new URL(`../pages/api/poker/${gone}.js`, import.meta.url)), false, `${gone} answered from history nobody collects`);
  }
});
