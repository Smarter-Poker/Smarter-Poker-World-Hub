/**
 * GET /api/training/node-range-matrix
 * -----------------------------------------------------------------------------
 * Returns the exact 13x13 (169 hand-class) solver strategy matrix AND
 * deterministic "WHY" coaching breakdown (range equity edge, nut share, exact
 * card-removal blocker impact, suit sensitivity, pot odds/MDF) for one
 * validated PioSOLVER V31 node in `public.solved_spots_gold`.
 */

import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { sanitizeParam } from '../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { readPioV31Spot } from '../../../src/lib/training/pioV31Spot.mjs';
import { buildPioV31WhyAnalysis } from '../../../src/lib/training/pioV31WhyEngine.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CARD_RE = /^[2-9TJQKA][cdhs]$/;
const CACHE_LIMIT = 256;
const responseCache = new Map();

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

function setBoundedCache(key, value) {
  if (responseCache.size >= CACHE_LIMIT) {
    const oldest = responseCache.keys().next().value;
    if (oldest !== undefined) responseCache.delete(oldest);
  }
  responseCache.set(key, value);
}

function parseHolding(raw) {
  if (!raw) return null;
  const tokens = String(raw)
    .split(/[,\s]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  if (tokens.length === 1 && tokens[0].length === 4) {
    const a = tokens[0].slice(0, 2);
    const b = tokens[0].slice(2, 4);
    return CARD_RE.test(a) && CARD_RE.test(b) && a !== b ? [a, b] : null;
  }
  if (tokens.length === 2 && CARD_RE.test(tokens[0]) && CARD_RE.test(tokens[1]) && tokens[0] !== tokens[1]) {
    return [tokens[0], tokens[1]];
  }
  return null;
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.read)) return;

  try {
    const artifactId = sanitizeParam(req.query.artifactId, 64);
    const scenarioHash = sanitizeParam(req.query.scenarioHash, 256);
    const holding = parseHolding(req.query.cards || req.query.holding);

    if (!artifactId && !scenarioHash) {
      return res.status(400).json({ success: false, error: 'artifactId or scenarioHash is required' });
    }
    if (artifactId && !UUID_RE.test(artifactId)) {
      return res.status(400).json({ success: false, error: 'Invalid artifactId format' });
    }

    const cacheKey = `${artifactId || scenarioHash}|${holding ? holding.join('') : ''}`;
    if (responseCache.has(cacheKey)) {
      res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
      return res.status(200).json(responseCache.get(cacheKey));
    }

    const supabase = getSupabase();
    let query = supabase
      .from('solved_spots_gold')
      .select('id, scenario_hash, game_type, stack_depth, street, strategy_matrix_v2, solver_version, machine_id, source_artifact_checksum, quality_status, audited_at')
      .eq('quality_status', 'validated')
      .limit(1);

    if (artifactId) query = query.eq('id', artifactId);
    else query = query.eq('scenario_hash', scenarioHash);

    const { data, error } = await query;
    if (error) {
      reportApiError(error, req);
      return res.status(503).json({ success: false, error: 'Solver store temporarily unavailable' });
    }
    const row = Array.isArray(data) ? data[0] : null;
    if (!row) {
      return res.status(404).json({ success: false, error: 'Validated solver node not found' });
    }

    const read = readPioV31Spot(row);
    if (!read.ok) {
      return res.status(422).json({ success: false, error: `Solver node unreadable (${read.reason})` });
    }

    const analysis = buildPioV31WhyAnalysis(read, holding);
    if (!analysis) {
      return res.status(422).json({ success: false, error: 'Unable to aggregate solver node range' });
    }

    const payload = {
      success: true,
      artifactId: row.id,
      scenarioHash: row.scenario_hash,
      solverVersion: row.solver_version,
      machineId: row.machine_id,
      auditedAt: row.audited_at || null,
      sourceArtifactChecksum: row.source_artifact_checksum || null,
      provenance: {
        ...analysis.provenance,
        artifactId: row.id,
        scenarioHash: row.scenario_hash,
        solverVersion: row.solver_version,
        machineId: row.machine_id,
        auditedAt: row.audited_at || null,
        sourceArtifactChecksum: row.source_artifact_checksum || null,
        gameType: row.game_type,
      },
      matrix: analysis.matrix,
      why: {
        holding: analysis.holding,
        handClass: analysis.handClass,
        street: analysis.street,
        board: analysis.board,
        heroPosition: analysis.heroPosition,
        villainPosition: analysis.villainPosition,
        mdfPct: analysis.mdfPct,
        potOddsPct: analysis.potOddsPct,
        holdingEquityPct: analysis.holdingEquityPct,
        rangeEquityPct: analysis.rangeEquityPct,
        topValueBlockedPct: analysis.topValueBlockedPct,
        totalBlockedPct: analysis.totalBlockedPct,
        suitSwingPct: analysis.suitSwingPct,
        rangeAdvantage: analysis.rangeAdvantage,
        equityBuckets: analysis.equityBuckets,
        actionEvSummary: analysis.actionEvSummary || [],
        bluffCatcherBoundary: analysis.bluffCatcherBoundary || null,
        bullets: analysis.bullets,
      },
    };

    setBoundedCache(cacheKey, payload);
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    return res.status(200).json(payload);
  } catch (err) {
    reportApiError(err, req);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
