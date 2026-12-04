import test from 'node:test';
import assert from 'node:assert/strict';
import {
  forgetTrainingAttempt,
  projectTrainingAttemptResume,
  readTrainingAttemptResume,
  rememberTrainingAttempt,
  trainingAttemptResumeKey,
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
    targetHands: 20,
    answeredHands: 19,
    nextHandOrdinal: 20,
    answers: Array.from({ length: 19 }, (_, index) => ({
      handOrdinal: index + 1,
      decisionOrdinal: 1,
      isCorrect: index !== 4,
    })),
    questions: [{ _gradingContext: { handOrdinal: 20, decisionOrdinal: 1 } }],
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
