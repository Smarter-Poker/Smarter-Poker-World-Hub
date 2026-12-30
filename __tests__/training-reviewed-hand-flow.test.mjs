import * as catalogLessons from '../src/lib/training/catalogLessons.mjs';
import * as pioGameIds from '../src/lib/training/pioV31GameIds.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { exactTrainingCards, reviewedHandPresentation, flopFrequencyFeedback, FLOP_FREQUENCY_LABELS } from '../src/lib/training/reviewedHandPresentation.mjs';

function hand(overrides = {}) {
  return {
    id: 'ui-only-fixture',
    heroCards: ['Kc', '6c'],
    boardCards: ['Ks', '5d', '4c'],
    options: [
      { id: 'f', text: 'Fold' },
      { id: 'c', text: 'Call 5 BB' },
      { id: 'r', text: 'Raise To 12.5 BB' },
      { id: 'a', text: 'All-In' },
    ],
    _gradingContext: { attemptId: 'isolated-ui-attempt', snapshotKey: 'isolated-ui-snapshot' },
    scenario: {
      street: 'flop', solverTableExplicit: true,
      heroStack: 22, villainStack: 35, pot: 6,
      heroCommittedTotal: 2.5, villainCommittedTotal: 7.5, toCall: 5,
      heroPosition: 'BTN', villainPosition: 'BB',
    },
    ...overrides,
  };
}

test('card parsing accepts exact holdings and never invents cards from shorthand or invalid input', () => {
  assert.deepEqual(exactTrainingCards('Kc6c'), ['Kc', '6c']);
  assert.deepEqual(exactTrainingCards('10h, As'), ['Th', 'As']);
  for (const invalid of ['K6s', '', 'Kc6c garbage', 'ASxx', ['As', null]]) {
    assert.deepEqual(exactTrainingCards(invalid), []);
  }
  assert.equal(reviewedHandPresentation(null).playable, false);
});

test('hand view accounts for committed chips without rewriting the source hand', () => {
  const source = hand();
  const before = structuredClone(source);
  const view = reviewedHandPresentation(source);
  assert.equal(view.playable, true);
  assert.equal(view.livePot, 16);
  assert.equal(view.heroRemaining, 19.5);
  assert.equal(view.villainRemaining, 27.5);
  assert.equal(view.toCall, 5);
  assert.deepEqual(source, before);
});

test('hand view refuses missing, duplicate and contradictory decision data', () => {
  const source = hand();
  const invalid = [
    hand({ options: source.options.slice(0, 3) }),
    hand({ options: [...source.options.slice(0, 3), source.options[0]] }),
    hand({ boardCards: ['Kc', '5d', '4c'] }),
    hand({ boardCards: ['Ks', '5d'] }),
    hand({ _gradingContext: {} }),
    hand({ scenario: { ...source.scenario, heroStack: 1 } }),
    hand({ scenario: { ...source.scenario, villainCommittedTotal: null } }),
    hand({ scenario: { ...source.scenario, pot: undefined } }),
  ];
  for (const candidate of invalid) {
    const view = reviewedHandPresentation(candidate);
    assert.equal(view.playable, false);
    assert.deepEqual(view.options, []);
    assert.equal(view.canContinue, false);
  }
});

test('guided hand continues only after an acknowledged result on a supported active branch', () => {
  const source = hand();
  assert.equal(reviewedHandPresentation(source, { multiStreetActive: true }).canContinue, false);
  assert.equal(reviewedHandPresentation(source, { showFeedback: true }).canContinue, false);
  assert.equal(reviewedHandPresentation(source, { showFeedback: true, multiStreetActive: true }).canContinue, true);
  const folded = reviewedHandPresentation(hand({ selectedAnswer: 'f' }), { showFeedback: true, multiStreetActive: true });
  assert.equal(folded.complete, true);
  assert.equal(folded.canContinue, false);
  const river = reviewedHandPresentation(hand({
    boardCards: ['Ks', '5d', '4c', 'Jh', '9h'],
    scenario: { ...source.scenario, street: 'river' },
  }), { showFeedback: true, multiStreetActive: true });
  assert.equal(river.complete, true);
  assert.equal(river.canContinue, false);
});

test('guided modal uses actual answer and continuation handlers with no local solver simulation', () => {
  const modal = readFileSync(new URL('../src/components/training/games/ArenaMultiStreetSimModal.jsx', import.meta.url), 'utf8');
  const arena = readFileSync(new URL('../src/components/training/GodModeArena.jsx', import.meta.url), 'utf8');
  const hook = readFileSync(new URL('../src/hooks/useGTOTrainer.js', import.meta.url), 'utf8');
  assert.match(modal, /await onAnswer\(option\.id\)/);
  assert.match(modal, /await onContinue\(\)/);
  assert.match(modal, /TrainingLobbyDialog/);
  assert.doesNotMatch(modal, /buildMultiStreetBotAction|Math\.random|estimatedEV|PioSOLVER/);
  assert.doesNotMatch(arena, /multiStreetSeedSpot/);
  assert.equal((arena.match(/nextQuestion\(\{ continueOnly: true \}\)/g) || []).length, 2);
  assert.match(hook, /if \(options\?\.continueOnly === true\) \{[\s\S]*?This Branch Has No Reviewed Continuation/);
});

test('review rejection survives the loading boundary without cache fallback', () => {
  const hook = readFileSync(new URL('../src/hooks/useGTOTrainer.js', import.meta.url), 'utf8');
  const arena = readFileSync(new URL('../src/components/training/GodModeArena.jsx', import.meta.url), 'utf8');
  assert.match(hook, /if \(err\?\.code === 'TRAINING_QUESTION_REVIEW_REQUIRED'\) \{[\s\S]*?setError\(err\);[\s\S]*?return;/);
  assert.match(arena, /Questions Under Review/);
  assert.match(arena, /!isAuthError && !awaitingReview/);
});

test('removed thumb mode cannot keep narrowing the action area through an old preference', () => {
  const paths = [
    '../src/components/training/games/ArenaErgonomicsBar.jsx',
    '../src/components/training/GodModeArena.jsx',
    '../src/styles/worlds/training.css',
  ];
  for (const path of paths) {
    assert.doesNotMatch(readFileSync(new URL(path, import.meta.url), 'utf8'), /sp_arena_thumb_mode|data-thumb-mode|arenaThumbMode|Thumb Mode/);
  }
});

// Mount the owning arena and its real guided modal. Infrastructure, unrelated
// panels and card/dialog paint are isolated; eligibility, React state, both
// layout branches, answer callbacks and continuation remain production code.
async function mountArena(t, gameId, initialQuestion, language) {
  process.env.NODE_ENV = 'test';
  const require = createRequire(import.meta.url);
  const React = require('react');
  const { act, create } = require('react-test-renderer');
  const sessionConfig = await import('../src/lib/training/sessionConfigContract.mjs');
  const presentation = await import('../src/lib/training/questionPresentation.mjs');
  const compile = (filename, dependencies) => {
    const source = readFileSync(new URL('../' + filename, import.meta.url), 'utf8');
    const code = require('esbuild').transformSync(source, { loader: 'jsx', format: 'cjs' }).code;
    const loaded = { exports: {} };
    Function('require', 'module', 'exports', code)(name => {
      assert.ok(Object.hasOwn(dependencies, name), 'unbound arena dependency: ' + name);
      return dependencies[name];
    }, loaded, loaded.exports);
    return loaded.exports.default;
  };
  const nothing = () => null;
  const Modal = compile('src/components/training/games/ArenaMultiStreetSimModal.jsx', {
    react: React,
    '../lobby/TrainingLobbyDialog': ({ open, children }) => open ? React.createElement('dialog', { open }, children) : null,
    './QuestionCardText': {
      __esModule: true,
      default: ({ text }) => React.createElement('span', null, text),
      QuestionCards: nothing,
    },
    '../../../lib/training/questionPresentation.mjs': presentation,
    '../../../lib/training/reviewedHandPresentation.mjs': { reviewedHandPresentation },
    '../../../lib/clubArenaTheme': { getClubArenaTheme: () => null, onClubArenaThemeChange: () => nothing },
    './ArenaReviewedHand.module.css': {},
  });
  const submitted = [];
  const continued = [];
  const trainer = {
    currentQuestion: initialQuestion, questionNumber: 1, totalQuestions: 20, level: 1,
    showFeedback: false, feedbackResult: 'correct', gameComplete: false,
    loading: false, handHistory: [], gtowScore: 0, measuredEVDecisions: 0,
    canContinueCurrentHand: false,
    submitAnswer: async (...args) => { submitted.push(args); return { ok: true }; },
    nextQuestion: async (...args) => { continued.push(args); },
  };
  let updateTrainer;
  function Router() { return null; }
  const Arena = compile('src/components/training/GodModeArena.jsx', {
    react: React,
    'framer-motion': { motion: { div: 'div', button: 'button' }, AnimatePresence: ({ children }) => children },
    'next/dynamic': loader => String(loader).includes('./games/ArenaMultiStreetSimModal') ? Modal : nothing,
    '../../utils/shareCard': {},
    './GameUIRouter': Router,
    './TrainerConfigModal': nothing,
    './VerifiedToolGateway': nothing,
    './GameAnswerSourceNote': nothing,
    './SessionHistoryList': nothing,
    './PerformanceTrends': { useTrainingAnalytics: () => ({ analytics: null }) },
    '../../lib/authUtils': {},
    '../../lib/training/handHistoryEntry': {},
    '../../lib/training/sessionConfigContract.mjs': sessionConfig,
    '../../lib/training/reviewedHandPresentation.mjs': { reviewedHandPresentation, flopFrequencyFeedback, FLOP_FREQUENCY_LABELS },
    '../../lib/training/pioV31GameIds.mjs': pioGameIds,
    '../../lib/training/catalogLessons.mjs': catalogLessons,
    '../../lib/training/flopPortuguese.mjs': await import('../src/lib/training/flopPortuguese.mjs'),
    '../../lib/training/lessonLanguage.mjs': await import('../src/lib/training/lessonLanguage.mjs'),
    '../../lib/training/trainingPortugueseTitles.mjs': await import('../src/lib/training/trainingPortugueseTitles.mjs'),
    '../../lib/training/trainingPresets.mjs': {},
    './LeaderboardPanel': nothing,
    './SessionShareCard': nothing,
    './EVGraph': nothing,
    './StudyStreakMap': {},
    '../../engines/GTOScoreEngine': { getArenaScoreColor: () => '#ffffff', formatSignedScore: String },
    '../../hooks/useGTOTrainer': function useTrainerFixture() {
      const [, setRevision] = React.useState(0);
      updateTrainer = () => setRevision(revision => revision + 1);
      return trainer;
    },
    '../../hooks/useSpacedRepetition': () => ({}),
    '../../hooks/useGTOWScore': {},
    '../../lib/sessionAnalytics': {},
    '../../lib/format/countLabel.mjs': {},
    '../../config/LevelRegistry': {},
    '../../lib/training/trainingCatalogReturn.mjs': {},
    '../../config/gameConfigs': { getGameConfig: () => ({ engine: 'PIO' }) },
    '../../engine/EventBus': { eventBus: { on: () => nothing } },
  });
  const stored = new Map();
  if (language) stored.set('sp_training_language_v1', language);
  const storage = { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) };
  const previous = ['window', 'localStorage'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  Object.defineProperty(globalThis, 'window', { configurable: true, value: {
    localStorage: storage, addEventListener() {}, removeEventListener() {}, scrollTo() {},
  } });
  t.mock.method(globalThis, 'fetch', () => { throw new Error('Unexpected external request'); });
  let view;
  t.after(() => {
    if (view) act(() => view.unmount());
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
  act(() => {
    view = create(React.createElement(Arena, {
      gameId, presetOnly: true, initialConfig: { difficulty: 'standard', timer: 'relaxed', prefsScope: 'table' },
    }));
  });
  return {
    act, view, submitted, continued,
    router: () => view.root.findByType(Router).props,
    modal: () => view.root.findAllByType(Modal),
    update: patch => act(() => { Object.assign(trainer, patch); updateTrainer(); }),
  };
}

const textOf = node => typeof node === 'string' || typeof node === 'number'
  ? String(node) : (node?.children || []).map(textOf).join(' ');
const concept = () => ({
  id: 'cardless-concept-fixture',
  question: 'Which response follows your pre-session plan?',
  scenario: { isPsychology: true },
  options: [
    { id: 'a', text: 'Follow the plan' }, { id: 'b', text: 'Chase losses' },
    { id: 'c', text: 'Ignore the limit' }, { id: 'd', text: 'Raise the stakes' },
  ],
  _gradingContext: { attemptId: 'isolated-concept-attempt', snapshotKey: 'isolated-concept-snapshot' },
});

for (const gameId of ['psy-003', 'isolated-default-layout']) {
  test(`${gameId}: cardless question, result and Next offer no hand-practice entry`, async t => {
    const arena = await mountArena(t, gameId, concept());
    for (const patch of [{}, { showFeedback: true }, { currentQuestion: { ...concept(), id: 'next-concept' }, showFeedback: false }]) {
      arena.update(patch);
      assert.equal(arena.view.root.findAllByProps({ 'data-play-full-hand-pio': 'true' }).length, 0);
      assert.equal(arena.router().onOpenMultiStreetSim, null);
      assert.equal(arena.router().externalModalOpen, false);
      assert.equal(arena.modal().length, 0);
    }
    assert.deepEqual(arena.submitted, []);
    assert.deepEqual(arena.continued, []);
  });

  test(`${gameId}: signed hand practice stays wired and closes when current data is ineligible`, async t => {
    const arena = await mountArena(t, gameId, hand());
    const open = arena.router().onOpenMultiStreetSim;
    assert.equal(typeof open, 'function');
    arena.act(() => open());
    assert.equal(arena.modal().length, 1);
    assert.equal(arena.router().externalModalOpen, true);
    const choices = arena.modal()[0].findAll(node => node.type === 'button' && 'aria-pressed' in node.props);
    assert.equal(choices.length, 4);
    await arena.act(async () => { await choices[1].props.onClick(); });
    assert.deepEqual(arena.submitted, [['c', undefined]]);
    arena.update({ showFeedback: true, currentQuestion: hand({ selectedAnswer: 'c' }) });
    assert.match(textOf(arena.view.toJSON()), /This Branch Has No Reviewed Continuation Available Yet/);
    assert.equal(arena.modal()[0].findAll(node => node.type === 'button' && /Continue To The/.test(textOf(node))).length, 0);
    arena.update({ canContinueCurrentHand: true });
    const continueButton = arena.modal()[0].find(node => node.type === 'button' && /Continue To The\s+Turn/.test(textOf(node)));
    await arena.act(async () => { await continueButton.props.onClick(); });
    assert.deepEqual(arena.continued, [[{ continueOnly: true }]]);
    arena.update({ showFeedback: false, currentQuestion: hand({
      boardCards: ['Ks', '5d', '4c', 'Jh'],
      scenario: { ...hand().scenario, street: 'turn' },
    }) });
    assert.equal(arena.modal().length, 1, 'a supported signed continuation keeps the guided view open');
    arena.act(() => arena.modal()[0].findByProps({ 'aria-label': 'Close Hand Practice' }).props.onClick());
    assert.equal(arena.router().externalModalOpen, false);

    for (const ineligible of [concept(), hand({ _gradingContext: {} }), hand({ boardCards: [] }), hand({ scenario: { ...hand().scenario, heroStack: null } })]) {
      arena.update({ currentQuestion: hand(), showFeedback: true });
      arena.act(() => arena.router().onOpenMultiStreetSim());
      assert.equal(arena.modal().length, 1);
      arena.update({ currentQuestion: ineligible });
      assert.equal(arena.modal().length, 0);
      assert.equal(arena.router().onOpenMultiStreetSim, null);
      assert.equal(arena.router().externalModalOpen, false);
      assert.equal(arena.view.root.findAllByProps({ 'data-play-full-hand-pio': 'true' }).length, 0);
      arena.act(() => open());
      arena.update({ currentQuestion: hand() });
      assert.equal(arena.modal().length, 0, 'an old callback cannot reopen practice for a later question');
    }
  });
}

test('C-Bet Academy announces a missed frequency with zero EV loss and distinguishes an assigned roll', async t => {
  const arena = await mountArena(t, 'cash-002', hand());
  const announce = () => textOf(arena.view.root.findByProps({ 'data-arena-live-announcer': 'true' }));
  const question = hand({ correctAnswer: 'c', selectedAnswer: 'r' });
  arena.update({
    currentQuestion: { ...question, frequencyGrade: { mode: 'solver-decision', isCorrect: false } },
    showFeedback: true, moveClassification: 'blunder', feedbackResult: 'wrong', evLoss: 0, evLossMeasured: true,
  });
  assert.match(announce(), /Below the 5% frequency threshold.*EV loss 0\.00 big blinds/);
  assert.doesNotMatch(announce(), /blunder/i);
  arena.update({
    currentQuestion: { ...question, frequencyGrade: { mode: 'rng-adherence', isCorrect: false, assignedAction: 'a' } },
    moveClassification: 'wrong', evLoss: 0.03,
  });
  assert.match(announce(), /Missed the assigned roll.*EV loss 0\.03 big blinds/);
  assert.doesNotMatch(announce(), /threshold/i);
});

test('Portuguese review opens the signed hand and clears it on a cardless question', async t => {
  const arena = await mountArena(t, 'psy-003', hand(), 'pt');
  arena.update({ showFeedback: true });
  const review = arena.view.root.findByProps({ 'data-play-full-hand-pio': 'true' });
  assert.equal(textOf(review), 'Rever esta mão');
  arena.act(() => review.props.onClick());
  assert.equal(arena.modal().length, 1);
  arena.update({ currentQuestion: concept(), showFeedback: false });
  assert.equal(arena.modal().length, 0);
  assert.equal(arena.router().onOpenMultiStreetSim, null);
  assert.deepEqual(arena.submitted, []);
});

for (const gameId of ['psy-003', 'isolated-default-layout']) {
  test(`${gameId}: Portuguese loading, recovery and expired sessions stay actionable`, async t => {
    const arena = await mountArena(t, gameId, hand(), 'pt');
    let attempts = 0;
    const content = () => textOf(arena.view.toJSON());
    arena.update({ currentQuestion: null, loading: true, reloadQuestions: () => { attempts++; } });
    assert.match(content(), /Carregando a mão/);
    assert.doesNotMatch(content(), /Tentar de novo/);
    arena.update({ loading: false });
    const retry = arena.view.root.find(node => node.type === 'button' && textOf(node) === 'Tentar de novo');
    arena.act(() => retry.props.onClick());
    assert.equal(attempts, 1);
    arena.update({ error: 'Expired', loadErrorCode: 'TRAINING_RESUME_EXPIRED' });
    assert.match(content(), /Sessão salva indisponível/);
    assert.match(content(), /Iniciar nova sessão/);
    assert.deepEqual(arena.submitted, []);
  });
}
