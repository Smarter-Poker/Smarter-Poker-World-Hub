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
  const seconds = Number(invoice?.status_transitions?.paid_at || invoice?.created || 0);
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  return new Date(seconds * 1000).toISOString();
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
  const amountPaid = Number(invoice?.amount_paid);
  const paidAt = paidAtIso(invoice);
  if (!subscriptionId || !invoiceId || !/^in_[A-Za-z0-9]+$/.test(invoiceId)) return null;
  if (objectId(invoice?.subscription) !== subscriptionId) return null;
  if (invoice?.status !== 'paid' || invoice?.paid !== true) return null;
  if (!Number.isInteger(amountPaid) || amountPaid <= 0 || !paidAt) return null;
  if (!RENEWING_TIERS.has(outcome.tier)) return null;

  const args = {
    p_user_id: outcome.userId,
    p_stripe_subscription_id: subscriptionId,
    p_stripe_invoice_id: invoiceId,
    p_amount_paid_cents: amountPaid,
    p_paid_at: paidAt,
  };
  if (outcome.tier === 'monthly' && invoice.billing_reason === 'subscription_create' && isVipIntroSubscription(subscription)) {
    return { kind: 'signup', rpc: 'fn_sp_vip_signup_promo_award', args };
  }
  if (invoice.billing_reason === 'subscription_cycle') {
    return { kind: 'renewal', rpc: 'fn_sp_vip_renewal_promo_award', args };
  }
  return null;
}

/** PostgREST's answer when the function is not installed yet. */
function isMissingFunction(error) {
  return error?.code === 'PGRST202' || /could not find the function/i.test(String(error?.message || ''));
}

/**
 * Did a paid award stop on something that clears by itself? 'frozen' is an
 * engine break (they run every three hours), and the others are a payout that
 * errored. A refusal such as chip_dumping_disqualified is an answer, not a
 * hiccup: the database raises a critical alert for it.
 */
function isUnfinishedAward(kind, data) {
  const unfinished = (status) => /^(frozen|error|failed|disburse_)/.test(String(status || ''));
  if (kind === 'renewal') return data?.success !== true && unfinished(data?.status);
  return unfinished(data?.chips_status) || ['error', 'refused'].includes(data?.diamonds_status);
}

/**
 * Ask the database for the award. A database or network error, or a payout
 * that could not finish yet, throws so Stripe sends the whole (idempotent)
 * event again until it pays (2026-12-18: a player who paid during an engine
 * break was answered 200 and never paid). An award that is not installed yet,
 * or a refusal, is logged and returned.
 */
export async function applyVipPromoAward(supabase, outcome, invoice, log = console.warn) {
  const award = vipPromoAwardFor(outcome, invoice);
  if (!award) return { kind: null, status: 'not_earned' };
  const { data, error } = await supabase.rpc(award.rpc, award.args);
  if (error) {
    if (isMissingFunction(error)) {
      log(`[vip-promo] ${award.rpc} is not installed yet; ${award.args.p_stripe_invoice_id} is left for the backfill`);
      return { kind: award.kind, status: 'not_installed' };
    }
    throw new Error(`[vip-promo] ${award.rpc} failed: ${error.message || error.code || 'unknown error'}`);
  }
  const status = data?.status || 'unknown';
  if (isUnfinishedAward(award.kind, data)) {
    throw new Error(`[vip-promo] ${award.kind} award for ${award.args.p_stripe_invoice_id} is not finished: `
      + `${status}, chips ${data?.chips_status || 'n/a'}, diamonds ${data?.diamonds_status || 'n/a'}`);
  }
  if (data?.success !== true) log(`[vip-promo] ${award.kind} award for ${award.args.p_stripe_invoice_id}: ${status}`);
  return { kind: award.kind, status, result: data };
}
