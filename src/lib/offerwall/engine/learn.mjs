/**
 * Self-learning from offerwall activity and postbacks.
 * Hide when measured success is under 80 percent or measured time is over 1.5x
 * the claimed minutes. Promote the best Diamonds-per-minute
 * earners to Featured. The Smarter.Poker Survey stays the top featured task
 * until it is completed.
 *
 * A start is a player, not a row: one launch writes a start and a click, and a
 * player may open a task many times. A player is judged only when the task has
 * had time to pay: 7 days after they first opened a task with steps, 24 hours
 * for any other. Nobody is counted as a failure in the middle of a long game.
 */

export const MIN_LEARN_STARTS = 10;
export const MIN_SUCCESS_RATE = 0.80;
/** Judged players and still not one payout: 5 keeps it out of Featured, 10 hides it. */
export const DEMOTE_UNPAID_STARTERS = 5;
export const HIDE_UNPAID_STARTERS = 10;
export const JUDGE_AFTER_MS = 24 * 3_600_000;
export const JUDGE_STEPS_AFTER_MS = 7 * 24 * 3_600_000;
export const MAX_TIME_RATIO = 1.5;
export const FEATURED_LIMIT = 5;

function median(values) {
  const rows = values.filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  if (!rows.length) return null;
  const mid = Math.floor(rows.length / 2);
  return rows.length % 2 ? rows[mid] : (rows[mid - 1] + rows[mid]) / 2;
}

export function summarizeOfferActivity(rows) {
  const byOffer = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const provider = String(row?.provider || '').trim();
    const offerId = String(row?.offer_id || row?.offerId || '').trim();
    if (!provider || !offerId) continue;
    const key = `${provider}:${offerId.replace(new RegExp(`^${provider}:`), '')}`;
    const current = byOffer.get(key) || {
      key,
      provider,
      offerId,
      firstOpened: new Map(),
      credits: 0,
      screenouts: 0,
      reversals: 0,
      durations: [],
      diamonds: 0,
    };
    const event = String(row?.event || '').trim();
    if (event === 'start' || event === 'click') {
      const player = String(row?.user_id || row?.userId || '').trim();
      const at = Date.parse(row?.created_at || '');
      const first = current.firstOpened.get(player);
      // A row that names no player cannot be told apart from another, and a row
      // with no time is never old enough to judge.
      if (player && !(first <= at)) current.firstOpened.set(player, Number.isNaN(at) ? first ?? Infinity : at);
    }
    // An operator closing a claim without paying writes a payout of 0.
    if (event === 'credit' || event === 'completion' || (event === 'payout' && Number(row?.diamonds) > 0)) {
      current.credits += 1;
      current.diamonds += Math.max(0, Number(row?.diamonds) || 0);
    }
    if (event === 'screened_out') current.screenouts += 1;
    if (event === 'reversal') current.reversals += 1;
    const seconds = Number(row?.duration_seconds);
    if (Number.isFinite(seconds) && seconds > 0) current.durations.push(seconds / 60);
    byOffer.set(key, current);
  }

  const summaries = [];
  for (const item of byOffer.values()) {
    const attempts = item.credits + item.screenouts;
    const successRate = attempts > 0 ? item.credits / attempts : null;
    const medianMinutes = median(item.durations);
    const diamondsPerMinute = medianMinutes && medianMinutes > 0
      ? item.diamonds / Math.max(item.credits, 1) / medianMinutes
      : null;
    summaries.push({
      ...item,
      starts: item.firstOpened.size,
      successRate,
      screenoutRate: attempts > 0 ? item.screenouts / attempts : null,
      medianMinutes,
      diamondsPerMinute,
    });
  }
  return summaries;
}

/** Players who opened the task long enough ago for it to have paid them. */
export function judgedStarters(offer, summary, now = Date.now()) {
  const steps = Array.isArray(offer?.milestones) ? offer.milestones.length : 0;
  const wait = offer?.multiStep === true || steps > 1 ? JUDGE_STEPS_AFTER_MS : JUDGE_AFTER_MS;
  return [...(summary?.firstOpened?.values() || [])].filter((at) => at <= now - wait).length;
}

export function learningDecision(offer, summary, { now = Date.now() } = {}) {
  if (!summary) return { hide: false, demote: false, reasons: [] };
  const reasons = [];
  const judged = judgedStarters(offer, summary, now);
  const unpaid = !(summary.credits > 0);
  if (summary.reversals > 0) reasons.push('reversal');
  if (unpaid && judged >= DEMOTE_UNPAID_STARTERS) reasons.push('no_payout');
  if (judged >= MIN_LEARN_STARTS && summary.successRate !== null && summary.successRate < MIN_SUCCESS_RATE) {
    reasons.push('success_below_min');
  }
  const claimed = Number(offer?.estimatedMinutes ?? offer?.estimated_minutes);
  if (
    summary.medianMinutes !== null
    && Number.isFinite(claimed)
    && claimed > 0
    && summary.medianMinutes > claimed * MAX_TIME_RATIO
  ) {
    reasons.push('time_over_claimed');
  }
  return {
    hide: reasons.includes('success_below_min') || reasons.includes('reversal') || reasons.includes('time_over_claimed')
      || (unpaid && judged >= HIDE_UNPAID_STARTERS),
    demote: reasons.length > 0,
    reasons,
  };
}

export function pickFeaturedOffers(offers, summariesByKey, { surveyCompleted = false } = {}) {
  const featured = [];
  const survey = (Array.isArray(offers) ? offers : []).find((offer) => (
    offer?.id === 'smarterpoker:player-survey'
    || offer?.id === 'smarter:player_profile_survey'
    || offer?.provider === 'smarterpoker'
    || offer?.provider === 'smarter'
  ));
  if (survey && !surveyCompleted) featured.push(survey.id);

  const candidates = (Array.isArray(offers) ? offers : [])
    .filter((offer) => offer && offer.status !== 'hidden' && offer.status !== 'expired' && offer.id !== survey?.id)
    .map((offer) => {
      const summary = summariesByKey.get(offer.id) || summariesByKey.get(`${offer.provider}:${offer.offerId || offer.offer_id}`);
      return { offer, summary, minutes: summary?.medianMinutes || offer.estimatedMinutes || offer.estimated_minutes || null };
    });
  // An offer with no known time is ranked as if it took the typical known time,
  // so not knowing neither lifts nor buries it. The number is not stored.
  const typicalMinutes = median(candidates.map((row) => Number(row.minutes))) || 1;
  const ranked = candidates
    .map(({ offer, summary, minutes: known }) => {
      const minutes = known || typicalMinutes;
      const diamonds = Number(offer.payoutDiamonds ?? offer.payout_diamonds) || 0;
      const rate = summary?.successRate ?? 0.8;
      return { id: offer.id, score: (diamonds / Math.max(minutes, 1)) * rate };
    })
    .sort((a, b) => b.score - a.score);

  for (const row of ranked) {
    if (featured.length >= FEATURED_LIMIT + (survey && !surveyCompleted ? 1 : 0)) break;
    featured.push(row.id);
  }
  return featured;
}
