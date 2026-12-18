/**
 * LAW: a location with no coordinates is never handed to Leaflet (2026-12-18).
 * /hub/events-calendar?state=AR sets { lat: null, lng: null, state: 'AR' }.
 * The maps checked that the object existed, Leaflet read `.lat` of null and the
 * page crashed. Number(null) is 0, so a Number.isFinite check let it through.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mapPoint } from '../src/lib/poker-near-me/mapPoint.mjs';
import { findNearestFallbackVenues } from '../src/lib/poker-near-me/searchIntelligence.mjs';

test('only a location with both real coordinates is a point', () => {
    const real = { lat: 36.1, lng: -115.1 };
    assert.equal(mapPoint(real), real, 'the same object, so effects do not re-run');
    assert.ok(mapPoint({ lat: '36.1', lng: '-115.1' }));
    assert.ok(mapPoint({ lat: 0, lng: 10 }), 'the equator is a place');
    for (const bad of [
        null, undefined, {}, { lat: null, lng: null, state: 'AR' }, { lat: 36.1 }, { lat: 36.1, lng: null },
        { lat: '', lng: '' }, { lat: NaN, lng: 1 }, { lat: 'x', lng: 'y' }, { lat: 91, lng: 0 }, { lat: 0, lng: 181 },
    ]) assert.equal(mapPoint(bad), null, JSON.stringify(bad));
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
