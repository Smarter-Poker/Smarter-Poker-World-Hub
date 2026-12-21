/**
 * Hero finishing distribution under the Malmuth-Harville model.
 *
 * Malmuth-Harville (the model behind every standard ICM calculator): first
 * place is drawn in proportion to chips, then second place among the players
 * left, and so on. This module answers one question exactly: for ONE hero
 * stack against opponents grouped by equal stack, what is the probability the
 * hero finishes 1st, 2nd, 3rd ... ?
 *
 * It is the grouped-stack idea of src/lib/poker/satelliteIcm.mjs generalised
 * from "inside the seats or not" to the full finishing distribution, so a
 * payout ladder with different prizes can be priced. Nothing is sampled or
 * fitted. With a single opponent group (everyone else holds the same stack)
 * the state space is one counter, so fields of tens of thousands are exact.
 *
 * Left out, as in every ICM calculation: blinds and antes, position, future
 * hands and skill.
 */

/** Largest state space the exact enumeration will accept. */
export const HERO_FINISH_MAX_STATES = 1 << 20;

function cleanOpponents(opponents) {
  if (!Array.isArray(opponents)) throw new TypeError('heroFinishIcm: opponents must be an array');
  const live = [];
  for (const g of opponents) {
    const stack = Number(typeof g === 'number' ? g : g?.stack);
    const count = Math.floor(Number(typeof g === 'number' ? 1 : g?.count ?? 1));
    if (!Number.isFinite(stack) || !Number.isFinite(count)) {
      throw new TypeError('heroFinishIcm: every opponent group needs a numeric stack and count');
    }
    if (stack < 0 || count < 0) throw new RangeError('heroFinishIcm: stacks and counts cannot be negative');
    if (stack > 0 && count > 0) live.push({ stack, count });
  }
  return live;
}

/**
 * Exact probability that the hero finishes in each of the first `places`
 * positions.
 *
 * @param {object} input
 * @param {number} input.heroStack Hero chips.
 * @param {Array<number|{stack:number,count?:number}>} input.opponents Every
 *   other player still in, as plain stacks or as groups of equal stacks.
 *   Players with no chips are already out and are ignored.
 * @param {number} input.places How many finishing positions to return.
 * @returns {number[]} result[k] is the probability the hero finishes in
 *   position k + 1. Length is `places`; positions beyond the number of
 *   players left are 0.
 */
export function heroFinishDistribution({ heroStack, opponents = [], places }) {
  const hero = Number(heroStack);
  const want = Math.floor(Number(places));
  if (!Number.isFinite(hero) || hero < 0) throw new RangeError('heroFinishIcm: heroStack must be zero or more');
  if (!Number.isFinite(want) || want < 0) throw new RangeError('heroFinishIcm: places must be zero or more');
  const groups = cleanOpponents(opponents);
  const dist = new Array(want).fill(0);
  if (want === 0 || hero === 0) return dist;

  const opponentCount = groups.reduce((sum, g) => sum + g.count, 0);
  const reach = Math.min(want, opponentCount + 1);

  // Mixed-radix index over "how many of each opponent group already finished
  // ahead of the hero". The hero is, by construction, still undrawn.
  const radix = [];
  let states = 1;
  for (const g of groups) {
    radix.push(states);
    states *= g.count + 1;
    if (states > HERO_FINISH_MAX_STATES) {
      throw new RangeError('heroFinishIcm: too many distinct opponent stacks for exact enumeration');
    }
  }
  const opponentChips = groups.reduce((sum, g) => sum + g.stack * g.count, 0);

  // Every draw moves to a strictly larger index, so one pass in index order
  // reaches each state after everything that feeds it.
  const prob = new Float64Array(states);
  prob[0] = 1;
  const drawn = new Array(groups.length);
  for (let state = 0; state < states; state += 1) {
    const p = prob[state];
    if (p === 0) continue;
    let chipsLeft = hero + opponentChips;
    let draws = 0;
    for (let i = groups.length - 1, rest = state; i >= 0; i -= 1) {
      const d = Math.floor(rest / radix[i]);
      rest -= d * radix[i];
      drawn[i] = d;
      draws += d;
      chipsLeft -= d * groups[i].stack;
    }
    if (draws >= reach) continue;
    // The hero takes the next position...
    dist[draws] += (p * hero) / chipsLeft;
    // ...or one more opponent finishes ahead.
    if (draws + 1 >= reach) continue;
    for (let i = 0; i < groups.length; i += 1) {
      const left = groups[i].count - drawn[i];
      if (left > 0) prob[state + radix[i]] += (p * left * groups[i].stack) / chipsLeft;
    }
  }
  return dist;
}

/**
 * Hero prize equity: the finishing distribution priced against a payout
 * ladder. `payouts[0]` is first prize. Places beyond the ladder pay nothing.
 */
export function heroIcmEquity({ heroStack, opponents = [], payouts = [] }) {
  const ladder = Array.isArray(payouts) ? payouts.map((x) => Number(x) || 0) : [];
  const dist = heroFinishDistribution({ heroStack, opponents, places: ladder.length });
  let equity = 0;
  for (let k = 0; k < dist.length; k += 1) equity += dist[k] * ladder[k];
  return equity;
}
