/**
 * GET /api/training/node-chain
 * -----------------------------------------------------------------------------
 * Resolves linked nodes inside the same validated PioSOLVER 3.8.0 solved tree
 * in `public.solved_spots_gold` for:
 *   - `mode=next`: Play-The-Whole-Hand Multi-Street Continuation (Flop -> Turn -> River)
 *   - `mode=flip`: Flip Seat ("Play As Villain") Mirror Drill (opposing actor node in same tree)
 *   - `mode=runouts`: All solved Turn runout-class branches for a flop tree (52-Card Runout Shift Matrix)
 */

import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { sanitizeParam } from '../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { readPioV31Spot } from '../../../src/lib/training/pioV31Spot.mjs';
import { buildPioV31RangeMatrix } from '../../../src/lib/training/pioV31WhyEngine.mjs';
import { classifyRunoutCard } from '../../../src/lib/training/wave9Logic.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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

function treePrefixOf(scenarioHash) {
  const parts = String(scenarioHash || '').split(':');
  if (parts.length < 3 || parts[0] !== 'v31') return null;
  return `${parts[0]}:${parts[1]}:${parts[2]}:`;
}

function summarizeTreeNode(row) {
  const node = row?.strategy_matrix_v2?.nodes?.[0];
  const state = node?.complete_public_state;
  const ctx = node?.node_context;
  if (!state || !ctx) return null;
  const cpb = Number(state.chips_per_bb) || 100;
  return {
    artifactId: row.id,
    scenarioHash: row.scenario_hash,
    street: state.street,
    board: state.board,
    rootBoard: state.root_board,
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

export default async function handler(req, res) {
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

    const supabase = getSupabase();

    // Runouts overview mode: list available 5-runout-class flop trees or inspect one flop
    if (mode === 'runouts' && !artifactId) {
      let q = supabase
        .from('solved_spots_gold')
        .select('id, scenario_hash, game_type, stack_depth, street, strategy_matrix_v2, quality_status')
        .eq('quality_status', 'validated')
        .eq('game_type', 'gto_v31_training_multistreet')
        .limit(400);
      const { data, error } = await q;
      if (error) {
        reportApiError(error, req);
        return res.status(503).json({ success: false, error: 'Solver store unavailable' });
      }
      const rows = Array.isArray(data) ? data : [];
      const byFlop = new Map();
      for (const r of rows) {
        const meta = summarizeTreeNode(r);
        if (!meta) continue;
        if (!byFlop.has(meta.rootBoard)) byFlop.set(meta.rootBoard, []);
        byFlop.get(meta.rootBoard).push({ row: r, meta });
      }
      const availableFlops = [...byFlop.keys()].sort();
      const targetFlop = (flopFilter && byFlop.has(flopFilter)) ? flopFilter : availableFlops[0];
      if (!targetFlop) {
        return res.status(200).json({ success: true, availableFlops: [], flop: null, runoutClasses: {}, cards: [] });
      }

      const entries = byFlop.get(targetFlop) || [];
      const turnNodes = entries.filter((e) => e.meta.street === 'turn');
      const classStats = {};
      for (const { row, meta } of turnNodes) {
        const flopCards = [targetFlop.slice(0, 2), targetFlop.slice(2, 4), targetFlop.slice(4, 6)];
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

      // Build all 49 remaining turn cards mapped to their runout class + measured aggregate shift
      const flopCards = [targetFlop.slice(0, 2), targetFlop.slice(2, 4), targetFlop.slice(4, 6)];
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
          cards.push({
            card,
            rank: r,
            suit: s,
            runoutClass: rc,
            avgBetPct: stat ? stat.avgBetPct : null,
            avgCheckPct: stat ? stat.avgCheckPct : null,
            sampleArtifactId: stat ? stat.sampleArtifactId : null,
            isExactSolvedCard: stat ? stat.sampleCard === card : false,
          });
        }
      }

      res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
      return res.status(200).json({
        success: true,
        availableFlops,
        flop: targetFlop,
        flopCards,
        runoutClasses,
        cards,
      });
    }

    if (!artifactId || !UUID_RE.test(artifactId)) {
      return res.status(400).json({ success: false, error: 'Valid artifactId is required' });
    }

    const { data: currentData, error: curErr } = await supabase
      .from('solved_spots_gold')
      .select('id, scenario_hash, game_type, stack_depth, street, strategy_matrix_v2, quality_status')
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

    const { data: treeRows, error: treeErr } = await supabase
      .from('solved_spots_gold')
      .select('id, scenario_hash, game_type, stack_depth, street, strategy_matrix_v2, quality_status')
      .eq('quality_status', 'validated')
      .like('scenario_hash', `${prefix}%`)
      .limit(80);

    if (treeErr) {
      reportApiError(treeErr, req);
      return res.status(503).json({ success: false, error: 'Solver store unavailable' });
    }
    const siblings = (Array.isArray(treeRows) ? treeRows : [])
      .map(summarizeTreeNode)
      .filter((s) => s && s.artifactId !== current.artifactId);

    if (mode === 'flip') {
      // Find the opposing actor's closest parent or direct child in the exact same solved tree
      const opposing = siblings.filter((s) => s.actor !== current.actor);
      const directChild = opposing.find((s) => s.nodePath.startsWith(`${current.nodePath}:`));
      const directParent = opposing
        .filter((s) => current.nodePath.startsWith(`${s.nodePath}:`))
        .sort((a, b) => b.nodePath.length - a.nodePath.length)[0];
      const sameStreet = opposing.find((s) => s.street === current.street);
      const flipped = directChild || directParent || sameStreet || opposing[0] || null;
      res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
      return res.status(200).json({
        success: true,
        mode: 'flip',
        current,
        target: flipped,
        treeNodeCount: siblings.length + 1,
      });
    }

    // Default mode === 'next': find direct descendant along actionCode or next street
    const expectedPrefix = actionCode ? `${current.nodePath}:${actionCode}:` : `${current.nodePath}:`;
    const exactActionChildren = siblings
      .filter((s) => s.nodePath === `${current.nodePath}:${actionCode}` || s.nodePath.startsWith(expectedPrefix))
      .sort((a, b) => a.nodePath.length - b.nodePath.length);
    const anyDescendants = siblings
      .filter((s) => s.nodePath.startsWith(`${current.nodePath}:`))
      .sort((a, b) => a.nodePath.length - b.nodePath.length);

    const streetRank = { flop: 0, turn: 1, river: 2 };
    const nextStreetNodes = anyDescendants.filter((s) => streetRank[s.street] > streetRank[current.street]);
    const target = exactActionChildren[0] || nextStreetNodes[0] || anyDescendants[0] || null;

    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    return res.status(200).json({
      success: true,
      mode: 'next',
      current,
      target,
      children: (exactActionChildren.length > 0 ? exactActionChildren : anyDescendants).slice(0, 6),
      treeNodeCount: siblings.length + 1,
    });
  } catch (err) {
    reportApiError(err, req);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
