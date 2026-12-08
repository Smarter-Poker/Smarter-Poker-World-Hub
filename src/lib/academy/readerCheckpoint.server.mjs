import { collectAssessmentResults } from './assessmentSummary.mjs';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { ACADEMY_PHASES, ALL_LESSONS, CAPSTONE_EXAM } from '../../content/academy/curriculum.js';
import { getLessonContent } from '../../content/academy/lessonsIndex.js';
import { buildLessonReaderPages } from '../../components/training/academy/lessonReaderPages.mjs';
import { academyCourseOrder } from './courseOrder.mjs';

// Course 2 (Days 31-60) shares the Academy tables under its own ids. Course 1
// readers use these to keep its rows out of Course 1's counts.
export { isCourse2Attempt, summarizeCourse2Rows } from './course2.server.mjs';
export { isCourse2LessonId, isCourse2MilestoneKey } from '../../content/academy/course2/course2Curriculum.mjs';

const pagesByLesson = new Map();
export function readerTopics(id) {
  if (!pagesByLesson.has(id)) {
    const lesson = getLessonContent(id);
    if (!lesson) return [];
    pagesByLesson.set(id, buildLessonReaderPages(lesson));
  }
  return pagesByLesson.get(id);
}

export function checkpointError(status, code, error, details = {}) {
  return { status, data: { success: false, code, error, ...details } };
}

export function outOfOrder(next, readerPage = 1) {
  return checkpointError(409, 'ACADEMY_SEQUENCE_LOCKED', 'Continue from the next unfinished course page.', {
    nextLessonId: next.kind === 'lesson' ? next.id : null, nextHref: next.href, readerPage,
  });
}

export function verifyTopic({ lessonId, page, answerIndex, complete }, furthest) {
  const topics = readerTopics(lessonId);
  const final = topics.length;
  if (!Number.isInteger(page) || page < 1 || page > final || page > furthest || complete !== (page === final)) {
    return checkpointError(409, 'ACADEMY_SEQUENCE_LOCKED', 'Read this lesson one page at a time.', { nextLessonId: lessonId, readerPage: furthest });
  }
  const topic = topics[page - 1];
  if (topic.question && answerIndex !== topic.question.answerIndex) {
    return checkpointError(422, 'ACADEMY_ANSWER_REQUIRED', 'Choose the correct answer to continue.', { readerPage: furthest });
  }
  return null;
}

// Only genuine curriculum assessments count toward the course sequence.
export function isCurriculumAttempt(row) {
  // A passed course test-out counts as passing that course quiz, and credits
  // the course's lessons (see testedOutLessonIds).
  return (['course_quiz', 'course_testout'].includes(row.assessment_type) && /^course-[1-5]-[1-4]$/.test(row.target_id)) ||
    (row.assessment_type === 'phase_exam' && /^phase-[1-5]$/.test(row.target_id)) ||
    (row.assessment_type === 'capstone' && row.target_id === 'capstone');
}

export function recordBestAttempt(scores, row) {
  const previous = scores[row.target_id];
  const passed = Boolean(row.passed);
  // A passed test-out stays visible even when a later quiz scores higher.
  const testedOut = Boolean(previous?.testedOut) || (passed && row.assessment_type === 'course_testout');
  if (previous && (previous.passed && !passed || previous.passed === passed &&
      (previous.scorePct > row.score_pct || previous.scorePct === row.score_pct && previous.gradedAt >= row.graded_at))) {
    if (testedOut) previous.testedOut = true;
    return;
  }
  scores[row.target_id] = {
    assessmentType: row.assessment_type, targetId: row.target_id, scorePct: row.score_pct,
    correctCount: row.correct_count, totalCount: row.total_count, passed, gradedAt: row.graded_at,
    ...(testedOut ? { testedOut: true } : {}),
  };
}

// Lessons credited by a passed, server-graded course test-out. The graded
// attempt is the authority; the lesson rows written beside it mirror it.
export function testedOutLessonIds(scores) {
  const ids = [];
  for (const phase of ACADEMY_PHASES) {
    for (const course of phase.courses) {
      if (scores?.[course.id]?.passed && scores[course.id].testedOut) ids.push(...course.lessons.map(lesson => lesson.id));
    }
  }
  return ids;
}

// Who may take a course test-out right now. Only the course the learner is
// reading, inside an unlocked phase, and only once: a failed test-out leaves
// the learner on the lessons and the course quiz. A replay of an attempt that
// is already recorded is always allowed, so a lost response can be retried.
export async function testOutEligibility(db, uid, { order, courseId, highestUnlockedPhase, receiptId = null }) {
  const course = ACADEMY_PHASES.flatMap(phase => phase.courses).find(item => item.id === courseId);
  if (!course) return checkpointError(404, 'ACADEMY_TESTOUT_UNKNOWN', 'Course not found');
  const { data: earlier, error } = await db.from('academy_assessment_attempts').select('id, passed')
    .eq('user_id', uid).eq('assessment_type', 'course_testout').eq('target_id', courseId).limit(50);
  if (error) throw error;
  if (receiptId && (earlier || []).some(row => row.id === receiptId)) return null;
  const status = order.testOutStatus(courseId);
  if (status === 'passed') {
    return checkpointError(409, 'ACADEMY_TESTOUT_UNAVAILABLE', 'This course is already complete.', { nextHref: order.next.href });
  }
  if (status !== 'eligible') return outOfOrder(order.next);
  const phase = ACADEMY_PHASES.find(item => item.id === course.phaseId);
  if (phase && phase.number > (Number(highestUnlockedPhase) || 1)) {
    return checkpointError(403, 'ACADEMY_PHASE_LOCKED', 'Phase is locked');
  }
  if ((earlier || []).some(row => !row.passed)) {
    return checkpointError(409, 'ACADEMY_TESTOUT_USED', 'You already used the test-out for this course. Keep reading, then take the course quiz.',
      { nextHref: order.next.href });
  }
  return null;
}

// Mark every lesson of a tested-out course completed, written by the grading
// service in the same request. Existing completed rows keep their history.
export async function creditTestedOutLessons(db, uid, courseId, completedAt) {
  const course = ACADEMY_PHASES.flatMap(phase => phase.courses).find(item => item.id === courseId);
  if (!course) return [];
  const { data: existing, error } = await db.from('academy_lesson_progress').select('lesson_id, status')
    .eq('user_id', uid).eq('course_id', courseId);
  if (error) throw error;
  const byLesson = new Map((existing || []).map(row => [row.lesson_id, row.status]));
  const nowIso = new Date().toISOString();
  const finalPage = id => Math.max(1, readerTopics(id).length);
  const missing = course.lessons.filter(lesson => !byLesson.has(lesson.id)).map(lesson => ({
    user_id: uid, lesson_id: lesson.id, phase_id: course.phaseId, course_id: course.id, status: 'completed',
    reader_page: finalPage(lesson.id), lab_completed: false, completed_at: completedAt, updated_at: nowIso,
  }));
  if (missing.length) {
    const { error: insertError } = await db.from('academy_lesson_progress')
      .upsert(missing, { onConflict: 'user_id,lesson_id', ignoreDuplicates: true });
    if (insertError) throw insertError;
  }
  for (const lesson of course.lessons) {
    if (byLesson.get(lesson.id) !== 'in_progress') continue;
    const { error: finishError } = await db.from('academy_lesson_progress')
      .update({ status: 'completed', completed_at: completedAt, updated_at: nowIso, reader_page: finalPage(lesson.id) })
      .eq('user_id', uid).eq('lesson_id', lesson.id).eq('status', 'in_progress');
    if (finishError) throw finishError;
  }
  return course.lessons.map(lesson => lesson.id);
}

export async function loadCurriculumScores(db, uid, { passedOnly = true, assessmentResults } = {}) {
  const scores = {};
  let after;
  for (;;) {
    let query = db.from('academy_assessment_attempts')
      .select('id, assessment_type, target_id, passed, score_pct, correct_count, total_count, graded_at')
      .eq('user_id', uid).neq('assessment_type', 'warmup').order('id', { ascending: true }).limit(500);
    if (passedOnly) query = query.eq('passed', true);
    if (after) query = query.gt('id', after);
    const { data, error } = await query;
    if (error) throw error;
    for (const row of data || []) {
      if (isCurriculumAttempt(row)) recordBestAttempt(scores, row);
      if (assessmentResults) collectAssessmentResults(assessmentResults, row);
    }
    if (!data || data.length < 500) return scores;
    after = data.at(-1).id;
  }
}

export async function loadReaderEnrollment(db, uid, columns) {
  const fetchRow = () => db.from('academy_enrollments').select(columns).eq('user_id', uid).maybeSingle();
  const first = await fetchRow();
  if (first.error) throw first.error;
  if (first.data) return first.data;
  const created = await db.from('academy_enrollments').upsert({ user_id: uid }, { onConflict: 'user_id', ignoreDuplicates: true });
  if (created.error) throw created.error;
  const final = await fetchRow();
  if (final.error) throw final.error;
  if (!final.data) throw new Error('Academy enrollment could not be confirmed.');
  return final.data;
}

// A passing grade remains immutable. Only its dependent unlock/certificate can
// be incomplete after a database interruption. Reopen that exact earned exam.
export function markUnfinishedAwards(scores, enrollment, milestones) {
  const badges = new Set(milestones.map(row => row.milestone_key));
  for (const phase of ACADEMY_PHASES) {
    const score = scores[phase.examId];
    if (score?.passed && (Number(enrollment?.highest_unlocked_phase || 1) < Math.min(5, phase.number + 1) ||
        !badges.has(phase.rewardActionKey))) score.pendingFinalization = true;
  }
  const capstone = scores[CAPSTONE_EXAM.id];
  if (capstone?.passed && (!enrollment?.certificate_code || !enrollment?.graduated_at ||
      !badges.has(CAPSTONE_EXAM.rewardActionKey))) capstone.pendingFinalization = true;
}

export async function loadReaderOrder(db, uid) {
  const [lessons, passed] = await Promise.all([
    db.from('academy_lesson_progress').select('lesson_id, status, reader_page, lab_completed')
      .eq('user_id', uid),
    loadCurriculumScores(db, uid),
  ]);
  if (lessons.error) throw lessons.error;
  if (passed.capstone || ACADEMY_PHASES.some(phase => passed[phase.examId])) {
    const [enrollment, milestones] = await Promise.all([
      db.from('academy_enrollments').select('highest_unlocked_phase, certificate_code, graduated_at').eq('user_id', uid).maybeSingle(),
      db.from('academy_milestones').select('milestone_key').eq('user_id', uid),
    ]);
    if (enrollment.error) throw enrollment.error;
    if (milestones.error) throw milestones.error;
    markUnfinishedAwards(passed, enrollment.data, milestones.data || []);
  }
  const rows = lessons.data || [];
  const completed = rows.filter(row => row.status === 'completed').map(row => row.lesson_id)
    .concat(testedOutLessonIds(passed));
  return { rows, scores: passed, order: academyCourseOrder(completed, passed) };
}

const previews = ALL_LESSONS.filter(lesson => lesson.previewFree);
const proofPrefix = 'academy-preview-v1:';

// Domain separation keeps these preview-only receipts distinct from other signed app tokens.
function signature(payload, secret) {
  return createHmac('sha256', secret).update(proofPrefix + payload).digest();
}
export function guestReceiptSecret() {
  return process.env.TRAINING_RECEIPT_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
}
export function readGuestReceipt(token, secret, browser) {
  if (!secret || typeof token !== 'string' || token.length > 1024) return null;
  const [payload, encodedSig, extra] = token.split('.');
  if (!payload || !encodedSig || extra !== undefined) return null;
  try {
    const expected = signature(payload, secret);
    const received = Buffer.from(encodedSig, 'base64url');
    if (received.length !== expected.length || !timingSafeEqual(received, expected)) return null;
    const { completed, page, session } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!browser || browser !== session) return null;
    if (!Number.isInteger(completed) || completed < 0 || completed > previews.length || !Number.isInteger(page) || page < 1) return null;
    return { completed, page };
  } catch { return null; }
}
export function canClaimPreview(id, proof) {
  const index = previews.findIndex(lesson => lesson.id === id);
  return index >= 0 && index < (proof?.completed || 0);
}
export function claimablePreviewPage(id, proof) {
  const lesson = previews[proof?.completed];
  return lesson?.id === id && proof.page > 1 && proof.page <= readerTopics(id).length ? proof.page : null;
}
export function guestCheckpoint(body, secret, browser) {
  if (!secret) return checkpointError(503, 'ACADEMY_RECEIPT_UNAVAILABLE', 'Progress could not be saved. Try again.');
  const prior = body.guestProof ? readGuestReceipt(body.guestProof, secret, browser) : { completed: 0, page: 1 };
  if (!prior) return checkpointError(409, 'ACADEMY_PREVIEW_PROOF_INVALID', 'Reopen the first preview to save your reading progress.', { readerPage: 1 });
  const index = previews.findIndex(lesson => lesson.id === body.lessonId);
  if (index < 0) return checkpointError(403, 'ACADEMY_LOGIN_REQUIRED', 'Sign in to read this lesson.');
  if (index > prior.completed) {
    const next = previews[prior.completed];
    return outOfOrder({ kind: 'lesson', id: next.id, href: `/hub/training/academy/${next.phaseId}/${next.courseId}?lesson=${next.id}` }, prior.page);
  }
  const complete = body.action === 'guest-complete';
  const total = readerTopics(body.lessonId).length;
  if (index < prior.completed) {
    return { status: 200, data: { success: true, lessonId: body.lessonId, readerPage: total, completed: true, guestProof: body.guestProof } };
  }
  const error = verifyTopic({ ...body, complete }, prior.page);
  if (error) return error;
  const page = Math.max(prior.page, Math.min(total, body.page + 1));
  const payload = Buffer.from(JSON.stringify({ session: browser, completed: prior.completed + Number(complete), page: complete ? 1 : page })).toString('base64url');
  const guestProof = payload + '.' + signature(payload, secret).toString('base64url');
  return { status: 200, data: { success: true, lessonId: body.lessonId, readerPage: page, completed: complete, guestProof } };
}
