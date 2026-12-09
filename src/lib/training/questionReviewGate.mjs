import { APPROVED_TRAINING_QUESTION_REVIEWS } from './approvedQuestionReviews.mjs';
import { evaluateTrainingQuestionReview, reviewedPresentationMatches, validateReviewedRoundVariety } from './questionReviewContract.mjs';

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
  const review = trainingQuestionReviewEligibility(question, gameId);
  if (!review.eligible) throw new TrainingQuestionReviewError(review.reason);
  if (!reviewedPresentationMatches(question, servedQuestion)) {
    throw new TrainingQuestionReviewError('final_choices_differ_from_reviewed_choices');
  }
}

export function trainingGameHasReviewedQuestions(gameId) {
  const reviews = APPROVED_TRAINING_QUESTION_REVIEWS.reviews;
  return reviews.some((entry) => entry.status === 'approved' && entry.gameId === gameId
    && !reviews.some((revocation) => revocation.status === 'revoked'
      && revocation.questionId === entry.questionId && revocation.questionFingerprint === entry.questionFingerprint));
}

export function trainingQuestionReviewUnavailableBody() {
  return { success: false, code: TRAINING_QUESTION_REVIEW_REQUIRED, error: TRAINING_QUESTION_REVIEW_MESSAGE };
}
