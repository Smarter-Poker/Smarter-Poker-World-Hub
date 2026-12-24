/**
 * Micro-task title cleanup, clear human-readable task descriptions, and player
 * star ratings.
 *
 * A star rating is an average of stars real players gave, and nothing else.
 * With no player ratings there is no rating: the feed sends null and 0, and no
 * screen shows stars. A payment, a screen-out or a partner's own score is not a
 * player's opinion and is never turned into one.
 */

const TRACKING_SUFFIX_RE = /(?:\s*[-\u2013\u2014|]\s*(?:android|ios|iphone|ipad|desktop|web|mobile|cpi|cpa|cpe|cpl|us|usa|uk|ca|au|global|tier\s*\d+|incent|non[\s-]?incent|free|v\d+))+$/i;
const PAREN_NOISE_RE = /\s*\((?:android|ios|iphone|ipad|cpi|cpa|cpe|us|usa|incent|desktop|mobile)(?:[^)]{0,24})\)\s*$/i;
const HTML_TAG_RE = /<[^>]+>/g;
const MULTI_SPACE_RE = /\s+/g;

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

/** Key a player rating is stored and looked up under. */
export function ratingKeyOf(offer) {
  return String(offer?.id || '').trim().toLowerCase();
}

/**
 * Average of the real player ratings in one bucket of `buildPlayerRatings`.
 * @param {{ sum: number, count: number } | null | undefined} bucket
 * @returns {{ rating: number|null, ratingCount: number, playerRatingsCount: number }}
 */
export function playerRatingOf(bucket) {
  const count = Math.max(0, Math.floor(Number(bucket?.count) || 0));
  if (count === 0) return { rating: null, ratingCount: 0, playerRatingsCount: 0 };
  return {
    rating: Math.round((Number(bucket.sum) / count) * 10) / 10,
    ratingCount: count,
    playerRatingsCount: count,
  };
}

/** Sum and count of `micro_task_player_ratings` rows, keyed by `<provider>:<offer_id>`. */
export function buildPlayerRatings(ratingRows = []) {
  const map = new Map();
  for (const row of Array.isArray(ratingRows) ? ratingRows : []) {
    const key = String(row?.offer_key || '').trim().toLowerCase();
    const score = Number(row?.rating);
    if (!key || !Number.isFinite(score) || score < 1 || score > 5) continue;
    if (row.source && row.source !== 'player_review') continue;
    const bucket = map.get(key) || { sum: 0, count: 0 };
    bucket.sum += score;
    bucket.count += 1;
    map.set(key, bucket);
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
  const minutes = Math.round(Number(offer?.estimatedMinutes) || 0);
  const timeText = minutes > 0 ? ` (~${minutes} min)` : '';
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
    return `Share your feedback in this ${minutes > 0 ? `~${minutes}-minute ` : ''}survey to earn ${rewardText}.`;
  }
  if (category === 'games') {
    return `Install and play ${title} to reach the listed game goals and earn ${rewardText}.`;
  }
  if (category === 'app-installs') {
    return `Download, install, and open ${title} on your device to verify and earn ${rewardText}.`;
  }
  if (category === 'videos') {
    return `Watch the featured clip in ${title} through to completion${timeText} to earn ${rewardText}.`;
  }
  if (category === 'signups') {
    return `Create a free account and complete the quick registration steps on ${title} to earn ${rewardText}.`;
  }
  if (category === 'quizzes') {
    return `Complete the interactive quiz in ${title}${timeText} to earn ${rewardText}.`;
  }
  return `Complete the listed micro-task steps in ${title}${timeText} to earn ${rewardText}.`;
}
