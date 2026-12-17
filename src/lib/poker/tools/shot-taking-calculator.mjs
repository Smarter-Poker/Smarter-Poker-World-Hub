/**
 * Bankroll shot-taking planner: the one place its numbers are computed.
 *
 * MODEL. A bankroll played at a fixed winrate and standard deviation is a
 * Brownian motion with drift. Per 100 hands the drift is the winrate w
 * (BB/100) and the variance is s squared (s = standard deviation, BB/100).
 *
 *   Stick probability = chance of gaining b big blinds before losing a:
 *     P = (1 - exp(-2 w a / s^2)) / (1 - exp(-2 w (a + b) / s^2))   for w != 0
 *     P = a / (a + b)                                               for w  = 0
 *   a = distance down to the move-down floor, b = distance up to the stick
 *   target, both in shot-stake big blinds.
 *
 *   Risk of ruin from a bankroll of B big blinds with no upper target:
 *     exp(-2 w B / s^2) for w > 0, and 1 for w <= 0.
 *
 * Every parameter is an input. There is no hidden standard deviation, no
 * fallback probability and no clamp on the result.
 *
 * NOT MODELLED: rake changes between stakes, a winrate that moves with the
 * player pool, tilt, life expenses, and anything that happens after the shot
 * sticks. "Ruin Through A Failed Shot" counts only the branch where the shot
 * fails and the base-stake bankroll then goes to zero, so it is a lower bound
 * on total ruin risk, not the total.
 */

export const SHOT_TAKING_DEFAULTS = Object.freeze({
  bankroll: 15000,
  baseBb: 5,
  shotBb: 10,
  stopLossBi: 3,
  targetBi: 5,
  wrBase: 8.5,
  wrShot: 4.5,
  sdBb100: 85,
  handsPerHour: 30,
});

export const SHOT_TAKING_MODEL_LINE =
  'Method: Brownian Bankroll With Your Winrate And Standard Deviation; Stick Probability Is The Chance Of Reaching The Target Before The Move-Down Floor. Leaves Out Rake Changes, Tilt, Expenses And Everything After The Shot Sticks.';

/** Keep a legitimate zero; fall back only when the value is missing or not a number. */
export function finiteOr(value, fallback) {
  if (value === undefined || value === null) return fallback;
  if (typeof value === 'string' && value.trim() === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

/**
 * Chance a Brownian bankroll gains `up` before it loses `down`.
 * @param {number} wr winrate per 100 hands
 * @param {number} sd standard deviation per 100 hands (same unit as wr)
 * @param {number} down distance to the lower barrier (same unit), >= 0
 * @param {number} up distance to the upper barrier (same unit), >= 0
 */
export function reachTargetBeforeFloorProbability(wr, sd, down, up) {
  if (!(down > 0)) return 0;
  if (!(up > 0)) return 1;
  const theta = (2 * wr) / (sd * sd);
  if (Math.abs(theta * (down + up)) < 1e-12) return down / (down + up);
  if (theta > 0) return Math.expm1(-theta * down) / Math.expm1(-theta * (down + up));
  const k = -theta;
  return (Math.exp(-k * up) * Math.expm1(-k * down)) / Math.expm1(-k * (down + up));
}

/** Chance a Brownian bankroll ever reaches zero, with no upper target. */
export function riskOfRuinProbability(wr, sd, bankroll) {
  if (!(bankroll > 0)) return 1;
  if (!(wr > 0)) return 1;
  return Math.exp((-2 * wr * bankroll) / (sd * sd));
}

/**
 * Solve one shot plan. Money in dollars, blinds as the big blind in dollars,
 * buy-ins are 100 big blinds, winrates and standard deviation in BB/100.
 */
export function solveShotPlan(input = {}) {
  const d = SHOT_TAKING_DEFAULTS;
  const bankroll = Math.max(0, finiteOr(input.bankroll, d.bankroll));
  const baseBb = Math.max(0.01, finiteOr(input.baseBb, d.baseBb));
  const shotBb = Math.max(0.01, finiteOr(input.shotBb, d.shotBb));
  const stopLossBi = clamp(finiteOr(input.stopLossBi, d.stopLossBi), 0.5, 50);
  const targetBi = clamp(finiteOr(input.targetBi, d.targetBi), 0.5, 200);
  const wrBase = clamp(finiteOr(input.wrBase, d.wrBase), -50, 100);
  const wrShot = clamp(finiteOr(input.wrShot, d.wrShot), -50, 100);
  const sdBb100 = clamp(finiteOr(input.sdBb100, d.sdBb100), 10, 500);
  const handsPerHour = clamp(finiteOr(input.handsPerHour, d.handsPerHour), 1, 2000);

  const baseBuyInDollars = baseBb * 100;
  const shotBuyInDollars = shotBb * 100;
  const stopLossDollars = stopLossBi * shotBuyInDollars;
  const affordable = stopLossDollars < bankroll;
  // ONE floor definition: bankroll minus the stop-loss budget. If the budget
  // is the whole bankroll or more, there is no floor to move down to.
  const moveDownFloorDollars = Math.max(0, bankroll - stopLossDollars);
  const baseBuyInsAtFloor = moveDownFloorDollars / baseBuyInDollars;
  const shotBuyInsNow = bankroll / shotBuyInDollars;

  const downBb = Math.min(stopLossDollars, bankroll) / shotBb;
  const upBb = targetBi * 100;
  const stickProbability = reachTargetBeforeFloorProbability(wrShot, sdBb100, downBb, upBb);
  const stickTargetDollars = bankroll + targetBi * shotBuyInDollars;

  const baseRiskOfRuin = riskOfRuinProbability(wrBase, sdBb100, moveDownFloorDollars / baseBb);
  const ruinThroughFailedShot = (1 - stickProbability) * baseRiskOfRuin;
  const fullRollRiskOfRuinAtShot = riskOfRuinProbability(wrShot, sdBb100, bankroll / shotBb);

  // ONE rebuild formula: dollars lost / base-stake dollars per hour.
  const baseHourlyDollars = (wrBase / 100) * handsPerHour * baseBb;
  const rebuildHours = baseHourlyDollars > 0 ? stopLossDollars / baseHourlyDollars : null;

  return {
    bankroll, baseBb, shotBb, stopLossBi, targetBi, wrBase, wrShot, sdBb100, handsPerHour,
    baseBuyInDollars,
    shotBuyInDollars,
    stopLossDollars,
    affordable,
    moveDownFloorDollars,
    baseBuyInsAtFloor,
    shotBuyInsNow,
    stickTargetDollars,
    stickProbability,
    baseRiskOfRuin,
    ruinThroughFailedShot,
    fullRollRiskOfRuinAtShot,
    baseHourlyDollars,
    rebuildHours,
  };
}

/** Input rows for the reference table. Inputs only: every result is computed. */
export const SHOT_REFERENCE_SCENARIOS = Object.freeze([
  Object.freeze({ id: 'live_1_3_to_2_5', label: 'Live $1/$3 ($300 BI) To $2/$5 ($500 BI)', bankroll: 7500, baseBb: 3, shotBb: 5, stopLossBi: 3, targetBi: 5, wrBase: 10, wrShot: 6, sdBb100: 85, handsPerHour: 30 }),
  Object.freeze({ id: 'live_2_5_to_5_10', label: 'Live $2/$5 ($500 BI) To $5/$10 ($1,000 BI)', bankroll: 18000, baseBb: 5, shotBb: 10, stopLossBi: 3, targetBi: 5, wrBase: 8, wrShot: 4.5, sdBb100: 85, handsPerHour: 30 }),
  Object.freeze({ id: 'online_50nl_to_100nl', label: 'Online 50NL ($50 BI) To 100NL ($100 BI)', bankroll: 2500, baseBb: 0.5, shotBb: 1, stopLossBi: 4, targetBi: 5, wrBase: 5.5, wrShot: 3, sdBb100: 85, handsPerHour: 200 }),
  Object.freeze({ id: 'online_200nl_to_500nl', label: 'Online 200NL ($200 BI) To 500NL ($500 BI)', bankroll: 15000, baseBb: 2, shotBb: 5, stopLossBi: 4, targetBi: 5, wrBase: 3.5, wrShot: 2, sdBb100: 85, handsPerHour: 200 }),
]);

/** Reference table rows, each solved by solveShotPlan. */
export function shotReferenceRows(scenarios = SHOT_REFERENCE_SCENARIOS) {
  return scenarios.map((scenario) => ({ scenario, plan: solveShotPlan(scenario) }));
}

const money = (n) => `$${Math.round(n).toLocaleString('en-US')}`;

/** Percent text with no floor and no ceiling: tiny values print as "<0.01". */
export function formatProbabilityPct(p, digits = 1) {
  const pct = p * 100;
  const smallest = 1 / 10 ** digits;
  if (pct > 0 && pct < smallest) return `<${smallest.toFixed(digits)}`;
  if (pct < 100 && pct > 100 - smallest) return `>${(100 - smallest).toFixed(digits)}`;
  return pct.toFixed(digits);
}

export function formatRebuildHours(hours) {
  if (hours === null) return 'Never (Base Winrate Is Not Positive)';
  return `${Math.round(hours).toLocaleString('en-US')} Hours`;
}

/** One-line plan summary shared by the share card, Markdown and stream command. */
export function describeShotPlan(plan) {
  if (!plan.affordable) {
    return `${money(plan.bankroll)} Bankroll Cannot Fund A ${plan.stopLossBi}-Buy-In Stop-Loss At $${plan.shotBb} BB (${money(plan.stopLossDollars)} At Risk): No Move-Down Floor Remains`;
  }
  return `${money(plan.bankroll)} Bankroll, ${plan.stopLossBi}-Buy-In Shot At $${plan.shotBb} BB (${money(plan.stopLossDollars)} At Risk): Move Down At ${money(plan.moveDownFloorDollars)} (${plan.baseBuyInsAtFloor.toFixed(1)} Base Buy-Ins Left), ${formatProbabilityPct(plan.stickProbability)}% To Gain ${plan.targetBi} Shot Buy-Ins First At ${plan.wrShot} BB/100 And ${plan.sdBb100} SD, Rebuild ${formatRebuildHours(plan.rebuildHours)} At ${plan.handsPerHour} Hands/Hr`;
}
