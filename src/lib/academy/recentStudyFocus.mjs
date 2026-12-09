/**
 * Poker Academy: which due Mistake Vault cards come from what the learner
 * just studied.
 *
 * PURE. No IO and no clock. Used by the evening reminder
 * (./retentionReminders.mjs) and by the Mistake Vault warm-up
 * (src/components/training/academy/MistakeVaultWarmup.jsx), so both say the
 * same thing about the same cards.
 *
 * "Most recently studied" is the lesson row (academy_lesson_progress) with the
 * latest updated_at, falling back to completed_at. Its course and phase are
 * the learner's recent scope. A due card is "recent" when its
 * review_lesson_id sits in that course (rank 0) or, failing that, in that
 * phase (rank 1); every other card ranks 2. Ranking is stable: inside a rank
 * the caller's own order (oldest due first) is kept.
 */

import { getLessonMetaById } from '../../content/academy/curriculum.js';

import { COURSE2_ID, getCourse2LessonMeta } from '../../content/academy/course2/course2Curriculum.mjs';

export const RECENT_LESSONS_LABEL = 'From The Lessons You Just Finished';

function stamp(row) {
  const t = Date.parse(row?.updated_at || row?.completed_at || '');
  return Number.isFinite(t) ? t : -Infinity;
}

/**
 * Latest studied lesson per learner.
 * @returns {Map<string, {lessonId: string, courseId: string, phaseId: string}>}
 */
export function recentStudyScopes(progressRows) {
  const best = new Map();
  for (const row of Array.isArray(progressRows) ? progressRows : []) {
    const userId = typeof row?.user_id === 'string' ? row.user_id : '';
    const lessonId = typeof row?.lesson_id === 'string' ? row.lesson_id : '';
    if (!userId || !lessonId) continue;
    const t = stamp(row);
    const prev = best.get(userId);
    if (!prev || t > prev.t || (t === prev.t && lessonId > (prev.scope?.lessonId || ''))) {
      best.set(userId, { t, scope: recentStudyScopeForLesson(lessonId, row) });
    }
  }
  const out = new Map();
  for (const [userId, { scope }] of best) if (scope) out.set(userId, scope);
  return out;
}

/** Scope for one lesson id; course and phase come from the curriculum. */
export function recentStudyScopeForLesson(lessonId, row = null) {
  const meta = lessonId ? getLessonMetaById(lessonId) : null;
  const course2 = meta ? null : getCourse2LessonMeta(lessonId);
  if (course2) return { lessonId, courseId: course2.quizId, phaseId: COURSE2_ID };
  const courseId = meta?.courseId || (typeof row?.course_id === 'string' ? row.course_id : '');
  const phaseId = meta?.phaseId || (typeof row?.phase_id === 'string' ? row.phase_id : '');
  if (!courseId && !phaseId) return null;
  return { lessonId, courseId: courseId || null, phaseId: phaseId || null };
}

/** 0 same course, 1 same phase, 2 anything else (or unknown). */
export function recentRank(reviewLessonId, scope) {
  if (!scope || !reviewLessonId) return 2;
  const meta = recentStudyScopeForLesson(reviewLessonId);
  if (!meta) return 2;
  if (scope.courseId && meta.courseId === scope.courseId) return 0;
  if (scope.phaseId && meta.phaseId === scope.phaseId) return 1;
  return 2;
}

function reviewLessonOf(item) {
  return item?.review_lesson_id || item?.reviewLessonId || null;
}

/** Stable reorder: recent course first, then recent phase, then the rest. */
export function prioritizeByRecentStudy(items, scope) {
  const list = Array.isArray(items) ? items : [];
  return list
    .map((item, index) => ({ item, index, rank: recentRank(reviewLessonOf(item), scope) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((entry) => entry.item);
}

/** How many of these items are from the recent course or phase. */
export function countRecentItems(items, scope) {
  let n = 0;
  for (const item of Array.isArray(items) ? items : []) {
    if (recentRank(reviewLessonOf(item), scope) < 2) n += 1;
  }
  return n;
}

/** Ids (question_id / questionId) of the items that are recent. */
export function recentQuestionIds(items, scope) {
  const ids = new Set();
  for (const item of Array.isArray(items) ? items : []) {
    const id = item?.question_id || item?.questionId || item?.id;
    if (id && recentRank(reviewLessonOf(item), scope) < 2) ids.add(id);
  }
  return ids;
}

/** A lesson id, or a { lessonId | courseId | phaseId } scope, to a scope. */
export function resolveRecentStudyScope(recentStudy) {
  if (!recentStudy) return null;
  if (typeof recentStudy === 'string') return recentStudyScopeForLesson(recentStudy);
  if (typeof recentStudy !== 'object') return null;
  if (recentStudy.courseId || recentStudy.phaseId) {
    return { lessonId: recentStudy.lessonId || null, courseId: recentStudy.courseId || null, phaseId: recentStudy.phaseId || null };
  }
  return recentStudy.lessonId ? recentStudyScopeForLesson(recentStudy.lessonId) : null;
}

/**
 * Delivered warm-up questions in study order: cards from the recent course,
 * then the recent phase, then the rest, each group in delivered order.
 * Client questions carry no review lesson, so it is read from the due rows.
 */
export function orderWarmupQuestions(questions, dueReviews, scope) {
  const lessonByQuestion = new Map();
  for (const row of Array.isArray(dueReviews) ? dueReviews : []) {
    if (row?.question_id) lessonByQuestion.set(row.question_id, row.review_lesson_id || null);
  }
  const tagged = (Array.isArray(questions) ? questions : []).map((q) => ({ q, review_lesson_id: lessonByQuestion.get(q?.id) || null }));
  return prioritizeByRecentStudy(tagged, scope).map((entry) => entry.q);
}
