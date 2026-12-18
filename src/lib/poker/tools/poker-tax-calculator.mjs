/**
 * US poker tax estimator: the one place its arithmetic is computed.
 *
 * READ THIS FIRST. The dollar thresholds and rates below are statutory
 * figures. Do not edit a figure from memory: change it only from a current
 * IRS publication and record the year and source here.
 *
 * VERIFIED ON 2026-12-17 (tax year 2026, single filers):
 *   - incomeTaxBrackets and the single-filer standard deduction: IRS newsroom
 *     release of the tax year 2026 inflation adjustments (Rev. Proc. 2025-32).
 *   - lossDeductibleShare and lossDeductionCapShareOfWinnings: Public Law
 *     119-21 amending Internal Revenue Code section 165(d) for tax years
 *     beginning after December 31, 2025. The deduction is 90% of the losses
 *     and still cannot exceed winnings.
 *   - backupWithholdingRate: IRS Instructions for Forms W-2G and 5754
 *     (Rev. January 2026), poker tournament section.
 *
 * NOT VERIFIED (named in `unverified`, so needsSourceVerification stays true):
 *   - w2gTournamentNetThresholdDollars. The IRS instructions name no figure
 *     for poker tournaments and state a general $2,000 minimum reporting
 *     threshold for 2026 payments. 5,000 is kept as the working figure and
 *     every surface that prints it must also print POKER_TAX_W2G_CONFIRM_LINE.
 *   - selfEmploymentNetEarningsFactor and selfEmploymentTaxRate: carried
 *     over, not re-checked.
 *
 * ARITHMETIC (this module's actual job):
 *   deductible losses = min(wins, 90% x (losses + expenses))
 *   net gambling profit = wins - deductible losses
 *     so a break-even player (wins 10,000, losses 10,000) has 1,000 taxable.
 *   income tax on poker = T(other income + net profit) - T(other income)
 *     where T is the progressive tax over the bracket table. This is the
 *     extra tax the poker profit adds, not profit times the top bracket rate.
 *   self-employment tax (professional only) = net profit x net-earnings
 *     factor x self-employment rate.
 *
 * NOT MODELLED: any state or local tax, the standard deduction and the
 * itemizing trade-off, any filing status other than single, the Social
 * Security wage base (so self-employment tax is overstated on very large
 * profits), the deduction for half of self-employment tax, credits, and the
 * alternative minimum tax. "Other taxable income" is taken as
 * already-taxable income.
 */

const POKER_TAX_UNVERIFIED = Object.freeze([
  'w2gTournamentNetThresholdDollars',
  'selfEmploymentNetEarningsFactor',
  'selfEmploymentTaxRate',
]);

export const POKER_TAX_ILLUSTRATIVE_FIGURES = Object.freeze({
  /** True while any figure is still named in `unverified`. */
  needsSourceVerification: POKER_TAX_UNVERIFIED.length > 0,
  /** Figures NOT checked against a current official publication. */
  unverified: POKER_TAX_UNVERIFIED,
  taxYear: 2026,
  filingStatus: 'single',
  source: Object.freeze({
    verifiedOn: '2026-12-17',
    summary:
      'Verified 2026-12-17 against the IRS tax year 2026 inflation adjustments release (Rev. Proc. 2025-32) and the IRS Instructions for Forms W-2G and 5754 (Rev. January 2026); 90% loss rule per Public Law 119-21 amending Internal Revenue Code section 165(d).',
    urls: Object.freeze([
      'https://www.irs.gov/newsroom/irs-releases-tax-inflation-adjustments-for-tax-year-2026-including-amendments-from-the-one-big-beautiful-bill',
      'https://www.irs.gov/instructions/iw2g',
    ]),
  }),
  /** Progressive brackets, tax year 2026, single filers: income up to `upTo` is taxed at `rate`. */
  incomeTaxBrackets: Object.freeze([
    Object.freeze({ upTo: 12400, rate: 0.10 }),
    Object.freeze({ upTo: 50400, rate: 0.12 }),
    Object.freeze({ upTo: 105700, rate: 0.22 }),
    Object.freeze({ upTo: 201775, rate: 0.24 }),
    Object.freeze({ upTo: 256225, rate: 0.32 }),
    Object.freeze({ upTo: 640600, rate: 0.35 }),
    Object.freeze({ upTo: Infinity, rate: 0.37 }),
  ]),
  /** Tax year 2026 single-filer standard deduction. Stated in text only; NOT applied. */
  standardDeductionSingleDollars: 16100,
  /** UNVERIFIED working figure: net tournament win above which the page flags Form W-2G. */
  w2gTournamentNetThresholdDollars: 5000,
  /** General minimum Form W-2G reporting threshold the IRS instructions state for 2026 payments. */
  w2gGeneralMinimumThresholdDollars: 2000,
  /** Backup withholding rate (IRS Instructions for Forms W-2G and 5754). */
  backupWithholdingRate: 0.24,
  /** UNVERIFIED: share of net profit treated as net earnings from self-employment. */
  selfEmploymentNetEarningsFactor: 0.9235,
  /** UNVERIFIED: combined self-employment tax rate. */
  selfEmploymentTaxRate: 0.153,
  /** Share of losses (plus professional expenses) that is deductible from tax year 2026. */
  lossDeductibleShare: 0.9,
  /** The deduction can never exceed this share of winnings. */
  lossDeductionCapShareOfWinnings: 1,
});

const usd0 = (n) => `$${Number(n).toLocaleString('en-US')}`;
const FIG = POKER_TAX_ILLUSTRATIVE_FIGURES;
const LOSS_SHARE_PCT = `${Math.round(FIG.lossDeductibleShare * 100)}%`;

/** Printed with every result. The constant keeps its name so existing consumers still work. */
export const POKER_TAX_ILLUSTRATIVE_LINE =
  `Tax Year ${FIG.taxYear}, Single Filer: Brackets, The ${LOSS_SHARE_PCT} Loss Rule And Backup Withholding Were Checked Against IRS Sources On ${FIG.source.verifiedOn}. The Form W-2G Poker Threshold And Self-Employment Tax Figures Are Still To Be Confirmed Against Current IRS Publications. An Estimate, Not Tax Advice.`;

/** Printed wherever the W-2G threshold or the "triggers W-2G" result is shown. */
export const POKER_TAX_W2G_CONFIRM_LINE =
  `Confirm The ${FIG.taxYear} Form W-2G Threshold For Poker Tournaments In IRS Publication 1099 Or The Current Form W-2G Instructions: A ${usd0(FIG.w2gGeneralMinimumThresholdDollars)} Minimum Reporting Threshold Took Effect For ${FIG.taxYear} Payments, And ${usd0(FIG.w2gTournamentNetThresholdDollars)} Is Only This Calculator's Working Figure.`;

/** The loss rule in one sentence, for every surface that explains the deduction. */
export const POKER_TAX_LOSS_RULE_LINE =
  `From Tax Year ${FIG.taxYear} Only ${LOSS_SHARE_PCT} Of Gambling Losses Are Deductible, And Never More Than Winnings, So A Break-Even Year Still Leaves 10% Of The Losses As Taxable Income.`;

/*
 * SHARED WORDING FOR OTHER PAGES (2026-12-17, TX2). Every page, guide, digest
 * and corpus entry that mentions the poker Form W-2G threshold or the loss
 * rule takes its words from here, so no page can state an unsettled figure as
 * settled or keep a superseded one. Pinned by
 * __tests__/tax-figures-have-one-source.law.test.mjs.
 */

/** "$5,000" style, for prose that writes dollars with a sign. */
export const formatTaxDollars = (n) => usd0(n);

/** Short status for a table cell or metric: the poker threshold is not settled. */
export const POKER_TAX_W2G_POKER_THRESHOLD_STATUS =
  `Poker Tournament Form W-2G Threshold To Be Confirmed For ${FIG.taxYear}`;

/** Inline phrase for "withholds X% on W-2G tournament payouts ___". */
export const POKER_TAX_W2G_PAYOUT_PHRASE =
  `Above The Federal Reporting Threshold (${FIG.taxYear} Poker Figure To Be Confirmed)`;

/** Short tag for a compact label such as a corridor's withholding line. */
export const POKER_TAX_W2G_SHORT_TAG = `(${FIG.taxYear} Poker Threshold To Be Confirmed)`;

/** One sentence on the poker W-2G rule with no unsettled figure stated as settled. */
export const POKER_TAX_W2G_RULE_LINE =
  `Casinos Report A Poker Tournament Win Net Of The Buy-In On Form W-2G Once It Passes The Reporting Threshold. The ${FIG.taxYear} Poker Figure Is To Be Confirmed: A ${usd0(FIG.w2gGeneralMinimumThresholdDollars)} General Minimum Took Effect For ${FIG.taxYear} Payments, And It Is Not Settled Whether Poker Tournaments Stay At ${usd0(FIG.w2gTournamentNetThresholdDollars)}.`;

/** The loss rule as a short table cell. */
/**
 * Federal withholding on a poker tournament win, in one phrase for labels.
 * IRS Instructions for Forms W-2G and 5754 (Rev. January 2026): when the payer
 * files Form W-2G for a poker tournament winner, regular gambling withholding
 * does not apply; backup withholding at 24% applies to the full win only when
 * the winner gives no taxpayer ID. Labels that said "24% Federal W-2G On Net
 * Tournament Wins" read as regular withholding on every win, which is wrong.
 */
export const POKER_TAX_TOURNAMENT_WITHHOLDING_SHORT =
  `Federal Form W-2G, ${Math.round(FIG.backupWithholdingRate * 100)}% Backup Withholding Only If No Taxpayer ID Is Given`;

export const POKER_TAX_LOSS_RULE_SHORT =
  `${LOSS_SHARE_PCT} Of Losses Deductible, Never More Than Winnings`;

/**
 * Worked example of the loss rule, computed rather than typed:
 * deductible = min(wins, share x (losses + expenses)); taxable = wins - deductible.
 */
export function pokerTaxLossExample(wins, losses, expenses = 0, figures = POKER_TAX_ILLUSTRATIVE_FIGURES) {
  const cap = wins * figures.lossDeductionCapShareOfWinnings;
  const share = Math.round((losses + expenses) * figures.lossDeductibleShare * 100) / 100;
  const deductible = Math.min(cap, share);
  const taxable = Math.max(0, Math.round((wins - deductible) * 100) / 100);
  const cashNet = wins - losses - expenses;
  return { wins, losses, expenses, deductible, taxable, cashNet, sharePct: Math.round(figures.lossDeductibleShare * 100) };
}

export const POKER_TAX_MODEL_LINE =
  `Method: Extra Federal Income Tax The Poker Profit Adds On Top Of Your Other Income, Bracket By Bracket, Using Tax Year ${FIG.taxYear} Single Filer Brackets. Deductible Losses Are ${LOSS_SHARE_PCT} Of Losses, Never More Than Winnings. Leaves Out State Tax, The ${usd0(FIG.standardDeductionSingleDollars)} Single Filer Standard Deduction, Other Filing Statuses, Credits And The Social Security Wage Base.`;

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

  // Deduction = min(winnings cap, deductible share of losses plus expenses).
  // Rounded to the cent so a 90% share cannot leave a floating-point tail.
  const cents = (n) => Math.round(n * 100) / 100;
  const lossesAndExpenses = losses + expenses;
  const cap = wins * figures.lossDeductionCapShareOfWinnings;
  const deductibleLossCap = Math.min(cap, cents(lossesAndExpenses * figures.lossDeductibleShare));
  const netGamblingProfit = Math.max(0, cents(wins - deductibleLossCap));
  const unallowedExcessLoss = Math.max(0, cents(lossesAndExpenses - deductibleLossCap));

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
    lossDeductibleSharePct: Math.round(figures.lossDeductibleShare * 100),
    taxYear: figures.taxYear,
    filingStatus: figures.filingStatus,
    needsSourceVerification: figures.needsSourceVerification,
    unverified: figures.unverified,
    w2gThresholdUnverified: figures.unverified.includes('w2gTournamentNetThresholdDollars'),
  };
}

/** "Tax Year 2026, Single Filer". Falls back to "Tax Year Not Stated" for an undated table. */
export function taxYearLabel(figures = POKER_TAX_ILLUSTRATIVE_FIGURES) {
  if (!figures.taxYear) return 'Tax Year Not Stated';
  return figures.filingStatus === 'single' ? `Tax Year ${figures.taxYear}, Single Filer` : `Tax Year ${figures.taxYear}`;
}
