/**
 * The live check refuses a page whose description is under 60 characters. A
 * poker town with one room said only "1 Poker Rooms In Ellensburg, WA. $1/$2.",
 * and the check failed on 19 deploys on 2026-12-27, on a different town each
 * time because it reads a sample.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { roomsDescription } from '../src/lib/seo/titleFit.js';
import { SAMPLE_DESCRIPTION_MIN } from '../scripts/ci/check-live-seo-contract.mjs';

test('the shortest place with the fewest facts is still long enough, and the longest still fits', () => {
  for (const facts of [undefined, [], ['$1/$2'], ['No Limit Hold’em', 'Pot Limit Omaha', 'Mixed Games', 'Stud']]) {
    for (const place of ['Ely, NV', 'Ohio', 'Truth Or Consequences And The Whole Surrounding County, New Mexico']) {
      const text = roomsDescription({ count: 1, place, facts });
      assert.ok(text.length >= SAMPLE_DESCRIPTION_MIN && text.length <= 160, `${text.length}: ${text}`);
      assert.match(text, /^1 Poker Room In /);
    }
  }
  assert.equal(
    roomsDescription({ count: 3, near: true, place: 'Chicago, IL', facts: ['$1/$3'] }),
    '3 Poker Rooms Near Chicago, IL. $1/$3. Open A Room Profile For Games, Hours And Directions.'
  );
});

test('the state and the city page both ask it', () => {
  for (const page of ['[state]/index.js', '[state]/[city].js']) {
    const source = fs.readFileSync(new URL(`../pages/hub/poker-near-me/in/${page}`, import.meta.url), 'utf8');
    assert.match(source, /\? roomsDescription\(\{/, page);
    assert.doesNotMatch(source, /venueCount\} Poker Rooms/, page);
  }
});
