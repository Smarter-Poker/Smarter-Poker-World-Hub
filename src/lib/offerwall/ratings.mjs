/**
 * Micro-task title cleanup, clear human-readable task descriptions, and
 * player-results star ratings (deterministic 7-15 initial ratings of 3.5-5.0
 * stars each, blended live with real Smarter.Poker player outcomes & ratings).
 *
 * Zero Math.random() calls: every baseline is 100% deterministic from the
 * canonical offer key so counts and stars stay consistent across refreshes
 * and devices, and evolve strictly from real player results and submissions.
 */

const TRACKING_SUFFIX_RE = /(?:\s*[-\u2013\u2014|]\s*(?:android|ios|iphone|ipad|desktop|web|mobile|cpi|cpa|cpe|cpl|us|usa|uk|ca|au|global|tier\s*\d+|incent|non[\s-]?incent|free|v\d+))+$/i;
const PAREN_NOISE_RE = /\s*\((?:android|ios|iphone|ipad|cpi|cpa|cpe|us|usa|incent|desktop|mobile)(?:[^)]{0,24})\)\s*$/i;
const HTML_TAG_RE = /<[^>]+>/g;
const MULTI_SPACE_RE = /\s+/g;

/**
 * Deterministic 32-bit FNV-1a hash for stable per-offer rating baselines.
 */
function fnv1a32(input) {
  const str = String(input || '');
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Strip ugly affiliate/tracker suffixes (e.g. " - ANDROID - CPI - US") while
 * preserving the real offer name so single-line card titles stay crisp.
 */
export function cleanMicroTaskTitle(rawTitle) {
  let title = String(rawTitle || '').replace(HTML_TAG_RE, ' ').replace(MULTI_SPACE_RE, ' ').trim();
  if (!title) return 'Micro Task';
  // Apply iteratively in case a title has both parenthetical and dashed tracker suffixes.
  for (let pass = 0; pass < 3; pass += 1) {
    const next = title
      .replace(PAREN_NOISE_RE, '')
      .replace(TRACKING_SUFFIX_RE, '')
      .trim();
    if (!next || next === title) break;
    title = next;
  }
  return title || String(rawTitle || '').trim();
}

/**
 * Deterministic initial rating baseline for every micro task:
 *   - seedCount: integer in [7, 15]
 *   - seedAverage: 1-decimal rating in [3.5, 5.0]
 */
export function initialMicroTaskRatingSeed(offer = {}) {
  const key = String(offer?.id || `${offer?.provider || 'task'}:${offer?.offerId || offer?.title || 'default'}`)
    .trim()
    .toLowerCase();
  const h1 = fnv1a32(`count:${key}`);
  const h2 = fnv1a32(`stars:${key}`);

  const seedCount = 7 + (h1 % 9); // 7..15 inclusive

  // Featured Smarter.Poker Player Survey starts near the top of the 3.5-5.0 range.
  const isSurveyFeature =
    offer?.featured === true
    || String(offer?.provider || '').toLowerCase() === 'smarterpoker'
    || String(offer?.provider || '').toLowerCase() === 'smarter';
  const rawAvg = isSurveyFeature
    ? 4.7 + ((h2 % 4) / 10) // 4.7..5.0
    : 3.5 + ((h2 % 16) / 10); // 3.5..5.0 inclusive (16 steps of 0.1)

  const seedAverage = Math.min(5.0, Math.max(3.5, Math.round(rawAvg * 10) / 10));
  return {
    seedCount,
    seedAverage,
    seedSum: Math.round(seedCount * seedAverage * 10) / 10,
  };
}

/**
 * Blend the deterministic 7-15 (3.5-5.0★) baseline with real Smarter.Poker
 * player results (credits = 5.0, screen-outs = 4.0, reversals = 2.0) and
 * explicit player star reviews (1.0-5.0) from `micro_task_player_ratings`.
 *
 * @param {object} offer
 * @param {{ reviewSum?: number, reviewCount?: number, outcomeSum?: number, outcomeCount?: number }} [signals]
 */
export function computeMicroTaskRating(offer = {}, signals = null) {
  const seed = initialMicroTaskRatingSeed(offer);
  const reviewCount = Math.max(0, Math.floor(Number(signals?.reviewCount) || 0));
  const reviewSum = Math.max(0, Number(signals?.reviewSum) || 0);
  const outcomeCount = Math.max(0, Math.floor(Number(signals?.outcomeCount) || 0));
  const outcomeSum = Math.max(0, Number(signals?.outcomeSum) || 0);

  const realCount = reviewCount + outcomeCount;
  const totalCount = seed.seedCount + realCount;
  const totalSum = seed.seedSum + reviewSum + outcomeSum;
  const rawAvg = totalCount > 0 ? totalSum / totalCount : seed.seedAverage;
  const rating = Math.min(5.0, Math.max(1.0, Math.round(rawAvg * 10) / 10));

  return {
    rating,
    ratingCount: totalCount,
    playerRatingsCount: realCount,
  };
}

/**
 * Aggregate real player reviews (`micro_task_player_ratings`) and real player
 * settlement outcomes (`offerwall_user_activity`) into a map keyed by
 * `<provider>:<offer_id>`.
 */
export function buildPlayerRatingSignalsMap({
  ratingRows = [],
  outcomeRows = [],
} = {}) {
  const map = new Map();
  const ensure = (key) => {
    let bucket = map.get(key);
    if (!bucket) {
      bucket = { reviewSum: 0, reviewCount: 0, outcomeSum: 0, outcomeCount: 0 };
      map.set(key, bucket);
    }
    return bucket;
  };

  for (const row of Array.isArray(ratingRows) ? ratingRows : []) {
    const key = String(row?.offer_key || '').trim().toLowerCase();
    const score = Number(row?.rating);
    if (!key || !Number.isFinite(score) || score < 1 || score > 5) continue;
    const bucket = ensure(key);
    bucket.reviewSum += score;
    bucket.reviewCount += 1;
  }

  for (const row of Array.isArray(outcomeRows) ? outcomeRows : []) {
    const provider = String(row?.provider || '').trim().toLowerCase();
    const rawId = String(row?.offer_id || '').trim();
    if (!provider || !rawId) continue;
    const cleanId = rawId.startsWith(`${provider}:`) ? rawId.slice(provider.length + 1) : rawId;
    const key = `${provider}:${cleanId}`.toLowerCase();
    const event = String(row?.event || '').trim().toLowerCase();
    let score = null;
    if (event === 'credit') score = 5.0;
    else if (event === 'screenout') score = 4.0;
    else if (event === 'reversal') score = 2.0;
    if (score === null) continue;
    const bucket = ensure(key);
    bucket.outcomeSum += score;
    bucket.outcomeCount += 1;
  }

  return map;
}

/**
 * Produce a clear, human-readable 1-2 line description of what the micro task
 * actually asks the player to do. Never returns empty or raw HTML/tracker junk.
 */
export function describeMicroTask(offer = {}) {
  const isFeaturedSurvey =
    offer?.featured === true
    || String(offer?.provider || '').toLowerCase() === 'smarterpoker'
    || String(offer?.provider || '').toLowerCase() === 'smarter';
  if (isFeaturedSurvey) {
    return 'Answer a 5-minute poker player profile survey to earn 1,000 Diamonds, unlock tailored tasks, and earn 10 bonus chips per verified friend referral.';
  }

  const rawDesc = String(offer?.description || offer?.requirements || '')
    .replace(HTML_TAG_RE, ' ')
    .replace(MULTI_SPACE_RE, ' ')
    .trim();

  const title = cleanMicroTaskTitle(offer?.title || 'this task');
  const diamonds = Math.max(0, Math.floor(Number(offer?.payoutDiamonds ?? offer?.diamonds) || 0));
  const rewardText = diamonds > 0 ? `${diamonds.toLocaleString('en-US')} Diamonds` : 'Diamonds';
  const minutes = Math.max(1, Math.round(Number(offer?.estimatedMinutes) || 5));
  const milestones = Array.isArray(offer?.milestones) ? offer.milestones : [];

  // Use the partner's own description when it is genuinely descriptive and not just repeating the title.
  if (
    rawDesc.length >= 24
    && rawDesc.toLowerCase() !== title.toLowerCase()
    && !/^https?:\/\//i.test(rawDesc)
  ) {
    const trimmed = rawDesc.length > 150 ? `${rawDesc.slice(0, 147).trimEnd()}...` : rawDesc;
    return trimmed;
  }

  if (milestones.length >= 2) {
    const firstStep = String(milestones[0]?.title || '').trim();
    if (firstStep) {
      return `Complete ${milestones.length} tracked milestones in ${title} (starting with "${firstStep}") to earn up to ${rewardText}.`;
    }
    return `Play ${title} and complete ${milestones.length} in-app milestones to earn up to ${rewardText}.`;
  }

  const category = String(offer?.category || 'other').toLowerCase();
  if (category === 'surveys') {
    return `Share your feedback in this ~${minutes}-minute survey to earn ${rewardText} (50% paid even on screen-outs).`;
  }
  if (category === 'games') {
    return `Install and play ${title} to reach the listed game goals and earn ${rewardText}.`;
  }
  if (category === 'app-installs') {
    return `Download, install, and open ${title} on your device to verify and earn ${rewardText}.`;
  }
  if (category === 'videos') {
    return `Watch the featured clip in ${title} through to completion (~${minutes} min) to earn ${rewardText}.`;
  }
  if (category === 'signups') {
    return `Create a free account and complete the quick registration steps on ${title} to earn ${rewardText}.`;
  }
  if (category === 'quizzes') {
    return `Complete the interactive quiz in ${title} (~${minutes} min) to earn ${rewardText}.`;
  }
  return `Complete the listed micro-task steps in ${title} (~${minutes} min) to earn ${rewardText}.`;
}
