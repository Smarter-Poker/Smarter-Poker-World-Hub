/**
 * GET /api/training/weekly-stats
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 * Aggregated training dashboard payload for the redesigned /hub/training page.
 *
 * Returns:
 *   {
 *     success: true,
 *     stats: {
 *       hands_this_week, correct_this_week, total_this_week,
 *       accuracy_this_week_pct, ev_saved_this_week_bb,
 *       hands_last_week, accuracy_last_week_pct, ev_saved_last_week_bb,
 *       current_streak_days, personal_best_streak_days,
 *       rolling_accuracy_pct, rolling_correct, rolling_total,
 *       current_grade, next_grade, delta_correct_to_next,
 *       computed_at
 *     }
 *   }
 *
 * Auth: JWT required (mirrors get-sessions.js / aggregate-report.js).
 * Cache: private, 30s fresh + 60s SWR (stats update at end of every drill).
 *
 * Source RPC: public.rpc_training_weekly_stats(uuid) — see
 * supabase/migrations/20260907010300_training_advisor_and_weekly_stats_authority.sql
 */

import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { withTiming, withTrainingQueryTimeout } from '../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';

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

export default async function handler(req, res) {
  try {
    withTiming(res);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Authorization');

    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }
    if (!applyRateLimit(req, res, LIMITS.read)) return;

    const supabase = getSupabase();
    const { user, error: authErr, status: authStatus } = await getServerUserWithFallback(req, supabase);
    if (authStatus === 503) {
      return res.status(503).json({ success: false, error: 'Authentication service is temporarily unavailable' });
    }
    if (!user) {
      if (authErr === 'No token') {
        return res.status(401).json({ success: false, error: 'Auth required' });
      }
      return res.status(401).json({ success: false, error: 'Invalid token' });
    }

    const { data, error } = await withTrainingQueryTimeout(
      supabase.rpc('rpc_training_weekly_stats', {
        p_user_id: user.id,
      }),
      'TRAINING_WEEKLY_STATS_TIMEOUT',
    );

    if (error) {
      reportApiError(error, req);
      return res.status(503).json({ success: false, error: 'Weekly stats are temporarily unavailable' });
    }

    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(200).json({ success: true, stats: data });
  } catch (err) {
    reportApiError(err, req);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
