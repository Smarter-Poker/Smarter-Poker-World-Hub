/**
 * GET /api/training/diagnostic
 * -----------------------------------------------------------------------------
 * 5-Minute Diagnostic Placement Test + Real `bb/100` Leak Index & Position/Street
 * Matrix computed strictly from `public.training_answers` (signed-in users) and
 * validated `SOLVER_EXACT` / `CHART_AUDITED` questions across 5 core pillars:
 *   1. Flop C-Bet & Range Advantage (`cash-002`)
 *   2. 3-Bet & 4-Bet Pots (`cash-007`, `cash-008`)
 *   3. Turn Barrel & River Bluff-Catch (`cash-003`, `cash-004`)
 *   4. MTT Squeeze & ICM Defense (`mtt-010`, `mtt-019`)
 *   5. Push/Fold & PKO Bounty Nash (`mtt-001`, `mtt-005`)
 */

import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { withTiming, withTrainingQueryTimeout } from '../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { DIAGNOSTIC_PILLARS, computeLeakIndexFromAnswers } from '../../../src/lib/training/wave8Logic.mjs';
import { coachCheck } from '../../../src/lib/training/coachCheck.server.mjs';
import { callerSupabase } from '../../../src/lib/server/callerSupabase';

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error('Supabase server credentials are not configured');
    _supabase = createClient(url, key);
  }
  return _supabase;
}

export default async function handler(req, res) {
  try {
    withTiming(res);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Authorization');
    if (req.method === 'POST') {
      if (!applyRateLimit(req, res, LIMITS.write)) return;
      if (!req.headers?.authorization) return res.status(401).json({ success: false });
      if (JSON.stringify(req.body || {}).length > 1024) return res.status(413).json({ success: false });
      const { user, error, status } = await getServerUserWithFallback(req, getSupabase());
      if (error || !user?.id) return res.status(status === 503 ? 503 : 401).json({ success: false });
      const check = coachCheck(req.body, user.id);
      return res.status(check.status).json(check.data);
    }
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET, POST');
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }
    if (!applyRateLimit(req, res, LIMITS.read)) return;

    const supabase = getSupabase();
    const hasAuthHeader = Boolean(req.headers?.authorization);
    const authResult = hasAuthHeader
      ? await getServerUserWithFallback(req, supabase).catch(() => ({ user: null, status: 503 }))
      : { user: null, status: 401 };
    if (hasAuthHeader && authResult?.status === 503) {
      return res.status(503).json({ success: false, error: 'Authentication service temporarily unavailable' });
    }
    const user = authResult?.user || null;

    let leakProfile = null;
    let recentAnswers = [];
    if (user?.id) {
      const { data: answers, error } = await withTrainingQueryTimeout(
        callerSupabase(req)
          .from('training_answers')
          .select('game_id, question_id, answer_id, is_correct, ev_loss, ev_loss_measured, solver_verified, classification, hero_position, street, answered_at')
          .eq('user_id', user.id)
          .order('answered_at', { ascending: false })
          .limit(500),
        6_500,
        'TRAINING_DIAGNOSTIC_TIMEOUT',
      );
      if (error) {
        reportApiError(error, req);
        return res.status(503).json({ success: false, error: 'Diagnostic telemetry temporarily unavailable' });
      }
      const rows = answers || [];
      leakProfile = computeLeakIndexFromAnswers(rows);
      recentAnswers = rows.slice(0, 100).map((r) => ({
        gameId: r.game_id || null,
        street: r.street || null,
        heroPosition: r.hero_position || null,
        chosenAction: r.answer_id || null,
        correct: Boolean(r.is_correct),
        evLossBb: r.ev_loss_measured === true && r.solver_verified === true && Number.isFinite(Number(r.ev_loss))
          ? Number(r.ev_loss)
          : null,
        classification: r.classification || null,
        answeredAt: r.answered_at || null,
      }));
    }

    if (!user?.id) {
      if (typeof res.removeHeader === 'function') res.removeHeader('Vary');
      res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=60');
    }
    return res.status(200).json({
      success: true,
      authenticated: Boolean(user?.id),
      pillars: DIAGNOSTIC_PILLARS,
      leakProfile,
      recentAnswers,
    });
  } catch (err) {
    if (err?.code === 'TRAINING_DIAGNOSTIC_TIMEOUT') {
      return res.status(503).json({
        success: false,
        code: 'TRAINING_DIAGNOSTIC_TIMEOUT',
        error: 'Diagnostic telemetry lookup timed out. Please retry shortly.',
      });
    }
    reportApiError(err, req);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
