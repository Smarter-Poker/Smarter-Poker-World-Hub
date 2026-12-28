import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import { SD_FILL, SD_FRAME, hasSecondFrame, offStandardPaint } from './smarterdesign-standard.test.mjs';

const ROOT = process.cwd();
const read = (file) => readFileSync(join(ROOT, file), 'utf8');

const CART = read('pages/hub/diamond-store/cart.js');
const CART_CSS = read('pages/hub/diamond-store/cart.module.css');
const ORDERS = read('pages/hub/diamond-store/orders.js');
const RECEIPT = read('pages/hub/diamond-store/orders/[orderId].js');
const WISHLIST = read('pages/hub/diamond-store/wishlist.js');
const FULFILLMENT = read('pages/hub/merch-store/fulfillment.js');
const CHECKOUT_AUTHORIZATION = read('src/lib/store/checkoutAuthorization.js');
const ACCOUNT_CONTROLS = read('pages/hub/diamond-store/marketplace-account-controls.module.css');

test('cart empty and error states require an owner-matched authoritative read', () => {
  assert.match(CART, /const synchronousAccountId = getAuthUser\(\)\?\.id \|\| null/);
  assert.match(CART, /const expectedCartOwnerId = synchronousAccountId \|\| 'guest'/);
  assert.match(CART, /!authChecking && cartOwnerId === expectedCartOwnerId && hydrated\s*\? cart\.filter\(isVisibleCartLine\)\s*: \[\]/);
  assert.match(
    CART,
    /cartLoadError\?\.ownerId === expectedCartOwnerId \? cartLoadError\.message : null/
  );
  assert.match(CART, /Your Saved Cart Could Not Be Verified/);
  assert.match(CART, /Your Diamond Balance Could Not Be Verified/);
  assert.match(CART, /Could Not Verify Your Cart/);
  assert.match(CART, /Retry Secure Read/);
});

test('receipt responses remain bound to the active account through every await', () => {
  assert.match(RECEIPT, /const committedAccountId =/);
  assert.match(RECEIPT, /activeAccountIdRef\.current = committedAccountId/);
  assert.match(RECEIPT, /requestAbortRef\.current\?\.abort\(\)/);
  assert.match(RECEIPT, /requestRef\.current === requestId/);
  assert.match(RECEIPT, /getAuthUser\(\)\?\.id === expectedAccountId/);
  assert.match(RECEIPT, /loadedRecord\?\._ownerId === committedAccountId/);
  assert.match(RECEIPT, /_ownerId: expectedAccountId/);
  assert.doesNotMatch(RECEIPT, /_ownerId:\s*user\.id/);
});

test('account states and cart framing use restrained image-free CSS surfaces', () => {
  for (const source of [CART, ORDERS, RECEIPT, WISHLIST]) {
    assert.match(source, /marketplace-account-controls\.module\.css/);
    assert.doesNotMatch(source, /src\/components\/marketplace-console/);
    assert.doesNotMatch(source, /MarketplaceConsole(?:Panel|StatusRow|PageConsole)/);
  }
  for (const source of [CART, ORDERS, WISHLIST]) {
    assert.match(source, /function AccountPanel/);
    assert.match(source, /function AccountStatusRow/);
  }
  assert.match(RECEIPT, /accountControls\.statusRow/);

  // Account and cart records reserve their space for product, status,
  // ownership, and the next available action.
  const CART_CSS_RULES = CART_CSS.replace(/\/\*[\s\S]*?\*\//g, '');
  // #SMARTERDESIGN: each cart record is one chrome readout frame over the
  // standard card fill, with no second hairline or inset ring.
  const cartFrame =
    CART_CSS_RULES.match(/\.cartItemFrame,\s*\.summaryFrame \{[\s\S]*?\n\}/)?.[0] || '';
  assert.match(cartFrame, SD_FRAME.panel);
  assert.match(cartFrame, SD_FILL);
  assert.equal(hasSecondFrame(cartFrame), false);
  assert.deepEqual(offStandardPaint(CART_CSS), []);
  assert.match(
    CART_CSS_RULES,
    /\.cartItemFrameBody,\s*\.summaryFrameBody \{[\s\S]*?padding: 16px 20px;/
  );
  assert.doesNotMatch(CART_CSS_RULES, /cartItemFrameTop|cartItemFrameBottom/);
  assert.doesNotMatch(CART_CSS_RULES, /summaryFrameTop|summaryFrameBottom/);
  assert.doesNotMatch(
    CART_CSS_RULES,
    /shark-panel\/(?:top|mid|bottom)\.png|repeat-y|aspect-ratio|cqw/
  );
  assert.doesNotMatch(CART, /FrameTop|FrameBottom/);
  assert.doesNotMatch(CART, /shark-panel\/bay\.png|spade-console\/mid\.png/);
  assert.doesNotMatch(ACCOUNT_CONTROLS, /marketplace-console-v1|shark-panel|spade-console/);
  assert.deepEqual(offStandardPaint(ACCOUNT_CONTROLS), []);
  assert.match(ACCOUNT_CONTROLS, /\.action\s*\{[\s\S]*?min-height:\s*46px/);
  assert.match(ACCOUNT_CONTROLS, /\.panel,[\s\S]*?\.recordCard\s*\{/);
  assert.match(ACCOUNT_CONTROLS, /\.statusRow\s*\{/);
});

test('account surfaces preserve same-tab navigation and banned-style contract', () => {
  const source = [CART, CART_CSS, ACCOUNT_CONTROLS, ORDERS, RECEIPT, WISHLIST].join('\n');
  assert.doesNotMatch(source, /target\s*=\s*['"]_blank['"]|window\.open\s*\(/);
  assert.doesNotMatch(source, /[\u2013\u2014]/u);
  assert.doesNotMatch(source, /:hover/);
  assert.match(CART, /useRequireAuth\('\/hub\/diamond-store\/cart'\)/);
  assert.match(CART, /getVerifiedCheckoutAuthorization/);
  assert.match(CART, /getOrCreateCommerceRequestId/);
  assert.match(CART, /onClick=\{usingDiamonds \? beginDiamondCheckout : handleCheckout\}/);
  assert.match(RECEIPT, /useRequireAuth/);
  assert.doesNotMatch(source, /\b(?:green|lime|purple|violet|magenta)\b/i);
});

test('orders and wishlist never project records from an uncommitted owner', () => {
  assert.match(ORDERS, /ordersOwnerId === committedAccountId \? loadedOrders : \[\]/);
  assert.match(ORDERS, /loading \|\| changingOwner \|\| !committedAccountId/);
  assert.match(ORDERS, /activeAccountIdRef\.current === expectedAccountId/);
  assert.match(ORDERS, /getAuthUser\(\)\?\.id === expectedAccountId/);
  assert.match(WISHLIST, /wishlistOwnerId === committedAccountId \? loadedWishlist : \[\]/);
  assert.match(WISHLIST, /loading \|\| changingOwner \|\| !committedAccountId/);
  assert.match(WISHLIST, /activeAccountIdRef\.current === expectedAccountId/);
  assert.match(WISHLIST, /getAuthUser\(\)\?\.id === expectedAccountId/);
});

test('Marketplace authorization uses the sanctioned fresh-token boundary', () => {
  assert.match(CHECKOUT_AUTHORIZATION, /getAuthUser, getFreshAccessToken/);
  assert.match(CHECKOUT_AUTHORIZATION, /initialUser\?\.id !== expectedAccountId/);
  assert.match(
    CHECKOUT_AUTHORIZATION,
    /await Promise\.race\(\[getFreshAccessToken\(\), deadline\]\)/
  );
  assert.match(CHECKOUT_AUTHORIZATION, /confirmedUser\?\.id !== expectedAccountId/);
  assert.doesNotMatch(CHECKOUT_AUTHORIZATION, /auth\.getSession\s*\(/);

  assert.match(FULFILLMENT, /ensureAuthReady\(supabase\)\.then\(\(user\) =>/);
  assert.doesNotMatch(FULFILLMENT, /auth\.getSession\s*\(/);
});
