/**
 * GET / POST /api/training/replay-hand-drill
 * -----------------------------------------------------------------------------
 * Authenticated Replay-Hand Sister-Spots API.
 * Reads the authenticated user's own `public.hand_audit_decisions` record (when
 * `handId` is provided) or validates manual spot parameters, then queries up to
 * 9 real, validated sister spots from `public.solved_spots_gold` on the same
 * street, stack bucket, and optional game type.
 *
 * Security & Honesty Contract:
 *   - Requires authenticated Supabase user JWT via getServerUserWithFallback.
 *   - Strictly scopes `hand_audit_decisions` reads to `.eq('user_id', user.id)`.
 *   - Never fabricates solver rows; returns `sisterSpots: []` when none match.
 *   - Never leaks raw SQL/internal error messages to HTTP responses.
 */

import { createClient } from '../../../src/lib/supabaseServerClient.js';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit.js';
import {
  sanitizeIdentifier,
  sanitizeParam,
  VALID_POSITIONS,
  VALID_STREETS,
  withTiming,
} from '../../../src/utils/trainingApiUtils.js';
import { reportApiError } from '../../../src/lib/apiErrorHandler.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const VALID_STREET_SET = new Set(VALID_STREETS);
const VALID_POSITION_SET = new Set([...VALID_POSITIONS, 'LJ', 'UTG+2', 'IP', 'OOP']);
const MAX_SISTER_SPOTS = 9;

const HAND_AUDIT_SELECT_COLUMNS =
  'id, hand_external_id, decision_key, game_id, street, hero_position, villain_position, spot_type, hero_hand, board_cards, stack_depth_bb, player_action, solver_action, ev_loss, ev_loss_measured, classification, solver_verified, audited_at';

const SOLVED_SPOT_SELECT_COLUMNS =
  'id, scenario_hash, game_type, stack_depth, street, board_cards, strategy_matrix_v2, audited_at';

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) return null;
    _supabase = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return _supabase;
}

function normalizeStreet(raw) {
  const val = sanitizeParam(String(raw || ''), 16).toLowerCase();
  return VALID_STREET_SET.has(val) ? val : 'flop';
}

function normalizePosition(raw, fallback) {
  const val = sanitizeParam(String(raw || ''), 12).toUpperCase();
  return VALID_POSITION_SET.has(val) ? val : fallback;
}

function normalizeStackDepth(raw, fallback = 100) {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return fallback;
  return Math.round(Math.min(500, Math.max(5, num)));
}

function parseBoardCards(raw) {
  if (Array.isArray(raw)) {
    return raw
      .map((c) => sanitizeParam(String(c || ''), 4))
      .filter((c) => c.length >= 2 && c.length <= 3)
      .slice(0, 5);
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (/[\s,|/-]/.test(trimmed)) {
      return trimmed
        .split(/[\s,|/-]+/)
        .map((c) => sanitizeParam(c, 4))
        .filter((c) => c.length >= 2 && c.length <= 3)
        .slice(0, 5);
    }
    const compact = trimmed.replace(/[^a-zA-Z0-9]/g, '');
    const cards = [];
    for (let i = 0; i + 1 < compact.length && cards.length < 5; i += 2) {
      cards.push(compact.slice(i, i + 2));
    }
    return cards;
  }
  return [];
}

function extractBoardFromSolvedRow(row) {
  const direct = parseBoardCards(row?.board_cards);
  if (direct.length >= 3) return direct;
  const node = row?.strategy_matrix_v2?.nodes?.[0];
  const ctxBoard = node?.node_context?.board || node?.complete_public_state?.board || row?.strategy_matrix_v2?.board;
  return parseBoardCards(ctxBoard);
}

function formatSisterSpot(row, targetGameId) {
  const node = row?.strategy_matrix_v2?.nodes?.[0];
  const ctx = node?.node_context || {};
  const board = extractBoardFromSolvedRow(row);
  const street = normalizeStreet(row?.street || ctx?.street || 'flop');
  const heroPosition = ctx?.hero_position
    ? normalizePosition(ctx.hero_position, null)
    : row?.strategy_matrix_v2?.oop_player || null;
  const villainPosition = ctx?.opponent_position
    ? normalizePosition(ctx.opponent_position, null)
    : row?.strategy_matrix_v2?.ip_player || null;
  const stackDepth = normalizeStackDepth(row?.stack_depth || ctx?.depth_bucket, 100);
  const textureClass = typeof ctx?.texture_class === 'string' ? ctx.texture_class : null;

  const params = new URLSearchParams({
    source: 'replay_hand_sister',
    street,
    stackDepth: String(stackDepth),
  });
  if (heroPosition) params.set('position', heroPosition);
  if (row?.scenario_hash) params.set('scenarioHash', String(row.scenario_hash));

  return {
    id: String(row.id),
    scenarioHash: String(row.scenario_hash || ''),
    gameType: String(row.game_type || ''),
    stackDepth,
    street,
    board,
    heroPosition,
    villainPosition,
    textureClass,
    auditedAt: row.audited_at || null,
    drillHref: `/hub/training/arena/${encodeURIComponent(targetGameId)}?${params.toString()}`,
  };
}

function resolveStackBucketBounds(stackDepth) {
  if (stackDepth <= 25) return { min: 5, max: 35 };
  if (stackDepth <= 55) return { min: 25, max: 70 };
  if (stackDepth <= 130) return { min: 70, max: 140 };
  return { min: 130, max: 500 };
}

function buildDrillLaunchHref(anchorSpot, targetGameId) {
  const params = new URLSearchParams({
    source: 'replay_hand_drill',
    street: anchorSpot.street,
    position: anchorSpot.heroPosition,
    stackDepth: String(anchorSpot.stackDepth),
  });
  if (anchorSpot.handId) params.set('syncedHandId', String(anchorSpot.handId));
  if (anchorSpot.villainPosition) params.set('villainPosition', anchorSpot.villainPosition);
  return `/hub/training/arena/${encodeURIComponent(targetGameId)}?${params.toString()}`;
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

    const ratePreset = req.method === 'POST' ? LIMITS.write : LIMITS.read;
    if (!applyRateLimit(req, res, ratePreset)) return;

    const supabase = getSupabase();
    if (!supabase) {
      return res.status(503).json({
        success: false,
        error: 'Replay hand drill service is temporarily unavailable',
        anchorSpot: null,
        sisterSpots: [],
        sisterCount: 0,
        drillLaunchHref: null,
      });
    }

    const { user, error: authErr, status: authStatus } = await getServerUserWithFallback(req, supabase);
    if (authStatus === 503) {
      return res.status(503).json({
        success: false,
        error: 'Authentication service is temporarily unavailable',
        anchorSpot: null,
        sisterSpots: [],
        sisterCount: 0,
        drillLaunchHref: null,
      });
    }
    if (authErr || !user?.id) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
        anchorSpot: null,
        sisterSpots: [],
        sisterCount: 0,
        drillLaunchHref: null,
      });
    }

    const rawInput = req.method === 'POST'
      ? (req.body && typeof req.body === 'object' ? req.body : {})
      : (req.query || {});

    const handId = rawInput.handId ? sanitizeIdentifier(String(rawInput.handId), 160) : '';
    const manualHeroPos = rawInput.heroPosition ? normalizePosition(rawInput.heroPosition, '') : '';
    const manualVillainPos = rawInput.villainPosition ? normalizePosition(rawInput.villainPosition, '') : '';
    const manualStreet = rawInput.street ? normalizeStreet(rawInput.street) : '';
    const manualBoard = parseBoardCards(rawInput.board);
    const manualHeroHand = rawInput.heroHand ? sanitizeParam(String(rawInput.heroHand), 16) : '';
    const manualStackDepth = rawInput.stackDepth !== undefined && rawInput.stackDepth !== ''
      ? normalizeStackDepth(rawInput.stackDepth, 100)
      : null;
    const requestedGameType = rawInput.gameType ? sanitizeParam(String(rawInput.gameType), 64) : '';

    const hasManualSpot = Boolean(
      manualHeroPos || manualVillainPos || manualStreet || manualBoard.length > 0 || manualHeroHand || manualStackDepth !== null,
    );

    if (!handId && !hasManualSpot) {
      return res.status(400).json({
        success: false,
        error: 'Provide handId or spot parameters to load replay sister spots',
        anchorSpot: null,
        sisterSpots: [],
        sisterCount: 0,
        drillLaunchHref: null,
      });
    }

    let anchorSpot = null;

    if (handId) {
      let decisionRow = null;
      let decisionErr = null;

      if (UUID_RE.test(handId)) {
        const byIdRes = await supabase
          .from('hand_audit_decisions')
          .select(HAND_AUDIT_SELECT_COLUMNS)
          .eq('user_id', user.id)
          .eq('id', handId)
          .maybeSingle();
        decisionRow = byIdRes.data || null;
        decisionErr = byIdRes.error || null;
      }

      if (!decisionRow && !decisionErr) {
        const byExternalRes = await supabase
          .from('hand_audit_decisions')
          .select(HAND_AUDIT_SELECT_COLUMNS)
          .eq('user_id', user.id)
          .eq('hand_external_id', handId)
          .order('ev_loss', { ascending: false, nullsFirst: false })
          .limit(1)
          .maybeSingle();
        decisionRow = byExternalRes.data || null;
        decisionErr = byExternalRes.error || null;
      }

      if (decisionErr) {
        reportApiError(decisionErr, req);
        return res.status(503).json({
          success: false,
          error: 'Unable to read hand audit decision right now',
          anchorSpot: null,
          sisterSpots: [],
          sisterCount: 0,
          drillLaunchHref: null,
        });
      }

      if (!decisionRow && !hasManualSpot) {
        return res.status(404).json({
          success: false,
          error: 'Hand audit decision not found',
          anchorSpot: null,
          sisterSpots: [],
          sisterCount: 0,
          drillLaunchHref: null,
        });
      }

      if (decisionRow) {
        anchorSpot = {
          handId: String(decisionRow.id),
          handExternalId: decisionRow.hand_external_id || null,
          gameId: decisionRow.game_id || null,
          heroPosition: normalizePosition(decisionRow.hero_position || manualHeroPos, 'BTN'),
          villainPosition: normalizePosition(decisionRow.villain_position || manualVillainPos, 'BB'),
          stackDepth: normalizeStackDepth(decisionRow.stack_depth_bb ?? manualStackDepth, 100),
          street: normalizeStreet(decisionRow.street || manualStreet || 'flop'),
          board: parseBoardCards(decisionRow.board_cards).length > 0
            ? parseBoardCards(decisionRow.board_cards)
            : manualBoard,
          heroHand: decisionRow.hero_hand || manualHeroHand || null,
          evLossBb: decisionRow.ev_loss_measured && Number.isFinite(Number(decisionRow.ev_loss))
            ? Number(decisionRow.ev_loss)
            : null,
          playerAction: decisionRow.player_action || null,
          solverAction: decisionRow.solver_action || null,
          classification: decisionRow.classification || null,
          source: 'hand_audit_decisions',
        };
      }
    }

    if (!anchorSpot) {
      anchorSpot = {
        handId: handId || null,
        handExternalId: null,
        gameId: null,
        heroPosition: manualHeroPos || 'BTN',
        villainPosition: manualVillainPos || 'BB',
        stackDepth: manualStackDepth ?? 100,
        street: manualStreet || 'flop',
        board: manualBoard,
        heroHand: manualHeroHand || null,
        evLossBb: null,
        playerAction: null,
        solverAction: null,
        classification: null,
        source: 'manual_spot',
      };
    }

    const targetGameId = anchorSpot.gameId && /^[a-z0-9_-]{3,64}$/i.test(anchorSpot.gameId)
      ? anchorSpot.gameId
      : 'cash-002';
    const stackBounds = resolveStackBucketBounds(anchorSpot.stackDepth);

    let sisterQuery = supabase
      .from('solved_spots_gold')
      .select(SOLVED_SPOT_SELECT_COLUMNS)
      .eq('quality_status', 'validated')
      .eq('street', anchorSpot.street)
      .gte('stack_depth', stackBounds.min)
      .lte('stack_depth', stackBounds.max)
      .order('scenario_hash', { ascending: true })
      .limit(MAX_SISTER_SPOTS);

    if (requestedGameType) {
      sisterQuery = sisterQuery.eq('game_type', requestedGameType);
    }

    const { data: solvedRows, error: solvedErr } = await sisterQuery;
    if (solvedErr) {
      reportApiError(solvedErr, req);
      return res.status(503).json({
        success: false,
        error: 'Unable to query validated sister spots right now',
        anchorSpot,
        sisterSpots: [],
        sisterCount: 0,
        drillLaunchHref: buildDrillLaunchHref(anchorSpot, targetGameId),
      });
    }

    const sisterSpots = (Array.isArray(solvedRows) ? solvedRows : [])
      .filter((row) => row && row.id && row.scenario_hash)
      .slice(0, MAX_SISTER_SPOTS)
      .map((row) => formatSisterSpot(row, targetGameId));

    return res.status(200).json({
      success: true,
      anchorSpot,
      sisterSpots,
      sisterCount: sisterSpots.length,
      drillLaunchHref: buildDrillLaunchHref(anchorSpot, targetGameId),
    });
  } catch (err) {
    reportApiError(err, req);
    return res.status(500).json({
      success: false,
      error: 'Internal server error',
      anchorSpot: null,
      sisterSpots: [],
      sisterCount: 0,
      drillLaunchHref: null,
    });
  }
}
