/**
 * Exact Malmuth-Harville ICM & Chip-Chop Tournament Deal Calculator
 *
 * Zero-paywall player & TD deal calculator for live tournaments on Smarter.Poker.
 * Computes exact ICM equity (Malmuth-Harville recursive probabilities for up to 10
 * remaining players), proportional Chip-Chop, and Even-Chop with optional "Save For 1st".
 */

export const MAX_ICM_PLAYERS = 10;

function roundCents(val) {
  return Math.round((Number(val) || 0) * 100) / 100;
}

/**
 * Exact Malmuth-Harville ICM expected values for `stacks` against `prizes`.
 * For N <= 10, uses exact recursive probability enumeration with memoization.
 */
export function computeExactIcmPayouts(rawStacks = [], rawPrizes = []) {
  const stacks = (Array.isArray(rawStacks) ? rawStacks : [])
    .map((s) => Math.max(0, Number(s) || 0))
    .slice(0, MAX_ICM_PLAYERS);
  const n = stacks.length;
  if (n === 0) return [];

  const totalChips = stacks.reduce((sum, s) => sum + s, 0);
  const prizes = (Array.isArray(rawPrizes) ? rawPrizes : [])
    .map((p) => Math.max(0, Number(p) || 0))
    .slice(0, n);

  while (prizes.length < n) prizes.push(0);

  if (totalChips <= 0) {
    const totalPrize = prizes.reduce((sum, p) => sum + p, 0);
    const even = n > 0 ? roundCents(totalPrize / n) : 0;
    return stacks.map(() => even);
  }

  const paidPlaces = prizes.filter((p) => p > 0).length;
  if (paidPlaces === 0) return stacks.map(() => 0);

  // Dynamic programming over active player bitmasks
  const memo = new Map();

  function recurse(mask, placeIdx, remainingChips) {
    if (placeIdx >= paidPlaces || remainingChips <= 0) {
      return new Float64Array(n);
    }
    const key = `${mask}:${placeIdx}`;
    const cached = memo.get(key);
    if (cached) return cached;

    const ev = new Float64Array(n);
    const prize = prizes[placeIdx];

    for (let i = 0; i < n; i++) {
      if ((mask & (1 << i)) === 0) continue;
      const stack = stacks[i];
      if (stack <= 0) continue;
      const prob = stack / remainingChips;
      ev[i] += prob * prize;

      if (placeIdx + 1 < paidPlaces) {
        const sub = recurse(mask ^ (1 << i), placeIdx + 1, remainingChips - stack);
        for (let j = 0; j < n; j++) {
          if (j !== i && (mask & (1 << j)) !== 0) {
            ev[j] += prob * sub[j];
          }
        }
      }
    }

    memo.set(key, ev);
    return ev;
  }

  const fullMask = (1 << n) - 1;
  const rawEv = recurse(fullMask, 0, totalChips);
  return Array.from(rawEv, (v) => roundCents(v));
}

/**
 * Full deal breakdown: Exact ICM, Chip-Chop (with locked minimum payout floor),
 * Even-Chop, and optional "Save For 1st" holdback.
 */
export function computeTournamentDealBreakdown({
  players = [],
  prizes = [],
  saveForFirst = 0,
} = {}) {
  const list = (Array.isArray(players) ? players : [])
    .slice(0, MAX_ICM_PLAYERS)
    .map((p, idx) => ({
      name: String(p?.name || `Player ${idx + 1}`).trim() || `Player ${idx + 1}`,
      chips: Math.max(0, Number(p?.chips) || 0),
    }));

  const n = list.length;
  if (n === 0) {
    return { total_prize_pool: 0, distributable_pool: 0, save_for_first: 0, total_chips: 0, rows: [] };
  }

  const cleanPrizes = (Array.isArray(prizes) ? prizes : [])
    .map((p) => Math.max(0, Number(p) || 0))
    .slice(0, n);
  while (cleanPrizes.length < n) cleanPrizes.push(0);

  const totalPrizePool = roundCents(cleanPrizes.reduce((s, p) => s + p, 0));
  const holdback = Math.min(totalPrizePool, Math.max(0, roundCents(saveForFirst)));
  const distributable = roundCents(Math.max(0, totalPrizePool - holdback));

  // Scale prize ladder proportionally if a "Save For 1st" holdback is set
  const scale = totalPrizePool > 0 ? distributable / totalPrizePool : 0;
  const scaledPrizes = cleanPrizes.map((p) => p * scale);

  const stacks = list.map((p) => p.chips);
  const totalChips = stacks.reduce((s, c) => s + c, 0);

  const icmValues = computeExactIcmPayouts(stacks, scaledPrizes);
  const minPrizeFloor = Math.min(...scaledPrizes);
  const chipChopRemainder = Math.max(0, distributable - minPrizeFloor * n);
  const evenShare = n > 0 ? roundCents(distributable / n) : 0;

  const rows = list.map((p, idx) => {
    const sharePct = totalChips > 0 ? (p.chips / totalChips) * 100 : 100 / n;
    const chipChop = roundCents(
      minPrizeFloor + (totalChips > 0 ? chipChopRemainder * (p.chips / totalChips) : chipChopRemainder / n)
    );
    return {
      name: p.name,
      chips: p.chips,
      chip_pct: roundCents(sharePct),
      icm_payout: icmValues[idx] || 0,
      chip_chop_payout: chipChop,
      even_chop_payout: evenShare,
    };
  });

  return {
    total_prize_pool: totalPrizePool,
    distributable_pool: distributable,
    save_for_first: holdback,
    total_chips: totalChips,
    rows,
  };
}
