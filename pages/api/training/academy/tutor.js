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

import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { withTiming } from '../../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';
import { buildBeginnerAnswer } from '../../../../src/lib/academy/academyEngine.server';

export default async function handler(req, res) {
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

    const answer = buildBeginnerAnswer({
      question: question.slice(0, 400),
      lessonId: typeof lessonId === 'string' ? lessonId : null,
      phaseNumber,
      currentPhase,
      pageIndex: Number.isInteger(pageIndex) ? pageIndex : null,
    });

    return res.status(200).json({
      success: true,
      tutor: 'Jarvis Beginner Coach',
      ...answer,
    });
  } catch (error) {
    try {
      reportApiError(error, req);
    } catch (_) {}
    console.warn('[AcademyTutor] Error:', error?.message || error);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
