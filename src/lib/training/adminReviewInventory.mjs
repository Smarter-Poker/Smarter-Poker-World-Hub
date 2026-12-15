import { TRAINING_QUESTION_REVIEW_VERSION } from './questionReviewContract.mjs';
import { reviewedBankComposition, reviewedTrainingQuestionCandidateIds } from './questionReviewGate.mjs';
import { reviewedQuestionCount } from './trainingReviewCoverage.mjs';
import { trainingMasteryMinimum } from './sessionAttemptContract.mjs';

const SHA256_RE = /^[a-f0-9]{64}$/;
export const ORIGINAL_QUESTION_TARGET = 47500;

function validReviewEntry(entry) {
  return Boolean(
    entry
    && typeof entry === 'object'
    && typeof entry.questionId === 'string'
    && entry.questionId.trim()
    && typeof entry.questionFingerprint === 'string'
    && SHA256_RE.test(entry.questionFingerprint),
  );
}

function normalizedEvidenceKind(entry) {
  const kind = String(entry?.evidence?.kind || '').trim();
  if (kind === 'solver_tree' || kind === 'exact_arithmetic' || kind === 'authored_concept') return kind;
  return 'other';
}

/**
 * Build a read-only 107-game coverage and source-composition report from the
 * server-owned review ledger. Never exposes answer choices or solution payloads.
 */
export function buildTrainingAdminCoverageSummary({ library, ledger, reportRows = [] }) {
  const games = Array.isArray(library) ? library : [];
  const rawReviews = ledger?.contractVersion === TRAINING_QUESTION_REVIEW_VERSION && Array.isArray(ledger.reviews)
    ? ledger.reviews.filter(validReviewEntry)
    : [];

  const revokedKeys = new Set();
  const revokedByGame = new Map();
  for (const entry of rawReviews) {
    if (entry.status === 'revoked') {
      revokedKeys.add(JSON.stringify([entry.questionId, entry.questionFingerprint]));
      if (entry.gameId) {
        revokedByGame.set(entry.gameId, (revokedByGame.get(entry.gameId) || 0) + 1);
      }
    }
  }

  const approvalsByGame = new Map();
  const duplicateKeyCounts = new Map();
  for (const entry of rawReviews) {
    if (entry.status !== 'approved' || !entry.gameId) continue;
    const key = JSON.stringify([entry.gameId, entry.questionId, entry.questionFingerprint]);
    duplicateKeyCounts.set(key, (duplicateKeyCounts.get(key) || 0) + 1);
  }

  for (const entry of rawReviews) {
    if (entry.status !== 'approved' || !entry.gameId) continue;
    const globalKey = JSON.stringify([entry.questionId, entry.questionFingerprint]);
    const gameKey = JSON.stringify([entry.gameId, entry.questionId, entry.questionFingerprint]);
    if (revokedKeys.has(globalKey) || duplicateKeyCounts.get(gameKey) !== 1) continue;
    if (!approvalsByGame.has(entry.gameId)) approvalsByGame.set(entry.gameId, []);
    approvalsByGame.get(entry.gameId).push(entry);
  }

  const reportsByGame = new Map();
  for (const rep of Array.isArray(reportRows) ? reportRows : []) {
    const gid = String(rep?.game_id || '').trim();
    if (!gid) continue;
    if (!reportsByGame.has(gid)) reportsByGame.set(gid, { total: 0, open: 0 });
    const stat = reportsByGame.get(gid);
    stat.total += 1;
    if (!rep.resolved_at) stat.open += 1;
  }

  const minFloor = trainingMasteryMinimum(1);
  const sourceTotals = { solver_tree: 0, exact_arithmetic: 0, authored_concept: 0, other: 0 };
  let totalApproved = 0;
  let totalRevoked = 0;
  let gamesBelowMinimum = 0;
  let projectionMismatchCount = 0;
  let solverBackedGames = 0;

  const perGame = games.map((game) => {
    const gameId = game.id;
    const composition = reviewedBankComposition(gameId, ledger);
    const activeEntries = approvalsByGame.get(gameId) || [];
    const sourceBreakdown = { solver_tree: 0, exact_arithmetic: 0, authored_concept: 0, other: 0 };
    for (const entry of activeEntries) {
      const kind = normalizedEvidenceKind(entry);
      sourceBreakdown[kind] += 1;
      sourceTotals[kind] += 1;
    }
    const reviewedCount = composition.totalCount;
    const projectionCount = reviewedQuestionCount(gameId);
    const projectionMismatch = reviewedCount !== projectionCount;
    const revokedCount = revokedByGame.get(gameId) || 0;
    const repStat = reportsByGame.get(gameId) || { total: 0, open: 0 };
    const meetsMinimum = reviewedCount >= minFloor;

    totalApproved += reviewedCount;
    totalRevoked += revokedCount;
    if (!meetsMinimum) gamesBelowMinimum += 1;
    if (projectionMismatch) projectionMismatchCount += 1;
    if (sourceBreakdown.solver_tree > 0) solverBackedGames += 1;

    return {
      gameId,
      name: game.name,
      category: game.category,
      difficulty: game.difficulty,
      reviewedCount,
      projectionCount,
      projectionMismatch,
      bankMode: composition.mode,
      exerciseCount: composition.exerciseCount,
      nonExerciseCount: composition.nonExerciseCount,
      sourceBreakdown,
      revokedCount,
      openReportCount: repStat.open,
      totalReportCount: repStat.total,
      meetsMinimum,
    };
  });

  return {
    totals: {
      totalGames: games.length,
      playableGames: games.length - gamesBelowMinimum,
      gamesBelowMinimum,
      solverBackedGames,
      totalApproved,
      totalRevoked,
      sourceTotals,
      projectionMismatchCount,
      targetQuestions: ORIGINAL_QUESTION_TARGET,
      gapToTarget: Math.max(0, ORIGINAL_QUESTION_TARGET - totalApproved),
      minimumPerGame: minFloor,
    },
    games: perGame,
  };
}

/**
 * Search the server-only review ledger by game, status, evidence kind, exact
 * solver artifact checksum (shared-artifact impact lookup), or free-text query.
 * Strips all solution/choice payloads; returns audit metadata only.
 */
export function searchTrainingReviewInventory({
  ledger,
  gameId = '',
  status = 'all',
  sourceKind = 'all',
  artifactChecksum = '',
  query = '',
  limit = 50,
  offset = 0,
}) {
  const rawReviews = ledger?.contractVersion === TRAINING_QUESTION_REVIEW_VERSION && Array.isArray(ledger.reviews)
    ? ledger.reviews.filter(validReviewEntry)
    : [];

  const normGame = String(gameId || '').trim().toLowerCase();
  const normStatus = ['approved', 'revoked', 'all'].includes(String(status || 'all').toLowerCase())
    ? String(status || 'all').toLowerCase()
    : 'all';
  const normKind = ['solver_tree', 'exact_arithmetic', 'authored_concept', 'other', 'all'].includes(String(sourceKind || 'all').toLowerCase())
    ? String(sourceKind || 'all').toLowerCase()
    : 'all';
  const normArtifact = String(artifactChecksum || '').trim().toLowerCase();
  const normQuery = String(query || '').trim().toLowerCase();
  const safeLimit = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 50));
  const safeOffset = Math.max(0, Number.parseInt(offset, 10) || 0);

  const activeByGame = new Map();
  for (const entry of rawReviews) {
    if (entry.gameId && !activeByGame.has(entry.gameId)) {
      activeByGame.set(entry.gameId, new Set(reviewedTrainingQuestionCandidateIds(ledger, entry.gameId)));
    }
  }

  const matched = [];
  for (const entry of rawReviews) {
    const entryGame = String(entry.gameId || '');
    const entryStatus = String(entry.status || '');
    const entryKind = normalizedEvidenceKind(entry);
    const entryArtifact = String(entry.evidence?.artifactChecksum || '').toLowerCase();

    if (normGame && entryGame.toLowerCase() !== normGame) continue;
    if (normStatus !== 'all' && entryStatus !== normStatus) continue;
    if (normKind !== 'all' && entryKind !== normKind) continue;
    if (normArtifact && entryArtifact !== normArtifact) continue;

    if (normQuery) {
      const haystack = [
        entry.reviewId,
        entryGame,
        entry.questionId,
        entry.reviewer?.name,
        entry.evidence?.reference,
        entry.evidence?.artifactChecksum,
        entry.evidence?.node,
        entry.questionFingerprint,
      ].filter(Boolean).join(' ').toLowerCase();
      if (!haystack.includes(normQuery)) continue;
    }

    matched.push({
      reviewId: entry.reviewId || null,
      gameId: entryGame,
      questionId: entry.questionId,
      status: entryStatus,
      activeInServingPool: entryStatus === 'approved' && Boolean(activeByGame.get(entryGame)?.has(entry.questionId)),
      reviewedAt: entry.reviewedAt || null,
      reviewerName: entry.reviewer?.name || null,
      evidenceKind: entryKind,
      evidenceReference: entry.evidence?.reference || null,
      artifactChecksum: entry.evidence?.artifactChecksum || null,
      node: entry.evidence?.node || null,
      questionFingerprint: entry.questionFingerprint,
      revocationReason: entry.revocationReason || null,
    });
  }

  return {
    totalMatches: matched.length,
    limit: safeLimit,
    offset: safeOffset,
    items: matched.slice(safeOffset, safeOffset + safeLimit),
  };
}

export const VALID_REPORT_TRIAGE_ACTIONS = Object.freeze([
  'resolve',
  'dismiss',
  'quarantine_recommended',
]);

export function normalizeReportTriageAction(raw) {
  const value = String(raw || '').trim().toLowerCase();
  return VALID_REPORT_TRIAGE_ACTIONS.includes(value) ? value : null;
}

export function buildReportResolutionRecord({ action, note = '', adminUserId = '', resolvedAt = new Date().toISOString() }) {
  const normalized = normalizeReportTriageAction(action);
  if (!normalized) return null;
  const cleanNote = String(note || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 400);
  const cleanAdmin = String(adminUserId || 'admin').trim().slice(0, 64);
  const summary = cleanNote
    ? `${normalized}: ${cleanNote} (by ${cleanAdmin})`
    : `${normalized} (by ${cleanAdmin})`;
  return {
    action: normalized,
    resolved_at: resolvedAt,
    resolution: summary.slice(0, 500),
  };
}

/**
 * Automated confusion/high-miss detection over bounded `training_answers` rows.
 * Flags questions where players miss at or above `missRateThreshold` across at
 * least `minAttempts` decisions so QC can inspect wording or UI friction early.
 */
export function summarizeQuestionConfusionFlags(
  answerRows = [],
  { minAttempts = 5, missRateThreshold = 0.65, limit = 50 } = {},
) {
  const safeMinAttempts = Math.max(2, Number.parseInt(minAttempts, 10) || 5);
  const safeThreshold = Number.isFinite(Number(missRateThreshold))
    ? Math.max(0.2, Math.min(1, Number(missRateThreshold)))
    : 0.65;
  const safeLimit = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 50));

  const buckets = new Map();
  for (const row of Array.isArray(answerRows) ? answerRows : []) {
    const gameId = String(row?.game_id || '').trim();
    const questionId = String(row?.question_id || '').trim();
    if (!gameId || !questionId) continue;
    const key = `${gameId}::${questionId}`;
    let entry = buckets.get(key);
    if (!entry) {
      entry = {
        gameId,
        questionId,
        attempts: 0,
        misses: 0,
        wrongAnswers: new Map(),
        lastAnsweredAt: null,
      };
      buckets.set(key, entry);
    }
    entry.attempts += 1;
    if (row.is_correct === false) {
      entry.misses += 1;
      const ans = String(row.answer_id || 'unknown');
      entry.wrongAnswers.set(ans, (entry.wrongAnswers.get(ans) || 0) + 1);
    }
    const ts = row.answered_at || null;
    if (ts && (!entry.lastAnsweredAt || ts > entry.lastAnsweredAt)) {
      entry.lastAnsweredAt = ts;
    }
  }

  const flagged = [];
  for (const entry of buckets.values()) {
    if (entry.attempts < safeMinAttempts) continue;
    const missRate = entry.misses / entry.attempts;
    if (missRate < safeThreshold) continue;

    let topWrongAnswerId = null;
    let topWrongCount = 0;
    for (const [ansId, cnt] of entry.wrongAnswers.entries()) {
      if (cnt > topWrongCount || (cnt === topWrongCount && ansId < String(topWrongAnswerId || ''))) {
        topWrongAnswerId = ansId;
        topWrongCount = cnt;
      }
    }

    flagged.push({
      gameId: entry.gameId,
      questionId: entry.questionId,
      attempts: entry.attempts,
      misses: entry.misses,
      missRatePct: Math.round(missRate * 1000) / 10,
      topWrongAnswerId,
      topWrongSharePct: entry.misses > 0 ? Math.round((topWrongCount / entry.misses) * 1000) / 10 : 0,
      lastAnsweredAt: entry.lastAnsweredAt,
    });
  }

  flagged.sort((a, b) => (
    (b.missRatePct - a.missRatePct)
    || (b.attempts - a.attempts)
    || a.questionId.localeCompare(b.questionId)
  ));

  return {
    sampledAnswers: Array.isArray(answerRows) ? answerRows.length : 0,
    minAttempts: safeMinAttempts,
    missRateThresholdPct: Math.round(safeThreshold * 100),
    flaggedCount: flagged.length,
    items: flagged.slice(0, safeLimit),
  };
}

function escapeCsvCell(value) {
  const raw = value === null || value === undefined ? '' : String(value);
  // Neutralize spreadsheet formula injection (=, +, -, @, tab, CR)
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function formatTrainingAdminCoverageCsv(summary) {
  const headers = [
    'game_id',
    'name',
    'category',
    'difficulty',
    'bank_mode',
    'reviewed_count',
    'projection_count',
    'projection_mismatch',
    'solver_tree_count',
    'exact_arithmetic_count',
    'authored_concept_count',
    'revoked_count',
    'open_reports',
    'total_reports',
    'meets_minimum',
  ];
  const lines = [headers.join(',')];
  for (const game of Array.isArray(summary?.games) ? summary.games : []) {
    lines.push([
      game.gameId,
      game.name,
      game.category,
      game.difficulty,
      game.bankMode,
      game.reviewedCount,
      game.projectionCount,
      game.projectionMismatch ? 'true' : 'false',
      game.sourceBreakdown?.solver_tree ?? 0,
      game.sourceBreakdown?.exact_arithmetic ?? 0,
      game.sourceBreakdown?.authored_concept ?? 0,
      game.revokedCount ?? 0,
      game.openReportCount ?? 0,
      game.totalReportCount ?? 0,
      game.meetsMinimum ? 'true' : 'false',
    ].map(escapeCsvCell).join(','));
  }
  return `${lines.join('\n')}\n`;
}

