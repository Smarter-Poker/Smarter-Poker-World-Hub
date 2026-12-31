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
 *   - A returning member's first $20 month (they pay $20, never $1 again) and a
 *     monthly or yearly renewal invoice (billing_reason subscription_cycle),
 *     PAID with money (the store promises it on every paid Monthly And Yearly
 *     renewal; until 2026-12-18 a yearly one paid no chips): public.fn_sp_vip_renewal_promo_award (25 promo chips, once per
 *     invoice). Monthly credits follow the invoice, annual plans share the calendar stipend.
 *
 * Nothing is earned by a failed, open, retrying, zero-amount or refunded-to-0
 * invoice. Both awards are idempotent on the Stripe ids, so a replayed event
 * pays nothing twice.
 */
import { alertEventKey, openFiringAlertIds, recordOperationalAlerts } from '../operationalAlerts.mjs';
import stripeRuntimeMode from './stripeRuntimeMode.js';
import { VIP_COMPENSATED_REFUND_REASONS as VIP_COMPENSATED_REFUND_REASON_LIST } from './vipCompensatedRefundReasons.mjs';
import { VIP_MONTHLY_VERSION, VIP_SIGNUP_PROMO } from './vipSignupPromo.mjs';
import { isVipIntroSubscription, VIP_INTRO_OFFER } from './vipIntroOffer.mjs';

const VIP_COMPENSATED_REFUND_REASONS = new Set(VIP_COMPENSATED_REFUND_REASON_LIST);

export const VIP_WEBHOOK_ALERT_SOURCE = 'worldhub.stripe-webhook';
export const VIP_WEBHOOK_UNCONFIRMED_ALERT = 'StripeVipPaymentUnconfirmed';
export const PAID_CHECKOUT_UNCONFIRMED_ALERT = 'StripePaidCheckoutUnconfirmed';

export const STRIPE_DISPUTE_ALERTS = Object.freeze([
  'StripeChargeDisputeCreated', 'StripeChargeDisputeUpdated', 'StripeVipDisputeReview',
]);

// One spelling of the key a paid checkout alert is raised under and closed
// under. The two were written by hand in two files, and a refunded Diamond
// pack looked for `diamonds:<id>` while the alert was `diamond:<id>`.
const PAID_CHECKOUT_KEY_PREFIX = Object.freeze({
  diamonds: 'diamond', vip_lifetime: 'vip_lifetime', vip_gift: 'vip_gift',
  merchandise: 'merchandise', commander: 'commander',
});
export function paidCheckoutAlertKey(product, recordId) {
  const prefix = PAID_CHECKOUT_KEY_PREFIX[product];
  if (!prefix || !recordId) throw new Error(`No paid checkout alert key for ${product || 'an unnamed product'}`);
  return `${prefix}:${recordId}`;
}

// What is kept about a failed delivery: a short code, never a message, because
// a provider message can name a person.
export function webhookFailureCode(error, stage = 'handler') {
  const code = String(error?.code || error?.raw?.code || error?.type || error?.name || 'Error');
  return `${stage}:${code}`.replace(/[^A-Za-z0-9_.:-]/g, '').slice(0, 80);
}

export function isPlatformFreezeVipDeferral(dataOrError) {
  if (!dataOrError) return false;
  if (dataOrError.vipFreezeDeferred === true || dataOrError.code === 'VIP_FREEZE_DEFERRED') return true;
  if (dataOrError.status === 'frozen' || dataOrError.chips_status === 'frozen' || dataOrError.diamonds_status === 'frozen') return true;
  if (!dataOrError.status && dataOrError?.diamonds_detail?.reason === 'diamond_issuance_frozen') return true;
  const msg = String(dataOrError?.message || dataOrError?.error || '');
  return /\b(VIP_FREEZE_DEFERRED|platform_frozen)\b/i.test(msg);
}

const RENEWING_TIERS = new Set(['monthly', 'yearly']);
const TRANSIENT_VIP_SQLSTATES = new Set(['40P01', '40001', '55P03', '53300']);
const TRANSIENT_VIP_MESSAGE_RE = /\b(deadlock detected|could not serialize access|canceling statement due to lock timeout|lock timeout|lock_not_available|promo_cashier_lane_busy|too many connections)\b/i;
const DEFAULT_VIP_RPC_RETRY_DELAYS_MS = Object.freeze([40, 100]);

function sleepMs(ms) {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}

export function isTransientVipRpcError(error) {
  if (!error) return false;
  const code = String(error?.code || '').trim().toUpperCase();
  if (TRANSIENT_VIP_SQLSTATES.has(code)) return true;
  const text = `${error?.message || ''} ${error?.details || ''} ${error?.hint || ''}`;
  return TRANSIENT_VIP_MESSAGE_RE.test(text);
}

export async function vipRpcWithRetry(
  supabase,
  rpcName,
  rpcArgs,
  { retryDelaysMs = DEFAULT_VIP_RPC_RETRY_DELAYS_MS, log = console.warn } = {}
) {
  const delays = Array.isArray(retryDelaysMs) ? retryDelaysMs : [];
  for (let attempt = 0; ; attempt++) {
    let result;
    try {
      result = await supabase.rpc(rpcName, rpcArgs);
    } catch (thrown) {
      if (attempt < delays.length && isTransientVipRpcError(thrown)) {
        log(`[vip-promo] transient ${rpcName} contention on attempt ${attempt + 1}; retrying`);
        await sleepMs(delays[attempt]);
        continue;
      }
      throw thrown;
    }
    if (result?.error && attempt < delays.length && isTransientVipRpcError(result.error)) {
      log(`[vip-promo] transient ${rpcName} contention (${result.error.code || 'lock'}) on attempt ${attempt + 1}; retrying`);
      await sleepMs(delays[attempt]);
      continue;
    }
    return result || { data: null, error: null };
  }
}

function objectId(value) {
  if (typeof value === 'string') return value;
  return typeof value?.id === 'string' ? value.id : null;
}

function paidAtIso(invoice) {
  const seconds = invoice?.status_transitions?.paid_at;
  if (!Number.isSafeInteger(seconds) || seconds <= 0 || seconds > 8640000000000) return null;
  return new Date(seconds * 1000).toISOString();
}

// A signed event can be delivered after another subscription or billing
// period has taken over. Only the current, non-prorated recurring line
// proves the paid term. Invoice.period_* describes the preceding cycle.
export function vipPaymentModeMatches(...objects) {
  const mode = objects[0]?.livemode;
  return typeof mode === 'boolean' && objects.every((entry) => entry?.livemode === mode
    && stripeRuntimeMode.stripeEventModeAllowed(entry));
}

export function vipInvoiceTermMatches(subscription, invoice, userId, tier) {
  const item = subscription?.items?.data?.[0];
  const line = invoice?.lines?.data?.[0];
  const start = subscription?.current_period_start;
  const end = subscription?.current_period_end;
  const paid = invoice?.status_transitions?.paid_at;
  const price = item?.price;
  const metadata = invoice?.subscription_details?.metadata;
  const interval = tier === 'monthly' ? 'month' : 'year';
  return Boolean(userId && RENEWING_TIERS.has(tier)
    && (!subscription?.metadata?.user_id || subscription.metadata.user_id === userId)
    && (!metadata?.user_id || metadata.user_id === userId)
    && (!subscription?.metadata?.vip_terms_version || subscription.metadata.vip_terms_version === VIP_MONTHLY_VERSION)
    && (!metadata?.vip_terms_version || metadata.vip_terms_version === VIP_MONTHLY_VERSION)
    && Number.isSafeInteger(start) && Number.isSafeInteger(end)
    && start > 0 && end <= 8640000000000 && Number.isSafeInteger(paid)
    && start <= paid && paid < end
    && subscription.items?.data?.length === 1 && item?.quantity === 1
    && price?.id && price.currency === 'usd' && price.recurring?.interval === interval && price.recurring.interval_count === 1
    && invoice.lines?.has_more === false && invoice.lines?.data?.length === 1
    && line?.type === 'subscription' && line.proration === false && line.quantity === 1
    && objectId(line.subscription) === subscription.id
    && line.period?.start === start && line.period?.end === end
    && line.price?.id === price.id && line.price.currency === 'usd'
    && line.price.recurring?.interval === interval && line.price.recurring.interval_count === 1
    && line.price.unit_amount === price.unit_amount && line.amount === price.unit_amount
    && fullVipPrice(tier, subscription, line.amount));
}

// Some payment methods populate the intent before invoice.charge. Retrieve
// the exact intent, then subject the latest charge to the same checks.
export async function withVipInvoiceCharge(stripe, invoice) {
  const intentId = objectId(invoice?.payment_intent);
  if (!invoice?.paid || !intentId || invoice.charge) return invoice;
  const intent = await stripe.paymentIntents.retrieve(intentId, { expand: ['latest_charge'] });
  const charge = verifiedVipIntentCharge(invoice, intent);
  if (!charge) throw new Error('VIP invoice payment intent does not match');
  return { ...invoice, charge };
}

// A report may already have the expanded intent from its list request.
// Use the same identity checks as the individual settlement and reversal.
export function verifiedVipIntentCharge(invoice, intent) {
  const intentId = objectId(invoice?.payment_intent);
  const charge = intent?.latest_charge;
  if (!invoice?.paid || !intentId || !invoice.id ||
      intent?.id !== intentId || objectId(intent.invoice) !== invoice.id
      || !vipPaymentModeMatches(invoice, intent, charge) || !objectId(charge)
      || objectId(charge.invoice) !== invoice.id || objectId(charge.payment_intent) !== intentId
      || !objectId(invoice.customer) || objectId(charge.customer) !== objectId(invoice.customer)) {
    return null;
  }
  return charge;
}

// The invoice remains 'paid' even after a refund or a dispute. Check the
// pinned, expanded charge, including ownership and the actual captured cents.
export function hasCapturedVipPayment(subscription, invoice) {
  const charge = invoice?.charge;
  const customer = objectId(subscription?.customer);
  const intent = objectId(invoice?.payment_intent);
  return Boolean(customer && intent && objectId(charge) && vipPaymentModeMatches(subscription, invoice, charge)
    && objectId(invoice.subscription) === subscription?.id && objectId(subscription.latest_invoice) === invoice.id
    && objectId(invoice.customer) === customer && objectId(charge.customer) === customer
    && objectId(charge.invoice) === invoice.id && objectId(charge.payment_intent) === intent
    && invoice.currency === 'usd' && charge.currency === 'usd' && !invoice.paid_out_of_band
    && charge.status === 'succeeded' && charge.paid === true && charge.captured === true
    && charge.amount === invoice.amount_paid && charge.amount_captured === invoice.amount_paid
    && charge.refunded === false && charge.amount_refunded === 0 && charge.disputed === false);
}

// Stripe can report an active subscription while its next invoice is still
// open. Never extend access or consume an introductory payment on that signal.
export function vipMembershipPaymentMatches(subscription, invoice, userId, tier) {
  if (!invoice?.paid || invoice.status !== 'paid' || !hasCapturedVipPayment(subscription, invoice)
      || !vipInvoiceTermMatches(subscription, invoice, userId, tier)) return false;
  if (invoice.billing_reason === 'subscription_create') {
    if (isVipIntroSubscription(subscription)) {
      return tier === VIP_INTRO_OFFER.plan && invoice.amount_paid === VIP_INTRO_OFFER.firstPeriodCents;
    }
  } else if (invoice.billing_reason !== 'subscription_cycle') return false;
  return fullVipPrice(tier, subscription, invoice.amount_paid);
}

// switch-vip-plan updates the existing Stripe item in place. Its invoice
// may combine the new recurring line with a credit for the prior plan;
// an unused balance can also pay part or all of subsequent billing cycles.
// This authorizes access only, never a signup or full-price renewal reward.
export function vipSwitchPaymentMatches(subscription, invoice, userId, tier) {
  const meta = subscription?.metadata;
  const oldTier = tier === 'monthly' ? 'yearly' : 'monthly';
  const cents = invoice?.amount_paid;
  const lines = invoice?.lines?.data;
  if (!meta?.plan_switch_request_id || meta.plan_switched_from !== oldTier
      || meta.user_id !== userId || meta.vip_tier !== tier
      || !vipPaymentModeMatches(subscription, invoice) || invoice.status !== 'paid' || invoice.paid !== true
      || objectId(subscription.latest_invoice) !== invoice.id || invoice.currency !== 'usd'
      || !objectId(subscription.customer) || objectId(invoice.customer) !== objectId(subscription.customer)
      || objectId(invoice.subscription) !== subscription.id || invoice.paid_out_of_band
      || invoice.lines?.has_more !== false || !Array.isArray(lines) || !lines.length || lines.length > 3
      || ![cents, invoice.starting_balance, invoice.ending_balance, invoice.total].every(Number.isSafeInteger)
      || cents < 0 || invoice.amount_remaining !== 0 || invoice.amount_due !== cents
      || invoice.starting_balance > 0 || invoice.ending_balance > 0
      || invoice.starting_balance + invoice.total !== cents + invoice.ending_balance
      || (cents > 0 ? !hasCapturedVipPayment(subscription, invoice) : invoice.charge || invoice.payment_intent)) return false;
  const current = lines.filter((line) => line.price?.id === subscription.items?.data?.[0]?.price?.id);
  if (current.length !== 1 || !vipInvoiceTermMatches(subscription,
    { ...invoice, lines: { has_more: false, data: current } }, userId, tier)) return false;
  if (invoice.billing_reason === 'subscription_cycle') {
    return lines.length === 1 && invoice.starting_balance < 0 && invoice.total === current[0].amount
      && cents < invoice.total;
  }
  return invoice.billing_reason === 'subscription_update' && lines.every((line) => line === current[0]
    || (line.proration === true && line.currency === 'usd' && Number.isSafeInteger(line.amount)
      && line.amount <= 0 && objectId(line.subscription) === subscription.id
      && line.price?.recurring?.interval === (oldTier === 'yearly' ? 'year' : 'month')))
    && lines.reduce((sum, line) => sum + line.amount, 0) === invoice.total;
}

export function fullVipPrice(tier, subscription, cents) {
  if (!RENEWING_TIERS.has(tier)) return false;
  const prices = tier === 'monthly' ? [2000, 1999] : [20000, 19999];
  return prices.includes(cents) && subscription.items?.data?.[0]?.price?.unit_amount === cents;
}

// Every $20 charge earns the same: 25 promo chips, 500 Diamonds and the month's
// cosmetic. A member who comes back pays $20 for the first month too, so that
// first invoice is a full-price charge like any renewal. A first yearly
// payment is not a renewal and is not a $20 charge.
export function isFullPriceVipCharge(subscription, invoice, tier) {
  if (invoice?.billing_reason === 'subscription_cycle') return true;
  return invoice?.billing_reason === 'subscription_create' && tier === 'monthly'
    && !isVipIntroSubscription(subscription);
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
  if (!vipMembershipPaymentMatches(subscription, invoice, outcome.userId, outcome.tier)) return null;

  const args = {
    p_user_id: outcome.userId,
    p_stripe_subscription_id: subscriptionId,
    p_stripe_invoice_id: invoiceId,
    p_amount_paid_cents: amountPaid,
    p_paid_at: paidAt,
    p_customer_id: objectId(invoice.customer),
    p_currency: invoice.currency,
    p_charge_id: objectId(invoice.charge),
    p_payment_intent_id: objectId(invoice.payment_intent),
    p_period_start: new Date(subscription.current_period_start * 1000).toISOString(),
    p_period_end: new Date(subscription.current_period_end * 1000).toISOString(),
  };
  if (amountPaid === VIP_INTRO_OFFER.firstPeriodCents && outcome.tier === 'monthly' && invoice.billing_reason === 'subscription_create' && isVipIntroSubscription(subscription)) {
    return { kind: 'signup', rpc: 'fn_sp_settle_vip_paid_invoice', args: { ...args, p_kind: 'signup' } };
  }
  if (isFullPriceVipCharge(subscription, invoice, outcome.tier)
      && fullVipPrice(outcome.tier, subscription, amountPaid)) {
    return { kind: 'renewal', rpc: 'fn_sp_settle_vip_paid_invoice', args: { ...args, p_kind: 'renewal' } };
  }
  return null;
}

// The database may return success for qualification while a component
// remains unpaid. A malformed or missing response must never close the event.
export function isSettledVipAward(kind, data) {
  if (kind === 'renewal') {
    if (data?.diamonds !== 500) return false;
    if (data.success === true) return ['awarded', 'already_awarded'].includes(data.status) && data.amount === VIP_SIGNUP_PROMO.renewalChips;
    return data.success === false && data.amount === 0 && ['no_union_club', 'chip_dumping_disqualified'].includes(data.status);
  }
  if (kind !== 'signup' || data?.success !== true || data.status !== 'qualified' || data.diamonds_status !== 'granted' || data.diamonds !== 500) return false;
  if (data.chips_status === 'granted') return data.chips === 25;
  return data.chips === 0 && ['phone_not_verified', 'waiting_for_club_join', 'review_denied',
    'chip_dumping_disqualified'].includes(data.chips_status);
}

export async function applyVipPromoAward(supabase, outcome, invoice, log = console.warn, options = {}) {
  const award = vipPromoAwardFor(outcome, invoice);
  if (!award) {
    const expected = outcome?.projected && outcome.status === 'active' && invoice?.paid === true
      && (isFullPriceVipCharge(outcome.subscription, invoice, outcome.tier)
        || (invoice.billing_reason === 'subscription_create' && isVipIntroSubscription(outcome.subscription)));
    if (expected && invoice.amount_paid > 0
        && !vipSwitchPaymentMatches(outcome.subscription, invoice, outcome.userId, outcome.tier)
        && !invoice.charge?.refunded
        && !invoice.charge?.disputed && !(invoice.charge?.amount_refunded > 0)) {
      throw new Error('[vip-promo] paid invoice lacks exact payment authority');
    }
    return { kind: null, status: 'not_earned' };
  }
  const { data, error } = await vipRpcWithRetry(supabase, award.rpc, award.args, {
    retryDelaysMs: options.retryDelaysMs,
    log,
  });
  if (error) throw new Error(`[vip-promo] ${award.rpc} failed: ${error.message || error.code || 'unknown error'}`);
  const status = data?.status || 'unknown';
  if (status === 'payment_reversed' || status === 'already_qualified') {
    log(`[vip-promo] ${award.kind} award for ${award.args.p_stripe_invoice_id}: ${status}`);
    return { kind: null, status };
  }
  if (isPlatformFreezeVipDeferral(data)) {
    log(`[vip-promo] ${award.kind} award for ${award.args.p_stripe_invoice_id} deferred during platform freeze`);
    const freezeErr = new Error(`[vip-promo] ${award.kind} award for ${award.args.p_stripe_invoice_id} is not finished (deferred during active platform freeze): `
      + `${status}, chips ${data?.chips_status || 'n/a'}, diamonds ${data?.diamonds_status || 'n/a'}`);
    freezeErr.code = 'VIP_FREEZE_DEFERRED';
    freezeErr.vipFreezeDeferred = true;
    throw freezeErr;
  }
  if (!isSettledVipAward(award.kind, data)) {
    throw new Error(`[vip-promo] ${award.kind} award for ${award.args.p_stripe_invoice_id} is not finished: `
      + `${status}, chips ${data?.chips_status || 'n/a'}, diamonds ${data?.diamonds_status || 'n/a'}`);
  }
  if (data.success !== true) log(`[vip-promo] ${award.kind} award for ${award.args.p_stripe_invoice_id}: ${status}`);
  return { kind: award.kind, status, result: data };
}

export async function isVipInvoiceAlreadySettled(supabase, invoiceId) {
  if (!invoiceId || !/^in_[A-Za-z0-9]+$/.test(invoiceId) || typeof supabase?.from !== 'function') {
    return false;
  }
  try {
    const termRes = await supabase
      .from('vip_paid_invoice_terms')
      .select('stripe_invoice_id, kind, charge_id, payment_intent_id')
      .eq('stripe_invoice_id', invoiceId)
      .maybeSingle();
    const term = termRes?.data;
    if (termRes?.error || !term?.charge_id || !term?.payment_intent_id) return false;
    if (term.kind === 'signup') {
      const awardRes = await supabase
        .from('vip_signup_promo_awards')
        .select('diamonds_status, chips_status, reversed_at')
        .eq('stripe_invoice_id', invoiceId)
        .maybeSingle();
      const award = awardRes?.data;
      if (awardRes?.error || !award || award.reversed_at != null || award.diamonds_status !== 'granted') {
        return false;
      }
      return ['granted', 'phone_not_verified', 'waiting_for_club_join', 'review_denied', 'chip_dumping_disqualified']
        .includes(award.chips_status);
    }
    if (term.kind === 'renewal') {
      const awardRes = await supabase
        .from('vip_renewal_promo_awards')
        .select('status, diamonds, reversed_at')
        .eq('stripe_invoice_id', invoiceId)
        .maybeSingle();
      const award = awardRes?.data;
      if (awardRes?.error || !award || award.reversed_at != null || award.diamonds !== 500) {
        return false;
      }
      return ['awarded', 'already_awarded', 'no_union_club', 'chip_dumping_disqualified'].includes(award.status);
    }
    return false;
  } catch {
    return false;
  }
}

// Fail-closed check for a denied VIP acquisition/reactivation whose exact
// captured invoice payment has already been refunded in full and whose
// subscription has already been canceled by platform compensation.
export async function isVipInvoiceAlreadyCompensated(stripe, invoiceId) {
  if (!invoiceId || !/^in_[A-Za-z0-9]+$/.test(invoiceId)
      || typeof stripe?.invoices?.retrieve !== 'function'
      || typeof stripe?.refunds?.list !== 'function') {
    return false;
  }
  try {
    const rawInvoice = await stripe.invoices.retrieve(invoiceId, {
      expand: ['charge', 'subscription'],
    });
    if (!rawInvoice || rawInvoice.id !== invoiceId) return false;
    const paid = await withVipInvoiceCharge(stripe, rawInvoice);
    const amountPaid = Number(paid?.amount_paid);
    const customerId = objectId(paid?.customer);
    if (!paid || paid.id !== invoiceId || paid.paid !== true || paid.currency !== 'usd'
        || !customerId || !Number.isSafeInteger(amountPaid) || amountPaid <= 0) {
      return false;
    }

    const subRef = paid.subscription || paid.parent?.subscription_details?.subscription;
    const subscriptionId = objectId(subRef);
    if (!subscriptionId || !/^sub_[A-Za-z0-9]+$/.test(subscriptionId)) return false;
    const sub = typeof subRef === 'object' && subRef?.id === subscriptionId && typeof subRef.status === 'string'
      ? subRef
      : (typeof stripe?.subscriptions?.retrieve === 'function'
          ? await stripe.subscriptions.retrieve(subscriptionId)
          : null);
    if (!sub || sub.id !== subscriptionId || sub.status !== 'canceled'
        || objectId(sub.customer) !== customerId || !vipPaymentModeMatches(paid, sub)) {
      return false;
    }

    const charge = paid.charge;
    const chargeId = objectId(charge);
    if (!chargeId || typeof charge !== 'object'
        || charge.refunded !== true || Number(charge.amount_refunded) !== amountPaid
        || charge.currency !== 'usd' || objectId(charge.invoice) !== invoiceId
        || objectId(charge.customer) !== customerId || !vipPaymentModeMatches(paid, charge)) {
      return false;
    }

    const refunds = await stripe.refunds.list({ charge: chargeId, limit: 100 });
    if (!refunds || refunds.has_more !== false || !Array.isArray(refunds.data)) return false;
    return refunds.data.some((refund) =>
      refund?.status === 'succeeded'
      && Number(refund.amount) === amountPaid
      && refund.currency === 'usd'
      && objectId(refund.charge) === chargeId
      && refund.metadata?.stripe_invoice_id === invoiceId
      && refund.metadata?.stripe_subscription_id === subscriptionId
      && VIP_COMPENSATED_REFUND_REASONS.has(refund.metadata?.smarter_poker_reason)
    );
  } catch {
    return false;
  }
}

export async function resolvePaidVipWebhookAlerts({
  invoiceId = null,
  eventId = null,
  resolution = 'settled',
  findOpen = openFiringAlertIds,
  record = recordOperationalAlerts,
  nowMs = Date.now(),
  log = console.warn,
} = {}) {
  const validInvoice = typeof invoiceId === 'string' && /^in_[A-Za-z0-9]+$/.test(invoiceId) ? invoiceId : null;
  const validEvent = typeof eventId === 'string' && /^evt_[A-Za-z0-9_]+$/.test(eventId) ? eventId : null;
  if (!validInvoice && !validEvent) return [];

  const usingDefaultInbox = findOpen === openFiringAlertIds && record === recordOperationalAlerts;
  if (usingDefaultInbox) {
    const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
    const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
    if (!url || !key) return [];
  }

  try {
    const ids = new Set();
    const openByInvoice = validInvoice
      ? await findOpen({
          source: VIP_WEBHOOK_ALERT_SOURCE,
          alertname: VIP_WEBHOOK_UNCONFIRMED_ALERT,
          field: 'invoice_id',
          value: validInvoice,
        })
      : [];
    const openByEvent = validEvent
      ? await findOpen({
          source: VIP_WEBHOOK_ALERT_SOURCE,
          alertname: VIP_WEBHOOK_UNCONFIRMED_ALERT,
          field: 'event_id',
          value: validEvent,
        })
      : [];
    const openIds = [...new Set([...openByInvoice, ...openByEvent])].sort((a, b) => a - b);
    if (!openIds.length) return [];

    const paymentKey = validInvoice || validEvent;
    const firingKey = alertEventKey({
      source: VIP_WEBHOOK_ALERT_SOURCE,
      alertname: VIP_WEBHOOK_UNCONFIRMED_ALERT,
      payment: paymentKey,
    });
    const summary = resolution === 'compensated'
      ? `VIP payment ${paymentKey} automatically refunded and subscription canceled.`
      : `VIP payment ${paymentKey} membership and reward receipts verified settled.`;
    return await record([
      {
        source: VIP_WEBHOOK_ALERT_SOURCE,
        alertname: VIP_WEBHOOK_UNCONFIRMED_ALERT,
        severity: 'info',
        status: 'resolved',
        event_key: `${firingKey}:resolved`,
        payload: {
          ...(validInvoice ? { invoice_id: validInvoice } : {}),
          ...(validEvent ? { resolved_by_event_id: validEvent } : {}),
          resolves: firingKey,
          resolves_event_ids: openIds,
          resolved_at: new Date(nowMs).toISOString(),
          summary,
        },
      },
    ]);
  } catch (err) {
    log('[vip-promo] failed to record VIP operational alert resolution:', err?.message || err);
    return [];
  }
}

// Explicit authenticated receipt recovery. Never admit a new subscription
// from this route. It is restricted to the existing projected owner and
// the exact current initial invoice fetched with the pinned Stripe client.
export async function recoverPaidVipInvoice({ supabase, stripe, userId, subscriptionId, invoiceId }) {
  const denied = { kind: null, status: 'not_earned' };
  if (!userId || !/^sub_[A-Za-z0-9]+$/.test(subscriptionId) || !/^in_[A-Za-z0-9]+$/.test(invoiceId)) return denied;
  const { data, error } = await supabase.from('vip_subscriptions')
    .select('user_id,stripe_subscription_id,stripe_customer_id,status,tier,current_period_start,current_period_end')
    .eq('user_id', userId).eq('stripe_subscription_id', subscriptionId).maybeSingle();
  if (error) throw error;
  const payment = await readVipSignupPayment({ stripe, userId, subscriptionId, invoiceId, membership: data });
  if (!payment) return denied;
  return applyVipPromoAward(supabase, payment.outcome, payment.invoice);
}

// A completed Checkout Session still says paid after a refund. Check the
// current captured invoice and its exact subscription term on reads too.
// This function never admits a subscription or calls a settlement RPC.
export async function readVipSignupPayment({ stripe, userId, subscriptionId, invoiceId, membership }) {
  if (!invoiceId || !subscriptionId || membership?.status !== 'active' || membership.tier !== 'monthly' ||
      membership.user_id !== userId || membership.stripe_subscription_id !== subscriptionId ||
      !membership.stripe_customer_id) return null;
  const [subscription, rawInvoice] = await Promise.all([
    stripe.subscriptions.retrieve(subscriptionId),
    stripe.invoices.retrieve(invoiceId, { expand: ['charge'] }),
  ]);
  if (subscription?.id !== subscriptionId || rawInvoice?.id !== invoiceId
      || subscription.metadata?.user_id !== userId || objectId(subscription.customer) !== membership.stripe_customer_id
      || rawInvoice.billing_reason !== 'subscription_create' || !isVipIntroSubscription(subscription)
      || Date.parse(membership.current_period_start) !== subscription.current_period_start * 1000
      || Date.parse(membership.current_period_end) !== subscription.current_period_end * 1000) return null;
  const invoice = await withVipInvoiceCharge(stripe, rawInvoice);
  const outcome = { projected: true, userId, subscription, tier: membership.tier, status: membership.status };
  return vipPromoAwardFor(outcome, invoice)?.kind === 'signup' ? { outcome, invoice } : null;
}

// Newer event versions can omit charge.invoice. Retrieve through the same
// pinned client as settlement and correlate by charge + invoice, never email.
export async function recordVipPromoReversal(supabase, stripe, chargeRef, event, disputeId = null) {
  const chargeId = objectId(chargeRef);
  if (!chargeId) return false;
  const charge = await stripe.charges.retrieve(chargeId, { expand: ['invoice'] });
  if (charge?.id !== chargeId) throw new Error('Stripe returned a different charge');
  if (!charge.invoice) return false;
  // A paid invoice can still have a null charge pointer. Verify its exact
  // intent just as settlement does, then match the original reversed charge.
  const invoice = await withVipInvoiceCharge(stripe, charge.invoice);
  if (!invoice.id || objectId(invoice.charge) !== chargeId || !vipPaymentModeMatches(charge, invoice)
      || !objectId(invoice.customer) || objectId(invoice.customer) !== objectId(charge.customer)
      || !objectId(invoice.payment_intent) || objectId(invoice.payment_intent) !== objectId(charge.payment_intent)
      || invoice.currency !== 'usd' || charge.currency !== invoice.currency
      || (event === 'charge.refunded' && !(charge.amount_refunded > 0))) {
    throw new Error('Cannot verify reversed invoice charge');
  }
  const subscriptionId = objectId(invoice.subscription);
  if (!subscriptionId) return false;
  // The SQL reversal is deliberately one-way. A won dispute or a stale
  // "created" event arriving after a win must never create a new hold.
  // A prior hold still needs review: a separate refund may also exist.
  if (event.startsWith('charge.dispute.')) {
    if (!disputeId) throw new Error('Cannot verify dispute without its ID');
    const dispute = await stripe.disputes.retrieve(disputeId);
    if (dispute?.id !== disputeId || objectId(dispute.charge) !== chargeId
        || !vipPaymentModeMatches(invoice, dispute) || !dispute.status
        || (dispute.payment_intent && objectId(dispute.payment_intent) !== objectId(charge.payment_intent))) {
      throw new Error('Cannot verify invoice dispute');
    }
    if (isDisputeFavorableClosure(dispute.status)) {
      const { data, error } = await supabase.from('vip_subscriptions')
        .select('stripe_subscription_id').eq('stripe_subscription_id', subscriptionId).maybeSingle();
      if (error) throw error;
      return data?.stripe_subscription_id === subscriptionId
        ? { reviewStatus: dispute.status, invoiceId: invoice.id, subscriptionId, chargeId }
        : false;
    }
    // Returned funds only ever end a hold, and only for a dispute that was won.
    if (event === 'charge.dispute.funds_reinstated') return false;
  }
  const { data, error } = await supabase.rpc('fn_sp_vip_promo_payment_reversed', {
    p_stripe_invoice_id: invoice.id,
    p_stripe_subscription_id: subscriptionId,
    p_event: event,
    p_charge_id: chargeId,
  });
  if (error || typeof data !== 'boolean') throw error || new Error('Missing VIP reversal result');
  if (event === 'charge.refunded' && data === true) {
    await resolvePaidVipWebhookAlerts({
      invoiceId: invoice.id,
      resolution: 'compensated',
    });
  }
  return data;
}

export function isDisputeFavorableClosure(status) {
  return ['won', 'warning_closed', 'prevented'].includes(String(status || ''));
}

export async function reconcileWonVipPromoDispute(supabase, reversal, eventType) {
  const event = eventType === 'charge.dispute.closed' ? 'charge.dispute.closed:won'
    : eventType === 'charge.dispute.funds_reinstated' ? eventType : null;
  if (!event) return false;
  if (!reversal || typeof reversal !== 'object') return false;
  if (!isDisputeFavorableClosure(reversal.reviewStatus)) return false;
  if (!reversal.invoiceId || !reversal.subscriptionId || !reversal.chargeId) return false;
  if (typeof supabase?.rpc !== 'function') return false;
  const { data, error } = await supabase.rpc('fn_sp_vip_promo_payment_reversed', {
    p_stripe_invoice_id: reversal.invoiceId,
    p_stripe_subscription_id: reversal.subscriptionId,
    p_event: event,
    p_charge_id: reversal.chargeId,
  });
  if (error) throw error;
  return Boolean(data);
}

// Does a reward hold still stand on this invoice? An unreadable answer is
// "yes": a person looks, rather than a held reward being forgotten.
export async function isVipReversalHoldOpen(supabase, invoiceId) {
  if (!invoiceId || typeof supabase?.from !== 'function') return true;
  try {
    const { data, error } = await supabase.from('financial_alerts').select('id')
      .eq('source', 'vip_promo_reversal').eq('resolved', false)
      .eq('context->>stripe_invoice_id', invoiceId).limit(1);
    return Boolean(error) || !Array.isArray(data) || data.length > 0;
  } catch {
    return true;
  }
}

// Closes every open alert of one dispute. It throws when the inbox cannot be
// read or written, so Stripe delivers the closing event again.
export async function resolveStripeDisputeAlerts({
  disputeId, status = null, correlation = null, keepReview = false,
  findOpen = openFiringAlertIds, record = recordOperationalAlerts, nowMs = Date.now(),
} = {}) {
  if (!/^[A-Za-z0-9_]{3,255}$/.test(String(disputeId || ''))) return [];
  const rows = [];
  for (const alertname of STRIPE_DISPUTE_ALERTS) {
    if (keepReview && alertname === 'StripeVipDisputeReview') continue;
    const openIds = await findOpen({
      source: VIP_WEBHOOK_ALERT_SOURCE, alertname, field: 'dispute_id', value: disputeId,
    });
    if (!openIds.length) continue;
    const key = alertEventKey({ source: VIP_WEBHOOK_ALERT_SOURCE, alertname, dispute_id: disputeId });
    rows.push({
      source: VIP_WEBHOOK_ALERT_SOURCE, alertname, severity: 'info', status: 'resolved',
      event_key: `${key}:resolved:${Math.max(...openIds)}`,
      payload: {
        dispute_id: disputeId, dispute_status: status, correlation,
        resolves_event_ids: [...openIds].sort((a, b) => a - b),
        resolved_at: new Date(nowMs).toISOString(),
        summary: `Stripe dispute ${disputeId} has ended (${status || 'status unknown'}).`,
      },
    });
  }
  return rows.length ? record(rows) : [];
}

export async function canCoalesceSettledVipWebhookBurst(supabase, event) {
  if (!event || typeof supabase?.from !== 'function') return null;
  const type = event.type;
  const obj = event.data?.object;
  if (!obj || !stripeRuntimeMode.stripeEventModeAllowed(obj)) return null;

  let subscriptionId = null;
  let customerId = null;
  let invoiceId = null;
  let expectedPeriodStartMs = null;
  let expectedPeriodEndMs = null;
  let expectedCancelAtPeriodEnd = null;

  if (type === 'customer.subscription.created' || type === 'customer.subscription.updated') {
    if (obj.status !== 'active' || typeof obj.cancel_at_period_end !== 'boolean') return null;
    if (obj.metadata?.venue_id || obj.metadata?.commander_tier || obj.metadata?.app === 'club_commander'
        || obj.metadata?.app === 'club_commander_member_plan' || obj.metadata?.plan_switch_request_id) {
      return null;
    }
    subscriptionId = objectId(obj);
    customerId = objectId(obj.customer);
    invoiceId = objectId(obj.latest_invoice);
    const singleItem = Array.isArray(obj.items?.data) && obj.items.data.length === 1 ? obj.items.data[0] : null;
    const periodStart = Number.isSafeInteger(obj.current_period_start)
      ? obj.current_period_start
      : singleItem?.current_period_start;
    const periodEnd = Number.isSafeInteger(obj.current_period_end)
      ? obj.current_period_end
      : singleItem?.current_period_end;
    if (!Number.isSafeInteger(periodStart) || !Number.isSafeInteger(periodEnd)) return null;
    expectedPeriodStartMs = periodStart * 1000;
    expectedPeriodEndMs = periodEnd * 1000;
    expectedCancelAtPeriodEnd = obj.cancel_at_period_end;
  } else if (type === 'invoice.payment_succeeded') {
    if (obj.status !== 'paid' || obj.paid === false || !Number.isSafeInteger(obj.amount_paid) || obj.amount_paid <= 0) {
      return null;
    }
    const meta = {
      ...(obj.subscription_details?.metadata || {}),
      ...(obj.parent?.subscription_details?.metadata || {}),
      ...(obj.metadata || {}),
    };
    if (meta.venue_id || meta.commander_tier || meta.app === 'club_commander'
        || meta.app === 'club_commander_member_plan' || meta.plan_switch_request_id) {
      return null;
    }
    subscriptionId = objectId(obj.subscription || obj.parent?.subscription_details?.subscription || obj.subscription_details?.subscription);
    customerId = objectId(obj.customer);
    invoiceId = objectId(obj);
    const lines = obj.lines?.data;
    if (obj.lines?.has_more !== false || !Array.isArray(lines) || lines.length !== 1) return null;
    const line = lines[0];
    const isStandardSubscriptionLine = (line?.type === 'subscription' && line.proration === false)
      || (line?.parent?.type === 'subscription_item_details' && line.parent.subscription_item_details?.proration === false);
    if (!isStandardSubscriptionLine) return null;
    if (!Number.isSafeInteger(line.period?.start) || !Number.isSafeInteger(line.period?.end)) return null;
    expectedPeriodStartMs = line.period.start * 1000;
    expectedPeriodEndMs = line.period.end * 1000;
  } else {
    return null;
  }

  if (!/^sub_[A-Za-z0-9]+$/.test(subscriptionId || '')
      || !/^cus_[A-Za-z0-9]+$/.test(customerId || '')
      || !/^in_[A-Za-z0-9]+$/.test(invoiceId || '')) {
    return null;
  }

  try {
    const subRes = await supabase
      .from('vip_subscriptions')
      .select('user_id, stripe_subscription_id, stripe_customer_id, tier, status, current_period_start, current_period_end, cancel_at_period_end')
      .eq('stripe_subscription_id', subscriptionId)
      .maybeSingle();
    const row = subRes?.data;
    if (subRes?.error || !row?.user_id || row.status !== 'active' || row.stripe_customer_id !== customerId) {
      return null;
    }
    if (Date.parse(row.current_period_start) !== expectedPeriodStartMs
        || Date.parse(row.current_period_end) !== expectedPeriodEndMs) {
      return null;
    }
    if (expectedCancelAtPeriodEnd !== null && Boolean(row.cancel_at_period_end) !== expectedCancelAtPeriodEnd) {
      return null;
    }
    const claimRes = await supabase
      .from('vip_subscription_checkout_claims')
      .select('state')
      .eq('user_id', row.user_id)
      .maybeSingle();
    if (claimRes?.error || claimRes?.data?.state === 'admitting') {
      return null;
    }
    if (!(await isVipInvoiceAlreadySettled(supabase, invoiceId))) {
      return null;
    }
    return {
      coalesced: true,
      userId: row.user_id,
      tier: row.tier,
      subscriptionId,
      invoiceId,
    };
  } catch {
    return null;
  }
}

export function extractPaidNonVipStripeCheckout(event) {
  const type = event?.type;
  const obj = event?.data?.object;
  if (!obj) return null;
  const eventId = typeof event?.id === 'string' && event.id ? event.id : null;

  const meta = {
    ...(obj.lines?.data?.[0]?.metadata || {}),
    ...(obj.subscription_details?.metadata || {}),
    ...(obj.parent?.subscription_details?.metadata || {}),
    ...(obj.metadata || {}),
  };

  const isCommander = Boolean(
    meta?.venue_id
    || meta?.commander_tier
    || meta?.product === 'club_commander'
    || meta?.app === 'club_commander'
    || meta?.app === 'club_commander_member_plan'
  );
  if (isCommander) {
    const isPaidCheckout = (type === 'checkout.session.completed' || type === 'checkout.session.async_payment_succeeded')
      && obj.payment_status === 'paid'
      && Number.isSafeInteger(obj.amount_total)
      && obj.amount_total > 0;
    const isPaidInvoice = type === 'invoice.payment_succeeded'
      && (obj.paid === true || obj.status === 'paid')
      && obj.paid !== false
      && Number.isSafeInteger(obj.amount_paid)
      && obj.amount_paid > 0;
    if (!isPaidCheckout && !isPaidInvoice) return null;
    const subId = objectId(obj.subscription || obj.parent?.subscription_details?.subscription || obj.subscription_details?.subscription);
    const invId = type === 'invoice.payment_succeeded' ? objectId(obj) : objectId(obj.invoice);
    const sessId = isPaidCheckout ? objectId(obj) : null;
    const primaryKey = invId ? `commander:${invId}` : sessId ? `commander:${sessId}` : subId ? `commander:${subId}` : null;
    if (!primaryKey) return null;
    const keys = [primaryKey];
    if (subId && primaryKey !== `commander:${subId}`) keys.push(`commander:${subId}`);
    if (sessId) keys.push(`session:${sessId}`);
    return {
      product: 'commander',
      eventId,
      primaryKey,
      keys: [...new Set(keys)],
      subscriptionId: subId || null,
      sessionId: sessId || null,
      invoiceId: invId || null,
      amountCents: isPaidInvoice ? obj.amount_paid : obj.amount_total,
    };
  }

  if (type !== 'checkout.session.completed' && type !== 'checkout.session.async_payment_succeeded') {
    return null;
  }
  if (obj.mode !== 'payment' || obj.payment_status !== 'paid') return null;
  if (!Number.isSafeInteger(obj.amount_total) || obj.amount_total <= 0) return null;

  const sessionId = objectId(obj);
  const productType = meta?.type;
  if (productType === 'diamonds' && meta.purchase_id) {
    return {
      product: 'diamonds',
      eventId,
      recordId: meta.purchase_id,
      primaryKey: paidCheckoutAlertKey('diamonds', meta.purchase_id),
      keys: [paidCheckoutAlertKey('diamonds', meta.purchase_id), ...(sessionId ? [`session:${sessionId}`] : [])],
      sessionId,
      amountCents: obj.amount_total,
    };
  }
  if (productType === 'vip_lifetime' && meta.purchase_id) {
    return {
      product: 'vip_lifetime',
      eventId,
      recordId: meta.purchase_id,
      primaryKey: paidCheckoutAlertKey('vip_lifetime', meta.purchase_id),
      keys: [paidCheckoutAlertKey('vip_lifetime', meta.purchase_id), ...(sessionId ? [`session:${sessionId}`] : [])],
      sessionId,
      amountCents: obj.amount_total,
    };
  }
  if (productType === 'vip_gift' && meta.gift_id) {
    return {
      product: 'vip_gift',
      eventId,
      recordId: meta.gift_id,
      primaryKey: paidCheckoutAlertKey('vip_gift', meta.gift_id),
      keys: [paidCheckoutAlertKey('vip_gift', meta.gift_id), ...(sessionId ? [`session:${sessionId}`] : [])],
      sessionId,
      amountCents: obj.amount_total,
    };
  }
  if (productType === 'merchandise' && meta.order_id) {
    return {
      product: 'merchandise',
      eventId,
      recordId: meta.order_id,
      primaryKey: paidCheckoutAlertKey('merchandise', meta.order_id),
      keys: [paidCheckoutAlertKey('merchandise', meta.order_id), ...(sessionId ? [`session:${sessionId}`] : [])],
      sessionId,
      amountCents: obj.amount_total,
    };
  }
  return null;
}

export async function isPaidStripeCheckoutAlreadySettled(supabase, descriptor) {
  if (!descriptor || typeof supabase?.from !== 'function') return false;
  try {
    if (descriptor.product === 'diamonds' && descriptor.recordId) {
      const { data, error } = await supabase
        .from('diamond_purchases')
        .select('status')
        .eq('id', descriptor.recordId)
        .maybeSingle();
      return !error && ['completed', 'refunded'].includes(data?.status);
    }
    if (descriptor.product === 'vip_lifetime' && descriptor.recordId) {
      const { data, error } = await supabase
        .from('vip_lifetime_purchases')
        .select('status')
        .eq('id', descriptor.recordId)
        .maybeSingle();
      return !error && ['completed', 'refunded'].includes(data?.status);
    }
    if (descriptor.product === 'vip_gift' && descriptor.recordId) {
      const { data, error } = await supabase
        .from('vip_gifts')
        .select('status')
        .eq('id', descriptor.recordId)
        .maybeSingle();
      return !error && ['available', 'redeemed', 'returned', 'refunded'].includes(data?.status);
    }
    if (descriptor.product === 'merchandise' && descriptor.recordId) {
      const { data, error } = await supabase
        .from('merchandise_orders')
        .select('status')
        .eq('id', descriptor.recordId)
        .maybeSingle();
      return !error && ['paid', 'processing', 'shipped', 'delivered', 'refunded'].includes(data?.status);
    }
    if (descriptor.product === 'commander') {
      if (!descriptor.eventId) return false;
      const { data, error } = await supabase
        .from('stripe_webhook_events')
        .select('processing_status')
        .eq('event_id', descriptor.eventId)
        .maybeSingle();
      return !error && data?.processing_status === 'done';
    }
    return false;
  } catch {
    return false;
  }
}

export async function resolvePaidStripeCheckoutAlerts({
  checkoutKeys = [],
  eventId = null,
  resolution = 'settled',
  findOpen = openFiringAlertIds,
  record = recordOperationalAlerts,
  nowMs = Date.now(),
  log = console.warn,
} = {}) {
  const validKeys = (Array.isArray(checkoutKeys) ? checkoutKeys : [checkoutKeys])
    .filter((k) => typeof k === 'string' && /^[A-Za-z0-9:_-]{3,220}$/.test(k));
  const validEvent = typeof eventId === 'string' && /^evt_[A-Za-z0-9_]+$/.test(eventId) ? eventId : null;
  if (!validKeys.length && !validEvent) return [];

  const usingDefaultInbox = findOpen === openFiringAlertIds && record === recordOperationalAlerts;
  if (usingDefaultInbox) {
    const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
    const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
    if (!url || !key) return [];
  }

  try {
    const resolutions = [];
    for (const key of validKeys) {
      const openByKey = await findOpen({
        source: VIP_WEBHOOK_ALERT_SOURCE,
        alertname: PAID_CHECKOUT_UNCONFIRMED_ALERT,
        field: 'checkout_key',
        value: key,
      });
      const openByEvent = validEvent
        ? await findOpen({
            source: VIP_WEBHOOK_ALERT_SOURCE,
            alertname: PAID_CHECKOUT_UNCONFIRMED_ALERT,
            field: 'event_id',
            value: validEvent,
          })
        : [];
      const openIds = [...new Set([...openByKey, ...openByEvent])].sort((a, b) => a - b);
      if (!openIds.length) continue;
      const firingKey = alertEventKey({
        source: VIP_WEBHOOK_ALERT_SOURCE,
        alertname: PAID_CHECKOUT_UNCONFIRMED_ALERT,
        checkout: key,
      });
      const summary = resolution === 'refunded'
        ? `Paid Stripe checkout ${key} refunded and reconciled.`
        : `Paid Stripe checkout ${key} verified settled.`;
      resolutions.push({
        source: VIP_WEBHOOK_ALERT_SOURCE,
        alertname: PAID_CHECKOUT_UNCONFIRMED_ALERT,
        severity: 'info',
        status: 'resolved',
        event_key: `${firingKey}:resolved`,
        payload: {
          checkout_key: key,
          ...(validEvent ? { resolved_by_event_id: validEvent } : {}),
          resolves: firingKey,
          resolves_event_ids: openIds,
          resolved_at: new Date(nowMs).toISOString(),
          summary,
        },
      });
    }
    return resolutions.length ? await record(resolutions) : [];
  } catch (err) {
    log('[stripe-webhook] failed to record paid checkout operational alert resolution:', err?.message || err);
    return [];
  }
}

const SAFE_PM_TYPE_RE = /^[a-z0-9_]{1,32}$/;
const SAFE_RPC_NAME_RE = /\b(fn_sp_[a-z0-9_]+|apply_vip_[a-z0-9_]+|claim_stripe_[a-z0-9_]+|complete_stripe_[a-z0-9_]+)\b/i;

/**
 * Extract PII-free diagnostic fields for StripeVipPaymentUnconfirmed alerts
 * so operators can immediately tell WHY a paid VIP webhook failed (for example,
 * a py_ Cash App Pay charge rejected by an RPC, or lock contention) without
 * leaking emails, user IDs, or full provider secrets.
 */
export function extractVipWebhookFailureDiagnostics({ error = null, event = null, verifiedPayment = null } = {}) {
  const diag = {};
  if (typeof event?.type === 'string' && /^[a-z0-9_.]{1,64}$/i.test(event.type)) {
    diag.event_type = event.type;
  }

  const chargeObj = verifiedPayment?.invoice?.charge ?? event?.data?.object?.charge ?? null;
  const chargeId = objectId(chargeObj);
  if (chargeId) {
    if (chargeId.startsWith('ch_')) diag.charge_id_prefix = 'ch_';
    else if (chargeId.startsWith('py_')) diag.charge_id_prefix = 'py_';
    else diag.charge_id_prefix = 'other';
  }

  const pmType = typeof chargeObj?.payment_method_details?.type === 'string'
    ? chargeObj.payment_method_details.type.toLowerCase()
    : (Array.isArray(event?.data?.object?.payment_method_types) && event.data.object.payment_method_types.length === 1
        ? String(event.data.object.payment_method_types[0] || '').toLowerCase()
        : null);
  if (pmType && SAFE_PM_TYPE_RE.test(pmType)) {
    diag.payment_method_type = pmType;
  }

  const msg = String(error?.message || error?.error || '');
  const code = String(error?.code || '').trim().toUpperCase();
  const rpcMatch = msg.match(SAFE_RPC_NAME_RE);
  if (rpcMatch) diag.rpc_name = rpcMatch[1].toLowerCase();

  if (isPlatformFreezeVipDeferral(error)) {
    diag.failure_code = 'frozen';
  } else if (/paid invoice lacks exact payment authority/i.test(msg)) {
    diag.failure_code = 'payment_authority_mismatch';
  } else if (/invalid_request/i.test(msg)) {
    diag.failure_code = 'invalid_request';
  } else if (/disburse_refused/i.test(msg)) {
    diag.failure_code = 'disburse_refused';
  } else if (/subscription_mismatch/i.test(msg)) {
    diag.failure_code = 'subscription_mismatch';
  } else if (/payment_reversed/i.test(msg)) {
    diag.failure_code = 'payment_reversed';
  } else if (/is not finished:/i.test(msg)) {
    diag.failure_code = 'award_not_finished';
  } else if (/^[0-9A-Z]{5}$/.test(code)) {
    diag.failure_code = `sqlstate_${code}`;
  } else if (rpcMatch) {
    diag.failure_code = 'rpc_failed';
  } else if (error) {
    diag.failure_code = 'handler_error';
  }

  return diag;
}

/**
 * Operator-triggered settlement for a single verified paid Stripe VIP invoice
 * (signup or renewal). Never creates a new subscription or bypasses Stripe/DB
 * ownership checks; uses the exact same locked settlement RPC as the webhook
 * and resolves open StripeVipPaymentUnconfirmed alerts once settled.
 */
export async function settlePaidVipInvoiceById({
  supabase,
  stripe,
  invoiceId,
  resolveAlerts = resolvePaidVipWebhookAlerts,
} = {}) {
  const cleanInvoiceId = typeof invoiceId === 'string' ? invoiceId.trim() : '';
  if (!/^in_[A-Za-z0-9]+$/.test(cleanInvoiceId)) {
    return { ok: false, kind: null, status: 'invalid_invoice_id', diamonds: 0, chips: 0, alertsResolved: 0 };
  }
  const rawInvoice = await stripe.invoices.retrieve(cleanInvoiceId, { expand: ['charge'] });
  if (!rawInvoice || rawInvoice.id !== cleanInvoiceId || rawInvoice.status !== 'paid' || rawInvoice.paid !== true) {
    return { ok: false, kind: null, status: 'invoice_not_paid', diamonds: 0, chips: 0, alertsResolved: 0 };
  }
  const invoice = await withVipInvoiceCharge(stripe, rawInvoice);
  if (invoice.charge?.refunded || invoice.charge?.amount_refunded > 0 || invoice.charge?.disputed) {
    return { ok: false, kind: null, status: 'payment_reversed', diamonds: 0, chips: 0, alertsResolved: 0 };
  }
  const subscriptionId = objectId(invoice.subscription || invoice.parent?.subscription_details?.subscription);
  const customerId = objectId(invoice.customer);
  if (!/^sub_[A-Za-z0-9]+$/.test(subscriptionId || '') || !/^cus_[A-Za-z0-9]+$/.test(customerId || '')) {
    return { ok: false, kind: null, status: 'not_a_vip_subscription', diamonds: 0, chips: 0, alertsResolved: 0 };
  }
  const [subscription, subRes] = await Promise.all([
    stripe.subscriptions.retrieve(subscriptionId),
    supabase.from('vip_subscriptions')
      .select('user_id,stripe_subscription_id,stripe_customer_id,status,tier,current_period_start,current_period_end')
      .eq('stripe_subscription_id', subscriptionId)
      .maybeSingle(),
  ]);
  if (subRes?.error) throw subRes.error;
  const membership = subRes?.data;
  if (!membership?.user_id || membership.status !== 'active'
      || membership.stripe_customer_id !== customerId
      || !subscription || subscription.id !== subscriptionId
      || objectId(subscription.customer) !== customerId
      || subscription.metadata?.user_id !== membership.user_id
      || !vipPaymentModeMatches(subscription, invoice)
      || Date.parse(membership.current_period_start) !== subscription.current_period_start * 1000
      || Date.parse(membership.current_period_end) !== subscription.current_period_end * 1000) {
    return { ok: false, kind: null, status: 'subscription_mismatch', diamonds: 0, chips: 0, alertsResolved: 0 };
  }
  const outcome = {
    projected: true,
    userId: membership.user_id,
    subscription,
    tier: membership.tier,
    status: membership.status,
  };
  const promo = await applyVipPromoAward(supabase, outcome, invoice);
  if (!promo?.kind) {
    return {
      ok: false,
      kind: null,
      status: promo?.status || 'not_earned',
      diamonds: 0,
      chips: 0,
      alertsResolved: 0,
    };
  }
  const resolved = typeof resolveAlerts === 'function'
    ? await resolveAlerts({ invoiceId: cleanInvoiceId })
    : [];
  const diamonds = Number(promo.result?.diamonds || 0);
  const chips = Number(promo.kind === 'renewal' ? (promo.result?.amount || 0) : (promo.result?.chips || 0));
  return {
    ok: true,
    kind: promo.kind,
    status: promo.status,
    diamonds,
    chips,
    alertsResolved: Array.isArray(resolved) ? resolved.length : 0,
  };
}
