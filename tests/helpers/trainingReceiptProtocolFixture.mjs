// Isolated protocol fixtures. Editorial approval is tested separately with a
// real test ledger in training-question-review.test.mjs; no runtime gate changes.
import { createTrainingGradingReceiptService } from '../../src/lib/training/gradingReceipt.mjs';
export * from '../../src/lib/training/gradingReceipt.mjs';
const service = createTrainingGradingReceiptService({ assertQuestionReviewed() {} });
export const prepareTrainingQuestionForDelivery = service.prepareTrainingQuestionForDelivery;
export const verifyTrainingGradingReceipt = service.verifyTrainingGradingReceipt;
