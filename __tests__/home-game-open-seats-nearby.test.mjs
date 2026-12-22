/**
 * "OPEN SEATS NEAR YOU" ON MY POKER NIGHTS shows only what the public
 * discovery API already exposes, asks for location the way the Home Games
 * directory does, and falls back to a plain Find More Games link.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { LOCATION_KEY, nearbyDiscoverUrl, nearbyOpenSeats, savedLocation } from '../src/lib/home-games/openSeatsNearby.mjs';

const read = file => fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const row = (id, extra = {}) => ({
    id, slug: 'game-' + id, name: 'Game ' + id, city: 'Oak Lawn', state: 'IL', distance_miles: 4,
    next_game_date: '2026-12-18', next_game_time: '19:00:00', next_game_zone: 'America/Chicago',
    next_game_seats_left: 3, next_game_rsvp_closed: false, next_game_type: 'nlh', next_game_stakes: '1/2',
    latitude: 41.7, longitude: -87.7, approximate_lat: 41.7, approximate_lng: -87.7, ...extra,
});

test('only games with an open seat, open RSVPs, a page of their own and no membership are listed', () => {
    const list = nearbyOpenSeats([
        row('a'), row('full', { next_game_seats_left: 0 }), row('unknown', { next_game_seats_left: null }),
        row('closed', { next_game_rsvp_closed: true }), row('nopage', { slug: null }),
        row('nogame', { next_game_date: null }), row('mine'), row('odd', { slug: '../x' }), null,
    ], { exclude: ['mine'] });
    assert.deepEqual(list.map(g => g.id), ['a']);
    assert.deepEqual(list[0], {
        id: 'a', href: '/hub/home-games/game-a', name: 'Game a', title: '', place: 'Oak Lawn, IL', distance: 4,
        seats: 3, date: '2026-12-18', time: '19:00', zone: 'America/Chicago', game: 'NLH 1/2',
    });
});

test('at most five games, nearest first, and no coordinate or address leaves the helper', () => {
    const rows = [9, 2, 7, 1, 5, 3, 8].map(n => row('g' + n, { distance_miles: n }));
    const list = nearbyOpenSeats(rows);
    assert.deepEqual(list.map(g => g.distance), [1, 2, 3, 5, 7]);
    for (const game of list) {
        for (const key of Object.keys(game)) assert.doesNotMatch(key, /lat|lng|longitude|address|host/i);
    }
    assert.deepEqual(nearbyOpenSeats(undefined), []);
    assert.equal(nearbyOpenSeats(rows, { limit: 2 }).length, 2);
});

test('a saved fix is reused only while it is valid and under a day old', () => {
    const now = Date.parse('2026-12-18T20:00:00Z');
    const fix = { lat: 41.72, lng: -87.75, time: now - 3600000 };
    assert.deepEqual(savedLocation(JSON.stringify(fix), now), { lat: 41.72, lng: -87.75 });
    assert.equal(savedLocation(JSON.stringify({ ...fix, time: now - 86400000 }), now), null);
    assert.equal(savedLocation(JSON.stringify({ ...fix, time: now + 5000 }), now), null);
    assert.equal(savedLocation(JSON.stringify({ ...fix, lat: 123 }), now), null);
    assert.equal(savedLocation(JSON.stringify({ lat: '41', lng: -87, time: now }), now), null);
    assert.equal(savedLocation('not json', now), null);
    assert.equal(savedLocation(null, now), null);
    assert.equal(LOCATION_KEY, 'sp-user-gps');
    assert.match(read('pages/hub/home-games/near-me.js'), /localStorage\.(?:get|set)Item\('sp-user-gps'/, 'the directory uses the same key');
});

test('the request uses the discovery API parameters with a coarse fix', () => {
    const url = nearbyDiscoverUrl({ lat: 41.723456, lng: -87.754321 });
    assert.equal(url, '/api/public/home-games/discover?lat=41.72&lng=-87.75&radius_miles=50&limit=50');
    // 2026-12-22: the route hands its query to the shared discovery core.
    assert.match(read('pages/api/public/home-games/discover.js'), /await discoverHomeGames\(getSupabase, req\.query\)/);
    const api = read('src/lib/home-games/discoverServer.mjs');
    for (const param of ['lat', 'lng', 'radius_miles', 'limit']) assert.match(api, new RegExp('params\\.' + param + '\\b'));
    for (const field of ['next_game_seats_left', 'next_game_rsvp_closed', 'distance_miles', 'slug']) assert.match(api, new RegExp('\\b' + field + '\\b'));
});

test('the section is wired into My Poker Nights and degrades to a plain link', () => {
    const page = read('pages/hub/my-poker-nights.js');
    assert.match(page, /import OpenSeatsNearby from '\.\.\/\.\.\/src\/components\/home-games\/OpenSeatsNearby'/);
    assert.match(page, /<OpenSeatsNearby exclude=\{rooms\.map\(g=>g\.id\)\}\/>/);
    const src = read('src/components/home-games/OpenSeatsNearby.jsx');
    assert.match(src, /nearbyOpenSeats\(groups, \{ exclude \}\)/);
    assert.match(src, /fetch\(nearbyDiscoverUrl\(fix\)/);
    assert.match(src, /savedLocation\(localStorage\.getItem\(LOCATION_KEY\)\)/);
    assert.match(src, /<h2>Open Seats Near You<\/h2>/);
    assert.match(src, /<a href="\/hub\/home-games\/near-me">Find More Games<\/a>/);
    // The link is outside every status condition, so it is there when location
    // is unavailable and when the request fails.
    const link = src.slice(src.lastIndexOf('<div className={styles.groups}>'));
    assert.doesNotMatch(link.slice(link.indexOf('<a href="/hub/home-games/near-me"') - 12, link.indexOf('<a href="/hub/home-games/near-me"')), /&&/);
    assert.match(src, /setStatus\('unavailable'\)/);
    // The browser is asked only from the button, never on mount.
    const effect = src.slice(src.indexOf('useEffect(() => {'), src.indexOf('function locate()'));
    assert.doesNotMatch(effect, /getCurrentPosition/);
    assert.match(src, /onClick=\{locate\}>Use My Location/);
    assert.doesNotMatch(src, /\.single\(\)/);
    for (const file of [src, page]) assert.doesNotMatch(file, /\p{Extended_Pictographic}/u);
    assert.doesNotMatch(src.slice(src.indexOf('return <section')), /lat\b|lng\b|latitude|longitude|approximate_|address/i, 'nothing precise is rendered');
});
