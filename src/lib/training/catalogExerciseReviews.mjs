// Server-only individual reviews. See the matching canonical packets in docs/training/reviews.
// The records live in catalogExerciseReviews.json so webpack does not parse
// 2.8 MB of object literals into the server compilation graph.
import { readTrainingReviewLedger } from './readTrainingReviewLedger.mjs';

export const catalogExerciseReviews = Object.freeze(readTrainingReviewLedger('catalogExerciseReviews.json'));
