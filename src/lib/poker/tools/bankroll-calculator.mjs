/**
 * Bankroll and Risk Of Ruin: the one place this math is computed.
 *
 * Model: the bankroll is a Brownian motion with drift. Per 100 hands it gains
 * `winrate` big blinds on average with standard deviation `stdDev` big blinds.
 * The chance that such a process ever touches zero from a starting bankroll of
 * B big blinds is the classical result
 *
 *     RoR = exp(-2 * winrate * B / stdDev^2)        (winrate > 0)
 *     RoR = 1                                        (winrate <= 0)
 *
 * and inverting it gives the bankroll for a chosen risk p:
 *
 *     B(p) = -ln(p) * stdDev^2 / (2 * winrate)
 *
 * Every surface (calculator page, Markdown twin, share card, MCP tool, stream
 * command) imports this file, and the reference table is generated from it, so
 * a table row can never disagree with the calculator again. Before 2026-12-17
 * the page printed a typed-in table that did.
 *
 * What the model leaves out (callers must say so next to the numbers): moving
 * down in stakes, a winrate that changes or is not known exactly, rake changes,
 * withdrawals, and tournament payout skew. It is a fixed-stakes, play-forever
 * figure.
 */

/** Accepted input ranges. Zero winrate and a zero bankroll are real inputs. */
export const BANKROLL_LIMITS = Object.freeze({
  winrate: Object.freeze({ min: -50, max: 100, fallback: 5 }),
  stdDev: Object.freeze({ min: 10, max: 300, fallback: 85 }),
  buyIns: Object.freeze({ min: 0, max: 10000, fallback: 30 }),
  buyInDollars: Object.freeze({ min: 0, max: 10000000, fallback: 300 }),
});

/** Big blinds in one buy-in. The calculator counts 100 big blind buy-ins. */
export const BIG_BLINDS_PER_BUY_IN = 100;

/** Parse a number, keeping a legitimate 0. Blank, missing or NaN gives the fallback. */
export function finiteOr(value, fallback) {
  const v = Array.isArray(value) ? value[0] : value;
  if (v === undefined || v === null) return fallback;
  if (typeof v === 'string' && v.trim() === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function clamp(value, { min, max, fallback }) {
  return Math.max(min, Math.min(max, finiteOr(value, fallback)));
}

/**
 * Probability (0 to 1) of ever losing `bankrollBb` big blinds.
 * Winrate and standard deviation are per 100 hands, in big blinds.
 */
export function riskOfRuin(winrateBb100, stdDevBb100, bankrollBb) {
  const wr = Number(winrateBb100);
  const sd = Number(stdDevBb100);
  const b = Number(bankrollBb);
  if (!Number.isFinite(wr) || !Number.isFinite(sd) || !Number.isFinite(b)) return NaN;
  if (b <= 0) return 1;
  if (wr <= 0) return 1;
  if (sd <= 0) return 0;
  return Math.min(1, Math.exp((-2 * wr * b) / (sd * sd)));
}

/**
 * Bankroll in big blinds at which the risk of ruin equals `risk` (0 to 1).
 * Returns null when the winrate is not positive: no bankroll is enough.
 */
export function bankrollBbForRisk(risk, winrateBb100, stdDevBb100) {
  const p = Number(risk);
  const wr = Number(winrateBb100);
  const sd = Number(stdDevBb100);
  if (!(p > 0 && p <= 1) || !Number.isFinite(wr) || !Number.isFinite(sd)) return null;
  if (wr <= 0) return null;
  return (-Math.log(p) * sd * sd) / (2 * wr);
}

/** Whole 100 big blind buy-ins needed to hold the risk of ruin at or below `risk`. */
export function buyInsForRisk(risk, winrateBb100, stdDevBb100) {
  const bb = bankrollBbForRisk(risk, winrateBb100, stdDevBb100);
  if (bb === null) return null;
  // Guard against 41.999999999 style float noise before rounding up.
  return Math.ceil(bb / BIG_BLINDS_PER_BUY_IN - 1e-9);
}

/** How every surface prints a risk of ruin percentage. */
export function formatRiskPct(pct) {
  if (!Number.isFinite(pct)) return 'N/A';
  if (pct >= 100) return '100.00';
  if (pct < 0.05) return '< 0.05';
  return pct.toFixed(2);
}

/**
 * Map any surface's parameter names onto the module's inputs.
 * Page URL keys: wr, sd, bi, dollars. Older keys stay as aliases.
 */
export function readBankrollInputs(source = {}) {
  const s = source || {};
  return {
    winrate: s.wr ?? s.winrate ?? s.winrate_bb100 ?? s.winrateBb100,
    stdDev: s.sd ?? s.stdDev ?? s.std_dev_bb100 ?? s.stdDevBb100,
    buyIns: s.bi ?? s.buyIns ?? s.buyins ?? s.buy_ins,
    buyInDollars: s.dollars ?? s.buyInDollars ?? s.buy_in_dollars,
  };
}

/** Solve one bankroll scenario. Accepts page URL keys or the long names. */
export function solveBankroll(source = {}) {
  const raw = readBankrollInputs(source);
  const winrate = clamp(raw.winrate, BANKROLL_LIMITS.winrate);
  const stdDev = clamp(raw.stdDev, BANKROLL_LIMITS.stdDev);
  const buyIns = clamp(raw.buyIns, BANKROLL_LIMITS.buyIns);
  const buyInDollars = clamp(raw.buyInDollars, BANKROLL_LIMITS.buyInDollars);

  const bankrollBb = buyIns * BIG_BLINDS_PER_BUY_IN;
  const ror = riskOfRuin(winrate, stdDev, bankrollBb);
  const riskOfRuinPct = ror * 100;
  const buyInsForOnePct = buyInsForRisk(0.01, winrate, stdDev);
  const buyInsForFivePct = buyInsForRisk(0.05, winrate, stdDev);

  return {
    winrate,
    stdDev,
    buyIns,
    buyInDollars,
    bankrollBb,
    bankrollDollars: buyIns * buyInDollars,
    riskOfRuin: ror,
    riskOfRuinPct,
    riskOfRuinDisplay: formatRiskPct(riskOfRuinPct),
    buyInsForOnePct,
    buyInsForFivePct,
    onePctDollars: buyInsForOnePct === null ? null : buyInsForOnePct * buyInDollars,
    fivePctDollars: buyInsForFivePct === null ? null : buyInsForFivePct * buyInDollars,
  };
}

/**
 * INPUT conventions for the reference table: a typical standard deviation and
 * a benchmark winrate per cash format. These are assumptions, shown in every
 * row. The buy-in columns are computed from them by bankrollBenchmarkRows().
 */
export const BANKROLL_BENCHMARK_FORMATS = Object.freeze([
  Object.freeze({ id: 'nlh-6max-online', format: '6-Max Online No-Limit Hold\'em (100BB)', stdDev: 85, winrate: 4.0 }),
  Object.freeze({ id: 'nlh-live-full-ring', format: 'Full-Ring Live $1/$3 & $2/$5 NLH (100BB)', stdDev: 70, winrate: 8.0 }),
  Object.freeze({ id: 'plo4-6max', format: '6-Max Pot-Limit Omaha (PLO4 100BB)', stdDev: 135, winrate: 4.5 }),
  Object.freeze({ id: 'plo5-deep', format: '5-Card Pot-Limit Omaha (PLO5 Deep)', stdDev: 165, winrate: 5.0 }),
]);

/** Reference table rows, each computed from its own stated winrate and standard deviation. */
export function bankrollBenchmarkRows() {
  return BANKROLL_BENCHMARK_FORMATS.map((row) => ({
    ...row,
    buyInsForOnePct: buyInsForRisk(0.01, row.winrate, row.stdDev),
    buyInsForFivePct: buyInsForRisk(0.05, row.winrate, row.stdDev),
  }));
}

/** One short line every surface prints next to the numbers. */
export const BANKROLL_MODEL_NOTE =
  'Model: Brownian Risk Of Ruin, exp(-2 x Winrate x Bankroll / Variance), At Fixed Stakes Forever. It Leaves Out Moving Down, A Changing Or Uncertain Winrate, Withdrawals And Tournament Payout Skew.';

/** Markdown reference table shared by the page twin and the Markdown route. */
export function bankrollBenchmarkMarkdownTable() {
  return [
    '| Poker Format & Structure | Assumed Standard Deviation | Assumed Winrate | Buy-Ins For 1% Risk Of Ruin | Buy-Ins For 5% Risk Of Ruin |',
    '| :--- | :--- | :--- | :--- | :--- |',
    ...bankrollBenchmarkRows().map(
      (row) =>
        `| ${row.format} | ${row.stdDev} BB/100 | ${row.winrate.toFixed(1)} BB/100 | ${row.buyInsForOnePct} Buy-Ins | ${row.buyInsForFivePct} Buy-Ins |`
    ),
  ];
}
