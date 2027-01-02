/**
 * Dan, 2027-01-02: the Poker Discovery Map must feel premium, show only the United States
 * and name its cities, not look "cheap, flat, basic and boring".
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { placeCityNames, unpackLine, US_ART_BELOW, US_STREETS_FROM } from '../src/lib/poker-near-me/usMapArt.mjs';

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const country = JSON.parse(read('public/data/us-poker-map.json'));
const near = JSON.parse(read('public/data/us-poker-map-near.json'));
const view = (pins = []) => placeCityNames(country.cities, {
  project: (lat, lng) => ({ x: (lng + 125) * 12.4 + 10, y: (49.5 - lat) * 16 + 20 }), width: 740, height: 460, zoom: 4.25, pins,
});
const crosses = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

test('the discovery map asks for the country picture and the street labels of neighbours stay off it', () => {
  assert.match(read('src/components/poker-near-me/MapTabPanel.jsx'), /\n\s+usOnly\n/);
  const art = read('src/lib/poker-near-me/usMapArt.mjs');
  assert.match(art, /reference\.style\.display = streets \? '' : 'none'/);
  assert.ok(US_ART_BELOW < US_STREETS_FROM);
});

test('every border and city is inside the lower 48', () => {
  for (const [lat, lng] of [...country.outer, ...country.inner].flatMap(unpackLine)) {
    assert.ok(lat > 24.3 && lat < 49.6 && lng > -125 && lng < -66.8, `${lat},${lng}`);
  }
  assert.ok(country.cities.length > 2000);
  for (const [name, lat, lng] of country.cities) assert.ok(lat > 24000 && lat < 49600 && lng > -125000 && lng < -66000, name);
});

test('the cover hides the neighbours and never an American poker town', () => {
  const inside = (ring, lat, lng) => {
    let hit = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ay, ax] = ring[i]; const [by, bx] = ring[j];
      if ((ay > lat) !== (by > lat) && lng < ((bx - ax) * (lat - ay)) / (by - ay) + ax) hit = !hit;
    }
    return hit;
  };
  const rings = near.foreign.map(unpackLine);
  const covered = (lat, lng) => rings.some((ring) => inside(ring, lat, lng));
  for (const [lat, lng] of [[43.7, -79.4], [45.5, -73.6], [49.26, -123.1], [25.67, -100.3], [32.5, -117.0], [23.1, -82.4], [42.3, -83.0]]) assert.equal(covered(lat, lng), true, `${lat},${lng}`);
  for (const [lat, lng] of [[42.33, -83.05], [43.09, -79.05], [31.76, -106.49], [32.71, -117.16], [48.75, -122.48], [39.36, -74.42], [25.77, -80.19]]) assert.equal(covered(lat, lng), false, `${lat},${lng}`);
});

test('city names never cross one another or a pin, and a covered city is named beside where it is', () => {
  const names = view().map((city) => city.name);
  for (const name of ['Las Vegas', 'Los Angeles', 'Chicago', 'New York', 'Houston', 'Miami']) assert.ok(names.includes(name), name);
  const pins = [[80, 200], [175, 235], [500, 140], [395, 330]].map(([x, y]) => ({ left: x - 20, right: x + 20, top: y - 20, bottom: y + 20 }));
  const placed = view(pins);
  assert.ok(placed.length > 20);
  placed.forEach((city, i) => {
    assert.ok(!pins.some((pin) => crosses(city, pin)), city.name);
    assert.ok(!placed.slice(i + 1).some((other) => crosses(city, other)), city.name);
    assert.ok(Math.hypot(Math.max(city.left - city.x, 0, city.x - city.right), Math.max(city.top - city.y, 0, city.y - city.bottom)) <= 30, city.name);
  });
});

test('the download stays small: the neighbours only come when the map is close', () => {
  const size = (file) => fs.statSync(new URL(`../public/${file}`, import.meta.url)).size;
  assert.ok(size('images/pnm-redesign/us-map-plate-v1-sm.webp') < 200_000);
  assert.ok(size('images/pnm-redesign/us-map-plate-v1.webp') < 320_000);
  assert.ok(size('data/us-poker-map.json') < 300_000);
  assert.match(read('src/lib/poker-near-me/usMapArt.mjs'), /if \(!picture && !streets\) loadNear\(\)/);
});
