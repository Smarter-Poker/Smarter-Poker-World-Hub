import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { APPROVED_TRAINING_QUESTION_REVIEWS } from '../src/lib/training/approvedQuestionReviews.mjs';
import { validateReviewPackage } from '../scripts/training-question-review.mjs';
import SolverPolicyService from '../src/services/SolverPolicyService.js';
import { buildEvArithmeticQuestion } from '../src/lib/training/evArithmetic.mjs';
import { generateCuratedPokerConceptBatch } from '../src/lib/training/curatedPokerConcepts.js';
import { applyDifficultyToQuestion } from '../src/lib/training/difficultyQuestionContract.mjs';
import { formatTrainingQuestionPrompt } from '../src/lib/training/formatQuestionPrompt.mjs';
import { reviewedPresentationMatches, trainingQuestionReviewPrerequisites } from '../src/lib/training/questionReviewContract.mjs';
import { enforceTrainingQuestionContract } from '../src/lib/training/questionContract.mjs';
import { buildTrainingCacheRow } from '../src/lib/training/cacheTruthPersistence.mjs';

// Read only the visible terms. A 100-share ledger independently measures the
// net return of winning the pot plus the opposing bet vs losing the call.
// Fractional pots split at showdown count toward the same equity share.
function settle(prompt) {
  const match = /^Heads-Up On The River With No Rake\. The Pot Is (\d+) Chips Before Your Opponent Bets (\d+) Chips\. Calling The Full Bet Closes The Action\. (?:Assume (\d+)% Showdown Equity\. What Is The EV Of Calling Compared With Folding|What Showdown Equity Makes Calling Break Even Against Folding)\?$/.exec(prompt);
  assert.ok(match, prompt);
  const [, pot, bet, equity] = match.map(Number);
  assert.ok(pot > 0 && bet > 0);
  const net = share => (pot + bet) * share - bet * (100 - share);
  const threshold = Number.isNaN(equity);
  const solutions = Array.from({ length: 101 }, (_, i) => i).filter(i => net(i) === 0);
  assert.equal(solutions.length, 1);
  const value = threshold ? solutions[0] : net(equity) / 100;
  assert.ok(Number.isInteger(value));
  return { pot, bet, equity, threshold, value };
}

test('all 60 displayed river problems settle exactly and every distractor fails', () => {
  const service = new SolverPolicyService();
  const { packets } = JSON.parse(readFileSync(new URL('../docs/training/reviews/2026-12-13-ev-calculations.json', import.meta.url)));
  assert.equal(packets.length, 60);
  const slots = new Set();
  const keys = [0, 0, 0, 0];
  const ranks = [0, 0, 0, 0];
  const prices = new Set();
  const signs = new Set();
  let evCount = 0;
  for (let slot = 0; slot < 60; slot++) {
    const raw = buildEvArithmeticQuestion(slot);
    const question = enforceTrainingQuestionContract(service.attachToQuestion(raw, 'get-question'));
    const row = buildTrainingCacheRow({
      question, gameId: 'adv-006', questionKind: 'PIO', gameType: 'cash', level: 1,
    });
    const q = row.question_data;
    assert.equal(q.id, `curated_adv-006_L1_math_${slot}_ev_math_v3`);
    const packet = packets.find(p => p.question.id === q.id);
    assert.ok(packet);
    assert.deepEqual(packet.question, { ...JSON.parse(JSON.stringify(q)), policyChecksum: packet.review.evidence.policyChecksum });
    assert.deepEqual(packet.review, APPROVED_TRAINING_QUESTION_REVIEWS.reviews.find(r => r.reviewId === packet.review.reviewId));
    assert.equal(validateReviewPackage(packet).eligible, true);
    assert.equal(q.solverPolicy.kind, 'curated');
    assert.equal(q.solverPolicy.key.street, 'river');
    assert.equal(q.scenario.street, 'river');
    assert.equal(q.scenario.isExactArithmetic, true);
    assert.equal(trainingQuestionReviewPrerequisites(q).eligible, true);
    const { pot, bet, equity, threshold, value } = settle(formatTrainingQuestionPrompt(q.question));
    assert.deepEqual(packet.automatedChecks.settlement, {
      netWin: pot + bet, netLoss: -bet, equityPercent: threshold ? value : equity,
      netPerHundred: threshold ? 0 : 100 * value,
    });
    slots.add(`${pot}/${bet}`);
    const total = pot + 2 * bet;
    const expected = threshold ? `${value}%` : `${value} Chips`.replace(/^-/, 'Minus ');
    assert.equal(q.correctAnswerText, expected);
    assert.ok(q.explanation.startsWith(`Final Pot = ${pot} + ${bet} + ${bet} = ${total} Chips.`));
    if (threshold) {
      prices.add(value);
      assert.ok(q.explanation.endsWith(`Required Equity = ${bet} / ${total} = ${expected}.`));
    } else {
      signs.add(Math.sign(value));
      evCount++;
      assert.ok(q.explanation.includes(`${equity}% Of ${total} = ${value + bet} Chips.`));
      assert.ok(q.explanation.endsWith(`${value + bet} - ${bet} = ${expected}.`));
    }
    const values = q.options.map(option => {
      assert.match(option.text, threshold ? /^\d+%$/ : /^(Minus )?\d+ Chips$/);
      assert.equal(option.label, option.text);
      const amount = parseInt(option.text.replace(/^Minus /, '-'), 10);
      assert.ok(threshold ? amount > 0 && amount < 50 : amount >= -bet && amount <= pot + bet);
      assert.equal(option.id === q.correctAnswer, amount === value);
      assert.equal(row.canonical_policy.distribution[option.id], Number(amount === value));
      return amount;
    });
    assert.equal(new Set(values).size, 4);
    keys[values.indexOf(value)]++;
    ranks[values.filter(n => n < value).length]++;
    for (const mode of ['simple', 'grouped', 'exact']) {
      const displayed = applyDifficultyToQuestion(q, mode);
      assert.equal(reviewedPresentationMatches(q, displayed), true);
      assert.equal(displayed.correctAnswer, q.correctAnswer);
      assert.deepEqual(displayed.options.map(o => o.text), q.options.map(o => o.text));
    }
  }
  assert.equal(slots.size, 60);
  assert.equal(prices.size, 30);
  assert.equal(evCount, 30);
  assert.deepEqual(signs, new Set([-1, 0, 1]));
  assert.deepEqual(keys, [15, 15, 15, 15]);
  assert.deepEqual(ranks, [15, 15, 15, 15]);
});

test('EV slots reject invalid IDs and preserve the reviewed exercise across campaigns', () => {
  for (const bad of [-1, 60, NaN, 2.5, null, '1']) assert.equal(buildEvArithmeticQuestion(bad), null);
  const exercises = Array.from({ length: 60 }, (_, i) => buildEvArithmeticQuestion(i));
  for (const level of [1, 2, 12]) {
    const batch = generateCuratedPokerConceptBatch({
      gameId: 'adv-006', count: 60, level, seenIds: [exercises[1].id],
    });
    assert.deepEqual(batch, exercises.filter((_, i) => i !== 1));
  }
});
