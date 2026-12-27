/**
 * LAW: app review pages, Diamonds explanation, and offerwall disclosure stay
 * public, Title Case, and consistent with store-safe mode.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { allowedInStoreSafeMode } from '../src/lib/offerwall/nativeAppMode.mjs';
import { offerReachableForPlayer } from '../src/lib/offerwall/playerTargeting.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

test('reviewer pages exist and name no cash value, tracking, and native-app hiding', () => {
  assert.match(read('pages/privacy.js'), /PrivacySection/);
  for (const file of ['pages/terms.js', 'pages/diamonds.js', 'pages/diamonds-terms.js', 'pages/offerwall-disclosure.js']) {
    assert.match(read(file), /Diamonds/);
  }
  const privacy = read('pages/terms.js');
  assert.match(privacy, /App Review: Diamonds, Offers, And The Native App/);
  assert.match(privacy, /href="\/diamonds"/);
  assert.match(privacy, /href="\/offerwall-disclosure"/);
  assert.match(read('pages/diamonds.js'), /No Cash Value/);
  assert.match(read('pages/diamonds.js'), /1,000 Diamonds/);
  assert.match(read('pages/offerwall-disclosure.js'), /3\.2\.2/);
  assert.match(read('pages/offerwall-disclosure.js'), /Unknown|Cannot Read|Stays Hidden/);
  assert.match(read('pages/sitemap.xml.js'), /\/diamonds/);
  assert.match(read('pages/sitemap.xml.js'), /\/offerwall-disclosure/);
  assert.match(read('docs/app-store/REVIEW-PREP.md'), /smarter\.poker\/privacy/);
  assert.match(read('docs/app-store/SCREENSHOTS.md'), /Do not screenshot localhost/);
  // Putting a review page in the sitemap makes the 110-character description
  // law apply. /diamonds-terms already shipped 82 characters while it was
  // absent from the sitemap, so adding the route without lengthening the
  // description failed Safety: tests 2/2.
  for (const file of ['pages/diamonds.js', 'pages/diamonds-terms.js', 'pages/offerwall-disclosure.js']) {
    const description = read(file).match(/<SEOHead[\s\S]{0,900}?\bdescription="([^"]+)"/)?.[1] || '';
    assert.ok(description.length >= 110, `${file} description is ${description.length} characters`);
  }
});

test('store-safe mode still hides install offers, including when targeting is known', () => {
  const game = { provider: 'admantum', category: 'games', geo: ['US'], devices: ['ios'] };
  const survey = { provider: 'cpx', category: 'surveys', geo: ['US'], devices: ['ios'] };
  assert.equal(allowedInStoreSafeMode(game), false);
  assert.equal(offerReachableForPlayer(game, { country: 'US', device: 'ios', storeSafe: true }), false);
  assert.equal(offerReachableForPlayer(survey, { country: 'US', device: 'ios', storeSafe: true }), true);
});
