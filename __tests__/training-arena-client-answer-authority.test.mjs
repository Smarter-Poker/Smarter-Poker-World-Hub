import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = process.cwd();
const read = (relativePath) => fs.readFileSync(path.join(ROOT, relativePath), 'utf8');

test('the Arena hook cannot statically reach authored answer banks', () => {
  const hook = read('src/hooks/useGTOTrainer.js');

  for (const privateModule of [
    'DeterministicGTOEngine',
    'curatedPokerConcepts',
    'psychologyQuestionBank',
    'solverRanges',
  ]) {
    assert.doesNotMatch(hook, new RegExp(`(?:import|require\\()(?:(?!\\n).)*${privateModule}`));
  }
  assert.match(hook, /createServerFeedbackOnlyInsightBoundary/);
  assert.match(hook, /Unknown insight methods[\s\S]*return null/);
  assert.match(hook, /const serverEvidence = recorded\?\.evidence/);
  assert.match(hook, /const feedback = recorded\?\.feedback/);
});

test('retired browser-authored modes have no component, state, or grading path in the Arena', () => {
  const arena = read('src/components/training/GodModeArena.jsx');

  for (const retiredSurface of [
    'HandHistoryImportModal',
    'FlashcardMode',
    'DrillMode',
    'DrillCountdown',
    'importedQuestion',
    'importedFeedback',
    'flashcardState',
    'drillState',
    'generateFlashcards',
    'generateQuickFireQuestion',
    'importHandToTrainingQuestion',
  ]) {
    assert.doesNotMatch(arena, new RegExp(retiredSurface));
  }

  assert.match(arena, /question=\{questionWithFilteredOptions\}/);
  assert.match(arena, /onAnswer=\{handleSubmitAnswer\}/);
  assert.match(arena, /showFeedback=\{showFeedback\}/);
  assert.match(arena, /onNextHand=\{answerSaveError \? null : handleNextQuestion\}/);
});

test('session setup and normalization cannot advertise or revive pseudo Arena modes', () => {
  const setup = read('src/components/training/SessionSetupModal.jsx');
  const contract = read('src/lib/training/sessionConfigContract.mjs');

  assert.doesNotMatch(setup, /MODE_OPTIONS|Training Mode|Flashcards|Speed Drill|Import HH/);
  assert.doesNotMatch(contract, /\['(?:flashcard|flashcards|speed|speed-drill|quick-fire|drill|import|import-hh|hand-history)'/);
  assert.doesNotMatch(contract, /initialTrainingPhase/);
  assert.match(contract, /tables: requestedTables/);
});

test('psychology reveal retains the submitted option across replacement, remount, and a new decision', async () => {
  // React's act helper requires its non-production build, including inside Vercel's build:vercel subprocess.
  process.env.NODE_ENV = 'test';
  const { createRequire } = await import('node:module');
  // Each Node test file runs in its own process. Load React's act-enabled test build here.
  process.env.NODE_ENV = 'test';
  const require = createRequire(import.meta.url);
  const React = require('react');
  const { act, create } = require('react-test-renderer');
  const filename = 'src/components/training/GTOQuestionCard.jsx';
  const compiled = require('esbuild').transformSync(read(filename), { loader: 'jsx', format: 'cjs' }).code;
  const cardModule = { exports: {} };
  const formatPromptMod = await import('../src/lib/training/formatQuestionPrompt.mjs');
  const deps = {
    react: React,
    'framer-motion': { motion: { div: 'div' }, AnimatePresence: React.Fragment, useReducedMotion: () => true },
    '../../contexts/TrainingSettingsContext': { useTrainingSettings: () => ({ viewMode: 'standard' }) },
    '../../utils/formatScenario': { formatScenario: () => '' },
    '../../lib/training/formatQuestionPrompt.mjs': formatPromptMod,
    './TrainingQuestionReport': () => null,
  };
  Function('require', 'module', 'exports', compiled)(name => deps[name] ?? require(name), cardModule, cardModule.exports);
  const Card = cardModule.exports.default;
  const blind = { id: 'psy-001', _gradingContext: { submissionId: 'first' }, question: 'Which response?',
    options: [{ id: 'd', text: 'Refocus attention' }, { id: 'b', text: 'Distract yourself' }] };
  let submitted;
  let view;
  const render = (question, props = {}) => React.createElement(Card, {
    gameId: 'psy-001', question, onAnswer: id => { submitted = id; }, ...props,
  });
  const optionButton = text => view.root.findAllByProps({ 'data-training-answer-option': 'true' })
    .find(button => button.findAllByType('span').some(span => span.children.includes(text)));
  const verdict = () => view.root.findByProps({ 'data-training-feedback': 'verdict' });
  act(() => { view = create(render(blind)); });
  act(() => optionButton('Distract yourself').props.onClick());
  assert.equal(submitted, 'b');
  const selectedStyle = optionButton('Distract yourself').props.style;
  act(() => view.update(render({ ...blind, options: [...blind.options] })));
  assert.deepEqual(optionButton('Distract yourself').props.style, selectedStyle);

  // Replay can mount a fresh card with only the durable submission and the server reveal.
  const reveal = { ...blind, selectedAnswer: submitted, correctAnswer: 'd', explanation: 'Return your attention to the decision.' };
  const feedback = render(reveal, { showFeedback: true, feedbackResult: 'wrong' });
  act(() => view.update(feedback));
  for (const remount of [false, true]) {
    if (remount) {
      act(() => view.unmount());
      act(() => { view = create(feedback); });
    }
    assert.equal(verdict().props['data-selected-action'], 'b');
    assert.equal(verdict().props['data-correct-action'], 'd');
    assert.ok(verdict().findAllByType('div').some(node => node.children.includes('Distract yourself')));
    assert.ok(verdict().findAllByType('div').some(node => node.children.includes('Refocus attention')));
    assert.equal(verdict().findByProps({ 'data-training-feedback': 'explanation' }).children[0], reveal.explanation);
  }
  act(() => view.update(render(blind)));
  act(() => optionButton('Distract yourself').props.onClick());
  act(() => view.update(render({ ...blind, _gradingContext: { submissionId: 'second' } })));
  assert.notDeepEqual(optionButton('Distract yourself').props.style, selectedStyle);
  assert.equal(view.root.findAllByProps({ 'data-training-feedback': 'verdict' }).length, 0);
  act(() => view.unmount());
  assert.match(read('src/hooks/useGTOTrainer.js'), /\.\.\.feedback,\s*selectedAnswer: submission\.selectedAnswer/);
});

test('offline choice, delayed acknowledgement and concurrent retries credit one decision', async (t) => {
  process.env.NODE_ENV = 'test';
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const React = require('react');
  const { act, create } = require('react-test-renderer');
  const { outputFiles } = require('esbuild').buildSync({
    entryPoints: ['src/hooks/useGTOTrainer.js'], bundle: true, write: false,
    format: 'cjs', platform: 'node', external: ['react', '../lib/authUtils'],
    alias: { '@smarter-poker/commander-shared/engine/EventBus': '@smarter-poker/commander-shared/engine/EventBus.js' },
  });
  const sessionId = 'slow-training-session';
  const attemptId = 'slow-training-attempt';
  const context = {
    receipt: 'signed-test-receipt', submissionId: 'one-decision', sessionId, attemptId,
    snapshotKey: 'a'.repeat(64), sessionKind: 'campaign', sessionTargetHands: 1,
    handOrdinal: 1, decisionOrdinal: 1, countsTowardCompletion: true, practiceOnly: false,
    difficultyMode: 'standard', expiresAt: new Date(Date.now() + 3600000).toISOString(),
  };
  const question = {
    id: 'facing-a-shove', policyChecksum: 'b'.repeat(64), _gradingContext: context,
    question: 'Should you call?', scenario: { street: 'preflop' },
    options: [{ id: 'call', text: 'Call' }, { id: 'fold', text: 'Fold' }],
  };
  const questions = Array.from({ length: 4 }, (_, index) => ({
    ...question,
    id: index ? 'next-hand-' + index : question.id,
    _gradingContext: {
      ...context, sessionTargetHands: 4, handOrdinal: index + 1,
      submissionId: 'submission-' + index, snapshotKey: index.toString().repeat(64),
    },
  }));
  const deliveries = [];
  const requests = [];
  const fetch = async (url, init) => {
    if (url.startsWith('/api/training/batch-preload?')) {
      return Response.json({ sessionId, attemptId, targetHands: questions.length, questions });
    }
    assert.equal(url, '/api/training/record-question');
    requests.push(JSON.parse(init.body));
    return new Promise(resolve => deliveries.push(resolve));
  };
  const hookModule = { exports: {} };
  const auth = { authedFetch: fetch, getAuthUser: () => ({ id: 'test-player' }) };
  Function('require', 'module', 'exports', outputFiles[0].text)(
    name => name === '../lib/authUtils' ? auth : require(name), hookModule, hookModule.exports,
  );
  const useTrainer = hookModule.exports.default;
  let trainer;
  function Table() {
    trainer = useTrainer('mtt-001', 'PIO', 1, null, sessionId);
    return null;
  }
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  let online = true;
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { get onLine() { return online; } } });
  let view;
  t.after(() => {
    if (view) act(() => view.unmount());
    if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator);
    else delete globalThis.navigator;
  });
  await act(async () => { view = create(React.createElement(Table)); });
  assert.equal(trainer.currentQuestion?.id, question.id, trainer.error);
  online = false;
  await act(async () => { await trainer.submitAnswer('call'); });
  assert.equal(requests.length, 0);
  assert.match(trainer.answerSaveError, /Reconnect/);
  assert.equal(trainer.answerSaveCanRetry, true);
  online = true;
  await act(async () => { await trainer.submitAnswer('fold'); });
  assert.equal(requests.length, 0, 'a second choice cannot replace the retained offline answer');

  let retries;
  act(() => { retries = [trainer.retryAnswerPersistence(), trainer.retryAnswerPersistence()]; });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].selectedAnswer, 'call');
  assert.equal(trainer.answerSavePending, true);
  assert.equal(trainer.showFeedback, false);
  assert.equal(trainer.correctCount, 0);
  await act(async () => {
    deliveries.shift()(new Response('{'));
    assert.deepEqual(await Promise.all(retries), [false, false]);
  });
  assert.equal(trainer.answerSavePending, false);
  assert.equal(trainer.correctCount, 0);
  assert.equal(trainer.showFeedback, false);
  await act(async () => { await trainer.submitAnswer('fold'); });
  assert.equal(requests.length, 1);
  act(() => { retries = [trainer.retryAnswerPersistence(), trainer.retryAnswerPersistence()]; });
  assert.deepEqual(requests, [requests[0], requests[0]]);
  await act(async () => {
    deliveries.shift()(Response.json({
      ...questions[0]._gradingContext, success: true, idempotentReplay: true, evidence: { isCorrect: true, classification: 'best' },
      feedback: { correctAnswer: 'call', explanation: 'Server grading confirms Call.' },
    }));
    assert.deepEqual(await Promise.all(retries), [true, true]);
  });
  await act(async () => { await trainer.retryAnswerPersistence(); });
  assert.equal(trainer.answerSavePending, false);
  assert.equal(trainer.answerSaveError, null);
  assert.equal(trainer.showFeedback, true);
  assert.equal(trainer.correctCount, 1);
  assert.equal(trainer.streak, 1);
  assert.equal(trainer.currentQuestion.selectedAnswer, 'call');
  assert.equal(trainer.questionNumber, 1);
  assert.equal(requests.length, 2);

  await act(async () => { await trainer.nextQuestion(); });
  assert.equal(trainer.questionNumber, 2);
  assert.equal(trainer.currentQuestion.id, questions[1].id);
  let taps;
  act(() => { taps = [trainer.submitAnswer('fold'), trainer.submitAnswer('call')]; });
  assert.equal(trainer.answerSavePending, true, 'the first online tap shows progress before its acknowledgement');
  assert.equal(trainer.showFeedback, false);
  assert.equal(requests.length, 3);
  assert.equal(requests[2].selectedAnswer, 'fold');
  await act(async () => {
    deliveries.shift()(Response.json({
      ...questions[1]._gradingContext, success: true, evidence: { isCorrect: true, classification: 'best' },
      feedback: { correctAnswer: 'fold', explanation: 'Server grading confirms Fold.' },
    }));
    await Promise.all(taps);
  });
  assert.equal(trainer.answerSavePending, false);
  assert.equal(trainer.correctCount, 2);
  assert.equal(trainer.streak, 2);
  assert.equal(trainer.questionNumber, 2);
});

async function createMountedTrainer(t, auth, hookArgs, onRender) {
  process.env.NODE_ENV = 'test';
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const React = require('react');
  const { act, create } = require('react-test-renderer');
  const { outputFiles } = require('esbuild').buildSync({
    entryPoints: ['src/hooks/useGTOTrainer.js'], bundle: true, write: false,
    format: 'cjs', platform: 'node', external: ['react', '../lib/authUtils'],
    alias: { '@smarter-poker/commander-shared/engine/EventBus': '@smarter-poker/commander-shared/engine/EventBus.js' },
  });

  const hookModule = { exports: {} };
  Function('require', 'module', 'exports', outputFiles[0].text)(
    name => name === '../lib/authUtils' ? auth : require(name), hookModule, hookModule.exports,
  );
  const useTrainer = hookModule.exports.default;
  function Table() {
    onRender(useTrainer(...hookArgs));
    return null;
  }
  const items = new Map();
  const storage = {
    getItem: key => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, value),
    removeItem: key => items.delete(key),
  };
  t.mock.method(globalThis, 'fetch', () => { throw new Error('Unexpected external request'); });
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: storage });
  const originalAct = globalThis.IS_REACT_ACT_ENVIRONMENT;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  let view;
  async function mount() {
    await act(async () => {
      view = create(React.createElement(Table), { unstable_isConcurrent: true });
    });
  }
  async function unmount() {
    if (view) await act(async () => view.unmount());
    view = null;
  }
  t.after(async () => {
    await unmount();
    if (originalStorage) Object.defineProperty(globalThis, 'sessionStorage', originalStorage);
    else delete globalThis.sessionStorage;
    if (originalAct === undefined) delete globalThis.IS_REACT_ACT_ENVIRONMENT;
    else globalThis.IS_REACT_ACT_ENVIRONMENT = originalAct;
  });

  return { act, mount, unmount, clearStorage: () => items.clear() };
}

test('reopened campaign Results and a passed mistake replay retain distinct advancement eligibility', async (t) => {
  const { randomUUID } = await import('node:crypto');
  const sessionId = 'session-' + randomUUID();
  const attemptId = randomUUID();
  const replayId = randomUUID();
  const gameId = 'mtt-001';
  const userId = 'results-player';
  const config = { configType: 'catalog-preset' };
  const requests = [];
  const submissions = new Map();
  let savedCorrect = 20;
  let replaySessionId;
  let mismatchReplayVerdict = false;
  let nextLevelBatch;
  let nextLevelAnswers;
  let exerciseCampaignAdvance = false;
  function delivery(id, session, kind, ids) {
    const questions = ids.map((questionId, index) => {
      const context = {
        attemptId: id, sessionId: session, sessionKind: kind, sessionTargetHands: ids.length,
        receipt: 'signed-fixture', submissionId: randomUUID(), snapshotKey: index.toString(16).padStart(64, 'a'),
        handOrdinal: index + 1, decisionOrdinal: 1, countsTowardCompletion: true,
        practiceOnly: kind === 'replay', difficultyMode: 'standard',
        expiresAt: new Date(Date.now() + 3600000).toISOString(),
      };
      submissions.set(context.submissionId, context);
      return {
        id: questionId, question: 'Call or fold?', policyChecksum: 'b'.repeat(64),
        scenario: { street: 'preflop' }, options: [{ id: 'call', text: 'Call' }, { id: 'fold', text: 'Fold' }],
        _gradingContext: context,
      };
    });
    return { success: true, attemptId: id, sessionId: session, sessionKind: kind, targetHands: ids.length, questions };
  }
  const ids = Array.from({ length: 20 }, (_, index) => 'spot-' + (index + 1));
  const auth = {
    getAuthUser: () => ({ id: userId }),
    async authedFetch(url, init) {
      const { pathname, searchParams } = new URL(url, 'https://fixture.invalid');
      const body = init?.body ? JSON.parse(init.body) : {};
      requests.push(pathname);
      switch (pathname) {
        case '/api/training/batch-preload':
          if (searchParams.get('level') === '2') {
            nextLevelBatch = delivery(randomUUID(), searchParams.get('sessionId'), 'campaign', ids.map(id => 'level-2-' + id));
            nextLevelAnswers = [];
            return Response.json(nextLevelBatch);
          }
          assert.equal(searchParams.get('level'), '1');
          return Response.json(delivery(attemptId, sessionId, 'campaign', ids));
        case '/api/training/resume-attempt': {
          if (nextLevelBatch && body.attemptId === nextLevelBatch.attemptId) {
            assert.deepEqual(body, { gameId, attemptId: nextLevelBatch.attemptId, sessionId: nextLevelBatch.sessionId });
            return Response.json({
              ...nextLevelBatch, gameId, level: 2, difficultyMode: 'simple', practiceOnly: false, state: 'open',
              answers: nextLevelAnswers, answeredHands: nextLevelAnswers.length, nextHandOrdinal: nextLevelAnswers.length + 1,
              questions: nextLevelBatch.questions.slice(nextLevelAnswers.length),
            });
          }
          const practiceOnly = body.attemptId === replayId;
          const savedIds = practiceOnly ? ids.slice(16) : ids;
          const correct = practiceOnly ? savedIds.length : savedCorrect;
          const identity = {
            gameId,
            attemptId: practiceOnly ? replayId : attemptId,
            sessionId: practiceOnly ? replaySessionId : sessionId,
          };
          assert.deepEqual(body, identity);
          return Response.json({
            success: true, ...identity, level: 1, sessionKind: practiceOnly ? 'replay' : 'campaign', practiceOnly,
            difficultyMode: 'simple', state: 'complete', targetHands: savedIds.length,
            answeredHands: savedIds.length, nextHandOrdinal: null, questions: [],
            answers: savedIds.map((questionId, index) => ({
              handOrdinal: index + 1, decisionOrdinal: 1, questionId,
              isCorrect: index < correct, classification: index < correct ? 'best' : 'wrong',
            })),
            completion: {
              hasResults: true, correct, passed: correct / savedIds.length >= 0.85,
              practiceOnly: mismatchReplayVerdict ? false : practiceOnly, diamondsEarned: 0,
            },
          });
        }
        case '/api/training/reissue-questions':
          assert.equal(body.parentAttemptId, attemptId);
          assert.deepEqual(body.questionIds, ids.slice(16));
          assert.equal(body.sessionKind, 'replay');
          replaySessionId = body.sessionId;
          return Response.json(delivery(replayId, replaySessionId, 'replay', body.questionIds));
        case '/api/training/record-question': {
          const context = submissions.get(body.submissionId);
          if (exerciseCampaignAdvance) {
            if (context.attemptId === nextLevelBatch?.attemptId) {
              const { handOrdinal, decisionOrdinal } = context;
              assert.equal(handOrdinal, nextLevelAnswers.length + 1);
              nextLevelAnswers.push({
                handOrdinal, decisionOrdinal, questionId: nextLevelBatch.questions[handOrdinal - 1].id,
                isCorrect: true, classification: 'best',
              });
            } else {
              assert.equal(context.attemptId, attemptId);
            }
          } else {
            assert.equal(context?.attemptId, replayId);
          }
          return Response.json({
            ...context, success: true, evidence: { isCorrect: true, classification: 'best' },
            feedback: { correctAnswer: 'call', explanation: 'Verified replay decision.' },
          });
        }
        case '/api/training/save-progress':
        case '/api/training/save-session':
          if (exerciseCampaignAdvance) {
            assert.deepEqual(body, { attemptId });
            return Response.json({
              success: true, attemptId, answered: 20, correct: 20, accuracy: 100,
              requiredQuestions: 20, requiredCorrect: 17, passed: true, practiceOnly: false, diamondsEarned: 0,
            });
          }
          assert.deepEqual(body, { attemptId: replayId });
          return Response.json({
            success: true, attemptId: replayId, answered: 4, correct: 4, accuracy: 100,
            requiredQuestions: 4, requiredCorrect: 4, passed: true, practiceOnly: true, diamondsEarned: 0,
          });
        default:
          throw new Error('Unexpected Training endpoint: ' + pathname);
      }
    },
  };
  let trainer;
  const { act, mount, unmount, clearStorage } = await createMountedTrainer(
    t, auth, [gameId, 'PIO', 1, config, sessionId], value => { trainer = value; },
  );
  await mount();
  assert.equal(trainer.currentQuestion?.id, ids[0], trainer.error);
  await unmount();
  await mount();
  assert.equal(trainer.restoredResults, true, trainer.error);
  assert.equal(trainer.nextLevelUnlocked, true, 'a reopened passed campaign can advance');
  assert.equal(trainer.canReplayMistakes, false);

  await unmount();
  savedCorrect = 16;
  await mount();
  assert.equal(trainer.restoredResults, true, trainer.error);
  assert.equal(trainer.nextLevelUnlocked, false);
  assert.equal(trainer.replayableMistakeCount, 4);
  await act(async () => { await trainer.retrainMistakes(); });
  assert.equal(trainer.currentQuestion?._gradingContext?.attemptId, replayId, trainer.error);
  for (let hand = 0; hand < 4; hand++) {
    await act(async () => { await trainer.submitAnswer('call'); });
    assert.equal(trainer.showFeedback, true, trainer.answerSaveError);
    await act(async () => { await trainer.nextQuestion(); });
  }
  assert.equal(trainer.gameComplete, true);
  assert.equal(trainer.levelPassed, true, 'a perfect practice score is retained');
  assert.equal(trainer.nextLevelUnlocked, false, 'practice alone cannot unlock the campaign');
  await act(async () => { await trainer.startNextLevel(); });
  assert.equal(trainer.gameComplete, true);
  assert.equal(trainer.level, 1);
  await unmount();
  await mount();
  assert.equal(trainer.restoredResults, true, trainer.error);
  assert.equal(trainer.trainingSessionId, replaySessionId);
  assert.equal(trainer.levelPassed, true);
  assert.equal(trainer.nextLevelUnlocked, false, 'reopening a passed replay cannot grant advancement');
  await act(async () => { await trainer.startNextLevel(); });
  assert.equal(trainer.gameComplete, true);
  await unmount();
  mismatchReplayVerdict = true;
  await mount();
  assert.match(trainer.error, /inconsistent Session Results/);
  assert.equal(trainer.gameComplete, false);
  assert.equal(trainer.nextLevelUnlocked, false);
  assert.equal(requests.filter(url => url.endsWith('batch-preload')).length, 1, 'practice never prefetches or starts a campaign');
  assert.equal(requests.filter(url => url.endsWith('save-progress')).length, 1, 'reopening Results preserves the original award');

  mismatchReplayVerdict = false;
  savedCorrect = 20;
  exerciseCampaignAdvance = true;
  for (const usePrefetch of [true, false]) {
    await unmount();
    clearStorage();
    requests.length = 0;
    nextLevelBatch = null;
    await mount();
    if (usePrefetch) {
      for (let hand = 0; hand < 20; hand++) {
        await act(async () => { await trainer.submitAnswer('call'); });
        await act(async () => { await trainer.nextQuestion(); });
      }
      assert.ok(nextLevelBatch, 'later campaign hands prefetched the next level');
    } else {
      // Reopened campaign Results have no in-memory prefetch.
      await unmount();
      await mount();
      assert.equal(nextLevelBatch, null);
    }
    assert.equal(trainer.nextLevelUnlocked, true, trainer.error);
    await act(async () => { await trainer.startNextLevel(); });
    assert.equal(trainer.currentQuestion?._gradingContext?.attemptId, nextLevelBatch.attemptId, trainer.error);
    await act(async () => { await trainer.submitAnswer('call'); });
    await act(async () => { await trainer.nextQuestion(); });
    assert.equal(trainer.questionNumber, 2);
    assert.equal(nextLevelAnswers.length, 1);
    const requestsBeforeReload = requests.length;
    await unmount();
    await mount(); // The catalog launch URL still names level 1.
    assert.deepEqual(requests.slice(requestsBeforeReload), ['/api/training/resume-attempt']);
    assert.equal(trainer.level, 2, trainer.error);
    assert.equal(trainer.questionNumber, 2);
    assert.equal(trainer.handHistory.length, 1);
    assert.equal(trainer.correctCount, 1);
    assert.equal(trainer.currentQuestion?.id, 'level-2-spot-2');
    assert.equal(trainer.currentQuestion?._gradingContext?.attemptId, nextLevelBatch.attemptId);
    assert.equal(trainer.trainingSessionId, nextLevelBatch.sessionId);
    assert.equal(requests.filter(url => url.endsWith('batch-preload')).length, 2, 'one attempt per level');
  }
});

test('catalog recovery follows the recorded street and preserves the saved opening decisions', async (t) => {
  const { randomUUID } = await import('node:crypto');
  const gameId = 'cash-001';
  const attemptId = randomUUID();
  const sessionId = 'session-' + randomUUID();
  const session = {
    success: true, gameId, attemptId, sessionId, level: 1, sessionKind: 'campaign',
    practiceOnly: false, difficultyMode: 'simple', targetHands: 20,
  };
  const board = ['Qh', '7d', '2c', '9s', '4h'];
  function makeQuestion(handOrdinal, decisionOrdinal, street) {
    const boardCards = board.slice(0, { flop: 3, turn: 4, river: 5 }[street]);
    const pot = { flop: 6, turn: 12, river: 24 }[street];
    return {
      id: 'hand-' + handOrdinal + '-' + street, question: 'Choose a size.',
      options: [{ id: 'b50', text: 'Bet' }, { id: 'x', text: 'Check' }],
      policyChecksum: 'a'.repeat(64), street, heroHand: 'AKs', heroCards: ['As', 'Ks'], boardCards,
      scenario: { street, board: boardCards.join(' '), boardCards, heroHand: 'AKs', heroCards: ['As', 'Ks'],
        pot, stackDepth: 100, heroPosition: 'BTN', villainPosition: 'BB' },
      _gradingContext: {
        attemptId, sessionId, sessionKind: 'campaign', sessionTargetHands: 20, handOrdinal, decisionOrdinal,
        countsTowardCompletion: decisionOrdinal === 1, practiceOnly: false, difficultyMode: 'simple',
        snapshotKey: (handOrdinal * 10 + decisionOrdinal).toString(16).padStart(64, '0'),
        receipt: 'signed-street-' + handOrdinal + '-' + decisionOrdinal, submissionId: randomUUID(),
        expiresAt: new Date(Date.now() + 3600000).toISOString(),
      },
    };
  }
  const openings = Array.from({ length: 20 }, (_, index) => makeQuestion(index + 1, 1, 'flop'));
  const flop = openings[0];
  const turn = makeQuestion(1, 2, 'turn');
  function answer(question) {
    const { handOrdinal, decisionOrdinal } = question._gradingContext;
    return { handOrdinal, decisionOrdinal, questionId: question.id, answerId: 'b50', street: question.street,
      isCorrect: true, classification: 'best', countsTowardCompletion: decisionOrdinal === 1 };
  }
  const requests = [];
  let scenario = 'earlier';
  const auth = {
    getAuthUser: () => ({ id: 'street-player' }),
    async authedFetch(url, init) {
      const { pathname } = new URL(url, 'https://fixture.invalid');
      const body = init?.body ? JSON.parse(init.body) : {};
      requests.push(pathname);
      if (pathname === '/api/training/batch-preload') return Response.json({ ...session, questions: openings });
      if (pathname === '/api/training/resume-attempt') {
        assert.deepEqual(body, { attemptId, gameId, sessionId });
        if (scenario === 'earlier') {
          return Response.json({ ...session, state: 'open', answeredHands: 2, nextHandOrdinal: 3,
            answers: [answer(flop), answer(turn), answer(openings[1])], questions: openings.slice(2) });
        }
        return Response.json({
          ...session, state: 'open', answeredHands: 1, nextHandOrdinal: 2, answers: [answer(flop)],
          questions: openings.slice(1),
          continuation: {
            parents: [{ question: flop, actionId: 'b50', sourceAction: 'b50', incrementBb: 3 }],
            hasPendingSlot: scenario === 'pending' || scenario === 'missing-issued',
          },
        });
      }
      if (pathname === '/api/training/next-street') {
        assert.deepEqual(body, { gradingReceipt: flop._gradingContext.receipt });
        if (scenario === 'no-solver-line' || scenario === 'missing-issued') {
          return Response.json({ success: false, code: 'TRAINING_CONTINUATION_SOLVER_MISS' }, { status: 404 });
        }
        return Response.json({
          ...session, question: turn, street: 'turn', boardCards: turn.boardCards, newCard: '9s',
        });
      }
      if (pathname === '/api/training/record-question' && scenario === 'pending') {
        assert.equal(body.submissionId, turn._gradingContext.submissionId);
        assert.equal(body.decisionOrdinal, 2);
        return Response.json({
          ...turn._gradingContext, success: true, evidence: { isCorrect: true, classification: 'best' },
          feedback: { correctAnswer: 'x', explanation: 'The turn decision has been recorded.' },
        });
      }
      throw new Error('Recovery must not grade or settle an existing decision: ' + pathname);
    },
  };
  let trainer;
  const { act, mount, unmount } = await createMountedTrainer(
    t, auth, [gameId, 'PIO', 1, { configType: 'catalog-preset' }, sessionId], value => { trainer = value; },
  );
  await mount();
  assert.equal(trainer.currentQuestion?.id, flop.id, trainer.error);

  for (scenario of ['earlier', 'pending', 'unissued', 'no-solver-line', 'missing-issued']) {
    await unmount();
    requests.length = 0;
    await mount();
    assert.deepEqual(requests, scenario === 'earlier' ? ['/api/training/resume-attempt']
      : ['/api/training/resume-attempt', '/api/training/next-street']);
    if (scenario === 'missing-issued') {
      assert.ok(trainer.error, 'a missing previously issued street cannot silently skip to a later hand');
      assert.equal(trainer.currentQuestion, null);
      continue;
    }
    assert.equal(trainer.error, null);
    assert.equal(trainer.trainingSessionId, sessionId);
    assert.equal(trainer.gameComplete, false);
    assert.equal(trainer.correctCount, scenario === 'earlier' ? 2 : 1);
    if (scenario === 'earlier') {
      assert.equal(trainer.handHistory.length, 3, 'the earlier child decision remains in review');
      assert.equal(trainer.questionNumber, 3);
      assert.equal(trainer.currentQuestion.id, openings[2].id);
    } else if (scenario === 'no-solver-line') {
      assert.equal(trainer.questionNumber, 2);
      assert.equal(trainer.currentQuestion.id, openings[1].id);
    } else {
      assert.equal(trainer.questionNumber, 1);
      assert.equal(trainer.currentQuestion.id, turn.id);
      assert.equal(trainer.currentQuestion._gradingContext.submissionId, turn._gradingContext.submissionId);
      assert.equal(trainer.currentStreet, 'turn');
      assert.equal(trainer.showFeedback, false);
      if (scenario === 'pending') {
        await act(async () => { await trainer.submitAnswer('x'); });
        assert.equal(trainer.showFeedback, true, trainer.answerSaveError);
        await act(async () => { await trainer.nextQuestion(); });
        assert.equal(trainer.questionNumber, 2, trainer.transitionError?.message);
        assert.equal(trainer.currentQuestion?.id, openings[1].id);
        assert.equal(trainer.correctCount, 1, 'the turn decision cannot credit another opening hand');
        assert.deepEqual(requests, ['/api/training/resume-attempt', '/api/training/next-street', '/api/training/record-question']);
      }
    }
  }
});
