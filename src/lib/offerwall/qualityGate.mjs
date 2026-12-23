/**
 * Earn Diamonds offer quality gate.
 *
 * Owner rules (2026-12-22):
 * - Never offer anything rated under 4 stars.
 * - Only offer things that complete at least 80% of the time.
 * - Missing rating or conversion data is an exclude, not a pass.
 * - Risky rows (unrated, no conversion, high reversal/chargeback,
 *   long multi-step chains with low reported success, sketchy categories)
 *   stay off the list.
 *
 * Native lists and the later unified feed both call these helpers.
 * This file does not own the adapter contract.
 */

export const MIN_RATING = 4.0;
export const MIN_CONVERSION = 0.80;
export const MAX_REVERSAL_RATE = 0.10;
export const MAX_CHARGEBACK_RATE = 0.05;
export const LONG_CHAIN_STEPS = 3;
export const LONG_CHAIN_MINUTES = 30;
export const MIN_ACTIVITY_STARTS = 5;
export const SCREENOUT_CONSOLATION_SHARE = 0.5;

const SKETCHY_CATEGORY = /\b(adult|xxx|porn|dating|gambling|casino|crypto|bitcoin|sweepstake|nutra|payday|loan|mlm)\b/i;

function firstPresent(offer, keys) {
  if (!offer || typeof offer !== 'object') return undefined;
  for (const key of keys) {
    if (offer[key] !== undefined && offer[key] !== null && offer[key] !== '') {
      return offer[key];
    }
  }
  return undefined;
}

function asNumber(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'string') {
    const trimmed = value.trim().replace(/%$/, '');
    if (!trimmed) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  }
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Stars on a 0-5 scale. Values above 5 are treated as 0-10 or 0-100. */
export function readOfferRating(offer) {
  const raw = asNumber(firstPresent(offer, [
    'rating', 'stars', 'starRating', 'star_rating', 'score', 'ratingAvg', 'rating_avg',
  ]));
  if (raw === null) return null;
  if (raw < 0) return null;
  if (raw <= 5) return raw;
  if (raw <= 10) return raw / 2;
  if (raw <= 100) return raw / 20;
  return null;
}

function asRate(value) {
  const n = asNumber(value);
  if (n === null || n < 0) return null;
  if (n > 1 && n <= 100) return n / 100;
  if (n > 100) return null;
  return n;
}

export function readOfferPayoutUsd(offer) {
  const direct = asNumber(firstPresent(offer, ['payoutUsd', 'payout_usd', 'payout', 'revenue']));
  if (direct !== null && direct > 0) return direct;
  const diamonds = asNumber(firstPresent(offer, ['diamonds', 'payoutDiamonds']));
  if (diamonds !== null && diamonds > 0) return diamonds / 100;
  return null;
}

export function readOfferEpc(offer) {
  const epc = asNumber(firstPresent(offer, ['epc', 'EPC', 'earningsPerClick', 'earnings_per_click']));
  return epc !== null && epc >= 0 ? epc : null;
}

/**
 * Completion rate in 0-1. Uses a reported conversion field first, then
 * EPC / payout when both are present. Our own started/credited counts
 * replace the provider figure once the sample is large enough.
 */
export function readOfferConversion(offer, activity) {
  const started = asNumber(activity?.started ?? offer?.activityStarted ?? offer?.started);
  const credited = asNumber(activity?.credited ?? offer?.activityCredited ?? offer?.credited);
  if (started !== null && started >= MIN_ACTIVITY_STARTS && credited !== null && credited >= 0) {
    return Math.min(1, credited / started);
  }

  const reported = asRate(firstPresent(offer, [
    'conversion', 'conversionRate', 'conversion_rate', 'cr', 'cvr', 'completionRate', 'completion_rate',
  ]));
  if (reported !== null) return reported;

  const epc = readOfferEpc(offer);
  const payout = readOfferPayoutUsd(offer);
  if (epc !== null && payout !== null && payout > 0) {
    return Math.min(1, epc / payout);
  }
  return null;
}

export function readOfferLoiMinutes(offer) {
  return asNumber(firstPresent(offer, [
    'loi', 'LOI', 'estimatedMinutes', 'estimated_minutes', 'minutes', 'duration',
  ]));
}

export function readOfferSteps(offer) {
  const steps = asNumber(firstPresent(offer, ['steps', 'stepCount', 'step_count', 'events', 'levels']));
  if (steps !== null) return steps;
  if (Array.isArray(offer?.events)) return offer.events.length;
  return null;
}

export function readReversalRate(offer) {
  return asRate(firstPresent(offer, [
    'reversalRate', 'reversal_rate', 'reversal', 'chargebackRate', 'chargeback_rate',
  ]));
}

export function readChargebackRate(offer) {
  return asRate(firstPresent(offer, ['chargebackRate', 'chargeback_rate', 'chargebacks']));
}

function categoryText(offer) {
  const raw = firstPresent(offer, ['category', 'categories', 'categoryText', 'ctype', 'type']);
  if (Array.isArray(raw)) return raw.join(' ');
  return String(raw || '');
}

function titleText(offer) {
  return `${offer?.name || ''} ${offer?.title || ''} ${offer?.description || ''} ${categoryText(offer)}`;
}

/**
 * @returns {{ ok: boolean, reasons: string[], rating: number|null, conversion: number|null }}
 */
export function evaluateOfferQuality(offer, options = {}) {
  const reasons = [];
  if (!offer || typeof offer !== 'object') {
    return { ok: false, reasons: ['missing_offer'], rating: null, conversion: null };
  }

  const rating = readOfferRating(offer);
  const conversion = readOfferConversion(offer, options.activity);

  if (rating === null) reasons.push('missing_rating');
  else if (rating < MIN_RATING) reasons.push('rating_below_min');

  if (conversion === null) reasons.push('missing_conversion');
  else if (conversion < MIN_CONVERSION) reasons.push('conversion_below_min');

  const reversal = readReversalRate(offer);
  if (reversal !== null && reversal > MAX_REVERSAL_RATE) reasons.push('high_reversal');

  const chargeback = readChargebackRate(offer);
  if (chargeback !== null && chargeback > MAX_CHARGEBACK_RATE) reasons.push('high_chargeback');

  if (SKETCHY_CATEGORY.test(titleText(offer))) reasons.push('sketchy_category');

  const steps = readOfferSteps(offer);
  const loi = readOfferLoiMinutes(offer);
  const longChain = (steps !== null && steps >= LONG_CHAIN_STEPS)
    || (loi !== null && loi >= LONG_CHAIN_MINUTES);
  if (longChain && (conversion === null || conversion < MIN_CONVERSION)) {
    reasons.push('long_chain_low_success');
  }

  return {
    ok: reasons.length === 0,
    reasons,
    rating,
    conversion,
  };
}

export function offerPassesQualityGate(offer, options = {}) {
  return evaluateOfferQuality(offer, options).ok;
}

/** Keep only rows that clear every quality rule. Missing data drops the row. */
export function filterOffersByQuality(offers, options = {}) {
  const kept = [];
  for (const offer of Array.isArray(offers) ? offers : []) {
    const activity = options.activityById?.[offer?.id] || options.activity;
    if (offerPassesQualityGate(offer, { ...options, activity })) kept.push(offer);
  }
  return kept;
}

/**
 * Hosted iframe walls cannot be filtered offer-by-offer on our server.
 * Until a provider can enforce min rating and min conversion, hide the wall.
 */
export function iframeWallMayBeShown(provider) {
  if (!provider || typeof provider !== 'object') return false;
  if (provider.kind === 'native') return true;
  return provider.enforcesQualityFilters === true;
}

export function qualityVisibleProviders(providers) {
  return (Array.isArray(providers) ? providers : []).filter((provider) => {
    if (provider?.id === 'rapidoreach') return false;
    if (provider?.kind === 'native') return true;
    return iframeWallMayBeShown(provider);
  });
}

/**
 * Documented follow-up amount for a screened-out player: half the Diamonds
 * the offer listed. Settlement stays on the other Project until its hotfix
 * lands; this helper is the 50% rule the feed and a later settle change share.
 */
export function screenoutConsolationDiamonds(listedDiamonds) {
  const listed = Math.floor(Math.max(0, Number(listedDiamonds) || 0));
  return Math.floor(listed * SCREENOUT_CONSOLATION_SHARE);
}
