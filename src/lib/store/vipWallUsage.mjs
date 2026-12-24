/**
 * THE MEMBER'S OWN FIGURES ON THE VIP WALL. Reads only.
 *
 * The meters are the ones Club Arena's database charges against:
 * vip_feature_usage_monthly for rabbit hunts and time bank seconds, throw_usage
 * for throwables, all on the UTC calendar month those functions use. A read
 * that fails makes the figure null; the page then says so. It is never zero.
 */
import { VIP_MONTHLY_ALLOWANCES } from '../../data/vipMonthlyAllowances.js';
import { VIP_INTRO_OFFER } from './vipIntroOffer.mjs';
import { vipSavings } from './vipWallState.mjs';

export function usageMonth(now = new Date()) {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  return {
    key: `${year}-${String(month + 1).padStart(2, '0')}`,
    startsAt: new Date(Date.UTC(year, month, 1)).toISOString(),
    resetsAt: new Date(Date.UTC(year, month + 1, 1)).toISOString(),
  };
}

const METERED = ['rabbit_hunt', 'time_bank_seconds', 'throwable', 'all_in_squeeze'];

/**
 * What one use costs a player without VIP, or null when it could not be read.
 * diamond_cost is the MEMBER's price; it stands in only for a row that has no
 * separate price. fn_feature_price picks between the same two columns.
 */
export async function readVipWallPrices(db) {
  const { data, error } = await db
    .from('feature_pricing')
    .select('feature, diamond_cost, diamond_cost_without_vip, monthly_free_without_vip')
    // in-list: bounded by the features above
    .in('feature', METERED);
  if (error || !Array.isArray(data)) return null;
  const prices = Object.fromEntries(data.map((row) => [row.feature, Number(row.diamond_cost_without_vip ?? row.diamond_cost)]));
  const throwable = data.find((row) => row.feature === 'throwable');
  if (throwable) prices.throwable_free = Number(throwable.monthly_free_without_vip ?? 0);
  return prices;
}

export async function readVipWallUsage(db, userId, now = new Date()) {
  const month = usageMonth(now);
  const [metered, thrown] = await Promise.all([
    db.from('vip_feature_usage_monthly')
      .select('feature, usage_count')
      .eq('user_id', userId)
      .eq('month', month.key)
      .in('feature', ['rabbit_hunt', 'time_bank_seconds']),
    db.from('throw_usage')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('paid_diamonds', false)
      .gte('created_at', month.startsAt),
  ]);
  // One table can fail without the other: its figures are null, the rest stand.
  const meters = metered.error || !Array.isArray(metered.data) ? null : metered.data;
  const throwables = thrown.error || !Number.isSafeInteger(thrown.count) ? null : thrown.count;
  if (!meters && throwables === null) return null;
  const used = (feature) =>
    meters.filter((row) => row.feature === feature).reduce((sum, row) => sum + Number(row.usage_count || 0), 0);
  return {
    rabbitHunts: meters && used('rabbit_hunt'),
    timeBanks: meters && Math.ceil(used('time_bank_seconds') / VIP_MONTHLY_ALLOWANCES.timeBankSecondsPerUse),
    throwables,
    resetsAt: month.resetsAt,
  };
}

/**
 * The next card charge, from the member's own subscription record: the price
 * Stripe has them on and the end of the period they paid for. Null when nothing
 * will be charged or the record could not be read whole. `first` is true while
 * the $1 month is the only charge this subscription has had.
 */
export async function readVipNextCharge(db, userId, now = new Date()) {
  const [subscription, signup, renewal] = await Promise.all([
    db.from('vip_subscriptions')
      .select('stripe_subscription_id, status, price_usd, current_period_end, cancel_at_period_end')
      .eq('user_id', userId).eq('status', 'active').limit(1).maybeSingle(),
    db.from('vip_signup_promo_awards')
      .select('stripe_subscription_id, amount_paid_cents').eq('user_id', userId).limit(1).maybeSingle(),
    db.from('vip_renewal_promo_awards')
      .select('stripe_subscription_id').eq('user_id', userId).limit(100),
  ]);
  const row = subscription.data;
  if (subscription.error || !String(row?.stripe_subscription_id || '').startsWith('sub_') || row.cancel_at_period_end !== false) return null;
  const at = Date.parse(row.current_period_end);
  if (!Number.isFinite(at) || at <= now.getTime()) return null;
  const cents = Math.round(Number(row.price_usd) * 100);
  const known = !signup.error && !renewal.error && Array.isArray(renewal.data);
  return {
    at: new Date(at).toISOString(),
    cents: Number.isSafeInteger(cents) && cents > 0 ? cents : null,
    first: known
      && signup.data?.stripe_subscription_id === row.stripe_subscription_id
      && signup.data.amount_paid_cents === VIP_INTRO_OFFER.firstPeriodCents
      && !renewal.data.some((paid) => paid.stripe_subscription_id === row.stripe_subscription_id),
  };
}

/** fn_vip_entitlement counts the free week under this key, not under a month. */
const TRIAL_METER = 'trial';

/** What was used inside the free week, or null when it could not be read or was nothing. */
async function readTrialUse(db, userId, trial) {
  const [metered, thrown] = await Promise.all([
    db.from('vip_feature_usage_monthly')
      .select('feature, usage_count')
      .eq('user_id', userId)
      .eq('month', TRIAL_METER)
      .in('feature', ['rabbit_hunt', 'time_bank_seconds']),
    db.from('throw_usage')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('paid_diamonds', false)
      .gte('created_at', trial.startedAt)
      .lt('created_at', trial.endsAt),
  ]);
  if (metered.error || !Array.isArray(metered.data) || thrown.error || !Number.isSafeInteger(thrown.count)) return null;
  const used = (feature) =>
    metered.data.filter((row) => row.feature === feature).reduce((sum, row) => sum + Number(row.usage_count || 0), 0);
  const use = {
    rabbitHunts: used('rabbit_hunt'),
    timeBanks: Math.ceil(used('time_bank_seconds') / VIP_MONTHLY_ALLOWANCES.timeBankSecondsPerUse),
    throwables: thrown.count,
  };
  return Object.values(use).some((n) => n > 0) ? use : null;
}

/**
 * The free week for the wall, from the entitlement the server just read. A member
 * is never sent one: whoever pays sees the member view, whatever their week says.
 * The dates are the database's own; figures that could not be read are left out.
 */
export async function readVipWallTrial(db, userId, entitlement, prices) {
  if (!entitlement?.trial || entitlement.isVip) return null;
  const { status, startedAt, endsAt } = entitlement.trial;
  const use = await readTrialUse(db, userId, entitlement.trial);
  return {
    startedAt,
    endsAt,
    // What it would have cost is the closing word of the week, not a running bill.
    recap: use && { ...use, diamondCost: status === 'ended' ? vipSavings(use, prices) : null },
  };
}

/* Diamond charges VIP waives. A feature_purchase can also be a cosmetic, so it
   counts only when it names one of the metered perks. */
const COVERED_TYPES = ['throwable', 'trivia_entry', 'trivia_lifeline', 'feature_unlock', 'feature_purchase'];
const COVERED_PURCHASE = /^(?:Rabbit Hunt|Time Banks?)\b/;
const PAGE = 1000;

/** Diamonds spent this month on things the card covers, or null. */
export async function readCoveredSpend(db, userId, now = new Date()) {
  const { data, error } = await db
    .from('diamond_transactions')
    .select('amount, transaction_type, description')
    .eq('user_id', userId)
    .lt('amount', 0)
    // in-list: bounded by the five fixed transaction types above
    .in('transaction_type', COVERED_TYPES)
    .gte('created_at', usageMonth(now).startsAt)
    .limit(PAGE);
  // A full page may be cut short; a partial total is not a total.
  if (error || !Array.isArray(data) || data.length >= PAGE) return null;
  return data
    .filter((row) => row.transaction_type !== 'feature_purchase' || COVERED_PURCHASE.test(row.description || ''))
    .reduce((sum, row) => sum - Number(row.amount || 0), 0);
}
