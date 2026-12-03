// ----------------------------------------------------------------------------
// MARKETPLACE STACKING, SAFE-AREA & PLAY-MONEY INTEGRITY (law, 2026-12-03)
//
// Forensic hardening after Marketplace #SMARTERDESIGN Waves 1-3 (#3201, #3285,
// #3295, #3374), Global Header single-render (#3396, #3443), and Play-Money
// Diamonds (#3404):
//
// 1. Stacking order: UniversalHeader sits at z-index 10050 and BottomNavBar at
//    BOTTOM_NAV_Z (900). Previously DiamondWalletModal (89/90) sat BELOW the
//    bottom nav (900), and CapHitPopup (100), MarketplaceDetailExperience
//    lightbox (10000), MerchPurchaseDialog (10020), VipMembershipConsole
//    (10020), fulfillment dialogs (1200), diamond-store confirmation dialogs
//    (9999), CelebrationManager (9000-10000), and ShoppingCart (1000-1002)
//    all sat BELOW UniversalHeader (10050).
// 2. Safe-area clearance: MarketplaceDetailExperience .closeMedia sat at
//    top: 18px without env(safe-area-inset-top), trapped under both the iOS
//    status bar and the 10050 global header.
// 3. Play-money parity (#3404): physical merchandise cannot be bought with
//    Diamonds (server returns 403). Merch detail, wishlist, cart description,
//    MerchStore footer, ShoppingCart, and the render harness must never
//    advertise or offer Diamond checkout for physical merchandise.
// 4. Whole-dollar formatting: VIP Compare savings must use formatUsd instead
//    of toFixed(2) so whole-dollar savings never render ".00".
// 5. CapHitPopup focus/ARIA: guard (!open || !data), restore focus on close,
//    stop Escape propagation when handled, and clamp meter aria-valuemax >= 1.
// ----------------------------------------------------------------------------
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '');

function headerZIndex() {
  const src = read('src/components/ui/UniversalHeader.js');
  const m = src.match(/position:\s*fixed;[\s\S]{0,120}?z-index:\s*(\d+);/);
  assert.ok(m, 'UniversalHeader fixed z-index must be readable');
  return Number(m[1]);
}

function bottomNavZIndex() {
  const src = read('src/components/ui/BottomNavBar.jsx');
  const m = src.match(/export const BOTTOM_NAV_Z\s*=\s*(\d+)/);
  assert.ok(m, 'BottomNavBar BOTTOM_NAV_Z must be readable');
  return Number(m[1]);
}

function cssRuleZIndex(rel, selector) {
  const css = stripComments(read(rel));
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = css.match(new RegExp(`${escaped}\\s*\\{[^}]*?z-index:\\s*(\\d+)`));
  assert.ok(m, `${rel} ${selector} must declare z-index`);
  return Number(m[1]);
}

test('DiamondWalletModal beats BottomNavBar and docks below UniversalHeader', () => {
  const headerZ = headerZIndex();
  const bottomZ = bottomNavZIndex();
  const backdropZ = cssRuleZIndex('src/components/store/DiamondWalletModal.module.css', '.backdrop');
  const dialogZ = cssRuleZIndex('src/components/store/DiamondWalletModal.module.css', '.dialog');
  assert.ok(backdropZ > bottomZ, `wallet backdrop (${backdropZ}) must beat BottomNavBar (${bottomZ})`);
  assert.ok(dialogZ > backdropZ, `wallet dialog (${dialogZ}) must beat its backdrop (${backdropZ})`);
  assert.ok(dialogZ < headerZ, `docked wallet dialog (${dialogZ}) stays below UniversalHeader (${headerZ})`);
  const walletCss = stripComments(read('src/components/store/DiamondWalletModal.module.css'));
  assert.match(
    walletCss,
    /\.dialog\s*\{[^}]*top:\s*var\(--sp-header-height,\s*calc\(env\(safe-area-inset-top,\s*0px\)\s*\+\s*60px\)\)/,
    'wallet dialog must dock using --sp-header-height with safe-area-inset-top fallback',
  );
});

test('every full-screen Marketplace modal, lightbox, and popup beats UniversalHeader', () => {
  const headerZ = headerZIndex();
  const walletDialogZ = cssRuleZIndex('src/components/store/DiamondWalletModal.module.css', '.dialog');

  const capHitZ = cssRuleZIndex('src/components/diamonds/CapHitPopup.module.css', '.backdrop');
  assert.ok(capHitZ > headerZ && capHitZ > walletDialogZ, `CapHitPopup (${capHitZ}) must beat header (${headerZ}) and wallet (${walletDialogZ})`);

  for (const [rel, selector] of [
    ['src/components/store/MarketplaceDetailExperience.module.css', '.mediaDialog'],
    ['src/components/store/MerchPurchaseDialog.module.css', '.backdrop'],
    ['src/components/store/VipMembershipConsole.module.css', '.dialogBackdrop'],
    ['pages/hub/merch-store/fulfillment.module.css', '.dialogBackdrop'],
  ]) {
    const z = cssRuleZIndex(rel, selector);
    assert.ok(z > headerZ, `${rel} ${selector} (${z}) must beat UniversalHeader (${headerZ})`);
  }

  // Inline zIndex checks on diamond-store.js modal backdrops, diamondStoreStyles.js,
  // CelebrationManager.tsx, and ShoppingCart.jsx
  const storeSrc = read('pages/hub/diamond-store.js');
  const backdropMatches = [...storeSrc.matchAll(/className=\{shellStyles\.dialogBackdrop\}[\s\S]{0,650}?zIndex:\s*(\d+)/g)];
  assert.ok(backdropMatches.length >= 3, `expected >=3 diamond-store confirmation dialogs, found ${backdropMatches.length}`);
  for (const m of backdropMatches) {
    assert.ok(Number(m[1]) > headerZ, `diamond-store.js dialogBackdrop zIndex ${m[1]} must beat UniversalHeader (${headerZ})`);
  }

  const stylesSrc = read('src/components/diamond-store/diamondStoreStyles.js');
  const toastZ = Number(stylesSrc.match(/clubSuccessStatus:\s*\{[\s\S]{0,200}?zIndex:\s*(\d+)/)?.[1]);
  assert.ok(toastZ > headerZ, `diamondStoreStyles clubSuccessStatus (${toastZ}) must beat UniversalHeader (${headerZ})`);

  const celSrc = read('src/components/diamonds/CelebrationManager.tsx');
  for (const m of celSrc.matchAll(/zIndex:\s*(\d+)/g)) {
    assert.ok(Number(m[1]) > headerZ, `CelebrationManager zIndex ${m[1]} must beat UniversalHeader (${headerZ})`);
  }

  const cartCompSrc = read('src/components/store/ShoppingCart.jsx');
  for (const m of cartCompSrc.matchAll(/zIndex:\s*(\d+)/g)) {
    assert.ok(Number(m[1]) > headerZ, `ShoppingCart zIndex ${m[1]} must beat UniversalHeader (${headerZ})`);
  }

  // Lightbox close button must respect safe-area-inset-top so it is never under the notch
  const detailCss = stripComments(read('src/components/store/MarketplaceDetailExperience.module.css'));
  assert.match(
    detailCss,
    /\.closeMedia\s*\{[^}]*top:\s*calc\(env\(safe-area-inset-top,\s*0px\)\s*\+\s*18px\)/,
    'MarketplaceDetailExperience .closeMedia must offset by env(safe-area-inset-top)',
  );
});

test('no physical merchandise UI surface claims Diamonds can buy merchandise (#3404 parity)', () => {
  const merchDetail = read('pages/hub/merch-store/[productId].js');
  assert.doesNotMatch(merchDetail, /Available For Card Or Diamonds/i);
  assert.doesNotMatch(merchDetail, /With Card Or Diamonds/i);
  assert.doesNotMatch(merchDetail, /Card And Diamond Pricing/i);
  assert.doesNotMatch(merchDetail, /Diamond Equivalent/i);
  assert.doesNotMatch(merchDetail, /diamondPrice=\{/);

  const merchStore = read('src/components/store/MerchStore.jsx');
  assert.doesNotMatch(merchStore, /Card And Diamond Orders/i);

  const cartPage = read('pages/hub/diamond-store/cart.js');
  assert.doesNotMatch(cartPage, /Merchandise Order With Card Or Diamonds/i);

  const wishlist = read('pages/hub/diamond-store/wishlist.js');
  assert.match(wishlist, /item\.product_type === 'vip'[\s\S]{0,120}?styles\.diamondPrice/, 'wishlist must not show Diamond pricing for physical merch');

  const shoppingCart = read('src/components/store/ShoppingCart.jsx');
  assert.doesNotMatch(shoppingCart, /Pay with Diamonds/i);

  const renderStates = read('scripts/render-marketplace/states.mjs');
  assert.doesNotMatch(renderStates, /Buy Diamond Altitude Hoodie With[^\n]*Diamonds/);
});

test('VIP Compare formats dollar savings via shared formatUsd without toFixed(2)', () => {
  const compare = read('pages/hub/vip-membership/compare.js');
  assert.match(compare, /from '\.\.\/\.\.\/\.\.\/src\/lib\/store\/formatStoreMoney\.mjs'/);
  assert.match(compare, /Saves \$\{formatUsd\(plan\.savings\)\}/);
  assert.doesNotMatch(compare, /\.toFixed\(2\)/);
});

test('CapHitPopup guards null data, restores focus, and keeps meter ARIA bounds valid', () => {
  const jsx = read('src/components/diamonds/CapHitPopup.jsx');
  assert.match(jsx, /if \(!open \|\| !data\) return/);
  assert.match(jsx, /previouslyFocused\s*=\s*document\.activeElement/);
  assert.match(jsx, /e\.stopPropagation\(\)/);
  assert.match(jsx, /Math\.max\(1,\s*cap\)/);
});
