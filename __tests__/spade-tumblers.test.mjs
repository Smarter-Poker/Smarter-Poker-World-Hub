import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spadeTumblers } from '../src/data/spadeTumblers.mjs';

test('approved 20 oz drinkware has distinct art and a preview price only', () => {
  assert.equal(spadeTumblers.length, 3);
  const images = new Set();
  for (const item of spadeTumblers) {
    assert.equal(item.category, 'lifestyle');
    assert.equal(item.launchUsd, 29);
    assert.equal(item.preview, true);
    assert.equal(item.catalogId, undefined);
    assert.equal(item.priceUsd, undefined);
    assert.ok(item.image.endsWith('/' + item.key + '.webp'));
    const photo = readFileSync(new URL('../public' + item.image, import.meta.url));
    assert.equal(photo.toString('ascii', 8, 12), 'WEBP');
    images.add(photo.toString('base64'));
  }
  assert.equal(images.size, 3);
});
