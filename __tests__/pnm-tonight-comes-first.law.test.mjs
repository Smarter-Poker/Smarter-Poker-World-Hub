/**
 * LAW: what is on next comes from one place, in the order it starts, by each room's own clock.
 * The city pages listed rooms and no start times; the Hub's "Poker Tonight" knew only bar leagues;
 * the page a new player picks a town on listed tournaments in no order (2027-01-02).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { nextTournamentsAt } from '../src/lib/poker-near-me/intentPagesServer.mjs';
import { roomsAround, roomTournamentTonight } from '../src/lib/poker-near-me/tonightNearTown.mjs';
import { factsCheckedLine } from '../src/lib/poker-near-me/venueLastChecked.mjs';
import { roomShareImage } from '../src/lib/poker-near-me/tournamentPage.mjs';

const source = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const now = new Date('2027-01-15T22:00:00Z'); // 4 PM in Chicago, 2 PM in Las Vegas
const id = (n) => `00000000-0000-0000-0000-00000000000${n}`;
const row = (n, venue_id, start_time, more = {}) => ({ id: id(n), venue_id, venue_name: 'Room ' + venue_id, tournament_name: 'Event ' + n, buy_in: 100, event_date: '2027-01-15', start_time, venue_timezone: 'America/Chicago', ...more });
const rows = [row(1, 1, '11:00 AM'), row(2, 1, '7:00 PM', { guaranteed: 5000 }), row(3, 2, '3:30 PM', { venue_timezone: 'America/Los_Angeles' }), row(4, 1, '11:00 AM', { event_date: '2027-01-16' }), row(5, 9, '6:00 PM'), row(6, 1, 'TBD')];

test('started events are gone, the soonest is first across time zones, and other rooms stay out', async () => {
  const next = await nextTournamentsAt({ origin: 'https://a.test', venues: [{ id: 1 }, { id: 2 }], now, read: async () => ({ complete: true, rows }) });
  assert.deepEqual(next.map((item) => [item.href.slice(-1), item.when, item.minutesAway]), [['3', 'Today 3:30 PM', 90], ['2', 'Today 7:00 PM', 180], ['4', 'Saturday 11:00 AM', 1140]]);
  assert.equal(next[1].gtd, '$5,000 Guaranteed');
  assert.equal(next[1].name, '$100 Event 2');
});

test('a schedule that cannot be read leaves the section out and never the page', async () => {
  for (const [n, read] of [async () => ({ complete: false, rows: [] }), async () => { throw new Error('down'); }, () => new Promise(() => {})].entries()) {
    assert.deepEqual(await nextTournamentsAt({ origin: 'https://down' + n, venues: [{ id: 1 }], now, waitMs: 5, read }), null, 'null is "could not be read", which the town page says');
  }
});

const room = (n, latitude, longitude) => ({ id: n, name: 'Room ' + n, latitude, longitude, is_active: true, is_suppressed: false, canonical_venue_id: null, source: 'x', data_quality: 'canonical', venue_type: 'card_room' });
function database(rooms) {
  const chain = (answer) => { const step = new Proxy({}, { get: (_t, key) => key === 'then' ? (done) => done(answer) : () => step }); return step; };
  return { from: (table) => chain({ data: table === 'pnm_game_towns' ? [{ state: 'ZZ', city: 'Testville', lat: 42, lng: -88 }] : rooms, error: null }) };
}

test('the Hub offers a card room tournament within six hours and twenty-five miles', async () => {
  const db = database([room(1, 42.1, -88), room(2, 42.9, -88)]);
  assert.deepEqual((await roomsAround(db, { city: 'testville', state: 'ZZ' })).map((one) => one.id), [1]);
  const item = (minutesAway) => async () => [{ venueId: 1, minutesAway, clock: '7:00 PM', name: 'Event', href: '/hub/poker-near-me/tournament/' + id(2) }];
  const ask = (city, next, at = now) => roomTournamentTonight(database([room(1, 42.1, -88)]), { city, state: 'ZZ', origin: 'x' }, at, next);
  const later = (minutes) => new Date(now.getTime() + minutes * 60000);
  assert.equal((await ask('Testville', item(5))).miles, 7);
  assert.equal(await ask('Testville', item(5), later(6)), null, 'a kept answer is still read against the clock');
  assert.equal(await ask('Testville', item(400), later(11)), null, 'tomorrow is not tonight');
  assert.equal((await ask('Testville', item(180), later(22))).clock, '7:00 PM');
  assert.equal(await ask('Nowhere', item(180)), null);
  assert.deepEqual((await roomsAround(db, { lat: 42.9, lng: -88 })).map((one) => one.id), [2], 'a shared area is used as it is');
  assert.match(source('pages/api/hub/my-games.js'), /pokerTonight: room \|\| bar/);
});

test('the city page, the Hub and the town page all ask the same function', () => {
  for (const path of ['pages/hub/poker-near-me/in/[state]/[city].js', 'src/lib/poker-near-me/tonightNearTown.mjs', 'pages/api/growth/home-city.js']) assert.match(source(path), /nextTournamentsAt[()]/, path);
  const page = source('src/components/poker-near-me/PokerNearMeLocationPage.jsx');
  assert.ok(page.indexOf('pnm-next-up-heading') < page.indexOf('<section aria-labelledby="pnm-venues-heading"'), 'above the list of rooms');
});

test('a shared room shows its logo, name, place, hours and games', () => {
  const link = new URL(roomShareImage({ id: 7, name: 'Big Room', city: 'Elgin', state: 'IL', hours: '24/7', stakes_cash: ['$1/$3 NLH', '1/2', '$2/$5 NLH', '$5/$5 PLO'] }));
  assert.equal(link.pathname, '/api/og/venue-card');
  assert.deepEqual(['id', 'hours', 'games'].map((key) => link.searchParams.get(key)), ['7', 'Open 24 Hours', '$1/$3 NLH, $2/$5 NLH']);
  assert.equal(new URL(roomShareImage({ id: 8, name: 'B', hours: 'Mon-Thu 10-2' })).searchParams.get('hours'), null, 'hours that need a sentence are left to the page');
  assert.match(source('pages/api/og/venue-card.js'), /\{facts \|\| 'Live Schedules & Cash Games'\}/);
});

test('a room nobody has confirmed says so beside its hours', () => {
  assert.equal(factsCheckedLine(null, 'America/Chicago'), 'We Have Not Confirmed These. Call Before You Go.');
  assert.match(factsCheckedLine('2026-12-31T18:00:00Z', 'America/Chicago'), /^Hours, Phone And Stakes Checked Dec 31, 2026/);
  assert.match(source('pages/hub/venues/[id].js'), /factsCheckedLine\(venue\.last_verified_at, venueZone\)/);
});
