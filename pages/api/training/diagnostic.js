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
import { withTiming } from '../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { DIAGNOSTIC_PILLARS, computeLeakIndexFromAnswers } from '../../../src/lib/training/wave8Logic.mjs';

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
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }
    if (!applyRateLimit(req, res, LIMITS.read)) return;

    const supabase = getSupabase();
    const user = await getServerUserWithFallback(req, supabase).catch(() => null);

    let leakProfile = null;
    if (user?.id) {
      const { data: answers, error } = await supabase
        .from('training_answers')
        .select('game_id, is_correct, ev_loss, hero_position, street, answered_at')
        .eq('user_id', user.id)
        .order('answered_at', { ascending: false })
        .limit(500);
      if (!error) {
        leakProfile = computeLeakIndexFromAnswers(answers || []);
      }
    }

    return res.status(200).json({
      success: true,
      authenticated: Boolean(user?.id),
      pillars: DIAGNOSTIC_PILLARS,
      leakProfile,
    });
  } catch (err) {
    reportApiError(err, req);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
