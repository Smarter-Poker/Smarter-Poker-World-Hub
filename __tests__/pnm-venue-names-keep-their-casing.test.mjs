// 2026-12-01: the venues API lowercased every letter after a word's first,
// so 62 listed rooms showed broken names ("Mgm Grand", "Tch Social Austin").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { venueDisplayName } from '../src/lib/poker-near-me/venueDisplayName.mjs';

test('a venue name keeps its acronyms, brand casing and hyphenated words', () => {
  for (const [raw, shown] of [
    ['MGM Grand', 'MGM Grand'],
    ['TCH Social Austin', 'TCH Social Austin'],
    ["KoJack's Poker Club", "KoJack's Poker Club"],
    ['One-Eyed Jacks Poker', 'One-Eyed Jacks Poker'],
    ['OcalaBetS', 'OcalaBetS'],
    ['Rockford Charitable Games (RCG Poker)', 'Rockford Charitable Games (RCG Poker)'],
    ['JACK Cleveland Casino', 'JACK Cleveland Casino'],
  ]) assert.equal(venueDisplayName(raw), shown);
});

test('every word still starts with a capital (the Title Case rule)', () => {
  assert.equal(venueDisplayName('bestbet Jacksonville'), 'Bestbet Jacksonville');
  assert.equal(venueDisplayName('House of Kings Card Club'), 'House Of Kings Card Club');
  assert.equal(venueDisplayName('Ocean Gaming at Hampton Beach'), 'Ocean Gaming At Hampton Beach');
  assert.equal(venueDisplayName('stones gambling hall'), 'Stones Gambling Hall');
  assert.equal(venueDisplayName(''), '');
  assert.equal(venueDisplayName(null), null);
});

test('the venues API names rooms through venueDisplayName and never lowercases a name', () => {
  const api = readFileSync('pages/api/poker/venues.js', 'utf8');
  assert.match(api, /if \(row\.name\) row\.name = venueDisplayName\(row\.name\);/);
  assert.doesNotMatch(api, /function toTitleCase/);
  assert.doesNotMatch(api, /txt\.substr\(1\)\.toLowerCase\(\)/);
});
