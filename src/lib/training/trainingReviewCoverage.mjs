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
