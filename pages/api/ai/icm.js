/**
 * Public AI Agent Tournament ICM Calculator API
 * GET /api/ai/icm?stacks=50000,30000,20000&payouts=5000,3000,2000
 * POST /api/ai/icm
 *
 * Computes tournament monetary equity ($EV) using the Malmuth-Harville
 * Independent Chip Model (ICM) algorithm for AI agents and chat tools.
 *
 * The arithmetic is the shared module behind /tools/icm-calculator, so this
 * route can never disagree with the page. Up to its exact limit the model is
 * enumerated exactly; above it the engine samples, and every response says
 * which (`method`, `method_label`), because a sampled figure presented as an
 * exact one is the defect the 2026-12-17 calculator audit removed.
 */
import { solveIcm } from '../../../src/lib/poker/tools/icm-calculator.mjs';

const SITE_ORIGIN = 'https://smarter.poker';
const ICM_MAX_PLAYERS = 500;

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST, OPTIONS');
    return res.status(405).json({ success: false, error: 'Method Not Allowed' });
  }

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400');

  try {
    const params = req.method === 'GET' ? req.query : (req.body || {});

    // Parse stacks
    let rawStacks = params.stacks;
    if (typeof rawStacks === 'string') {
      rawStacks = rawStacks.split(',').map((s) => parseFloat(s.trim()));
    }
    const stacks = (Array.isArray(rawStacks) ? rawStacks : [])
      .map(Number)
      .filter((n) => Number.isFinite(n) && n > 0);

    // Parse payouts
    let rawPayouts = params.payouts;
    if (typeof rawPayouts === 'string') {
      rawPayouts = rawPayouts.split(',').map((p) => parseFloat(p.trim()));
    }
    const payouts = (Array.isArray(rawPayouts) ? rawPayouts : [])
      .map(Number)
      .filter((n) => Number.isFinite(n) && n > 0);

    // A signed-out caller reaches this route, and the work grows with the
    // lists: past 12 stacks the engine runs 4,000 simulated finishes over
    // every stack. 2026-12-10 (lane WH-D5): the lists are bounded before any
    // work is done; a POST body could otherwise carry hundreds of thousands.
    if (stacks.length > ICM_MAX_PLAYERS || payouts.length > ICM_MAX_PLAYERS) {
      return res.status(400).json({
        success: false,
        error: `Too many entries: provide at most ${ICM_MAX_PLAYERS} stacks and ${ICM_MAX_PLAYERS} payouts.`,
      });
    }

    if (stacks.length === 0 || payouts.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Missing required parameters: stacks and payouts (e.g. stacks=50000,30000,20000&payouts=5000,3000,2000).',
      });
    }

    const solved = solveIcm({ stacks, payouts });

    const players = solved.players.map((p) => ({
      player: `Player ${p.seat}`,
      chip_stack: p.stack,
      chip_share_percent: Number(p.chipSharePct.toFixed(2)),
      icm_dollar_equity: Number(p.icmDollars.toFixed(2)),
      prize_pool_share_percent: Number(p.icmSharePct.toFixed(2)),
    }));

    return res.status(200).json({
      success: true,
      total_chips_in_play: solved.totalChips,
      total_prize_pool: solved.totalPrizePool,
      payout_structure: solved.payouts,
      method: solved.method,
      method_label: solved.methodLabel,
      ...(solved.method === 'exact' ? {} : { simulated_trials: solved.trials }),
      players,
      interactive_tool_url: `${SITE_ORIGIN}/tools/icm-calculator`,
      citation: `Calculated by Smarter.Poker Tournament ICM Engine (${SITE_ORIGIN}/tools/icm-calculator)`,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'ICM calculation error. Check the stacks and payouts and try again.',
    });
  }
}
