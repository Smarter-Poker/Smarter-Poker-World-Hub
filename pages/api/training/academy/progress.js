/**
 * GET / PATCH /api/training/academy/progress
 * ═══════════════════════════════════════════════════════════════════════════
 * Authoritative reader & preference updater for the Zero-to-Hero Poker Academy.
 * - GET: Lazily initializes academy_enrollments if absent, reads lesson progress,
 *   best server-graded assessment scores, Mistake Vault due count, milestones,
 *   5-Pillar Readiness scores, and next recommended lesson.
 * - PATCH: Updates goal_track ('live_cash'|'home_game'|'online_cash'|'mtt').
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { recentStudyScopes } from '../../../../src/lib/academy/recentStudyFocus.mjs';
import { getServerUserWithFallback } from '../../../../src/lib/serverAuth.js';
import { createClient } from '../../../../src/lib/supabaseServerClient.js';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit.js';
import { withTiming, withTrainingQueryTimeout } from '../../../../src/utils/trainingApiUtils.js';
import { reportApiError } from '../../../../src/lib/apiErrorHandler.js';
import {
  ACADEMY_PHASES,
  ACADEMY_PROVENANCE,
  ALL_LESSONS,
  ALL_COURSES,
  CAPSTONE_EXAM,
  GOAL_TRACKS,
  getLessonMetaById,
} from '../../../../src/content/academy/curriculum.js';
import { lessonHrefForId } from '../../../../src/content/academy/lessonRegistry.mjs';
import { course2LessonHref, getCourse2LessonMeta } from '../../../../src/content/academy/course2/course2Curriculum.mjs';
import { summarizeReviewSchedule } from '../../../../src/lib/academy/reviewSchedule.mjs';
import { placementTestStatusFromRows } from '../../../../src/lib/academy/placementTest.server.mjs';
import { loadPlayLimits } from '../../../../src/lib/academy/firstWeekPlan.server.mjs';
import {
  buildDays31To60Roadmap,
  chicagoDateString,
  computeBeginnerLeakRadar,
  computeFivePillarReadiness,
  computeNextRecommendedLesson,
  summarizeAcademyLabRuns,
} from '../../../../src/lib/academy/academyEngine.server.js';

import {
  isCourse2Attempt, isCourse2LessonId, isCourse2MilestoneKey, summarizeCourse2Rows,
  isCurriculumAttempt, markUnfinishedAwards, recordBestAttempt, loadCurriculumScores, loadReaderEnrollment,
} from '../../../../src/lib/academy/readerCheckpoint.server.mjs';
import { collectAssessmentResults, summarizeAssessments } from '../../../../src/lib/academy/assessmentSummary.mjs';
import { addCompletedCourseLabs } from '../../../../src/lib/academy/courseLabResult.mjs';

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    _supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY
    );
  }
  return _supabase;
}

const ACADEMY_ENROLLMENT_COLUMNS = 'user_id, current_phase, current_day, highest_unlocked_phase, goal_track, placement_completed, placement_score_pct, streak_days, best_streak_days, streak_shields, last_activity_date, started_at, graduated_at, certificate_code, updated_at';
const VALID_TRACKS = new Set(GOAL_TRACKS.map((t) => t.id));

function isTableMissing(err) {
  const msg = String(err?.message || '');
  return err?.code === '42P01' || /academy_enrollments|does not exist/i.test(msg);
}

/** Title and reader link of the lesson a review card points back to. */
export function reviewLessonInfo(lessonId) {
  const meta = getLessonMetaById(lessonId);
  if (meta) return { title: meta.title, href: lessonHrefForId(lessonId) };
  const course2 = getCourse2LessonMeta(lessonId);
  if (course2) return { title: course2.title, href: course2LessonHref(lessonId) };
  return null;
}

// Only receipts from this Chicago day can earn daily study credit. A lab
// also extends the streak, so enrollment.last_activity_date is insufficient.
export function dailyStudySnapshot(lessonRows, coreAttempts, recentAttempts, now) {
  const date = chicagoDateString(now);
  function today(value) {
    if (!value) return false;
    const at = new Date(value);
    return at <= now && chicagoDateString(at) === date;
  }
  return {
    date,
    warmup: recentAttempts.some(row => row.assessment_type === 'warmup' && today(row.graded_at)),
    lesson: lessonRows.some(row => row.status === 'completed' && today(row.completed_at)),
    assessment: coreAttempts.some(row => isCurriculumAttempt(row) && today(row.graded_at)),
  };
}

export async function loadAcademyProgressSnapshot(supabase, userId) {
  const enrollment = await loadReaderEnrollment(supabase, userId, ACADEMY_ENROLLMENT_COLUMNS);
  const snapshotNow = new Date();
  const snapshotNowIso = snapshotNow.toISOString();

  const [
    lessonsRes,
    coreAttemptsRes,
    recentAttemptsRes,
    milestonesRes,
    dueReviewRes,
    allVaultRes,
    labRunsRes,
  ] = await withTrainingQueryTimeout(
    Promise.all([
      supabase
        .from('academy_lesson_progress')
        .select('phase_id, course_id, lesson_id, status, reader_page, lab_completed, completed_at, updated_at')
        .eq('user_id', userId),
      supabase
        .from('academy_assessment_attempts')
        .select('id, assessment_type, target_id, score_pct, correct_count, total_count, passed, graded_at')
        .eq('user_id', userId)
        .neq('assessment_type', 'warmup')
        .order('graded_at', { ascending: false })
        .limit(500),
      supabase
        .from('academy_assessment_attempts')
        .select('assessment_type, target_id, score_pct, correct_count, total_count, passed, graded_at')
        .eq('user_id', userId)
        .order('graded_at', { ascending: false })
        .limit(25),
      supabase
        .from('academy_milestones')
        .select('milestone_key, badge_slug, diamonds_awarded, award_reason, awarded_at')
        .eq('user_id', userId)
        .order('awarded_at', { ascending: true }),
      supabase
        .from('academy_review_queue')
        .select('id, question_id, concept_tag, review_lesson_id, leitner_box, next_review_at')
        .eq('user_id', userId)
        .is('mastered_at', null)
        .lte('next_review_at', snapshotNowIso)
        .order('next_review_at', { ascending: true })
        .limit(25),
      supabase
        .from('academy_review_queue')
        .select('question_id, concept_tag, review_lesson_id, leitner_box, miss_count, mastered_at, next_review_at')
        .eq('user_id', userId)
        .order('miss_count', { ascending: false })
        .order('updated_at', { ascending: false })
        .limit(400),
      supabase
        .from('academy_lab_runs')
        .select('lab_id, mode, tier, correct_count, total_count, accuracy_pct, best_streak, created_at, metadata')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(200),
    ]),
    6_500,
    'ACADEMY_PROGRESS_TIMEOUT'
  );

  if (lessonsRes.error) throw lessonsRes.error;
  if (coreAttemptsRes.error) throw coreAttemptsRes.error;
  if (recentAttemptsRes.error) throw recentAttemptsRes.error;
  if (milestonesRes.error) throw milestonesRes.error;
  if (dueReviewRes.error) throw dueReviewRes.error;
  if (allVaultRes.error) throw allVaultRes.error;
  if (labRunsRes.error && labRunsRes.error.code !== '42P01') throw labRunsRes.error;

  // Course 2 (Days 31-60) shares these tables under its own ids. Its rows are
  // summarized separately so Course 1's 100-lesson counts, scores and Diamond
  // ladder never include them.
  const allLessonRows = lessonsRes.data || [];
  const course2 = summarizeCourse2Rows({
    lessonRows: allLessonRows, attempts: coreAttemptsRes.data || [], milestones: milestonesRes.data || [], enrollment,
  });
  const lessonRows = allLessonRows.filter((r) => !isCourse2LessonId(r.lesson_id));
  const milestoneRows = (milestonesRes.data || []).filter((r) => !isCourse2MilestoneKey(r.milestone_key));
  const completedLessonIds = new Set(
    lessonRows.filter((r) => r.status === 'completed').map((r) => r.lesson_id)
  );
  const completedLabCourseIds = new Set(
    lessonRows.filter((r) => r.lab_completed).map((r) => r.course_id)
  );

  const completedCourseLabs = {};
  const latestRuns = labRunsRes.data || [];
  addCompletedCourseLabs(completedCourseLabs, latestRuns);
  if (latestRuns.length === 200) {
    // A busy player's recent history can contain only standalone Felt Lab runs.
    // Read course receipts independently so a previously earned checkmark survives.
    let after = null;
    for (;;) {
      let query = supabase.from('academy_lab_runs').select('id, lab_id, metadata')
        .eq('user_id', userId).contains('metadata', { source: 'course_player' })
        .order('id', { ascending: true }).limit(500);
      if (after) query = query.gt('id', after);
      const { data, error } = await query;
      if (error) throw error;
      addCompletedCourseLabs(completedCourseLabs, data);
      if (data.length < 500) break;
      after = data[data.length - 1].id;
    }
  }

  for (const course of ALL_COURSES) {
    if (completedCourseLabs[course.id]?.includes(course.labId)) completedLabCourseIds.add(course.id);
  }

  // Merge non-warmup core attempts (never evicted by warmup volume) with recent attempts
  const coreAttempts = (coreAttemptsRes.data || []).filter((row) => !isCourse2Attempt(row));
  const recentAttemptsAll = (recentAttemptsRes.data || []).filter((row) => !isCourse2Attempt(row));
  const bestScoresByTarget = {};
  for (const row of [...coreAttempts, ...recentAttemptsAll]) {
    if (/^(course-|phase-|capstone$)/.test(row.target_id) && !isCurriculumAttempt(row)) continue;
    recordBestAttempt(bestScoresByTarget, row);
  }

  const assessmentResults = {};
  if ((coreAttemptsRes.data || []).length === 500) {
    // Unlimited retakes must never replace an older passing mark with a newer
    // failing score, or lose the original date and number of correct answers.
    Object.assign(bestScoresByTarget, await loadCurriculumScores(supabase, userId, { passedOnly: false, assessmentResults }));
  } else {
    for (const row of coreAttempts) collectAssessmentResults(assessmentResults, row);
  }
  markUnfinishedAwards(bestScoresByTarget, enrollment, milestoneRows);
  const pillars = computeFivePillarReadiness({ completedLessonIds, bestScoresByTarget });
  const nextLesson = computeNextRecommendedLesson({
    completedLessonIds,
    highestUnlockedPhase: enrollment.highest_unlocked_phase || 1,
  });
  const labSummary = summarizeAcademyLabRuns(
    labRunsRes.data || [],
    milestoneRows,
    snapshotNow
  );
  const allVaultRows = allVaultRes.data || [];
  const snapshotNowMs = snapshotNow.getTime();
  const fullDueVaultCount = allVaultRows.filter((row) => {
    if (!row || row.mastered_at) return false;
    if (!row.next_review_at) return true;
    const dueMs = new Date(row.next_review_at).getTime();
    return Number.isFinite(dueMs) && dueMs <= snapshotNowMs;
  }).length;
  const accurateDueWarmupCount = Math.max((dueReviewRes.data || []).length, fullDueVaultCount);

  // The Review queue on the Academy home: what is due now, tomorrow, this
  // week and later, one line per lesson (src/lib/academy/reviewSchedule.mjs).
  const reviewSchedule = summarizeReviewSchedule(allVaultRows, { now: snapshotNow, lessonInfo: reviewLessonInfo });

  const beginnerLeakRadar = computeBeginnerLeakRadar({
    reviewQueueRows: allVaultRows,
    attempts: coreAttempts,
  });
  const days31To60Roadmap = buildDays31To60Roadmap(enrollment.goal_track);

  // Play Within Your Limits: a graduate is offered the First Seat card and
  // the First Week plan only after saving limits. A failed read hides them.
  const playLimits = enrollment.graduated_at ? await loadPlayLimits(supabase, userId).catch(() => null) : null;

  const totalLessons = ALL_LESSONS.length;
  const completedCount = completedLessonIds.size;
  const overallPct = totalLessons > 0 ? Math.round((completedCount / totalLessons) * 100) : 0;

  return {
    userId,
    authority: ACADEMY_PROVENANCE.authority,
    enrollment: {
      currentPhase: enrollment.current_phase,
      currentDay: enrollment.current_day,
      highestUnlockedPhase: enrollment.highest_unlocked_phase,
      goalTrack: enrollment.goal_track,
      placementCompleted: Boolean(enrollment.placement_completed),
      placementScorePct: enrollment.placement_score_pct,
      streakDays: enrollment.streak_days,
      bestStreakDays: enrollment.best_streak_days,
      streakShields: enrollment.streak_shields,
      lastActivityDate: enrollment.last_activity_date,
      startedAt: enrollment.started_at,
      graduatedAt: enrollment.graduated_at,
      certificateCode: enrollment.certificate_code,
    },
    summary: {
      completedLessonsCount: completedCount,
      totalLessonsCount: totalLessons,
      overallCompletionPct: overallPct,
      phasesUnlocked: enrollment.highest_unlocked_phase,
      totalPhases: ACADEMY_PHASES.length,
      capstonePassed: Boolean(bestScoresByTarget[CAPSTONE_EXAM.id]?.passed),
      dueWarmupCount: accurateDueWarmupCount,
      feltLabTiersClearedCount: labSummary.feltLabTiersCleared.length,
      feltLabChampion: labSummary.feltLabChampion,
    },
    dailyStudy: dailyStudySnapshot(lessonRows, coreAttempts, recentAttemptsAll, snapshotNow),
    completedLessonIds: [...completedLessonIds],
    readerPages: Object.fromEntries(lessonRows.filter(row => row.status === 'in_progress')
      .map(row => [row.lesson_id, row.reader_page || 1])),
    completedLabCourseIds: [...completedLabCourseIds],
    completedCourseLabs,
    bestScoresByTarget,
    assessedMastery: summarizeAssessments(assessmentResults),
    recentAttempts: recentAttemptsAll.slice(0, 12).map((row) => ({
      assessmentType: row.assessment_type,
      targetId: row.target_id,
      scorePct: row.score_pct,
      correctCount: row.correct_count,
      totalCount: row.total_count,
      passed: Boolean(row.passed),
      gradedAt: row.graded_at,
    })),
    pillars,
    milestones: milestoneRows,
    dueReviews: dueReviewRes.data || [],
    reviewSchedule,
    playLimits,
    // Offered on the Academy home only while eligible (not started, not taken).
    placementTest: placementTestStatusFromRows({ completedLessonIds, attempts: coreAttemptsRes.data || [] }),
    recentStudy: recentStudyScopes(lessonRows.map((r) => ({ ...r, user_id: userId }))).get(userId) || null,
    labSummary,
    beginnerLeakRadar,
    days31To60Roadmap,
    course2,
    nextLesson,
  };
}

export default async function handler(req, res) {
  try {
    withTiming(res);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Authorization');

    if (req.method !== 'GET' && req.method !== 'PATCH') {
      res.setHeader('Allow', 'GET, PATCH');
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }

    if (!applyRateLimit(req, res, req.method === 'GET' ? LIMITS.read : LIMITS.write)) return;

    const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
    if (!token) {
      return res.status(401).json({ success: false, error: 'Authentication required' });
    }

    const supabase = getSupabase();
    const { user, error: authError } = await getServerUserWithFallback(req, supabase);
    if (authError || !user?.id) {
      return res.status(401).json({ success: false, error: 'Invalid token' });
    }

    if (req.method === 'PATCH') {
      const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
      const { goalTrack } = body;
      if (!VALID_TRACKS.has(goalTrack)) {
        return res.status(400).json({
          success: false,
          error: 'Valid goalTrack required (live_cash, home_game, online_cash, mtt)',
        });
      }
      const { error: upsertErr } = await supabase
        .from('academy_enrollments')
        .upsert(
          {
            user_id: user.id,
            goal_track: goalTrack,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id' }
        );
      if (upsertErr) throw upsertErr;
    }

    const snapshot = await loadAcademyProgressSnapshot(supabase, user.id);
    return res.status(200).json({ success: true, ...snapshot });
  } catch (error) {
    if (error?.code === 'ACADEMY_PROGRESS_TIMEOUT') {
      return res.status(503).json({
        success: false,
        code: 'ACADEMY_PROGRESS_TIMEOUT',
        error: 'Academy progress lookup timed out. Please retry shortly.',
      });
    }
    if (isTableMissing(error)) {
      return res.status(503).json({
        success: false,
        code: 'ACADEMY_MIGRATION_PENDING',
        error: 'Academy progress storage is initializing. Please try again shortly.',
      });
    }
    try {
      reportApiError(error, req);
    } catch (_) {}
    console.warn('[AcademyProgress] Error:', error?.message || error);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
