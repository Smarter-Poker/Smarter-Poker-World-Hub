import assert from 'node:assert/strict';
import test from 'node:test';
import SolverPolicyService from '../src/services/SolverPolicyService.js';
import { buildComboArithmeticQuestion } from '../src/lib/training/comboArithmetic.mjs';
import { generateCuratedPokerConceptBatch } from '../src/lib/training/curatedPokerConcepts.js';
import { applyDifficultyToQuestion } from '../src/lib/training/difficultyQuestionContract.mjs';
import { formatTrainingQuestionPrompt } from '../src/lib/training/formatQuestionPrompt.mjs';
import { reviewedPresentationMatches, trainingQuestionReviewPrerequisites } from '../src/lib/training/questionReviewContract.mjs';
import { enforceTrainingQuestionContract } from '../src/lib/training/questionContract.mjs';
import { buildTrainingCacheRow } from '../src/lib/training/cacheTruthPersistence.mjs';
import { enumerateVisibleCombos } from './helpers/comboEnumeration.mjs';

test('all 60 displayed counting exercises agree with independent exhaustive card enumeration', () => {
  const service = new SolverPolicyService();
  const ranks = [0, 0, 0, 0];
  const keys = [0, 0, 0, 0];
  const prompts = new Set();
  let examined = 0;
  for (let slot = 0; slot < 60; slot++) {
    const raw = buildComboArithmeticQuestion(slot);
    const question = enforceTrainingQuestionContract(service.attachToQuestion(raw, 'get-question'));
    const row = buildTrainingCacheRow({
      question, gameId: 'adv-013', questionKind: 'PIO', gameType: 'cash', level: 1,
    });
    const q = row.question_data;
    assert.equal(q.id, `curated_adv-013_L1_math_${slot}_combo_math_v3`);
    assert.equal(q.solverPolicy.kind, 'curated');
    assert.equal(trainingQuestionReviewPrerequisites(q).eligible, true);
    assert.deepEqual(q.scenario, {
      isConceptQuestion: true, isExactArithmetic: true, variant: 'nlh',
      description: 'Count The Unblocked Two-Card Combinations', action: '', context: '',
    });
    const prompt = formatTrainingQuestionPrompt(q.question);
    prompts.add(prompt);
    const proof = enumerateVisibleCombos(prompt);
    examined += proof.examined;
    const expected = `${proof.total} Combos`;
    const terms = proof.counts.map(([name, count]) => `${name} (${count})`);
    assert.ok(q.explanation.startsWith(`Remove ${proof.removed.join(' ')}.`));
    assert.ok(q.explanation.endsWith(`${terms.join(' + ')} = ${expected}.`));
    assert.equal(q.correctAnswerText, expected);
    assert.equal(new Set(q.options.map(o => o.text)).size, 4);
    for (const option of q.options) {
      assert.match(option.text, /^[1-9]\d* Combos$/);
      assert.equal(option.label, option.text);
      assert.equal(option.text === expected, option.id === q.correctAnswer);
      assert.equal(row.canonical_policy.distribution[option.id], Number(option.text === expected));
    }
    keys[q.options.findIndex(o => o.text === expected)]++;
    ranks[q.options.filter(o => parseInt(o.text, 10) < proof.total).length]++;
    for (const difficulty of ['beginner', 'standard', 'expert']) {
      const displayed = applyDifficultyToQuestion(q, difficulty);
      assert.equal(displayed.correctAnswer, q.correctAnswer);
      assert.equal(reviewedPresentationMatches(q, displayed), true);
      assert.deepEqual(displayed.options.map(o => o.frequency), q.options.map(o => o.frequency));
    }
  }
  assert.equal(prompts.size, 60);
  assert.equal(examined, 62664);
  assert.deepEqual(keys, [15, 15, 15, 15]);
  assert.deepEqual(ranks, [15, 15, 15, 15]);
});

test('invalid counting slots and malformed card sets cannot masquerade as a new problem', () => {
  for (const slot of [-1, 60, 1.5, null, '1', NaN]) assert.equal(buildComboArithmeticQuestion(slot), null);
  const prompt = formatTrainingQuestionPrompt(buildComboArithmeticQuestion(0).question);
  assert.throws(() => enumerateVisibleCombos(prompt.replace('Kh Qh', 'Kh Kh')));
  assert.throws(() => enumerateVisibleCombos(prompt.replace('Kh Qh', 'Kh Xh')));
  assert.throws(() => enumerateVisibleCombos(prompt.replace('AA, KK', 'AA, AA')));
});

test('counting slots keep one stable identity and no unrelated table simulation across levels', () => {
  const source = Array.from({ length: 60 }, (_, i) => buildComboArithmeticQuestion(i));
  for (const level of [1, 2, 12]) {
    const batch = generateCuratedPokerConceptBatch({
      gameId: 'adv-013', count: 60, level, seenIds: [source[1].id],
    });
    assert.deepEqual(batch, source.filter((_, i) => i !== 1));
  }
});
