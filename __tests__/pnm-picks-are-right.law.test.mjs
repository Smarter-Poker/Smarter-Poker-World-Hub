/** Owner order 2027-01-02: a smarter first pick, asked once what you play, and checked afterwards. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tonightPicks } from '../src/lib/poker-near-me/tonightPick.mjs';
import { askedMyGame, defaultLobbyChoices, nowAskedMyGame } from '../src/lib/poker-near-me/lobbyGames.mjs';
import { roomsThatMiss } from '../src/lib/poker-near-me/pickAnswers.mjs';
import { holidayAt, holidayName } from '../src/lib/poker-near-me/holidayHours.mjs';
import { forgetHeading, pickChecked, pickToCheck, rememberHeading, roomToAskAbout, roomToLog } from '../src/lib/poker-near-me/arrivalAsk.mjs';
import { buildLiveCashGameIndex, findLiveCashGameEntry } from '../src/lib/poker-near-me/liveCashGameData.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const now = Date.parse('2027-01-02T19:08:00Z');
const MIN = 60000;
const room = (id, name, lng, games, more = {}) => ({
  id, name, slug: `room-${id}`, state: 'IL', timezone: 'America/Chicago', latitude: 41.72, longitude: lng, hours: '24/7', stakes_cash: games,
  live_data: { data_mode: 'estimated', live_count_known: true, last_updated: new Date(now - MIN).toISOString(), ...more.live,
    games: games.map((game) => ({ game, tables_running: 2, is_simulated: true, observation_kind: 'estimated', live_count_known: true, scraped_at: new Date(now - MIN).toISOString() })) },
});
const center = { lat: 41.72, lng: -87.75 };
const picks = (rooms, choices = {}) => tonightPicks({ rooms, tonight: [], choices: { ...defaultLobbyChoices, ...choices }, favorites: {}, center, now });
const box = () => { const kept = {}; return { getItem: (key) => kept[key] ?? null, setItem: (key, value) => { kept[key] = String(value); }, removeItem: (key) => { delete kept[key]; } }; };

test('the game most people play leads, and a room without one is not the first answer', () => {
  // Rivers Des Plaines, 2027-01-02, 1:08 PM: "$15/$30 Limit Hold'em, $1/$3 NLH".
  const mixed = room(1, 'Mixed Room', -87.74, ["$15/$30 Limit Hold'em", '$5/$5 PLO', '$1/$3 NLH']);
  assert.equal(picks([mixed])[0].headline, '$1/$3 NLH \u00b7 $5/$5 PLO');
  const limit = room(2, 'Limit Room', -87.74, ["$15/$30 Limit Hold'em"]);
  const plain = room(3, 'Plain Room', -87.60, ['$1/$3 NLH']);
  assert.equal(picks([limit, plain])[0].name, 'Plain Room');
  // Somebody who plays it gets it.
  assert.equal(picks([limit, plain], { stakes: 'HIGH' })[0].name, 'Limit Room');
});

test('three different players finding no game keep a room out, and one player cannot', () => {
  const said = (user_id, was_running, day = 1) => ({ venue_id: 7, user_id, was_running, created_at: `2027-01-0${day}T20:00:00Z` });
  assert.equal(roomsThatMiss([said('a', false), said('b', false), said('c', false)]).has('7'), true);
  assert.equal(roomsThatMiss([said('a', false, 1), said('a', false, 2), said('a', false, 3), said('b', false)]).size, 0);
  assert.equal(roomsThatMiss([said('a', false), said('b', false), said('c', false), said('d', true), said('e', true), said('f', true)]).size, 0);
  assert.equal(roomsThatMiss([said('a', false, 1), said('b', false), said('c', false), said('a', true, 4)]).size, 0, 'the latest answer counts');
  const missed = room(4, 'Missed Room', -87.74, ['$1/$3 NLH'], { live: { often_no_game: true } });
  assert.deepEqual(picks([missed]), []);
  // The flag survives the trip from the feed to the lobby.
  const index = buildLiveCashGameIndex({ venues: [{ venue_id: 4, venue_name: 'Missed Room', state: 'IL', often_no_game: true, games: [] }], metadata: {} });
  assert.equal(findLiveCashGameEntry({ id: 4, name: 'Missed Room', state: 'IL' }, index).often_no_game, true);
  assert.match(read('pages/api/poker/live-tables.js'), /often_no_game: true/);
});

test('a player we sent is asked once if the game was running, and a player who found the room alone is not', () => {
  const store = box();
  rememberHeading({ id: 24, name: 'Aria' }, now, store, true);
  assert.equal(pickToCheck(now + 5 * MIN, store), null, 'still driving');
  assert.deepEqual(pickToCheck(now + 60 * MIN, store), { id: '24', name: 'Aria' });
  assert.deepEqual(pickToCheck(now + 20 * 60 * MIN, store), { id: '24', name: 'Aria' }, 'the next day too');
  pickChecked(store);
  assert.equal(pickToCheck(now + 60 * MIN, store), null);
  assert.ok(roomToAskAbout(now + 60 * MIN, store), 'the tables question follows a yes');
  assert.ok(roomToLog(now + 10 * 60 * MIN, store));
  forgetHeading(store);
  rememberHeading({ id: 24, name: 'Aria' }, now, store);
  assert.equal(pickToCheck(now + 60 * MIN, store), null);
  assert.match(read('src/components/poker-near-me/TonightPick.jsx'), /rememberHeading\(place, Date\.now\(\), undefined, true\)/);
  for (const file of ['pages/api/poker/search-telemetry.js', 'src/lib/poker-near-me/attribution.js']) for (const event of ['pick_right', 'pick_wrong']) assert.ok(read(file).includes(`'${event}'`), `${event} is counted in ${file}`);
});

test('What Do You Play is asked once', () => {
  const store = box();
  globalThis.window = { localStorage: store };
  try {
    assert.equal(askedMyGame(), false);
    nowAskedMyGame();
    assert.equal(askedMyGame(), true);
    globalThis.window = {};
    assert.equal(askedMyGame(), true, 'with nowhere to remember the answer it is not asked at all');
  } finally { delete globalThis.window; }
});

test('on a holiday the page says call, unless the hours were confirmed that day', () => {
  for (const [day, name] of [['2027-01-01', "New Year's Day"], ['2027-03-28', 'Easter'], ['2028-04-16', 'Easter'], ['2027-11-25', 'Thanksgiving'], ['2028-11-23', 'Thanksgiving'], ['2027-12-24', 'Christmas Eve']]) assert.equal(holidayName(day), name);
  for (const day of ['2027-01-02', '2027-11-18', '2027-07-05', '', null]) assert.equal(holidayName(day), null);
  const late = new Date('2027-01-02T05:30:00Z'); // still January 1 in Chicago, not in New York's next day
  assert.equal(holidayAt({ timezone: 'America/Chicago' }, late), "New Year's Day");
  assert.equal(holidayAt({ timezone: 'America/New_York' }, late), null);
  assert.equal(holidayAt({ timezone: 'America/Chicago', last_verified_at: '2027-01-01T18:00:00Z' }, late), null);
  assert.match(read('src/components/poker-near-me/RoomAnswer.jsx'), /value: 'Call First', note: `\$\{holiday\}\. Hours May Differ\.`/);
});
