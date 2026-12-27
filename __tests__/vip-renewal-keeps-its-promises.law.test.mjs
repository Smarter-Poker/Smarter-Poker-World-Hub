// LAW: THE $20 VIP RENEWAL KEEPS ITS PROMISES (2026-12-22).
//
// The first real renewals fall due 2027-01-11 and the path had never run in
// production. Two things were wrong and are pinned here:
//
//   1. A member in good standing lost VIP for about an hour on every renewal:
//      Stripe moves the subscription to its next month, waits about an hour,
//      then charges. Nothing covered that hour. The webhook now holds the paid
//      term open until Stripe has tried the card, two hours at most, and a
//      failed attempt still takes VIP away at once.
//   2. A paid renewal whose 20 promo chips were held back (fund short,
//      platform break, no Midway Union club yet) was retried only by Stripe's
//      own three days of webhook retries. The daily VIP cron now retries every
//      owed row through the same idempotent database function.
//
// The end-to-end proof on real PostgreSQL, with the function bodies production
// runs, is __tests__/helpers/vip-renewal-rulings.mjs (run by
// vip-paid-settlement.test.mjs in the required PostgreSQL 17 step). This file
// is the fast half: the pure rules, and that the wiring cannot be dropped.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  VIP_RENEWAL_COLLECTION_HOLD_SECONDS,
  vipRenewalCollectionHold,
} from '../src/lib/store/vipRenewalCollectionHold.mjs';
import {
  OWED_VIP_RENEWAL_STATUSES,
  VIP_RENEWAL_REDRIVE_LIMIT,
  redriveOwedVipRenewalChips,
} from '../src/lib/store/vipRenewalChipRedrive.mjs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const boundary = 1_800_000_000;
const month = 31 * 86400;
const iso = (seconds) => new Date(seconds * 1000).toISOString();

function renewal(overrides = {}) {
  const base = {
    subscription: { id: 'sub_A', status: 'active', cancel_at_period_end: false, pause_collection: null,
      latest_invoice: 'in_A', current_period_start: boundary, current_period_end: boundary + month },
    invoice: { id: 'in_A', subscription: 'sub_A', status: 'draft', paid: false, currency: 'usd',
      billing_reason: 'subscription_cycle', collection_method: 'charge_automatically',
      attempt_count: 0, attempted: false, amount_due: 2000 },
    ledger: { status: 'active', tier: 'monthly',
      current_period_start: iso(boundary - month), current_period_end: iso(boundary) },
    tier: 'monthly',
    nowMs: (boundary + 600) * 1000,
  };
  return {
    ...base, ...overrides,
    subscription: { ...base.subscription, ...overrides.subscription },
    invoice: { ...base.invoice, ...overrides.invoice },
    ledger: { ...base.ledger, ...overrides.ledger },
  };
}

test('a renewal whose card has not been tried holds the paid term, two hours at most', () => {
  assert.equal(VIP_RENEWAL_COLLECTION_HOLD_SECONDS, 7200);
  assert.deepEqual(vipRenewalCollectionHold(renewal()), {
    hold: true,
    paidPeriodStart: iso(boundary - month),
    holdUntil: iso(boundary + 7200),
  });
  // Finalized and about to be charged is still "not tried yet".
  assert.equal(vipRenewalCollectionHold(renewal({ invoice: { status: 'open' } })).hold, true);
  // The hold never reaches into the unpaid month, whatever Stripe says about timing.
  const held = vipRenewalCollectionHold(renewal({ invoice: { next_payment_attempt: boundary + 20 * 86400 } }));
  assert.equal(held.holdUntil, iso(boundary + 7200));
});

test('a failed, cancelled, paused, stale or unrelated renewal holds nothing', () => {
  const refused = (overrides, reason) =>
    assert.deepEqual(vipRenewalCollectionHold(renewal(overrides)), { hold: false, reason });
  // Dan: a failed renewal charge has no VIP until it is paid.
  refused({ invoice: { attempt_count: 1 } }, 'already_attempted');
  refused({ invoice: { attempted: true } }, 'already_attempted');
  refused({ invoice: { attempt_count: undefined } }, 'already_attempted');
  refused({ subscription: { status: 'past_due' } }, 'not_active');
  refused({ subscription: { status: 'unpaid' } }, 'not_active');
  refused({ ledger: { status: 'past_due' } }, 'not_active');
  refused({ subscription: { cancel_at_period_end: true } }, 'not_renewing');
  refused({ subscription: { pause_collection: { behavior: 'void' } } }, 'not_renewing');
  refused({ invoice: { billing_reason: 'subscription_create' } }, 'not_a_renewal');
  refused({ invoice: { billing_reason: 'subscription_update' } }, 'not_a_renewal');
  refused({ invoice: { collection_method: 'send_invoice' } }, 'not_automatic');
  refused({ invoice: { status: 'paid', paid: true } }, 'not_awaiting_charge');
  refused({ invoice: { status: 'void' } }, 'not_awaiting_charge');
  refused({ invoice: { status: 'uncollectible' } }, 'not_awaiting_charge');
  refused({ invoice: { amount_due: 0 } }, 'nothing_due');
  refused({ invoice: { id: 'in_Other' } }, 'not_latest_invoice');
  refused({ invoice: { subscription: 'sub_Other' } }, 'not_latest_invoice');
  refused({ tier: 'yearly' }, 'tier_changed');
  // Two hours after the boundary there is nothing left to hold, so a late or
  // replayed event can never hand out time.
  refused({ nowMs: (boundary + 7200) * 1000 }, 'window_passed');
  refused({ nowMs: (boundary + 30 * 86400) * 1000 }, 'window_passed');
  // Already held: a repeat never moves the hold.
  refused({ ledger: { current_period_end: iso(boundary + 7200) } }, 'already_held');
  // A term that lapsed earlier, or the unpaid month itself, is not held.
  refused({ ledger: { current_period_end: iso(boundary - 86400) } }, 'not_a_continuation');
  refused({ ledger: { current_period_start: iso(boundary), current_period_end: iso(boundary + month) } }, 'not_a_continuation');
  assert.deepEqual(vipRenewalCollectionHold(), { hold: false, reason: 'missing' });
});

function fakeLedger(rows, answers) {
  const calls = [];
  return {
    calls,
    from(table) {
      assert.equal(table, 'vip_renewal_promo_awards');
      const query = { filters: {} };
      const chain = {
        select() { return chain; },
        in(column, values) { query.filters[column] = values; return chain; },
        is(column, value) { query.filters[column] = value; return chain; },
        order() { return chain; },
        limit(n) { query.limit = n; return chain; },
        then(resolve, reject) {
          assert.deepEqual(query.filters, { status: [...OWED_VIP_RENEWAL_STATUSES], reversed_at: null });
          return Promise.resolve({ data: rows.slice(0, query.limit), error: null }).then(resolve, reject);
        },
      };
      return chain;
    },
    async rpc(name, args) {
      calls.push({ name, args });
      const answer = answers[args.p_stripe_invoice_id];
      if (answer instanceof Error) throw answer;
      return answer;
    },
  };
}

test('the daily retry asks the database again for every owed renewal and decides nothing itself', async () => {
  // A chip dumping refusal is asked again too: the database applies the rule in
  // force and refuses while the case stands (the PostgreSQL proof runs it).
  assert.deepEqual([...OWED_VIP_RENEWAL_STATUSES], ['failed', 'frozen', 'no_union_club', 'chip_dumping_disqualified']);
  const row = (id, status) => ({ stripe_invoice_id: id, user_id: 'u-' + id, stripe_subscription_id: 'sub_' + id,
    amount_paid_cents: 2000, paid_at: '2027-01-11T22:31:00+00:00', status, reversed_at: null });
  const db = fakeLedger(
    [row('in_1', 'failed'), row('in_2', 'no_union_club'), row('in_3', 'frozen'), row('in_4', 'failed'), row('in_5', 'failed')],
    {
      in_1: { data: { success: true, status: 'awarded', amount: 20, diamonds: 500 }, error: null },
      in_2: { data: { success: false, status: 'no_union_club', amount: 0, diamonds: 500 }, error: null },
      in_3: { data: { success: true, status: 'already_awarded', amount: 20, diamonds: 500 }, error: null },
      in_4: { data: null, error: { message: 'deadlock detected', code: '40P01' } },
      in_5: new Error('socket hang up'),
    });
  const logged = [];
  const stats = await redriveOwedVipRenewalChips(db, { log: (line) => logged.push(line) });
  assert.deepEqual(stats, { owed: 5, paid: 2, stillOwed: 1, failed: 2, truncated: false, reasons: { no_union_club: 1 } });
  assert.equal(logged.length, 2);
  assert.deepEqual(db.calls[0], { name: 'fn_sp_vip_renewal_promo_award', args: {
    p_user_id: 'u-in_1', p_stripe_subscription_id: 'sub_in_1', p_stripe_invoice_id: 'in_1',
    p_amount_paid_cents: 2000, p_paid_at: '2027-01-11T22:31:00+00:00' } });

  // Bounded: one run never retries more than the limit, and says so.
  const many = Array.from({ length: VIP_RENEWAL_REDRIVE_LIMIT + 5 }, (_, i) => row('in_' + (100 + i), 'failed'));
  const paidAnswers = Object.fromEntries(many.map((r) => [r.stripe_invoice_id,
    { data: { success: true, status: 'awarded', amount: 20, diamonds: 500 }, error: null }]));
  const bounded = await redriveOwedVipRenewalChips(fakeLedger(many, paidAnswers));
  assert.equal(bounded.owed, VIP_RENEWAL_REDRIVE_LIMIT);
  assert.equal(bounded.truncated, true);
  // Past the cron's time budget it stops and reports, it does not overrun.
  const late = await redriveOwedVipRenewalChips(fakeLedger(many, paidAnswers), { isPastDeadline: () => true });
  assert.deepEqual({ owed: late.owed, truncated: late.truncated }, { owed: 0, truncated: true });
  // An unreadable ledger is an error for the caller to report, never "nothing owed".
  await assert.rejects(redriveOwedVipRenewalChips({
    from: () => ({ select() { return this; }, in() { return this; }, is() { return this; }, order() { return this; },
      limit() { return this; }, then: (resolve) => resolve({ data: null, error: { message: 'permission denied' } }) }),
  }), /owed VIP renewal read failed: permission denied/);
});

test('the webhook, the cron and the PostgreSQL proof stay wired', () => {
  const webhook = read('pages/api/store/webhooks/stripe.js');
  // The hold is taken only where an unpaid renewal used to be dropped, and
  // only through the one projection door.
  assert.match(webhook, /if \(!triggerInvoice && \['open', 'draft'\]\.includes\(candidate\.status\)\) \{\s+await holdVipRenewalCollectionWindow\(\{[\s\S]{0,260}?\}\);\s+return;\s+\}/);
  assert.equal(webhook.match(/holdVipRenewalCollectionWindow\(/g).length, 2, 'one call and one definition');
  const holdFn = webhook.slice(webhook.indexOf('async function holdVipRenewalCollectionWindow'),
    webhook.indexOf('async function handleStripeSubscriptionEvent('));
  assert.match(holdFn, /vipRenewalCollectionHold\(\{/);
  assert.match(holdFn, /rpc\('apply_vip_subscription_projection'/);
  assert.match(holdFn, /p_current_period_start: decision\.paidPeriodStart,\s+p_current_period_end: decision\.holdUntil,/);
  assert.doesNotMatch(holdFn, /throw /, 'a hold can never fail the event that carries it');
  assert.doesNotMatch(holdFn, /fn_sp_settle_vip_paid_invoice|applyVipPromoAward/, 'a hold pays nothing');
  // A failed charge still projects past_due, which is what revokes the hold.
  assert.match(webhook, /async function handleInvoicePaymentFailed\(eventInvoice\) \{[\s\S]{0,260}?handleStripeSubscriptionEvent\(subscriptionId\);/);

  const cron = read('pages/api/cron/vip-stipend.js');
  assert.match(cron, /stats\.renewalChips = await redriveOwedVipRenewalChips\(supabase, \{ isPastDeadline \}\);/);

  const suite = read('__tests__/vip-paid-settlement.test.mjs');
  assert.match(suite, /verifyVipRenewalRulings\(\{ admin, worker, read, club \}\)/);
  assert.match(read('.github/workflows/build-safety-gate.yml'), /node --test [^\n]*__tests__\/vip-paid-settlement\.test\.mjs/,
    'the renewal proof runs in a required PostgreSQL step');
  const proof = read('__tests__/helpers/vip-renewal-rulings.mjs');
  for (const name of ['fn_sp_settle_vip_paid_invoice', 'fn_sp_vip_renewal_promo_award', 'expire_lapsed_vip',
    'apply_vip_subscription_projection']) {
    assert.match(proof, new RegExp(name + ": '[a-f0-9]{32}'"), name + ' is pinned to the body production runs');
  }
});
