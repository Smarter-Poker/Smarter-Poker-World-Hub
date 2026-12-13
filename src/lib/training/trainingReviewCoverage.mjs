import { trainingMasteryMinimum } from './sessionAttemptContract.mjs';

// Only counts belong in the browser. Build tests compare this projection
// to the revocation-aware server selector and the reviewed source packets.
// A positive count never grants access or replaces the per-question checks.
const counts = Object.freeze({ 'cash-002': 35, 'cash-021': 34, 'adv-002': 38, 'adv-006': 60, 'adv-013': 60, 'psy-001': 30, 'psy-003': 30,
  'psy-011': 30, 'psy-014': 30, 'psy-015': 30, 'psy-019': 30, 'psy-020': 30 });

export function reviewedQuestionCount(gameId) {
  return Object.hasOwn(counts, gameId) ? counts[gameId] : 0;
}

export function reviewedGameId(id) {
  return typeof id === 'string' && reviewedQuestionCount(id) >= trainingMasteryMinimum(1);
}
