/**
 * GET /api/training/nodelock-diff
 * -----------------------------------------------------------------------------
 * Side-by-side Equilibrium vs. Node-Locked Exploit Diff API powered directly
 * by provenance-sealed PioSOLVER 3.8.0 nodes in `public.solved_spots_gold`:
 *   - `gto_v31_training_nodelock` (5 archetypes: IP Over-C-Bet, OOP Over-Fold,
 *     Live $1/$3 Calling Station, Live OMC Nit, Live Splashy Whale)
 *   - paired against exact zero-rake equilibrium 100 BB BTN vs BB SRP nodes
 *     on matching flops (`gto_v31_training_cash`).
 */

import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { withTiming, withTrainingQueryTimeout } from '../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { readPioV31Spot } from '../../../src/lib/training/pioV31Spot.mjs';
import { buildPioV31RangeMatrix } from '../../../src/lib/training/pioV31WhyEngine.mjs';

let _supabase = null;
let _cache = null;
let _cacheAt = 0;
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

function summarizeFamilies(matrix) {
  const fam = { bet: 0, raise: 0, call: 0, check: 0, fold: 0 };
  for (const a of matrix.actions || []) {
    if (a.family === 'bet' || a.family === 'all_in') fam.bet += a.frequencyPct;
    else if (a.family === 'raise') fam.raise += a.frequencyPct;
    else if (a.family === 'call') fam.call += a.frequencyPct;
    else if (a.family === 'check') fam.check += a.frequencyPct;
    else if (a.family === 'fold') fam.fold += a.frequencyPct;
  }
  return {
    betPct: +fam.bet.toFixed(1),
    raisePct: +fam.raise.toFixed(1),
    callPct: +fam.call.toFixed(1),
    checkPct: +fam.check.toFixed(1),
    foldPct: +fam.fold.toFixed(1),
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

    if (_cache && Date.now() - _cacheAt < TTL_MS) {
      res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
      if (typeof res.removeHeader === 'function') res.removeHeader('Vary');
      return res.status(200).json(_cache);
    }

    const supabase = getSupabase();
    const [nlRes, eqRes] = await withTrainingQueryTimeout(
      Promise.all([
        supabase
          .from('solved_spots_gold')
          .select('id, scenario_hash, game_type, stack_depth, street, strategy_matrix_v2, manifest_checksum, solver_version, machine_id, quality_status')
          .eq('game_type', 'gto_v31_training_nodelock')
          .eq('quality_status', 'validated')
          .limit(300),
        supabase
          .from('solved_spots_gold')
          .select('id, scenario_hash, game_type, stack_depth, street, strategy_matrix_v2, manifest_checksum, solver_version, machine_id, quality_status')
          .eq('game_type', 'gto_v31_training_cash')
          .eq('quality_status', 'validated')
          .eq('stack_depth', 100)
          .like('scenario_hash', 'v31:training-wave2-pio380-20261201:overbet100_btn_bb_%')
          .limit(220),
      ]),
      6_500,
      'TRAINING_NODELOCK_DIFF_TIMEOUT',
    );

    if (nlRes.error || eqRes.error) {
      reportApiError(nlRes.error || eqRes.error, req);
      res.setHeader('Cache-Control', 'no-store');
      return res.status(503).json({ success: false, error: 'Node-lock database temporarily unavailable' });
    }

    // Index equilibrium nodes by board + heroPosition + street for exact apples-to-apples pairing
    const eqByKey = new Map();
    for (const row of eqRes.data || []) {
      const read = readPioV31Spot(row);
      if (!read.ok) continue;
      const matrix = buildPioV31RangeMatrix(read);
      if (!matrix) continue;
      const key = `${read.spot.board.join('')}|${read.spot.heroPosition}|${read.spot.street}`;
      if (!eqByKey.has(key)) {
        eqByKey.set(key, {
          artifactId: row.id,
          board: read.spot.board.join(' '),
          families: summarizeFamilies(matrix),
          grid: matrix.legacyGrid,
        });
      }
    }

    const byProfile = new Map();
    for (const row of nlRes.data || []) {
      const read = readPioV31Spot(row);
      if (!read.ok) continue;
      const matrix = buildPioV31RangeMatrix(read);
      if (!matrix) continue;
      const ctx = read.node.node_context || {};
      const profileId = ctx.nodelock_profile || 'custom_nodelock';
      const summary = ctx.nodelock_summary || profileId;
      const key = `${read.spot.board.join('')}|${read.spot.heroPosition}|${read.spot.street}`;
      const eq = eqByKey.get(key) || null;
      const nlFam = summarizeFamilies(matrix);

      let entry = byProfile.get(profileId);
      if (!entry) {
        entry = {
          profileId,
          summary,
          nodesAnalyzed: 0,
          pairedEqNodes: 0,
          agg: { bet: 0, raise: 0, call: 0, check: 0, fold: 0 },
          eqAgg: { bet: 0, raise: 0, call: 0, check: 0, fold: 0 },
          samples: [],
        };
        byProfile.set(profileId, entry);
      }
      entry.nodesAnalyzed += 1;
      entry.agg.bet += nlFam.betPct;
      entry.agg.raise += nlFam.raisePct;
      entry.agg.call += nlFam.callPct;
      entry.agg.check += nlFam.checkPct;
      entry.agg.fold += nlFam.foldPct;

      if (eq) {
        entry.pairedEqNodes += 1;
        entry.eqAgg.bet += eq.families.betPct;
        entry.eqAgg.raise += eq.families.raisePct;
        entry.eqAgg.call += eq.families.callPct;
        entry.eqAgg.check += eq.families.checkPct;
        entry.eqAgg.fold += eq.families.foldPct;
      }

      if (entry.samples.length < 4 && read.spot.street === 'flop') {
        // Compute top shifting hand classes between node-locked and equilibrium
        const topShifts = [];
        if (eq?.grid) {
          for (const [cls, nlCell] of Object.entries(matrix.legacyGrid)) {
            const eqCell = eq.grid[cls];
            if (!eqCell) continue;
            // legacyGrid.raise already sums (raise + bet + all_in) — do NOT add nlCell.bet again!
            const nlAgg = Number(nlCell.raise || 0);
            const eqAgg = Number(eqCell.raise || 0);
            const deltaAgg = +(nlAgg - eqAgg).toFixed(1);
            if (Math.abs(deltaAgg) >= 15) {
              topShifts.push({
                handClass: cls,
                nodelockAggPct: +nlAgg.toFixed(1),
                equilibriumAggPct: +eqAgg.toFixed(1),
                deltaAggPct: deltaAgg,
                nodelockEvBb: nlCell.ev,
              });
            }
          }
          topShifts.sort((a, b) => Math.abs(b.deltaAggPct) - Math.abs(a.deltaAggPct));
        }
        entry.samples.push({
          artifactId: row.id,
          eqArtifactId: eq?.artifactId || null,
          board: read.spot.board.join(' '),
          heroPosition: read.spot.heroPosition,
          street: read.spot.street,
          nodelock: nlFam,
          equilibrium: eq?.families || null,
          topShifts: topShifts.slice(0, 8),
        });
      }
    }

    const profiles = [...byProfile.values()].map((p) => {
      const n = Math.max(1, p.nodesAnalyzed);
      const ne = Math.max(1, p.pairedEqNodes);
      const nlAvg = {
        betPct: +(p.agg.bet / n).toFixed(1),
        raisePct: +(p.agg.raise / n).toFixed(1),
        callPct: +(p.agg.call / n).toFixed(1),
        checkPct: +(p.agg.check / n).toFixed(1),
        foldPct: +(p.agg.fold / n).toFixed(1),
      };
      const eqAvg = p.pairedEqNodes > 0 ? {
        betPct: +(p.eqAgg.bet / ne).toFixed(1),
        raisePct: +(p.eqAgg.raise / ne).toFixed(1),
        callPct: +(p.eqAgg.call / ne).toFixed(1),
        checkPct: +(p.eqAgg.check / ne).toFixed(1),
        foldPct: +(p.eqAgg.fold / ne).toFixed(1),
      } : null;
      return {
        profileId: p.profileId,
        summary: p.summary,
        nodesAnalyzed: p.nodesAnalyzed,
        pairedEqNodes: p.pairedEqNodes,
        nodelock: nlAvg,
        equilibrium: eqAvg,
        deltaBetPct: eqAvg ? +(nlAvg.betPct - eqAvg.betPct).toFixed(1) : null,
        deltaRaisePct: eqAvg ? +(nlAvg.raisePct - eqAvg.raisePct).toFixed(1) : null,
        deltaFoldPct: eqAvg ? +(nlAvg.foldPct - eqAvg.foldPct).toFixed(1) : null,
        samples: p.samples,
      };
    });

    const payload = {
      success: true,
      authority: 'SOLVER_EXACT',
      solverVersion: 'PioSOLVER 3.8.0',
      totalNodelockNodes: (nlRes.data || []).length,
      totalEquilibriumNodes: (eqRes.data || []).length,
      profiles,
    };

    _cache = payload;
    _cacheAt = Date.now();
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    if (typeof res.removeHeader === 'function') res.removeHeader('Vary');
    return res.status(200).json(payload);
  } catch (err) {
    if (err?.code === 'TRAINING_NODELOCK_DIFF_TIMEOUT') {
      return res.status(503).json({
        success: false,
        code: 'TRAINING_NODELOCK_DIFF_TIMEOUT',
        error: 'Node-lock diff lookup timed out. Please retry shortly.',
      });
    }
    reportApiError(err, req);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
