/**
 * Satellite ICM: the one place satellite seat math is computed.
 *
 * A satellite pays identical seats, so a player's tournament equity is the
 * probability of finishing inside the seats. This module computes that
 * probability with the Malmuth-Harville finishing-order model (the same model
 * behind every standard ICM calculator): first place is drawn in proportion to
 * chips, then second place among the remaining players, and so on.
 *
 * Nothing here is estimated, sampled or fitted. The dynamic programme below
 * enumerates the model exactly, so the same inputs always give the same
 * numbers on the calculator page, its Markdown twin, the share card, the MCP
 * tool and the stream command. Those five surfaces used to carry five
 * different hand-tuned formulas; see
 * docs/changelog/2026-12-17-satellite-seat-math-is-exact-icm.md.
 *
 * What the model leaves out (callers must say so next to the numbers):
 * blinds and antes, position, future hands, and skill. The all-in comparison
 * is a single heads-up confrontation with no dead money.
 */

/** Largest state space the exact enumeration will accept. */
export const SATELLITE_ICM_MAX_STATES = 1 << 19;

/** Most individually entered stacks the exact enumeration accepts. */
export const SATELLITE_ICM_MAX_EXPLICIT_STACKS = 18;

/**
 * All-in equity against one random hand, heads up, in percent. Standard
 * enumerated preflop values. Used only to translate a required equity into
 * plain "which premiums clear it" wording against the widest possible shove.
 */
export const PREMIUM_EQUITY_VS_RANDOM_HAND = Object.freeze([
  Object.freeze({ hand: 'AA', equityPct: 85.2 }),
  Object.freeze({ hand: 'KK', equityPct: 82.4 }),
  Object.freeze({ hand: 'QQ', equityPct: 79.9 }),
  Object.freeze({ hand: 'JJ', equityPct: 77.5 }),
  Object.freeze({ hand: 'TT', equityPct: 75.0 }),
  Object.freeze({ hand: 'AKs', equityPct: 67.0 }),
  Object.freeze({ hand: 'AKo', equityPct: 65.4 }),
]);

function cleanGroups(groups) {
  if (!Array.isArray(groups)) throw new TypeError('satelliteIcm: groups must be an array');
  const out = [];
  for (const g of groups) {
    const stack = Number(g?.stack);
    const count = Math.floor(Number(g?.count ?? 1));
    if (!Number.isFinite(stack) || !Number.isFinite(count)) {
      throw new TypeError('satelliteIcm: every group needs a numeric stack and count');
    }
    if (stack < 0 || count < 0) throw new RangeError('satelliteIcm: stacks and counts cannot be negative');
    out.push({ stack, count });
  }
  return out;
}

/**
 * Exact Malmuth-Harville probability of finishing inside the seats.
 *
 * @param {Array<{stack:number,count?:number}>} groups Players grouped by equal
 *   stack. A group with count 3 is three separate players holding `stack`
 *   chips each. Individually entered stacks are simply groups of one.
 * @param {number} seats Identical seats awarded.
 * @returns {number[]} For each input group, the probability (0 to 1) that ONE
 *   member of that group wins a seat. Players with no chips are out: 0.
 */
export function seatProbabilitiesByGroup(groups, seats) {
  const all = cleanGroups(groups);
  const S = Math.floor(Number(seats));
  if (!Number.isFinite(S) || S < 0) throw new RangeError('satelliteIcm: seats must be zero or more');

  const result = new Array(all.length).fill(0);
  const live = [];
  all.forEach((g, index) => {
    if (g.stack > 0 && g.count > 0) live.push({ ...g, index });
  });
  const players = live.reduce((sum, g) => sum + g.count, 0);
  if (S === 0 || players === 0) return result;
  if (players <= S) {
    for (const g of live) result[g.index] = 1;
    return result;
  }

  // Mixed-radix index over "how many of each group have already been drawn".
  const radix = [];
  let states = 1;
  for (const g of live) {
    radix.push(states);
    states *= g.count + 1;
    if (states > SATELLITE_ICM_MAX_STATES) {
      throw new RangeError(
        `satelliteIcm: too many distinct stacks for exact enumeration (limit ${SATELLITE_ICM_MAX_EXPLICIT_STACKS} individual stacks)`
      );
    }
  }
  const totalChips = live.reduce((sum, g) => sum + g.stack * g.count, 0);

  // Every draw moves to a strictly larger state index, so one pass in index
  // order visits each state after everything that can reach it.
  const prob = new Float64Array(states);
  prob[0] = 1;
  const drawn = new Array(live.length);
  for (let state = 0; state < states; state += 1) {
    const p = prob[state];
    if (p === 0) continue;
    let remainingChips = totalChips;
    let draws = 0;
    for (let i = live.length - 1, rest = state; i >= 0; i -= 1) {
      const d = Math.floor(rest / radix[i]);
      rest -= d * radix[i];
      drawn[i] = d;
      draws += d;
      remainingChips -= d * live[i].stack;
    }
    if (draws === S) {
      // A finished draw: credit each group with its share of the seats.
      // Members of a group are interchangeable, so one member's chance is
      // the expected number drawn from the group divided by its size.
      for (let i = 0; i < live.length; i += 1) {
        if (drawn[i] > 0) result[live[i].index] += (p * drawn[i]) / live[i].count;
      }
      continue;
    }
    if (draws > S) continue;
    for (let i = 0; i < live.length; i += 1) {
      const left = live[i].count - drawn[i];
      if (left === 0) continue;
      prob[state + radix[i]] += p * ((left * live[i].stack) / remainingChips);
    }
  }
  return result.map((p) => Math.min(1, Math.max(0, p)));
}

/** Seat probability for each individually listed stack. */
export function seatProbabilities(stacks, seats) {
  if (!Array.isArray(stacks)) throw new TypeError('satelliteIcm: stacks must be an array');
  if (stacks.length > SATELLITE_ICM_MAX_EXPLICIT_STACKS) {
    throw new RangeError(`satelliteIcm: at most ${SATELLITE_ICM_MAX_EXPLICIT_STACKS} individual stacks`);
  }
  return seatProbabilitiesByGroup(stacks.map((stack) => ({ stack, count: 1 })), seats);
}

/**
 * Parse a pasted stack list ("220k, 150000 90,000 30k"). Returns positive
 * chip counts in the order given. Thousands separators inside a number are
 * only honoured in the "90,000" shape; otherwise commas separate stacks.
 */
export function parseStackList(text) {
  if (Array.isArray(text)) {
    return text.map(Number).filter((n) => Number.isFinite(n) && n > 0);
  }
  const src = String(text ?? '');
  const out = [];
  const re = /(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*([kKmM])?/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    let n = Number(m[1].replace(/,/g, ''));
    if (m[2]) n *= m[2].toLowerCase() === 'k' ? 1000 : 1000000;
    if (Number.isFinite(n) && n > 0) out.push(Math.round(n));
  }
  return out;
}

function pct(value) {
  return Math.round(value * 1000) / 10;
}

/**
 * Solve one satellite spot.
 *
 * Two ways to describe the table:
 *  - `stacks` + `heroIndex` (+ `villainIndex`): every stack entered. Exact for
 *    that table.
 *  - `heroStack` + `playersRemaining` + `totalChips`: only the hero's stack is
 *    known, so every opponent is given an equal share of the other chips.
 *    Exact for that stated assumption, and labelled as an assumption.
 *
 * The all-in comparison: a villain moves all in, the hero either folds
 * (stacks unchanged) or calls for the smaller of the two stacks.
 *   required equity = (fold - lose) / (win - lose)
 *   bubble factor   = (fold - lose) / (win - fold)
 * where fold, win and lose are the hero's seat probability in each outcome.
 */
export function solveSatelliteSpot(input = {}) {
  const seats = Math.max(1, Math.floor(Number(input.seats) || 0));
  const seatValue = Math.max(0, Number(input.seatValue) || 0);

  let others; // groups other than hero and villain
  let heroStack;
  let villainStack;
  let basis;
  let playersRemaining;
  let totalChips;

  const listed = Array.isArray(input.stacks) ? parseStackList(input.stacks) : [];
  if (listed.length >= 2) {
    if (listed.length > SATELLITE_ICM_MAX_EXPLICIT_STACKS) {
      throw new RangeError(`satelliteIcm: at most ${SATELLITE_ICM_MAX_EXPLICIT_STACKS} individual stacks`);
    }
    const heroIndex = Math.min(listed.length - 1, Math.max(0, Math.floor(Number(input.heroIndex) || 0)));
    let villainIndex = Number.isInteger(input.villainIndex) ? input.villainIndex : -1;
    if (villainIndex < 0 || villainIndex >= listed.length || villainIndex === heroIndex) {
      // Default villain: the biggest other stack (the shove that threatens most).
      villainIndex = -1;
      listed.forEach((s, i) => {
        if (i !== heroIndex && (villainIndex === -1 || s > listed[villainIndex])) villainIndex = i;
      });
    }
    heroStack = listed[heroIndex];
    villainStack = listed[villainIndex];
    others = listed
      .filter((_, i) => i !== heroIndex && i !== villainIndex)
      .map((stack) => ({ stack, count: 1 }));
    playersRemaining = listed.length;
    totalChips = listed.reduce((a, b) => a + b, 0);
    basis = 'every-stack';
  } else {
    playersRemaining = Math.max(2, Math.floor(Number(input.playersRemaining) || 0));
    totalChips = Math.max(0, Number(input.totalChips) || 0);
    heroStack = Math.max(1, Number(input.heroStack) || 0);
    // The hero cannot hold every chip while opponents remain.
    const minOthers = playersRemaining - 1;
    if (totalChips < heroStack + minOthers) totalChips = heroStack + minOthers;
    const each = (totalChips - heroStack) / (playersRemaining - 1);
    villainStack = each;
    others = playersRemaining > 2 ? [{ stack: each, count: playersRemaining - 2 }] : [];
    basis = 'equal-opponents';
  }

  const heroSeat = (hero, villain) =>
    seatProbabilitiesByGroup([{ stack: hero, count: 1 }, { stack: villain, count: 1 }, ...others], seats)[0];

  const effective = Math.min(heroStack, villainStack);
  const fold = heroSeat(heroStack, villainStack);
  const win = heroSeat(heroStack + effective, villainStack - effective);
  const lose = heroSeat(heroStack - effective, villainStack + effective);

  const span = win - lose;
  const gain = win - fold;
  const cost = fold - lose;
  // With the seat already mathematically certain, or nothing to gain, no call
  // can be profitable: required equity is 100% and the factor is unbounded.
  const callCanProfit = span > 1e-12 && gain > 1e-12;
  const requiredEquity = callCanProfit ? Math.min(1, Math.max(0, cost / span)) : 1;
  const bubbleFactor = callCanProfit ? cost / gain : Infinity;

  const clearing = PREMIUM_EQUITY_VS_RANDOM_HAND.filter((h) => h.equityPct / 100 >= requiredEquity).map((h) => h.hand);

  return {
    basis,
    seats,
    playersRemaining,
    spotsFromSeats: Math.max(0, playersRemaining - seats),
    totalChips,
    targetSeatStack: totalChips / seats,
    heroStack,
    villainStack,
    effectiveStack: effective,
    villainCoversHero: villainStack >= heroStack,
    seatProbability: fold,
    seatProbabilityPct: pct(fold),
    seatProbabilityIfCallWins: win,
    seatProbabilityIfCallLoses: lose,
    seatEquityDollars: Math.round(fold * seatValue),
    callCanProfit,
    requiredEquity,
    requiredEquityPct: pct(requiredEquity),
    bubbleFactor,
    premiumsThatClearVsRandomHand: clearing,
  };
}

/** "3.42" for a finite factor, null when no call can be profitable. */
export function formatBubbleFactor(bubbleFactor) {
  return Number.isFinite(bubbleFactor) ? bubbleFactor.toFixed(2) : null;
}

/** One plain sentence on which premiums clear the required equity. */
export function premiumRuling(spot) {
  if (!spot.callCanProfit) {
    return 'No Call Can Gain Seat Equity Here: Winning The All-In Adds Nothing To Your Seat Probability, So Fold Every Hand Including Pocket Aces.';
  }
  const req = spot.requiredEquityPct.toFixed(1);
  const hands = spot.premiumsThatClearVsRandomHand;
  if (hands.length === 0) {
    return `Calling Needs ${req}% Equity. No Hand Has That Much Even Against A Random Hand (Pocket Aces Have 85.2%), So Fold Everything To This All-In.`;
  }
  return `Calling Needs ${req}% Equity. Against A Random Hand, Only ${hands.join(', ')} Clear That Bar; Against A Tighter Shoving Range Fewer Hands Do.`;
}

/**
 * The reference ladder shown under the calculator: the same table, with the
 * hero's stack set to fixed fractions of the target seat stack and every
 * opponent sharing the rest equally. Computed, never typed in.
 */
export const SATELLITE_LADDER_FRACTIONS = Object.freeze([0.25, 0.5, 0.75, 1, 1.15]);

export function satelliteReferenceLadder({ seats, playersRemaining, totalChips, seatValue = 0 }) {
  const S = Math.max(1, Math.floor(Number(seats) || 0));
  const target = Math.max(1, Number(totalChips) || 0) / S;
  return SATELLITE_LADDER_FRACTIONS.map((fraction) => {
    const spot = solveSatelliteSpot({
      seats: S,
      playersRemaining,
      totalChips,
      heroStack: Math.max(1, Math.round(target * fraction)),
      seatValue,
    });
    return { fraction, fractionPct: Math.round(fraction * 100), ...spot };
  });
}
