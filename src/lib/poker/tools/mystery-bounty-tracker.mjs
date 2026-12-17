/**
 * Mystery Bounty envelope math: the one place the tracker's numbers come from.
 * Used by /tools/mystery-bounty-tracker, its Markdown twin, the solved-spot
 * block, the MCP tool `calculate_mystery_bounty_live_pool` and the stream
 * command `!mystery`.
 *
 * - Average envelope = remaining bounty pool / remaining envelopes. Every
 *   unopened envelope has the same expectation, so this is exact.
 * - Chance the next pull is the top prize = 1 / remaining envelopes.
 * - Chip equivalent = average envelope / (regular prize pool dollars / chips in
 *   play), through the SAME function the bounty calculator uses.
 * - Required equity = call / (pot + call + bounty chips), on the pot and call
 *   the user enters.
 *
 * What the model leaves out: ICM (a chip is valued at its share of the regular
 * pool), the spread of envelope sizes around the average, and any change in
 * the regular pool per chip from add-ons.
 *
 * Until 2026-12-17 the page multiplied the chip value by an unexplained 0.78,
 * the solved-spot block by 0.35 and the MCP tool by 1.0, and the calling
 * discount tile was computed on a hidden spot the user never entered.
 */
import { bountyChipEquivalent, requiredEquityPct, toNumber } from './bounty-calculator.mjs';

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

export const MYSTERY_DEFAULTS = Object.freeze({
  pool: 200000,
  topBounty: 50000,
  envelopes: 40,
  players: 1000,
  startChips: 40000,
  fee: 300,
  pot: 140000,
  call: 100000,
});

export const MYSTERY_MODEL_LINE =
  'Method: Average Envelope = Remaining Pool / Remaining Envelopes. Chips = Average Envelope / (Regular Prize Pool Dollars / Chips In Play). No ICM, And Envelope Size Variance Is Not Modelled.';

/**
 * @param {object} input
 * @param {number} input.pool Remaining bounty pool in dollars.
 * @param {number} input.envelopes Remaining unopened envelopes.
 * @param {number} [input.topBounty] Largest envelope still in the drum.
 * @param {boolean} [input.topPulled] Remove the top envelope from pool and count first.
 * @param {number} [input.regularPoolDollars] Regular prize pool in dollars. When
 *   absent it is players * fee.
 * @param {number} [input.totalChipsInPlay] Chips in play. When absent it is
 *   players * startChips.
 * @param {number} [input.players] Total entries.
 * @param {number} [input.startChips] Starting stack.
 * @param {number} [input.fee] Regular prize pool dollars per entry.
 * @param {number} [input.pot] Chips in the pot before the call.
 * @param {number} [input.call] Chips to call.
 */
export function solveMysteryBountySpot(input = {}) {
  const pool = clamp(toNumber(input.pool, MYSTERY_DEFAULTS.pool), 0, 1e12);
  const envelopes = clamp(Math.round(toNumber(input.envelopes, MYSTERY_DEFAULTS.envelopes)), 1, 1e7);
  const topBounty = clamp(toNumber(input.topBounty, MYSTERY_DEFAULTS.topBounty), 0, pool);
  const topPulled = Boolean(input.topPulled);
  const players = clamp(Math.round(toNumber(input.players, MYSTERY_DEFAULTS.players)), 1, 1e7);
  const startChips = clamp(Math.round(toNumber(input.startChips, MYSTERY_DEFAULTS.startChips)), 1, 1e10);
  const fee = clamp(toNumber(input.fee, MYSTERY_DEFAULTS.fee), 0.01, 1e9);
  const regularPoolDollars = clamp(toNumber(input.regularPoolDollars, players * fee), 0.01, 1e13);
  const totalChipsInPlay = clamp(toNumber(input.totalChipsInPlay, players * startChips), 1, 1e15);
  const pot = clamp(toNumber(input.pot, MYSTERY_DEFAULTS.pot), 0, 1e13);
  const call = clamp(toNumber(input.call, MYSTERY_DEFAULTS.call), 1, 1e13);

  const activePool = topPulled ? Math.max(0, pool - topBounty) : pool;
  const activeEnvelopes = topPulled ? Math.max(1, envelopes - 1) : envelopes;
  const avgEnvelopeDollars = activePool / activeEnvelopes;
  const topPullProbPct = topPulled ? 0 : (1 / activeEnvelopes) * 100;

  const chipEquivalentExact = bountyChipEquivalent({
    bountyCashNow: avgEnvelopeDollars,
    regularPoolDollars,
    totalChipsInPlay,
  });
  const chipEquivalent = Math.round(chipEquivalentExact);
  const standardRequiredEquityPct = requiredEquityPct(call, pot, 0);
  const adjustedRequiredEquityPct = requiredEquityPct(call, pot, chipEquivalent);

  return {
    pool,
    envelopes,
    topBounty,
    topPulled,
    players,
    startChips,
    fee,
    regularPoolDollars,
    totalChipsInPlay,
    pot,
    call,
    activePool,
    activeEnvelopes,
    avgEnvelopeDollars,
    topPullProbPct,
    topShareOfPoolPct: activePool > 0 && !topPulled ? (topBounty / activePool) * 100 : 0,
    dollarsPerChip: regularPoolDollars / totalChipsInPlay,
    chipEquivalentExact,
    chipEquivalent,
    chipEquivalentInStartStacks: chipEquivalentExact / startChips,
    standardRequiredEquityPct,
    adjustedRequiredEquityPct,
    equityDiscountPct: Math.max(0, standardRequiredEquityPct - adjustedRequiredEquityPct),
  };
}

/**
 * Example event behind the page's drum-state table: 1,000 entries, 40,000
 * starting stack, $300 of each entry in the regular pool, and a covering call
 * of 100,000 chips into a 140,000 pot. Inputs only; every result is computed.
 */
export const MYSTERY_DRUM_STATE_EXAMPLES = Object.freeze([
  Object.freeze({ drumState: 'Day-2 Start: $200,000 In 40 Envelopes, $50,000 Top Prize In The Drum', pool: 200000, envelopes: 40, topBounty: 50000 }),
  Object.freeze({ drumState: 'Jackpot Hunt: $68,000 In 8 Envelopes, $50,000 Top Prize Still In The Drum', pool: 68000, envelopes: 8, topBounty: 50000 }),
  Object.freeze({ drumState: 'Depleted Drum: $85,000 In 28 Envelopes After The Top Prize Was Pulled', pool: 85000, envelopes: 28, topBounty: 10000 }),
]);

export function mysteryDrumStateRows({ players = 1000, startChips = 40000, fee = 300, pot = 140000, call = 100000 } = {}) {
  return MYSTERY_DRUM_STATE_EXAMPLES.map((row) => ({
    drumState: row.drumState,
    ...solveMysteryBountySpot({ ...row, players, startChips, fee, pot, call }),
  }));
}

/**
 * Example behind the Markdown benchmark table: 10,000 starting stack, $500 of
 * each entry in the regular pool, calling a 150,000 jam into a 175,000 pot.
 */
export const MYSTERY_MARKDOWN_EXAMPLES = Object.freeze([
  Object.freeze({ label: 'All Top Prizes Live', pool: 180000, envelopes: 20 }),
  Object.freeze({ label: 'Balanced Mid-Day 2 Pool', pool: 125000, envelopes: 25 }),
  Object.freeze({ label: 'Top Prizes Pulled (Minimum Bounties Left)', pool: 15000, envelopes: 15 }),
]);

export function mysteryMarkdownRows({ players = 1000, startChips = 10000, fee = 500, pot = 175000, call = 150000 } = {}) {
  return MYSTERY_MARKDOWN_EXAMPLES.map((row) => ({
    label: row.label,
    ...solveMysteryBountySpot({ ...row, topBounty: 0, players, startChips, fee, pot, call }),
  }));
}

const fmtInt = (n) => Math.round(n).toLocaleString('en-US');

/** The Markdown benchmark table, generated. */
export function mysteryMarkdownTableLines() {
  const rows = mysteryMarkdownRows();
  const base = rows[0];
  return [
    `## Mystery Bounty Envelope Pool State And Calling Benchmarks (${fmtInt(base.startChips)} Starting Stack, $${fmtInt(base.fee)} Regular Pool Per Entry)`,
    `| Remaining Pool State | Envelopes Left | Remaining Bounty Pool | Average Envelope ($) | Chip Equivalent | Required Equity Calling ${fmtInt(base.call)} Into ${fmtInt(base.pot)} (${base.standardRequiredEquityPct.toFixed(1)}% Without A Bounty) |`,
    '| :--- | :--- | :--- | :--- | :--- | :--- |',
    ...rows.map(
      (r) =>
        `| **${r.label}** | ${r.activeEnvelopes} Envelopes | $${fmtInt(r.activePool)} | $${fmtInt(r.avgEnvelopeDollars)} Per Knockout | +${fmtInt(r.chipEquivalent)} Chips (${r.chipEquivalentInStartStacks.toFixed(1)}x Starting Stack) | **${r.adjustedRequiredEquityPct.toFixed(1)}%** |`
    ),
    '',
    `- ${MYSTERY_MODEL_LINE}`,
  ];
}

/** One-line stream-command text, computed. */
export function mysteryStreamLine({ pool, envelopes } = {}) {
  const s = solveMysteryBountySpot({ pool, envelopes, topBounty: 0 });
  return `[Smarter.Poker Mystery Bounty] $${fmtInt(s.pool)} Remaining Across ${s.envelopes} Envelopes: Average Knockout = $${fmtInt(s.avgEnvelopeDollars)} (${s.topPullProbPct.toFixed(1)}% Chance The Next Pull Is The Top Envelope) | Tracker: https://smarter.poker/tools/mystery-bounty-tracker`;
}
