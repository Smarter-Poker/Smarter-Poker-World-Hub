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
