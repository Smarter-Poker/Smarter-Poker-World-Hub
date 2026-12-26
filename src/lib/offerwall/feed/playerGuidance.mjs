/** The parts of the feed that need this player's balance, saves or the club's payouts. */

import { createBaseCatalogCache } from '../feedIntelligence.mjs';
import { becauseOf, buysFor, goalFor, pickStarters } from '../guidance.mjs';
import { readVipEntitlement } from '../../gates/serverFeatureGate.js';

const recentPayoutsCache = createBaseCatalogCache();
const passPricesCache = createBaseCatalogCache();

export function clearPlayerGuidanceCaches() {
  recentPayoutsCache.clear();
  passPricesCache.clear();
}

/** Runs `work` for at most `ms`. A late or failed answer is `fallback`; the feed never waits longer. */
export async function within(ms, work, fallback = null) {
  let timer;
  try {
    return await Promise.race([
      Promise.resolve().then(work),
      new Promise((resolve) => { timer = setTimeout(() => resolve(fallback), ms); }),
    ]);
  } catch (error) {
    console.warn('[offerwall/feed]', error?.message || error);
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}

/** The balance that is spent (profiles.diamonds), or null when it was not read. */
export async function readDiamondBalance(supabase, userId) {
  const { data, error } = await supabase.from('profiles').select('diamonds').eq('id', userId).maybeSingle();
  const amount = data?.diamonds;
  return !error && amount !== null && amount !== undefined && Number.isFinite(Number(amount)) ? Math.floor(Number(amount)) : null;
}

async function loadPassPrices(supabase) {
  const { data, error } = await supabase.rpc('fn_premium_pass_catalog');
  if (error || !Array.isArray(data)) throw new Error(error?.message || 'pass prices unread');
  return data
    .filter((row) => Number.isInteger(row?.diamond_cost) && row.diamond_cost > 0 && row.label)
    .map((row) => ({ label: /\bpass$/i.test(row.label) ? `A ${row.label}` : `A ${row.label} Pass`, diamonds: row.diamond_cost }));
}

/**
 * Pass prices as the database charges them. A member, or a player on the free
 * week or a pass, already has what a pass opens, so it is no goal for them.
 */
export async function readGoalPrices(supabase, userId) {
  const [prices, access] = await Promise.all([
    passPricesCache.get(() => loadPassPrices(supabase)),
    readVipEntitlement(supabase, userId),
  ]);
  return access?.state === 'none' ? prices : [];
}

/** "Dan" becomes "Da***": enough to know your own, not enough to know somebody else's. */
export function shortPlayerName(username) {
  const letters = [...String(username || '').trim()];
  if (letters.length === 0) return 'A Player';
  return `${letters.slice(0, letters.length > 2 ? 2 : 1).join('')}***`;
}

async function loadRecentPayouts(supabase) {
  const { data: rows, error } = await supabase
    .from('offerwall_ledger')
    .select('user_id, diamonds, created_at')
    .eq('kind', 'credit')
    .eq('status', 'credited')
    .gte('diamonds', 1)
    .order('created_at', { ascending: false })
    .limit(5);
  if (error) throw new Error(error.message);
  const paid = (rows || []).filter((row) => row.user_id);
  if (paid.length === 0) return [];
  const { data: people, error: namesError } = await supabase
    .from('profiles')
    .select('id, username')
    // in-list: at most the five players above
    .in('id', [...new Set(paid.map((row) => row.user_id))]);
  if (namesError) throw new Error(namesError.message);
  const names = new Map((people || []).map((row) => [row.id, row.username]));
  return paid.map((row) => ({ name: shortPlayerName(names.get(row.user_id)), diamonds: Number(row.diamonds), at: row.created_at }));
}

/** The last five real partner payments on the platform. */
export function readRecentPayouts(supabase) {
  return recentPayoutsCache.get(() => loadRecentPayouts(supabase));
}

/** `offers` are the ones this player is shown, after country and install checks. */
export function feedGuidance({ offers = [], inProgress = [], completed = [], balance = null, prices = [] } = {}) {
  const startedIds = inProgress.map((item) => item.id);
  return {
    offers: offers.map((offer) => ({ ...offer, buys: buysFor(offer, prices) })),
    starters: pickStarters(offers, { startedIds }),
    goal: goalFor({ balance, offers, prices, startedIds }),
    because: becauseOf({ completed, offers, startedIds }),
  };
}
