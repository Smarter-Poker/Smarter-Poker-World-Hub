/**
 * US poker tax estimator: the one place its arithmetic is computed.
 *
 * READ THIS FIRST. The dollar thresholds and rates below are statutory
 * figures. They were carried over unchanged from the page as it stood on
 * 2026-12-17, which named no tax year and no filing status. They have NOT
 * been checked against an official publication, so the object is flagged
 * needsSourceVerification and every surface that prints a result must also
 * print POKER_TAX_ILLUSTRATIVE_LINE. Do not edit a figure from memory: change
 * it only from a current IRS publication and record the year and source here.
 *
 * ARITHMETIC (this module's actual job):
 *   net gambling profit = wins - min(wins, losses + expenses)
 *   income tax on poker = T(other income + net profit) - T(other income)
 *     where T is the progressive tax over the bracket table. This is the
 *     extra tax the poker profit adds, not profit times the top bracket rate.
 *   self-employment tax (professional only) = net profit x net-earnings
 *     factor x self-employment rate.
 *
 * NOT MODELLED: any state or local tax, the standard deduction and the
 * itemizing trade-off, filing status, the Social Security wage base (so
 * self-employment tax is overstated on very large profits), the deduction
 * for half of self-employment tax, credits, and the alternative minimum tax.
 * "Other taxable income" is taken as already-taxable income.
 */

export const POKER_TAX_ILLUSTRATIVE_FIGURES = Object.freeze({
  needsSourceVerification: true,
  /** The page claimed no tax year. Set this when the figures are verified. */
  taxYear: null,
  /** The page claimed no filing status either. */
  filingStatus: null,
  source: null,
  /** Progressive brackets: income up to `upTo` is taxed at `rate`. */
  incomeTaxBrackets: Object.freeze([
    Object.freeze({ upTo: 11600, rate: 0.10 }),
    Object.freeze({ upTo: 47150, rate: 0.12 }),
    Object.freeze({ upTo: 100525, rate: 0.22 }),
    Object.freeze({ upTo: 191950, rate: 0.24 }),
    Object.freeze({ upTo: 243725, rate: 0.32 }),
    Object.freeze({ upTo: 609350, rate: 0.35 }),
    Object.freeze({ upTo: Infinity, rate: 0.37 }),
  ]),
  /** Net tournament win above which the page says a Form W-2G is issued. */
  w2gTournamentNetThresholdDollars: 5000,
  /** Backup withholding rate the page quotes when no taxpayer ID is given. */
  backupWithholdingRate: 0.24,
  /** Share of net profit treated as net earnings from self-employment. */
  selfEmploymentNetEarningsFactor: 0.9235,
  /** Combined self-employment tax rate the page quotes. */
  selfEmploymentTaxRate: 0.153,
  /** Losses plus expenses are deductible up to this share of winnings. */
  lossDeductionCapShareOfWinnings: 1,
});

export const POKER_TAX_ILLUSTRATIVE_LINE =
  'Figures Are Illustrative: Verify Every Threshold And Rate Against Current IRS Publications. Not Tax Advice.';

export const POKER_TAX_MODEL_LINE =
  'Method: Extra Federal Income Tax The Poker Profit Adds On Top Of Your Other Income, Bracket By Bracket. Leaves Out State Tax, The Standard Deduction, Filing Status, Credits And The Social Security Wage Base.';

export const POKER_TAX_DEFAULTS = Object.freeze({
  wins: 48000,
  losses: 22000,
  status: 'recreational',
  expenses: 3500,
  otherIncome: 85000,
  tourneyNet: 6500,
});

/** Keep a legitimate zero; fall back only when the value is missing or not a number. */
export function finiteOr(value, fallback) {
  if (value === undefined || value === null) return fallback;
  if (typeof value === 'string' && value.trim() === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/** Progressive tax on `income` over a bracket table. */
export function progressiveTax(income, brackets = POKER_TAX_ILLUSTRATIVE_FIGURES.incomeTaxBrackets) {
  let tax = 0;
  let floor = 0;
  for (const { upTo, rate } of brackets) {
    if (income <= floor) break;
    tax += (Math.min(income, upTo) - floor) * rate;
    floor = upTo;
  }
  return tax;
}

/** Rate of the bracket the last dollar of `income` falls in. */
export function topBracketRate(income, brackets = POKER_TAX_ILLUSTRATIVE_FIGURES.incomeTaxBrackets) {
  for (const { upTo, rate } of brackets) {
    if (income <= upTo) return rate;
  }
  return brackets[brackets.length - 1].rate;
}

export function normalizeTaxStatus(raw) {
  return String(raw ?? '').toLowerCase() === 'pro' ? 'pro' : 'recreational';
}

/**
 * @param {{wins?:number, losses?:number, status?:string, expenses?:number,
 *   otherIncome?:number, tourneyNet?:number}} input dollars
 */
export function estimatePokerTax(input = {}, figures = POKER_TAX_ILLUSTRATIVE_FIGURES) {
  const d = POKER_TAX_DEFAULTS;
  const wins = Math.max(0, finiteOr(input.wins, d.wins));
  const losses = Math.max(0, finiteOr(input.losses, d.losses));
  const status = normalizeTaxStatus(input.status ?? d.status);
  const isPro = status === 'pro';
  const expenses = isPro ? Math.max(0, finiteOr(input.expenses, d.expenses)) : 0;
  const otherIncome = Math.max(0, finiteOr(input.otherIncome, d.otherIncome));
  const tourneyNet = Math.max(0, finiteOr(input.tourneyNet, d.tourneyNet));

  const cap = wins * figures.lossDeductionCapShareOfWinnings;
  const deductibleLossCap = Math.min(cap, losses + expenses);
  const netGamblingProfit = Math.max(0, wins - deductibleLossCap);
  const unallowedExcessLoss = Math.max(0, losses + expenses - cap);

  const combinedIncome = otherIncome + netGamblingProfit;
  const incomeTaxOnPokerExact =
    progressiveTax(combinedIncome, figures.incomeTaxBrackets) - progressiveTax(otherIncome, figures.incomeTaxBrackets);
  const federalIncomeTaxOnPoker = Math.round(incomeTaxOnPokerExact);
  const topRate = topBracketRate(combinedIncome, figures.incomeTaxBrackets);
  const effectiveRateOnPoker = netGamblingProfit > 0 ? incomeTaxOnPokerExact / netGamblingProfit : 0;

  const seTaxEstimate = isPro
    ? Math.round(netGamblingProfit * figures.selfEmploymentNetEarningsFactor * figures.selfEmploymentTaxRate)
    : 0;
  const totalEstimatedFederalTax = federalIncomeTaxOnPoker + seTaxEstimate;

  const triggersW2G = tourneyNet > figures.w2gTournamentNetThresholdDollars;
  const backupWithholdingIfNoTin = triggersW2G ? Math.round(tourneyNet * figures.backupWithholdingRate) : 0;

  return {
    wins, losses, status, isPro, expenses, otherIncome, tourneyNet,
    deductibleLossCap,
    netGamblingProfit,
    unallowedExcessLoss,
    combinedIncome,
    federalIncomeTaxOnPoker,
    topBracketRatePct: Math.round(topRate * 100),
    effectiveRateOnPokerPct: effectiveRateOnPoker * 100,
    seTaxEstimate,
    totalEstimatedFederalTax,
    triggersW2G,
    backupWithholdingIfNoTin,
    w2gThresholdDollars: figures.w2gTournamentNetThresholdDollars,
    backupWithholdingRatePct: Math.round(figures.backupWithholdingRate * 100),
    selfEmploymentTaxRatePct: +(figures.selfEmploymentTaxRate * 100).toFixed(1),
    taxYear: figures.taxYear,
    needsSourceVerification: figures.needsSourceVerification,
  };
}

/** "Tax Year Not Stated" until the figures are verified and dated. */
export function taxYearLabel(figures = POKER_TAX_ILLUSTRATIVE_FIGURES) {
  return figures.taxYear ? `Tax Year ${figures.taxYear}` : 'Tax Year Not Stated';
}
