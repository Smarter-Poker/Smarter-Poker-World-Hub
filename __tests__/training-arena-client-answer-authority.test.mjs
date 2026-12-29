import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = process.cwd();
const read = (relativePath) => fs.readFileSync(path.join(ROOT, relativePath), 'utf8');

async function loadPsychologyPresentation() {
  process.env.NODE_ENV = 'test';
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const React = require('react');
  const { act, create } = require('react-test-renderer');
  const presentation = await import('../src/lib/training/questionPresentation.mjs');
  const prompt = await import('../src/lib/training/formatQuestionPrompt.mjs');
  const themeCalls = [];
  const theme = {
    getClubArenaTheme: () => ({ feltUrl: '/recorded-theme.webp', fromCache: true }),
    readCachedArenaAvatar: () => null,
    fetchClubArenaThemeFromSupabase: async () => { themeCalls.push('theme'); return null; },
    fetchClubArenaAvatarFromSupabase: async () => { themeCalls.push('avatar'); return null; },
    onClubArenaThemeChange: () => () => {},
  };
  const compile = (filename, deps) => {
    const compiled = require('esbuild').transformSync(read(filename), { loader: 'jsx', format: 'cjs' }).code;
    const loaded = { exports: {} };
    Function('require', 'module', 'exports', compiled)(name => deps[name] ?? require(name), loaded, loaded.exports);
    return loaded.exports;
  };
  const Card = compile('src/components/training/GTOQuestionCard.jsx', {
    react: React,
    'framer-motion': { motion: { div: 'div' }, AnimatePresence: React.Fragment, useReducedMotion: () => true },
    '../../contexts/TrainingSettingsContext': { useTrainingSettings: () => ({ viewMode: 'standard' }) },
    '../../utils/formatScenario': compile('src/utils/formatScenario.js', {}),
    '../../lib/training/formatQuestionPrompt.mjs': prompt,
    '../../lib/training/questionPresentation.mjs': presentation,
    '../../lib/training/catalogPortuguese.mjs': await import('../src/lib/training/catalogPortuguese.mjs'),
    '../../lib/training/catalogCoach.mjs': await import('../src/lib/training/catalogCoach.mjs'),
    './TrainingQuestionReport': props => React.createElement('button', { 'data-report-question': props.question }, 'Report Question'),
  }).default;
  const Psychology = compile('src/components/training/games/PsychologyTiltControlUI.jsx', {
    react: React,
    '../GTOQuestionCard': Card,
    '../../poker/PlayingCard': compile('src/components/poker/PlayingCard.jsx', { react: React }).default,
    '../../../lib/clubArenaTheme': theme,
    '../../../lib/training/questionPresentation.mjs': presentation,
    '../../../lib/training/lessonLanguage.mjs': await import('../src/lib/training/lessonLanguage.mjs'),
    '../../../lib/training/catalogPortuguese.mjs': await import('../src/lib/training/catalogPortuguese.mjs'),
  }).default;
  const Router = compile('src/components/training/GameUIRouter.jsx', {
    react: React,
    './games/PsychologyTiltControlUI': Psychology,
    './games/UniversalDynamicTable': () => React.createElement('div', { 'data-dynamic-table': 'true' }),
  }).default;
  return { React, act, create, Psychology, Router, themeCalls };
}

const standalonePsychologyQuestion = () => ({
  id: 'standalone-concept-fixture',
  _gradingContext: { submissionId: 'recorded-concept-decision' },
  question: 'How does a well-defined stop-loss interact with a night of coolers?',
  scenario: {
    isPsychology: true,
    description: 'Your stop-loss is three buy-ins and you have lost exactly three, all as a large favourite.',
    action: '',
    context: '',
  },
  options: [
    { id: 'follow-plan', text: 'Follow the limit you set before play.' },
    { id: 'increase-limit', text: 'Increase the limit for this session.' },
    { id: 'chase-result', text: 'Keep playing until you recover the losses.' },
    { id: 'change-game', text: 'Move up in stakes to recover more quickly.' },
  ],
});

const renderedText = node => typeof node === 'string' || typeof node === 'number'
  ? String(node) : (node?.children || []).map(renderedText).join(' ');

test('standalone psychology presents the authored vignette and four choices without inventing a hand', async (t) => {
  const { React, act, create, Psychology, themeCalls } = await loadPsychologyPresentation();
  const question = standalonePsychologyQuestion();
  const original = JSON.stringify(question);
  const submitted = [];
  let exits = 0;
  let view;
  t.after(() => { if (view) act(() => view.unmount()); });
  act(() => { view = create(React.createElement(Psychology, {
    gameId: 'psy-003', gameName: 'Cooler Cage', question,
    questionNumber: 1, totalQuestions: 20,
    onAnswer: id => submitted.push(id), onExit: () => { exits += 1; },
  })); });
  assert.equal(view.root.findAllByProps({ 'data-club-arena-table-stage': 'true' }).length, 0,
    'a concept without recorded hand data must not acquire a sample table');
  assert.equal(view.root.findAllByType('img').length, 0, 'no fictional seats, dealer or cards');
  assert.doesNotMatch(renderedText(view.toJSON()), /\b(?:POT|BB|BTN|CO|6-Max Cash)\b/);
  assert.ok(renderedText(view.toJSON()).includes(question.scenario.description));
  const choices = view.root.findAllByProps({ 'data-training-answer-option': 'true' });
  assert.equal(choices.length, 4);
  assert.deepEqual(choices.map(node => node.props['data-training-option-id']).sort(), question.options.map(option => option.id).sort());
  for (const choice of choices) {
    const signedOption = question.options.find(option => option.id === choice.props['data-training-option-id']);
    assert.ok(renderedText(choice).includes(signedOption.text));
    assert.ok(Number.parseFloat(choice.props.style.minHeight) >= 44);
  }
  act(() => choices[0].props.onClick());
  assert.deepEqual(submitted, [choices[0].props['data-training-option-id']]);
  const exit = view.root.findByProps({ 'data-psychology-exit-btn': 'true' });
  assert.ok(Number.parseFloat(exit.props.style.minHeight) >= 44);
  act(() => exit.props.onClick());
  assert.equal(exits, 1);
  assert.equal(view.root.findByProps({ role: 'progressbar' }).props['aria-valuenow'], 0);
  assert.equal(JSON.stringify(question), original, 'presentation must not rewrite reviewed content');
  assert.deepEqual(themeCalls, [], 'standalone concepts do not load table or avatar state');
});

test('psychology preserves recorded hand fields and never copies an effective cap into seat balances', async (t) => {
  const { React, act, create, Psychology } = await loadPsychologyPresentation();
  const concept = standalonePsychologyQuestion();
  const question = { ...concept, scenario: {
    ...concept.scenario, heroCards: ['Qc', 'Jh'], board: ['Qh', '8d', '3c'],
    heroPosition: 'HJ', villainPosition: 'BB', pot: 14.5, stackDepth: 100,
    heroStack: 999, villainStack: 999,
    stackVector: [{ position: 'HJ', remainingStackBb: 31.25 }, { position: 'BB', remainingStackBb: 47.5 }],
  } };
  let view;
  t.after(() => { if (view) act(() => view.unmount()); });
  act(() => { view = create(React.createElement(Psychology, { question })); });
  assert.equal(view.root.findAllByProps({ 'data-club-arena-table-stage': 'true' }).length, 1);
  const text = renderedText(view.toJSON()).replace(/\s+/g, ' ');
  assert.match(text, /14\.5 BB/);
  assert.match(text, /31\.25 BB/);
  assert.match(text, /47\.5 BB/);
  assert.doesNotMatch(text, /(?:100|999) BB/);
  const sources = view.root.findAllByType('img').map(img => img.props.src);
  for (const card of ['clubs_q', 'hearts_j', 'hearts_q', 'diamonds_8', 'clubs_3']) {
    assert.ok(sources.includes(`/hub/club-arena/cards/4color/${card}.webp`), `${card} must preserve its recorded suit`);
  }
  act(() => view.update(React.createElement(Psychology, { question: {
    ...concept, scenario: { heroCards: ['Qc', 'Jh'], stackDepth: 100, pot: null, heroStack: null, villainStack: '' },
  } })));
  assert.equal(view.root.findAllByType('img').filter(img => /\/avatars\//.test(img.props.src)).length, 0,
    'a holding alone does not supply seated identities');
  assert.doesNotMatch(renderedText(view.toJSON()), /\b(?:POT|BB|BTN|CO|HJ)\b/);
});

test('psychology suppresses duplicate context and preserves authoritative reveal, pending, retry and next paths', async (t) => {
  const { React, act, create, Psychology } = await loadPsychologyPresentation();
  const question = standalonePsychologyQuestion();
  const calls = [];
  let view;
  const render = (value, props = {}) => React.createElement(Psychology, {
    gameId: 'psy-003', question: value, questionNumber: 2, totalQuestions: 20,
    onAnswer: id => calls.push(['answer', id]), onNextHand: event => calls.push(['next', event]), ...props,
  });
  t.after(() => { if (view) act(() => view.unmount()); });
  act(() => { view = create(render({ ...question, question: `${question.scenario.description} ${question.question}` })); });
  assert.equal(view.root.findAllByProps({ 'data-training-scenario-context': 'true' }).length, 0);
  act(() => view.update(render(question, { answerSaveState: 'saving' })));
  for (const choice of view.root.findAllByProps({ 'data-training-answer-option': 'true' })) {
    assert.equal(choice.props.disabled, true);
    act(() => choice.props.onClick());
  }
  assert.deepEqual(calls, []);
  const reveal = { ...question, selectedAnswer: 'chase-result', correctAnswer: 'follow-plan',
    explanation: 'The stop-loss was agreed before the session, so follow the recorded plan.' };
  act(() => view.update(render(reveal, { showFeedback: true, feedbackResult: 'wrong' })));
  const verdict = view.root.findByProps({ 'data-training-feedback': 'verdict' });
  assert.equal(verdict.props['data-selected-action'], reveal.selectedAnswer);
  assert.equal(verdict.props['data-correct-action'], reveal.correctAnswer);
  assert.ok(renderedText(verdict).includes(reveal.explanation));
  assert.doesNotMatch(renderedText(verdict), /\b(?:EV|GTO|solver|equity|BB)\b/i);
  assert.equal(view.root.findByProps({ role: 'progressbar' }).props['aria-valuenow'], 10);
  assert.equal(view.root.findByProps({ 'data-report-question': reveal }).props['data-report-question'], reveal);
  act(() => view.root.findByProps({ 'data-training-next-decision': true }).props.onClick());
  act(() => view.root.findByProps({ 'data-replay-current-hand': 'true' }).props.onClick());
  assert.equal(calls[0][0], 'next');
  assert.deepEqual(calls[1], ['next', { retry: true, retryQuestion: reveal }]);
});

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
  const presentationMod = await import('../src/lib/training/questionPresentation.mjs');
  const deps = {
    react: React,
    'framer-motion': { motion: { div: 'div' }, AnimatePresence: React.Fragment, useReducedMotion: () => true },
    '../../contexts/TrainingSettingsContext': { useTrainingSettings: () => ({ viewMode: 'standard' }) },
    '../../utils/formatScenario': { formatScenario: () => '' },
    '../../lib/training/formatQuestionPrompt.mjs': formatPromptMod,
    '../../lib/training/questionPresentation.mjs': presentationMod,
    '../../lib/training/catalogPortuguese.mjs': await import('../src/lib/training/catalogPortuguese.mjs'),
    '../../lib/training/catalogCoach.mjs': await import('../src/lib/training/catalogCoach.mjs'),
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

test('Combo Counting routes to the exact card prompt, preserves shuffled IDs and reveals the breakdown only after grading', async t => {
  const { React, act, create, Router, themeCalls } = await loadPsychologyPresentation();
  const { buildComboArithmeticQuestion } = await import('../src/lib/training/comboArithmetic.mjs');
  const { correctAnswer, correctAnswerText, explanation, ...question } = buildComboArithmeticQuestion(55);
  const selected = [];
  const props = { gameId: 'adv-013', gameName: 'Combo Counting', level: 1, questionNumber: 1,
    totalQuestions: 20, question, onAnswer: id => selected.push(id), onNextHand() {} };
  let tree;
  t.after(() => { if (tree) act(() => tree.unmount()); });
  act(() => { tree = create(React.createElement(Router, props)); });
  const text = renderedText(tree.root);
  const card = tree.root.findByProps({ 'data-training-question-card': 'true' });
  assert.ok(question.id);
  assert.equal(card.props['data-training-question-id'], question.id);
  const visiblePrompt = card.findByProps({ 'data-training-question-text': 'true' });
  assert.equal(renderedText(visiblePrompt).trim(), (await import('../src/lib/training/formatQuestionPrompt.mjs')).formatTrainingQuestionPrompt(question.question));
  assert.match(text, /You Have 8h 8d. The Board Is As 8c 7d 6s 2c/);
  assert.ok(text.includes('{88, 77, T9s, 98s, 87s}'));
  assert.doesNotMatch(text, /88 \(0\)|solver|GTO|\bEV\b|100BB/i);
  const choices = tree.root.findAllByProps({ 'data-training-answer-option': 'true' });
  assert.equal(choices.length, 4);
  const chosen = choices.find(button => renderedText(button).includes(correctAnswerText));
  act(() => chosen.props.onClick());
  assert.deepEqual(selected, [correctAnswer]);
  act(() => tree.update(React.createElement(Router, { ...props, showFeedback: true, feedbackResult: 'correct',
    question: { ...question, correctAnswer, selectedAnswer: correctAnswer, explanation } })));
  assert.ok(renderedText(tree.root).includes(explanation));
  assert.equal(tree.root.findByProps({ role: 'progressbar' }).props['aria-valuenow'], 5);
  assert.deepEqual(themeCalls, []);
  act(() => tree.update(React.createElement(Router, { ...props, question: { scenario: {} } })));
  assert.equal(tree.root.findAllByProps({ 'data-dynamic-table': 'true' }).length, 1);
});

for (const slot of [0, 59]) test('EV Calculations ' + slot + ' shows the pot before the bet, preserves shuffled IDs and reveals the breakdown only after grading', async t => {
  const { React, act, create, Router, themeCalls } = await loadPsychologyPresentation();
  const { buildEvArithmeticQuestion } = await import('../src/lib/training/evArithmetic.mjs');
  const { correctAnswer, correctAnswerText, explanation, ...question } = buildEvArithmeticQuestion(slot);
  const selected = [];
  const props = { gameId: 'adv-006', gameName: 'EV Calculations', level: 1, questionNumber: 1,
    totalQuestions: 20, question, onAnswer: id => selected.push(id), onNextHand() {} };
  let tree;
  t.after(() => { if (tree) act(() => tree.unmount()); });
  act(() => { tree = create(React.createElement(Router, props)); });
  const text = renderedText(tree.root);
  const card = tree.root.findByProps({ 'data-training-question-card': 'true' });
  assert.ok(question.id);
  assert.equal(card.props['data-training-question-id'], question.id);
  const visiblePrompt = card.findByProps({ 'data-training-question-text': 'true' });
  assert.equal(renderedText(visiblePrompt).trim(), (await import('../src/lib/training/formatQuestionPrompt.mjs')).formatTrainingQuestionPrompt(question.question));
  assert.match(text, /Heads-Up On The River With No Rake/);
  assert.ok(!text.includes(explanation));
  assert.doesNotMatch(text, /AKs = Suited|solver|GTO|100BB/i);
  const choices = tree.root.findAllByProps({ 'data-training-answer-option': 'true' });
  assert.equal(choices.length, 4);
  const chosen = choices.find(button => renderedText(button).includes(correctAnswerText));
  act(() => chosen.props.onClick());
  assert.deepEqual(selected, [correctAnswer]);
  act(() => tree.update(React.createElement(Router, { ...props, showFeedback: true, feedbackResult: 'correct',
    question: { ...question, correctAnswer, selectedAnswer: correctAnswer, explanation } })));
  assert.ok(renderedText(tree.root).includes(explanation));
  assert.equal(tree.root.findByProps({ role: 'progressbar' }).props['aria-valuenow'], 5);
  assert.deepEqual(themeCalls, []);
  act(() => tree.update(React.createElement(Router, { ...props, question: { scenario: {} } })));
  assert.equal(tree.root.findAllByProps({ 'data-dynamic-table': 'true' }).length, 1);
});

test('submitted concept choices stay stable on refresh but vary across signed attempts', async t => {
  const { React, act, create, Router } = await loadPsychologyPresentation();
  const { getPsychologyQuestions } = await import('../src/data/psychologyQuestionBank.js');
  let tree;
  t.after(() => { if (tree) act(() => tree.unmount()); });
  for (const gameId of ['psy-011', 'psy-014', 'psy-015', 'psy-019', 'psy-020']) {
    const [raw] = getPsychologyQuestions(gameId, 1, 1);
    const orders = new Set();
    for (let i = 0; i < 12; i++) {
      const question = {
        id: raw.id, gameId, question: raw.question, scenario: raw.scenario, options: raw.options,
        _gradingContext: { submissionId: 'signed-attempt-' + i },
      };
      const submitted = [];
      const props = { question, gameId, level: 1, questionNumber: 1, totalQuestions: 20,
        onAnswer: id => submitted.push(id) };
      const render = () => {
        act(() => {
          const element = React.createElement(Router, { ...props, question: structuredClone(question) });
          if (!tree) tree = create(element);
          else tree.update(element);
        });
        const choices = tree.root.findAllByProps({ 'data-training-answer-option': 'true' });
        assert.equal(choices.length, 4);
        const order = choices.map(button => button.props['data-training-option-id']);
        assert.deepEqual([...order].sort(), ['a', 'b', 'c', 'd']);
        choices.forEach((button, index) => {
          const original = raw.options.find(option => option.id === order[index]);
          assert.ok(renderedText(button).includes(original.text));
        });
        return order.join('');
      };
      const first = render();
      assert.equal(render(), first);
      orders.add(first);
      const chosen = tree.root.findByProps({ 'data-training-option-id': raw.correctAnswer });
      act(() => chosen.props.onClick());
      assert.deepEqual(submitted, [raw.correctAnswer]);
    }
    assert.ok(orders.size >= 4, gameId + ' varies first-question layout across sessions');
  }
});

test('Suit & Blocker Lab shows the signed flop and two alternatives with numeric keys and submits only the chosen id', async t => {
  const { React, act, create, Router } = await loadPsychologyPresentation();
  const { buildSuitComparisonQuestion } = await import('../src/lib/training/suitComparison.mjs');
  const submitted = [];
  let view;
  t.after(() => { if (view) act(() => view.unmount()); });
  for (const slot of [0, 8, 29]) {
    const { correctAnswer, correctAnswerText, explanation, ...question } = buildSuitComparisonQuestion(slot);
    question._gradingContext = { submissionId: 'comparison-' + slot };
    const element = React.createElement(Router, {
      gameId: question.gameId, question, level: 1, questionNumber: slot + 1, totalQuestions: 30,
      onAnswer: id => submitted.push(id),
    });
    act(() => { if (view) view.update(element); else view = create(element); });
    const groups = view.root.findAll(n => Boolean(n.props['data-comparison-cards']));
    assert.deepEqual(groups.map(n => n.props['data-comparison-cards']),
      [question.scenario.flopText, question.scenario.holdingA, question.scenario.holdingB]);
    assert.deepEqual(groups.map(n => n.findAllByType('img').length), [3,2,2]);
    assert.equal(view.root.findByProps({'data-training-question-text':'true'}).children[0], question.question);
    assert.ok(!renderedText(view.toJSON()).includes(explanation));
    const buttons = view.root.findAllByProps({'data-training-answer-option':'true'});
    assert.equal(buttons.length, 4);
    buttons.forEach((button,i) => assert.ok(renderedText(button).startsWith(String(i + 1))));
    const selected = buttons.find(node => renderedText(node).includes(correctAnswerText));
    act(() => selected.props.onClick());
    assert.equal(submitted.at(-1), correctAnswer);
  }
});

test('every math lesson renders all three prompt types, submits shuffled IDs and reveals reviewed coaching', async t => {
  const { React, act, create, Router, themeCalls } = await loadPsychologyPresentation();
  const { buildCatalogExercise, lessons } = await import('../src/lib/training/catalogExercises.mjs');
  let view;
  t.after(() => { if (view) act(() => view.unmount()); });
  for (const gameId of Object.keys(lessons)) {
    for (const slot of [0, 1, 2]) {
      const full = buildCatalogExercise(gameId, slot);
      const { correctAnswer, correctAnswerText, explanation, ...question } = full;
      question._gradingContext = { submissionId: 'test-' + full.id };
      const submitted = [];
      const props = { gameId, question, level: 1, questionNumber: slot + 1,
        totalQuestions: 20, onAnswer: id => submitted.push(id) };
      const element = React.createElement(Router, props);
      act(() => { if (view) view.update(element); else view = create(element); });
      assert.equal(view.root.findAllByProps({ 'data-club-arena-table-stage': 'true' }).length, 0);
      assert.equal(view.root.findByProps({ 'data-training-question-text': 'true' }).children[0], question.question);
      assert.ok(!renderedText(view.toJSON()).includes(explanation));
      const choices = view.root.findAllByProps({ 'data-training-answer-option': 'true' });
      assert.equal(choices.length, 4);
      const selected = choices[slot];
      const id = selected.props['data-training-option-id'];
      assert.equal(selected.children.at(-1).children[0], question.options.find(o => o.id === id).text);
      act(() => selected.props.onClick());
      assert.deepEqual(submitted, [id]);
      act(() => view.update(React.createElement(Router, { ...props, showFeedback: true,
        feedbackResult: id === correctAnswer ? 'correct' : 'incorrect',
        question: { ...question, correctAnswer, correctAnswerText, explanation } })));
      const verdict = view.root.findByProps({ 'data-training-feedback': 'verdict' });
      assert.equal(verdict.props['data-correct-action'], correctAnswer);
      assert.equal(verdict.props['data-selected-action'], id);
      assert.equal(verdict.findByProps({ 'data-training-feedback': 'explanation' }).children[0], explanation);
    }
  }
  assert.deepEqual(themeCalls, []);
});


test('every catalog exercise has a teaching cue only after the matching reveal', async () => {
  const { lessons, buildCatalogExercise } = await import('../src/lib/training/catalogExercises.mjs');
  const { catalogCoach } = await import('../src/lib/training/catalogCoach.mjs');
  for (const gameId of Object.keys(lessons)) {
    for (let slot = 0; slot < 30; slot += 1) {
      const question = buildCatalogExercise(gameId, slot);
      const result = catalogCoach(gameId, question, question.correctAnswer);
      assert.ok(result?.method && result.reminder, question.id);
      assert.equal(result.comparison, null);
      assert.equal(catalogCoach(gameId, { ...question, correctAnswer: null }), null);
      assert.equal(catalogCoach(gameId, { ...question, explanation: 'Stale Answer' }), null);
      assert.equal(catalogCoach(gameId, { ...question, id: question.id.replace('_v1', '_v2') }), null);
      assert.equal(catalogCoach('psy-001', question), null);
      for (const option of question.options) {
        const { comparison } = catalogCoach(gameId, question, option.id);
        if (comparison) {
          assert.deepEqual(comparison.map(row => row.label), [option.text, question.correctAnswerText]);
          assert.ok(comparison.every(row => row.value >= 0 && row.value <= 100));
        }
      }
    }
  }
});

test('cash and tournament math feedback preserves server text and clears the optional review on retry', async (t) => {
  const { React, act, create, Router } = await loadPsychologyPresentation();
  const { buildCatalogExercise } = await import('../src/lib/training/catalogExercises.mjs');
  let view;
  t.after(() => { if (view) act(() => view.unmount()); });
  for (const [gameId, method] of [['cash-001', 'Small Blind'], ['mtt-001', 'Call ÷ Final Pot']]) {
    const question = buildCatalogExercise(gameId, 0);
    const selected = question.options.find(option => option.id !== question.correctAnswer);
    const render = (revealed) => React.createElement(Router, {
      gameId, question: revealed ? { ...question, selectedAnswer: selected.id } : question,
      showFeedback: revealed, feedbackResult: revealed ? 'wrong' : null,
    });
    const review = () => view.root.findAllByProps({ 'data-training-math-review': 'true' });
    act(() => { view = create(render(false)); });
    assert.equal(review().length, 0);
    act(() => view.update(render(true)));
    assert.equal(review().length, 1);
    assert.equal(review()[0].type, 'details');
    assert.ok(renderedText(review()[0]).includes(method));
    assert.equal(view.root.findByProps({ 'data-training-feedback': 'explanation' }).children.join(''), question.explanation);
    if (gameId === 'mtt-001') {
      assert.ok(renderedText(review()[0]).includes(selected.text));
      assert.ok(renderedText(review()[0]).includes('20%'));
    }
    act(() => view.update(render(false)));
    assert.equal(review().length, 0);
    act(() => view.unmount());
  }
});

test('Portuguese presentation preserves all 2,400 exercise inputs and only translates a supplied result', async () => {
  const { lessons, buildCatalogExercise } = await import('../src/lib/training/catalogExercises.mjs');
  const { catalogCoach } = await import('../src/lib/training/catalogCoach.mjs');
  const { portugueseCatalog, portugueseOption, portugueseMethod, portugueseExplanation } =
    await import('../src/lib/training/catalogPortuguese.mjs');
  const numbers = text => text.replace(/(\d),(\d)/g, '$1.$2').match(/-?\d+(?:\.\d+)?%?/g);
  let count = 0;
  for (const [id, [title]] of Object.entries(lessons)) {
    for (let slot = 0; slot < 30; slot++) {
      const full = buildCatalogExercise(id, slot);
      const { correctAnswer, correctAnswerText, explanation, ...question } = full;
      const localized = portugueseCatalog(id, question);
      assert.ok(localized?.title && localized.prompt, full.id);
      assert.deepEqual(Object.keys(localized).sort(), ['prompt', 'title']);
      assert.deepEqual(numbers(localized.prompt), numbers(question.question.slice(title.length + 2)), full.id);
      assert.equal(localized.prompt.includes('Sem comissão nem novas apostas.'), question.question.includes('No Rake Or Further Betting.'));
      assert.equal(localized.prompt.includes('Arredonde para duas casas decimais.'), question.question.includes('Round To Two Decimal Places.'));
      for (const option of question.options) {
        assert.deepEqual(numbers(portugueseOption(option.text)), numbers(option.text), full.id);
      }
      assert.equal(portugueseExplanation(question.explanation), null);
      assert.equal(catalogCoach(id, question, correctAnswer), null);
      assert.ok(portugueseMethod(catalogCoach(id, full, correctAnswer).method)?.reminder, full.id);
      const translated = portugueseExplanation(explanation);
      assert.ok(translated?.endsWith(' Resultado = ' + portugueseOption(correctAnswerText) + '.'), full.id);
      assert.deepEqual(numbers(translated), numbers(explanation), full.id);
      count++;
    }
  }
  assert.equal(count, 2400);
  const q = buildCatalogExercise('cash-003', 0);
  assert.equal(portugueseCatalog('cash-003', { ...q, question: q.question + ' Other assumption.' }), null);
  assert.equal(portugueseCatalog('cash-003', { ...q, scenario: {isConceptQuestion: true} }), null);
  assert.equal(portugueseCatalog('mtt-001', q), null);
  assert.equal(portugueseOption('Bet 20'), null);
});

test('Portuguese rendering never changes signed option labels, selected IDs, reports or replay', async t => {
  const { React, act, create, Router } = await loadPsychologyPresentation();
  const { buildCatalogExercise } = await import('../src/lib/training/catalogExercises.mjs');
  const { portugueseCatalog, portugueseExplanation, portugueseOption } = await import('../src/lib/training/catalogPortuguese.mjs');
  const { languageEvent } = await import('../src/lib/training/lessonLanguage.mjs');
  const previous = globalThis.window;
  globalThis.window = Object.assign(new EventTarget(), { localStorage: { getItem: () => 'pt' } });
  let view;
  t.after(() => {
    if (view) act(() => view.unmount());
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  });
  const gameId = 'mtt-003';
  const full = buildCatalogExercise(gameId, 2);
  const { correctAnswer, correctAnswerText, explanation, ...question } = full;
  question._gradingContext = { submissionId: 'pt-example', receipt: 'unchanged' };
  const original = structuredClone(question);
  const submitted = [];
  const props = { gameId, question, onAnswer: id => submitted.push(id), onNextHand: next => submitted.push(next) };
  act(() => { view = create(React.createElement(Router, props)); });
  const displayed = () => view.root.findByProps({ 'data-training-question-text': 'true' }).children[0];
  const buttons = () => view.root.findAllByProps({ 'data-training-answer-option': 'true' });
  const orderedIds = () => buttons().map(b => b.props['data-training-option-id']);
  const order = orderedIds();
  assert.equal(displayed(), portugueseCatalog(gameId, question).prompt);
  assert.equal(view.root.findAllByProps({ 'data-training-feedback': 'explanation' }).length, 0);
  const setLanguage = detail => act(() => { window.dispatchEvent(Object.assign(new Event(languageEvent), { detail })); });
  setLanguage('en');
  assert.equal(displayed(), question.question);
  assert.deepEqual(orderedIds(), order);
  setLanguage('pt');
  const choice = buttons()[2];
  assert.equal(choice.children.at(-1).children[0], portugueseOption(question.options.find(o => o.id === order[2]).text));
  act(() => choice.props.onClick());
  assert.deepEqual(submitted, [order[2]]);
  assert.deepEqual(question, original);
  const revealed = { ...question, correctAnswer, correctAnswerText, explanation };
  act(() => view.update(React.createElement(Router, { ...props, showFeedback: true,
    feedbackResult: correctAnswer === order[2] ? 'correct' : 'incorrect', question: revealed })));
  assert.equal(view.root.findByProps({ 'data-training-feedback': 'explanation' }).children[0], portugueseExplanation(explanation));
  assert.equal(view.root.findByProps({ 'data-report-question': revealed }).props['data-report-question'], revealed);
  act(() => view.root.findByProps({ 'data-replay-current-hand': 'true' }).props.onClick());
  assert.equal(submitted[1].retryQuestion, revealed);
});

test('a translated psychology scenario keeps the original option mapping and waits for server review', async t => {
  const { React, act, create, Router } = await loadPsychologyPresentation();
  const { getPsychologyQuestions } = await import('../src/data/psychologyQuestionBank.js');
  const { withPortugueseText, portugueseReview } = await import('../src/lib/training/psychologyPortuguese.server.mjs');
  const { toPublicTrainingQuestion } = await import('../src/lib/training/gradingReceipt.mjs');
  const previous = globalThis.window;
  globalThis.window = Object.assign(new EventTarget(), { localStorage: { getItem: () => 'pt' } });
  let view;
  t.after(() => {
    if (view) act(() => view.unmount());
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  });
  const gameId = 'psy-001';
  const [raw] = getPsychologyQuestions(gameId, 1, 1, []);
  const question = withPortugueseText(toPublicTrainingQuestion(raw));
  question._gradingContext = { submissionId: 'pt-psychology', receipt: 'unchanged' };
  const submitted = [];
  const props = { gameId, question, onAnswer: id => submitted.push(id) };
  act(() => { view = create(React.createElement(Router, props)); });
  assert.equal(view.root.findByProps({ 'data-training-question-text': 'true' }).children[0], question.ptText.prompt);
  assert.equal(view.root.findByProps({ 'data-training-scenario-context': 'true' }).children[0], question.ptText.context);
  assert.equal(view.root.findAllByProps({ 'data-training-feedback': 'explanation' }).length, 0);
  const buttons = view.root.findAllByProps({ 'data-training-answer-option': 'true' });
  assert.equal(buttons.length, 4);
  for (const button of buttons) {
    const index = question.options.findIndex(option => option.id === button.props['data-training-option-id']);
    assert.equal(button.children.at(-1).children[0], question.ptText.labels[index]);
  }
  act(() => buttons[1].props.onClick());
  assert.deepEqual(submitted, [buttons[1].props['data-training-option-id']]);
  const revealed = { ...question, ...portugueseReview(raw), correctAnswer: raw.correctAnswer, explanation: raw.explanation };
  act(() => view.update(React.createElement(Router, { ...props, showFeedback: true,
    feedbackResult: submitted[0] === raw.correctAnswer ? 'correct' : 'incorrect', question: revealed })));
  assert.equal(view.root.findByProps({ 'data-training-feedback': 'explanation' }).children[0], revealed.ptReview);
});

test('Portuguese mistake replay uses released labels and preserves English IDs and EV evidence', async () => {
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const React = require('react');
  const { renderToStaticMarkup } = require('react-dom/server');
  const deps = {
    react: React,
    '../../../lib/training/flopPortuguese.mjs': await import('../src/lib/training/flopPortuguese.mjs'),
    '../../../lib/format/countLabel.mjs': await import('../src/lib/format/countLabel.mjs'),
  };
  const module = { exports: {} };
  const code = require('esbuild').transformSync(read('src/components/training/games/ArenaMistakeReviewModal.jsx'),
    { loader: 'jsx', format: 'cjs' }).code;
  Function('require', 'module', 'exports', code)(key => deps[key], module, module.exports);
  const hand = Object.freeze({ selectedAnswer: 'x', correctAnswer: 'b', selectedLabel: 'Check',
    correctLabel: 'Bet 2.5 BB (50% Pot)', evLossMeasured: false, evLoss: 9 });
  const render = (pt, currentIndex) => renderToStaticMarkup(React.createElement(module.exports.default,
    { open: true, pt, currentIndex, mistakes: [hand, { ...hand, evLossMeasured: true }] }));
  const first = render(true, 0);
  assert.match(first, /Revisão de erros · 1 \/ 2/);
  assert.match(first, /Sua ação: Dar check/);
  assert.match(first, /Resposta revisada: Apostar 2,5 BB \(50% do pote\)/);
  assert.match(first, /EV não medido/);
  assert.doesNotMatch(first, /9\.00 BB/);
  assert.match(first, /Anterior.*Próxima.*Fechar/);
  assert.match(render(true, 1), /-9\.00 BB/);
  assert.match(render(false, 0), /Your Action: x.*Correct Action: b.*EV Unmeasured/);
  const table = read('src/components/training/games/UniversalDynamicTable.jsx');
  assert.match(table, /<ArenaMistakeReviewModal\s+open=\{showMistakeReview\}\s+pt=\{lessonLanguage === 'pt'\}/);
  const arena = read('src/components/training/GodModeArena.jsx');
  assert.match(arena, /Acertos: \{correctCount\} de \{effectiveTotalGraded\}/);
  assert.match(arena, /onClick=\{handleRestartLevel\}[\s\S]*?pt \? 'Jogar de novo' : 'Play Again'/);
});
