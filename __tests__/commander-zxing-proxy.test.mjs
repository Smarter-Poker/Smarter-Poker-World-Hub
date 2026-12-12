import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

test('World Hub proxies /zxing/:path* to Club Commander so proxied iPad ID PDF417 WASM loads on smarter.poker', () => {
  const vercel = JSON.parse(readFileSync(join(ROOT, 'vercel.json'), 'utf8'));
  const rewrites = vercel.rewrites || [];
  const zxingRule = rewrites.find((r) => r.source === '/zxing/:path*');
  assert.ok(zxingRule, 'vercel.json must proxy /zxing/:path* to Club Commander');
  assert.equal(
    zxingRule.destination,
    'https://commander.smarter.poker/zxing/:path*',
    '/zxing/:path* must forward to https://commander.smarter.poker/zxing/:path*',
  );
  const tesseractShadow = rewrites.find((r) => r.source === '/tesseract/:path*');
  assert.equal(
    tesseractShadow,
    undefined,
    'World Hub serves its own /tesseract/* assets locally; vercel.json must not shadow them with an external rewrite',
  );
});
