/**
 * Offerwall diamond conversion.
 *
 * Existing diamond rule: 1 diamond = $0.01 USD (src/config/diamondRewards.js).
 * The player receives OFFERWALL_USER_SHARE of the publisher payout. The default
 * is 1: $1.00 received is 100 diamonds. Amounts are floored so a credit and its
 * reversal use the same magnitude.
 *
 * Partner-paid completions have no daily earning ceiling by default (null), so
 * multi-milestone games and high-value offers pay 100% of earned Diamonds.
 * Out-of-pocket ($0-revenue) survey screen-out consolations enforce a separate
 * daily ceiling (DEFAULT_SCREENOUT_CONSOLATION_CAP = 500 Diamonds/day).
 */

export const DIAMONDS_PER_USD = 100;
export const DEFAULT_USER_SHARE = 1;
export const DEFAULT_SCREENOUT_CONSOLATION_CAP = 500;

export function readShare(env = {}, providerId = '') {
  const key = `OFFERWALL_${String(providerId).toUpperCase().replace(/-/g, '_')}_USER_SHARE`;
  const specific = env?.[key];
  const fallback = env?.OFFERWALL_USER_SHARE;
  const raw = specific !== undefined && specific !== '' ? specific : fallback;
  const share = raw === undefined || raw === '' ? DEFAULT_USER_SHARE : Number(raw);
  if (!Number.isFinite(share) || share <= 0 || share > 1) return DEFAULT_USER_SHARE;
  return share;
}

export function readDailyCap(env = {}) {
  const raw = env?.OFFERWALL_DAILY_DIAMOND_CAP;
  if (raw === undefined || raw === null || String(raw).trim() === '') return null;
  const cap = Number(raw);
  if (!Number.isFinite(cap) || cap <= 0) return null;
  return Math.floor(cap);
}

export function readScreenoutConsolationCap(env = {}) {
  const raw = env?.OFFERWALL_SCREENOUT_CONSOLATION_DAILY_CAP;
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return DEFAULT_SCREENOUT_CONSOLATION_CAP;
  }
  const cap = Number(raw);
  if (!Number.isFinite(cap) || cap < 0) return DEFAULT_SCREENOUT_CONSOLATION_CAP;
  return Math.floor(cap);
}

/**
 * Whole Diamonds in an amount, rounded down. 0.29 * 100 is 28.999999999999996 in
 * floating point, so a plain floor paid $0.29 as 28 and $1.15 as 114. Only the
 * error the multiplication itself can make is given back (a few parts in 10^16):
 * a real 28.9999 stays 28, and nothing is ever rounded up.
 */
export function wholeDiamonds(amount) {
  const exact = Math.abs(Number(amount));
  return Number.isFinite(exact) ? Math.floor(exact * (1 + 4 * Number.EPSILON)) : 0;
}

export function diamondsFromUsd(usd, share) {
  const amount = Number(usd);
  if (!Number.isFinite(amount) || amount === 0) return 0;
  const diamonds = wholeDiamonds(amount * DIAMONDS_PER_USD * share);
  return amount < 0 ? -diamonds : diamonds;
}

export function diamondsFromProviderCurrency(currencyAmount, share = DEFAULT_USER_SHARE) {
  const amount = Number(currencyAmount);
  if (!Number.isFinite(amount) || amount === 0) return 0;
  const diamonds = wholeDiamonds(amount * share);
  return amount < 0 ? -diamonds : diamonds;
}

/**
 * A provider currency amount is already diamonds only when that dashboard is
 * set to 100 diamonds per USD. When both USD and currency are present, the
 * USD amount is authoritative and a disagreement is reported.
 */
export function currencyDisagreesWithUsd(usd, currency, share = DEFAULT_USER_SHARE) {
  if (usd === '' || usd === undefined || usd === null || Number(usd) === 0) return false;
  if (currency === '' || currency === undefined || currency === null) return false;
  return Math.abs(diamondsFromUsd(usd, share)) !== Math.abs(diamondsFromProviderCurrency(currency, share));
}
