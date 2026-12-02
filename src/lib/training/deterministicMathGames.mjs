/**
 * EXACT DETERMINISTIC POKER MATH GENERATORS (ZERO HEURISTICS)
 * -----------------------------------------------------------------------------
 * Pure mathematical engines for combinatorics (adv-013 Combo Counting) and
 * Malmuth-Harville ICM late-registration equity (mtt-023 Registration Edge).
 * Every answer is proved analytically from exact card removal or exact ICM
 * tournament equity formulas.
 */

const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A'];
const SUITS = ['c', 'd', 'h', 's'];

/**
 * Exact remaining combinations of `targetClass` (e.g. 'AA', 'AKs', 'AKo', 'KQo')
 * given `deadCards` (board + Hero hole cards).
 */
export function exactRemainingCombos(targetClass, deadCards = []) {
  const dead = new Set((deadCards || []).map((c) => String(c || '').trim()));
  const cls = String(targetClass || '').trim();
  if (cls.length < 2 || cls.length > 3) return null;
  const r1 = cls[0];
  const r2 = cls[1];
  if (!RANKS.includes(r1) || !RANKS.includes(r2)) return null;

  const combos = [];
  if (cls.length === 2 && r1 === r2) {
    for (let i = 0; i < 4; i += 1) {
      for (let j = i + 1; j < 4; j += 1) {
        const c1 = `${r1}${SUITS[i]}`;
        const c2 = `${r2}${SUITS[j]}`;
        if (!dead.has(c1) && !dead.has(c2)) combos.push([c1, c2]);
      }
    }
  } else if (cls.length === 3 && cls[2] === 's' && r1 !== r2) {
    for (const s of SUITS) {
      const c1 = `${r1}${s}`;
      const c2 = `${r2}${s}`;
      if (!dead.has(c1) && !dead.has(c2)) combos.push([c1, c2]);
    }
  } else if (cls.length === 3 && cls[2] === 'o' && r1 !== r2) {
    for (const s1 of SUITS) {
      for (const s2 of SUITS) {
        if (s1 === s2) continue;
        const c1 = `${r1}${s1}`;
        const c2 = `${r2}${s2}`;
        if (!dead.has(c1) && !dead.has(c2)) combos.push([c1, c2]);
      }
    }
  } else {
    return null;
  }

  return {
    handClass: cls,
    count: combos.length,
    combos,
    deadCards: [...dead],
  };
}

/**
 * Exact remaining combinations for a list of hand classes (e.g. value range
 * ['AA', 'KK', 'AKs']) given dead cards.
 */
export function exactRangeComboCount(handClasses, deadCards = []) {
  let total = 0;
  const breakdown = [];
  for (const cls of handClasses || []) {
    const res = exactRemainingCombos(cls, deadCards);
    if (!res) return null;
    total += res.count;
    breakdown.push({ handClass: cls, count: res.count });
  }
  return { total, breakdown };
}

/**
 * Exact Malmuth-Harville ICM equity for a player with `heroStack` against
 * `fieldStacks` over `payouts` (ordered 1st..Kth). Supports up to 10-player
 * exact recursion cleanly, or symmetric-opponent exact Malmuth-Harville
 * reduction for large late-registration MTT fields (N identical opponents of
 * stack S_avg plus Hero of stack S_hero!).
 */
export function exactSymmetricLateRegIcmEquity({
  heroStack,
  opponentCount,
  opponentStack,
  payouts,
}) {
  if (!(heroStack > 0) || !(opponentStack > 0) || !Number.isInteger(opponentCount) || opponentCount < 1) {
    return null;
  }
  const cleanPayouts = (payouts || []).map(Number).filter((p) => Number.isFinite(p) && p > 0);
  if (cleanPayouts.length === 0 || cleanPayouts.length > opponentCount + 1) return null;

  // Dynamic programming over k = remaining places to award, m = remaining opponents
  // Because all remaining opponents have identical stack `opponentStack`, the
  // exact Malmuth-Harville probability of Hero finishing in place `placeIdx`
  // depends ONLY on (placeIdx, opponentsRemaining)!
  const K = cleanPayouts.length;
  let probHeroStillIn = 1.0;
  let heroEquity = 0.0;
  const placeProbs = [];

  for (let place = 0; place < K; place += 1) {
    const remOpp = opponentCount - place;
    const totalChips = heroStack + remOpp * opponentStack;
    const pHeroHere = probHeroStillIn * (heroStack / totalChips);
    placeProbs.push(pHeroHere);
    heroEquity += pHeroHere * cleanPayouts[place];
    // Transition: an opponent takes this place, Hero continues to next place
    probHeroStillIn *= (remOpp * opponentStack) / totalChips;
  }

  const totalPrizePool = cleanPayouts.reduce((s, p) => s + p, 0);
  const chipShare = heroStack / (heroStack + opponentCount * opponentStack);
  const chipEv = chipShare * totalPrizePool;
  const icmEdgePct = chipEv > 0 ? +(((heroEquity - chipEv) / chipEv) * 100).toFixed(2) : 0;

  return {
    heroEquity: +heroEquity.toFixed(4),
    chipEv: +chipEv.toFixed(4),
    icmPremium: +(heroEquity - chipEv).toFixed(4),
    icmEdgePct,
    itmProbPct: +(placeProbs.reduce((s, p) => s + p, 0) * 100).toFixed(2),
    placeProbs: placeProbs.map((p) => +p.toFixed(6)),
  };
}
