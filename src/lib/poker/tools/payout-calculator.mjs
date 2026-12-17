/**
 * Tournament payout calculator: the one place prize pools and payout ladders
 * are computed for /tools/payout-calculator and every twin surface (Markdown,
 * share card, late-registration calculator).
 *
 * Three things live here.
 *
 * 1. The prize pool. One formula:
 *      pool = entries x (buy-in - fee) + rebuys x buy-in + added money
 *    The house fee comes out of each initial entry only; a rebuy or add-on
 *    goes to the pool in full.
 *
 * 2. The payout ladder. This is the "Smarter.Poker Default Payout Curve", a
 *    HOUSE formula, not a published standard of the Tournament Directors
 *    Association or any other body (the TDA publishes rules, not payout
 *    tables). Place k is weighted 1 / k^exponent, every paid place is floored
 *    at one buy-in when the pool can afford it, and the result is rounded by
 *    the largest-remainder method so the places always add up to the pool
 *    exactly. It is an estimate of a typical structure; a real event's
 *    published payout sheet always wins.
 *
 * 3. The money bubble factor. Exact Malmuth-Harville ICM on a stated spot:
 *    one more player left than places paid, every stack equal, the hero
 *    calling all-in for the whole stack against one opponent.
 */

import { heroIcmEquity } from '../heroFinishIcm.mjs';

export const PAYOUT_CURVE_NAME = 'Smarter.Poker Default Payout Curve';

export const PAYOUT_MODEL_LINE =
  'Method: Smarter.Poker Default Payout Curve, A House Estimate Of A Typical Structure (Place K Weighted 1 / K^Exponent, One Buy-In Minimum Cash, Rounded To Sum Exactly To The Pool). Not An Official Standard; A Real Event Uses Its Own Published Payout Sheet.';

/** The inputs the page opens with; every surface falls back to the same ones. */
export const PAYOUT_DEFAULTS = Object.freeze({
  entries: 45,
  rebuys: 15,
  buyIn: 100,
  fee: 15,
  added: 500,
  preset: 'top-15',
});

export const PAYOUT_MAX_ENTRIES = 100000;

/**
 * `exponent` is the k in "place weight = 1 / place^k". A larger exponent is
 * more top-heavy. `itmRatio` is the share of entries paid.
 */
export const PAYOUT_STRUCTURE_PRESETS = Object.freeze([
  Object.freeze({
    id: 'top-15',
    label: 'Top 15% Default Curve',
    itmRatio: 0.15,
    exponent: 1.0224,
    description: 'Smarter.Poker Default Payout Curve Paying 15% Of Entries (An Estimate Of A Typical Structure, Not An Official Standard)',
  }),
  Object.freeze({
    id: 'top-10-heavy',
    label: 'Top 10% Heavy Top',
    itmRatio: 0.1,
    exponent: 1.188,
    description: 'Steeper House Curve Paying 10% Of Entries With More Of The Pool At The Top',
  }),
  Object.freeze({
    id: 'top-20-flat',
    label: 'Top 20% Flat Club/Home Game',
    itmRatio: 0.2,
    exponent: 0.8496,
    description: 'Flatter House Curve Paying 1 In 5 Entries',
  }),
  Object.freeze({
    id: 'wta-hu',
    label: 'Winner-Take-All / Heads-Up',
    itmRatio: 0,
    exponent: 0,
    description: '100% Of The Prize Pool To 1st Place',
  }),
]);

/** Older share links used this id for the default curve. */
const PRESET_ALIASES = Object.freeze({ 'top-15-tda': 'top-15' });

export function resolvePayoutPreset(id) {
  const key = String(id ?? '').trim();
  const wanted = PRESET_ALIASES[key] || key;
  return PAYOUT_STRUCTURE_PRESETS.find((p) => p.id === wanted) || null;
}

/** A number, or the fallback when nothing usable was given. Zero is a value. */
export function toNumber(value, fallback) {
  if (value === undefined || value === null) return fallback;
  if (typeof value === 'string' && value.trim() === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

/** Clean every input once, so all surfaces agree on what was asked. */
export function normalizePayoutInputs(raw = {}) {
  const entries = clamp(Math.round(toNumber(raw.entries, PAYOUT_DEFAULTS.entries)), 2, PAYOUT_MAX_ENTRIES);
  const rebuys = clamp(Math.round(toNumber(raw.rebuys, PAYOUT_DEFAULTS.rebuys)), 0, PAYOUT_MAX_ENTRIES);
  const buyIn = Math.max(1, toNumber(raw.buyIn, PAYOUT_DEFAULTS.buyIn));
  const fee = clamp(toNumber(raw.fee, PAYOUT_DEFAULTS.fee), 0, buyIn);
  const added = Math.max(0, toNumber(raw.added, PAYOUT_DEFAULTS.added));
  const preset = resolvePayoutPreset(raw.preset) || resolvePayoutPreset(PAYOUT_DEFAULTS.preset);
  const paidPctRaw = toNumber(raw.paidPct, null);
  const paidPct = paidPctRaw === null ? null : clamp(paidPctRaw, 0.01, 100);
  return { entries, rebuys, buyIn, fee, added, preset, paidPct };
}

/**
 * The one prize pool formula.
 * pool = entries x (buy-in - fee) + rebuys x buy-in + added
 */
export function tournamentPrizePool(raw = {}) {
  const { entries, rebuys, buyIn, fee, added } = normalizePayoutInputs(raw);
  const grossCollected = (entries + rebuys) * buyIn;
  const houseFeeRetained = entries * fee;
  const prizePool = entries * (buyIn - fee) + rebuys * buyIn + added;
  return { entries, rebuys, buyIn, fee, added, grossCollected, houseFeeRetained, prizePool };
}

/** Places paid: the preset share of entries, at least 2 and never the whole field. */
export function placesPaidFor(entries, preset, paidPct = null) {
  const n = Math.max(2, Math.round(Number(entries) || 0));
  if (paidPct !== null && paidPct !== undefined) {
    return clamp(Math.round((n * paidPct) / 100), 1, n - 1);
  }
  if (!preset || preset.id === 'wta-hu' || n <= 2) return 1;
  return clamp(Math.round(n * preset.itmRatio), 2, n - 1);
}

/**
 * Curve amounts before rounding: place k weighted 1 / k^exponent, with every
 * paid place lifted to `floor` when the pool covers it. Places that would fall
 * under the floor take the floor and the rest of the pool is shared by the
 * places above them in proportion to their weights, so nothing is created or
 * lost.
 */
export function curveAmounts({ pool, places, exponent, floor = 0 }) {
  const P = Math.max(1, Math.floor(places));
  if (P === 1) return [pool];
  const weights = [];
  for (let k = 1; k <= P; k += 1) weights.push(1 / Math.pow(k, exponent));
  const useFloor = floor > 0 && floor * P <= pool;
  // prefix[m] = sum of the first m weights.
  const prefix = [0];
  for (let k = 0; k < P; k += 1) prefix.push(prefix[k] + weights[k]);
  let open = P; // places still paid by the curve; the rest sit on the floor
  if (useFloor) {
    while (open > 1 && ((pool - (P - open) * floor) * weights[open - 1]) / prefix[open] < floor) open -= 1;
  }
  const curvePool = pool - (useFloor ? (P - open) * floor : 0);
  return weights.map((w, k) => (k < open ? (curvePool * w) / prefix[open] : floor));
}

/**
 * Largest-remainder rounding. Every amount is rounded DOWN to a whole unit,
 * then the units still unallocated go one each to the amounts that lost the
 * most to rounding. The result always sums to `total` exactly. Returned in
 * descending order so a rounding bump can never put a lower place ahead.
 * All arguments are whole numbers of the smallest money unit (cents).
 */
export function allocateLargestRemainder(rawAmounts, total, unit = 1) {
  const u = Math.max(1, Math.floor(unit));
  const units = Math.floor(total / u);
  const loose = total - units * u; // only non-zero when total is not a multiple of unit
  const floors = rawAmounts.map((x) => Math.floor(x / u + 1e-9));
  let left = units - floors.reduce((a, b) => a + b, 0);
  const order = rawAmounts
    .map((x, i) => ({ i, rem: x / u - floors[i] }))
    .sort((a, b) => b.rem - a.rem || a.i - b.i);
  for (let j = 0; left > 0; j = (j + 1) % order.length) {
    floors[order[j].i] += 1;
    left -= 1;
  }
  for (let j = order.length - 1; left < 0; j = (j - 1 + order.length) % order.length) {
    if (floors[order[j].i] > 0) {
      floors[order[j].i] -= 1;
      left += 1;
    }
  }
  const out = floors.map((f) => f * u).sort((a, b) => b - a);
  out[0] += loose;
  return out;
}

/**
 * Exact ICM bubble factor on the money bubble, for a stated spot: one more
 * player than places paid, every stack equal, hero calls all-in for the whole
 * stack against one opponent. Losing pays nothing; winning leaves the hero
 * with two stacks and everyone in the money.
 *   bubble factor = equity lost when losing / equity gained when winning
 *   required equity = factor / (factor + 1)
 */
export function moneyBubbleFactor(payouts) {
  const ladder = (payouts || []).map((x) => Number(x) || 0);
  const P = ladder.length;
  if (P === 0) return null;
  const pool = ladder.reduce((a, b) => a + b, 0);
  const playersLeft = P + 1;
  const base = pool / playersLeft; // equal stacks share the pool equally
  const win = heroIcmEquity({ heroStack: 2, opponents: [{ stack: 1, count: P - 1 }], payouts: ladder });
  const gain = win - base;
  const bubbleFactor = gain > 1e-12 ? base / gain : Infinity;
  const requiredEquity = Number.isFinite(bubbleFactor) ? bubbleFactor / (bubbleFactor + 1) : 1;
  return {
    playersLeft,
    placesPaid: P,
    foldEquity: base,
    winEquity: win,
    loseEquity: 0,
    bubbleFactor,
    requiredEquityPct: requiredEquity * 100,
  };
}

/**
 * The whole result for one set of inputs: pool, places paid, the ladder and
 * the bubble factor. Every surface renders from this object.
 */
export function buildPayoutStructure(raw = {}) {
  const input = normalizePayoutInputs(raw);
  const { entries, rebuys, buyIn, fee, added, preset, paidPct } = input;
  const { grossCollected, houseFeeRetained, prizePool } = tournamentPrizePool(input);
  const placesPaid = placesPaidFor(entries, preset, paidPct);

  // Work in whole cents so the sum is exact.
  const poolCents = Math.round(prizePool * 100);
  const buyInCents = Math.round(buyIn * 100);
  const unit = poolCents % 500 === 0 && buyInCents % 500 === 0 ? 500 : poolCents % 100 === 0 && buyInCents % 100 === 0 ? 100 : 1;
  const exponent = preset.id === 'wta-hu' ? PAYOUT_STRUCTURE_PRESETS[0].exponent : preset.exponent;
  const raws = curveAmounts({ pool: poolCents, places: placesPaid, exponent, floor: buyInCents });
  const cents = allocateLargestRemainder(raws, poolCents, unit);
  const payouts = cents.map((c) => c / 100);

  const rows = payouts.map((payout, idx) => ({
    place: idx + 1,
    payout,
    sharePct: prizePool > 0 ? (payout / prizePool) * 100 : 0,
    buyInMultiple: payout / buyIn,
  }));
  const firstPrize = payouts[0];
  const minCash = payouts[payouts.length - 1];

  return {
    entries,
    rebuys,
    buyIn,
    fee,
    added,
    presetId: preset.id,
    presetLabel: preset.label,
    presetDescription: preset.description,
    curveName: PAYOUT_CURVE_NAME,
    exponent,
    roundingUnit: unit / 100,
    grossCollected,
    houseFeeRetained,
    prizePool,
    placesPaid,
    paidPct: (placesPaid / entries) * 100,
    payouts,
    rows,
    firstPrize,
    firstSharePct: rows[0].sharePct,
    minCash,
    minCashMultiple: minCash / buyIn,
    moneyBubble: moneyBubbleFactor(payouts),
  };
}

/** Field sizes shown in the reference table under the calculator. */
export const PAYOUT_BENCHMARK_FIELDS = Object.freeze([9, 27, 45, 100, 250, 1000]);

/**
 * The reference table: the same builder run for fixed field sizes at a $100
 * buy-in with no fee, rebuys or added money. Computed, never typed in.
 */
export function payoutFieldBenchmarks(presetId = PAYOUT_DEFAULTS.preset) {
  return PAYOUT_BENCHMARK_FIELDS.map((entries) =>
    buildPayoutStructure({ entries, rebuys: 0, buyIn: 100, fee: 0, added: 0, preset: presetId })
  );
}

/** "$1,234" or "$1,234.50": whole dollars unless there are cents to show. */
export function formatPayoutDollars(amount) {
  const n = Number(amount) || 0;
  const whole = Math.abs(n - Math.round(n)) < 0.005;
  return `$${n.toLocaleString('en-US', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 })}`;
}

/** "1.50" for a finite factor, null when no call can gain equity. */
export function formatPayoutBubbleFactor(bubbleFactor) {
  return Number.isFinite(bubbleFactor) ? bubbleFactor.toFixed(2) : null;
}
