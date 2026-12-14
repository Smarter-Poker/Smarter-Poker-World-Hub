// Explicit test-only editorial dependency for legacy engine/geometry fixtures.
// These questions are NOT individually approved or publishable. The real
// reviewer and default API boundary are exercised in training-question-review
// and the real-gate cases in training-runtime-wiring / completion / daily.
export * from '../../src/lib/training/questionReviewGate.mjs';
export function assertTrainingQuestionReviewed() {}
// This fixture has no approved exercise bank. Preserve the original engine paths.
export function hasReviewedExerciseBank() { return false; }
export function trainingGameHasReviewedQuestions() { return true; }
export function trainingRoundReviewEligibility() { return { eligible: true, reason: 'isolated_protocol_fixture' }; }
// Isolate only editorial candidate membership for historical source/geometry
// fixtures. Their normal game, level, source and persistence filters still run.
export async function readReviewedTrainingQuestionCandidates(_gameId, buildQuery, { runQuery, cachedRows = null }) {
  return Array.isArray(cachedRows) ? { data: cachedRows, error: null }
    : runQuery(() => buildQuery().limit(300));
}
export { hasReviewedExerciseBank as ledgerHasReviewedExerciseBank } from '../../src/lib/training/questionReviewGate.mjs';
