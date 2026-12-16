/**
 * GET / POST /api/training/custom-solve-queue
 * -----------------------------------------------------------------------------
 * VIP On-Demand M1/M2 PioSOLVER 3.8.0 Custom Solve Queue.
 * Authenticated users can inspect their queued/completed custom solve requests
 * or submit an unsolved postflop spot for M1/M2 PioSOLVER 3.8.0 processing.
 * Every completed solve is stored permanently in `public.solved_spots_gold`,
 * compounding the global solver library for all players.
 */

import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { sanitizeParam, withTiming, withTrainingQueryTimeout } from '../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../src/lib/apiErrorHandler';

const VALID_POSITIONS = new Set(['UTG', 'LJ', 'MP', 'HJ', 'CO', 'BTN', 'SB', 'BB']);
const VALID_POT_TYPES = new Set(['srp', '3bet', '4bet', 'straddle']);
const CARD_RE = /^[2-9TJQKA][cdhs]$/;
const MAX_PENDING_PER_USER = 5;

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

    if (req.method !== 'GET' && req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }
    if (!applyRateLimit(req, res, req.method === 'POST' ? LIMITS.write : LIMITS.read)) return;

    const supabase = getSupabase();
    const { user, status: authStatus } = await getServerUserWithFallback(req, supabase);
    if (!user?.id) {
      return res.status(authStatus === 503 ? 503 : 401).json({
        success: false,
        error: authStatus === 503 ? 'Authentication service temporarily unavailable' : 'Authentication required',
      });
    }

    if (req.method === 'GET') {
      const { data, error } = await withTrainingQueryTimeout(
        supabase
          .from('training_custom_solve_queue')
          .select('id, hero_position, villain_position, stack_depth, pot_type, board_cards, rake_pct, rake_cap_bb, status, result_artifact_id, error_message, created_at, completed_at')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false })
          .limit(20),
        6_500,
        'TRAINING_CUSTOM_SOLVE_TIMEOUT',
      );

      if (error) {
        reportApiError(error, req);
        return res.status(503).json({ success: false, error: 'Solve queue temporarily unavailable' });
      }
      const rows = data || [];
      return res.status(200).json({
        success: true,
        requests: rows,
        jobs: rows,
      });
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const heroPosition = sanitizeParam(body.heroPosition, 8).toUpperCase();
    const villainPosition = sanitizeParam(body.villainPosition, 8).toUpperCase();
    const stackDepth = Number.parseInt(String(body.stackDepth || '100'), 10);
    const potType = sanitizeParam(body.potType, 16).toLowerCase() || 'srp';
    const rawBoard = Array.isArray(body.boardCards || body.board) ? (body.boardCards || body.board) : [];
    const boardCards = rawBoard.map((c) => String(c || '').trim()).filter(Boolean);
    const rawRakePct = body.rakePct === undefined || body.rakePct === null || body.rakePct === '' ? 0 : Number(body.rakePct);
    const rawRakeCapBb = body.rakeCapBb === undefined || body.rakeCapBb === null || body.rakeCapBb === '' ? 0 : Number(body.rakeCapBb);
    if (!Number.isFinite(rawRakePct) || rawRakePct < 0 || rawRakePct > 0.1) {
      return res.status(400).json({ success: false, error: 'rakePct must be a finite number between 0 and 0.1' });
    }
    if (!Number.isFinite(rawRakeCapBb) || rawRakeCapBb < 0 || rawRakeCapBb > 10) {
      return res.status(400).json({ success: false, error: 'rakeCapBb must be a finite number between 0 and 10' });
    }
    const rakePct = rawRakePct;
    const rakeCapBb = rawRakeCapBb;

    if (!VALID_POSITIONS.has(heroPosition) || !VALID_POSITIONS.has(villainPosition) || heroPosition === villainPosition) {
      return res.status(400).json({ success: false, error: 'Distinct valid heroPosition and villainPosition are required' });
    }
    if (!Number.isInteger(stackDepth) || stackDepth < 10 || stackDepth > 300) {
      return res.status(400).json({ success: false, error: 'stackDepth must be between 10 and 300 BB' });
    }
    if (!VALID_POT_TYPES.has(potType)) {
      return res.status(400).json({ success: false, error: 'Unsupported potType' });
    }
    if (boardCards.length < 3 || boardCards.length > 5 || boardCards.some((c) => !CARD_RE.test(c)) || new Set(boardCards).size !== boardCards.length) {
      return res.status(400).json({ success: false, error: 'Provide 3 to 5 unique valid board cards (e.g. As, Kd, 7c)' });
    }

    const { count: pendingCount, error: countErr } = await supabase
      .from('training_custom_solve_queue')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .in('status', ['queued', 'running']);

    if (countErr) {
      reportApiError(countErr, req);
      return res.status(503).json({ success: false, error: 'Solve queue temporarily unavailable' });
    }
    if ((pendingCount || 0) >= MAX_PENDING_PER_USER) {
      return res.status(429).json({
        success: false,
        error: `You already have ${pendingCount} active custom solves queued (max ${MAX_PENDING_PER_USER}).`,
      });
    }

    const { data: inserted, error: insertErr } = await supabase
      .from('training_custom_solve_queue')
      .insert({
        user_id: user.id,
        hero_position: heroPosition,
        villain_position: villainPosition,
        stack_depth: stackDepth,
        pot_type: potType,
        board_cards: boardCards,
        rake_pct: rakePct,
        rake_cap_bb: rakeCapBb,
        status: 'queued',
      })
      .select('id, hero_position, villain_position, stack_depth, pot_type, board_cards, rake_pct, rake_cap_bb, status, created_at')
      .limit(1);

    if (insertErr) {
      reportApiError(insertErr, req);
      return res.status(503).json({ success: false, error: 'Failed to enqueue custom solve' });
    }

    return res.status(201).json({
      success: true,
      request: Array.isArray(inserted) ? inserted[0] : inserted,
      message: 'Spot queued for M1/M2 PioSOLVER 3.8.0 processing. Completed solves are sealed into the global solver catalog.',
    });
  } catch (err) {
    if (err?.code === 'TRAINING_CUSTOM_SOLVE_TIMEOUT') {
      return res.status(503).json({
        success: false,
        code: 'TRAINING_CUSTOM_SOLVE_TIMEOUT',
        error: 'Custom solve queue lookup timed out. Please retry shortly.',
      });
    }
    reportApiError(err, req);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
