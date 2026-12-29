/**
 * GET /api/training/rake-comparison
 * -----------------------------------------------------------------------------
 * Computes real PioSOLVER 3.8.0 rake-impact comparisons directly from
 * `public.solved_spots_gold` (`gto_v31_training_cash_raked` 5% rake, 2 BB cap)
 * paired against matching zero-rake 6-Max 100 BB cash solves (`gto_v31_cash`).
 */

import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { withTiming, withTrainingQueryTimeout } from '../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { readPioV31Spot } from '../../../src/lib/training/pioV31Spot.mjs';
import { buildPioV31RangeMatrix } from '../../../src/lib/training/pioV31WhyEngine.mjs';

let _supabase = null;
let _cachedPayload = null;
let _cachedAt = 0;
const CACHE_TTL_MS = 5 * 60 * 1000;

function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error('Supabase server credentials are not configured');
    _supabase = createClient(url, key);
  }
  return _supabase;
}

function summarizeRole(rows) {
  const buckets = {
    cbet: { label: 'Flop IP C-Bet (BTN vs BB)', spots: 0, betPct: 0, checkPct: 0, foldPct: 0, callPct: 0, raisePct: 0 },
    facing_bet: { label: 'Flop/Turn Facing Bet (Defense)', spots: 0, betPct: 0, checkPct: 0, foldPct: 0, callPct: 0, raisePct: 0 },
    barrel: { label: 'Turn / River Barrel', spots: 0, betPct: 0, checkPct: 0, foldPct: 0, callPct: 0, raisePct: 0 },
    probe: { label: 'OOP Turn Probe', spots: 0, betPct: 0, checkPct: 0, foldPct: 0, callPct: 0, raisePct: 0 },
  };
  const boardSamples = [];

  for (const row of rows) {
    const read = readPioV31Spot(row);
    if (!read.ok) continue;
    const matrix = buildPioV31RangeMatrix(read);
    if (!matrix) continue;
    const role = read.node.node_context?.node_role || 'cbet';
    const b = buckets[role];
    const fam = { bet: 0, check: 0, fold: 0, call: 0, raise: 0 };
    for (const a of matrix.actions) {
      if (a.family === 'bet' || a.family === 'all_in') fam.bet += a.frequencyPct;
      else if (a.family === 'raise') fam.raise += a.frequencyPct;
      else if (a.family === 'check') fam.check += a.frequencyPct;
      else if (a.family === 'call') fam.call += a.frequencyPct;
      else if (a.family === 'fold') fam.fold += a.frequencyPct;
    }
    if (b) {
      b.spots += 1;
      b.betPct += fam.bet;
      b.checkPct += fam.check;
      b.foldPct += fam.fold;
      b.callPct += fam.call;
      b.raisePct += fam.raise;
    }
    if (role === 'cbet' && read.spot.street === 'flop' && boardSamples.length < 20) {
      boardSamples.push({
        artifactId: row.id,
        board: read.spot.board.join(' '),
        texture: read.node.node_context?.texture_class || 'Flop',
        heroPosition: read.spot.heroPosition,
        betPct: +fam.bet.toFixed(1),
        checkPct: +fam.check.toFixed(1),
        actions: matrix.actions.map((a) => ({ label: a.label, frequencyPct: a.frequencyPct })),
      });
    }
  }

  const byRole = Object.entries(buckets)
    .filter(([, v]) => v.spots > 0)
    .map(([role, v]) => ({
      role,
      label: v.label,
      spots: v.spots,
      betPct: +(v.betPct / v.spots).toFixed(1),
      checkPct: +(v.checkPct / v.spots).toFixed(1),
      foldPct: +(v.foldPct / v.spots).toFixed(1),
      callPct: +(v.callPct / v.spots).toFixed(1),
      raisePct: +(v.raisePct / v.spots).toFixed(1),
    }));

  return { byRole, boardSamples };
}

export default async function handler(req, res) {
  withTiming(res);
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.read)) return;

  try {
    if (_cachedPayload && Date.now() - _cachedAt < CACHE_TTL_MS) {
      res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
      if (typeof res.removeHeader === 'function') res.removeHeader('Vary');
      return res.status(200).json(_cachedPayload);
    }

    const supabase = getSupabase();
    const [rakedRes, zeroRes] = await withTrainingQueryTimeout(
      Promise.all([
        supabase
          .from('solved_spots_gold')
          .select('id, scenario_hash, game_type, stack_depth, street, strategy_matrix_v2, manifest_checksum, solver_version, machine_id, quality_status, audited_at')
          .eq('game_type', 'gto_v31_training_cash_raked')
          .eq('quality_status', 'validated')
          .limit(500),
        supabase
          .from('solved_spots_gold')
          .select('id, scenario_hash, game_type, stack_depth, street, strategy_matrix_v2, manifest_checksum, solver_version, machine_id, quality_status, audited_at')
          .eq('game_type', 'gto_v31_training_cash')
          .eq('quality_status', 'validated')
          .eq('stack_depth', 100)
          .like('scenario_hash', 'v31:training-wave2-pio380-20261201:overbet100_btn_bb_%')
          .limit(220),
      ]),
      6_500,
      'TRAINING_RAKE_COMPARISON_TIMEOUT',
    );

    if (rakedRes.error || zeroRes.error) {
      reportApiError(rakedRes.error || zeroRes.error, req);
      res.setHeader('Cache-Control', 'no-store');
      return res.status(503).json({ success: false, error: 'Rake solver database temporarily unavailable' });
    }

    const allRakedRows = rakedRes.data || [];
    const tierBuckets = {
      mid: { id: 'mid', label: 'Online Mid-Stakes 5% Rake (2 BB Cap · NL50/NL100)', percent: 5, capBb: 2, rows: [] },
      micro: { id: 'micro', label: 'Online Micro-Stakes 5% Rake (4 BB Cap · NL10/NL25)', percent: 5, capBb: 4, rows: [] },
      high: { id: 'high', label: 'Online High-Stakes 2.5% Rake (1 BB Cap · NL500+)', percent: 2.5, capBb: 1, rows: [] },
    };
    for (const r of allRakedRows) {
      const h = String(r.scenario_hash || '');
      if (h.includes('wave8-rake-micro-') || h.includes('cash_raked_5pct_4bb')) tierBuckets.micro.rows.push(r);
      else if (h.includes('wave8-rake-high-') || h.includes('cash_raked_25pct_1bb')) tierBuckets.high.rows.push(r);
      else tierBuckets.mid.rows.push(r);
    }

    const rakedSummary = summarizeRole(tierBuckets.mid.rows.length > 0 ? tierBuckets.mid.rows : allRakedRows);
    const zeroSummary = summarizeRole(zeroRes.data || []);

    const zeroByRole = new Map(zeroSummary.byRole.map((r) => [r.role, r]));
    const buildComparisons = (summary) => summary.byRole.map((raked) => {
      const zero = zeroByRole.get(raked.role) || null;
      return {
        role: raked.role,
        label: raked.label,
        rakedSpots: raked.spots,
        zeroRakeSpots: zero?.spots ?? 0,
        raked: {
          betPct: raked.betPct,
          checkPct: raked.checkPct,
          foldPct: raked.foldPct,
          callPct: raked.callPct,
          raisePct: raked.raisePct,
        },
        zeroRake: zero
          ? {
            betPct: zero.betPct,
            checkPct: zero.checkPct,
            foldPct: zero.foldPct,
            callPct: zero.callPct,
            raisePct: zero.raisePct,
          }
          : null,
        deltaBetPct: zero ? +(raked.betPct - zero.betPct).toFixed(1) : null,
        deltaFoldPct: zero ? +(raked.foldPct - zero.foldPct).toFixed(1) : null,
      };
    });

    const comparisons = buildComparisons(rakedSummary);
    const tiers = Object.values(tierBuckets)
      .filter((t) => t.rows.length > 0)
      .map((t) => ({
        id: t.id,
        label: t.label,
        percent: t.percent,
        capBb: t.capBb,
        nodesAnalyzed: t.rows.length,
        comparisons: buildComparisons(summarizeRole(t.rows)),
      }));

    const payload = {
      success: true,
      authority: 'SOLVER_EXACT',
      solverVersion: 'PioSOLVER 3.8.0',
      rakeStructure: {
        label: 'Online 5% Rake (2 BB Cap)',
        percent: 5,
        capBb: 2,
        dataset: 'training-wave5-wave8-pio380-20261202',
        rakedNodesAnalyzed: tierBuckets.mid.rows.length || allRakedRows.length,
        totalRakedNodesAcrossTiers: allRakedRows.length,
        zeroRakeNodesAnalyzed: (zeroRes.data || []).length,
      },
      tiers,
      comparisons,
      boardSamples: rakedSummary.boardSamples,
    };

    _cachedPayload = payload;
    _cachedAt = Date.now();
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    if (typeof res.removeHeader === 'function') res.removeHeader('Vary');
    return res.status(200).json(payload);
  } catch (err) {
    if (err?.code === 'TRAINING_RAKE_COMPARISON_TIMEOUT') {
      return res.status(503).json({
        success: false,
        code: 'TRAINING_RAKE_COMPARISON_TIMEOUT',
        error: 'Rake comparison lookup timed out. Please retry shortly.',
      });
    }
    reportApiError(err, req);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
