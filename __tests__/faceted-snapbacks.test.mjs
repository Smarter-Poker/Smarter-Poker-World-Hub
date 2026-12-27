import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { facetedSnapbacks } from '../src/data/facetedSnapbacks.mjs';

test('approved snapbacks have unique artwork and no purchase identifiers', () => {
  assert.equal(facetedSnapbacks.length, 13);
  assert.equal(new Set(facetedSnapbacks.map(item => item.key)).size, 13);
  const photos = new Set();
  for (const item of facetedSnapbacks) {
    assert.equal(item.launchUsd, 49);
    assert.equal(item.category, 'headwear');
    assert.equal(item.preview, true);
    assert.equal(item.catalogId, undefined);
    assert.equal(item.priceUsd, undefined);
    assert.ok(item.image.endsWith('/' + item.key + '.webp'));
    const photo = readFileSync(new URL('../public' + item.image, import.meta.url));
    assert.equal(photo.toString('ascii', 8, 12), 'WEBP');
    photos.add(photo.toString('base64'));
    const thread = item.key === 'spade-natural-black-onyx' ? 'black'
      : item.key === 'spade-black-sapphire' ? 'white and blue' : 'white';
    assert.ok(item.description.endsWith('Smarter.Poker sits low on the left in ' + thread + ' embroidery.'));
  }
  assert.equal(photos.size, 13);
  for (const color of ['green-emerald', 'navy-sapphire', 'royal-sapphire', 'black-onyx']) {
    assert.ok(facetedSnapbacks.some(item => item.key === 'spade-natural-' + color));
  }
});
