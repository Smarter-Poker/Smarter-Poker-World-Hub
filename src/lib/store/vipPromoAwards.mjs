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
 *     invoice). Monthly credits follow the invoice, annual plans share the calendar stipend.
 *
 * Nothing is earned by a failed, open, retrying, zero-amount or refunded-to-0
 * invoice. Both awards are idempotent on the Stripe ids, so a replayed event
 * pays nothing twice.
 */
import { alertEventKey, openFiringAlertIds, recordOperationalAlerts } from '../operationalAlerts.mjs';
import stripeRuntimeMode from './stripeRuntimeMode.js';
import { isVipComebackSubscription, VIP_COMEBACK_OFFER } from './vipComebackOffer.mjs';
import { VIP_MONTHLY_VERSION } from './vipSignupPromo.mjs';
import { isVipIntroSubscription, VIP_INTRO_OFFER } from './vipIntroOffer.mjs';

export const VIP_WEBHOOK_ALERT_SOURCE = 'worldhub.stripe-webhook';
export const VIP_WEBHOOK_UNCONFIRMED_ALERT = 'StripeVipPaymentUnconfirmed';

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
    if (isVipComebackSubscription(subscription)) {
      return tier === VIP_COMEBACK_OFFER.plan && invoice.amount_paid === VIP_COMEBACK_OFFER.firstPeriodCents;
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
  if (invoice.billing_reason === 'subscription_cycle' && fullVipPrice(outcome.tier, subscription, amountPaid)) {
    return { kind: 'renewal', rpc: 'fn_sp_settle_vip_paid_invoice', args: { ...args, p_kind: 'renewal' } };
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

export async function applyVipPromoAward(supabase, outcome, invoice, log = console.warn, options = {}) {
  const award = vipPromoAwardFor(outcome, invoice);
  if (!award) {
    const expected = outcome?.projected && outcome.status === 'active' && invoice?.paid === true
      && (invoice.billing_reason === 'subscription_cycle'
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

export async function resolvePaidVipWebhookAlerts({
  invoiceId = null,
  eventId = null,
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
    if (validInvoice) {
      const byInvoice = await findOpen({
        source: VIP_WEBHOOK_ALERT_SOURCE,
        alertname: VIP_WEBHOOK_UNCONFIRMED_ALERT,
        field: 'invoice_id',
        value: validInvoice,
      });
      for (const id of byInvoice) ids.add(id);
    }
    if (validEvent) {
      const byEvent = await findOpen({
        source: VIP_WEBHOOK_ALERT_SOURCE,
        alertname: VIP_WEBHOOK_UNCONFIRMED_ALERT,
        field: 'event_id',
        value: validEvent,
      });
      for (const id of byEvent) ids.add(id);
    }
    const openIds = [...ids].sort((a, b) => a - b);
    if (!openIds.length) return [];

    const firingKey = alertEventKey({
      source: VIP_WEBHOOK_ALERT_SOURCE,
      alertname: VIP_WEBHOOK_UNCONFIRMED_ALERT,
      payment: validInvoice || validEvent,
    });
    return await record([{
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
        summary: `VIP payment ${validInvoice || validEvent} membership and reward receipts verified settled.`,
      },
    }]);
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
    if (['won', 'warning_closed', 'prevented'].includes(dispute.status)) {
      const { data, error } = await supabase.from('vip_subscriptions')
        .select('stripe_subscription_id').eq('stripe_subscription_id', subscriptionId).maybeSingle();
      if (error) throw error;
      return data?.stripe_subscription_id === subscriptionId ? { reviewStatus: dispute.status } : false;
    }
  }
  const { data, error } = await supabase.rpc('fn_sp_vip_promo_payment_reversed', {
    p_stripe_invoice_id: invoice.id,
    p_stripe_subscription_id: subscriptionId,
    p_event: event,
    p_charge_id: chargeId,
  });
  if (error || typeof data !== 'boolean') throw error || new Error('Missing VIP reversal result');
  return data;
}
