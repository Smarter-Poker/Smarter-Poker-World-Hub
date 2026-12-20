import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { paymentTest } from './helpers/vip-payment-fixtures.mjs';
import vm from 'node:vm';
import { vipSummaryCsv } from '../src/lib/admin/vipOperationsReview.mjs';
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
    payment_intent: first ? 'pi_PRIVATE1' : 'pi_PRIVATE2', billing_reason: first ? 'subscription_create' : 'subscription_cycle',
    status_transitions: { paid_at: period.start },
    lines: { has_more: false, data: [{ type: 'subscription', period, subscription: sub, quantity: 1,
      proration: false, amount: 2000, price: { id: 'price_month', unit_amount: 2000, currency: 'usd',
        recurring: { interval: 'month', interval_count: 1 } } }] },
    subscription: { id: sub, customer, metadata: { ...metadata }, items: { data: [{ price: { unit_amount: 2000 } }] } },
    charge: { id: first ? 'ch_PRIVATE1' : 'ch_PRIVATE2', status: 'succeeded', currency: 'usd', paid: true, captured: true, customer,
      invoice: id, payment_intent: first ? 'pi_PRIVATE1' : 'pi_PRIVATE2', amount, amount_captured: amount, amount_refunded: 0,
      disputed: false, balance_transaction: { currency: 'usd', fee: first ? 33 : 88 } }
  };
}

function fixture() {
  const first = purchase(true);
  const second = purchase(false);
  const activeUntil = new Date(march * 1000).toISOString();
  const award = { user_id: user, stripe_subscription_id: sub, reversed_at: null, postedChips: 1, postedDiamonds: 1 };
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

paymentTest('read-only provider loading uses verified refunds, linked grants and fails closed on lost records', async() => {
  const input = fixture();
  const [second, first] = input.invoices;
  first.charge.amount_refunded = 100;
  first.subscription.status = 'canceled';
  const rows = {
    vip_subscriptions: input.subscriptions, profiles: input.profiles, vip_signup_promo_awards: [],
    vip_renewal_promo_awards: [{ ...input.renewal[0], op_id: 'op' }],
    chip_ledger: [{ id: 'ledger', status: 'posted', category: 'promo', correlation_id: 'op',
      to_type: 'player_wallet', to_entity_id: user, amount: '20' }],
    diamond_transactions: [{ user_id: user, reference_id: 'PRIVATE', amount: 500, transaction_type: 'vip_stipend' }],
    ca_promo_play_through_grants: [{ source_ledger_id: 'ledger', user_id: user, amount: '20', remaining: '8' }]
  };
  const db = { from: table => ({
    select() { return this }, eq() { return this }, gte() { return this }, ilike() { return this },
    in() { return this }, like() { return this }, order() { return this }, limit() { return this },
    abortSignal() { return { data: rows[table], count: 12 } }
  }) };
  const list = items => ({ list: () => ({ autoPagingToArray: async() => items }) });
  const stripe = {
    invoices: { list: ({ expand }) => {
      assert.ok(expand.includes('data.payment_intent.latest_charge.balance_transaction'));
      return list([second, first]).list();
    }, retrieve: async() => first }, checkout: { sessions: list(input.sessions) },
    refunds: { list: async() => ({ has_more: false, data: [{ status: 'succeeded', currency: 'usd', amount: 100, charge: first.charge.id,
      metadata: { stripe_invoice_id: first.id, stripe_subscription_id: sub, smarter_poker_reason: 'vip_intro_card_reused' } }] }) }
  };
  const report = await loadVipOperations({ db, stripe, now: input.now });
  assert.deepEqual([report.reused, report.refunded, report.used, report.linked], [1, 1, 12, 20]);
  assert.equal(report.diamonds, 500);
  assert.equal(report.signals, null);
  const original = { ...second };
  const intent = { id: second.payment_intent, invoice: second.id, livemode: false,
    latest_charge: { ...second.charge, livemode: false } };
  Object.assign(second, { payment_intent: intent, charge: null, livemode: false });
  const recovered = await loadVipOperations({ db, stripe, now: input.now });
  assert.deepEqual([recovered.gross, recovered.unverifiable, recovered.diamonds], [2100, 0, 500]);
  intent.invoice = 'in_foreign';
  const foreign = await loadVipOperations({ db, stripe, now: input.now });
  assert.deepEqual([foreign.gross, foreign.unverifiable, foreign.diamonds], [100, 1, 0]);
  Object.assign(second, original);
  assert.equal(report.review.support, null);
  assert.equal(report.capped, true);
  rows.marketplace_funnel_events = [
    { session_id: 'PRIVATE', event_name: 'store_checkout_started' },
    { session_id: 'PRIVATE', event_name: 'store_checkout_started' },
    { session_id: 'PRIVATE', event_name: 'store_checkout_session_created' },
    { session_id: 'different', event_name: 'store_checkout_complete' }
  ];
  rows.live_help_tickets = [];
  rows.diamond_transactions.push({ ...rows.diamond_transactions[0] });
  rows.chip_ledger[0].to_entity_id = 'wrong-owner';
  const rejected = await loadVipOperations({ db, stripe, now: input.now });
  assert.equal(rejected.capped, false);
  assert.deepEqual(rejected.signals, { started: 1, created: 1, completed: 0, canceled: 0, failed: 0 });
  assert.deepEqual([rejected.diamonds, rejected.chips, rejected.linked], [0, 0, 0]);
  assert.ok(rejected.alerts.some(row => row.issues.includes('Duplicate Wallet Credits')));
  input.sessions.push({ ...input.sessions[0], id: 'cs_OTHER' });
  const ambiguous = await loadVipOperations({ db, stripe, now: input.now });
  assert.deepEqual([ambiguous.reused, ambiguous.refunded, ambiguous.unmatched.length], [0, 1, 2]);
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

test('independent journals reveal orphaned, duplicate and shared award evidence without inventing credits', () => {
  const input = fixture();
  const orphan = { ...input.renewal[0], stripe_invoice_id: 'in_PRIVATE000000000003', stipend_reference_id: 'other-month', created_at: '2026-01-15' };
  input.renewal.push(orphan);
  input.signup.push({ ...input.signup[0] });
  const result = vipReport({ ...input, query: '000000000003' });
  assert.equal(result.review.orphans, 1);
  assert.equal(result.review.duplicates, 1);
  assert.equal(result.results.name, 'SamplePlayer');
  assert.equal(result.delivered, 0);
  assert.equal(result.chips, 20);
  assert.equal(result.diamonds, 500);
  assert.deepEqual(result.review.queue.map(issue => issue.reason),
    ['Award Without Verified Payment', 'Duplicate Award Evidence']);
  const partial = vipReport({ ...input, partial: { invoices: true } });
  assert.equal(partial.review.orphans, null);
  assert.ok(partial.review.queue.some(row => row.reason === 'Invoice Outside Verified History'));
  input.signup.pop();
  input.renewal[0].op_id = orphan.op_id = 'shared';
  const shared = vipReport(input);
  assert.equal(shared.review.duplicates, 2);
  assert.equal(shared.chips, 25);
});

test('review sorts severity then source age, scopes events to one account and gives no false receipts', () => {
  const input = fixture();
  input.signup[0].chips_status = 'phone_not_verified';
  input.renewal = [];
  input.sessions[0].customer = 'unrelated';
  input.support = [
    { user_id: user, created_at: '2026-01-16', status: 'open', subject: 'PRIVATE' },
    { user_id: 'someone', created_at: '2026-01-20', status: 'resolved', resolved_at: '2026-01-22' }
  ];
  const overview = vipReport(input);
  assert.deepEqual(overview.review.timeline, []);
  assert.equal(overview.review.verifiedCheckouts, 0);
  assert.equal(overview.review.queue[0].reason, 'Checkout Without Verified Invoice');
  assert.equal(overview.review.queue[1].reason, 'Missing Award');
  assert.equal(overview.review.queue[2].severity, 'Player Step');
  assert.equal(overview.review.supportOpen, 1);
  const lookup = vipReport({ ...input, query: 'sampleplayer' });
  assert.equal(lookup.review.timeline.filter(item => item.label.includes('Support')).length, 1);
  assert.doesNotMatch(JSON.stringify(lookup), /PRIVATE|someone/);
});

test('open invoices and retries are measured separately from verified charges and cash by month', () => {
  const input = fixture();
  input.invoices[0].attempt_count = 2;
  const unpaid = { ...input.invoices[0], status: 'open', paid: false, id: 'in_PRIVATE000000000003',
    attempted: true, amount_paid: 0, amount_remaining: 1500 };
  input.invoices.push(unpaid, { ...unpaid, id: 'in_WRITEOFF', status: 'uncollectible' });
  input.renewal[0].created_at = '2026-02-01T00:00:07Z';
  const { review } = vipReport(input);
  assert.equal(review.outstanding, 1500);
  assert.equal(review.failedAttempts, 2);
  assert.equal(review.uncollectible, 1);
  assert.equal(review.recovered, 1);
  assert.equal(review.p95RecordSeconds, 7);
  assert.deepEqual(review.cash.map(row => [row.month, row.net]), [['2026-02', 1912], ['2026-01', 67]]);
  assert.equal(vipReport({ ...input, now: Date.UTC(2026, 1, 27) }).review.renewalDue, 1);
  assert.equal(vipReport({ ...input, now: Date.UTC(2026, 2, 1) }).review.overdue, 1);
});

test('expired and later paid attempts are joined by account, never credited to an arbitrary campaign', () => {
  const input = fixture();
  const expired = { ...input.sessions[0], id: 'cs_expired', expires_at: january - 60,
    status: 'expired', payment_status: 'unpaid', metadata: { ...metadata, vip_acquisition_source: '=PRIVATE' } };
  input.sessions.push(expired, expired);
  const report = vipReport(input);
  assert.equal(report.review.recoveredCheckouts, 1);
  assert.equal(report.attempts, 2);
  assert.equal(report.review.distinctStarters, 1);
  assert.deepEqual(report.review.funnel.map(row => [row.source, row.paid, row.expired]), [['reddit', 1, 0], ['Unknown', 0, 1]]);
  assert.doesNotMatch(JSON.stringify(report), /PRIVATE/);
});

test('aggregate CSV never serializes search results, references or executable spreadsheet cells', () => {
  const report = vipReport({ ...fixture(), query: 'sampleplayer' });
  report.mode = 'test';
  report.net = '=HYPERLINK("unsafe")';
  report.chips = '\r\n+99';
  const csv = vipSummaryCsv(report);
  assert.match(csv, /net_cents,unknown\r\n/);
  assert.match(csv, /collected_cents,2100\r\n/);
  assert.doesNotMatch(csv, /PRIVATE|SamplePlayer|ABC|HYPERLINK|\+99|11111111/);
  for (const line of csv.trim().split('\r\n').slice(1)) assert.match(line, /^[a-z_]+,(?:-?\d+(?:\.\d+)?|unknown)$/);
});

test('VIP lookup and aggregate export require verified MFA and successful audit before disclosure', async () => {
  const code = readFileSync(new URL('../pages/api/admin/vip-operations.js', import.meta.url), 'utf8');
  let allowed = false;
  const logs = [];
  const handler = vm.runInNewContext(code.slice(code.indexOf('async function handler'), code.indexOf('export default')) + '\nhandler', {
    process: { env: {} }, Stripe: class {}, validVipLookup, vipSummaryCsv,
    applyRateLimit: () => true, inspectStripeRuntime: () => ({ ready: true, keyMode: 'test' }),
    getServiceSupabase: () => ({}), loadVipOperations: async ({ query }) => vipReport({ ...fixture(), query }),
    auditOperatorAction: async (actor, req, spec) => { logs.push({ actor, spec }); return { ok: allowed }; }
  });
  const run = async (body, kind = 'mfa') => {
    const res = {
      headers: {}, setHeader(key, value) { this.headers[key] = value; },
      status(status) { this.code = status; return this; }, json(data) { this.body = data; }, send(data) { this.body = data; }
    };
    await handler({ method: 'POST', body, adminSecondFactor: { kind, userId: 'operator' } }, res);
    return res;
  };
  assert.equal((await run({ query: 'sampleplayer' }, 'machine')).code, 403);
  assert.equal((await run({ query: 'sampleplayer', format: 'csv' })).code, 400);
  assert.equal((await run({ query: '' })).code, 200);
  assert.equal(logs.length, 0);
  assert.equal((await run({ query: 'sampleplayer' })).code, 503);
  assert.equal((await run({ query: '', format: 'csv' })).code, 503);
  allowed = true;
  assert.equal((await run({ query: 'sampleplayer' })).body.results.name, 'SamplePlayer');
  const csv = await run({ query: '', format: 'csv' });
  assert.equal(csv.headers['Content-Type'], 'text/csv; charset=utf-8');
  assert.equal(csv.code, 200);
  assert.doesNotMatch(JSON.stringify(logs), /sampleplayer|PRIVATE|11111111/i);
  assert.equal(logs[2].actor.user.id, 'operator');
  assert.equal(logs[3].spec.action, 'vip.export_summary');
});

test('award statuses alone cannot stand in for posted wallet evidence', () => {
  const input = fixture();
  delete input.signup[0].postedChips;
  delete input.signup[0].postedDiamonds;
  const report = vipReport(input);
  assert.equal(report.delivered, 0);
  assert.deepEqual(report.alerts[0].issues, [
    'Chip Ledger Match Missing', 'Diamond Ledger Match Missing', 'Check Chips', 'Check Diamonds'
  ]);
  assert.deepEqual([report.chips, report.diamonds], [20, 500]);
});

test('a checkout reference belongs only to its verified initial payment, including expanded ids', () => {
  const input = fixture();
  const [session] = input.sessions;
  const lookup = () => vipReport({ ...input, query: 'sampleplayer' });
  assert.deepEqual(lookup().results.payments.map(payment => payment.checkout), ['123456789ABC', null]);
  session.invoice = { id: session.invoice };
  session.subscription = { id: sub };
  session.customer = { id: customer };
  const expanded = lookup();
  assert.deepEqual(expanded.results.payments.map(payment => payment.checkout), ['123456789ABC', null]);
  assert.equal(expanded.review.funnel[0].fulfilled, 1);
  session.customer = 'another';
  assert.deepEqual(lookup().results.payments.map(payment => payment.checkout), [null, null]);
  assert.deepEqual(lookup().unmatched, ['123456789ABC']);
});

test('distinct sessions claiming one invoice cannot double the paid or fulfilled funnel', () => {
  const input = fixture();
  input.sessions.push({ ...input.sessions[0], id: 'cs_OTHER' });
  const report = vipReport(input);
  assert.equal(report.invoices, 2);
  assert.equal(report.delivered, 1);
  assert.equal(report.review.verifiedCheckouts, 0);
  assert.equal(report.review.funnel[0].fulfilled, 0);
  assert.deepEqual(report.unmatched, ['123456789ABC', 'cs_OTHER']);
});

test('an unproven invoice term preserves cash but cannot establish delivery, renewal or retention', () => {
  for (const mutate of [
    line => { line.subscription = 'sub_wrong'; },
    line => { line.period.start = line.period.end - 1; },
    line => { line.period.start = null; },
    line => { line.period.end = Number.MAX_SAFE_INTEGER; },
    line => { line.quantity = 2; },
    line => { line.price.recurring.interval_count = 2; },
  ]) {
    const input = fixture();
    for (const invoice of new Set(input.invoices)) mutate(invoice.lines.data[0]);
    const result = vipReport(input);
    assert.equal(result.gross, 2100);
    assert.equal(result.delivered, 0);
    assert.equal(result.members, 0);
    assert.deepEqual(result.renewal, [0, 0]);
    assert.ok(result.alerts.length === 2 && result.alerts.every(row => row.issues.includes('Unknown Period')));
    assert.equal(result.review.funnel[0].fulfilled, 0);
    assert.match(vipSummaryCsv(result), /verified_intros,0/);
  }
});

test('invalid payment timestamps cannot break the report or invent a paid month', () => {
  const input = fixture();
  input.invoices[1].status_transitions.paid_at = Number.MAX_SAFE_INTEGER;
  const result = vipReport(input);
  assert.equal(result.unverifiable, 1);
  assert.equal(result.delivered, 0);
  assert.equal(result.net, null);
  assert.deepEqual(result.review.cash.map(row => row.month), ['2026-02']);
});

test('different invoices claiming one charge or payment intent cannot inflate collected or delivered totals', () => {
  for (const key of ['charge', 'payment_intent']) {
    const input = fixture();
    const [cycle, intro] = input.invoices;
    if (key === 'charge') cycle.charge.id = intro.charge.id;
    else cycle.payment_intent = cycle.charge.payment_intent = intro.payment_intent;
    const report = vipReport(input);
    assert.deepEqual([report.unverifiable, report.gross, report.net, report.delivered], [2, 0, null, 0]);
    assert.equal(report.review.repeatedPayments, 2);
    assert.equal(report.review.queue.filter(row => row.reason === 'Repeated Payment Reference').length, 2);
    assert.doesNotMatch(JSON.stringify(report), /PRIVATE|11111111/);
  }
});

test('two separate paid renewals for the same term preserve cash but require a billing review', () => {
  const input = fixture();
  const extra = purchase(false);
  extra.id = extra.charge.invoice = 'in_PRIVATE000000000003';
  extra.payment_intent = extra.charge.payment_intent = 'pi_NEW';
  extra.charge.id = 'ch_NEW';
  input.invoices.push(extra);
  const report = vipReport(input);
  assert.equal(report.gross, 4100);
  assert.equal(report.review.repeatedTerms, 2);
  assert.equal(report.alerts.filter(row => row.issues.includes('Multiple Payments For One Term')).length, 2);
  assert.deepEqual(report.renewal, [0, 1]);
  assert.match(vipSummaryCsv(report), /repeated_term_invoices,2/);
  extra.charge.amount_refunded = 2000;
  const resolved = vipReport(input);
  assert.equal(resolved.review.repeatedTerms, 0);
  assert.deepEqual(resolved.renewal, [1, 1]);
});

test('parallel active subscriptions and pending rewards reach the operator queue and summary', () => {
  const input = fixture();
  const another = { ...input.subscriptions[0], stripe_subscription_id: 'sub_PRIVATE000000000002', id: 'other' };
  input.subscriptions.push(another);
  input.renewal[0].status = 'pending';
  input.renewal[0].postedChips = 0;
  const report = vipReport(input);
  assert.equal(report.review.conflictingMembers, 1);
  assert.equal(report.review.queue.filter(row => row.reason === 'Multiple Active Subscriptions').length, 2);
  assert.equal(report.review.pendingAwards, 1);
  assert.ok(report.alerts[0].issues.includes('Award Pending'));
  assert.match(vipSummaryCsv(report), /conflicting_members,1/);
  another.status = 'canceled';
  assert.equal(vipReport(input).review.conflictingMembers, 0);
  another.status = 'active';
  another.current_period_end = new Date(january * 1000).toISOString();
  assert.equal(vipReport(input).review.conflictingMembers, 0);
});

test('missing provider owner metadata cannot hide a charge on a known VIP subscription', () => {
  const input = fixture();
  input.invoices[0].subscription = sub;
  input.renewal = [];
  const report = vipReport(input);
  assert.equal(report.unverifiable, 1);
  assert.ok(report.review.queue.some(row => row.reason === 'Unverified Charge'));
  assert.equal(report.net, null);
});

paymentTest('daily VIP reconciliation reads beyond 200, preserves known failures and reports unreadable sources', async () => {
  const { loadVipPromoReconciliation, loadDigestData } = await import('../src/lib/dailyDigest/assemble.mjs');
  const day = '2026-12-20';
  const entries = Array.from({ length: 201 }, (_, i) => ({
    stripe_invoice_id: 'in_' + (1000 + i), diamonds_status: 'granted', diamonds: 500,
    chips_status: i === 200 ? 'pending' : 'granted', chips_detail: { amount: 25, success: true },
  }));
  let unavailable = false;
  const sb = {
    rpc: async () => ({ data: {} }),
    from(table) {
      if (!table.startsWith('vip_')) throw Error('other fixture');
      let cursor = '';
      return {
        select() { return this }, gte() { return this }, lt() { return this }, order() { return this },
        gt(key, value) { cursor = value; return this },
        limit(n) { this.n = n; return this },
        abortSignal() {
          if (table === 'vip_renewal_promo_awards' && unavailable) throw Error('PRIVATE PROVIDER ERROR');
          const rows = table === 'vip_signup_promo_awards' ? entries.filter(row => row.stripe_invoice_id > cursor) : [];
          return { data: rows.slice(0, this.n), count: rows.length };
        }
      };
    }
  };
  const complete = await loadVipPromoReconciliation(sb, day);
  assert.equal(complete.failedTotal, 1);
  assert.equal(complete.partial, false);
  unavailable = true;
  const { digest } = await loadDigestData(sb, day, { withCosts: false, dispatch: false });
  const alerts = digest.attention.filter(row => row.rule.startsWith('vip_promo_'));
  assert.equal(alerts.length, 2);
  assert.ok(alerts.some(row => row.rule === 'vip_promo_reconciliation_incomplete'));
  assert.ok(alerts.some(row => row.rule === 'vip_promo_award_failed'));
  assert.doesNotMatch(JSON.stringify(alerts), /PRIVATE PROVIDER ERROR/);
  assert.equal(digest.vip_promo_reconciliation.partial, true);
  assert.equal(digest.vip_promo_reconciliation.ok, false);
  assert.equal((await loadVipPromoReconciliation(null, day)).ok, false);

  // Exercise the real digest render, admin selection and send loop. External
  // email and bell delivery are recorded locally, with no provider access.
  const { renderDigest } = await import('../src/lib/dailyDigest/assemble.mjs');
  const { adminRecipients } = await import('../src/lib/dailyDigest/delivery.mjs');
  const emails = [], bells = [];
  const source = readFileSync(new URL('../pages/api/cron/daily-digest.js', import.meta.url), 'utf8');
  const db = {
    rpc: async () => ({ data: true }),
    from: table => ({
      select() { assert.equal(table, 'profiles'); return this; },
      eq(key, flag) { assert.equal(key, 'is_admin'); assert.equal(flag, true); return this; },
      limit() { return { data: [{ id: 'operator', username: 'Operator' }] }; },
    }),
    auth: { admin: { getUserById: async id => ({ data: { user: { email: id + '@example.invalid' } } }) } },
  };
  const handler = vm.runInNewContext(source.slice(source.indexOf('function chicagoNow'), source.indexOf('export default')) + '\nhandler', {
    validateCronAuth: () => true, admin: () => db, adminRecipients, shouldSkipDailyDigest: () => null,
    loadDigestData: async () => ({ digest, costs: null }), renderDigest,
    sendEmail: async mail => { emails.push(mail); return { ok: true }; },
    notify: async (_, bell) => { bells.push(bell); },
  });
  const res = { status(code) { this.code = code; return this; }, json(value) { this.body = value; } };
  await handler({ query: { day } }, res);
  assert.equal(res.code, 200, res.body.error);
  assert.equal(emails.length, 1);
  assert.equal(emails[0].to.join(''), 'operator@example.invalid');
  assert.equal(bells[0].userId, 'operator');
  for (const content of [emails[0].html, emails[0].text]) {
    assert.match(content, /VIP reward checks were incomplete/i);
    assert.match(content, /At least 1 VIP promo award/i);
    assert.doesNotMatch(content, /PRIVATE PROVIDER ERROR|in_1200/);
  }
});


test('active provider orders remain reviewable after the local membership row changes', () => {
  const input = fixture();
  const [cycle] = input.invoices;
  cycle.subscription = { ...cycle.subscription, id: 'sub_000000000055', status: 'active', current_period_end: march };
  cycle.lines.data[0].subscription = cycle.subscription.id;
  const report = vipReport({ ...input, query: '000000000055' });
  assert.equal(report.results.name, 'SamplePlayer');
  assert.equal(report.review.conflictingMembers, 1);
  assert.equal(report.review.queue.filter(row => row.reason === 'Multiple Active Subscriptions').length, 2);
  cycle.subscription.status = 'canceled';
  assert.equal(vipReport(input).review.conflictingMembers, 0);
});

test('an invoice within a capped report can verify an older membership by its exact subscription ID', async () => {
  const input = fixture();
  const newer = Array.from({ length: 401 }, (_, n) => ({
    stripe_subscription_id: 'sub_new' + n, status: 'expired', user_id: user,
  }));
  const rows = {
    profiles: input.profiles, vip_signup_promo_awards: [], vip_renewal_promo_awards: [], vip_subscriptions: newer,
    marketplace_funnel_events: [], live_help_tickets: [],
  };
  const db = { from: table => ({
    select() { return this }, eq() { return this }, gte() { return this }, ilike() { return this },
    like() { return this }, order() { return this }, limit() { return this },
    in(key, values) {
      if (table === 'vip_subscriptions') {
        assert.equal(key, 'stripe_subscription_id');
        assert.deepEqual(values, [sub]);
        this.exact = true;
      }
      return this;
    },
    abortSignal() { return { data: this.exact ? input.subscriptions : rows[table], count: 0 } },
  }) };
  const list = items => ({ list: () => ({ autoPagingToArray: async() => items }) });
  const stripe = { invoices: list(input.invoices), checkout: { sessions: list(input.sessions) } };
  const report = await loadVipOperations({ db, stripe, now: input.now });
  assert.equal(report.partial.subscriptions, true);
  assert.equal(report.statuses.Active, 1);
  assert.equal(report.statuses.Expired, 401);
  assert.deepEqual(report.alerts.map(row => row.issues), [['Missing Award'], ['Missing Award']]);
});
