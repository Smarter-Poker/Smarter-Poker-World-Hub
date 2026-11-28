// The image-header scene (1080x500, 65-110 KB) filled about 220 CSS px on a
// phone. It now carries a srcSet through Next's image optimizer, so a phone
// downloads ~18-25 KB of AVIF instead of the whole file.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  HEADER_SCENE_WIDTHS,
  optimizedImageUrl,
  optimizedSrcSet,
} from '../src/lib/images/optimizedSrcSet.mjs';

const header = readFileSync(new URL('../src/components/bankroll/BankrollImageHeader.jsx', import.meta.url), 'utf8');
const nextConfig = readFileSync(new URL('../next.config.js', import.meta.url), 'utf8');

test('a local image gets one optimizer URL per width; anything else keeps its src', () => {
  const src = '/images/smarterdesign/headers/training-icm-scene.webp';
  assert.equal(
    optimizedImageUrl(src, 640),
    '/_next/image?url=%2Fimages%2Fsmarterdesign%2Fheaders%2Ftraining-icm-scene.webp&w=640&q=75',
  );
  const set = optimizedSrcSet(src);
  assert.deepEqual(set.split(', ').map((part) => part.split(' ')[1]), ['640w', '828w', '1080w']);
  for (const other of ['https://cdn.example.com/a.webp', '//cdn.example.com/a.webp', 'data:image/png;base64,AA', '/_next/image?url=x', '', null, undefined]) {
    assert.equal(optimizedSrcSet(other), undefined, String(other));
  }
});

test('every srcSet width is one the optimizer accepts (a 400 otherwise)', () => {
  const sizes = (key) => (nextConfig.match(new RegExp(`${key}:\\s*\\[([^\\]]+)\\]`)) || [])[1]
    ?.split(',').map((n) => Number(n.trim())) || [];
  const allowed = new Set([...sizes('deviceSizes'), ...sizes('imageSizes')]);
  assert.ok(allowed.size > 0, 'next.config.js images sizes were found');
  for (const w of HEADER_SCENE_WIDTHS) assert.ok(allowed.has(w), `${w} is in deviceSizes/imageSizes`);
  assert.match(nextConfig, /formats: \['image\/avif', 'image\/webp'\]/);
});

test('the shared image header serves its scene through the srcSet, original as src', () => {
  assert.match(header, /srcSet=\{optimizedSrcSet\(sceneSrc\)\}/);
  assert.match(header, /sizes=\{HEADER_SCENE_SIZES\}/);
  assert.match(header, /src=\{sceneSrc\}/);
  assert.match(header, /const sceneSrc = artwork\?\.scene \|\| asset \+ '-scene\.webp';/);
  assert.match(header, /fetchpriority="high"/);
});
