/**
 * POKER ACADEMY COURSE 2 - SERVER STATE, READER CHECKPOINTS AND REWARDS
 * ===========================================================================
 * Course 2 lives beside Course 1 in the same tables, kept apart by its ids:
 *   academy_lesson_progress     lesson_id 'lesson-c2-<u>-<n>', phase_id 'course-2',
 *                               course_id 'c2-unit-<u>'
 *   academy_assessment_attempts assessment_type 'course_quiz' + 'c2-unit-<u>',
 *                               assessment_type 'phase_exam' + 'c2-final'
 *   academy_milestones          'academy_course2_unit_complete:c2-unit-<u>',
 *                               'academy_course2_final_complete:c2-final'
 * Course 1's filters (course-P-C, phase-P, capstone) never match these, and
 * Course 1's progress snapshot leaves them out of its counts.
 *
 * Only Course 1 graduates (graduated_at and certificate_code, written by the
 * capstone pass) may read, progress or be graded. Diamonds are resolved only
 * by award_diamonds_v2 from diamond_reward_catalog, after the badge receipt
 * public.record_academy_course2_milestone accepts the caller's own passing
 * attempt. Until 20261209234217_academy_course2_rewards.sql is installed the
 * receipt function is missing, nothing is paid, the learner sees the reward
 * as pending, and the next pass of the same assessment pays it.
 * ===========================================================================
 */

import {
  COURSE2_FINAL_EXAM,
  COURSE2_FINAL_EXAM_ID,
  COURSE2_ID,
  COURSE2_LESSONS,
  COURSE2_REWARDS,
  COURSE2_UNITS,
  course2AssessmentType,
  course2DiamondRewardTotal,
  course2MilestoneKey,
  course2Order,
  isAcademyGraduate,
  isCourse2AssessmentTarget,
} from '../../content/academy/course2/course2Curriculum.mjs';
import { getCourse2LessonContent } from '../../content/academy/course2/course2Lessons.mjs';
import { buildLessonReaderPages } from '../../components/training/academy/lessonReaderPages.mjs';

import { nextLeitnerState } from './academyEngine.server.js';
import { academyAwardVerdict, reconcileAcademyMilestoneFromLedger, verdictPaidElsewhere } from './academyRewardLedger.server.mjs';

export const COURSE2_TARGET_IDS = Object.freeze([...COURSE2_UNITS.map((unit) => unit.quizId), COURSE2_FINAL_EXAM_ID]);
export const COURSE2_MILESTONE_KEYS = Object.freeze(COURSE2_TARGET_IDS.map(course2MilestoneKey));
export const COURSE2_ENROLLMENT_COLUMNS = 'user_id, graduated_at, certificate_code, streak_days, best_streak_days, streak_shields, last_activity_date';

/** Missing receipt function: SQL 42883 or PostgREST PGRST202. */
export function course2ReceiptUnavailable(error) {
  const code = String(error?.code || '');
  return code === '42883' || code.toUpperCase() === 'PGRST202' ||
    /could not find the function|function .* does not exist/i.test(String(error?.message || ''));
}

export function checkpointError(status, code, error, details = {}) {
  return { status, data: { success: false, code, error, ...details } };
}

const pagesByLesson = new Map();
/** The reader pages for one Course 2 lesson, the same pages the reader shows. */
export function course2ReaderPages(lessonId) {
  if (!pagesByLesson.has(lessonId)) {
    const lesson = getCourse2LessonContent(lessonId);
    pagesByLesson.set(lessonId, lesson ? buildLessonReaderPages(lesson) : []);
  }
  return pagesByLesson.get(lessonId);
}

/**
 * One page at a time, in order, with the correct answer on question pages,
 * and 'complete' only from the final page. Same contract as Course 1.
 */
export function verifyCourse2Page({ lessonId, page, answerIndex, complete }, furthest) {
  const pages = course2ReaderPages(lessonId);
  const last = pages.length;
  if (!Number.isInteger(page) || page < 1 || page > last || page > furthest || complete !== (page === last)) {
    return checkpointError(409, 'ACADEMY_SEQUENCE_LOCKED', 'Read this lesson one page at a time.', { nextLessonId: lessonId, readerPage: furthest });
  }
  const topic = pages[page - 1];
  if (topic.question && answerIndex !== topic.question.answerIndex) {
    return checkpointError(422, 'ACADEMY_ANSWER_REQUIRED', 'Choose the correct answer to continue.', { readerPage: furthest });
  }
  return null;
}

function bestAttempt(scores, row) {
  const previous = scores[row.target_id];
  const passed = Boolean(row.passed);
  if (previous && (previous.passed && !passed || previous.passed === passed &&
      (previous.scorePct > row.score_pct || previous.scorePct === row.score_pct && previous.gradedAt >= row.graded_at))) return;
  scores[row.target_id] = { targetId: row.target_id, scorePct: row.score_pct, correctCount: row.correct_count,
    totalCount: row.total_count, passed, gradedAt: row.graded_at };
}

/** A stored attempt is a Course 2 attempt only with the type its target uses. */
export function isCourse2Attempt(row) {
  return Boolean(row && isCourse2AssessmentTarget(row.target_id) && row.assessment_type === course2AssessmentType(row.target_id));
}

/** Course 2 rows split out of a Course 1 progress read (lesson rows, attempts, milestones). */
export function summarizeCourse2Rows({ lessonRows = [], attempts = [], milestones = [], enrollment = null } = {}) {
  const rows = lessonRows.filter((row) => COURSE2_LESSONS.some((lesson) => lesson.id === row.lesson_id));
  const completedLessonIds = rows.filter((row) => row.status === 'completed').map((row) => row.lesson_id);
  const scores = {};
  for (const row of attempts) if (isCourse2Attempt(row)) bestAttempt(scores, row);
  const passedTargets = Object.values(scores).filter((score) => score.passed).map((score) => score.targetId);
  const earned = milestones.filter((row) => COURSE2_MILESTONE_KEYS.includes(row.milestone_key));
  const order = course2Order(completedLessonIds, passedTargets);
  return {
    graduated: isAcademyGraduate(enrollment),
    completedLessonIds,
    readerPages: Object.fromEntries(rows.filter((row) => row.status === 'in_progress').map((row) => [row.lesson_id, row.reader_page || 1])),
    scores,
    passedTargets,
    totalLessons: COURSE2_LESSONS.length,
    completedLessonsCount: order.completedCount,
    finalPassed: passedTargets.includes(COURSE2_FINAL_EXAM_ID),
    next: order.next,
    milestones: earned.map((row) => ({ milestoneKey: row.milestone_key, badgeSlug: row.badge_slug,
      diamondsAwarded: Math.max(0, Number(row.diamonds_awarded) || 0), awardedAt: row.awarded_at || null })),
    diamondsEarned: earned.reduce((sum, row) => sum + Math.max(0, Number(row.diamonds_awarded) || 0), 0),
    diamondsAvailable: course2DiamondRewardTotal().total,
  };
}

export async function loadCourse2Enrollment(db, uid) {
  const { data, error } = await db.from('academy_enrollments').select(COURSE2_ENROLLMENT_COLUMNS).eq('user_id', uid).maybeSingle();
  if (error) throw error;
  return data || null;
}

/** Everything the Course 2 pages and API need for one learner. */
export async function loadCourse2State(db, uid) {
  const [enrollment, lessons, attempts, milestones] = await Promise.all([
    loadCourse2Enrollment(db, uid),
    db.from('academy_lesson_progress').select('lesson_id, status, reader_page, completed_at, updated_at')
      .eq('user_id', uid).eq('phase_id', COURSE2_ID),
    db.from('academy_assessment_attempts').select('id, assessment_type, target_id, passed, score_pct, correct_count, total_count, graded_at')
      .eq('user_id', uid).in('target_id', [...COURSE2_TARGET_IDS]).order('graded_at', { ascending: false }).limit(500),
    db.from('academy_milestones').select('milestone_key, badge_slug, diamonds_awarded, awarded_at')
      .eq('user_id', uid).in('milestone_key', [...COURSE2_MILESTONE_KEYS]),
  ]);
  if (lessons.error) throw lessons.error;
  if (attempts.error) throw attempts.error;
  if (milestones.error) throw milestones.error;
  const rows = lessons.data || [];
  const summary = summarizeCourse2Rows({ lessonRows: rows, attempts: attempts.data || [], milestones: milestones.data || [], enrollment });
  return { enrollment, rows, summary, order: course2Order(summary.completedLessonIds, summary.passedTargets) };
}

/**
 * Schedule a missed Course 2 question from its durable assessment receipt.
 * Only warm-up practice promotes the card. Replaying the receipt never
 * reopens a mastered card or counts the same miss again.
 */
export async function recordCourse2Misses(db, { userId, targetId, results, gradedAt }) {
  const misses = results.filter((result) => !result.isCorrect);
  if (!misses.length) return;
  const when = new Date(gradedAt);
  const rowFor = (miss, existing) => ({
    user_id: userId, question_id: miss.questionId, target_id: targetId,
    review_lesson_id: miss.reviewLessonId, concept_tag: miss.conceptTag || 'fundamentals',
    ...nextLeitnerState(existing, false, when), updated_at: gradedAt,
  });
  const rows = misses.map((miss) => rowFor(miss, null));
  const inserted = await db.from('academy_review_queue').upsert(rows, {
    onConflict: 'user_id,question_id', ignoreDuplicates: true,
  }).select('question_id');
  if (inserted.error) throw inserted.error;
  const newIds = new Set((inserted.data || []).map((row) => row.question_id));
  let pending = misses.filter((miss) => !newIds.has(miss.questionId));
  // A newer quiz or warm-up may commit while this one is being saved.
  // Re-read contended rows before changing their counts or due dates.
  for (let n = 0; n < 4 && pending.length; n += 1) {
    const { data, error } = await db.from('academy_review_queue')
      .select('question_id, miss_count, updated_at').eq('user_id', userId)
      // in-list: bounded by the 40-answer grading limit; pending only shrinks.
      .in('question_id', pending.map((miss) => miss.questionId));
    if (error) throw error;
    const current = new Map((data || []).map((row) => [row.question_id, row]));
    const contested = await Promise.all(pending.map(async (miss) => {
      const old = current.get(miss.questionId);
      if (!old) throw new Error('Course 2 review card disappeared during grading');
      if (Date.parse(old.updated_at) >= when.getTime()) return null;
      const saved = await db.from('academy_review_queue').update(rowFor(miss, old))
        .eq('user_id', userId).eq('question_id', miss.questionId)
        .eq('updated_at', old.updated_at).select('question_id');
      if (saved.error) throw saved.error;
      return saved.data?.length ? null : miss;
    }));
    pending = contested.filter(Boolean);
  }
  if (pending.length) throw new Error('Course 2 review card changed during grading, retry the same submission');
}

/** The reward a passed Course 2 assessment earns, or null. */
export function course2RewardForAssessment(targetId, graded) {
  if (!graded?.passed || !isCourse2AssessmentTarget(targetId)) return null;
  const reward = targetId === COURSE2_FINAL_EXAM_ID ? COURSE2_REWARDS.finalExam : COURSE2_REWARDS.unitQuiz;
  return { actionKey: reward.actionKey, milestoneKey: course2MilestoneKey(targetId), badgeSlug: reward.badgeSlug,
    badgeName: reward.label, diamonds: reward.diamonds, targetId };
}

/**
 * Records the badge receipt, then pays through award_diamonds_v2, once per
 * target. Order matters: the receipt function verifies the attempt first, so
 * no Diamond moves without a receipt, and the per-target ledger reference
 * stops a second payment even if the receipt update were lost.
 */
export async function settleCourse2Reward(db, { uid, attemptId, reward, scorePct, awardFn, canAward }) {
  const receipt = { milestoneKey: reward.milestoneKey, badgeSlug: reward.badgeSlug, badgeName: reward.badgeName,
    diamondsAwarded: 0, awardReason: 'pending', firstTime: false };
  const { data: heldRow, error: heldErr } = await db.from('academy_milestones')
    .select('id, diamonds_awarded').eq('user_id', uid).eq('milestone_key', reward.milestoneKey).maybeSingle();
  if (heldErr) throw heldErr;
  if (heldRow && Number(heldRow.diamonds_awarded) > 0) return { ...receipt, awardReason: 'already_awarded' };
  if (!heldRow) {
    const { data: firstTime, error } = await db.rpc('record_academy_course2_milestone', {
      p_user_id: uid, p_attempt_id: attemptId, p_milestone_key: reward.milestoneKey,
      p_badge_slug: reward.badgeSlug, p_diamonds_awarded: 0, p_award_reason: 'pending',
    });
    if (error) {
      if (course2ReceiptUnavailable(error)) return receipt;
      throw error;
    }
    if (typeof firstTime !== 'boolean') throw new Error('Missing Course 2 reward receipt');
    receipt.firstTime = firstTime;
  }
  if (!canAward) return receipt;
  const awardRes = await awardFn(db, {
    p_user_id: uid,
    p_action_key: reward.actionKey,
    p_reference_id: `${reward.milestoneKey}:${uid}`,
    p_target_id: reward.targetId,
    p_metadata: { source: 'poker_academy_course2', attempt_id: attemptId, score_pct: scorePct },
  });
  const verdict = academyAwardVerdict(awardRes);
  const awarded = verdict.awarded;
  receipt.awardReason = verdict.reason;
  if (verdictPaidElsewhere(verdict)) {
    // The ledger already holds this reference: repair the receipt, pay nothing.
    await reconcileAcademyMilestoneFromLedger(db, { uid, milestoneKey: reward.milestoneKey });
    return receipt;
  }
  if (awarded === 0 && verdict.reason !== 'pending') {
    // A cap or outage keeps the reward earned; record why for the collector.
    const { error } = await db.from('academy_milestones').update({ award_reason: verdict.reason })
      .eq('user_id', uid).eq('milestone_key', reward.milestoneKey).eq('diamonds_awarded', 0);
    if (error) throw error;
  }
  if (awarded > 0) {
    const { error } = await db.from('academy_milestones')
      .update({ diamonds_awarded: awarded, award_reason: receipt.awardReason })
      .eq('user_id', uid).eq('milestone_key', reward.milestoneKey).eq('diamonds_awarded', 0);
    if (error) throw error;
    receipt.diamondsAwarded = awarded;
  }
  return receipt;
}

/** Client-safe description of the course (units, lessons, exams, reward ladder). */
export function course2Outline() {
  return {
    units: COURSE2_UNITS.map((unit) => ({
      id: unit.id, letter: unit.letter, title: unit.title, summary: unit.summary, days: unit.days,
      quizId: unit.quizId, quizHref: unit.quizHref, href: unit.href,
      lessons: unit.lessons.map(({ id, title, day }) => ({ id, title, day })),
    })),
    finalExam: { id: COURSE2_FINAL_EXAM.id, title: COURSE2_FINAL_EXAM.title, href: COURSE2_FINAL_EXAM.href },
    rewards: { unitQuiz: COURSE2_REWARDS.unitQuiz.diamonds, finalExam: COURSE2_REWARDS.finalExam.diamonds,
      total: course2DiamondRewardTotal().total },
  };
}
