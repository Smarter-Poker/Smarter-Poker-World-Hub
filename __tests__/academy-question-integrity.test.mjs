import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import {
  ACADEMY_QUESTION_BANK_VERSION,
  ALL_ACADEMY_QUESTIONS,
  CAPSTONE_QUESTIONS,
  COURSE_QUIZ_BANKS,
  PHASE_EXAM_BANKS,
} from '../src/content/academy/questionBank.server.js';
import { gradeAssessment, sanitizeQuestionForClient } from '../src/lib/academy/academyEngine.server.js';

const courses = Object.values(COURSE_QUIZ_BANKS).flat();
const chapters = Object.values(PHASE_EXAM_BANKS).flat();
const final = CAPSTONE_QUESTIONS;
const official = [...courses, ...chapters, ...final];

// A tied length rank earns fractional credit, as if the guesser picked randomly.
function lengthGuessRates(questions, measure) {
  const hits = [0, 0, 0, 0];
  for (const question of questions) {
    const lengths = question.options.map(option => measure(option.label));
    const answer = lengths[question.options.findIndex(option => option.id === question.correctOptionId)];
    const tied = lengths.filter(n => n === answer).length;
    [...lengths].sort((a, b) => a - b).forEach((n, i) => {
      if (n === answer) hits[i] += 1 / tied;
    });
  }
  return hits.map(hit => hit / questions.length);
}

test('no length rank predicts the official answer from its characters or words', () => {
  for (const [bank, cap] of [[official, .3], [courses, .33], [chapters, .35], [final, .36]]) {
    for (const measure of [s => s.length, s => s.trim().split(/\s+/).length]) {
      const rates = lengthGuessRates(bank, measure);
      assert.ok(rates.every(rate => rate <= cap), String(rates));
    }
  }
});

test('display order is stable per learner, balanced across learners and graded by option ID', () => {
  const positions = [0, 0, 0, 0];
  const keyCounts = { a: 0, b: 0, c: 0, d: 0 };
  for (const question of official) {
    keyCounts[question.correctOptionId]++;
    const orders = new Set();
    for (let learner = 0; learner < 48; learner++) {
      const key = 'learner-' + learner;
      const delivered = sanitizeQuestionForClient(question, key);
      const ids = delivered.options.map(option => option.id);
      assert.deepEqual(ids, sanitizeQuestionForClient(question, key).options.map(option => option.id));
      assert.deepEqual([...ids].sort(), ['a', 'b', 'c', 'd']);
      positions[ids.indexOf(question.correctOptionId)]++;
      orders.add(ids.join(''));
    }
    assert.ok(orders.size >= 10, question.id);
  }
  assert.ok(Object.values(keyCounts).every(n => n / official.length < .28));
  assert.ok(positions.every(n => Math.abs(n / (48 * official.length) - .25) < .025));
  const question = official[0];
  const graded = gradeAssessment({ assessmentType: 'course_quiz', targetId: 'course-1-1', questions: [question],
    submittedAnswers: [{ questionId: question.id, selectedOptionId: question.correctOptionId }] });
  assert.equal(graded.correctCount, 1);
  assert.equal(graded.results[0].versionId, question.versionId);
});

test('pre-submit diagrams expose the deal, not the worked answer or its coaching tag', () => {
  for (const question of ALL_ACADEMY_QUESTIONS) {
    const safe = sanitizeQuestionForClient(question, 'test-profile');
    assert.equal(safe.versionId, question.versionId);
    assert.equal(safe.conceptTag, undefined);
    assert.equal(safe.explanation, undefined);
    assert.equal(safe.correctOptionId, undefined);
    assert.equal(safe.visual?.caption, undefined);
    for (const field of ['heroCards', 'villainCards', 'board', 'pot', 'bet', 'heroPosition']) {
      assert.deepEqual(safe.visual?.[field], question.visual?.[field], question.id);
    }
  }
});

test('released question versions cannot silently change meaning or keys', () => {
  const releaseDigests = {
    'academy-official-2026-12-28-v1': '4fd225486014222e79a1afcfc93d04cf41c025740a98dc89283eaa127d503bac',
    'academy-official-2026-12-27-v1': 'e9fd906c9fac32260c7a3835c882833cfa9c1b4c4af00b17984d17217ec0b5f0',
    'academy-official-2026-12-10-v1': '8b637747e00106169e9abd66366d06d893da756a928fb70eb6da10522ebc0800',
    'academy-official-2026-12-09-v3': '7db488ed8f00bd6e047feec9cbe3823f55dd12b92a7df0f15a77fa0229ab1753',
    'academy-official-2026-12-09-v1': '53239c76630e428180dde126355ac8848527723e5f9fa52f194cf97bd076274b',
    'academy-official-2026-12-08-v4': '86f65350de52c5a160213510847d1c2d9706580019f1dede1d35d1b16885a5a5',
    'academy-official-2026-12-08-v3': '34bee9afab08904c5ede66104cca2ce3f1c6f4492641df293ebae7e7d4c86ecd',
    'academy-official-2026-12-08-v2': 'a6bc6e8c30a19c1b3f14c0c89f70a25c9ba3dd470e4b05de18ce43b6ae872d35',
  };
  const manifest = ALL_ACADEMY_QUESTIONS.map(q => [q.id, q.versionId, q.correctOptionId, q.visual, q.explanation]);
  assert.equal(new Set(ALL_ACADEMY_QUESTIONS.map(q => q.versionId)).size, ALL_ACADEMY_QUESTIONS.length);
  assert.equal(createHash('sha256').update(JSON.stringify(manifest)).digest('hex'), releaseDigests[ACADEMY_QUESTION_BANK_VERSION]);
});
