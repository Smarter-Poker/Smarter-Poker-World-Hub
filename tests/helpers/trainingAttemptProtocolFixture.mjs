// Isolate persistence/source-authority behavior from the editorial corpus.
// Production routes import the real module and cannot select this fixture.
import { createTrainingAttemptDeliveryService } from '../../src/lib/training/trainingAttemptDelivery.mjs';
import { prepareTrainingQuestionForDelivery } from './trainingReceiptProtocolFixture.mjs';
export * from '../../src/lib/training/trainingAttemptDelivery.mjs';
const service = createTrainingAttemptDeliveryService({
  assertQuestionReviewed() {}, prepareQuestion: prepareTrainingQuestionForDelivery,
});
export const prepareTrainingAttemptDelivery = service.prepareTrainingAttemptDelivery;
export const recoverTrainingAttemptHand = service.recoverTrainingAttemptHand;
export const readTrainingAttemptContinuation = service.readTrainingAttemptContinuation;
export const registerTrainingAttemptContinuation = service.registerTrainingAttemptContinuation;
