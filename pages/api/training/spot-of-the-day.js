/**
 * GET /api/training/spot-of-the-day
 * -----------------------------------------------------------------------------
 * Deterministic daily featured PioSOLVER V31 Spot Of The Day anchored to
 * America/Chicago (`getTodayCST`). Public read-only endpoint with edge CDN
 * caching and a deterministic verified catalog fallback.
 */

import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { withTiming } from '../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { getTodayCST } from '../../../src/lib/trivia/getTodayCST';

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

function attachServerTiming(res) {
  const start = Date.now();
  const apply = () => {
    if (!res.headersSent && typeof res.setHeader === 'function') {
      res.setHeader('Server-Timing', `app;dur=${Date.now() - start}`);
    }
  };
  if (typeof res?.json === 'function') {
    const origJson = res.json.bind(res);
    res.json = (...args) => {
      apply();
      return origJson(...args);
    };
  }
  if (typeof res?.end === 'function') {
    const origEnd = res.end.bind(res);
    res.end = (...args) => {
      apply();
      return origEnd(...args);
    };
  }
}

function hashString(input) {
  let hash = 2166136261;
  const text = String(input || '');
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function parseBoardCards(rawBoard) {
  if (Array.isArray(rawBoard)) return rawBoard.filter((c) => typeof c === 'string');
  const matches = String(rawBoard || '').match(/[2-9TJQKA][shdc]/gi);
  return matches || [];
}

function titleStreet(street) {
  const s = String(street || 'flop').toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function arenaGameForType(gameType) {
  const gt = String(gameType || '').toLowerCase();
  if (gt.includes('icm')) return 'mtt-010';
  if (gt.includes('mtt')) return 'mtt-003';
  if (gt.includes('spin')) return 'spins-003';
  if (gt.includes('live')) return 'cash-009';
  return 'cash-002';
}

const DETERMINISTIC_FALLBACK_SPOTS = Object.freeze([
  Object.freeze({
    spotId: 'catalog-cash-002-btn-bb-100bb',
    gameType: 'gto_v31_training_cash',
    stackDepth: 100,
    street: 'flop',
    board: ['As', 'Kd', '7c'],
    heroPosition: 'BTN',
    villainPosition: 'BB',
    potBb: 6.5,
    arenaGameId: 'cash-002',
  }),
  Object.freeze({
    spotId: 'catalog-mtt-003-co-bb-40bb',
    gameType: 'gto_v31_training_mtt',
    stackDepth: 40,
    street: 'flop',
    board: ['Qs', 'Jh', '4d'],
    heroPosition: 'CO',
    villainPosition: 'BB',
    potBb: 5.5,
    arenaGameId: 'mtt-003',
  }),
  Object.freeze({
    spotId: 'catalog-cash-007-sb-btn-100bb',
    gameType: 'gto_v31_training_cash',
    stackDepth: 100,
    street: 'turn',
    board: ['Kh', '9s', '5s', '2d'],
    heroPosition: 'SB',
    villainPosition: 'BTN',
    potBb: 18.0,
    arenaGameId: 'cash-007',
  }),
]);

function formatSpotPayload(dateCST, row) {
  const node = row?.strategy_matrix_v2?.nodes?.[0] || null;
  const state = node?.complete_public_state || null;
  const ctx = node?.node_context || null;

  const board = parseBoardCards(state?.board || row?.strategy_matrix_v2?.board);
  const heroPosition = String(ctx?.hero_position || row?.strategy_matrix_v2?.position || 'BTN').toUpperCase();
  const villainPosition = String(ctx?.opponent_position || (heroPosition === 'BB' ? 'BTN' : 'BB')).toUpperCase();
  const cpb = Number(state?.chips_per_bb) || 100;
  const potBb = Number.isFinite(Number(state?.pot_chips))
    ? Math.round((Number(state.pot_chips) / cpb) * 100) / 100
    : (Number.isFinite(Number(row?.strategy_matrix_v2?.pot_bb))
      ? Number(row.strategy_matrix_v2.pot_bb)
      : 6.5);
  const street = String(state?.street || row?.street || 'flop').toLowerCase();
  const stackDepth = Number(row?.stack_depth) || 100;
  const gameType = String(row?.game_type || 'gto_v31_training_cash');
  const arenaGameId = arenaGameForType(gameType);
  const boardDisplay = board.length > 0 ? board.join(' ') : 'Flop Texture';

  return {
    success: true,
    dateCST,
    spotId: row.id,
    gameType,
    stackDepth,
    street,
    board,
    heroPosition,
    villainPosition,
    potBb,
    spotLabUrl: `/hub/training/spot-lab?artifactId=${encodeURIComponent(row.id)}`,
    arenaDrillUrl: `/hub/training/arena/${encodeURIComponent(arenaGameId)}?artifactId=${encodeURIComponent(row.id)}`,
    headline: `${heroPosition} Vs ${villainPosition} ${stackDepth}BB ${titleStreet(street)} On ${boardDisplay}`,
  };
}

function buildFallbackPayload(dateCST) {
  const pick = DETERMINISTIC_FALLBACK_SPOTS[hashString(dateCST) % DETERMINISTIC_FALLBACK_SPOTS.length];
  return {
    success: true,
    dateCST,
    spotId: pick.spotId,
    gameType: pick.gameType,
    stackDepth: pick.stackDepth,
    street: pick.street,
    board: pick.board,
    heroPosition: pick.heroPosition,
    villainPosition: pick.villainPosition,
    potBb: pick.potBb,
    spotLabUrl: '/hub/training/spot-lab',
    arenaDrillUrl: `/hub/training/arena/${encodeURIComponent(pick.arenaGameId)}`,
    headline: `${pick.heroPosition} Vs ${pick.villainPosition} ${pick.stackDepth}BB ${titleStreet(pick.street)} On ${pick.board.join(' ')}`,
  };
}

export default async function handler(req, res) {
  try {
    if (typeof res?.end === 'function') withTiming(res);
    attachServerTiming(res);

    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }

    if (!applyRateLimit(req, res, LIMITS.read)) return;

    const dateCST = getTodayCST();
    let payload = null;

    try {
      const supabase = getSupabase();
      const { data, error } = await supabase
        .from('solved_spots_gold')
        .select('id, game_type, stack_depth, street, scenario_hash, strategy_matrix_v2')
        .eq('quality_status', 'validated')
        .like('scenario_hash', 'v31:%')
        .order('scenario_hash', { ascending: true })
        .limit(200);

      if (!error && Array.isArray(data) && data.length > 0) {
        const usable = data.filter(
          (row) => row && row.id && row.strategy_matrix_v2?.nodes?.[0]?.complete_public_state?.board,
        );
        const pool = usable.length > 0 ? usable : data;
        const chosen = pool[hashString(dateCST) % pool.length];
        if (chosen) {
          payload = formatSpotPayload(dateCST, chosen);
        }
      }
    } catch (dbErr) {
      payload = buildFallbackPayload(dateCST);
      console.warn('[SpotOfTheDay] Falling back to deterministic catalog summary:', dbErr?.message || dbErr);
    }

    if (!payload) {
      payload = buildFallbackPayload(dateCST);
    }

    res.setHeader('Cache-Control', 'public, s-maxage=900, stale-while-revalidate=3600');
    if (typeof res.removeHeader === 'function') res.removeHeader('Vary');
    return res.status(200).json(payload);
  } catch (err) {
    try {
      reportApiError(err, req);
    } catch (_reportError) {
      const msg = _reportError?.message || String(_reportError);
      console.warn('[SpotOfTheDay] Error reporting failed:', msg);
    }
    console.warn('[SpotOfTheDay] Unhandled error:', err?.message || err);
    if (!res.headersSent) {
      return res.status(500).json({ success: false, error: 'Internal server error' });
    }
  }
}
