/**
 * TRAINING LEADERBOARD API
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 * Daily/weekly/all-time rankings for training performance
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 */

import { createClient } from '../../../src/lib/supabaseServerClient';
import { sanitizeParam, clampPagination, withTiming } from '../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { getLeaderboardPeriodKey } from '../../../src/lib/training/leaderboardPeriod.mjs';
import {
    getTrainingLeaderboardCategory,
    normalizeTrainingLeaderboardCategory,
} from '../../../src/lib/training/leaderboardDimensions.mjs';
import {
    minQuestionsForPeriod,
    qualificationFor,
    normalizeLeaderboardSort,
    isDeletedLeaderboardProfile,
} from '../../../src/lib/training/leaderboardQualification.mjs';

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

const PROFILE_IN_BATCH_SIZE = 100;

async function fetchProfilesIntoMap(supabase, ids, profilesMap) {
    const missing = [...new Set((ids || []).filter((id) => id && !profilesMap[id]))];
    for (let start = 0; start < missing.length; start += PROFILE_IN_BATCH_SIZE) {
        const { data: profiles, error: profilesError } = await supabase
            .from('profiles')
            .select('id, username, avatar_url')
            .in('id', missing.slice(start, start + PROFILE_IN_BATCH_SIZE));

        if (profilesError) throw profilesError;

        for (const p of profiles || []) {
            profilesMap[p.id] = p;
        }
    }
}

let _rateLimitModulePromise = null;
async function enforceLeaderboardRateLimit(req, res) {
    if (!_rateLimitModulePromise) {
        _rateLimitModulePromise = import('../../../src/lib/apiRateLimit').catch(() => null);
    }
    const mod = await _rateLimitModulePromise;
    if (mod && typeof mod.applyRateLimit === 'function') {
        const limit = req.method === 'GET' ? mod.LIMITS?.read : mod.LIMITS?.write;
        return mod.applyRateLimit(req, res, limit || { max: 120, windowMs: 60_000 });
    }
    return true;
}

export const LEADERBOARD_TIMEOUT_MS = 6_500;

async function withLeaderboardTimeout(promise) {
    if (typeof setTimeout !== 'function') return promise;
    let timer = null;
    const timeoutPromise = new Promise((_, reject) => {
        timer = setTimeout(() => {
            const err = new Error('TRAINING_LEADERBOARD_TIMEOUT');
            err.code = 'TRAINING_LEADERBOARD_TIMEOUT';
            reject(err);
        }, LEADERBOARD_TIMEOUT_MS);
    });
    try {
        return await Promise.race([promise, timeoutPromise]);
    } finally {
        if (timer && typeof clearTimeout === 'function') clearTimeout(timer);
    }
}

export default async function handler(req, res) {
  try {
      res.setHeader('Vary', 'Authorization');
      withTiming(res);

      if (req.method === 'POST') {
          return res.status(410).json({
              success: false,
              error: 'Leaderboard totals are recorded only by verified Training completion.',
              code: 'TRAINING_LEADERBOARD_VERIFIED_ATTEMPT_REQUIRED',
          });
      }

      if (req.method !== 'GET') {
          res.setHeader('Allow', 'GET');
          return res.status(405).json({ success: false, error: 'Method not allowed' });
      }

      if (!(await enforceLeaderboardRateLimit(req, res))) return;

      const supabase = getSupabase();
      const hasAuthorization = typeof req.headers?.authorization === 'string'
          && req.headers.authorization.trim().length > 0;
      // An authenticated response contains the caller's private rank/entry and
      // must never be stored in a shared CDN cache. Anonymous rankings remain
      // safely cacheable for the public leaderboard surface.
      res.setHeader(
          'Cache-Control',
          hasAuthorization
              ? 'private, no-store'
              : 'public, s-maxage=30, stale-while-revalidate=120'
      );

      const {
          period: rawPeriod = 'daily',
          limit: rawLimit = '20',
          gameId: rawGameId,
          category: rawCategory,
          sort: rawSort = 'accuracy',
      } = req.query;
      const period = ['daily', 'weekly', 'monthly', 'alltime'].includes(rawPeriod) ? rawPeriod : 'daily';
      const sort = normalizeLeaderboardSort(rawSort);
      const gameId = rawGameId ? sanitizeParam(rawGameId, 100)?.toLowerCase() : null;
      const category = rawCategory
          ? normalizeTrainingLeaderboardCategory(rawCategory)
          : null;
      if (rawCategory && !category) {
          return res.status(400).json({
              success: false,
              code: 'TRAINING_LEADERBOARD_CATEGORY_INVALID',
              error: 'This Training leaderboard category is not supported.',
          });
      }
      if (gameId && !getTrainingLeaderboardCategory(gameId)) {
          return res.status(400).json({
              success: false,
              code: 'TRAINING_LEADERBOARD_GAME_INVALID',
              error: 'This Training leaderboard game is not supported.',
          });
      }
      if (gameId && category) {
          return res.status(400).json({
              success: false,
              code: 'TRAINING_LEADERBOARD_FILTER_CONFLICT',
              error: 'Choose either a game or category leaderboard.',
          });
      }
      const { limit: boundedLimit } = clampPagination(rawLimit, 1);

      let viewer = null;
      if (hasAuthorization) {
          const { user, error: authError } = await getServerUserWithFallback(req, supabase);
          if (authError || !user?.id) {
              return res.status(401).json({
                  success: false,
                  code: 'TRAINING_LEADERBOARD_AUTH_INVALID',
                  error: 'Invalid authentication token.',
              });
          }
          viewer = user;
      }

      try {
          // Use the same ISO-8601 UTC key contract as the completion RPC
          // (`IYYY-"W"IW`), including week-year rollover at New Year.
          const periodKey = getLeaderboardPeriodKey(period, new Date());
          const dimensionType = gameId ? 'game' : category ? 'category' : 'overall';
          const dimensionKey = gameId || category || 'overall';

          // Only the clean, service-owned aggregate is competition authority.
          // The legacy training_leaderboard table remains preserved for audit
          // continuity, but its historical browser-authored rows are excluded.
          //
          // Accuracy is only ranked over a sample (leaderboardQualification):
          // players at or above the period minimum are RANKED by accuracy;
          // players below it are PROVISIONAL, listed after every ranked player
          // by correct answers. One correct answer can no longer outrank 738.
          const minQuestions = minQuestionsForPeriod(period);
          const fetchLimit = Math.min(boundedLimit + 50, 200);
          const boardQuery = () => {
              let query = supabase
                  .from('training_verified_leaderboard')
                  .select(`
                      user_id,
                      sessions_completed,
                      questions_answered,
                      questions_correct,
                      accuracy,
                      gtow_score_avg,
                      best_streak
                  `)
                  .eq('period_type', period)
                  .eq('period_key', periodKey);
              if (gameId) {
                  query = query
                      .eq('dimension_type', 'game')
                      .eq('game_id', gameId);
              } else if (category) {
                  query = query
                      .eq('dimension_type', 'category')
                      .eq('category', category);
              } else {
                  query = query.eq('dimension_type', 'overall');
              }
              return query;
          };

          let candidateRows = [];
          if (sort === 'correct') {
              const { data: correctRows, error } = await withLeaderboardTimeout(
                  boardQuery()
                      .order('questions_correct', { ascending: false })
                      .order('accuracy', { ascending: false })
                      .order('user_id', { ascending: true })
                      .limit(fetchLimit),
              );
              if (error) throw error;
              candidateRows = correctRows || [];
          } else {
              const { data: rankedRows, error } = await withLeaderboardTimeout(
                  boardQuery()
                      .gte('questions_answered', minQuestions)
                      .order('accuracy', { ascending: false })
                      .order('questions_correct', { ascending: false })
                      .order('user_id', { ascending: true })
                      .limit(fetchLimit),
              );

              if (error) throw error;

              let provisionalRows = [];
              if ((rankedRows || []).length < fetchLimit) {
                  const { data: provisionalData, error: provisionalError } = await withLeaderboardTimeout(
                      boardQuery()
                          .lt('questions_answered', minQuestions)
                          .order('questions_correct', { ascending: false })
                          .order('accuracy', { ascending: false })
                          .order('user_id', { ascending: true })
                          .limit(fetchLimit),
                  );
                  if (provisionalError) throw provisionalError;
                  provisionalRows = provisionalData || [];
              }
              candidateRows = [...(rankedRows || []), ...provisionalRows];
          }

          let viewerRank = { myRank: null, myEntry: null };
          if (viewer) {
              const { data: rankData, error: rankError } = await withLeaderboardTimeout(
                  supabase.rpc(
                      'fn_training_verified_leaderboard_rank_v3',
                      {
                          p_user_id: viewer.id,
                          p_period_type: period,
                          p_period_key: periodKey,
                          p_dimension_type: dimensionType,
                          p_dimension_key: dimensionKey,
                          p_min_questions: minQuestions,
                      }
                  ),
              );
              if (rankError) throw rankError;
              if (rankData && typeof rankData === 'object') {
                  const parsedRank = rankData.myRank === null || rankData.myRank === ''
                      ? null
                      : Number(rankData.myRank);
                  viewerRank = {
                      myRank: Number.isInteger(parsedRank) && parsedRank >= 1
                          ? parsedRank
                          : null,
                      myEntry: rankData.myEntry && typeof rankData.myEntry === 'object'
                          ? rankData.myEntry
                          : null,
                  };
              }
          }

          // Fetch profiles separately for any entries in bounded batches
          const userIds = [...new Set([
              ...candidateRows.map(e => e.user_id),
              ...(viewerRank.myEntry?.userId ? [viewerRank.myEntry.userId] : []),
          ])];
          const profilesMap = {};
          await fetchProfilesIntoMap(supabase, userIds, profilesMap);

          // Closed/deleted accounts stay in profiles as tombstones (`deleted-*`)
          // for financial journal integrity, so skip them on public boards.
          const activeLeaderboard = candidateRows
              .filter((entry) => !isDeletedLeaderboardProfile(profilesMap[entry.user_id]))
              .slice(0, boundedLimit);

          // Format response with rankings
          const rankings = activeLeaderboard.map((entry, index) => ({
              rank: index + 1,
              // A signed-out answer is public and CDN-cached. It carried
              // every ranked player's account id beside their username
              // (2026-12-10, WH-D6). Pages use the id only to mark the
              // signed-in viewer's own row, so only a signed-in caller gets it.
              ...(viewer ? { userId: entry.user_id } : {}),
              username: profilesMap[entry.user_id]?.username || 'Anonymous',
              avatarUrl: profilesMap[entry.user_id]?.avatar_url,
              accuracy: entry.accuracy,
              sessionsCompleted: entry.sessions_completed,
              questionsAnswered: entry.questions_answered,
              questionsCorrect: entry.questions_correct,
              gtowScoreAvg: entry.gtow_score_avg,
              bestStreak: entry.best_streak,
              ...qualificationFor(entry.questions_answered, period),
          }));

          const viewerProfile = viewerRank.myEntry?.userId
              ? profilesMap[viewerRank.myEntry.userId]
              : null;
          const viewerIsDeleted = Boolean(viewerRank.myEntry && isDeletedLeaderboardProfile(viewerProfile));
          const myEntry = viewerRank.myEntry && !viewerIsDeleted
              ? {
                  ...viewerRank.myEntry,
                  username: viewerProfile?.username || 'Anonymous',
                  avatarUrl: viewerProfile?.avatar_url,
                  ...qualificationFor(viewerRank.myEntry.questionsAnswered, period),
              }
              : null;

          let resolvedMyRank = null;
          if (myEntry) {
              const matchedActive = rankings.find((row) => row.userId === myEntry.userId);
              if (matchedActive) {
                  resolvedMyRank = matchedActive.rank;
              } else if (sort === 'accuracy' && Number.isInteger(viewerRank.myRank)) {
                  const deletedAhead = candidateRows.filter((entry) => {
                      if (!isDeletedLeaderboardProfile(profilesMap[entry.user_id])) return false;
                      const mineQualified = (Number(myEntry.questionsAnswered) || 0) >= minQuestions;
                      const entryQualified = (Number(entry.questions_answered) || 0) >= minQuestions;
                      if (mineQualified) {
                          if (!entryQualified) return false;
                          if (entry.accuracy !== myEntry.accuracy) return entry.accuracy > myEntry.accuracy;
                          if (entry.questions_correct !== myEntry.questionsCorrect) return entry.questions_correct > myEntry.questionsCorrect;
                          return String(entry.user_id) < String(myEntry.userId);
                      }
                      if (entryQualified) return true;
                      if (entry.questions_correct !== myEntry.questionsCorrect) return entry.questions_correct > myEntry.questionsCorrect;
                      if (entry.accuracy !== myEntry.accuracy) return entry.accuracy > myEntry.accuracy;
                      return String(entry.user_id) < String(myEntry.userId);
                  }).length;
                  resolvedMyRank = Math.max(1, viewerRank.myRank - deletedAhead);
              } else if (sort === 'correct') {
                  const { data: aheadRows, error: aheadError } = await boardQuery()
                      .gte('questions_correct', Number(myEntry.questionsCorrect) || 0)
                      .order('questions_correct', { ascending: false })
                      .order('accuracy', { ascending: false })
                      .order('user_id', { ascending: true })
                      .limit(500);
                  if (aheadError) throw aheadError;
                  const aheadIds = (aheadRows || []).map((r) => r.user_id);
                  await fetchProfilesIntoMap(supabase, aheadIds, profilesMap);
                  const activeAhead = (aheadRows || []).filter((entry) => {
                      if (entry.user_id === myEntry.userId) return false;
                      if (isDeletedLeaderboardProfile(profilesMap[entry.user_id])) return false;
                      if (entry.questions_correct !== myEntry.questionsCorrect) return entry.questions_correct > myEntry.questionsCorrect;
                      if (entry.accuracy !== myEntry.accuracy) return entry.accuracy > myEntry.accuracy;
                      return String(entry.user_id) < String(myEntry.userId);
                  }).length;
                  resolvedMyRank = activeAhead + 1;
              }
          }

          return res.status(200).json({
              success: true,
              period,
              periodKey,
              dimensionType,
              dimensionKey,
              sort,
              leaderboard: rankings,
              minQuestions,
              myRank: resolvedMyRank,
              myEntry,
              timestamp: new Date().toISOString()
          });

      } catch (error) {
          if (error?.code === 'TRAINING_LEADERBOARD_TIMEOUT') {
              console.warn('[Leaderboard] Query exceeded timeout budget:', LEADERBOARD_TIMEOUT_MS);
              return res.status(503).json({
                  success: false,
                  code: 'TRAINING_LEADERBOARD_TIMEOUT',
                  error: 'Training leaderboard timed out. Please retry.',
              });
          }
          console.warn('[Leaderboard] Error:', error.message);
          return res.status(500).json({ success: false, error: 'Failed to fetch leaderboard' });
      }

  } catch (err) {
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
