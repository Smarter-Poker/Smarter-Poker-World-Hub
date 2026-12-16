/**
 * GET /api/training/pushfold-chart-library
 * -----------------------------------------------------------------------------
 * Serves live audited Nash Push/Fold & PKO charts directly from
 * `public.memory_charts_gold` (9-Max BBA, 6-Max BBA, 6-Max PKO BBA, 3-Max BBA).
 * Public read-only reference library (same chart for every viewer).
 */

import { chartReferenceMatrix, chartJamOpenerSeat } from '../../../src/lib/training/chartHandMix.mjs';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { sanitizeParam, withTiming, withTrainingQueryTimeout } from '../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { AUDITED_TOURNAMENT_CHART_GAME_TYPES } from '../../../src/lib/training/cacheContract.mjs';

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
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }
    if (!applyRateLimit(req, res, LIMITS.read)) return;

    const gameType = sanitizeParam(req.query.gameType, 48) || 'Tournament_9max_bba';
    if (!AUDITED_TOURNAMENT_CHART_GAME_TYPES.includes(gameType)) {
      return res.status(400).json({
        success: false,
        error: `Unsupported audited chart family: ${gameType}`,
        supportedGameTypes: AUDITED_TOURNAMENT_CHART_GAME_TYPES,
      });
    }

    let stackDepth = null;
    if (req.query.stackDepth !== undefined && req.query.stackDepth !== '') {
      const rawStack = String(req.query.stackDepth).trim();
      const parsedStack = Number(rawStack);
      if (!/^\d+$/.test(rawStack) || !Number.isInteger(parsedStack) || parsedStack < 2 || parsedStack > 40) {
        return res.status(400).json({
          success: false,
          error: 'stackDepth must be an integer between 2 and 40',
        });
      }
      stackDepth = parsedStack;
    }
    const heroPosition = sanitizeParam(req.query.heroPosition, 16) || null;
    const villainAction = sanitizeParam(req.query.villainAction, 32) || null;

    const supabase = getSupabase();
    let query = supabase
      .from('memory_charts_gold')
      .select('chart_id, game_type, stack_depth, hero_position, villain_action, hand_matrix')
      .eq('game_type', gameType)
      .order('stack_depth', { ascending: true })
      .order('hero_position', { ascending: true })
      .limit(100);

    if (Number.isInteger(stackDepth) && stackDepth >= 2 && stackDepth <= 40) {
      query = query.eq('stack_depth', stackDepth);
    }
    if (heroPosition) query = query.eq('hero_position', heroPosition.toUpperCase());
    if (villainAction) query = query.eq('villain_action', villainAction);

    const { data, error } = await withTrainingQueryTimeout(
      query,
      6_500,
      'TRAINING_PUSHFOLD_CHART_TIMEOUT',
    );
    if (error) {
      reportApiError(error, req);
      return res.status(503).json({ success: false, error: 'Chart library temporarily unavailable' });
    }

    if (typeof res.removeHeader === 'function') res.removeHeader('Vary');
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    return res.status(200).json({
      success: true,
      authority: 'CHART_AUDITED',
      gameType,
      supportedGameTypes: AUDITED_TOURNAMENT_CHART_GAME_TYPES,
      count: (data || []).length,
      charts: (data || []).map(row => ({
        ...row,
        hand_matrix: chartReferenceMatrix(row.hand_matrix, chartJamOpenerSeat(row.villain_action) !== null, row.game_type),
      })),
    });
  } catch (err) {
    if (err?.code === 'TRAINING_PUSHFOLD_CHART_TIMEOUT') {
      return res.status(503).json({
        success: false,
        code: 'TRAINING_PUSHFOLD_CHART_TIMEOUT',
        error: 'Push/fold chart library lookup timed out. Please retry shortly.',
      });
    }
    reportApiError(err, req);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
