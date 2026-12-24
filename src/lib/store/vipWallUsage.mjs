/**
 * THE MEMBER'S OWN FIGURES ON THE VIP WALL. Reads only.
 *
 * The meters are the ones Club Arena's database charges against:
 * vip_feature_usage_monthly for rabbit hunts and time bank seconds, throw_usage
 * for throwables, all on the UTC calendar month those functions use. A read
 * that fails makes the figure null; the page then says so. It is never zero.
 */
import { VIP_MONTHLY_ALLOWANCES } from '../../data/vipMonthlyAllowances.js';
import { VIP_WALL_PRICES } from '../../data/vipWall.js';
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

/** Live per-use prices, or null when they could not be read. */
export async function readVipWallPrices(db) {
  const { data, error } = await db
    .from('feature_pricing')
    .select('feature, diamond_cost')
    // in-list: bounded by the three metered features above
    .in('feature', Object.keys(VIP_WALL_PRICES));
  if (error || !Array.isArray(data)) return null;
  return Object.fromEntries(data.map((row) => [row.feature, Number(row.diamond_cost)]));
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
  if (metered.error || !Array.isArray(metered.data) || thrown.error || !Number.isSafeInteger(thrown.count)) return null;
  const used = (feature) =>
    metered.data.filter((row) => row.feature === feature).reduce((sum, row) => sum + Number(row.usage_count || 0), 0);
  return {
    rabbitHunts: used('rabbit_hunt'),
    timeBanks: Math.ceil(used('time_bank_seconds') / VIP_MONTHLY_ALLOWANCES.timeBankSecondsPerUse),
    throwables: thrown.count,
    resetsAt: month.resetsAt,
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
