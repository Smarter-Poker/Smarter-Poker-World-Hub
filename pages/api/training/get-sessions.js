import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
/**
 * GET /api/training/get-sessions
 * Fetches recent training sessions for a user/game.
 *
 * Query params:
 * - gameId: Game identifier
 * - limit: Max sessions to return (default 10)
 */

import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { sanitizeParam, clampPagination, withTiming } from '../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { runTrainingPersistenceQuery } from '../../../src/lib/training/trainingPersistence.mjs';
import {
    projectTrainingLevelHistory,
    projectSkillTrends,
    projectTrainingSessionEvidence,
} from '../../../src/lib/training/sessionEvidence.mjs';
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

// A training_sessions row is eligible for product-facing history only when it
// was projected from a sealed, non-practice server attempt. The legacy table
// has no practice_only column, so the attempt relation is the authority.
const VERIFIED_ATTEMPT_SELECT = 'training_attempts!training_sessions_attempt_fk!inner(id, user_id, status, practice_only)';

export default async function handler(req, res) {
  try {
      withTiming(res);
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.setHeader('Vary', 'Authorization');
      if (!applyRateLimit(req, res, LIMITS.read)) return;

      const token = req.headers.authorization?.replace('Bearer ', '');
      if (!token) return res.status(401).json({ success: false, error: 'Auth required' });
      const { user: authUser, error: authErr } = await getServerUserWithFallback(req, getSupabase());
    const authData = { user: authUser };
      const user = authData?.user;
      if (authErr || !user) return res.status(401).json({ success: false, error: 'Invalid token' });

      if (req.method !== 'GET') {
          res.setHeader('Allow', 'GET');
          return res.status(405).json({ success: false, error: 'Method not allowed' });
      }

      const { gameId: rawGameId, limit: rawLimit = '50', sessionId: rawSessionId } = req.query;
      const gameId = rawGameId ? sanitizeParam(rawGameId, 100) : null;
      const sessionId = rawSessionId ? sanitizeParam(rawSessionId, 100) : null;
      const { limit: boundedLimit } = clampPagination(rawLimit, 1);

      // Compare adjacent 90-day windows without averaging rounded session scores.
      if (req.query.scope === 'skill-trends') {
          if (rawGameId !== gameId || !/^[a-z0-9-]{1,64}$/.test(gameId || '') || rawSessionId) {
              return res.status(400).json({ success: false, error: 'Choose one game.' });
          }
          const now = Date.now();
          const from = new Date(now - 180 * 86400000).toISOString();
          const until = new Date(now).toISOString();
          const rows = [];
          const pageSize = 500;
          try {
              let expected;
              for (let i = 0; i < 8; i++) {
                  const page = await runTrainingPersistenceQuery(
                      () => callerSupabase(req).from('training_answers')
                          .select('attempt_id, question_id, hand_ordinal, is_correct, answered_at, training_attempts!training_answers_attempt_fk!inner(level)', i ? {} : { count: 'exact' })
                          .eq('user_id', user.id)
                          .eq('training_attempts.user_id', user.id)
                          .eq('training_attempts.status', 'completed')
                          .eq('training_attempts.practice_only', false)
                          .eq('training_attempts.game_id', gameId)
                          .eq('game_id', gameId)
                          .eq('decision_ordinal', 1)
                          .gte('answered_at', from).lte('answered_at', until)
                          .order('answered_at', { ascending: false }).order('id', { ascending: false })
                          .range(rows.length, rows.length + pageSize - 1),
                      { label: 'TrainingSessions.skillTrends' },
                  );
                  if (!i) expected = page?.count;
                  if (!Number.isSafeInteger(expected) || expected < 0 || !Array.isArray(page?.data)
                      || (!page.data.length && expected > rows.length)) throw new Error('Incomplete skill history');
                  rows.push(...page.data);
                  if (rows.length >= expected) break;
              }
              if (rows.length !== Math.min(expected, 4000)) throw new Error('Skill history changed during read');
              return res.status(200).json({
                  success: true, gameId, ...projectSkillTrends(rows, now, expected > rows.length),
              });
          } catch (error) {
              reportApiError(error, req);
              return res.status(503).json({ success: false, unavailable: true, code: 'TRAINING_SKILL_HISTORY_UNAVAILABLE' });
          }
      }


      try {
          // ●●● PHASE 15: Session detail mode — return full hand_history for replay ●●●
          if (sessionId) {
              const { data: session, error: detailErr } = await runTrainingPersistenceQuery(
                  () => callerSupabase(req)
                      .from('training_sessions')
                      .select(`id, game_id, game_name, gtow_score, score_scale, hands_played, total_ev_loss, mistake_count, accuracy, correct_count, best_streak, level_passed, level, hand_history, position_stats, classification_counts, avg_ev_loss_per_hand, avg_ev_loss_per_mistake, avg_frequency_diff, trainer_config, attempt_id, created_at, ${VERIFIED_ATTEMPT_SELECT}`)
                      .eq('user_id', user.id)
                      .eq('training_attempts.user_id', user.id)
                      .eq('training_attempts.status', 'completed')
                      .eq('id', sessionId)
                      .not('attempt_id', 'is', null)
                      .eq('training_attempts.practice_only', false)
                      .maybeSingle(),
                  { label: 'TrainingSessions.detail' },
              );

              if (detailErr?.code === '22P02') {
                  return res.status(404).json({ success: false, error: 'Session not found' });
              }
              if (detailErr) {
                  console.warn('[GetSessions] Detail query failed:', detailErr.message);
                  return res.status(503).json({
                      success: false,
                      unavailable: true,
                      code: 'TRAINING_SESSION_HISTORY_UNAVAILABLE',
                      error: 'Training session history is temporarily unavailable',
                  });
              }

              if (!session) {
                  return res.status(404).json({ success: false, error: 'Session not found' });
              }

              return res.status(200).json({
                  success: true,
                  session: projectTrainingSessionEvidence(session),
              });
          }

          // Try training_sessions first (rich data — select only frontend-consumed columns)
          const buildSessionQuery = () => {
              let query = callerSupabase(req)
                  .from('training_sessions')
                  .select(`id, game_id, game_name, gtow_score, score_scale, hands_played, total_ev_loss, mistake_count, accuracy, correct_count, best_streak, level_passed, level, hand_history, position_stats, classification_counts, attempt_id, created_at, ${VERIFIED_ATTEMPT_SELECT}`)
                  .eq('user_id', user.id)
                  .eq('training_attempts.user_id', user.id)
                  .eq('training_attempts.status', 'completed')
                  .not('attempt_id', 'is', null)
                  .eq('training_attempts.practice_only', false)
                  .order('created_at', { ascending: false })
                  .limit(boundedLimit);
              if (gameId) query = query.eq('game_id', gameId);
              return query;
          };

          const { data: sessions, error: sessErr } = await runTrainingPersistenceQuery(
              buildSessionQuery,
              { label: 'TrainingSessions.list' },
          );

          if (sessErr) {
              console.warn('[GetSessions] Canonical session query failed:', sessErr.message);
              return res.status(503).json({
                  success: false,
                  unavailable: true,
                  code: 'TRAINING_SESSION_HISTORY_UNAVAILABLE',
                  error: 'Training session history is temporarily unavailable',
              });
          }

          const includeAnswers = String(req.query?.includeAnswers || '') === '1';
          const fetchRecentAnswersIfRequested = async () => {
              if (!includeAnswers) return undefined;
              try {
                  const { data: answerRows } = await runTrainingPersistenceQuery(
                      () => callerSupabase(req)
                          .from('training_answers')
                          .select('id, game_id, question_id, answer_id, is_correct, hero_position, villain_position, street, classification, ev_loss, ev_loss_measured, spot_type, evidence_metadata, answered_at')
                          .eq('user_id', user.id)
                          .order('answered_at', { ascending: false })
                          .limit(200),
                      { label: 'TrainingSessions.recentAnswers' },
                  );
                  return Array.isArray(answerRows)
                      ? answerRows.map((row) => ({
                          ...row,
                          ...(row?.evidence_metadata?.variant ? { variant: row.evidence_metadata.variant } : {}),
                          ...(row?.evidence_metadata?.bettingStructure ? { bettingStructure: row.evidence_metadata.bettingStructure } : {}),
                          ...(row?.evidence_metadata?.format ? { format: row.evidence_metadata.format } : {}),
                          ...(Number.isFinite(Number(row?.evidence_metadata?.timeSpentMs))
                              ? { timeSpentMs: Number(row.evidence_metadata.timeSpentMs) }
                              : {}),
                      }))
                      : [];
              } catch (_) {
                  return [];
              }
          };

          if (!sessErr && sessions && sessions.length > 0) {
              const recentAnswers = await fetchRecentAnswersIfRequested();
              return res.status(200).json({
                  success: true,
                  sessions: sessions.map(projectTrainingSessionEvidence),
                  ...(recentAnswers !== undefined ? { recentAnswers } : {}),
              });
          }

          // Fallback to training_level_history
          const buildHistoryQuery = () => {
              let query = callerSupabase(req)
                  .from('training_level_history')
                  // completed_at is aliased to keep the public response shape.
                  .select('id, game_id, accuracy_percentage, questions_answered, questions_correct, best_streak, passed, level, created_at:completed_at')
                  .eq('user_id', user.id)
                  .not('attempt_id', 'is', null)
                  .eq('practice_only', false)
                  .order('completed_at', { ascending: false })
                  .limit(boundedLimit);
              if (gameId) query = query.eq('game_id', gameId);
              return query;
          };

          const { data: history, error: histErr } = await runTrainingPersistenceQuery(
              buildHistoryQuery,
              { label: 'TrainingSessions.levelHistory' },
          );

          if (histErr) {
              console.warn('[GetSessions] History query failed:', histErr.message);
              return res.status(503).json({
                  success: false,
                  unavailable: true,
                  code: 'TRAINING_SESSION_HISTORY_UNAVAILABLE',
                  error: 'Training session history is temporarily unavailable',
              });
          }

          const normalized = (history || []).map(projectTrainingLevelHistory);
          const recentAnswers = await fetchRecentAnswersIfRequested();

          return res.status(200).json({
              success: true,
              sessions: normalized,
              ...(recentAnswers !== undefined ? { recentAnswers } : {}),
          });

      } catch (err) {
          console.warn('[GetSessions] Error:', err);
          return res.status(500).json({ success: false, error: 'Internal server error' });
      }

  } catch (err) {
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
