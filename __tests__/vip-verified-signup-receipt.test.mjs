import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { vipSignupReceipt, paidVipIntro } from '../src/lib/store/vipSignupReceipt.mjs';
import { hasUsedIntroCard, vipAcquisitionMetadata } from '../src/lib/store/vipCheckoutPreflight.mjs';
import { normalizeVerifiedCheckoutStatus } from '../src/lib/store/verifiedCheckoutUrl.mjs';
import { findMissingVipPromoAwards, summarizeFailedVipPromoAwards } from '../src/lib/store/vipPromoReconciliation.mjs';

const accountId = '11111111-1111-4111-8111-111111111111';
const sessionId = 'cs_live_FakeSession1';
const session = { id: sessionId, amount_total: 100, currency: 'usd', payment_status: 'paid',
  status: 'complete', customer: 'cus_A', subscription: 'sub_A', invoice: 'in_A', mode: 'subscription',
  metadata: { type: 'subscription', user_id: accountId, vip_intro_offer: 'first_month_1usd' } };
const membership = { user_id: accountId, stripe_subscription_id: 'sub_A', stripe_customer_id: 'cus_A',
  tier: 'monthly', status: 'active', price_usd: '20.00', cancel_at_period_end: false,
  current_period_start: '2028-01-31T12:00:00.000Z', current_period_end: '2028-02-29T12:00:00.000Z' };
const profile = { id: accountId, is_vip: true, vip_expires_at: '2028-03-10T00:00:00.000Z' };
const award = { user_id: accountId, stripe_subscription_id: 'sub_A', stripe_invoice_id: 'in_A',
  amount_paid_cents: 100, reversed_at: null, diamonds_status: 'granted', diamonds: 500,
  chips_status: 'granted', chips_detail: { success: true, amount: 25, club: 'Club 1' } };
const project = (a = award, m = membership, p = profile) =>
  vipSignupReceipt(session, m, p, a, Date.parse('2028-02-01T12:00:00Z'));
const normalize = (vipSignup, extra = {}) => normalizeVerifiedCheckoutStatus({ success: true,
  data: { accountId, sessionId, requestId: 'request-0000001', type: 'subscription',
    status: 'complete', paymentStatus: 'paid', sessionStatus: 'complete', amountTotal: 100, currency: 'usd',
    label: '$1 VIP Signup', orderSource: 'vip', orderId: 'vip-A', walletBalance: 0, cartItems: [],
    diamonds: null, purchaseKind: null, itemId: null, redemptionStatus: null, redemptionError: null,
    vipSignup, ...extra } }, { accountId, sessionId });

test('receipt binds a paid USD signup to one owner, charge period and both exact benefits', () => {
  assert.equal(paidVipIntro(session), true);
  for (const patch of [{ payment_status: 'unpaid' }, { amount_total: 2000 }, { currency: 'cad' },
    { status: 'open' }, { metadata: {} }]) assert.equal(paidVipIntro({ ...session,...patch }), false);
  const full = project();
  assert.deepEqual(full, { action: 'none', vipThrough: profile.vip_expires_at, renewsAt: membership.current_period_end,
    diamonds: 500, chips: 25, club: 'Club 1' });
  assert.deepEqual(normalize({ ...full, private: 'discard' }).vipSignup, full);
  assert.equal(project(award, { ...membership, cancel_at_period_end: true }).renewsAt, null);
  for (const patch of [{ chips: 0 }, { chips: 26 }, { diamonds: 0 }, { action: 'verify' },
    { vipThrough: 'yesterday' }, { renewsAt: '2035-01-01T12:00:00.000Z' }])
    assert.equal(normalize({ ...full, ...patch }), null);
  for (const patch of [{ amountTotal: 2000 }, { type: 'diamonds' }, { accountId: 'other' }, { status: 'refunded' }])
    assert.equal(normalize(full, patch), null);
});

test('a signed balance after prior reversals does not invalidate a delivered VIP signup', () => {
  assert.equal(normalize(project(), { walletBalance: -25 })?.walletBalance, -25);
  assert.equal(normalize(project(), { walletBalance: -2147483649 }), null);
  assert.equal(normalize(project(), { walletBalance: -1.5 }), null);
  assert.equal(normalize(undefined, { walletBalance: -25 }), null);
});

test('existing VIP, unrelated receipts and reversals never imply full payment fulfillment', () => {
  assert.equal(project(null).action, 'verify');
  assert.equal(normalize(project(null)), null);
  for (const patch of [{ user_id: 'other' }, { stripe_subscription_id: 'sub_B' }, { stripe_invoice_id: 'in_B' },
    { amount_paid_cents: 99 }, { reversed_at: '2028-02-01' }]) {
    const result = project({ ...award, ...patch });
    assert.equal(result.chips + result.diamonds, 0);
    assert.equal(result.action, 'support');
  }
  for (const patch of [{ status: 'canceled' }, { stripe_customer_id: 'cus_B' }, { user_id: 'other' },
    { current_period_end: '2028-01-30T12:00:00Z' }]) assert.equal(project(award, { ...membership, ...patch }).vipThrough, null);
  assert.equal(project(award, membership, { ...profile, vip_expires_at: membership.current_period_start }).vipThrough, null);
  for (const [chips_status,action] of [['phone_not_verified','phone'],['waiting_for_club_join','club'],['review_denied','support']]) {
    const pending = project({ ...award, chips_status });
    assert.equal(pending.action, action);
    assert.equal(pending.chips, 0);
    assert.equal(normalize(pending, { status: 'pending' }).vipSignup.diamonds, 500);
  }
});

test('used card preflight consults only this customer, excludes own claims and never grants admission', async () => {
  const stripe = { paymentMethods: { list: async params => {
    assert.equal(params.customer, 'cus_A');
    return { data: [{ customer: 'cus_A', card: { fingerprint: 'owned' } },
      { customer: 'cus_B', card: { fingerprint: 'ignore' } }] };
  } } };
  const db = { from(name) { assert.equal(name, 'vip_intro_card_fingerprints'); return this; },
    select() { return this; }, in(key,list) { assert.deepEqual(list, ['owned']); return this; },
    neq(key,uid) { assert.equal(key,'first_user_id'); assert.equal(uid,accountId); return this; },
    limit() { return { data: [{}] }; } };
  assert.equal(await hasUsedIntroCard(stripe, db, 'cus_A', accountId), true);
  assert.equal(await hasUsedIntroCard(stripe, db, null, accountId), false);
  const oversized = { paymentMethods: { list: async ({ limit }) => {
    assert.equal(limit, 20);
    return { data: Array.from({ length: 25 }, (_, i) => ({ customer: 'cus_A', card: { fingerprint: 'key'+i } })) };
  } } };
  await hasUsedIntroCard(oversized, { ...db, in(key, ids) {
    assert.equal(ids.length, 20); assert.equal(ids.at(-1), 'key19'); return this;
  } }, 'cus_A',accountId);
  await assert.rejects(hasUsedIntroCard(stripe, { ...db, limit: () => ({ error: Error('offline') }) }, 'cus_A', accountId));
  assert.deepEqual(vipAcquisitionMetadata({ user_metadata: { acquisition_utm_source: 'reddit' } }), { vip_acquisition_source: 'reddit' });
  assert.deepEqual(vipAcquisitionMetadata({ user_metadata: { acquisition_utm_source: 'private@example.org' } }), {});
});

test('report does not chase reversed purchases or count empty or short awards as successful', () => {
  assert.equal(findMissingVipPromoAwards({ paidIntroInvoices: [{ id: 'in_A',paid: true,charge: { refunded: true } }] }).ok,true);
  assert.equal(summarizeFailedVipPromoAwards({ signupAwards: [award,{...award, diamonds: 499},{...award, chips_status:null}],
    renewalAwards:[{ status: 'awarded', chips:20, diamonds:0 }] }).failedTotal,3);
});

test('recovery requires authenticated explicit intent, normal return reads never replay', () => {
  const get = file => readFileSync(new URL('../' + file,import.meta.url),'utf8');
  const api = get('pages/api/store/checkout-status.js');
  assert.match(api,/const recover = req.method === 'POST'/);
  assert.match(api,/if \(recover && invoiceId && customer && data.stripe_customer_id === customer\)/);
  assert.match(api,/req.headers\['x-vip-recovery'\] !== 'verify-benefits'/);
  assert.match(get('pages/hub/diamond-store.js'),/recoverVip && attempt === 0 \? 'POST' : 'GET'/);
  const create = get('pages/api/store/create-checkout-session.js');
  assert.ok(create.indexOf('await hasUsedIntroCard(')>0 && create.indexOf('await hasUsedIntroCard(')<create.indexOf("'claim_vip_subscription_checkout'"));
});

import { exactVipSession, recentVipCheckout } from '../src/lib/store/vipCheckoutRecovery.mjs';
import { subscriptionCheckoutOfferConfirmation } from '../src/lib/store/verifiedCheckoutUrl.mjs';
import { VIP_MONTHLY_VERSION, VIP_SIGNUP_PROMO } from '../src/lib/store/vipSignupPromo.mjs';
import { VIP_COMEBACK_OFFER } from '../src/lib/store/vipComebackOffer.mjs';
import { VIP_INTRO_OFFER } from '../src/lib/store/vipIntroOffer.mjs';
import runtime from '../src/lib/store/stripeRuntimeMode.js';

const now = Date.parse('2028-02-01T12:00:00Z');
const open = { ...session, metadata: { ...session.metadata, vip_tier: 'monthly', checkout_request_id: 'req_1234567890',
  checkout_intent_hash: 'b'.repeat(64), vip_terms_version: VIP_MONTHLY_VERSION },
  status: 'open', payment_status: 'unpaid', created: now/1000-120, expires_at: now/1000+120, livemode: true,
  url: 'https://checkout.stripe.com/private' };
function discover(data = [open], reservation = {}, has_more = false) {
  const db = { from(table) { this.table=table; return this; }, select(){return this;},
    eq(field,value){assert.equal(value,accountId); return this;},
    async maybeSingle(){return { data:this.table==='profiles'?{stripe_customer_id:'cus_A'}:{
      session_id:sessionId, request_id: open.metadata.checkout_request_id, state:'open',
      intent_hash:open.metadata.checkout_intent_hash, expires_at:new Date(now+120000).toISOString(),...reservation } };} };
  const stripe = { checkout: { sessions: { list: async params => {
    assert.equal(params.customer,'cus_A');
    assert.equal(params.created.gte,now/1000 - 48*3600);
    return {data,has_more};
  } } } };
  return recentVipCheckout({ stripe, db, userId: accountId, mode: 'live', now });
}

test('discovering an interrupted checkout never creates payment or returns a hosted URL', async () => {
  const result = await discover();
  assert.deepEqual(result,{state:'open', sessionId, requestId:'req_1234567890',plan:'monthly',due:100,comeback:false});
  assert.deepEqual(await discover([{ ...open, status:'complete', payment_status:'paid'}]),
    {state:'receipt', sessionId});
  for (const patch of [{user_id:'other'}, {venue_id:'venue'}, {type:'diamonds'}])
    assert.equal(await discover([{ ...open,metadata:{...open.metadata,...patch}}]),null);
  for(const patch of [{customer:'cus_B'},{livemode:false},{status:'expired'},{created:0}])
    assert.equal(await discover([{...open,...patch}]),null);
  for (const patch of [{request_id:'wrong'},{intent_hash:'bad'},{state:'admitting'},{expires_at:'invalid'},{session_id:'other'}])
    await assert.rejects(discover([open],patch));
  for(const patch of [{amount_total:2000},{currency:'eur'},{payment_status:'paid'},{expires_at:0},
    {metadata:{...open.metadata,vip_terms_version:'future'}}]) await assert.rejects(discover([{...open,...patch}]));
  await assert.rejects(discover([open,open]));
  await assert.rejects(discover([],{},true));
});

test('a confirmed return must belong to the requesting customer, checkout and provider environment', () => {
  assert.equal(exactVipSession(open,sessionId,accountId,'live'),true);
  for(const args of [[sessionId,'other','live'],[sessionId,accountId,'test'],['cs_live_different',accountId,'live']])
    assert.equal(exactVipSession(open,...args),false);
  assert.equal(exactVipSession({...open,livemode:false},sessionId,accountId,'live'),false);
  const preview={VERCEL_ENV:'preview',STRIPE_SECRET_KEY:'sk_test_sample',NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY:'pk_test_sample'};
  assert.equal(runtime.inspectStripeRuntime(preview).ready,true);
  for(const env of [{...preview,NEXT_PUBLIC_SUPABASE_URL:'https://kuklfnapbkmacvwxktbh.supabase.co'},
    {...preview, SUPABASE_URL:'https://kuklfnapbkmacvwxktbh.supabase.co/'},
    {...preview,VERCEL_ENV:'production'}]) {
    assert.equal(runtime.inspectStripeRuntime(env).ready,false);
    assert.equal(runtime.stripeEventModeAllowed({livemode:false},env),false);
  }
  assert.equal(runtime.stripeEventModeAllowed({livemode:true},preview),false);
  assert.equal(runtime.inspectStripeRuntime({...preview,STRIPE_SECRET_KEY:'sk_live_sample',
    NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY:'pk_live_sample'}).ready,false);
});

test('monthly v1 pins first month, expiration-independent recurring terms and distinct comeback consent', () => {
  assert.equal(VIP_MONTHLY_VERSION,'monthly-usd-1-20-v1');
  assert.deepEqual([VIP_INTRO_OFFER.firstPeriodCents,VIP_INTRO_OFFER.regularCents,VIP_SIGNUP_PROMO.chips,
    VIP_SIGNUP_PROMO.diamonds,VIP_SIGNUP_PROMO.renewalChips,VIP_SIGNUP_PROMO.renewalDiamonds],[100,2000,25,500,20,500]);
  const plan={id:'vip-monthly',interval:'month',price:20,comebackCents:VIP_COMEBACK_OFFER.firstPeriodCents};
  const review=subscriptionCheckoutOfferConfirmation(accountId,plan);
  assert.equal(review.totalCents,1000);
  assert.equal(review.unitCents,2000);
  assert.equal(review.comebackCents,1000);
  for(const patch of [{introCents:100},{price:19.99},{interval:'year'},{comebackCents:100}])
    assert.equal(subscriptionCheckoutOfferConfirmation(accountId,{...plan,...patch}),null);
  const api=readFileSync('pages/api/store/create-checkout-session.js','utf8');
  assert.match(api,/req.headers\['x-vip-terms'\] !== VIP_MONTHLY_VERSION/);
  assert.match(api,/resume !== matchingSession.id/);
  assert.match(api,/vip_terms_version: VIP_MONTHLY_VERSION/);
  for (const file of ['pages/hub/diamond-store.js','src/components/memory-games/PreflopVipUpsell.jsx'])
    assert.match(readFileSync(file,'utf8'),/'X-VIP-Terms': VIP_MONTHLY_VERSION/);
});

import { verifyVipBilling } from '../scripts/verify-vip-billing.mjs';
import { WEBHOOK_URL, REQUIRED_EVENTS } from '../pages/api/store/webhooks/stripe-ensure.js';

test('provider preflight refuses drift, missing renewals, mixed environments and truncated inventories', async () => {
  const env = { VERCEL_ENV: 'production', STRIPE_SECRET_KEY: 'sk_live_fixture',
    NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: 'pk_live_fixture', STRIPE_WEBHOOK_SECRET: 'whsec_' + 'a'.repeat(24) };
  const endpoint = { url: WEBHOOK_URL, status: 'enabled', livemode: true, enabled_events: REQUIRED_EVENTS };
  const list = { data: [endpoint], has_more: false };
  const stripe = {
    webhookEndpoints: { list: async () => list },
    coupons: { retrieve: async id => ({ id, livemode: true, duration: 'once', valid: true,
      currency: 'usd', amount_off: id === VIP_INTRO_OFFER.couponId ? 1900 : 1000 }) },
    prices: { retrieve: async id => ({ id, livemode: true, active: false }) },
  };
  assert.ok(REQUIRED_EVENTS.includes('invoice.upcoming'));
  assert.ok(REQUIRED_EVENTS.includes('invoice.payment_succeeded'));
  assert.equal((await verifyVipBilling(env, stripe)).ready, true);
  assert.equal((await verifyVipBilling({...env, STRIPE_VIP_MONTHLY_PRICE_ID:'price_changed'},stripe)).reason,'monthly_price');
  for (const change of [{status:'disabled'},{livemode:false},{url:WEBHOOK_URL+'-other'},
    {enabled_events: REQUIRED_EVENTS.filter(event => event !== 'invoice.payment_succeeded')}]) {
    list.data = [{...endpoint, ...change}];
    assert.equal((await verifyVipBilling(env,stripe)).ready,false);
  }
  list.data = [endpoint];
  list.has_more = true;
  assert.equal((await verifyVipBilling(env,stripe)).ready,false);
});

test('a superseded return stays retired and dismissal stops outstanding receipt work', async () => {
  const store = readFileSync('pages/hub/diamond-store.js', 'utf8');
  const start = store.indexOf('useEffect(() => {', store.indexOf('A Stripe return URL'));
  const end = store.indexOf('  }, [', start);
  assert.ok(start > 0 && end > start);
  const requests = [];
  const states = [];
  let finish;
  const scope = {
    AbortController, stopVerification: { current: null }, recoverVipRef: { current: null },
    useEffect: run => run(), router: { isReady: true, query: { success: 'true', session_id: sessionId } },
    returnSession: sessionId, lookupOwnsReturn: true, recoveredVipId: null,
    STRIPE_CHECKOUT_SESSION_ID_RE: /^cs_live_/, CHECKOUT_STATUS_RETRY_DELAYS: [0], CHECKOUT_STATUS_REQUEST_TIMEOUT_MS: 50,
    vipProduct: null, activeTab: 'vip', TAB_ROUTES: { vip: '/hub/vip-membership' },
    window: { history: { replaceState() {} } }, getAccessToken: () => 'fixture',
    getAuthUser: () => ({ id: accountId }), user: { id: accountId },
    setCheckoutReturn: state => states.push(state), captureStoreEvent() {},
    boundedCommerceFetch: (url, opts) => {
      requests.push({ url, ...opts });
      return new Promise(resolve => { finish = resolve; });
    },
  };
  const run = () => vm.runInNewContext(store.slice(start,end) + '})',scope);
  run();
  assert.equal(requests.length,0, 'loading the latest receipt must not recheck the old URL');
  scope.recoveredVipId = 'cs_live_NewReceipt';
  const cleanup = run();
  assert.equal(requests.length,1);
  assert.match(requests[0].url,/cs_live_NewReceipt$/);
  assert.equal(requests[0].method,'GET');
  assert.match(store,/onDismiss=\{\(\) => \{\s+stopVerification\.current\?\.\(\)/);
  scope.stopVerification.current();
  assert.equal(requests[0].signal.aborted,true);
  finish({ ok:false, json: async () => ({ error:'Late response' }) });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(states.map(state => state.status),['verifying']);
  cleanup();
  assert.equal(scope.stopVerification.current,null);
});

test('a bounded pending check gives a support path and alternate checkout routes preserve consent', () => {
  const store = readFileSync('pages/hub/diamond-store.js','utf8');
  const panel = readFileSync('src/components/diamond-store/CheckoutStatusPanel.jsx','utf8');
  const upsell = readFileSync('src/components/memory-games/PreflopVipUpsell.jsx','utf8');
  assert.match(store,/const needsHelp = receipt.vipSignup\?\.action === 'verify' &&\s+attempt === CHECKOUT_STATUS_RETRY_DELAYS.length - 1/);
  assert.match(panel,/state.needsHelp \? vipHelp.support/);
  assert.match(panel,/refundReason === 'overlap'/);
  assert.match(upsell,/'VIP_INTRO_CHANGE_PAYMENT'[\s\S]{1,260}router.push\('\/hub\/vip-membership'\)/);
  assert.doesNotMatch(upsell,/X-VIP-Change-Card/);
});
