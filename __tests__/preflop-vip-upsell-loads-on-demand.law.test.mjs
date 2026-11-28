/**
 * THE PREFLOP VIP UPSELL LOADS ON DEMAND (2026-11-28).
 *
 * Only a signed-in player the header stats confirmed is NOT VIP sees the
 * "Go VIP" panel, but its Stripe checkout stack (checkout authorization,
 * durable request ids, verified checkout URLs, the VIP kit and the store
 * catalog, about 79 KB minified / 24 KB gzip) shipped in every visitor's
 * first load of /hub/preflop-charts. It now lives in PreflopVipUpsell.jsx,
 * which the page imports through next/dynamic. These pins keep any of that
 * stack from drifting back into the page as a static import.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = process.cwd();
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const PAGE = read('pages/hub/memory-games.js');
const UPSELL = read('src/components/memory-games/PreflopVipUpsell.jsx');

const CHECKOUT_STACK = [
  'lib/store/boundedCommerceFetch',
  'lib/store/checkoutIntentStore',
  'lib/store/verifiedCheckoutUrl',
  'lib/store/checkoutAuthorization',
  'lib/store/useVipIntroOffer',
  'lib/store/vipIntroPrompt',
  'components/vip/VipKit',
  'lib/store/vipIntroOffer',
  'lib/store/leaveForCheckout',
  'data/diamondStoreData',
];

test('the Preflop page imports none of the VIP checkout stack statically', () => {
  const staticImports = [...PAGE.matchAll(/^import[\s\S]*?from\s+'([^']+)';/gm)].map((m) => m[1]);
  for (const module of CHECKOUT_STACK) {
    const hit = staticImports.find((spec) => spec.includes(module));
    assert.equal(hit, undefined, `${module} must load with the upsell, not the menu`);
  }
  assert.doesNotMatch(PAGE, /handleVipUpgrade|useVipIntroOffer\(|vipCheckoutAbortRef/);
});

test('the upsell is a dynamic import rendered only for a confirmed non-VIP player', () => {
  assert.match(
    PAGE,
    /const PreflopVipUpsell = dynamic\(\s*\(\) => import\('\.\.\/\.\.\/src\/components\/memory-games\/PreflopVipUpsell'\),\s*\{ ssr: false \}\s*\);/
  );
  assert.match(PAGE, /\{isVIP === false && \(\s*<PreflopVipUpsell/);
});

test('the upsell module owns the checkout and the panel', () => {
  for (const module of CHECKOUT_STACK) {
    // PreflopVipUpsell sits in src/components, so its VipKit path is ../vip/VipKit.
    const tail = module.replace(/^components\//, '');
    assert.ok(UPSELL.includes(tail), `${module} is imported by PreflopVipUpsell`);
  }
  assert.match(UPSELL, /export default function PreflopVipUpsell/);
  assert.match(UPSELL, /<VipPhoneOfferGate accountId=\{userId \|\| null\}/);
  assert.match(UPSELL, /if \(!requireOnline\(\)\) return;/);
  assert.match(UPSELL, /scope: 'preflop-vip-monthly'/);
});
