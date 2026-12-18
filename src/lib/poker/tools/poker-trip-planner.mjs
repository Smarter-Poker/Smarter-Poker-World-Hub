/**
 * Poker trip planner: the one place its numbers are computed.
 *
 *   travel overhead = flight + days x (hotel + food) + ground transport
 *   total action    = base buy-ins x bullets multiplier
 *   expense rake %  = travel overhead / TOTAL ACTION x 100
 *   break-even      = total action + travel overhead
 *   gross EV        = total action x ROI + days x cash hours x cash $/hr
 *   net trip EV     = gross EV - travel overhead
 *
 * One definition of "expense rake": the denominator is total action including
 * re-entry bullets, and every surface says so (TRIP_RAKE_LABEL). The page used
 * that denominator while the share card, the !trip command and the MCP tool
 * divided by base buy-ins alone, so one trip read 18.4% and 24.8%.
 *
 * The bankroll-to-bring figure is a rule of thumb (TRIP_BANKROLL_RULE).
 * What the model leaves out: variance, staking, taxes and currency costs. ROI
 * and the cash hourly are inputs, never predictions.
 */

export const TRIP_DEFAULTS = Object.freeze({
  days: 10,
  flight: 480,
  hotel: 165,
  food: 85,
  transport: 0,
  buyins: 12000,
  bullets: 1.35,
  roi: 22,
  chrs: 2,
  crate: 45,
});

export const TRIP_BANKROLL_RULE = Object.freeze({
  actionBuffer: 0.15,
  cashCushionDollars: 3000,
  text: 'Rule Of Thumb: Total Action + 15% Buffer + Travel Overhead + A Flat $3,000 Cash Cushion When Cash Hours Are Planned',
});

export const TRIP_RAKE_LABEL = 'Of Total Action Including Re-Entry Bullets';

export const TRIP_METHOD_LINE =
  'Method: Expense Rake = Travel Overhead / Total Action (Base Buy-Ins x Bullets Multiplier); Net Trip EV = Action x ROI + Cash Hours x Hourly - Overhead. Leaves Out Variance, Staking And Taxes.';

/** Parse a number, keeping a legitimate 0. Blank, missing or non-numeric gives the fallback. */
export function tripNum(value, fallback, min = -Infinity, max = Infinity) {
  if (value === undefined || value === null || String(value).trim() === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

/**
 * @param {object} input
 * @param {number} [input.days] Trip length in days (hotel and food are charged per day).
 * @param {number} [input.flight] Flight or travel cost, dollars (0 for a drive-in trip).
 * @param {number} [input.hotel] Hotel per night, dollars (0 when staying free).
 * @param {number} [input.food] Daily food and local transport per diem, dollars.
 * @param {number} [input.transport] Extra one-off ground transport, dollars.
 * @param {number} [input.buyins] Base tournament buy-ins, dollars (one bullet each).
 * @param {number} [input.bullets] Bullets multiplier, 1 = no re-entries.
 * @param {number} [input.roi] Expected tournament ROI before expenses, percent.
 * @param {number} [input.chrs] Side cash game hours per day.
 * @param {number} [input.crate] Cash game hourly, dollars.
 */
export function tripBudget(input = {}) {
  const d = TRIP_DEFAULTS;
  const days = Math.round(tripNum(input.days, d.days, 1, 365));
  const flight = tripNum(input.flight, d.flight, 0, 1000000);
  const hotel = tripNum(input.hotel, d.hotel, 0, 100000);
  const food = tripNum(input.food, d.food, 0, 100000);
  const transport = tripNum(input.transport, d.transport, 0, 1000000);
  const buyins = tripNum(input.buyins, d.buyins, 0, 100000000);
  const bullets = tripNum(input.bullets, d.bullets, 1, 3);
  const roi = tripNum(input.roi, d.roi, -100, 1000);
  const chrs = tripNum(input.chrs, d.chrs, 0, 24);
  const crate = tripNum(input.crate, d.crate, -10000, 10000);

  const overhead = flight + days * (hotel + food) + transport;
  const totalAction = buyins * bullets;
  const grossMttEv = totalAction * (roi / 100);
  const grossCashEv = days * chrs * crate;
  const totalGrossEv = grossMttEv + grossCashEv;
  const cashCushion = chrs > 0 ? TRIP_BANKROLL_RULE.cashCushionDollars : 0;

  return {
    days,
    flight,
    hotel,
    food,
    transport,
    buyins,
    bullets,
    roi,
    chrs,
    crate,
    overhead,
    totalAction,
    expenseRakePct: totalAction > 0 ? (overhead / totalAction) * 100 : null,
    grossMttEv,
    grossCashEv,
    totalGrossEv,
    netProfit: totalGrossEv - overhead,
    breakEven: totalAction + overhead,
    cashCushion,
    recommendedBankroll: totalAction * (1 + TRIP_BANKROLL_RULE.actionBuffer) + overhead + cashCushion,
  };
}
