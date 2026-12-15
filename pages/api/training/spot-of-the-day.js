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

export const SPOT_CACHE_TTL_MS = 15 * 60 * 1000;
export const SPOT_DB_TIMEOUT_MS = 5_000;
const TOP_CANDIDATE_BATCH_SIZE = 5;
let _spotCache = null; // { dateCST, at, payload }
let _spotInFlight = null;

function rankRendezvousItems(dateCST, items, keyFn) {
  return [...items]
    .map((item) => {
      const key = String(keyFn(item) || '');
      return { item, key, weight: hashString(`${dateCST}:${key}`) };
    })
    .sort((a, b) => (b.weight - a.weight) || a.key.localeCompare(b.key))
    .map((entry) => entry.item);
}

function selectRendezvousItem(dateCST, items, keyFn) {
  return rankRendezvousItems(dateCST, items, keyFn)[0] || null;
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
    const now = Date.now();
    if (_spotCache && _spotCache.dateCST === dateCST && (now - _spotCache.at) < SPOT_CACHE_TTL_MS) {
      res.setHeader('X-Spot-Cache', 'HIT');
      res.setHeader('Cache-Control', 'public, s-maxage=900, stale-while-revalidate=3600');
      if (typeof res.removeHeader === 'function') res.removeHeader('Vary');
      return res.status(200).json(_spotCache.payload);
    }

    let payload = null;
    let usedFallback = false;
    let fallbackReason = null;

    const VALIDATED_INDEX_BUCKETS = [
      { gameType: 'gto_v31_cash', stackDepth: 80 },
      { gameType: 'gto_v31_tourney_icm', stackDepth: 40 },
      { gameType: 'gto_v31_spin', stackDepth: 20 },
      { gameType: 'gto_v31_tourney_icm', stackDepth: 80 },
      { gameType: 'gto_v31_training_cash', stackDepth: 100 },
    ];

    const loadDailySpot = async () => {
      const supabase = getSupabase();
      // Step 1: Query leading columns of partial B-tree index idx_solved_spots_gold_type_stack_hash
      // ((game_type, stack_depth, scenario_hash) WHERE quality_status = 'validated')
      // Avoids LIKE 'v31:%' full sequential scans (~4ms vs ~8,300ms cold start).
      const bucket = selectRendezvousItem(
        dateCST,
        VALIDATED_INDEX_BUCKETS,
        (b) => `${b.gameType}:${b.stackDepth}`,
      ) || VALIDATED_INDEX_BUCKETS[0];

      const { data: metaRows, error: metaError } = await supabase
        .from('solved_spots_gold')
        .select('id, scenario_hash')
        .eq('quality_status', 'validated')
        .eq('game_type', bucket.gameType)
        .eq('stack_depth', bucket.stackDepth)
        .order('scenario_hash', { ascending: true })
        .limit(200);

      if (metaError) {
        reportApiError(metaError, req);
        console.warn('[SpotOfTheDay] Solver metadata query failed:', metaError?.message || metaError);
        return null;
      }
      if (!Array.isArray(metaRows) || metaRows.length === 0) return null;

      // Step 2: Deterministic Rendezvous (HRW) ranking on lightweight metadata
      const ranked = rankRendezvousItems(dateCST, metaRows.filter((r) => r?.id), (r) => r.scenario_hash || r.id);
      if (ranked.length === 0) return null;

      // Step 3: Hydrate full strategy_matrix_v2 only for the top ranked candidates
      const topBatch = ranked.slice(0, TOP_CANDIDATE_BATCH_SIZE);
      const topIds = topBatch.map((r) => r.id);
      const { data: fullRows, error: fullError } = await supabase
        .from('solved_spots_gold')
        .select('id, game_type, stack_depth, street, scenario_hash, strategy_matrix_v2, solver_version, solver_binary_checksum, machine_id, pipeline_commit, manifest_version, manifest_checksum, source_artifact_checksum, quality_status, audited_at')
        .in('id', topIds.slice(0, TOP_CANDIDATE_BATCH_SIZE));

      if (fullError) {
        reportApiError(fullError, req);
        console.warn('[SpotOfTheDay] Solver hydration query failed:', fullError?.message || fullError);
        return null;
      }

      const byId = new Map((fullRows || []).map((row) => [row.id, row]));
      for (const candidate of topBatch) {
        const row = byId.get(candidate.id);
        if (!row) continue;
        const read = readPioV31Spot(row);
        if (
          read.ok
          && Array.isArray(read.spot?.servingBlockers)
          && read.spot.servingBlockers.length === 0
        ) {
          return formatSpotPayload(dateCST, row);
        }
      }
      return null;
    };

    try {
      if (!_spotInFlight || _spotInFlight.dateCST !== dateCST) {
        const promise = loadDailySpot().finally(() => {
          if (_spotInFlight?.promise === promise) _spotInFlight = null;
        });
        _spotInFlight = { dateCST, promise };
      }
      let timeoutHandle = null;
      const timeoutPromise = new Promise((_, reject) => {
        timeoutHandle = setTimeout(() => {
          const timeoutErr = new Error('SPOT_DB_TIMEOUT');
          timeoutErr.code = 'SPOT_DB_TIMEOUT';
          reject(timeoutErr);
        }, SPOT_DB_TIMEOUT_MS);
      });
      try {
        payload = await Promise.race([_spotInFlight.promise, timeoutPromise]);
      } finally {
        if (timeoutHandle) clearTimeout(timeoutHandle);
      }
      if (payload) {
        _spotCache = { dateCST, at: Date.now(), payload };
      }
    } catch (dbErr) {
      if (dbErr?.code === 'SPOT_DB_TIMEOUT') {
        fallbackReason = 'timeout';
      } else {
        reportApiError(dbErr, req);
      }
      console.warn('[SpotOfTheDay] Falling back to deterministic catalog summary:', dbErr?.message || dbErr);
    }

    if (!payload) {
      usedFallback = true;
      if (!fallbackReason) fallbackReason = 'empty';
      payload = buildFallbackPayload(dateCST);
    }

    res.setHeader('X-Spot-Cache', 'MISS');
    if (fallbackReason) {
      res.setHeader('X-Spot-Fallback', fallbackReason);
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
