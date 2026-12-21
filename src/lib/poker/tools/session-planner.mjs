/**
 * Live cash session planner: the one place its numbers are computed.
 *
 * Every figure is plain arithmetic on the inputs:
 *   gross $/hr   = win rate (BB/hr) x big blind ($)
 *   net $/hr     = gross $/hr + comps ($/hr) - session expenses ($) / session hours
 *   annual hours = hours per session x sessions per week x weeks per year
 *   annual net   = net $/hr x annual hours
 *
 * The page, its Markdown twin, the share card and the MCP tool all call
 * sessionPlan(). They used to carry separate copies, one of which read the
 * BB/hr win rate as dollars per hour.
 *
 * Two outputs are rules of thumb, not computations, and every surface must
 * label them that way: the session stop-loss (SESSION_STOP_LOSS_RULE) and the
 * bankroll range (SESSION_BANKROLL_RULE).
 *
 * What the model leaves out: variance, rake changes, game availability and
 * taxes. A win rate is an input here, never a prediction.
 */

export const SESSION_STAKES = Object.freeze([
  Object.freeze({ id: '1/2', label: '$1/$2 Live NLH', bb: 2, benchmarkWrBbHr: 10 }),
  Object.freeze({ id: '1/3', label: '$1/$3 Live NLH', bb: 3, benchmarkWrBbHr: 9.5 }),
  Object.freeze({ id: '2/5', label: '$2/$5 Live NLH', bb: 5, benchmarkWrBbHr: 9 }),
  Object.freeze({ id: '5/10', label: '$5/$10 Live NLH', bb: 10, benchmarkWrBbHr: 7.5 }),
  Object.freeze({ id: '10/25', label: '$10/$25 Live NLH', bb: 25, benchmarkWrBbHr: 6 }),
]);

export const SESSION_DEFAULTS = Object.freeze({
  stake: '2/5',
  buyInBb: 100,
  wrBbHr: 9,
  hrs: 6,
  sess: 4,
  weeks: 48,
  comp: 2,
  exp: 18,
});

export const SESSION_STOP_LOSS_RULE = Object.freeze({
  shallowBuyIns: 3.0,
  deepBuyIns: 2.5,
  deepFromBb: 150,
  text: 'Rule Of Thumb: Stop At 3.0 Buy-Ins When Buying In Under 150 BB, 2.5 Buy-Ins At 150 BB Or Deeper',
});

export const SESSION_BANKROLL_RULE = Object.freeze({
  minBuyIns: 20,
  proBuyIns: 35,
  text: 'Rule Of Thumb: 20 Buy-Ins For Shot-Taking, 35 Buy-Ins For Full-Time Play',
});

export const SESSION_METHOD_LINE =
  'Method: Net $/Hr = Win Rate (BB/Hr) x Big Blind + Comps - Session Expenses / Session Hours; Annual Net = Net $/Hr x Annual Hours. Leaves Out Variance, Taxes And Game Availability. Stop-Loss And Bankroll Are Rules Of Thumb.';

/** Parse a number, keeping a legitimate 0. Blank, missing or non-numeric gives the fallback. */
export function sessionNum(value, fallback, min = -Infinity, max = Infinity) {
  if (value === undefined || value === null || String(value).trim() === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

/** Big blind in dollars from a stake id such as "2/5" or "2_5". */
export function bigBlindFromStake(stake, fallback = 5) {
  const known = SESSION_STAKES.find((s) => s.id === String(stake ?? '').trim());
  if (known) return known.bb;
  const parts = String(stake ?? '').trim().split(/[\/_-]/);
  return sessionNum(parts[1], fallback, 0.01, 100000);
}

/**
 * @param {object} input
 * @param {string} [input.stake] Stake id; sets the big blind unless `bb` is given.
 * @param {number} [input.bb] Big blind in dollars.
 * @param {number} [input.buyInBb] Buy-in depth in big blinds.
 * @param {number} [input.wrBbHr] Win rate in BIG BLINDS PER HOUR.
 * @param {number} [input.hrs] Hours per session.
 * @param {number} [input.sess] Sessions per week.
 * @param {number} [input.weeks] Weeks played per year.
 * @param {number} [input.comp] Comps in dollars per hour.
 * @param {number} [input.exp] Tips and expenses in dollars per session.
 * @param {number} [input.annualHours] Optional override for hrs x sess x weeks.
 */
export function sessionPlan(input = {}) {
  const d = SESSION_DEFAULTS;
  const stake = String(input.stake ?? d.stake).trim() || d.stake;
  const bb = sessionNum(input.bb, bigBlindFromStake(stake), 0.01, 100000);
  const buyInBb = sessionNum(input.buyInBb, d.buyInBb, 40, 300);
  const wrBbHr = sessionNum(input.wrBbHr, d.wrBbHr, -50, 100);
  const hrs = sessionNum(input.hrs, d.hrs, 1, 24);
  const sess = sessionNum(input.sess, d.sess, 1, 7);
  const weeks = sessionNum(input.weeks, d.weeks, 1, 52);
  const comp = sessionNum(input.comp, d.comp, 0, 1000);
  const exp = sessionNum(input.exp, d.exp, 0, 100000);

  const buyInDollars = buyInBb * bb;
  const grossHourly = wrBbHr * bb;
  const expensePerHour = exp / hrs;
  const netHourly = grossHourly + comp - expensePerHour;
  const netPerSession = netHourly * hrs;
  const annualHours = sessionNum(input.annualHours, hrs * sess * weeks, 0, 8784);
  const monthlyHours = annualHours / 12;
  const annualNet = netHourly * annualHours;
  const monthlyNet = annualNet / 12;

  const stopLossBuyIns =
    buyInBb >= SESSION_STOP_LOSS_RULE.deepFromBb ? SESSION_STOP_LOSS_RULE.deepBuyIns : SESSION_STOP_LOSS_RULE.shallowBuyIns;

  return {
    stake,
    bb,
    buyInBb,
    buyInDollars,
    wrBbHr,
    hrs,
    sess,
    weeks,
    comp,
    exp,
    grossHourly,
    expensePerHour,
    netHourly,
    netPerSession,
    annualHours,
    monthlyHours,
    monthlyNet,
    annualNet,
    stopLossBuyIns,
    stopLossDollars: stopLossBuyIns * buyInDollars,
    minBankroll: SESSION_BANKROLL_RULE.minBuyIns * buyInDollars,
    proBankroll: SESSION_BANKROLL_RULE.proBuyIns * buyInDollars,
    breakCount: Math.max(1, Math.floor(hrs / 2)),
  };
}

/**
 * Benchmark rows for the reference table: each listed stake at its benchmark
 * win rate (an input convention), every other input at SESSION_DEFAULTS.
 */
export function sessionBenchmarkRows() {
  return SESSION_STAKES.map((s) => ({ ...s, plan: sessionPlan({ stake: s.id, wrBbHr: s.benchmarkWrBbHr }) }));
}

/**
 * Bankroll in big blinds for a target risk of ruin under the standard
 * Brownian-motion model: B = (sd^2 / (2 x winrate)) x ln(1 / risk), with the
 * win rate and standard deviation both per 100 hands. Returns null when the
 * win rate is not positive (no finite bankroll reaches the target).
 */
export function riskOfRuinBankrollBb({ wrBb100, sdBb100, risk = 0.05 } = {}) {
  const wr = Number(wrBb100);
  const sd = Number(sdBb100);
  const r = Number(risk);
  if (!(wr > 0) || !(sd > 0) || !(r > 0 && r < 1)) return null;
  return ((sd * sd) / (2 * wr)) * Math.log(1 / r);
}
