import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
/**
 * API: Get User Training Progress
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 * Fetches user progress for all games or a specific game
 * 
 * GET /api/training/get-progress?userId=xxx&gameId=xxx (optional)
 */

import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { sanitizeParam, withTiming, withTrainingQueryTimeout } from '../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { callerSupabase } from '../../../src/lib/server/callerSupabase';

// ●● Lazy Supabase getter (SSG-safe) ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
let _supabase = null;
const AUTHORITY_PROGRESS_SELECT = [
    'id',
    'user_id',
    'game_id',
    'level:authority_level',
    'hands_played:authority_hands_played',
    'correct_answers:authority_correct_answers',
    'total_answers:authority_total_answers',
    'current_streak:authority_current_streak',
    'best_streak:authority_best_streak',
    'last_played_at:authority_last_played_at',
].join(',');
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
      if (!applyRateLimit(req, res, LIMITS.read)) return;

      // BUG #246 FIX: Require JWT auth
      const _token = req.headers.authorization?.replace('Bearer ', '');
      if (!_token) return res.status(401).json({ success: false, error: 'Auth required' });
      const { user: authUser, error: authErr } = await getServerUserWithFallback(req, getSupabase());
    const authData = { user: authUser };
      const _authUser = authData?.user;
      if (authErr || !_authUser) return res.status(401).json({ success: false, error: 'Invalid token' });

      if (req.method !== 'GET') {
          res.setHeader('Allow', 'GET');
          return res.status(405).json({ success: false, error: 'Method not allowed' });
      }

      // Progress is account-scoped authority data. A browser can switch
      // accounts without changing this URL, so never reuse one identity's
      // projection for another identity from an HTTP cache.
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.setHeader('Vary', 'Authorization');

      try {
          const gameId = sanitizeParam(req.query.gameId, 100);
          // BUG FIX: was reading userId from query and validating it — unnecessary IDOR surface;
          // always use JWT identity directly
          const userId = _authUser.id;

          // If gameId is provided, fetch progress for that game only
          if (gameId) {
              const { data, error } = await withTrainingQueryTimeout(
                  callerSupabase(req)
                      .from('training_progress')
                      .select(AUTHORITY_PROGRESS_SELECT)
                      .eq('user_id', userId)
                      .eq('game_id', gameId)
                      .maybeSingle(),
                  6_500,
                  'TRAINING_PROGRESS_TIMEOUT',
              );

              if (error && error.code !== 'PGRST116') { // PGRST116 = no rows found
                  console.warn('Error fetching game progress:', error);
                  return res.status(500).json({ success: false, error: 'Failed to fetch progress' });
              }

              return res.status(200).json({
                  success: true,
                  progress: data || null
              });
          }

          // Fetch all progress for user
          const { data, error } = await withTrainingQueryTimeout(
              callerSupabase(req)
                  .from('training_progress')
                  .select(AUTHORITY_PROGRESS_SELECT)
                  .eq('user_id', userId)
                  .order('authority_last_played_at', { ascending: false })
                  .limit(200),
              6_500,
              'TRAINING_PROGRESS_TIMEOUT',
          );

          if (error) {
              console.warn('Error fetching all progress:', error);
              return res.status(500).json({ success: false, error: 'Failed to fetch progress' });
          }

          // Calculate overall stats
          // Fail-safe column fallbacks: rows are written with total_answers /
          // correct_answers; older rows may carry the legacy column names.
          const getMastery = (p) => p.mastery_percentage ?? (p.total_answers > 0 ? Math.round((p.correct_answers / p.total_answers) * 100) : 0);
          const totalGamesPlayed = (data || []).length;
          const totalGamesMastered = (data || []).filter(p => getMastery(p) === 100).length
          const totalQuestionsAnswered = (data || []).reduce((sum, p) => sum + (p.total_answers ?? p.total_questions_answered ?? 0), 0);
          const totalCorrect = (data || []).reduce((sum, p) => sum + (p.correct_answers ?? p.total_correct ?? 0), 0);
          const overallAccuracy = totalQuestionsAnswered > 0
              ? Math.round((totalCorrect / totalQuestionsAnswered) * 100)
              : null;
          const bestStreak = Math.max(...(data || []).map(p => p.best_streak || 0), 0);

          return res.status(200).json({
              success: true,
              progress: data,
              stats: {
                  totalGamesPlayed,
                  totalGamesMastered,
                  totalQuestionsAnswered,
                  totalCorrect,
                  overallAccuracy,
                  bestStreak
              }
          });

      } catch (error) {
          if (error?.code === 'TRAINING_PROGRESS_TIMEOUT') {
              return res.status(503).json({
                  success: false,
                  code: 'TRAINING_PROGRESS_TIMEOUT',
                  error: 'Training progress lookup timed out. Please retry shortly.',
              });
          }
          console.warn('Error in get-progress:', error);
          return res.status(500).json({ success: false, error: 'Internal server error' });
      }

  } catch (err) {
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
