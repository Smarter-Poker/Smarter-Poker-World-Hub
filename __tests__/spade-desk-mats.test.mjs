import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spadeDeskMats } from '../src/data/spadeDeskMats.mjs';

test('approved 32 by 16 desk mats has distinct art and a preview price only', () => {
  assert.equal(spadeDeskMats.length, 3);
  const images = new Set();
  for (const item of spadeDeskMats) {
    assert.equal(item.category, 'accessories');
    assert.equal(item.launchUsd, 25);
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
