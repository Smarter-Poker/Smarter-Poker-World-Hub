import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import { ALERT_TASK_ID, alertEventKey, recordOperationalAlerts } from '../src/lib/operationalAlerts.mjs';
import {
  isDisputeFavorableClosure, isVipReversalHoldOpen, resolveStripeDisputeAlerts, webhookFailureCode,
} from '../src/lib/store/vipPromoAwards.mjs';
import { commanderReversalEvent, forwardCommanderBillingEvent } from '../src/lib/commanderBilling.mjs';
import { paymentTest } from './helpers/vip-payment-fixtures.mjs';

const WEBHOOK_PATH = new URL('../pages/api/store/webhooks/stripe.js', import.meta.url);
const webhookSource = await readFile(WEBHOOK_PATH, 'utf8');
const handlerStart = webhookSource.indexOf('export default async function handler(');
const handlerEnd = webhookSource.indexOf('\nasync function handleCheckoutCompleted(', handlerStart);

assert.ok(handlerStart > -1 && handlerEnd > handlerStart,
  'the Stripe webhook handler must be extractable for execution testing');

// The dispute as Stripe holds it now: these run with the handler they serve.
const disputeHelpers = webhookSource.slice(webhookSource.indexOf('async function currentStripeDispute('),
  webhookSource.indexOf('\nasync function handleDispute('));
const executableHandler = (disputeHelpers + '\n' + webhookSource.slice(handlerStart, handlerEnd))
  .replace('export default async function handler(', 'async function handler(');

function makeHarness({
  claimResult,
  completionResult = { data: null, error: null },
  eventLivemode,
  eventId = 'evt_claim_guard',
  production = false,
  eventOverride,
  dispatchFailure,
  alertFailure,
  committed = false,
  elapsedMs = 0,
  recordAlert,
  refundFailure,
  charge,
  disputeNow = null,
}) {
  let clock = 0;
  const calls = [];
  const mutations = [];
  const alerts = [];
  const forwarded = [];
  const settledDisputes = [];
  const event = eventOverride || {
    ...(eventId === null ? {} : { id: eventId }),
    type: 'checkout.session.completed',
    data: { object: { id: 'cs_claim_guard' } },
    ...(eventLivemode === undefined ? {} : { livemode: eventLivemode }),
  };

  const supabase = {
    async rpc(name, args) {
      calls.push({ kind: 'rpc', name, args: { ...args } });
      if (name === 'claim_stripe_webhook_event') {
        if (claimResult instanceof Error) throw claimResult;
        return claimResult;
      }
      if (name === 'complete_stripe_webhook_event') {
        if (completionResult instanceof Error) throw completionResult;
        return completionResult;
      }
      // The database keeps the row and refuses to touch a completed receipt
      // (executed in vip-paid-settlement.test.mjs).
      if (name === 'fail_stripe_webhook_event') return { data: { recorded: !committed }, error: null };
      throw new Error(`unexpected RPC ${name}`);
    },
    from(table) { throw new Error(`the handler writes no table itself: ${table}`); },
  };

  const context = {
    console: { info() {}, warn() {}, error() {} },
    Date: { now: () => clock },
    getRawBody: async () => Buffer.from('{}'),
    getSupabase: () => supabase,
    inspectStripeRuntime: () => ({ ready: true }),
    handleCheckoutCompleted: async () => { mutations.push('checkout-completed'); },
    handleCheckoutExpired: async () => { mutations.push('checkout-expired'); },
    handleDispute: async () => { mutations.push('dispute'); },
    handleInvoicePaymentFailed: async () => { mutations.push('invoice-failed'); },
    handleInvoicePaymentSucceeded: async () => {
      mutations.push('invoice-succeeded');
      clock += elapsedMs;
      if (dispatchFailure) throw dispatchFailure;
    },
    alertEventKey,
    recordOperationalAlerts: recordAlert || (async ([alert]) => {
      alerts.push(alert);
      if (alertFailure) throw alertFailure;
    }),
    handleRefund: async () => { mutations.push('refund'); if (refundFailure) throw refundFailure; },
    handleStripeSubscriptionEvent: async () => { mutations.push('subscription'); },
    process: {
      env: {
        STRIPE_WEBHOOK_SECRET: 'whsec_test',
        ...(production ? { VERCEL_ENV: 'production' } : {}),
      },
    },
    reportApiError() {},
    STRIPE_EVENT_ID_PATTERN: /^evt_[A-Za-z0-9_]{6,255}$/,
    // Club Commander events are handed over before the store switch; these
    // harness events are store events, so the hand-over never runs here.
    commanderEventMetadata: () => null,
    commanderReversalEvent: charge ? commanderReversalEvent : async () => null,
    settleStripeDisputeAlerts: async (dispute, type, details) => { settledDisputes.push([dispute.id, type, details.correlation]); },
    webhookFailureCode,
    forwardCommanderBillingEvent: async (sent, options) => {
      if (!charge) throw new Error('not a Commander event');
      return forwardCommanderBillingEvent(sent, { ...options, env: { SUPABASE_JWT_SECRET: 'fixture' },
        fetchImpl: async (_url, { body }) => {
          forwarded.push(JSON.parse(JSON.parse(body).payload));
          return { ok: true, status: 200, json: async () => ({ ok: true }) };
        } });
    },
    mintRelayTicket: () => 'unused',
    RELAY_PURPOSE_BILLING_EVENT: 'commander-billing-event',
    stripeObjectId: (value) => (typeof value === 'string' ? value : value?.id ?? null),
    isDisputeFavorableClosure,
    stripe: {
      disputes: { retrieve: async (id) => ({ ...event.data.object, id, ...(disputeNow ? { status: disputeNow } : {}) }) },
      charges: { retrieve: async (id) => ({ ...charge, id }) },
      webhooks: {
        constructEvent() {
          return structuredClone(event);
        },
      },
    },
    stripeEventModeAllowed: (candidate, env) => env.VERCEL_ENV !== 'production'
      || candidate?.livemode === true,
    structuredClone,
  };

  const handler = vm.runInNewContext(`${executableHandler}\nhandler`, context);
  const req = {
    method: 'POST',
    headers: { 'stripe-signature': 'signed' },
  };
  const res = {
    body: null,
    headersSent: false,
    statusCode: null,
    status(statusCode) {
      this.statusCode = statusCode;
      return this;
    },
    json(body) {
      this.body = JSON.parse(JSON.stringify(body));
      this.headersSent = true;
      return this;
    },
  };

  return { calls, handler, mutations, req, res, alerts, forwarded, settledDisputes };
}

const paidEvent = {
  id: 'evt_vip_123', type: 'invoice.payment_succeeded', livemode: true,
  data: { object: { id: 'in_paid123', currency: 'usd', amount_paid: 2000, customer_email: 'sensitive@example.invalid',
    parent: { subscription_details: { subscription: 'sub_private', metadata: {
      user_id: 'private-owner', type: 'subscription', vip_tier: 'monthly',
    } } } } },
};
const acquired = { data: { claimed: true, state: 'processing' }, error: null };

test('a lost completion response cannot delete a committed event receipt', async () => {
  const h = makeHarness({ claimResult: acquired, committed: true,
    completionResult: new Error('response lost after commit'), eventOverride: paidEvent });
  await h.handler(h.req, h.res);
  assert.equal(h.res.statusCode, 500);
  assert.deepEqual(h.calls.at(-1).args, { p_event_id: 'evt_vip_123', p_error_code: 'completion:Error', p_deferred: false,
    p_stripe_invoice_id: 'in_paid123' });
  assert.equal(h.alerts[0].payload.stage, 'completion');
});

test('paid VIP failure is retryable with one stable alert identity and no raw payment data', async () => {
  const keys = new Set();
  for (const stage of ['claim','handler','handler']) {
    const h = makeHarness({ claimResult: stage === 'claim' ? new Error('offline') : acquired,
      eventOverride: paidEvent, dispatchFailure: new Error('private-database-error'),
      alertFailure: stage === 'claim' ? new Error('inbox offline') : null });
    await h.handler(h.req, h.res);
    assert.equal(h.res.statusCode, stage === 'claim' ? 503 : 500);
    assert.equal(h.calls.some(row => row.name === 'fail_stripe_webhook_event'), stage === 'handler');
    assert.doesNotMatch(JSON.stringify(h.calls), /private-database-error/, 'a provider message is never stored');
    assert.equal(h.alerts.length, 1);
    const [alert] = h.alerts;
    keys.add(alert.event_key);
    assert.equal(alert.severity, 'critical');
    assert.equal(alert.payload.stage, stage);
    assert.equal(alert.payload.invoice_id, 'in_paid123');
    assert.doesNotMatch(JSON.stringify(alert), /sensitive|private|@/);
  }
  assert.equal(keys.size, 1);
  const succeeded = makeHarness({ claimResult: acquired, eventOverride: paidEvent });
  await succeeded.handler(succeeded.req, succeeded.res);
  assert.equal(succeeded.res.statusCode, 200);
  assert.deepEqual(succeeded.alerts, []);
  for (const object of [
    { ...paidEvent.data.object, amount_paid: 0 }, { ...paidEvent.data.object, parent: null },
  ]) {
    const h = makeHarness({ claimResult: acquired, eventOverride: { ...paidEvent, data: { object } },
      dispatchFailure: new Error('failed') });
    await h.handler(h.req, h.res);
    assert.deepEqual(h.alerts, []);
  }
});

test('a stale failure leaves a successor lease intact', async () => {
  const h = makeHarness({ claimResult: acquired, elapsedMs: 300_001,
    dispatchFailure: new Error('timeout'), eventOverride: paidEvent });
  await h.handler(h.req, h.res);
  assert.equal(h.res.statusCode, 500);
  assert.ok(!h.calls.some(row => row.name === 'fail_stripe_webhook_event'));
});

paymentTest('VIP incidents use the designated operational inbox and check its receipt', async t => {
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'fixture';
  const posts = [];
  let ids = [7];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://vip-fixture.invalid/rest/v1/rpc/fn_record_operational_alerts');
    posts.push(JSON.parse(options.body).p_events[0]);
    return { ok: true, json: async () => ids };
  });
  const h = makeHarness({ claimResult: acquired, dispatchFailure: new Error('timeout'),
    eventOverride: paidEvent, recordAlert: recordOperationalAlerts });
  await h.handler(h.req, h.res);
  assert.equal(h.res.statusCode, 500);
  assert.equal(posts[0].alertname, 'StripeVipPaymentUnconfirmed');
  const source = webhookSource.slice(webhookSource.indexOf('async function emitStripeDisputeAlert('),
    webhookSource.indexOf('async function applyDiamondRefund('));
  const dispatch = vm.runInNewContext(source + '\nhandleDispute', {
    alertEventKey, recordOperationalAlerts, getSupabase: () => ({}),
    stripe: { disputes: { retrieve: async (id) => ({ id, charge: 'ch_vip', status: 'won', evidence_details: { due_by: 1800000000 } }) } },
    stripeObjectId: (value) => value,
    isDisputeFavorableClosure, isVipReversalHoldOpen,
    resolveStripeDisputeAlerts: (input) => resolveStripeDisputeAlerts({ ...input, findOpen: async () => [] }),
    reverseVipGift: async () => false, correlateDiamondPurchase: async () => null,
    correlateLifetimePurchase: async () => null,
    recordVipPromoReversal: async (_db, _stripe, charge, event, id) => {
      assert.equal(charge, 'ch_vip');
      assert.equal(id, 'dp_vip');
      return { reviewStatus: 'won' };
    },
  });
  const stale = { id: 'dp_vip', charge: 'ch_vip', status: 'under_review', evidence_details: { due_by: 1800000000 } };
  await dispatch(stale, 'charge.dispute.created');
  ids = [];
  await assert.rejects(dispatch({ ...stale, status: 'won' }, 'charge.dispute.closed'), /invalid receipt/);
  assert.equal(posts.length,3);
  for (const alert of posts) assert.equal(alert.payload.target_task_id, ALERT_TASK_ID);
  assert.equal(posts[1].alertname, 'StripeVipDisputeReview');
  assert.equal(posts[1].payload.evidence_due_by, null);
  assert.equal(posts[1].payload.dispute_status, 'won');
  assert.equal(posts[1].event_key, posts[2].event_key);
});

test('a production test-mode event is rejected before the claim or any mutation', async () => {
  const harness = makeHarness({
    claimResult: { data: { claimed: true, state: 'processing' }, error: null },
    eventLivemode: false,
    production: true,
  });

  await harness.handler(harness.req, harness.res);

  assert.equal(harness.res.statusCode, 400);
  assert.deepEqual(harness.res.body, { error: 'Webhook mode not accepted' });
  assert.deepEqual(harness.mutations, []);
  assert.deepEqual(harness.calls, []);
});

test('a signed event without a valid Stripe identity is rejected before mutation', async () => {
  const harness = makeHarness({
    claimResult: { data: { claimed: true, state: 'processing' }, error: null },
    eventId: null,
  });

  await harness.handler(harness.req, harness.res);

  assert.equal(harness.res.statusCode, 400);
  assert.deepEqual(harness.res.body, { error: 'Invalid webhook event' });
  assert.deepEqual(harness.mutations, []);
  assert.deepEqual(harness.calls, []);
});

test('claim errors fail closed before a paid-event handler can mutate state', async (t) => {
  await t.test('a returned database error responds with a retryable 503', async () => {
    const harness = makeHarness({
      claimResult: { data: null, error: new Error('claim database unavailable') },
    });

    await harness.handler(harness.req, harness.res);

    assert.equal(harness.res.statusCode, 503);
    assert.deepEqual(harness.res.body, { error: 'Webhook claim unavailable' });
    assert.deepEqual(harness.mutations, []);
    assert.deepEqual(harness.calls.map(({ name, kind }) => name || kind), [
      'claim_stripe_webhook_event',
    ]);
  });

  await t.test('a thrown database error responds with a retryable 503', async () => {
    const harness = makeHarness({ claimResult: new Error('claim transport unavailable') });

    await harness.handler(harness.req, harness.res);

    assert.equal(harness.res.statusCode, 503);
    assert.deepEqual(harness.mutations, []);
    assert.deepEqual(harness.calls.map(({ name, kind }) => name || kind), [
      'claim_stripe_webhook_event',
    ]);
  });
});

test('an unclaimed live event returns 409 without handler, completion, or release', async () => {
  const harness = makeHarness({
    claimResult: { data: { claimed: false, state: 'processing' }, error: null },
  });

  await harness.handler(harness.req, harness.res);

  assert.equal(harness.res.statusCode, 409);
  assert.deepEqual(harness.res.body, { received: false, processing: true });
  assert.deepEqual(harness.mutations, []);
  assert.deepEqual(harness.calls.map(({ name, kind }) => name || kind), [
    'claim_stripe_webhook_event',
  ]);
});

test('a completed duplicate returns 200 without handler, completion, or release', async () => {
  const harness = makeHarness({
    claimResult: { data: { claimed: false, state: 'done' }, error: null },
  });

  await harness.handler(harness.req, harness.res);

  assert.equal(harness.res.statusCode, 200);
  assert.deepEqual(harness.res.body, { received: true, duplicate: true });
  assert.deepEqual(harness.mutations, []);
  assert.deepEqual(harness.calls.map(({ name, kind }) => name || kind), [
    'claim_stripe_webhook_event',
  ]);
});

test('an acquired claim runs the handler and completes exactly once', async () => {
  const harness = makeHarness({
    claimResult: { data: { claimed: true, state: 'processing' }, error: null },
  });

  await harness.handler(harness.req, harness.res);

  assert.equal(harness.res.statusCode, 200);
  assert.deepEqual(harness.res.body, { received: true });
  assert.deepEqual(harness.mutations, ['checkout-completed']);
  assert.deepEqual(harness.calls.map(({ name, kind }) => name || kind), [
    'claim_stripe_webhook_event',
    'complete_stripe_webhook_event',
  ]);
});

test('explicit compatible completion results are accepted', async (t) => {
  for (const completion of [true, { completed: true }]) {
    await t.test(JSON.stringify(completion), async () => {
      const harness = makeHarness({
        claimResult: { data: { claimed: true, state: 'processing' }, error: null },
        completionResult: { data: completion, error: null },
      });

      await harness.handler(harness.req, harness.res);

      assert.equal(harness.res.statusCode, 200);
      assert.deepEqual(harness.mutations, ['checkout-completed']);
      assert.deepEqual(harness.calls.map(({ name, kind }) => name || kind), [
        'claim_stripe_webhook_event',
        'complete_stripe_webhook_event',
      ]);
    });
  }
});

test('unconfirmed completion results fail and are recorded on the acquired claim', async (t) => {
  for (const completion of [false, { completed: false }]) {
    await t.test(JSON.stringify(completion), async () => {
      const harness = makeHarness({
        claimResult: { data: { claimed: true, state: 'processing' }, error: null },
        completionResult: { data: completion, error: null },
      });

      await harness.handler(harness.req, harness.res);

      assert.equal(harness.res.statusCode, 500);
      assert.deepEqual(harness.res.body, { error: 'Webhook handler failed' });
      assert.deepEqual(harness.mutations, ['checkout-completed']);
      assert.deepEqual(harness.calls.map(({ name, kind }) => name || kind), [
        'claim_stripe_webhook_event',
        'complete_stripe_webhook_event',
        'fail_stripe_webhook_event',
      ]);
    });
  }
});

test('a failing refund is recorded, though it is not a paid checkout and raises no payment alert', async () => {
  // Until 2026-12-25 this path deleted the row, so nothing knew it had failed.
  const refund = { id: 'evt_refund_1', type: 'charge.refunded', livemode: true, data: { object: { id: 'ch_store1' } } };
  const h = makeHarness({ claimResult: acquired, eventOverride: refund,
    refundFailure: Object.assign(new Error('private detail'), { code: 'PGRST301' }) });
  await h.handler(h.req, h.res);
  assert.equal(h.res.statusCode, 500);
  assert.deepEqual(h.calls.at(-1).args, { p_event_id: 'evt_refund_1', p_error_code: 'handler:PGRST301', p_deferred: false,
    p_stripe_invoice_id: null });

  const deferred = makeHarness({ claimResult: acquired, eventOverride: refund,
    refundFailure: Object.assign(new Error('break'), { vipFreezeDeferred: true }) });
  await deferred.handler(deferred.req, deferred.res);
  assert.equal(deferred.res.statusCode, 503);
  assert.equal(deferred.calls.at(-1).args.p_deferred, true, 'a platform break is not a failure');
});

test('a Commander refund or dispute reaches Commander, and a store refund still reaches the store', async () => {
  const metadata = { app: 'club_commander', venue_id: '42', tier: 'club' };
  // What Stripe sends for a subscription charge: no metadata on the charge.
  const charge = { metadata: {}, customer: 'cus_room', currency: 'usd', amount: 29900, amount_refunded: 29900,
    payment_intent: 'pi_room', invoice: { id: 'in_room', subscription: 'sub_room', subscription_details: { metadata } } };
  const refund = { id: 'evt_refund_2', type: 'charge.refunded', livemode: true,
    data: { object: { object: 'charge', id: 'ch_room', metadata: {} } } };
  const h = makeHarness({ claimResult: acquired, eventOverride: refund, charge });
  await h.handler(h.req, h.res);
  assert.equal(h.res.statusCode, 200);
  assert.deepEqual(h.mutations, [], 'the store never sees it');
  assert.equal(h.forwarded.length, 1);
  assert.deepEqual([h.forwarded[0].venue_id, h.forwarded[0].type, h.forwarded[0].reversal.kind,
    h.forwarded[0].reversal.subscription_id, h.forwarded[0].reversal.amount_refunded_cents],
  [42, 'charge.refunded', 'refund', 'sub_room', 29900]);
  assert.equal('subscription' in h.forwarded[0] || 'invoice' in h.forwarded[0], false,
    'Commander must not read a reversal as a subscription or invoice change');

  const dispute = { id: 'evt_dispute_2', type: 'charge.dispute.created', livemode: true,
    data: { object: { object: 'dispute', id: 'dp_room', charge: 'ch_room', status: 'needs_response', metadata: {} } } };
  const d = makeHarness({ claimResult: acquired, eventOverride: dispute, charge });
  await d.handler(d.req, d.res);
  assert.equal(d.res.statusCode, 200);
  assert.deepEqual(d.mutations, []);
  assert.deepEqual([d.forwarded[0].reversal.dispute_id, d.forwarded[0].reversal.dispute_status], ['dp_room', 'needs_response']);
  assert.deepEqual(d.settledDisputes, [['dp_room', 'charge.dispute.created', 'club_commander']], 'a person still hears about it');

  // The same event, delivered after the dispute was won: Commander hears that it closed.
  const late = makeHarness({ claimResult: acquired, eventOverride: dispute, charge, disputeNow: 'won' });
  await late.handler(late.req, late.res);
  assert.deepEqual([late.forwarded[0].type, late.forwarded[0].reversal.dispute_status], ['charge.dispute.closed', 'won']);
  assert.deepEqual(late.settledDisputes, [['dp_room', 'charge.dispute.closed', 'club_commander']]);

  const store = makeHarness({ claimResult: acquired, eventOverride: refund,
    charge: { ...charge, invoice: { id: 'in_vip', subscription_details: { metadata: { type: 'subscription' } } } } });
  await store.handler(store.req, store.res);
  assert.deepEqual([store.mutations, store.forwarded], [['refund'], []]);
});
