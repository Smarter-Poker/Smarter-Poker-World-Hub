import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ROOM_IS_SHUT } from '../src/lib/poker-near-me/usualTables.mjs';
import { PNM_FLOORS, watchPokerNearMe } from '../src/lib/ops/pokerNearMeWatch.mjs';
import { reportableGame, reportableGames } from '../src/lib/poker-near-me/tableReport.mjs';

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const quarter = Date.parse('2027-01-01T19:01:00Z');

function site({ rooms = 518, tables = 295, tournaments = 9600, saved = false, failFirst = false } = {}) {
  let calls = 0;
  const fetchImpl = async (url) => {
    calls += 1;
    if (failFirst && calls <= 2) return { ok: false, json: async () => ({}) };
    return { ok: true, json: async () => (url.includes('platform') ? { directory: { public_playable: rooms } }
      : { metadata: { listings_saved: saved }, venues: Array.from({ length: 408 }, (_, i) => ({ live_count_known: i < tables })) }) };
  };
  const query = { select: () => query, eq: () => query, gte: async () => ({ count: tournaments, error: null }) };
  return { fetchImpl, sb: { from: () => query } };
}
async function watch(state, { open = [], nowMs = quarter } = {}) {
  const sent = [];
  const { sb, fetchImpl } = site(state);
  const result = await watchPokerNearMe(sb, { nowMs, fetchImpl, pause: async () => {}, findOpen: async () => open, record: async (rows) => { sent.push(...rows); } });
  return { result, sent };
}

test('blank table counts raise one alert, and it closes itself', async () => {
  const blank = await watch({ tables: 0 });
  assert.equal(blank.result.ok, false);
  assert.equal(blank.sent.length, 1);
  assert.match(blank.sent[0].payload.summary, /0 rooms with a table count, expected at least 150/);
  assert.equal((await watch({ tables: 0 }, { open: ['e1'] })).sent.length, 0, 'one alert while it lasts');
  const back = await watch({}, { open: ['e1'] });
  assert.equal(back.sent[0].status, 'resolved');
  assert.deepEqual((await watch({})).sent, [], 'a normal day says nothing');
});

test('rooms and tournaments are watched too, and one slow answer is not an alarm', async () => {
  assert.equal((await watch({ rooms: 40 })).sent.length, 1);
  assert.equal((await watch({ tournaments: 12 })).sent.length, 1);
  assert.match((await watch({ saved: true })).sent[0].payload.summary, /0 fresh sources of game listings/, 'the saved copy never hides a quiet source');
  assert.deepEqual((await watch({ failFirst: true })).sent, []);
  assert.deepEqual((await watch({ tables: 0 }, { nowMs: quarter + 6 * 60000 })).result, { skipped: true });
  assert.equal(PNM_FLOORS.length, 4);
  assert.match(read('pages/api/cron/critical-pager.js'), /watchPokerNearMe\(sb\)/, 'and the pager runs it');
});

test('a listed game becomes a report in two taps', () => {
  assert.deepEqual(reportableGame('1/3 No Limit Holdem'), { stakes: '1/3', game_type: 'No Limit Holdem' });
  assert.deepEqual(reportableGame('5/5/10 Pot Limit Omaha Hi'), { stakes: '5/5/10', game_type: 'Pot Limit Omaha Hi' });
  assert.equal(reportableGame('Dealers Choice'), null, 'no stakes in the name: the full form');
  const games = reportableGames([{ game: '2/5 No Limit Holdem', tables_running: 0 }, { game: '1/3 No Limit Holdem', tables_running: 2 }, { game: '1/3 no limit holdem' }]);
  assert.deepEqual(games.map((game) => game.name), ['1/3 No Limit Holdem', '2/5 No Limit Holdem']);
});

test('a check-in tells a stranger that a player was here, and never who', () => {
  const route = read('pages/api/poker/checkins.js');
  const shown = new Function(`${route.match(/function publicCheckin\(row\) \{[\s\S]*?\n\}/)[0]}; return publicCheckin;`)()(
    { id: 1, venue_id: 7, user_id: 'u', user_name: 'Dan', message: 'seat 4', created_at: 'now' });
  assert.deepEqual(shown, { id: 1, venue_id: 7, created_at: 'now', user_name: 'A Player' });
  assert.equal((route.match(/publicCheckin\b/g) || []).length, 3, 'both public reads use it');
  assert.doesNotMatch(route, /_redactedUserId/);
  assert.match(route, /req\.body\.share_post === true/, 'and it is posted to a feed only when asked');
});

test('what a player finishes is counted, and the route accepts every one', () => {
  const sent = [...read('src/lib/poker-near-me/attribution.js').matchAll(/^ {2}'([a-z_]+)',$/gm)].map((found) => found[1]);
  const route = read('pages/api/poker/search-telemetry.js');
  for (const event of sent) assert.match(route, new RegExp(`'${event}'`), `${event} is refused by the route`);
  for (const event of ['reminder_set', 'going_set', 'checkin_done', 'tables_reported', 'review_sent', 'room_saved', 'alert_saved']) assert.ok(sent.includes(event));
});

test('a closed room offers the closest open ones', () => {
  const shut = ROOM_IS_SHUT;
  // One list of words: the room page, the estimate and the live feed each kept their own, and a
  // room nobody could confirm was shut on one of them and had tables on another.
  for (const file of ['src/components/poker-near-me/NearestRooms.jsx', 'pages/api/poker/live-tables.js', 'src/lib/poker-near-me/usualTables.mjs']) {
    assert.equal((read(file).match(/temporarily closed/g) || []).length, file.endsWith('usualTables.mjs') ? 1 : 0, file);
  }
  for (const hours of ['Listed as temporarily closed (call before you go)', 'Temporarily closed while it relocates (call before you go)', 'Not open yet (call before you go)', 'Reported closed since November 12, 2026 (call before you go)', 'Poker not confirmed (call before you go)']) assert.match(hours, shut);
  assert.doesNotMatch('Sun-Thu 10am-2am, Mon Closed', shut);
});
