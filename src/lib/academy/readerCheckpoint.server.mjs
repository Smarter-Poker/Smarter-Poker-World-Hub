import { createHmac, timingSafeEqual } from 'node:crypto';
import { ALL_LESSONS } from '../../content/academy/curriculum.js';
import { getLessonContent } from '../../content/academy/lessonsIndex.js';
import { buildLessonReaderPages } from '../../components/training/academy/lessonReaderPages.mjs';
import { academyCourseOrder } from './courseOrder.mjs';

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
  // A previously passed test-out awarded the course quiz as well as its lessons.
  // New test-out requests are rejected by both assessment entry points.
  return (['course_quiz', 'course_testout'].includes(row.assessment_type) && /^course-[1-5]-[1-4]$/.test(row.target_id)) ||
    (row.assessment_type === 'phase_exam' && /^phase-[1-5]$/.test(row.target_id)) ||
    (row.assessment_type === 'capstone' && row.target_id === 'capstone');
}

export async function loadPassedTargets(db, uid) {
  const passed = {};
  let after;
  for (;;) {
    let query = db.from('academy_assessment_attempts').select('id, assessment_type, target_id, passed')
      .eq('user_id', uid).eq('passed', true).order('id', { ascending: true }).limit(500);
    if (after) query = query.gt('id', after);
    const { data, error } = await query;
    if (error) throw error;
    for (const row of data || []) if (isCurriculumAttempt(row)) passed[row.target_id] = { passed: true };
    if (!data || data.length < 500) return passed;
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

export async function loadReaderOrder(db, uid) {
  const [lessons, passed] = await Promise.all([
    db.from('academy_lesson_progress').select('lesson_id, status, reader_page, lab_completed')
      .eq('user_id', uid),
    loadPassedTargets(db, uid),
  ]);
  if (lessons.error) throw lessons.error;
  const rows = lessons.data || [];
  const completed = rows.filter(row => row.status === 'completed').map(row => row.lesson_id);
  return { rows, order: academyCourseOrder(completed, passed) };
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
