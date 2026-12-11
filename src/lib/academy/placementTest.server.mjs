/**
 * POKER ACADEMY PLACEMENT TEST: DELIVERY, GRADING AND LESSON CREDIT (server)
 * ===========================================================================
 * GET  /api/training/academy/placement-test  -> the ten questions, key
 *      stripped, with a signed attempt (assessmentAttempt.server.mjs), only
 *      for a learner who may still take it (placementTestStatus).
 * POST /api/training/academy/placement-test  -> grades the attempt against
 *      src/content/academy/placementTest.server.mjs, stores it in
 *      academy_assessment_attempts (assessment_type 'placement', target
 *      'placement-test', receipt id derived from the attempt id so a lost
 *      response replays), credits the proved Chapter 1 lessons through the
 *      same writer a course test-out uses, and returns the result with the
 *      explanations and the learner's next step.
 *
 * The credit and reward rules are stated in the content module's header.
 * In short: lessons only, no Diamonds, no quiz, chapter or graduation credit,
 * once per account and only before the learner has finished a lesson.
 * ===========================================================================
 */

import {
  PLACEMENT_TEST_ASSESSMENT_TYPE,
  PLACEMENT_TEST_BANK_VERSION,
  PLACEMENT_TEST_ID,
  PLACEMENT_TEST_QUESTIONS,
  placementCredit,
} from '../../content/academy/placementTest.server.mjs';
import { gradeAssessment, matchesRecordedSelections, officialSubmissionReceiptId, sanitizeQuestionForClient } from './academyEngine.server.js';
import { issueAssessmentAttempt, verifyAssessmentAttempt } from './assessmentAttempt.server.mjs';
import { creditTestedOutLessons, isCurriculumAttempt, loadReaderEnrollment, loadReaderOrder } from './readerCheckpoint.server.mjs';
import { isCourse2LessonId } from '../../content/academy/course2/course2Curriculum.mjs';

const ENCOURAGEMENT = Object.freeze({
  strong: 'You Already Know The Basics. The Lessons You Proved Are Credited, So You Start At The Quiz For Them.',
  steady: 'A Solid Start. Lesson 1 Is Quick For You, And Each Course Has A Test-Out When You Feel Ready.',
  weak: 'Everyone Starts Somewhere. Lesson 1 Teaches All Of This From The Very First Card, One Small Step At A Time.',
});

/**
 * Whether this learner may take the placement test now:
 *   { eligible: true } or { eligible: false, reason, attemptId? }.
 * A learner has started once any Course 1 lesson is completed or any
 * curriculum quiz has been attempted. One placement per account.
 */
export async function placementTestStatus(db, uid) {
  const [lessons, attempts] = await Promise.all([
    db.from('academy_lesson_progress').select('lesson_id, status').eq('user_id', uid).eq('status', 'completed').limit(200),
    db.from('academy_assessment_attempts').select('id, assessment_type, target_id, score_pct, correct_count, total_count, graded_at')
      .eq('user_id', uid).neq('assessment_type', 'warmup').limit(500),
  ]);
  if (lessons.error) throw lessons.error;
  if (attempts.error) throw attempts.error;
  const taken = (attempts.data || []).find((row) => row.assessment_type === PLACEMENT_TEST_ASSESSMENT_TYPE && row.target_id === PLACEMENT_TEST_ID);
  if (taken) return { eligible: false, reason: 'taken', attempt: taken };
  if ((lessons.data || []).some((row) => !isCourse2LessonId(row.lesson_id))) return { eligible: false, reason: 'started' };
  if ((attempts.data || []).some((row) => isCurriculumAttempt(row))) return { eligible: false, reason: 'started' };
  return { eligible: true };
}

/** The same status from rows the progress snapshot has already read. */
export function placementTestStatusFromRows({ completedLessonIds = [], attempts = [] } = {}) {
  const taken = (attempts || []).find((row) => row?.assessment_type === PLACEMENT_TEST_ASSESSMENT_TYPE && row?.target_id === PLACEMENT_TEST_ID);
  if (taken) {
    return { eligible: false, taken: true, scorePct: taken.score_pct, correctCount: taken.correct_count, totalCount: taken.total_count };
  }
  const started = [...(completedLessonIds || [])].some((id) => !isCourse2LessonId(id)) ||
    (attempts || []).some((row) => row && isCurriculumAttempt(row));
  return { eligible: !started, taken: false };
}

function refused(reason) {
  return reason === 'taken'
    ? { status: 409, data: { success: false, code: 'ACADEMY_PLACEMENT_TAKEN', error: 'You Already Took The Placement Test.' } }
    : { status: 409, data: { success: false, code: 'ACADEMY_PLACEMENT_STARTED', error: 'The Placement Test Is For Learners Who Have Not Started Yet. Keep Going From Your Next Lesson.' } };
}

export function createPlacementTestHandler(deps = {}) {
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Authorization');
    if (req.method !== 'GET' && req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }
    if (deps.rateLimit && !deps.rateLimit(req, res)) return undefined;
    const token = String(req.headers?.authorization || '').replace(/^Bearer\s+/i, '');
    if (!token) return res.status(401).json({ success: false, error: 'Authentication required' });

    let supabase;
    let user;
    try {
      supabase = typeof deps.supabase === 'function' ? deps.supabase() : deps.supabase;
      const resolved = await deps.getUser(req, supabase);
      user = resolved?.user;
      if (resolved?.error || !user?.id) return res.status(401).json({ success: false, error: 'Invalid token' });
    } catch {
      return res.status(401).json({ success: false, error: 'Invalid token' });
    }

    const secret = deps.attemptSecret ?? '';
    const now = deps.now ? deps.now() : Date.now();
    const attemptArgs = {
      secret, userId: user.id, assessmentType: PLACEMENT_TEST_ASSESSMENT_TYPE, targetId: PLACEMENT_TEST_ID,
      bankVersion: PLACEMENT_TEST_BANK_VERSION, questions: PLACEMENT_TEST_QUESTIONS, now,
    };
    try {
      if (req.method === 'GET') {
        const status = await placementTestStatus(supabase, user.id);
        if (!status.eligible) return res.status(refused(status.reason).status).json(refused(status.reason).data);
        const rawAttempt = Array.isArray(req.query?.attempt) ? req.query.attempt[0] : req.query?.attempt;
        const attempt = issueAssessmentAttempt({ ...attemptArgs, resumeToken: typeof rawAttempt === 'string' ? rawAttempt : null });
        if (!attempt) return res.status(503).json({ success: false, error: 'The Placement Test Is Unavailable Right Now.' });
        return res.status(200).json({
          success: true,
          title: 'Poker Academy Placement Test',
          totalQuestions: PLACEMENT_TEST_QUESTIONS.length,
          bankVersion: PLACEMENT_TEST_BANK_VERSION,
          attempt,
          questions: PLACEMENT_TEST_QUESTIONS.map((q) => sanitizeQuestionForClient(q, user.id)),
        });
      }

      const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
      if (body.expectedUserId && body.expectedUserId !== user.id) {
        return res.status(409).json({ success: false, code: 'ACADEMY_READER_ACCOUNT_CHANGED', error: 'Reopen The Placement Test Under The Current Account.' });
      }
      const check = verifyAssessmentAttempt(body.attempt, attemptArgs);
      if (!check.ok) return res.status(check.status).json(check.data);
      const answers = Array.isArray(body.answers) ? body.answers.slice(0, 40) : [];
      const graded = gradeAssessment({ assessmentType: PLACEMENT_TEST_ASSESSMENT_TYPE, targetId: PLACEMENT_TEST_ID,
        questions: PLACEMENT_TEST_QUESTIONS, submittedAnswers: answers });
      if (answers.length !== PLACEMENT_TEST_QUESTIONS.length ||
          graded.results.some((r) => !r.options.some((o) => o.id === r.selectedOptionId))) {
        return res.status(422).json({ success: false, code: 'ACADEMY_ANSWER_REQUIRED', error: 'Answer Each Question Before Submitting.' });
      }
      const receiptId = officialSubmissionReceiptId(user.id, PLACEMENT_TEST_ASSESSMENT_TYPE, PLACEMENT_TEST_ID,
        PLACEMENT_TEST_BANK_VERSION, check.claims.aid);
      const savedAnswers = graded.results.map((r) => ({
        questionId: r.questionId, versionId: r.versionId, selectedOptionId: r.selectedOptionId, isCorrect: r.isCorrect,
        bankVersion: PLACEMENT_TEST_BANK_VERSION,
      }));

      const status = await placementTestStatus(supabase, user.id);
      const replay = !status.eligible && status.reason === 'taken' && status.attempt?.id === receiptId;
      if (!status.eligible && !replay) return res.status(refused(status.reason).status).json(refused(status.reason).data);

      const gradedAt = new Date(now).toISOString();
      if (!replay) {
        await loadReaderEnrollment(supabase, user.id, 'user_id');
        const inserted = await supabase.from('academy_assessment_attempts').insert({
          id: receiptId, user_id: user.id, assessment_type: PLACEMENT_TEST_ASSESSMENT_TYPE, target_id: PLACEMENT_TEST_ID,
          question_ids: PLACEMENT_TEST_QUESTIONS.map((q) => q.id), submitted_answers: savedAnswers,
          correct_count: graded.correctCount, total_count: graded.totalCount, score_pct: graded.scorePct,
          passed: true, graded_at: gradedAt,
        }).select('id').maybeSingle();
        if (inserted.error && inserted.error.code !== '23505') throw inserted.error;
      }
      {
        // The stored receipt is the authority: a retried request must carry
        // the same answers the first one recorded.
        const { data: stored, error: storedErr } = await supabase.from('academy_assessment_attempts')
          .select('id, submitted_answers, graded_at').eq('id', receiptId).eq('user_id', user.id).maybeSingle();
        if (storedErr) throw storedErr;
        if (!stored) throw new Error('Missing placement receipt');
        if (!matchesRecordedSelections(stored.submitted_answers, savedAnswers)) {
          return res.status(409).json({ success: false, code: 'ACADEMY_SUBMISSION_CONFLICT', error: 'This Placement Test Already Has A Different Recorded Answer Set.' });
        }
      }

      const credit = placementCredit(graded.results);
      for (const courseId of credit.creditedCourseIds) {
        // The same writer a passed course test-out uses: missing lesson rows
        // are written completed, an in-progress row is finished, completed
        // rows keep their history. Repeating it on a replay is harmless.
        await creditTestedOutLessons(supabase, user.id, courseId, gradedAt);
      }
      const { error: enrollErr } = await supabase.from('academy_enrollments')
        .update({ placement_completed: true, placement_score_pct: graded.scorePct, updated_at: gradedAt })
        .eq('user_id', user.id);
      if (enrollErr) throw enrollErr;

      const { order } = await loadReaderOrder(supabase, user.id);
      return res.status(200).json({
        success: true,
        tier: credit.tier,
        message: ENCOURAGEMENT[credit.tier],
        correctCount: credit.correctCount,
        totalCount: credit.totalCount,
        scorePct: graded.scorePct,
        creditedCourseIds: credit.creditedCourseIds,
        creditedLessonCount: credit.creditedLessonIds.length,
        diamondsAwarded: 0,
        next: { title: order.next.title, href: order.next.href, kind: order.next.kind },
        results: graded.results.map((r) => ({
          questionId: r.questionId, prompt: r.prompt, selectedOptionId: r.selectedOptionId,
          correctOptionId: r.correctOptionId, isCorrect: r.isCorrect, explanation: r.explanation, options: r.options,
        })),
      });
    } catch (error) {
      try { deps.reportError?.(error, req); } catch {}
      return res.status(500).json({ success: false, error: 'Internal server error' });
    }
  };
}
