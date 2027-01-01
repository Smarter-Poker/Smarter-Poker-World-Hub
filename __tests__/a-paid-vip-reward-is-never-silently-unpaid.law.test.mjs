/**
 * LAW: a paid VIP reward is never silently unpaid (Dan, 2026-12-17: "make sure
 * all other accounts get the chips automatically in the future").
 *
 * Two silent holes: an award that landed in an engine break answered 'frozen',
 * the webhook told Stripe 200, and nothing ever paid it; and the daily digest
 * counted only the status 'failed', so a refusal never showed up.
 */
import { paymentTest as test } from './helpers/vip-payment-fixtures.mjs';
import { paidCharge, vipItem, vipLine } from './helpers/vip-payment-fixtures.mjs';
import assert from 'node:assert/strict';

import { applyVipPromoAward, vipSwitchPaymentMatches, vipPromoAwardFor, recoverPaidVipInvoice, recordVipPromoReversal } from '../src/lib/store/vipPromoAwards.mjs';
import { VIP_INTRO_OFFER } from '../src/lib/store/vipIntroOffer.mjs';
import { summarizeFailedVipPromoAwards } from '../src/lib/store/vipPromoReconciliation.mjs';

const SUB = 'sub_paid1';
const outcome = {
  projected: true,
  userId: '11111111-2222-4333-8444-555555555555',
  tier: 'monthly',
  status: 'active',
  subscription: { id: SUB, livemode: false, current_period_start: 1_800_000_000, current_period_end: 1_802_592_000, customer: 'cus_exact', latest_invoice: 'in_paid1', items: { data: [vipItem()] }, status: 'active', metadata: { user_id: '11111111-2222-4333-8444-555555555555', vip_tier: 'monthly', vip_intro_offer: VIP_INTRO_OFFER.metadataValue } },
};
const invoice = (billing_reason) => ({
  id: 'in_paid1', livemode: false, lines: vipLine(SUB), subscription: SUB, billing_reason, status: 'paid', paid: true,
  customer: 'cus_exact', currency: 'usd', payment_intent: 'pi_exact',
  charge: paidCharge('in_paid1', billing_reason === 'subscription_create' ? 100 : 2000),
  amount_paid: billing_reason === 'subscription_create' ? 100 : 2000,
  status_transitions: { paid_at: 1_800_000_000 },
});
const apply = (reason, data) =>
  applyVipPromoAward({ rpc: async () => ({ data, error: null }) }, outcome, invoice(reason), () => {});
const signup = (chips_status, diamonds_status = 'granted') =>
  apply('subscription_create', { success: true, status: 'qualified', chips_status, diamonds_status, diamonds: 500, chips: chips_status === 'granted' ? 25 : 0 });

test('a signup whose chips or Diamonds could not finish yet fails the event, so Stripe sends it again', async () => {
  for (const status of ['frozen', 'error', 'disburse_refused']) await assert.rejects(signup(status), /not finished/, status);
  for (const status of ['refused', 'error']) await assert.rejects(signup('granted', status), /not finished/, status);
});

test('a renewal that could not finish yet fails the event, so Stripe sends it again', async () => {
  for (const status of ['frozen', 'disburse_refused: locked', 'disburse_error: timeout']) {
    await assert.rejects(apply('subscription_cycle', { success: false, status }), /not finished/, status);
  }
});

test('a paid award, a waiting player and a final refusal are answers: the event completes', async () => {
  for (const status of ['granted', 'phone_not_verified', 'waiting_for_club_join', 'review_denied', 'chip_dumping_disqualified']) {
    assert.equal((await signup(status)).status, 'qualified', status);
  }
  for (const data of [{ success: true, status: 'awarded' }, { success: true, status: 'already_awarded' }, { success: false, status: 'no_union_club' }]) {
    assert.equal((await apply('subscription_cycle', { ...data, diamonds: 500, amount: data.success ? 25 : 0 })).status, data.status);
  }
});

test('the daily digest counts every paid reward that was not delivered, not only "failed"', () => {
  const row = (chips_status, diamonds_status = 'granted', extra = {}) => ({ chips_status, diamonds_status, ...extra });
  const bad = summarizeFailedVipPromoAwards({
    signupAwards: [
      row('existing_player'),
      row('frozen'),
      row('pending'),
      row('granted', 'refused'),
      row('chip_dumping_disqualified'),
      row('review_denied', 'refused'),
      row('review_denied', 'granted', { diamonds: 0 }),
      row('review_denied', 'granted', { chips_detail: { amount: 25, status: 'review_denied', success: false } }),
    ],
    renewalAwards: [{ status: 'chip_dumping_disqualified' }, { status: 'frozen' }, { status: 'no_union_club' }],
  });
  assert.equal(bad.failedSignup.length, 8);
  assert.equal(bad.failedRenewal.length, 3);
  const good = summarizeFailedVipPromoAwards({
    signupAwards: [
      row('granted'),
      row('phone_not_verified'),
      row('waiting_for_club_join'),
      // Owner/anti-abuse denied promo chips after delivering the paid 500 Diamonds
      // (incident 2026-12-31, Foldnone / in_1UscWSQMAlYoh8I4Bzmw1YeN).
      row('review_denied', 'granted', { diamonds: 500, chips_detail: { amount: 0, status: 'review_denied', success: false } }),
    ],
    renewalAwards: [{ status: 'awarded' }, { status: 'already_awarded', diamonds: 500, chips: 25 }],
  });
  assert.equal(good.ok, true);
});

test('a paid flag cannot authorize foreign, refunded, disputed or underpaid invoices', async () => {
  const paid = invoice('subscription_create');
  for (const changes of [
    { amount_paid: 1, charge: paidCharge(paid.id, 1) },
    { amount_paid: 101, charge: paidCharge(paid.id, 101) },
    { currency: 'cad' }, { paid_out_of_band: true }, { customer: 'cus_else' },
    { payment_intent: 'pi_else' }, { status_transitions: {}, created: 1_800_000_000 },
    ...[{ paid: false }, { captured: false }, { refunded: true }, { disputed: true },
      { amount_refunded: 1 }, { amount_captured: 99 }, { customer: 'cus_other' },
      { invoice: 'in_else' }, { currency: 'eur' }, { status: 'failed' }]
      .map((diff) => ({ charge: { ...paid.charge, ...diff } })),
  ]) assert.equal(vipPromoAwardFor(outcome, { ...paid, ...changes }), null);
  for (const cents of [100, 1000, 1999, 2001, 20000]) {
    const bad = { ...invoice('subscription_cycle'), amount_paid: cents, charge: paidCharge(paid.id, cents) };
    assert.equal(vipPromoAwardFor(outcome, bad), null);
  }
  assert.equal(vipPromoAwardFor({ ...outcome, status: 'canceled' }, paid), null);
  assert.equal(vipPromoAwardFor({ ...outcome, subscription: { ...outcome.subscription, latest_invoice: 'in_new' } }, paid), null);
  await assert.rejects(applyVipPromoAward(null, outcome, { ...paid, charge: null }), /authority/);
  assert.equal((await applyVipPromoAward(null, outcome, { ...paid, charge: { ...paid.charge, disputed: true } })).kind, null);
});

test('missing, partial, inflated and unknown receipts cannot acknowledge an invoice', async () => {
  for (const malformed of [null, {}, { success: true, status: 'awarded', amount: 25 },
    { success: true, status: 'awarded', amount: 25, diamonds: 1000 }]) {
    await assert.rejects(apply('subscription_cycle', malformed), /not finished/);
  }
  for (const malformed of [null, {}, { success: true, status: 'qualified', chips_status: 'pending' },
    { success: true, status: 'qualified', chips_status: 'granted', diamonds_status: 'granted', diamonds: 500, chips: 24 }]) {
    await assert.rejects(apply('subscription_create', malformed), /not finished/);
  }
});

test('explicit verification recovers only its already admitted owner and exact captured signup', async () => {
  const paid = invoice('subscription_create');
  const owner = outcome.userId;
  let grants = 0;
  const supabase = {
    from(table) {
      assert.equal(table, 'vip_subscriptions');
      return { select() { return this; }, eq() { return this; }, maybeSingle() {
        return { data: { user_id: owner, stripe_subscription_id: SUB,
          stripe_customer_id: 'cus_exact', status: 'active', tier: 'monthly',
          current_period_start: new Date(outcome.subscription.current_period_start * 1000).toISOString(),
          current_period_end: new Date(outcome.subscription.current_period_end * 1000).toISOString() } };
      } };
    },
    async rpc(name, args) {
      assert.equal(name, 'fn_sp_settle_vip_paid_invoice');
      assert.equal(args.p_user_id, owner);
      grants++;
      return { data: { success: true, status: 'qualified', chips_status: 'granted',
        diamonds_status: 'granted', chips: 25, diamonds: 500 } };
    },
  };
  const stripe = {
    subscriptions: { retrieve: async () => outcome.subscription },
    invoices: { retrieve: async (_, params) => { assert.deepEqual(params.expand, ['charge']); return paid; } },
  };
  const recover = (changes) => recoverPaidVipInvoice({
    supabase, stripe, userId: owner, subscriptionId: SUB, invoiceId: paid.id, ...changes,
  });
  for (const overrides of [{ userId: 'foreign' }, { invoiceId: 'in_other' }, { subscriptionId: 'sub_other' }]) {
    assert.equal((await recover(overrides)).kind, null);
  }
  assert.equal((await recover()).kind, 'signup');
  paid.charge.amount_refunded = 100;
  assert.equal((await recover()).kind, null);
  assert.equal(grants, 1);
});

test('refund and dispute handling correlates pinned charges and retries failed alerts', async () => {
  const paid = invoice('subscription_create');
  const stripe = { charges: { retrieve: async () => ({ ...paid.charge, invoice: paid, amount_refunded: 100 }) },
    disputes: { retrieve: async id => ({ id, livemode:false, charge:paid.charge.id, status:'lost' }) } };
  let count = 0;
  for (const event of ['charge.refunded', 'charge.dispute.created', 'charge.dispute.funds_withdrawn', 'charge.dispute.closed']) {
    assert.equal(await recordVipPromoReversal({ rpc: async (name, args) => {
      assert.equal(name, 'fn_sp_vip_promo_payment_reversed');
      assert.deepEqual(args, { p_stripe_invoice_id: paid.id, p_stripe_subscription_id: SUB, p_event: event, p_charge_id: 'ch_captured' });
      count++;
      return { data: true };
    } }, stripe, 'ch_captured', event, 'dp_test'), true);
  }
  assert.equal(count, 4);
  await assert.rejects(recordVipPromoReversal({ rpc: async () => ({ error: new Error('ledger unavailable') }) },
    stripe, paid.charge, 'charge.refunded'), /ledger unavailable/);
});


test('refund and dispute checks follow the same exact payment-intent charge as settlement', async () => {
  const paid = invoice('subscription_create');
  const charge = { ...paid.charge, amount_refunded: 100 };
  paid.charge = null;
  let intent = { id: paid.payment_intent, livemode: false, invoice: paid.id, latest_charge: charge };
  const stripe = {
    charges: { retrieve: async () => ({ ...charge, invoice: paid }) },
    disputes: { retrieve: async id => ({ id, livemode:false, charge:charge.id, status:'needs_response' }) },
    paymentIntents: { retrieve: async (id, options) => {
      assert.equal(id, paid.payment_intent);
      assert.deepEqual(options, { expand: ['latest_charge'] });
      return intent;
    } },
  };
  let reversals = 0;
  const supabase = { rpc: async (name, args) => {
    assert.equal(name, 'fn_sp_vip_promo_payment_reversed');
    assert.equal(args.p_charge_id, charge.id);
    assert.equal(args.p_stripe_invoice_id, paid.id);
    reversals++;
    return { data: true };
  } };
  const reverse = (event = 'charge.refunded') => recordVipPromoReversal(supabase, stripe, charge.id, event, 'dp_test');
  assert.equal(await reverse(), true);
  assert.equal(await reverse('charge.dispute.created'), true);
  const original = intent;
  for (const changes of [
    { id: 'pi_else' }, { invoice: 'in_else' }, { livemode: true }, { latest_charge: null },
    ...[{ id: 'ch_else' }, { invoice: 'in_else' }, { payment_intent: 'pi_else' },
      { customer: 'cus_else' }, { livemode: true }].map(diff => ({ latest_charge: { ...charge, ...diff } })),
  ]) {
    intent = { ...original, ...changes };
    await assert.rejects(reverse(), /does not match|Cannot verify/);
  }
  intent = original;
  paid.charge = 'ch_else';
  await assert.rejects(reverse(), /Cannot verify/);
  assert.equal(reversals, 2);
});

test('a favorable dispute and delayed open events cannot newly reverse a VIP award', async () => {
  const paid = invoice('subscription_cycle');
  const charge = { ...paid.charge, invoice: paid };
  const verified = { id:'dp_vip', charge:charge.id, livemode:false, status:'won' };
  let current = verified;
  const stripe = {
    charges: { retrieve: async () => charge },
    disputes: { retrieve: async id => { assert.equal(id,verified.id); return current; } },
  };
  let writes = 0;
  const db = { rpc: async () => { writes++; return { data:true }; },
    from(table) {
      assert.equal(table, 'vip_subscriptions');
      return { select(){return this}, eq(){return this}, maybeSingle:async()=>({data:{stripe_subscription_id:SUB}}) };
    } };
  const reverse = event => recordVipPromoReversal(db, stripe, charge.id, event, verified.id);
  for (const status of ['won', 'warning_closed', 'prevented']) {
    current = { ...verified, status };
    for (const event of ['charge.dispute.closed','charge.dispute.created','charge.dispute.funds_withdrawn']) {
      assert.equal((await reverse(event)).reviewStatus, status);
    }
  }
  for (const overrides of [{id:'dp_wrong'}, {charge:'ch_wrong'}, {livemode:true}, {status:null}]) {
    current = { ...verified, ...overrides };
    await assert.rejects(reverse('charge.dispute.closed'), /verify.*dispute/);
  }
  assert.equal(writes,0);
  current = { ...verified, status:'lost' };
  assert.equal(await reverse('charge.dispute.closed'),true);
  charge.amount_refunded = 1;
  assert.equal(await reverse('charge.refunded'),true);
  assert.equal(writes,2);
});

test('only one recurring line for the exact customer, current paid interval and price is authority', () => {
  const one = invoice('subscription_create');
  const line = one.lines.data[0];
  for (const change of [
    { livemode: true }, { lines: { ...one.lines, has_more:true } }, { lines: { has_more:false, data:[line,line] } },
    { status_transitions:{paid_at:line.period.start-1} }, { status_transitions:{paid_at:line.period.end} },
    { subscription_details: { metadata: { user_id: 'other' } } },
    ...[{ type:'invoiceitem' }, { subscription:'sub_else' }, { quantity:2 }, { proration:true },
      { period:{ ...line.period, start:line.period.start+1 } }, { period:{ ...line.period, end:line.period.end+1 } },
      { price:{ ...line.price, id:'price_other' } }, { amount:100 }]
      .map((diff) => ({ lines:{ has_more:false,data:[{...line,...diff}] } })),
  ]) assert.equal(vipPromoAwardFor(outcome,{ ...one,...change }),null);
  assert.equal(vipPromoAwardFor(outcome,{ ...one,status_transitions:{paid_at:line.period.end-1} }).kind,'signup');
});

test('unused switch credit may fund membership, but never a full-price reward', async () => {
  const subscription = { ...outcome.subscription, metadata:{ ...outcome.subscription.metadata,
    plan_switch_request_id:'switch-id', plan_switched_from:'yearly' } };
  for (const cents of [0,1000]) {
    const cycle = { ...invoice('subscription_cycle'), amount_paid:cents, amount_due:cents, amount_remaining:0,
      total:2000, starting_balance:cents-2000, ending_balance:0,
      charge:cents ? paidCharge('in_paid1',cents) : null, payment_intent:cents ? 'pi_exact' : null };
    assert.equal(vipSwitchPaymentMatches(subscription,cycle,outcome.userId,'monthly'),true);
    assert.equal(vipSwitchPaymentMatches(subscription,{ ...cycle,starting_balance:0 },outcome.userId,'monthly'),false);
    assert.equal((await applyVipPromoAward(null,{ ...outcome,subscription },cycle)).kind,null);
  }
});
