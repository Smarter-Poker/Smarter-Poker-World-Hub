import { verifiedVipIntentCharge, vipPaymentModeMatches } from './vipPromoAwards.mjs';
import { isVipIntroSubscription, vipFullPriceRenewalDecision } from './vipIntroOffer.mjs';
import { isVipComebackSubscription } from './vipComebackOffer.mjs';

// Server only. Never send a Stripe object, provider ID, or raw provider error
// to Manage. Signed PDF links belong only in the private, no-store response.
const id = value => typeof value === 'string' ? value : value?.id;
const positiveTime = n => Number.isSafeInteger(n) && n > 0 && n < 8640000000000;
const iso = n => positiveTime(n) ? new Date(n * 1000).toISOString() : null;
const money = n => Number.isSafeInteger(n) && n >= 0;
const options = { timeout: 3500, maxNetworkRetries: 0 };

// The same expanded payment intent can establish charge identity when the
// invoice has no direct charge. No per-invoice network requests are needed.
function withCharge(row) {
  return !row || row.charge || !row.paid ? row : {
    ...row, charge: verifiedVipIntentCharge(row, row.payment_intent),
  };
}

function captured(row, customer) {
  const charge = row?.charge;
  return Boolean(row?.id && row.status === 'paid' && row.paid === true && !row.paid_out_of_band &&
    id(row.customer) === customer && id(charge) && vipPaymentModeMatches(row, charge) &&
    id(row.payment_intent) && id(charge.payment_intent) === id(row.payment_intent) &&
    charge.amount_captured === row.amount_paid && charge.paid === true && charge.captured === true &&
    charge.status === 'succeeded' && id(charge.invoice) === row.id && id(charge.customer) === customer &&
    charge.currency === 'usd' && charge.amount === row.amount_paid && money(row.amount_paid) && row.amount_paid > 0);
}

// Paid invoices stay paid in Stripe after a refund. A reversed or disputed
// payment cannot establish eligibility to apply full-price plan credits.
export function verifiedRenewalInvoices(list, customer) {
  if (!customer || !Array.isArray(list?.data)) return null;
  return {
    has_more: list.has_more,
    data: list.data.map(withCharge).filter(row => captured(row, customer) && row.billing_reason === 'subscription_cycle' &&
      row.charge.refunded === false && row.charge.amount_refunded === 0 && row.charge.disputed === false &&
      row.amount_paid >= 2000),
  };
}

export function vipInvoicePdf(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash) return null;
    const prefix = url.hostname === 'pay.stripe.com' ? '/invoice/' :
      url.hostname === 'invoice.stripe.com' ? '/i/' : null;
    return prefix && url.pathname.startsWith(prefix) && url.pathname.endsWith('/pdf') ? url.href : null;
  } catch { return null; }
}

// One paid line proves one covered period, not an uninterrupted membership
// since the account was created. Stop at any gap, reversed charge or page end.
function coverageStart(periods, now) {
  let start = now;
  for (const [from, to] of periods.sort((a, b) => b[1] - a[1])) {
    if (from <= start && to >= start && (start !== now || to > now)) start = from;
  }
  return start < now ? iso(start) : null;
}

export async function readVipMemberBilling(stripe, userId, customer, subscription, now = Date.now()) {
  if (!stripe || !userId || !/^cus_[a-z0-9]+$/i.test(customer) || !/^sub_[a-z0-9]+$/i.test(subscription)) return null;
  try {
    const [live, list] = await Promise.all([
      stripe.subscriptions.retrieve(subscription, {}, options),
      stripe.invoices.list({ customer, subscription, limit: 24, expand: ['data.charge', 'data.payment_intent.latest_charge'] }, options),
    ]);
    if (live?.id !== subscription || id(live.customer) !== customer ||
        live.metadata?.user_id !== userId || live.metadata.type !== 'subscription' ||
        live.metadata.venue_id || !['monthly', 'yearly'].includes(live.metadata.vip_tier) ||
        !Array.isArray(list?.data) || typeof live.cancel_at_period_end !== 'boolean') return null;
    const periods = [];
    const invoices = [];
    let partial = Boolean(list.has_more);
    let nextAttempt = null;
    for (const row of list.data.slice(0, 24).map(withCharge)) {
      if (!row?.id || id(row.customer) !== customer || id(row.subscription) !== subscription ||
          row.currency !== 'usd' || !['open', 'paid', 'void', 'uncollectible'].includes(row.status) ||
          !iso(row.created) || !money(row.amount_paid) || !money(row.amount_remaining)) {
        partial = true;
        continue;
      }
      const charge = row.charge;
      const paid = row.status === 'paid' && row.paid === true;
      const confirmed = captured(row, customer);
      const refunded = confirmed && (charge.refunded === true || charge.amount_refunded > 0);
      const reversed = refunded || (confirmed && charge.disputed === true);
      const clear = confirmed && !reversed && charge.refunded === false &&
        charge.amount_refunded === 0 && charge.disputed === false;
      if (clear && !row.lines?.has_more && Array.isArray(row.lines?.data)) {
        for (const line of row.lines.data) {
          const period = line?.period;
          if (line?.type === 'subscription' && !line.proration && id(line.subscription) === subscription &&
              positiveTime(period?.start) && positiveTime(period?.end) && period.start < period.end) {
            // This describes contiguous invoiced coverage, not device usage.
            periods.push([period.start, period.end]);
          }
        }
      }
      if (row.status === 'open' && row.id === id(live.latest_invoice) && row.next_payment_attempt * 1000 > now) {
        nextAttempt = iso(row.next_payment_attempt);
      }
      invoices.push({
        date: iso(row.created),
        status: reversed ? (charge.disputed ? 'Disputed' : charge.refunded ? 'Refunded' : 'Partial Refund')
          : clear ? 'Paid' : paid ? 'Invoice Settled' : row.status === 'open' ? 'Open'
            : row.status === 'void' ? 'Void' : 'Uncollectible',
        cents: row.status === 'open' ? row.amount_remaining : row.amount_paid,
        pdf: vipInvoicePdf(row.invoice_pdf),
      });
    }
    let nextAmountCents = null;
    if (live.status === 'active' && !live.cancel_at_period_end && !live.cancel_at) {
      try {
        const upcoming = await stripe.invoices.createPreview({ customer, subscription }, options);
        if (id(upcoming.customer) === customer && id(upcoming.subscription) === subscription &&
            upcoming.currency === 'usd' && money(upcoming.amount_due)) nextAmountCents = upcoming.amount_due;
      } catch { /* Discounts, customer credits and tax make a guessed charge unsafe. */ }
    }
    return {
      invoices, partial, nextAttempt, nextAmountCents,
      switchLocked: (isVipIntroSubscription(live) || isVipComebackSubscription(live)) &&
        vipFullPriceRenewalDecision(live, verifiedRenewalInvoices(list, customer)) === 'locked',
      currentSince: live.status === 'active' ? coverageStart(periods, Math.floor(now / 1000)) : null,
      subscriptionStart: iso(live.start_date),
      tier: live.metadata.vip_tier,
      periodEnd: iso(live.current_period_end),
      cancelAtPeriodEnd: live.cancel_at_period_end,
      cancelAt: iso(live.cancel_at),
      status: live.status,
    };
  } catch {
    // Optional invoice access must never disable cancellation or card updates.
    return null;
  }
}
