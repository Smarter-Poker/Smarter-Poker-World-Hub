/**
 * A list with no area chosen asks for one; it never says nothing was found.
 * 2026-12-30: a first-time visitor was told "No Venues Found" and "0
 * Tournaments" while the directory held 520 rooms.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('every area-limited list is given the prompt when no area is chosen', () => {
  const page = read('pages/hub/poker-near-me/[pnmTab].js');
  assert.match(page, /const areaPrompt = \(what\) => \(!discoveryCenter && filters\.radius !== 'any'/);
  for (const what of ['Poker Rooms', 'Daily Tournaments', 'Poker Tours', 'Poker Series']) {
    assert.ok(page.includes(`areaPrompt={areaPrompt('${what}')}`), what);
  }
});

test('each panel shows the prompt before its own no-match message', () => {
  for (const [file, message] of [
    ['VenuesTabPanel', 'No Venues Found Matching Your Criteria</p>'],
    ['DailyTournamentsTabPanel', 'No Daily Tournaments Match Your Filters'],
    ['ToursTabPanel', 'No Matching Tours'],
    ['SeriesTabPanel', 'No Matching Series'],
  ]) {
    const src = read(`src/components/poker-near-me/${file}.jsx`);
    const prompt = src.search(/areaPrompt \? areaPrompt|return areaPrompt;/);
    assert.ok(prompt > 0 && prompt < src.indexOf(message), file);
  }
});
