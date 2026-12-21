/**
 * 3-bet, squeeze and 4-bet arithmetic: the one place /tools/3bet-calculator,
 * its Markdown twin, the solved-spot block and the stream command `!3bet` get
 * their numbers.
 *
 * Two different kinds of number live here and they are labelled differently:
 *
 * 1. THE SIZING RULE (a convention, not solver output). 3-bet to 3x the open
 *    in position or 4x out of position, plus 1x the open per cold caller, plus
 *    0.5x at 140 big blinds or deeper, rounded to the nearest half big blind
 *    and capped at the stack. The 4-bet rule is 2.15x the 3-bet in position or
 *    2.45x out of position, becoming an all-in when it would reach 36% of the
 *    stack. Surfaces call these "Standard Sizing Rule".
 *
 * 2. EXACT ARITHMETIC on whatever size is used:
 *    pot before the 3-bet   = 1.5 (blinds) + open * (1 + callers)
 *    break-even fold equity = 3-bet / (3-bet + pot before the 3-bet)
 *    minimum defense freq.  = 1 - break-even fold equity
 *    opener's call          = 3-bet - open
 *    opener's pot odds      = call / (pot before the 3-bet + 3-bet + call)
 *    flop pot if called     = 2 * 3-bet + 1.5 + callers * open
 *    flop SPR               = (stack - 3-bet) / flop pot
 *
 * What the model leaves out: rake, antes, the 3-bettor's own posted blind
 * (the full 1.5 big blinds are counted as dead money), cold callers
 * continuing, and hand ranges.
 *
 * Until 2026-12-17 the page's pot-odds line subtracted the open twice
 * (35.7% shown for the 7.5 BB in-position 3-bet; the arithmetic gives 30.3%).
 */

export function toNumber(value, fallback) {
  if (value === undefined || value === null) return fallback;
  if (typeof value === 'string' && value.trim() === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

const roundHalf = (n) => Math.round(n * 2) / 2;

export const THREE_BET_DEFAULTS = Object.freeze({ open: 2.5, callers: 0, stack: 100, pos: 'IP' });

/** The stated convention. Change it here and every surface and table follows. */
export const THREE_BET_SIZING_RULE = Object.freeze({
  ipMultiplier: 3.0,
  oopMultiplier: 4.0,
  perCallerMultiplier: 1.0,
  deepStackBb: 140,
  deepBonusMultiplier: 0.5,
  fourBetIpMultiplier: 2.15,
  fourBetOopMultiplier: 2.45,
  fourBetJamStackFraction: 0.36,
  blindsBb: 1.5,
});

export const THREE_BET_RULE_TEXT =
  'Standard Sizing Rule: 3x The Open In Position Or 4x Out Of Position, Plus 1x Per Cold Caller, Plus 0.5x At 140 BB Or Deeper. A Convention, Not Solver Output.';

export const THREE_BET_MODEL_LINE =
  'Method: Sizes Follow The Standard Sizing Rule (A Convention). Fold Equity, MDF, Pot Odds And SPR Are Exact Arithmetic On That Size. Not Modelled: Rake, Antes, Your Own Posted Blind, Callers Continuing, Hand Ranges.';

export function normalizePosition(value) {
  return String(value ?? 'IP').toUpperCase() === 'OOP' ? 'OOP' : 'IP';
}

/**
 * @param {object} input
 * @param {number} input.open Open raise size in big blinds.
 * @param {number} [input.callers] Cold callers between the opener and Hero.
 * @param {'IP'|'OOP'} [input.pos] Hero's postflop position.
 * @param {number} [input.stack] Effective stack in big blinds.
 * @param {number} [input.threeBetSize] Use this 3-bet size instead of the rule.
 */
export function solveThreeBetSpot(input = {}) {
  const R = THREE_BET_SIZING_RULE;
  const open = clamp(toNumber(input.open, THREE_BET_DEFAULTS.open), 2.0, 15.0);
  const callers = clamp(Math.round(toNumber(input.callers, THREE_BET_DEFAULTS.callers)), 0, 7);
  const stack = clamp(toNumber(input.stack, THREE_BET_DEFAULTS.stack), 15, 500);
  const pos = normalizePosition(input.pos);
  const isIp = pos === 'IP';

  const deepBonus = stack >= R.deepStackBb ? R.deepBonusMultiplier : 0;
  const ruleMultiplier = (isIp ? R.ipMultiplier : R.oopMultiplier) + callers * R.perCallerMultiplier + deepBonus;
  const ruleThreeBetBb = Math.min(stack, roundHalf(open * ruleMultiplier));

  const custom = toNumber(input.threeBetSize, null);
  const usesCustomSize = custom !== null && custom > 0;
  const threeBetBb = usesCustomSize ? clamp(custom, open * 2, stack) : ruleThreeBetBb;

  const potBeforeThreeBet = R.blindsBb + open * (1 + callers);
  const breakEvenFoldEquityPct = (threeBetBb / (threeBetBb + potBeforeThreeBet)) * 100;
  const villainMdfPct = 100 - breakEvenFoldEquityPct;

  const callNeededByOpener = Math.max(0, threeBetBb - open);
  const potAfterOpenerCalls = potBeforeThreeBet + threeBetBb + callNeededByOpener;
  const potOddsOfferedPct = potAfterOpenerCalls > 0 ? (callNeededByOpener / potAfterOpenerCalls) * 100 : 0;

  // The opener's 4-bet: the opener is out of position when Hero is in position.
  const openerIsIp = !isIp;
  const fourBetMultiplier = openerIsIp ? R.fourBetIpMultiplier : R.fourBetOopMultiplier;
  const rawFourBetBb = threeBetBb * fourBetMultiplier;
  const isFourBetAllIn = rawFourBetBb >= stack * R.fourBetJamStackFraction;
  const fourBetBb = isFourBetAllIn ? stack : roundHalf(rawFourBetBb);
  const fourBetRiskBb = Math.max(0, fourBetBb - open);
  const potBeforeFourBet = potBeforeThreeBet + threeBetBb;
  const fourBetBreakEvenFoldEquityPct = (fourBetRiskBb / (fourBetRiskBb + potBeforeFourBet)) * 100;

  const flopPotIfCalled = threeBetBb * 2 + R.blindsBb + callers * open;
  const flopSprIfCalled = Math.max(0, (stack - threeBetBb) / flopPotIfCalled);

  return {
    open,
    callers,
    stack,
    pos,
    isIp,
    ruleMultiplier,
    ruleThreeBetBb,
    usesCustomSize,
    threeBetBb,
    potBeforeThreeBet,
    breakEvenFoldEquityPct,
    villainMdfPct,
    callNeededByOpener,
    potAfterOpenerCalls,
    potOddsOfferedPct,
    fourBetMultiplier,
    fourBetBb,
    isFourBetAllIn,
    fourBetRiskBb,
    potBeforeFourBet,
    fourBetBreakEvenFoldEquityPct,
    flopPotIfCalled,
    flopSprIfCalled,
    // A range-building guideline, not a computed result.
    valueToBluffGuideline: isIp ? '1.0 Value : 1.0 Bluff (50% Value)' : '1.3 Value : 1.0 Bluff (56.5% Value)',
  };
}

/** Inputs for the reference table. Results are computed, never typed in. */
export const THREE_BET_BENCHMARK_INPUTS = Object.freeze([
  Object.freeze({ scenario: 'In-Position (IP) 3-Bet Vs 2.5 BB Open (100 BB)', open: 2.5, callers: 0, stack: 100, pos: 'IP' }),
  Object.freeze({ scenario: 'Out-Of-Position (OOP) SB/BB 3-Bet Vs 2.5 BB Open (100 BB)', open: 2.5, callers: 0, stack: 100, pos: 'OOP' }),
  Object.freeze({ scenario: 'IP Squeeze Vs 2.5 BB Open + 1 Cold-Caller (100 BB)', open: 2.5, callers: 1, stack: 100, pos: 'IP' }),
  Object.freeze({ scenario: 'OOP Squeeze From Blinds Vs 2.5 BB Open + 1 Caller (100 BB)', open: 2.5, callers: 1, stack: 100, pos: 'OOP' }),
  Object.freeze({ scenario: 'Live Cash IP 3-Bet Vs 4.0 BB Open + 2 Callers (100 BB)', open: 4.0, callers: 2, stack: 100, pos: 'IP' }),
]);

export function threeBetBenchmarkRows() {
  return THREE_BET_BENCHMARK_INPUTS.map((row) => {
    const s = solveThreeBetSpot(row);
    return {
      scenario: row.scenario,
      ...s,
      sizingRule: `${s.ruleMultiplier.toFixed(1)}x Open (${s.threeBetBb.toFixed(1)} BB)`,
      potOddsOffered: `${s.potOddsOfferedPct.toFixed(1)}% Equity Required`,
      villainMdf: `${s.villainMdfPct.toFixed(1)}% Continue`,
      fourBetCounter: s.isFourBetAllIn
        ? `All-In (${s.fourBetMultiplier}x Would Reach 36% Of The Stack)`
        : `${s.fourBetMultiplier}x ${s.isIp ? 'OOP' : 'IP'} 4-Bet (${s.fourBetBb.toFixed(1)} BB)`,
    };
  });
}

/** One-line stream-command text, computed. */
export function threeBetStreamLine({ open } = {}) {
  const ip = solveThreeBetSpot({ open, pos: 'IP' });
  const oop = solveThreeBetSpot({ open, pos: 'OOP' });
  return `[Smarter.Poker 3-Bet Math] Vs ${ip.open.toFixed(1)}BB Open At 100BB, Standard Sizing Rule: IP 3-Bet = ${ip.ruleMultiplier.toFixed(1)}x (${ip.threeBetBb.toFixed(1)}BB, ${ip.breakEvenFoldEquityPct.toFixed(1)}% Break-Even Fold Equity, Opener MDF ${ip.villainMdfPct.toFixed(1)}%) | OOP 3-Bet = ${oop.ruleMultiplier.toFixed(1)}x (${oop.threeBetBb.toFixed(1)}BB, ${oop.breakEvenFoldEquityPct.toFixed(1)}%) | +1x Per Caller | Tool: https://smarter.poker/tools/3bet-calculator`;
}
