/**
 * Earn Diamonds offer quality gate.
 *
 * Owner rules (2026-12-23), replacing exclude-on-missing-data:
 * 1. If a provider exposes rating, enforce >= 4.0 stars strictly.
 *    If a provider exposes conversion, enforce >= 80% strictly.
 * 2. If rating and conversion are both absent, the offer is provisional
 *    and may appear only in a low-risk category: games, app installs,
 *    sign-ups without payment, videos, quizzes, or PTC.
 * 3. Risky categories stay off every native list: surveys without
 *    screen-out reporting, credit cards, deposits, free trials,
 *    gambling, and anything that requires payment.
 * 4. Our own started / credited / screened_out counts auto-hide an
 *    offer or a provider+category after 10 starts when measured
 *    success is under 80%, and hide any offer or category that hits
 *    a reversal.
 *
 * 5. Poker rooms, casinos, sportsbooks and sweepstakes casinos are never
 *    listed (competitors.mjs).
 *
 * Offerwall.GG is served as a native API list. Hosted iframes stay off
 * until a provider can filter categories server-side. This file does
 * not own the adapter contract or settlement.
 */

import { isCompetitorOffer } from './competitors.mjs';

export const MIN_RATING = 4.0;
export const MIN_CONVERSION = 0.80;
export const MAX_REVERSAL_RATE = 0.10;
export const MAX_CHARGEBACK_RATE = 0.05;
export const LONG_CHAIN_STEPS = 3;
export const LONG_CHAIN_MINUTES = 30;
export const MIN_ACTIVITY_STARTS = 10;
export const SCREENOUT_CONSOLATION_SHARE = 0.5;

const SKETCHY_CATEGORY = /\b(adult|xxx|porn|dating|gambling|casino|crypto|bitcoin|sweepstakes?|real[\s-]?money|win\s+real\s+(?:cash|money)|nutra|payday|loan|mlm)\b/i;
const BLOCKED_CATEGORY = /\b(credit\s*cards?|creditcards?|deposits?|free\s*trials?|freetrials?|paid\s*trials?|gambling|casino|sportsbook|sweepstakes?|real[\s-]?money|win\s+real\s+(?:cash|money)|wager|shopping|purchase|cashback|loans?|mortgages?|refi(?:nance|nancing|menow)?|cash\s+advances?|credit\s+genie|klover|insurance)\b/i;
const PAYMENT_REQUIRED = /\b(credit\s*card|deposit|purchase|buy\s+now|subscribe|subscription|paid\s+trial|payment\s+required|requires?\s+payment|enter\s+(your\s+)?card|wager|loans?|mortgages?|refi(?:nance|nancing|menow)?|cash\s+advances?|credit\s+genie|klover|link\s+your\s+bank\s+account|(?:insurance|auto|car|home|life|health)\s+quote|get\s+an?\s+(?:(?:auto|car|home|life|health|insurance)\s+)?quote|(?:check|try|trial|sign\s*up)\b[^.]{0,40}\bfor\s+\$\d+)/i;
const THIRD_PARTY_ADS = /\b(zerdice|zerads|banner\s*ad|display\s*ad|interstitial\s*ad|third[- ]party\s*ads?|place\s+your\s+bets?|advertisement)\b/i;
const SURVEY_TEXT = /\b(survey|questionnaire|poll)\b/i;
const LOW_RISK_CATEGORY = /\b(games?|mobilegame|desktopgame|app(?:s|[\s-]?installs?)?|cpi|installs?|sign[\s-]?ups?|signup|cpa|videos?|vid|cpv|quiz(?:zes)?|ptc|paid[\s-]?to[\s-]?click)\b/i;

/** Native-API partners covered by our 50% screen-out consolation engine. */
export const PROVIDERS_REPORTING_SCREENOUTS = Object.freeze([
  'smarterpoker',
  'smarter',
  'offery',
  'offerwallgg',
  'admantum',
  'ogads',
  'gemiad',
  'mylead',
  'bitlabs',
  'cpx',
  'inbrain',
  'rapidoreach',
  'torox',
  'primesurveys',
  'bradium',
  'perkox',
]);

export const LOW_RISK_CATEGORIES = Object.freeze([
  'games',
  'app-installs',
  'signups',
  'videos',
  'quizzes',
  'ptc',
]);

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
    'rating', 'stars', 'starRating', 'star_rating', 'ratingAvg', 'rating_avg',
    'statistics_rating_avg', 'offer_rating',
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
  const direct = asNumber(firstPresent(offer, ['payoutUsd', 'payout_usd', 'payout', 'offer_payout', 'revenue']));
  if (direct !== null && direct > 0) return direct;
  const diamonds = asNumber(firstPresent(offer, ['diamonds', 'payoutDiamonds']));
  if (diamonds !== null && diamonds > 0) return diamonds / 100;
  return null;
}

export function readOfferEpc(offer) {
  const epc = asNumber(firstPresent(offer, ['epc', 'EPC', 'offer_epc', 'earningsPerClick', 'earnings_per_click']));
  // A documented 0 EPC is "no signal yet", not a 0% conversion rate.
  return epc !== null && epc > 0 ? epc : null;
}

/**
 * Completion rate in 0-1. Uses a reported conversion field first, then
 * EPC / payout when both are present and EPC is above zero. Our own
 * started/credited counts replace the provider figure once the sample
 * is large enough.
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
  if (Array.isArray(offer?.offer_events)) return offer.offer_events.length;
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
  const raw = firstPresent(offer, [
    'category', 'categories', 'categoryText', 'ctype', 'type', 'offer_type', 'offer_categories',
  ]);
  if (Array.isArray(raw)) return raw.join(' ');
  return String(raw || '');
}

function titleText(offer) {
  return `${offer?.name || ''} ${offer?.title || ''} ${offer?.description || ''} ${categoryText(offer)}`;
}

export function normalizeOfferCategory(offer) {
  const text = `${categoryText(offer)} ${offer?.offer_type || ''}`.toLowerCase();
  if (/\b(games?|mobilegame|desktopgame)\b/.test(text)) return 'games';
  if (/\b(app(?:s|[\s-]?installs?)?|cpi|installs?)\b/.test(text)) return 'app-installs';
  if (/\b(sign[\s-]?ups?|signup|cpa)\b/.test(text)) return 'signups';
  if (/\b(videos?|vid|cpv)\b/.test(text)) return 'videos';
  if (/\b(quiz(?:zes)?)\b/.test(text)) return 'quizzes';
  if (/\b(ptc|paid[\s-]?to[\s-]?click)\b/.test(text)) return 'ptc';
  if (/\b(surveys?|questionnaire)\b/.test(text)) return 'surveys';
  return text.trim();
}

export function isLowRiskCategory(offer) {
  const normalized = normalizeOfferCategory(offer);
  if (LOW_RISK_CATEGORIES.includes(normalized)) return true;
  return LOW_RISK_CATEGORY.test(`${categoryText(offer)} ${normalized}`);
}

export function requiresPayment(offer) {
  if (!offer || typeof offer !== 'object') return false;
  if (offer.requiresPayment === true || offer.paymentRequired === true) return true;
  const events = Array.isArray(offer.events) ? offer.events : Array.isArray(offer.offer_events) ? offer.offer_events : [];
  const eventText = events.map((event) => `${event?.event_name || event?.name || ''} ${event?.requirement || ''}`).join(' ');
  const extra = `${offer.requirements || ''} ${offer.paymentModel || ''} ${offer.offer_type || ''}`;
  return PAYMENT_REQUIRED.test(`${titleText(offer)} ${eventText} ${extra}`);
}

export function isSurveyOffer(offer) {
  if (!offer || typeof offer !== 'object') return false;
  if (String(offer.category || '').toLowerCase() === 'surveys') return true;
  if (String(offer.kind || '').toLowerCase() === 'survey') return true;
  return SURVEY_TEXT.test(titleText(offer));
}

export function providerReportsScreenouts(providerId) {
  return PROVIDERS_REPORTING_SCREENOUTS.includes(String(providerId || '').trim().toLowerCase());
}

export function activityHidesOffer(activity) {
  if (!activity || typeof activity !== 'object') return false;
  const reversals = asNumber(activity.reversals ?? activity.reversal) || 0;
  if (reversals > 0) return true;
  const started = asNumber(activity.started) || 0;
  const credited = asNumber(activity.credited) || 0;
  if (started >= MIN_ACTIVITY_STARTS && credited / started < MIN_CONVERSION) return true;
  return false;
}

/**
 * @returns {{ ok: boolean, reasons: string[], rating: number|null, conversion: number|null, provisional: boolean }}
 */
export function evaluateOfferQuality(offer, options = {}) {
  const reasons = [];
  if (!offer || typeof offer !== 'object') {
    return { ok: false, reasons: ['missing_offer'], rating: null, conversion: null, provisional: false };
  }
  if (offer.kind === 'wall') {
    reasons.push('hosted_wall');
  }

  const rating = readOfferRating(offer);
  const conversion = readOfferConversion(offer, options.activity);
  const ratingExposed = rating !== null;
  const conversionExposed = conversion !== null;
  const provisional = !ratingExposed && !conversionExposed;

  if (ratingExposed && rating < MIN_RATING) reasons.push('rating_below_min');

  const reversal = readReversalRate(offer);
  if (reversal !== null && reversal > MAX_REVERSAL_RATE) reasons.push('high_reversal');

  const chargeback = readChargebackRate(offer);
  if (chargeback !== null && chargeback > MAX_CHARGEBACK_RATE) reasons.push('high_chargeback');

  const fullText = titleText(offer);
  if (SKETCHY_CATEGORY.test(fullText) || BLOCKED_CATEGORY.test(fullText)) {
    reasons.push('sketchy_category');
  }

  if (isCompetitorOffer(offer)) reasons.push('competitor');

  if (THIRD_PARTY_ADS.test(fullText)) {
    reasons.push('third_party_ad');
  }

  if (requiresPayment(offer)) reasons.push('payment_required');

  const providerId = offer.provider || options.provider;
  if (isSurveyOffer(offer) && providerId && !providerReportsScreenouts(providerId)) {
    reasons.push('survey_without_screenout');
  }

  if (activityHidesOffer(options.activity)) reasons.push('activity_below_min');
  if (activityHidesOffer(options.categoryActivity)) reasons.push('category_activity_below_min');

  return {
    ok: reasons.length === 0,
    reasons,
    rating,
    conversion,
    provisional,
  };
}

export function offerPassesQualityGate(offer, options = {}) {
  return evaluateOfferQuality(offer, options).ok;
}

/** Keep every row that clears the current quality rules. Curated ranking applies the display cap. */
export function filterOffersByQuality(offers, options = {}) {
  const kept = [];
  for (const offer of Array.isArray(offers) ? offers : []) {
    const provider = offer?.provider || options.provider;
    const activity = options.activityById?.[`${provider}:${offer?.id}`]
      || options.activityById?.[offer?.id]
      || options.activity;
    const category = normalizeOfferCategory(offer);
    const categoryActivity = options.categoryActivity?.[`${provider}:${category}`]
      || options.categoryActivity?.[category]
      || options.categoryActivity;
    if (offerPassesQualityGate(offer, { ...options, activity, categoryActivity, provider })) {
      kept.push(offer);
    }
  }
  return kept;
}

/**
 * Hosted iframe walls stay off. Offerwall.GG and AdMantum use native
 * offer lists that the quality gate can filter. RewardTym has no
 * server-side category filter, so its hosted wall stays hidden until a
 * native filtered feed exists. Datacenter IP blocks do not change that.
 */
export function iframeWallMayBeShown(provider, env = process.env) {
  if (!provider || typeof provider !== 'object') return false;
  if (provider.kind === 'native') return true;
  void env;
  return false;
}

export function offerwallGgNativeListPlan() {
  return {
    provider: 'offerwallgg',
    offersApi: 'https://offerwall.gg/api/v1/offers',
    surveysApi: 'https://offerwall.gg/api/v1/surveys',
    offerFieldsHaveRating: false,
    offerFieldsHaveConversion: false,
    postbackReportsScreenout: false,
    nativeListReady: true,
    hideKeepDecision: 'native_list_iframe_off',
  };
}

export function qualityVisibleProviders(providers, env = process.env) {
  return (Array.isArray(providers) ? providers : []).filter((provider) => {
    if (provider?.id === 'rapidoreach') return false;
    if (provider?.kind === 'native') return true;
    if (provider?.id === 'admantum' || provider?.id === 'offerwallgg') return true;
    return iframeWallMayBeShown(provider, env);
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

export function offerRequiresBlockedAction(offer) {
  if (!offer || typeof offer !== 'object') return false;
  const fullText = titleText(offer);
  return requiresPayment(offer)
    || isCompetitorOffer(offer)
    || SKETCHY_CATEGORY.test(fullText)
    || BLOCKED_CATEGORY.test(fullText)
    || THIRD_PARTY_ADS.test(fullText);
}

export function qualityScore(offer, activity) {
  const payout = Math.max(0, Number(offer?.payoutDiamonds ?? offer?.diamonds) || 0);
  const conversion = readOfferConversion(offer, activity);
  const likely = conversion === null ? 1 : Math.max(0, conversion);
  const rating = readOfferRating(offer);
  const stars = rating === null ? 1 : Math.max(0, rating) / 5;
  return payout * likely * stars;
}
