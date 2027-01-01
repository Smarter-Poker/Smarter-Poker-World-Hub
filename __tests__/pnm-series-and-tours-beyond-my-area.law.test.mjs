/**
 * On an iPhone in Chicago, 2026-12-31: Events said "0 Series" beside "All States".
 * Zero was right for 50 miles, but the state menu searched only inside those miles,
 * so choosing Nevada also said 0. An empty list also showed before the schedule
 * had answered. The menu now says My Area, and any other choice searches the country.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { areaWords, EVERY_STATE, eventsForChoice } from '../src/lib/poker-near-me/scheduleDiscovery.mjs';

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const nearby = [];
const everywhere = [{ id: 1, state: 'NV' }];

test('my area stays my area, and any other choice searches the whole country', () => {
  assert.equal(eventsForChoice(nearby, everywhere, 'all'), nearby);
  assert.equal(eventsForChoice(nearby, everywhere, EVERY_STATE), everywhere);
  assert.equal(eventsForChoice(nearby, everywhere, 'NV'), everywhere);
  assert.equal(eventsForChoice(nearby, null, 'NV'), nearby);
  assert.equal(areaWords(50), ' Within 50 Miles');
  assert.equal(areaWords('any'), '');
});

test('both panels get the whole list and whether it has loaded', () => {
  const page = read('pages/hub/poker-near-me/[pnmTab].js');
  for (const [raw, kind] of [['rawSeries', 'series'], ['rawTours', 'tours']]) {
    assert.ok(page.includes(`everywhere={${raw}}`), raw);
    assert.ok(page.includes(`loadState={eventLoad.${kind}}`), kind);
    assert.ok(page.includes(`${kind}: 'ready'`) && page.includes(`${kind}: 'failed'`), kind);
  }
});

test('an empty list says why, and offers the way out', () => {
  for (const [file, what] of [['SeriesTabPanel', 'Series'], ['ToursTabPanel', 'Tours']]) {
    const panel = read(`src/components/poker-near-me/${file}.jsx`);
    assert.ok(panel.includes(`No Upcoming ${what}`), file);
    assert.ok(panel.includes(`See ${what} In All States`), file);
    assert.ok(panel.includes(`Finding ${what}`) && panel.includes(`${what} Could Not Load`), file);
    assert.ok(panel.includes("scopedToArea ? 'In My Area' : 'All States'"), file);
  }
});
