/**
 * /api/training/academy/course2
 * ═══════════════════════════════════════════════════════════════════════════
 * Poker Academy Course 2 (Days 31-60), for Course 1 graduates only.
 *
 *   GET                         progress snapshot (any signed-in learner; a
 *                               learner who has not graduated sees locked: true)
 *   GET ?unit=unit-a            + that unit's five lessons (graduates)
 *   GET ?assessment=c2-unit-a   + blind questions for a unit quiz or the final
 *                               exam ('c2-final'), keys and coaching stripped
 *   POST { action: 'advance' | 'complete', lessonId, page, answerIndex }
 *                               the reader checkpoint, same contract as
 *                               /api/training/academy/lesson-complete
 *   POST { action: 'grade', targetId, answers, bankVersion, attempt }
 *                               server-graded unit quiz (80%) or final (85%)
 *
 * Attempts: GET ?assessment= issues a signed attempt for this learner and
 * these question revisions (pass ?attempt=<token> to continue it). Grading
 * requires it; its id is the replay-safe submission identity.
 *
 * Grading uses course2QuestionBank.server.mjs only. Diamonds are resolved on
 * the server by award_diamonds_v2 after the badge receipt RPC accepts the
 * caller's own passing attempt; see src/lib/academy/course2.server.mjs.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { getServerUserWithFallback } from '../../../../src/lib/serverAuth.js';
import { createClient } from '../../../../src/lib/supabaseServerClient.js';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit.js';
import { withTiming, withTrainingQueryTimeout } from '../../../../src/utils/trainingApiUtils.js';
import { reportApiError } from '../../../../src/lib/apiErrorHandler.js';
import { safeAward } from '../../../../src/lib/rewards/awardGuard.js';
import {
  COURSE2,
  COURSE2_ID,
  course2AssessmentType,
  getCourse2LessonMeta,
  getCourse2Unit,
  isCourse2AssessmentTarget,
} from '../../../../src/content/academy/course2/course2Curriculum.mjs';
import { course2UnitLessonMap } from '../../../../src/content/academy/course2/course2Lessons.mjs';
import {
  COURSE2_QUESTION_BANK_VERSION,
  getCourse2AssessmentQuestions,
} from '../../../../src/content/academy/course2QuestionBank.server.mjs';
import {
  gradeAssessment,
  matchesRecordedSelections,
  officialSubmissionReceiptId,
  sanitizeQuestionForClient,
} from '../../../../src/lib/academy/academyEngine.server.js';
import {
  checkpointError,
  course2Outline,
  course2ReaderPages,
  course2RewardForAssessment,
  loadCourse2State,
  recordCourse2Misses,
  settleCourse2Reward,
  verifyCourse2Page,
} from '../../../../src/lib/academy/course2.server.mjs';
import { assessmentAttemptSecret, issueAssessmentAttempt, verifyAssessmentAttempt } from '../../../../src/lib/academy/assessmentAttempt.server.mjs';

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    _supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  }
  return _supabase;
}

const LOCKED = checkpointError(403, 'ACADEMY_COURSE2_LOCKED',
  'Course 2 opens when you graduate from Course 1 by passing the Day 30 capstone.');

function snapshotBody(userId, state) {
  return { success: true, userId, course: { id: COURSE2.id, title: COURSE2.title }, outline: course2Outline(),
    locked: !state.summary.graduated, ...state.summary };
}

export function createCourse2Handler(deps = {}) {
  return async function handler(req, res) {
    try {
      withTiming(res);
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('Vary', 'Authorization');
      if (req.method !== 'GET' && req.method !== 'POST') {
        res.setHeader('Allow', 'GET, POST');
        return res.status(405).json({ success: false, error: 'Method not allowed' });
      }
      const limit = req.method === 'GET' ? LIMITS.read : LIMITS.write;
      if (!(deps.rateLimitFn || applyRateLimit)(req, res, limit)) return;

      const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
      if (!token) return res.status(401).json({ success: false, error: 'Authentication required' });
      const supabase = deps.supabase || getSupabase();
      const { user, error: authError } = await (deps.getUser || getServerUserWithFallback)(req, supabase);
      if (authError || !user?.id) return res.status(401).json({ success: false, error: 'Invalid token' });

      const state = await withTrainingQueryTimeout(
        loadCourse2State(supabase, user.id),
        6_500,
        'ACADEMY_COURSE2_TIMEOUT',
      );

      if (req.method === 'GET') {
        const unitId = typeof req.query?.unit === 'string' ? req.query.unit : '';
        const targetId = typeof req.query?.assessment === 'string' ? req.query.assessment : '';
        if ((unitId || targetId) && !state.summary.graduated) return res.status(LOCKED.status).json(LOCKED.data);
        const body = snapshotBody(user.id, state);
        if (unitId) {
          const unit = getCourse2Unit(unitId);
          if (!unit) return res.status(404).json({ success: false, error: 'Unit not found' });
          body.unit = { id: unit.id, lessons: course2UnitLessonMap(unit.id) };
        }
        if (targetId) {
          if (!isCourse2AssessmentTarget(targetId)) return res.status(404).json({ success: false, error: 'Assessment not found' });
          if (!state.order.canTakeAssessment(targetId)) {
            return res.status(409).json({ success: false, code: 'ACADEMY_SEQUENCE_LOCKED',
              error: 'Finish the earlier lessons first.', nextHref: state.order.next.href });
          }
          const questions = getCourse2AssessmentQuestions(targetId);
          const rawAttempt = Array.isArray(req.query.attempt) ? req.query.attempt[0] : req.query.attempt;
          body.assessment = {
            targetId, assessmentType: course2AssessmentType(targetId), bankVersion: COURSE2_QUESTION_BANK_VERSION,
            passPct: targetId === 'c2-final' ? COURSE2.finalPassPct : COURSE2.unitPassPct,
            attempt: issueAssessmentAttempt({ secret: deps.attemptSecret ?? assessmentAttemptSecret(), userId: user.id,
              assessmentType: course2AssessmentType(targetId), targetId, bankVersion: COURSE2_QUESTION_BANK_VERSION, questions,
              resumeToken: typeof rawAttempt === 'string' ? rawAttempt : null, now: deps.now ? deps.now() : Date.now() }),
            questions: questions.map((q) => sanitizeQuestionForClient(q, user.id)),
          };
        }
        return res.status(200).json(body);
      }

      const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
      if (body.expectedUserId && body.expectedUserId !== user.id) {
        return res.status(409).json({ success: false, code: 'ACADEMY_READER_ACCOUNT_CHANGED', error: 'Reopen this page under the current account.' });
      }
      if (!state.summary.graduated) return res.status(LOCKED.status).json(LOCKED.data);

      if (body.action === 'advance' || body.action === 'complete') {
        return await readerCheckpoint({ supabase, user, state, body, res });
      }
      if (body.action === 'grade') {
        return await grade({ supabase, user, state, body, res, deps });
      }
      return res.status(400).json({ success: false, error: 'Unknown action' });
    } catch (error) {
      if (error?.code === 'ACADEMY_COURSE2_TIMEOUT') {
        return res.status(503).json({
          success: false,
          code: 'ACADEMY_COURSE2_TIMEOUT',
          error: 'Academy Course 2 lookup timed out. Please retry shortly.',
        });
      }
      try { reportApiError(error, req); } catch (_) {}
      console.warn('[AcademyCourse2] Error:', error?.message || error);
      return res.status(500).json({ success: false, error: 'Internal server error' });
    }
  };
}

async function readerCheckpoint({ supabase, user, state, body, res }) {
  const lessonId = typeof body.lessonId === 'string' ? body.lessonId.trim() : '';
  const meta = getCourse2LessonMeta(lessonId);
  if (!meta) return res.status(400).json({ success: false, error: 'Unknown lessonId' });
  const last = course2ReaderPages(lessonId).length;
  const row = state.rows.find((value) => value.lesson_id === lessonId);
  const receipt = (readerPage) => res.status(200).json({ success: true, userId: user.id, lessonId, readerPage });
  if (row?.status === 'completed') {
    if (body.action === 'advance') return receipt(last);
    return res.status(200).json({ ...snapshotBody(user.id, state), lessonId, readerPage: last, completed: true });
  }
  if (!state.order.canReadLesson(lessonId)) {
    return res.status(409).json({ success: false, code: 'ACADEMY_SEQUENCE_LOCKED',
      error: 'Continue from the next unfinished Course 2 page.', nextHref: state.order.next.href });
  }
  const blocked = verifyCourse2Page({ lessonId, page: body.page, answerIndex: body.answerIndex, complete: body.action === 'complete' },
    row?.reader_page || 1);
  if (blocked) return res.status(blocked.status).json(blocked.data);

  if (!row) {
    const { error } = await supabase.from('academy_lesson_progress').upsert({
      user_id: user.id, lesson_id: lessonId, phase_id: COURSE2_ID, course_id: meta.quizId,
      status: 'in_progress', reader_page: 1, lab_completed: false,
    }, { onConflict: 'user_id,lesson_id', ignoreDuplicates: true });
    if (error) throw error;
  }
  const nowIso = new Date().toISOString();
  if (body.action === 'advance') {
    const reached = row?.reader_page || 1;
    if (body.page + 1 <= reached) return receipt(reached);
    const { error } = await supabase.from('academy_lesson_progress').update({ reader_page: body.page + 1, updated_at: nowIso })
      .eq('user_id', user.id).eq('lesson_id', lessonId).eq('status', 'in_progress').eq('reader_page', body.page);
    if (error) throw error;
    const { data: saved, error: readErr } = await supabase.from('academy_lesson_progress')
      .select('status, reader_page').eq('user_id', user.id).eq('lesson_id', lessonId).maybeSingle();
    if (readErr) throw readErr;
    if (!saved) return res.status(409).json({ success: false, code: 'ACADEMY_CHECKPOINT_CHANGED', error: 'Your saved lesson changed. Reopen it to continue.' });
    return receipt(saved.status === 'completed' ? last : saved.reader_page);
  }
  const { error: finishErr } = await supabase.from('academy_lesson_progress')
    .update({ status: 'completed', completed_at: nowIso, updated_at: nowIso, reader_page: last })
    .eq('user_id', user.id).eq('lesson_id', lessonId).eq('status', 'in_progress').eq('reader_page', last);
  if (finishErr) throw finishErr;
  const fresh = await loadCourse2State(supabase, user.id);
  if (!fresh.summary.completedLessonIds.includes(lessonId)) {
    return res.status(409).json({ success: false, code: 'ACADEMY_CHECKPOINT_CHANGED', error: 'Your saved lesson changed. Reopen it to continue.' });
  }
  return res.status(200).json({ ...snapshotBody(user.id, fresh), lessonId, readerPage: last, completed: true });
}

async function grade({ supabase, user, state, body, res, deps }) {
  const targetId = typeof body.targetId === 'string' ? body.targetId : '';
  if (!isCourse2AssessmentTarget(targetId)) return res.status(404).json({ success: false, error: 'Assessment not found' });
  if (!state.order.canTakeAssessment(targetId)) {
    return res.status(409).json({ success: false, code: 'ACADEMY_SEQUENCE_LOCKED', error: 'Finish the earlier lessons first.', nextHref: state.order.next.href });
  }
  const assessmentType = course2AssessmentType(targetId);
  const questions = getCourse2AssessmentQuestions(targetId);
  const answers = Array.isArray(body.answers) ? body.answers : [];
  if (answers.length === 0 || answers.length > 40) return res.status(400).json({ success: false, error: 'answers are required' });
  const offered = new Map(questions.map((q) => [q.id, q.versionId]));
  if (body.bankVersion !== COURSE2_QUESTION_BANK_VERSION ||
      answers.some((answer) => answer?.versionId && offered.get(answer.questionId) !== answer.versionId)) {
    return res.status(409).json({ success: false, code: 'ACADEMY_ASSESSMENT_VERSION_CHANGED', error: 'Reopen the updated questions before submitting.' });
  }
  const issued = verifyAssessmentAttempt(body.attempt, { secret: deps.attemptSecret ?? assessmentAttemptSecret(), userId: user.id,
    assessmentType, targetId, bankVersion: COURSE2_QUESTION_BANK_VERSION, questions, now: deps.now ? deps.now() : Date.now() });
  if (!issued.ok) {
    const refused = typeof body.attempt === 'string' && body.attempt ? issued
      : { status: 409, data: { success: false, code: 'ACADEMY_ATTEMPT_REQUIRED', error: 'Reopen this assessment to start a fresh attempt.' } };
    return res.status(refused.status).json(refused.data);
  }
  // The signed attempt id is the submission identity for the replay-safe receipt.
  const submissionKey = issued.claims.aid;
  const graded = gradeAssessment({ assessmentType, targetId, questions, submittedAnswers: answers });
  if (answers.length !== questions.length ||
      graded.results.some((result) => !result.options.some((option) => option.id === result.selectedOptionId))) {
    return res.status(422).json({ success: false, code: 'ACADEMY_ANSWER_REQUIRED', error: 'Answer each question before submitting.' });
  }

  const savedAnswers = graded.results.map((result) => ({
    questionId: result.questionId, selectedOptionId: result.selectedOptionId, isCorrect: result.isCorrect,
    bankVersion: COURSE2_QUESTION_BANK_VERSION, versionId: result.versionId, conceptTag: result.conceptTag,
    reviewLessonId: result.reviewLessonId,
  }));
  const receiptId = officialSubmissionReceiptId(user.id, assessmentType, targetId, COURSE2_QUESTION_BANK_VERSION, submissionKey);
  const payload = { ...(receiptId ? { id: receiptId } : {}), user_id: user.id, assessment_type: assessmentType, target_id: targetId,
    question_ids: questions.map((q) => q.id), submitted_answers: savedAnswers, correct_count: graded.correctCount,
    total_count: graded.totalCount, score_pct: graded.scorePct, passed: graded.passed, graded_at: new Date().toISOString() };
  let attempt;
  const inserted = await supabase.from('academy_assessment_attempts').insert(payload).select('id, graded_at').maybeSingle();
  if (!inserted.error) attempt = inserted.data;
  else {
    if (!receiptId || inserted.error.code !== '23505') throw inserted.error;
    const prior = await supabase.from('academy_assessment_attempts').select('id, graded_at, submitted_answers')
      .eq('id', receiptId).eq('user_id', user.id).eq('assessment_type', assessmentType).eq('target_id', targetId).maybeSingle();
    if (prior.error) throw prior.error;
    if (!matchesRecordedSelections(prior.data?.submitted_answers, savedAnswers)) {
      return res.status(409).json({ success: false, code: 'ACADEMY_SUBMISSION_CONFLICT', error: 'This submission already has a different recorded answer set.' });
    }
    attempt = prior.data;
  }
  if (!attempt?.id) throw new Error('Missing saved Course 2 attempt');

  await recordCourse2Misses(supabase, { userId: user.id, targetId, results: graded.results, gradedAt: attempt.graded_at });

  const reward = course2RewardForAssessment(targetId, graded);
  const rewardReceipt = reward ? await settleCourse2Reward(supabase, {
    uid: user.id, attemptId: attempt.id, reward, scorePct: graded.scorePct,
    awardFn: deps.safeAwardFn || safeAward,
    canAward: deps.serviceRoleConfigured !== undefined ? Boolean(deps.serviceRoleConfigured) : Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
  }) : null;

  const fresh = await loadCourse2State(supabase, user.id);
  return res.status(200).json({ ...snapshotBody(user.id, fresh), attemptId: attempt.id, graded,
    rewardsAwarded: rewardReceipt ? [rewardReceipt] : [] });
}

export default createCourse2Handler();
