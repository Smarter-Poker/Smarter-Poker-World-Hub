import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { whereTheyStop } from '../src/lib/poker-near-me/whereTheyStop.mjs';

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('each step is measured against the one it follows, and nothing is divided by zero', () => {
  const steps = whereTheyStop([
    { event: 'page_view', surface: 'lobby', uses: 30 }, { event: 'page_view', surface: 'map', uses: 10 },
    { event: 'page_view', surface: 'venue-page', uses: 20 }, { event: 'page_view', surface: 'home-games', uses: 99 },
    { event: 'directions_click', surface: 'venue-page', uses: 5 }, { event: 'room_saved', surface: 'venue-page', uses: 1 }]);
  assert.deepEqual(steps.map((step) => [step.uses, step.share]), [[40, null], [20, 50], [5, 25], [1, 5]]);
  assert.deepEqual(whereTheyStop([]).map((step) => step.share), [null, null, null, null]);
});

test('every action the site counts has a place in the steps and a name on the staff page', () => {
  const counted = [...read('pages/api/poker/search-telemetry.js').matchAll(/'((?:[a-z]+_)+(?:set|done|reported|sent|saved))'/g)].map((found) => found[1]);
  assert.ok(new Set(counted).size >= 7, 'the finished actions were found');
  const steps = read('src/lib/poker-near-me/whereTheyStop.mjs');
  const page = read('pages/hub/admin/pnm-search-gaps.js');
  for (const event of new Set(counted)) {
    assert.ok(steps.includes(`'${event}'`), `${event} belongs to a step`);
    assert.ok(page.includes(`${event}: '`), `${event} has a name`);
  }
});
