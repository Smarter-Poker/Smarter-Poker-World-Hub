/**
 * Hold'em outs and draw probability: the one place this math is computed.
 *
 * Model: hypergeometric draw without replacement from the unseen cards
 * (47 after the flop, 46 after the turn), every unseen card equally likely.
 *   next card hits      = outs / unseen
 *   hits by the river   = 1 - C(unseen - outs, 2) / C(unseen, 2)   (flop, two cards)
 *
 * Pot odds convention: `pot` is the pot hero is looking at AFTER the bet
 * went in; hero must put in `call`. Break-even share = call / (pot + call).
 *
 * WHICH probability is compared with the price matters:
 *   - A normal flop call buys ONE card (another bet can follow on the turn),
 *     so the price is compared with the next-card probability.
 *   - Only when the call is all-in on the flop does hero see both cards for
 *     one price; the two-card figure is reported separately under that label.
 *
 * Left out: outs that are not clean (a hit that still loses), redraws
 * against hero, cards known to be dead, and money won on later streets
 * (reported only as the minimum extra amount needed).
 */

export const HOLDEM_UNSEEN_ON_FLOP = 47;
export const HOLDEM_UNSEEN_ON_TURN = 46;
export const OUTS_MIN = 1;
export const OUTS_MAX = 21;

/** Parse a number, keeping a legitimate 0; fall back only on blank or NaN. */
export function numberOr(value, fallback) {
  if (value === null || value === undefined || value === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Probability that at least one of `outs` cards appears among `draws` cards
 * dealt from `unseen` unseen cards (hypergeometric, exact).
 */
export function hitProbability(outs, unseen, draws = 1) {
  const o = Math.max(0, Math.min(unseen, outs));
  let miss = 1;
  for (let i = 0; i < draws; i++) miss *= (unseen - o - i) / (unseen - i);
  return 1 - Math.max(0, miss);
}

export function clampOuts(value, fallback = 9) {
  return Math.max(OUTS_MIN, Math.min(OUTS_MAX, Math.round(numberOr(value, fallback))));
}

export function normalizeStreet(value) {
  return String(value ?? 'flop').toLowerCase() === 'turn' ? 'turn' : 'flop';
}

/**
 * Solve one outs spot. All probabilities are fractions (0 to 1).
 */
export function solveOutsSpot({ outs = 9, street = 'flop', pot = 100, call = 50 } = {}) {
  const o = clampOuts(outs);
  const st = normalizeStreet(street);
  const isTurn = st === 'turn';
  const safePot = Math.max(1, numberOr(pot, 100));
  const safeCall = Math.max(0, numberOr(call, 50));

  const turnHit = hitProbability(o, HOLDEM_UNSEEN_ON_FLOP, 1);
  const riverHit = hitProbability(o, HOLDEM_UNSEEN_ON_TURN, 1);
  const flopToRiver = hitProbability(o, HOLDEM_UNSEEN_ON_FLOP, 2);

  // The headline probability for the chosen street (what the Rule of 4 or 2 estimates).
  const active = isTurn ? riverHit : flopToRiver;
  const rulePct = isTurn ? o * 2 : o * 4;
  // The probability one ordinary call buys: the very next card.
  const nextCard = isTurn ? riverHit : turnHit;

  const required = safeCall / (safePot + safeCall);
  const isDirectCallProfitable = nextCard >= required;
  const minImpliedOdds = Math.max(0, safeCall / nextCard - (safePot + safeCall));
  // Only meaningful on the flop: one price for both cards.
  const isAllInCallProfitable = isTurn ? isDirectCallProfitable : flopToRiver >= required;

  return {
    outs: o,
    street: st,
    isTurn,
    pot: safePot,
    call: safeCall,
    unseen: isTurn ? HOLDEM_UNSEEN_ON_TURN : HOLDEM_UNSEEN_ON_FLOP,
    turnHit,
    riverHit,
    flopToRiver,
    active,
    nextCard,
    rulePct,
    ruleErrorPct: rulePct - active * 100,
    oddsAgainst: (1 - active) / active,
    required,
    isDirectCallProfitable,
    minImpliedOdds,
    isAllInCallProfitable,
  };
}

/** Input convention for the reference table: which draws to show. */
export const OUTS_REFERENCE_DRAWS = Object.freeze([
  Object.freeze({ drawType: 'Pocket Pair To Set', outs: 2 }),
  Object.freeze({ drawType: 'Gutshot Straight Draw', outs: 4 }),
  Object.freeze({ drawType: 'Two Overcards To Top Pair', outs: 6 }),
  Object.freeze({ drawType: 'Open-Ended Straight Draw', outs: 8 }),
  Object.freeze({ drawType: 'Standard Flush Draw', outs: 9 }),
  Object.freeze({ drawType: 'Flush Draw + Gutshot', outs: 12 }),
  Object.freeze({ drawType: 'Combo Flush + Open-Ended Straight', outs: 15 }),
]);

const against = (p) => {
  const r = (1 - p) / p;
  return r < 1 ? `${r.toFixed(2)} : 1 Favorite` : `${r >= 2 ? r.toFixed(1) : r.toFixed(2)} : 1`;
};

/** Reference rows computed from the formulas above (nothing typed in). */
export function outsReferenceRows(draws = OUTS_REFERENCE_DRAWS) {
  return draws.map(({ drawType, outs }) => {
    const turn = hitProbability(outs, 47, 1);
    const river = hitProbability(outs, 46, 1);
    const both = hitProbability(outs, 47, 2);
    const rule = outs * 4;
    const err = rule - both * 100;
    return {
      drawType,
      outs,
      turnPct: (turn * 100).toFixed(2),
      riverPct: (river * 100).toFixed(2),
      flopToRiverPct: (both * 100).toFixed(2),
      turnOdds: against(turn),
      riverOdds: against(river),
      flopToRiverOdds: against(both),
      ruleOf4Pct: rule.toFixed(1),
      ruleOf4Error: `${err >= 0 ? '+' : ''}${err.toFixed(2)}`,
    };
  });
}

export const OUTS_METHOD_LINE =
  'Method: Exact Hypergeometric Draw From 47 Unseen Cards On The Flop And 46 On The Turn. A Normal Call Is Priced Against The Next Card Only. Not Modelled: Dirty Outs, Redraws, Dead Cards, Future Betting.';
