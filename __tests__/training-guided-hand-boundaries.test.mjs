import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { flopFrequencyFeedback, FLOP_FREQUENCY_LABELS } from '../src/lib/training/reviewedHandPresentation.mjs';
import { recordedRngFeedback } from '../src/lib/training/rngDecisionContract.mjs';
import { trainingQuestionReviewUnavailableBody } from '../src/lib/training/questionReviewGate.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const React = require('react');
const { act, create } = require('react-test-renderer');
const SESSION = 'guided-boundary-test-session';
const ATTEMPT = 'guided-boundary-test-attempt';
const INITIAL_CONFIG = { configType: 'catalog-preset', gameMode: 'full' };

// These are isolated transport fixtures, never approved poker content. The
// production hook is bundled intact; only authenticated transport and disk
// cache are replaced so failures can be exercised without a player account.
function questionsForSession(sessionId = SESSION) {
  return Array.from({ length: 4 }, (_, index) => ({
    id: `guided-boundary-hand-${index}`,
    question: 'What Is Your Best Action?',
    heroCards: ['Kc', '6c'],
    boardCards: ['Ks', '5d', '4c'],
    policyChecksum: 'b'.repeat(64),
    options: [
      { id: 'f', text: 'Fold' },
      { id: 'c', text: 'Call 5 BB' },
      { id: 'r', text: 'Raise To 12.5 BB' },
      { id: 'a', text: 'All-In' },
    ],
    scenario: {
      street: 'flop', pot: 6, heroStack: 22, villainStack: 35,
      heroPosition: 'BTN', villainPosition: 'BB', solverTableExplicit: true,
      heroCommittedTotal: 2.5, villainCommittedTotal: 7.5, toCall: 5,
    },
    _gradingContext: {
      receipt: 'isolated-test-receipt', submissionId: `guided-boundary-answer-${index}`,
      sessionId, attemptId: ATTEMPT, snapshotKey: String(index).repeat(64),
      sessionKind: 'campaign', sessionTargetHands: 4, handOrdinal: index + 1,
      decisionOrdinal: 1, countsTowardCompletion: true, practiceOnly: false,
      difficultyMode: 'standard', expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    },
  }));
}

function delivery(questions) {
  return {
    success: true, sessionId: questions[0]._gradingContext.sessionId,
    attemptId: ATTEMPT, targetHands: questions.length, questions,
  };
}

async function mountTrainer(t, { fetch, cachedQuestions = [], online = true, gameId = 'mtt-001' } = {}) {
  const calls = [];
  const cacheReads = [];
  const activations = [];
  const auth = {
    getAuthUser: () => ({ id: 'guided-boundary-test-user' }),
    authedFetch: async (url, init) => {
      const parsed = new URL(url, 'https://fixture.invalid');
      const body = init?.body ? JSON.parse(init.body) : null;
      calls.push({ path: parsed.pathname, body });
      return fetch(parsed, body);
    },
  };
  const cache = {
    createOfflineQuestionCacheContract: () => 'isolated-guided-cache-contract',
    getOfflineQuestions: async (...args) => { cacheReads.push(args); return cachedQuestions; },
    setOfflineQuestions: async () => {},
    consumeOfflineQuestion: async () => {},
  };
  const { outputFiles } = require('esbuild').buildSync({
    absWorkingDir: ROOT, entryPoints: ['src/hooks/useGTOTrainer.js'],
    bundle: true, write: false, format: 'cjs', platform: 'node',
    external: ['react', '../lib/authUtils', '../lib/training/offlineQuestionCache'],
    alias: { '@smarter-poker/commander-shared/engine/EventBus': '@smarter-poker/commander-shared/engine/EventBus.js' },
  });
  const hookModule = { exports: {} };
  Function('require', 'module', 'exports', outputFiles[0].text)(name => {
    if (name === '../lib/authUtils') return auth;
    if (name === '../lib/training/offlineQuestionCache') return cache;
    return require(name);
  }, hookModule, hookModule.exports);
  const useTrainer = hookModule.exports.default;
  const stored = new Map();
  const globals = new Map(['sessionStorage', 'navigator', 'IS_REACT_ACT_ENVIRONMENT']
    .map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
    getItem: key => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, value),
    removeItem: key => stored.delete(key),
  } });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: online } });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  t.mock.method(globalThis, 'fetch', () => { throw new Error('Unexpected external request'); });
  let trainer;
  let view;
  function Table({ config = INITIAL_CONFIG }) {
    trainer = useTrainer(gameId, 'PIO', 1, config, SESSION);
    if (trainer.currentQuestion) activations.push(trainer.currentQuestion.id);
    return null;
  }
  t.after(async () => {
    if (view) await act(async () => view.unmount());
    for (const [key, descriptor] of globals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
  await act(async () => { view = create(React.createElement(Table)); });
  return {
    get trainer() { return trainer; }, calls, cacheReads, activations,
    updateConfig: async config => act(async () => view.update(React.createElement(Table, { config }))),
  };
}

function playableTransport(questions, { continuation = null } = {}) {
  return async (url, body) => {
    if (url.pathname === '/api/training/batch-preload') return Response.json(delivery(questions));
    if (url.pathname === '/api/training/record-question') {
      const question = questions.find(item => item._gradingContext.submissionId === body.submissionId);
      assert.ok(question, 'the recorded answer belongs to this isolated attempt');
      return Response.json({
        ...question._gradingContext, success: true,
        evidence: { isCorrect: true, classification: 'best' },
        feedback: {
          correctAnswer: 'c', explanation: 'Isolated answer acknowledgement.',
          continuation: { actionId: 'c' },
        },
      });
    }
    if (url.pathname === '/api/training/next-street') {
      if (continuation) return Response.json(continuation);
      return Response.json({
        success: false, code: 'TRAINING_CONTINUATION_SOLVER_MISS',
        error: 'This Exact Test Branch Has No Reviewed Child.',
      }, { status: 404 });
    }
    throw new Error(`Unexpected Training endpoint: ${url.pathname}`);
  };
}

test('practice replay shows its new choice and cannot advance a guided hand', async t => {
  const questions = questionsForSession();
  const harness = await mountTrainer(t, { fetch: playableTransport(questions) });
  await act(async () => { await harness.trainer.submitAnswer('c'); });
  assert.equal(harness.trainer.canContinueCurrentHand, true);
  await act(async () => { await harness.trainer.nextQuestion({ retry: true }); });
  await act(async () => { await harness.trainer.submitAnswer('f'); });
  assert.equal(harness.trainer.currentQuestion.selectedAnswer, 'f');
  assert.equal(harness.trainer.canContinueCurrentHand, false);
  const requestsBefore = harness.calls.length;
  await act(async () => { await harness.trainer.nextQuestion({ continueOnly: true }); });
  assert.equal(harness.trainer.currentQuestion.id, questions[0].id);
  assert.equal(harness.trainer.questionNumber, 1);
  assert.equal(harness.trainer.trainingSessionId, SESSION);
  assert.equal(harness.trainer.showFeedback, true);
  assert.equal(harness.trainer.gameComplete, false);
  assert.equal(harness.calls.length, requestsBefore, 'practice continuation never requests or completes another hand');
});

test('pending settings cannot rotate the session when guided continuation reaches a boundary', async t => {
  const questions = questionsForSession();
  const harness = await mountTrainer(t, { fetch: playableTransport(questions) });
  await act(async () => { await harness.trainer.submitAnswer('c'); });
  assert.equal(harness.trainer.canContinueCurrentHand, true);
  await harness.updateConfig({ ...INITIAL_CONFIG, gameMode: 'single' });
  assert.equal(harness.trainer.currentQuestion.id, questions[0].id);
  await act(async () => { await harness.trainer.nextQuestion({ continueOnly: true }); });
  assert.equal(harness.trainer.trainingSessionId, SESSION);
  assert.equal(harness.trainer.currentQuestion.id, questions[0].id);
  assert.equal(harness.trainer.questionNumber, 1);
  assert.equal(harness.trainer.showFeedback, true);
  assert.equal(harness.trainer.gameComplete, false);
  assert.equal(harness.calls.filter(call => call.path === '/api/training/batch-preload').length, 1);
  assert.ok(harness.trainer.transitionError, 'the boundary remains visible instead of launching a new session');
});

test('a successful guided next street keeps deferred settings from replacing its hand', async t => {
  const questions = questionsForSession();
  const boardCards = [...questions[0].boardCards, 'Jh'];
  const turn = {
    ...questions[0], id: 'guided-boundary-turn', heroHand: 'K6s', boardCards,
    scenario: { ...questions[0].scenario, street: 'turn', stackDepth: 22, boardCards },
    _gradingContext: {
      ...questions[0]._gradingContext, snapshotKey: 'e'.repeat(64),
      submissionId: 'guided-boundary-turn-answer', decisionOrdinal: 2, countsTowardCompletion: false,
    },
  };
  const continuation = {
    success: true, sessionId: SESSION, attemptId: ATTEMPT,
    street: 'turn', newCard: 'Jh', boardCards, question: turn,
  };
  const harness = await mountTrainer(t, { fetch: playableTransport(questions, { continuation }) });
  await act(async () => { await harness.trainer.submitAnswer('c'); });
  await harness.updateConfig({ ...INITIAL_CONFIG, gameMode: 'single' });
  await act(async () => { await harness.trainer.nextQuestion({ continueOnly: true }); });
  assert.equal(harness.calls.filter(call => call.path === '/api/training/next-street').length, 1);
  assert.equal(harness.trainer.trainingSessionId, SESSION);
  assert.equal(harness.trainer.currentQuestion.id, turn.id);
  assert.equal(harness.trainer.questionNumber, 1);
  assert.equal(harness.trainer.currentStreet, 'turn');
  assert.equal(harness.trainer.showFeedback, false);
  assert.equal(harness.trainer.loading, false);
  assert.equal(harness.calls.filter(call => call.path === '/api/training/batch-preload').length, 1);
});

test('same-session legacy cache needs current server review and review rejection is terminal', async t => {
  const questions = questionsForSession();
  const harness = await mountTrainer(t, {
    cachedQuestions: questions,
    fetch: async (url, body) => {
      if (url.pathname === '/api/training/batch-preload') throw new Error('Isolated initial delivery interruption');
      if (url.pathname === '/api/training/reissue-questions') {
        assert.equal(body.sessionId, SESSION);
        assert.equal(body.attemptId, ATTEMPT);
        assert.deepEqual(body.questionIds, questions.map(question => question.id));
        return Response.json(trainingQuestionReviewUnavailableBody(), { status: 422 });
      }
      throw new Error(`Review rejection must not fall back to ${url.pathname}`);
    },
  });
  assert.ok(harness.cacheReads.length > 0);
  assert.equal(harness.calls.filter(call => call.path === '/api/training/reissue-questions').length, 1);
  assert.deepEqual(harness.activations, [], 'no cached question is displayed before review succeeds');
  assert.equal(harness.trainer.currentQuestion, null);
  assert.equal(harness.trainer.loadErrorCode, 'TRAINING_QUESTION_REVIEW_REQUIRED');
  assert.equal(harness.trainer.loading, false);
  assert.equal(harness.calls.some(call => call.path === '/api/training/get-question'), false);
});

test('offline legacy packs cannot be activated without a current review decision', async t => {
  const harness = await mountTrainer(t, {
    online: false,
    cachedQuestions: questionsForSession(),
    fetch: async () => { throw new Error('Connect To The Internet To Verify These Questions Before Playing.'); },
  });
  assert.ok(harness.cacheReads.length > 0);
  assert.deepEqual(harness.activations, []);
  assert.equal(harness.trainer.currentQuestion, null);
  assert.equal(harness.trainer.loading, false);
  assert.match(harness.trainer.error, /connect|internet|verify/i);
});


test('practice cannot invent an answer before the server reveals a reviewed result', async t => {
  const questions = questionsForSession();
  const harness = await mountTrainer(t, { fetch: playableTransport(questions) });
  const before = structuredClone(harness.trainer.currentQuestion);
  await act(async () => { await harness.trainer.nextQuestion({ retry: true }); });
  assert.deepEqual(harness.trainer.currentQuestion, before);
  assert.equal(harness.trainer.showFeedback, false);
  assert.equal(harness.trainer.currentQuestion._retryCount, undefined);
  assert.match(harness.trainer.transitionError?.message || '', /Reviewed Answer Is Required/);
});

for (const assigned of [false, true]) {
  test('cash-002 reveals the signed ' + (assigned ? 'roll target' : 'frequency verdict') + ' independently of EV loss', async t => {
    const questions = questionsForSession();
    for (const q of questions) {
      q.options = ['check', 'bet_170', 'bet_340', 'bet_510'].map(id => ({ id, text: id }));
      Object.assign(q._gradingContext, { solverEvidenceAvailable: true, rngRolls: { low: 100, high: 1 } });
    }
    const harness = await mountTrainer(t, {
      gameId: 'cash-002',
      fetch: async (url, body) => {
        if (url.pathname === '/api/training/batch-preload') return Response.json(delivery(questions));
        assert.equal(url.pathname, '/api/training/record-question');
        assert.equal(body.selectedAnswer, 'bet_340');
        assert.equal(body.rng?.roll, assigned ? 100 : undefined);
        return Response.json({
          ...questions[0]._gradingContext, success: true,
          evidence: {
            solverVerified: true, isCorrect: assigned, classification: assigned ? 'best' : 'blunder',
            gradeMode: assigned ? 'rng-adherence' : 'solver-decision',
            rng: assigned ? { roll: 100, mode: 'low', targetActionId: 'bet_340' } : null,
            evLossMeasured: true, evLoss: 0,
          },
          feedback: {
            correctAnswer: 'bet_170', solverVerified: true,
            gtoFrequencies: { check: 0, bet_170: 99.22551, bet_340: 0.77449, bet_510: 0 },
            explanation: 'This fixture tests a frequency threshold.',
          },
        });
      },
    });
    assert.equal(harness.trainer.currentQuestion.frequencyGrade, undefined);
    await act(async () => { await harness.trainer.submitAnswer('bet_340', assigned ? { rngMode: 'low', rngRoll: 100 } : {}); });
    const { currentQuestion, moveClassification, evLoss, evLossMeasured } = harness.trainer;
    assert.equal(moveClassification, assigned ? 'best' : 'blunder');
    assert.equal(evLossMeasured, true);
    assert.equal(evLoss, 0);
    const view = flopFrequencyFeedback('cash-002', currentQuestion);
    const saved = recordedRngFeedback(currentQuestion);
    if (assigned) {
      assert.equal(saved.target.id, view.target);
      assert.equal(saved.bandHit, true);
      assert.equal(saved.roll, 100);
      assert.equal(saved.expectedBandLabel, '100-100');
      assert.equal(saved.polarity, 'low');
    } else {
      assert.equal(saved, null);
    }
    assert.equal(view.heading, assigned ? 'Assigned Roll' : 'Most Frequent');
    assert.equal(view.target, assigned ? 'bet_340' : 'bet_170');
    assert.match(view.verdict, assigned ? /Matched the assigned roll/ : /Below the 5% frequency threshold/);
    assert.equal(flopFrequencyFeedback('cash-003', currentQuestion), null);
    assert.doesNotMatch(JSON.stringify(Object.values(FLOP_FREQUENCY_LABELS)), /blunder|ev loss/i);
    assert.equal(currentQuestion.correctAnswer, 'bet_170');
  });
}

for (const assigned of [false, true]) {
  test('practice replay keeps the signed ' + (assigned ? 'RNG assignment' : 'frequency threshold') + ' without changing the saved decision', async t => {
    const questions = questionsForSession();
    for (const q of questions) {
      Object.assign(q._gradingContext, { solverEvidenceAvailable: true, rngRolls: { low: 100, high: 1 } });
    }
    const harness = await mountTrainer(t, {
      gameId: 'cash-002',
      fetch: async url => {
        if (url.pathname === '/api/training/batch-preload') return Response.json(delivery(questions));
        assert.equal(url.pathname, '/api/training/record-question');
        return Response.json({
          ...questions[0]._gradingContext, success: true,
          evidence: {
            solverVerified: true, isCorrect: false, classification: 'wrong',
            gradeMode: assigned ? 'rng-adherence' : 'solver-decision',
            rng: assigned ? { roll: 100, mode: 'low', targetActionId: 'a' } : null,
            evLossMeasured: false, evLoss: null,
          },
          feedback: {
            correctAnswer: 'c', solverVerified: true,
            gtoFrequencies: { f: 0, c: 91, r: 5, a: 4 },
            actionEVs: { f: 1, c: 3, r: 2, a: 1 },
          },
        });
      },
    });
    await act(async () => { await harness.trainer.submitAnswer('f', assigned ? { rngMode: 'low', rngRoll: 100 } : {}); });
    const original = harness.trainer.currentQuestion;
    const history = structuredClone(harness.trainer.handHistory);
    const requests = harness.calls.length;
    for (const [choice, expected] of [['r', !assigned], ['a', assigned], ['c', !assigned]]) {
      await act(async () => { await harness.trainer.nextQuestion({ retry: true }); });
      await act(async () => { await harness.trainer.submitAnswer(choice); });
      const { currentQuestion, feedbackResult, evLoss, evLossMeasured, moveClassification } = harness.trainer;
      assert.equal(feedbackResult, expected ? 'correct' : 'wrong', choice);
      assert.equal(['best', 'correct'].includes(moveClassification), expected);
      assert.equal(currentQuestion.selectedAnswer, choice);
      assert.equal(flopFrequencyFeedback('cash-002', currentQuestion).verdict.startsWith('Correct.'), expected);
      if (assigned) assert.equal(recordedRngFeedback(currentQuestion).bandHit, expected);
      assert.equal(evLossMeasured, false);
      assert.equal(evLoss, null);
      assert.equal(original.frequencyGrade.isCorrect, false);
      assert.equal(original.selectedAnswer, 'f');
      assert.deepEqual(harness.trainer.handHistory, history);
      assert.equal(harness.calls.length, requests);
    }
  });
}

test('practice replay requires an offered choice and exact EV evidence, even on a correct answer', async () => {
  const { practiceDecision } = await import('../src/lib/training/practiceDecision.mjs');
  const hand = {
    options: [{ id: 'c' }, { id: 'f' }], correctAnswer: 'c', solverVerified: true,
    frequencies: { c: 0.95, f: 0.05 },
    frequencyGrade: { mode: 'solver-decision', isCorrect: true },
    evData: { actionEVsMeasured: true, actionEVs: { c: 2.25, f: 2 } },
  };
  const replay = practiceDecision(hand, 'f');
  assert.equal(replay.isCorrect, true);
  assert.equal(replay.evLoss, 0.25);
  // Highest frequency need not have the largest measured EV.
  const compare = actionEVs => practiceDecision({ ...hand, evData: { actionEVsMeasured: true, actionEVs } }, 'c').evLoss;
  assert.equal(compare({ c: 2, f: 2.25 }), 0.25);
  assert.equal(compare({ C: -2, F: -1.75 }), 0.25);
  assert.equal(compare({ c: 2 }), null);
  assert.equal(compare({ c: 2, f: null }), null);
  assert.equal(compare({ c: 2, f: 3, unknown: 8 }), null);
  assert.equal(practiceDecision(hand, 'invalid'), null);
  assert.equal(practiceDecision({ ...hand, frequencies: { c: 0.95 } }, 'f'), null);
  assert.equal(practiceDecision({ ...hand, correctAnswer: undefined }, 'c'), null);
  assert.equal(practiceDecision({ ...hand, evData: { actionEVs: hand.evData.actionEVs } }, 'f').evLoss, null);
  assert.equal(practiceDecision({ ...hand, frequencyGrade: { ...hand.frequencyGrade, mode: 'rng-adherence' } }, 'c'), null);
  const authored = practiceDecision({ ...hand, frequencyGrade: undefined, solverVerified: false }, 'f');
  assert.equal(authored.isCorrect, false);
  assert.equal(authored.evLoss, null);
});
