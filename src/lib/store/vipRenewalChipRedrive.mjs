/**
 * A PAID RENEWAL IS NEVER LEFT WITHOUT ITS 20 PROMO CHIPS (2026-12-22).
 *
 * public.fn_sp_vip_renewal_promo_award records every paid $20 renewal in
 * `vip_renewal_promo_awards` and pays 500 Diamonds and 25 promo chips. The
 * chips can be held back for a reason that passes by itself:
 *
 *   - `failed`        the Midway Union promo fund was short, or the cashier
 *                     refused or errored;
 *   - `frozen`        the platform was in a break;
 *   - `no_union_club` the member was in no Midway Union club at that moment,
 *                     so there was no wallet to pay into.
 *
 * Before this file the only things that tried again were Stripe's own webhook
 * retries (three days, and none at all for `no_union_club`, which the webhook
 * accepts as settled) and the member pressing Check Current Rewards. A member
 * who paid $20 while the fund was empty for a long weekend, or who joined a
 * club a day later, kept a row that said they were owed and was never paid.
 *
 * The daily VIP cron now calls the SAME database function again for every row
 * still owed. That function is the authority and is idempotent on the invoice:
 * it re-checks the reversal hold, the subscription, the freeze and the club,
 * pays the chips at most once (fixed op id per invoice) and never pays the
 * Diamonds twice. This file decides nothing about who is owed what.
 *
 * `chip_dumping_disqualified` is asked again too (2026-12-25). Nothing here
 * judges it: the database asks the current chip dumping rule each time, and
 * refuses again while a case stands. A case that is released, or a rule that
 * was wrong, used to leave the member unpaid until they pressed a button.
 *
 * The row asked longest ago goes first, so refusals that never end cannot use
 * up the run and hide a newer one.
 */
import { VIP_SIGNUP_PROMO } from './vipSignupPromo.mjs';
export const OWED_VIP_RENEWAL_STATUSES = Object.freeze([
  'failed', 'frozen', 'no_union_club', 'chip_dumping_disqualified',
]);
export const VIP_RENEWAL_REDRIVE_LIMIT = 100;

export async function redriveOwedVipRenewalChips(supabase, {
  limit = VIP_RENEWAL_REDRIVE_LIMIT,
  isPastDeadline = () => false,
  log = console.warn,
} = {}) {
  const stats = { owed: 0, paid: 0, stillOwed: 0, failed: 0, truncated: false, reasons: {} };
  const cap = Math.max(1, Math.min(Number(limit) || VIP_RENEWAL_REDRIVE_LIMIT, VIP_RENEWAL_REDRIVE_LIMIT));
  const { data: rows, error } = await supabase
    .from('vip_renewal_promo_awards')
    .select('stripe_invoice_id, user_id, stripe_subscription_id, amount_paid_cents, paid_at, status, reversed_at')
    // in-list: bounded by the fixed set of owed statuses
    .in('status', OWED_VIP_RENEWAL_STATUSES)
    .is('reversed_at', null)
    .order('updated_at', { ascending: true })
    .limit(cap + 1);
  if (error) throw new Error(`owed VIP renewal read failed: ${error.message || 'unknown'}`);
  const owed = Array.isArray(rows) ? rows : [];
  stats.truncated = owed.length > cap;
  for (const row of owed.slice(0, cap)) {
    if (isPastDeadline()) {
      stats.truncated = true;
      break;
    }
    stats.owed += 1;
    let result = null;
    try {
      const { data, error: rpcError } = await supabase.rpc('fn_sp_vip_renewal_promo_award', {
        p_user_id: row.user_id,
        p_stripe_subscription_id: row.stripe_subscription_id,
        p_stripe_invoice_id: row.stripe_invoice_id,
        p_amount_paid_cents: row.amount_paid_cents,
        p_paid_at: row.paid_at,
      });
      if (rpcError) throw new Error(rpcError.message || rpcError.code || 'unknown');
      result = data;
    } catch (rpcFailure) {
      stats.failed += 1;
      if (stats.failed <= 5) {
        log(`[vip-renewal-redrive] ${row.stripe_invoice_id} could not be retried: ${rpcFailure?.message || rpcFailure}`);
      }
      continue;
    }
    const status = String(result?.status || 'unknown');
    if (result?.success === true && ['awarded', 'already_awarded'].includes(status)
        && Number(result.amount) === VIP_SIGNUP_PROMO.renewalChips) {
      stats.paid += 1;
    } else {
      stats.stillOwed += 1;
      const reason = status.split(':')[0];
      stats.reasons[reason] = (stats.reasons[reason] || 0) + 1;
    }
  }
  return stats;
}
