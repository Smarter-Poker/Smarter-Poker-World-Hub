/**
 * POKER ACADEMY PLACEMENT TEST (2026-12-11)
 * ═══════════════════════════════════════════════════════════════════════════
 * Ten beginner questions, offered once to a learner who has not started.
 * Questions are delivered without their key and graded on the server. A
 * strong score (8+) credits the Chapter 1 courses whose questions were all
 * right; a weak score sends the learner to lesson 1. A placement pays no
 * Diamonds and never passes a quiz, a chapter or the final quiz.
 * ═══════════════════════════════════════════════════════════════════════════
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  PLACEMENT_COURSE_IDS,
  PLACEMENT_STRONG_CORRECT,
  PLACEMENT_TEST_QUESTIONS,
  placementCredit,
} from '../src/content/academy/placementTest.server.mjs';
import { createPlacementTestHandler, placementTestStatusFromRows } from '../src/lib/academy/placementTest.server.mjs';
import { lessonSlotsForCourse, FIRST_LESSON_HREF } from '../src/content/academy/lessonRegistry.mjs';
import { getCourseById } from '../src/content/academy/curriculum.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const SECRET = 'academy-placement-test-secret';
const UID = '00000000-0000-4000-8000-000000000101';

function createDb(initial = {}) {
  const state = {};
  for (const table of ['academy_enrollments', 'academy_assessment_attempts', 'academy_lesson_progress', 'academy_milestones'])
    state[table] = (initial[table] || []).map((row) => ({ ...row }));
  let nextId = 1;
  function builder(table) {
    const rows = state[table];
    const filters = [];
    let action = 'select', payload = null, options = {}, limit = null;
    async function run(single) {
      if (action === 'insert' || action === 'upsert') {
        const out = [];
        for (const item of Array.isArray(payload) ? payload : [payload]) {
          if (action === 'insert' && item.id && rows.some((r) => r.id === item.id)) return { data: null, error: { code: '23505' } };
          const cols = String(options.onConflict || '').split(',').filter(Boolean);
          const at = cols.length ? rows.findIndex((r) => cols.every((c) => r[c] === item[c])) : -1;
          if (at >= 0) { if (!options.ignoreDuplicates) Object.assign(rows[at], item); continue; }
          const created = { id: item.id || `${table}-${nextId++}`, ...item };
          rows.push(created);
          out.push({ ...created });
        }
        return { data: single ? out[0] ?? null : out, error: null };
      }
      const matched = rows.filter((r) => filters.every((f) => f(r)));
      if (action === 'update') { for (const r of matched) Object.assign(r, payload); return { data: null, error: null }; }
      let result = matched.map((r) => ({ ...r }));
      if (limit !== null) result = result.slice(0, limit);
      return { data: single ? result[0] ?? null : result, error: null };
    }
    const b = {
      select() { return b; },
      insert(p) { action = 'insert'; payload = p; return b; },
      upsert(p, o = {}) { action = 'upsert'; payload = p; options = o; return b; },
      update(p) { action = 'update'; payload = p; return b; },
      eq(c, v) { filters.push((r) => r[c] === v); return b; },
      neq(c, v) { filters.push((r) => r[c] !== v); return b; },
      is(c, v) { filters.push((r) => (v === null ? r[c] == null : r[c] === v)); return b; },
      gt(c, v) { filters.push((r) => r[c] > v); return b; },
      order() { return b; },
      limit(n) { limit = n; return b; },
      maybeSingle() { return run(true); },
      then(ok, fail) { return run(false).then(ok, fail); },
    };
    return b;
  }
  return { state, from: builder };
}

function handlerFor(db, uid = UID) {
  return createPlacementTestHandler({ supabase: db, attemptSecret: SECRET, now: () => Date.parse('2026-12-11T15:00:00Z'),
    getUser: async () => ({ user: { id: uid }, error: null }) });
}
function res() {
  return { statusCode: 200, body: null, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(p) { this.body = p; return this; } };
}
const KEY = new Map(PLACEMENT_TEST_QUESTIONS.map((q) => [q.id, q.correctOptionId]));
const wrongOf = (id) => ['a', 'b', 'c', 'd'].find((o) => o !== KEY.get(id));

async function deliver(db) {
  const out = res();
  await handlerFor(db)({ method: 'GET', headers: { authorization: 'Bearer t' }, query: {} }, out);
  return out;
}
async function submit(db, delivered, wrongIds = [], attemptToken = delivered.body.attempt.token) {
  const out = res();
  const answers = delivered.body.questions.map((q) => ({ questionId: q.id, versionId: q.versionId,
    selectedOptionId: wrongIds.includes(q.id) ? wrongOf(q.id) : KEY.get(q.id) }));
  await handlerFor(db)({ method: 'POST', headers: { authorization: 'Bearer t' }, body: { attempt: attemptToken, answers } }, out);
  return out;
}
const fresh = () => createDb({ academy_enrollments: [{ user_id: UID, highest_unlocked_phase: 1 }] });

test('the bank: ten beginner questions, each proving one Chapter 1 course, with a valid key', () => {
  assert.equal(PLACEMENT_TEST_QUESTIONS.length, 10);
  assert.deepEqual(PLACEMENT_COURSE_IDS, ['course-1-1', 'course-1-2', 'course-1-3', 'course-1-4']);
  for (const q of PLACEMENT_TEST_QUESTIONS) {
    assert.ok(getCourseById(q.courseId), q.id);
    assert.ok(q.options.some((o) => o.id === q.correctOptionId), `${q.id} key is an option`);
    assert.equal(new Set(q.options.map((o) => o.id)).size, q.options.length);
    assert.ok(q.explanation.length > 40);
    assert.match(q.versionId, new RegExp(`^${q.id}@[0-9a-f]{64}$`));
  }
});

test('delivery never ships the answer key or the explanations', async () => {
  const db = fresh();
  const out = await deliver(db);
  assert.equal(out.statusCode, 200);
  assert.equal(out.body.questions.length, 10);
  const text = JSON.stringify(out.body);
  assert.doesNotMatch(text, /correctOptionId|explanation/);
  assert.ok(out.body.attempt?.token);
});

test('a strong score credits the courses proved in full; a missed question keeps its course', async () => {
  const db = fresh();
  const delivered = await deliver(db);
  const out = await submit(db, delivered, ['pt-5']);
  assert.equal(out.statusCode, 200);
  assert.equal(out.body.tier, 'strong');
  assert.equal(out.body.correctCount, 9);
  assert.deepEqual(out.body.creditedCourseIds, ['course-1-1', 'course-1-3', 'course-1-4']);
  assert.equal(out.body.diamondsAwarded, 0);
  const credited = db.state.academy_lesson_progress.filter((r) => r.status === 'completed').map((r) => r.lesson_id).sort();
  const expected = ['course-1-1', 'course-1-3', 'course-1-4'].flatMap((c) => lessonSlotsForCourse(c).map((s) => s.id)).sort();
  assert.deepEqual(credited, expected);
  assert.equal(out.body.next.kind, 'course_quiz', 'a placed learner proves the credit with the course quiz');
  assert.equal(out.body.next.href, '/hub/training/academy/exam/course-1-1');
  // Nothing else is granted: no quiz pass, no badge, no unlock.
  assert.equal(db.state.academy_milestones.length, 0);
  const attempts = db.state.academy_assessment_attempts;
  assert.equal(attempts.length, 1);
  assert.equal(attempts[0].assessment_type, 'placement');
  assert.equal(attempts[0].target_id, 'placement-test');
  assert.equal(db.state.academy_enrollments[0].highest_unlocked_phase, 1);
  assert.equal(db.state.academy_enrollments[0].placement_completed, true);
});

test('a weak score credits nothing and sends the learner to lesson 1 with encouragement', async () => {
  const db = fresh();
  const delivered = await deliver(db);
  const out = await submit(db, delivered, ['pt-1', 'pt-2', 'pt-4', 'pt-5', 'pt-7', 'pt-9']);
  assert.equal(out.body.tier, 'weak');
  assert.deepEqual(out.body.creditedCourseIds, []);
  assert.equal(db.state.academy_lesson_progress.length, 0);
  assert.equal(out.body.next.href, FIRST_LESSON_HREF);
  assert.match(out.body.message, /Everyone Starts Somewhere/);
  // Results explain every answer after grading.
  assert.equal(out.body.results.length, 10);
  assert.ok(out.body.results.every((r) => r.explanation && r.correctOptionId));
});

test('a middle score credits nothing: only a strong score skips lessons', () => {
  const results = PLACEMENT_TEST_QUESTIONS.map((q, i) => ({ questionId: q.id, isCorrect: i < PLACEMENT_STRONG_CORRECT - 1 }));
  const credit = placementCredit(results);
  assert.equal(credit.tier, 'steady');
  assert.deepEqual(credit.creditedLessonIds, []);
});

test('once per account, only before starting, and a lost response replays the same receipt', async () => {
  const db = fresh();
  const delivered = await deliver(db);
  const first = await submit(db, delivered, []);
  assert.equal(first.statusCode, 200);
  const replay = await submit(db, delivered, []);
  assert.equal(replay.statusCode, 200, 'the same attempt and answers replay');
  assert.equal(db.state.academy_assessment_attempts.length, 1);
  const changed = await submit(db, delivered, ['pt-1']);
  assert.equal(changed.statusCode, 409, 'a different answer set for the same attempt is refused');
  const again = await deliver(db);
  assert.equal(again.statusCode, 409);
  assert.equal(again.body.code, 'ACADEMY_PLACEMENT_TAKEN');

  const started = createDb({ academy_lesson_progress: [{ user_id: UID, lesson_id: 'lesson-1-1-1', course_id: 'course-1-1', status: 'completed' }] });
  const refused = await deliver(started);
  assert.equal(refused.statusCode, 409);
  assert.equal(refused.body.code, 'ACADEMY_PLACEMENT_STARTED');
});

test('a forged or foreign attempt is refused', async () => {
  const db = fresh();
  const delivered = await deliver(db);
  const forged = await submit(db, delivered, [], delivered.body.attempt.token.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A')));
  assert.equal(forged.statusCode, 409);
  assert.equal(db.state.academy_lesson_progress.length, 0);
});

test('the progress snapshot offers the test only while it is eligible', () => {
  assert.equal(placementTestStatusFromRows({ completedLessonIds: [], attempts: [] }).eligible, true);
  assert.equal(placementTestStatusFromRows({ completedLessonIds: ['lesson-1-1-1'], attempts: [] }).eligible, false);
  assert.equal(placementTestStatusFromRows({ attempts: [{ assessment_type: 'course_quiz', target_id: 'course-1-1' }] }).eligible, false);
  const taken = placementTestStatusFromRows({ attempts: [{ assessment_type: 'placement', target_id: 'placement-test', score_pct: 90, correct_count: 9, total_count: 10 }] });
  assert.equal(taken.eligible, false);
  assert.equal(taken.taken, true);
  assert.equal(placementTestStatusFromRows({ attempts: [{ assessment_type: 'placement', target_id: 'placement' }] }).eligible, true,
    'the optional study diagnostic is not the placement test');
});

test('wiring: a full page, offered on the home, the key stays on the server', () => {
  const page = read('pages/hub/poker-academy/placement-test.js');
  assert.doesNotMatch(page, /placementTest\.server|academyEngine\.server/);
  assert.match(page, /\/api\/training\/academy\/placement-test/);
  const home = read('pages/hub/training/academy/index.js');
  assert.match(home, /progress\?\.placementTest\?\.eligible && <AcademyPlacementOffer \/>/);
  const offer = read('src/components/training/academy/AcademyPlacementOffer.jsx');
  assert.match(offer, /Already Know The Rules\? Take The Placement Test/);
  const progress = read('pages/api/training/academy/progress.js');
  assert.match(progress, /placementTest: placementTestStatusFromRows/);
  const content = read('src/content/academy/placementTest.server.mjs');
  assert.match(content, /REWARDS: a placement pays no Diamonds/);
  assert.match(content, /GRADUATION: a placement credits lessons only/);
});

test('placement specifies street counts, blind exceptions and initial action', () => {
  const byId = n => PLACEMENT_TEST_QUESTIONS.find(q => q.id === 'pt-' + n);
  assert.match(byId(1).explanation, /Three arrive on the flop, one on the turn and one on the river/);
  assert.match(byId(2).explanation, /Heads-up, the button posts the small blind/);
  assert.match(byId(9).prompt, /no straddle/);
  assert.match(byId(9).explanation, /A raise can bring the action back/);
});
