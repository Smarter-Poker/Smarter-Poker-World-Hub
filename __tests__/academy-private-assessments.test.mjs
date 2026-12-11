/**
 * POKER ACADEMY: PRIVATE, SERVER-ISSUED ASSESSMENTS (2026-12-10)
 * ═══════════════════════════════════════════════════════════════════════════
 * Chapter tests, test-outs, the capstone and the Course 2 quizzes are issued
 * and graded only on the server:
 *   - the browser never receives an answer key, and no client bundle can
 *     reach a server question bank;
 *   - every delivery is a signed attempt for one learner, one assessment and
 *     the exact question revisions; a stale draft or another account's attempt
 *     is refused;
 *   - the Spanish form is the same attempt: identical question ids, option ids
 *     and order, the same numbers and card notation;
 *   - a language switch mid-exam (and mid warm-up) keeps the attempt and the
 *     entered answers, and a late reply for an old language or account is
 *     dropped;
 *   - a test-out passes at 90% and fails at 85%.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  ROOT, assessmentAttemptMod, createDb, curriculumMod, loadApi, makeRes, questionBankMod,
} from './helpers/academy-api-harness.mjs';
import { gradeAssessment, passThresholdFor, sanitizeQuestionForClient } from '../src/lib/academy/academyEngine.server.js';
import * as spanishKit from '../src/content/academy/es/assessmentLanguage.mjs';
import { ACADEMY_TESTOUT_PASS_PCT } from '../src/lib/academy/courseOrder.mjs';
import { applyLanguageSwitch, createExamRequestGuard, REOPEN_ATTEMPT_CODES } from '../src/lib/academy/examRequestGuard.mjs';

const {
  ATTEMPT_REQUIRED_TYPES, ATTEMPT_TTL_MS, issueAssessmentAttempt, questionSetDigest, readAssessmentAttempt,
  resumableWarmupQuestionIds, verifyAssessmentAttempt,
} = assessmentAttemptMod;
const SECRET = 'academy-private-assessment-secret';
const BANK = questionBankMod.ACADEMY_QUESTION_BANK_VERSION;
const C11 = curriculumMod.ACADEMY_PHASES[0].courses[0];
const A = '00000000-0000-4000-8000-00000000a001';
const B = '00000000-0000-4000-8000-00000000b002';
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const { createAcademyAssessmentHandler } = loadApi('pages/api/training/academy/assessment.js');
const { createAcademyGradeHandler } = loadApi('pages/api/training/academy/grade.js');

function enrollment(uid) {
  return { user_id: uid, current_phase: 1, current_day: 1, highest_unlocked_phase: 1, goal_track: 'live_cash',
    streak_days: 0, best_streak_days: 0, streak_shields: 1, last_activity_date: null };
}

function learner(uid, db = createDb({ academy_enrollments: [enrollment(uid)] })) {
  const deps = { supabase: db, rateLimitFn: () => true, serviceRoleConfigured: false, attemptSecret: SECRET,
    courseLanguageKit: spanishKit, getUser: async () => ({ user: { id: uid }, error: null }),
    loadProgressSnapshotFn: async () => ({ userId: uid }) };
  const fetchExam = createAcademyAssessmentHandler(deps);
  const grade = createAcademyGradeHandler(deps);
  return {
    db,
    async get(query) {
      const res = makeRes();
      await fetchExam({ method: 'GET', headers: { authorization: 'Bearer t' }, query }, res);
      return res;
    },
    async submit(body) {
      const res = makeRes();
      await grade({ method: 'POST', headers: { authorization: 'Bearer t' }, body }, res);
      return res;
    },
  };
}

const correctAnswers = (questions) => questions.map((q) => {
  const bankQ = questionBankMod.getQuestionsByIds([q.id])[0];
  return { questionId: q.id, versionId: q.versionId, selectedOptionId: bankQ.correctOptionId };
});

// ─── The signed attempt ─────────────────────────────────────────────────────

test('an attempt names one learner, one assessment and the exact question revisions, and carries no answers', () => {
  const questions = questionBankMod.getAssessmentQuestions('course_testout', C11.id);
  const issued = issueAssessmentAttempt({ secret: SECRET, userId: A, assessmentType: 'course_testout', targetId: C11.id,
    bankVersion: BANK, questions, now: 1000 });
  assert.match(issued.id, /^[0-9a-f-]{36}$/);
  const claims = readAssessmentAttempt(issued.token, SECRET);
  assert.deepEqual(Object.keys(claims).sort(), ['aid', 'bank', 'exp', 'iat', 'qs', 'tgt', 'typ', 'uid', 'v']);
  for (const q of questions) {
    assert.ok(!issued.token.includes(q.correctOptionId + '"'), 'no answer key in the token');
  }
  const ctx = { secret: SECRET, userId: A, assessmentType: 'course_testout', targetId: C11.id, bankVersion: BANK, questions, now: 2000 };
  assert.equal(verifyAssessmentAttempt(issued.token, ctx).ok, true);
  assert.equal(verifyAssessmentAttempt(issued.token, { ...ctx, userId: B }).data.code, 'ACADEMY_ATTEMPT_ACCOUNT_CHANGED');
  assert.equal(verifyAssessmentAttempt(issued.token, { ...ctx, targetId: 'course-1-2' }).data.code, 'ACADEMY_ATTEMPT_INVALID');
  assert.equal(verifyAssessmentAttempt(issued.token, { ...ctx, assessmentType: 'course_quiz' }).data.code, 'ACADEMY_ATTEMPT_INVALID');
  assert.equal(verifyAssessmentAttempt(issued.token, { ...ctx, bankVersion: 'retired' }).data.code, 'ACADEMY_ASSESSMENT_VERSION_CHANGED');
  const revised = questions.map((q, i) => (i === 3 ? { ...q, versionId: `${q.versionId}-r2` } : q));
  assert.equal(verifyAssessmentAttempt(issued.token, { ...ctx, questions: revised }).data.code, 'ACADEMY_ASSESSMENT_VERSION_CHANGED');
  assert.equal(verifyAssessmentAttempt(issued.token, { ...ctx, now: 1000 + ATTEMPT_TTL_MS }).data.code, 'ACADEMY_ATTEMPT_EXPIRED');
  assert.equal(verifyAssessmentAttempt(issued.token, { ...ctx, secret: 'another-secret-value' }).data.code, 'ACADEMY_ATTEMPT_INVALID');
  const [payload, sig] = issued.token.split('.');
  const forged = Buffer.from(JSON.stringify({ ...claims, uid: B }), 'utf8').toString('base64url');
  assert.equal(verifyAssessmentAttempt(`${forged}.${sig}`, { ...ctx, userId: B }).data.code, 'ACADEMY_ATTEMPT_INVALID');
  assert.equal(verifyAssessmentAttempt(`${payload}.${sig}.x`, ctx).data.code, 'ACADEMY_ATTEMPT_INVALID');
  assert.equal(verifyAssessmentAttempt(undefined, ctx).data.code, 'ACADEMY_ATTEMPT_INVALID');
  // The question set is the attempt; the screen's order is not.
  assert.equal(questionSetDigest([...questions].reverse()), questionSetDigest(questions));
  // Resume keeps the attempt for the same learner and questions only.
  assert.equal(issueAssessmentAttempt({ ...ctx, resumeToken: issued.token }).id, issued.id);
  assert.notEqual(issueAssessmentAttempt({ ...ctx, userId: B, resumeToken: issued.token }).id, issued.id);
  assert.notEqual(issueAssessmentAttempt({ ...ctx, questions: revised, resumeToken: issued.token }).id, issued.id);
  assert.deepEqual([...ATTEMPT_REQUIRED_TYPES].sort(), ['capstone', 'course_quiz', 'course_testout', 'phase_exam']);
  assert.equal(issueAssessmentAttempt({ ...ctx, secret: '' }), null, 'no secret, no attempt: grading then refuses');
});

// ─── Delivery and grading ───────────────────────────────────────────────────

test('the assessment API issues one attempt per delivery, blind, and resumes it on request', async () => {
  const l = learner(A);
  const first = await l.get({ type: 'course_testout', targetId: C11.id });
  assert.equal(first.statusCode, 200, JSON.stringify(first.body));
  const wire = JSON.stringify(first.body);
  assert.doesNotMatch(wire, /correctOptionId|"explanation"|"caption"|"answerIndex"/);
  assert.ok(first.body.attempt?.id && first.body.attempt.token);
  const again = await l.get({ type: 'course_testout', targetId: C11.id });
  assert.notEqual(again.body.attempt.id, first.body.attempt.id, 'a fresh open is a fresh attempt');
  const resumed = await l.get({ type: 'course_testout', targetId: C11.id, attempt: first.body.attempt.token });
  assert.equal(resumed.body.attempt.id, first.body.attempt.id);
  assert.equal(resumed.body.attempt.resumed, true);
  // Another learner presenting this attempt gets a new attempt of their own.
  const other = await learner(B).get({ type: 'course_testout', targetId: C11.id, attempt: first.body.attempt.token });
  assert.notEqual(other.body.attempt.id, first.body.attempt.id);
});

test('grading refuses a missing, foreign, forged or stale attempt before anything is saved', async () => {
  const l = learner(A);
  const opened = (await l.get({ type: 'course_testout', targetId: C11.id })).body;
  const answers = correctAnswers(opened.questions);
  const base = { assessmentType: 'course_testout', targetId: C11.id, bankVersion: BANK, answers };

  const missing = await l.submit(base);
  assert.equal(missing.statusCode, 409);
  assert.equal(missing.body.code, 'ACADEMY_ATTEMPT_REQUIRED');

  const bOpened = (await learner(B).get({ type: 'course_testout', targetId: C11.id })).body;
  const foreign = await l.submit({ ...base, attempt: bOpened.attempt.token });
  assert.equal(foreign.body.code, 'ACADEMY_ATTEMPT_ACCOUNT_CHANGED', 'another account’s attempt is never graded here');

  // A changed signature character inside the token, and a different spelling of
  // its last character (base64url leaves two bits unused there), are both refused.
  const token = opened.attempt.token;
  const swap = (c) => (c === 'A' ? 'B' : 'A');
  const forged = await l.submit({ ...base, attempt: token.slice(0, -3) + swap(token.at(-3)) + token.slice(-2) });
  assert.equal(forged.body.code, 'ACADEMY_ATTEMPT_INVALID');
  const last = token.at(-1);
  const sameBits = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'[('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'.indexOf(last)) ^ 1];
  const respelled = await l.submit({ ...base, attempt: token.slice(0, -1) + sameBits });
  assert.equal(respelled.body.code, 'ACADEMY_ATTEMPT_INVALID');

  const stale = issueAssessmentAttempt({ secret: SECRET, userId: A, assessmentType: 'course_testout', targetId: C11.id, bankVersion: BANK,
    questions: questionBankMod.getAssessmentQuestions('course_testout', C11.id).map((q, i) => (i ? q : { ...q, versionId: 'older' })) });
  const staleRes = await l.submit({ ...base, attempt: stale.token });
  assert.equal(staleRes.body.code, 'ACADEMY_ASSESSMENT_VERSION_CHANGED');

  const quizAttempt = issueAssessmentAttempt({ secret: SECRET, userId: A, assessmentType: 'course_quiz', targetId: C11.id, bankVersion: BANK,
    questions: questionBankMod.getAssessmentQuestions('course_quiz', C11.id) });
  assert.equal((await l.submit({ ...base, attempt: quizAttempt.token })).body.code, 'ACADEMY_ATTEMPT_INVALID',
    'a course quiz attempt is not a test-out attempt');
  assert.equal(l.db.state.academy_assessment_attempts?.length || 0, 0, 'nothing was recorded');
  for (const code of ['ACADEMY_ATTEMPT_REQUIRED', 'ACADEMY_ATTEMPT_ACCOUNT_CHANGED', 'ACADEMY_ATTEMPT_INVALID', 'ACADEMY_ASSESSMENT_VERSION_CHANGED', 'ACADEMY_ATTEMPT_EXPIRED']) {
    assert.ok(REOPEN_ATTEMPT_CODES.includes(code), `the exam page reopens on ${code}`);
  }
});

test('a Spanish switch mid-exam is the same attempt: same ids, options and order, and English answers still grade', async () => {
  const l = learner(A);
  const english = (await l.get({ type: 'course_testout', targetId: C11.id })).body;
  // The learner answers in English, then switches to Spanish mid-exam.
  const answers = correctAnswers(english.questions);
  const spanish = (await l.get({ type: 'course_testout', targetId: C11.id, lang: 'es', attempt: english.attempt.token })).body;
  assert.equal(spanish.lang, 'es');
  assert.equal(spanish.attempt.id, english.attempt.id);
  assert.deepEqual(spanish.questions.map((q) => [q.id, q.versionId, q.options.map((o) => o.id)]),
    english.questions.map((q) => [q.id, q.versionId, q.options.map((o) => o.id)]));
  assert.notEqual(spanish.questions[0].prompt, english.questions[0].prompt, 'the text is Spanish');
  // The page merges only the text and keeps its attempt.
  const current = { ownerId: A, lang: 'en', title: english.title, questions: english.questions, attempt: english.attempt };
  const merged = applyLanguageSwitch(current, spanish, { accountId: A, language: 'es' });
  assert.equal(merged.attempt.id, english.attempt.id);
  assert.deepEqual(merged.questions.map((q) => q.id), english.questions.map((q) => q.id));
  assert.equal(merged.questions[0].prompt, spanish.questions[0].prompt);

  const graded = await l.submit({ assessmentType: 'course_testout', targetId: C11.id, bankVersion: BANK, lang: 'es',
    attempt: spanish.attempt.token, answers });
  assert.equal(graded.statusCode, 200, JSON.stringify(graded.body));
  assert.equal(graded.body.graded.scorePct, 100);
  const receiptId = graded.body.attemptId;
  // A lost response replays the same receipt; a different answer set for the same attempt is refused.
  const replay = await l.submit({ assessmentType: 'course_testout', targetId: C11.id, bankVersion: BANK, attempt: english.attempt.token, answers });
  assert.equal(replay.statusCode, 200, JSON.stringify(replay.body));
  assert.equal(replay.body.attemptId, receiptId);
  const flipped = answers.map((a, i) => (i ? a : { ...a, selectedOptionId:
    english.questions[0].options.find((o) => o.id !== a.selectedOptionId).id }));
  const conflict = await l.submit({ assessmentType: 'course_testout', targetId: C11.id, bankVersion: BANK, attempt: english.attempt.token, answers: flipped });
  assert.equal(conflict.statusCode, 409);
  assert.equal(conflict.body.code, 'ACADEMY_SUBMISSION_CONFLICT');
  assert.equal(l.db.state.academy_assessment_attempts.length, 1);
});

test('the test-out passes at 90% and fails at 85%', () => {
  assert.equal(ACADEMY_TESTOUT_PASS_PCT, 90);
  assert.equal(passThresholdFor('course_testout'), 90);
  const base = questionBankMod.getAssessmentQuestions('course_testout', C11.id);
  // Twenty questions make 85% and 90% both reachable.
  const twenty = [...base, ...base.map((q) => ({ ...q, id: `${q.id}-b` }))];
  const answering = (correct) => twenty.map((q, i) => ({ questionId: q.id,
    selectedOptionId: i < correct ? q.correctOptionId : q.options.find((o) => o.id !== q.correctOptionId).id }));
  const at85 = gradeAssessment({ assessmentType: 'course_testout', targetId: C11.id, questions: twenty, submittedAnswers: answering(17) });
  assert.equal(at85.scorePct, 85);
  assert.equal(at85.passed, false, '85% must fail a test-out');
  const at90 = gradeAssessment({ assessmentType: 'course_testout', targetId: C11.id, questions: twenty, submittedAnswers: answering(18) });
  assert.equal(at90.scorePct, 90);
  assert.equal(at90.passed, true, '90% passes a test-out');
  // The same 85% passes a phase exam, so the bar is the test-out's own.
  assert.equal(gradeAssessment({ assessmentType: 'phase_exam', targetId: 'phase-1', questions: twenty, submittedAnswers: answering(17) }).passed, true);
});

// ─── Spanish forms ──────────────────────────────────────────────────────────

test('every Spanish question keeps the option ids, order, diagram, card notation and numbers of the English one', async () => {
  const spanish = await spanishKit.loadSpanishQuestions();
  const english = questionBankMod.ALL_ACADEMY_QUESTIONS.map((q) => sanitizeQuestionForClient(q, A));
  const localized = spanishKit.localizeSanitizedQuestions(english, 'es', spanish);
  // "As" is both the English word and the Spanish name of the ace, so it is not a card token here.
  const cards = (text) => (text.match(/\b(?:10|[2-9TJQK])[shdc]\b|\bA[hdc]\b/g) || []).sort();
  const numbers = (text) => (text.match(/\d+(?:[.,]\d+)?/g) || []).map((n) => n.replace(',', '.'));
  let translated = 0;
  english.forEach((en, i) => {
    const es = localized[i];
    if (es.prompt !== en.prompt) translated += 1;
    assert.equal(es.id, en.id);
    assert.equal(es.versionId, en.versionId);
    assert.deepEqual(es.options.map((o) => o.id), en.options.map((o) => o.id), `${en.id} option ids and order`);
    assert.deepEqual(es.visual, en.visual, `${en.id} diagram`);
    const enText = [en.prompt, ...en.options.map((o) => o.label)].join(' ');
    const esText = [es.prompt, ...es.options.map((o) => o.label)].join(' ');
    assert.deepEqual(cards(esText), cards(enText), `${en.id} card notation`);
    // Every English figure appears in Spanish (Spanish may also write a
    // spelled English numeral, "five-bet", as "5-bet").
    const pool = numbers(esText);
    for (const n of numbers(enText)) {
      const at = pool.indexOf(n);
      assert.ok(at >= 0, `${en.id} keeps the number ${n}`);
      pool.splice(at, 1);
    }
    assert.ok(!JSON.stringify(es).includes('correctOptionId'));
  });
  assert.ok(translated > 300, `the bank is served in Spanish (${translated})`);
});

// ─── No answer data reaches a public bundle ────────────────────────────────

function sourceFiles(dir, out = []) {
  for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = path.join(dir, entry.name);
    if (entry.isDirectory()) { if (!['api', 'node_modules'].includes(entry.name) || dir !== 'pages') sourceFiles(rel, out); }
    else if (/\.(?:js|jsx|mjs|ts|tsx)$/.test(entry.name)) out.push(rel);
  }
  return out;
}

function resolveImport(from, spec) {
  if (!spec.startsWith('.')) return null;
  const base = path.resolve(path.dirname(path.join(ROOT, from)), spec);
  for (const candidate of [base, ...['.js', '.jsx', '.mjs', '.ts', '.tsx'].map((ext) => base + ext),
    ...['.js', '.jsx', '.mjs', '.ts', '.tsx'].map((ext) => path.join(base, 'index' + ext))]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile() && /\.(?:js|jsx|mjs|ts|tsx)$/.test(candidate)) return path.relative(ROOT, candidate);
  }
  return null;
}

test('no client bundle can reach a server question bank or an answer key', () => {
  const entries = [...sourceFiles('pages').filter((rel) => !rel.startsWith(`pages${path.sep}api${path.sep}`)),
    ...sourceFiles('src/components/training/academy')];
  assert.ok(entries.some((rel) => rel.includes('exam')), 'the exam pages are scanned');
  const seen = new Set();
  const queue = [...entries];
  while (queue.length) {
    const rel = queue.pop();
    if (seen.has(rel)) continue;
    seen.add(rel);
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    const specs = [...src.matchAll(/(?:\bimport\s+(?:[\s\S]*?\s+from\s+)?|\bimport\s*\(\s*|\brequire\s*\(\s*)['"]([^'"]+)['"]/g)].map((m) => m[1]);
    for (const spec of specs) {
      const target = resolveImport(rel, spec);
      if (target && !seen.has(target)) queue.push(target);
    }
  }
  const reachable = [...seen];
  const server = reachable.filter((rel) => /questionBank\.server|course2QuestionBank\.server|academyEngine\.server|assessmentAttempt\.server|academyRewardLedger\.server/.test(rel));
  assert.deepEqual(server, [], 'client pages must never import a server question bank, grader or attempt signer');
  const academyClient = reachable.filter((rel) => /academy/i.test(rel));
  assert.ok(academyClient.length > 50, `the Academy client graph was walked (${academyClient.length})`);
  for (const rel of academyClient) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.doesNotMatch(src, /correctOptionId\s*:\s*['"][a-z0-9]+['"]/i, `${rel} must not hold an assessment answer key`);
  }
});

// ─── Late or out-of-order replies ───────────────────────────────────────────

test('a late reply for an earlier language, account or attempt is never applied', () => {
  const guard = createExamRequestGuard();
  const toSpanish = guard.begin({ accountId: A, language: 'es', attemptId: 'x1' });
  const backToEnglish = guard.begin({ accountId: A, language: 'en', attemptId: 'x1' });
  assert.equal(guard.accepts(toSpanish, { accountId: A, language: 'en', attemptId: 'x1' }), false, 'the Spanish reply arrived after the switch back');
  assert.equal(guard.accepts(backToEnglish, { accountId: A, language: 'en', attemptId: 'x1' }), true);
  assert.equal(guard.accepts(backToEnglish, { accountId: B, language: 'en', attemptId: 'x1' }), false, 'the account changed');
  assert.equal(guard.accepts(backToEnglish, { accountId: A, language: 'en', attemptId: 'x2' }), false, 'a new attempt opened');
  guard.invalidate();
  assert.equal(guard.accepts(backToEnglish, { accountId: A, language: 'en', attemptId: 'x1' }), false);

  const questions = [{ id: 'q1', versionId: 'v1', prompt: 'One', options: [{ id: 'b', label: 'B' }, { id: 'a', label: 'A' }] }];
  const current = { ownerId: A, lang: 'en', questions, attempt: { id: 'x1', token: 't1' } };
  const fetched = { success: true, lang: 'es', title: 'Uno', attempt: { id: 'x1', token: 't2' },
    questions: [{ id: 'q1', versionId: 'v1', prompt: 'Uno', options: [{ id: 'a', label: 'A-es' }, { id: 'b', label: 'B-es' }] }] };
  const merged = applyLanguageSwitch(current, fetched, { accountId: A, language: 'es' });
  assert.deepEqual(merged.questions[0].options, [{ id: 'b', label: 'B-es' }, { id: 'a', label: 'A-es' }], 'order kept, text swapped');
  assert.equal(merged.attempt.token, 't2');
  assert.equal(applyLanguageSwitch(current, fetched, { accountId: B, language: 'es' }), null, 'another owner');
  assert.equal(applyLanguageSwitch(current, fetched, { accountId: A, language: 'en' }), null, 'a reply for a language no longer wanted');
  assert.equal(applyLanguageSwitch(current, { ...fetched, attempt: { id: 'x9', token: 't9' } }, { accountId: A, language: 'es' }), null, 'another attempt');
  assert.equal(applyLanguageSwitch(current, { ...fetched, questions: [{ ...fetched.questions[0], versionId: 'v2' }] }, { accountId: A, language: 'es' }), null);
});

test('the exam page carries its attempt through reload, language switch and submission', () => {
  const exam = read('pages/hub/training/academy/exam/[examId].js');
  assert.match(exam, /const resumeAttempt = savedAttemptToken\(attemptKey\)/);
  assert.match(exam, /&attempt=\$\{encodeURIComponent\(resumeAttempt\)\}/);
  assert.match(exam, /&attempt=\$\{encodeURIComponent\(attemptToken\)\}/);
  assert.match(exam, /requestGuard\.current\.accepts\(ticket, \{\s*accountId: getAuthUser\(\)\?\.id, language: courseLangRef\.current, attemptId: attemptIdRef\.current \}\)/);
  assert.match(exam, /attempt: assessment\.attempt\?\.token,/);
  assert.match(exam, /attempt: assessment\.attempt\?\.token \|\| null, versions:/, 'the draft keeps its attempt');
  assert.match(exam, /REOPEN_ATTEMPT_CODES\.includes\(data\?\.code\)/);
  const course2 = read('pages/hub/training/academy/course-2/exam/[examId].js');
  assert.match(course2, /attempt: data\.assessment\.attempt\?\.token/);
  assert.doesNotMatch(course2, /newSubmissionId/);
});

// ─── Mistake Vault warm-up ──────────────────────────────────────────────────

test('a warm-up in progress keeps its cards and attempt across a language switch, even when other cards fall due', async () => {
  const due = (id) => ({ user_id: A, question_id: id, target_id: 'course-1-1', concept_tag: 'x', review_lesson_id: null,
    leitner_box: 1, miss_count: 1, next_review_at: '2026-01-01T00:00:00.000Z', mastered_at: null, updated_at: '2026-01-01T00:00:00.000Z' });
  const ids = questionBankMod.getAssessmentQuestions('course_quiz', C11.id).map((q) => q.id);
  const db = createDb({ academy_enrollments: [enrollment(A)], academy_review_queue: ids.slice(0, 3).map(due) });
  const l = learner(A, db);
  const opened = await l.get({ type: 'warmup', targetId: 'mistake-vault' });
  assert.equal(opened.statusCode, 200, JSON.stringify(opened.body));
  const first = opened.body;
  assert.deepEqual(first.questions.map((q) => q.id).sort(), ids.slice(0, 3).sort());
  // More cards fall due while the learner is answering.
  db.state.academy_review_queue.push(...ids.slice(3, 6).map(due));
  const switched = await l.get({ type: 'warmup', targetId: 'mistake-vault', lang: 'es', attempt: first.attempt.token });
  assert.equal(switched.statusCode, 200, JSON.stringify(switched.body));
  const spanish = switched.body;
  assert.equal(spanish.attempt.id, first.attempt.id);
  assert.deepEqual(spanish.questions.map((q) => [q.id, q.options.map((o) => o.id)]), first.questions.map((q) => [q.id, q.options.map((o) => o.id)]));
  assert.deepEqual(resumableWarmupQuestionIds(first.attempt.token, { secret: SECRET, userId: B }), null, 'never another learner’s cards');
  // Answers entered before the switch grade under the same attempt, in the screen's own order.
  const answers = correctAnswers([...spanish.questions].reverse());
  const graded = await l.submit({ assessmentType: 'warmup', targetId: 'mistake-vault', lang: 'es', attempt: spanish.attempt.token, answers });
  assert.equal(graded.statusCode, 200, JSON.stringify(graded.body));
  assert.equal(graded.body.graded.correctCount, 3);
  // Another learner's warm-up attempt is refused.
  const foreign = issueAssessmentAttempt({ secret: SECRET, userId: B, assessmentType: 'warmup', targetId: 'mistake-vault', bankVersion: BANK,
    questions: questionBankMod.getQuestionsByIds(ids.slice(0, 3)) });
  assert.equal((await l.submit({ assessmentType: 'warmup', targetId: 'mistake-vault', attempt: foreign.token, answers })).body.code,
    'ACADEMY_ATTEMPT_ACCOUNT_CHANGED');
});

test('the Academy home keeps the warm-up mounted across a language switch and drops stale replies', () => {
  const home = read('pages/hub/training/academy/index.js');
  assert.match(home, /<MistakeVaultWarmup\s+key=\{authUser\.id\} lang=\{courseLang\}/, 'only an account change remounts the warm-up');
  assert.doesNotMatch(home, /<MistakeVaultWarmup\s+key=\{courseLang\}/);
  const warmup = read('src/components/training/academy/MistakeVaultWarmup.jsx');
  assert.match(warmup, /&attempt=\$\{encodeURIComponent\(attempt\.token\)\}/);
  assert.match(warmup, /guard\.current\.accepts\(ticket, \{ accountId: getAuthUser\(\)\?\.id, language: langRef\.current, attemptId: attemptRef\.current\?\.id \}\)/);
  assert.match(warmup, /applyLanguageSwitch\(/);
  assert.match(warmup, /attempt: attempt\.token, expectedUserId: ownerId/);
});
