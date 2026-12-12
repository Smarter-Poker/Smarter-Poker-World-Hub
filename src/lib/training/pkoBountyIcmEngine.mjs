/**
 * WAVE 17 PKO BOUNTY & ICM BUBBLE FACTOR ENGINE
 * -----------------------------------------------------------------------------
 * Pure isomorphic ESM module (zero network, zero DB, zero side effects).
 * Computes exact Progressive Knockout (PKO) chip-value conversions, bounty-
 * adjusted pot odds, recommended calling range widening, and pair-wise
 * Malmuth-Harville PKO bubble factor matrices for up to 9 players.
 */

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
  totalRemainingBounties = 9,
  avgStackBb = 40,
} = {}) {
  const heroStack = clampFinite(heroStackBb, 0, 100000, 0);
  const villainStack = clampFinite(villainStackBb, 0, 100000, 0);
  const pot = clampFinite(potBb, 0, 1000000, 0);
  const callAmt = clampFinite(callAmountBb, 0, 1000000, 0);
  const startStack = clampFinite(startingStackBb, 1, 100000, 100);
  const bountyRatio = clampFinite(villainBountyRatio, 0, 100, 0.5);
  const remainingBounties = clampFinite(totalRemainingBounties, 2, 10000, 9);
  const avgStack = clampFinite(avgStackBb, 1, 100000, 40);

  const coversVillain = heroStack >= villainStack && heroStack > 0 && villainStack > 0;
  const basePotTotal = pot + callAmt;
  const rawPotOddsPct = basePotTotal > 0 && callAmt > 0 ? roundTo((callAmt / basePotTotal) * 100, 2) : 0;

  let bountyChipValueBb = 0;
  if (coversVillain && bountyRatio > 0) {
    // Standard 50/50 PKO conversion: immediate 50% cash share equals 0.25x starting stack
    // per starting bounty, plus an equity-weighted future bounty realization share (0.00-0.10x)
    // scaling with tournament stage and hero's stack leverage over the average stack.
    const stageFactor = clampFinite(1 / Math.sqrt(remainingBounties), 0, 1, 0.33);
    const stackLeverage = clampFinite(heroStack / (avgStack * 4), 0, 1, 0.25);
    const bountyChipMultiplier = clampFinite(0.25 + 0.07 * stageFactor + 0.03 * stackLeverage, 0.25, 0.35, 0.28);
    bountyChipValueBb = roundTo(startStack * bountyRatio * bountyChipMultiplier, 2);
  }

  const effectivePotBb = roundTo(basePotTotal + bountyChipValueBb, 2);
  const bountyAdjustedOddsPct =
    effectivePotBb > 0 && callAmt > 0 ? roundTo((callAmt / effectivePotBb) * 100, 2) : 0;
  const oddsDiscountPct = roundTo(Math.max(0, rawPotOddsPct - bountyAdjustedOddsPct), 2);
  const callingRangeWideningPct = coversVillain
    ? roundTo(clampFinite(oddsDiscountPct * 1.65, 0, 45, 0), 2)
    : 0;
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
      `Covering villain adds ${bountyChipValueBb} BB of bounty equity, slashing required equity by ${oddsDiscountPct}% and justifying a much wider call.`;
  } else {
    coachingSummary =
      `Covering villain adds ${bountyChipValueBb} BB to the effective pot, lowering required equity from ${rawPotOddsPct}% to ${bountyAdjustedOddsPct}%.`;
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
  };
}

export function computeMalmuthHarvilleEquities(stacks, payouts) {
  const n = Array.isArray(stacks) ? stacks.length : 0;
  const equities = new Array(n).fill(0);
  if (n === 0) return equities;

  const cleanPayouts = Array.isArray(payouts)
    ? payouts.slice(0, n).map((p) => clampFinite(p, 0, 1e9, 0))
    : [];
  while (cleanPayouts.length < n) cleanPayouts.push(0);

  const activeIndices = [];
  const activeStacks = [];
  const eliminatedIndices = [];
  let totalChips = 0;

  for (let i = 0; i < n; i += 1) {
    const s = clampFinite(stacks[i], 0, 1e9, 0);
    if (s > 0) {
      activeIndices.push(i);
      activeStacks.push(s);
      totalChips += s;
    } else {
      eliminatedIndices.push(i);
    }
  }

  const k = activeIndices.length;
  const m = eliminatedIndices.length;

  // Eliminated players occupy the bottom m finishing positions (indices k .. n - 1).
  if (m > 0 && k > 0) {
    let eliminatedPool = 0;
    for (let place = k; place < n; place += 1) {
      eliminatedPool += cleanPayouts[place];
    }
    const share = eliminatedPool / m;
    for (const idx of eliminatedIndices) {
      equities[idx] = share;
    }
  }

  if (k === 0 || totalChips <= 0) return equities;

  const activePayouts = cleanPayouts.slice(0, k);
  let lastPaidPlace = -1;
  for (let p = 0; p < k; p += 1) {
    if (activePayouts[p] > 0) lastPaidPlace = p;
  }
  if (lastPaidPlace < 0) return equities;

  if (k === 1) {
    equities[activeIndices[0]] = activePayouts[0];
    return equities;
  }

  // Exact O(k * 2^k) bitmask DP for up to 9 active players (zero tail approximation).
  const numStates = 1 << k;
  const prob = new Float64Array(numStates);
  const usedChips = new Float64Array(numStates);
  const popcount = new Uint8Array(numStates);
  const activeEquities = new Float64Array(k);

  prob[0] = 1;

  for (let mask = 1; mask < numStates; mask += 1) {
    const lsb = mask & -mask;
    const bitIdx = 31 - Math.clz32(lsb);
    const prev = mask ^ lsb;
    usedChips[mask] = usedChips[prev] + activeStacks[bitIdx];
    popcount[mask] = popcount[prev] + 1;
  }

  for (let mask = 0; mask < numStates; mask += 1) {
    const pState = prob[mask];
    if (pState <= 0) continue;
    const place = popcount[mask];
    if (place > lastPaidPlace) continue;

    const remChips = totalChips - usedChips[mask];
    if (remChips <= 0) continue;

    const prize = activePayouts[place];
    for (let i = 0; i < k; i += 1) {
      if ((mask & (1 << i)) !== 0) continue;
      const nextProb = pState * (activeStacks[i] / remChips);
      if (prize > 0) {
        activeEquities[i] += nextProb * prize;
      }
      if (place < lastPaidPlace) {
        prob[mask | (1 << i)] += nextProb;
      }
    }
  }

  for (let i = 0; i < k; i += 1) {
    equities[activeIndices[i]] = activeEquities[i];
  }

  return equities;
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

  const totalChips = cleanStacks.reduce((sum, s) => sum + s, 0);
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
      const clash = Math.min(cleanStacks[i], cleanStacks[j]);
      const covers = cleanStacks[i] >= cleanStacks[j];

      const winStacks = [...cleanStacks];
      winStacks[i] = cleanStacks[i] + clash;
      winStacks[j] = Math.max(0, cleanStacks[j] - clash);

      const loseStacks = [...cleanStacks];
      loseStacks[i] = Math.max(0, cleanStacks[i] - clash);
      loseStacks[j] = cleanStacks[j] + clash;

      const winEquities = computeMalmuthHarvilleEquities(winStacks, cleanPayouts);
      const loseEquities = computeMalmuthHarvilleEquities(loseStacks, cleanPayouts);

      // Immediate 50% cash bounty + equity-weighted future share of the 50% added to hero's own head
      const heroWinChipShare = totalChips > 0 ? winStacks[i] / totalChips : 0;
      const bountyEquityGain = covers
        ? cleanBounties[j] * bountyScale * (0.5 + 0.25 * heroWinChipShare)
        : 0;

      const winGain = Math.max(1e-6, winEquities[i] + bountyEquityGain - baseEquities[i]);
      const loseLoss = Math.max(1e-6, baseEquities[i] - loseEquities[i]);
      const rawBf = loseLoss / winGain;
      const bubbleFactor = roundTo(clampFinite(rawBf, 0.5, 5.0, 1.0), 3);
      const riskPremiumPct = roundTo(
        clampFinite((bubbleFactor / (bubbleFactor + 1) - 0.5) * 100, -25, 40, 0),
        2,
      );

      matrix[i][j] = bubbleFactor;
      pairs.push({
        heroIndex: i,
        villainIndex: j,
        covers,
        bubbleFactor,
        riskPremiumPct,
      });
    }
  }

  return {
    playerCount: n,
    icmEquities: baseEquities.map((v) => roundTo(clampFinite(v, 0, 1e9, 0), 2)),
    matrix,
    pairs,
  };
}
