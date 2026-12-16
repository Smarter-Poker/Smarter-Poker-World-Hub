/**
 * GET /api/training/leak-review-queue
 * -----------------------------------------------------------------------------
 * Server-authoritative SM-2 spaced-repetition leak queue derived strictly from
 * immutable server-graded `public.training_answers` rows.
 *
 * Security contract:
 *   - NEVER returns answer keys, correctAnswer, or solver frequencies.
 *   - Requires authenticated Supabase user JWT.
 *   - Computes deterministic SM-2 cadence (1d -> 3d -> 7d -> 21d -> graduated)
 *     purely from verified answer history for each (game_id, question_id).
 *   - Clients launch review sessions exclusively by passing due `questionIds`
 *     to `POST /api/training/reissue-questions` (signed practice-only receipts).
 */

import { createClient } from '../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { sanitizeParam, withTiming, withTrainingQueryTimeout } from '../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { computeSm2LeakSchedule } from '../../../src/lib/training/sm2LeakQueue.mjs';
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

    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }
    if (!applyRateLimit(req, res, LIMITS.read)) return;

    const token = req.headers.authorization?.replace(/^Bearer\s+/i, '').trim();
    if (!token) {
      return res.status(401).json({ success: false, error: 'Authentication required', dueCount: 0, spots: [] });
    }

    const supabase = getSupabase();
    const { user, error: authErr, status: authStatus } = await getServerUserWithFallback(req, supabase);
    if (authStatus === 503) {
      return res.status(503).json({ success: false, error: 'Authentication service is temporarily unavailable', dueCount: 0, spots: [] });
    }
    if (authErr || !user?.id) {
      return res.status(401).json({ success: false, error: 'Invalid session token', dueCount: 0, spots: [] });
    }

    const userId = user.id;
    const gameIdFilter = sanitizeParam(req.query.gameId, 64) || null;
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));

    let query = callerSupabase(req)
      .from('training_answers')
      .select('game_id, question_id, is_correct, ev_loss, ev_loss_measured, solver_verified, classification, hero_position, street, evidence_metadata, answered_at')
      .eq('user_id', userId)
      .order('answered_at', { ascending: false })
      .limit(500);

    if (gameIdFilter) {
      query = query.eq('game_id', gameIdFilter);
    }

    const [answersRes, bridgeRes] = await withTrainingQueryTimeout(
      Promise.all([
        query,
        callerSupabase(req)
          .from('training_tool_records')
          .select('record_key, data, updated_at')
          .eq('user_id', userId)
          .eq('tool_id', 'sm2-leak-queue-bridge')
          .order('updated_at', { ascending: false })
          .limit(10),
      ]),
      6_500,
      'TRAINING_LEAK_QUEUE_TIMEOUT',
    );
    const { data, error } = answersRes;
    if (error) {
      reportApiError(error, req);
      return res.status(503).json({ success: false, error: 'Leak review queue temporarily unavailable', dueCount: 0, spots: [] });
    }
    if (bridgeRes?.error) {
      reportApiError(bridgeRes.error, req);
      return res.status(503).json({ success: false, error: 'Leak review bridge data temporarily unavailable', dueCount: 0, spots: [] });
    }
    const bridgedClubArenaLeaks = (bridgeRes?.data || [])
      .map((r) => r?.data)
      .filter((d) => d && (!gameIdFilter || d.gameId === gameIdFilter));

    const byKey = new Map();
    for (const row of (data || []).reverse()) {
      if (!row?.question_id || !row?.game_id) continue;
      const k = `${row.game_id}::${row.question_id}`;
      if (!byKey.has(k)) byKey.set(k, []);
      byKey.get(k).push(row);
    }

    const nowMs = Date.now();
    const scheduled = [];
    for (const history of byKey.values()) {
      const item = computeSm2LeakSchedule(history, nowMs);
      if (item) scheduled.push(item);
    }

    const dueSpots = scheduled
      .filter((s) => s.isDue)
      .sort((a, b) => b.maxEvLossBb - a.maxEvLossBb || Date.parse(a.nextReviewAt) - Date.parse(b.nextReviewAt))
      .slice(0, limit);

    return res.status(200).json({
      success: true,
      authority: 'VERIFIED_TRAINING_ANSWERS_SM2',
      dueCount: dueSpots.length,
      totalTrackedLeaks: scheduled.length,
      spots: dueSpots,
      upcoming: scheduled.filter((s) => !s.isDue).slice(0, 10),
      clubArenaLeaks: bridgedClubArenaLeaks,
    });
  } catch (err) {
    if (err?.code === 'TRAINING_LEAK_QUEUE_TIMEOUT') {
      return res.status(503).json({
        success: false,
        code: 'TRAINING_LEAK_QUEUE_TIMEOUT',
        error: 'Leak review queue lookup timed out. Please retry shortly.',
        dueCount: 0,
        spots: [],
      });
    }
    reportApiError(err, req);
    return res.status(500).json({ success: false, error: 'Internal server error', dueCount: 0, spots: [] });
  }
}
