/**
 * Stack-to-pot ratio: the one place SPR and its geometric sizes are computed.
 *
 * Method: SPR = effective stack / pot. The equal bet that gets the stack in
 * over N called streets is the geometric fraction
 *   s = ((1 + 2 x SPR)^(1/N) - 1) / 2
 * taken from the geometric module, so this page and the geometric page can
 * never disagree. Every row of the reference table is computed here; the
 * typed-in table it replaces had three wrong 3-street cells (70.1, 99.3 and
 * 121.0 where the formula gives 70.5, 100.0 and 122.4).
 *
 * What it leaves out: the commitment zones are a rule of thumb (bands at SPR
 * 2.5 and 6.5), not a solver output, and are labelled that way. Hand strength,
 * ranges, position and bet-size tells are not modelled.
 */
import { geometricFraction, parseAmount } from './geometric-bet-calculator.mjs';

export { parseAmount };

export const SPR_MIN_POT = 0.01;
export const SPR_DEFAULTS = Object.freeze({ pot: 100, stack: 400 });
export const SPR_ZONE_BANDS = Object.freeze({ lowMax: 2.5, mediumMax: 6.5 });

/** Rule-of-thumb zone. One set of bands for every surface. */
export function sprZone(spr) {
  if (spr <= SPR_ZONE_BANDS.lowMax) {
    return {
      key: 'low',
      title: 'Low SPR Commitment Zone (SPR <= 2.5)',
      advice:
        'Rule Of Thumb: Top Pair Top Kicker, Overpairs, And Strong Combo Draws Are Usually Committed. Favor Small Geometric Bets Or Two-Street Shoves.',
    };
  }
  if (spr <= SPR_ZONE_BANDS.mediumMax) {
    return {
      key: 'medium',
      title: 'Medium SPR Tactical Zone (SPR 2.5 To 6.5)',
      advice:
        'Rule Of Thumb: Typical 3-Bet Pot Depth. Overpairs And Strong Top Pairs Often Play For Stacks Across Three Geometric Streets, While Speculative Draws Need Direct Equity.',
    };
  }
  return {
    key: 'deep',
    title: 'Deep SPR Implied Odds Zone (SPR > 6.5)',
    advice:
      'Rule Of Thumb: Single-Raised Deepstack Depth. Be Careful Stacking Off With One-Pair Hands; Sets, Nut Flush Draws, And Polarized Overbets Gain Value Across Multiple Streets.',
  };
}

/** Map the page's URL keys (pot, stack) and API names onto module input. */
export function parseSprQuery(query = {}, defaults = SPR_DEFAULTS) {
  return {
    pot: Math.max(SPR_MIN_POT, parseAmount(query.pot ?? query.pot_size, defaults.pot)),
    stack: Math.max(0, parseAmount(query.stack ?? query.effectiveStack ?? query.effective_stack, defaults.stack)),
  };
}

export function solveSpr(input = {}) {
  const pot = Math.max(SPR_MIN_POT, parseAmount(input.pot, SPR_DEFAULTS.pot));
  const stack = Math.max(0, parseAmount(input.stack ?? input.effectiveStack, SPR_DEFAULTS.stack));
  const spr = stack / pot;
  const s1 = geometricFraction(pot, stack, 1);
  const s2 = geometricFraction(pot, stack, 2);
  const s3 = geometricFraction(pot, stack, 3);

  const twoBet1 = pot * s2;
  const twoPot1 = pot + 2 * twoBet1;
  const flopBet = pot * s3;
  const potTurn = pot + 2 * flopBet;
  const turnBet = potTurn * s3;
  const potRiver = potTurn + 2 * turnBet;

  return {
    pot,
    stack,
    spr,
    geo1: s1,
    geo2: s2,
    geo3: s3,
    twoStreet: { bet1: twoBet1, potAfter1: twoPot1, bet2: twoPot1 * s2 },
    threeStreet: { flopBet, potOnTurn: potTurn, turnBet, potOnRiver: potRiver, riverBet: potRiver * s3 },
    finalPot: pot + 2 * stack,
    zone: sprZone(spr),
  };
}

/** SPR values shown in the reference table, with a plain description of where each comes up. */
export const SPR_REFERENCE_INPUTS = Object.freeze([
  Object.freeze({ spr: 1, spot: 'Large 4-Bet Pot', guide: 'Any Top Pair, Overpair, Or Strong Draw Is Usually Committed' }),
  Object.freeze({ spr: 2, spot: 'Small 4-Bet Pot Or Short-Stack Flop', guide: 'Overpairs And Top Pair Top Kicker Usually Stack Off' }),
  Object.freeze({ spr: 4, spot: 'Typical 100BB 3-Bet Pot', guide: 'Strong Top Pair, Overpairs And Combo Draws Play Three Streets' }),
  Object.freeze({ spr: 6.5, spot: 'Multiway Single-Raised Pot Or Squeeze Pot', guide: 'Two Pair Or Better Wanted For Three Full Value Streets' }),
  Object.freeze({ spr: 13, spot: 'Heads-Up Single-Raised 100BB Cash Pot', guide: 'Sets, Straights, Flushes And Polarized Bluffs' }),
  Object.freeze({ spr: 20, spot: 'Deepstack 150BB To 200BB Cash Game', guide: 'Nut Hands Dominate; One-Pair Hands Exercise Pot Control' }),
]);

const pct = (fraction) => `${(fraction * 100).toFixed(1)}% Pot`;

/** Reference rows, every sizing cell computed by geometricFraction. */
export function sprReferenceRows() {
  return SPR_REFERENCE_INPUTS.map((row) => ({
    sprValue: row.spr,
    spr: `${row.spr.toFixed(1)} SPR`,
    preflopSpot: row.spot,
    geo1: pct(geometricFraction(1, row.spr, 1)),
    geo2: pct(geometricFraction(1, row.spr, 2)),
    geo3: pct(geometricFraction(1, row.spr, 3)),
    commitmentRule: row.guide,
  }));
}

export const SPR_METHOD_LINE =
  'Method: SPR = Effective Stack / Pot, Equal-Bet Sizing S = ((1 + 2 x SPR)^(1/N) - 1) / 2. The Zones Are A Rule Of Thumb (Bands At SPR 2.5 And 6.5). Not Modelled: Hand Strength, Ranges, Position.';
