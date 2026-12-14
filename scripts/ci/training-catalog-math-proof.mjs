import { isCatalogLesson } from '../../src/lib/training/catalogLessons.mjs';
import { buildCatalogExercise } from '../../src/lib/training/catalogExercises.mjs';
import { buildEvArithmeticQuestion } from '../../src/lib/training/evArithmetic.mjs';
import { buildComboArithmeticQuestion } from '../../src/lib/training/comboArithmetic.mjs';
import {
  DISTINCT_MATH_CURRICULUM_SIZE, distinctMathCurriculumSuffix, distinctMathQuestionId,
} from '../../src/lib/training/cacheContract.mjs';
import {
  buildClockManagementDrill, buildLateRegIcmDrill,
  buildMultiwayPostflopDrill, buildPlo4CashMathDrill,
} from '../../src/lib/training/deterministicMathGames.mjs';
import { formatTrainingQuestionPrompt } from '../../src/lib/training/formatQuestionPrompt.mjs';

const defaultCurricula = new Map([
  ['adv-006', ['nlh', buildEvArithmeticQuestion]],
  ['adv-013', ['nlh', buildComboArithmeticQuestion]],
  ['cash-005', ['plo4', buildPlo4CashMathDrill]],
  ['cash-016', ['nlh', buildMultiwayPostflopDrill]],
  ['mtt-022', ['nlh', buildClockManagementDrill]],
  ['mtt-023', ['nlh', buildLateRegIcmDrill]],
]);

export const requiresCatalogMathProof = gameId => isCatalogLesson(gameId) || defaultCurricula.has(gameId);

function normalizedText(value) {
  return typeof value === 'string' ? value.replace(/\s+/gu, ' ').trim() : '';
}

// Catalog Play starts a level-one full round. Compare what the browser actually
// displayed and submitted with the authored slot, without publishing either.
export function catalogMathProof(gameId, openingHands) {
  if (!isCatalogLesson(gameId)) return historicalCatalogMathProof(gameId, openingHands);
  const promptsById = new Map();
  for (let slot = 0; slot < 30; slot++) {
    const question = buildCatalogExercise(gameId, slot);
    promptsById.set(question.id, normalizedText(formatTrainingQuestionPrompt(question.question)));
  }
  return compareOpeningHands(promptsById, openingHands);
}

// Reproduce prior evidence for superseded drills. The live collector must
// never accept an old curriculum for a game that now has catalog exercises.
export function historicalCatalogMathProof(gameId, openingHands) {
  const [variant, build] = defaultCurricula.get(gameId);
  const revision = distinctMathCurriculumSuffix(gameId, variant);
  const promptsById = new Map();
  for (let slot = 0; slot < DISTINCT_MATH_CURRICULUM_SIZE; slot++) {
    const id = distinctMathQuestionId(gameId, 1, slot, revision);
    promptsById.set(id, normalizedText(formatTrainingQuestionPrompt(build(slot, 1).question)));
  }
  return compareOpeningHands(promptsById, openingHands);
}

function compareOpeningHands(promptsById, openingHands) {
  const canonicalIds = new Set();
  const renderedPrompts = new Set();
  let canonicalHands = 0;
  let matchingPrompts = 0;
  for (const hand of openingHands) {
    const text = normalizedText(hand.text);
    if (text) renderedPrompts.add(text);
    if (hand.displayedId !== hand.gradedId || !promptsById.has(hand.gradedId)) continue;
    canonicalHands++;
    canonicalIds.add(hand.gradedId);
    if (text && text === promptsById.get(hand.gradedId)) matchingPrompts++;
  }
  return {
    openingHands: openingHands.length,
    canonicalHands,
    distinctSlots: canonicalIds.size,
    matchingPrompts,
    distinctPrompts: renderedPrompts.size,
  };
}

export function completeCatalogMathProof(proof) {
  return proof?.openingHands === 20 && proof.canonicalHands === 20 && proof.distinctSlots === 20
    && proof.matchingPrompts === 20 && proof.distinctPrompts === 20;
}
