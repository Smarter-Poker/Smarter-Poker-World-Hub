/**
 * POST /api/training/ask-matrix
 * -----------------------------------------------------------------------------
 * Matrix-Grounded "Ask Jarvis About This Spot" Q&A endpoint.
 * Strictly anchored to one validated PioSOLVER 3.8.0 artifact in
 * `public.solved_spots_gold`. Every single frequency, EV, blocker percentage,
 * suit-combo split, and range-advantage number is derived deterministically
 * from `buildPioV31WhyAnalysis` — zero ungrounded or invented numbers.
 */

import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { sanitizeIdentifier, sanitizeParam, withTiming, withTrainingQueryTimeout } from '../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { readPioV31Spot } from '../../../src/lib/training/pioV31Spot.mjs';
import { buildPioV31WhyAnalysis } from '../../../src/lib/training/pioV31WhyEngine.mjs';
import {
  buildGroundedMatrixAnswer,
  evaluateActiveTableRtaGate,
  validateFollowUpHandContext,
} from '../../../src/lib/training/wave8Logic.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CARD_RE = /^[2-9TJQKA][cdhs]$/;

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

function normalizeCard(token) {
  const s = String(token || '').trim();
  if (s.length !== 2) return null;
  const c = `${s[0].toUpperCase()}${s[1].toLowerCase()}`;
  return CARD_RE.test(c) ? c : null;
}

function parseHolding(raw) {
  if (!raw) return null;
  const arr = Array.isArray(raw) ? raw : String(raw).split(/[,\s]+/);
  const clean = arr.map((t) => String(t || '').trim()).filter(Boolean);
  if (clean.length === 1 && clean[0].length === 4) {
    const a = normalizeCard(clean[0].slice(0, 2));
    const b = normalizeCard(clean[0].slice(2, 4));
    return a && b && a !== b ? [a, b] : null;
  }
  if (clean.length === 2) {
    const a = normalizeCard(clean[0]);
    const b = normalizeCard(clean[1]);
    return a && b && a !== b ? [a, b] : null;
  }
  return null;
}

export default async function handler(req, res) {
  try {
    withTiming(res);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Authorization');
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }
    if (!applyRateLimit(req, res, LIMITS.read)) return;

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const artifactId = sanitizeParam(body.artifactId, 64);
    const scenarioHash = sanitizeIdentifier(body.scenarioHash, 256);
    const question = typeof body.question === 'string'
      ? body.question.replace(/[\x00-\x1F\x7F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 400)
      : '';
    const requestedClass = sanitizeParam(body.handClass, 8);
    const educationalLevel = sanitizeParam(body.educationalLevel, 16) || 'intermediate';
    const expectedContext = body.expectedContext && typeof body.expectedContext === 'object' ? body.expectedContext : null;
    const holding = parseHolding(body.cards || body.heroCards || body.holding);

    if (!artifactId && !scenarioHash) {
      return res.status(400).json({ success: false, error: 'artifactId or scenarioHash is required' });
    }
    if (artifactId && !UUID_RE.test(artifactId)) {
      return res.status(400).json({ success: false, error: 'Invalid artifactId format' });
    }

    const supabase = getSupabase();

    // Active-Table RTA Protection Guardrail: if the caller is authenticated and
    // actively seated at a live Club Arena table, pause custom solver lookups.
    if (req.headers?.authorization) {
      try {
        const { user } = await getServerUserWithFallback(req, supabase);
        if (user?.id) {
          const { data: seatRows, error: seatError } = await supabase
            .from('table_seats')
            .select('id, table_id, left_at, is_sitting_out, status')
            .eq('user_id', user.id)
            .is('left_at', null)
            .limit(5);
          if (!seatError && Array.isArray(seatRows) && seatRows.length > 0) {
            const rtaGate = evaluateActiveTableRtaGate(seatRows);
            if (rtaGate.blocked) {
              return res.status(423).json({
                success: false,
                code: 'RTA_ACTIVE_TABLE_BLOCKED',
                error: rtaGate.disclosure,
                rtaGate,
              });
            }
          }
        }
      } catch (_rtaCheckErr) {
        // Fail-open on transient seat-lookup failure so normal study stays available
        void _rtaCheckErr;
      }
    }

    let query = supabase
      .from('solved_spots_gold')
      .select('id, scenario_hash, game_type, stack_depth, street, strategy_matrix_v2, manifest_checksum, solver_version, machine_id, quality_status, audited_at')
      .eq('quality_status', 'validated')
      .limit(1);

    if (artifactId) query = query.eq('id', artifactId);
    else query = query.eq('scenario_hash', scenarioHash);

    const { data, error } = await withTrainingQueryTimeout(query, 6_500, 'TRAINING_ASK_MATRIX_TIMEOUT');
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
      return res.status(422).json({ success: false, error: 'Unable to analyze solver node' });
    }

    const grounded = buildGroundedMatrixAnswer(analysis, question, requestedClass, { educationalLevel });
    const immutableContext = {
      artifactId: row.id,
      ...grounded.immutableContext,
    };
    const contextCheck = validateFollowUpHandContext(immutableContext, expectedContext);
    if (!contextCheck.valid) {
      return res.status(409).json({
        success: false,
        code: 'JARVIS_CONTEXT_MISMATCH',
        error: 'Follow-up question context does not match the original immutable hand.',
        mismatches: contextCheck.mismatches,
      });
    }
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(200).json({
      success: true,
      artifactId: row.id,
      scenarioHash: row.scenario_hash,
      solverVersion: row.solver_version,
      ...grounded,
      immutableContext,
    });
  } catch (err) {
    if (err?.code === 'TRAINING_ASK_MATRIX_TIMEOUT') {
      return res.status(503).json({ success: false, code: 'TRAINING_ASK_MATRIX_TIMEOUT', error: 'Solver matrix query timed out. Please retry.' });
    }
    reportApiError(err, req);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
