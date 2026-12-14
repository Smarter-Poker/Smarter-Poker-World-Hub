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
import { readPioV31Spot } from '../../../src/lib/training/pioV31Spot.mjs';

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

function hashString(input) {
  let hash = 2166136261;
  const text = String(input || '');
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function selectRendezvousItem(dateCST, items, keyFn) {
  let best = null;
  let bestWeight = -1;
  let bestKey = '';
  for (const item of items) {
    const key = String(keyFn(item) || '');
    const weight = hashString(`${dateCST}:${key}`);
    if (weight > bestWeight || (weight === bestWeight && key < bestKey)) {
      bestWeight = weight;
      best = item;
      bestKey = key;
    }
  }
  return best;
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
  const pick = selectRendezvousItem(dateCST, DETERMINISTIC_FALLBACK_SPOTS, (s) => s.spotId) || DETERMINISTIC_FALLBACK_SPOTS[0];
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
    withTiming(res);

    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }

    if (!applyRateLimit(req, res, LIMITS.read)) return;

    const dateCST = getTodayCST();
    let payload = null;
    let usedFallback = false;

    try {
      const supabase = getSupabase();
      const { data, error } = await supabase
        .from('solved_spots_gold')
        .select('id, game_type, stack_depth, street, scenario_hash, strategy_matrix_v2, solver_version, solver_binary_checksum, machine_id, pipeline_commit, manifest_version, manifest_checksum, source_artifact_checksum, quality_status, audited_at')
        .eq('quality_status', 'validated')
        .like('scenario_hash', 'v31:%')
        .order('scenario_hash', { ascending: true })
        .limit(200);

      if (error) {
        reportApiError(error, req);
        console.warn('[SpotOfTheDay] Solver store query failed:', error?.message || error);
      } else if (Array.isArray(data) && data.length > 0) {
        const validatedPool = data.filter((row) => {
          if (!row?.id) return false;
          const read = readPioV31Spot(row);
          return Boolean(
            read.ok
            && Array.isArray(read.spot?.servingBlockers)
            && read.spot.servingBlockers.length === 0,
          );
        });
        if (validatedPool.length > 0) {
          const chosen = selectRendezvousItem(dateCST, validatedPool, (row) => row.scenario_hash || row.id);
          if (chosen) {
            payload = formatSpotPayload(dateCST, chosen);
          }
        }
      }
    } catch (dbErr) {
      reportApiError(dbErr, req);
      console.warn('[SpotOfTheDay] Falling back to deterministic catalog summary:', dbErr?.message || dbErr);
    }

    if (!payload) {
      usedFallback = true;
      payload = buildFallbackPayload(dateCST);
    }

    res.setHeader(
      'Cache-Control',
      usedFallback
        ? 'public, s-maxage=30, stale-while-revalidate=60'
        : 'public, s-maxage=900, stale-while-revalidate=3600',
    );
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
