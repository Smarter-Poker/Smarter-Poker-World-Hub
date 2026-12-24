/**
 * Curated Earn Diamonds ranking.
 *
 * score = expected Diamonds per minute x likelihood of payout.
 * Provider conversion/rating when present, our measured data once
 * available, category priors otherwise.
 */

import {
  filterOffersByQuality,
  normalizeOfferCategory,
  readOfferConversion,
  readOfferLoiMinutes,
  readOfferRating,
} from './qualityGate.mjs';

export const DEFAULT_CURATED_MAX = 50;
export const MIN_MEASURED_COMPLETIONS = 5;
export const TIME_OVERRUN_RATIO = 2;
export const BOTTOM_TIER_SHARE = 0.2;

const CATEGORY_PRIORS = Object.freeze({
  games: { minutes: 12, likelihood: 0.55 },
  'app-installs': { minutes: 4, likelihood: 0.70 },
  signups: { minutes: 6, likelihood: 0.50 },
  videos: { minutes: 2, likelihood: 0.80 },
  quizzes: { minutes: 3, likelihood: 0.75 },
  ptc: { minutes: 1, likelihood: 0.85 },
  other: { minutes: 8, likelihood: 0.40 },
});

export function readCuratedMax(env = process.env) {
  const raw = Number(env?.OFFERWALL_CURATED_MAX);
  if (!Number.isFinite(raw) || raw < 1) return DEFAULT_CURATED_MAX;
  return Math.min(200, Math.floor(raw));
}

export function iframeWallsEnabled(env = process.env) {
  return /^(1|true|yes|on)$/i.test(String(env?.OFFERWALL_IFRAME_ENABLED || '').trim());
}

export function categoryPrior(offer) {
  const category = normalizeOfferCategory(offer);
  return CATEGORY_PRIORS[category] || CATEGORY_PRIORS.other;
}

export function median(values) {
  const nums = (Array.isArray(values) ? values : [])
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value) && value >= 0)
    .sort((a, b) => a - b);
  if (!nums.length) return null;
  const mid = Math.floor(nums.length / 2);
  return nums.length % 2 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
}

/** Minutes the partner stated, or null when it stated none. */
export function claimedMinutes(offer) {
  const loi = readOfferLoiMinutes(offer);
  return loi !== null && loi > 0 ? loi : null;
}

/** Minutes used to rank an offer. The category prior orders the list and is never shown. */
function rankingMinutes(offer, activity) {
  return Math.max(0.25, displayMinutes(offer, activity).minutes ?? categoryPrior(offer).minutes);
}

export function measuredMinutes(activity) {
  const completions = Number(activity?.completions || activity?.credited || 0);
  const measured = median(activity?.durationsMinutes);
  if (completions >= MIN_MEASURED_COMPLETIONS && measured !== null && measured > 0) {
    return measured;
  }
  return null;
}

export function displayMinutes(offer, activity) {
  const measured = measuredMinutes(activity);
  if (measured !== null) {
    return { minutes: measured, source: 'measured', label: `${Math.max(1, Math.round(measured))} Min` };
  }
  const claimed = claimedMinutes(offer);
  if (claimed === null) return { minutes: null, source: 'unknown', label: '' };
  return {
    minutes: claimed,
    source: 'estimate',
    label: `Estimate: ${Math.max(1, Math.round(claimed))} Min`,
  };
}

export function payoutLikelihood(offer, activity) {
  const started = Number(activity?.started || 0);
  const credited = Number(activity?.credited || 0);
  if (started >= 10) return Math.max(0, Math.min(1, credited / started));
  const conversion = readOfferConversion(offer, activity);
  if (conversion !== null) return conversion;
  const rating = readOfferRating(offer);
  const prior = categoryPrior(offer).likelihood;
  if (rating !== null) return Math.max(0, Math.min(1, prior * (rating / 5)));
  return prior;
}

/** OGAds ranking signal: payout x cvr. Used because every live cvr is under 80%. */
export function ogadsPayoutTimesCvr(offer) {
  const payout = Math.max(0, Number(offer?.payoutUsd) || (Number(offer?.diamonds) || 0) / 100);
  const cvr = readOfferConversion(offer);
  if (cvr === null) return payout;
  return payout * cvr;
}

export function diamondsPerMinute(offer, activity) {
  const diamonds = Math.max(0, Number(offer?.diamonds) || 0);
  return diamonds / rankingMinutes(offer, activity);
}

export function offerScore(offer, activity) {
  if (String(offer?.provider || '').toLowerCase() === 'ogads') {
    return (ogadsPayoutTimesCvr(offer) * 100) / rankingMinutes(offer, activity);
  }
  return diamondsPerMinute(offer, activity) * payoutLikelihood(offer, activity);
}

export function measuredTimeOverrunsClaim(offer, activity) {
  const measured = measuredMinutes(activity);
  if (measured === null) return false;
  const claimed = claimedMinutes(offer);
  return claimed !== null && measured > claimed * TIME_OVERRUN_RATIO;
}

function profileBoost(offer, profile) {
  if (!profile || typeof profile !== 'object') return 1;
  let boost = 1;
  const category = normalizeOfferCategory(offer);
  const interests = Array.isArray(profile.interests) ? profile.interests.map((item) => String(item).toLowerCase()) : [];
  const genres = Array.isArray(profile.gameGenres) ? profile.gameGenres.map((item) => String(item).toLowerCase()) : [];
  const haystack = `${offer?.name || ''} ${offer?.description || ''} ${category}`.toLowerCase();
  if (interests.some((item) => item && haystack.includes(item))) boost += 0.15;
  if (category === 'games' && genres.some((item) => item && haystack.includes(item))) boost += 0.20;
  const minutes = claimedMinutes(offer);
  const available = Number(profile.timeAvailableMinutes);
  if (Number.isFinite(available) && available > 0 && minutes !== null && minutes <= available) boost += 0.10;
  if (profile.device && Array.isArray(offer?.devices) && offer.devices.length) {
    const device = String(profile.device).toLowerCase();
    if (offer.devices.map((item) => String(item).toLowerCase()).includes(device)) boost += 0.05;
  }
  return boost;
}

export function decorateOffer(offer, activity) {
  const time = displayMinutes(offer, activity);
  return {
    ...offer,
    minutes: time.minutes,
    timeSource: time.source,
    timeLabel: time.label,
    score: offerScore(offer, activity),
    diamondsPerMinute: diamondsPerMinute(offer, activity),
  };
}

/**
 * Quality-filter, drop slow or bottom-tier rows, rank, then keep the top N.
 */
export function curateOffers(offers, options = {}) {
  const max = options.max || DEFAULT_CURATED_MAX;
  const qualityKept = filterOffersByQuality(offers, options);
  const decorated = [];
  for (const offer of qualityKept) {
    const provider = offer.provider || options.provider;
    const activity = options.activityById?.[`${provider}:${offer.id}`]
      || options.activityById?.[offer.id]
      || options.activity;
    if (measuredTimeOverrunsClaim(offer, activity)) continue;
    decorated.push(decorateOffer({ ...offer, provider }, activity));
  }

  decorated.sort((a, b) => b.diamondsPerMinute - a.diamondsPerMinute);
  const bottomCount = decorated.length >= 5
    ? Math.floor(decorated.length * BOTTOM_TIER_SHARE)
    : 0;
  const kept = bottomCount > 0 ? decorated.slice(0, decorated.length - bottomCount) : decorated;

  kept.sort((a, b) => {
    const boostA = profileBoost(a, options.profile);
    const boostB = profileBoost(b, options.profile);
    return (b.score * boostB) - (a.score * boostA);
  });

  const curated = kept.slice(0, max);
  const suggested = options.profile
    ? [...kept].sort((a, b) => (b.score * profileBoost(b, options.profile)) - (a.score * profileBoost(a, options.profile))).slice(0, Math.min(10, max))
    : [];
  return { curated, suggested, eligible: kept.length, before: Array.isArray(offers) ? offers.length : 0 };
}
