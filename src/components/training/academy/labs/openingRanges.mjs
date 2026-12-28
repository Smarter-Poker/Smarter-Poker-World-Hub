// The six-max matrix and both Felt Lab generators use the same first-in ranges.
// Facing an open is a different decision and never uses these sets.
import { RANKS } from '../../../../lib/academy/showdownEvaluator.js';

const UTG = new Set([
  'AA', 'KK', 'QQ', 'JJ', 'TT', '99', '88', '77',
  '66', '55', 'AKs', 'AQs', 'AJs', 'ATs', 'A9s', 'A8s',
  'A7s', 'A6s', 'A5s', 'A4s', 'A3s', 'A2s', 'KQs', 'KJs',
  'KTs', 'K9s', 'QJs', 'QTs', 'Q9s', 'JTs', 'J9s', 'T9s',
  '98s', 'AKo', 'AQo', 'AJo', 'KQo',
]);
const HJ = new Set([
  ...UTG,
  '44', '33', 'K8s', 'K7s', 'Q8s', 'J8s', 'T8s', '97s',
  '87s', '76s', '65s', '54s', 'ATo', 'KJo', 'QJo',
]);
const CO = new Set([
  ...HJ,
  '22', 'K6s', 'K5s', 'Q7s', 'J7s', 'T7s', '86s', '75s',
  '64s', 'A9o', 'KTo', 'QTo', 'JTo',
]);
const BTN = new Set([
  ...CO,
  'K4s', 'K3s', 'K2s', 'Q6s', 'Q5s', 'Q4s', 'J6s', 'T6s',
  '96s', '85s', '53s', '43s', 'A8o', 'A7o', 'A6o', 'A5o',
  'A4o', 'A3o', 'A2o', 'K9o', 'Q9o', 'J9o', 'T9o', 'T8o',
  '98o', '87o',
]);
const SB_EXCLUDED_FROM_BTN = new Set([
  'A3o', 'A2o', 'T8o', '87o',
  '96s', '85s', '53s', '43s',
]);

const SB = new Set([...BTN].filter(code => !SB_EXCLUDED_FROM_BTN.has(code)));

export const OPENING_RANGES = { UTG, HJ, CO, BTN, SB };

export function startingCode([a, b]) {
  if (a.rank === b.rank) return a.rank + b.rank;
  const ranks = RANKS.indexOf(a.rank) > RANKS.indexOf(b.rank) ? a.rank + b.rank : b.rank + a.rank;
  return ranks + (a.suit === b.suit ? 's' : 'o');
}
