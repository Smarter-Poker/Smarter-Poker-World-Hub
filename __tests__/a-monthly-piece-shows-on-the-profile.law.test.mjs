// Club Arena gives each month its own frame, badge and pin (January 2027 on). World Hub
// draws only the pieces it knows, so an unlisted one a player chose to wear shows nothing.
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import test from 'node:test';
import { profileAccents, publicAccents } from '../src/lib/rewards/profileCosmetics.mjs';

const root = new URL('../public/rewards/daily-v2/', import.meta.url);
const { index } = JSON.parse(readFileSync(new URL('catalog.json', root), 'utf8'));

test('every monthly frame, badge and pin in the catalog can be shown, under its own name', () => {
  const pieces = index.filter((item) => item.kind === 'Monthly Cosmetic');
  assert.equal(pieces.length, 48);
  for (const { id, art, label } of pieces) {
    assert.ok(statSync(new URL(art + '.webp', root)).size > 1000, art);
    if (id.endsWith('-deck')) assert.equal(profileAccents[id], undefined, 'a card back is worn at the table');
    else assert.deepEqual(profileAccents[id], { art, slot: id.split('-').pop(), label });
  }
});

test('one piece a slot, and nothing that was not asked for', () => {
  assert.deepEqual(publicAccents(['cosmetic-m2701-frame', 'cosmetic-crownframe', 'cosmetic-m2702-pin', 'cosmetic-m2701-deck', 'cosmetic-m2799-pin']),
    ['cosmetic-m2701-frame', 'cosmetic-m2702-pin']);
});
