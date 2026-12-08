import test from 'node:test';
import assert from 'node:assert/strict';
import {
  forgetTrainingAttempt,
  projectTrainingAttemptResume,
  readTrainingAttemptResume,
  rememberTrainingAttempt,
  trainingAttemptResumeKey,
  trainingDailyCapNotice,
  trainingReplayQuestion,
} from '../src/lib/training/browserAttemptResume.mjs';

const identity = {
  gameId: 'cash-001',
  attemptId: '31adfb10-d4b7-4cc9-8c04-30af4649091f',
  sessionId: 'session-95f0364c-683d-4a3a-af91-8af29ab204bc',
  level: 1,
};

test('the browser retains only an exact attempt pointer for that account, launch and drill', () => {
  const params = {
    launchId: identity.sessionId,
    gameId: identity.gameId,
    userId: 'one',
    configType: 'catalog-preset',
  };
  const key = trainingAttemptResumeKey(params);
  const entries = new Map();
  const storage = {
    getItem: key => entries.get(key),
    setItem: (key, value) => entries.set(key, value),
    removeItem: key => entries.delete(key),
  };
  rememberTrainingAttempt(storage, key, 'family', { ...identity, answers: ['never stored'] });
  assert.deepEqual(readTrainingAttemptResume(storage, key, 'family'), {
    attemptId: identity.attemptId,
    sessionId: identity.sessionId,
  });
  assert.doesNotMatch(entries.get(key), /answers|never stored/);
  assert.equal(readTrainingAttemptResume(storage, key, 'other-family'), null);
  assert.equal(readTrainingAttemptResume(storage, trainingAttemptResumeKey({ ...params, userId: 'two' }), 'family'), null);
  assert.equal(trainingAttemptResumeKey({ ...params, configType: 'custom' }), null);
  forgetTrainingAttempt(storage, key);
  assert.equal(readTrainingAttemptResume(storage, key, 'family'), null);
});

test('hand 19 restores the authoritative score and the exact signed ordinal 20', () => {
  const payload = {
    ...identity,
    success: true,
    state: 'open',
    sessionKind: 'campaign',
    practiceOnly: false,
    targetHands: 20,
    answeredHands: 19,
    nextHandOrdinal: 20,
    answers: Array.from({ length: 19 }, (_, index) => ({
      handOrdinal: index + 1,
      decisionOrdinal: 1,
      isCorrect: index !== 4,
    })),
    questions: [{ _gradingContext: { handOrdinal: 20, decisionOrdinal: 1, sessionKind: 'campaign', practiceOnly: false } }],
  };
  const saved = projectTrainingAttemptResume(payload, identity);
  assert.equal(saved.correct, 18);
  assert.equal(saved.bestStreak, 14);
  assert.equal(saved.questions[0]._gradingContext.handOrdinal, 20);
  assert.throws(() => projectTrainingAttemptResume({ ...payload, sessionId: 'wrong' }, identity));
  assert.throws(() => projectTrainingAttemptResume({ ...payload, questions: [] }, identity));
  assert.throws(() => projectTrainingAttemptResume({ ...payload, state: 'complete' }, identity));
  assert.doesNotThrow(() => projectTrainingAttemptResume({
    ...payload,
    state: 'ready-to-complete',
    answeredHands: 20,
    answers: [...payload.answers, { handOrdinal: 20, decisionOrdinal: 1, isCorrect: true }],
    questions: [],
  }, identity));
});

test('replay projects only immutable selectors for wrong opening decisions', () => {
  const answer = {
    questionId: 'pio31:mtt-013:177266e4:Ad5s', decisionOrdinal: 1, isCorrect: false,
    answerId: 'fold', explanation: 'omitted',
  };
  assert.deepEqual(trainingReplayQuestion(answer, identity.attemptId), {
    id: answer.questionId,
    _gradingContext: { attemptId: identity.attemptId },
  });
  assert.equal(trainingReplayQuestion({ ...answer, decisionOrdinal: 2 }, identity.attemptId), null);
  assert.equal(trainingReplayQuestion({ ...answer, isCorrect: true }, identity.attemptId), null);
  assert.equal(trainingReplayQuestion(answer, 'unknown-attempt'), null);
});

test('only the confirmed cap notice follows the same account, attempt and session across reload or retry', () => {
  const entries = new Map();
  const storage = {
    getItem: key => entries.get(key),
    setItem: (key, value) => entries.set(key, value),
    removeItem: key => entries.delete(key),
  };
  const context = { launchId: identity.sessionId, gameId: identity.gameId, userId: 'one', configType: 'catalog-preset' };
  const key = trainingAttemptResumeKey(context);
  const capped = { diamondsEarned: 0, rewardVerdict: { success: false, awarded: 0, reason: 'daily_cap' } };
  const reopened = { diamondsEarned: 0 };
  rememberTrainingAttempt(storage, key, 'family', identity);
  assert.equal(trainingDailyCapNotice(storage, key, identity, reopened), false);
  assert.equal(trainingDailyCapNotice(storage, key, identity, capped), true);
  assert.deepEqual(readTrainingAttemptResume(storage, key, 'family'), { attemptId: identity.attemptId, sessionId: identity.sessionId });
  const afterReload = { ...storage };
  assert.equal(trainingDailyCapNotice(afterReload, key, identity, reopened), true);
  assert.equal(trainingDailyCapNotice(afterReload, trainingAttemptResumeKey({ ...context, userId: 'two' }), identity, reopened), false);
  assert.equal(trainingDailyCapNotice(afterReload, key, { ...identity, attemptId: 'another-attempt' }, reopened), false);
  assert.equal(trainingDailyCapNotice(afterReload, key, { ...identity, sessionId: 'another-session' }, reopened), false);
  const otherCeiling = { diamondsEarned: 0, rewardVerdict: { ...capped.rewardVerdict, reason: 'monthly_cap' } };
  assert.equal(trainingDailyCapNotice(afterReload, key, identity, otherCeiling), false);
  assert.equal(trainingDailyCapNotice(afterReload, key, identity, reopened), false);
  assert.equal(trainingDailyCapNotice(afterReload, key, identity, capped), true);
  assert.equal(trainingDailyCapNotice(afterReload, key, identity, { diamondsEarned: 5 }), false);
  assert.equal(trainingDailyCapNotice(afterReload, key, identity, reopened), false);
  assert.equal(trainingDailyCapNotice(null, key, identity, capped), true);
  assert.equal(trainingDailyCapNotice(null, key, identity, reopened), false);
});

test('resumed practice must retain its replay contract on every decision and the saved zero award', () => {
  const signed = { sessionKind: 'replay', practiceOnly: true, handOrdinal: 2, decisionOrdinal: 1 };
  const replay = {
    ...identity, success: true, state: 'open', sessionKind: 'replay', practiceOnly: true,
    targetHands: 2, answeredHands: 1, nextHandOrdinal: 2,
    answers: [{ handOrdinal: 1, decisionOrdinal: 1, isCorrect: true }],
    questions: [{ _gradingContext: signed }],
  };
  assert.equal(projectTrainingAttemptResume(replay, identity).questions[0]._gradingContext.practiceOnly, true);
  for (const change of [
    { sessionKind: 'custom' }, { practiceOnly: false },
    { questions: [{ _gradingContext: { ...signed, practiceOnly: false } }] },
    { questions: [{ _gradingContext: { ...signed, sessionKind: 'campaign' } }] },
  ]) assert.throws(() => projectTrainingAttemptResume({ ...replay, ...change }, identity));
  const finished = {
    ...replay, state: 'complete', answeredHands: 2, nextHandOrdinal: null, questions: [],
    answers: [...replay.answers, { handOrdinal: 2, decisionOrdinal: 1, isCorrect: true }],
    completion: { passed: true, practiceOnly: true, diamondsEarned: 0 },
  };
  assert.equal(projectTrainingAttemptResume(finished, identity).correct, 2);
  for (const completion of [{ practiceOnly: false, diamondsEarned: 0 }, { practiceOnly: true, diamondsEarned: 5 }]) {
    assert.throws(() => projectTrainingAttemptResume({ ...finished, completion }, identity));
  }
});

test('a later-level pointer follows only its original catalog launch and still requires the server family', () => {
  const entries = new Map();
  const storage = { getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value) };
  const key = trainingAttemptResumeKey({ launchId: identity.sessionId, gameId: identity.gameId, userId: 'one', configType: 'catalog-preset' });
  const pointer = { attemptId: identity.attemptId, sessionId: 'next-level-session' };
  rememberTrainingAttempt(storage, key, 'same-config-level-2', pointer, 'same-config-level-1');
  assert.deepEqual(readTrainingAttemptResume(storage, key, 'same-config-level-2', 'same-config-level-1'), pointer);
  assert.deepEqual(readTrainingAttemptResume(storage, key, 'same-config-level-1', 'same-config-level-1'), {
    ...pointer, advancedFamilyKey: 'same-config-level-2',
  });
  assert.equal(readTrainingAttemptResume(storage, key, 'other-config-level-1', 'other-config-level-1'), null);
  assert.equal(readTrainingAttemptResume(storage, key, 'same-config-level-2', 'changed-launch-level-2'), null);
  assert.equal(readTrainingAttemptResume(storage, key, 'same-config-level-3', 'same-config-level-1'), null);
  storage.setItem(key, JSON.stringify({ familyKey: 'same-config-level-1', ...pointer }));
  assert.deepEqual(readTrainingAttemptResume(storage, key, 'same-config-level-1', 'same-config-level-1'), pointer);
  assert.equal(readTrainingAttemptResume(storage, key, 'same-config-level-2', 'same-config-level-2'), null);
});
