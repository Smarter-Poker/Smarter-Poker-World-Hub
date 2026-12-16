import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
/**
 * JARVIS TRAINING RECOMMENDATIONS API
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 * Analyzes user's training history to recommend games targeting weak areas
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 */

import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { withTiming } from '../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { reviewedGameId } from '../../../src/lib/training/trainingReviewCoverage.mjs';
import { TRAINING_LIBRARY } from '../../../src/data/TRAINING_LIBRARY';
import { deriveTrainingSessionAccuracy } from '../../../src/lib/training/sessionEvidence.mjs';
import { assessSampleConfidence, summarizeSm2DueLeaks } from '../../../src/lib/training/sm2LeakQueue.mjs';
import { callerSupabase } from '../../../src/lib/server/callerSupabase';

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

export const RECOMMENDATIONS_TIMEOUT_MS = 6_500;

async function withRecommendationsTimeout(promise) {
    if (typeof setTimeout !== 'function') return promise;
    let timer = null;
    const timeoutPromise = new Promise((_, reject) => {
        timer = setTimeout(() => {
            const err = new Error('TRAINING_RECOMMENDATIONS_TIMEOUT');
            err.code = 'TRAINING_RECOMMENDATIONS_TIMEOUT';
            reject(err);
        }, RECOMMENDATIONS_TIMEOUT_MS);
    });
    try {
        return await Promise.race([promise, timeoutPromise]);
    } finally {
        if (timer && typeof clearTimeout === 'function') clearTimeout(timer);
    }
}

// Build the catalog from the canonical 100+ game TRAINING_LIBRARY.
const difficultyLabel = (d) => (d <= 2 ? 'beginner' : d === 3 ? 'intermediate' : 'advanced');
const TRAINING_GAMES = (TRAINING_LIBRARY || []).filter(g => reviewedGameId(g.id)).map((g) => ({
    id: g.id,
    name: g.name,
    category: (g.category || 'CASH').toLowerCase(),
    difficulty: difficultyLabel(g.difficulty || 3),
}));

export default async function handler(req, res) {
  try {
      withTiming(res);
      // CDN cache: fresh for 300s, serve stale up to 3600s
      if (req.method === 'GET') {
          res.setHeader('Cache-Control', 'private, no-store');
          res.setHeader('Vary', 'Authorization');
      }

      if (!applyRateLimit(req, res, LIMITS.read)) return;

      // BUG #246 FIX: Require JWT auth
      const supabase = getSupabase();
      const _token = req.headers.authorization?.replace('Bearer ', '');
      if (!_token) return res.status(401).json({ success: false, error: 'Auth required' });
      const { user: authUser, error: authErr, status: authStatus } = await getServerUserWithFallback(req, getSupabase());
      if (authStatus === 503) {
          return res.status(503).json({ success: false, error: 'Authentication service is temporarily unavailable' });
      }
      const authData = { user: authUser };
      const _authUser = authData?.user;
      if (authErr || !_authUser) return res.status(401).json({ success: false, error: 'Invalid token' });

      if (req.method !== 'GET') {
          res.setHeader('Allow', 'GET');
          return res.status(405).json({ success: false, error: 'Method not allowed' });
      }

      // BUG FIX: was reading userId from query — IDOR; use JWT identity
      const userId = _authUser.id;

      try {
          // Fetch user's training history
          const { data: sessions, error: sessionsError } = await withRecommendationsTimeout(
              callerSupabase(req)
                  .from('training_sessions')
                  .select('game_id, accuracy, hands_played, correct_count, created_at, attempt_id, training_attempts!training_sessions_attempt_fk!inner(id, user_id, status, practice_only)')
                  .eq('user_id', userId)
                  .eq('training_attempts.user_id', userId)
                  .eq('training_attempts.status', 'completed')
                  .eq('training_attempts.practice_only', false)
                  .not('attempt_id', 'is', null)
                  .order('created_at', { ascending: false })
                  .limit(100),
          );

          if (sessionsError) {
              console.warn('[Recommendations] Canonical sessions query failed:', sessionsError.message);
              return res.status(503).json({
                  success: false,
                  unavailable: true,
                  code: 'TRAINING_RECOMMENDATIONS_UNAVAILABLE',
                  error: 'Training recommendations are temporarily unavailable',
              });
          }

          if (!sessions || sessions.length === 0) {
              // New user - recommend beginner games
              const beginnerGames = TRAINING_GAMES
                  .filter(g => g.difficulty === 'beginner')
                  .slice(0, 3);

              return res.status(200).json({
                  success: true,
                  isNewUser: true,
                  recommendations: beginnerGames.map(g => ({
                      ...g,
                      reason: 'Great starting point for new players'
                  })),
                  message: "Welcome! Here are some beginner-friendly games to get started."
              });
          }

          const scoredSessions = sessions
              .map((session) => ({
                  ...session,
                  verifiedAccuracy: deriveTrainingSessionAccuracy(session),
              }))
              .filter((session) => session.verifiedAccuracy !== null);

          if (scoredSessions.length === 0) {
              const starterGames = TRAINING_GAMES
                  .filter(g => g.difficulty === 'beginner')
                  .slice(0, 3);
              return res.status(200).json({
                  success: true,
                  isNewUser: false,
                  insufficientScoredHistory: true,
                  recommendations: starterGames.map(g => ({
                      ...g,
                      reason: 'Complete a scored Training session to unlock personalized recommendations',
                  })),
                  weakCategories: [],
                  categoryAccuracy: [],
                  totalSessions: sessions.length,
                  totalScoredSessions: 0,
                  message: 'Your sealed sessions do not yet contain enough scored decisions for personalized recommendations.',
              });
          }

          // Analyze performance by category using only accuracy that can be
          // re-derived from sealed answer counts (or a valid legacy projection).
          const categoryStats = {};
          const gameAccuracy = {};

          scoredSessions.forEach(session => {
              const game = TRAINING_GAMES.find(g => g.id === session.game_id);
              if (!game) return;

              // Track by category
              if (!categoryStats[game.category]) {
                  categoryStats[game.category] = { total: 0, correct: 0 };
              }
              categoryStats[game.category].total++;
              categoryStats[game.category].correct += session.verifiedAccuracy / 100;

              // Track by game
              if (!gameAccuracy[session.game_id]) {
                  gameAccuracy[session.game_id] = [];
              }
              gameAccuracy[session.game_id].push(session.verifiedAccuracy);
          });

          // Calculate category accuracy
          const categoryAccuracy = Object.entries(categoryStats || {}).map(([category, data]) => ({
              category,
              accuracy: Math.round((data.correct / data.total) * 100),
              sessions: data.total
          }));

          // Accuracy and sample size are different signals. A 100% category
          // over one session is under-sampled, not a demonstrated weakness.
          const weakCategories = categoryAccuracy
              .filter(c => c.accuracy < 75)
              .sort((a, b) => a.accuracy - b.accuracy);
          const underSampledCategories = categoryAccuracy
              .filter(c => c.accuracy >= 75 && c.sessions < 5)
              .sort((a, b) => a.sessions - b.sessions || a.category.localeCompare(b.category));

          // Find untried categories
          const triedCategories = new Set(categoryAccuracy.map(c => c.category));
          const untriedCategories = [...new Set(TRAINING_GAMES.map(g => g.category))]
              .filter(c => !triedCategories.has(c));

          // Build recommendations
          const recommendations = [];

          // Priority 1: Games in weak categories
          if (weakCategories.length > 0) {
              const weakCat = weakCategories[0];
              const gamesInWeakCat = TRAINING_GAMES
                  .filter(g => g.category === weakCat.category)
                  .filter(g => {
                      const avgAcc = gameAccuracy[g.id]
                          ? gameAccuracy[g.id].reduce((a, b) => a + b, 0) / gameAccuracy[g.id].length
                          : null;
                      return avgAcc === null || avgAcc < 80;
                  });

              gamesInWeakCat.slice(0, 2).forEach(g => {
                  recommendations.push({
                      ...g,
                      reason: `Your ${g.category} accuracy is ${weakCat.accuracy}% - let's improve it!`,
                      priority: 1
                  });
              });
          }

          // Priority 2: strong-looking but under-sampled categories. The
          // recommendation states exactly what is known instead of labelling
          // a small sample as a leak.
          if (underSampledCategories.length > 0 && recommendations.length < 4) {
              const sample = underSampledCategories[0];
              const sampleGame = TRAINING_GAMES.find(g => (
                  g.category === sample.category
                  && !recommendations.some(recommendation => recommendation.id === g.id)
              ));
              if (sampleGame) {
                  recommendations.push({
                      ...sampleGame,
                      reason: `${sample.category} has only ${sample.sessions} scored session${sample.sessions === 1 ? '' : 's'} at ${sample.accuracy}% - add evidence before judging mastery.`,
                      priority: 2,
                  });
              }
          }

          // Non-blocking read of recent verified training answers for SM-2 due leak scheduling.
          let sm2DueSummary = { totalDue: 0, dueFromAnswers: 0, dueFromBridged: 0, dueByGame: {}, topDueGames: [] };
          try {
              const answersRes = await callerSupabase(req)
                  .from('training_answers')
                  .select('game_id, question_id, is_correct, classification, ev_loss, solver_verified, ev_loss_measured, answered_at')
                  .eq('user_id', userId)
                  .order('answered_at', { ascending: false })
                  .limit(300);
              if (!answersRes?.error && Array.isArray(answersRes?.data)) {
                  sm2DueSummary = summarizeSm2DueLeaks(answersRes.data);
              }
          } catch {
              /* non-blocking SM-2 enrichment */
          }

          // Priority 0: Due SM-2 spaced-repetition leak reviews (verified answers)
          for (const dueEntry of sm2DueSummary.topDueGames) {
              if (recommendations.length >= 2) break;
              const game = TRAINING_GAMES.find(g => g.id === dueEntry.gameId);
              if (game && !recommendations.find(r => r.id === game.id)) {
                  recommendations.push({
                      ...game,
                      reason: `${dueEntry.dueCount} verified SM-2 leak review${dueEntry.dueCount === 1 ? '' : 's'} due for spaced repetition.`,
                      priority: 1,
                      sm2DueCount: dueEntry.dueCount,
                  });
              }
          }

          // Priority 2: Untried categories
          if (untriedCategories.length > 0 && recommendations.length < 4) {
              const untriedCat = untriedCategories[0];
              const gamesInUntried = TRAINING_GAMES
                  .filter(g => g.category === untriedCat && g.difficulty === 'beginner');

              gamesInUntried.slice(0, 1).forEach(g => {
                  recommendations.push({
                      ...g,
                      reason: `You haven't tried ${g.category} training yet - expand your skills!`,
                      priority: 2
                  });
              });
          }

          // Priority 3: Games they've played but could improve
          if (recommendations.length < 4) {
              Object.entries(gameAccuracy || {}).forEach(([gameId, accuracies]) => {
                  if (recommendations.length >= 4) return;
                  const avgAcc = accuracies.reduce((a, b) => a + b, 0) / accuracies.length;
                  if (avgAcc < 85 && avgAcc >= 50) {
                      const game = TRAINING_GAMES.find(g => g.id === gameId);
                      if (game && !recommendations.find(r => r.id === gameId)) {
                          recommendations.push({
                              ...game,
                              reason: `Your average accuracy is ${Math.round(avgAcc)}% - aim for 90%+!`,
                              priority: 3
                          });
                      }
                  }
              });
          }

          // Generate Jarvis message
          let message = "Based on your training history, I recommend focusing on these areas:";
          if (weakCategories.length > 0) {
              message = `I noticed your ${weakCategories[0].category} game could use work. Let's sharpen those skills!`;
          } else if (underSampledCategories.length > 0) {
              const sample = underSampledCategories[0];
              message = `Your ${sample.category} history has only ${sample.sessions} scored session${sample.sessions === 1 ? '' : 's'}. Add evidence before treating ${sample.accuracy}% as mastery.`;
          } else if (recommendations.length === 0) {
              message = "You're doing great! Keep up the consistent practice.";
          }

          const sampleConfidence = assessSampleConfidence(scoredSessions.length, {
              minModerate: 3,
              minHigh: 10,
              unit: 'scored sessions',
          });

          return res.status(200).json({
              success: true,
              isNewUser: false,
              recommendations: recommendations.slice(0, 4),
              weakCategories: weakCategories.slice(0, 3),
              underSampledCategories: underSampledCategories.slice(0, 3),
              categoryAccuracy,
              totalSessions: sessions.length,
              totalScoredSessions: scoredSessions.length,
              sm2DueSummary,
              sampleConfidence,
              message
          });

      } catch (error) {
          if (error?.code === 'TRAINING_RECOMMENDATIONS_TIMEOUT') {
              console.warn('[Recommendations] Query exceeded timeout budget:', RECOMMENDATIONS_TIMEOUT_MS);
              return res.status(503).json({
                  success: false,
                  unavailable: true,
                  code: 'TRAINING_RECOMMENDATIONS_TIMEOUT',
                  error: 'Training recommendations timed out. Please retry.',
              });
          }
          console.warn('[Recommendations] Error:', error.message);
          return res.status(503).json({
              success: false,
              unavailable: true,
              code: 'TRAINING_RECOMMENDATIONS_UNAVAILABLE',
              error: 'Training recommendations are temporarily unavailable',
          });
      }

  } catch (err) {
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
