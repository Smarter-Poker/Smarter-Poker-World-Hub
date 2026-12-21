/**
 * River bluff-catching: the one place this math is computed.
 *
 * Model: villain bets a polarized range of `valueCombos` hands that beat
 * hero and `bluffCombos` hands that lose to hero. Hero's own cards remove
 * some of those combos (blockers).
 *   required bluff share = bet / (pot + 2 * bet)
 *   MDF                  = pot / (pot + bet)
 *   bluff share          = effective bluffs / (effective value + effective bluffs)
 *   call EV              = share * (pot + bet) - (1 - share) * bet
 *
 * ONE meaning for the blocker inputs on every surface:
 *   blockerPct       percent of villain's VALUE combos hero's cards remove.
 *                    Positive raises the bluff share. Negative means hero
 *                    unblocks value (adds value combos).
 *   bluffBlockerPct  percent of villain's BLUFF combos hero's cards remove
 *                    (optional, default 0). Positive lowers the bluff share.
 * Combo counts may be given instead of percentages (blockedValueCombos,
 * blockedBluffCombos); both forms go through the same arithmetic.
 *
 * Left out: hands in villain's range that tie or that hero beats for value,
 * raises, rake, and how villain's range was built. The combo counts and
 * blocker percentages are the user's estimates, not derived here.
 */
import { numberOr } from './outs-calculator.mjs';

export const BLUFF_CATCH_DEFAULTS = Object.freeze({
  pot: 100,
  bet: 75,
  valueCombos: 18,
  bluffCombos: 14,
  blockerPct: 25,
  bluffBlockerPct: 0,
});

export const BLOCKER_PCT_MIN = -50;
export const BLOCKER_PCT_MAX = 75;

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

export function solveBluffCatch(input = {}) {
  const d = BLUFF_CATCH_DEFAULTS;
  const pot = Math.max(1, numberOr(input.pot, d.pot));
  const bet = Math.max(1, numberOr(input.bet, d.bet));
  const valueCombos = Math.max(1, numberOr(input.valueCombos, d.valueCombos));
  const bluffCombos = Math.max(0, numberOr(input.bluffCombos, d.bluffCombos));

  let effValue;
  let effBluff;
  let blockerPct;
  let bluffBlockerPct;
  if (input.blockedValueCombos !== undefined || input.blockedBluffCombos !== undefined) {
    const bv = clamp(numberOr(input.blockedValueCombos, 0), 0, valueCombos);
    const bb = clamp(numberOr(input.blockedBluffCombos, 0), 0, bluffCombos);
    effValue = valueCombos - bv;
    effBluff = bluffCombos - bb;
    blockerPct = (bv / valueCombos) * 100;
    bluffBlockerPct = bluffCombos > 0 ? (bb / bluffCombos) * 100 : 0;
  } else {
    blockerPct = clamp(numberOr(input.blockerPct, d.blockerPct), BLOCKER_PCT_MIN, BLOCKER_PCT_MAX);
    bluffBlockerPct = clamp(numberOr(input.bluffBlockerPct, d.bluffBlockerPct), 0, 100);
    effValue = valueCombos * (1 - blockerPct / 100);
    effBluff = bluffCombos * (1 - bluffBlockerPct / 100);
  }

  const share = (v, b) => (v + b > 0 ? b / (v + b) : 0);
  const ev = (s) => s * (pot + bet) - (1 - s) * bet;
  const required = bet / (pot + 2 * bet);
  const unblockedShare = share(valueCombos, bluffCombos);
  const bluffShare = share(effValue, effBluff);
  const callEv = ev(bluffShare);
  const unblockedCallEv = ev(unblockedShare);
  return {
    pot,
    bet,
    valueCombos,
    bluffCombos,
    blockerPct,
    bluffBlockerPct,
    effValueCombos: effValue,
    effBluffCombos: effBluff,
    requiredBluffShare: required,
    mdf: pot / (pot + bet),
    unblockedBluffShare: unblockedShare,
    bluffShare,
    callEv,
    unblockedCallEv,
    blockerEvGain: callEv - unblockedCallEv,
    isProfitableCall: callEv >= 0,
  };
}

/** Input convention: which bet sizes the benchmark table shows (fraction of pot). */
export const BLUFF_CATCH_BENCHMARK_SIZES = Object.freeze([
  Object.freeze({ label: '33% Pot River Block Bet', fraction: 1 / 3 }),
  Object.freeze({ label: '50% Pot River Bet', fraction: 0.5 }),
  Object.freeze({ label: '75% Pot Standard River Barrel', fraction: 0.75 }),
  Object.freeze({ label: '100% Full-Pot River Polarized Bet', fraction: 1 }),
  Object.freeze({ label: '150% River Overbet', fraction: 1.5 }),
  Object.freeze({ label: '200% River Overbet Jam', fraction: 2 }),
]);

/** Benchmark rows computed from the formulas for a 100-unit pot. */
export function bluffCatchBenchmarkRows(sizes = BLUFF_CATCH_BENCHMARK_SIZES) {
  return sizes.map(({ label, fraction }) => {
    const pot = 100;
    const bet = pot * fraction;
    const required = bet / (pot + 2 * bet);
    const mdf = pot / (pot + bet);
    return {
      label,
      bet: Math.round(bet * 100) / 100,
      finalPot: Math.round((pot + 2 * bet) * 100) / 100,
      requiredPct: (required * 100).toFixed(1),
      mdfPct: (mdf * 100).toFixed(1),
      valuePerBluff: ((1 - required) / required).toFixed(2),
    };
  });
}

export const BLUFF_CATCH_METHOD_LINE =
  'Method: Bluff Share = Bluff Combos / All Betting Combos After Blockers; Call EV = Share x (Pot + Bet) - (1 - Share) x Bet; Required Share = Bet / (Pot + 2 x Bet). Not Modelled: Ties, Raises, Rake. Combo Counts Are Your Estimates.';
