import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { getPsychologyQuestions } from '../src/data/psychologyQuestionBank.js';
import { APPROVED_TRAINING_QUESTION_REVIEWS } from '../src/lib/training/approvedQuestionReviews.mjs';
import { evaluateTrainingQuestionReview } from '../src/lib/training/questionReviewContract.mjs';
import { validateReviewPackage } from '../scripts/training-question-review.mjs';

const { banks, packets } = JSON.parse(readFileSync(new URL('../docs/training/reviews/2026-12-13-mental-skills.json', import.meta.url)));

test('each mental skill retains thirty individually reviewed scenarios with the exact authored key', () => {
  const ids = [2, 4, 5, 6, 7, 8, 9, 10, 12, 13, 16, 17, 18].map(n => 'psy-' + String(n).padStart(3, '0'));
  assert.deepEqual(Object.keys(banks).sort(), ids);
  assert.equal(packets.length, 390);
  assert.equal(new Set(packets.map(p => p.question.scenario.description)).size, 390);
  for (const id of ids) {
    for (const field of ['proposalSHA256', 'trialSHA256', 'rollbackRehearsalSQLSHA256']) assert.match(banks[id][field], /^[a-f0-9]{64}$/);
    const questions = getPsychologyQuestions(id, 12, 30);
    assert.equal(questions.length, 30);
    const keys = [];
    for (let slot = 0; slot < 30; slot++) {
      const qid = 'psych_' + id + '_' + slot;
      const original = questions.find(q => q.id === qid);
      const packet = packets.find(p => p.question.id === qid);
      const { question, review } = packet;
      assert.equal(question.gameId, id);
      assert.equal(question.solverPolicy.kind, 'curated');
      assert.equal(question.source, 'PSYCHOLOGY_BANK');
      assert.equal(question.question, original.question);
      assert.equal(question.scenario.description, original.scenario.description);
      assert.deepEqual(question.options.map(({id, text}) => ({id, text})), original.options);
      assert.equal(question.explanation, original.explanation);
      assert.equal(question.correctAnswer, original.correctAnswer);
      assert.equal(review.evidence.kind, 'authored_concept');
      assert.equal(review.evidence.policyChecksum, question.policyChecksum);
      assert.deepEqual(review, APPROVED_TRAINING_QUESTION_REVIEWS.reviews.find(r => r.reviewId === review.reviewId));
      assert.equal(validateReviewPackage(packet).eligible, true);
      assert.equal(evaluateTrainingQuestionReview(question, APPROVED_TRAINING_QUESTION_REVIEWS).eligible, true);
      keys.push(original.correctAnswer);
    }
    for (let period = 1; period <= 8; period++) {
      assert.ok(keys.some((key, index) => keys[index % period] !== key), id + ' answer cycle ' + period);
    }
  }
});
