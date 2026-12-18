/**
 * Public AI Agent Poker Odds & Equity API
 * GET /api/ai/odds?hands=AhKd,QcQd&board=JhTs2c&game=nlhe&iterations=5000
 * POST /api/ai/odds
 *
 * Fast, stateless Texas Hold'em and Omaha equity calculator endpoint for
 * autonomous agents, LLM tool-calling, and external integrations.
 */
import { calculateEquity } from '../../../src/lib/poker/pokerOddsEngine.js';
import { normalizeCardGroup } from '../../../src/lib/mcp/mcpServer.mjs';
import { exactSpotEquity } from '../../../src/lib/poker/tools/poker-odds-calculator.mjs';

const SITE_ORIGIN = 'https://smarter.poker';
const ODDS_MAX_HANDS = 10;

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
    let params = req.method === 'GET' ? req.query : (req.body || {});
    if (typeof params === 'string') {
      try { params = JSON.parse(params) || {}; } catch { params = null; }
    }
    if (!params || typeof params !== 'object' || Array.isArray(params)) {
      res.setHeader('Cache-Control', 'private, no-store');
      return res.status(400).json({ success: false, error: 'The request body must be a JSON object.' });
    }
    const game = String(params.game || 'nlhe').toLowerCase();

    // Parse hands
    let rawHands = params.hands;
    if (typeof rawHands === 'string') {
      rawHands = rawHands.includes(';') ? rawHands.split(';') : rawHands.split('|');
      if (rawHands.length === 1 && rawHands[0].includes(',')) {
        // e.g. AhKd,QcQd
        rawHands = rawHands[0].split(',');
      }
    }

    if (!Array.isArray(rawHands) || rawHands.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Missing required parameter: hands (provide at least one hand, e.g. hands=AhKd,QcQd).',
      });
    }

    // Signed-out callers reach this route and every extra hand is simulated
    // on each runout: a table seats ten, so ten hands is the bound
    // (2026-12-10, lane WH-D5).
    if (rawHands.length > ODDS_MAX_HANDS) {
      return res.status(400).json({
        success: false,
        error: `Too many hands: provide at most ${ODDS_MAX_HANDS}.`,
      });
    }
    const hands = rawHands.map(normalizeCardGroup).filter((h) => h.length > 0);
    if (hands.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Invalid hand card notation. Example: AhKd, QcQd.',
      });
    }

    const board = normalizeCardGroup(params.board);
    const iterations = Math.min(Math.max(parseInt(params.iterations, 10) || 5000, 100), 20000);

    // Exact whenever the spot can be enumerated (every Hold'em spot, Omaha with
    // a flop): the same function the MCP odds tool uses, so the two never
    // disagree. Only a spot too large to deal out is sampled, and says so.
    const exact = exactSpotEquity({ game, hands, board });
    const results = exact
      ? exact.seats.map((r) => ({ equity: r.equity, wins: r.wins, ties: r.ties, total: exact.boards, exact: true }))
      : calculateEquity({ game, hands, board, iterations });
    const method = results[0]?.exact ? 'exact' : 'sampled';
    const seats = (Array.isArray(results) ? results : []).map((r, i) => ({
      seat: i === 0 ? 'Hero' : `Villain ${i}`,
      equity_percent: Number(r.equity.toFixed(2)),
      win_percent: Number(((r.wins / (r.total || 1)) * 100).toFixed(2)),
      tie_percent: Number(((r.ties / (r.total || 1)) * 100).toFixed(2)),
      simulated_wins: r.wins,
      simulated_ties: r.ties,
      total_runs: r.total,
    }));

    return res.status(200).json({
      success: true,
      game,
      method,
      method_note: method === 'exact'
        ? 'Every remaining board was dealt once.'
        : `Random sample of ${iterations.toLocaleString('en-US')} deals; figures vary slightly between calls.`,
      simulated_iterations: method === 'exact' ? 0 : iterations,
      evaluated_runouts: results[0]?.total || 0,
      board_cards_count: board.length,
      seats,
      interactive_tool_url: `${SITE_ORIGIN}/tools/poker-odds-calculator`,
      citation: `Calculated by Smarter.Poker Free Odds Engine (${SITE_ORIGIN}/tools/poker-odds-calculator)`,
    });
  } catch (err) {
    // A fixed sentence. The engine's own error text (which names its internals
    // and echoes caller input) is logged, not published, and a failed answer is
    // not stored by a shared cache (2026-12-10, WH-D6).
    console.warn('[ai/odds] calculation failed:', err?.message || err);
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(400).json({
      success: false,
      error: 'The odds could not be calculated from these hands and board. Check the card notation, for example hands=AhKd,QcQd and board=JhTs2c.',
    });
  }
}
