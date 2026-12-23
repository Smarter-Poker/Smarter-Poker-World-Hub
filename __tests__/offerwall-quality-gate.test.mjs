import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  MIN_CONVERSION,
  MIN_RATING,
  evaluateOfferQuality,
  filterOffersByQuality,
  iframeWallMayBeShown,
  offerPassesQualityGate,
  qualityVisibleProviders,
  readOfferConversion,
  screenoutConsolationDiamonds,
} from '../src/lib/offerwall/qualityGate.mjs';
import { visibleOfferwallProviders } from '../src/lib/offerwall/providers.mjs';
import { readShare } from '../src/lib/offerwall/money.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function passingOffer(overrides = {}) {
  return {
    id: 'ok-1',
    name: 'Install The App',
    rating: 4.2,
    conversion: 0.86,
    payoutUsd: 1.25,
    diamonds: 125,
    ...overrides,
  };
}

test('the gate constants match the owner rules', () => {
  assert.equal(MIN_RATING, 4);
  assert.equal(MIN_CONVERSION, 0.8);
});

test('rating under 4 stars is excluded', () => {
  const result = evaluateOfferQuality(passingOffer({ rating: 3.9 }));
  assert.equal(result.ok, false);
  assert.ok(result.reasons.includes('rating_below_min'));
  assert.equal(offerPassesQualityGate(passingOffer({ rating: 4 })), true);
});

test('conversion under 80 percent is excluded', () => {
  const result = evaluateOfferQuality(passingOffer({ conversion: 0.79 }));
  assert.equal(result.ok, false);
  assert.ok(result.reasons.includes('conversion_below_min'));
  assert.equal(offerPassesQualityGate(passingOffer({ conversion: 0.8 })), true);
});

test('missing rating or conversion is excluded', () => {
  const noRating = evaluateOfferQuality(passingOffer({ rating: undefined }));
  assert.equal(noRating.ok, false);
  assert.ok(noRating.reasons.includes('missing_rating'));

  const noConversion = passingOffer();
  delete noConversion.conversion;
  const missing = evaluateOfferQuality(noConversion);
  assert.equal(missing.ok, false);
  assert.ok(missing.reasons.includes('missing_conversion'));
});

test('our activity counts replace provider conversion once the sample is large enough', () => {
  const offer = passingOffer({ conversion: 0.95 });
  assert.equal(offerPassesQualityGate(offer, { activity: { started: 20, credited: 10 } }), false);
  assert.equal(offerPassesQualityGate(offer, { activity: { started: 20, credited: 17 } }), true);
});

test('EPC over payout can supply conversion when the provider reports EPC', () => {
  const offer = passingOffer({ conversion: undefined, epc: 1.10, payoutUsd: 1.25 });
  delete offer.conversion;
  assert.equal(readOfferConversion(offer), 1.1 / 1.25);
  assert.equal(offerPassesQualityGate(offer), true);

  const weak = passingOffer({ conversion: undefined, epc: 0.50, payoutUsd: 1.25 });
  delete weak.conversion;
  assert.equal(offerPassesQualityGate(weak), false);
});

test('filterOffersByQuality keeps only passing rows', () => {
  const kept = filterOffersByQuality([
    passingOffer({ id: 'keep' }),
    passingOffer({ id: 'low-stars', rating: 3 }),
    passingOffer({ id: 'low-cr', conversion: 0.2 }),
    passingOffer({ id: 'unrated', rating: null }),
  ]);
  assert.deepEqual(kept.map((row) => row.id), ['keep']);
});

test('risky categories, reversals, and long weak chains are excluded', () => {
  assert.equal(offerPassesQualityGate(passingOffer({ category: 'adult dating' })), false);
  assert.equal(offerPassesQualityGate(passingOffer({ reversalRate: 0.25 })), false);
  assert.equal(offerPassesQualityGate(passingOffer({
    steps: 5,
    conversion: 0.5,
  })), false);
});

test('iframe walls stay hidden unless the provider enforces the quality filters', () => {
  assert.equal(iframeWallMayBeShown({ id: 'offerwallgg', kind: undefined }), false);
  assert.equal(iframeWallMayBeShown({ id: 'ogads', kind: 'native' }), true);
  assert.equal(iframeWallMayBeShown({ id: 'filtered', enforcesQualityFilters: true }), true);
  assert.deepEqual(
    qualityVisibleProviders([
      { id: 'ogads', kind: 'native' },
      { id: 'offerwallgg' },
      { id: 'rapidoreach' },
    ]).map((row) => row.id),
    ['ogads'],
  );
});

test('RapidoReach stays off the Earn Diamonds list', () => {
  const env = {
    RAPIDOREACH_APP_ID: 'app',
    RAPIDOREACH_APP_KEY: 'key',
    RAPIDOREACH_SECRET: 'secret',
  };
  assert.equal(visibleOfferwallProviders(env).some((item) => item.id === 'rapidoreach'), false);
  const walls = fs.readFileSync(path.join(root, 'pages/api/offerwall/walls.js'), 'utf8');
  assert.match(walls, /visibleOfferwallProviders/);
  assert.match(walls, /iframeWallMayBeShown/);
  assert.match(walls, /filterOffersByQuality/);
});

test('in-app guard still allows only the app stores', () => {
  const source = fs.readFileSync(path.join(root, 'lib/offerwall/allowedExternal.ts'), 'utf8');
  assert.match(source, /apps\.apple\.com/);
  assert.match(source, /play\.google\.com/);
  assert.match(source, /market:/);
  assert.match(source, /itms-apps:/);
  const panel = fs.readFileSync(path.join(root, 'src/components/diamond-store/OfferwallEarnPanel.jsx'), 'utf8');
  assert.match(panel, /sandbox="allow-scripts allow-forms allow-same-origin"/);
  assert.doesNotMatch(panel, /sandbox="[^"]*allow-top-navigation/);
  assert.doesNotMatch(panel, /sandbox="[^"]*allow-popups/);
});

test('diamond share stays 100 per dollar and screen-out consolation is half the listed amount', () => {
  assert.equal(readShare({}, 'ogads'), 1);
  assert.equal(screenoutConsolationDiamonds(125), 62);
  assert.equal(screenoutConsolationDiamonds(5), 2);
});
