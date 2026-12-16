/**
 * POST /api/training/academy/grade
 * ═══════════════════════════════════════════════════════════════════════════
 * Server-authoritative blind grader for all Academy assessments:
 *   - placement, course_quiz, course_testout, phase_exam, capstone, warmup
 *
 * Course test-out: the official course quiz questions, graded here at 90%.
 * Offered once per course, only for the course the learner is reading. A pass
 * counts as the course quiz pass and credits the course's lessons (written
 * below, server-side). A miss records the attempt and nothing else.
 *
 * Responsibilities:
 *   1. Grades exclusively against questionBank.server.js (client never supplies scores).
 *   2. Persists immutable row in academy_assessment_attempts.
 *   3. Updates academy_review_queue (adds misses at Leitner Box 1; promotes hits).
 *   4. Records diagnostic results, ordered phase unlocks, and graduation certificates.
 *   5. Grants +1 Streak Shield (capped at 5) on first-time Phase Boss Exam pass.
 *   6. Calls safeAward(award_diamonds_v2) idempotently on first-time phase/capstone pass,
 *      first pass of each course quiz, and a perfect phase exam or capstone.
 *   7. Returns graded breakdown, explanations, remedial lesson links, and milestone receipt.
 *
 * Attempts: a course quiz, test-out, phase exam or capstone is graded only
 * with the signed attempt the assessment API issued to this learner for these
 * exact question revisions (body.attempt). The attempt id is the submission
 * identity, so a lost response replays the same receipt and a different
 * answer set for the same attempt is refused.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { getServerUserWithFallback } from '../../../../src/lib/serverAuth.js';
import { createClient } from '../../../../src/lib/supabaseServerClient.js';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit.js';
import { withTiming, withTrainingQueryTimeout } from '../../../../src/utils/trainingApiUtils.js';
import { reportApiError } from '../../../../src/lib/apiErrorHandler.js';
import { safeAward } from '../../../../src/lib/rewards/awardGuard.js';
import {
  ACADEMY_PROVENANCE,
  CAPSTONE_EXAM,
  getCourseById,
  getPhaseById,
} from '../../../../src/content/academy/curriculum.js';
import {
  ACADEMY_QUESTION_BANK_VERSION,
  getAssessmentQuestions,
  getQuestionsByIds,
} from '../../../../src/content/academy/questionBank.server.js';
import {
  computeUpdatedStreak,
  generateCertificateCode,
  gradeAssessment,
  restoreRecordedAssessment,
  officialSubmissionReceiptId,
  matchesRecordedSelections,
  sanitizeQuestionForClient,
  milestoneForPassedAssessment,
  bonusRewardsForAssessment,
  nextLeitnerState,
  placementRecommendation,
} from '../../../../src/lib/academy/academyEngine.server.js';
import { loadAcademyProgressSnapshot } from './progress.js';

import {
  creditTestedOutLessons, loadReaderEnrollment, loadReaderOrder, outOfOrder, testOutEligibility,
} from '../../../../src/lib/academy/readerCheckpoint.server.mjs';
import {
  ATTEMPT_REQUIRED_TYPES, assessmentAttemptSecret, verifyAssessmentAttempt,
} from '../../../../src/lib/academy/assessmentAttempt.server.mjs';
import {
  academyAwardVerdict, reconcileAcademyMilestoneFromLedger, verdictPaidElsewhere,
} from '../../../../src/lib/academy/academyRewardLedger.server.mjs';

// The Spanish question text is loaded only for a lang=es request.
function loadCourseLanguageKit(deps) {
  return deps.courseLanguageKit ? Promise.resolve(deps.courseLanguageKit)
    : import('../../../../src/content/academy/es/assessmentLanguage.mjs');
}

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

// The installed receipt function predates test-outs and refuses them with
// 22023; a missing function is 42883 (SQL) or PGRST202 (PostgREST).
function testOutReceiptUnavailable(error) {
  return ['22023', '42883', 'PGRST202'].includes(String(error?.code || ''));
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
    if (body.expectedUserId && body.expectedUserId !== user.id) {
      return res.status(409).json({ success: false, code: 'ACADEMY_READER_ACCOUNT_CHANGED',
        error: 'Reopen this assessment under the current account.' });
    }
    // lang=es returns Spanish prompts, options, captions and explanations in
    // the graded results. The stored attempt and the grading stay English and
    // id-based; nothing here changes what is correct.
    const lang = typeof body.lang === 'string' && body.lang.trim().toLowerCase() === 'es' ? 'es' : 'en';
    const forLearner = async (gradedPayload) => {
      if (lang !== 'es') return gradedPayload;
      try {
        const kit = await loadCourseLanguageKit(deps);
        return kit.localizeGradedPayload(gradedPayload, lang, await kit.loadSpanishQuestions());
      } catch {
        return gradedPayload; // Spanish text unavailable: the results read in English.
      }
    };
    const assessmentType = String(body.assessmentType || body.type || '').trim();
    const rawTargetId = String(body.targetId || assessmentType).trim();
    const targetId = assessmentType === 'capstone' ? CAPSTONE_EXAM.id :
      assessmentType === 'placement' ? 'placement' : assessmentType === 'warmup' ? 'mistake-vault' : rawTargetId;
    let recordedPass = null;
    let unfinishedAward = false;

    if (!ALLOWED_TYPES.has(assessmentType)) {
      return res.status(400).json({ success: false, error: 'Invalid assessmentType' });
    }
    // The signed attempt names this learner, assessment and question revisions.
    // It is checked here (pure) so the test-out receipt can use its id, and
    // enforced below once locks and unknown targets have been answered.
    const attemptRequired = ATTEMPT_REQUIRED_TYPES.includes(assessmentType) && body.restoreRecordedPass !== true;
    const attemptSecret = deps.attemptSecret ?? assessmentAttemptSecret();
    const attemptNow = deps.now ? deps.now() : Date.now();
    const checkAttempt = (questionsForAttempt) => verifyAssessmentAttempt(body.attempt, {
      secret: attemptSecret, userId: user.id, assessmentType, targetId,
      bankVersion: ACADEMY_QUESTION_BANK_VERSION, questions: questionsForAttempt, now: attemptNow });
    const attemptCheck = attemptRequired && typeof body.attempt === 'string' && body.attempt
      ? checkAttempt(getAssessmentQuestions(assessmentType, targetId) || []) : null;
    const submissionKey = attemptCheck?.ok ? attemptCheck.claims.aid : body.submissionId;
    if (!['placement', 'warmup'].includes(assessmentType)) {
      const { order, scores } = await loadReaderOrder(supabase, user.id);
      unfinishedAward = scores[targetId]?.pendingFinalization === true;
      if (assessmentType === 'course_testout') {
        const validId = typeof submissionKey === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(submissionKey);
        const receiptId = validId ? officialSubmissionReceiptId(user.id, assessmentType, targetId,
          ACADEMY_QUESTION_BANK_VERSION, submissionKey) : null;
        const enrolled = await loadReaderEnrollment(supabase, user.id, 'highest_unlocked_phase');
        const blocked = await testOutEligibility(supabase, user.id, {
          order, courseId: targetId, highestUnlockedPhase: enrolled.highest_unlocked_phase, receiptId });
        if (blocked) return res.status(blocked.status).json(blocked.data);
      } else if (!order.canTakeAssessment(targetId)) {
        const blocked = outOfOrder(order.next);
        return res.status(blocked.status).json(blocked.data);
      }
    }
    if (body.restoreRecordedPass === true || unfinishedAward) {
      if (!['phase_exam', 'capstone'].includes(assessmentType)) {
        return res.status(400).json({ success: false, error: 'This assessment has no graduation or chapter award.' });
      }
      const saved = await withTrainingQueryTimeout(
        supabase.from('academy_assessment_attempts')
          .select('id, graded_at, submitted_answers, question_ids, score_pct, total_count, correct_count')
          .eq('user_id', user.id).eq('assessment_type', assessmentType).eq('target_id', targetId)
          .eq('passed', true).order('graded_at', { ascending: true }).order('correct_count', { ascending: false }).limit(1).maybeSingle(),
        6_500,
        'ACADEMY_GRADE_TIMEOUT'
      );
      if (saved.error) throw saved.error;
      if (!saved.data) return res.status(409).json({ success: false, error: 'There is no recorded pass to restore.' });
      recordedPass = saved.data;
    }
    const submittedAnswers = recordedPass ? recordedPass.submitted_answers : body.answers;
    const answerEntryCount = Array.isArray(submittedAnswers)
      ? submittedAnswers.length
      : submittedAnswers && typeof submittedAnswers === 'object'
        ? Object.keys(submittedAnswers).length
        : 0;
    if (!recordedPass && (!submittedAnswers || answerEntryCount === 0)) {
      return res.status(400).json({ success: false, error: 'answers are required' });
    }
    if (answerEntryCount > 40) {
      return res.status(400).json({ success: false, error: 'Too many answers submitted' });
    }

    // Ensure enrollment exists
    const enrollment = await loadReaderEnrollment(supabase, user.id, ACADEMY_ENROLLMENT_COLUMNS);
    const highestUnlocked = enrollment.highest_unlocked_phase || 1;

    // Resolve authoritative question set
    let questions = null;
    let warmupQueueRows = null;
    if (assessmentType === 'warmup') {
      const rawSubmittedIds = Array.isArray(submittedAnswers)
        ? submittedAnswers.map((a) => a?.questionId).filter((id) => typeof id === 'string' && id.trim())
        : Object.keys(submittedAnswers || {}).filter((id) => typeof id === 'string' && id.trim());
      const submittedIds = [...new Set(rawSubmittedIds)].slice(0, 15);
      if (submittedIds.length === 0) {
        return res.status(400).json({ success: false, error: 'Valid warmup questionIds are required' });
      }
      // Security boundary: warmup can ONLY grade questions already owned in the caller's academy_review_queue
      const { data: ownedRows, error: ownedErr } = await withTrainingQueryTimeout(
        supabase
          .from('academy_review_queue')
          .select('question_id, target_id, leitner_box, miss_count, next_review_at, mastered_at, updated_at')
          .eq('user_id', user.id)
          // in-list: bounded to 15 distinct warm-up submissions above.
          .in('question_id', submittedIds),
        6_500,
        'ACADEMY_GRADE_TIMEOUT'
      );
      if (ownedErr) throw ownedErr;
      warmupQueueRows = ownedRows || [];
      const ownedSet = new Set(warmupQueueRows.map((r) => r.question_id));
      const unauthorizedIds = submittedIds.filter((id) => !ownedSet.has(id));
      if (unauthorizedIds.length > 0) {
        return res.status(403).json({
          success: false,
          code: 'ACADEMY_WARMUP_UNOWNED_QUESTION',
          error: 'Warm-up can only grade questions from your own Mistake Vault review queue.',
        });
      }
      questions = getQuestionsByIds(submittedIds, { includeCourse2: true });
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
      questions = recordedPass ? getQuestionsByIds(recordedPass.question_ids || []) : getAssessmentQuestions(assessmentType, targetId);
    }

    if (!recordedPass && (!questions || questions.length === 0)) {
      return res.status(404).json({ success: false, error: 'No authoritative questions found for assessment' });
    }

    if (!recordedPass && attemptRequired && !attemptCheck?.ok) {
      const refused = attemptCheck || { status: 409, data: { success: false, code: 'ACADEMY_ATTEMPT_REQUIRED',
        error: 'Reopen this assessment to start a fresh attempt.' } };
      return res.status(refused.status).json(refused.data);
    }
    if (!recordedPass && !attemptRequired && typeof body.attempt === 'string' && body.attempt) {
      // Placement and warm-up attempts are optional, but a supplied one must match.
      const optional = checkAttempt(questions);
      if (!optional.ok) return res.status(optional.status).json(optional.data);
    }

    const protectedType = !['placement', 'warmup'].includes(assessmentType);
    const bankVersion = ACADEMY_QUESTION_BANK_VERSION;
    const entries = Array.isArray(submittedAnswers) ? submittedAnswers : [];
    const offered = new Map(questions.map(q => [q.id, q.versionId]));
    const signedQuestions = questions.length > 0 && questions.every(q => entries.some(answer =>
      answer?.questionId === q.id && answer.versionId === q.versionId && q.versionId));
    if (!recordedPass && protectedType && ((body.bankVersion != null && body.bankVersion !== bankVersion) ||
      (body.bankVersion !== bankVersion && !signedQuestions) ||
      entries.some(answer => answer?.versionId && offered.get(answer.questionId) !== answer.versionId))) {
      return res.status(409).json({ success: false, code: 'ACADEMY_ASSESSMENT_VERSION_CHANGED',
        error: 'Reopen the updated questions before submitting.' });
    }
    if (!recordedPass && submissionKey != null && (typeof submissionKey !== 'string' ||
        !/^[a-zA-Z0-9_-]{1,100}$/.test(submissionKey))) {
      return res.status(400).json({ success: false, error: 'Invalid submission identifier.' });
    }
    const graded = recordedPass ? restoreRecordedAssessment({ assessmentType, targetId, questions, receipt: recordedPass }) :
      gradeAssessment({ assessmentType, targetId, questions, submittedAnswers });
    if (recordedPass) {
      if (graded.results.length !== recordedPass.total_count || graded.correctCount !== recordedPass.correct_count) {
        graded.results = [];
        graded.conceptBreakdown = [];
      }
      graded.correctCount = recordedPass.correct_count;
      graded.scorePct = recordedPass.score_pct;
      if (!unfinishedAward) {
        const progress = await (deps.loadProgressSnapshotFn || loadAcademyProgressSnapshot)(supabase, user.id);
        return res.status(200).json({ success: true, authority: ACADEMY_PROVENANCE.authority,
          attemptId: recordedPass.id, graded: await forLearner(graded), placementResult: null, milestoneAwarded: null,
          testedOutLessonIds: [], progress });
      }
    }
    if (!recordedPass && !['placement', 'warmup'].includes(assessmentType) && (
      answerEntryCount !== questions.length ||
      graded.results.some(result => !result.options.some(option => option.id === result.selectedOptionId))
    )) {
      return res.status(422).json({ success: false, code: 'ACADEMY_ANSWER_REQUIRED', error: 'Answer each question before submitting.' });
    }

    const now = new Date();
    const nowIso = now.toISOString();

    // 1. Persist immutable assessment attempt
    let attemptRow = recordedPass;
    let replayed = Boolean(recordedPass);
    if (!attemptRow) {
      const savedAnswers = graded.results.map((result, index) => ({
        questionId: result.questionId, selectedOptionId: result.selectedOptionId, isCorrect: result.isCorrect,
        bankVersion, versionId: result.versionId, prompt: result.prompt, visual: result.visual,
        offeredOptions: sanitizeQuestionForClient(questions[index], user.id).options,
        correctOptionId: result.correctOptionId, explanation: result.explanation,
        conceptTag: result.conceptTag, reviewLessonId: result.reviewLessonId,
      }));
      const receiptId = protectedType && submissionKey
        ? officialSubmissionReceiptId(user.id, assessmentType, targetId, bankVersion, submissionKey) : null;
      const table = supabase.from('academy_assessment_attempts');
      const payload = { ...(receiptId ? { id: receiptId } : {}),
        user_id: user.id, assessment_type: assessmentType, target_id: targetId,
        question_ids: questions.map(q => q.id), submitted_answers: savedAnswers,
        correct_count: graded.correctCount, total_count: graded.totalCount,
        score_pct: graded.scorePct, passed: graded.passed, graded_at: nowIso };
      const inserted = await table.insert(payload).select('id, graded_at').maybeSingle();
      if (!inserted.error) attemptRow = inserted.data;
      else {
        if (!receiptId || inserted.error.code !== '23505') throw inserted.error;
        const prior = await supabase.from('academy_assessment_attempts').select('id, graded_at, submitted_answers')
          .eq('id', receiptId).eq('user_id', user.id).eq('assessment_type', assessmentType).eq('target_id', targetId).maybeSingle();
        if (prior.error) throw prior.error;
        const original = prior.data?.submitted_answers;
        if (!matchesRecordedSelections(original, savedAnswers)) {
          return res.status(409).json({ success: false, code: 'ACADEMY_SUBMISSION_CONFLICT', error: 'This submission already has a different recorded answer set.' });
        }
        attemptRow = prior.data;
        replayed = true;
      }
    }
    if (!attemptRow?.id) throw new Error('Missing saved assessment attempt receipt');
    const gradedAt = attemptRow.graded_at || nowIso;

    // 2. Update Adaptive Spaced-Repetition Mistake Vault (academy_review_queue)
    let existingQueueRows = warmupQueueRows;
    if (!existingQueueRows) {
      const existing = await supabase.from('academy_review_queue')
        .select('question_id, target_id, leitner_box, miss_count, next_review_at, mastered_at, updated_at')
        .eq('user_id', user.id).limit(400);
      if (existing.error) throw existing.error;
      existingQueueRows = existing.data;
    }

    const queueMap = new Map((existingQueueRows || []).map((row) => [row.question_id, row]));
    const queueUpserts = [];
    const failedTestOut = assessmentType === 'course_testout' && !graded.passed;

    for (const r of (failedTestOut ? [] : graded.results)) {
      const existing = queueMap.get(r.questionId);
      if (replayed && existing?.updated_at && Date.parse(existing.updated_at) >= Date.parse(gradedAt)) continue;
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
        const nextState = nextLeitnerState(existing, r.isCorrect, new Date(gradedAt));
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
          updated_at: gradedAt,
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

    const enrollPatch = replayed ? { updated_at: nowIso } : {
      streak_days: streakUpdate.streakDays,
      best_streak_days: streakUpdate.bestStreakDays,
      last_activity_date: streakUpdate.lastActivityDate,
      updated_at: nowIso,
    };
    if (!replayed && streakUpdate.shieldConsumed) {
      enrollPatch.streak_shields = streakUpdate.streakShields;
    }

    let placementResult = null;
    if (assessmentType === 'placement') {
      const diagnostic = placementRecommendation(graded.correctCount, graded.totalCount);
      placementResult = {
        tierLabel: ['Learning the Basics', 'Familiar with the Basics', 'Confident with the Basics'][diagnostic.recommendedPhase - 1],
        unlockedPhase: highestUnlocked, recommendedPhase: enrollment.current_phase || 1, recommendedDay: enrollment.current_day || 1,
      };
      enrollPatch.placement_completed = true;
      enrollPatch.placement_score_pct = graded.scorePct;
    }

    let milestoneAwarded = null;
    let issueGraduation = false;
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

        if (milestone.grantsGraduation && (!enrollment.graduated_at || !enrollment.certificate_code)) {
          issueGraduation = true;
          enrollPatch.current_day = 30;
        }

        // Settle any consumed shield before granting this award. Two submissions
        // on the same study day can consume a previous day's shield only once.
        if (enrollPatch.streak_shields !== undefined) {
          const { error } = await supabase.from('academy_enrollments').update({
            streak_days: streakUpdate.streakDays, best_streak_days: streakUpdate.bestStreakDays,
            streak_shields: streakUpdate.streakShields, last_activity_date: streakUpdate.lastActivityDate,
          }).eq('user_id', user.id).eq('last_activity_date', enrollment.last_activity_date);
          if (error) throw error;
          delete enrollPatch.streak_shields;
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
            ({ awarded: awardedDiamonds, reason: awardReason } = academyAwardVerdict(awardRes));
          }

          if (!existingMilestone) {
            // PostgreSQL grants the shield in the same transaction as the
            // unique badge insert. A lost response is safe to retry.
            const { data: firstTime, error: milestoneUpsertErr } = await supabase.rpc('record_academy_pass_milestone', {
              p_user_id: user.id, p_attempt_id: attemptRow.id, p_milestone_key: milestone.milestoneKey,
              p_badge_slug: milestone.badgeSlug, p_diamonds_awarded: awardedDiamonds, p_award_reason: awardReason,
            });
            if (milestoneUpsertErr) throw milestoneUpsertErr;
            if (typeof firstTime !== 'boolean') throw new Error('Missing Academy milestone receipt');

            if (verdictPaidElsewhere({ awarded: awardedDiamonds, reason: awardReason })) {
              await reconcileAcademyMilestoneFromLedger(supabase, { uid: user.id, milestoneKey: milestone.milestoneKey });
            }
            if (!firstTime && awardedDiamonds > 0) {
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
          } else if (verdictPaidElsewhere({ awarded: awardedDiamonds, reason: awardReason })) {
            // The ledger already paid this reference: repair the receipt from it.
            await reconcileAcademyMilestoneFromLedger(supabase, { uid: user.id, milestoneKey: milestone.milestoneKey });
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

    // Bonus rewards for getting things right: the first pass of each course
    // quiz and a perfect phase exam or capstone. The ledger reference names
    // the account and target, so award_diamonds_v2 pays each one once, ever.
    // A refused or unavailable award leaves the badge row at zero Diamonds,
    // and the next pass of the same assessment pays it.
    const rewardsAwarded = milestoneAwarded ? [milestoneAwarded] : [];
    for (const reward of bonusRewardsForAssessment(assessmentType, targetId, graded)) {
      const { data: heldRow, error: heldErr } = await supabase.from('academy_milestones')
        .select('id, diamonds_awarded').eq('user_id', user.id).eq('milestone_key', reward.milestoneKey).maybeSingle();
      if (heldErr) throw heldErr;
      let held = heldRow;
      if (held && Number(held.diamonds_awarded) > 0) continue;
      let receiptFirstTime = null;
      if (!held && assessmentType === 'course_testout') {
        // A test-out records its receipt before any Diamonds move. Until the
        // receipt function accepts test-outs (20261209220000), nothing is paid
        // and the reward stays pending for the next pass of this course quiz.
        const { data: firstTime, error: recordErr } = await supabase.rpc('record_academy_reward_milestone', {
          p_user_id: user.id, p_attempt_id: attemptRow.id, p_milestone_key: reward.milestoneKey,
          p_badge_slug: reward.badgeSlug, p_diamonds_awarded: 0, p_award_reason: 'pending',
        });
        if (recordErr) {
          if (!testOutReceiptUnavailable(recordErr)) throw recordErr;
          rewardsAwarded.push({ milestoneKey: reward.milestoneKey, badgeSlug: reward.badgeSlug, badgeName: reward.badgeName,
            diamondsAwarded: 0, awardReason: 'pending', firstTime: false });
          continue;
        }
        if (typeof firstTime !== 'boolean') throw new Error('Missing Academy reward receipt');
        receiptFirstTime = firstTime;
        const { data: recorded, error: recordedErr } = await supabase.from('academy_milestones')
          .select('id, diamonds_awarded').eq('user_id', user.id).eq('milestone_key', reward.milestoneKey).maybeSingle();
        if (recordedErr) throw recordedErr;
        if (!recorded) throw new Error('Missing Academy reward receipt');
        if (Number(recorded.diamonds_awarded) > 0) continue;
        held = recorded;
      }
      let awardedDiamonds = 0;
      let awardReason = 'pending';
      const canAward = deps.serviceRoleConfigured !== undefined
        ? Boolean(deps.serviceRoleConfigured) : Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
      if (canAward) {
        const awardRes = await (deps.safeAwardFn || safeAward)(supabase, {
          p_user_id: user.id,
          p_action_key: reward.actionKey,
          p_reference_id: `${reward.milestoneKey}:${user.id}`,
          p_target_id: targetId,
          p_metadata: { source: 'zero_to_hero_academy', attempt_id: attemptRow.id, score_pct: graded.scorePct },
        });
        ({ awarded: awardedDiamonds, reason: awardReason } = academyAwardVerdict(awardRes));
      }
      if (!held) {
        const { data: firstTime, error: recordErr } = await supabase.rpc('record_academy_reward_milestone', {
          p_user_id: user.id, p_attempt_id: attemptRow.id, p_milestone_key: reward.milestoneKey,
          p_badge_slug: reward.badgeSlug, p_diamonds_awarded: awardedDiamonds, p_award_reason: awardReason,
        });
        if (recordErr) throw recordErr;
        if (typeof firstTime !== 'boolean') throw new Error('Missing Academy reward receipt');
        if (!firstTime && awardedDiamonds > 0) {
          const { error } = await supabase.from('academy_milestones')
            .update({ diamonds_awarded: awardedDiamonds, award_reason: awardReason })
            .eq('user_id', user.id).eq('milestone_key', reward.milestoneKey).eq('diamonds_awarded', 0);
          if (error) throw error;
        }
      } else if (awardedDiamonds > 0) {
        const { error } = await supabase.from('academy_milestones')
          .update({ diamonds_awarded: awardedDiamonds, award_reason: awardReason }).eq('id', held.id);
        if (error) throw error;
      } else if (receiptFirstTime !== null && awardReason !== 'pending') {
        const { error } = await supabase.from('academy_milestones')
          .update({ award_reason: awardReason }).eq('id', held.id).eq('diamonds_awarded', 0);
        if (error) throw error;
      }
      if (verdictPaidElsewhere({ awarded: awardedDiamonds, reason: awardReason })) {
        // A lost receipt update: the ledger holds the payment, so record it.
        await reconcileAcademyMilestoneFromLedger(supabase, { uid: user.id, milestoneKey: reward.milestoneKey });
      }
      if (!held || awardedDiamonds > 0 || receiptFirstTime) {
        rewardsAwarded.push({ milestoneKey: reward.milestoneKey, badgeSlug: reward.badgeSlug, badgeName: reward.badgeName,
          diamondsAwarded: awardedDiamonds, awardReason, firstTime: receiptFirstTime ?? !held });
      }
    }

    const { error: updateEnrollErr } = await supabase.from('academy_enrollments')
      .update(enrollPatch).eq('user_id', user.id);
    if (updateEnrollErr) throw updateEnrollErr;
    if (issueGraduation) {
      // Two successful submissions can both have read the original enrollment.
      // Publish the date and code together, only if the original field is still
      // empty. Subsequent requests must preserve the first public certificate.
      if (enrollment.certificate_code) {
        const { error } = await supabase.from('academy_enrollments').update({ graduated_at: gradedAt })
          .eq('user_id', user.id).is('graduated_at', null);
        if (error) throw error;
      } else {
        for (let attempt = 0; attempt < 3; attempt++) {
          const { error } = await supabase.from('academy_enrollments')
            .update({ graduated_at: enrollment.graduated_at || gradedAt, certificate_code: generateCertificateCode() })
            .eq('user_id', user.id).is('certificate_code', null);
          if (!error) break;
          if (error.code !== '23505' || attempt === 2) throw error;
        }
      }
    }

    // A passed test-out completes this course's lessons for ordering, written
    // here by the grading service. Repeating it on a replay is harmless.
    let testedOutLessonIds = [];
    if (assessmentType === 'course_testout' && graded.passed) {
      testedOutLessonIds = await creditTestedOutLessons(supabase, user.id, targetId, gradedAt);
    }
    // A missed test-out is a one-time check, not a study sheet: it reports the
    // score and concept gaps, and the course quiz keeps its questions unseen.
    const gradedForLearner = assessmentType === 'course_testout' && !graded.passed
      ? { ...graded, results: [] } : graded;

    const loadSnapshot = deps.loadProgressSnapshotFn || loadAcademyProgressSnapshot;
    const snapshot = await loadSnapshot(supabase, user.id);

    return res.status(200).json({
      success: true,
      authority: ACADEMY_PROVENANCE.authority,
      attemptId: attemptRow?.id || null,
      graded: await forLearner(gradedForLearner),
      placementResult,
      milestoneAwarded,
      rewardsAwarded,
      testedOutLessonIds,
      progress: snapshot,
    });
  } catch (error) {
    if (error?.code === 'ACADEMY_GRADE_TIMEOUT') {
      return res.status(503).json({
        success: false,
        code: 'ACADEMY_GRADE_TIMEOUT',
        error: 'Academy grading request timed out. Please retry shortly.',
      });
    }
    try {
      reportApiError(error, req);
    } catch (_) {}
    console.warn('[AcademyGrade] Error:', error?.message || error);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
  };
}

export default createAcademyGradeHandler();
