/**
 * MTT grind planner: the one place its numbers are computed.
 *
 *   exposure            = tournaments x ABI x (1 + re-entry allowance)
 *   effective ABI       = ABI x (1 + re-entry allowance)
 *   expected profit     = exposure x ROI               (the definition of ROI)
 *   P(zero cashes)      = (1 - ITM) ^ tournaments      (binomial, zero successes)
 *   bankroll at k ABIs  = k x effective ABI
 *
 * ITM (the share of tournaments you cash, re-entries included) is an INPUT.
 * The page used to hide a made-up curve that guessed ITM from ROI and showed
 * the result under a "Solver" badge. The "100 / 200 ABI" bankroll card also
 * silently multiplied by a field-size factor; the field-size adjustment is now
 * a separate, labelled rule of thumb (MTT_FIELD_RULE).
 *
 * What the model leaves out: each tournament is treated as one independent
 * trial with the same ITM rate, so correlated results, payout shape, and
 * variance in how many bullets are fired are not modelled.
 */

export const MTT_DEFAULTS = Object.freeze({ mtts: 14, abi: 55, bullets: 30, field: 800, roi: 22, br: 12000, itm: 15 });

/** Field-size rule of thumb for the bankroll multiple (effective ABIs). */
export const MTT_FIELD_RULE = Object.freeze({
  bands: Object.freeze([
    Object.freeze({ maxField: 400, factor: 0.85, label: 'Up To 400 Entrants' }),
    Object.freeze({ maxField: 1000, factor: 1.0, label: '401 To 1,000 Entrants' }),
    Object.freeze({ maxField: Infinity, factor: 1.25, label: 'Over 1,000 Entrants' }),
  ]),
  text: 'Field-Size Rule Of Thumb: Up To 400 Entrants Use 85 / 170 Effective ABIs, 401 To 1,000 Use 100 / 200, Over 1,000 Use 125 / 250',
});

export const MTT_METHOD_LINE =
  'Method: Zero-Cash Probability = (1 - ITM) ^ Tournaments With Your ITM Rate As An Input; Expected Profit = Exposure x ROI. Treats Each Tournament As Independent And Leaves Out Payout Shape And Bullet Variance.';

/** Parse a number, keeping a legitimate 0. Blank, missing or non-numeric gives the fallback. */
export function mttNum(value, fallback, min = -Infinity, max = Infinity) {
  if (value === undefined || value === null || String(value).trim() === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

/** Probability (0 to 1) of zero cashes in n independent tournaments at ITM rate p (0 to 1). */
export function zeroCashProbability(itmRate, tournaments) {
  const p = Math.max(0, Math.min(1, Number(itmRate)));
  const n = Math.max(0, Math.round(Number(tournaments)));
  if (!Number.isFinite(p) || !Number.isFinite(n)) return NaN;
  return Math.pow(1 - p, n);
}

/**
 * @param {object} input
 * @param {number} [input.mtts] Tournaments in the session.
 * @param {number} [input.abi] Average buy-in, dollars.
 * @param {number} [input.bullets] Re-entry allowance, percent of the base cost (0 = freezeouts).
 * @param {number} [input.field] Average field size, entrants (used only by the field-size rule of thumb).
 * @param {number} [input.roi] Expected ROI, percent.
 * @param {number} [input.br] Total bankroll, dollars.
 * @param {number} [input.itm] ITM rate, percent of tournaments cashed (re-entries included).
 */
export function mttGrindPlan(input = {}) {
  const d = MTT_DEFAULTS;
  const mtts = Math.round(mttNum(input.mtts, d.mtts, 1, 100));
  const abi = mttNum(input.abi, d.abi, 0.01, 1000000);
  const bullets = mttNum(input.bullets, d.bullets, 0, 200);
  const field = Math.round(mttNum(input.field, d.field, 2, 1000000));
  const roi = mttNum(input.roi, d.roi, -100, 1000);
  const br = mttNum(input.br, d.br, 0, 1000000000);
  const itm = mttNum(input.itm, d.itm, 0, 100);

  const baseCost = mtts * abi;
  const effectiveAbi = abi * (1 + bullets / 100);
  const totalExposure = mtts * effectiveAbi;
  const zeroCashProb = zeroCashProbability(itm / 100, mtts);
  const band = MTT_FIELD_RULE.bands.find((b) => field <= b.maxField);

  return {
    mtts,
    abi,
    bullets,
    field,
    roi,
    br,
    itm,
    baseCost,
    effectiveAbi,
    totalExposure,
    exposurePctOfBankroll: br > 0 ? (totalExposure / br) * 100 : null,
    bankrollInAbis: br / abi,
    bankrollInEffectiveAbis: br / effectiveAbi,
    zeroCashProb,
    zeroCashPct: zeroCashProb * 100,
    expectedProfit: totalExposure * (roi / 100),
    bankroll100: 100 * effectiveAbi,
    bankroll200: 200 * effectiveAbi,
    fieldBandLabel: band.label,
    fieldAbiLow: Math.round(100 * band.factor),
    fieldAbiHigh: Math.round(200 * band.factor),
    fieldBankrollLow: 100 * band.factor * effectiveAbi,
    fieldBankrollHigh: 200 * band.factor * effectiveAbi,
  };
}

/** "+$220" / "-$220" with the sign in front of the dollar sign. */
export function signedDollars(amount, digits = 0) {
  const n = Number(amount) || 0;
  const body = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return `${n < 0 ? '-' : '+'}$${body}`;
}
