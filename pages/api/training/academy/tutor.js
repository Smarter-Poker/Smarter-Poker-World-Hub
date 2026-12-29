/**
 * POST /api/training/academy/tutor
 * ═══════════════════════════════════════════════════════════════════════════
 * Phase-Locked "Explain Like I'm Brand New" Jarvis Beginner Tutor.
 *
 * Delegates pure tutoring logic to academyEngine.server.js (word-boundary
 * lingo matching, live pokerMath.js formulas, lesson-aware context).
 * Never reveals unsubmitted exam answer keys.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { sendServiceKeyMissing } from '../../../../src/lib/server/serviceRoleKey';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { withTiming } from '../../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';
import { answerTutorQuestion } from '../../../../src/lib/academy/pageCoach.server.mjs';
import { answerKindFor } from '../../../../src/lib/academy/academyEngine.server';
import { getServiceSupabase } from '../../../../src/lib/apiSupabase';
import { waitUntil } from '@vercel/functions';
import { pageQuestionRow, queuePageQuestionLog } from '../../../../src/lib/academy/pageQuestionLog.server.mjs';
import { isSyntheticAnalyticsRequest } from '../../../../src/lib/academy/isSyntheticAnalyticsRequest.mjs';

export default async function handler(req, res, deps = {}) {
  try {
    withTiming(res);
    res.setHeader('Cache-Control', 'private, no-store');

    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }

    if (!applyRateLimit(req, res, LIMITS.read)) return;

    const body =
      req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const { question, lessonId, phaseNumber, currentPhase, pageIndex } = body;
    if (!question || typeof question !== 'string' || question.trim().length < 2) {
      return res.status(400).json({ success: false, error: 'A question string is required' });
    }

    const answer = await answerTutorQuestion({
      lang: body.lang === 'es' ? 'es' : 'en',
      practiceChoice: Number.isInteger(body.practiceChoice) ? body.practiceChoice : null,
      question: question.slice(0, 400),
      lessonId: typeof lessonId === 'string' ? lessonId : null,
      phaseNumber,
      currentPhase,
      pageIndex: Number.isInteger(pageIndex) ? pageIndex : null,
    });

    // Ask About This Page questions (they carry a reader page) feed the admin
    // Top Questions By Page report. No user id, email or IP is stored, and the
    // question text is scrubbed of emails, phone numbers and links first.
    const row = pageQuestionRow({ question, lessonId, pageIndex, answerKind: answerKindFor(answer) });
    const syntheticEnv =
      deps.env !== undefined ? deps.env : deps.supabase === undefined ? process.env : {};
    const checkSynthetic =
      typeof deps.isSyntheticAnalyticsRequest === 'function'
        ? deps.isSyntheticAnalyticsRequest
        : isSyntheticAnalyticsRequest;
    const isSynthetic = Boolean(checkSynthetic(req, syntheticEnv));
    // Fire and forget: the reply never waits on the log, and a failure is
    // caught and ignored inside queuePageQuestionLog.
    if (row && !isSynthetic) {
      queuePageQuestionLog(
        deps.supabase !== undefined ? deps.supabase : getServiceSupabase,
        row,
        { defer: deps.defer || waitUntil },
      );
    }

    return res.status(200).json({
      success: true,
      tutor: 'Jarvis Beginner Coach',
      ...answer,
    });
  } catch (error) {
    if (sendServiceKeyMissing(res, error)) return;
    try {
      reportApiError(error, req);
    } catch (_) {}
    console.warn('[AcademyTutor] Error:', error?.message || error);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
