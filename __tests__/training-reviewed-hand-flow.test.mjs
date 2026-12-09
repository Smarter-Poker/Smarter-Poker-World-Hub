import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { exactTrainingCards, reviewedHandPresentation } from '../src/lib/training/reviewedHandPresentation.mjs';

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
