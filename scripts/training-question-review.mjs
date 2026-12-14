#!/usr/bin/env node
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import {
  TRAINING_QUESTION_REVIEW_VERSION, trainingQuestionReviewFingerprints,
  evaluateTrainingQuestionReview, trainingQuestionReviewPrerequisites, reviewedHandAccounting, reviewedPresentationMatches, reviewDigest,
} from '../src/lib/training/questionReviewContract.mjs';
import { APPROVED_TRAINING_QUESTION_REVIEWS } from '../src/lib/training/approvedQuestionReviews.mjs';
import { trainingQuestionCampaignEligibility } from '../src/lib/training/trainingAttemptDelivery.mjs';
import { applyDifficultyToQuestion } from '../src/lib/training/difficultyQuestionContract.mjs';

export function candidateReviewPackage(question, gameId) {
  if (!question?.id || !gameId) throw new Error('An exact canonical question and game ID are required.');
  const policy = question.solverPolicy;
  const isSolver = policy?.kind === 'exact';
  return {
    contractVersion: TRAINING_QUESTION_REVIEW_VERSION,
    question,
    review: {
      reviewId: '', gameId, questionId: String(question.id), status: 'pending',
      ...trainingQuestionReviewFingerprints(question),
      reviewer: { id: '', name: '' }, reviewedAt: '',
      evidence: {
        kind: isSolver ? 'solver_tree' : 'authored_concept',
        reference: '', rationale: '',
        checks: { choices: false, answer: false, explanation: false, source: false,
          ...(isSolver ? { actionHistory: false, accounting: false, utilityModel: false } : {}) },
        ...(isSolver ? {
          artifactChecksum: policy.sourceArtifact?.sourceArtifactChecksum || '',
          recordedStateFingerprint: reviewDigest(policy.key), node: policy.node?.sourceNode || '',
          convergence: { exploitability: null, maximum: null, unit: '' },
          pathProbability: null, pathReview: '',
        } : {}),
      },
    },
    automatedChecks: {
      sourceAuthority: trainingQuestionCampaignEligibility(question),
      reviewPrerequisites: trainingQuestionReviewPrerequisites(question),
      ...(isSolver ? { handAccounting: reviewedHandAccounting(question) } : {}),
    },
  };
}

export function validateReviewPackage(input) {
  const { question, review } = input || {};
  if (!question || !review) throw new Error('Expected a candidate package containing question and review.');
  const ledger = {
    contractVersion: TRAINING_QUESTION_REVIEW_VERSION,
    // An installed approval must neither stand in for a pending submission
    // nor count twice when its exact evidence is revalidated. Keep revocations.
    reviews: [...APPROVED_TRAINING_QUESTION_REVIEWS.reviews.filter(entry =>
      entry.status !== 'approved' || entry.reviewId !== review.reviewId), review],
  };
  const editorial = review.status !== 'approved' || review.questionId !== String(question.id)
    || review.questionFingerprint !== trainingQuestionReviewFingerprints(question).questionFingerprint
    || (question.gameId && question.gameId !== review.gameId)
    ? { eligible: false, reason: 'submitted_approval_required_for_game' }
    : evaluateTrainingQuestionReview(question, ledger, review.gameId);
  const sourceAuthority = trainingQuestionCampaignEligibility(question);
  const presentation = Object.fromEntries(['simple', 'grouped', 'exact'].map((mode) => [
    mode, reviewedPresentationMatches(question, applyDifficultyToQuestion(question, mode)),
  ]));
  return {
    eligible: editorial.eligible && sourceAuthority.eligible && Object.values(presentation).every(Boolean),
    editorial, sourceAuthority, presentation,
    note: 'Validation checks the supplied evidence binding. It does not perform a solver analysis or approve the question.',
  };
}

export function runReviewCommand(argv) {
  const [command, inputPath, ...rest] = argv;
  if (!['candidate', 'validate', 'audit', 'revoke'].includes(command) || !inputPath) {
    throw new Error('Usage: node scripts/training-question-review.mjs candidate QUESTION.json --game-id GAME [--artifact FILE] | validate PACKAGE.json | audit QUESTIONS.json | revoke PACKAGE.json --reason TEXT');
  }
  const flag = (name) => { const index = rest.indexOf(name); return index < 0 ? null : rest[index + 1]; };
  const input = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
  if (command === 'candidate') {
    const question = input.question && typeof input.question === 'object' ? input.question : input;
    const packet = candidateReviewPackage(question, flag('--game-id') || question.gameId);
    if (flag('--artifact')) {
      const digest = createHash('sha256').update(fs.readFileSync(flag('--artifact'))).digest('hex');
      if (digest !== question.solverPolicy?.sourceArtifact?.sourceArtifactChecksum) throw new Error('Source artifact bytes do not match the canonical source checksum.');
      packet.automatedChecks.artifactBytesMatch = true;
    }
    return { status: 0, output: packet };
  }
  if (command === 'validate') {
    const output = validateReviewPackage(input);
    return { status: output.eligible ? 0 : 1, output };
  }
  if (command === 'revoke') {
    const review = input.review || input;
    if (review.status !== 'approved' || !review.questionFingerprint || !flag('--reason')) throw new Error('Revocation requires an existing approved record and an explicit reason.');
    return { status: 0, output: {
      ...review, reviewId: '', status: 'revoked', reviewedAt: '', reviewer: { id: '', name: '' },
      revocationReason: flag('--reason'),
      note: 'Complete the revoking reviewer identity and time, then append this record through protected source review. This command does not change the runtime ledger.',
    } };
  }
  const questions = Array.isArray(input) ? input : input.questions;
  if (!Array.isArray(questions)) throw new Error('Audit requires an array of canonical questions.');
  const outputs = APPROVED_TRAINING_QUESTION_REVIEWS.reviews.filter((entry) => entry.status === 'approved').map((review) => {
    const question = questions.find((candidate) => String(candidate.id) === review.questionId
      && trainingQuestionReviewFingerprints(candidate).questionFingerprint === review.questionFingerprint);
    const revoked = APPROVED_TRAINING_QUESTION_REVIEWS.reviews.some((entry) =>
      entry.status === 'revoked' && entry.questionId === review.questionId && entry.questionFingerprint === review.questionFingerprint);
    return { reviewId: review.reviewId, questionId: review.questionId, revoked,
      result: revoked ? { eligible: false, reason: 'question_review_revoked' }
        : question ? evaluateTrainingQuestionReview(question, APPROVED_TRAINING_QUESTION_REVIEWS, review.gameId)
          : { eligible: false, reason: 'approved_canonical_content_missing' } };
  });
  return { status: outputs.some((entry) => !entry.revoked && !entry.result.eligible) ? 1 : 0,
    output: { approvedRecords: outputs.length, activeRecords: outputs.filter((entry) => !entry.revoked).length, reviews: outputs } };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { status, output } = runReviewCommand(process.argv.slice(2));
    process.stdout.write(JSON.stringify(output, null, 2) + '\n');
    process.exitCode = status;
  } catch (error) {
    process.stderr.write(String(error?.message || error) + '\n');
    process.exitCode = 1;
  }
}
