/**
 * Offerwall diamond conversion.
 *
 * Existing diamond rule: 1 diamond = $0.01 USD (src/config/diamondRewards.js).
 * The player receives OFFERWALL_USER_SHARE of the publisher payout. The default
 * is 1: $1.00 received is 100 diamonds. Amounts are floored so a credit and its
 * reversal use the same magnitude.
 */

export const DIAMONDS_PER_USD = 100;
export const DEFAULT_USER_SHARE = 1;

export function readShare(env, providerId) {
  const specific = env[`OFFERWALL_${providerId.toUpperCase().replace(/-/g, '_')}_USER_SHARE`];
  const fallback = env.OFFERWALL_USER_SHARE;
  const raw = specific !== undefined && specific !== '' ? specific : fallback;
  const share = raw === undefined || raw === '' ? DEFAULT_USER_SHARE : Number(raw);
  if (!Number.isFinite(share) || share <= 0 || share > 1) return DEFAULT_USER_SHARE;
  return share;
}

export function readDailyCap(env) {
  const raw = env.OFFERWALL_DAILY_DIAMOND_CAP;
  if (raw === undefined || raw === '') return 5000;
  const cap = Number(raw);
  if (!Number.isFinite(cap) || cap < 0) return 5000;
  return Math.floor(cap);
}

export function diamondsFromUsd(usd, share) {
  const amount = Number(usd);
  if (!Number.isFinite(amount) || amount === 0) return 0;
  const diamonds = Math.floor(Math.abs(amount) * DIAMONDS_PER_USD * share);
  return amount < 0 ? -diamonds : diamonds;
}

export function diamondsFromProviderCurrency(currencyAmount, share = DEFAULT_USER_SHARE) {
  const amount = Number(currencyAmount);
  if (!Number.isFinite(amount) || amount === 0) return 0;
  const diamonds = Math.floor(Math.abs(amount) * share);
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
