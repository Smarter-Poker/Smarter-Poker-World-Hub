import * as psychologyPortuguese from '../src/lib/training/psychologyPortuguese.server.mjs';
import * as editorialProtocolFixture from '../tests/helpers/trainingEditorialProtocolFixture.mjs';
import * as actualQuestionReviewGate from '../src/lib/training/questionReviewGate.mjs';
import { revealedTrainingContinuation } from '../src/lib/training/decisionCoaching.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { SourceTextModule, SyntheticModule } from 'node:vm';

const ROOT = process.cwd();
const SAVE_PROGRESS = readFileSync(join(ROOT, 'pages/api/training/save-progress.js'), 'utf8');
const SAVE_SESSION = readFileSync(join(ROOT, 'pages/api/training/save-session.js'), 'utf8');
const USER_ID = '11111111-1111-4111-8111-111111111111';
const ATTEMPT_ID = '22222222-2222-4222-8222-222222222222';

function createResponse() {
  return {
    headers: {},
    headersSent: false,
    statusCode: 200,
    body: null,
    setHeader(name, value) {
      this.headers[name] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      this.headersSent = true;
      return this;
    },
  };
}

async function loadSaveProgress({
  user = { id: USER_ID },
  rpcResult,
  persistenceError = null,
} = {}) {
  const calls = [];
  const client = {
    rpc(name, args) {
      calls.push({ name, args });
      const result = rpcResult || {
          data: {
            success: true,
            newCompletion: true,
            answered: 20,
            correct: 18,
            accuracy: 90,
            passed: true,
            attemptId: ATTEMPT_ID,
            practiceOnly: false,
            diamondsEarned: 0,
            rewardReference: `training_attempt:${ATTEMPT_ID}`,
          },
          error: null,
      };
      return {
        async abortSignal() {
          return result;
        },
      };
    },
  };
  const dependencies = {
    '../../../src/lib/serverAuth': {
      getServerUserWithFallback: async () => user
        ? { user, error: null }
        : { user: null, error: new Error('unauthorized') },
    },
    '../../../src/lib/supabaseServerClient': { createClient: () => client },
    '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: { write: {} } },
    '../../../src/utils/trainingApiUtils': { withTiming: () => {} },
    '../../../src/lib/apiErrorHandler': { reportApiError: () => {} },
    '../../../src/lib/training/trainingPersistence.mjs': {
      isTrainingPersistenceUnavailable: (error) => error?.trainingCode === 'TRAINING_PERSISTENCE_UNAVAILABLE',
      runTrainingPersistenceQuery: async (queryFactory) => {
        if (persistenceError) throw persistenceError;
        return queryFactory().abortSignal(new AbortController().signal);
      },
      trainingPersistenceUnavailableBody: () => ({
        success: false,
        error: 'Training data is temporarily unavailable. Please retry this hand.',
        code: 'TRAINING_PERSISTENCE_UNAVAILABLE',
        retryable: true,
      }),
    },
  };
  const module = new SourceTextModule(SAVE_PROGRESS, { identifier: 'save-progress.js' });
  await module.link(async (specifier) => {
    const exports = dependencies[specifier];
    assert.ok(exports, `unexpected save-progress dependency: ${specifier}`);
    const synthetic = new SyntheticModule(Object.keys(exports), function setExports() {
      for (const [name, value] of Object.entries(exports)) this.setExport(name, value);
    });
    return synthetic;
  });
  await module.evaluate();
  return { handler: module.namespace.default, calls };
}

async function loadSaveSession({ user = { id: USER_ID }, rpcResult, persistenceError = null } = {}) {
  const calls = [];
  const result = rpcResult || {
    data: {
      success: true,
      newSession: true,
      attemptId: ATTEMPT_ID,
      practiceOnly: false,
      session: {
        id: '33333333-3333-4333-8333-333333333333',
        attempt_id: ATTEMPT_ID,
        game_id: 'cash-001',
        hands_played: 20,
        correct_count: 18,
        accuracy: 90,
      },
      diamondsEarned: 0,
    },
    error: null,
  };
  const client = {
    rpc(name, args) {
      calls.push({ name, args });
      return {
        async abortSignal() {
          return result;
        },
      };
    },
  };
  const dependencies = {
    '../../../src/lib/serverAuth': {
      getServerUserWithFallback: async () => user
        ? { user, error: null }
        : { user: null, error: new Error('unauthorized') },
    },
    '../../../src/lib/supabaseServerClient': { createClient: () => client },
    '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: { write: {} } },
    '../../../src/utils/trainingApiUtils': { withTiming: () => {} },
    '../../../src/lib/apiErrorHandler': { reportApiError: () => {} },
    '../../../src/lib/training/trainingPersistence.mjs': {
      isTrainingPersistenceUnavailable: (error) => error?.trainingCode === 'TRAINING_PERSISTENCE_UNAVAILABLE',
      runTrainingPersistenceQuery: async (queryFactory) => {
        if (persistenceError) throw persistenceError;
        return queryFactory().abortSignal(new AbortController().signal);
      },
      trainingPersistenceUnavailableBody: () => ({
        success: false,
        error: 'Training data is temporarily unavailable. Please retry this hand.',
        code: 'TRAINING_PERSISTENCE_UNAVAILABLE',
        retryable: true,
      }),
    },
  };
  const module = new SourceTextModule(SAVE_SESSION, { identifier: 'save-session.js' });
  await module.link(async (specifier) => {
    const exports = dependencies[specifier];
    assert.ok(exports, `unexpected save-session dependency: ${specifier}`);
    const synthetic = new SyntheticModule(Object.keys(exports), function setExports() {
      for (const [name, value] of Object.entries(exports)) this.setExport(name, value);
    });
    return synthetic;
  });
  await module.evaluate();
  return { handler: module.namespace.default, calls };
}

function request(body = { attemptId: ATTEMPT_ID }) {
  return {
    method: 'POST',
    headers: { authorization: 'Bearer test-token' },
    body,
  };
}

test('save-progress has one opaque input and no client-authored completion or reward path', () => {
  assert.match(SAVE_PROGRESS, /ALLOWED_BODY_KEYS = new Set\(\['attemptId'\]\)/);
  assert.match(SAVE_PROGRESS, /fn_complete_training_attempt_v2/);
  assert.doesNotMatch(SAVE_PROGRESS, /safeAward/);
  assert.doesNotMatch(SAVE_PROGRESS, /getMasteryGate|req\.body\.(?:questionsAnswered|questionsCorrect|diamondsEarned|timeSpentSeconds)/);
  assert.doesNotMatch(SAVE_PROGRESS, /from\(['"]training_(?:progress|level_history|leaderboard)/);
  assert.match(SAVE_PROGRESS, /Cache-Control', 'private, no-store'/);
});

test('save-progress rejects anonymous, malformed, and client-authored statistic requests before RPC', async () => {
  const anonymous = await loadSaveProgress({ user: null });
  const anonymousResponse = createResponse();
  await anonymous.handler(request(), anonymousResponse);
  assert.equal(anonymousResponse.statusCode, 401);
  assert.equal(anonymous.calls.length, 0);

  const authenticated = await loadSaveProgress();
  for (const body of [
    null,
    { attemptId: 'not-a-uuid' },
    { attemptId: ATTEMPT_ID, accuracy: 100 },
    { attemptId: ATTEMPT_ID, diamondsEarned: 100 },
    { attemptId: ATTEMPT_ID, passed: true },
  ]) {
    const response = createResponse();
    await authenticated.handler(request(body), response);
    assert.equal(response.statusCode, 400);
  }
  assert.equal(authenticated.calls.length, 0);
});

test('save-progress completes exactly the authenticated user attempt and returns the authoritative result', async () => {
  const { handler, calls } = await loadSaveProgress();
  const response = createResponse();
  await handler(request(), response);

  assert.equal(response.statusCode, 200);
  assert.deepEqual(calls, [{
    name: 'fn_complete_training_attempt_v2',
    args: { p_user_id: USER_ID, p_attempt_id: ATTEMPT_ID },
  }]);
  assert.equal(response.body.success, true);
  assert.equal(response.body.attemptId, ATTEMPT_ID);
  assert.equal(response.body.answered, 20);
  assert.equal(response.body.correct, 18);
  assert.equal(response.body.passed, true);
  assert.equal(response.body.diamondsAwarded, 0);
  assert.equal(response.headers['Cache-Control'], 'private, no-store');
  assert.equal(response.headers.Vary, 'Authorization');
});

test('save-progress exposes only the reward already settled by the completion transaction', async () => {
  const rpcResult = {
    data: {
      success: true,
      newCompletion: true,
      attemptId: ATTEMPT_ID,
      practiceOnly: false,
      answered: 20,
      correct: 20,
      accuracy: 100,
      passed: true,
      diamondsEarned: 17,
      rewardReference: `training_attempt:${ATTEMPT_ID}`,
      history: { game_id: 'cash-001', level: 1 },
    },
    error: null,
  };
  const { handler, calls } = await loadSaveProgress({ rpcResult });
  const response = createResponse();
  await handler(request(), response);

  assert.equal(response.statusCode, 200);
  assert.equal(calls.length, 1, 'the API must not perform a second reward RPC');
  assert.equal(response.body.diamondsEarned, 17);
  assert.equal(response.body.diamondsAwarded, 17);
});

test('save-progress accepts a legitimate post-multiplier Level 12 reward and rejects out-of-contract awards', async () => {
  const levelTwelveReward = {
    data: {
      success: true,
      newCompletion: true,
      attemptId: ATTEMPT_ID,
      practiceOnly: false,
      answered: 30,
      correct: 30,
      accuracy: 100,
      passed: true,
      diamondsEarned: 68,
      rewardReference: `training_attempt:${ATTEMPT_ID}`,
    },
    error: null,
  };
  const accepted = await loadSaveProgress({ rpcResult: levelTwelveReward });
  const acceptedResponse = createResponse();
  await accepted.handler(request(), acceptedResponse);
  assert.equal(acceptedResponse.statusCode, 200);
  assert.equal(acceptedResponse.body.diamondsAwarded, 68);

  const impossible = await loadSaveProgress({
    rpcResult: {
      ...levelTwelveReward,
      data: { ...levelTwelveReward.data, diamondsEarned: 341 },
    },
  });
  const impossibleResponse = createResponse();
  await impossible.handler(request(), impossibleResponse);
  assert.equal(impossibleResponse.statusCode, 502);
  assert.equal(impossibleResponse.body.code, 'TRAINING_COMPLETION_INVALID_RESPONSE');
});

test('save-progress fails closed on incomplete, database, and malformed RPC results', async () => {
  const incomplete = await loadSaveProgress({
    rpcResult: {
      data: { success: false, status: 409, code: 'TRAINING_ATTEMPT_INCOMPLETE', answered: 7, expectedHands: 20 },
      error: null,
    },
  });
  const incompleteResponse = createResponse();
  await incomplete.handler(request(), incompleteResponse);
  assert.equal(incompleteResponse.statusCode, 409);
  assert.equal(incompleteResponse.body.success, false);
  assert.equal(incompleteResponse.body.answered, 7);

  const rewardNotSettled = await loadSaveProgress({
    rpcResult: {
      data: {
        success: false,
        status: 503,
        code: 'TRAINING_REWARD_NOT_SETTLED',
        error: 'The Training reward could not be settled. Retry this completion.',
        attemptId: ATTEMPT_ID,
      },
      error: null,
    },
  });
  const rewardNotSettledResponse = createResponse();
  await rewardNotSettled.handler(request(), rewardNotSettledResponse);
  assert.equal(rewardNotSettledResponse.statusCode, 503);
  assert.equal(rewardNotSettledResponse.body.code, 'TRAINING_REWARD_NOT_SETTLED');
  assert.equal(rewardNotSettledResponse.body.retryable, true);

  const unavailable = await loadSaveProgress({
    persistenceError: Object.assign(new Error('database unavailable'), {
      trainingCode: 'TRAINING_PERSISTENCE_UNAVAILABLE',
    }),
  });
  const unavailableResponse = createResponse();
  await unavailable.handler(request(), unavailableResponse);
  assert.equal(unavailableResponse.statusCode, 503);
  assert.equal(unavailableResponse.body.success, false);
  assert.equal(unavailableResponse.body.code, 'TRAINING_PERSISTENCE_UNAVAILABLE');
  assert.equal(unavailableResponse.body.retryable, true);

  const malformed = await loadSaveProgress({ rpcResult: { data: null, error: null } });
  const malformedResponse = createResponse();
  await malformed.handler(request(), malformedResponse);
  assert.equal(malformedResponse.statusCode, 502);
  assert.equal(malformedResponse.body.success, false);

  const mismatched = await loadSaveProgress({
    rpcResult: {
      data: {
        success: true,
        attemptId: '44444444-4444-4444-8444-444444444444',
        practiceOnly: false,
        diamondsEarned: 50,
        rewardReference: `training_attempt:${ATTEMPT_ID}`,
      },
      error: null,
    },
  });
  const mismatchedResponse = createResponse();
  await mismatched.handler(request(), mismatchedResponse);
  assert.equal(mismatchedResponse.statusCode, 502);
  assert.equal(mismatchedResponse.body.success, false);
});

test('save-session accepts only an attempt id and delegates all analytics to the atomic database projection', () => {
  assert.match(SAVE_SESSION, /ALLOWED_BODY_KEYS = new Set\(\['attemptId'\]\)/);
  assert.match(SAVE_SESSION, /fn_save_training_session_v2/);
  assert.doesNotMatch(SAVE_SESSION, /safeAward|compactHandHistoryEntry/);
  assert.doesNotMatch(SAVE_SESSION, /\.from\(['"]training_sessions['"]\)/);
  assert.match(SAVE_SESSION, /Cache-Control', 'private, no-store'/);
  assert.deepEqual(
    [...new Set([...SAVE_SESSION.matchAll(/\bbody\.([A-Za-z_][A-Za-z0-9_]*)/g)].map((match) => match[1]))],
    ['attemptId'],
  );
});

test('save-session rejects anonymous, malformed, and client-authored analytics before RPC', async () => {
  const anonymous = await loadSaveSession({ user: null });
  const anonymousResponse = createResponse();
  await anonymous.handler(request(), anonymousResponse);
  assert.equal(anonymousResponse.statusCode, 401);
  assert.equal(anonymous.calls.length, 0);

  const authenticated = await loadSaveSession();
  for (const body of [
    null,
    { attemptId: 'not-a-uuid' },
    { attemptId: ATTEMPT_ID, handsPlayed: 20 },
    { attemptId: ATTEMPT_ID, accuracy: 100 },
    { attemptId: ATTEMPT_ID, speedBonusDiamonds: 50 },
    { attemptId: ATTEMPT_ID, handHistory: [] },
  ]) {
    const response = createResponse();
    await authenticated.handler(request(body), response);
    assert.equal(response.statusCode, 400);
  }
  assert.equal(authenticated.calls.length, 0);
});

test('save-session materializes the authenticated completed attempt and preserves idempotency state', async () => {
  const { handler, calls } = await loadSaveSession();
  const response = createResponse();
  await handler(request(), response);

  assert.equal(response.statusCode, 200);
  assert.deepEqual(calls, [{
    name: 'fn_save_training_session_v2',
    args: { p_user_id: USER_ID, p_attempt_id: ATTEMPT_ID },
  }]);
  assert.equal(response.body.success, true);
  assert.equal(response.body.newSession, true);
  assert.equal(response.body.attemptId, ATTEMPT_ID);
  assert.equal(response.body.session.hands_played, 20);
  assert.equal(response.body.session.correct_count, 18);
  assert.equal(response.body.diamondsEarned, 0);
  assert.equal(response.headers['Cache-Control'], 'private, no-store');
  assert.equal(response.headers.Vary, 'Authorization');

  const replay = await loadSaveSession({
    rpcResult: {
      data: {
        ...response.body,
        newSession: false,
      },
      error: null,
    },
  });
  const replayResponse = createResponse();
  await replay.handler(request(), replayResponse);
  assert.equal(replayResponse.statusCode, 200);
  assert.equal(replayResponse.body.newSession, false);
});

test('save-session fails closed for incomplete, foreign, unavailable, and malformed projections', async () => {
  for (const [rpcResult, expectedStatus] of [
    [{ data: { success: false, status: 409, code: 'TRAINING_ATTEMPT_NOT_COMPLETED' }, error: null }, 409],
    [{ data: { success: false, status: 404, code: 'TRAINING_ATTEMPT_NOT_FOUND' }, error: null }, 404],
    [{ data: null, error: null }, 502],
    [{
      data: {
        success: true,
        attemptId: '44444444-4444-4444-8444-444444444444',
        session: { attempt_id: '44444444-4444-4444-8444-444444444444' },
        diamondsEarned: 0,
      },
      error: null,
    }, 502],
    [{
      data: {
        success: true,
        attemptId: ATTEMPT_ID,
        session: { attempt_id: ATTEMPT_ID },
        diamondsEarned: 1,
      },
      error: null,
    }, 502],
  ]) {
    const loaded = await loadSaveSession({ rpcResult });
    const response = createResponse();
    await loaded.handler(request(), response);
    assert.equal(response.statusCode, expectedStatus);
    assert.equal(response.body.success, false);
  }

  const unavailable = await loadSaveSession({
    persistenceError: Object.assign(new Error('database unavailable'), {
      trainingCode: 'TRAINING_PERSISTENCE_UNAVAILABLE',
    }),
  });
  const unavailableResponse = createResponse();
  await unavailable.handler(request(), unavailableResponse);
  assert.equal(unavailableResponse.statusCode, 503);
  assert.equal(unavailableResponse.body.code, 'TRAINING_PERSISTENCE_UNAVAILABLE');
  assert.equal(unavailableResponse.body.retryable, true);
});

const RESUME_ATTEMPT = readFileSync(join(ROOT, 'pages/api/training/resume-attempt.js'), 'utf8');
const RESUME_INPUT = { attemptId: ATTEMPT_ID, gameId: 'mtt-013', sessionId: 'training-resume-test' };

function savedAttempt(answered = 19, overrides = {}) {
  return {
    id: ATTEMPT_ID,
    client_nonce: RESUME_INPUT.sessionId,
    game_id: RESUME_INPUT.gameId,
    level: 1,
    session_kind: 'campaign',
    difficulty: 'exact',
    expected_hands: 20,
    practice_only: false,
    status: 'open',
    expires_at: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
    continuations: [],
    hands: Array.from({ length: 20 }, (_, index) => ({
      hand_ordinal: index + 1,
      status: index < answered ? 'scored' : 'allocated',
      snapshot: {
        snapshot_key: `snapshot-${index + 1}`,
        question_data: { id: `question-${index + 1}`, correctAnswer: 'call', scenario: { street: 'preflop' } },
      },
    })),
    answers: Array.from({ length: answered }, (_, index) => ({
      hand_ordinal: index + 1,
      decision_ordinal: 1,
      question_id: `question-${index + 1}`,
      snapshot_key: `snapshot-${index + 1}`,
      submission_id: `${ATTEMPT_ID}:${index + 1}:1`,
      answer_id: 'fold',
      is_correct: false,
      classification: 'Mistake',
      street: 'preflop',
      solver_verified: true,
      ev_loss_measured: true,
      ev_loss: 1,
    })),
    ...overrides,
  };
}

async function callResume({
  attempt = savedAttempt(),
  body = { ...RESUME_INPUT, userId: 'supplied-user-must-not-select-the-attempt' },
  user = { id: USER_ID },
  auditError,
  snapshotValid = true,
  reviewGate = null,
} = {}) {
  const filters = [];
  const signatures = [];
  const audits = [];
  const query = {
    select() { return this; },
    eq(key, value) { filters.push([key, value]); return this; },
    order() { return this; },
    limit() { return this; },
    maybeSingle() { return this; },
    abortSignal() { return { data: attempt }; },
  };
  const dependencies = {
    '../../../src/lib/serverAuth': { getServerUserWithFallback: async () => ({ user }) },
    '../../../src/lib/supabaseServerClient': { createClient: () => ({ from: () => query }) },
    '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: { write: {} } },
    '../../../src/utils/trainingApiUtils': { withTiming: () => {} },
    // Editorial gating is exercised by training-question-review.test.mjs;
    // this fixture isolates the existing source/persistence protocol.
    '../../../src/lib/training/questionReviewGate.mjs': reviewGate || editorialProtocolFixture,
    '../../../src/lib/training/gradingReceipt.mjs': {
      prepareTrainingQuestionForDelivery(input) {
        signatures.push(input);
        return {
          id: input.canonicalQuestion.id,
          scenario: { street: 'preflop', solverArtifactId: 'internal-lookup' },
          _gradingContext: { handOrdinal: input.handOrdinal, receipt: 'signed-receipt' },
        };
      },
    },
    '../../../src/lib/training/psychologyPortuguese.server.mjs': psychologyPortuguese,
    '../../../src/lib/training/decisionCoaching.mjs': { revealedTrainingContinuation },
    '../../../src/lib/training/difficultyQuestionContract.mjs': { applyDifficultyToQuestion: q => q },
    '../../../src/lib/training/questionContract.mjs': { isTrainingQuestionValid: () => true },
    '../../../src/lib/training/sessionAttemptContract.mjs': { trainingMasteryMinimum: (level) => level === 12 ? 30 : 20 },
    '../../../src/lib/training/trainingAttemptDelivery.mjs': {
      recordTrainingQuestionsServedForAttempt: async (_client, input) => {
        audits.push(input);
        if (auditError) throw auditError;
      },
      trainingAttemptDecisionServeKey: (id, hand, decision) => `${id}:${hand}:${decision}`,
      trainingQuestionCampaignEligibility: () => ({ eligible: true }),
      trainingQuestionSnapshotMatchesIdentity: () => snapshotValid,
    },
    '../../../src/lib/training/trainingPersistence.mjs': {
      runTrainingPersistenceQuery: async (factory) => factory().abortSignal(new AbortController().signal),
    },
  };
  const module = new SourceTextModule(RESUME_ATTEMPT, { identifier: 'resume-attempt.js' });
  await module.link(async (specifier) => {
    const exports = dependencies[specifier];
    assert.ok(exports, `unexpected resume-attempt dependency: ${specifier}`);
    return new SyntheticModule(Object.keys(exports), function setExports() {
      for (const [name, value] of Object.entries(exports)) this.setExport(name, value);
    });
  });
  await module.evaluate();
  const response = createResponse();
  await module.namespace.default({ method: 'POST', body, headers: { authorization: 'Bearer fixture' } }, response);
  return { response, filters, signatures, audits };
}

test('resume signs only unanswered immutable ordinals and binds them to the authenticated attempt', async () => {
  const attempt = savedAttempt(19);
  attempt.answers.reverse();
  attempt.hands.reverse();
  const { response, filters, signatures, audits } = await callResume({ attempt });
  assert.equal(response.statusCode, 200);
  assert.equal(response.headers['Cache-Control'], 'private, no-store');
  assert.equal(response.body.state, 'open');
  assert.equal(response.body.answeredHands, 19);
  assert.equal(response.body.nextHandOrdinal, 20);
  assert.equal(response.body.answers[18].handOrdinal, 19);
  assert.equal(response.body.answers[18].isCorrect, false);
  assert.equal(response.body.questions[0].correctAnswer, undefined);
  assert.equal(response.body.questions[0].scenario.solverArtifactId, undefined);
  assert.equal(response.body.questions[0]._gradingContext.receipt, 'signed-receipt');
  assert.deepEqual(filters, [
    ['id', ATTEMPT_ID], ['user_id', USER_ID], ['game_id', RESUME_INPUT.gameId],
    ['client_nonce', RESUME_INPUT.sessionId], ['answers.user_id', USER_ID], ['results.user_id', USER_ID],
  ]);
  assert.equal(signatures.length, 1);
  assert.equal(signatures[0].snapshotKey, 'snapshot-20');
  assert.equal(signatures[0].handOrdinal, 20);
  assert.equal(signatures[0].receiptId, `${ATTEMPT_ID}:20:1`);
  assert.equal(audits.length, 1);
  assert.equal(audits[0].delivery.questions[0]._gradingContext.handOrdinal, 20);
});

test('resume distinguishes an all-scored attempt from an existing completion without minting a receipt', async () => {
  const ready = await callResume({ attempt: savedAttempt(20) });
  assert.equal(ready.response.body.state, 'ready-to-complete');
  assert.equal(ready.response.body.nextHandOrdinal, null);
  assert.equal(ready.signatures.length, 0);
  const completedAttempt = savedAttempt(20, {
    status: 'completed',
    answered_hands: 20,
    correct_hands: 18,
    accuracy_percentage: 90,
    passed: true,
    best_streak: 9,
    reward_diamonds: 0,
    expires_at: '2020-01-01T00:00:00Z',
    results: [{ id: 'owned-results' }],
  });
  const completed = await callResume({ attempt: completedAttempt });
  assert.equal(completed.response.body.state, 'complete');
  assert.equal(completed.response.body.completion.accuracy, 90);
  assert.equal(completed.response.body.completion.diamondsEarned, 0);
  assert.equal(completed.response.body.completion.rewardVerdict, undefined);
  assert.equal(completed.response.body.completion.hasResults, true);
  assert.equal(completed.audits.length, 0);
  const awaitingResults = await callResume({ attempt: { ...completedAttempt, results: [] } });
  assert.equal(awaitingResults.response.body.state, 'complete');
  assert.equal(awaitingResults.response.body.completion.hasResults, false);
});

test('resume fails closed on a missing identity, expired attempt, invalid snapshot, or incomplete chronology', async () => {
  const rows = [
    { options: { user: null }, state: 'unauthenticated', status: 401 },
    { options: { attempt: null }, state: 'not-found', status: 404 },
    { options: { attempt: savedAttempt(19, { expires_at: '2020-01-01T00:00:00Z' }) }, state: 'expired', status: 409 },
    { options: { attempt: savedAttempt(19, { continuations: [{ hand_ordinal: 19 }] }) }, state: 'unsupported', status: 409 },
    { options: { attempt: savedAttempt(0, { hands: [] }) }, state: 'unsupported', status: 409 },
    { options: { snapshotValid: false }, state: 'unsupported', status: 409 },
  ];
  const pending = savedAttempt();
  pending.hands[18].snapshot.question_data.scenario = { street: 'flop', nextStreetContinuationAction: 'b33' };
  pending.answers[18].answer_id = 'b33';
  rows.push({ options: { attempt: pending }, state: 'unsupported', status: 409 });
  for (const { options, state, status } of rows) {
    const { response, signatures, audits } = await callResume(options);
    assert.equal(response.statusCode, status);
    assert.equal(response.body.state, state);
    assert.equal(signatures.length, 0);
    assert.equal(audits.length, 0);
  }
  const outage = await callResume({ auditError: new Error('audit unavailable') });
  assert.equal(outage.response.statusCode, 503);
  assert.equal(outage.response.body.questions, undefined);
});

test('the same owner-bound missed-hand replay resumes with its issued practice contract and immutable hand order', async () => {
  const parentId = '84af4dbb-5f1a-43aa-81ad-4cc6d962d17a';
  const replay = savedAttempt(1, { session_kind: 'replay', practice_only: true, parent_attempt_id: parentId, expected_hands: 3 });
  replay.hands = replay.hands.slice(0, 3).reverse();
  const { response, signatures, audits, filters } = await callResume({ attempt: replay });
  assert.equal(response.statusCode, 200);
  assert.equal(response.body.practiceOnly, true);
  assert.equal(response.body.sessionKind, 'replay');
  assert.deepEqual(signatures.map(hand => [
    hand.handOrdinal, hand.snapshotKey, hand.sessionKind, hand.practiceOnly, hand.countsTowardCompletion,
  ]), [[2, 'snapshot-2', 'replay', true, true], [3, 'snapshot-3', 'replay', true, true]]);
  assert.ok(filters.some(([key, value]) => key === 'user_id' && value === USER_ID));
  assert.ok(filters.some(([key, value]) => key === 'client_nonce' && value === RESUME_INPUT.sessionId));
  assert.equal(audits.length, 1);
  for (const change of [
    { parent_attempt_id: null }, { expected_hands: 21 }, { practice_only: false },
    { session_kind: 'daily' }, { session_kind: 'custom' }, { session_kind: 'campaign' },
  ]) {
    const denied = await callResume({ attempt: { ...replay, ...change } });
    assert.equal(denied.response.statusCode, 409);
    assert.equal(denied.signatures.length, 0);
  }
  const completed = await callResume({ attempt: {
    ...replay, status: 'completed', answered_hands: 3, correct_hands: 3, passed: true,
    accuracy_percentage: 100, reward_diamonds: 0, results: [{ id: 'saved-replay-results' }],
  } });
  assert.equal(completed.response.statusCode, 200);
  assert.equal(completed.response.body.completion.practiceOnly, true);
  assert.equal(completed.response.body.completion.diamondsEarned, 0);
  assert.equal(completed.response.body.completion.hasResults, true);
  assert.equal(completed.signatures.length, 0);
  assert.equal(completed.audits.length, 0);
});


function addCatalogContinuation(attempt, ordinal, { issued = false, graded = false } = {}) {
  const opening = attempt.hands[ordinal - 1].snapshot;
  const parent = attempt.answers.find(answer => answer.hand_ordinal === ordinal);
  const bet = 'bet_75pct';
  opening.question_data = {
    ...opening.question_data,
    scenario: { street: 'flop', nextStreetContinuationAction: 'b412', solverActionUnits: 'chips' },
    options: [{ id: 'check' }, { id: bet }],
    solverPolicy: { actions: [{ id: bet, sourceCode: 'b412', family: 'bet', legal: true,
      size: { exact: true, bigBlinds: 4.12 } }] },
  };
  parent.answer_id = bet;
  parent.street = 'flop';
  if (issued) {
    const snapshot = { snapshot_key: `snapshot-${ordinal}-turn`,
      question_data: { id: `question-${ordinal}-turn`, scenario: { street: 'turn' } } };
    attempt.continuations.push({ hand_ordinal: ordinal, decision_ordinal: 2, snapshot,
      parent_snapshot_key: opening.snapshot_key, parent_submission_id: parent.submission_id });
    if (graded) attempt.answers.push({ ...parent, decision_ordinal: 2, question_id: snapshot.question_data.id,
      submission_id: `${ATTEMPT_ID}:${ordinal}:2`, snapshot_key: snapshot.snapshot_key, answer_id: 'fold', street: 'turn' });
  }
}

test('a graded prior multi-street hand restores its following opening without reissuing its saved decisions', async () => {
  const attempt = savedAttempt(19);
  addCatalogContinuation(attempt, 18, { issued: true, graded: true });
  const { response, signatures } = await callResume({ attempt });
  assert.equal(response.body.state, 'open');
  assert.equal(response.body.answeredHands, 19);
  assert.equal(response.body.answers.length, 20);
  assert.equal(response.body.nextHandOrdinal, 20);
  assert.equal(response.body.continuation, undefined);
  assert.deepEqual(signatures.map(input => [input.handOrdinal, input.decisionOrdinal]), [[20, 1]]);
});

test('the last saved exact bet can reopen its canonical child before and after issuance, even on the final hand', async () => {
  for (const issued of [false, true]) {
    const attempt = savedAttempt(20);
    addCatalogContinuation(attempt, 20, { issued });
    const { response, signatures, audits } = await callResume({ attempt });
    assert.equal(response.body.state, 'open');
    assert.equal(response.body.answeredHands, 20);
    assert.equal(response.body.nextHandOrdinal, null);
    assert.equal(response.body.questions.length, 0);
    assert.equal(response.body.continuation.hasPendingSlot, issued);
    const [parent] = response.body.continuation.parents;
    assert.equal(parent.actionId, 'bet_75pct');
    assert.equal(parent.incrementBb, 4.12);
    assert.equal(parent.question.correctAnswer, undefined);
    assert.equal(parent.question.solverPolicy, undefined);
    assert.deepEqual(signatures.map(input => input.receiptId), [attempt.answers.at(-1).submission_id]);
    assert.equal(audits.length, 0);
  }
});

test('a broken link or an unresolved older child never advances to a later hand', async () => {
  for (const change of [
    attempt => { attempt.continuations[0].parent_submission_id = 'wrong'; },
    attempt => { attempt.continuations[0].parent_snapshot_key = 'wrong'; },
    attempt => { attempt.answers.at(-1).snapshot_key = 'wrong'; },
    attempt => { attempt.continuations[0].decision_ordinal = 3; },
    attempt => { attempt.answers.pop(); },
  ]) {
    const attempt = savedAttempt(19);
    addCatalogContinuation(attempt, 18, { issued: true, graded: true });
    change(attempt);
    const { response, signatures, audits } = await callResume({ attempt });
    assert.equal(response.statusCode, 409);
    assert.equal(response.body.state, 'unsupported');
    assert.equal(signatures.length, 0);
    assert.equal(audits.length, 0);
  }
});


test('resume with the real editorial gate refuses unreviewed saved snapshots before signing or auditing', async () => {
  const outcome = await callResume({ reviewGate: actualQuestionReviewGate });
  assert.equal(outcome.response.statusCode, 422);
  assert.equal(outcome.response.body.code, 'TRAINING_QUESTION_REVIEW_REQUIRED');
  assert.deepEqual(outcome.signatures, []);
  assert.deepEqual(outcome.audits, []);
});


test('resume rechecks whole-round variety before any unanswered receipt is signed', async () => {
  const attempt = savedAttempt();
  for (const { snapshot } of attempt.hands) {
    snapshot.question_data.question = 'Repeated fixture concept';
    snapshot.question_data.scenario = { isConceptQuestion: true };
  }
  const outcome = await callResume({ attempt, reviewGate: {
    ...editorialProtocolFixture,
    trainingRoundReviewEligibility: actualQuestionReviewGate.trainingRoundReviewEligibility,
  } });
  assert.equal(outcome.response.statusCode, 422);
  assert.equal(outcome.response.body.code, 'TRAINING_QUESTION_REVIEW_REQUIRED');
  assert.deepEqual(outcome.signatures, []);
  assert.deepEqual(outcome.audits, []);
});
