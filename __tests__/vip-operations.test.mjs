import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { vipReport, validVipLookup, loadVipOperations } from '../src/lib/admin/vipOperations.mjs';

const user = '11111111-1111-4111-8111-111111111111';
const sub = 'sub_PRIVATE1';
const order = '99999999-1111-4111-8111-111111111111';
const customer = 'cus_PRIVATE2';
const january = Date.UTC(2026, 0, 1) / 1000;
const february = Date.UTC(2026, 1, 1) / 1000;
const march = Date.UTC(2026, 2, 1) / 1000;
const metadata = { user_id: user, type: 'subscription', vip_tier: 'monthly', vip_intro_offer: 'first_month_1usd',
  vip_acquisition_source: 'reddit', checkout_intent_hash: 'PRIVATE', checkout_request_id: 'PRIVATE' };

function purchase(first) {
  const id = 'in_PRIVATE' + (first ? '000000000001' : '000000000002');
  const amount = first ? 100 : 2000;
  const period = first ? { start: january, end: february } : { start: february, end: march };
  return {
    id, created: period.start, paid: true, status: 'paid', amount_paid: amount, currency: 'usd', customer,
    payment_intent: 'pi_PRIVATE', billing_reason: first ? 'subscription_create' : 'subscription_cycle',
    lines: { data: [{ type: 'subscription', period }] },
    subscription: { id: sub, customer, metadata: { ...metadata }, items: { data: [{ price: { unit_amount: 2000 } }] } },
    charge: { id: 'ch_PRIVATE', status: 'succeeded', currency: 'usd', paid: true, captured: true, customer,
      invoice: id, payment_intent: 'pi_PRIVATE', amount, amount_captured: amount, amount_refunded: 0,
      disputed: false, balance_transaction: { currency: 'usd', fee: first ? 33 : 88 } }
  };
}

function fixture() {
  const first = purchase(true);
  const second = purchase(false);
  const activeUntil = new Date(march * 1000).toISOString();
  const award = { user_id: user, stripe_subscription_id: sub, reversed_at: null };
  return {
    now: Date.UTC(2026, 1, 4), invoices: [second, first, first],
    subscriptions: [{ id: order, user_id: user, stripe_subscription_id: sub, stripe_customer_id: customer,
      tier: 'monthly', price_usd: 20, current_period_end: activeUntil, status: 'active' }],
    profiles: [{ id: user, username: 'SamplePlayer', is_vip: true, vip_expires_at: activeUntil }],
    sessions: [{ id: 'cs_live_PRIVATE123456789ABC', created: january, subscription: sub, mode: 'subscription',
      payment_status: 'paid', status: 'complete', customer, metadata: { ...metadata }, currency: 'usd',
      amount_total: 100, invoice: first.id }],
    signup: [{ ...award, stripe_invoice_id: first.id, amount_paid_cents: 100, chips_status: 'granted',
      chips_detail: { amount: 25, success: true }, diamonds_status: 'granted', diamonds: 500 }],
    renewal: [{ ...award, stripe_invoice_id: second.id, amount_paid_cents: 2000, status: 'awarded',
      chips: 20, diamonds: 500, stipend_reference_id: 'PRIVATE' }],
    grants: [{ invoice: first.id, amount: 25, used: 15 }]
  };
}

test('paid invoices count once, retention waits for maturity, unrelated activity never counts as a renewal', () => {
  const input = fixture();
  const report = vipReport(input);
  assert.deepEqual([report.invoices, report.gross, report.fees, report.net, report.mrr], [2, 2100, 121, 1979, 2000]);
  assert.deepEqual([report.chips, report.diamonds, report.used, report.linked], [45, 1000, 15, 25]);
  assert.deepEqual(report.renewal, [1, 1]);
  assert.equal(report.delivered, 1);
  assert.deepEqual(report.months[0].retained, [[1, 1], [0, 0], [0, 0], [0, 0], [0, 0]]);
  assert.equal(report.channels[0].label, 'reddit');
  assert.doesNotMatch(JSON.stringify(report), /PRIVATE|SamplePlayer|11111111/);
  input.invoices.shift();
  assert.deepEqual(vipReport(input).renewal, [0, 1]);
  input.now = Date.UTC(2026, 0, 4);
  assert.deepEqual(vipReport(input).renewal, [0, 0]);
});

test('provider reversals and missing evidence never masquerade as delivery or new grant instructions', () => {
  const input = fixture();
  const [renewal, first] = input.invoices;
  first.charge.amount_refunded = 100;
  renewal.charge.amount_refunded = 300;
  input.reused = new Set([first.id]);
  input.query = '123456789ABC';
  input.signup[0].reversed_at = '2026-01-01';
  let report = vipReport(input);
  assert.deepEqual([report.net, report.refunds, report.refunded, report.members], [1579, 400, 2, 0]);
  assert.deepEqual([report.delivered, report.chips, report.diamonds, report.linked], [0, 0, 0, 0]);
  assert.deepEqual(report.results.payments.map(row => row.outcome), ['Reuse Refunded', 'Partial Refund']);
  assert.deepEqual(report.alerts.map(row => row.issues), [['Reversal With Award']]);
  first.charge.amount_refunded = 0;
  input.reused.clear();
  renewal.charge.disputed = true;
  report = vipReport(input);
  assert.equal(report.disputed, 1);
  assert.equal(report.net, null);
  assert.equal(report.delivered, 0);
  assert.deepEqual(report.alerts[0].issues, ['Reversed Award']);
  first.charge.balance_transaction = null;
  renewal.charge.customer = 'cus_other';
  report = vipReport(input);
  assert.equal(report.fees, null);
  assert.equal(report.unverifiable, 1);
  first.charge.captured = false;
  assert.deepEqual(vipReport(input).unmatched, ['123456789ABC']);
  assert.equal(report.invoices, 1);
});

test('missing intro and renewal, wrong owner, blocked and incomplete awards are visible', () => {
  const input = fixture();
  const missing = vipReport({ ...input, signup: [], renewal: [] });
  assert.deepEqual(missing.alerts.map(row => row.issues), [['Missing Award'], ['Missing Award']]);
  input.signup[0].user_id = 'other';
  input.renewal[0].diamonds = 0;
  const mismatch = vipReport(input);
  assert.deepEqual(mismatch.alerts.map(row => row.issues), [['Award Mismatch'], ['Check Diamonds']]);
  input.signup[0].user_id = user;
  input.signup[0].chips_status = 'phone_not_verified';
  assert.deepEqual(vipReport(input).alerts[0].issues, ['Verify Phone']);
  input.signup[0].chips_status = 'waiting_for_club_join';
  assert.deepEqual(vipReport(input).alerts[0].issues, ['Join Club']);
  input.profiles[0].is_vip = false;
  assert.ok(vipReport(input).alerts[1].issues.includes('Check VIP Access'));
});

test('support requires one exact match, strips provider ids, and never interprets user metadata as a label', () => {
  const input = fixture();
  input.invoices[1].subscription.metadata.vip_acquisition_source = 'PRIVATE';
  for (const query of [order, 'sampleplayer', '123456789ABC', '000000000001']) {
    const report = vipReport({ ...input, query });
    assert.equal(report.results.name, 'SamplePlayer');
    assert.equal(report.channels[0].label, 'Other');
    assert.doesNotMatch(JSON.stringify(report), /PRIVATE|11111111/);
  }
  assert.equal(vipReport({ ...input, query: 'sample%' }).results, null);
  input.profiles.push({ id: 'other', username: '123456789ABC' });
  const conflicted = vipReport({ ...input, query: '123456789ABC' });
  assert.equal(conflicted.ambiguous, true);
  assert.equal(conflicted.results, null);
  for (const bad of [null, {}, [], true, 'a'.repeat(129), 'name\n']) assert.equal(validVipLookup(bad), false);
});

test('current membership and cancellation reasons are separate from paid retention', () => {
  const input = fixture();
  Object.assign(input.subscriptions[0], { cancel_at_period_end: true, cancel_reason: 'too_expensive' });
  input.subscriptions.push({ status: 'expired' }, { status: 'past_due' }, { status: 'canceled', cancel_reason: 'PRIVATE' });
  const report = vipReport(input);
  assert.deepEqual(report.statuses, { Active: 1, Expired: 1, 'Past Due': 1, Canceled: 1 });
  assert.deepEqual(report.cancellations, { too_expensive: 1, Other: 1 });
  assert.equal(report.mrr, 0);
  assert.equal(report.canceling, 1);
  assert.deepEqual(report.renewal, [1, 1]);
});

test('read-only provider loading uses verified refunds, linked grants and fails closed on lost records', async() => {
  const input = fixture();
  const [second, first] = input.invoices;
  first.charge.amount_refunded = 100;
  first.subscription.status = 'canceled';
  const rows = {
    vip_subscriptions: input.subscriptions, profiles: input.profiles, vip_signup_promo_awards: [],
    vip_renewal_promo_awards: [{ ...input.renewal[0], op_id: 'op' }],
    chip_ledger: [{ id: 'ledger', status: 'posted', category: 'promo', correlation_id: 'op' }],
    ca_promo_play_through_grants: [{ source_ledger_id: 'ledger', user_id: user, amount: '20', remaining: '8' }]
  };
  const db = { from: table => ({
    select() { return this }, eq() { return this }, gte() { return this }, ilike() { return this },
    in() { return this }, like() { return this }, order() { return this }, limit() { return this },
    abortSignal() { return { data: rows[table], count: 12 } }
  }) };
  const list = items => ({ list: () => ({ autoPagingToArray: async() => items }) });
  const stripe = {
    invoices: { ...list([second, first]), retrieve: async() => first }, checkout: { sessions: list(input.sessions) },
    refunds: { list: async() => ({ has_more: false, data: [{ status: 'succeeded', currency: 'usd', amount: 100, charge: first.charge.id,
      metadata: { stripe_invoice_id: first.id, stripe_subscription_id: sub, smarter_poker_reason: 'vip_intro_card_reused' } }] }) }
  };
  const report = await loadVipOperations({ db, stripe, now: input.now });
  assert.deepEqual([report.reused, report.refunded, report.used, report.linked], [1, 1, 12, 20]);
  rows.vip_subscriptions = null;
  await assert.rejects(loadVipOperations({ db, stripe }), /Unavailable/);
});

test('operator shell reaches a rate limited MFA-only non-cacheable endpoint', () => {
  const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  assert.match(read('src/components/admin/OperatorConsoleShell.jsx'), /\/admin\/vip-operations/);
  const api = read('pages/api/admin/vip-operations.js');
  assert.match(api, /withAdminSecondFactor\(handler,\s*\{\s*secondFactor:\s*'all'\s*\}\)/);
  assert.match(api, /private, no-store/);
  assert.match(api, /applyRateLimit\(req/);
  assert.match(read('pages/admin/vip-operations.js'), /adminFetch\('\/api\/admin\/vip-operations'/);
});
