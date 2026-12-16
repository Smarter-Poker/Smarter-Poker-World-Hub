/**
 * GET /api/training/academy/assessment
 * ═══════════════════════════════════════════════════════════════════════════
 * Delivers blind assessment questions for:
 *   - type=placement&targetId=placement
 *   - type=course_quiz&targetId=course-1-1..course-5-4
 *   - type=course_testout&targetId=course-1-1..course-5-4 (same course quiz
 *     questions, 90% bar; once per course, for the course being read)
 *   - type=phase_exam&targetId=phase-1..phase-5
 *   - type=capstone&targetId=capstone
 *   - type=warmup&targetId=mistake-vault (Adaptive Spaced-Repetition Warm-Up)
 *
 * BLIND GRADING CONTRACT:
 *   Every returned question passes through sanitizeQuestionForClient() which
 *   strips `correctOptionId` and `explanation` so the browser can never inspect
 *   or forge grading answers.
 *
 * ATTEMPTS: every delivery carries a signed attempt (src/lib/academy/
 *   assessmentAttempt.server.mjs) naming this learner, the assessment, the
 *   bank version and the exact question revisions. Pass it back as
 *   ?attempt=<token> (language switch, reload) to continue the same attempt.
 *
 * LANGUAGE: lang=es returns the Spanish prompt and option labels (by option
 *   id) from src/content/academy/es/questions.phaseN.es.mjs, laid over the
 *   sanitized English question. Nothing is added: no caption, explanation or
 *   answer key. Grading stays by question id, versionId and option id.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { prioritizeByRecentStudy, recentStudyScopes } from '../../../../src/lib/academy/recentStudyFocus.mjs';
import { getServerUserWithFallback } from '../../../../src/lib/serverAuth';
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { callerSupabase } from '../../../../src/lib/server/callerSupabase';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { withTiming, withTrainingQueryTimeout } from '../../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';
import {
  ACADEMY_PROVENANCE,
  CAPSTONE_EXAM,
  getCourseById,
  getPhaseById,
} from '../../../../src/content/academy/curriculum';
import {
  ACADEMY_QUESTION_BANK_VERSION,
  getAssessmentQuestions,
  getQuestionsByIds,
} from '../../../../src/content/academy/questionBank.server';
import {
  passThresholdFor,
  sanitizeQuestionForClient,
} from '../../../../src/lib/academy/academyEngine.server';

import { loadReaderOrder, outOfOrder, testOutEligibility } from '../../../../src/lib/academy/readerCheckpoint.server.mjs';
import { assessmentAttemptSecret, issueAssessmentAttempt, resumableWarmupQuestionIds } from '../../../../src/lib/academy/assessmentAttempt.server.mjs';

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

const ALLOWED_TYPES = new Set([
  'placement',
  'course_quiz',
  'course_testout',
  'phase_exam',
  'capstone',
  'warmup',
]);

export function createAcademyAssessmentHandler(deps = {}) {
  return async function handler(req, res) {
  try {
    withTiming(res);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Authorization');

    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }

    if (!(deps.rateLimitFn || applyRateLimit)(req, res, LIMITS.read)) return;

    const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
    if (!token) {
      return res.status(401).json({ success: false, error: 'Authentication required' });
    }

    const { user, error: authError } = await (deps.getUser || getServerUserWithFallback)(req, deps.supabase || getSupabase());
    if (authError || !user?.id) {
      return res.status(401).json({ success: false, error: 'Invalid token' });
    }
    // [2026-12-11, security wave 2] Every table read below is the learner's
    // own (academy_enrollments, academy_review_queue, academy_lesson_progress,
    // academy_assessment_attempts, academy_milestones). Each has a SELECT
    // policy user_id = auth.uid() for authenticated (pg_policies, 2026-12-11),
    // so they are read with the learner's token and the row policies are a
    // second wall behind the route's own user filters. The service role only
    // verifies the token above.
    const supabase = deps.supabase || callerSupabase(req);

    const rawLang = Array.isArray(req.query.lang) ? req.query.lang[0] : req.query.lang;
    const lang = typeof rawLang === 'string' && rawLang.trim().toLowerCase() === 'es' ? 'es' : 'en';
    const languageKit = lang === 'es' ? await loadCourseLanguageKit(deps).catch(() => null) : null;
    const learnerTitle = (fallback) => languageKit ? languageKit.academyAssessmentTitle(lang, type, targetId, fallback) : fallback;
    const learnerQuestions = async (questions) => {
      const sanitized = questions.map(question => sanitizeQuestionForClient(question, user.id)).filter(Boolean);
      if (!languageKit) return sanitized;
      try {
        return languageKit.localizeSanitizedQuestions(sanitized, lang, await languageKit.loadSpanishQuestions());
      } catch {
        return sanitized; // Spanish text unavailable: the learner reads English.
      }
    };
    const type = String(req.query.type || '').trim();
    const rawTargetId = String(req.query.targetId || '').trim();
    const targetId = type === 'capstone' ? CAPSTONE_EXAM.id : rawTargetId;
    const rawAttempt = Array.isArray(req.query.attempt) ? req.query.attempt[0] : req.query.attempt;
    // One attempt per delivery; a genuine attempt for the same questions resumes.
    const attemptFor = (attemptTarget, questions) => issueAssessmentAttempt({
      secret: deps.attemptSecret ?? assessmentAttemptSecret(), userId: user.id, assessmentType: type,
      targetId: attemptTarget, bankVersion: ACADEMY_QUESTION_BANK_VERSION, questions,
      resumeToken: typeof rawAttempt === 'string' ? rawAttempt : null, now: deps.now ? deps.now() : Date.now(),
    });

    if (!ALLOWED_TYPES.has(type)) {
      return res.status(400).json({ success: false, error: 'Invalid assessment type' });
    }
    if ((type === 'course_quiz' || type === 'course_testout' || type === 'phase_exam') && !targetId) {
      return res.status(400).json({ success: false, error: 'targetId is required for this assessment type' });
    }

    let previousHref = null, nextHref = null, passedBefore = false, recoverPass = false;
    if (type === 'course_testout') {
      const { order } = await loadReaderOrder(supabase, user.id);
      const { data: enrolled, error: enrolledErr } = await supabase.from('academy_enrollments')
        .select('highest_unlocked_phase').eq('user_id', user.id).maybeSingle();
      if (enrolledErr) throw enrolledErr;
      const blocked = await testOutEligibility(supabase, user.id, {
        order, courseId: targetId, highestUnlockedPhase: enrolled?.highest_unlocked_phase || 1 });
      if (blocked) return res.status(blocked.status).json(blocked.data);
      // Leaving the test-out returns to the lesson the learner was reading.
      previousHref = order.next.href;
    } else if (!['placement', 'warmup'].includes(type)) {
      const { order, scores } = await loadReaderOrder(supabase, user.id);
      if (!order.canTakeAssessment(targetId)) {
        const blocked = outOfOrder(order.next);
        return res.status(blocked.status).json(blocked.data);
      }
      const previous = order.previousUnit(targetId);
      if (previous) previousHref = previous.href + (previous.kind === 'lesson' ? '&step=last' : '?step=last');
      passedBefore = order.next.id !== targetId;
      recoverPass = scores[targetId]?.pendingFinalization === true;
      if (passedBefore) nextHref = order.nextAfter(targetId).href;
    }
    // Check enrollment for unlock gates (placement and warmup are always eligible)
    const { data: enrollment, error: enrollErr } = await withTrainingQueryTimeout(
      supabase
        .from('academy_enrollments')
        .select('highest_unlocked_phase')
        .eq('user_id', user.id)
        .maybeSingle(),
      6_500,
      'ACADEMY_ASSESSMENT_TIMEOUT'
    );
    if (enrollErr) throw enrollErr;

    const highestUnlockedPhase = enrollment?.highest_unlocked_phase || 1;

    if (type === 'warmup') {
      const { data: dueRows, error: dueErr } = await withTrainingQueryTimeout(
        supabase
          .from('academy_review_queue')
          .select('question_id, review_lesson_id')
          .eq('user_id', user.id)
          .is('mastered_at', null)
          .lte('next_review_at', new Date().toISOString())
          .order('next_review_at', { ascending: true })
          .limit(25),
        6_500,
        'ACADEMY_ASSESSMENT_TIMEOUT'
      );

      if (dueErr) throw dueErr;
      // The five delivered questions favour the course, then the phase, the
      // learner studied most recently. A failed read keeps the oldest-due order.
      const { data: latestRows, error: latestErr } = await supabase
        .from('academy_lesson_progress')
        .select('user_id, lesson_id, course_id, phase_id, updated_at')
        .eq('user_id', user.id)
        .order('updated_at', { ascending: false })
        .limit(1);
      const scope = latestErr ? null : recentStudyScopes(latestRows || []).get(user.id) || null;
      // A warm-up in progress (language switch, reload) keeps its own cards.
      const resumedIds = typeof rawAttempt === 'string' ? resumableWarmupQuestionIds(rawAttempt, {
        secret: deps.attemptSecret ?? assessmentAttemptSecret(), userId: user.id, now: deps.now ? deps.now() : Date.now() }) : null;
      const ids = resumedIds || prioritizeByRecentStudy(dueRows || [], scope).slice(0, 5).map((r) => r.question_id);
      const rawQuestions = getQuestionsByIds(ids, { includeCourse2: true });
      const deliveredWarmup = rawQuestions;
      return res.status(200).json({
        success: true,
        authority: ACADEMY_PROVENANCE.authority,
        assessmentType: 'warmup', previousHref, nextHref, passedBefore,
        targetId: 'mistake-vault',
        title: learnerTitle('2-Minute Mistake Vault Warm-Up'),
        passThreshold: passThresholdFor('warmup'),
        totalQuestions: deliveredWarmup.length,
        shuffled: false,
        bankVersion: ACADEMY_QUESTION_BANK_VERSION,
        attempt: attemptFor('mistake-vault', deliveredWarmup),
        lang,
        questions: await learnerQuestions(deliveredWarmup),
      });
    }

    let title = 'Academy Assessment';
    if (type === 'placement') {
      title = '60-Second Diagnostic Placement Check';
    } else if (type === 'course_quiz' || type === 'course_testout') {
      const course = getCourseById(targetId);
      if (!course) return res.status(404).json({ success: false, error: 'Course not found' });
      const phase = getPhaseById(course.phaseId);
      if (phase && phase.number > highestUnlockedPhase) {
        return res.status(403).json({
          success: false,
          code: 'ACADEMY_PHASE_LOCKED',
          error: `Unlock Phase ${phase.number} first to take this quiz.`,
        });
      }
      title = type === 'course_testout' ? `Course ${course.number} Test-Out: ${course.title}`
        : `Course ${course.number} Quiz: ${course.title}`;
    } else if (type === 'phase_exam') {
      const phase = getPhaseById(targetId);
      if (!phase) return res.status(404).json({ success: false, error: 'Phase not found' });
      if (phase.number > highestUnlockedPhase) {
        return res.status(403).json({
          success: false,
          code: 'ACADEMY_PHASE_LOCKED',
          error: `Pass Chapter ${phase.number - 1} Quiz first to unlock Phase ${phase.number} Exam.`,
        });
      }
      title = phase.examTitle;
    } else if (type === 'capstone') {
      if (highestUnlockedPhase < 5) {
        return res.status(403).json({
          success: false,
          code: 'ACADEMY_PHASE_LOCKED',
          error: 'Unlock Phase 5 first to attempt the Day 30 Graduation Capstone.',
        });
      }
      title = CAPSTONE_EXAM.title;
    }

    const rawQuestions = getAssessmentQuestions(type, targetId || type);
    if (!rawQuestions || rawQuestions.length === 0) {
      return res.status(404).json({ success: false, error: 'Assessment questions not found' });
    }

    return res.status(200).json({
      success: true,
      authority: ACADEMY_PROVENANCE.authority,
      assessmentType: type, previousHref, nextHref, passedBefore, recoverPass,
      targetId: targetId || type,
      title: learnerTitle(title),
      passThreshold: passThresholdFor(type),
      totalQuestions: rawQuestions.length,
      shuffled: false,
      bankVersion: ACADEMY_QUESTION_BANK_VERSION,
      attempt: attemptFor(targetId || type, rawQuestions),
      lang,
      questions: await learnerQuestions(rawQuestions),
    });
  } catch (error) {
    if (error?.code === 'ACADEMY_ASSESSMENT_TIMEOUT') {
      return res.status(503).json({
        success: false,
        code: 'ACADEMY_ASSESSMENT_TIMEOUT',
        error: 'Academy assessment lookup timed out. Please retry shortly.',
      });
    }
    try {
      reportApiError(error, req);
    } catch (_) {}
    console.warn('[AcademyAssessment] Error:', error?.message || error);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
  };
}

export default createAcademyAssessmentHandler();
