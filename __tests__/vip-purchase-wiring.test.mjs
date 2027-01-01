/**
 * VIP PAGE — THE PAGE MUST BE ABLE TO SELL VIP
 * ─────────────────────────────────────────────────────────────────────────
 * On 2026-08-26 the live VIP page could not take money. `VIPCard` was
 * imported and never rendered, `handleVIPSubscribe` was defined and never
 * called, `vipSubscribeLabel` was computed and never read. Confirmed against
 * the deployed bundle, not just the source: "subscribe-button.png" and
 * "Subscribe —" both returned 0 occurrences in production. A visitor read 23
 * benefits and 11 FAQ entries and then had no way to become a member.
 *
 * Nothing failed. Unused imports do not break a build, an uncalled handler
 * does not break a build, and no test asserted that the buy button existed.
 * That is the gap this file closes.
 *
 * These are source-level assertions because the decision lives in a
 * 3,000-line client component whose imports reach Supabase and the DOM.
 * What regresses is a render block being dropped again; that is visible here.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  shouldAutoRetryVipCheckout,
  waitForCheckoutRetry,
} from '../src/lib/store/vipCheckoutRetry.mjs';
import {
  createCodedCheckoutError,
  extractStoreCheckoutError,
  resolveCheckoutFailureReason,
} from '../src/lib/store/vipCheckoutError.mjs';

const ROOT = process.cwd();
const STORE = readFileSync(join(ROOT, 'pages/hub/diamond-store.js'), 'utf8');
const DATA = readFileSync(join(ROOT, 'src/data/diamondStoreData.js'), 'utf8');
const CHECKOUT = readFileSync(join(ROOT, 'pages/api/store/create-checkout-session.js'), 'utf8');
const WEBHOOK = readFileSync(join(ROOT, 'pages/api/store/webhooks/stripe.js'), 'utf8');
const PUBLIC_CATALOG = readFileSync(join(ROOT, 'pages/api/club-arena/store-catalog.js'), 'utf8');

test('the three plans are actually RENDERED, not merely imported', () => {
  // Dan 2026-09-05: "just vip, monthly, yearly or lifetime". Was
  // daily/monthly/annual; the Daily Pass is retired and annual is yearly.
  for (const plan of ['monthly', 'yearly', 'lifetime']) {
    assert.ok(
      new RegExp(`<VIPCard\\s+plan=\\{VIP_MEMBERSHIP\\.${plan}\\}`).test(STORE),
      `VIP_MEMBERSHIP.${plan} is not rendered as a <VIPCard>`
    );
  }
  assert.ok(/onSelect=\{setSelectedVIP\}/.test(STORE), 'plan cards must be selectable');
});

test('the subscribe control exists and is wired to the handler', () => {
  assert.match(STORE, /onClick=\{handleVIPSubscribe\}/, 'no control calls handleVIPSubscribe');
  assert.doesNotMatch(STORE, /src="\/images\/subscribe-button\.webp"/, 'static monthly-price artwork must not mislabel another selected plan');
  assert.match(
    STORE,
    /\{isProcessing \? 'Processing\.\.\.' : vipSubscribeLabelParts\.sub[\s\S]{0,200}vipSubscribeLabelParts\.main\}/,
    'the plan-aware caption must render — the button image is a static $19.99/month picture'
  );
});

test('handleVIPSubscribe exposes subscription and Lifetime Card paths, and no Diamond path', () => {
  assert.match(STORE, /const handleVIPSubscribe = async/);
  assert.match(STORE, /await startStripeCheckout\(plan\)/, 'card plans must reach Stripe');
  // VIP is bought with money only (Dan, 2026-12-22).
  assert.doesNotMatch(STORE, /runDiamondPlanPurchase|openVipDiamondReview/, 'no Diamond plan path may exist');
  assert.match(
    DATA,
    /lifetime:\s*\{[\s\S]*?oneTime:\s*true,[\s\S]*?cardCheckoutReady:\s*true/,
    'Lifetime must expose Card checkout after its complete refund/provenance lifecycle is present'
  );
  assert.match(
    PUBLIC_CATALOG,
    /id:\s*'vip-monthly',[\s\S]*?cardCheckoutReady:\s*true/,
    'the public catalog must explicitly advertise the live monthly Card path'
  );
  assert.match(
    PUBLIC_CATALOG,
    /id:\s*'vip-yearly',[\s\S]*?cardCheckoutReady:\s*true/,
    'the public catalog must explicitly advertise the live yearly Card path'
  );
  assert.match(
    PUBLIC_CATALOG,
    /id:\s*'vip-lifetime',[\s\S]*?cardCheckoutReady:\s*true/,
    'the public catalog must advertise the live Lifetime Card path'
  );
  assert.doesNotMatch(
    CHECKOUT,
    /code: 'LIFETIME_CARD_CHECKOUT_PAUSED'/,
    'the server must not retain the retired Lifetime Card capability gate'
  );
  assert.match(
    STORE,
    /const checkoutType = plan\.oneTime \? 'vip_lifetime' : 'subscription'/,
    'the Lifetime Card path must remain one-time rather than recurring'
  );
  assert.match(
    CHECKOUT,
    /type === 'vip_lifetime'/,
    'the server must retain the one-time Lifetime Card checkout implementation'
  );
  assert.match(
    WEBHOOK,
    /metadata\?\.type === 'vip_lifetime'/,
    'the webhook must remain able to settle any already-created lifetime checkout'
  );
});

test('paying for a membership in diamonds is not offered anywhere on the store page', () => {
  // VIP is bought with money only (Dan, 2026-12-22). This test used to demand
  // the button, the request and the FAQ promise; it now demands their absence.
  assert.doesNotMatch(STORE, /\/api\/store\/purchase-vip-with-diamonds/);
  assert.doesNotMatch(STORE, /Pay With Diamonds Instead/);
  assert.doesNotMatch(STORE, /Lifetime VIP Is Bought With Diamonds/);
  assert.doesNotMatch(STORE, /Every VIP Term Also Accepts Diamonds/);
  assert.doesNotMatch(STORE, /2,000 Diamonds? Monthly|50,000 Lifetime/);
  assert.match(STORE, /VIP Is Bought With Money Only\. Diamonds Cannot Buy VIP\./);
});

test('no VIP plan is marked ready for Diamond checkout', () => {
  assert.doesNotMatch(DATA, /diamondCheckoutReady:\s*true/);
  assert.doesNotMatch(PUBLIC_CATALOG, /diamondCheckoutReady:\s*true/);
  const usd = DATA.match(/monthly:\s*\{[\s\S]*?price:\s*([\d.]+)/);
  assert.ok(usd, 'monthly price not found in the catalog');
  assert.equal(Number(usd[1]), 20, 'monthly VIP is $20');
});

test('an existing member is told so before being invited to pay again', () => {
  assert.match(STORE, /You Are Already A VIP Member/, 'no already-VIP state is rendered');
  // A member who never took the $1 signup is offered it instead (Dan,
  // 2026-12-17); every other member still gets the already-VIP banner.
  assert.match(
    STORE,
    /\{vipProduct && isVip && !\(vipTier !== 'lifetime' && vipIntro\.display\) && !vipProduct\.gift && vipNothingToBuy && \(/,
    'isVip and the server\'s known "nothing to buy" must gate that banner'
  );
  assert.match(
    STORE,
    /\{vipProduct && isVip && vipTier !== 'lifetime' && vipIntro\.display && !vipProduct\.gift && \(/,
    'a member the server confirmed for the $1 signup must be offered it'
  );
  // On the VIP page itself the wall says both (2026-12-23).
  assert.match(STORE, /offerOpen=\{vipIntro\.display\}/);
  const wall = readFileSync(new URL('../src/components/vip/VipWall.jsx', import.meta.url), 'utf8');
  assert.match(wall, /'Your VIP Is Active'/);
  assert.match(wall, /\{offerOpen && offerBlock\}/);
  assert.match(STORE, /VIP_SIGNUP_PROMO_COPY\.renewalDisclosure/, 'the $20 renewal and what it includes must be stated before paying');
  assert.match(STORE, /vipExpiresAt/, 'the expiry must be shown, not just the boolean');
});

test('no native confirm() on a path that spends diamonds', () => {
  const vipRegion = STORE.slice(0, STORE.indexOf("activeTab === 'club-shop'"));
  assert.ok(
    !/if \(confirm\(/.test(vipRegion),
    'window.confirm blocks the tab and is easy to miss in an installed PWA; use the in-page dialog'
  );
  assert.match(
    STORE,
    /role="dialog"[\s\S]{0,200}aria-modal="true"/,
    'the replacement dialog must exist'
  );
});

test('the obsolete image maps are gone and store actions use native buttons', () => {
  assert.doesNotMatch(
    STORE,
    /legacy-store-header|legacy-diamond-store|activateOnKey|new-diamond-store\.jpg|store-header-vip\.png/,
    'hidden image-map markup adds dead downloads and recreates fake-button accessibility debt'
  );
  assert.match(STORE, /<SmarterStoreShowcase[\s\S]*?onBuy=\{handleDirectCheckout\}/);
  assert.match(STORE, /<button[\s\S]*?onClick=\{handleVIPSubscribe\}/);
});

const VIP_STYLES = readFileSync(join(ROOT, 'src/components/store/VipMembershipPage.module.css'), 'utf8');
const VIP_NAV = await import('../src/lib/store/vipNavigation.mjs');
const VIP_ANALYTICS = await import('../src/lib/store/vipCheckoutAnalytics.mjs');

test('guest checkout preserves each selected plan through canonical sign-in', () => {
  for (const plan of ['vip-monthly', 'vip-yearly', 'vip-lifetime']) {
    const url = new URL(VIP_NAV.vipSignInHref(plan), 'https://smarter.poker');
    assert.equal(url.pathname, '/auth/login');
    assert.equal(url.searchParams.get('redirect'), `/hub/vip-membership?plan=${plan}`);
  }
  assert.equal(new URL(VIP_NAV.vipSignInHref('https://example.com'), 'https://smarter.poker').searchParams.get('redirect'), '/hub/vip-membership?plan=vip-monthly');
  const cardEntry = STORE.slice(STORE.indexOf('const startStripeCheckout = async'), STORE.indexOf('// Merchandise checkout lives'));
  assert.match(cardEntry, /router\.push\(\s*vipSignInHref\(\s*plan\.id,\s*vipProduct \? vipProductPath\(vipProduct\.plan, vipProduct\.gift\) : null,/);
});

test('VIP owns its surface and excludes unrelated marketplace navigation', () => {
  assert.match(STORE, /activeTab !== 'vip' && <SmarterStoreShowcase/);
  assert.match(STORE, /activeTab !== 'diamonds' && activeTab !== 'vip' && marketplaceCommerceFooter/);
  const vip = STORE.slice(STORE.indexOf("{activeTab === 'vip' && ("), STORE.indexOf('{/* MERCHANDISE TAB */}'));
  assert.doesNotMatch(vip, /TAB_ROUTES\.merch|View In Marketplace|Store Sections|subscribe-button/);
  assert.match(vip, /Your Lifetime Access Never Expires/);
  assert.doesNotMatch(vip, /#FFD700|#FFF1A6|255,215,0/);
  // #SMARTERDESIGN ink-navy canvas (Dan, 2026-11-27: no flat pages).
  assert.match(VIP_STYLES, /\.page \{[\s\S]*?background:[\s\S]*?#040d18;/);
  assert.match(VIP_STYLES, /@media \(max-width: 640px\)[\s\S]*?\.plans \{ grid-template-columns: 1fr;/);
  // #SMARTERDESIGN: actions are chrome-row controls and the primary is
  // chrome-active over cobalt; the retired painted plates do not return.
  assert.match(VIP_STYLES, /\.primaryAction \{[^}]*chrome-active\.webp[^}]*#1981ec/);
  assert.match(VIP_STYLES, /\.action, \.heroAction[^{]*\{[^}]*chrome-row\.webp/);
  assert.doesNotMatch(VIP_STYLES, /vip-button-primary\.png|shark-panel|marketplace-console-v1|clip-path/);
});

// Exercise the page's real event handler with isolated provider boundaries.
// The API/Stripe lifecycle has separate executable marketplace tests; these
// checks protect the UI-to-request-to-navigation connection reshaped here.
function checkoutHarness({ signedIn = true, responseOkay = true, responseSequence = null, replaceRequestId = null, vipProduct = null, entry = null } = {}) {
  const requests = [], destinations = [], messages = [], events = [];
  let lookupCalls = 0;
  let currentRequestId = 'fixed-protected-request';
  const accountId = 'vip-checkout-fixture';
  const processingRef = { current: false };
  let callIndex = 0;
  const dependencies = {
    processingRef,
    vipIntro: { eligible: false },
    VIP_MONTHLY_VERSION: 'monthly-usd-1-20-v1',
    VIP_CHECKOUT_AUTO_RETRY_DELAY_MS: 1,
    shouldAutoRetryVipCheckout,
    waitForCheckoutRetry,
    findVipCheckout: () => { lookupCalls += 1; },
    getAuthUser: () => signedIn ? { id: accountId } : null,
    committedStoreAccountId: accountId,
    activeStoreAccountRef: { current: accountId },
    showStoreToast: (...args) => messages.push(args),
    router: { query: { next: '/hub/club-arena/clubs/demo/lobby' }, push: (href) => destinations.push(href) },
    rememberVipOrigin: (owner, session, next, user) => events.push(['origin', owner, session, next, user.id]),
    readVipNavigationEntry: VIP_NAV.readVipNavigationEntry,
    vipSignInHref: VIP_NAV.vipSignInHref,
    createCodedCheckoutError,
    extractStoreCheckoutError,
    resolveCheckoutFailureReason,
    setVipEmailVerifyRequired: () => {},
    vipProduct,
    vipProductPath: plan => `/hub/vip-membership/${plan}`,
    lifetimeCheckoutOfferConfirmation: () => ({ kind: 'lifetime-review' }),
    subscriptionCheckoutOfferConfirmation: () => ({ kind: 'subscription-review' }),
    vipCardAttemptRef: { current: 0 },
    vipCardAbortRef: { current: null },
    setStoreProcessing: (value) => { processingRef.current = value; },
    getVerifiedCheckoutAuthorization: async () => ({ accessToken: 'isolated-test-token' }),
    getOrCreateCommerceRequestId: () => currentRequestId,
    captureStoreEvent: (name, properties) => events.push([name, properties]),
    // The Sign Up For VIP surface this tab came from (2026-12-17).
    storedVipSignupEntry: () => entry,
    vipCheckoutAnalytics: VIP_ANALYTICS.vipCheckoutAnalytics,
    boundedCommerceFetch: async (url, init) => {
      requests.push({ url, ...init, body: JSON.parse(init.body) });
      if (Array.isArray(responseSequence)) {
        const next = responseSequence[Math.min(callIndex++, responseSequence.length - 1)];
        return { ok: next.ok, status: next.status, json: async () => next.body };
      }
      return { ok: responseOkay, status: responseOkay ? 200 : 503,
        json: async () => responseOkay
          ? { success: true }
          : { success: false, error: { message: 'Checkout Is Temporarily Unavailable.' } } };
    },
    normalizeVerifiedCheckoutSession: () => ({ sessionId: 'cs_test_session', url: 'https://checkout.stripe.com/c/pay/isolated-fixture' }),
    leaveForCheckout: (href) => { destinations.push(href); return true; },
    checkoutRequestReplacementRequired: (err) => err?.code === 'CHECKOUT_EXPIRED',
    replaceCommerceRequestId: replaceRequestId
      ? (opts) => {
          currentRequestId = replaceRequestId(opts);
          return currentRequestId;
        }
      : () => { throw new Error('Must Preserve Protected Request'); },
    console: { warn: () => {} },
  };
  const source = STORE.slice(STORE.indexOf('const startStripeCheckout = async'), STORE.indexOf('// Merchandise checkout lives'));
  const handler = new Function(...Object.keys(dependencies), `${source}; return startStripeCheckout;`)(...Object.values(dependencies));
  return { handler, requests, destinations, messages, processingRef, events, getLookupCalls: () => lookupCalls };
}

test('the Sign Up For VIP surface a checkout came from rides on its started event (2026-12-17)', async () => {
  const h = checkoutHarness({ entry: 'wh_menu' });
  await h.handler({ id: 'vip-monthly', oneTime: false });
  const started = h.events.find(([name]) => name === 'checkout_started');
  assert.ok(started, 'checkout_started fired');
  assert.equal(started[1].entry, 'wh_menu');
  const plain = checkoutHarness();
  await plain.handler({ id: 'vip-monthly', oneTime: false });
  assert.equal(plain.events.find(([name]) => name === 'checkout_started')[1].entry, 'none');
});

test('each selected card plan reaches checkout with the correct server-owned plan and payment type', async () => {
  for (const [id, oneTime] of [['vip-monthly', false], ['vip-yearly', false], ['vip-lifetime', true]]) {
    const h = checkoutHarness();
    const plan = { id, oneTime, interval: id === 'vip-monthly' ? 'month' : 'year' };
    await Promise.all([h.handler(plan), h.handler(plan)]);
    assert.equal(h.requests.length, 1, 'double-tap must create only one request');
    assert.equal(h.requests[0].url, '/api/store/create-checkout-session');
    assert.equal(h.requests[0].headers['X-Checkout-Request-ID'], 'fixed-protected-request');
    assert.equal(h.requests[0].headers['X-VIP-Terms'], id === 'vip-monthly' ? 'monthly-usd-1-20-v1' : undefined);
    assert.deepEqual(h.requests[0].body.items, [{ plan: id }]);
    assert.equal(h.requests[0].body.type, oneTime ? 'vip_lifetime' : 'subscription');
    assert.equal(h.destinations.length, 1);
    assert.deepEqual(h.events.filter(([name]) => name === 'origin'), id === 'vip-monthly'
      ? [['origin', 'vip-checkout-fixture', 'cs_test_session', '/hub/club-arena/clubs/demo/lobby', 'vip-checkout-fixture']] : []);
    assert.match(h.destinations[0], /^https:\/\/checkout\.stripe\.com\//);
    assert.equal(h.processingRef.current, false);
  }
});

test('guest and failed checkouts never navigate to a payment session', async () => {
  const guest = checkoutHarness({ signedIn: false });
  await guest.handler({ id: 'vip-yearly' });
  assert.equal(guest.requests.length, 0);
  assert.deepEqual(guest.destinations, [
    VIP_NAV.vipSignInHref('vip-yearly', null, { next: '/hub/club-arena/clubs/demo/lobby' }),
  ]);
  const failed = checkoutHarness({ responseOkay: false });
  await failed.handler({ id: 'vip-monthly' });
  assert.deepEqual(failed.destinations, []);
  assert.deepEqual(failed.messages, [['error', 'Checkout Is Temporarily Unavailable.']]);
  assert.equal(failed.processingRef.current, false);
});

test('transient retryable 503 auto-retries once with the same checkout request id and succeeds', async () => {
  const recovered = checkoutHarness({
    responseSequence: [
      { ok: false, status: 503, body: { success: false, retryable: true, error: { code: 'CHECKOUT_PROTECTION_UNAVAILABLE', message: 'Temporary.' } } },
      { ok: true, status: 200, body: { success: true } },
    ],
  });
  await recovered.handler({ id: 'vip-monthly', oneTime: false, interval: 'month' });
  assert.equal(recovered.requests.length, 2, 'must retry exactly once on transient 503 retryable');
  assert.equal(recovered.requests[0].headers['X-Checkout-Request-ID'], 'fixed-protected-request');
  assert.equal(recovered.requests[1].headers['X-Checkout-Request-ID'], 'fixed-protected-request');
  assert.equal(recovered.destinations.length, 1);
  assert.equal(recovered.messages.length, 0);
});

test('409 CHECKOUT_EXPIRED rotates request id and retries once seamlessly without an error toast', async () => {
  const rotated = checkoutHarness({
    replaceRequestId: ({ expectedRequestId }) => {
      assert.equal(expectedRequestId, 'fixed-protected-request');
      return 'rotated-fresh-request';
    },
    responseSequence: [
      { ok: false, status: 409, body: { success: false, error: { code: 'CHECKOUT_EXPIRED', message: 'Expired.' } } },
      { ok: true, status: 200, body: { success: true } },
    ],
  });
  await rotated.handler({ id: 'vip-monthly', oneTime: false, interval: 'month' });
  assert.equal(rotated.requests.length, 2, 'must retry once with rotated request id');
  assert.equal(rotated.requests[0].headers['X-Checkout-Request-ID'], 'fixed-protected-request');
  assert.equal(rotated.requests[1].headers['X-Checkout-Request-ID'], 'rotated-fresh-request');
  assert.equal(rotated.destinations.length, 1);
  assert.equal(rotated.messages.length, 0);
});

test('409 SUBSCRIPTION_CHECKOUT_EXISTS triggers findVipCheckout after releasing processingRef so Resume Checkout loads', async () => {
  const conflict = checkoutHarness({
    responseSequence: [
      { ok: false, status: 409, body: { success: false, error: { code: 'SUBSCRIPTION_CHECKOUT_EXISTS', message: 'A VIP subscription checkout is already open for this account.' } } },
    ],
  });
  await conflict.handler({ id: 'vip-monthly', oneTime: false, interval: 'month' });
  assert.equal(conflict.processingRef.current, false);
  assert.equal(conflict.getLookupCalls(), 1, 'must invoke findVipCheckout to surface Resume Checkout');
});


test('individual membership guest checkout returns to its exact canonical term', async () => {
  for (const plan of ['monthly', 'yearly', 'lifetime']) {
    const h = checkoutHarness({ signedIn: false, vipProduct: { plan, gift: false } });
    await h.handler({ id: `vip-${plan}`, oneTime: plan === 'lifetime' });
    assert.equal(h.requests.length, 0);
    assert.deepEqual(h.destinations, [
      VIP_NAV.vipSignInHref(`vip-${plan}`, `/hub/vip-membership/${plan}`, {
        next: '/hub/club-arena/clubs/demo/lobby',
      }),
    ]);
  }
});

test('store profile refreshes cannot apply an old account or superseded VIP snapshot', async () => {
  // Run the page's initial, Realtime and cross-tab callbacks with deferred owner reads.
  const source = STORE.slice(
    STORE.indexOf('  // Bind every private profile field'),
    STORE.indexOf('  const refreshDiamondPackageCatalog')
  );
  const reads = [];
  const writes = {};
  const cleanups = [];
  const activeStoreAccountRef = { current: 'A' };
  const account = { id: 'A' };
  let storedAccount = account;
  let onChange, onSync;
  const channel = {
    on(_event, scope, callback) {
      assert.equal(scope.filter, 'id=eq.A');
      onChange = callback;
      return this;
    },
    subscribe() { return this; },
  };
  const dependencies = {
    user: account, contextUser: account, getAuthUser: () => storedAccount, authInitializing: false,
    committedStoreAccountId: account.id, activeStoreAccountRef, storeProfileReadRef: { current: 0 },
    useCallback: (callback) => callback,
    useEffect: (setup) => cleanups.push(setup()),
    supabase: { channel: () => channel, removeChannel() {} },
    listenBroadcast(_name, callback) { onSync = callback; return () => {}; },
    readOwnProfile(_client, _fields, { expectId }) {
      assert.equal(expectId, account.id);
      return new Promise((resolve) => reads.push((data) => resolve({ data })));
    },
    setUser() {}, setAuthResolved() {},
    setIsVip: (value) => { writes.vip = value; },
    setVipTier: (value) => { writes.tier = value; },
    setVipExpiresAt: (value) => { writes.expires = value; },
    setDiamondBalance: (value) => { writes.balance = value; },
    setDiamondMultiplier: (value) => { writes.multiplier = value; },
  };
  new Function(...Object.keys(dependencies), source)(...Object.values(dependencies));
  const old = { is_vip: true, vip_tier: 'lifetime', diamonds: 700, diamond_multiplier: 2 };
  const change = () => onChange({ new: { id: 'A', is_vip: true, vip_tier: 'lifetime' } });
  const pending = change();
  // The layout effect commits B before passive cleanup removes A's channel.
  activeStoreAccountRef.current = 'B';
  reads[1](old);
  await pending;
  assert.deepEqual(writes, {}, 'A must not hide the signup or leak its balance to B');

  activeStoreAccountRef.current = 'A';
  const sync = onSync();
  const latest = change();
  reads[3]({ is_vip: false, vip_tier: null, diamonds: 40, diamond_multiplier: 1 });
  await latest;
  reads[2](old);
  reads[0](old);
  await sync;
  const expected = { vip: false, tier: null, expires: null, balance: 40, multiplier: 1 };
  assert.deepEqual(writes, expected, 'only the latest owner snapshot can apply');

  const logout = onSync();
  storedAccount = null;
  reads[4](old);
  await logout;
  assert.deepEqual(writes, expected, 'sign-out during a refresh invalidates the result');

  // The authenticated context and owner RPC may precede persisted storage on cold load.
  const cold = onSync();
  reads[5]({ is_vip: false, diamonds: 41, diamond_multiplier: 1 });
  await cold;
  expected.balance = 41;
  assert.deepEqual(writes, expected);

  storedAccount = account;
  const late = change();
  cleanups.forEach((cleanup) => cleanup());
  reads[6](old);
  await late;
  assert.deepEqual(writes, expected, 'removed subscriptions must ignore in-flight reads');
});

test('VIP arrival requires both posted rewards and a matching complete checkout', async () => {
  const { arrivalSession, vipLanding } = await import('../src/lib/store/vipArrival.mjs');
  const vipSignup = { action: 'none', vipThrough: '2027-01-28', chips: 25, diamonds: 500 };
  const receipt = { accountId: 'player', sessionId: 'checkout', vipSignup };
  const state = { status: 'complete', sessionId: 'checkout', receipt };
  assert.equal(arrivalSession(state, 'player'), 'checkout');
  assert.equal(arrivalSession(state, 'other'), null);
  assert.equal(arrivalSession({ ...state, sessionId: 'stale' }, 'player'), null);
  assert.equal(arrivalSession({ ...state, status: 'pending' }, 'player'), null);
  for (const partial of [{ chips: 0 }, { diamonds: 0 }, { vipThrough: null }, { action: 'support' }]) {
    assert.equal(arrivalSession({ ...state, receipt: { ...receipt, vipSignup: { ...vipSignup, ...partial } } }, 'player'), null);
  }
  const path = '/hub/club-arena/clubs/demo/lobby';
  const source = { account: 'player', path };
  assert.deepEqual(vipLanding(source, 'player'), { destination: path, tour: false });
  assert.deepEqual(vipLanding({ ...source, welcome: true }, 'player'), { destination: '/hub', tour: true });
  assert.deepEqual(vipLanding(source, 'other'), { destination: '/hub', tour: false });
  for (const blocked of ['//elsewhere', '/hub/verify-phone', '/hub/vip-membership/monthly', '/hub/diamond-store?success=true']) {
    assert.equal(vipLanding({ ...source, path: blocked }, 'player').destination, '/hub');
  }
});

test('VIP origin is scoped to a login and delayed email confirmation can start the first tour', async () => {
  const { vipPriorKey } = await import('../src/lib/store/phoneWelcomeOfferTerms.mjs');
  const { firstVipSession } = await import('../src/lib/store/vipArrival.mjs');
  const user = { id: 'player', created_at: '2026-12-28T01:00Z', last_sign_in_at: '2026-12-28T01:20Z', email_confirmed_at: '2026-12-28T01:20Z' };
  const later = { ...user, last_sign_in_at: '2026-12-29T01:00Z' };
  assert.equal(firstVipSession(user, 'player'), true);
  assert.equal(firstVipSession(user, 'other'), false);
  assert.equal(firstVipSession(later, 'player'), false);
  assert.notEqual(vipPriorKey(user), vipPriorKey(later));
  assert.notEqual(vipPriorKey(user), vipPriorKey({ ...user, id: 'other' }));
  assert.equal(vipPriorKey(null), null);
});
