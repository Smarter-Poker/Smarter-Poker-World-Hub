import { VIP_DISCOUNTED_ADMISSION_DENIALS } from '../src/lib/store/vipDiscountedAdmission.mjs';
/**
 * ONE $1 MONTH PER CARD, ONE COMEBACK MONTH PER ACCOUNT, executed through the
 * real Stripe webhook subscription pipeline (pages/api/store/webhooks/stripe.js)
 * with the real admission guard (src/lib/store/vipDiscountedAdmission.mjs).
 */
import {
  isVipInvoiceAlreadyCompensated,
  resolvePaidVipWebhookAlerts,
  vipPaymentModeMatches,
  vipMembershipPaymentMatches,
  vipSwitchPaymentMatches,
  withVipInvoiceCharge,
} from '../src/lib/store/vipPromoAwards.mjs';
import { paidCharge, vipLine } from './helpers/vip-payment-fixtures.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { paymentTest as test } from './helpers/vip-payment-fixtures.mjs';
import vm from 'node:vm';

import { releaseRefundedIntro } from '../src/lib/store/vipIntroRefund.mjs';
import { VIP_INTRO_OFFER } from '../src/lib/store/vipIntroOffer.mjs';
import { VIP_COMEBACK_OFFER } from '../src/lib/store/vipComebackOffer.mjs';
import {
  readInitialInvoiceCardFingerprint,
  readInitialInvoicePaymentInstrument,
  vipDiscountedAdmissionDecision,
} from '../src/lib/store/vipDiscountedAdmission.mjs';

const webhookSource = await readFile(
  new URL('../pages/api/store/webhooks/stripe.js', import.meta.url),
  'utf8'
);
const pipeline = webhookSource.slice(
  webhookSource.indexOf('function stripeObjectId('),
  webhookSource.indexOf('async function handleInvoicePaymentSucceeded(')
);

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const SUB = 'sub_new';
const INVOICE = 'in_first';
const SESSION = 'cs_first';
const CUSTOMER = 'cus_new';

function subscription({ userId = USER_A, offer = 'intro' } = {}) {
  return {
    id: SUB,
    livemode: false, authority: 'vip',
    customer: CUSTOMER,
    latest_invoice: INVOICE,
    status: 'active',
    metadata: {
      type: 'subscription',
      vip_tier: 'monthly',
      user_id: userId,
      checkout_request_id: 'request-1',
      checkout_intent_hash: 'b'.repeat(64),
      ...(offer === 'intro' ? { vip_intro_offer: VIP_INTRO_OFFER.metadataValue } : {}),
      ...(offer === 'comeback' ? { vip_comeback_offer: VIP_COMEBACK_OFFER.metadataValue } : {}),
    },
    items: {
      data: [{
        id: 'si_1',
        quantity: 1,
        price: {
          id: 'price_monthly',
          type: 'recurring',
          active: true,
          currency: 'usd',
          billing_scheme: 'per_unit',
          transform_quantity: null,
          unit_amount: 2000,
          metadata: { sp_vip_tier: 'monthly' },
          recurring: { interval: 'month', interval_count: 1, usage_type: 'licensed' },
        },
      }],
    },
    current_period_start: 1_800_000_000,
    current_period_end: 1_802_592_000,
    cancel_at_period_end: false,
    canceled_at: null,
  };
}

function harness({
  userId = USER_A,
  offer = 'intro',
  fingerprints = [],
  redemptions = [],
  fingerprint = 'fp_card_1',
  paymentDetails = null,
  paymentMethodId = 'pm_first',
  linkEmail = 'player@example.com',
  invoiceOverrides = {},
  previousRefunds = [],
  subscriptionStatus = 'active',
  chargeFails = false,
  cancelError = null,
  canceledByAnother = false,
  claim = null,
  amountPaid = offer === 'comeback' ? 1000 : 100,
}) {
  const sub = subscription({ userId, offer });
  sub.status = subscriptionStatus;
  const state = {
    fingerprints: fingerprints.map((row) => ({ ...row })),
    redemptions: redemptions.map((row) => ({ ...row })),
    ledger: null,
    claim,
  };
  const rpcCalls = [];
  const mutations = [];
  const reads = [];
  const resolved = [];
  const session = {
    id: SESSION,
    livemode: false, mode: 'subscription',
    subscription: SUB,
    customer: CUSTOMER,
    invoice: INVOICE,
    metadata: { ...sub.metadata },
  };

  function getSupabase() {
    return {
      from(table) {
        const filters = {};
        const query = {
          select() { return query; },
          delete() {
            assert.equal(table, 'vip_subscription_checkout_claims');
            mutations.push({ table, kind: 'release', filters });
            return query;
          },
          eq(field, value) { filters[field] = value; return query; },
          async upsert(row, options) {
            mutations.push({ table, row, options });
            if (table === 'vip_intro_card_fingerprints') {
              assert.equal(options.onConflict, 'fingerprint');
              assert.equal(options.ignoreDuplicates, true);
              if (!state.fingerprints.some((r) => r.fingerprint === row.fingerprint)) {
                state.fingerprints.push({ ...row });
              }
              return { error: null };
            }
            if (table === 'vip_comeback_redemptions') {
              assert.equal(options.onConflict, 'user_id');
              if (!state.redemptions.some((r) => r.user_id === row.user_id)) {
                state.redemptions.push({ ...row });
              }
              return { error: null };
            }
            throw new Error(`unexpected upsert into ${table}`);
          },
          async maybeSingle() {
            if (table === 'vip_subscriptions') {
              return { data: state.ledger?.stripe_subscription_id === filters.stripe_subscription_id ? { ...state.ledger } : null, error: null };
            }
            if (table === 'commander_subscriptions') return { data: null, error: null };
            if (table === 'vip_subscription_checkout_claims') return { data: state.claim, error: null };
            if (table === 'profiles') {
              const id = filters.id || userId;
              return { data: { id, stripe_customer_id: CUSTOMER }, error: null };
            }
            if (table === 'vip_intro_card_fingerprints') {
              return { data: state.fingerprints.find((r) => r.fingerprint === filters.fingerprint) || null, error: null };
            }
            if (table === 'vip_comeback_redemptions') {
              return { data: state.redemptions.find((r) => r.user_id === filters.user_id) || null, error: null };
            }
            throw new Error(`unexpected read of ${table}`);
          },
        };
        return query;
      },
      async rpc(name, args) {
        rpcCalls.push(name);
        if (name === 'admit_vip_subscription_checkout') {
          const replay = state.ledger?.stripe_subscription_id === args.p_stripe_subscription_id;
          return { data: { success: true, state: replay ? 'replay' : 'admitted', finalize_required: true }, error: null };
        }
        if (name === 'apply_vip_subscription_projection') {
          state.ledger = { id: 'row', user_id: args.p_user_id, stripe_subscription_id: args.p_stripe_subscription_id, tier: args.p_tier, status: args.p_status };
          return { data: { success: true, projected: true, state: 'projected', stripe_subscription_id: args.p_stripe_subscription_id, status: args.p_status }, error: null };
        }
        if (name === 'finalize_vip_subscription_admission') {
          return { data: { success: true, finalized: true, state: 'finalized' }, error: null };
        }
        throw new Error(`unexpected RPC ${name}`);
      },
    };
  }

  const stripe = {
    subscriptions: {
      async retrieve(id) { assert.equal(id, SUB); return structuredClone(sub); },
      async cancel(id, params, options) {
        mutations.push({ table: 'stripe', kind: 'cancel', id, params, options });
        if (cancelError) {
          if (canceledByAnother) sub.status = 'canceled';
          throw cancelError;
        }
        return { id, status: 'canceled' };
      },
    },
    checkout: { sessions: { async list() { return { data: [structuredClone(session)], has_more: false }; } } },
    invoices: {
      async retrieve(id) {
        assert.equal(id, INVOICE);
        return {
          id: INVOICE, subscription: SUB, customer: CUSTOMER, status: 'paid', paid: true,
          billing_reason: 'subscription_create', amount_paid: amountPaid,
          payment_intent: 'pi_first', charge: { ...paidCharge(INVOICE,amountPaid,CUSTOMER),id:'ch_first',payment_intent:'pi_first' },
          livemode:false,currency:'usd',lines:vipLine(SUB),status_transitions:{paid_at:1_800_000_000},
          ...invoiceOverrides,
          period_start: 1_800_000_000, period_end: 1_802_592_000,
        };
      },
    },
    charges: {
      async retrieve(id) {
        reads.push({ kind: 'charge', id });
        if (chargeFails) throw new Error('Stripe API connection error');
        return {
          id,
          payment_method: paymentMethodId,
          payment_method_details: paymentDetails || { type: 'card', card: { fingerprint } },
        };
      },
    },
    paymentMethods: {
      async retrieve(id) {
        reads.push({ kind: 'payment_method', id });
        return { id, type: 'link', link: { email: linkEmail } };
      },
    },
    customers: { async retrieve() { return { livemode: false, id: CUSTOMER, metadata: { smarter_poker_id: userId } }; } },
    refunds: {
      async list() { return { data: previousRefunds, has_more: false }; },
      async create(params, options) {
        mutations.push({ table: 'stripe', kind: 'refund', params, options });
        return { id: 're_1', amount: params.amount, status: 'succeeded' };
      },
    },
  };

  const AUTH = Object.freeze({ VIP: 'vip', COMMANDER: 'commander', UNKNOWN: 'unknown' });
  const context = {
    createHash, VIP_DISCOUNTED_ADMISSION_DENIALS, vipPaymentModeMatches, vipMembershipPaymentMatches, vipSwitchPaymentMatches, withVipInvoiceCharge,
    process: { env: { STRIPE_VIP_MONTHLY_PRICE_ID: 'price_monthly' } },
    console: { info() {}, warn() {}, error() {} },
    structuredClone,
    stripe,
    getSupabase,
    vipDiscountedAdmissionDecision,
    releaseRefundedIntro,
    resolvePaidVipWebhookAlerts: async (args) => { resolved.push({ ...args }); return []; },
    STRIPE_VIP_AUTHORITY: AUTH,
    classifyStripeSubscriptionForVip: (s) => s.authority,
    classifyStripeCheckoutSessionForVip: (c) => (c?.metadata?.type === 'subscription' ? AUTH.VIP : AUTH.UNKNOWN),
    resolveStripeSubscriptionVipTier: (s) => s?.metadata?.vip_tier || null,
    VIP_SUBSCRIPTION_STATUSES: new Set(['active', 'trialing', 'past_due', 'unpaid', 'incomplete', 'paused', 'canceled', 'incomplete_expired']),
    VIP_FIRST_SEEN_TERMINAL_STATUSES: new Set(['canceled', 'incomplete_expired']),
    VIP_BLOCKING_SUBSCRIPTION_STATUSES: new Set(['active', 'trialing', 'past_due', 'unpaid', 'incomplete', 'paused']),
    VIP_COMPENSATED_ADMISSION_DENIALS: new Set(['vip_entitlement_active', 'claim_conflict', 'session_conflict', 'profile_not_found']),
    VIP_PLAN_CONTRACT: Object.freeze({
      monthly: Object.freeze({ amount: 2000, legacyAmount: 1999, interval: 'month' }),
      yearly: Object.freeze({ amount: 20000, legacyAmount: 19999, interval: 'year' }),
    }),
    VIP_SUBSCRIPTION_RECONCILIATION_LIMIT: 2,
    VIP_SUBSCRIPTION_METADATA_KEYS: Object.freeze(['venue_id', 'type', 'vip_tier', 'user_id', 'checkout_request_id', 'checkout_intent_hash', 'checkout_session_id']),
    UUID_PATTERN: /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
  };
  const run = vm.runInNewContext(`${pipeline}\nhandleStripeSubscriptionEvent`, context);
  return { run: () => run(SUB), state, rpcCalls, mutations, reads, resolved };
}

const stripeMutations = (h) => h.mutations.filter((m) => m.table === 'stripe').map((m) => m.kind);

test('a first $1 month is admitted and its card is recorded for that account', async () => {
  const h = harness({});
  await h.run();
  assert.deepEqual(h.state.fingerprints, [
    { fingerprint: 'fp_card_1', first_user_id: USER_A, first_subscription_id: SUB },
  ]);
  assert.ok(h.rpcCalls.includes('admit_vip_subscription_checkout'));
  assert.deepEqual(stripeMutations(h), []);
  assert.equal(h.state.ledger.status, 'active');
});

test('Apple Pay and Google Pay honor the observed fingerprint, and a new instrument after refusal is eligible', async () => {
  for (const type of ['apple_pay', 'google_pay']) {
    const paymentDetails = { type:'card', card:{ fingerprint:'fp_used', wallet:{type} } };
    const fingerprints = [{ fingerprint:'fp_used', first_user_id:USER_A, first_subscription_id:'sub_prior' }];
    const shared = harness({ userId:USER_B, fingerprints, paymentDetails });
    await shared.run();
    assert.deepEqual(stripeMutations(shared), ['refund','cancel']);
    assert.equal(shared.state.ledger,null);
    assert.equal(shared.state.fingerprints.length,1);
    const replacement = harness({ userId:USER_B, fingerprints, fingerprint:'fp_new' });
    await replacement.run();
    assert.deepEqual(stripeMutations(replacement), []);
    assert.equal(replacement.state.ledger.status,'active');
    assert.equal(replacement.state.fingerprints.length,2);
  }
});

test('the same account seen again (a Stripe retry) is admitted and writes no second row', async () => {
  const h = harness({
    fingerprints: [{ fingerprint: 'fp_card_1', first_user_id: USER_A, first_subscription_id: SUB }],
  });
  await h.run();
  assert.equal(h.state.fingerprints.length, 1);
  assert.ok(h.rpcCalls.includes('admit_vip_subscription_checkout'));
  assert.deepEqual(stripeMutations(h), []);
});

test('another account paying $1 with the same card is refunded and ended, never admitted', async () => {
  const h = harness({
    userId: USER_B,
    fingerprints: [{ fingerprint: 'fp_card_1', first_user_id: USER_A, first_subscription_id: 'sub_old' }],
  });
  await h.run();
  assert.deepEqual(h.rpcCalls, [], 'no admission, projection or finalization');
  assert.deepEqual(stripeMutations(h), ['refund', 'cancel'], 'refund first, then end it');
  const refund = h.mutations.find((m) => m.kind === 'refund');
  assert.equal(refund.params.amount, 100);
  assert.equal(h.mutations.at(-1).kind, 'release');
  assert.deepEqual(h.mutations.at(-1).filters, { state: 'open', user_id: USER_B,
    request_id: 'request-1', intent_hash: 'b'.repeat(64), session_id: SESSION });
  assert.equal(refund.params.payment_intent, 'pi_first');
  assert.equal(refund.params.metadata.smarter_poker_reason, 'vip_intro_card_reused');
  assert.equal(refund.params.metadata.stripe_subscription_id, SUB);
  assert.match(refund.options.idempotencyKey, /^commerce:vip-overlap-refund:sub_new:in_first:/);
  assert.equal(h.state.fingerprints[0].first_user_id, USER_A, 'the first account keeps the card');
  assert.equal(h.state.ledger, null);
});

/* REGRESSION, 2026-12-23 (alert 463068): Stripe sent four events for one refused
   purchase. One refunded and cancelled it; the others were told "No such
   subscription" by the cancel, failed, and paged a refunded payment as
   unconfirmed. */
const noSuchSubscription = () => Object.assign(
  new Error(`No such subscription: '${SUB}'`), { code: 'resource_missing', statusCode: 404 }
);
const reusedCard = {
  userId: USER_B,
  fingerprints: [{ fingerprint: 'fp_card_1', first_user_id: USER_A, first_subscription_id: 'sub_old' }],
};

test('a refused purchase another event already cancelled is finished, not a failure', async () => {
  const h = harness({ ...reusedCard, cancelError: noSuchSubscription(), canceledByAnother: true });
  await h.run();
  assert.deepEqual(stripeMutations(h), ['refund', 'cancel']);
  assert.equal(h.mutations.at(-1).kind, 'release');
  assert.deepEqual(h.resolved, [{
    invoiceId: INVOICE, eventId: null, resolution: 'compensated',
  }]);
});

test('a missing-subscription answer is not believed while Stripe still shows it running', async () => {
  const h = harness({ ...reusedCard, cancelError: noSuchSubscription() });
  await assert.rejects(h.run(), /did not confirm exact VIP subscription cancellation/);
  assert.deepEqual(h.resolved, []);
});

test('any other cancel failure still fails, so Stripe retries', async () => {
  const h = harness({ ...reusedCard, cancelError: new Error('Stripe API connection error'), canceledByAnother: true });
  await assert.rejects(h.run(), /Stripe API connection error/);
  assert.deepEqual(h.resolved, []);
});

/* The same purchase's remaining events, retried after the member had started a
   second checkout: the claim names the new session, not the refunded one. */
const newerClaim = { request_id: 'request-2', intent_hash: 'c'.repeat(64), state: 'open', session_id: 'cs_newer' };
const refundedInvoice = {
  charge: { ...paidCharge(INVOICE, 100, CUSTOMER), id: 'ch_first', refunded: true, amount_refunded: 100 },
};

test('a refunded, cancelled purchase is finished even while its owner is buying again', async () => {
  for (const state of ['open', 'admitting']) {
    const h = harness({ ...reusedCard, subscriptionStatus: 'canceled',
      claim: { ...newerClaim, state }, invoiceOverrides: refundedInvoice });
    await h.run();
    assert.deepEqual(h.mutations, [], 'the newer checkout and Stripe are untouched');
    assert.deepEqual(h.rpcCalls, []);
    assert.deepEqual(h.resolved, [{
      invoiceId: INVOICE, eventId: null, resolution: 'compensated',
    }]);
  }
});

test('a cancelled purchase whose money was not returned still fails loudly', async () => {
  for (const charge of [
    paidCharge(INVOICE, 100, CUSTOMER),
    { ...refundedInvoice.charge, amount_refunded: 50 },
  ]) {
    const h = harness({ ...reusedCard, subscriptionStatus: 'canceled', claim: newerClaim,
      invoiceOverrides: { charge: { ...charge, id: 'ch_first' } } });
    await assert.rejects(h.run(), /conflicts with its claimed Checkout Session/);
    assert.deepEqual(h.resolved, []);
  }
});

test('a first month whose card was declined waits for payment instead of failing', async () => {
  const unpaid = { status: 'open', paid: false, amount_paid: 0, charge: null };
  for (const offer of ['intro', 'comeback']) {
    const h = harness({ offer, subscriptionStatus: 'incomplete', invoiceOverrides: unpaid });
    await h.run();
    assert.deepEqual(h.rpcCalls, [], 'not admitted');
    assert.deepEqual(h.mutations, [], 'not refunded, cancelled or recorded');
  }
  const expired = harness({ subscriptionStatus: 'incomplete_expired', claim: newerClaim,
    invoiceOverrides: { ...unpaid, status: 'void' } });
  await expired.run();
  assert.deepEqual(expired.mutations, []);
  const running = harness({ subscriptionStatus: 'past_due', invoiceOverrides: unpaid });
  await assert.rejects(running.run(), /not paid yet/);
});

test('a charge that cannot be fetched throws so Stripe retries; nothing is admitted or denied', async () => {
  const h = harness({ chargeFails: true });
  await assert.rejects(h.run(), /Stripe API connection error/);
  assert.deepEqual(h.rpcCalls, []);
  assert.deepEqual(h.mutations, []);
});

/* REGRESSION, 2026-12-14: a player paid the $1 first month on Dec 11 and never
   received VIP. The paid charge carried no card fingerprint, the guard threw
   "fingerprint is unreadable; Stripe will retry", and every retry for three
   days failed the same way because a paid charge never changes. A paid first
   month must always reach an answer. */
for (const [label, details] of [
  ['a card without a fingerprint', { type: 'card', card: { fingerprint: null } }],
  ['Amazon Pay', { type: 'amazon_pay', amazon_pay: {} }],
  ['Revolut Pay', { type: 'revolut_pay', revolut_pay: {} }],
  ['a charge with no method details', null],
]) {
  test(`a paid $1 month by ${label} is admitted on the account limit, not retried forever`, async () => {
    const h = harness({
      fingerprint: null,
      paymentDetails: details === null ? { type: undefined } : details,
    });
    await h.run();
    assert.ok(h.rpcCalls.includes('admit_vip_subscription_checkout'), 'admitted');
    assert.deepEqual(stripeMutations(h), [], 'no refund, no cancel');
    assert.deepEqual(h.state.fingerprints, [], 'no instrument identity to record');
    assert.equal(h.state.ledger.status, 'active');
  });
}

test('a paid $1 month by Link is admitted and its Link account is recorded once', async () => {
  const h = harness({ paymentDetails: { type: 'link', link: { country: 'US' } } });
  await h.run();
  assert.ok(h.rpcCalls.includes('admit_vip_subscription_checkout'));
  assert.deepEqual(stripeMutations(h), []);
  const expected = `link:${createHash('sha256').update('player@example.com').digest('hex')}`;
  assert.deepEqual(h.state.fingerprints, [
    { fingerprint: expected, first_user_id: USER_A, first_subscription_id: SUB },
  ]);
  assert.ok(h.reads.some((r) => r.kind === 'payment_method' && r.id === 'pm_first'));
});

test('the same Link account on another account is refunded and ended, like a reused card', async () => {
  const key = `link:${createHash('sha256').update('player@example.com').digest('hex')}`;
  const h = harness({
    userId: USER_B,
    paymentDetails: { type: 'link', link: {} },
    linkEmail: '  Player@Example.com ',
    fingerprints: [{ fingerprint: key, first_user_id: USER_A, first_subscription_id: 'sub_old' }],
  });
  await h.run();
  assert.deepEqual(h.rpcCalls, []);
  assert.deepEqual(stripeMutations(h), ['refund', 'cancel']);
  const refund = h.mutations.find((m) => m.kind === 'refund');
  assert.equal(refund.params.metadata.smarter_poker_reason, 'vip_intro_card_reused');
});

test('Cash App Pay and bank debits are keyed by their own identity under a prefix', async () => {
  const cash = harness({ paymentDetails: { type: 'cashapp', cashapp: { buyer_id: 'buyer_1' } } });
  await cash.run();
  assert.equal(cash.state.fingerprints[0].fingerprint, 'cashapp:buyer_1');
  const bank = harness({ paymentDetails: { type: 'us_bank_account', us_bank_account: { fingerprint: 'fp_bank' } } });
  await bank.run();
  assert.equal(bank.state.fingerprints[0].fingerprint, 'us_bank_account:fp_bank');
});

test('a regular-price subscription is untouched: no card read, no ledger write', async () => {
  const h = harness({ offer: 'none', amountPaid: 2000 });
  await h.run();
  assert.deepEqual(h.reads, []);
  assert.deepEqual(h.mutations, []);
  assert.ok(h.rpcCalls.includes('admit_vip_subscription_checkout'));
});

test('a comeback month is recorded once per account; a second one is refunded and ended', async () => {
  const first = harness({ offer: 'comeback' });
  await first.run();
  assert.deepEqual(first.state.redemptions, [{ user_id: USER_A, stripe_subscription_id: SUB }]);
  assert.deepEqual(stripeMutations(first), []);
  assert.deepEqual(first.reads, [], 'the comeback check reads no card');

  const retry = harness({ offer: 'comeback', redemptions: [{ user_id: USER_A, stripe_subscription_id: SUB }] });
  await retry.run();
  assert.deepEqual(stripeMutations(retry), []);

  const second = harness({ offer: 'comeback', redemptions: [{ user_id: USER_A, stripe_subscription_id: 'sub_earlier' }] });
  await second.run();
  assert.deepEqual(second.rpcCalls, []);
  assert.deepEqual(stripeMutations(second), ['refund', 'cancel']);
  const refund = second.mutations.find((m) => m.kind === 'refund');
  assert.equal(refund.params.amount, 1000);
  assert.equal(refund.params.metadata.smarter_poker_reason, 'vip_comeback_already_used');
});

test('the guard refuses to decide from an unpaid or mismatched first invoice', async () => {
  const base = { supabase: {}, stripe: {}, userId: USER_A };
  const intro = subscription();
  await assert.rejects(
    vipDiscountedAdmissionDecision({ ...base, subscription: intro, paymentContext: { kind: 'initial', invoice: { subscription: SUB, paid: false, status: 'open', billing_reason: 'subscription_create' } } }),
    /not paid yet/
  );
  await assert.rejects(
    vipDiscountedAdmissionDecision({ ...base, subscription: intro, paymentContext: { kind: 'trigger', invoice: { subscription: SUB } } }),
    /no initial payment context/
  );
  await assert.rejects(
    vipDiscountedAdmissionDecision({ ...base, subscription: intro, paymentContext: { error: new Error('session lookup failed') } }),
    /session lookup failed/
  );
  const both = { ...intro, metadata: { ...intro.metadata, vip_comeback_offer: VIP_COMEBACK_OFFER.metadataValue } };
  assert.deepEqual(
    await vipDiscountedAdmissionDecision({ ...base, subscription: both, paymentContext: null }),
    { admit: false, reason: 'vip_offers_combined' }
  );
});

test('the fingerprint comes from the charge, or the payment intent latest charge, never a guess', async () => {
  const invoice = { billing_reason: 'subscription_create', charge: null, payment_intent: 'pi_1' };
  const viaIntent = {
    paymentIntents: { async retrieve(id, opts) {
      assert.deepEqual(opts, { expand: ['latest_charge'] });
      return { id, latest_charge: { id: 'ch_9', payment_method_details: { card: { fingerprint: 'fp_9', wallet: { type: 'apple_pay' } } } } };
    } },
  };
  assert.equal(await readInitialInvoiceCardFingerprint(viaIntent, invoice), 'fp_9');
  const wrongCharge = { charges: { async retrieve() { return { id: 'ch_other', payment_method_details: { card: { fingerprint: 'fp' } } }; } } };
  await assert.rejects(readInitialInvoiceCardFingerprint(wrongCharge, { ...invoice, charge: 'ch_1' }), /unreadable/);
  await assert.rejects(readInitialInvoiceCardFingerprint({}, { billing_reason: 'subscription_create' }), /unreadable/);
  await assert.rejects(readInitialInvoiceCardFingerprint({}, { billing_reason: 'subscription_cycle', charge: 'ch_1' }), /no exact initial invoice/);
  await assert.rejects(readInitialInvoicePaymentInstrument({}, { billing_reason: 'subscription_create', amount_paid: 100 }), /charge is unreadable; Stripe will retry/);
  assert.deepEqual(
    await readInitialInvoicePaymentInstrument({}, { billing_reason: 'subscription_create', amount_paid: 0 }),
    { key: null, type: 'none' },
    'a first invoice settled by credit balance has no instrument'
  );
  const linkCard = { charges: { async retrieve(id) { return { id, payment_method_details: { type: 'card', card: { fingerprint: 'fp_l', wallet: { type: 'link' } } } }; } } };
  assert.deepEqual(await readInitialInvoicePaymentInstrument(linkCard, { ...invoice, charge: 'ch_1' }), { key: 'fp_l', type: 'card' });
});

test('the ledger migration: two service-only tables, RLS on, no policies, no foreign keys, one transaction', async () => {
  const sql = await readFile(
    new URL('../supabase/migrations/20261127081342_vip_first_month_card_and_comeback_ledgers.sql', import.meta.url),
    'utf8'
  );
  const body = sql.replace(/^--.*$/gm, '');
  assert.equal((body.match(/^BEGIN;/gm) || []).length, 1);
  assert.equal((body.match(/^COMMIT;/gm) || []).length, 1);
  assert.match(body, /CREATE TABLE public\.vip_intro_card_fingerprints \(\s*fingerprint text PRIMARY KEY/);
  assert.match(body, /first_user_id uuid NOT NULL/);
  assert.match(body, /first_subscription_id text NOT NULL/);
  assert.match(body, /CREATE TABLE public\.vip_comeback_redemptions \(\s*user_id uuid PRIMARY KEY/);
  assert.doesNotMatch(body, /REFERENCES/);
  assert.doesNotMatch(body, /CREATE POLICY/);
  assert.equal((body.match(/ENABLE ROW LEVEL SECURITY/g) || []).length, 2);
});

test('only a proven, fully refunded $1 card reuse closes the signup and releases its exact request', async () => {
  const { verifiedIntroRefund, refundedIntroSession, compensatedIntro } =
    await import('../src/lib/store/vipIntroRefund.mjs');
  const { normalizeVerifiedCheckoutStatus, checkoutRequestReplacementRequired } =
    await import('../src/lib/store/verifiedCheckoutUrl.mjs');
  const sub = subscription();
  sub.status = 'canceled';
  sub.metadata.checkout_request_id = 'request-0000001';
  const session = {
    id: 'cs_live_ABCDEF123456', customer: CUSTOMER, mode: 'subscription',
    metadata: { ...sub.metadata }, subscription: SUB, invoice: INVOICE,
    status: 'complete', payment_status: 'paid', amount_total: 100, currency: 'usd',
  };
  const invoice = { id: INVOICE, subscription: sub, customer: CUSTOMER, billing_reason: 'subscription_create',
    charge: 'ch_exact', paid: true, amount_paid: 100, currency: 'usd' };
  const refund = { status: 'succeeded', amount: 100, charge: 'ch_exact', currency: 'usd',
    metadata: { stripe_invoice_id: INVOICE, stripe_subscription_id: SUB, smarter_poker_reason: 'vip_intro_card_reused' } };
  const stripe = {
    checkout: { sessions: { list: async () => ({ data: [session], has_more: false }) } },
    invoices: { retrieve: async () => invoice },
    refunds: { list: async () => ({ data: [refund], has_more: false }) },
  };
  for (const [target, key, value] of [
    [sub, 'status', 'active'], [session, 'payment_status', 'unpaid'],
    [session.metadata, 'user_id', USER_B], [session.metadata, 'checkout_request_id', 'wrong'],
    [invoice, 'billing_reason', 'subscription_cycle'], [invoice, 'customer', 'other'],
    [refund, 'charge', 'wrong'], [refund, 'amount', 50], [refund, 'status', 'pending'],
    [refund.metadata, 'stripe_invoice_id', 'wrong'], [refund.metadata, 'stripe_subscription_id', 'wrong'],
    [refund.metadata, 'smarter_poker_reason', 'other'],
  ]) {
    const saved = target[key];
    target[key] = value;
    assert.equal(await verifiedIntroRefund(stripe, session), false, key);
    target[key] = saved;
  }
  assert.equal(await verifiedIntroRefund(stripe, session), true);
  assert.equal(await refundedIntroSession(stripe, sub.id, 'ch_other'), null);
  assert.equal(await refundedIntroSession(stripe, sub.id, 'ch_exact'), session);
  const filters = {};
  const query = { delete() { return query; }, eq(k, v) { filters[k] = v; return query; } };
  await releaseRefundedIntro({ from(t) { assert.equal(t, 'vip_subscription_checkout_claims'); return query; } }, session);
  assert.deepEqual(filters, { state: 'open', user_id: USER_A, request_id: sub.metadata.checkout_request_id,
    intent_hash: sub.metadata.checkout_intent_hash, session_id: session.id });
  const expected = { accountId: USER_A, sessionId: session.id };
  const receipt = { ...expected, type: 'subscription', status: 'refunded', requestId: sub.metadata.checkout_request_id,
    paymentStatus: 'paid', sessionStatus: 'complete', currency: 'usd', amountTotal: 100,
    walletBalance: null, diamonds: null, cartItems: [], orderId: null, orderSource: null,
    label: null, purchaseKind: null, itemId: null, redemptionStatus: null, redemptionError: null };
  const normalize = (fields) => normalizeVerifiedCheckoutStatus({ success: true, data: { ...receipt, ...fields } }, expected);
  assert.equal(normalize({})?.status, 'refunded');
  const { verifiedIntroRefundReason } = await import('../src/lib/store/vipIntroRefund.mjs');
  assert.equal(await verifiedIntroRefundReason(stripe, session), 'card_reused');
  refund.metadata.smarter_poker_reason = 'vip_acquisition_overlap';
  assert.equal(await verifiedIntroRefundReason(stripe, session), 'overlap');
  assert.equal(await verifiedIntroRefund(stripe, session), false);
  assert.equal(await refundedIntroSession(stripe, sub.id), null, 'overlap cannot release a card-reuse claim');
  assert.deepEqual(await compensatedIntro(stripe, sub.id, 'ch_exact'), { reason: 'overlap', session });
  const refundSource = webhookSource.slice(webhookSource.indexOf('async function handleRefund('),
    webhookSource.indexOf('async function ensureCommanderVenueSocialPage('));
  const refundEvent = { id: 'ch_exact', payment_intent: 'pi_exact', amount: 100, amount_refunded: 100, currency: 'usd' };
  const released = [];
  const handleRefund = vm.runInNewContext(refundSource + '\nhandleRefund', {
    getSupabase: () => ({ from: () => ({
      select(){return this}, eq(){return this}, maybeSingle: async () => ({data:null})
    }) }),
    reverseVipGift: async () => false, correlateLifetimePurchase: async () => null,
    recordVipPromoReversal: async () => false, VIP_INTRO_OFFER, VIP_DISCOUNTED_ADMISSION_DENIALS,
    stripe, compensatedIntro, releaseRefundedIntro: async (_db, attempt) => released.push(attempt.id),
  });
  await handleRefund(refundEvent);
  assert.deepEqual(released, []);
  refund.metadata.smarter_poker_reason = 'vip_intro_card_reused';
  await handleRefund(refundEvent);
  assert.deepEqual(released, [session.id]);
  refund.metadata.smarter_poker_reason = 'vip_acquisition_overlap';
  assert.equal(await compensatedIntro(stripe, sub.id, 'ch_other'), null);
  refund.status = 'pending';
  assert.equal(await compensatedIntro(stripe, sub.id, 'ch_exact'), null);
  await assert.rejects(handleRefund(refundEvent), /could not be correlated/);
  assert.deepEqual(released, [session.id]);
  refund.status = 'succeeded';
  assert.equal(normalize({ refundReason: 'overlap' }).refundReason, 'overlap');
  assert.equal(normalize({ refundReason: 'unknown' }), null);
  assert.equal(normalize({ status: 'pending', refundReason: 'overlap' }), null);
  Object.assign(invoice, { livemode: false, charge: null, payment_intent: 'pi_exact' });
  const charge = { ...paidCharge(INVOICE, 100, CUSTOMER), id: 'ch_exact', refunded: true, amount_refunded: 100 };
  stripe.paymentIntents = { retrieve: async () => ({
    id: 'pi_exact', invoice: INVOICE, livemode: false, latest_charge: charge,
  }) };
  Object.assign(session, { livemode: false, id: 'cs_test_ABCDEF123456' });
  assert.equal(await verifiedIntroRefundReason(stripe, session), 'overlap');
  refund.metadata.smarter_poker_reason = 'vip_intro_card_reused';
  assert.equal(await verifiedIntroRefund(stripe, session), true);
  charge.customer = 'other';
  await assert.rejects(verifiedIntroRefund(stripe, session), /intent does not match/);
  for (const patch of [{ accountId: USER_B }, { type: 'diamonds' }, { amountTotal: 2000 },
    { paymentStatus: 'unpaid' }, { sessionStatus: 'open' }, { walletBalance: 500 }, { orderId: 'wrong' }]) {
    assert.equal(normalize(patch), null);
  }
  assert.equal(checkoutRequestReplacementRequired({ code: 'VIP_INTRO_REFUNDED' }), true);
});


test('underpaid, disputed, foreign and wrong-mode charges cannot start a VIP term or trigger compensation', async () => {
  const trial = harness({ subscriptionStatus: 'trialing' });
  await assert.rejects(trial.run(), /Trial status cannot start or extend paid access/);
  assert.deepEqual(trial.rpcCalls, []);
  assert.deepEqual(trial.mutations, []);
  for (const invoiceOverrides of [
    { livemode: true }, { currency: 'cad' }, { status: 'void' }, { paid: false },
    { subscription_details: { metadata: { user_id: USER_B } } },
    { subscription_details: { metadata: { vip_terms_version: 'unknown' } } },
    { status_transitions: { paid_at: 1_802_592_000 } },
    ...[{ amount_captured: 99 }, { disputed: true }, { amount_refunded: 1 }, { livemode: true }]
      .map((diff) => ({ charge: { ...paidCharge(INVOICE,100,CUSTOMER),id:'ch_first',payment_intent:'pi_first', ...diff } })),
  ]) {
    const h = harness({ invoiceOverrides });
    await assert.rejects(h.run(), /ownership or mode|lacks verified/);
    assert.deepEqual(h.rpcCalls, []);
    assert.deepEqual(h.mutations, []);
  }
  for (const amountPaid of [99,101,1000]) {
    const h = harness({ amountPaid });
    await assert.rejects(h.run(), /lacks verified/);
    assert.deepEqual(h.rpcCalls, []);
    assert.deepEqual(h.mutations, []);
  }
  for (const status of ['draft','open']) {
    const h = harness({ invoiceOverrides: { status,paid:false } });
    await h.run();
    assert.deepEqual(h.rpcCalls, []);
    assert.deepEqual(h.mutations, []);
  }
});

test('a crash after a confirmed overlap refund resumes only its cancellation and never refunds twice', async () => {
  const invoiceOverrides = { charge: { ...paidCharge(INVOICE,100,CUSTOMER), id:'ch_first',
    payment_intent:'pi_first', refunded:true,amount_refunded:100 } };
  const refund = { status: 'succeeded', amount:100, charge:'ch_first',currency:'usd',
    metadata:{ stripe_invoice_id:INVOICE, stripe_subscription_id:SUB, smarter_poker_reason:'vip_intro_card_reused' } };
  for (const previousRefunds of [[], [{ ...refund, charge:'ch_other' }], [refund]]) {
    const h = harness({ invoiceOverrides, previousRefunds });
    await h.run();
    assert.deepEqual(h.rpcCalls, []);
    assert.deepEqual(stripeMutations(h), previousRefunds[0] === refund ? ['cancel'] : []);
  }
});

test('automatic card-reuse refund/cancellation suppresses and resolves StripeVipPaymentUnconfirmed across concurrent webhook races', async () => {
  const refundedCharge = {
    ...paidCharge(INVOICE, 100, CUSTOMER),
    id: 'ch_first',
    payment_intent: 'pi_first',
    refunded: true,
    amount_refunded: 100,
  };
  const refund = {
    status: 'succeeded',
    amount: 100,
    charge: 'ch_first',
    currency: 'usd',
    metadata: {
      stripe_invoice_id: INVOICE,
      stripe_subscription_id: SUB,
      smarter_poker_reason: 'vip_intro_card_reused',
    },
  };
  const canceledSub = { ...subscription({ userId: USER_B }), status: 'canceled' };
  const paidInvoice = {
    id: INVOICE,
    subscription: canceledSub,
    customer: CUSTOMER,
    status: 'paid',
    paid: true,
    billing_reason: 'subscription_create',
    amount_paid: 100,
    currency: 'usd',
    livemode: false,
    charge: refundedCharge,
  };
  const mockStripe = {
    invoices: { retrieve: async (id) => (id === INVOICE ? structuredClone(paidInvoice) : null) },
    subscriptions: { retrieve: async (id) => (id === SUB ? structuredClone(canceledSub) : null) },
    refunds: { list: async () => ({ data: [structuredClone(refund)], has_more: false }) },
  };

  assert.equal(await isVipInvoiceAlreadyCompensated(mockStripe, INVOICE), true);
  assert.equal(
    await isVipInvoiceAlreadyCompensated(
      { ...mockStripe, subscriptions: { retrieve: async () => ({ ...canceledSub, status: 'active' }) } },
      { ...paidInvoice, subscription: SUB }.id
    ),
    true // expanded object on invoice already had canceledSub; test string sub id path explicitly below
  );
  const unexpandedStripe = {
    invoices: { retrieve: async () => ({ ...structuredClone(paidInvoice), subscription: SUB }) },
    subscriptions: { retrieve: async () => ({ ...structuredClone(canceledSub), status: 'active' }) },
    refunds: mockStripe.refunds,
  };
  assert.equal(await isVipInvoiceAlreadyCompensated(unexpandedStripe, INVOICE), false);
  assert.equal(
    await isVipInvoiceAlreadyCompensated(
      {
        ...mockStripe,
        refunds: { list: async () => ({ data: [{ ...refund, metadata: { ...refund.metadata, smarter_poker_reason: 'other' } }], has_more: false }) },
      },
      INVOICE
    ),
    false
  );

  // 1) Direct denial compensation resolves any racing StripeVipPaymentUnconfirmed alert.
  const resolvedCalls = [];
  const deniedHarness = harness({
    userId: USER_B,
    fingerprints: [{ fingerprint: 'fp_card_1', first_user_id: USER_A, first_subscription_id: 'sub_old' }],
  });
  const runWithAlertHooks = (extraContext = {}, subOverride = null) => {
    const h = subOverride || deniedHarness;
    return h;
  };
  void runWithAlertHooks;
  const subForDenial = subscription({ userId: USER_B });
  const denialCtx = {
    createHash,
    VIP_DISCOUNTED_ADMISSION_DENIALS,
    vipPaymentModeMatches,
    vipMembershipPaymentMatches,
    vipSwitchPaymentMatches,
    withVipInvoiceCharge,
    isVipInvoiceAlreadyCompensated,
    resolvePaidVipWebhookAlerts: async (args) => { resolvedCalls.push({ ...args }); return [463068]; },
    process: { env: { STRIPE_VIP_MONTHLY_PRICE_ID: 'price_monthly' } },
    console: { info() {}, warn() {}, error() {} },
    structuredClone,
    stripe: {
      subscriptions: {
        retrieve: async () => structuredClone(subForDenial),
        cancel: async (id) => ({ id, status: 'canceled' }),
      },
      checkout: {
        sessions: {
          list: async () => ({
            data: [{
              id: SESSION,
              livemode: false,
              mode: 'subscription',
              subscription: SUB,
              customer: CUSTOMER,
              invoice: INVOICE,
              metadata: { ...subForDenial.metadata },
            }],
            has_more: false,
          }),
        },
      },
      invoices: {
        retrieve: async () => ({
          id: INVOICE,
          subscription: SUB,
          customer: CUSTOMER,
          status: 'paid',
          paid: true,
          billing_reason: 'subscription_create',
          amount_paid: 100,
          payment_intent: 'pi_first',
          charge: { ...paidCharge(INVOICE, 100, CUSTOMER), id: 'ch_first', payment_intent: 'pi_first' },
          livemode: false,
          currency: 'usd',
          lines: vipLine(SUB),
          status_transitions: { paid_at: 1_800_000_000 },
          period_start: 1_800_000_000,
          period_end: 1_802_592_000,
        }),
      },
      charges: {
        retrieve: async (id) => ({
          id,
          payment_method: 'pm_reused',
          payment_method_details: { type: 'card', card: { fingerprint: 'fp_reused' } },
        }),
      },
      customers: { retrieve: async () => ({ livemode: false, id: CUSTOMER, metadata: { smarter_poker_id: USER_B } }) },
      refunds: {
        list: async () => ({ data: [], has_more: false }),
        create: async (params) => ({ id: 're_reused', amount: params.amount, status: 'succeeded' }),
      },
    },
    getSupabase: () => ({
      from(table) {
        const q = {
          select: () => q,
          eq: () => q,
          delete: () => q,
          upsert: async () => ({ error: null }),
          maybeSingle: async () => ({
            data: table === 'profiles'
              ? { id: USER_B, stripe_customer_id: CUSTOMER }
              : table === 'vip_intro_card_fingerprints'
                ? { fingerprint: 'fp_reused', first_user_id: USER_A, first_subscription_id: 'sub_old' }
                : null,
            error: null,
          }),
          then: (resolve) => resolve({ error: null }),
        };
        return q;
      },
    }),
    vipDiscountedAdmissionDecision,
    releaseRefundedIntro: async () => {},
    STRIPE_VIP_AUTHORITY: Object.freeze({ VIP: 'vip', COMMANDER: 'commander', UNKNOWN: 'unknown' }),
    classifyStripeSubscriptionForVip: () => 'vip',
    classifyStripeCheckoutSessionForVip: () => 'vip',
    resolveStripeSubscriptionVipTier: (s) => s?.metadata?.vip_tier || null,
    VIP_SUBSCRIPTION_STATUSES: new Set(['active', 'trialing', 'past_due', 'unpaid', 'incomplete', 'paused', 'canceled', 'incomplete_expired']),
    VIP_FIRST_SEEN_TERMINAL_STATUSES: new Set(['canceled', 'incomplete_expired']),
    VIP_BLOCKING_SUBSCRIPTION_STATUSES: new Set(['active', 'trialing', 'past_due', 'unpaid', 'incomplete', 'paused']),
    VIP_COMPENSATED_ADMISSION_DENIALS: new Set(['vip_entitlement_active', 'claim_conflict', 'session_conflict', 'profile_not_found']),
    VIP_PLAN_CONTRACT: Object.freeze({
      monthly: Object.freeze({ amount: 2000, legacyAmount: 1999, interval: 'month' }),
      yearly: Object.freeze({ amount: 20000, legacyAmount: 19999, interval: 'year' }),
    }),
    VIP_SUBSCRIPTION_RECONCILIATION_LIMIT: 2,
    VIP_SUBSCRIPTION_METADATA_KEYS: Object.freeze(['venue_id', 'type', 'vip_tier', 'user_id', 'checkout_request_id', 'checkout_intent_hash', 'checkout_session_id']),
    UUID_PATTERN: /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
  };
  const runPipeline = vm.runInNewContext(`${pipeline}\nhandleStripeSubscriptionEvent`, denialCtx);
  await runPipeline(SUB, { eventId: 'evt_inv_succeeded' });
  assert.deepEqual(resolvedCalls, [{
    invoiceId: INVOICE,
    eventId: 'evt_inv_succeeded',
    resolution: 'compensated',
  }]);

  // 2) First-seen terminal retry (checkout.session.completed arriving after invoice.payment_succeeded
  //    already refunded & canceled the reused-card subscription) resolves the open alert instead of stranding it.
  resolvedCalls.length = 0;
  subForDenial.status = 'canceled';
  denialCtx.stripe = {
    ...denialCtx.stripe,
    invoices: mockStripe.invoices,
    subscriptions: { retrieve: async () => structuredClone(subForDenial) },
    refunds: mockStripe.refunds,
  };
  const runTerminal = vm.runInNewContext(`${pipeline}\nhandleStripeSubscriptionEvent`, denialCtx);
  await runTerminal(subForDenial, {
    checkoutSession: { id: SESSION, livemode: false, mode: 'subscription', subscription: SUB, customer: CUSTOMER, invoice: INVOICE, metadata: { ...subForDenial.metadata } },
    authoritative: true,
    eventId: 'evt_cs_retry',
  });
  assert.deepEqual(resolvedCalls, [{
    invoiceId: INVOICE,
    eventId: 'evt_cs_retry',
    resolution: 'compensated',
  }]);

  // 3) alertPaidVipFailure suppresses firing StripeVipPaymentUnconfirmed when sibling event already compensated.
  const alertSource = webhookSource.slice(
    webhookSource.indexOf('async function alertPaidVipFailure('),
    webhookSource.indexOf('\nasync function handleCheckoutCompleted(')
  );
  const firedAlerts = [];
  resolvedCalls.length = 0;
  const runAlert = vm.runInNewContext(`${alertSource}\nalertPaidVipFailure`, {
    getSupabase: () => ({}),
    stripe: mockStripe,
    isVipInvoiceAlreadySettled: async () => false,
    isVipInvoiceAlreadyCompensated,
    resolvePaidVipWebhookAlerts: async (args) => { resolvedCalls.push({ ...args }); return [463068]; },
    recordOperationalAlerts: async (batch) => { firedAlerts.push(...batch); return [1]; },
    alertEventKey: () => 'key',
    console: { error() {} },
  });
  await runAlert({
    id: 'evt_cs_race',
    type: 'checkout.session.completed',
    data: {
      object: {
        mode: 'subscription',
        payment_status: 'paid',
        currency: 'usd',
        amount_total: 100,
        invoice: INVOICE,
        metadata: { type: 'subscription', vip_tier: 'monthly' },
      },
    },
  }, 'handler');
  assert.deepEqual(firedAlerts, [], 'must not fire StripeVipPaymentUnconfirmed for an already-refunded/canceled card-reuse attempt');
  assert.deepEqual(resolvedCalls, [{
    invoiceId: INVOICE,
    eventId: 'evt_cs_race',
    resolution: 'compensated',
  }]);

  // 4) Compensated resolution twin uses accurate automatic-refund summary.
  const recordedTwins = [];
  await resolvePaidVipWebhookAlerts({
    invoiceId: INVOICE,
    eventId: 'evt_cs_race',
    resolution: 'compensated',
    findOpen: async ({ field }) => (field === 'invoice_id' ? [463068] : []),
    record: async (batch) => { recordedTwins.push(...batch); return [463069]; },
  });
  assert.equal(recordedTwins.length, 1);
  assert.equal(recordedTwins[0].status, 'resolved');
  assert.match(recordedTwins[0].payload.summary, /automatically refunded and subscription canceled/);
});
