import { comboArithmeticInputs, exactRangeComboCount } from './deterministicMathGames.mjs';

export const COMBO_ARITHMETIC_REVISION = '_combo_math_v3';

// Freeze the reviewed option order across every level and replay. Shuffle
// numeric rank and letter separately so neither predicts the other.
function shuffle(values, seed) {
  for (let i = values.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = Math.floor((seed / 2 ** 32) * (i + 1));
    [values[i], values[j]] = [values[j], values[i]];
  }
  return values;
}
const ranks = seed => shuffle(Array.from({ length: 60 }, (_, i) => i % 4), seed);
const numericRank = ranks(20261213);
const answerPosition = ranks(13061220);

export function buildComboArithmeticQuestion(slot) {
  const inputs = comboArithmeticInputs(slot);
  if (!inputs) return null;
  const { heroCards, boardCards, range } = inputs;
  const dead = [...heroCards, ...boardCards];
  if (new Set(dead).size !== dead.length || new Set(range).size !== range.length) return null;
  const result = exactRangeComboCount(range, dead);
  if (!result) return null;
  const { total, breakdown } = result;
  const low = total - numericRank[slot];
  if (low <= 0) return null;
  const choices = shuffle([low, low + 1, low + 2, low + 3].filter(n => n !== total), (slot + 1) * 7919);
  choices.splice(answerPosition[slot], 0, total);
  const options = choices.map((n, i) => ({ id: 'abcd'[i], text: `${n} Combos`, label: `${n} Combos` }));
  const answer = options[answerPosition[slot]];
  const parts = breakdown.map(({ handClass, count }) => `${handClass} (${count})`).join(' + ');
  return {
    id: `curated_adv-013_L1_math_${slot}${COMBO_ARITHMETIC_REVISION}`,
    gameId: 'adv-013',
    level: 1,
    type: 'CONCEPT',
    source: 'CURATED_SCENARIO',
    dataQuality: 'CURATED',
    evidenceDisclosure: 'Exact card count. No solver strategy, frequencies or EV are claimed.',
    question: `You Hold ${heroCards.join(' ')}. The Board Is ${boardCards.join(' ')}. How Many Exact Combinations Remain In {${range.join(', ')}} After Removing Those Cards?`,
    scenario: {
      isConceptQuestion: true,
      isExactArithmetic: true,
      variant: 'nlh',
      description: 'Count The Unblocked Two-Card Combinations',
    },
    options,
    correctAnswer: answer.id,
    correctAnswerText: answer.text,
    explanation: `Remove ${dead.join(' ')}. Count Each Pair Of Cards Once. Suited Hands Use Matching Suits And Offsuit Hands Use Different Suits. ${parts} = ${total} Combos.`,
  };
}
