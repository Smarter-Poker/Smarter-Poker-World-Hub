/**
 * PKO BOUNTY & ICM BUBBLE FACTOR ENGINE
 * -----------------------------------------------------------------------------
 * Pure isomorphic ESM module (zero network, zero DB, zero side effects).
 *
 * Two different kinds of number come out of this file, and every surface that
 * shows them must label them accordingly:
 *
 * 1. computePkoBountyAdjustment: a CHIP-EV RULE OF THUMB, not ICM and not a
 *    solver output. The stated model:
 *      - a buy-in is split between the regular prize pool and the bounty pool
 *        (PKO_CHIP_MODEL.bountyShareOfBuyIn, 50% by default);
 *      - knocking a player out pays PKO_CHIP_MODEL.immediateCashShare of their
 *        bounty in cash now (50%); the rest moves onto the winner's own bounty;
 *      - a starting stack is priced at the regular prize share plus the part
 *        of its own starting bounty its holder does not hand over when busted
 *        (the same convention as /learn/formulas/bounty-chip-equivalence);
 *      - bounty chips = starting stack x cash won now / price of a starting stack.
 *    At the defaults one starting bounty is worth one third of a starting
 *    stack. Until 2026-12-17 this was "0.25 + 0.07 x stage + 0.03 x leverage",
 *    hand-tuned terms with no derivation, shown without an estimate label.
 *    Not modelled: ICM, the future value of the bounty added to your own head,
 *    stage of the tournament, and other players in the pot.
 *
 * 2. computePkoBubbleFactorMatrix: exact Malmuth-Harville ICM bubble factors
 *    (src/lib/poker/tools/icm-calculator.mjs) with one addition: when the hero
 *    covers the villain, the cash paid now for the knockout (bounty dollars x
 *    immediateCashShare) is added to what the hero wins. Bounties must be in
 *    the same currency as the payouts. Nothing is clamped.
 */
import { icmEquities, pairwiseBubbleFactor } from '../poker/tools/icm-calculator.mjs';

/** The stated PKO conversion model. Change the split here, nowhere else. */
export const PKO_CHIP_MODEL = Object.freeze({
  bountyShareOfBuyIn: 0.5,
  immediateCashShare: 0.5,
});

export const PKO_CHIP_MODEL_LINE =
  'Chip EV Rule Of Thumb: Half The Villain Bounty Is Paid Now And Is Converted To Chips At The Price Of A Starting Stack (50/50 Bounty Split). Not Modelled: ICM, The Half Added To Your Own Bounty, Tournament Stage And Other Players.';

export const PKO_MATRIX_MODEL_LINE =
  'Exact Malmuth-Harville ICM Bubble Factors, With Half The Villain Bounty In Dollars Added To A Win That Eliminates Them. Not Modelled: The Half Added To Your Own Bounty, Blinds, Position And Skill.';

/**
 * Starting stacks of chip value per starting bounty won:
 * cash now / (regular share + own bounty kept) = 0.25 / 0.75 = 1/3 at the defaults.
 */
export function pkoBountyChipMultiplier(model = PKO_CHIP_MODEL) {
  const b = Math.min(0.95, Math.max(0, Number(model?.bountyShareOfBuyIn ?? PKO_CHIP_MODEL.bountyShareOfBuyIn)));
  const now = Math.min(1, Math.max(0, Number(model?.immediateCashShare ?? PKO_CHIP_MODEL.immediateCashShare)));
  const cashNow = b * now;
  const stackPrice = 1 - b + b * (1 - now);
  return stackPrice > 0 ? cashNow / stackPrice : 0;
}

function clampFinite(value, min, max, fallback = min) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function roundTo(value, decimals = 2) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  const factor = 10 ** decimals;
  return Math.round(num * factor) / factor;
}

export function computePkoBountyAdjustment({
  heroStackBb,
  villainStackBb,
  potBb,
  callAmountBb,
  startingStackBb = 100,
  villainBountyRatio = 0.5,
  // Accepted for older callers; the stated model does not use them.
  totalRemainingBounties = 9,
  avgStackBb = 40,
} = {}) {
  void totalRemainingBounties;
  void avgStackBb;
  const heroStack = clampFinite(heroStackBb, 0, 100000, 0);
  const villainStack = clampFinite(villainStackBb, 0, 100000, 0);
  const pot = clampFinite(potBb, 0, 1000000, 0);
  const callAmt = clampFinite(callAmountBb, 0, 1000000, 0);
  const startStack = clampFinite(startingStackBb, 1, 100000, 100);
  const bountyRatio = clampFinite(villainBountyRatio, 0, 100, 0.5);

  const coversVillain = heroStack >= villainStack && heroStack > 0 && villainStack > 0;
  const basePotTotal = pot + callAmt;
  const rawPotOddsPct = basePotTotal > 0 && callAmt > 0 ? roundTo((callAmt / basePotTotal) * 100, 2) : 0;

  // Chip-EV rule of thumb (see the file header): cash paid now for the
  // knockout, converted to chips at the price of a starting stack.
  let bountyChipValueBb = 0;
  if (coversVillain && bountyRatio > 0) {
    bountyChipValueBb = roundTo(startStack * bountyRatio * pkoBountyChipMultiplier(), 2);
  }

  const effectivePotBb = roundTo(basePotTotal + bountyChipValueBb, 2);
  const bountyAdjustedOddsPct =
    effectivePotBb > 0 && callAmt > 0 ? roundTo((callAmt / effectivePotBb) * 100, 2) : 0;
  const oddsDiscountPct = roundTo(Math.max(0, rawPotOddsPct - bountyAdjustedOddsPct), 2);
  // Kept for older callers: the drop in required equity, in percentage points.
  // It used to be that drop times 1.65, a multiplier with no derivation.
  const callingRangeWideningPct = coversVillain ? oddsDiscountPct : 0;
  const bountyPowerFactor = coversVillain
    ? roundTo(bountyChipValueBb / startStack, 4)
    : 0;

  let coachingSummary = '';
  if (!coversVillain) {
    coachingSummary =
      'Hero does not cover villain, so zero bounty equity applies and calling thresholds stay tight at full pot odds.';
  } else if (bountyChipValueBb <= 0 || callAmt <= 0) {
    coachingSummary =
      'Hero covers villain cleanly, but without an active bounty call threshold standard Chip-EV ranges govern the spot.';
  } else if (oddsDiscountPct >= 10) {
    coachingSummary =
      `Covering villain adds about ${bountyChipValueBb} BB of bounty value (chip-EV rule of thumb), lowering required equity by ${oddsDiscountPct} points before any ICM adjustment.`;
  } else {
    coachingSummary =
      `Covering villain adds about ${bountyChipValueBb} BB to the effective pot (chip-EV rule of thumb), lowering required equity from ${rawPotOddsPct}% to ${bountyAdjustedOddsPct}% before any ICM adjustment.`;
  }

  return {
    coversVillain,
    rawPotOddsPct,
    bountyChipValueBb,
    effectivePotBb,
    bountyAdjustedOddsPct,
    oddsDiscountPct,
    callingRangeWideningPct,
    bountyPowerFactor,
    coachingSummary,
    isEstimate: true,
    model: 'chip_ev_rule_of_thumb',
    modelLine: PKO_CHIP_MODEL_LINE,
  };
}

export function computeMalmuthHarvilleEquities(stacks, payouts) {
  const list = Array.isArray(stacks) ? stacks : [];
  // One ICM implementation for the whole site: players with no chips are out
  // and hold the lowest places, and prizes beyond the player count are unpaid.
  return icmEquities(
    list.map((s) => clampFinite(s, 0, 1e9, 0)),
    (Array.isArray(payouts) ? payouts : []).map((p) => clampFinite(p, 0, 1e9, 0)),
  );
}

export function computePkoBubbleFactorMatrix(stacks, bounties = [], payouts = [], options = {}) {
  const rawStacks = Array.isArray(stacks) ? stacks.slice(0, 9) : [];
  const cleanStacks = rawStacks.map((s) => clampFinite(s, 0.01, 1e9, 1));
  const n = cleanStacks.length;

  if (n < 2) {
    return {
      playerCount: n,
      icmEquities: n === 1 ? [clampFinite(payouts?.[0], 0, 1e9, 100)] : [],
      matrix: n === 1 ? [[1]] : [],
      pairs: [],
    };
  }

  const cleanBounties = Array.from({ length: n }, (_, idx) => {
    if (!Array.isArray(bounties) || bounties[idx] === undefined || bounties[idx] === null || bounties[idx] === '') {
      return 0;
    }
    return clampFinite(bounties[idx], 0, 1e9, 0);
  });

  let cleanPayouts = Array.isArray(payouts)
    ? payouts.slice(0, n).map((p) => clampFinite(p, 0, 1e9, 0))
    : [];
  while (cleanPayouts.length < n) cleanPayouts.push(0);

  const totalPayoutInput = cleanPayouts.reduce((sum, p) => sum + p, 0);
  if (totalPayoutInput <= 0) {
    // Default proportional top-heavy payout schedule when caller omits payouts
    const defaultShares = [0.5, 0.3, 0.2];
    cleanPayouts = Array.from({ length: n }, (_, idx) =>
      idx < defaultShares.length ? roundTo(defaultShares[idx] * 100, 2) : 0,
    );
  }

  const totalPayouts = cleanPayouts.reduce((sum, p) => sum + p, 0);
  const totalBounties = cleanBounties.reduce((sum, b) => sum + b, 0);
  const bountyUnit = options?.bountyUnit === 'starting_bounties' ? 'starting_bounties' : 'currency';
  let bountyScale = 1;
  if (bountyUnit === 'starting_bounties' && totalBounties > 0) {
    const hasExplicitPool =
      options?.bountyPoolTotal !== undefined && options?.bountyPoolTotal !== null && options?.bountyPoolTotal !== '';
    const bountyPoolTotal = hasExplicitPool
      ? clampFinite(options.bountyPoolTotal, 0, 1e9, totalPayouts)
      : totalPayouts;
    bountyScale = bountyPoolTotal / totalBounties;
  }

  const baseEquities = computeMalmuthHarvilleEquities(cleanStacks, cleanPayouts);
  const matrix = Array.from({ length: n }, () => new Array(n).fill(1));
  const pairs = [];

  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < n; j += 1) {
      if (i === j) {
        matrix[i][j] = 1;
        continue;
      }
      const covers = cleanStacks[i] >= cleanStacks[j];
      // Cash paid now for the knockout, in the payouts' currency. The half
      // that moves onto the hero's own bounty is left out (stated model).
      const bountyCashNow = covers ? cleanBounties[j] * bountyScale * PKO_CHIP_MODEL.immediateCashShare : 0;
      const cell = pairwiseBubbleFactor(cleanStacks, cleanPayouts, i, j, { winBonusDollars: bountyCashNow });
      // No clamp: a satellite-style spot can exceed 5.0 and is reported as computed.
      // null means the hero has nothing to gain, so no ratio exists.
      const bubbleFactor = cell.bubbleFactor === null ? null : roundTo(cell.bubbleFactor, 3);
      const riskPremiumPct = cell.riskPremiumPct === null ? null : roundTo(cell.riskPremiumPct, 2);

      matrix[i][j] = bubbleFactor;
      pairs.push({
        heroIndex: i,
        villainIndex: j,
        covers,
        bubbleFactor,
        riskPremiumPct,
        bountyCashNow: roundTo(bountyCashNow, 2),
      });
    }
  }

  return {
    playerCount: n,
    icmEquities: baseEquities.map((v) => roundTo(clampFinite(v, 0, 1e9, 0), 2)),
    matrix,
    pairs,
    model: 'exact_icm_plus_immediate_bounty_cash',
    modelLine: PKO_MATRIX_MODEL_LINE,
  };
}
