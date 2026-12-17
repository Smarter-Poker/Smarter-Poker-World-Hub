/**
 * Tournament staking, markup and settlement: the one place this math is
 * computed.
 *
 *     share cost            = package * share * markup
 *     investor breakeven    = (markup - 1) * 100 percent player ROI
 *     investor expected EV  = package * (1 + ROI) * share - share cost
 *     investor settlement   = cashes * share
 *     player net            = cashes * (1 - sold) + package * sold * markup - package
 *
 * All of it is exact arithmetic on the inputs. The player's true ROI is an
 * input: it is the user's own estimate, not something this module derives.
 * A true ROI of 0 percent and gross cashes of $0 are real inputs and are kept.
 *
 * What it leaves out: make-up carried between packages, unused-bullet
 * refunds, taxes and withholding, and the variance around the expected value.
 */
import { finiteOr } from './bankroll-calculator.mjs';

export const STAKING_LIMITS = Object.freeze({
  packageDollars: Object.freeze({ min: 100, max: 1000000000, fallback: 10000 }),
  markup: Object.freeze({ min: 1.0, max: 2.0, fallback: 1.15 }),
  soldPct: Object.freeze({ min: 1, max: 100, fallback: 50 }),
  sharePct: Object.freeze({ min: 0.5, max: 100, fallback: 10 }),
  cashes: Object.freeze({ min: 0, max: 1000000000, fallback: 24000 }),
  roiPct: Object.freeze({ min: -100, max: 1000, fallback: 25 }),
});

function clamp(value, { min, max, fallback }) {
  return Math.max(min, Math.min(max, finiteOr(value, fallback)));
}

/** Player ROI, in percent, at which a backer paying `markup` breaks even. */
export function breakevenRoiPct(markup) {
  return (Number(markup) - 1) * 100;
}

/** Backer's return on the share price, in percent, at a given true player ROI. */
export function investorRoiPct(markup, playerRoiPct) {
  return ((1 + Number(playerRoiPct) / 100) / Number(markup) - 1) * 100;
}

/** Map any surface's parameter names onto the module's inputs. */
export function readStakingInputs(source = {}) {
  const s = source || {};
  return {
    packageDollars: s.package ?? s.package_buyins_dollars ?? s.packageBuyinsDollars ?? s.package_buyins ?? s.packageBuyIns,
    markup: s.markup,
    soldPct: s.sold ?? s.action_sold_percent ?? s.actionSoldPercent ?? s.action_sold_pct ?? s.actionSoldPct,
    sharePct: s.share ?? s.investor_share_percent ?? s.investorSharePercent ?? s.investor_share_pct ?? s.investorSharePct,
    cashes: s.cashes ?? s.gross_cashes_dollars ?? s.grossCashesDollars ?? s.gross_cashes ?? s.totalCashes,
    roiPct: s.roi ?? s.estimated_player_roi_percent ?? s.trueRoiPct,
  };
}

/**
 * Solve one staking package. `limits` lets a surface narrow the accepted
 * ranges (the page sliders are narrower than the API), never change the math.
 */
export function solveStaking(source = {}, limits = {}) {
  const raw = readStakingInputs(source);
  const L = { ...STAKING_LIMITS, ...limits };
  const packageDollars = clamp(raw.packageDollars, L.packageDollars);
  const markup = clamp(raw.markup, L.markup);
  const soldPct = clamp(raw.soldPct, L.soldPct);
  const sharePct = clamp(raw.sharePct, L.sharePct);
  const cashes = clamp(raw.cashes, L.cashes);
  const roiPct = clamp(raw.roiPct, L.roiPct);

  const costPerOnePctAtPar = packageDollars * 0.01;
  const costPerOnePctAtMarkup = costPerOnePctAtPar * markup;
  const totalSoldActionCollected = packageDollars * (soldPct / 100) * markup;
  const markupPremiumCollected = packageDollars * (soldPct / 100) * (markup - 1);
  const investorShareCost = packageDollars * (sharePct / 100) * markup;
  const investorExpectedGrossReturn = packageDollars * (1 + roiPct / 100) * (sharePct / 100);
  const investorExpectedNetEv = investorExpectedGrossReturn - investorShareCost;
  const singleInvestorPayout = cashes * (sharePct / 100);
  const playerRetainedCashes = cashes * ((100 - soldPct) / 100);

  return {
    packageDollars,
    markup,
    soldPct,
    sharePct,
    cashes,
    roiPct,
    packageValueAtMarkup: packageDollars * markup,
    costPerOnePctAtPar,
    costPerOnePctAtMarkup,
    totalSoldActionCollected,
    markupPremiumCollected,
    playerNetOutOfPocket: Math.max(0, packageDollars - totalSoldActionCollected),
    investorShareCost,
    breakevenRoiPct: breakevenRoiPct(markup),
    investorExpectedNetEv,
    investorExpectedRoiPct: investorShareCost > 0 ? (investorExpectedNetEv / investorShareCost) * 100 : 0,
    totalPayoutToAllInvestors: cashes * (soldPct / 100),
    singleInvestorPayout,
    singleInvestorNetProfit: singleInvestorPayout - investorShareCost,
    playerRetainedCashes,
    playerTotalNetProfit: playerRetainedCashes + totalSoldActionCollected - packageDollars,
  };
}

/** INPUT conventions for the page's markup table (labels and guidance text). */
export const MARKUP_BENCHMARKS = Object.freeze([
  Object.freeze({ markup: 1.0, label: 'Zero Markup / Par', recommendedField: 'High-Roller Mains, Satellite Packages, Or Unproven Sample Sizes' }),
  Object.freeze({ markup: 1.08, label: 'Conservative Club Series', recommendedField: 'Mid-Stakes Regional Series ($600 - $1,650 Buy-Ins) With Verified Hendon Mob' }),
  Object.freeze({ markup: 1.15, label: 'Standard WSOP / WPT Package', recommendedField: 'Soft Live Championship Fields ($1,000 - $3,500) With A True Player ROI Well Above 15%' }),
  Object.freeze({ markup: 1.25, label: 'Premium Soft-Field Grinder', recommendedField: 'Needs A Proven Live ROI Well Above 25% In Small-Buy-In Large-Field Live Events' }),
  Object.freeze({ markup: 1.35, label: 'Aggressive High Markup', recommendedField: 'Negative EV For Backers Unless True Player ROI Exceeds 35%' }),
]);

/** ROI assumed by the page's markup table. */
export const MARKUP_TABLE_PAGE_ROI_PCT = 20;

/** Markup table rows computed at a stated true player ROI. */
export function markupBenchmarkRows(playerRoiPct = MARKUP_TABLE_PAGE_ROI_PCT) {
  return MARKUP_BENCHMARKS.map((row) => ({
    ...row,
    breakevenRoiPct: breakevenRoiPct(row.markup),
    investorRoiPct: investorRoiPct(row.markup, playerRoiPct),
  }));
}

/** INPUT conventions for the Markdown reference table. */
export const MARKDOWN_TABLE_PACKAGE = 10000;
export const MARKDOWN_TABLE_ROI_PCT = 25;
export const MARKDOWN_TABLE_MARKUPS = Object.freeze([
  Object.freeze({ markup: 1.0, label: 'Face Value / Par' }),
  Object.freeze({ markup: 1.1, label: 'Standard Mid-Major' }),
  Object.freeze({ markup: 1.15, label: 'Proven High-Volume' }),
  Object.freeze({ markup: 1.2, label: 'Soft Live Main Event' }),
  Object.freeze({ markup: 1.25, label: 'Elite Crusher Cap' }),
]);

export function stakingMarkdownTable() {
  const signed = (n, digits) => `${n > 0 ? '+' : n < 0 ? '-' : ''}${Math.abs(n).toFixed(digits)}`;
  return [
    `| Markup Multiplier | Cost Per 1% Share | Required Player ROI To Break Even | Investor EV At +${MARKDOWN_TABLE_ROI_PCT}% True Player ROI |`,
    '| :--- | :--- | :--- | :--- |',
    ...MARKDOWN_TABLE_MARKUPS.map(({ markup, label }) => {
      const s = solveStaking({ package: MARKDOWN_TABLE_PACKAGE, markup, share: 1, roi: MARKDOWN_TABLE_ROI_PCT });
      const be = s.breakevenRoiPct;
      const ev = Math.abs(s.investorExpectedNetEv) < 0.005 ? 0 : s.investorExpectedNetEv;
      const roi = Math.abs(s.investorExpectedRoiPct) < 0.05 ? 0 : s.investorExpectedRoiPct;
      const evText = `${ev > 0 ? '+' : ev < 0 ? '-' : ''}$${Math.abs(ev).toFixed(2)} Per 1%`;
      return `| **${markup.toFixed(2)}x (${label})** | $${s.costPerOnePctAtMarkup.toFixed(2)} | ${be > 0.05 ? '+' : ''}${be.toFixed(1)}% ROI | ${evText} (${signed(roi, 1)}% Investor ROI) |`;
    }),
  ];
}

export const STAKING_MODEL_NOTE =
  'Method: Exact Arithmetic On Your Inputs. Share Cost = Package x Share x Markup, Breakeven ROI = (Markup - 1) x 100. True Player ROI Is Your Own Estimate. Make-Up, Unused-Bullet Refunds, Taxes And Variance Are Not Modelled.';
