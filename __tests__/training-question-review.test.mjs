import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  TRAINING_QUESTION_REVIEW_VERSION, evaluateTrainingQuestionReview, reviewDigest,
  trainingQuestionReviewFingerprints, trainingQuestionHasFourChoices,
  trainingQuestionHasReviewedChoices, trainingQuestionReviewPrerequisites,
  reviewedHandAccounting, reviewedPresentationMatches, validateReviewedRoundVariety,
  indexStaticTrainingReviewLedger,
} from '../src/lib/training/questionReviewContract.mjs';
import {
  assertTrainingQuestionReviewed, trainingGameHasReviewedQuestions,
  reviewedCacheLevel, reviewedCacheScope, preferReviewedLevel,
  TrainingQuestionReviewError, trainingQuestionReviewUnavailableBody,
  reviewedTrainingQuestionCandidateIds, createTrainingReviewedCandidateReader,
  readReviewedTrainingQuestionCandidates,
} from '../src/lib/training/questionReviewGate.mjs';
import {
  createTrainingGradingReceiptService, prepareTrainingQuestionForDelivery,
  verifyTrainingGradingReceipt, toPublicTrainingQuestion,
} from '../src/lib/training/gradingReceipt.mjs';
import { buildTrainingQuestionSnapshot, createTrainingAttemptDeliveryService, prepareTrainingAttemptDelivery } from '../src/lib/training/trainingAttemptDelivery.mjs';
import { enforceTrainingQuestionContract } from '../src/lib/training/questionContract.mjs';
import { applyDifficultyToQuestion } from '../src/lib/training/difficultyQuestionContract.mjs';
import { candidateReviewPackage, runReviewCommand, validateReviewPackage } from '../scripts/training-question-review.mjs';
import { APPROVED_TRAINING_QUESTION_REVIEWS } from '../src/lib/training/approvedQuestionReviews.mjs';
import { getPsychologyQuestions } from '../src/data/psychologyQuestionBank.js';
import { SolverPolicyService } from '../src/services/SolverPolicyService.js';
import { alignQuestionToCanonicalPolicy } from '../src/lib/training/cacheTruthContract.mjs';
import { buildTrainingCacheRow, cacheQuestionFromRow, withPersistedCacheReceipt } from '../src/lib/training/cacheTruthPersistence.mjs';
import { reconcileAnswerKey } from '../src/utils/trainingApiUtils.js';
import { enforceSolverClaimHonesty } from '../src/lib/training/solverDecisionEvidence.js';

const clone = (value) => structuredClone(value);
const ledger = (...reviews) => ({ contractVersion: TRAINING_QUESTION_REVIEW_VERSION, reviews });
const reason = (question, reviews) => evaluateTrainingQuestionReview(question, reviews).reason;
const errorIsReview = (error) => error.code === 'TRAINING_QUESTION_REVIEW_REQUIRED' && error.status === 422;

test('candidate indexing excludes revocations and ambiguous fingerprints without treating IDs as approval', () => {
  const entry = (questionId, questionFingerprint = 'a'.repeat(64), status = 'approved', gameId = 'cash-test') => ({
    questionId, questionFingerprint, status, gameId,
  });
  const reviews = ledger(
    entry('revoked'), entry('revoked', 'a'.repeat(64), 'revoked'),
    entry('revised'), entry('revised', 'a'.repeat(64), 'revoked'), entry('revised', 'b'.repeat(64)),
    entry('ambiguous'), entry('ambiguous'),
    entry('unique'), entry('unique', 'b'.repeat(64)),
    entry('pending', 'a'.repeat(64), 'pending'), entry('other-game', 'a'.repeat(64), 'approved', 'mtt-test'),
  );
  assert.deepEqual(reviewedTrainingQuestionCandidateIds(reviews, 'cash-test'), ['revised', 'unique']);
  assert.deepEqual(reviewedTrainingQuestionCandidateIds({ ...reviews, contractVersion: 'old' }, 'cash-test'), []);
  assert.deepEqual(reviewedTrainingQuestionCandidateIds(reviews, 'missing'), []);
  assert.throws(() => assertTrainingQuestionReviewed({ ...concept(), id: 'unique' }), errorIsReview);
});

test('reviewed candidate reader finds the approved subset through bounded ID batches and preserves level filters', async () => {
  const entries = Array.from({ length: 123 }, (_, index) => ({
    gameId: 'cash-test', questionId: `reviewed-${index}`, questionFingerprint: 'a'.repeat(64), status: 'approved',
  }));
  const read = createTrainingReviewedCandidateReader(ledger(...entries));
  const rows = [
    ...Array.from({ length: 200 }, (_, index) => ({ question_id: `legacy-${index}`, game_id: 'cash-test', level: 1 })),
    ...entries.map(({ questionId }, index) => ({ question_id: questionId, game_id: 'cash-test', level: index < 100 ? 2 : 1 })),
  ];
  const batches = [];
  const result = await read('cash-test', () => {
    let ids;
    return {
      in(column, batch) { assert.equal(column, 'question_id'); ids = batch; batches.push([...batch]); return this; },
      limit(count) { return { data: rows.filter((row) => row.game_id === 'cash-test' && row.level === 1 && ids.includes(row.question_id)).slice(0, count), error: null }; },
    };
  }, { runQuery: async (factory) => factory() });
  assert.deepEqual(batches.map((batch) => batch.length), [50, 50, 23]);
  assert.deepEqual(result.data.map((row) => row.question_id), entries.slice(100).map((entry) => entry.questionId));
  assert.equal(result.error, null);
});

test('reviewed candidate reader filters warm rows, refuses partial query failure, and an unreviewed game reads nothing', async () => {
  const entries = Array.from({ length: 101 }, (_, index) => ({
    gameId: 'cash-test', questionId: `reviewed-${index}`, questionFingerprint: 'a'.repeat(64), status: 'approved',
  }));
  const read = createTrainingReviewedCandidateReader(ledger(...entries));
  const warmed = await read('cash-test', () => { throw new Error('warm read queried database'); }, {
    cachedRows: [{ question_id: 'legacy' }, { question_id: 'reviewed-100' }],
  });
  assert.deepEqual(warmed.data, [{ question_id: 'reviewed-100' }]);
  let calls = 0;
  const failure = { code: 'DATABASE_UNAVAILABLE' };
  const failed = await read('cash-test', () => ({ in() { return this; }, limit() { return this; } }), {
    runQuery: async () => (++calls === 2 ? { data: null, error: failure } : { data: [{ question_id: 'reviewed-0' }], error: null }),
  });
  assert.equal(calls, 2);
  assert.deepEqual(failed, { data: null, error: failure });
  assert.deepEqual(await readReviewedTrainingQuestionCandidates('cash-test', () => { throw new Error('empty ledger queried database'); }), { data: [], error: null });
});

function concept() {
  return enforceTrainingQuestionContract({
    id: 'test-only-concept', gameId: 'psy-test', source: 'TEST_FIXTURE',
    question: 'Which expression equals one quarter?',
    scenario: { isConceptQuestion: true },
    options: [{ id: 'a', text: '1 / 4' }, { id: 'b', text: '1 / 2' }, { id: 'c', text: '3 / 4' }, { id: 'd', text: '1 / 8' }],
    correctAnswer: 'a', explanation: 'One quarter is one divided by four, or 0.25.',
    solverPolicy: { kind: 'curated' },
  });
}

function hand() {
  const choices = [
    { id: 'x', text: 'Check', family: 'check', chips: null },
    { id: 'b200', text: 'Bet 2 BB', family: 'bet', chips: 200 },
    { id: 'b400', text: 'Bet 4 BB', family: 'bet', chips: 400 },
    { id: 'allin', text: 'All-In 27.75 BB', family: 'all_in', chips: 2775 },
  ];
  // A fictional state used only to exercise review/accounting contracts.
  // This is not a solved or approved production question.
  return {
    id: 'test-only-hand', gameId: 'mtt-test', question: 'What is your best action?',
    heroCards: ['Kc', '6c'], boardCards: ['Ks', '5d', '4c'],
    options: choices.map(({ id, text: label }) => ({ id, text: label })),
    correctAnswer: 'x', explanation: 'Test-only answer evidence; no real strategy claim.',
    scenario: {
      format: 'mtt', gameType: 'tournament', ante: 1, pot: 6, street: 'flop',
      heroCommittedTotal: 0, villainCommittedTotal: 0,
    },
    solverPolicy: {
      kind: 'exact', sourceArtifact: { sourceArtifactChecksum: 'a'.repeat(64) },
      node: { sourceNode: 'r:0:c' },
      chipEv: { measuredByAction: true }, tournamentUtilityEv: { measuredByAction: false },
      actions: choices.map(({ id, text: label, family, chips }) => ({ id, label, family, legal: true, size: { chips } })),
      key: {
        tableSize: 3, positions: { hero: 'BTN', villains: ['BB'], smallBlind: 'SB', bigBlind: 'BB' },
        blinds: { smallBlind: 50, bigBlind: 100, ante: 0, bigBlindAnte: 100, straddles: [], complete: true },
        stackVector: [
          { seat: 0, position: 'BTN', stackChips: 3000, committedChips: 225 },
          { seat: 1, position: 'SB', stackChips: 2000, committedChips: 50 },
          { seat: 2, position: 'BB', stackChips: 2500, committedChips: 325 },
        ],
        street: 'flop', holding: ['Kc', '6c'], board: ['Ks', '5d', '4c'],
        tournamentUtility: { mode: 'mtt', model: 'chip_ev' }, payouts: [],
        legalActions: choices.map(({ family, chips }) => ({ action: family, exactChips: chips })),
        publicActionHistory: { complete: true, actions: [
          { street: 'preflop', actor: 'BTN', action: 'raise', amountChips: 225 },
          { street: 'preflop', actor: 'SB', action: 'fold', amountChips: null },
          { street: 'preflop', actor: 'BB', action: 'call', amountChips: 225 },
          { street: 'flop', actor: 'BB', action: 'check', amountChips: null },
        ] },
      },
    },
  };
}

function approval(question, overrides = {}) {
  const isSolver = question.solverPolicy.kind === 'exact';
  return {
    reviewId: 'test-review', gameId: question.gameId, questionId: question.id, status: 'approved',
    ...trainingQuestionReviewFingerprints(question), reviewer: { id: 'fixture', name: 'Test Fixture Reviewer' },
    reviewedAt: '2026-12-09T16:00:00.000Z',
    evidence: {
      kind: isSolver ? 'solver_tree' : 'exact_arithmetic', reference: 'fixture://test-only-evidence',
      rationale: 'Test-only evidence demonstrates the review protocol without approving any runtime content.',
      checks: { choices: true, answer: true, explanation: true, source: true, actionHistory: true, accounting: true, utilityModel: true },
      ...(isSolver ? {
        artifactChecksum: question.solverPolicy.sourceArtifact.sourceArtifactChecksum,
        recordedStateFingerprint: reviewDigest(question.solverPolicy.key),
        node: question.solverPolicy.node.sourceNode,
        convergence: { exploitability: 0.01, maximum: 0.1, unit: 'BB' },
        pathProbability: 0.3, pathReview: 'The fixture records the complete action path and a nontrivial holding reach probability.',
      } : {}),
    },
    ...overrides,
  };
}

test('runtime ledger refuses unreviewed content; question metadata and input callbacks cannot approve it', () => {
  const question = concept();
  question.approved = true;
  question.review = approval(question);
  assert.throws(() => assertTrainingQuestionReviewed(question), errorIsReview);
  assert.equal(trainingGameHasReviewedQuestions(question.gameId), false);
  assert.deepEqual(trainingQuestionReviewUnavailableBody(), {
    success: false, code: 'TRAINING_QUESTION_REVIEW_REQUIRED',
    error: 'This Game Is Waiting For Individually Reviewed Questions.',
  });
});

test('individual authored reviews do not require a fabricated table or ante', () => {
  const question = concept();
  assert.equal(evaluateTrainingQuestionReview(question, ledger(approval(question))).eligible, true);
  assert.equal(evaluateTrainingQuestionReview(question, ledger(approval(question)), 'other-game').eligible, false);
  assert.equal(reason(question, ledger(approval(question, { status: 'pending' }))), 'individual_question_review_required');
});

test('changing text, cards, answer, explanation, stack, ante or source invalidates exact approval', () => {
  for (const original of [concept(), hand()]) {
    const reviews = ledger(approval(original));
    for (const mutate of [
      (q) => { q.question += ' Changed'; },
      (q) => { q.correctAnswer = q.options[1].id; },
      (q) => { q.options[1].text += ' Changed'; },
      (q) => { q.explanation += ' Changed'; },
      (q) => { q.source = 'CHANGED'; },
      (q) => { q.heroCards = ['Ah', 'Td']; },
      (q) => { q.scenario.ante = 0; },
    ]) {
      const changed = clone(original); mutate(changed);
      assert.equal(evaluateTrainingQuestionReview(changed, reviews).eligible, false);
    }
  }
  const question = hand();
  const reviews = ledger(approval(question));
  question.solverPolicy.key.stackVector[0].stackChips += 100;
  assert.equal(evaluateTrainingQuestionReview(question, reviews).eligible, false);
});

test('an explicit chip EV (no ICM) disclosure does not claim ICM utility', () => {
  const question = hand();
  question.question = 'Tournament, chip EV (no ICM), 1 BB ante. What is your best action?';
  assert.equal(evaluateTrainingQuestionReview(question, ledger(approval(question))).eligible, true);
  assert.throws(() => assertTrainingQuestionReviewed(question), errorIsReview);
});

test('chip-EV disclosure cannot conceal a positive or contradictory ICM claim elsewhere', () => {
  for (const addClaim of [
    q => { q.question += ' Use ICM to choose the answer.'; },
    q => { q.explanation += ' This is the best bubble play.'; },
    q => { q.explanation += ' Call because of the pay jump.'; },
    q => { q.structuredExplanation = { reason: 'ICM makes this call profitable.' }; },
    q => { q.evidenceDisclosure = 'Measured ICM utility.'; },
    q => { q.scenario.context = { icmStage: 'bubble' }; },
    q => { q.question = 'ICM recommendation. ' + q.question; },
  ]) {
    const question = hand();
    question.question = 'Tournament, chip EV (no ICM), 1 BB ante. What is your best action?';
    addClaim(question);
    assert.equal(reason(question, ledger(approval(question))), 'icm_utility_evidence_required');
  }
  const stillIcm = hand();
  stillIcm.question = 'chip EV (no ICM). What is your best action?';
  stillIcm.solverPolicy.key.tournamentUtility.model = 'icm';
  assert.equal(reason(stillIcm, ledger(approval(stillIcm))), 'icm_utility_evidence_required');
});

test('revocation wins over any subsequent approval of the same content', () => {
  const question = concept();
  const approved = approval(question);
  assert.equal(reason(question, ledger(approved, { ...approved, status: 'revoked' }, approved)), 'question_review_revoked');
  assert.equal(reason(question, ledger({ ...approved, solutionFingerprint: 'b'.repeat(64) })), 'reviewed_solution_or_source_changed');
});

test('exactly four distinct evidence-matched actions are required, without padded buttons', () => {
  const question = hand();
  assert.equal(evaluateTrainingQuestionReview(question, ledger(approval(question))).eligible, true);
  for (const count of [2, 3, 5]) {
    const changed = clone(question);
    changed.options = count === 5 ? [...changed.options, { id: 'extra', text: 'Extra' }] : changed.options.slice(0, count);
    assert.equal(trainingQuestionHasFourChoices(changed), false);
  }
  const duplicate = clone(question);
  duplicate.options[1].text = duplicate.options[0].text;
  assert.equal(trainingQuestionHasFourChoices(duplicate), false);
  const padded = clone(question);
  padded.solverPolicy.actions.pop();
  assert.equal(reason(padded, ledger(approval(padded))), 'four_evidence_matched_legal_actions_required');
  const wrongLabel = clone(question);
  wrongLabel.options[1].text = 'Raise 2 BB';
  assert.equal(reason(wrongLabel, ledger(approval(wrongLabel))), 'four_evidence_matched_legal_actions_required');
});


function sparseReviewedHand(choiceCount) {
  // Test-only recorded state. The real ledger is never modified by these tests.
  const question = hand();
  const policy = question.solverPolicy;
  question.dataQuality = 'SOLVER_EXACT';
  policy.qualitySeal = 'SOLVER_EXACT';
  policy.fallbackReason = null;
  policy.validDomain = { completeKey: true };
  question.options = question.options.slice(0, choiceCount);
  policy.actions = policy.actions.slice(0, choiceCount);
  policy.key.legalActions = policy.key.legalActions.slice(0, choiceCount);
  policy.distribution = Object.fromEntries(question.options.map((option, index) =>
    [option.id, index === 0 ? 0.7 : 0.3 / (choiceCount - 1)]));
  question.gtoFrequencies = Object.fromEntries(question.options.map((option, index) =>
    [option.id, index === 0 ? 70 : 30 / (choiceCount - 1)]));
  return enforceTrainingQuestionContract(question);
}

test('complete two- and three-action exact nodes can be reviewed without invented choices', () => {
  for (const count of [2, 3]) {
    const question = sparseReviewedHand(count);
    assert.equal(question.options.length, count);
    assert.equal(question.questionContract.valid, true);
    assert.equal(trainingQuestionHasFourChoices(question), false);
    assert.equal(trainingQuestionHasReviewedChoices(question), true);
    assert.equal(trainingQuestionReviewPrerequisites(question).eligible, true);
    const approved = approval(question);
    assert.equal(evaluateTrainingQuestionReview(question, ledger(approved)).eligible, true);
    assert.equal(evaluateTrainingQuestionReview(question, ledger()).eligible, false);
    assert.equal(reason(question, ledger(approved, { ...approved, status: 'revoked' })), 'question_review_revoked');
    for (const mode of ['simple', 'grouped', 'exact']) {
      const served = applyDifficultyToQuestion(question, mode);
      assert.deepEqual(served.options.map(option => option.id), question.options.map(option => option.id));
      assert.equal(reviewedPresentationMatches(question, served), true);
    }
  }
});

test('sparse review rejects truncated, altered, padded, unsealed and incomplete decisions', () => {
  for (const count of [2, 3]) {
    const question = sparseReviewedHand(count);
    const mutations = [
      q => { q.solverPolicy.actions.push({ id: 'extra', label: 'Bet 8 BB', family: 'bet', legal: true }); },
      q => { q.solverPolicy.actions[0].legal = false; },
      q => { q.options[1].id = q.options[0].id.toUpperCase(); },
      q => { q.options[1].text = q.options[0].text; },
      q => { q.options[1].text = 'Unsolved size'; },
      q => { q.options[1].contractDistractor = true; },
      q => { q.correctAnswer = 'not-served'; },
      q => { q.solverPolicy.qualitySeal = 'CURATED'; },
      q => { q.solverPolicy.fallbackReason = 'missing_source'; },
      q => { q.solverPolicy.validDomain.completeKey = false; },
      q => { q.solverPolicy.key.legalActions.pop(); },
      q => { q.solverPolicy.key.stackVector.pop(); },
      q => { q.solverPolicy.key.blinds.bigBlindAnte = 0; },
      q => { q.question += ' Use ICM to decide.'; },
    ];
    for (const mutate of mutations) {
      const changed = clone(question);
      mutate(changed);
      assert.equal(trainingQuestionReviewPrerequisites(changed).eligible, false);
      assert.equal(evaluateTrainingQuestionReview(changed, ledger(approval(changed))).eligible, false);
      assert.equal(reviewedPresentationMatches(question, changed), false);
    }
    const approved = approval(question);
    const changedExplanation = clone(question);
    changedExplanation.explanation += ' Changed after review.';
    assert.equal(evaluateTrainingQuestionReview(changedExplanation, ledger(approved)).eligible, false);
  }
  const authored = concept();
  authored.options.pop();
  assert.equal(trainingQuestionHasReviewedChoices(authored), false);
  assert.equal(trainingQuestionReviewPrerequisites(authored).eligible, false);
});

test('four-choice authored and solver review remains compatible with the original fingerprints', () => {
  for (const question of [concept(), hand()]) {
    assert.equal(trainingQuestionHasReviewedChoices(question), true);
    assert.equal(evaluateTrainingQuestionReview(question, ledger(approval(question))).eligible, true);
    assert.equal(reviewedPresentationMatches(question, clone(question)), true);
  }
});

test('tournament accounting requires the real BBA in both pot and remaining BB stack', () => {
  const question = hand();
  assert.equal(reviewedHandAccounting(question).eligible, true);
  const noAnte = clone(question);
  noAnte.scenario.ante = 0; noAnte.solverPolicy.key.blinds.bigBlindAnte = 0;
  assert.equal(reviewedHandAccounting(noAnte).reason, 'tournament_one_bb_ante_required');
  const oldPot = clone(question); oldPot.scenario.pot = 5;
  assert.equal(reviewedHandAccounting(oldPot).reason, 'recorded_pot_mismatch');
  const notDebited = clone(question); notDebited.solverPolicy.key.stackVector[2].committedChips = 225;
  assert.equal(reviewedHandAccounting(notDebited).reason, 'recorded_contributions_mismatch');
  const equal = clone(question); equal.solverPolicy.key.stackVector[1].stackChips = 3000;
  assert.equal(reviewedHandAccounting(equal).reason, 'complete_distinct_starting_stacks_required');
  const partial = clone(question); partial.solverPolicy.key.stackVector.pop();
  assert.equal(reviewedHandAccounting(partial).eligible, false);
});

test('source review needs the recorded model, artifact, convergence and meaningful full path', () => {
  const question = hand();
  const approved = approval(question);
  for (const evidence of [
    { ...approved.evidence, artifactChecksum: 'b'.repeat(64) },
    { ...approved.evidence, recordedStateFingerprint: 'b'.repeat(64) },
    { ...approved.evidence, pathProbability: 0.00000001 },
    { ...approved.evidence, pathReview: '' },
    { ...approved.evidence, convergence: { exploitability: 1, maximum: 0.1, unit: 'BB' } },
  ]) assert.equal(reason(question, ledger({ ...approved, evidence })), 'solver_review_evidence_incomplete');
  const icm = clone(question); icm.question = 'Bubble ICM: What is your best action?';
  assert.equal(reason(icm, ledger(approval(icm))), 'icm_utility_evidence_required');
});

test('final transforms cannot change the reviewed choices, question or explanation', () => {
  const question = concept();
  assert.equal(reviewedPresentationMatches(question, clone(question)), true);
  for (const field of ['question', 'explanation']) {
    const changed = clone(question); changed[field] += ' Changed';
    assert.equal(reviewedPresentationMatches(question, changed), false);
  }
  const grouped = clone(question); grouped.options.pop();
  assert.equal(reviewedPresentationMatches(question, grouped), false);
});

test('round variety rejects a new holding at the same state and repeated depths', () => {
  const question = hand();
  const holding = clone(question); holding.id = 'another'; holding.heroCards = ['Ah', 'Td']; holding.solverPolicy.key.holding = ['Ah', 'Td'];
  assert.equal(validateReviewedRoundVariety([question, holding]).eligible, false);
  const sameDepth = clone(question); sameDepth.solverPolicy.key.board = ['Qs', '6d', '5c'];
  assert.equal(validateReviewedRoundVariety([question, sameDepth]).reason, 'reviewed_stack_depth_repeated');
  const varied = clone(sameDepth); varied.solverPolicy.key.stackVector[0].stackChips = 4000;
  assert.equal(validateReviewedRoundVariety([question, varied]).eligible, true);
});

test('public table facts include folded stacks but never private grading data', () => {
  const question = hand();
  const publicQuestion = toPublicTrainingQuestion(question);
  assert.equal(publicQuestion.solverPolicy, undefined);
  assert.equal(publicQuestion.correctAnswer, undefined);
  assert.equal(publicQuestion.scenario.bigBlindChips, 100);
  assert.equal(publicQuestion.scenario.bigBlindAnteChips, 100);
  assert.equal(publicQuestion.scenario.stackVector[1].stackChips - publicQuestion.scenario.stackVector[1].committedChips, 1950);
  assert.equal(publicQuestion.scenario.stackVector[2].stackChips - publicQuestion.scenario.stackVector[2].committedChips, 2175);
});

const signingInput = (question) => ({
  canonicalQuestion: question, userId: 'fixture-user', gameId: question.gameId,
  sessionId: 'fixture-session', attemptId: '11111111-1111-4111-8111-111111111111',
  snapshotKey: 'b'.repeat(64), sessionKind: 'campaign', sessionTargetHands: 20, handOrdinal: 1,
  level: 1, difficultyMode: 'exact', secret: 'test-only-review-contract-signing-secret-long-enough',
});

test('real receipt boundary checks approval at issue, final presentation and verification', () => {
  const question = concept();
  let reviews = ledger(approval(question));
  const checker = (canonical, served, gameId) => {
    const review = evaluateTrainingQuestionReview(canonical, reviews, gameId);
    if (!review.eligible || !reviewedPresentationMatches(canonical, served)) throw new TrainingQuestionReviewError(review.reason);
  };
  const service = createTrainingGradingReceiptService({ assertQuestionReviewed: checker });
  const input = signingInput(question);
  const served = service.prepareTrainingQuestionForDelivery(input);
  const verified = service.verifyTrainingGradingReceipt(served._gradingContext.receipt, { userId: input.userId, canonicalQuestion: question, secret: input.secret });
  assert.equal(verified.payload.questionId, question.id);
  assert.throws(() => prepareTrainingQuestionForDelivery({ ...input, assertQuestionReviewed() {} }), errorIsReview);
  assert.throws(() => verifyTrainingGradingReceipt(served._gradingContext.receipt, { userId: input.userId, canonicalQuestion: question, secret: input.secret }), errorIsReview);
  reviews = ledger(approval(question), { ...approval(question), status: 'revoked' });
  assert.throws(() => service.verifyTrainingGradingReceipt(served._gradingContext.receipt, { userId: input.userId, canonicalQuestion: question, secret: input.secret }), errorIsReview);
});

test('replay cannot bypass review or touch persistence before review succeeds', async () => {
  let writes = 0;
  await assert.rejects(prepareTrainingAttemptDelivery({
    supabase: { from() { writes += 1; throw new Error('Unexpected write'); }, rpc() { writes += 1; throw new Error('Unexpected RPC'); } },
    userId: 'fixture-user', clientSessionId: 'fixture-session', gameId: 'psy-test', level: 1,
    sessionKind: 'replay', requestedHands: 1, questions: [concept()],
  }), errorIsReview);
  assert.equal(writes, 0);
});

test('review workflow emits pending packets and refuses to validate them as approvals', () => {
  const question = concept();
  const candidate = candidateReviewPackage(question, question.gameId);
  assert.equal(candidate.review.status, 'pending');
  assert.equal(candidate.review.evidence.checks.answer, false);
  const directory = fs.mkdtempSync(path.join(tmpdir(), 'training-review-test-'));
  try {
    const file = path.join(directory, 'candidate.json');
    fs.writeFileSync(file, JSON.stringify(candidate));
    const output = spawnSync(process.execPath, ['scripts/training-question-review.mjs', 'validate', file], { encoding: 'utf8' });
    assert.equal(output.status, 1);
    assert.equal(JSON.parse(output.stdout).editorial.eligible, false);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});


test('incremental delivery and recovery both check every immutable hand in the round', async () => {
  const first = enforceTrainingQuestionContract(hand());
  const second = clone(first);
  second.id = 'test-only-later-hand';
  second.boardCards = ['Qs', '6d', '5c'];
  second.solverPolicy.key.board = [...second.boardCards];
  const reviews = ledger(approval(first), approval(second));
  const check = (question, served, gameId) => {
    const verdict = evaluateTrainingQuestionReview(question, reviews, gameId);
    if (!verdict.eligible || !reviewedPresentationMatches(question, served)) throw new TrainingQuestionReviewError(verdict.reason);
  };
  const snapshots = [first, second].map((question) => buildTrainingQuestionSnapshot({ canonicalQuestion: question, gameId: question.gameId, level: 1 }));
  const query = (rows) => {
    let writing = false;
    let singleOrdinal = null;
    const builder = {
      select() { return builder; }, eq(key, value) { if (key === 'hand_ordinal') singleOrdinal = value; return builder; }, gte() { return builder; },
      lte() { return builder; }, order() { return builder; }, in() { return builder; },
      upsert() { writing = true; return builder; },
      maybeSingle() { return { abortSignal: () => Promise.resolve({ data: rows.find((row) => row.hand_ordinal === singleOrdinal), error: null }) }; },
      abortSignal() { return Promise.resolve({ data: writing ? null : rows, error: null }); },
    };
    return builder;
  };
  const supabase = {
    rpc() { return query({ success: true, attemptId: 'fixture-attempt' }); },
    from(table) {
      if (table === 'training_question_snapshots') return query(snapshots);
      if (table === 'training_attempt_hands') return query(snapshots.map((snapshot, index) => ({ hand_ordinal: index + 1, snapshot_key: snapshot.snapshot_key, status: 'allocated' })));
      throw new Error('Unexpected table: ' + table);
    },
  };
  let signed = false;
  const service = createTrainingAttemptDeliveryService({
    assertQuestionReviewed: check, prepareQuestion() { signed = true; throw new Error('Repeated depth must not be signed'); },
  });
  await assert.rejects(service.prepareTrainingAttemptDelivery({
    supabase, userId: 'fixture-user', clientSessionId: 'fixture-session', gameId: second.gameId,
    level: 1, difficultyMode: 'exact', sessionKind: 'replay', requestedHands: 2,
    questions: [second], handOrdinalStart: 2,
  }), (error) => errorIsReview(error) && error.reason === 'reviewed_stack_depth_repeated');
  await assert.rejects(service.recoverTrainingAttemptHand({
    supabase, userId: 'fixture-user', clientSessionId: 'fixture-session', gameId: second.gameId,
    level: 1, difficultyMode: 'exact', sessionKind: 'replay', requestedHands: 2, handOrdinal: 2,
  }), (error) => errorIsReview(error) && error.reason === 'reviewed_stack_depth_repeated');
  assert.equal(signed, false);
});

test('public projection preserves the exact reviewed prompt even for historical drill flags', () => {
  const question = concept();
  question.scenario.isActionDrill = true;
  assert.equal(toPublicTrainingQuestion(question).question, question.question);
});


test('final delivery also preserves reviewed frequencies and EV evidence', () => {
  const question = concept();
  question.gtoFrequencies = { a: 100, b: 0, c: 0, d: 0 };
  const changed = clone(question);
  changed.gtoFrequencies = { a: 60, b: 40, c: 0, d: 0 };
  assert.equal(reviewedPresentationMatches(question, changed), false);
});

test('malformed recorded state fails closed with an auditable reason', () => {
  for (const mutate of [
    q => { q.solverPolicy.key.stackVector[0] = null; },
    q => { q.solverPolicy.key.publicActionHistory.actions = null; },
    q => { q.solverPolicy.key.publicActionHistory.actions[0] = null; },
    q => { q.solverPolicy.key.blinds.straddles = {}; },
  ]) {
    const question = hand(); mutate(question);
    assert.equal(reviewedHandAccounting(question).eligible, false);
  }
});

function currentCoolerCageQuestions() {
  const service = new SolverPolicyService();
  const approved = new Map(APPROVED_TRAINING_QUESTION_REVIEWS.reviews
    .filter((review) => review.gameId === 'psy-003' && review.status === 'approved')
    .map((review) => [review.questionId, review]));
  return getPsychologyQuestions('psy-003', 1, 30, []).map((raw) => {
    const question = alignQuestionToCanonicalPolicy(service.attachToQuestion(raw, 'get-question'));
    reconcileAnswerKey(question);
    const canonical = enforceTrainingQuestionContract(enforceSolverClaimHonesty(question));
    const row = buildTrainingCacheRow({
      question: canonical, questionId: canonical.id, gameId: 'psy-003',
      questionKind: 'SCENARIO', gameType: 'cash', level: 1,
    });
    const review = approved.get(canonical.id);
    // This is the recorded PostgreSQL-derived checksum from the actual normal-trigger
    // rehearsal. No test-generated editorial approval or replacement policy is used.
    if (review) row.policy_checksum = review.evidence.policyChecksum;
    return { row, review, question: cacheQuestionFromRow(row) };
  });
}

test('the rewritten Cooler Cage bank matches each actual individual review and persisted receipt fingerprint', () => {
  const reviewed = currentCoolerCageQuestions().filter(({ review }) => review);
  assert.equal(reviewed.length, 30);
  assert.equal(trainingGameHasReviewedQuestions('psy-003'), true);
  for (const { question, row, review } of reviewed) {
    assert.equal(question.solverPolicy.kind, 'curated');
    assert.equal(trainingQuestionHasFourChoices(question), true);
    assert.equal(question.heroCards, undefined);
    assert.equal(question.boardCards, undefined);
    assert.equal(question.scenario.heroStack, undefined);
    assert.equal(question.scenario.villainStack, undefined);
    assert.deepEqual(trainingQuestionReviewFingerprints(question), {
      questionFingerprint: review.questionFingerprint,
      solutionFingerprint: review.solutionFingerprint,
      sourceFingerprint: review.sourceFingerprint,
    }, question.id);
    assert.doesNotThrow(() => assertTrainingQuestionReviewed(question));
    const persisted = withPersistedCacheReceipt(question, row);
    assert.deepEqual(trainingQuestionReviewFingerprints(persisted), trainingQuestionReviewFingerprints(question));
    assert.doesNotThrow(() => assertTrainingQuestionReviewed(persisted));
  }
  assert.equal(validateReviewedRoundVariety(reviewed.map(({ question }) => question)).eligible, true);
});

test('the real runtime reviewer signs and verifies all thirty exact authored questions at every difficulty', () => {
  const questions = currentCoolerCageQuestions().filter(({ review }) => review).map(({ question }) => question);
  for (const [index, question] of questions.entries()) {
    const snapshot = buildTrainingQuestionSnapshot({ canonicalQuestion: question, gameId: question.gameId, level: 12 });
    for (const difficultyMode of ['simple', 'grouped', 'exact']) {
      const input = { ...signingInput(question), level: 12, sessionTargetHands: questions.length, difficultyMode, handOrdinal: index + 1, snapshotKey: snapshot.snapshot_key };
      const served = prepareTrainingQuestionForDelivery(input);
      const verified = verifyTrainingGradingReceipt(served._gradingContext.receipt, {
        userId: input.userId, canonicalQuestion: question, secret: input.secret,
      });
      assert.equal(verified.payload.questionId, question.id);
      assert.equal(verified.payload.handOrdinal, index + 1);
      assert.equal(reviewedPresentationMatches(question, verified.servedQuestion), true);
      const publicQuestion = toPublicTrainingQuestion(served);
      assert.equal(publicQuestion.options.length, 4);
      assert.equal(publicQuestion.correctAnswer, undefined);
      assert.equal(publicQuestion.solverPolicy, undefined);
    }
  }
});

test('actual authored approvals refuse altered explanations, choices, answer keys, source seals and saved checksums', () => {
  const [{ question }] = currentCoolerCageQuestions().filter(({ review }) => review);
  for (const mutate of [
    q => { q.explanation += ' Unreviewed strategy claim.'; },
    q => { q.options[0].text += ' Changed'; },
    q => { q.correctAnswer = q.options.find((option) => option.id !== q.correctAnswer).id; },
    q => { q.source = 'UNREVIEWED_SOURCE'; },
    q => { q.policyChecksum = 'f'.repeat(64); },
    q => { q.solverPolicy.actions[0].frequency += 0.01; },
  ]) {
    const changed = clone(question);
    mutate(changed);
    assert.throws(() => assertTrainingQuestionReviewed(changed), errorIsReview);
    assert.throws(() => prepareTrainingQuestionForDelivery(signingInput(changed)), errorIsReview);
  }
  for (const { question: legacy } of currentCoolerCageQuestions()) {
    legacy.id += '_unreviewed';
    assert.throws(() => assertTrainingQuestionReviewed(legacy), errorIsReview);
  }
});

test('review CLI handles prompt strings and validates the submitted evidence independently', () => {
  const { question, review } = currentCoolerCageQuestions().find(entry => entry.review);
  const dir = fs.mkdtempSync(path.join(tmpdir(), 'review-canonical-'));
  try {
    const file = path.join(dir, 'question.json');
    for (const input of [question, { question }]) {
      fs.writeFileSync(file, JSON.stringify(input));
      const { output } = runReviewCommand(['candidate', file]);
      assert.equal(output.review.questionFingerprint, review.questionFingerprint);
      assert.equal(output.review.status, 'pending');
      assert.equal(validateReviewPackage(output).eligible, false);
    }
    assert.equal(validateReviewPackage({ question, review }).eligible, true);
    assert.equal(validateReviewPackage({ question, review: { ...review, reviewer: {} } }).eligible, false);
    assert.equal(validateReviewPackage({ question, review: { ...review, gameId: 'psy-001' } }).eligible, false);
  } finally {
    fs.unlinkSync(path.join(dir, 'question.json'));
    fs.rmdirSync(dir);
  }
});

test('authored cache pools reviewed concepts without moving rows or widening hand queries', () => {
  const calls = [];
  const query = {
    eq(...args) { calls.push(['eq', ...args]); return this; },
    gte(...args) { calls.push(['gte', ...args]); return this; },
    order(...args) { calls.push(['order', ...args]); return this; },
  };
  reviewedCacheScope(query, 'SCENARIO', 12);
  reviewedCacheScope(query, 'CHART', 2);
  reviewedCacheScope(query, 'PIO', 4, true);
  assert.deepEqual(calls, [
    ['eq', 'question_kind', 'SCENARIO'], ['eq', 'source_classification', 'CURATED'],
    ['eq', 'level', 2], ['gte', 'level', 4], ['order', 'level', { ascending: false }],
  ]);
  const rows = currentCoolerCageQuestions().map(({row}, index) => ({...row, level: index < 22 ? 1 : 2}));
  for (const level of [1, 2, 12]) {
    const ordered = preferReviewedLevel([...rows], 'SCENARIO', level);
    assert.equal(new Set(ordered.map(row => row.question_id)).size, 30);
    if (level < 3) assert.equal(ordered[0].level, level);
    for (const row of ordered) {
      assert.equal(reviewedCacheLevel('SCENARIO', row, level), row.level);
      assert.equal(reviewedCacheLevel('PIO', row, level), level);
      const concept = cacheQuestionFromRow(row);
      assertTrainingQuestionReviewed({ ...concept, level });
    }
  }
});

test('every advertised reviewed count matches the server and active banks cannot silently disappear', async () => {
  const {
    reviewedQuestionCount,
    trainingTruthClassificationForGame,
    GTO_TRUTH_CLASSIFICATIONS,
  } = await import('../src/lib/training/trainingReviewCoverage.mjs');
  const { TRAINING_LIBRARY } = await import('../src/data/TRAINING_LIBRARY.js');
  const ids = new Set(TRAINING_LIBRARY.map(game => game.id));
  assert.equal(ids.size, TRAINING_LIBRARY.length);
  assert.equal(ids.size, 107);
  const byTruth = new Map();
  for (const gameId of ids) {
    assert.ok(ids.has(gameId));
    assert.ok(reviewedQuestionCount(gameId) >= 30, gameId);
    const truth = trainingTruthClassificationForGame(gameId);
    assert.ok(truth && truth.code !== 'UNVERIFIED', `Reviewed game ${gameId} must have a verified truth classification`);
    assert.doesNotMatch(truth.label, /[\u2014\u2013]/);
    assert.doesNotMatch(truth.summary, /[\u2014\u2013]/);
    byTruth.set(truth.code, (byTruth.get(truth.code) || 0) + 1);
  }
  assert.equal(byTruth.get('SOLVER_VERIFIED'), 4);
  assert.equal(byTruth.get('SOLVER_COMPARISON'), 1);
  assert.equal(byTruth.get('EDUCATIONAL_CONCEPT'), 20);
  assert.equal(byTruth.get('MATHEMATICALLY_EXACT'), 82);
  assert.equal(trainingTruthClassificationForGame('constructor'), GTO_TRUTH_CLASSIFICATIONS.UNVERIFIED);
  assert.equal(trainingTruthClassificationForGame('unknown-game-id'), GTO_TRUTH_CLASSIFICATIONS.UNVERIFIED);
  for (const gameId of ids) {
    const candidates = reviewedTrainingQuestionCandidateIds(APPROVED_TRAINING_QUESTION_REVIEWS, gameId);
    assert.equal(reviewedQuestionCount(gameId), candidates.length, gameId);
  }
  assert.equal(reviewedQuestionCount('constructor'), 0);
});

for (const gameId of Array.from({ length: 20 }, (_, i) => 'psy-' + String(i+1).padStart(3, '0')).filter(id => id !== 'psy-003')) test(gameId + ' source, recorded checksums and all reviewed choices agree', () => {
  const service = new SolverPolicyService();
  const reviews = new Map(APPROVED_TRAINING_QUESTION_REVIEWS.reviews
    .filter(entry => entry.gameId === gameId && entry.status === 'approved')
    .map(entry => [entry.questionId, entry]));
  const questions = getPsychologyQuestions(gameId, 1, 30, []).map(raw => {
    const candidate = alignQuestionToCanonicalPolicy(service.attachToQuestion(raw, 'get-question'));
    // The original importer reconciled these six banks before sealing them.
    // The newer mental-skills importer seals the already aligned key directly.
    if (['psy-001','psy-011','psy-014','psy-015','psy-019','psy-020'].includes(gameId)) reconcileAnswerKey(candidate);
    const canonical = enforceTrainingQuestionContract(enforceSolverClaimHonesty(candidate));
    const row = buildTrainingCacheRow({
      question: canonical, questionId: canonical.id, gameId, questionKind: 'SCENARIO', gameType: 'cash', level: 1,
    });
    const review = reviews.get(canonical.id);
    assert.ok(review, canonical.id);
    row.policy_checksum = review.evidence.policyChecksum;
    const question = cacheQuestionFromRow(row);
    assertTrainingQuestionReviewed(question);
    reconcileAnswerKey(question);
    assert.equal(validateReviewPackage({ question, review }).eligible, true, question.id);
    return question;
  });
  assert.equal(new Set(questions.map(q => q.id)).size, 30);
  assert.equal(validateReviewedRoundVariety(questions).eligible, true);
});


test('static review index preserves exact review decisions, revocations and candidate order', () => {
  const question = concept();
  const approved = approval(question);
  const otherGame = { ...approved, gameId: 'other-game' };
  const changed = { ...approved, solutionFingerprint: 'b'.repeat(64) };
  const cases = [
    [approved],
    [approved, otherGame],
    [approved, { ...otherGame, status: 'revoked' }],
    [approved, { ...approved }],
    [changed],
    [approved, { ...approved, questionFingerprint: 'c'.repeat(64), status: 'revoked' }],
    [{ ...approved, questionId: 'different-question' }, approved],
    [null, { ...approved, questionFingerprint: 'not-a-checksum' }, approved],
    [{ ...approved, questionFingerprint: Object(approved.questionFingerprint) }],
  ];
  for (const records of cases) {
    const mutable = ledger(...structuredClone(records));
    const expected = evaluateTrainingQuestionReview(question, mutable);
    const games = [question.gameId, 'other-game', 'absent'];
    const before = games.map(game => reviewedTrainingQuestionCandidateIds(mutable, game));
    const immutable = Object.freeze({ ...mutable, reviews: Object.freeze(mutable.reviews) });
    indexStaticTrainingReviewLedger(immutable);
    assert.deepEqual(evaluateTrainingQuestionReview(question, immutable), expected);
    assert.deepEqual(games.map(game => reviewedTrainingQuestionCandidateIds(immutable, game)), before);
    const detached = reviewedTrainingQuestionCandidateIds(immutable, question.gameId);
    detached.push('fabricated');
    assert.deepEqual(reviewedTrainingQuestionCandidateIds(immutable, question.gameId), before[0]);
    assert.ok(immutable.reviews.filter(Boolean).every(Object.isFrozen));
    assert.ok(Object.isFrozen(immutable.reviews.find(record => record?.evidence).evidence.checks));
  }
});

test('unregistered mutable editorial ledgers immediately observe changes and revocations', () => {
  const question = concept();
  const approved = approval(question);
  const mutable = ledger(approved);
  assert.equal(evaluateTrainingQuestionReview(question, mutable).eligible, true);
  assert.throws(() => indexStaticTrainingReviewLedger(mutable), /immutable static/);
  assert.deepEqual(reviewedTrainingQuestionCandidateIds(mutable, question.gameId), [question.id]);
  mutable.reviews.push({ ...approved, status: 'revoked', gameId: 'other-game' });
  assert.equal(evaluateTrainingQuestionReview(question, mutable).reason, 'question_review_revoked');
  assert.deepEqual(reviewedTrainingQuestionCandidateIds(mutable, question.gameId), []);
});

test('static index matches the live 107-game ledger and a 47500-record synthetic scale fixture', () => {
  const actual = APPROVED_TRAINING_QUESTION_REVIEWS;
  const actualGames = [...new Set(actual.reviews.map(entry => entry.gameId))];
  const liveCopy = ledger(...actual.reviews);
  for (const game of actualGames) {
    assert.deepEqual(reviewedTrainingQuestionCandidateIds(actual, game), reviewedTrainingQuestionCandidateIds(liveCopy, game));
  }
  assert.ok(actualGames.length >= 107);
  const synthetic = ledger(...Array.from({ length: 47_500 }, (_, i) => ({
    questionId: 'synthetic-' + i, questionFingerprint: i.toString(16).padStart(64, '0'),
    status: 'approved', gameId: 'scale-' + (i % 107),
  })));
  const victim = synthetic.reviews[0];
  synthetic.reviews.push({ ...victim, status: 'revoked', gameId: 'other-game' });
  synthetic.reviews.push({ ...synthetic.reviews[1] });
  const immutable = Object.freeze({ ...synthetic, reviews: Object.freeze(synthetic.reviews) });
  indexStaticTrainingReviewLedger(immutable);
  for (const game of ['scale-0', 'scale-1', 'scale-106', 'missing']) {
    assert.deepEqual(reviewedTrainingQuestionCandidateIds(immutable, game), reviewedTrainingQuestionCandidateIds(synthetic, game));
  }
  assert.equal(reviewedTrainingQuestionCandidateIds(immutable, 'scale-0').includes(victim.questionId), false);
  assert.equal(reviewedTrainingQuestionCandidateIds(immutable, 'scale-1').includes('synthetic-1'), false);
});
