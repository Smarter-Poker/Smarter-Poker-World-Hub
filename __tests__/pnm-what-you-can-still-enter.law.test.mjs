/**
 * A player looking tonight was shown only tournaments that had not started. One
 * that began at 7 with registration open to 9 disappeared at 7. Explore and the
 * daily page now show everything a player can still enter, soonest deadline first
 * (2026-12-31). City pages gained "This Week", and a city whose card rooms are all
 * outside it (Chicago) has one too.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { eligibleTournament, loadPreview, playingToday, storePreview, upcomingPicks } from '../src/lib/poker-near-me/lobbyGames.mjs';
import { tournamentIntentInventory, tournamentPageTitle, tournamentsForIntent } from '../src/lib/poker-near-me/intentPages.mjs';

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const now = Date.parse('2026-12-31T20:00:00-05:00');
const event = (id, start_time, extra = {}) => ({ id, venue_id: id, venue_name: `Room ${id}`, tournament_name: `Event ${id}`, event_date: '2026-12-31', start_time, venue_timezone: 'America/New_York', buy_in: 100, ...extra });
const rows = [
  event(1, '9:30 PM'),
  event(2, '7:00 PM', { late_registration: 'Until 9:00 PM' }),
  event(3, '6:00 PM', { late_registration: 'Until 7:30 PM' }),
  event(4, '7:00 PM'),
  event(5, '7:00 PM', { late_reg_levels: 12, level_duration_minutes: 20 }),
  event(6, '11:00 AM', { event_date: '2027-01-01' }),
  event(7, '7:15 PM', { late_registration: 'Until 9:15 PM', status: 'cancelled' }),
  event(8, '7:00 PM', { venue_timezone: 'America/Los_Angeles' }),
];

test('a started tournament stays until its published registration closes', () => {
  const found = playingToday(rows, '', now);
  assert.deepEqual(found.map(({ row }) => row.id), [2, 1, 8], 'soonest deadline first; closed, unpublished, estimated, cancelled and tomorrow left out');
  assert.equal(found[0].closes, '9:00 PM');
  assert.equal(found[1].closes, undefined);
  assert.deepEqual(playingToday([rows[1], { ...rows[1] }], '', now).length, 1, 'the same event from two feeds is one');
  assert.deepEqual(upcomingPicks(rows, '', now).map(({ row }) => row.id), [1, 8, 6], 'upcoming still means upcoming');
  assert.deepEqual(playingToday(rows, 'room 2', now).map(({ row }) => row.id), [2]);
});

test('time to get there is measured to the last moment to enter', () => {
  const [open] = playingToday(rows, '', now);
  const choices = { game: 'ALL', cap: 0, saved: false };
  assert.equal(eligibleTournament(open, { ...choices, lead: 45 }, {}, now), true);
  assert.equal(eligibleTournament(open, { ...choices, lead: 90 }, {}, now), false);
});

test('the copy kept on the phone keeps what is still open', () => {
  const store = new Map();
  globalThis.window = { sessionStorage: { setItem: (k, v) => store.set(k, v), getItem: (k) => store.get(k) ?? null } };
  try {
    const area = { time: 5, radius: 50 };
    storePreview(area, [], rows, now);
    assert.deepEqual(playingToday(loadPreview(area, now).events, '', now).map(({ row }) => row.id), [2, 1, 8]);
  } finally { delete globalThis.window; }
});

test('Explore and the daily page use it', () => {
  const lobby = read('src/components/poker-near-me/lobby/LobbyOverlay.jsx');
  assert.match(lobby, /'Playing Tonight'/);
  assert.match(lobby, /\/hub\/daily-tournaments\?tonight=1&distance=/);
  const daily = read('pages/hub/daily-tournaments.js');
  assert.match(daily, /if \(q\.tonight === '1'\) setTonightOnly\(true\)/);
  assert.match(daily, /if \(tonightOnly\) \{[\s\S]{0,160}playingToday\(list/);
  assert.equal(daily.match(/setTonightOnly\(false\)/g).length, 3, 'another day, another date and Clear Filters turn it off');
});

test('a city page can be for the week, and for the rooms around a city that has none', () => {
  const near = (i) => ({ venue_id: i % 2, venue_name: 'x', tournament_name: `E${i}`, event_date: '2027-01-02', start_time: '7:00 PM', buy_in: 100, city: 'Hammond', state: 'IN', latitude: 41.69, longitude: -87.5 });
  const list = Array.from({ length: 6 }, (_, i) => ({ ...near(i), venue_id: 10 + (i % 2) }));
  const pages = tournamentIntentInventory(list, { budgetDates: ['2027-01-02'], weekendDates: [] }).map((e) => e.path);
  assert.ok(pages.includes('/hub/poker-near-me/in/il/chicago/this-week'));
  assert.ok(pages.includes('/hub/poker-near-me/in/in/hammond/this-week'));
  assert.ok(!pages.some((path) => path.includes('denver')));
  assert.equal(tournamentPageTitle('this-week', 'Chicago', true), 'Poker Tournaments This Week Near Chicago');
  assert.equal(tournamentsForIntent([{ ...list[0], latitude: null, longitude: null }], { metro: { lat: 41.8, lng: -87.6, radiusMiles: 90 }, intent: 'this-week', dates: ['2027-01-02'] }).length, 0, 'a room with no point is not near anything');
});

test('the popular alerts are one tap and use filters the alert already honours', async () => {
  const source = read('src/components/poker-near-me/TournamentAlerts.jsx');
  const quick = new Function(`${source.match(/const QUICK_ALERTS = \[[\s\S]*?\n\];/)[0]} return QUICK_ALERTS;`)();
  const games = source.match(/const GAME_TYPES = \[(.*?)\]/)[1], days = source.match(/const DAYS = \[(.*?)\]/)[1];
  assert.ok(quick.length >= 3);
  assert.equal(quick.filter(([, filters]) => filters.frequency === 'weekly').length, 1, 'the week ahead is one tap, and asked for');
  for (const [label, filters] of quick) {
    assert.deepEqual(Object.keys(filters), ['gameTypes', 'minBuyin', 'maxBuyin', 'days', 'frequency'], label);
    assert.ok(['earliest', 'daily', 'weekly'].includes(filters.frequency));
    filters.gameTypes.forEach((game) => assert.ok(games.includes(`'${game}'`)));
    filters.days.forEach((day) => assert.ok(days.includes(`'${day}'`)));
  }
});

test('a search with no home game offers hosting first and then the closest rooms', () => {
  const page = read('pages/hub/home-games.js');
  const empty = page.slice(page.indexOf("'No Home Games Found'"), page.indexOf('hgd-cards-section'));
  const order = ['<HostHomeGameButton />', '<NearestRooms ', 'Clear Search And Filters', '/hub/poker-near-me/lobby'].map((part) => empty.indexOf(part));
  assert.ok(order.every((at) => at > 0));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
});

test('a room page asks its owner once, and asks for a sign-up after the games and not before', () => {
  const page = read('pages/hub/venues/[id].js');
  assert.equal(page.match(/<(?:VenueOwnerClaimCard|UnclaimedVenueB2BClaimCard)/g).length, 1);
  for (const ask of ['<SmarterAccountUnlockGate', '<SmarterConversionCta']) {
    assert.equal(page.split(ask).length, 2, ask);
    assert.ok(page.indexOf(ask) > page.indexOf('Daily Tournament Schedule</h2>'), ask);
  }
  assert.match(read('src/components/poker-near-me/VenueOwnerClaimCard.jsx'), /Is This Your Room\?/);
});
