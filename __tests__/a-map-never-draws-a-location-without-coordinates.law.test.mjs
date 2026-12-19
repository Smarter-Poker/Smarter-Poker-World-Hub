/**
 * LAW: a location with no coordinates is never handed to Leaflet (2026-12-18).
 * /hub/events-calendar?state=AR sets { lat: null, lng: null, state: 'AR' }.
 * The maps checked that the object existed, Leaflet read `.lat` of null and the
 * page crashed. Number(null) is 0, so a Number.isFinite check let it through.
 *
 * Extended across every direct Leaflet caller and coordinate utility in World
 * Hub: VenueMap, VenueMapPanel, pages/hub/venues/[id].js, pages/hub/poker-series.js,
 * src/lib/geoUtils.js, LeafletLocationPicker.jsx, LocationMapPicker.jsx,
 * homeMarket.mjs, and mapBounds.js.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mapPoint, toLeafletLatLng } from '../src/lib/poker-near-me/mapPoint.mjs';
import { findNearestFallbackVenues } from '../src/lib/poker-near-me/searchIntelligence.mjs';
import { haversineDistance, resolveEntityCoordinates } from '../src/lib/geoUtils.js';
import { isVenueWithinPokerMapBounds } from '../src/lib/poker-near-me/mapBounds.js';

test('only a location with both real coordinates is a point', () => {
    const real = { lat: 36.1, lng: -115.1 };
    assert.equal(mapPoint(real), real, 'the same object, so effects do not re-run');
    assert.ok(mapPoint({ lat: '36.1', lng: '-115.1' }));
    assert.ok(mapPoint({ lat: 0, lng: 10 }), 'the equator is a place');
    for (const bad of [
        null, undefined, {}, { lat: null, lng: null, state: 'AR' }, { lat: 36.1 }, { lat: 36.1, lng: null },
        { lat: '', lng: '' }, { lat: NaN, lng: 1 }, { lat: 'x', lng: 'y' }, { lat: 91, lng: 0 }, { lat: 0, lng: 181 },
        { lat: 0, lng: 0 }, { lat: '0', lng: '0' }, { lat: Infinity, lng: -115 },
    ]) assert.equal(mapPoint(bad), null, JSON.stringify(bad));
    assert.deepEqual(toLeafletLatLng('36.1699', '-115.1398'), [36.1699, -115.1398]);
    assert.equal(toLeafletLatLng(null, null), null);
    assert.equal(toLeafletLatLng(0, 0), null);
    assert.equal(toLeafletLatLng('TBD', '-115.1'), null);
});

for (const file of ['VenueMap.jsx', 'VenueMapPanel.jsx']) {
    test(`${file} reads its location props through mapPoint only`, () => {
        const source = readFileSync(new URL(`../src/components/poker-near-me/${file}`, import.meta.url), 'utf8');
        assert.match(source, /const userLocation = mapPoint\(requestedUserLocation\);/);
        assert.equal(source.match(/\brequestedUserLocation\b/g).length, 2, 'the raw prop is read once');
        if (/requestedCenterLocation/.test(source)) {
            assert.match(source, /const centerLocation = mapPoint\(requestedCenterLocation\);/);
            assert.equal(source.match(/\brequestedCenterLocation\b/g).length, 2);
        }
    });
}

test('a room with no coordinates is never "nearest", and a place with none measures nothing', () => {
    const rooms = [
        { id: 'nowhere', latitude: null, longitude: null },
        { id: 'vegas', latitude: '36.1', longitude: '-115.1' },
    ];
    assert.deepEqual(findNearestFallbackVenues(rooms, { lat: 1, lng: 1 }).map((v) => v.id), ['vegas']);
    const unplaced = findNearestFallbackVenues(rooms, { lat: null, lng: null, state: 'AR' });
    assert.ok(unplaced.every((v) => v.distance_mi === undefined), 'no distance from a place with no coordinates');
});

test('geoUtils and mapBounds reject null, NaN, string garbage, single-axis, and Null Island coordinates', () => {
    assert.equal(haversineDistance(null, null, 36.1, -115.1), Infinity);
    assert.equal(haversineDistance('TBD', '-115.1', 36.1, -115.1), Infinity);
    assert.equal(haversineDistance(0, 0, 36.1, -115.1), Infinity);
    assert.ok(Number.isFinite(haversineDistance('36.1', '-115.1', 36.2, -115.2)));

    const dirtyVenues = [
        { id: 'broken-axis', name: 'Arkansas Card House', city: 'Little Rock', state: 'AR', latitude: 'TBD', longitude: null },
        { id: 'null-island', name: 'Null Room', city: 'Little Rock', state: 'AR', latitude: 0, longitude: 0 },
        { id: 'string-numeric', name: 'Bellagio', city: 'Las Vegas', state: 'NV', latitude: '36.1126', longitude: '-115.1767' },
    ];
    assert.equal(resolveEntityCoordinates({ venue: 'Arkansas Card House' }, dirtyVenues), null);
    const bellagio = resolveEntityCoordinates({ venue: 'Bellagio' }, dirtyVenues);
    assert.equal(typeof bellagio.latitude, 'number');
    assert.equal(typeof bellagio.longitude, 'number');

    const worldBox = { north: 10, south: -10, east: 10, west: -10 };
    assert.equal(isVenueWithinPokerMapBounds({ latitude: null, longitude: null }, worldBox), false);
    assert.equal(isVenueWithinPokerMapBounds({ latitude: '', longitude: '' }, worldBox), false);
    assert.equal(isVenueWithinPokerMapBounds({ latitude: 0, longitude: 0 }, worldBox), false);
    assert.equal(isVenueWithinPokerMapBounds({ latitude: 0, longitude: 5 }, worldBox), true);
});

test('every direct Leaflet surface and saved home market validates coordinates through toLeafletLatLng/mapPoint', () => {
    const checks = [
        ['pages/hub/venues/[id].js', /toLeafletLatLng\(venue\.latitude,\s*venue\.longitude\)/],
        ['pages/hub/poker-series.js', /toLeafletLatLng\(venueMatch\.latitude,\s*venueMatch\.longitude\)/],
        ['src/components/maps/LeafletLocationPicker.jsx', /toLeafletLatLng\(value\?\.lat,\s*value\?\.lng\)/],
        ['src/components/bankroll/LocationMapPicker.jsx', /toLeafletLatLng\(initialLat,\s*initialLng\)/],
        ['src/lib/poker-near-me/homeMarket.mjs', /toLeafletLatLng\(parsed\.lat,\s*parsed\.lng\)/],
    ];
    for (const [relPath, pattern] of checks) {
        const source = readFileSync(new URL(`../${relPath}`, import.meta.url), 'utf8');
        assert.match(source, pattern, `${relPath} must guard coordinates with toLeafletLatLng`);
    }
});
