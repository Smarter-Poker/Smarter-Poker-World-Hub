/**
 * LAW: Training Table HUD, Tournament 1 BB Ante, Varied Avatar Stacks,
 * UTG First-to-Act Phrasing, and Push/Fold Action-Class Balance.
 *
 * Regression guard for the five Training gameplay defects reported by owner Dan:
 *  1. No floating `EV: - UNMEASURED` overlay colliding with the question text.
 *  2. 100% of tournament hands carry a 1 BB Big Blind Ante added to all pot
 *     sizes (2.5 BB unopened preflop) and factored into SPR / pot odds / ICM.
 *  3. Avatar-to-avatar stack sizes vary realistically across seats while
 *     preserving Hero's stack and exact effective stack / SPR math.
 *  4. Action can NEVER "fold to you" in UTG — always "You Are First To Act".
 *  5. Push/Fold sparse charts and batch-preload deliver balanced Push & Fold
 *     answers instead of 100% all-in.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  TOURNAMENT_BB_ANTE,
  computeDisplayPot,
  computeTableSeatStacks,
  isTournamentPotContext,
  resolveTournamentAnte,
} from '../src/components/training/games/potMath.js';
import { formatTrainingQuestionPrompt } from '../src/lib/training/formatQuestionPrompt.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('1. Floating EV: - UNMEASURED overlay is completely removed from UniversalDynamicTable', () => {
  const udt = read('src/components/training/games/UniversalDynamicTable.jsx');
  assert.doesNotMatch(udt, /EV: - UNMEASURED/);
  assert.doesNotMatch(udt, /function EVLossTicker\b/);
  assert.doesNotMatch(udt, /<EVLossTicker\b/);
});

test('2. Tournaments always add 1 BB Big Blind Ante to preflop and postflop pots and SPR math', () => {
  assert.equal(TOURNAMENT_BB_ANTE, 1);
  assert.equal(isTournamentPotContext({ gameId: 'mtt-001', gameTitle: 'Push/Fold Mastery' }), true);
  assert.equal(isTournamentPotContext({ gameType: 'cash', gameId: 'cash-001' }), false);
  assert.equal(resolveTournamentAnte({ isTournament: true }), 1);
  assert.equal(resolveTournamentAnte({ isTournament: false }), 0);

  const nineMaxSeats = ['UTG', 'UTG+1', 'MP', 'MP+1', 'HJ', 'CO', 'BTN', 'SB', 'BB'].map((name) => ({ name }));

  // Unopened tournament preflop spot (e.g. Push/Fold Mastery at 6 BB effective)
  const mttPreflop = computeDisplayPot({
    scenarioPot: 1.5, // legacy pre-ante default
    streetLabel: 'PREFLOP',
    seats: nineMaxSeats,
    actionHistory: [],
    isTournament: true,
    anteIncluded: false,
  });
  assert.equal(mttPreflop, 2.5, 'unopened MTT preflop pot must be 0.5 SB + 1.0 BB + 1.0 BB Ante = 2.5 BB');

  // Already ante-included scenario must not double-count
  const mttPreflopIncluded = computeDisplayPot({
    scenarioPot: 2.5,
    streetLabel: 'PREFLOP',
    seats: nineMaxSeats,
    actionHistory: [],
    isTournament: true,
    anteIncluded: true,
  });
  assert.equal(mttPreflopIncluded, 2.5, 'anteIncluded tournament pot must not double-count BB ante');

  // Tournament open to 2.2 BB -> 0.5 + 1.0 + 1.0 ante + 2.2 = 4.7 BB
  const mttOpen = computeDisplayPot({
    scenarioPot: 1.5,
    streetLabel: 'PREFLOP',
    seats: nineMaxSeats,
    actionHistory: [{ position: 'UTG', action: 'RAISE', amount: 2.2 }],
    isTournament: true,
    anteIncluded: false,
  });
  assert.equal(mttOpen, 4.7);

  // Legacy tournament postflop spot without anteIncluded adds +1 BB ante
  const mttFlop = computeDisplayPot({
    scenarioPot: 5.5,
    streetLabel: 'FLOP',
    seats: nineMaxSeats,
    actionHistory: [],
    isTournament: true,
    anteIncluded: false,
  });
  assert.equal(mttFlop, 6.5);

  // Cash game preflop remains 1.5 BB without ante
  const cashPreflop = computeDisplayPot({
    scenarioPot: 0,
    streetLabel: 'PREFLOP',
    seats: nineMaxSeats,
    actionHistory: [],
    isTournament: false,
  });
  assert.equal(cashPreflop, 1.5);

  // UniversalDynamicTable computes SPR and Pot Odds from displayPot and displays 1 BB ANTE
  const udt = read('src/components/training/games/UniversalDynamicTable.jsx');
  assert.match(udt, /return \(effectiveStack \/ displayPot\)\.toFixed\(1\)/);
  assert.match(udt, /data-training-bb-ante=\{tournamentAnteBb\}/);
  const icmCalc = read('src/engines/ICMCalculator.js');
  assert.match(icmCalc, /const startingPot = 1\.5 \+ anteBB/);
});

test('3. Avatar-to-avatar stack sizes always vary realistically while keeping Hero and effective stack intact', () => {
  const nineMaxSeats = ['UTG', 'UTG+1', 'MP', 'MP+1', 'HJ', 'CO', 'BTN', 'SB', 'BB'].map((name) => ({ name }));
  const stacks = computeTableSeatStacks({
    seats: nineMaxSeats,
    heroSeatIndex: 5, // CO
    villainSeatIndex: 8, // BB
    heroStack: 6,
    villainStack: 6,
    explicitVillainStack: false,
    foldedSeatIndices: new Set([0, 1, 2, 3, 4]),
    seed: 'mtt-001:hand-1',
    isTournament: true,
  });

  assert.equal(stacks.length, 9);
  assert.equal(stacks[5], 6, 'Hero must keep exact 6 BB stack');
  assert.equal(new Set(stacks).size, 9, 'Every seat at the table must have a distinct stack size (never 9x 6 BB)');
  assert.ok(stacks[8] > 6, 'Covering BB villain must have > 6 BB so min(hero, villain) stays 6 BB effective');
  assert.ok(stacks[6] > 6 && stacks[7] > 6, 'Active seats behind Hero (BTN, SB) must cover Hero to preserve 6 BB effective');

  // Explicit distinct villain stack is preserved verbatim
  const explicitStacks = computeTableSeatStacks({
    seats: nineMaxSeats,
    heroSeatIndex: 5,
    villainSeatIndex: 8,
    heroStack: 20,
    villainStack: 12,
    explicitVillainStack: true,
    foldedSeatIndices: new Set([0, 1, 2, 3, 4]),
    seed: 'mtt-001:hand-2',
    isTournament: true,
  });
  assert.equal(explicitStacks[5], 20);
  assert.equal(explicitStacks[8], 12);
});

test('4. UTG can never say action folds to you — always You Are First To Act globally', () => {
  const utgPrompt = formatTrainingQuestionPrompt(
    'Action folds to you in UTG at 10 BB effective. You hold AQo. Push or Fold?',
  );
  assert.equal(
    utgPrompt,
    'You Are First To Act Under The Gun With 10 BB Effective. You Have AQo. Push Or Fold?',
  );
  assert.doesNotMatch(utgPrompt, /folds to you/i);

  const utgContext = formatTrainingQuestionPrompt('UTG • vs BB • Action folds to you • PREFLOP');
  assert.match(utgContext, /You Are First To Act/);
  assert.doesNotMatch(utgContext, /Folds To You/i);

  const utgVillainPrompt = formatTrainingQuestionPrompt(
    'Action folds to UTG, who raises to 2.5 BB. You are in CO with AKs at 40 BB effective.',
  );
  assert.match(utgVillainPrompt, /^Under The Gun Is First To Act And Raises To 2\.5 BB/);

  // UTG+1 CAN have action fold to it (UTG folded)
  const utgPlusOne = formatTrainingQuestionPrompt(
    'Action folds to you in UTG+1 at 12 BB effective. You hold KQs. Push or Fold?',
  );
  assert.match(utgPlusOne, /^Action Folds To You In Under The Gun \+1/);

  // Direct source check on LeakFinderQuiz
  const quiz = read('src/components/training/LeakFinderQuiz.jsx');
  assert.doesNotMatch(quiz, /action folds to you Under The Gun/i);
});

test('5. Push/Fold batch-preload classifies all_in as aggressive and triggers class-balance fill on one-sided caches', () => {
  const preload = read('pages/api/training/batch-preload.js');
  assert.match(preload, /all\[_-\]\?in/);
  assert.match(preload, /cachedNeedsClassBalance/);
  assert.match(preload, /preferFoldBalanceFill/);
});

test('6. NLH 20 BB BTN AJo unopened open-raises 2 BB and never misclassifies an open as a 20 BB All-In', async () => {
  const { evaluateTrainingSpotWithHorseBrain } = await import('../src/lib/training/horseBrainTrainingAdapter.js');
  const res = evaluateTrainingSpotWithHorseBrain({
    variant: 'nlh',
    format: 'spins',
    street: 'preflop',
    heroCards: ['Ad', 'Jc'],
    boardCards: [],
    heroPosition: 'BTN',
    villainPosition: 'BB',
    pot: 2.5,
    toCall: 0,
    effectiveStackBb: 20,
    isTournament: true,
  });
  assert.equal(res.ok, true);
  assert.equal(res.correctAnswer, 'r_open', 'BTN 20 BB AJo must recommend opening raise, never 20 BB open-shove');
  assert.equal(res.correctAnswerText, 'Raise 2 BB');
  assert.notEqual(res.correctAnswer, 'allin');

  // Trash hand 72o UTG at 20 BB must fold, not shove or raise
  const trash = evaluateTrainingSpotWithHorseBrain({
    variant: 'nlh',
    format: 'mtt',
    street: 'preflop',
    heroCards: ['7d', '2c'],
    boardCards: [],
    heroPosition: 'UTG',
    villainPosition: 'BB',
    pot: 2.5,
    toCall: 0,
    effectiveStackBb: 20,
    isTournament: true,
  });
  assert.equal(trash.ok, true);
  assert.equal(trash.correctAnswer, 'f', '72o UTG at 20 BB must fold');
});
