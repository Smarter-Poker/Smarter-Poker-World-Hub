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
import { buildBeginnerAnswer } from '../../../../src/lib/academy/academyEngine.server';

export default async function handler(req, res) {
  withTiming(res);
  res.setHeader('Cache-Control', 'private, no-store');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  if (!applyRateLimit(req, res, LIMITS.read)) return;

  const { question, lessonId, phaseNumber, currentPhase } = req.body || {};
  if (!question || typeof question !== 'string' || question.trim().length < 2) {
    return res.status(400).json({ success: false, error: 'A question string is required' });
  }

  const answer = buildBeginnerAnswer({
    question: question.slice(0, 400),
    lessonId: typeof lessonId === 'string' ? lessonId : null,
    phaseNumber,
    currentPhase,
  });

  return res.status(200).json({
    success: true,
    tutor: 'Jarvis Beginner Coach',
    ...answer,
  });
}
