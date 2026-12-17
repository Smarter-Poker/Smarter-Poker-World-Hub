/**
 * Poker variance over a sample: the one place this math is computed.
 *
 * Model: results per 100 hands are independent with mean `winrate` and
 * standard deviation `stdDev` (both in big blinds), so over N = hands / 100
 * blocks the total is treated as normal with
 *
 *     mean = N * winrate          standard deviation = sqrt(N) * stdDev
 *
 * From that:
 *     P(total < 0)            = Phi(-mean / sd)
 *     95% interval            = mean +/- 1.96 * sd
 *     hands for 95% proof     = (1.96 * stdDev / winrate)^2 * 100
 *
 * The "drop" figures use the same Brownian result as the bankroll calculator:
 * the chance of EVER falling D big blinds below today's bankroll is
 * exp(-2 * winrate * D / stdDev^2). That is not the chance of a drawdown of
 * depth D at some point in a career, which approaches certainty for any D
 * over a long enough horizon.
 *
 * What the model leaves out: a winrate that changes, tilt, game selection,
 * fat tails in single hands, and any uncertainty about the inputs themselves.
 */
import { bankrollBbForRisk, buyInsForRisk, finiteOr, BIG_BLINDS_PER_BUY_IN } from './bankroll-calculator.mjs';

export const VARIANCE_LIMITS = Object.freeze({
  winrate: Object.freeze({ min: -50, max: 100, fallback: 4.5 }),
  stdDev: Object.freeze({ min: 10, max: 300, fallback: 85 }),
  hands: Object.freeze({ min: 100, max: 10000000, fallback: 50000 }),
  handsPerHour: Object.freeze({ min: 10, max: 1500, fallback: 85 }),
  bigBlind: Object.freeze({ min: 0.01, max: 100000, fallback: 5 }),
});

/** Two-sided normal multipliers, the conventional rounded values. */
export const Z_70 = 1.036;
export const Z_95 = 1.96;
export const Z_99 = 2.576;

function clamp(value, { min, max, fallback }) {
  return Math.max(min, Math.min(max, finiteOr(value, fallback)));
}

/**
 * Standard normal cumulative distribution, Abramowitz and Stegun 26.2.17.
 * Absolute error below 7.5e-8.
 */
export function normalCdf(z) {
  const x = Number(z);
  if (!Number.isFinite(x)) return x > 0 ? 1 : x < 0 ? 0 : NaN;
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989422804014327 * Math.exp((-x * x) / 2);
  const tail =
    d *
    t *
    (0.31938153 +
      t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x > 0 ? 1 - tail : tail;
}

/** Hands before zero falls outside the 95% interval. Null when winrate <= 0. */
export function minHandsFor95(winrateBb100, stdDevBb100) {
  const wr = Number(winrateBb100);
  const sd = Number(stdDevBb100);
  if (!Number.isFinite(wr) || !Number.isFinite(sd) || wr <= 0) return null;
  return Math.round(Math.pow((Z_95 * sd) / wr, 2) * 100);
}

/**
 * Depth D, in 100 big blind buy-ins, such that the chance of EVER being D
 * below the current bankroll is `chance` (0 to 1). Null when winrate <= 0,
 * where every depth is reached with certainty.
 */
export function dropBuyInsEverReached(chance, winrateBb100, stdDevBb100) {
  const bb = bankrollBbForRisk(chance, winrateBb100, stdDevBb100);
  return bb === null ? null : bb / BIG_BLINDS_PER_BUY_IN;
}

export function readVarianceInputs(source = {}) {
  const s = source || {};
  return {
    winrate: s.wr ?? s.winrate ?? s.winrateBb100 ?? s.winrate_bb100,
    stdDev: s.sd ?? s.stdDev ?? s.stdDevBb100 ?? s.std_dev_bb100,
    hands: s.hands ?? s.handsPlayed ?? s.hands_played,
    handsPerHour: s.hph ?? s.handsPerHour ?? s.hands_per_hour,
    bigBlind: s.bb ?? s.bigBlind ?? s.big_blind,
  };
}

/** Solve one variance scenario. Accepts page URL keys or the long names. */
export function solveVariance(source = {}) {
  const raw = readVarianceInputs(source);
  const winrate = clamp(raw.winrate, VARIANCE_LIMITS.winrate);
  const stdDev = clamp(raw.stdDev, VARIANCE_LIMITS.stdDev);
  const hands = Math.round(clamp(raw.hands, VARIANCE_LIMITS.hands));
  const handsPerHour = Math.round(clamp(raw.handsPerHour, VARIANCE_LIMITS.handsPerHour));
  const bigBlind = clamp(raw.bigBlind, VARIANCE_LIMITS.bigBlind);

  const blocks = hands / 100;
  const evBb = blocks * winrate;
  const sdBb = Math.sqrt(blocks) * stdDev;
  const probLoss = normalCdf(-evBb / sdBb);

  const band = (label, mult) => ({
    label,
    sdMult: mult,
    lowBb: evBb - mult * sdBb,
    highBb: evBb + mult * sdBb,
    lowDollars: (evBb - mult * sdBb) * bigBlind,
    highDollars: (evBb + mult * sdBb) * bigBlind,
    lowWinrate: (evBb - mult * sdBb) / blocks,
    highWinrate: (evBb + mult * sdBb) / blocks,
  });

  return {
    winrate,
    stdDev,
    hands,
    handsPerHour,
    bigBlind,
    blocks,
    hours: hands / handsPerHour,
    evBb,
    evDollars: evBb * bigBlind,
    sdBb,
    sdDollars: sdBb * bigBlind,
    probLoss,
    probLossPct: probLoss * 100,
    ci95LowBb: evBb - Z_95 * sdBb,
    ci95HighBb: evBb + Z_95 * sdBb,
    minHands95: minHandsFor95(winrate, stdDev),
    drop50BuyIns: dropBuyInsEverReached(0.5, winrate, stdDev),
    drop10BuyIns: dropBuyInsEverReached(0.1, winrate, stdDev),
    drop5BuyIns: dropBuyInsEverReached(0.05, winrate, stdDev),
    bands: [
      band('1-SD Confidence Band (68.2% Probability)', 1),
      band('2-SD Confidence Band (95.4% Probability)', 2),
      band('3-SD Confidence Band (99.7% Probability)', 3),
    ],
  };
}

/**
 * INPUT conventions for the reference table: one typical standard deviation
 * and one benchmark winrate per format, shown in every row. Every other
 * column is computed from them by varianceBenchmarkRows().
 */
export const VARIANCE_BENCHMARK_FORMATS = Object.freeze([
  Object.freeze({ id: 'nlhe-fr-online', format: 'NLHE Full Ring Online (9-Max)', stdDev: 65, winrate: 4.0 }),
  Object.freeze({ id: 'nlhe-live', format: 'Live Casino $1/$3 & $2/$5 NLHE', stdDev: 75, winrate: 8.0 }),
  Object.freeze({ id: 'nlhe-6max-online', format: 'NLHE 6-Max Online Cash', stdDev: 85, winrate: 4.5 }),
  Object.freeze({ id: 'plo4-6max', format: '4-Card Pot-Limit Omaha (PLO4 6-Max)', stdDev: 135, winrate: 4.5 }),
  Object.freeze({ id: 'plo5', format: '5-Card Pot-Limit Omaha (PLO5 / Bomb Pots)', stdDev: 165, winrate: 5.0 }),
]);

/** Sample used for the "95% band" column of the Markdown table. */
export const VARIANCE_TABLE_BAND_HANDS = 100000;

export function varianceBenchmarkRows() {
  return VARIANCE_BENCHMARK_FORMATS.map((row) => ({
    ...row,
    handsFor95: minHandsFor95(row.winrate, row.stdDev),
    drop5BuyIns: dropBuyInsEverReached(0.05, row.winrate, row.stdDev),
    buyInsForOnePctRor: buyInsForRisk(0.01, row.winrate, row.stdDev),
    band95Bb: Z_95 * row.stdDev * Math.sqrt(VARIANCE_TABLE_BAND_HANDS / 100),
  }));
}

/** How much deeper drops run at `stdDev` than at `baseStdDev`, same winrate. */
export function dropDepthRatio(stdDev, baseStdDev) {
  return (stdDev * stdDev) / (baseStdDev * baseStdDev);
}

export const VARIANCE_MODEL_NOTE =
  'Model: Normal Approximation With Independent 100-Hand Blocks And A Constant Winrate. It Leaves Out A Changing Winrate, Tilt, Game Selection And Any Uncertainty In The Winrate And Standard Deviation You Enter.';

export const VARIANCE_DROP_NOTE =
  'Chance Of Ever Falling This Far Below Today\'s Bankroll, Brownian Approximation, exp(-2 x Winrate x Drop / Variance).';

export function varianceBenchmarkMarkdownTable() {
  const fmt = (n) => Math.round(n).toLocaleString('en-US');
  return [
    `| Game Format | Assumed Std Dev (BB/100) | Assumed Winrate (BB/100) | Hands For 95% Confidence | ${VARIANCE_TABLE_BAND_HANDS.toLocaleString('en-US')}-Hand 95% Band | Drop Ever Reached With 5% Chance | Buy-Ins For 1% Risk Of Ruin |`,
    '| :--- | :--- | :--- | :--- | :--- | :--- | :--- |',
    ...varianceBenchmarkRows().map(
      (row) =>
        `| **${row.format}** | ${row.stdDev} BB/100 | ${row.winrate.toFixed(1)} BB/100 | ${fmt(row.handsFor95)} Hands | +/- ${fmt(row.band95Bb)} BB (+/- ${(row.band95Bb / 100).toFixed(1)} Buy-Ins) | ${row.drop5BuyIns.toFixed(1)} Buy-Ins | ${row.buyInsForOnePctRor} Buy-Ins |`
    ),
  ];
}
