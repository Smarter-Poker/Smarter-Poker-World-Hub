import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
/**
 * GET /api/training/progress
 * Returns user's training progress for a game
 * BUG #284 FIX: Was accepting userId from query params (IDOR).
 * Now uses JWT auth to enforce identity.
 */

import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { sanitizeParam, withTiming, withTrainingQueryTimeout } from '../../../src/utils/trainingApiUtils';
import { getLevel } from '../../../src/config/LevelRegistry';
import { reportApiError } from '../../../src/lib/apiErrorHandler';

// ●● Lazy Supabase getter (SSG-safe) ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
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
const DEFAULT_PROGRESS = {
    current_level: 1,
    highest_level_unlocked: 1,
    health_chips: 100,
    total_hands_played: 0,
    total_correct: 0,
    total_rounds_completed: 0,
    levels: {}
};

function verifiedHistoryAccuracy(row) {
    const answered = Number(row?.questions_answered);
    const correct = Number(row?.questions_correct);
    if (Number.isFinite(answered) && answered > 0
        && Number.isFinite(correct) && correct >= 0 && correct <= answered) {
        return Math.round((correct / answered) * 100);
    }
    const rawStored = row?.accuracy_percentage;
    if (rawStored === null || rawStored === undefined || rawStored === '') return null;
    const stored = Number(rawStored);
    return Number.isFinite(stored) && stored >= 0 && stored <= 100
        ? Math.round(stored)
        : null;
}

export default async function handler(req, res) {
  try {
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.setHeader('Vary', 'Authorization');
      withTiming(res);
      if (!applyRateLimit(req, res, LIMITS.read)) return;

      if (req.method !== 'GET') {
          res.setHeader('Allow', 'GET');
          return res.status(405).json({ success: false, error: 'GET only' });
      }

      const gameId = sanitizeParam(req.query.gameId, 100);
      if (!gameId) {
          return res.status(400).json({ success: false, error: 'gameId is required' });
      }

      // Auth: require JWT, use authenticated user ID (not query param)
      const token = req.headers.authorization?.replace('Bearer ', '');
      if (!token) {
          return res.status(401).json({ success: false, error: 'Auth required' });
      }

      const { user: authUser, error: authErr, status: authStatus } = await getServerUserWithFallback(req, getSupabase());
    const authData = { user: authUser };
      const user = authData?.user;
      if (authErr || !user) {
          return res.status(authStatus === 503 ? 503 : 401).json({
              success: false,
              error: authStatus === 503 ? 'Authentication service temporarily unavailable' : 'Invalid token',
          });
      }

      const userId = user.id; // From JWT, not query param

      try {
          // ●●● 2026-07-19 AUDIT FIX (wave-1 regression sweep) ●●●
          // This endpoint read `god_mode_user_session` — a table NOTHING writes
          // anymore — and never returned the `levels` map LevelSelector expects
          // (`progressData.levels`), so every game permanently showed
          // "Not Attempted / 0 levels completed" no matter how much you played.
          // Rebuild from the tables save-progress.js actually writes:
          // training_level_history (per-attempt rows) + training_progress.
          const [historyResult, progressResult] = await withTrainingQueryTimeout(
              Promise.all([
                  getSupabase()
                      .from('training_level_history')
                      .select('level, accuracy_percentage, passed, questions_answered, questions_correct')
                      .eq('user_id', userId)
                      .eq('game_id', gameId)
                      .not('attempt_id', 'is', null)
                      .eq('practice_only', false)
                      .order('completed_at', { ascending: false })
                      .limit(500),
                  getSupabase()
                      .from('training_progress')
                      .select('level:authority_level, hands_played:authority_hands_played, correct_answers:authority_correct_answers, total_answers:authority_total_answers, best_streak:authority_best_streak')
                      .eq('user_id', userId)
                      .eq('game_id', gameId)
                      .maybeSingle(),
              ]),
              6_500,
              'TRAINING_GAME_PROGRESS_TIMEOUT',
          );

          const history = historyResult.data || [];
          const prog = progressResult.data || null;
          if (historyResult.error || progressResult.error) {
              console.warn(
                  '[Progress] Authority read failed:',
                  historyResult.error?.message || progressResult.error?.message,
              );
              return res.status(503).json({
                  success: false,
                  code: 'TRAINING_PROGRESS_UNAVAILABLE',
                  retryable: true,
                  error: 'Training progress is temporarily unavailable.',
              });
          }

          // Build per-level map: attempts, high score, completion
          const levels = {};
          let highestPassed = 0;
          history.forEach(h => {
              const key = `level_${h.level}`;
              if (!levels[key]) levels[key] = { attempts: 0, highScore: null, completed: false };
              levels[key].attempts += 1;
              const measuredAccuracy = verifiedHistoryAccuracy(h);
              if (measuredAccuracy !== null) {
                  levels[key].highScore = levels[key].highScore === null
                      ? measuredAccuracy
                      : Math.max(levels[key].highScore, measuredAccuracy);
              }
              if (h.passed) {
                  levels[key].completed = true;
                  highestPassed = Math.max(highestPassed, h.level);
              }
          });

          if (history.length === 0 && !prog) {
              return res.status(200).json(DEFAULT_PROGRESS);
          }

          const currentLevel = prog?.level || Math.min(12, highestPassed + 1) || 1;
          const currentLevelDef = getLevel(currentLevel);
          return res.status(200).json({
              current_level: currentLevel,
              highest_level_unlocked: Math.min(12, highestPassed + 1),
              health_chips: 100,
              total_hands_played: prog?.hands_played || 0,
              total_correct: prog?.correct_answers || 0,
              total_rounds_completed: history.length,
              best_streak: prog?.best_streak || 0,
              levels,
              levelMeta: currentLevelDef ? {
                  name: currentLevelDef.name,
                  tier: currentLevelDef.tier,
                  masteryThreshold: currentLevelDef.masteryThreshold,
                  diamondMultiplier: currentLevelDef.diamondMultiplier,
                  accentColor: currentLevelDef.accentColor,
              } : null,
          });

      } catch (err) {
          console.warn('Error fetching progress:', err);
          return res.status(503).json({
              success: false,
              code: 'TRAINING_PROGRESS_UNAVAILABLE',
              retryable: true,
              error: 'Training progress is temporarily unavailable.',
          });
      }

  } catch (err) {
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
