import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  VIP_INTRO_AMOUNT_OFF_CENTS,
  VIP_INTRO_OFFER,
  vipIntroCouponMismatch,
  vipIntroCouponParams,
  vipIntroOfferAppliesToPlan,
  vipIntroOfferPublicTerms,
} from '../src/lib/store/vipIntroOffer.mjs';
import { readVipIntroEligibility } from '../src/lib/store/vipIntroEligibility.js';
import { subscriptionCheckoutOfferConfirmation } from '../src/lib/store/verifiedCheckoutUrl.mjs';

const ROOT = new URL('../', import.meta.url);
const read = (path) => readFile(new URL(path, ROOT), 'utf8');

/* Dan, 2026-11-26: "the first month should be $1 and then $20 a month after
   that, they can cancel anytime, but all first month subscriptions are just a
   dollar." These pin the amounts and the places that must agree on them. */

test('the first VIP month is one dollar and every renewal is twenty', () => {
  assert.equal(VIP_INTRO_OFFER.plan, 'monthly');
  assert.equal(VIP_INTRO_OFFER.firstPeriodCents, 100);
  assert.equal(VIP_INTRO_OFFER.regularCents, 2000);
  assert.equal(VIP_INTRO_AMOUNT_OFF_CENTS, 1900);
  assert.deepEqual(vipIntroOfferPublicTerms(), {
    plan: 'monthly',
    firstPeriodCents: 100,
    firstPeriodUsd: 1,
    regularCents: 2000,
    regularUsd: 20,
    paymentMethod: 'card',
  });
});

test('the offer applies to the monthly plan at its regular price and nothing else', () => {
  assert.equal(vipIntroOfferAppliesToPlan({ key: 'monthly', interval: 'month', unitAmount: 2000 }), true);
  assert.equal(vipIntroOfferAppliesToPlan({ key: 'yearly', interval: 'year', unitAmount: 20000 }), false);
  assert.equal(vipIntroOfferAppliesToPlan({ key: 'monthly', interval: 'month', unitAmount: 1999 }), false);
  assert.equal(vipIntroOfferAppliesToPlan(null), false);
});

test('only the exact one-time nineteen dollar coupon may be attached', () => {
  const good = { ...vipIntroCouponParams(), valid: true, percent_off: null, max_redemptions: null, redeem_by: null };
  assert.equal(vipIntroCouponMismatch(good), null);
  assert.equal(vipIntroCouponMismatch(null), 'missing_coupon');
  assert.equal(vipIntroCouponMismatch({ ...good, id: 'other' }), 'wrong_coupon');
  assert.equal(vipIntroCouponMismatch({ ...good, valid: false }), 'invalid_coupon');
  assert.equal(vipIntroCouponMismatch({ ...good, duration: 'forever' }), 'wrong_duration');
  assert.equal(vipIntroCouponMismatch({ ...good, duration: 'repeating' }), 'wrong_duration');
  assert.equal(vipIntroCouponMismatch({ ...good, amount_off: 2000 }), 'wrong_amount');
  assert.equal(vipIntroCouponMismatch({ ...good, amount_off: null, percent_off: 95 }), 'percent_coupon');
  assert.equal(vipIntroCouponMismatch({ ...good, currency: 'eur' }), 'wrong_currency');
  assert.equal(vipIntroCouponMismatch({ ...good, max_redemptions: 5 }), 'limited_coupon');
});

test('the reviewed terms name one dollar due today only when the caller asks for the offer', () => {
  const regular = subscriptionCheckoutOfferConfirmation('account-a', {
    id: 'vip-monthly',
    interval: 'month',
    price: 20,
  });
  assert.equal(regular.totalCents, 2000);
  assert.equal(Object.prototype.hasOwnProperty.call(regular, 'introCents'), false);

  const intro = subscriptionCheckoutOfferConfirmation('account-a', {
    id: 'vip-monthly',
    interval: 'month',
    price: 20,
    introCents: 100,
  });
  assert.deepEqual({ ...intro }, {
    version: 1,
    accountId: 'account-a',
    type: 'subscription',
    currency: 'usd',
    plan: 'monthly',
    interval: 'month',
    quantity: 1,
    unitCents: 2000,
    totalCents: 100,
    introCents: 100,
  });

  // No other plan, amount or regular price can carry the offer.
  assert.equal(
    subscriptionCheckoutOfferConfirmation('account-a', { id: 'vip-yearly', interval: 'year', price: 200, introCents: 100 }),
    null
  );
  assert.equal(
    subscriptionCheckoutOfferConfirmation('account-a', { id: 'vip-monthly', interval: 'month', price: 20, introCents: 1 }),
    null
  );
  assert.equal(
    subscriptionCheckoutOfferConfirmation('account-a', { id: 'vip-monthly', interval: 'month', price: 19, introCents: 100 }),
    null
  );
});

function fakeSupabase(result) {
  const calls = [];
  const builder = {
    from(table) { calls.push(['from', table]); return builder; },
    select(columns) { calls.push(['select', columns]); return builder; },
    eq(column, value) { calls.push(['eq', column, value]); return builder; },
    not(column, op, value) { calls.push(['not', column, op, value]); return builder; },
    limit(count) { calls.push(['limit', count]); return Promise.resolve(result); },
  };
  return { builder, calls };
}

test('an account is eligible only when it has never held a Card subscription', async () => {
  const none = fakeSupabase({ data: [], error: null });
  assert.equal(await readVipIntroEligibility(none.builder, 'user-1'), true);
  assert.deepEqual(none.calls, [
    ['from', 'vip_subscriptions'],
    ['select', 'stripe_subscription_id, status'],
    ['eq', 'user_id', 'user-1'],
    ['not', 'stripe_subscription_id', 'is', null],
    ['not', 'stripe_subscription_id', 'like', 'diamond_%'],
    ['limit', 20],
  ]);

  const neverPaidOnly = fakeSupabase({
    data: [
      { stripe_subscription_id: 'sub_declined_1', status: 'incomplete' },
      { stripe_subscription_id: 'sub_expired_2', status: 'incomplete_expired' },
    ],
    error: null,
  });
  assert.equal(await readVipIntroEligibility(neverPaidOnly.builder, 'user-1'), true);

  const prior = fakeSupabase({ data: [{ stripe_subscription_id: 'sub_old' }], error: null });
  assert.equal(await readVipIntroEligibility(prior.builder, 'user-1'), false);

  // Unknown is its own answer: never eligible, never ineligible.
  const failed = fakeSupabase({ data: null, error: { message: 'timeout' } });
  assert.equal(await readVipIntroEligibility(failed.builder, 'user-1'), null);
  assert.equal(await readVipIntroEligibility(null, 'user-1'), null);
  assert.equal(await readVipIntroEligibility(none.builder, ''), null);
});

test('Checkout decides the offer on the server and charges it with a one-time coupon', async () => {
  const route = await read('pages/api/store/create-checkout-session.js');
  // Eligibility is read before the offer is built, and unknown stops the sale.
  const eligibility = route.indexOf('await resolveVipIntroOffer(getSupabase(), user)');
  const offer = route.indexOf('let checkoutOffer = buildCheckoutOffer(type, preparedCheckout, user.id);');
  assert.ok(eligibility > 0 && offer > eligibility);
  assert.match(route, /if \(introDecision\.eligible === null\) \{[\s\S]{0,120}return res\.status\(503\)/);
  // The amount never comes from the request: only the server constant sets it.
  assert.match(route, /firstPeriodCents: VIP_INTRO_OFFER\.firstPeriodCents,\s*couponId: introCoupon\.id,/);
  assert.match(route, /sessionConfig\.discounts = \[\{ coupon: preparedCheckout\.intro\.couponId \}\];/);
  // The recurring price is the regular one; the offer is not a cheaper Price.
  assert.match(route, /unitAmount: 2000, \/\/ \$20/);
  assert.doesNotMatch(route, /trial_period_days|trial_end/);
  // A member shown $1 who is not eligible is told so, never charged $20 silently.
  assert.match(route, /code: 'VIP_INTRO_OFFER_USED'/);
  // A page that still confirms $20 for an eligible account is refused, not charged $20.
  assert.match(route, /code: 'VIP_INTRO_OFFER_AVAILABLE'/);
  // The intent hash and the confirmed offer both carry the amount due today.
  assert.match(route, /\? \{ introCents: preparedCheckout\.intro\.firstPeriodCents \}/);
  assert.match(route, /offer\.totalCents = preparedCheckout\.intro\.firstPeriodCents;/);
  assert.match(route, /offer\.totalCents === offer\.introCents/);
});

test('no monthly subscription earns the calendar stipend, so the one dollar month cannot', async () => {
  // Executed over 205 subscriptions in worldhub-slow-crons-stay-bounded.law.test.mjs.
  const cron = await read('pages/api/cron/vip-stipend.js');
  assert.match(cron, /if \(row\.tier === 'monthly'\) \{\s*stats\.monthlyPaidByInvoice \+= 1;\s*continue;/);
  assert.match(cron, /if \(row\.tier === 'yearly'\) eligibleUserIds\.add\(row\.user_id\);/);
});

test('every surface that sells monthly VIP states the first month price', async () => {
  const [store, cards, gate, memory, compare, status, catalog, kit] = await Promise.all([
    read('pages/hub/diamond-store.js'),
    read('src/components/store/StoreCards.js'),
    read('src/components/gates/OutOfDiamondsModal.jsx'),
    read('src/components/memory-games/PreflopVipUpsell.jsx'),
    read('pages/hub/vip-membership/compare.js'),
    read('pages/api/store/vip-membership-status.js'),
    read('pages/api/club-arena/store-catalog.js'),
    read('src/components/vip/VipKit.jsx'),
  ]);
  assert.match(store, /Subscribe With Card: \$1 First Month, Then \$/);
  assert.match(store, /introCents: VIP_INTRO_OFFER\.firstPeriodCents/);
  assert.match(store, /introOffer=\{vipIntro\.display\}/);
  assert.match(cards, /\{intro \? '\$1' : regularPrice\}/);
  // The popup prints the account-aware readout and one-tap action from the VIP kit.
  assert.match(gate, /<VipIntroPrice accountId=\{userId\} enabled=\{sellVip\} \/>/);
  assert.match(gate, /<VipMonthlyCta accountId=\{userId\} enabled=\{sellVip\} \/>/);
  assert.match(kit, /amount: '\$1', unit: 'First Month', note: 'Then \$20\/Month\. Cancel Anytime After The First 10 Days Of Activation\.'/);
  assert.match(memory, /Go VIP - \$1 First Month/);
  assert.match(memory, /vipIntro.display\s*\? 'intro'/);
  assert.match(memory, /introCents: VIP_INTRO_OFFER\.firstPeriodCents/);
  assert.match(compare, /plan\.interval === 'month' && cardReady \? \(\s*<VipIntroPrice \/>/);
  assert.match(status, /introOffer: \{\s*\.\.\.vipIntroOfferPublicTerms\(\),\s*eligible: introDecision\.eligible,/);
  assert.match(catalog, /vipIntroOffer: vipIntroOfferCatalogTerms\(\),/);
});

test('a visitor is shown $1 only while the public catalog publishes the offer', async () => {
  const { parseVipIntroCatalogOffer, vipIntroPromptState } = await import('../src/lib/store/vipIntroPrompt.mjs');
  assert.equal(parseVipIntroCatalogOffer(true, { success: true, vipIntroOffer: { plan: 'monthly' } }), true);
  assert.equal(parseVipIntroCatalogOffer(true, { success: true, vipIntroOffer: null }), false);
  assert.equal(parseVipIntroCatalogOffer(false, null), null);
  assert.equal(parseVipIntroCatalogOffer(true, { success: true }), null);
  assert.equal(vipIntroPromptState({ accountId: null, publicOffer: true }), 'intro');
  assert.equal(vipIntroPromptState({ accountId: null, publicOffer: false }), 'regular');
  assert.equal(vipIntroPromptState({ accountId: null, publicOffer: null }), 'regular');
  assert.equal(vipIntroPromptState({ accountId: null, publicOffer: true, sessionKnown: false }), 'regular');
  assert.equal(vipIntroPromptState({ accountId: 'a', eligible: false, reason: 'offer_off' }), 'regular');
  assert.equal(vipIntroPromptState({ accountId: 'a', eligible: false, reason: 'verify_contact' }), 'verify');
  assert.equal(vipIntroPromptState({ accountId: 'a', eligible: true }), 'intro');
});

test('every VIP Card entry point returns to the receipt verifier, even with an outdated custom success URL', async () => {
  const route = await read('pages/api/store/create-checkout-session.js');
  const start = route.indexOf('function resolveCheckoutRedirect(');
  const stop = route.indexOf('class CheckoutInputError', start);
  const block = route.slice(route.indexOf('const returnRoute ='), route.indexOf('let sessionConfig ='));
  assert.ok(start > 0 && stop > start && block.includes('safeSuccessUrl'));
  const redirect = new Function('type', 'baseUrl', 'successUrl', 'cancelUrl',
    route.slice(start, stop) + block + 'return safeSuccessUrl;');
  const origin = 'https://store.example';
  const stale = origin + '/hub/preflop-charts?vip_success=true';
  for (const url of [undefined, stale, origin + '/hub/vip-membership?success=true&session_id=other']) {
    assert.equal(redirect('subscription', origin, url), origin + '/hub/vip-membership?success=true&session_id={CHECKOUT_SESSION_ID}');
  }
  const club = origin + '/hub/club-shop?clubId=123&success=true&session_id={CHECKOUT_SESSION_ID}';
  assert.equal(redirect('diamonds', origin, club), club);
  assert.doesNotMatch(await read('src/components/memory-games/PreflopVipUpsell.jsx'), /vip_success=true/);
});
