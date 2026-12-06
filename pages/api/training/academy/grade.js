/**
 * POST /api/training/academy/grade
 * ═══════════════════════════════════════════════════════════════════════════
 * Server-authoritative blind grader for all Academy assessments:
 *   - placement, course_quiz, phase_exam, capstone, warmup
 *
 * Responsibilities:
 *   1. Grades exclusively against questionBank.server.js (client never supplies scores).
 *   2. Persists immutable row in academy_assessment_attempts.
 *   3. Updates academy_review_queue (adds misses at Leitner Box 1; promotes hits).
 *   4. Applies placement fast-track OR phase unlock OR graduation certificate code.
 *   5. Grants +1 Streak Shield (capped at 5) on first-time Phase Boss Exam pass.
 *   6. Calls safeAward(award_diamonds_v2) idempotently on first-time phase/capstone pass.
 *   7. Returns graded breakdown, explanations, remedial lesson links, and milestone receipt.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { getServerUserWithFallback } from '../../../../src/lib/serverAuth.js';
import { createClient } from '../../../../src/lib/supabaseServerClient.js';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit.js';
import { withTiming } from '../../../../src/utils/trainingApiUtils.js';
import { reportApiError } from '../../../../src/lib/apiErrorHandler.js';
import { safeAward } from '../../../../src/lib/rewards/awardGuard.js';
import {
  ACADEMY_PROVENANCE,
  CAPSTONE_EXAM,
  getCourseById,
  getPhaseById,
} from '../../../../src/content/academy/curriculum.js';
import {
  getAssessmentQuestions,
  getQuestionsByIds,
} from '../../../../src/content/academy/questionBank.server.js';
import {
  computeUpdatedStreak,
  generateCertificateCode,
  gradeAssessment,
  milestoneForPassedAssessment,
  nextLeitnerState,
  placementRecommendation,
} from '../../../../src/lib/academy/academyEngine.server.js';
import { loadAcademyProgressSnapshot } from './progress.js';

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

const ALLOWED_TYPES = new Set([
  'placement',
  'course_quiz',
  'course_testout',
  'phase_exam',
  'capstone',
  'warmup',
]);

export function createAcademyGradeHandler(deps = {}) {
  return async function handler(req, res) {
  try {
    withTiming(res);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Authorization');

    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }

    if (deps.rateLimitFn ? !deps.rateLimitFn(req, res, LIMITS.write) : !applyRateLimit(req, res, LIMITS.write)) return;

    const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
    if (!token) {
      return res.status(401).json({ success: false, error: 'Authentication required' });
    }

    const supabase = deps.supabase || getSupabase();
    const resolveUser = deps.getUser || getServerUserWithFallback;
    const { user, error: authError } = await resolveUser(req, supabase);
    if (authError || !user?.id) {
      return res.status(401).json({ success: false, error: 'Invalid token' });
    }

    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const assessmentType = String(body.assessmentType || body.type || '').trim();
    const rawTargetId = String(body.targetId || assessmentType).trim();
    const targetId = assessmentType === 'capstone' ? CAPSTONE_EXAM.id : rawTargetId;
    const submittedAnswers = body.answers;

    if (!ALLOWED_TYPES.has(assessmentType)) {
      return res.status(400).json({ success: false, error: 'Invalid assessmentType' });
    }
    const answerEntryCount = Array.isArray(submittedAnswers)
      ? submittedAnswers.length
      : submittedAnswers && typeof submittedAnswers === 'object'
        ? Object.keys(submittedAnswers).length
        : 0;
    if (!submittedAnswers || answerEntryCount === 0) {
      return res.status(400).json({ success: false, error: 'answers are required' });
    }
    if (answerEntryCount > 40) {
      return res.status(400).json({ success: false, error: 'Too many answers submitted' });
    }

    // Ensure enrollment exists
    let { data: enrollment, error: enrollErr } = await supabase
      .from('academy_enrollments')
      .select(ACADEMY_ENROLLMENT_COLUMNS)
      .eq('user_id', user.id)
      .maybeSingle();
    if (enrollErr) throw enrollErr;

    if (!enrollment) {
      const { data: created, error: createErr } = await supabase
        .from('academy_enrollments')
        .upsert(
          {
            user_id: user.id,
            current_phase: 1,
            current_day: 1,
            highest_unlocked_phase: 1,
            streak_shields: 1,
          },
          { onConflict: 'user_id' }
        )
        .select(ACADEMY_ENROLLMENT_COLUMNS)
        .maybeSingle();
      if (createErr) throw createErr;
      enrollment = created;
    }

    const highestUnlocked = enrollment.highest_unlocked_phase || 1;

    // Resolve authoritative question set
    let questions = null;
    if (assessmentType === 'warmup') {
      const rawSubmittedIds = Array.isArray(submittedAnswers)
        ? submittedAnswers.map((a) => a?.questionId).filter((id) => typeof id === 'string' && id.trim())
        : Object.keys(submittedAnswers || {}).filter((id) => typeof id === 'string' && id.trim());
      const submittedIds = [...new Set(rawSubmittedIds)].slice(0, 15);
      if (submittedIds.length === 0) {
        return res.status(400).json({ success: false, error: 'Valid warmup questionIds are required' });
      }
      // Security boundary: warmup can ONLY grade questions already owned in the caller's academy_review_queue
      const { data: ownedRows, error: ownedErr } = await supabase
        .from('academy_review_queue')
        .select('question_id')
        .eq('user_id', user.id)
        .limit(400);
      if (ownedErr) throw ownedErr;
      const ownedSet = new Set((ownedRows || []).map((r) => r.question_id));
      const unauthorizedIds = submittedIds.filter((id) => !ownedSet.has(id));
      if (unauthorizedIds.length > 0) {
        return res.status(403).json({
          success: false,
          code: 'ACADEMY_WARMUP_UNOWNED_QUESTION',
          error: 'Warm-up can only grade questions from your own Mistake Vault review queue.',
        });
      }
      questions = getQuestionsByIds(submittedIds);
    } else {
      if (assessmentType === 'course_quiz' || assessmentType === 'course_testout') {
        const course = getCourseById(targetId);
        if (!course) return res.status(404).json({ success: false, error: 'Course not found' });
        const phase = getPhaseById(course.phaseId);
        if (phase && phase.number > highestUnlocked) {
          return res.status(403).json({ success: false, code: 'ACADEMY_PHASE_LOCKED', error: 'Phase is locked' });
        }
      } else if (assessmentType === 'phase_exam') {
        const phase = getPhaseById(targetId);
        if (!phase) return res.status(404).json({ success: false, error: 'Phase not found' });
        if (phase.number > highestUnlocked) {
          return res.status(403).json({ success: false, code: 'ACADEMY_PHASE_LOCKED', error: 'Phase exam is locked' });
        }
      } else if (assessmentType === 'capstone' && highestUnlocked < 5) {
        return res.status(403).json({ success: false, code: 'ACADEMY_PHASE_LOCKED', error: 'Unlock Phase 5 first' });
      }
      const bankQuestions = getAssessmentQuestions(assessmentType, targetId);
      if (assessmentType === 'course_testout' && Array.isArray(bankQuestions)) {
        const bankById = new Map(bankQuestions.map((q) => [q.id, q]));
        const rawSubmittedIds = Array.isArray(submittedAnswers)
          ? submittedAnswers.map((a) => a?.questionId).filter((id) => typeof id === 'string' && id.trim())
          : Object.keys(submittedAnswers || {}).filter((id) => typeof id === 'string' && id.trim());
        const uniqueSubmittedIds = [...new Set(rawSubmittedIds)];
        if (uniqueSubmittedIds.length < 5) {
          return res.status(400).json({
            success: false,
            error: 'Course Rapid Test-Out requires 5 answered questions from this course.',
          });
        }
        const invalidId = uniqueSubmittedIds.find((id) => !bankById.has(id));
        if (invalidId) {
          return res.status(400).json({
            success: false,
            error: 'Submitted question does not belong to this course test-out bank.',
          });
        }
        questions = uniqueSubmittedIds.slice(0, 5).map((id) => bankById.get(id));
      } else {
        questions = bankQuestions;
      }
    }

    if (!questions || questions.length === 0) {
      return res.status(404).json({ success: false, error: 'No authoritative questions found for assessment' });
    }

    const graded = gradeAssessment({
      assessmentType,
      targetId,
      questions,
      submittedAnswers,
    });

    const now = new Date();
    const nowIso = now.toISOString();

    // 1. Persist immutable assessment attempt
    const { data: attemptRow, error: attemptErr } = await supabase
      .from('academy_assessment_attempts')
      .insert({
        user_id: user.id,
        assessment_type: assessmentType,
        target_id: targetId,
        question_ids: questions.map((q) => q.id),
        submitted_answers: graded.results.map((r) => ({
          questionId: r.questionId,
          selectedOptionId: r.selectedOptionId,
          isCorrect: r.isCorrect,
        })),
        correct_count: graded.correctCount,
        total_count: graded.totalCount,
        score_pct: graded.scorePct,
        passed: graded.passed,
        graded_at: nowIso,
      })
      .select('id')
      .maybeSingle();
    if (attemptErr) throw attemptErr;

    // 2. Update Adaptive Spaced-Repetition Mistake Vault (academy_review_queue)
    const { data: existingQueueRows, error: existingQueueErr } = await supabase
      .from('academy_review_queue')
      .select('question_id, target_id, leitner_box, miss_count, next_review_at, mastered_at')
      .eq('user_id', user.id)
      .limit(400);
    if (existingQueueErr) throw existingQueueErr;

    const queueMap = new Map((existingQueueRows || []).map((row) => [row.question_id, row]));
    const queueUpserts = [];

    for (const r of graded.results) {
      const existing = queueMap.get(r.questionId);
      if (assessmentType === 'warmup') {
        if (r.isCorrect) {
          const isDue = Boolean(
            existing &&
              !existing.mastered_at &&
              (!existing.next_review_at || new Date(existing.next_review_at).getTime() <= now.getTime())
          );
          if (!isDue) continue;
        }
      }
      if (!r.isCorrect || existing) {
        const nextState = nextLeitnerState(existing, r.isCorrect, now);
        const preservedTargetId =
          assessmentType === 'warmup' && existing?.target_id ? existing.target_id : targetId;
        queueUpserts.push({
          user_id: user.id,
          question_id: r.questionId,
          target_id: preservedTargetId,
          concept_tag: r.conceptTag || 'fundamentals',
          review_lesson_id: r.reviewLessonId || null,
          leitner_box: nextState.leitner_box,
          miss_count: nextState.miss_count,
          next_review_at: nextState.next_review_at,
          mastered_at: nextState.mastered_at,
          updated_at: nowIso,
        });
      }
    }

    if (queueUpserts.length > 0) {
      const { error: queueErr } = await supabase
        .from('academy_review_queue')
        .upsert(queueUpserts, { onConflict: 'user_id,question_id' });
      if (queueErr) throw queueErr;
    }

    // 3. Streak update + placement/unlock/graduation updates
    const streakUpdate = computeUpdatedStreak({
      currentStreak: enrollment.streak_days || 0,
      bestStreak: enrollment.best_streak_days || 0,
      streakShields: enrollment.streak_shields ?? 1,
      lastActivityDate: enrollment.last_activity_date,
    });

    const enrollPatch = {
      streak_days: streakUpdate.streakDays,
      best_streak_days: streakUpdate.bestStreakDays,
      last_activity_date: streakUpdate.lastActivityDate,
      updated_at: nowIso,
    };
    if (streakUpdate.shieldConsumed) {
      enrollPatch.streak_shields = streakUpdate.streakShields;
    }

    let placementResult = null;
    if (assessmentType === 'placement') {
      placementResult = placementRecommendation(graded.correctCount, graded.totalCount);
      enrollPatch.placement_completed = true;
      enrollPatch.placement_score_pct = graded.scorePct;
      enrollPatch.highest_unlocked_phase = Math.max(
        highestUnlocked,
        placementResult.unlockedPhase
      );
      if (!enrollment.placement_completed) {
        enrollPatch.current_phase = Math.max(enrollment.current_phase || 1, placementResult.recommendedPhase);
        enrollPatch.current_day = Math.max(enrollment.current_day || 1, placementResult.recommendedDay);
      }
    }

    // 4. Course Rapid Test-Out auto-completion + Milestone badge + Diamond award
    let testedOutLessonIds = [];
    if (graded.passed && assessmentType === 'course_testout') {
      const course = getCourseById(targetId);
      if (course && Array.isArray(course.lessons) && course.lessons.length > 0) {
        const lessonUpserts = course.lessons.map((lesson) => ({
          user_id: user.id,
          phase_id: course.phaseId,
          course_id: course.id,
          lesson_id: lesson.id,
          status: 'completed',
          lab_completed: true,
          completed_at: nowIso,
          updated_at: nowIso,
        }));
        const { error: testoutErr } = await supabase
          .from('academy_lesson_progress')
          .upsert(lessonUpserts, { onConflict: 'user_id,lesson_id' });
        if (testoutErr) throw testoutErr;
        testedOutLessonIds = course.lessons.map((l) => l.id);

        const coursePhase = getPhaseById(course.phaseId);
        const maxCourseDay = Math.max(
          1,
          ...course.lessons.map((l) => Number(l.day || 1)),
          ...(Array.isArray(course.days) ? course.days.map((d) => Number(d || 1)) : [])
        );
        enrollPatch.current_day = Math.min(
          30,
          Math.max(enrollPatch.current_day || enrollment.current_day || 1, maxCourseDay)
        );
        enrollPatch.current_phase = Math.max(
          enrollPatch.current_phase || enrollment.current_phase || 1,
          coursePhase?.number || 1
        );
      }
    }

    let milestoneAwarded = null;
    let needsFreshCertCode = false;
    if (graded.passed) {
      const milestone = milestoneForPassedAssessment(assessmentType, targetId);
      if (milestone) {
        enrollPatch.highest_unlocked_phase = Math.max(
          enrollPatch.highest_unlocked_phase || highestUnlocked,
          milestone.unlocksPhase
        );

        if (assessmentType === 'phase_exam') {
          const passedPhase = getPhaseById(targetId);
          enrollPatch.current_phase = Math.max(
            enrollPatch.current_phase || enrollment.current_phase || 1,
            milestone.unlocksPhase
          );
          if (passedPhase?.dayRange?.[1]) {
            enrollPatch.current_day = Math.min(
              30,
              Math.max(enrollPatch.current_day || enrollment.current_day || 1, passedPhase.dayRange[1])
            );
          }
        }

        if (milestone.grantsGraduation && !enrollment.graduated_at) {
          enrollPatch.graduated_at = nowIso;
          enrollPatch.current_day = 30;
          if (enrollment.certificate_code) {
            enrollPatch.certificate_code = enrollment.certificate_code;
          } else {
            needsFreshCertCode = true;
          }
        }

        // Check if user already holds this milestone
        const { data: existingMilestone, error: existingMilestoneErr } = await supabase
          .from('academy_milestones')
          .select('id, diamonds_awarded')
          .eq('user_id', user.id)
          .eq('milestone_key', milestone.milestoneKey)
          .maybeSingle();
        if (existingMilestoneErr) throw existingMilestoneErr;

        const unpaidExistingMilestone = Boolean(
          existingMilestone &&
            Number(existingMilestone.diamonds_awarded) === 0 &&
            Number(milestone.diamonds) > 0
        );

        if (!existingMilestone || unpaidExistingMilestone) {
          let awardedDiamonds = 0;
          let awardReason = 'pending';
          const awardRunner = deps.safeAwardFn || safeAward;
          const canAwardServerDiamonds =
            deps.serviceRoleConfigured !== undefined
              ? Boolean(deps.serviceRoleConfigured)
              : Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);

          if (canAwardServerDiamonds && Number(milestone.diamonds) > 0) {
            const awardRes = await awardRunner(supabase, {
              p_user_id: user.id,
              p_action_key: milestone.milestoneKey,
              p_reference_id: `${milestone.milestoneKey}_${user.id}`,
              p_target_id: targetId,
              p_metadata: {
                source: 'zero_to_hero_academy',
                attempt_id: attemptRow?.id || null,
                score_pct: graded.scorePct,
              },
            });
            if (awardRes.ok && awardRes.data) {
              awardedDiamonds = Number(awardRes.data.awarded || 0);
              awardReason = String(awardRes.data.reason || 'ok');
            } else {
              awardReason = awardRes.migrationMissing ? 'catalog_pending' : 'unavailable';
            }
          }

          if (!existingMilestone) {
            const { data: insertedMilestone, error: milestoneUpsertErr } = await supabase
              .from('academy_milestones')
              .upsert(
                {
                  user_id: user.id,
                  milestone_key: milestone.milestoneKey,
                  badge_slug: milestone.badgeSlug,
                  diamonds_awarded: awardedDiamonds,
                  award_reason: awardReason,
                  awarded_at: nowIso,
                },
                { onConflict: 'user_id,milestone_key', ignoreDuplicates: true }
              )
              .select('id')
              .maybeSingle();
            if (milestoneUpsertErr) throw milestoneUpsertErr;

            const firstTime = Boolean(insertedMilestone?.id);
            if (firstTime) {
              // Grant +1 Streak Shield (max 5) ONLY on first-time milestone win
              enrollPatch.streak_shields = Math.min(
                5,
                (streakUpdate.streakShields ?? 1) + 1
              );
            } else if (awardedDiamonds > 0) {
              const { error: reconcileErr } = await supabase
                .from('academy_milestones')
                .update({
                  diamonds_awarded: awardedDiamonds,
                  award_reason: awardReason,
                })
                .eq('user_id', user.id)
                .eq('milestone_key', milestone.milestoneKey)
                .eq('diamonds_awarded', 0);
              if (reconcileErr) throw reconcileErr;
            }

            milestoneAwarded = {
              milestoneKey: milestone.milestoneKey,
              badgeSlug: milestone.badgeSlug,
              badgeName: milestone.badgeName,
              diamondsAwarded: firstTime ? awardedDiamonds : 0,
              awardReason: firstTime ? awardReason : 'already_awarded',
              firstTime,
            };
          } else if (awardedDiamonds > 0) {
            const { error: milestoneUpdateErr } = await supabase
              .from('academy_milestones')
              .update({
                diamonds_awarded: awardedDiamonds,
                award_reason: awardReason,
              })
              .eq('id', existingMilestone.id);
            if (milestoneUpdateErr) throw milestoneUpdateErr;

            milestoneAwarded = {
              milestoneKey: milestone.milestoneKey,
              badgeSlug: milestone.badgeSlug,
              badgeName: milestone.badgeName,
              diamondsAwarded: awardedDiamonds,
              awardReason,
              firstTime: false,
            };
          }
        }
      }
    }

    let updateEnrollErr = null;
    const maxEnrollAttempts = needsFreshCertCode ? 3 : 1;
    for (let attempt = 0; attempt < maxEnrollAttempts; attempt += 1) {
      if (needsFreshCertCode) {
        enrollPatch.certificate_code = generateCertificateCode();
      }
      const { error } = await supabase
        .from('academy_enrollments')
        .update(enrollPatch)
        .eq('user_id', user.id);
      updateEnrollErr = error;
      if (!updateEnrollErr) break;
      const isUniqueCollision =
        updateEnrollErr.code === '23505' ||
        /duplicate key|unique constraint/i.test(String(updateEnrollErr.message || ''));
      if (!isUniqueCollision || !needsFreshCertCode) break;
    }
    if (updateEnrollErr) throw updateEnrollErr;

    const loadSnapshot = deps.loadProgressSnapshotFn || loadAcademyProgressSnapshot;
    const snapshot = await loadSnapshot(supabase, user.id);

    return res.status(200).json({
      success: true,
      authority: ACADEMY_PROVENANCE.authority,
      attemptId: attemptRow?.id || null,
      graded,
      placementResult,
      milestoneAwarded,
      testedOutLessonIds,
      progress: snapshot,
    });
  } catch (error) {
    try {
      reportApiError(error, req);
    } catch (_) {}
    console.warn('[AcademyGrade] Error:', error?.message || error);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
  };
}

export default createAcademyGradeHandler();
