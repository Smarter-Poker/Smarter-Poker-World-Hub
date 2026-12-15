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

/**
 * Single source of truth for summarizing due SM-2 leak reviews across
 * `training_answers` and optional bridged tool records.
 */
export function summarizeSm2DueLeaks(answers, bridgedLeakRows = [], { gameIdFilter = null, nowMs = Date.now() } = {}) {
  const byKey = new Map();
  const chronological = [...(Array.isArray(answers) ? answers : [])].sort((a, b) => (
    (Date.parse(a?.answered_at || a?.created_at || '') || 0)
    - (Date.parse(b?.answered_at || b?.created_at || '') || 0)
  ));
  for (const row of chronological) {
    if (!row?.question_id || !row?.game_id) continue;
    if (gameIdFilter && String(row.game_id) !== String(gameIdFilter)) continue;
    const key = `${row.game_id}::${row.question_id}`;
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(row);
  }

  const dueByGame = {};
  let dueFromAnswers = 0;
  for (const history of byKey.values()) {
    const schedule = computeSm2LeakSchedule(history, nowMs);
    if (schedule?.isDue) {
      dueFromAnswers += 1;
      const gid = String(schedule.gameId || 'unknown');
      dueByGame[gid] = (dueByGame[gid] || 0) + 1;
    }
  }

  let dueFromBridged = 0;
  for (const row of Array.isArray(bridgedLeakRows) ? bridgedLeakRows : []) {
    const d = row?.data;
    if (!d) continue;
    const gid = String(d.gameId || '');
    if (gameIdFilter && gid !== String(gameIdFilter)) continue;
    dueFromBridged += 1;
    if (gid) dueByGame[gid] = (dueByGame[gid] || 0) + 1;
  }

  const topDueGames = Object.entries(dueByGame)
    .map(([gameId, dueCount]) => ({ gameId, dueCount }))
    .sort((a, b) => (b.dueCount - a.dueCount) || a.gameId.localeCompare(b.gameId));

  return {
    totalDue: dueFromAnswers + dueFromBridged,
    dueFromAnswers,
    dueFromBridged,
    dueByGame,
    topDueGames,
  };
}

/**
 * Honest sample-size confidence classification so adaptive coaching never
 * treats 1-4 hands or 1-2 sessions as a statistically reliable mastery/leak verdict.
 */
export function assessSampleConfidence(sampleCount, { minModerate = 5, minHigh = 20, unit = 'decisions' } = {}) {
  const n = Math.max(0, Number.parseInt(sampleCount, 10) || 0);
  if (n >= minHigh) {
    return {
      level: 'high',
      sampleCount: n,
      caveat: null,
    };
  }
  if (n >= minModerate) {
    return {
      level: 'moderate',
      sampleCount: n,
      caveat: `Moderate sample (${n} ${unit}); continue logging verified ${unit} to narrow variance.`,
    };
  }
  return {
    level: 'low',
    sampleCount: n,
    caveat: `Low sample (${n} ${unit}); treat trends as preliminary until at least ${minModerate} verified ${unit} are recorded.`,
  };
}

/**
 * Build a bounded 7-day player leak and confidence calibration digest from
 * immutable `training_answers` rows and SM-2 due summary.
 */
export function buildWeeklyLeakDigest({
  answers = [],
  bridgedLeakRows = [],
  sm2DueSummary = null,
  windowDays = 7,
  nowMs = Date.now(),
} = {}) {
  const safeDays = Math.max(1, Math.min(30, Number.parseInt(windowDays, 10) || 7));
  const cutoffMs = nowMs - safeDays * 86_400_000;
  const recent = [];

  for (const row of Array.isArray(answers) ? answers : []) {
    const ts = Date.parse(row?.answered_at || row?.created_at || '');
    if (Number.isFinite(ts) && ts >= cutoffMs) {
      recent.push(row);
    }
  }

  const decisionsInWindow = recent.length;
  const correctInWindow = recent.filter((r) => r?.is_correct === true).length;
  const accuracyPct = decisionsInWindow > 0 ? Math.round((correctInWindow / decisionsInWindow) * 100) : null;

  const leakBuckets = new Map();
  let calCount = 0;
  let brierSum = 0;
  let overconfidentMissCount = 0;
  let underconfidentHitCount = 0;
  let wellCalibratedCount = 0;

  for (const row of recent) {
    const cal = row?.evidence_metadata?.confidenceCalibration;
    if (cal && typeof cal === 'object' && Number.isFinite(Number(cal.brierScore))) {
      calCount += 1;
      brierSum += Number(cal.brierScore);
      if (cal.status === 'overconfident_miss') overconfidentMissCount += 1;
      else if (cal.status === 'underconfident_hit') underconfidentHitCount += 1;
      else if (cal.status === 'well_calibrated') wellCalibratedCount += 1;
    }

    const isMiss = row?.is_correct === false
      || ['blunder', 'mistake', 'wrong', 'inaccuracy'].includes(String(row?.classification || '').toLowerCase());
    if (!isMiss || !row?.game_id) continue;

    const gameId = String(row.game_id);
    const street = String(row.street || row.evidence_metadata?.street || 'general').toLowerCase();
    const position = String(row.hero_position || row.evidence_metadata?.heroPosition || 'ANY').toUpperCase();
    const key = `${gameId}::${street}::${position}`;
    let bucket = leakBuckets.get(key);
    if (!bucket) {
      bucket = {
        gameId,
        street,
        position,
        missCount: 0,
        measuredEvSum: 0,
        measuredEvCount: 0,
        drillHref: `/hub/training/arena/${encodeURIComponent(gameId)}`,
      };
      leakBuckets.set(key, bucket);
    }
    bucket.missCount += 1;
    if (row.solver_verified === true && row.ev_loss_measured === true && Number.isFinite(Number(row.ev_loss))) {
      bucket.measuredEvSum += Math.max(0, Number(row.ev_loss));
      bucket.measuredEvCount += 1;
    }
  }

  const topLeaks = [...leakBuckets.values()]
    .sort((a, b) => (b.missCount - a.missCount) || (b.measuredEvSum - a.measuredEvSum) || a.gameId.localeCompare(b.gameId))
    .slice(0, 3)
    .map((b) => ({
      gameId: b.gameId,
      street: b.street,
      position: b.position,
      missCount: b.missCount,
      avgEvLossBb: b.measuredEvCount > 0 ? Number((b.measuredEvSum / b.measuredEvCount).toFixed(2)) : null,
      drillHref: b.drillHref,
    }));

  const resolvedSm2 = sm2DueSummary || summarizeSm2DueLeaks(answers, bridgedLeakRows, { nowMs });

  return {
    windowDays: safeDays,
    decisionsInWindow,
    accuracyPct,
    sm2DueTotal: resolvedSm2.totalDue,
    topLeaks,
    calibration: {
      sampleCount: calCount,
      avgBrierScore: calCount > 0 ? Number((brierSum / calCount).toFixed(4)) : null,
      overconfidentMissCount,
      underconfidentHitCount,
      wellCalibratedCount,
    },
    sampleConfidence: assessSampleConfidence(decisionsInWindow, {
      minModerate: 10,
      minHigh: 30,
      unit: 'weekly decisions',
    }),
  };
}

