// The one matcher behind the Home Games directory and the saved search alerts
// (2026-12-22): the discovery request for a saved value, the directory row, the
// night and directory filters, the fingerprint, and what is worth an alert.
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SAVED_SEARCH_LIMIT, SAVED_SEARCH_NAME_MAX, DISCOVERY_PAGE_SIZE,
  validSavedValue, validSavedName, searchUsesLocation, coarsePoint, alertBlocker, discoveryParams,
  listingFields, directoryRow, uniqueGroups, browseGames, directoryFilter, haversineMiles,
  matchFingerprint, sameSavedValue, matchFingerprints, savedSearchMatches, freshOpenMatches,
} from '../src/lib/home-games/savedSearchMatch.mjs';
import { nearbyDiscoverUrl } from '../src/lib/home-games/openSeatsNearby.mjs';

const value = (over = {}) => ({ search: '', sortBy: 'default', prefs: {},
  filters: { radius: 'Any', gameType: 'all', format: 'all', selectedState: 'all' }, ...over });
const filters = (over) => ({ radius: 'Any', gameType: 'all', format: 'all', selectedState: 'all', ...over });
const group = (over = {}) => ({ id: 'g1', slug: 'friday-game', name: 'Friday Game', city: 'Joliet', state: 'IL',
  latitude: 41.52, longitude: -88.08, distance_miles: null, default_game_type: 'nlh', default_stakes: '1/2',
  frequency: 'weekly', amenities: ['food'], host_confirmed: true, new_players_welcome: true, requires_approval: true,
  page_verified: true, host_verified: true, next_game_date: '2027-01-08', next_game_time: '19:00:00',
  next_game_zone: 'America/Chicago', next_game_format: 'cash', next_game_rsvp_closed: false, next_game_seats_left: 3, ...over });

test('the limits are the ones the screen and the database enforce', () => {
  assert.equal(SAVED_SEARCH_LIMIT, 8);
  assert.equal(SAVED_SEARCH_NAME_MAX, 40);
  assert.equal(DISCOVERY_PAGE_SIZE, 100);
  assert.equal(validSavedName('Friday'), true);
  assert.equal(validSavedName('   '), false);
  assert.equal(validSavedName('n'.repeat(41)), false);
  assert.equal(validSavedName(7), false);
});

test('a saved value holds strings, booleans and a radius, nothing else', () => {
  assert.equal(validSavedValue(value()), true);
  assert.equal(validSavedValue(value({ filters: filters({ radius: 25 }) })), true);
  assert.equal(validSavedValue(value({ prefs: { open: true, amenity: 'food,parking' } })), true);
  for (const bad of [null, {}, value({ search: 1 }), value({ sortBy: null }), value({ filters: { radius: 'Any' } }),
    value({ filters: filters({ radius: null }) }), value({ prefs: [] }), value({ prefs: { day: 3 } }), value({ prefs: { where: { lat: 1 } } })])
    assert.equal(validSavedValue(bad), false, JSON.stringify(bad));
});

test('two values that ask the same thing are the same search, however they are written', () => {
  const page = { filters: { radius: 25, gameType: 'all', format: 'all', selectedState: 'IL' }, search: '', sortBy: 'default', prefs: { day: '5', open: true } };
  const stored = { prefs: { day: '5', open: true }, search: '', sortBy: 'default', filters: { format: 'all', radius: 25, gameType: 'all', selectedState: 'IL' } };
  assert.notEqual(JSON.stringify(page), JSON.stringify(stored), 'the text differs, as PostgreSQL returns it');
  assert.equal(sameSavedValue(page, stored), true);
  assert.equal(sameSavedValue(page, { ...stored, filters: { ...stored.filters, radius: '25' } }), true, 'a radius from the address bar is a string');
  assert.equal(sameSavedValue(page, { ...stored, prefs: { open: true, day: '5', soon: false, amenity: '' } }), true, 'a filter switched off again');
  for (const over of [{ search: 'x' }, { sortBy: 'distance' }, { prefs: {} }, { prefs: { day: '6', open: true } }, { filters: { ...stored.filters, radius: 50 } },
    { filters: { ...stored.filters, radius: 'Any' } }, { filters: { ...stored.filters, selectedState: 'TX' } }, { filters: { ...stored.filters, format: 'cash' } }, { filters: { ...stored.filters, gameType: 'plo' } }])
    assert.equal(sameSavedValue(page, { ...stored, ...over }), false, JSON.stringify(over));
  assert.equal(sameSavedValue(null, null), false);
});

test('only a radius search uses a location, and only a coarse point is ever kept', () => {
  assert.equal(searchUsesLocation(value()), false);
  assert.equal(searchUsesLocation(value({ filters: filters({ radius: '' }) })), false);
  assert.equal(searchUsesLocation(value({ filters: filters({ radius: 25 }) })), true);
  assert.equal(searchUsesLocation(value({ filters: filters({ radius: '50', selectedState: 'IL' }) })), true);
  assert.deepEqual(coarsePoint({ lat: 41.878113, lng: -87.629799 }), { lat: 41.88, lng: -87.63 });
  // The same precision the open seats list already sends to discovery.
  assert.match(nearbyDiscoverUrl({ lat: 41.878113, lng: -87.629799 }), /lat=41\.88&lng=-87\.63/);
  for (const bad of [null, {}, { lat: 91, lng: 0 }, { lat: 0, lng: 181 }, { lat: 'x', lng: 1 }, { lat: null, lng: null }])
    assert.equal(coarsePoint(bad), null, JSON.stringify(bad));
});

test('a search is alertable unless it needs the session or a location it does not have', () => {
  assert.equal(alertBlocker(value(), null), null);
  assert.equal(alertBlocker(value({ filters: filters({ selectedState: 'IL' }) }), null), null, 'a state search needs no location');
  assert.equal(alertBlocker(value({ search: 'Joliet' }), null), null, 'a city search needs no location');
  assert.equal(alertBlocker(value({ filters: filters({ radius: 25 }) }), null), 'location');
  assert.equal(alertBlocker(value({ filters: filters({ radius: 25 }) }), { lat: 41.88, lng: -87.63 }), null);
  assert.equal(alertBlocker(value({ prefs: { friends: true } }), null), 'personal');
  assert.equal(alertBlocker(value({ prefs: { now: true } }), { lat: 1, lng: 1 }), 'personal');
  assert.equal(alertBlocker({ search: 1 }, null), 'invalid');
});

test('the discovery request: a state or search term is national, otherwise a radius around a known point', () => {
  assert.deepEqual(discoveryParams(value(), null), { limit: '100' });
  assert.deepEqual(discoveryParams(value(), { lat: 41.88, lng: -87.63 }), { limit: '100' }, 'Any is nationwide');
  assert.deepEqual(discoveryParams(value({ filters: filters({ radius: 25 }) }), { lat: 41.88, lng: -87.63 }),
    { limit: '100', lat: '41.88', lng: '-87.63', radius_miles: '25' });
  assert.deepEqual(discoveryParams(value({ filters: filters({ radius: 25 }) }), null), { limit: '100' }, 'no point, no radius request');
  assert.deepEqual(discoveryParams(value({ filters: filters({ radius: 25, selectedState: 'IL' }) }), { lat: 41.88, lng: -87.63 }),
    { limit: '100', state: 'IL' }, 'a state scopes the search and skips the geo request');
  assert.deepEqual(discoveryParams(value({ search: '  Joliet ', filters: filters({ radius: 25 }) }), { lat: 41.88, lng: -87.63 }),
    { limit: '100', search: 'Joliet' });
  assert.equal(discoveryParams(value({ filters: filters({ radius: 9000 }) }), { lat: 1, lng: 2 }).radius_miles, '500');
});

test('the directory row is what the cards and every filter read', () => {
  const row = directoryRow(group({ next_game_type: 'plo', next_game_stakes: '2/5', distance_miles: 12, follower_count: 4,
    host: { display_name: 'Ann', avatar_url: 'a.png' } }));
  assert.equal(row.venue_type, 'home_game');
  assert.deepEqual([row.default_game_type, row.default_stakes, row.variant, row.stakes], ['plo', '2/5', 'plo', '2/5']);
  assert.deepEqual(row.games_offered, ['PLO 2/5']);
  assert.deepEqual([row.distance_miles, row.distance_mi, row.saves_count, row.host_display_name], [12, 12, 4, 'Ann']);
  assert.equal(row.has_tournaments, false, 'a dated cash game does not advertise a tournament');
  assert.equal(directoryRow(group({next_game_format:'tournament', next_game_id:'g'})).has_tournaments,true);
  assert.equal(directoryRow(group({next_game_format:'tournament'})).has_tournaments,false,'require a real game link');
  assert.equal(row.schedule, 'weekly');
  assert.equal(typeof row.start, 'number');
  assert.equal('detailUrl' in row, false, 'the page adds its own link');
  assert.equal(listingFields(group({ next_game_rsvp_closed: true })).next_game_seats_left, null, 'closed RSVPs hide the seat count');
  assert.deepEqual(uniqueGroups([group(), group({ id: 'g2' }), group({ name: 'Later Copy' }), null, {}]).map(g => g.id + ':' + g.name),
    ['g1:Later Copy', 'g2:Friday Game'], 'one row per group: first position, the copy read last');
});

test('the directory filters: search text, state, game, format and radius', () => {
  const rows = [group(), group({ id: 'g2', name: 'Omaha Night', city: 'Austin', state: 'TX', default_game_type: 'plo5', next_game_format: 'tournament',
    latitude: 30.27, longitude: -97.74 }), group({ id: 'g3', name: 'No Next Game', next_game_date: null, next_game_format: null, latitude: null, longitude: null })]
    .map(directoryRow);
  const ids = (v, location) => directoryFilter(rows, v, location).map(r => r.id);
  assert.deepEqual(ids(value()), ['g1', 'g2', 'g3']);
  assert.deepEqual(ids(value({ search: 'austin' })), ['g2']);
  assert.deepEqual(ids(value({ filters: filters({ selectedState: 'IL' }) })), ['g1', 'g3']);
  assert.deepEqual(ids(value({ filters: filters({ gameType: 'plo' }) })), ['g2']);
  assert.deepEqual(ids(value({ filters: filters({ gameType: 'nlh' }) })), ['g1', 'g3']);
  assert.deepEqual(ids(value({ filters: filters({ format: 'tournament' }) })), ['g2']);
  assert.deepEqual(ids(value({ filters: filters({ format: 'cash' }) })), ['g1', 'g3'], 'no next game with stakes still reads as cash');
  const chicago = { lat: 41.88, lng: -87.63 };
  assert.deepEqual(ids(value({ filters: filters({ radius: 50 }) }), chicago), ['g1', 'g3'], 'an unknown distance is never dropped by the radius');
  assert.deepEqual(ids(value({ filters: filters({ radius: 50 }) }), null), ['g1', 'g2', 'g3'], 'no location, no radius filter');
  assert.deepEqual(ids(value(), chicago), ['g1', 'g2', 'g3']);
  assert.ok(Math.abs(directoryFilter(rows, value(), chicago)[0]._distance - haversineMiles(41.88, -87.63, 41.52, -88.08)) < 1e-9);
  // The whole-mile distance the API returned wins over a coordinate estimate.
  assert.equal(directoryFilter([directoryRow(group({ distance_miles: 7 }))], value(), chicago)[0]._distance, 7);
});

test('the fingerprint changes with the game, its start, and whether a seat is open', () => {
  const row = directoryRow(group());
  assert.equal(matchFingerprint(row), 'g1:2027-01-08:19:00:00:true');
  assert.equal(matchFingerprint(directoryRow(group({ next_game_seats_left: 0 }))), 'g1:2027-01-08:19:00:00:false');
  assert.equal(matchFingerprint(directoryRow(group({ next_game_rsvp_closed: true }))), 'g1:2027-01-08:19:00:00:false');
  assert.equal(matchFingerprint(directoryRow(group({ next_game_date: null, next_game_time: null, next_game_seats_left: null }))), 'g1:::false');
  assert.deepEqual(matchFingerprints([row, directoryRow(group({ id: 'g2' }))]), ['g1:2027-01-08:19:00:00:true', 'g2:2027-01-08:19:00:00:true']);
});

test('the server path matches what a signed-out page would list', () => {
  const groups = [group(), group({ id: 'g2', state: 'TX', amenities: [] }), group({ id: 'g1' }),
    group({ id: 'g3', next_game_seats_left: 0 })];
  const ids = (v, extra) => savedSearchMatches(v, groups, extra).map(r => r.id);
  assert.deepEqual(ids(value()), ['g1', 'g2', 'g3']);
  assert.deepEqual(ids(value({ filters: filters({ selectedState: 'IL' }) })), ['g1', 'g3']);
  assert.deepEqual(ids(value({ prefs: { open: true } })), ['g1', 'g2'], 'Open Seats is a night filter');
  assert.deepEqual(ids(value({ prefs: { amenity: 'food' } })), ['g1', 'g3'], 'amenities use the shared predicate');
  assert.deepEqual(ids(value({ prefs: { entry: 'instant' } })), []);
  assert.deepEqual(ids(value({ prefs: { day: '5' } })), ['g1', 'g2', 'g3'], '2027-01-08 is a Friday');
  assert.deepEqual(ids(value({ prefs: { day: '6' } })), []);
  assert.deepEqual(ids(value({ prefs: { date: '2027-01-08' } })), ['g1', 'g2', 'g3']);
  assert.deepEqual(ids(value({ prefs: { date: '2027-01-15' } })), [], 'another Friday does not match this date');
  assert.deepEqual(browseGames([directoryRow(group({ next_game_date:null }))], {}, { date:'2027-01-08' }), []);
  // The personal filters cannot be answered without the player's session: they are off, as for a signed-out page.
  assert.deepEqual(ids(value({ prefs: { friends: true, now: true } })), ['g1', 'g2', 'g3']);
  // The same rows the page's own composition produces.
  const pageRows = directoryFilter(browseGames(uniqueGroups(groups).map(directoryRow), {}, { open: true, now: false, friends: false, sort: 'preserve' }).map(g => g.row),
    value({ prefs: { open: true } }), null);
  assert.deepEqual(savedSearchMatches(value({ prefs: { open: true } }), groups).map(matchFingerprint), pageRows.map(matchFingerprint));
});

test('only a new game with open RSVPs, an open seat and a public page is worth an alert', () => {
  const rows = [group(), group({ id: 'g2', next_game_seats_left: 0 }), group({ id: 'g3', next_game_rsvp_closed: true }),
    group({ id: 'g4', slug: null }), group({ id: 'g5', slug: 'bad slug' }), group({ id: 'g6', next_game_date: null }),
    group({ id: 'g7', slug: 'Sunday_Game-2' })].map(directoryRow);
  assert.deepEqual(freshOpenMatches(rows, []).map(r => r.id), ['g1', 'g7']);
  assert.deepEqual(freshOpenMatches(rows, ['g1:2027-01-08:19:00:00:true']).map(r => r.id), ['g7'], 'a seen game is not new');
  assert.deepEqual(freshOpenMatches(rows, ['g1:2027-01-08:19:00:00:false']).map(r => r.id), ['g1', 'g7'], 'a seat that opened is new');
  assert.deepEqual(freshOpenMatches(rows, null).map(r => r.id), ['g1', 'g7']);
});
