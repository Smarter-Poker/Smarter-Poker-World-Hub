/**
 * Owner order 2027-01-02: Poker Near Me answers first. These keep the answer on the first screen,
 * the saved game behind it, and the sign-up asks down to one.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { atMyStakes, myGameLine, tonightPicks } from '../src/lib/poker-near-me/tonightPick.mjs';
import { defaultLobbyChoices, lobbyPreferences, readMyGame, rememberMyGame } from '../src/lib/poker-near-me/lobbyGames.mjs';
import { openingBounds, US_BOUNDS } from '../src/lib/poker-near-me/mapBounds.js';
import { stakesLine, venueLiveGameSections } from '../src/lib/poker-near-me/venueLiveGameSections.mjs';
import { isPokerNearMePath } from '../src/lib/seo/guestOffers.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const now = Date.parse('2027-01-02T23:00:00Z'); // 5 PM in Chicago
const center = { lat: 41.72, lng: -87.75 };
const room = (id, name, lng, tables, stakes = '$1/$3 NLH', more = {}) => ({
  id, name, slug: `room-${id}`, state: 'IL', timezone: 'America/Chicago', latitude: 41.72, longitude: lng, hours: '24/7',
  stakes_cash: [stakes],
  live_data: { data_mode: 'estimated', live_count_known: true, tables_running: tables, last_updated: new Date(now - 60000).toISOString(),
    games: [{ game: stakes, tables_running: tables, is_simulated: true, observation_kind: 'estimated', live_count_known: true, scraped_at: new Date(now - 60000).toISOString() }] },
  ...more,
});
const event = (id, venue, lng, buy_in, guaranteed, at = now + 90 * 60000) => ({
  at, actBy: at, time: '6:30 PM', date: 'Jan 2',
  row: { id, venue_id: venue, venue_slug: `room-${venue}`, venue_name: `Room ${venue}`, latitude: 41.72, longitude: lng, state: 'IL',
    timezone: 'America/Chicago', event_date: '2027-01-02', start_time: '6:30 PM', buy_in, guaranteed, game_type: 'NLH', tournament_name: 'NLH Nightly' },
});

test('one pick and two behind it, never the same room twice, each with its reasons', () => {
  const picks = tonightPicks({ now, center, choices: defaultLobbyChoices,
    rooms: [room(1, 'Near And Busy', -87.8, 6), room(2, 'Far And Busy', -88.6, 6), room(3, 'Near And Quiet', -87.8, 1)],
    tonight: [event('a', 1, -87.8, 150, 20000), event('b', 4, -87.9, 100, 10000)] });
  assert.equal(picks.length, 3);
  assert.equal(new Set(picks.map((pick) => pick.room)).size, 3);
  assert.equal(picks[0].room, '1');
  for (const pick of picks) assert.ok(pick.reasons.some((reason) => /Away$/.test(reason)), pick.name);
});

test('the saved game decides: kind, stakes and buy-in', () => {
  const rooms = [room(1, 'Small Game', -87.8, 6), room(2, 'Big Game', -87.9, 2, '$5/$10 NLH')];
  const tonight = [event('a', 3, -87.8, 150, 20000), event('b', 4, -87.8, 1000, 90000)];
  const who = (choices) => tonightPicks({ now, center, rooms, tonight, choices: { ...defaultLobbyChoices, ...choices } }).map((pick) => pick.room).sort();
  assert.deepEqual(who({ kind: 'CASH' }), ['1', '2']);
  assert.deepEqual(who({ kind: 'CASH', stakes: 'HIGH' }), ['2']);
  assert.deepEqual(who({ kind: 'TOURNAMENT' }), ['3', '4']);
  assert.deepEqual(who({ kind: 'TOURNAMENT', cap: 400 }), ['3']);
});

test('a closed, shut or unreachable room is never the answer', () => {
  const closed = room(1, 'Closed Room', -87.8, 5, '$1/$3 NLH', { hours: 'Temporarily Closed' });
  const late = event('a', 2, -90.5, 100, 50000, now + 20 * 60000);
  assert.deepEqual(tonightPicks({ now, center, rooms: [closed], tonight: [late], choices: defaultLobbyChoices }), []);
  assert.deepEqual(tonightPicks({ now, center: null, rooms: [room(1, 'A', -87.8, 3)], choices: defaultLobbyChoices }), []);
});

test('stakes are read from the big blind, and a label without one never passes a stakes choice', () => {
  assert.equal(atMyStakes('$1/$3 NLH', 'LOW'), true);
  assert.equal(atMyStakes('$2/$5 PLO', 'LOW'), false);
  assert.equal(atMyStakes('$2/$5 PLO', 'MID'), true);
  assert.equal(atMyStakes('NLH', 'MID'), false);
  assert.equal(atMyStakes('NLH', 'ANY'), true);
  assert.equal(myGameLine({ ...defaultLobbyChoices, kind: 'CASH', game: 'PLO', stakes: 'MID', cap: 150 }), 'Cash Games \u00b7 PLO \u00b7 $2/$5');
});

test('the saved game is remembered for the other screens, and holds nothing about the player', () => {
  const kept = new Map();
  globalThis.window = { localStorage: { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) } };
  try {
    assert.deepEqual(readMyGame(), defaultLobbyChoices);
    rememberMyGame({ ...defaultLobbyChoices, kind: 'CASH', game: 'PLO', stakes: 'MID', cap: 250, saved: true, lat: 41 });
    assert.deepEqual(Object.keys(JSON.parse([...kept.values()][0])).sort(), ['cap', 'game', 'kind', 'stakes']);
    assert.deepEqual(readMyGame(), { ...defaultLobbyChoices, kind: 'CASH', game: 'PLO', stakes: 'MID', cap: 250 });
  } finally { delete globalThis.window; }
  assert.equal(lobbyPreferences({ kind: 'X', stakes: '9/9' }, null).kind, 'ANY');
  for (const page of ['pages/hub/daily-tournaments.js', 'src/components/poker-near-me/LiveGamesFeed.jsx']) assert.match(read(page), /readMyGame\(\)/, page);
});

test('a phone map with no area opens on the player\u2019s side of the country, not on Canada to Colombia', () => {
  const inside = ([[south, west], [north, east]], [lat, lng]) => lat > south && lat < north && lng > west && lng < east;
  const towns = { 'America/New_York': [40.7, -74], 'America/Chicago': [41.9, -87.7], 'America/Denver': [39.7, -105], 'America/Phoenix': [33.4, -112], 'America/Los_Angeles': [34, -118.2], 'America/Detroit': [42.3, -83], 'America/Indiana/Indianapolis': [39.8, -86.2] };
  for (const [zone, town] of Object.entries(towns)) assert.ok(inside(openingBounds(zone), town), zone);
  for (const zone of ['Europe/London', '', undefined, 'Pacific/Honolulu']) assert.equal(openingBounds(zone), US_BOUNDS);
  assert.match(read('src/components/poker-near-me/VenueMap.jsx'), /const nationwide = [^;]+> 45;/);
});

test('no bar and no email box over Poker Near Me: the ask comes on the tap, and once in short at the foot', () => {
  for (const path of ['/hub/venues/24', '/hub/poker-near-me/map', '/hub/daily-tournaments?day=Friday', '/hub/events-calendar']) assert.equal(isPokerNearMePath(path), true, path);
  for (const path of ['/hub', '/hub/venuesque', '/hub/home-games', '/learn/icm']) assert.equal(isPokerNearMePath(path), false, path);
  assert.match(read('src/components/seo/GuestConversionBar.jsx'), /if \(isPokerNearMePath\(path\)\) return true;/);
  assert.match(read('src/components/news/NewsletterCaptureBar.js'), /!isPokerNearMePath\(activePath\)/);
  const pages = ['pages/hub/daily-tournaments.js', 'pages/hub/events-calendar.js', 'pages/hub/poker-tours.js', 'pages/hub/poker-series.js', 'pages/hub/series/[id].js', 'pages/hub/venues/[id].js',
    ...readdirSync(new URL('../pages/hub/poker-near-me/', import.meta.url), { recursive: true }).filter((file) => file.endsWith('.js')).map((file) => `pages/hub/poker-near-me/${file}`)];
  assert.ok(pages.length > 8);
  for (const page of pages) {
    const source = read(page);
    assert.ok(!/<(SmarterConversionCta|SmarterScheduleAlertBar|SmarterLocalGeoActionBar)\b/.test(source), page);
    assert.ok((source.match(/<SmarterAccountUnlockGate\b/g) || []).length <= 1, page);
    assert.ok(!/<SmarterAccountUnlockGate(?! compact)/.test(source), page);
  }
});

test('plain words: no screen talks about engines, signals, grids or radars', () => {
  const files = ['pages/hub/daily-tournaments.js', 'pages/hub/venues/[id].js', 'pages/hub/poker-near-me/lobby.js',
    ...readdirSync(new URL('../src/components/poker-near-me/', import.meta.url), { recursive: true }).filter((file) => /\.jsx?$/.test(file) && !/ScraperHealth/.test(file)).map((file) => `src/components/poker-near-me/${file}`)];
  assert.ok(files.length > 50);
  for (const file of files) assert.doesNotMatch(read(file), /Venue Intelligence|Intelligence Engine|Live Directory Synchronized|Regional Poker Network|Player Signals|Discovery Signals|Default Radar|Signal Grid|Discovery Grid|Live Count Unknown/, file);
});

test('the card on the poker desk opens the two things it says it opens', () => {
  const card = read('pages/hub/poker-near-me/desk-card.js');
  assert.match(card, /\?ask=tables&ref=qr_\$\{id\}/);
  assert.match(card, /\?ask=fix&ref=qr_\$\{id\}/);
  const room = read('pages/hub/venues/[id].js');
  assert.match(room, /ask === 'tables'/);
  assert.match(room, /if \(ask === 'fix'\) setReportTarget\(/);
  assert.match(room, /\/hub\/poker-near-me\/desk-card\?venue=/);
  // A guest picks the game and the number first, and is asked to join on the send.
  const report = read('src/components/poker-near-me/ReportTables.jsx');
  assert.ok(report.indexOf("source: 'venue_report_game'") > report.indexOf('const send = async'));
  assert.equal(report.split('openQuickSignup(').length, 2);
});

test('the first screen and the games under it never disagree', () => {
  // Shark Tank, 2027-01-02: one $1/$2 table reported by the room itself, and above it "Stakes: None
  // Listed" and under it "Source: Bravo Poker Live".
  const game = { game: '1/2 NLH', canonical: { canonicalLabel: '$1/$2 NLH' }, tables_running: 1, source: 'operator', is_simulated: false, observation_kind: 'observed', live_count_known: true, is_stale: false };
  const entry = { games: [game, { game: '2/5 No Limit Holdem', canonical: { canonicalLabel: '$2/$5 NLH' }, observation_kind: 'catalog', source: 'pokeratlas' }] };
  assert.deepEqual(stakesLine([], entry), { value: '$1/$2, $2/$5 NLH', note: 'Cash Games' });
  assert.equal(stakesLine(['$5/$10 NLH'], entry).value, '$5/$10 NLH', 'what the room lists comes first');
  assert.deepEqual(stakesLine(null, null), { value: 'Ask The Room', note: 'None Listed' });
  assert.deepEqual(stakesLine(["$4/$8 Limit Hold'em", '$4/$8 Limit Omaha', '$4/$8 Limit Omaha 8/b']), { value: "$4/$8 Limit Hold'em, $4/$8 Limit Omaha", note: 'And 1 More Below' });
  assert.equal(venueLiveGameSections(entry).observedSource, "The Room's Own Page");
  assert.equal(venueLiveGameSections({ games: [{ ...game, source: 'bravo' }] }).observedSource, 'Bravo Poker Live');
  assert.match(read('pages/hub/venues/[id].js'), /'Source: ' \+ live\.observedSource/);
  assert.match(read('src/components/poker-near-me/RoomAnswer.jsx'), /stakesLine\(venue\.stakes_cash, entry\)/);
});

test('the lobby gives one answer, once its rooms and its tournaments are both in', () => {
  const lobby = read('src/components/poker-near-me/lobby/LobbyOverlay.jsx');
  assert.match(lobby, /const waiting = !settled && !previewAt && \(roomsLoading \|\| status === 'loading'\);/);
  assert.match(lobby, /setTimeout\(\(\) => setSettled\(true\), waiting \? 6000 : 0\)/, 'and never waits for ever');
  assert.match(lobby, /const answers = waiting \? \[\] : tonightPicks\(/);
  assert.match(lobby, /\{!waiting && <>\s*\{mine\.length>0/, 'what follows it is not drawn early');
  assert.match(read('src/components/poker-near-me/TonightPick.module.css'), /\.checking \{min-height:60svh\}/);
});
