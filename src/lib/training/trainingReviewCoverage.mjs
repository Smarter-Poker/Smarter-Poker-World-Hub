import { trainingMasteryMinimum } from './sessionAttemptContract.mjs';

// Only counts belong in the browser. Build tests compare this projection
// to the revocation-aware server selector and the reviewed source packets.
// A positive count never grants access or replaces the per-question checks.
const counts = Object.freeze({
  ...Object.fromEntries(Object.entries({ mtt: 25, cash: 25, spins: 10, psy: 20, adv: 20 })
    .flatMap(([prefix, size]) => Array.from({ length: size }, (_, i) => [prefix + '-' + String(i + 1).padStart(3, '0'), 30]))),
  'tournament-prep': 30, 'final-table-sim': 30, 'hand-lab': 30, 'quiz-gauntlet': 30,
  'bluff-catcher': 30, 'mixed-strategy-lab': 30, 'study-group': 30,
  'cash-002': 35, 'cash-006': 35, 'cash-021': 34, 'cash-022': 35,
  'adv-002': 38, 'adv-006': 60, 'adv-013': 60,
});

export function reviewedQuestionCount(gameId) {
  return Object.hasOwn(counts, gameId) ? counts[gameId] : 0;
}

export function reviewedGameId(id) {
  return typeof id === 'string' && reviewedQuestionCount(id) >= trainingMasteryMinimum(1);
}

// Browser-safe mathematical truth classification for each reviewed game.
// Never exposes answer content or replaces server-side per-question review authority.
export const GTO_TRUTH_CLASSIFICATIONS = Object.freeze({
  SOLVER_VERIFIED: Object.freeze({
    code: 'SOLVER_VERIFIED',
    label: 'Solver Verified',
    summary: 'Individually Reviewed PioSOLVER Strategy Decisions With Sealed Source Evidence.',
  }),
  SOLVER_COMPARISON: Object.freeze({
    code: 'SOLVER_COMPARISON',
    label: 'Solver Comparison',
    summary: 'Individually Reviewed Suit And Blocker Frequency Comparisons From Recorded Solves.',
  }),
  MATHEMATICALLY_EXACT: Object.freeze({
    code: 'MATHEMATICALLY_EXACT',
    label: 'Exact Math Drill',
    summary: 'Individually Reviewed Closed-Form Poker Math, Equity, Pot Odds, Or Combo Exercises.',
  }),
  EDUCATIONAL_CONCEPT: Object.freeze({
    code: 'EDUCATIONAL_CONCEPT',
    label: 'Mental Game Concept',
    summary: 'Individually Reviewed Poker Psychology, Tilt Control, And Bankroll Discipline Drills.',
  }),
  UNVERIFIED: Object.freeze({
    code: 'UNVERIFIED',
    label: 'Under Review',
    summary: 'Not Currently Eligible For Live Play.',
  }),
});

const SOLVER_VERIFIED_GAME_IDS = new Set(['cash-002', 'cash-006', 'cash-021', 'cash-022']);
const SOLVER_COMPARISON_GAME_IDS = new Set(['adv-002']);

export function trainingTruthClassificationForGame(gameId) {
  if (typeof gameId !== 'string' || !reviewedGameId(gameId)) {
    return GTO_TRUTH_CLASSIFICATIONS.UNVERIFIED;
  }
  if (SOLVER_VERIFIED_GAME_IDS.has(gameId)) {
    return GTO_TRUTH_CLASSIFICATIONS.SOLVER_VERIFIED;
  }
  if (SOLVER_COMPARISON_GAME_IDS.has(gameId)) {
    return GTO_TRUTH_CLASSIFICATIONS.SOLVER_COMPARISON;
  }
  if (gameId.startsWith('psy-')) {
    return GTO_TRUTH_CLASSIFICATIONS.EDUCATIONAL_CONCEPT;
  }
  return GTO_TRUTH_CLASSIFICATIONS.MATHEMATICALLY_EXACT;
}
