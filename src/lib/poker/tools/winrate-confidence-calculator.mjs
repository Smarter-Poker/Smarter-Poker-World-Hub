/**
 * Winrate confidence intervals: the one place this math is computed.
 *
 * Model: the observed winrate is a sample mean of independent units with a
 * known standard deviation, so its standard error is
 *
 *     SE = stdDev / sqrt(units)
 *
 * In BB/100 mode a unit is 100 hands (units = hands / 100, stdDev in BB/100).
 * In hourly mode a unit is one hour (units = hands / handsPerHour, stdDev in
 * dollars per hour). Intervals are observed +/- z * SE with z = 1.036 (70%),
 * 1.96 (95%) and 2.576 (99%). "Probability the true winrate is below zero" is
 * Phi(-observed / SE), which treats every true winrate as equally likely
 * beforehand.
 *
 * What the model leaves out: uncertainty in the standard deviation itself, a
 * winrate that changes over the sample, and any prior belief about how good
 * the player is.
 */
import { finiteOr } from './bankroll-calculator.mjs';
import { normalCdf, Z_70, Z_95, Z_99 } from './variance-calculator.mjs';

export const WINRATE_CONFIDENCE_LIMITS = Object.freeze({
  winrate: Object.freeze({ min: -100000, max: 100000, fallback: 5 }),
  stdDev: Object.freeze({ min: 5, max: 100000, fallback: 85 }),
  hands: Object.freeze({ min: 100, max: 10000000, fallback: 50000 }),
  handsPerHour: Object.freeze({ min: 10, max: 1500, fallback: 250 }),
});

/** Margin the BB/100 "required sample" card targets. */
export const TARGET_MARGIN_BB100 = 2;

function clamp(value, { min, max, fallback }) {
  return Math.max(min, Math.min(max, finiteOr(value, fallback)));
}

/** Standard error of a winrate from `units` independent units. */
export function standardError(stdDev, units) {
  return Number(stdDev) / Math.sqrt(Number(units));
}

/** Units (100-hand blocks or hours) for a 95% margin of +/- `margin`. */
export function unitsForMargin95(stdDev, margin) {
  const m = Number(margin);
  if (!(m > 0)) return null;
  return Math.pow((Z_95 * Number(stdDev)) / m, 2);
}

/** Map any surface's parameter names onto the module's inputs. `winrate` stays an alias of `wr`. */
export function readWinrateConfidenceInputs(source = {}) {
  const s = source || {};
  return {
    mode: s.mode ?? s.unitMode,
    winrate: s.wr ?? s.winrate ?? s.observed_winrate_bb100 ?? s.winrate_bb100 ?? s.observedWinrate,
    stdDev: s.sd ?? s.stdDev ?? s.std_dev_bb100,
    hands: s.hands ?? s.hands_sample ?? s.sampleHands,
    handsPerHour: s.hph ?? s.handsPerHour ?? s.hands_per_hour,
  };
}

/** Solve one confidence scenario. Accepts page URL keys or the long names. */
export function solveWinrateConfidence(source = {}) {
  const raw = readWinrateConfidenceInputs(source);
  const mode = String(Array.isArray(raw.mode) ? raw.mode[0] : raw.mode || 'bb100') === 'hourly' ? 'hourly' : 'bb100';
  const winrate = clamp(raw.winrate, WINRATE_CONFIDENCE_LIMITS.winrate);
  const stdDev = clamp(raw.stdDev, WINRATE_CONFIDENCE_LIMITS.stdDev);
  const hands = Math.round(clamp(raw.hands, WINRATE_CONFIDENCE_LIMITS.hands));
  const handsPerHour = Math.round(clamp(raw.handsPerHour, WINRATE_CONFIDENCE_LIMITS.handsPerHour));

  const hours = hands / handsPerHour;
  const units = mode === 'bb100' ? hands / 100 : Math.max(1, hours);
  const se = standardError(stdDev, units);
  const interval = (z) => ({ low: winrate - z * se, high: winrate + z * se, margin: z * se });
  const probTrueLosing = normalCdf(-winrate / se);

  // Units before zero falls outside the 95% interval at the observed winrate.
  const unitsToExcludeZero = winrate > 0 ? Math.pow((Z_95 * stdDev) / winrate, 2) : null;
  const toHands = (u) => (mode === 'bb100' ? u * 100 : u * handsPerHour);
  const toHours = (u) => (mode === 'bb100' ? (u * 100) / handsPerHour : u);

  // BB/100 mode only: sample for a +/- 2 BB/100 margin, from the SD entered.
  // In hourly mode the SD is in dollars, so a BB/100 target cannot be derived
  // from it and none is reported.
  const unitsForTarget = mode === 'bb100' ? unitsForMargin95(stdDev, TARGET_MARGIN_BB100) : null;

  return {
    mode,
    unitLabel: mode === 'bb100' ? 'BB/100' : '$/Hr',
    winrate,
    stdDev,
    hands,
    handsPerHour,
    hours,
    units,
    standardError: se,
    ci70: interval(Z_70),
    ci95: interval(Z_95),
    ci99: interval(Z_99),
    probTrueLosing,
    probTrueLosingPct: probTrueLosing * 100,
    handsToExcludeZero: unitsToExcludeZero === null ? null : Math.round(toHands(unitsToExcludeZero)),
    hoursToExcludeZero: unitsToExcludeZero === null ? null : Math.round(toHours(unitsToExcludeZero)),
    handsForTargetMargin: unitsForTarget === null ? null : Math.round(unitsForTarget * 100),
    hoursForTargetMargin: unitsForTarget === null ? null : Math.round((unitsForTarget * 100) / handsPerHour),
  };
}

/** INPUT conventions for the margin table. */
export const MARGIN_TABLE_NLH_SD = 85;
export const MARGIN_TABLE_PLO_SD = 130;
export const MARGIN_TABLE_LIVE_HPH = 30;
export const MARGIN_TABLE_ONLINE_HPH = 250;
export const MARGIN_TABLE_SAMPLES = Object.freeze([10000, 25000, 50000, 100000]);

/** 95% margin in BB/100 for a hand sample at a given BB/100 standard deviation. */
export function margin95Bb100(stdDevBb100, hands) {
  return Z_95 * standardError(stdDevBb100, Number(hands) / 100);
}

/** Hands for a +/- 2 BB/100 margin at the table's NLH standard deviation. */
export function handsForTargetMarginNlh() {
  return Math.round(unitsForMargin95(MARGIN_TABLE_NLH_SD, TARGET_MARGIN_BB100) * 100);
}

/** Margin table rows: the fixed samples plus the +/- 2 BB/100 NLH sample. */
export function marginTableRows() {
  const fmt = (n) => Math.round(n).toLocaleString('en-US');
  const target = handsForTargetMarginNlh();
  return [...MARGIN_TABLE_SAMPLES, target].map((hands) => {
    const nlh = margin95Bb100(MARGIN_TABLE_NLH_SD, hands);
    const plo = margin95Bb100(MARGIN_TABLE_PLO_SD, hands);
    const isTarget = hands === target;
    return {
      hands,
      isTarget,
      sampleSize: `${fmt(hands)} Hands (${fmt(hands / MARGIN_TABLE_ONLINE_HPH)} Online Hours At ${MARGIN_TABLE_ONLINE_HPH}/Hr, ${fmt(hands / MARGIN_TABLE_LIVE_HPH)} Live Hours At ${MARGIN_TABLE_LIVE_HPH}/Hr)`,
      nlhMargin95: nlh,
      ploMargin95: plo,
      reliability: isTarget
        ? `Sample At Which The NLH 95% Margin Reaches +/- ${TARGET_MARGIN_BB100.toFixed(1)} BB/100`
        : `An Observed NLH Winrate Above ${nlh.toFixed(2)} BB/100 Puts Zero Outside The 95% Interval`,
    };
  });
}

export const WINRATE_CONFIDENCE_MODEL_NOTE =
  'Model: Normal Confidence Intervals, Standard Error = Standard Deviation / Square Root Of Units (100-Hand Blocks Or Hours). It Treats The Standard Deviation As Known And The Winrate As Constant, With No Prior Belief About Skill.';
