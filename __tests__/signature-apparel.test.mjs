import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { signatureApparel } from '../src/data/signatureApparel.mjs';

test('ten paired Signature colorways have distinct artwork and preview-only pricing', () => {
  assert.equal(signatureApparel.length, 20);
  assert.equal(new Set(signatureApparel.map(item => item.key)).size, 20);
  const images = new Set();
  for (const [index, item] of signatureApparel.entries()) {
    assert.equal(item.launchUsd, index < 10 ? 79 : 39);
    assert.equal(item.preview, true);
    assert.equal(item.catalogId, undefined);
    assert.equal(item.priceUsd, undefined);
    assert.equal(item.category, 'apparel');
    if (index < 10) assert.equal(item.key.replace('-hoodie-', '-tee-'), signatureApparel[index + 10].key);
    const photo = readFileSync(new URL('../public' + item.image, import.meta.url));
    assert.equal(photo.toString('ascii', 8, 12), 'WEBP');
    images.add(photo.toString('base64'));
  }
  assert.equal(images.size, 20);
});
