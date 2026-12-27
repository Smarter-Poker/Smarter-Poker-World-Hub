/**
 * Offer quality from our own tracked results, and the value used to rank a task.
 *
 * A partner's promised time and success rate are compared with starts,
 * completions, postbacks, rejections and time to credit. An offer is withheld
 * only after a minimum sample, and only when the 95% Wilson upper bound of
 * the measured rate is still below the promise. Displayed figures use the
 * measured value when that sample exists; otherwise the partner figure is
 * labeled as the partner's.
 */

export const MIN_QUALITY_STARTS = 10;
export const JUDGE_AFTER_MS = 24 * 3_600_000;
export const JUDGE_STEPS_AFTER_MS = 7 * 24 * 3_600_000;
export const MIN_TIME_SAMPLES = 5;
export const MIN_RANK_STARTS = 5;
export const DEFAULT_PROMISED_SUCCESS = 0.80;
export const TIME_OVERRUN_RATIO = 1.5;
export const WILSON_Z = 1.96;

const CATEGORY_LIKELIHOOD = Object.freeze({
  games: 0.55,
  'app-installs': 0.70,
  signups: 0.50,
  surveys: 0.40,
  videos: 0.80,
  quizzes: 0.75,
  ptc: 0.85,
  other: 0.40,
});

function asRate(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return null;
  if (n > 1 && n <= 100) return n / 100;
  if (n > 1) return null;
  return n;
}

function offerKey(offer) {
  const provider = String(offer?.provider || '').trim();
  const raw = String(offer?.offer_id || offer?.offerId || offer?.id || '').trim();
  const offerId = raw.startsWith(`${provider}:`) ? raw.slice(provider.length + 1) : raw;
  return provider && offerId ? `${provider}:${offerId}` : '';
}

/** 95% Wilson upper bound for a binomial rate. Null when there is no sample. */
export function wilsonUpper(successes, trials, z = WILSON_Z) {
  const n = Number(trials);
  const s = Number(successes);
  if (!Number.isFinite(n) || n <= 0 || !Number.isFinite(s) || s < 0) return null;
  const p = Math.min(1, s / n);
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const centre = p + z2 / (2 * n);
  const margin = z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n);
  return Math.min(1, (centre + margin) / denom);
}

export function promisedSuccess(offer) {
  return asRate(offer?.conversion ?? offer?.successRatePromised ?? offer?.promisedSuccess);
}

export function promisedMinutes(offer) {
  const claimed = Number(offer?.claimedMinutes ?? offer?.claimed_minutes ?? offer?.estimatedMinutes ?? offer?.estimated_minutes);
  return Number.isFinite(claimed) && claimed > 0 ? claimed : null;
}

function judgedStarters(offer, summary, now = Date.now()) {
  const steps = Array.isArray(offer?.milestones) ? offer.milestones.length : 0;
  const wait = offer?.multiStep === true || steps > 1 ? JUDGE_STEPS_AFTER_MS : JUDGE_AFTER_MS;
  return [...(summary?.firstOpened?.values() || [])].filter((at) => at <= now - wait).length;
}

export function measuredSuccesses(summary) {
  const players = Number(summary?.creditedPlayers);
  if (Number.isFinite(players) && players > 0) return players;
  return Math.max(0, Number(summary?.credits) || 0);
}

/**
 * Compare one published offer with tracked results.
 * `hide` is the publication withhold. Reasons are stored on hidden_reason.
 */
export function qualityDecision(offer, summary, { now = Date.now() } = {}) {
  if (!summary) return { hide: false, demote: false, reasons: [], sample: 0 };
  const reasons = [];
  const judged = judgedStarters(offer, summary, now);
  const unpaid = !(summary.credits > 0);
  if (summary.reversals > 0) reasons.push('reversal');
  if (unpaid && judged >= 5) reasons.push('no_payout');

  const successes = Math.min(judged, measuredSuccesses(summary));
  const promised = promisedSuccess(offer) ?? DEFAULT_PROMISED_SUCCESS;
  const upper = wilsonUpper(successes, judged);
  if (judged >= MIN_QUALITY_STARTS && upper !== null && upper < promised) {
    reasons.push(promisedSuccess(offer) !== null ? 'success_below_promise' : 'success_below_min');
  }

  const claimed = promisedMinutes(offer);
  const samples = Array.isArray(summary.durations) ? summary.durations.length : 0;
  if (
    samples >= MIN_TIME_SAMPLES
    && summary.medianMinutes !== null
    && claimed !== null
    && summary.medianMinutes > claimed * TIME_OVERRUN_RATIO
  ) {
    reasons.push('time_over_claimed');
  }

  const hide = reasons.includes('success_below_min')
    || reasons.includes('success_below_promise')
    || reasons.includes('reversal')
    || reasons.includes('time_over_claimed')
    || (unpaid && judged >= 10);
  return {
    hide,
    demote: reasons.length > 0,
    reasons,
    sample: judged,
    measuredSuccess: judged > 0 ? successes / judged : null,
    promisedSuccess: promised,
    wilsonUpper: upper,
  };
}

export function displayStats(offer, summary) {
  const timeSamples = Array.isArray(summary?.durations) ? summary.durations.length : 0;
  const storedMedian = Number(offer?.measuredMedianMinutes ?? offer?.measured_median_minutes);
  const measuredMinutes = timeSamples >= MIN_TIME_SAMPLES && summary?.medianMinutes > 0
    ? summary.medianMinutes
    : (Number.isFinite(storedMedian) && storedMedian > 0 ? storedMedian : null);
  const claimed = promisedMinutes(offer);
  let timeSource = 'unknown';
  let minutes = null;
  let timeLabel = '';
  if (measuredMinutes !== null) {
    timeSource = 'measured';
    minutes = measuredMinutes;
    timeLabel = `${Math.max(1, Math.round(measuredMinutes))} Min`;
  } else if (claimed !== null) {
    timeSource = 'partner';
    minutes = claimed;
    timeLabel = `Partner: ${Math.max(1, Math.round(claimed))} Min`;
  }

  const judged = Number(summary?.starts) || 0;
  const successes = measuredSuccesses(summary);
  const partner = promisedSuccess(offer);
  let successSource = 'unknown';
  let successRate = null;
  let successLabel = '';
  if (judged >= MIN_QUALITY_STARTS) {
    successSource = 'measured';
    successRate = Math.min(1, successes / judged);
    successLabel = `Measured: ${Math.round(successRate * 100)}%`;
  } else if (partner !== null) {
    successSource = 'partner';
    successRate = partner;
    successLabel = `Partner: ${Math.round(partner * 100)}%`;
  }

  return {
    estimatedMinutes: minutes,
    timeSource,
    timeLabel,
    successRate,
    successSource,
    successLabel,
  };
}

function categoryLikelihood(offer) {
  const category = String(offer?.category || 'other').trim().toLowerCase();
  return CATEGORY_LIKELIHOOD[category] ?? CATEGORY_LIKELIHOOD.other;
}

/** Earnings per start from our data, otherwise payout times likelihood. */
export function realValueScore(offer, summary) {
  const payout = Math.max(0, Number(offer?.payoutDiamonds ?? offer?.payout_diamonds ?? offer?.diamonds) || 0);
  const starts = Number(summary?.starts) || 0;
  const diamonds = Math.max(0, Number(summary?.diamonds) || 0);
  if (starts >= MIN_RANK_STARTS) return diamonds / starts;
  const measured = starts >= MIN_QUALITY_STARTS ? Math.min(1, measuredSuccesses(summary) / starts) : null;
  const likelihood = measured ?? promisedSuccess(offer) ?? categoryLikelihood(offer);
  return payout * likelihood;
}

export function compareByRealValue(left, right) {
  return (Number(right?.valueScore) || 0) - (Number(left?.valueScore) || 0)
    || String(left?.id || '').localeCompare(String(right?.id || ''));
}

export function summariesByOfferKey(summaries) {
  const map = new Map();
  for (const item of Array.isArray(summaries) ? summaries : []) {
    if (item?.key) map.set(item.key, item);
  }
  return map;
}

export function summaryForOffer(summariesByKey, offer) {
  if (!summariesByKey) return null;
  const key = offerKey(offer);
  return summariesByKey.get(key) || summariesByKey.get(offer?.id) || null;
}
