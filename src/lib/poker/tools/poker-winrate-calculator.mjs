/**
 * Poker winrate from results: the one place this math is computed.
 *
 * Inputs: net profit in dollars, big blind in dollars, hours played and hands
 * dealt per hour. Everything else is arithmetic:
 *
 *     hands      = round(hours * handsPerHour)
 *     BB won     = profit / bigBlind
 *     BB/100     = BB won / hands * 100
 *     $/hour     = profit / hours
 *     BB/hour    = BB won / hours
 *
 * The 95% interval around BB/100 is observed +/- 1.96 * SD / sqrt(hands / 100)
 * with an ASSUMED standard deviation (80 BB/100 unless one is supplied). The
 * calculator is not told the player's real standard deviation, so the interval
 * is an estimate and is labelled with the assumed figure wherever it appears.
 *
 * What it leaves out: rake already inside the profit figure is not separated,
 * hands are estimated from hours and pace rather than counted, and the
 * interval inherits the assumed standard deviation.
 */
import { finiteOr } from './bankroll-calculator.mjs';
import { normalCdf, Z_95 } from './variance-calculator.mjs';

export const POKER_WINRATE_LIMITS = Object.freeze({
  profit: Object.freeze({ min: -1000000000, max: 1000000000, fallback: 4500 }),
  bigBlind: Object.freeze({ min: 0.01, max: 100000, fallback: 5 }),
  hours: Object.freeze({ min: 1, max: 1000000, fallback: 150 }),
  handsPerHour: Object.freeze({ min: 10, max: 1500, fallback: 28 }),
});

/** Standard deviation assumed for the result interval, in BB/100. */
export const ASSUMED_RESULT_SD_BB100 = 80;
/** Hours in the "full-time annual pace" projection. */
export const ANNUAL_PACE_HOURS = 1500;

function clamp(value, { min, max, fallback }) {
  return Math.max(min, Math.min(max, finiteOr(value, fallback)));
}

/** BB/100 to big blinds per hour at a given pace. */
export function bbPerHourFromBb100(winrateBb100, handsPerHour) {
  return (Number(winrateBb100) * Number(handsPerHour)) / 100;
}

/** Big blinds per hour to BB/100 at a given pace. */
export function bb100FromBbPerHour(bbPerHour, handsPerHour) {
  return (Number(bbPerHour) / Number(handsPerHour)) * 100;
}

/**
 * Map any surface's parameter names onto the page's four inputs.
 * Page URL keys: profit, bb, hours, hph. The Markdown renderer's older
 * parameters stay meaningful: when no profit is given but a BB/100 winrate
 * is (`winrateBb100`, `wr`, `winrate`), the profit that winrate implies over
 * the sample is used, so the output still reports that winrate.
 */
export function readPokerWinrateInputs(source = {}) {
  const s = source || {};
  const bigBlind = clamp(s.bb ?? s.bigBlindDollars ?? s.bigBlind, POKER_WINRATE_LIMITS.bigBlind);
  const handsPerHour = clamp(s.hph ?? s.handsPerHour, POKER_WINRATE_LIMITS.handsPerHour);
  const rawHours = s.hours ?? s.hoursPlayed;
  const rawHands = finiteOr(s.hands, null);
  const hours =
    finiteOr(rawHours, null) === null && rawHands !== null
      ? clamp(rawHands / handsPerHour, POKER_WINRATE_LIMITS.hours)
      : clamp(rawHours, POKER_WINRATE_LIMITS.hours);
  const totalHands = Math.round(hours * handsPerHour);

  const rawProfit = finiteOr(s.profit ?? s.profitDollars, null);
  const rawWinrate = finiteOr(s.winrateBb100 ?? s.wr ?? s.winrate, null);
  let profit;
  if (rawProfit !== null) profit = clamp(rawProfit, POKER_WINRATE_LIMITS.profit);
  else if (rawWinrate !== null) profit = clamp((rawWinrate * totalHands * bigBlind) / 100, POKER_WINRATE_LIMITS.profit);
  else profit = POKER_WINRATE_LIMITS.profit.fallback;

  return { profit, bigBlind, hours, handsPerHour };
}

/** Solve one results scenario. Accepts page URL keys or the long names. */
export function solvePokerWinrate(source = {}, { stdDevBb100 = ASSUMED_RESULT_SD_BB100 } = {}) {
  const { profit, bigBlind, hours, handsPerHour } = readPokerWinrateInputs(source);
  const totalHands = Math.round(hours * handsPerHour);
  const totalBbWon = profit / bigBlind;
  const bbPer100 = (totalBbWon / totalHands) * 100;
  const hourlyDollars = profit / hours;
  const hourlyBb = totalBbWon / hours;
  const blocks = Math.max(1, totalHands / 100);
  const stdError = stdDevBb100 / Math.sqrt(blocks);
  const ci95Margin = Z_95 * stdError;

  return {
    profit,
    bigBlind,
    hours,
    handsPerHour,
    totalHands,
    totalBbWon,
    bbPer100,
    hourlyDollars,
    hourlyBb,
    assumedStdDevBb100: stdDevBb100,
    stdError,
    ci95Margin,
    ci95Low: bbPer100 - ci95Margin,
    ci95High: bbPer100 + ci95Margin,
    annualPaceDollars: hourlyDollars * ANNUAL_PACE_HOURS,
  };
}

/**
 * INPUT conventions for the stakes table: a typical pace and two benchmark
 * winrates per format. The BB/hour columns are computed from them.
 */
export const STAKES_BENCHMARK_FORMATS = Object.freeze([
  Object.freeze({ gameFormat: 'Live $1/$2 & $1/$3 No-Limit Hold\'em', handsPerHour: 28, solidWinrate: 8.0, crusherWinrate: 12.5 }),
  Object.freeze({ gameFormat: 'Live $2/$5 No-Limit Hold\'em (100BB - 200BB)', handsPerHour: 28, solidWinrate: 6.5, crusherWinrate: 10.0 }),
  Object.freeze({ gameFormat: 'Live $5/$10 No-Limit Hold\'em', handsPerHour: 27, solidWinrate: 5.0, crusherWinrate: 8.0 }),
  Object.freeze({ gameFormat: 'Online 6-Max NLH (4 Regular Tables)', handsPerHour: 320, solidWinrate: 3.5, crusherWinrate: 6.5 }),
  Object.freeze({ gameFormat: 'Online Fast-Fold / Zoom NLH (2 Pools)', handsPerHour: 450, solidWinrate: 2.5, crusherWinrate: 4.5 }),
  Object.freeze({ gameFormat: 'Live $2/$5 Pot-Limit Omaha (PLO4)', handsPerHour: 24, solidWinrate: 9.0, crusherWinrate: 15.0 }),
]);

export function stakesBenchmarkRows() {
  return STAKES_BENCHMARK_FORMATS.map((row) => ({
    ...row,
    solidBbPerHour: bbPerHourFromBb100(row.solidWinrate, row.handsPerHour),
    crusherBbPerHour: bbPerHourFromBb100(row.crusherWinrate, row.handsPerHour),
  }));
}

/** INPUT conventions for the sample-size table. */
export const SAMPLE_TABLE_SD_BB100 = 85;
export const SAMPLE_TABLE_TRUE_WINRATE = 4;
export const SAMPLE_TABLE_LIVE_HPH = 28;
export const SAMPLE_TABLE_ROWS = Object.freeze([
  Object.freeze({ hands: 10000, reliability: 'High Noise / Short Sample' }),
  Object.freeze({ hands: 25000, reliability: 'Emerging Trend Indicator' }),
  Object.freeze({ hands: 50000, reliability: 'Moderate Confidence' }),
  Object.freeze({ hands: 100000, reliability: 'Strong Winrate Proof' }),
  Object.freeze({ hands: 250000, reliability: 'Multi-Year / High Volume' }),
]);

/** Standard error, 95% margin and chance a true 4 BB/100 winner is down, per sample. */
export function sampleSizeRows() {
  return SAMPLE_TABLE_ROWS.map((row) => {
    const stdError = SAMPLE_TABLE_SD_BB100 / Math.sqrt(row.hands / 100);
    return {
      ...row,
      liveHours: row.hands / SAMPLE_TABLE_LIVE_HPH,
      stdError,
      ci95Margin: Z_95 * stdError,
      probLossPct: normalCdf(-SAMPLE_TABLE_TRUE_WINRATE / stdError) * 100,
    };
  });
}

export const POKER_WINRATE_MODEL_NOTE =
  'Method: BB/100 = Profit / Big Blind / Hands x 100, With Hands = Hours x Hands Per Hour. The 95% Interval Assumes An 80 BB/100 Standard Deviation, So Treat It As An Estimate. Rake And Tips Are Not Separated Out.';

export function stakesBenchmarkMarkdownTable() {
  return [
    '| Cash Game Format & Stake | Typical Pace | Solid Winner (BB/100) | Top Crusher (BB/100) | Solid Hourly (BB/Hr) | Crusher Hourly (BB/Hr) |',
    '| :--- | :--- | :--- | :--- | :--- | :--- |',
    ...stakesBenchmarkRows().map(
      (row) =>
        `| ${row.gameFormat} | ${row.handsPerHour} Hands/Hr | ${row.solidWinrate.toFixed(1)} BB/100 | ${row.crusherWinrate.toFixed(1)} BB/100 | ${row.solidBbPerHour.toFixed(2)} BB/Hr | ${row.crusherBbPerHour.toFixed(2)} BB/Hr |`
    ),
  ];
}
