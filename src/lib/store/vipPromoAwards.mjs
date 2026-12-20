/**
 * WHICH PAID VIP INVOICE EARNS WHICH PROMO (Dan, 2026-12-14).
 *
 *   "they need to actually sign up for vip, with a credit card and $1 cost to
 *    get this promo."
 *   "recurring billing should award 20 promo chips and 500 diamonds."
 *
 * The Stripe webhook (pages/api/store/webhooks/stripe.js) asks this module,
 * after a paid invoice has been projected into the VIP ledger, which database
 * award the invoice earns:
 *
 *   - The first invoice of a $1 intro subscription, PAID with money:
 *     public.fn_sp_vip_signup_promo_award (500 Diamonds + the 25 signup chips,
 *     once per account).
 *   - A monthly or yearly renewal invoice (billing_reason subscription_cycle),
 *     PAID with money (the store promises it on every paid Monthly And Yearly
 *     renewal; until 2026-12-18 a yearly one paid no chips): public.fn_sp_vip_renewal_promo_award (20 promo chips, once per
 *     invoice). The renewal's 500 Diamonds are the existing VIP monthly stipend.
 *
 * Nothing is earned by a failed, open, retrying, zero-amount or refunded-to-0
 * invoice. Both awards are idempotent on the Stripe ids, so a replayed event
 * pays nothing twice.
 */
import { isVipIntroSubscription } from './vipIntroOffer.mjs';

const RENEWING_TIERS = new Set(['monthly', 'yearly']);

function objectId(value) {
  if (typeof value === 'string') return value;
  return typeof value?.id === 'string' ? value.id : null;
}

function paidAtIso(invoice) {
  const seconds = invoice?.status_transitions?.paid_at;
  if (!Number.isSafeInteger(seconds) || seconds <= 0 || seconds > 8640000000000) return null;
  return new Date(seconds * 1000).toISOString();
}

// The invoice remains 'paid' even after a refund or a dispute. Check the
// pinned, expanded charge, including ownership and the actual captured cents.
export function hasCapturedVipPayment(subscription, invoice) {
  const charge = invoice?.charge;
  const customer = objectId(subscription?.customer);
  const intent = objectId(invoice?.payment_intent);
  return Boolean(customer && intent && objectId(charge)
    && objectId(invoice.subscription) === subscription?.id && objectId(subscription.latest_invoice) === invoice.id
    && objectId(invoice.customer) === customer && objectId(charge.customer) === customer
    && objectId(charge.invoice) === invoice.id && objectId(charge.payment_intent) === intent
    && invoice.currency === 'usd' && charge.currency === 'usd' && !invoice.paid_out_of_band
    && charge.status === 'succeeded' && charge.paid === true && charge.captured === true
    && charge.amount === invoice.amount_paid && charge.amount_captured === invoice.amount_paid
    && charge.refunded === false && charge.amount_refunded === 0 && charge.disputed === false);
}

export function fullVipPrice(tier, subscription, cents) {
  if (!RENEWING_TIERS.has(tier)) return false;
  const prices = tier === 'monthly' ? [2000, 1999] : [20000, 19999];
  return prices.includes(cents) && subscription.items?.data?.[0]?.price?.unit_amount === cents;
}

/**
 * The award a projected, paid VIP invoice earns, or null.
 * `outcome` is the webhook's projection result: { projected, userId, tier, status, subscription }.
 */
export function vipPromoAwardFor(outcome, invoice) {
  if (outcome?.projected !== true || !outcome.userId) return null;
  const subscription = outcome.subscription;
  const subscriptionId = objectId(subscription);
  const invoiceId = objectId(invoice);
  const amountPaid = invoice?.amount_paid;
  const paidAt = paidAtIso(invoice);
  if (!/^sub_[A-Za-z0-9]+$/.test(subscriptionId) || !invoiceId || !/^in_[A-Za-z0-9]+$/.test(invoiceId)) return null;
  if (objectId(invoice?.subscription) !== subscriptionId) return null;
  if (invoice?.status !== 'paid' || invoice?.paid !== true) return null;
  if (!Number.isInteger(amountPaid) || amountPaid <= 0 || !paidAt) return null;
  if (!RENEWING_TIERS.has(outcome.tier) || outcome.status !== 'active' || subscription.status !== 'active') return null;
  if (!hasCapturedVipPayment(subscription, invoice)) return null;

  const args = {
    p_user_id: outcome.userId,
    p_stripe_subscription_id: subscriptionId,
    p_stripe_invoice_id: invoiceId,
    p_amount_paid_cents: amountPaid,
    p_paid_at: paidAt,
  };
  if (amountPaid === 100 && outcome.tier === 'monthly' && invoice.billing_reason === 'subscription_create' && isVipIntroSubscription(subscription)) {
    return { kind: 'signup', rpc: 'fn_sp_vip_signup_promo_award', args };
  }
  if (invoice.billing_reason === 'subscription_cycle' && fullVipPrice(outcome.tier, subscription, amountPaid)) {
    return { kind: 'renewal', rpc: 'fn_sp_vip_renewal_promo_award', args };
  }
  return null;
}

// The database may return success for qualification while a component
// remains unpaid. A malformed or missing response must never close the event.
export function isSettledVipAward(kind, data) {
  if (kind === 'renewal') {
    if (data?.diamonds !== 500) return false;
    if (data.success === true) return ['awarded', 'already_awarded'].includes(data.status) && data.amount === 20;
    return data.success === false && data.amount === 0 && ['no_union_club', 'chip_dumping_disqualified'].includes(data.status);
  }
  if (kind !== 'signup' || data?.success !== true || data.status !== 'qualified' || data.diamonds_status !== 'granted' || data.diamonds !== 500) return false;
  if (data.chips_status === 'granted') return data.chips === 25;
  return data.chips === 0 && ['phone_not_verified', 'waiting_for_club_join', 'review_denied',
    'chip_dumping_disqualified'].includes(data.chips_status);
}

export async function applyVipPromoAward(supabase, outcome, invoice, log = console.warn) {
  const award = vipPromoAwardFor(outcome, invoice);
  if (!award) {
    const expected = outcome?.projected && outcome.status === 'active' && invoice?.paid === true
      && (invoice.billing_reason === 'subscription_cycle'
        || (invoice.billing_reason === 'subscription_create' && isVipIntroSubscription(outcome.subscription)));
    if (expected && invoice.amount_paid > 0 && !invoice.charge?.refunded
        && !invoice.charge?.disputed && !(invoice.charge?.amount_refunded > 0)) {
      throw new Error('[vip-promo] paid invoice lacks exact payment authority');
    }
    return { kind: null, status: 'not_earned' };
  }
  const { data, error } = await supabase.rpc(award.rpc, award.args);
  if (error) throw new Error(`[vip-promo] ${award.rpc} failed: ${error.message || error.code || 'unknown error'}`);
  const status = data?.status || 'unknown';
  if (status === 'payment_reversed' || status === 'already_qualified') {
    log(`[vip-promo] ${award.kind} award for ${award.args.p_stripe_invoice_id}: ${status}`);
    return { kind: null, status };
  }
  if (!isSettledVipAward(award.kind, data)) {
    throw new Error(`[vip-promo] ${award.kind} award for ${award.args.p_stripe_invoice_id} is not finished: `
      + `${status}, chips ${data?.chips_status || 'n/a'}, diamonds ${data?.diamonds_status || 'n/a'}`);
  }
  if (data.success !== true) log(`[vip-promo] ${award.kind} award for ${award.args.p_stripe_invoice_id}: ${status}`);
  return { kind: award.kind, status, result: data };
}

// Explicit authenticated receipt recovery. Never admit a new subscription
// from this route. It is restricted to the existing projected owner and
// the exact current initial invoice fetched with the pinned Stripe client.
export async function recoverPaidVipInvoice({ supabase, stripe, userId, subscriptionId, invoiceId }) {
  const denied = { kind: null, status: 'not_earned' };
  if (!userId || !/^sub_[A-Za-z0-9]+$/.test(subscriptionId) || !/^in_[A-Za-z0-9]+$/.test(invoiceId)) return denied;
  const { data, error } = await supabase.from('vip_subscriptions')
    .select('user_id,stripe_subscription_id,stripe_customer_id,status,tier')
    .eq('user_id', userId).eq('stripe_subscription_id', subscriptionId).maybeSingle();
  if (error) throw error;
  if (!data || data.user_id !== userId || data.stripe_subscription_id !== subscriptionId
      || data.status !== 'active' || data.tier !== 'monthly' || !data.stripe_customer_id) return denied;
  const [subscription, invoice] = await Promise.all([
    stripe.subscriptions.retrieve(subscriptionId),
    stripe.invoices.retrieve(invoiceId, { expand: ['charge'] }),
  ]);
  if (subscription?.id !== subscriptionId || invoice?.id !== invoiceId
      || subscription.metadata?.user_id !== userId || objectId(subscription.customer) !== data.stripe_customer_id
      || invoice.billing_reason !== 'subscription_create' || !isVipIntroSubscription(subscription)) return denied;
  const outcome = { projected: true, userId, subscription, tier: data.tier, status: data.status };
  if (vipPromoAwardFor(outcome, invoice)?.kind !== 'signup') return denied;
  return applyVipPromoAward(supabase, outcome, invoice);
}

// Newer event versions can omit charge.invoice. Retrieve through the same
// pinned client as settlement and correlate by charge + invoice, never email.
export async function recordVipPromoReversal(supabase, stripe, chargeRef, event) {
  const chargeId = objectId(chargeRef);
  if (!chargeId) return false;
  const charge = await stripe.charges.retrieve(chargeId, { expand: ['invoice'] });
  if (charge?.id !== chargeId) throw new Error('Stripe returned a different charge');
  const invoice = charge.invoice;
  if (!invoice) return false;
  if (!invoice.id || objectId(invoice.charge) !== chargeId) throw new Error('Cannot verify reversed invoice charge');
  const subscriptionId = objectId(invoice.subscription);
  if (!subscriptionId) return false;
  const { data, error } = await supabase.rpc('fn_sp_vip_promo_payment_reversed', {
    p_stripe_invoice_id: invoice.id,
    p_stripe_subscription_id: subscriptionId,
    p_event: event,
    p_charge_id: chargeId,
  });
  if (error || typeof data !== 'boolean') throw error || new Error('Missing VIP reversal result');
  return data;
}
