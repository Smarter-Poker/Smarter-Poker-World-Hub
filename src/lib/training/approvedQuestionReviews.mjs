// Trusted editorial ledger, maintained through normal protected source review.
// Twenty mental-game banks each have thirty concepts. Combo Counting and EV Calculations each have sixty arithmetic exercises.
// Blocker Logic adds 38 comparisons of recorded flop check frequencies.
// The complete exact questions and per-question rationale are in docs/training/reviews/.
// C-Bet Academy and Mixed Strategies cover 35 and 34 reviewed fixed-depth cash flops respectively.
// Append revocations; never erase an approval or approve a changed fingerprint in place.
//
// The combined ledger lives in approvedQuestionReviews.json (catalog exercise
// reviews already merged). Webpack used to parse this file as 1.3 MB of object
// literals plus the 2.8 MB catalog module on every Training API compile.
import { readTrainingReviewLedger } from './readTrainingReviewLedger.mjs';

const ledger = readTrainingReviewLedger('approvedQuestionReviews.json');
export const APPROVED_TRAINING_QUESTION_REVIEWS = Object.freeze({
  contractVersion: ledger.contractVersion,
  reviews: Object.freeze(ledger.reviews),
});
