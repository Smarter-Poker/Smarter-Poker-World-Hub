/**
 * Pot odds, required equity, MDF and bluff share: the one place this math
 * is computed.
 *
 * Convention: `pot` is the pot BEFORE the bet, `bet` is the bet hero faces.
 *   pot odds            = (pot + bet) : bet
 *   required equity     = bet / (pot + 2 * bet)       (call's break-even share)
 *   MDF                 = pot / (pot + bet)           (minimum defense frequency)
 *   alpha               = bet / (pot + bet) = 1 - MDF (how often a pure bluff must work)
 *   bluff share         = bet / (pot + 2 * bet)       (share of bluffs in a polarized
 *                                                      river betting range that makes
 *                                                      the caller indifferent)
 * Alpha and bluff share are different quantities. A pot-sized bet has
 * alpha 50% but a bluff share of 33.3% (one bluff for every two value bets).
 *
 * Draw odds use the hypergeometric model in outs-calculator.mjs.
 *
 * Left out: implied odds, reverse implied odds, raises, rake, and range
 * composition (MDF and bluff share are indifference points for a polarized
 * range against a bluff catcher, not solver output for a specific spot).
 */
import { hitProbability, numberOr } from './outs-calculator.mjs';

export const POT_ODDS_OUTS_MAX = 25;

export function solvePotOdds({ pot = 100, bet = 50, outs = 9 } = {}) {
  const safePot = Math.max(1, numberOr(pot, 100));
  const safeBet = Math.max(1, numberOr(bet, 50));
  // 0 outs is a real input (a pure bluff catcher); it is not replaced by 9.
  const safeOuts = Math.max(0, Math.min(POT_ODDS_OUTS_MAX, Math.round(numberOr(outs, 9))));
  const totalBeforeCall = safePot + safeBet;
  const finalPot = safePot + 2 * safeBet;
  const requiredEquity = safeBet / finalPot;
  const mdf = safePot / totalBeforeCall;
  const turnHit = hitProbability(safeOuts, 47, 1);
  const riverHit = hitProbability(safeOuts, 46, 1);
  const flopToRiver = hitProbability(safeOuts, 47, 2);
  return {
    pot: safePot,
    bet: safeBet,
    outs: safeOuts,
    totalBeforeCall,
    finalPot,
    requiredEquity,
    potOddsRatio: totalBeforeCall / safeBet,
    mdf,
    alpha: 1 - mdf,
    bluffShare: safeBet / finalPot,
    betFractionOfPot: safeBet / safePot,
    turnHit,
    riverHit,
    flopToRiver,
    profitableTurnCall: turnHit >= requiredEquity,
    profitableAllInFlopCall: flopToRiver >= requiredEquity,
  };
}

/** Input convention: the bet sizes the reference table shows (fraction of pot). */
export const STANDARD_BET_FRACTIONS = Object.freeze([
  Object.freeze({ label: '20% Pot (Block Bet)', fraction: 0.2 }),
  Object.freeze({ label: '25% Pot (Quarter Pot)', fraction: 0.25 }),
  Object.freeze({ label: '33% Pot (Third Pot)', fraction: 1 / 3 }),
  Object.freeze({ label: '50% Pot (Half Pot)', fraction: 0.5 }),
  Object.freeze({ label: '66% Pot (Two-Thirds Pot)', fraction: 2 / 3 }),
  Object.freeze({ label: '75% Pot (Three-Quarters Pot)', fraction: 0.75 }),
  Object.freeze({ label: '100% Pot (Full Pot)', fraction: 1 }),
  Object.freeze({ label: '150% Pot (1.5x Overbet)', fraction: 1.5 }),
  Object.freeze({ label: '200% Pot (2x Overbet)', fraction: 2 }),
]);

const ratioText = (x) => {
  const r = Number(x.toFixed(2));
  return `${Number.isInteger(r * 10) ? r.toFixed(1) : r.toFixed(2)} : 1`;
};
const pct1 = (p) => `${(p * 100).toFixed(1)}%`;

/** Reference rows computed from the formulas (nothing typed in). */
export function betSizeRows(sizes = STANDARD_BET_FRACTIONS) {
  return sizes.map(({ label, fraction }) => {
    const s = solvePotOdds({ pot: 1000, bet: 1000 * fraction, outs: 0 });
    return {
      label,
      pct: Number((fraction * 100).toFixed(2)),
      ratio: ratioText(s.potOddsRatio),
      reqEquity: pct1(s.requiredEquity),
      mdf: pct1(s.mdf),
      alpha: pct1(s.alpha),
      bluffRatio: `${pct1(s.bluffShare)} Bluffs / ${pct1(1 - s.bluffShare)} Value`,
    };
  });
}

/** Input convention: the draws the reference table shows. */
export const COMMON_DRAW_LIST = Object.freeze([
  Object.freeze({ draw: 'Open-Ended Straight + Flush Draw (Combo)', outs: 15 }),
  Object.freeze({ draw: 'Flush Draw + Gutshot Straight Draw', outs: 12 }),
  Object.freeze({ draw: 'Standard Nut Flush Draw', outs: 9 }),
  Object.freeze({ draw: 'Open-Ended Straight Draw (OESD)', outs: 8 }),
  Object.freeze({ draw: 'Two Overcards To Top Pair', outs: 6 }),
  Object.freeze({ draw: 'Two Pair Drawing To Full House Or Trips To Quads', outs: 4 }),
  Object.freeze({ draw: 'Gutshot Straight Draw (Inside Straight)', outs: 4 }),
  Object.freeze({ draw: 'Pocket Pair Drawing To Set', outs: 2 }),
]);

export function commonDrawRows(draws = COMMON_DRAW_LIST) {
  return draws.map(({ draw, outs }) => ({
    draw,
    outs,
    flopTurn: pct1(hitProbability(outs, 47, 1)),
    flopRiver: pct1(hitProbability(outs, 47, 2)),
    rule42: `${outs * 4}% / ${outs * 2}%`,
  }));
}

export const POT_ODDS_METHOD_LINE =
  'Method: Required Equity = Bet / (Pot + 2 x Bet); MDF = Pot / (Pot + Bet); Bluff Share = Bet / (Pot + 2 x Bet); Draws Are Exact Hypergeometric. Not Modelled: Implied Odds, Raises, Rake, Range Composition.';
