/**
 * Late-registration calculator: the one place the value of a late entry is
 * computed for /tools/late-reg-calculator and every twin surface (Markdown,
 * share card, MCP tool, stream command).
 *
 * The question: you buy in after part of the field has busted. Your starting
 * stack is the same size as everybody's was, the prize pool already holds
 * every entry, and the survivors hold all the chips. What is that stack worth
 * in prize money?
 *
 * The answer is exact Malmuth-Harville ICM (first place drawn in proportion
 * to chips, then second among the rest, and so on) under ONE stated
 * assumption: every opponent still in holds the same stack. That is, the
 * hero holds one starting stack and the other survivors share the remaining
 * (entries - 1) starting stacks equally. Real fields are uneven, which moves
 * the number; the calculator says so next to the result.
 *
 * The payout ladder is never a constant: it is either passed in explicitly or
 * built by src/lib/poker/tools/payout-calculator.mjs for the field size.
 *
 * Left out: blinds and antes, position, future hands and skill. The projected
 * net EV lines add the player's own ROI and "skill kept" inputs on top; those
 * are the player's assumptions, not model output.
 */

import { heroFinishDistribution } from '../heroFinishIcm.mjs';
import {
  buildPayoutStructure,
  resolvePayoutPreset,
  toNumber,
  PAYOUT_DEFAULTS,
  PAYOUT_MAX_ENTRIES,
} from './payout-calculator.mjs';

export const LATE_REG_MODEL_LINE =
  'Method: Exact Malmuth-Harville ICM For One Starting Stack, Assuming Every Opponent Still In Holds An Equal Stack. Leaves Out Uneven Stacks, Blinds And Antes, Position, Future Hands And Skill.';

export const LATE_REG_PROJECTION_LINE =
  'Projected Net EV Is An Estimate Built From Your Own Inputs: Level 1 Uses Your ROI; Late-Reg Adds The Share Of That Skill Edge You Say You Keep To The ICM Stack Value. Neither Input Is Computed.';

/** The inputs the page opens with; every surface falls back to the same ones. */
export const LATE_REG_DEFAULTS = Object.freeze({
  buyIn: 500,
  rakePct: 10,
  entries: 400,
  remPct: 50,
  bb: 15,
  roiPct: 18,
  keepPct: 50,
  payout: PAYOUT_DEFAULTS.preset,
});

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

/**
 * Solve one late-registration spot.
 *
 * @param {object} raw
 * @param {number} raw.buyIn Total buy-in in dollars, fee included.
 * @param {number} raw.rakePct Fee as a percent of the buy-in.
 * @param {number} raw.entries Total entries when registration closes, the
 *   hero's included.
 * @param {number} raw.remPct Percent of entries still in, the hero included.
 * @param {number} [raw.bb] Starting stack in big blinds at the level entered.
 *   Display only: ICM does not depend on the blinds.
 * @param {number} [raw.roiPct] Player's full-tournament ROI when entering at
 *   Level 1 (their own estimate).
 * @param {number} [raw.keepPct] Share of that skill edge the player expects
 *   to keep entering late (their own assumption).
 * @param {string} [raw.payout] Payout preset id from the payout calculator.
 * @param {number} [raw.paidPct] Percent of entries paid, overriding the preset.
 * @param {number[]} [raw.payouts] Explicit prizes in dollars, first place
 *   first. When given, the prize pool is their sum.
 */
export function solveLateRegSpot(raw = {}) {
  const buyIn = Math.max(1, toNumber(raw.buyIn, LATE_REG_DEFAULTS.buyIn));
  const rakePct = clamp(toNumber(raw.rakePct, LATE_REG_DEFAULTS.rakePct), 0, 90);
  const entries = clamp(Math.round(toNumber(raw.entries, LATE_REG_DEFAULTS.entries)), 2, PAYOUT_MAX_ENTRIES);
  const remPct = clamp(toNumber(raw.remPct, LATE_REG_DEFAULTS.remPct), 0, 100);
  const bb = clamp(toNumber(raw.bb, LATE_REG_DEFAULTS.bb), 1, 10000);
  const roiPct = clamp(toNumber(raw.roiPct, LATE_REG_DEFAULTS.roiPct), -100, 1000);
  const keepPct = clamp(toNumber(raw.keepPct, LATE_REG_DEFAULTS.keepPct), 0, 100);
  const preset = resolvePayoutPreset(raw.payout) || resolvePayoutPreset(LATE_REG_DEFAULTS.payout);

  const rakeDollars = (buyIn * rakePct) / 100;
  const netBuyIn = buyIn - rakeDollars;

  // Players still in, the hero included: at least heads up, at most everyone.
  const playersRemaining = clamp(Math.round((entries * remPct) / 100), 2, entries);
  const opponents = playersRemaining - 1;
  // Hero holds 1 starting stack; the other survivors share the other entries' chips.
  const opponentStackStarts = (entries - 1) / opponents;
  const averageStackStarts = entries / playersRemaining;

  let payouts;
  let payoutLabel;
  let prizePool;
  const explicit = Array.isArray(raw.payouts)
    ? raw.payouts.map((x) => Number(x)).filter((x) => Number.isFinite(x) && x >= 0)
    : [];
  if (explicit.length > 0) {
    payouts = explicit;
    prizePool = explicit.reduce((a, b) => a + b, 0);
    payoutLabel = 'Explicit Payout Ladder';
  } else {
    const structure = buildPayoutStructure({
      entries,
      rebuys: 0,
      buyIn,
      fee: rakeDollars,
      added: 0,
      preset: preset.id,
      paidPct: raw.paidPct,
    });
    payouts = structure.payouts;
    prizePool = structure.prizePool;
    payoutLabel = raw.paidPct !== undefined && raw.paidPct !== null && String(raw.paidPct).trim() !== ''
      ? `Smarter.Poker Default Payout Curve (${structure.placesPaid} Places Paid)`
      : preset.label;
  }
  const placesPaid = payouts.length;

  const finish = heroFinishDistribution({
    heroStack: 1,
    opponents: [{ stack: opponentStackStarts, count: opponents }],
    places: placesPaid,
  });
  let icmEntryValue = 0;
  let cashProbability = 0;
  for (let k = 0; k < finish.length; k += 1) {
    icmEntryValue += finish[k] * payouts[k];
    cashProbability += finish[k];
  }

  // What one starting stack was worth when all stacks were equal at Level 1.
  const level1StackValue = prizePool / entries;
  const icmMultiplier = level1StackValue > 0 ? icmEntryValue / level1StackValue : 1;
  const freeIcmDollars = icmEntryValue - level1StackValue;
  const freeIcmPct = (icmMultiplier - 1) * 100;

  // Projection from the player's own inputs (not model output).
  const level1NetEv = (buyIn * roiPct) / 100;
  const level1SkillDollars = buyIn + level1NetEv - level1StackValue;
  const lateRegNetEv = icmEntryValue + (level1SkillDollars * keepPct) / 100 - buyIn;

  // Edge over the field needed to break even = (buy-in - stack value) / stack value.
  const breakEvenEdgeLevel1Pct = level1StackValue > 0 ? Math.max(0, ((buyIn - level1StackValue) / level1StackValue) * 100) : null;
  const breakEvenEdgeLateRegPct = icmEntryValue > 0 ? Math.max(0, ((buyIn - icmEntryValue) / icmEntryValue) * 100) : null;
  const feeRecoveredPct = buyIn - level1StackValue > 1e-9 ? (freeIcmDollars / (buyIn - level1StackValue)) * 100 : null;

  return {
    basis: 'equal-opponents',
    buyIn,
    rakePct,
    rakeDollars,
    netBuyIn,
    entries,
    remPct,
    playersRemaining,
    eliminated: entries - playersRemaining,
    eliminatedPct: ((entries - playersRemaining) / entries) * 100,
    bb,
    averageStackStarts,
    averageStackBb: bb * averageStackStarts,
    opponentStackStarts,
    opponentStackBb: bb * opponentStackStarts,
    payoutPresetId: explicit.length > 0 ? null : preset.id,
    payoutLabel,
    placesPaid,
    prizePool,
    cashProbabilityPct: cashProbability * 100,
    level1StackValue,
    icmEntryValue,
    icmMultiplier,
    freeIcmDollars,
    freeIcmPct,
    isWorthMoreThanBuyIn: icmEntryValue > buyIn,
    roiPct,
    keepPct,
    level1NetEv,
    lateRegNetEv,
    breakEvenEdgeLevel1Pct,
    breakEvenEdgeLateRegPct,
    feeRecoveredPct,
  };
}

/**
 * Map the page's address-bar keys (buyin, rake, entries, rem, bb, roi, keep,
 * payout) to solveLateRegSpot input. Every surface that reads a shared link
 * uses this, so a link means the same spot everywhere.
 */
export function lateRegInputFromQuery(query = {}) {
  const q = query || {};
  return {
    buyIn: q.buyin ?? q.buyIn,
    rakePct: q.rake,
    entries: q.entries,
    remPct: q.rem,
    bb: q.bb,
    roiPct: q.roi,
    keepPct: q.keep,
    payout: q.payout,
  };
}

/** Field-remaining points shown in the reference table under the calculator. */
export const LATE_REG_LADDER_REMAINING = Object.freeze([100, 75, 60, 50, 40, 25]);

/**
 * The reference table: the same spot solved at fixed shares of the field
 * remaining. Computed for the inputs on screen, never typed in.
 */
export function lateRegReferenceLadder(raw = {}) {
  return LATE_REG_LADDER_REMAINING.map((remPct) => solveLateRegSpot({ ...raw, remPct }));
}

/** "$1,234.56" */
export function formatLateRegDollars(amount) {
  const n = Number(amount) || 0;
  return `${n < 0 ? '-' : ''}$${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** "+3.6%" or "-1.2%" */
export function formatSignedPct(pct, digits = 1) {
  const n = Number(pct) || 0;
  const shown = n.toFixed(digits);
  return `${n >= 0 && Number(shown) >= 0 ? '+' : ''}${shown}%`;
}

/** One plain sentence stating the result and its assumption. */
export function lateRegSummarySentence(spot) {
  return `Late Entry With ${spot.playersRemaining} Of ${spot.entries} Entries Left ($${spot.buyIn.toLocaleString('en-US')} Buy-In, ${spot.rakePct}% Fee, ${spot.payoutLabel}): One Starting Stack Is Worth ${formatLateRegDollars(spot.icmEntryValue)} In Exact ICM Against Equal Opponent Stacks, ${spot.icmMultiplier.toFixed(3)}x Its Level 1 Value Of ${formatLateRegDollars(spot.level1StackValue)}.`;
}
