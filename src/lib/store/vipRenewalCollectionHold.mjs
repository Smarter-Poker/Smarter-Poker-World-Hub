/**
 * THE RENEWAL COLLECTION WINDOW (2026-12-22).
 *
 * Stripe renews a subscription in two steps. At the period boundary it moves
 * the subscription to the next period (status still `active`) and creates the
 * renewal invoice as a DRAFT. About an hour later it finalizes the invoice and
 * charges the card. Until 2026-12-22 nothing covered that hour:
 *
 *   - the webhook (rightly) refuses to project the unpaid month, so
 *     `profiles.vip_expires_at` stayed at the boundary that had just passed,
 *     and every gate that reads `is_vip AND vip_expires_at > now()` turned a
 *     member in good standing into a non-member the second their month ended;
 *   - the hourly `/api/cron/vip-lapse` then cleared `is_vip` as well.
 *
 * So every paying member lost VIP for about an hour on every renewal, at the
 * time of day they signed up, and got it back when the charge went through.
 * The first renewals fall due 2027-01-11; it had never run in production.
 *
 * The rule now: while a renewal invoice exists that Stripe has NOT YET TRIED
 * to charge, the paid term is held open until at most two hours after the
 * period boundary. Nothing else changes:
 *
 *   - a FAILED charge still takes VIP away at once (Dan: no VIP until the
 *     charge is paid). The subscription projection function revokes exactly the
 *     end this subscription wrote, and the hold is written as that end;
 *   - a PAID charge projects the real new month over the hold;
 *   - no event at all: the hold runs out and `expire_lapsed_vip` lapses the
 *     member like any other expired term. Two hours is the most a card that
 *     never pays can ever get, and no award is paid on a hold.
 *
 * The hold is written by the webhook through the same subscription
 * projection function as every other Card VIP write (same paid period start, a later end), so the
 * ledger row and the profile can never disagree and no new database object
 * is needed.
 */
export const VIP_RENEWAL_COLLECTION_HOLD_SECONDS = 2 * 60 * 60;

function objectId(value) {
  if (typeof value === 'string') return value;
  return typeof value?.id === 'string' ? value.id : null;
}

/**
 * { hold: true, paidPeriodStart, holdUntil } (ISO strings) when the renewal
 * invoice is awaiting its FIRST charge attempt and the ledger's paid term ends
 * exactly where the unpaid period starts; otherwise { hold: false, reason }.
 * Pure: it reads only its arguments.
 */
export function vipRenewalCollectionHold({ subscription, invoice, ledger, tier, nowMs = Date.now() } = {}) {
  const no = (reason) => ({ hold: false, reason });
  if (!subscription || !invoice || !ledger) return no('missing');
  if (subscription.status !== 'active' || ledger.status !== 'active') return no('not_active');
  if (subscription.cancel_at_period_end !== false || subscription.pause_collection) return no('not_renewing');
  if (!tier || ledger.tier !== tier) return no('tier_changed');
  if (objectId(subscription.latest_invoice) !== invoice.id
      || objectId(invoice.subscription) !== subscription.id) return no('not_latest_invoice');
  if (!['draft', 'open'].includes(invoice.status) || invoice.paid === true) return no('not_awaiting_charge');
  if (invoice.billing_reason !== 'subscription_cycle') return no('not_a_renewal');
  if (invoice.collection_method !== 'charge_automatically') return no('not_automatic');
  // The whole rule: Stripe has not tried the card yet. One failed attempt
  // (attempt_count 1, status past_due) is a failed renewal and holds nothing.
  if (invoice.attempt_count !== 0 || invoice.attempted === true) return no('already_attempted');
  if (invoice.currency !== 'usd' || !Number.isSafeInteger(invoice.amount_due) || invoice.amount_due <= 0) {
    return no('nothing_due');
  }

  const newStart = subscription.current_period_start;
  const newEnd = subscription.current_period_end;
  if (!Number.isSafeInteger(newStart) || !Number.isSafeInteger(newEnd) || newStart <= 0 || newStart >= newEnd) {
    return no('bad_period');
  }
  const newStartMs = newStart * 1000;
  const paidStartMs = Date.parse(ledger.current_period_start);
  const paidEndMs = Date.parse(ledger.current_period_end);
  if (!Number.isFinite(paidStartMs) || !Number.isFinite(paidEndMs) || paidStartMs >= newStartMs) {
    return no('not_a_continuation');
  }
  const holdUntilMs = newStartMs + VIP_RENEWAL_COLLECTION_HOLD_SECONDS * 1000;
  if (paidEndMs > newStartMs && paidEndMs <= holdUntilMs) return no('already_held');
  // Only the term that ends exactly at this boundary is held. A gap (an
  // earlier lapsed term) or an overlap is not a renewal of the paid month.
  if (paidEndMs !== newStartMs) return no('not_a_continuation');
  if (!Number.isFinite(nowMs) || nowMs >= holdUntilMs) return no('window_passed');
  return {
    hold: true,
    paidPeriodStart: new Date(paidStartMs).toISOString(),
    holdUntil: new Date(holdUntilMs).toISOString(),
  };
}
