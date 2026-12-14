import { APPROVED_TRAINING_QUESTION_REVIEWS } from './approvedQuestionReviews.mjs';
import { validateQuestionBeforePublicServe } from './questionContract.mjs';
import { evaluateTrainingQuestionReview, reviewedPresentationMatches, validateReviewedRoundVariety, TRAINING_QUESTION_REVIEW_VERSION } from './questionReviewContract.mjs';
import { selectInBatches } from '../inBatches.mjs';

export const TRAINING_QUESTION_REVIEW_REQUIRED = 'TRAINING_QUESTION_REVIEW_REQUIRED';
export const TRAINING_QUESTION_REVIEW_MESSAGE = 'This Game Is Waiting For Individually Reviewed Questions.';

export class TrainingQuestionReviewError extends Error {
  constructor(reason) {
    super(TRAINING_QUESTION_REVIEW_MESSAGE);
    this.name = 'TrainingQuestionReviewError';
    this.code = TRAINING_QUESTION_REVIEW_REQUIRED;
    this.status = 422;
    this.reason = reason;
  }
}

export function trainingQuestionReviewEligibility(question, gameId = question?.gameId) {
  return evaluateTrainingQuestionReview(question, APPROVED_TRAINING_QUESTION_REVIEWS, gameId);
}

export function trainingRoundReviewEligibility(questions) {
  return validateReviewedRoundVariety(questions);
}

export function assertTrainingQuestionReviewed(question, servedQuestion = question, gameId = question?.gameId) {
  if (!question || typeof question !== 'object' || !servedQuestion || typeof servedQuestion !== 'object') {
    throw new TrainingQuestionReviewError('question_missing');
  }
  const review = trainingQuestionReviewEligibility(question, gameId);
  if (!review.eligible) throw new TrainingQuestionReviewError(review.reason);
  if (!reviewedPresentationMatches(question, servedQuestion)) {
    throw new TrainingQuestionReviewError('final_choices_differ_from_reviewed_choices');
  }
  if (!validateQuestionBeforePublicServe(servedQuestion).valid) {
    throw new TrainingQuestionReviewError('final_question_failed_public_serve_validation');
  }
}

/** Candidate IDs only. Every returned body still needs its exact editorial and source checks. */
export function reviewedTrainingQuestionCandidateIds(ledger, gameId) {
  if (ledger?.contractVersion !== TRAINING_QUESTION_REVIEW_VERSION || !Array.isArray(ledger.reviews)) return [];
  const reviews = ledger.reviews.filter((entry) => entry && typeof entry.questionId === 'string'
    && entry.questionId.trim() && /^[a-f0-9]{64}$/.test(entry.questionFingerprint || ''));
  const keyOf = (entry) => JSON.stringify([entry.questionId, entry.questionFingerprint]);
  const revoked = new Set(reviews.filter((entry) => entry.status === 'revoked').map(keyOf));
  const approvals = reviews.filter((entry) => entry.status === 'approved' && entry.gameId === gameId);
  const counts = new Map();
  for (const entry of approvals) counts.set(keyOf(entry), (counts.get(keyOf(entry)) || 0) + 1);
  return [...new Set(approvals.filter((entry) => !revoked.has(keyOf(entry)) && counts.get(keyOf(entry)) === 1)
    .map((entry) => entry.questionId))];
}

/** Bind the selector once; runtime callers cannot provide a different ledger. */
export function createTrainingReviewedCandidateReader(ledger) {
  return async function readReviewedCandidates(gameId, buildQuery, { runQuery, cachedRows = null } = {}) {
    const questionIds = reviewedTrainingQuestionCandidateIds(ledger, gameId);
    if (!questionIds.length) return { data: [], error: null };
    if (Array.isArray(cachedRows)) {
      const allowed = new Set(questionIds);
      return { data: cachedRows.filter((row) => allowed.has(String(row?.question_id || ''))), error: null };
    }
    // Query only this game's individually reviewed IDs before source/level
    // filtering and random sampling. Legacy rows cannot consume the read cap.
    // Fifty IDs leaves room for long canonical solver IDs and other filters.
    return selectInBatches(questionIds, (batch) => runQuery(
      () => buildQuery().in('question_id', batch).limit(batch.length),
    ), 50);
  };
}

export const readReviewedTrainingQuestionCandidates = createTrainingReviewedCandidateReader(APPROVED_TRAINING_QUESTION_REVIEWS);

// A legacy game may have an unrelated chart or solver contract. Switch to
// the exercise reader only for an exclusively reviewed exercise bank.
export function hasReviewedExerciseBank(gameId, ledger = APPROVED_TRAINING_QUESTION_REVIEWS) {
  const ids = reviewedTrainingQuestionCandidateIds(ledger, gameId);
  return ids.length > 0 && ids.every(id => id.startsWith('curated_' + gameId + '_L1_exercise_'));
}

export function trainingGameHasReviewedQuestions(gameId) {
  return reviewedTrainingQuestionCandidateIds(APPROVED_TRAINING_QUESTION_REVIEWS, gameId).length > 0;
}

export function trainingQuestionReviewUnavailableBody() {
  return { success: false, code: TRAINING_QUESTION_REVIEW_REQUIRED, error: TRAINING_QUESTION_REVIEW_MESSAGE };
}

// Authored psychology IDs are shared across campaign levels. The stored level
// is the original import bucket, not a restriction on an approved concept.
// Preserve it on cache writes. Attempt level and unlocks remain independent.
export function reviewedCacheScope(query, engine, level, includeHarder = false) {
  if (engine === 'SCENARIO') {
    return query.eq('question_kind', 'SCENARIO').eq('source_classification', 'CURATED');
  }
  return includeHarder
    ? query.gte('level', level).order('level', { ascending: false })
    : query.eq('level', level);
}

export function reviewedCacheLevel(engine, row, level) {
  return engine === 'SCENARIO' && row?.question_kind === 'SCENARIO'
    && row.source_classification === 'CURATED' ? row.level ?? level : level;
}

export function preferReviewedLevel(rows, engine, level) {
  if (engine !== 'SCENARIO') return rows;
  return rows.sort((a, b) => Number(b.level === level) - Number(a.level === level));
}
