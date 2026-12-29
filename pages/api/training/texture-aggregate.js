/**
 * GET /api/training/texture-aggregate
 * -----------------------------------------------------------------------------
 * Provenance-complete Board-Texture & Turn/River Runout Aggregate API powered
 * directly by validated PioSOLVER 3.8.0 artifacts in `public.solved_spots_gold`.
 * Computes aggregate Bet/Check/Raise/Call/Fold frequencies grouped by:
 *   1. Board Texture Class (High Dry, Paired, Monotone, Two-Tone, Connected)
 *   2. Turn/River Runout Rank (A..2) and Board-Shift Type (Overcard, Flush Card, Pairing Card, Brick)
 */

import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { sanitizeParam, withTiming, withTrainingQueryTimeout } from '../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { readPioV31Spot } from '../../../src/lib/training/pioV31Spot.mjs';
import { buildPioV31RangeMatrix } from '../../../src/lib/training/pioV31WhyEngine.mjs';

const ALLOWED_GAME_TYPES = new Set([
  'gto_v31_training_cash',
  'gto_v31_training_cash_raked',
  'gto_v31_training_cash_live',
  'gto_v31_training_mtt',
  'gto_v31_training_mtt_icm',
  'gto_v31_training_spin',
  'gto_v31_training_multistreet',
]);

let _supabase = null;
const _cache = new Map();
const TTL_MS = 5 * 60 * 1000;

function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error('Supabase server credentials are not configured');
    _supabase = createClient(url, key);
  }
  return _supabase;
}

const RANK_VAL = Object.fromEntries('23456789TJQKA'.split('').map((r, i) => [r, i]));

function classifyTexture(board) {
  if (!Array.isArray(board) || board.length < 3) return 'Other';
  const flop = board.slice(0, 3);
  const suits = new Set(flop.map((c) => c[1]));
  const ranks = flop.map((c) => RANK_VAL[c[0]] ?? 0).sort((a, b) => b - a);
  if (new Set(ranks).size < 3) return 'Paired';
  if (suits.size === 1) return 'Monotone';
  if (ranks[0] - ranks[2] <= 4) return 'Connected';
  if (ranks[0] >= 12 && suits.size === 3) return 'Ace-High Rainbow';
  if (suits.size === 2) return 'Two-Tone';
  return 'High Dry Rainbow';
}

function classifyRunoutShift(board) {
  if (!Array.isArray(board) || board.length < 4) return null;
  const prev = board.slice(0, board.length - 1);
  const next = board[board.length - 1];
  const nextRank = next[0];
  const nextSuit = next[1];
  const prevRanks = prev.map((c) => c[0]);
  const prevMax = Math.max(...prev.map((c) => RANK_VAL[c[0]] ?? 0));
  const sameSuitCount = prev.filter((c) => c[1] === nextSuit).length;
  if (prevRanks.includes(nextRank)) return 'Board-Pairing';
  if (sameSuitCount >= 2) return 'Flush-Completing';
  if ((RANK_VAL[nextRank] ?? 0) > prevMax) return 'Overcard';
  return 'Blank / Brick';
}

export default async function handler(req, res) {
  try {
    withTiming(res);
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }
    if (!applyRateLimit(req, res, LIMITS.read)) return;

    const gameType = sanitizeParam(req.query.gameType, 48) || 'gto_v31_training_cash';
    if (!ALLOWED_GAME_TYPES.has(gameType)) {
      return res.status(400).json({
        success: false,
        error: `Unsupported gameType: ${gameType}`,
        supportedGameTypes: [...ALLOWED_GAME_TYPES],
      });
    }

    const cached = _cache.get(gameType);
    if (cached && Date.now() - cached.at < TTL_MS) {
      res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
      if (typeof res.removeHeader === 'function') res.removeHeader('Vary');
      return res.status(200).json(cached.payload);
    }

    const supabase = getSupabase();
    const byTexture = new Map();
    const byRunoutType = new Map();
    const byRunoutRank = new Map();
    let analyzedNodes = 0;

    const addTo = (map, key, fam) => {
      const cur = map.get(key) || { key, spots: 0, bet: 0, raise: 0, call: 0, check: 0, fold: 0 };
      cur.spots += 1;
      cur.bet += fam.bet;
      cur.raise += fam.raise;
      cur.call += fam.call;
      cur.check += fam.check;
      cur.fold += fam.fold;
      map.set(key, cur);
    };

    {
      const { data, error } = await withTrainingQueryTimeout(
        supabase
          .from('solved_spots_gold')
          .select('id, scenario_hash, game_type, stack_depth, street, strategy_matrix_v2, manifest_checksum, solver_version, quality_status')
          .eq('game_type', gameType)
          .eq('quality_status', 'validated')
          .order('scenario_hash', { ascending: true })
          .limit(350),
        6_500,
        'TRAINING_TEXTURE_AGGREGATE_TIMEOUT',
      );

      if (error) {
        reportApiError(error, req);
        return res.status(503).json({ success: false, error: 'Aggregate solver store temporarily unavailable' });
      }

      for (const row of data || []) {
        const read = readPioV31Spot(row);
        if (!read.ok) continue;
        const matrix = buildPioV31RangeMatrix(read);
        if (!matrix) continue;
        analyzedNodes += 1;

        const fam = { bet: 0, raise: 0, call: 0, check: 0, fold: 0 };
        for (const a of matrix.actions) {
          if (a.family === 'bet' || a.family === 'all_in') fam.bet += a.frequencyPct;
          else if (a.family === 'raise') fam.raise += a.frequencyPct;
          else if (a.family === 'call') fam.call += a.frequencyPct;
          else if (a.family === 'check') fam.check += a.frequencyPct;
          else if (a.family === 'fold') fam.fold += a.frequencyPct;
        }

        if (read.spot.street === 'flop') {
          addTo(byTexture, classifyTexture(read.spot.board), fam);
        } else {
          const shift = classifyRunoutShift(read.spot.board);
          if (shift) addTo(byRunoutType, shift, fam);
          const runoutCard = read.spot.board[read.spot.board.length - 1];
          if (runoutCard) addTo(byRunoutRank, runoutCard[0], fam);
        }
      }
    }

    const finalize = (map) => [...map.values()].map((b) => ({
      key: b.key,
      spots: b.spots,
      betPct: +(b.bet / b.spots).toFixed(1),
      raisePct: +(b.raise / b.spots).toFixed(1),
      callPct: +(b.call / b.spots).toFixed(1),
      checkPct: +(b.check / b.spots).toFixed(1),
      foldPct: +(b.fold / b.spots).toFixed(1),
    }));

    const payload = {
      success: true,
      authority: 'SOLVER_EXACT',
      solverVersion: 'PioSOLVER 3.8.0',
      gameType,
      supportedGameTypes: [...ALLOWED_GAME_TYPES],
      analyzedNodes,
      textures: finalize(byTexture).sort((a, b) => b.betPct - a.betPct),
      runoutShifts: finalize(byRunoutType).sort((a, b) => b.betPct - a.betPct),
      runoutRanks: finalize(byRunoutRank).sort((a, b) => (RANK_VAL[b.key] ?? 0) - (RANK_VAL[a.key] ?? 0)),
    };

    if (analyzedNodes > 0) {
      _cache.set(gameType, { at: Date.now(), payload });
      res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
    } else {
      res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=60');
    }
    if (typeof res.removeHeader === 'function') res.removeHeader('Vary');
    return res.status(200).json(payload);
  } catch (err) {
    if (err?.code === 'TRAINING_TEXTURE_AGGREGATE_TIMEOUT') {
      return res.status(503).json({
        success: false,
        code: 'TRAINING_TEXTURE_AGGREGATE_TIMEOUT',
        error: 'Texture aggregate lookup timed out. Please retry shortly.',
      });
    }
    reportApiError(err, req);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
