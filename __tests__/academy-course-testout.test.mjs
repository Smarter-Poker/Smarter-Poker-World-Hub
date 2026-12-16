/**
 * POKER ACADEMY COURSE TEST-OUT (2026-12-09)
 * ═══════════════════════════════════════════════════════════════════════════
 * An experienced player may skip the course they are reading by passing its
 * test-out: the official course quiz questions, served blind and graded only
 * on the server at 90% or more, once per course. A pass counts as the course
 * quiz pass, credits that course's lessons (written by the grading service),
 * unlocks the next course and pays the course-complete Diamonds once, ever.
 * A miss records the attempt and nothing else. Phase exams and the final quiz
 * still need their own passes.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

import * as curriculumMod from '../src/content/academy/curriculum.js';
import * as questionBankMod from '../src/content/academy/questionBank.server.js';
import * as academyEngineMod from '../src/lib/academy/academyEngine.server.js';
import * as readerCheckpointMod from '../src/lib/academy/readerCheckpoint.server.mjs';
import * as recentStudyFocusMod from '../src/lib/academy/recentStudyFocus.mjs';
import * as assessmentAttemptMod from '../src/lib/academy/assessmentAttempt.server.mjs';
import * as rewardLedgerMod from '../src/lib/academy/academyRewardLedger.server.mjs';
import { academyCourseOrder, academyTestOutHref, ACADEMY_TESTOUT_PASS_PCT } from '../src/lib/academy/courseOrder.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { ACADEMY_PHASES } = curriculumMod;
const PHASE1 = ACADEMY_PHASES[0];
const [C11, C12] = PHASE1.courses;
const BANK = questionBankMod.ACADEMY_QUESTION_BANK_VERSION;
const ATTEMPT_SECRET = 'academy-testout-attempt-secret';

function loadApi(relPath) {
  const absPath = path.join(ROOT, relPath);
  const source = fs.readFileSync(absPath, 'utf8');
  const transpiled = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022, esModuleInterop: true,
  }, fileName: absPath }).outputText;
  const mod = { exports: {} };
  const localRequire = (specifier) => {
    if (specifier.includes('curriculum')) return curriculumMod;
    if (specifier.includes('questionBank.server')) return questionBankMod;
    if (specifier.includes('academyEngine.server')) return academyEngineMod;
    if (specifier.includes('readerCheckpoint.server')) return readerCheckpointMod;
    if (specifier.includes('recentStudyFocus')) return recentStudyFocusMod;
    if (specifier.includes('assessmentAttempt.server')) return assessmentAttemptMod;
    if (specifier.includes('academyRewardLedger.server')) return rewardLedgerMod;
    if (specifier.endsWith('/assessmentSummary.mjs')) return createRequire(absPath)(specifier);
    if (specifier === './progress' || specifier === './progress.js') return { loadAcademyProgressSnapshot: async () => ({}) };
    // Tests pass deps.supabase; the caller-token client is never built here.
    if (specifier.includes('server/callerSupabase')) return { callerSupabase: () => { throw new Error('unmocked caller client'); } };
    if (specifier.includes('supabaseServerClient')) return { createClient: () => null };
    if (specifier.includes('serverAuth')) return { getServerUserWithFallback: async () => ({ user: null, error: new Error('unmocked') }) };
    if (specifier.includes('apiRateLimit')) return { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } };
    if (specifier.includes('trainingApiUtils')) return { withTiming: () => {}, withTrainingQueryTimeout: (p) => p };
    if (specifier.includes('apiErrorHandler')) return { reportApiError: () => {} };
    if (specifier.includes('awardGuard')) return { safeAward: async () => ({ ok: false, data: null }) };
    return require(specifier);
  };
  new vm.Script(`(function(exports, require, module, __filename, __dirname) {\n${transpiled}\n})`, { filename: absPath })
    .runInThisContext()(mod.exports, localRequire, mod, absPath, path.dirname(absPath));
  return mod.exports;
}

const { createAcademyGradeHandler } = loadApi('pages/api/training/academy/grade.js');
const { createAcademyAssessmentHandler } = loadApi('pages/api/training/academy/assessment.js');

function makeRes() {
  return { statusCode: 200, body: null, setHeader() {}, status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; } };
}

// A small in-memory Supabase. `receipt` chooses the installed reward receipt:
// 'installed' (20261208213000, course_quiz only) or 'testout' (20261209220000).
function createDb(initial = {}, receipt = 'testout') {
  let nextId = 1;
  const state = {};
  for (const table of ['academy_enrollments', 'academy_assessment_attempts', 'academy_review_queue',
    'academy_milestones', 'academy_lesson_progress']) state[table] = (initial[table] || []).map(row => ({ ...row }));
  function builder(table) {
    const rows = state[table];
    const filters = [];
    let action = 'select', payload = null, options = {}, limit = null;
    const sorters = [];
    async function run(single) {
      await Promise.resolve();
      if (action === 'insert' || action === 'upsert') {
        const items = Array.isArray(payload) ? payload : [payload];
        const out = [];
        for (const item of items) {
          if (action === 'insert' && item.id && rows.some(r => r.id === item.id)) {
            return { data: null, error: { code: '23505', message: 'duplicate key' } };
          }
          const cols = String(options.onConflict || '').split(',').map(c => c.trim()).filter(Boolean);
          const at = cols.length ? rows.findIndex(r => cols.every(c => r[c] === item[c])) : -1;
          if (at >= 0) { if (!options.ignoreDuplicates) { Object.assign(rows[at], item); out.push({ ...rows[at] }); } continue; }
          const created = { id: item.id || `${table}-${nextId++}`, ...item };
          rows.push(created);
          out.push({ ...created });
        }
        return { data: single ? out[0] ?? null : out, error: null };
      }
      const matched = rows.filter(r => filters.every(f => f(r)));
      if (action === 'update') {
        for (const r of matched) Object.assign(r, payload);
        return { data: single ? matched[0] ?? null : matched, error: null };
      }
      let result = matched.map(r => ({ ...r }));
      for (let i = sorters.length - 1; i >= 0; i -= 1) {
        const { col, asc } = sorters[i];
        result.sort((a, b) => (a[col] === b[col] ? 0 : (a[col] < b[col] ? -1 : 1) * (asc ? 1 : -1)));
      }
      if (limit !== null) result = result.slice(0, limit);
      return { data: single ? result[0] ?? null : result, error: null };
    }
    const b = {
      select() { return b; },
      insert(p) { action = 'insert'; payload = p; return b; },
      upsert(p, o = {}) { action = 'upsert'; payload = p; options = o; return b; },
      update(p) { action = 'update'; payload = p; return b; },
      eq(c, v) { filters.push(r => r[c] === v); return b; },
      neq(c, v) { filters.push(r => r[c] !== v); return b; },
      is(c, v) { filters.push(r => (v === null ? r[c] == null : r[c] === v)); return b; },
      lte(c, v) { filters.push(r => r[c] != null && String(r[c]) <= String(v)); return b; },
      gt(c, v) { filters.push(r => r[c] > v); return b; },
      lt(c, v) { filters.push(r => r[c] < v); return b; },
      order(col, { ascending = true } = {}) { sorters.push({ col, asc: ascending }); return b; },
      limit(n) { limit = n; return b; },
      maybeSingle() { return run(true); },
      then(ok, fail) { return run(false).then(ok, fail); },
    };
    return b;
  }
  return {
    state,
    from: builder,
    async rpc(name, args) {
      const pass = state.academy_assessment_attempts.find(r => r.id === args.p_attempt_id && r.user_id === args.p_user_id && r.passed);
      const kinds = receipt === 'testout' ? ['course_quiz', 'course_testout'] : ['course_quiz'];
      if (name === 'record_academy_reward_milestone') {
        const course = pass && kinds.includes(pass.assessment_type) && args.p_milestone_key === `academy_course_complete:${pass.target_id}`
          && args.p_badge_slug === 'course-complete';
        const perfect = pass && ['phase_exam', 'capstone'].includes(pass.assessment_type) && pass.correct_count === pass.total_count
          && args.p_milestone_key === `academy_perfect_score:${pass.target_id}`;
        if (!course && !perfect) return { data: null, error: { code: '22023', message: 'Academy reward requires its recorded qualifying attempt' } };
      } else {
        assert.equal(name, 'record_academy_pass_milestone');
        assert.ok(pass);
      }
      const had = state.academy_milestones.some(r => r.user_id === args.p_user_id && r.milestone_key === args.p_milestone_key);
      if (!had) state.academy_milestones.push({ id: `milestone-${nextId++}`, user_id: args.p_user_id, milestone_key: args.p_milestone_key,
        badge_slug: args.p_badge_slug, diamonds_awarded: Math.max(0, args.p_diamonds_awarded), award_reason: args.p_award_reason });
      return { data: !had, error: null };
    },
  };
}

function learner(uid, { receipt = 'testout', seed = {} } = {}) {
  const db = createDb({ academy_enrollments: [{ user_id: uid, current_phase: 1, current_day: 1, highest_unlocked_phase: 1,
    goal_track: 'live_cash', streak_days: 0, best_streak_days: 0, streak_shields: 1, last_activity_date: null }], ...seed }, receipt);
  const ledger = [];
  const deps = { supabase: db, rateLimitFn: () => true, serviceRoleConfigured: true, attemptSecret: ATTEMPT_SECRET,
    getUser: async () => ({ user: { id: uid }, error: null }), loadProgressSnapshotFn: async () => ({ userId: uid }),
    safeAwardFn: async (_db, args) => {
      if (ledger.some(row => row.p_reference_id === args.p_reference_id)) return { ok: true, data: { awarded: 0, reason: 'duplicate' } };
      ledger.push(args);
      return { ok: true, data: { awarded: { academy_course_complete: 5, academy_perfect_score: 10 }[args.p_action_key] ?? 25, reason: 'ok' } };
    } };
  const grade = createAcademyGradeHandler(deps), fetchExam = createAcademyAssessmentHandler(deps);
  async function get(type, targetId) {
    const res = makeRes();
    await fetchExam({ method: 'GET', headers: { authorization: 'Bearer t' }, query: { type, targetId } }, res);
    return res;
  }
  // One server-issued attempt per draft label: the same label replays the same attempt.
  const attempts = new Map();
  function attemptFor(type, targetId, questions, label) {
    const key = label ? `${type}:${targetId}:${label}` : null;
    if (key && attempts.has(key)) return attempts.get(key);
    const issued = assessmentAttemptMod.issueAssessmentAttempt({ secret: ATTEMPT_SECRET, userId: uid, assessmentType: type,
      targetId, bankVersion: BANK, questions }).token;
    if (key) attempts.set(key, issued);
    return issued;
  }
  async function submit(type, targetId, { correct = Infinity, submissionId, flip = false } = {}) {
    const questions = questionBankMod.getAssessmentQuestions(type, targetId) || questionBankMod.getAssessmentQuestions('course_quiz', C11.id);
    const res = makeRes();
    await grade({ method: 'POST', headers: { authorization: 'Bearer t' }, body: {
      assessmentType: type, targetId, bankVersion: BANK, attempt: attemptFor(type, targetId, questions, submissionId),
      answers: questions.map((q, i) => ({ questionId: q.id, versionId: q.versionId,
        selectedOptionId: (i < correct) !== flip ? q.correctOptionId : q.options.find(o => o.id !== q.correctOptionId).id })),
    } }, res);
    return res;
  }
  return { db, ledger, get, submit, order: async () => (await readerCheckpointMod.loadReaderOrder(db, uid)).order };
}

const completed = (db, uid) => db.state.academy_lesson_progress
  .filter(r => r.user_id === uid && r.status === 'completed').map(r => r.lesson_id).sort();

test('the test-out serves the official course quiz blind, at 90%, as a test-out', async () => {
  const l = learner('to-get');
  const res = await l.get('course_testout', C11.id);
  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  const bank = questionBankMod.getAssessmentQuestions('course_quiz', C11.id);
  assert.equal(res.body.assessmentType, 'course_testout');
  assert.equal(res.body.passThreshold, 90);
  assert.equal(ACADEMY_TESTOUT_PASS_PCT, 90);
  assert.equal(res.body.title, `Course ${C11.number} Test-Out: ${C11.title}`);
  assert.equal(res.body.bankVersion, BANK);
  assert.deepEqual(res.body.questions.map(q => [q.id, q.versionId]), bank.map(q => [q.id, q.versionId]));
  assert.ok(res.body.questions.every(q => q.correctOptionId === undefined && q.explanation === undefined));
  assert.match(res.body.previousHref, /lesson=lesson-1-1-1$/, 'leaving returns to the lesson being read');
  assert.equal(academyTestOutHref(C11.id), '/hub/training/academy/exam/course-1-1?mode=testout');
});

test('passing a test-out credits the course lessons on the server, unlocks the next course and pays the course once', async () => {
  const uid = 'to-pass';
  const l = learner(uid, { seed: { academy_lesson_progress: [
    { user_id: uid, lesson_id: C11.lessons[0].id, phase_id: 'phase-1', course_id: C11.id, status: 'completed', completed_at: 'earlier', reader_page: 4 },
    { user_id: uid, lesson_id: C11.lessons[1].id, phase_id: 'phase-1', course_id: C11.id, status: 'in_progress', reader_page: 2 },
  ] } });
  assert.equal((await l.order()).next.id, C11.lessons[1].id);
  assert.equal((await l.order()).canTestOut(C11.id), true, 'a learner part way through a course may still test out');
  const res = await l.submit('course_testout', C11.id, { submissionId: 'pass-1' });
  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  assert.equal(res.body.graded.passed, true);
  assert.equal(res.body.graded.passThreshold, 90);
  assert.equal(res.body.graded.results.length, 10, 'a pass shows its full answer review');
  assert.deepEqual(res.body.testedOutLessonIds, C11.lessons.map(x => x.id));
  assert.deepEqual(completed(l.db, uid), C11.lessons.map(x => x.id).sort());
  const first = l.db.state.academy_lesson_progress.find(r => r.lesson_id === C11.lessons[0].id);
  assert.equal(first.completed_at, 'earlier', 'an already completed lesson keeps its history');
  const written = l.db.state.academy_lesson_progress.filter(r => r.lesson_id !== C11.lessons[0].id);
  assert.ok(written.every(r => r.course_id === C11.id && r.phase_id === 'phase-1' && r.reader_page >= 1 && r.lab_completed !== true));
  const order = await l.order();
  assert.equal(order.next.id, C12.lessons[0].id, 'the next course is unlocked');
  assert.equal(order.canTakeAssessment(C11.id), true, 'the test-out counts as the course quiz pass');
  assert.deepEqual(res.body.rewardsAwarded.map(r => [r.milestoneKey, r.diamondsAwarded, r.firstTime]),
    [[`academy_course_complete:${C11.id}`, 5, true]]);
  assert.deepEqual(l.ledger.map(r => r.p_reference_id), [`academy_course_complete:${C11.id}:${uid}`]);
  assert.equal(l.db.state.academy_milestones.find(r => r.milestone_key === `academy_course_complete:${C11.id}`).diamonds_awarded, 5);

  // A later course quiz pass of the same course pays nothing more.
  const quiz = await l.submit('course_quiz', C11.id);
  assert.equal(quiz.statusCode, 200, JSON.stringify(quiz.body));
  assert.deepEqual(quiz.body.rewardsAwarded, []);
  assert.equal(l.ledger.length, 1);
  // The course is complete, so its test-out is closed.
  const again = await l.get('course_testout', C11.id);
  assert.equal(again.statusCode, 409);
  assert.equal(again.body.code, 'ACADEMY_TESTOUT_UNAVAILABLE');
  assert.match(again.body.nextHref, /lesson=lesson-1-2-1$/);
});

test('exactly 90% passes and anything below is a free miss that leaves the learner on the lessons, once per course', async () => {
  const pass = learner('to-ninety');
  const ninety = await pass.submit('course_testout', C11.id, { correct: 9 });
  assert.equal(ninety.body.graded.scorePct, 90);
  assert.equal(ninety.body.graded.passed, true);

  const uid = 'to-miss';
  const l = learner(uid);
  const miss = await l.submit('course_testout', C11.id, { correct: 8, submissionId: 'miss-1' });
  assert.equal(miss.statusCode, 200, JSON.stringify(miss.body));
  assert.equal(miss.body.graded.scorePct, 80);
  assert.equal(miss.body.graded.passed, false, '80% passes a quiz but not a test-out');
  assert.deepEqual(miss.body.graded.results, [], 'a missed test-out does not hand out the course quiz answers');
  assert.ok(miss.body.graded.conceptBreakdown.length > 0, 'it still says where to focus');
  assert.deepEqual(miss.body.testedOutLessonIds, []);
  assert.deepEqual(miss.body.rewardsAwarded, []);
  assert.deepEqual(completed(l.db, uid), []);
  assert.equal(l.db.state.academy_review_queue.length, 0);
  assert.equal(l.db.state.academy_milestones.length, 0);
  assert.equal(l.ledger.length, 0);
  const order = await l.order();
  assert.equal(order.next.id, C11.lessons[0].id);
  assert.equal(order.canReadLesson(C11.lessons[0].id), true);
  assert.equal(order.canTakeAssessment(C11.id), false, 'the course quiz still waits for the lessons');

  for (const res of [await l.get('course_testout', C11.id), await l.submit('course_testout', C11.id, { submissionId: 'miss-2' })]) {
    assert.equal(res.statusCode, 409);
    assert.equal(res.body.code, 'ACADEMY_TESTOUT_USED');
    assert.match(res.body.nextHref, /lesson=lesson-1-1-1$/);
  }
  const replay = await l.submit('course_testout', C11.id, { correct: 8, submissionId: 'miss-1' });
  assert.equal(replay.statusCode, 200, 'a lost response for the recorded miss can be retried');
  assert.equal(replay.body.attemptId, miss.body.attemptId);
  assert.equal(l.db.state.academy_assessment_attempts.length, 1);
});

test('a replayed passing test-out returns the same receipt and writes nothing twice', async () => {
  const uid = 'to-replay';
  const l = learner(uid);
  const first = await l.submit('course_testout', C11.id, { submissionId: 'draft-a' });
  const lessons = l.db.state.academy_lesson_progress.map(r => ({ ...r }));
  const replay = await l.submit('course_testout', C11.id, { submissionId: 'draft-a' });
  assert.equal(replay.statusCode, 200, JSON.stringify(replay.body));
  assert.equal(replay.body.attemptId, first.body.attemptId);
  assert.equal(l.db.state.academy_assessment_attempts.length, 1);
  assert.deepEqual(l.db.state.academy_lesson_progress.map(r => r.lesson_id), lessons.map(r => r.lesson_id));
  assert.equal(l.ledger.length, 1);
  assert.deepEqual(replay.body.rewardsAwarded, []);
  const changed = await l.submit('course_testout', C11.id, { submissionId: 'draft-a', flip: true });
  assert.equal(changed.statusCode, 409);
  assert.equal(changed.body.code, 'ACADEMY_SUBMISSION_CONFLICT');
});

test('before the receipt migration is installed a test-out pays nothing, never fails, and the next quiz pass pays once', async () => {
  const uid = 'to-pending';
  const l = learner(uid, { receipt: 'installed' });
  const res = await l.submit('course_testout', C11.id);
  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  assert.equal(res.body.graded.passed, true);
  assert.deepEqual(res.body.rewardsAwarded.map(r => [r.milestoneKey, r.diamondsAwarded, r.awardReason]),
    [[`academy_course_complete:${C11.id}`, 0, 'pending']]);
  assert.equal(l.ledger.length, 0, 'no Diamonds move without a receipt');
  assert.equal(l.db.state.academy_milestones.length, 0);
  assert.equal((await l.order()).next.id, C12.lessons[0].id, 'the skip itself does not depend on the reward');

  const quiz = await l.submit('course_quiz', C11.id);
  assert.deepEqual(quiz.body.rewardsAwarded.map(r => [r.milestoneKey, r.diamondsAwarded]), [[`academy_course_complete:${C11.id}`, 5]]);
  const quizAgain = await l.submit('course_quiz', C11.id);
  assert.deepEqual(quizAgain.body.rewardsAwarded, []);
  assert.deepEqual(l.ledger.map(r => r.p_reference_id), [`academy_course_complete:${C11.id}:${uid}`]);
});

test('a refused award after a test-out stays pending and is paid on the next quiz pass', async () => {
  const uid = 'to-frozen';
  const l = learner(uid);
  let frozen = true;
  const grade = createAcademyGradeHandler({ supabase: l.db, rateLimitFn: () => true, serviceRoleConfigured: true, attemptSecret: ATTEMPT_SECRET,
    getUser: async () => ({ user: { id: uid } }), loadProgressSnapshotFn: async () => ({ userId: uid }),
    safeAwardFn: async (_db, args) => {
      if (frozen) return { ok: true, data: { awarded: 0, reason: 'diamond_issuance_frozen' } };
      l.ledger.push(args);
      return { ok: true, data: { awarded: 5, reason: 'ok' } };
    } });
  const send = async (type) => {
    const res = makeRes();
    const qs = questionBankMod.getAssessmentQuestions('course_quiz', C11.id);
    const attempt = assessmentAttemptMod.issueAssessmentAttempt({ secret: ATTEMPT_SECRET, userId: uid, assessmentType: type,
      targetId: C11.id, bankVersion: BANK, questions: qs }).token;
    await grade({ method: 'POST', headers: { authorization: 'Bearer t' }, body: { assessmentType: type, targetId: C11.id, bankVersion: BANK, attempt,
      answers: qs.map(q => ({ questionId: q.id, versionId: q.versionId, selectedOptionId: q.correctOptionId })) } }, res);
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    return res.body;
  };
  const out = await send('course_testout');
  assert.deepEqual(out.rewardsAwarded.map(r => [r.diamondsAwarded, r.awardReason, r.firstTime]), [[0, 'diamond_issuance_frozen', true]]);
  assert.equal(l.db.state.academy_milestones[0].award_reason, 'diamond_issuance_frozen');
  frozen = false;
  const quiz = await send('course_quiz');
  assert.deepEqual(quiz.rewardsAwarded.map(r => [r.diamondsAwarded, r.firstTime]), [[5, false]]);
  assert.equal(l.db.state.academy_milestones[0].diamonds_awarded, 5);
  assert.deepEqual((await send('course_quiz')).rewardsAwarded, []);
  assert.equal(l.ledger.length, 1);
});

test('test-outs follow the course order: one course at a time, never past a phase exam, never into a locked phase', async () => {
  const uid = 'to-order';
  const l = learner(uid);
  for (const [type, target] of [['course_testout', C12.id], ['course_testout', ACADEMY_PHASES[1].courses[0].id]]) {
    const fetched = await l.get(type, target);
    const graded = await l.submit(type, target);
    for (const res of [fetched, graded]) {
      assert.equal(res.statusCode, 409);
      assert.equal(res.body.code, 'ACADEMY_SEQUENCE_LOCKED');
      assert.equal(res.body.nextLessonId, C11.lessons[0].id);
    }
  }
  assert.equal(l.db.state.academy_assessment_attempts.length, 0);
  for (const course of PHASE1.courses) {
    const res = await l.submit('course_testout', course.id);
    assert.equal(res.statusCode, 200, `${course.id}: ${JSON.stringify(res.body)}`);
  }
  const order = await l.order();
  assert.equal(order.next.kind, 'phase_exam');
  assert.equal(order.next.id, PHASE1.examId, 'the phase exam still needs its own pass');
  assert.equal((await l.submit('course_testout', ACADEMY_PHASES[1].courses[0].id)).statusCode, 409);
  assert.equal(l.db.state.academy_enrollments[0].highest_unlocked_phase, 1, 'a test-out never unlocks a phase');
  assert.equal(l.ledger.length, PHASE1.courses.length);

  // The graded pass is the authority: lost lesson rows do not undo the skip.
  l.db.state.academy_lesson_progress.length = 0;
  assert.equal((await l.order()).next.id, PHASE1.examId);

  const lockedPhase = await readerCheckpointMod.testOutEligibility(l.db, uid, {
    order: { testOutStatus: () => 'eligible', next: { href: '/x' } }, courseId: ACADEMY_PHASES[1].courses[0].id, highestUnlockedPhase: 1 });
  assert.equal(lockedPhase.status, 403);
  assert.equal(lockedPhase.data.code, 'ACADEMY_PHASE_LOCKED');
});

test('course order exposes test-out status for the course being read only', () => {
  const fresh = academyCourseOrder();
  assert.equal(fresh.testOutStatus(C11.id), 'eligible');
  assert.equal(fresh.testOutStatus(C12.id), 'locked');
  assert.equal(fresh.testOutStatus('course-9-9'), 'locked');
  const read = academyCourseOrder(C11.lessons.map(x => x.id));
  assert.equal(read.testOutStatus(C11.id), 'locked', 'with every lesson read, the course quiz is next');
  const done = academyCourseOrder([], { [C11.id]: { passed: true, testedOut: true } });
  assert.equal(done.testOutStatus(C11.id), 'passed');
  assert.deepEqual(readerCheckpointMod.testedOutLessonIds({ [C11.id]: { passed: true, testedOut: true }, [C12.id]: { passed: true } }),
    C11.lessons.map(x => x.id));
  const scores = {};
  readerCheckpointMod.recordBestAttempt(scores, { assessment_type: 'course_testout', target_id: C11.id, passed: true, score_pct: 90, graded_at: 'a' });
  readerCheckpointMod.recordBestAttempt(scores, { assessment_type: 'course_quiz', target_id: C11.id, passed: true, score_pct: 100, graded_at: 'b' });
  assert.equal(scores[C11.id].scorePct, 100);
  assert.equal(scores[C11.id].testedOut, true, 'a better quiz score keeps the test-out credit');
});

test('the receipt migration accepts test-outs for service_role only, and the exam runner names the test-out', () => {
  const sql = fs.readFileSync(path.join(ROOT, 'supabase/migrations/20261209220000_academy_course_testout_reward_receipt.sql'), 'utf8');
  assert.match(sql, /^BEGIN;$/m);
  assert.match(sql, /^COMMIT;$/m);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.record_academy_reward_milestone\(/);
  assert.match(sql, /a\.assessment_type IN \('course_quiz', 'course_testout'\)/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.record_academy_reward_milestone\(uuid, uuid, text, text, integer, text\)\s+TO service_role;/);
  assert.match(sql, /FROM PUBLIC, anon, authenticated;/);
  const page = fs.readFileSync(path.join(ROOT, 'pages/hub/training/academy/exam/[examId].js'), 'utf8');
  assert.match(page, /mode === 'testout' \? 'course_testout' : 'course_quiz'/);
  assert.match(page, /:testout' : ''/, 'a test-out draft is stored apart from the course quiz draft');
  assert.match(page, /Course Tested Out/);
  assert.match(page, /ACADEMY_TESTOUT_USED/);
  assert.match(page, /!gradedPayload\.graded\.passed && !isTestOut/, 'a missed test-out offers no retake');
  assert.doesNotMatch(page, /[–—]/);
});
