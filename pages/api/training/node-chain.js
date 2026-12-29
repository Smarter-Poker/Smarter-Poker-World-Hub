/**
 * GET /api/training/node-chain
 * -----------------------------------------------------------------------------
 * Resolves linked nodes inside the same validated PioSOLVER 3.8.0 solved tree
 * in `public.solved_spots_gold` for:
 *   - `mode=next`: Play-The-Whole-Hand Multi-Street Continuation (Flop -> Turn -> River)
 *   - `mode=flip`: Flip Seat ("Play As Villain") Mirror Drill (opposing actor node in same tree,
 *                  or same-board mirror fallback with explicit `flipScope`)
 *   - `mode=runouts`: All solved Turn runout-class branches for a flop tree (52-Card Runout Shift Matrix)
 */

import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { sanitizeParam, withTiming, withTrainingQueryTimeout } from '../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { readPioV31Spot } from '../../../src/lib/training/pioV31Spot.mjs';
import { buildPioV31RangeMatrix } from '../../../src/lib/training/pioV31WhyEngine.mjs';
import { classifyRunoutCard } from '../../../src/lib/training/wave9Logic.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const VALID_MODES = new Set(['next', 'flip', 'runouts']);
const RUNOUTS_CACHE_TTL_MS = 5 * 60 * 1000;
const runoutsCache = new Map();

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

function escapeLikePrefix(prefix) {
  return String(prefix || '').replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function treePrefixOf(scenarioHash) {
  const parts = String(scenarioHash || '').split(':');
  if (parts.length < 3 || parts[0] !== 'v31') return null;
  return `${parts[0]}:${parts[1]}:${parts[2]}:`;
}

function summarizeTreeNode(row) {
  const node = row?.strategy_matrix_v2?.nodes?.[0];
  const state = node?.complete_public_state;
  const ctx = node?.node_context;
  if (!state || !ctx || typeof state.node !== 'string' || !state.node) return null;
  if (typeof state.board !== 'string' || state.board.length < 6) return null;
  const rootBoard = typeof state.root_board === 'string' && state.root_board.length >= 6
    ? state.root_board
    : state.board.slice(0, 6);
  const cpb = Number(state.chips_per_bb) || 100;
  return {
    artifactId: row.id,
    scenarioHash: row.scenario_hash,
    street: state.street,
    board: state.board,
    rootBoard,
    nodePath: state.node,
    actor: state.acting_solver_player,
    heroPosition: ctx.hero_position,
    villainPosition: ctx.opponent_position,
    nodeRole: ctx.node_role,
    potBb: +(Number(state.pot_chips) / cpb).toFixed(2),
    toCallBb: +(Number(state.to_call_chips) / cpb).toFixed(2),
    runoutClass: ctx.runout_class || null,
    actionCodes: Object.keys(node.action_specs || {}),
  };
}

let runoutIndexCache = null;

async function readRunoutIndex(supabase) {
  if (runoutIndexCache && Date.now() - runoutIndexCache.at < RUNOUTS_CACHE_TTL_MS) {
    return { byFlop: runoutIndexCache.byFlop, error: null };
  }
  // Paginated strictly over turn nodes so flop/river rows cannot truncate available flops
  const rows = [];
  const PAGE_SIZE = 500;
  for (let offset = 0; offset < 2000; offset += PAGE_SIZE) {
    const { data, error } = await withTrainingQueryTimeout(
      supabase
        .from('solved_spots_gold')
        .select('id, scenario_hash, game_type, stack_depth, street, strategy_matrix_v2, manifest_checksum, quality_status')
        .eq('quality_status', 'validated')
        .eq('game_type', 'gto_v31_training_multistreet')
        .eq('street', 'turn')
        .order('scenario_hash', { ascending: true })
        .range(offset, offset + PAGE_SIZE - 1),
      6_500,
      'TRAINING_NODE_CHAIN_TIMEOUT',
    );
    if (error) return { byFlop: null, error };
    if (!Array.isArray(data) || data.length === 0) break;
    rows.push(...data);
    if (data.length < PAGE_SIZE) break;
  }
  const byFlop = new Map();
  for (const r of rows) {
    const meta = summarizeTreeNode(r);
    if (!meta || meta.rootBoard.length < 6 || meta.board.length < 8) continue;
    if (!byFlop.has(meta.rootBoard)) byFlop.set(meta.rootBoard, []);
    byFlop.get(meta.rootBoard).push({ row: r, meta });
  }
  runoutIndexCache = { at: Date.now(), byFlop };
  return { byFlop, error: null };
}

function isServableV31Row(row) {
  const read = readPioV31Spot(row);
  return Boolean(read.ok && Array.isArray(read.spot?.servingBlockers) && read.spot.servingBlockers.length === 0);
}

export default async function handler(req, res) {
  withTiming(res);
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.read)) return;

  try {
    const artifactId = sanitizeParam(req.query.artifactId, 64);
    const mode = (sanitizeParam(req.query.mode, 16) || 'next').toLowerCase();
    const actionCode = sanitizeParam(req.query.action, 24) || '';
    const flopFilter = sanitizeParam(req.query.flop, 12) || '';

    if (!VALID_MODES.has(mode)) {
      return res.status(400).json({ success: false, error: 'Unsupported mode (next | flip | runouts)' });
    }

    const supabase = getSupabase();

    // Runouts overview mode: list available 5-runout-class flop trees or inspect one flop
    if (mode === 'runouts') {
      let resolvedFlopFilter = flopFilter;
      if (!resolvedFlopFilter && artifactId && UUID_RE.test(artifactId)) {
        const { data: seedRows, error: seedErr } = await supabase
          .from('solved_spots_gold')
          .select('id, scenario_hash, game_type, stack_depth, street, strategy_matrix_v2, manifest_checksum, quality_status')
          .eq('id', artifactId)
          .eq('quality_status', 'validated')
          .limit(1);
        if (seedErr) {
          reportApiError(seedErr, req);
          return res.status(503).json({ success: false, error: 'Solver store unavailable' });
        }
        const seedMeta = summarizeTreeNode(Array.isArray(seedRows) ? seedRows[0] : null);
        if (seedMeta?.rootBoard) resolvedFlopFilter = seedMeta.rootBoard;
      }

      const cacheKey = `runouts:${resolvedFlopFilter || '__default__'}`;
      const cached = runoutsCache.get(cacheKey);
      if (cached && Date.now() - cached.at < RUNOUTS_CACHE_TTL_MS) {
        res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
      if (typeof res.removeHeader === 'function') res.removeHeader('Vary');
        return res.status(200).json(cached.value);
      }

      // The turn-node index is the same for every flop, so it is read once
      // per TTL and shared. It used to be re-read (up to four 500-row pages of
      // strategy matrices) for every distinct ?flop= a signed-out caller sent,
      // because the payload cache below is keyed by that caller text (security
      // review WH-D7, 2026-12-10).
      const index = await readRunoutIndex(supabase);
      if (index.error) {
        reportApiError(index.error, req);
        return res.status(503).json({ success: false, error: 'Solver store unavailable' });
      }
      const byFlop = index.byFlop;
      const availableFlops = [...byFlop.keys()].sort();
      if (resolvedFlopFilter && !byFlop.has(resolvedFlopFilter)) {
        return res.status(404).json({
          success: false,
          error: `No multistreet turn runout tree found for flop ${resolvedFlopFilter}`,
          availableFlops,
        });
      }
      const targetFlop = resolvedFlopFilter || availableFlops[0];
      if (!targetFlop) {
        return res.status(200).json({ success: true, availableFlops: [], flop: null, runoutClasses: {}, cards: [] });
      }

      const entries = byFlop.get(targetFlop) || [];
      // Prefer consistent non-facing decision nodes (toCallBb === 0) so bet/check averages
      // aren't diluted by facing-bet nodes where checkFreq === 0.
      const nonFacingTurns = entries.filter((e) => e.meta.toCallBb === 0);
      const turnNodes = nonFacingTurns.length > 0 ? nonFacingTurns : entries;

      const flopCards = [targetFlop.slice(0, 2), targetFlop.slice(2, 4), targetFlop.slice(4, 6)];
      const classStats = {};
      const exactCardArtifacts = new Map();

      for (const { row, meta } of turnNodes) {
        const turnCard = meta.board.slice(6, 8);
        const rc = meta.runoutClass || classifyRunoutCard(flopCards, turnCard);
        const read = readPioV31Spot(row);
        if (!read.ok) continue;
        const mat = buildPioV31RangeMatrix(read);
        if (!mat) continue;
        const betFreq = mat.actions
          .filter((a) => ['bet', 'raise', 'all_in'].includes(a.family))
          .reduce((s, a) => s + a.frequencyPct, 0);
        const checkFreq = mat.actions
          .filter((a) => a.family === 'check')
          .reduce((s, a) => s + a.frequencyPct, 0);

        if (!exactCardArtifacts.has(turnCard)) {
          exactCardArtifacts.set(turnCard, {
            artifactId: meta.artifactId,
            betPct: +betFreq.toFixed(1),
            checkPct: +checkFreq.toFixed(1),
          });
        }
        if (!classStats[rc]) {
          classStats[rc] = {
            runoutClass: rc,
            sampleCard: turnCard,
            sampleArtifactId: meta.artifactId,
            nodes: 0,
            betSum: 0,
            checkSum: 0,
            heroPosition: meta.heroPosition,
            nodePath: meta.nodePath,
          };
        }
        classStats[rc].nodes += 1;
        classStats[rc].betSum += betFreq;
        classStats[rc].checkSum += checkFreq;
      }

      const runoutClasses = Object.fromEntries(
        Object.entries(classStats).map(([k, v]) => [
          k,
          {
            runoutClass: k,
            sampleCard: v.sampleCard,
            sampleArtifactId: v.sampleArtifactId,
            nodes: v.nodes,
            avgBetPct: +(v.betSum / Math.max(1, v.nodes)).toFixed(1),
            avgCheckPct: +(v.checkSum / Math.max(1, v.nodes)).toFixed(1),
            heroPosition: v.heroPosition,
            nodePath: v.nodePath,
          },
        ]),
      );

      // Build all 49 remaining turn cards mapped to exact solved artifacts when present,
      // or their measured runout-class aggregate shift otherwise.
      const flopSet = new Set(flopCards);
      const ranks = 'AKQJT98765432';
      const suits = 'shdc';
      const cards = [];
      for (const r of ranks) {
        for (const s of suits) {
          const card = `${r}${s}`;
          if (flopSet.has(card)) continue;
          const rc = classifyRunoutCard(flopCards, card);
          const stat = runoutClasses[rc] || null;
          const exact = exactCardArtifacts.get(card) || null;
          cards.push({
            card,
            rank: r,
            suit: s,
            runoutClass: rc,
            avgBetPct: exact ? exact.betPct : (stat ? stat.avgBetPct : null),
            avgCheckPct: exact ? exact.checkPct : (stat ? stat.avgCheckPct : null),
            sampleArtifactId: exact ? exact.artifactId : (stat ? stat.sampleArtifactId : null),
            isExactSolvedCard: Boolean(exact),
          });
        }
      }

      const payload = {
        success: true,
        availableFlops,
        flop: targetFlop,
        flopCards,
        runoutClasses,
        cards,
      };
      if (runoutsCache.size >= 32) {
        const oldest = runoutsCache.keys().next().value;
        if (oldest !== undefined) runoutsCache.delete(oldest);
      }
      runoutsCache.set(cacheKey, { at: Date.now(), value: payload });
      res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
      if (typeof res.removeHeader === 'function') res.removeHeader('Vary');
      return res.status(200).json(payload);
    }

    if (!artifactId || !UUID_RE.test(artifactId)) {
      return res.status(400).json({ success: false, error: 'Valid artifactId is required' });
    }

    const { data: currentData, error: curErr } = await supabase
      .from('solved_spots_gold')
      .select('id, scenario_hash, game_type, stack_depth, street, strategy_matrix_v2, manifest_checksum, quality_status')
      .eq('id', artifactId)
      .eq('quality_status', 'validated')
      .limit(1);

    if (curErr) {
      reportApiError(curErr, req);
      return res.status(503).json({ success: false, error: 'Solver store unavailable' });
    }
    const currentRow = Array.isArray(currentData) ? currentData[0] : null;
    if (!currentRow) {
      return res.status(404).json({ success: false, error: 'Current solver node not found' });
    }
    const current = summarizeTreeNode(currentRow);
    const prefix = treePrefixOf(currentRow.scenario_hash);
    if (!current || !prefix) {
      return res.status(422).json({ success: false, error: 'Current solver node has no linkable tree prefix' });
    }

    const escapedPrefix = escapeLikePrefix(prefix);
    const { data: treeRows, error: treeErr } = await supabase
      .from('solved_spots_gold')
      .select('id, scenario_hash, game_type, stack_depth, street, strategy_matrix_v2, solver_version, solver_binary_checksum, machine_id, pipeline_commit, manifest_version, manifest_checksum, source_artifact_checksum, quality_status, audited_at')
      .eq('quality_status', 'validated')
      .eq('game_type', currentRow.game_type)
      .like('scenario_hash', `${escapedPrefix}%`)
      .order('scenario_hash', { ascending: true })
      .limit(120);

    if (treeErr) {
      reportApiError(treeErr, req);
      return res.status(503).json({ success: false, error: 'Solver store unavailable' });
    }
    const siblings = (Array.isArray(treeRows) ? treeRows : [])
      .filter((r) => r && r.id !== current.artifactId && isServableV31Row(r))
      .map(summarizeTreeNode)
      .filter(Boolean);

    if (mode === 'flip') {
      // Find the opposing actor's closest child or parent in the exact same solved tree
      const opposing = siblings
        .filter((s) => s.actor !== current.actor)
        .sort((a, b) => a.nodePath.length - b.nodePath.length || a.nodePath.localeCompare(b.nodePath));
      const directChild = opposing.find((s) => s.nodePath.startsWith(`${current.nodePath}:`));
      const directParent = opposing
        .filter((s) => current.nodePath.startsWith(`${s.nodePath}:`))
        .sort((a, b) => b.nodePath.length - a.nodePath.length)[0];
      const sameStreet = opposing.find((s) => s.street === current.street);
      let flipped = directChild || directParent || sameStreet || opposing[0] || null;
      let flipScope = flipped ? 'exact_tree' : null;

      // Secondary bounded same-board mirror fallback when the harvested tree only stored 1 actor
      if (!flipped) {
        const { data: mirrorRows, error: mirrorErr } = await supabase
          .from('solved_spots_gold')
          .select('id, scenario_hash, game_type, stack_depth, street, strategy_matrix_v2, solver_version, solver_binary_checksum, machine_id, pipeline_commit, manifest_version, manifest_checksum, source_artifact_checksum, quality_status, audited_at')
          .eq('quality_status', 'validated')
          .eq('game_type', currentRow.game_type)
          .eq('street', current.street)
          .order('scenario_hash', { ascending: true })
          .limit(120);
        if (mirrorErr) {
          reportApiError(mirrorErr, req);
          return res.status(503).json({ success: false, error: 'Solver store unavailable' });
        }
        const mirrorCandidate = (Array.isArray(mirrorRows) ? mirrorRows : [])
          .filter((r) => r && r.id !== current.artifactId && isServableV31Row(r))
          .map(summarizeTreeNode)
          .find((s) => s && s.actor !== current.actor && (s.board === current.board || s.rootBoard === current.rootBoard));
        if (mirrorCandidate) {
          flipped = mirrorCandidate;
          flipScope = 'same_board_mirror';
        }
      }

      res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
      if (typeof res.removeHeader === 'function') res.removeHeader('Vary');
      return res.status(200).json({
        success: true,
        mode: 'flip',
        flipScope,
        current,
        target: flipped,
        treeNodeCount: siblings.length + 1,
      });
    }

    // Default mode === 'next': gate exactActionChildren strictly on non-empty actionCode
    // so an omitted actionCode never shadows nextStreetNodes!
    const exactActionChildren = actionCode
      ? siblings
        .filter((s) => s.nodePath === `${current.nodePath}:${actionCode}` || s.nodePath.startsWith(`${current.nodePath}:${actionCode}:`))
        .sort((a, b) => a.nodePath.length - b.nodePath.length || a.nodePath.localeCompare(b.nodePath))
      : [];
    const anyDescendants = siblings
      .filter((s) => s.nodePath.startsWith(`${current.nodePath}:`))
      .sort((a, b) => a.nodePath.length - b.nodePath.length || a.nodePath.localeCompare(b.nodePath));

    const streetRank = { flop: 0, turn: 1, river: 2 };
    const nextStreetNodes = anyDescendants
      .filter((s) => streetRank[s.street] > streetRank[current.street])
      .sort((a, b) => {
        const aSameActor = a.actor === current.actor ? 0 : 1;
        const bSameActor = b.actor === current.actor ? 0 : 1;
        return aSameActor - bSameActor
          || (streetRank[a.street] - streetRank[b.street])
          || a.nodePath.length - b.nodePath.length
          || a.nodePath.localeCompare(b.nodePath);
      });
    const target = exactActionChildren[0] || nextStreetNodes[0] || anyDescendants[0] || null;

    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
      if (typeof res.removeHeader === 'function') res.removeHeader('Vary');
    return res.status(200).json({
      success: true,
      mode: 'next',
      current,
      target,
      children: (exactActionChildren.length > 0 ? exactActionChildren : nextStreetNodes.length > 0 ? nextStreetNodes : anyDescendants).slice(0, 6),
      treeNodeCount: siblings.length + 1,
    });
  } catch (err) {
    if (err?.code === 'TRAINING_NODE_CHAIN_TIMEOUT') {
      return res.status(503).json({
        success: false,
        code: 'TRAINING_NODE_CHAIN_TIMEOUT',
        error: 'Node chain lookup timed out. Please retry shortly.',
      });
    }
    reportApiError(err, req);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
