/**
 * Bounty chip equivalent: the one place a knockout bounty is turned into
 * tournament chips. Used by /tools/bounty-calculator, its Markdown twin, the
 * solved-spot block, the MCP tool `calculate_bounty_chip_equity`, the stream
 * command `!bounty`, and (through bountyChipEquivalent) the Mystery Bounty
 * tracker.
 *
 * The formula is the chip-proportional conversion:
 *
 *   dollars per chip = dollars a chip is a claim on / total chips in play
 *   bounty chips     = bounty cash won now / dollars per chip
 *
 * What a chip is a claim on: its share of the regular prize pool, plus, in a
 * progressive knockout, the part of each player's starting bounty that is NOT
 * paid out in cash when they are eliminated (it rides on stacks until the end,
 * so it is prize money still attached to chips). Per entry that is
 *   regular pool per entry + starting bounty x (1 - share paid now).
 * In a standard progressive knockout (half the buy-in to bounties, half of a
 * bounty paid now) one starting bounty is 25 / (50 + 25) = one third of a
 * starting stack, the same derivation published at
 * /learn/formulas/bounty-chip-equivalence and used by the ICM calculator's PKO
 * panel (src/lib/training/pkoBountyIcmEngine.mjs). In a flat knockout (all of
 * the bounty paid now) nothing is retained and a chip is priced on the regular
 * pool alone. Every entry adds the same dollars and the same stack, so the
 * entry count cancels.
 *
 * What the model leaves out (callers must say so next to the numbers):
 * - ICM. Late in a tournament a chip won is worth less than its proportional
 *   share, so the true bounty value in chips is higher than shown.
 * - The value to the winner of the bounty added to their own head.
 * - Add-on or discounted chips that were sold at a different price.
 *
 * Until 2026-12-17 the page used a fixed "one third of a starting stack"
 * constant whatever the split, the Markdown twin a second formula and the MCP
 * tool a third, so one spot showed 6,667, 3,333 and 10,000 chips.
 */

/** Parse a number and keep a legitimate zero. Blank, missing or NaN gives the fallback. */
export function toNumber(value, fallback) {
  if (value === undefined || value === null) return fallback;
  if (typeof value === 'string' && value.trim() === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

export const BOUNTY_DEFAULTS = Object.freeze({
  startStack: 20000,
  startBounty: 50,
  targetBounty: 100,
  /** Percent of the knocked-out player's bounty paid in cash now. 50 is a progressive knockout, 100 a flat knockout. */
  immediateSharePct: 50,
  pot: 15000,
  call: 10000,
});

export const BOUNTY_MODEL_LINE =
  'Method: Bounty Chips = Cash Won Now / Dollars Per Chip, Where A Chip Is Priced On The Regular Prize Pool Plus The Part Of Each Starting Bounty Not Paid Out Now. Chip-Proportional Value Only: No ICM, And The Share Added To Your Own Bounty Is Not Valued.';

/**
 * THE shared conversion.
 *
 * @param {object} input
 * @param {number} input.bountyCashNow Dollars paid to the winner right now.
 * @param {number} input.regularPoolDollars Dollars the chips in play are a claim on: the
 *   regular prize pool plus any bounty money not paid out on elimination.
 * @param {number} input.totalChipsInPlay Chips in play that share that pool.
 * @returns {number} Chips (not rounded). 0 when an input is missing or not positive.
 */
export function bountyChipEquivalent({ bountyCashNow, regularPoolDollars, totalChipsInPlay } = {}) {
  const cash = toNumber(bountyCashNow, 0);
  const pool = toNumber(regularPoolDollars, 0);
  const chips = toNumber(totalChipsInPlay, 0);
  if (!(cash > 0) || !(pool > 0) || !(chips > 0)) return 0;
  const dollarsPerChip = pool / chips;
  return cash / dollarsPerChip;
}

/** Break-even equity, in percent, to call `call` into `pot` when winning also awards `extraChips`. */
export function requiredEquityPct(call, pot, extraChips = 0) {
  const c = toNumber(call, 0);
  const p = toNumber(pot, 0);
  const x = Math.max(0, toNumber(extraChips, 0));
  const finalPot = p + c + x;
  if (!(c > 0) || !(finalPot > 0)) return 0;
  return (c / finalPot) * 100;
}

/**
 * Solve one knockout calling spot from per-entry tournament terms.
 *
 * @param {object} input
 * @param {number} input.startStack Starting stack in chips (chips added per entry).
 * @param {number} input.startBounty Bounty each player starts with, in dollars.
 * @param {number} input.targetBounty Bounty now on the covered player's head, in dollars.
 * @param {number} [input.regularPerEntry] Regular prize pool dollars per entry.
 *   Defaults to the starting bounty (an even split between pool and bounty).
 * @param {number} [input.immediateSharePct] Percent of the target bounty paid now (50 for a progressive knockout).
 * @param {number} input.pot Chips in the pot before the call.
 * @param {number} input.call Chips to call.
 */
export function solveBountySpot(input = {}) {
  const startStack = clamp(toNumber(input.startStack, BOUNTY_DEFAULTS.startStack), 100, 1e9);
  const startBounty = clamp(toNumber(input.startBounty, BOUNTY_DEFAULTS.startBounty), 0.01, 1e9);
  const targetBounty = clamp(toNumber(input.targetBounty, BOUNTY_DEFAULTS.targetBounty), 0, 1e9);
  const regularPerEntry = clamp(toNumber(input.regularPerEntry, startBounty), 0.01, 1e9);
  const immediateSharePct = clamp(toNumber(input.immediateSharePct, BOUNTY_DEFAULTS.immediateSharePct), 0, 100);
  const pot = clamp(toNumber(input.pot, BOUNTY_DEFAULTS.pot), 0, 1e12);
  const call = clamp(toNumber(input.call, BOUNTY_DEFAULTS.call), 1, 1e12);

  const bountyCashNow = targetBounty * (immediateSharePct / 100);
  // One entry stands for the whole field: the entry count cancels.
  // Starting-bounty dollars that stay attached to chips (not paid on a knockout).
  const retainedBountyPerEntry = startBounty * (1 - immediateSharePct / 100);
  const stackPriceDollars = regularPerEntry + retainedBountyPerEntry;
  const chipEquivalentExact = bountyChipEquivalent({
    bountyCashNow,
    regularPoolDollars: stackPriceDollars,
    totalChipsInPlay: startStack,
  });
  const chipEquivalent = Math.round(chipEquivalentExact);
  const standardRequiredEquityPct = requiredEquityPct(call, pot, 0);
  const adjustedRequiredEquityPct = requiredEquityPct(call, pot, chipEquivalent);

  return {
    startStack,
    startBounty,
    targetBounty,
    regularPerEntry,
    immediateSharePct,
    pot,
    call,
    bountyCashNow,
    retainedBountyPerEntry,
    stackPriceDollars,
    dollarsPerChip: stackPriceDollars / startStack,
    bountyMultiplier: targetBounty / startBounty,
    chipEquivalentExact,
    chipEquivalent,
    chipEquivalentPctOfStartStack: (chipEquivalentExact / startStack) * 100,
    standardRequiredEquityPct,
    adjustedRequiredEquityPct,
    equityDiscountPct: Math.max(0, standardRequiredEquityPct - adjustedRequiredEquityPct),
    effectivePotOddsRatio: (pot + chipEquivalent) / call,
  };
}

/** Bounty sizes, as multiples of the starting bounty, shown in every reference table. */
export const BOUNTY_REFERENCE_MULTIPLIERS = Object.freeze([1, 1.5, 2, 3, 4, 6]);

/**
 * Reference rows for a stated example event, generated from solveBountySpot.
 * Nothing here is typed in: change the example and every row follows.
 */
export function bountyReferenceRows({
  startStack = 20000,
  startBounty = 50,
  regularPerEntry = 50,
  immediateSharePct = 50,
  pot = 30000,
  call = 20000,
  multipliers = BOUNTY_REFERENCE_MULTIPLIERS,
} = {}) {
  return multipliers.map((multiplier) => {
    const spot = solveBountySpot({
      startStack,
      startBounty,
      regularPerEntry,
      immediateSharePct,
      targetBounty: startBounty * multiplier,
      pot,
      call,
    });
    return { multiplier, ...spot };
  });
}

const fmtInt = (n) => Math.round(n).toLocaleString('en-US');
const fmtMoney = (n) => (Number.isInteger(n) ? fmtInt(n) : n.toFixed(2));

/** One-line stream-command text, computed. */
export function bountyStreamLine(input = {}) {
  const s = solveBountySpot({ pot: 30000, call: 20000, ...input });
  return `[Smarter.Poker Bounty Math] $${fmtMoney(s.targetBounty)} Bounty, ${s.immediateSharePct}% Paid Now ($${fmtMoney(s.bountyCashNow)}), $${fmtMoney(s.regularPerEntry)} Regular Pool Per ${fmtInt(s.startStack)} Chip Stack = +${fmtInt(s.chipEquivalent)} Chips (Cash / Dollars Per Chip, No ICM) | Calling ${fmtInt(s.call)} Into ${fmtInt(s.pot)} Needs ${s.adjustedRequiredEquityPct.toFixed(1)}% Instead Of ${s.standardRequiredEquityPct.toFixed(1)}% | PKO & Mystery Calculator: https://smarter.poker/tools/bounty-calculator`;
}
