import { isFixedFlopGame } from '../src/lib/training/pioV31GameIds.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import {
  normalizeTrainingSessionConfig,
  normalizeTrainingSessionMode,
  withTrainingSessionDifficulty,
} from '../src/lib/training/sessionConfigContract.mjs';
import { isCustomTrainerConfig } from '../src/lib/training/trainerConfigMode.mjs';
import { TRAINING_LIBRARY } from '../src/data/TRAINING_LIBRARY.js';
import { loadResumableTrainingSession, resolveArenaPresetForGame, resolvePresetForGame, saveResumableTrainingSession, trainingLobbyReplayFocus } from '../src/lib/training/trainingPresets.mjs';
import { generateCuratedPokerConceptBatch } from '../src/lib/training/curatedPokerConcepts.js';

const ROOT = process.cwd();
const read = (path) => readFileSync(join(ROOT, path), 'utf8');

test('legacy browser-authored mode aliases retire to signed standard play', () => {
  assert.equal(normalizeTrainingSessionMode('flashcards'), 'standard');
  assert.equal(normalizeTrainingSessionMode('speed'), 'standard');
  assert.equal(normalizeTrainingSessionMode('speed-drill'), 'standard');
  assert.equal(normalizeTrainingSessionMode('import-hh'), 'standard');
  assert.equal(normalizeTrainingSessionMode('unknown'), 'standard');
});

test('scope, gameMode, and targetStreet form one canonical filtering contract', () => {
  const street = normalizeTrainingSessionConfig({
    scope: 'single-street',
    targetStreet: 'TURN',
  });
  assert.equal(street.scope, 'street');
  assert.equal(street.gameMode, 'street');
  assert.equal(street.targetStreet, 'turn');

  const defaultStreet = normalizeTrainingSessionConfig({ gameMode: 'street' });
  assert.equal(defaultStreet.targetStreet, 'flop');

  const spot = normalizeTrainingSessionConfig({
    gameMode: 'spot',
    targetStreet: 'river',
  });
  assert.equal(spot.scope, 'spot');
  assert.equal(spot.gameMode, 'spot');
  assert.equal(spot.targetStreet, null);
});

test('retired pseudo modes cannot silently alter the signed table contract', () => {
  for (const mode of ['flashcards', 'speed', 'import']) {
    const normalized = normalizeTrainingSessionConfig({ mode, tables: '4' });
    assert.equal(normalized.mode, 'standard');
    assert.equal(normalized.tables, '4');
  }
  assert.equal(normalizeTrainingSessionConfig({ mode: 'standard', tables: 4 }).tables, '4');
});

test('normalization preserves custom trainer fields without misclassifying preferences', () => {
  const preferences = normalizeTrainingSessionConfig({
    difficulty: 'expert',
    timer: 'blitz',
    handSelection: 'close',
  });
  assert.equal(isCustomTrainerConfig(preferences), false);

  const custom = normalizeTrainingSessionConfig({
    gameType: 'cash',
    stackDepth: 100,
    position: 'BTN',
  });
  assert.equal(custom.position, 'BTN');
  assert.equal(isCustomTrainerConfig(custom), true);
});

test('catalog presets keep signed delivery and hand games retain their default opponent seats', () => {
  assert.equal(TRAINING_LIBRARY.length, 107);
  for (const game of TRAINING_LIBRARY) {
    const legacyConfig = normalizeTrainingSessionConfig({
      ...resolvePresetForGame(game),
      configType: 'catalog-preset',
    });
    assert.ok(legacyConfig.villainPosition, game.id);
    const config = normalizeTrainingSessionConfig({
      ...resolveArenaPresetForGame(game),
      configType: 'catalog-preset',
    });
    if (game.isCatalogExercise) {
      assert.equal(config.heroPosition, undefined);
      assert.equal(config.villainPosition, undefined);
      assert.equal(config.stackDepthBb, undefined);
      assert.equal(config.variant, game.id === 'cash-005' ? 'plo4' : 'nlh');
      assert.equal(config.format, game.category === 'MTT' ? 'mtt' : game.category === 'SPINS' ? 'spins' : 'cash');
    } else if (isFixedFlopGame(game.id)) {
      assert.equal(config.heroPosition, undefined);
      assert.equal(config.villainPosition, undefined);
      assert.equal(config.variant, 'nlh');
      assert.equal(config.stackDepthBb, 80);
      assert.equal(config.format, 'cash');
      assert.equal(config.handSelection, 'all');
    } else if (game.category === 'PSYCHOLOGY' || ['adv-002', 'adv-006', 'adv-013'].includes(game.id)) {
      assert.equal(config.heroPosition, undefined, game.id);
      assert.equal(config.villainPosition, undefined, game.id);
      assert.equal(config.variant, null, game.id);
    } else {
      assert.deepEqual(config, legacyConfig, game.id);
      assert.ok(config.villainPosition, game.id);
    }
    for (const candidate of [legacyConfig, config]) {
      assert.equal(isCustomTrainerConfig(candidate), false, game.id);
      assert.equal(isCustomTrainerConfig({ ...candidate, isCustomTrainer: true }), true, game.id);
    }
  }
  const arena = read('pages/hub/training/arena/[gameId].js');
  assert.match(arena, /if \(!startsWithPreset\) return customLaunch\.config/);
  assert.match(arena, /\.\.\.resolveArenaPresetForGame\(game\),\s*\.\.\.customLaunch\.config,\s*configType: 'catalog-preset'/);
});

test('the fixed-seat math presets launch from the seats on all 60 authored questions', () => {
  for (const [gameId, heroPosition, villainPosition, oldSeat, family, stack] of [
    ['mtt-023', 'BTN', 'BB', 'CO', 'mtt_9max_icm', 60],
    ['cash-016', 'BB', 'CO', 'BTN', 'hu_cash', 100],
  ]) {
    const preset = resolvePresetForGame(gameId);
    assert.equal(preset.heroPosition, heroPosition, gameId);
    assert.equal(preset.villainPosition, villainPosition, gameId);
    const questions = generateCuratedPokerConceptBatch({
      gameId, level: 1, count: 60, positions: [preset.heroPosition],
      gameConfig: { id: gameId, sourceOfTruth: 'PioSOLVER', pioGameType: family, pioStackDepth: stack, variant: preset.variant },
    });
    assert.equal(new Set(questions.map(q => q.id)).size, 60, gameId);
    for (const { scenario } of questions) {
      assert.equal(scenario.heroPosition, preset.heroPosition, gameId);
      assert.equal(scenario.villainPosition, preset.villainPosition, gameId);
    }
    // The server must be able to distinguish an explicit target from catalog defaults.
    const override = resolvePresetForGame(gameId, { heroPosition: oldSeat });
    assert.equal(normalizeTrainingSessionConfig(override).heroPosition, oldSeat, gameId);
  }
});

test('lobby Play Again migrates old automatic math seats and preserves explicit drill targets', (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const entries = new Map();
  Object.defineProperty(globalThis, 'window', { configurable: true, value: {
    localStorage: { getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value) },
  } });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'window', original);
    else delete globalThis.window;
  });
  for (const [gameId, oldSeat, authoredSeat] of [['mtt-023', 'CO', 'BTN'], ['cash-016', 'BTN', 'BB']]) {
    entries.set('sp-train-last-resumable-session-test', JSON.stringify({ gameId, heroPosition: oldSeat, scope: 'full', targetStreet: 'flop' }));
    const previous = loadResumableTrainingSession('test');
    const focus = trainingLobbyReplayFocus(previous);
    assert.equal(focus.heroPosition, authoredSeat);
    assert.equal(focus.targetStreet, undefined);
    assert.equal(previous.preset.heroPosition, oldSeat);

    const positions = `${oldSeat},${authoredSeat}`;
    saveResumableTrainingSession({ gameId, heroPosition: oldSeat, targetPositions: positions, scope: 'street', targetStreet: 'turn' }, 'test');
    const targeted = trainingLobbyReplayFocus(loadResumableTrainingSession('test'));
    assert.equal(targeted.position, positions);
    assert.equal(targeted.targetStreet, 'turn');

    saveResumableTrainingSession({ gameId, heroPosition: oldSeat, targetPositions: oldSeat, scope: 'full' }, 'test');
    const explicitSeat = trainingLobbyReplayFocus(loadResumableTrainingSession('test'));
    assert.equal(explicitSeat.position, oldSeat);
    assert.equal(explicitSeat.targetStreet, undefined);
  }
  assert.match(read('src/components/training/lobby/TrainingLobbyHeader.jsx'), /onPlayGame\(primaryGame, trainingLobbyReplayFocus\(continueTarget\)\)/);
});

test('direct difficulty selection always produces an engine-visible config', () => {
  const direct = withTrainingSessionDifficulty(null, 'expert', {
    timer: 'quick',
    scope: 'street',
    targetStreet: 'river',
  });
  assert.equal(direct.difficulty, 'expert');
  assert.equal(direct.difficultyMode, 'exact');
  assert.equal(direct.timer, 'quick');
  assert.equal(direct.gameMode, 'street');
  assert.equal(direct.targetStreet, 'river');

  const reset = withTrainingSessionDifficulty(direct, 'invalid');
  assert.equal(reset.difficulty, 'standard');
  assert.equal(reset.difficultyMode, 'grouped');
});

test('custom trainer action grouping survives shared config normalization', () => {
  const exact = normalizeTrainingSessionConfig({
    gameType: 'cash',
    stackDepth: 100,
    difficultyMode: 'exact',
  });
  assert.equal(exact.difficultyMode, 'exact');

  const legacyExact = normalizeTrainingSessionConfig({ difficultyMode: 'standard' });
  assert.equal(legacyExact.difficultyMode, 'exact');

  const switchedTier = withTrainingSessionDifficulty(exact, 'beginner');
  assert.equal(switchedTier.difficultyMode, 'simple');
});

test('all setup and launch boundaries consume the shared contract', () => {
  const setup = read('src/components/training/SessionSetupModal.jsx');
  const hub = read('pages/hub/training.js');
  const multiTable = read('pages/hub/training/multi-table.js');
  const arena = read('src/components/training/GodModeArena.jsx');
  const trainer = read('src/hooks/useGTOTrainer.js');

  assert.match(setup, /normalizeTrainingSessionConfig/);
  assert.doesNotMatch(setup, /MODE_OPTIONS|id: 'flashcard'|id: 'drill'|Import HH|Speed Drill/);
  assert.doesNotMatch(setup, /title="Training Mode"|setMode\(|handleModeChange/);
  assert.match(setup, /title="Target Street"/);
  assert.match(setup, /targetStreet,/);

  assert.doesNotMatch(hub, /SessionSetupModal|GodModeArena/);
  assert.match(hub, /query.targetStreet = focus.targetStreet/);
  assert.match(hub, /query.hands = String\(focus.questionsCount\)/);
  assert.match(multiTable, /normalizeTrainingSessionConfig\(\{/);
  assert.match(multiTable, /scope: router\.query\.scope/);
  assert.match(multiTable, /targetStreet: router\.query\.targetStreet/);

  assert.match(arena, /const \[bootstrapSessionConfig\] = useState/);
  assert.doesNotMatch(arena, /initialTrainingPhase\(/);
  assert.match(arena, /initialConfig \? 'playing' : 'splash'/);
  assert.match(arena, /withTrainingSessionDifficulty\(/);
  assert.match(
    arena,
    /The Arena has one authority path:[\s\S]*?signed server-delivered question[\s\S]*?explicit manual Next/,
    'the Arena must document and enforce one signed, server-graded path',
  );
  assert.doesNotMatch(
    arena,
    /showModal: Boolean\(initialConfig\)|importedQuestion|importedFeedback/,
  );

  assert.match(trainer, /if \(trainerConfig\?\.difficulty\) return trainerConfig\.difficulty/);
  assert.match(trainer, /params\.set\('difficulty', resolveDeliveryDifficulty\(trainerConfig\)\)/);
  assert.match(trainer, /trainerConfig\?\.gameMode === 'street' && trainerConfig\?\.targetStreet/);
  assert.match(
    trainer,
    /const deliveryContractKey = createDeliveryContractKey\(\s*gameId,\s*trainingSessionId,\s*trainerConfig,\s*selectedLevel,\s*\)/,
  );
  assert.match(trainer, /loadedDeliveryContractRef\.current === deliveryContractKey/);
  assert.match(trainer, /preloadRef\.current\(\)/);
  assert.match(
    trainer,
    /showFeedback\s*\|\| nextQuestionInFlightRef\.current\s*\|\| submitAnswerInFlightRef\.current\s*\|\| pendingAnswerPersistenceRef\.current/,
    'a config change must not rotate the attempt while answer persistence is in flight',
  );
  assert.doesNotMatch(
    trainer,
    /setCurrentQuestion\(applyDifficultyToQuestion\(rawQuestion/,
    'signed questions must be refetched, never rewritten in the browser',
  );
  assert.match(trainer, /An explicit street is a hard contract/);
  assert.match(trainer, /must never filter a signed attempt/);
  const streetFilter = trainer.slice(
    trainer.indexOf('export function applyStreetFilter'),
    trainer.indexOf('const QUESTIONS_PER_LEVEL'),
  );
  assert.match(streetFilter, /throw new Error\(`The signed Training attempt contains a non-\$\{want\} question\.`\)/);
  assert.match(streetFilter, /return questions;/);
  assert.doesNotMatch(streetFilter, /questions\.filter/);
  assert.doesNotMatch(streetFilter, /return filtered\.length > 0 \? filtered : questions/);
  assert.doesNotMatch(trainer, /export function applyHandSelection/);
});
