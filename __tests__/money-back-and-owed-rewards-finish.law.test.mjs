// MONEY THAT COMES BACK, AND REWARDS THAT ARE OWED, REACH AN END (2026-12-25).
// Record: docs/changelog/2026-12-25-vip-money-events-reach-an-end.md. The
// database half runs in vip-paid-settlement.test.mjs on a real PostgreSQL, and
// the delivery half in marketplace-phase-7-webhook-claim-guard.test.mjs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import {
  PAID_CHECKOUT_UNCONFIRMED_ALERT, extractPaidNonVipStripeCheckout, isPaidStripeCheckoutAlreadySettled,
  isDisputeFavorableClosure, isVipReversalHoldOpen, paidCheckoutAlertKey, resolvePaidStripeCheckoutAlerts,
  resolveStripeDisputeAlerts, webhookFailureCode,
} from '../src/lib/store/vipPromoAwards.mjs';
import { alertEventKey } from '../src/lib/operationalAlerts.mjs';
import { REQUIRED_EVENTS, WEBHOOK_URL, ensureStripeWebhookEvents } from '../pages/api/store/webhooks/stripe-ensure.js';

const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const webhook = read('pages/api/store/webhooks/stripe.js');
const fn = (name, next) => webhook.slice(webhook.indexOf(`async function ${name}(`), webhook.indexOf(next));

const paidSession = (metadata) => ({ id: 'cs_live_1', mode: 'payment', payment_status: 'paid', amount_total: 2500,
  currency: 'usd', payment_intent: 'pi_1', metadata });
const table = (rows) => ({ from: (name) => ({ select() { return this; }, eq() { return this; },
  async maybeSingle() { return { data: rows[name] ?? null, error: null }; } }) });

test('the alert a paid checkout raises is the alert its refund closes, for every product', async () => {
  const ids = { diamonds: ['purchase_id', 'pack-1'], vip_lifetime: ['purchase_id', 'life-1'],
    vip_gift: ['gift_id', 'gift-1'], merchandise: ['order_id', 'order-1'] };
  for (const [product, [field, id]] of Object.entries(ids)) {
    const raised = extractPaidNonVipStripeCheckout({ id: 'evt_1', type: 'checkout.session.completed',
      data: { object: paidSession({ type: product, [field]: id }) } });
    assert.equal(raised.primaryKey, paidCheckoutAlertKey(product, id), product);
  }
  assert.throws(() => paidCheckoutAlertKey('diamond', 'pack-1'), /No paid checkout alert key/);

  // The Diamond refund itself, executed: it used to look for `diamonds:<id>`.
  const closed = [];
  const inbox = [{ id: 9, checkout_key: paidCheckoutAlertKey('diamonds', 'pack-1') }];
  const refund = vm.runInNewContext(fn('handleRefund', '\nconst COMMANDER_SOCIAL_UUID_RE') + '\nhandleRefund', {
    getSupabase: () => table({ diamond_purchases: { id: 'pack-1' } }), stripe: {}, paidCheckoutAlertKey,
    reverseVipGift: async () => false, applyDiamondRefund: async () => ({ success: true }),
    resolvePaidStripeCheckoutAlerts: (input) => resolvePaidStripeCheckoutAlerts({ ...input,
      findOpen: async ({ field, value }) => inbox.filter((row) => row[field] === value).map((row) => row.id),
      record: async (rows) => { closed.push(...rows); return rows; } }),
  });
  await refund({ id: 'ch_1', payment_intent: 'pi_1', amount: 2500, amount_refunded: 2500, currency: 'usd' }, 'evt_refund');
  assert.deepEqual(closed.map((row) => [row.alertname, row.status, ...row.payload.resolves_event_ids]),
    [[PAID_CHECKOUT_UNCONFIRMED_ALERT, 'resolved', 9]]);
});

test('a paid Diamond pack the database refuses to settle is a critical alert, never a silent 200', async () => {
  const raised = [];
  const run = (record) => vm.runInNewContext(
    fn('handleCheckoutCompleted', '\nasync function closeExpiredPendingRow(')
    + fn('alertPaidNonVipCheckoutFailure', '\nexport async function confirmVerifiedVipCheckoutSession(')
    + '\nhandleCheckoutCompleted', {
      console: { error() {}, warn() {}, info() {} }, settleVipGift: async () => false,
      getSupabase: () => ({ ...table({ diamond_purchases: { status: 'pending', stripe_checkout_session_id: 'cs_live_1' } }),
        rpc: async () => ({ data: { success: false, error: 'settlement_refused', refused_by: 'DR8' }, error: null }) }),
      extractPaidNonVipStripeCheckout, isPaidStripeCheckoutAlreadySettled, alertEventKey,
      PAID_CHECKOUT_UNCONFIRMED_ALERT, recordOperationalAlerts: record,
    });
  const session = paidSession({ type: 'diamonds', purchase_id: 'pack-1' });
  await run(async ([alert]) => { raised.push(alert); return [1]; })(session, 'evt_paid');
  assert.equal(raised.length, 1);
  assert.deepEqual([raised[0].severity, raised[0].status, raised[0].payload.checkout_key, raised[0].payload.stage],
    ['critical', 'firing', 'diamond:pack-1', 'settlement_refused']);
  await assert.rejects(run(async () => { throw new Error('inbox offline'); })(session, 'evt_paid'),
    /could not be reported/, 'an unreported refusal fails the event, so Stripe sends it again');
});

test('every event the webhook acts on is an event the endpoint is told to send', () => {
  const body = webhook.slice(webhook.indexOf('} else switch (event.type) {'), webhook.indexOf('\nasync function alertPaidVipFailure('));
  const handled = [...body.matchAll(/case '([a-z_.]+)'/g)].map((match) => match[1]);
  assert.deepEqual([...REQUIRED_EVENTS].sort(), handled.sort());
  assert.ok(handled.includes('charge.dispute.funds_reinstated'));
});

test('the daily VIP job makes Stripe send every handled event, and nobody has to remember to', async () => {
  const endpoint = { id: 'we_1', url: WEBHOOK_URL, status: 'enabled',
    enabled_events: ['customer.created', ...REQUIRED_EVENTS.filter((e) => e !== 'charge.dispute.funds_reinstated')] };
  const updates = [];
  const stripe = { webhookEndpoints: { list: async () => ({ data: [endpoint] }),
    update: async (id, patch) => { updates.push(id); Object.assign(endpoint, patch); return endpoint; } } };
  const first = await ensureStripeWebhookEvents(stripe);
  assert.deepEqual([first.changed, first.added], [true, ['charge.dispute.funds_reinstated']]);
  assert.ok(endpoint.enabled_events.includes('customer.created'), 'an event somebody else added stays');
  assert.equal((await ensureStripeWebhookEvents(stripe)).changed, false);
  assert.deepEqual(updates, ['we_1']);
  endpoint.url = 'https://elsewhere.example/hook';
  assert.equal((await ensureStripeWebhookEvents(stripe)).error, 'endpoint_missing');

  const job = read('pages/api/cron/vip-stipend.js');
  assert.ok(job.indexOf('await ensureStripeWebhookEvents(') > job.indexOf('await redriveOwedVipRenewalChips('),
    'checked after every reward, so it can never cost one');
  assert.match(job, /if \(stripeEventsError\) \{\s+return res\.status\(500\)/);
});

// One dispute through the webhook, against an inbox that remembers.
function disputeDesk({ holdOpen = false, correlated = false, diamond = null, lifetime = null, gift = false } = {}) {
  const inbox = [];
  const effects = [];
  const state = { holdOpen };
  const record = async (rows) => {
    for (const row of rows) {
      if (row.status === 'resolved') {
        for (const id of row.payload.resolves_event_ids) inbox[id - 1].open = false;
      } else inbox.push({ open: true, name: row.alertname, dispute: row.payload.dispute_id });
    }
    return rows.map((_, index) => index + 1);
  };
  const dispatch = vm.runInNewContext(webhook.slice(webhook.indexOf('async function emitStripeDisputeAlert('),
    webhook.indexOf('async function applyDiamondRefund(')) + '\nhandleDispute', {
    console: { error() {}, warn() {}, info() {} }, alertEventKey, recordOperationalAlerts: record,
    stripe: { disputes: { retrieve: async (id) => ({ id, charge: 'ch_1', amount: 2500, status: state.status }) } },
    stripeObjectId: (value) => (typeof value === 'string' ? value : value?.id ?? null),
    lifetimePurchaseChargeAmount: async () => 50000,
    applyLifetimeReversal: async (_id, change) => { effects.push(change.event); },
    getSupabase: () => ({ rpc: async (_name, args) => { effects.push(args.p_event); return { data: { success: true }, error: null }; }, from: () => ({ select() { return this; }, eq() { return this; },
      async limit() { return { data: state.holdOpen ? [{ id: 1 }] : [], error: null }; } }) }),
    isDisputeFavorableClosure, isVipReversalHoldOpen,
    resolveStripeDisputeAlerts: (input) => resolveStripeDisputeAlerts({ ...input, record,
      findOpen: async ({ alertname, field, value }) => inbox.flatMap((row, index) => (
        row.open && field === 'dispute_id' && row.name === alertname && row.dispute === value ? [index + 1] : [])) }),
    reverseVipGift: async (_db, _stripe, _dispute, event) => gift && (effects.push(event), true),
    correlateDiamondPurchase: async () => diamond,
    correlateLifetimePurchase: async () => lifetime, reconcileWonVipPromoDispute: async () => true,
    recordVipPromoReversal: async (_db, _stripe, _charge, _event, id) => (!correlated ? false
      : state.status === 'won' ? { reviewStatus: 'won', invoiceId: 'in_1' } : { invoiceId: 'in_1', id }),
  });
  return {
    state,
    send: (type, status, id = 'dp_1') => {
      state.status = status;
      return dispatch({ id, charge: 'ch_1', status }, `charge.dispute.${type}`);
    },
    // Stripe delivers an event written before the dispute reached `now`.
    late: (type, now, id = 'dp_1') => {
      state.status = now;
      return dispatch({ id, charge: 'ch_1', status: 'needs_response' }, `charge.dispute.${type}`);
    },
    effects,
    open: (id = 'dp_1') => inbox.filter((row) => row.open && row.dispute === id).map((row) => row.name),
  };
}

test('a dispute that ends closes every alert it opened, and no other dispute\'s', async () => {
  for (const end of ['lost', 'won', 'warning_closed']) {
    const desk = disputeDesk();
    await desk.send('created', 'needs_response', 'dp_other');
    await desk.send('created', 'needs_response');
    await desk.send('funds_withdrawn', 'under_review');
    assert.deepEqual(desk.open(), ['StripeChargeDisputeCreated', 'StripeChargeDisputeUpdated']);
    await desk.send('closed', end);
    assert.deepEqual(desk.open(), [], end);
    assert.deepEqual(desk.open('dp_other'), ['StripeChargeDisputeCreated']);
  }
});

test('a won VIP chargeback stays a review until its money is back, then closes', async () => {
  const desk = disputeDesk({ holdOpen: true, correlated: true });
  await desk.send('funds_withdrawn', 'under_review');
  await desk.send('closed', 'won');
  assert.deepEqual(desk.open(), ['StripeVipDisputeReview'], 'the rewards are still held');
  desk.state.holdOpen = false;
  await desk.send('funds_reinstated', 'won');
  assert.deepEqual(desk.open(), []);
});

test('a dispute event that arrives after the win takes nothing back and opens no alert', async () => {
  const won = { diamond: 'charge.dispute.closed:won', lifetime: 'dispute_closed_won', gift: 'charge.dispute.closed' };
  for (const [product, effect] of Object.entries(won)) {
    for (const end of ['won', 'warning_closed', 'prevented']) {
      for (const type of ['created', 'funds_withdrawn']) {
        const desk = disputeDesk({ [product]: 'purchase-1' });
        await desk.late(type, end);
        assert.deepEqual([desk.effects, desk.open()], [[effect], []], `${product} ${type} after ${end}`);
      }
    }
    // Still open, or lost: the event does what it always did.
    const desk = disputeDesk({ [product]: 'purchase-1' });
    await desk.late('funds_withdrawn', 'under_review');
    await desk.late('funds_withdrawn', 'lost');
    assert.ok(desk.effects.length === 2 && desk.effects.every((e) => /funds_withdrawn$/.test(e)), product);
  }
  const relay = webhook.slice(webhook.indexOf('const commanderEvent ='), webhook.indexOf('} else switch (event.type)'));
  assert.match(relay, /commanderReversalEvent\(stripe, await disputeEventNow\(event\)\)/);
  assert.match(relay, /settleStripeDisputeAlerts\(commanderEvent\.data\.object, commanderEvent\.type/);
});

test('an unreadable or different dispute changes nothing and is sent again', async () => {
  const run = (retrieve) => vm.runInNewContext(fn('currentStripeDispute', '\n// Any event of a dispute that has ended')
    + '\ncurrentStripeDispute', { stripe: { disputes: { retrieve } }, stripeObjectId: (value) => value ?? null });
  await assert.rejects(run(async () => { throw new Error('offline'); })({ id: 'dp_1', charge: 'ch_1' }), /offline/);
  for (const answer of [{ id: 'dp_2', charge: 'ch_1', status: 'won' }, { id: 'dp_1', charge: 'ch_9', status: 'won' }, { id: 'dp_1', charge: 'ch_1' }]) {
    await assert.rejects(run(async () => answer)({ id: 'dp_1', charge: 'ch_1' }), /different dispute/);
  }
});

test('a failed payment event names its invoice, and an event about anything else names none', () => {
  const name = vm.runInNewContext(webhook.slice(webhook.indexOf('function failedVipInvoiceId('), webhook.indexOf('\nasync function alertPaidVipFailure('))
    + '\nfailedVipInvoiceId', { stripeObjectId: (value) => (typeof value === 'string' ? value : value?.id ?? null) });
  assert.equal(name({ type: 'invoice.payment_succeeded', data: { object: { id: 'in_1' } } }), 'in_1');
  assert.equal(name({ type: 'checkout.session.completed', data: { object: { id: 'cs_1', invoice: 'in_2' } } }), 'in_2');
  assert.equal(name({ type: 'customer.subscription.updated', data: { object: {} } }, { invoice: { id: 'in_3' } }), 'in_3');
  // A cancellation that failed must be sent again, however settled its last invoice is.
  for (const type of ['customer.subscription.updated', 'customer.subscription.deleted', 'charge.refunded']) {
    assert.equal(name({ type, data: { object: { id: 'x', object: 'subscription', latest_invoice: 'in_4', invoice: 'in_4' } } }), null, type);
  }
});

test('a stored failure is a short code and never a message', () => {
  assert.equal(webhookFailureCode(Object.assign(new Error('jane@example.invalid'), { code: '40P01' })), 'handler:40P01');
  assert.equal(webhookFailureCode(new TypeError('secret'), 'completion'), 'completion:TypeError');
  assert.equal(webhookFailureCode({ code: 'x'.repeat(200) + ' <script>' }).length, 80);
});

// The platform is in its break for five minutes (longer when a cutover runs
// long) at 1, 4, 7 and 10 o'clock, morning and evening, Chicago time.
const BREAK_HOURS = [1, 4, 7, 10, 13, 16, 19, 22];
const inBreak = (minuteOfDay) => BREAK_HOURS.some((hour) => minuteOfDay >= hour * 60 - 2 && minuteOfDay < hour * 60 + 15);
function chicagoMinute(row, day) {
  if (row.timezone === 'America/Chicago') return row.hour * 60 + row.minute;
  assert.ok(!row.timezone, 'only UTC or Chicago time is understood here');
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' })
    .formatToParts(new Date(`${day}T${String(row.hour).padStart(2, '0')}:${String(row.minute).padStart(2, '0')}:00Z`));
  const part = (type) => Number(parts.find((p) => p.type === type).value);
  return part('hour') * 60 + part('minute');
}

test('the daily retry of owed VIP rewards never lands in a platform break, winter or summer', () => {
  const rows = [...read('scripts/openclaw-cron-dispatcher.py').matchAll(/^\s*\('\/api\/cron\/vip-stipend',\s*dict\(([^)]*)\)\)/gm)];
  assert.equal(rows.length, 1, 'one schedule');
  const row = Object.fromEntries(rows[0][1].split(',').map((pair) => pair.trim().split('='))
    .map(([key, value]) => [key, /^\d+$/.test(value) ? Number(value) : value.replace(/'/g, '')]));
  const days = ['2027-01-15', '2027-03-13', '2027-03-14', '2027-07-15', '2027-11-07', '2027-12-01'];
  for (const day of days) assert.equal(inBreak(chicagoMinute(row, day)), false, day);
  // The old schedule, 09:00 UTC, was safe in January and refused all summer.
  const old = { hour: 9, minute: 0 };
  assert.deepEqual(days.map((day) => inBreak(chicagoMinute(old, day))), [false, false, true, true, false, false]);
});
