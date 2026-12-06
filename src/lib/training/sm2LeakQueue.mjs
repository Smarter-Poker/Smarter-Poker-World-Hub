/**
 * Pure server-authoritative SM-2 spaced-repetition scheduler for verified
 * Training leaks derived strictly from immutable `public.training_answers`.
 */

export const SM2_INTERVAL_DAYS = Object.freeze([0, 1, 3, 7, 21]);
export const EV_LEAK_THRESHOLD_BB = 0.15;
export const GRADUATION_STREAK = 2;

export function computeSm2LeakSchedule(historyAsc, nowMs = Date.now()) {
  if (!Array.isArray(historyAsc) || historyAsc.length === 0) return null;

  let everLeaked = false;
  let missCount = 0;
  let consecutiveClean = 0;
  let intervalStep = 0;
  let lastSeenMs = 0;
  let maxEvLoss = 0;
  let lastClassification = null;
  let meta = { street: null, position: null, gameId: null, questionId: null };

  for (const row of historyAsc) {
    const ts = Date.parse(row.answered_at || row.created_at || '') || nowMs;
    const hasMeasuredEv = row.solver_verified === true
      && row.ev_loss_measured === true
      && row.ev_loss !== null
      && row.ev_loss !== undefined
      && row.ev_loss !== '';
    const evLoss = hasMeasuredEv ? Number(row.ev_loss) : NaN;
    const measuredEvLoss = Number.isFinite(evLoss) ? Math.max(0, evLoss) : 0;
    const isLeak = row.is_correct === false
      || ['blunder', 'mistake', 'wrong', 'inaccuracy'].includes(String(row.classification || '').toLowerCase())
      || measuredEvLoss >= EV_LEAK_THRESHOLD_BB;

    lastSeenMs = Math.max(lastSeenMs, ts);
    if (measuredEvLoss > maxEvLoss) maxEvLoss = measuredEvLoss;
    lastClassification = row.classification || (row.is_correct === false ? 'mistake' : 'correct');
    meta = {
      gameId: row.game_id || meta.gameId,
      questionId: row.question_id || meta.questionId,
      street: row.street || row.evidence_metadata?.street || meta.street,
      position: row.hero_position || row.evidence_metadata?.heroPosition || meta.position,
    };

    if (isLeak) {
      everLeaked = true;
      missCount += 1;
      consecutiveClean = 0;
      intervalStep = 0;
    } else if (everLeaked) {
      consecutiveClean += 1;
      intervalStep = Math.min(SM2_INTERVAL_DAYS.length - 1, intervalStep + 1);
    }
  }

  if (!everLeaked || consecutiveClean >= GRADUATION_STREAK) return null;

  const intervalDays = SM2_INTERVAL_DAYS[intervalStep] ?? 1;
  const nextReviewMs = lastSeenMs + intervalDays * 86_400_000;
  const isDue = nowMs >= nextReviewMs;

  return {
    questionId: meta.questionId,
    gameId: meta.gameId,
    street: meta.street,
    position: meta.position,
    missCount,
    consecutiveClean,
    intervalDays,
    maxEvLossBb: +maxEvLoss.toFixed(2),
    lastClassification,
    lastAnsweredAt: new Date(lastSeenMs).toISOString(),
    nextReviewAt: new Date(nextReviewMs).toISOString(),
    isDue,
  };
}
