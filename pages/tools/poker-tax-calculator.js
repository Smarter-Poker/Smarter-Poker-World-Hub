/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  US POKER TAX & FORM W-2G CALCULATOR (/tools/poker-tax-calculator)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Interactive US Federal Poker Tax Estimator (no state calculation) covering
 * the Form W-2G net tournament threshold, backup withholding, Recreational
 * (Schedule A Itemized) vs Professional Gambler (Schedule C) deductions, and
 * IRS Revenue Procedure 77-29 session log compliance.
 *
 * All arithmetic and every statutory figure live in
 * src/lib/poker/tools/poker-tax-calculator.mjs (tax year 2026, single filer,
 * verified 2026-12-17; the figures named in its `unverified` list are not).
 * Never type a threshold or rate into this page.
 *
 * House style: Title Case, zero em dashes, #SmarterCasinoRealism theme.
 */

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import SEOHead from '../../src/components/seo/SEOHead';
import AiPromptLauncher from '../../src/components/seo/AiPromptLauncher';
import CitationBacklinkBox from '../../src/components/seo/CitationBacklinkBox';
import FaqSection from '../../src/components/seo/FaqSection';
import SmarterConversionCta from '../../src/components/seo/SmarterConversionCta';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import SmarterCalculatorSaveBar from '../../src/components/seo/SmarterCalculatorSaveBar';
import CalculatorShareAndPresets from '../../src/components/tools/CalculatorShareAndPresets';
import { hubProductSchema } from '../../src/lib/seo/hubPageSchema';
import { useSolvedSpotUrlSync } from '../../src/lib/seo/solvedSpotEngine';
import { renderPokerTaxCalculatorMarkdown } from '../../src/lib/seo/markdownIngestion.mjs';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import {
  POKER_TAX_DEFAULTS,
  POKER_TAX_ILLUSTRATIVE_FIGURES,
  POKER_TAX_ILLUSTRATIVE_LINE,
  POKER_TAX_LOSS_RULE_LINE,
  POKER_TAX_MODEL_LINE,
  POKER_TAX_W2G_CONFIRM_LINE,
  estimatePokerTax,
  finiteOr,
  normalizeTaxStatus,
  taxYearLabel,
} from '../../src/lib/poker/tools/poker-tax-calculator.mjs';

const W2G_THRESHOLD_TEXT = `$${POKER_TAX_ILLUSTRATIVE_FIGURES.w2gTournamentNetThresholdDollars.toLocaleString('en-US')}`;
const BACKUP_WITHHOLDING_TEXT = `${Math.round(POKER_TAX_ILLUSTRATIVE_FIGURES.backupWithholdingRate * 100)}%`;
const SE_RATE_TEXT = `${+(POKER_TAX_ILLUSTRATIVE_FIGURES.selfEmploymentTaxRate * 100).toFixed(1)}%`;
const LOSS_SHARE_TEXT = `${Math.round(POKER_TAX_ILLUSTRATIVE_FIGURES.lossDeductibleShare * 100)}%`;
const LOSS_CAP_TEXT = `${Math.round(POKER_TAX_ILLUSTRATIVE_FIGURES.lossDeductionCapShareOfWinnings * 100)}%`;
const STANDARD_DEDUCTION_TEXT = `$${POKER_TAX_ILLUSTRATIVE_FIGURES.standardDeductionSingleDollars.toLocaleString('en-US')}`;
const TAX_YEAR_TEXT = taxYearLabel();
const nonNegative = (value, fallback) => Math.max(0, finiteOr(value, fallback));

const SESSION_LOG_CHECKLIST = [
  {
    field: 'Date & Exact Session Timestamps',
    requirement: 'Start And Stop Date/Time For Every Individual Cash Or Tournament Session',
    irsReference: 'IRS Rev. Proc. 77-29 & IRC Sec. 165(d)',
  },
  {
    field: 'Gaming Establishment Name & Location',
    requirement: 'Full Casino Name, Card Room Address, Or Licensed Online Platform Jurisdiction',
    irsReference: 'Contemporaneous Diary Standard',
  },
  {
    field: 'Game Variant, Stakes & Table Number',
    requirement: 'Game Type (E.G., $2/$5 NLHE Cash Or $1,100 MTT) And Specific Table Or Event Number',
    irsReference: 'Audit Corroboration Requirement',
  },
  {
    field: 'Gross Session Buy-In Vs. Cash-Out Net',
    requirement: 'Exact Net Winning Or Net Losing Dollar Amount Per Session (Never Netted Across Days)',
    irsReference: 'Shollenberger V. Commissioner',
  },
  {
    field: 'Corroborating Receipts & W-2G Forms',
    requirement: 'Tournament Buy-In Receipts, Cage Wire Slips, Player Card Win/Loss Statements, And Form W-2G Copies',
    irsReference: 'IRS Publication 529',
  },
];

const POKER_TAX_FAQS = [
  {
    question: 'When Does A Casino Issue IRS Form W-2G For A Poker Tournament?',
    answer:
      `This Calculator Uses A Net Tournament Winnings Threshold (Gross Payout Minus The Tournament Buy-In And Entry Fee) Of ${W2G_THRESHOLD_TEXT} For Form W-2G As A Working Figure That Has Not Been Confirmed. ${POKER_TAX_W2G_CONFIRM_LINE} Cash Games Generally Do Not Trigger Automatic W-2G Forms, Though All Winnings Remain Taxable. ${POKER_TAX_ILLUSTRATIVE_LINE}`,
  },
  {
    question: 'What Is The Difference Between Filing Taxes As A Recreational Vs Professional Poker Player?',
    answer:
      `Recreational Players Report Gross Winning Sessions On Schedule 1 (Form 1040) And Can Only Deduct Gross Losing Sessions If They Itemize Deductions On Schedule A (Forfeiting The Standard Deduction, ${STANDARD_DEDUCTION_TEXT} For A Single Filer In Tax Year ${POKER_TAX_ILLUSTRATIVE_FIGURES.taxYear}, Which This Calculator Does Not Model). ${POKER_TAX_LOSS_RULE_LINE} Professional Gamblers Filing On Schedule C May Net Winning And Losing Sessions Directly And Deduct Ordinary Business Expenses (Travel, Coaching, Solvers), But Pay Self-Employment Tax On Net Profit (This Calculator Uses ${SE_RATE_TEXT}, A Figure Still To Be Confirmed). ${POKER_TAX_ILLUSTRATIVE_LINE}`,
  },
  {
    question: 'Can Gambling Losses Exceed Gambling Winnings On A US Tax Return?',
    answer:
      `No. For Tax Years Beginning After December 31, 2025, Internal Revenue Code Section 165(d) As Amended By Public Law 119-21 Allows A Deduction Of ${LOSS_SHARE_TEXT} Of Gambling Losses (Plus Business Expenses For Schedule C Professional Gamblers), And That Deduction Still Cannot Exceed ${LOSS_CAP_TEXT} Of Gross Gambling Winnings For The Year. A Player Who Wins $10,000 And Loses $10,000 Deducts $9,000 And Has $1,000 Of Taxable Gambling Income. ${POKER_TAX_ILLUSTRATIVE_LINE}`,
  },
];

export default function PokerTaxCalculatorPage({
  initialWinSessions = 48000,
  initialLossSessions = 22000,
  initialFilingStatus = 'recreational',
  initialBusinessExpenses = 3500,
  initialOtherIncome = 85000,
  initialSingleTournamentNet = 6500,
}) {
  const router = useRouter();
  const [winSessions, setWinSessions] = useState(initialWinSessions);
  const [lossSessions, setLossSessions] = useState(initialLossSessions);
  const [filingStatus, setFilingStatus] = useState(initialFilingStatus);
  const [businessExpenses, setBusinessExpenses] = useState(initialBusinessExpenses);
  const [otherIncome, setOtherIncome] = useState(initialOtherIncome);
  const [singleTournamentNet, setSingleTournamentNet] = useState(initialSingleTournamentNet);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    if (!router.isReady) return;
    const q = router.query;
    if (q.wins !== undefined) setWinSessions(nonNegative(q.wins, POKER_TAX_DEFAULTS.wins));
    if (q.losses !== undefined) setLossSessions(nonNegative(q.losses, POKER_TAX_DEFAULTS.losses));
    if (q.status !== undefined) setFilingStatus(normalizeTaxStatus(q.status));
    if (q.expenses !== undefined) setBusinessExpenses(nonNegative(q.expenses, POKER_TAX_DEFAULTS.expenses));
    if (q.income !== undefined) setOtherIncome(nonNegative(q.income, POKER_TAX_DEFAULTS.otherIncome));
    if (q.tourney !== undefined) setSingleTournamentNet(nonNegative(q.tourney, POKER_TAX_DEFAULTS.tourneyNet));
  }, [router.isReady, router.query]);

  useSolvedSpotUrlSync(
    {
      wins: winSessions,
      losses: lossSessions,
      status: filingStatus,
      expenses: businessExpenses,
      income: otherIncome,
      tourney: singleTournamentNet,
    },
    {}
  );

  const taxMetrics = useMemo(() => {
    // An empty box is zero dollars here, not the default scenario.
    const r = estimatePokerTax({
      wins: nonNegative(winSessions, 0),
      losses: nonNegative(lossSessions, 0),
      status: filingStatus,
      expenses: nonNegative(businessExpenses, 0),
      otherIncome: nonNegative(otherIncome, 0),
      tourneyNet: nonNegative(singleTournamentNet, 0),
    });
    return {
      ...r,
      safeWins: r.wins,
      safeLosses: r.losses,
      safeExpenses: r.expenses,
      safeOtherIncome: r.otherIncome,
      safeTourneyNet: r.tourneyNet,
    };
  }, [winSessions, lossSessions, filingStatus, businessExpenses, otherIncome, singleTournamentNet]);

  const taxSummaryText = `Net Taxable Poker Profit: $${taxMetrics.netGamblingProfit.toLocaleString('en-US')} | Estimated Federal Tax Added By Poker: $${taxMetrics.totalEstimatedFederalTax.toLocaleString('en-US')} (Top Bracket Reached ${taxMetrics.topBracketRatePct}%, ${TAX_YEAR_TEXT}, ${LOSS_SHARE_TEXT} Of Losses Deductible) | Above The ${W2G_THRESHOLD_TEXT} W-2G Working Figure (Confirm The ${POKER_TAX_ILLUSTRATIVE_FIGURES.taxYear} Poker Threshold With The IRS): ${taxMetrics.triggersW2G ? 'Yes' : 'No'}`;

  const handleCopyScenarioLink = () => {
    if (typeof window === 'undefined' || !navigator?.clipboard) return;
    const shareUrl = `${window.location.origin}/tools/poker-tax-calculator?wins=${taxMetrics.safeWins}&losses=${taxMetrics.safeLosses}&status=${taxMetrics.isPro ? 'pro' : 'recreational'}&expenses=${taxMetrics.safeExpenses}&income=${taxMetrics.safeOtherIncome}&tourney=${taxMetrics.safeTourneyNet}`;
    navigator.clipboard.writeText(shareUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const canonicalPath = '/tools/poker-tax-calculator';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageDesc =
    'Estimate US Federal Poker Taxes, IRS Form W-2G Reporting Thresholds, And Recreational Vs Professional Net Session Tax Deductions. Tax Year 2026 Single Filer Brackets, 90% Loss Rule, No State Tax.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: 'Smarter.Poker US Poker Tax & Form W-2G Calculator',
      description: pageDesc,
      applicationCategory: 'FinanceApplication',
      applicationSubCategory: 'US Poker Tax & IRS Form W-2G Estimator',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools'],
        ['US Poker Tax Calculator', canonicalPath],
      ],
      faqs: POKER_TAX_FAQS,
      howTo: {
        name: 'How To Estimate US Federal Poker Taxes And Form W-2G Triggers',
        description: pageDesc,
        steps: [
          {
            name: 'Enter Gross Winning Sessions And Gross Losing Sessions Separately',
            text: 'Input Your Total Gross Winning Sessions And Total Gross Losing Sessions In Accordance With IRS Session Accounting Rules.',
          },
          {
            name: 'Select Recreational (Schedule A) Or Professional Gambler (Schedule C)',
            text: 'Toggle Your Filing Status And Input Qualifying Business Expenses And Other Taxable Income.',
          },
          {
            name: 'Check Single Tournament Net Score For Form W-2G Reporting',
            text: `Check Whether Any Tournament Score Exceeds The ${W2G_THRESHOLD_TEXT} Net Working Figure This Calculator Uses, Confirm The Current Threshold In The IRS Form W-2G Instructions, And Review The Estimated Federal Tax Your Poker Profit Adds.`,
          },
        ],
      },
    });
  }, [pageDesc]);

  const isEmbed = router.query?.embed === 'true';

  return (
    <div style={{ minHeight: isEmbed ? 'auto' : '100vh', background: '#020608', color: '#e2e8f0', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <SEOHead
        title="US Poker Tax & Form W-2G Calculator"
        description={pageDesc}
        canonical="/tools/poker-tax-calculator"
        jsonLd={schema}
      />

      <main style={{ maxWidth: 1060, margin: '0 auto', padding: isEmbed ? '16px 14px 24px' : '40px 20px 80px' }}>
        {!isEmbed && (
          <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 18 }}>
            <Link href="/" style={{ color: '#25c8ff', textDecoration: 'none' }}>Smarter.Poker</Link>
            {' / '}
            <Link href="/tools" style={{ color: '#25c8ff', textDecoration: 'none' }}>Poker Tools</Link>
            {' / '}
            <span>US Poker Tax &amp; Form W-2G Calculator</span>
          </nav>
        )}

        <h1 style={{ fontSize: isEmbed ? 22 : 32, fontWeight: 800, color: '#f8fafc', margin: '0 0 14px 0', lineHeight: 1.2 }}>
          US Poker Tax &amp; Form W-2G Calculator
        </h1>

        {!isEmbed && (
          <>
            <p style={{ fontSize: 16, lineHeight: 1.65, color: '#cbd5e1', margin: '0 0 18px 0' }}>
              <strong>Direct Answer:</strong> Under US Internal Revenue Code Section 165(d), Poker Players Must Report <strong>Gross Winning Sessions In Full, Separately From Gross Losing Sessions</strong>. From <strong>Tax Year 2026 Only {LOSS_SHARE_TEXT} Of Gambling Losses Are Deductible</strong>, And The Deduction Cannot Exceed Gross Gambling Winnings, So A Break-Even Year Still Leaves 10% Of The Losses Taxable. This Calculator Flags <strong>IRS Form W-2G</strong> When A Single Poker Tournament Payout Exceeds <strong>{W2G_THRESHOLD_TEXT} Net Of Buy-In</strong>, A Working Figure. {POKER_TAX_W2G_CONFIRM_LINE} {POKER_TAX_ILLUSTRATIVE_LINE}
            </p>
            <CalculatorShareAndPresets
              toolTitle="US Poker Tax And Form W-2G Calculator"
              toolPath={canonicalPath}
              summaryText={taxSummaryText}
              presets={[
                { id: 'rec_side_hustle', label: 'Recreational Side Grinder ($48K Wins / $22K Losses)', wins: 48000, losses: 22000, status: 'recreational', expenses: 0, income: 85000, tourney: 6500 },
                { id: 'pro_schedule_c', label: 'Schedule C Full-Time Pro ($120K Wins / $55K Losses)', wins: 120000, losses: 55000, status: 'pro', expenses: 12000, income: 0, tourney: 18500 },
                { id: 'wsop_bink', label: 'Major Festival Score ($85K Wins / $15K Losses)', wins: 85000, losses: 15000, status: 'recreational', expenses: 0, income: 110000, tourney: 52000 },
              ]}
              onSelectPreset={(p) => {
                setWinSessions(p.wins);
                setLossSessions(p.losses);
                setFilingStatus(p.status);
                setBusinessExpenses(p.expenses);
                setOtherIncome(p.income);
                setSingleTournamentNet(p.tourney);
              }}
            />
          </>
        )}

        {/* Educational Tax Disclaimer */}
        <div
          style={{
            background: '#101a20',
            border: '1px solid #38bdf8',
            borderRadius: '2px',
            padding: '12px 16px',
            fontSize: 13,
            color: '#f8fafc',
            marginBottom: 28,
          }}
        >
          <strong>Educational Tax Disclaimer:</strong> {POKER_TAX_ILLUSTRATIVE_LINE} The Brackets Are For {TAX_YEAR_TEXT} Only, And The {STANDARD_DEDUCTION_TEXT} Single Filer Standard Deduction Is Not Applied. {POKER_TAX_W2G_CONFIRM_LINE} This Calculator Provides Mathematical Estimates For Educational Planning Only. It Does Not Constitute Legal Or Certified Public Accountant (CPA) Tax Advice. Always Consult A Qualified Gaming Tax Professional Before Filing.
        </div>

        {/* Interactive Tax Estimator */}
        <section
          aria-label="Interactive US Poker Tax Calculator"
          style={{
            background: '#101a20',
            border: '1px solid #1e293b',
            borderRadius: '2px',
            padding: 24,
            marginBottom: 36,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 18 }}>
            <h2 style={{ fontSize: 20, fontWeight: 700, color: '#25c8ff', margin: 0 }}>
              Interactive Session Netting &amp; Form W-2G Estimator
            </h2>
            <button
              type="button"
              onClick={handleCopyScenarioLink}
              style={{
                padding: '8px 14px',
                background: copiedLink ? '#059669' : '#25c8ff',
                color: '#020608',
                border: 0,
                borderRadius: '2px',
                fontSize: 12,
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              {copiedLink ? 'Copied Scenario Link!' : 'Copy Shareable Scenario Link'}
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16, marginBottom: 22 }}>
            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Gross Winning Sessions ($)
                <input
                  type="number"
                  min="0"
                  step="1000"
                  value={winSessions}
                  onChange={(e) => setWinSessions(e.target.value)}
                  style={{
                    width: '100%',
                    marginTop: 6,
                    padding: '10px 12px',
                    borderRadius: '2px',
                    border: '1px solid #334155',
                    background: '#020608',
                    color: '#34d399',
                    fontSize: 15,
                    fontWeight: 700,
                  }}
                />
              </label>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Gross Losing Sessions ($)
                <input
                  type="number"
                  min="0"
                  step="1000"
                  value={lossSessions}
                  onChange={(e) => setLossSessions(e.target.value)}
                  style={{
                    width: '100%',
                    marginTop: 6,
                    padding: '10px 12px',
                    borderRadius: '2px',
                    border: '1px solid #334155',
                    background: '#020608',
                    color: '#f87171',
                    fontSize: 15,
                    fontWeight: 700,
                  }}
                />
              </label>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Tax Filing Classification
                <select
                  value={filingStatus}
                  onChange={(e) => setFilingStatus(e.target.value)}
                  style={{
                    width: '100%',
                    marginTop: 6,
                    padding: '10px 12px',
                    borderRadius: '2px',
                    border: '1px solid #334155',
                    background: '#020608',
                    color: '#f8fafc',
                    fontSize: 15,
                    fontWeight: 700,
                  }}
                >
                  <option value="recreational">Recreational (Schedule A Itemized)</option>
                  <option value="pro">Professional Gambler (Schedule C)</option>
                </select>
              </label>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Pro Business Expenses ($ Travel/Coaching)
                <input
                  type="number"
                  min="0"
                  step="500"
                  value={businessExpenses}
                  onChange={(e) => setBusinessExpenses(e.target.value)}
                  disabled={!taxMetrics.isPro}
                  style={{
                    width: '100%',
                    marginTop: 6,
                    padding: '10px 12px',
                    borderRadius: '2px',
                    border: '1px solid #334155',
                    background: '#020608',
                    color: taxMetrics.isPro ? '#25c8ff' : '#64748b',
                    fontSize: 15,
                    fontWeight: 700,
                  }}
                />
              </label>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Other Taxable Income ($)
                <input
                  type="number"
                  min="0"
                  step="5000"
                  value={otherIncome}
                  onChange={(e) => setOtherIncome(e.target.value)}
                  style={{
                    width: '100%',
                    marginTop: 6,
                    padding: '10px 12px',
                    borderRadius: '2px',
                    border: '1px solid #334155',
                    background: '#020608',
                    color: '#f8fafc',
                    fontSize: 15,
                    fontWeight: 700,
                  }}
                />
              </label>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Single Tournament Net Score ($)
                <input
                  type="number"
                  min="0"
                  step="500"
                  value={singleTournamentNet}
                  onChange={(e) => setSingleTournamentNet(e.target.value)}
                  style={{
                    width: '100%',
                    marginTop: 6,
                    padding: '10px 12px',
                    borderRadius: '2px',
                    border: '1px solid #334155',
                    background: '#020608',
                    color: '#38bdf8',
                    fontSize: 15,
                    fontWeight: 700,
                  }}
                />
              </label>
            </div>
          </div>

          {/* KPI Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14, marginBottom: 18 }}>
            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #25c8ff' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Net Taxable Gambling Profit
              </div>
              <div style={{ fontSize: 26, fontWeight: 800, color: '#25c8ff', marginTop: 4 }}>
                ${taxMetrics.netGamblingProfit.toLocaleString('en-US')}
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                Deductible Losses ({LOSS_SHARE_TEXT} Of Losses, Never More Than Winnings): ${taxMetrics.deductibleLossCap.toLocaleString('en-US')}
              </div>
            </div>

            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #38bdf8' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Estimated Federal Tax Added By Poker
              </div>
              <div style={{ fontSize: 26, fontWeight: 800, color: '#38bdf8', marginTop: 4 }}>
                ${taxMetrics.totalEstimatedFederalTax.toLocaleString('en-US')}
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                Income Tax ${taxMetrics.federalIncomeTaxOnPoker.toLocaleString('en-US')} ({taxMetrics.effectiveRateOnPokerPct.toFixed(1)}% Of Poker Profit, Top Bracket Reached {taxMetrics.topBracketRatePct}%).{' '}
                {taxMetrics.isPro
                  ? `Plus $${taxMetrics.seTaxEstimate.toLocaleString('en-US')} Schedule C SE Tax (No Wage Base Cap Applied)`
                  : 'Requires Itemizing Losses On Schedule A'}
              </div>
            </div>

            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #1e293b' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                IRS Form W-2G Trigger Status
              </div>
              <div
                style={{
                  fontSize: 22,
                  fontWeight: 800,
                  color: taxMetrics.triggersW2G ? '#f87171' : '#34d399',
                  marginTop: 4,
                }}
              >
                {taxMetrics.triggersW2G ? `Above The ${W2G_THRESHOLD_TEXT} Working W-2G Figure` : `At Or Below The ${W2G_THRESHOLD_TEXT} Working W-2G Figure`}
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                {BACKUP_WITHHOLDING_TEXT} Backup Withholding Risk: ${taxMetrics.backupWithholdingIfNoTin.toLocaleString('en-US')}
              </div>
              <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 6, lineHeight: 1.5 }}>
                {POKER_TAX_W2G_CONFIRM_LINE}
              </div>
            </div>

            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #1e293b' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Disallowed Losses (Sec. 165(d))
              </div>
              <div style={{ fontSize: 26, fontWeight: 800, color: '#f8fafc', marginTop: 4 }}>
                ${taxMetrics.unallowedExcessLoss.toLocaleString('en-US')}
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                The 10% Of Losses That Is Not Deductible, Plus Any Losses Above Winnings
              </div>
            </div>
          </div>

          <p style={{ fontSize: 12, lineHeight: 1.6, color: '#94a3b8', margin: '14px 0 0 0' }}>
            {POKER_TAX_MODEL_LINE} {POKER_TAX_LOSS_RULE_LINE} {POKER_TAX_ILLUSTRATIVE_LINE}
          </p>
        </section>

        {!isEmbed && (
          <div style={{ marginBottom: 32 }}>
            <SmarterCalculatorSaveBar
              toolSlug="poker-tax-calculator"
              toolName="US Poker Tax & Form W-2G Calculator"
              eyebrow="Free Tax Log Cloud Sync"
              title="Save This Poker Tax & W-2G Estimate Free"
              description="Keep Net Gambling Profit Estimates, Federal Bracket Projections & Session Logs Synced Free."
              ctaLabel="Save Tax Estimate Free"
              summaryText={taxSummaryText}
              redirectPath={canonicalPath}
            />
            <SmarterAccountUnlockGate
              variant="calculator-pro"
              context="tools-poker-tax-calculator"
              redirectPath={canonicalPath}
            />
          </div>
        )}

        {/* Record-Keeping Session Log Checklist */}
        <section style={{ marginBottom: 36 }}>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: '#f8fafc', margin: '0 0 12px 0' }}>
            IRS Revenue Procedure 77-29 Poker Session Log Checklist
          </h2>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, background: '#101a20', borderRadius: '2px', border: '1px solid #1e293b' }}>
              <caption style={{ textAlign: 'left', fontWeight: 600, padding: '8px 0', color: '#94a3b8' }}>
                Mandatory Contemporaneous Session Diary Elements Required To Substantiate Poker Wins And Losses During An Audit
              </caption>
              <thead>
                <tr style={{ borderBottom: '1px solid #1e293b', color: '#25c8ff', textAlign: 'left' }}>
                  <th scope="col" style={{ padding: '10px 14px' }}>Required Session Log Field</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Documentation Standard</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>IRS Authority</th>
                </tr>
              </thead>
              <tbody>
                {SESSION_LOG_CHECKLIST.map((item) => (
                  <tr key={item.field} style={{ borderBottom: '1px solid #1e293b' }}>
                    <td style={{ padding: '10px 14px', fontWeight: 700, color: '#f8fafc' }}>{item.field}</td>
                    <td style={{ padding: '10px 14px', color: '#cbd5e1' }}>{item.requirement}</td>
                    <td style={{ padding: '10px 14px', color: '#38bdf8', fontWeight: 600 }}>{item.irsReference}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Cross-Links */}
        <section style={{ marginBottom: 32, padding: 20, background: '#101a20', borderRadius: '2px', border: '1px solid #1e293b' }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: '#f8fafc', margin: '0 0 12px 0' }}>
            Related Smarter.Poker Financial, Staking &amp; Bankroll Tools
          </h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link href="/tools/staking-calculator" style={{ padding: '8px 14px', background: '#25c8ff', color: '#020608', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 700 }}>
              Poker Staking &amp; Markup Split Calculator
            </Link>
            <Link href="/tools/chop-calculator" style={{ padding: '8px 14px', background: '#020608', color: '#38bdf8', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 700 }}>
              Final Table Deal &amp; ICM Chop Calculator
            </Link>
            <Link href="/tools/bankroll-calculator" style={{ padding: '8px 14px', background: '#020608', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              Bankroll &amp; Risk Of Ruin Calculator
            </Link>
            <Link href="/tools/poker-winrate-calculator" style={{ padding: '8px 14px', background: '#020608', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              Live &amp; Online Winrate Calculator
            </Link>
            <Link href="/tools" style={{ padding: '8px 14px', background: '#020608', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              Explore All 52 Free Poker Calculators
            </Link>
          </div>
        </section>

        {!isEmbed && (
          <>
            <SmarterConversionCta
              compact
              eyebrow="Free Smarter.Poker Account"
              title="Track Deductible Sessions & Export Tax Logs Free"
              description="Log Every Live And Online Session In Bankroll Manager To Maintain Audit-Ready W-2G Records Year-Round."
              primaryLabel="Create Free Account"
              primaryHref="/auth/signup?redirect=/tools/poker-tax-calculator&src=poker-tax"
              secondaryLabel="Sign In"
              secondaryHref="/auth/login?redirect=/tools/poker-tax-calculator"
            />

            <FaqSection faqs={POKER_TAX_FAQS} />

            <CitationBacklinkBox
              title="US Poker Tax & Form W-2G Calculator"
              canonicalUrl={canonicalUrl}
              badgeType="award-cpa"
              badgeLabel="IRS Form W-2G & Sec. 165(d) Engine"
              badgeValue="US Poker Tax & Session Ledger"
              summary="Interactive US Federal Poker Tax Estimator Covering The IRS Form W-2G Tournament Threshold, Schedule A Vs Schedule C Filing, And Session Log Compliance. Tax Year 2026 Single Filer Brackets And The 90% Loss Rule."
              slug="poker-tax-calculator"
            />

            <AiPromptLauncher
              title="US Poker Tax & Form W-2G Calculator"
              canonicalUrl={canonicalUrl}
              markdownUrl={`${canonicalUrl}.md`}
            />
          </>
        )}
      </main>
    </div>
  );
}

export async function getServerSideProps({ req, res, query }) {
  const accept = String(req?.headers?.accept || '');
  if (
    query?.format === 'md' ||
    query?.format === 'markdown' ||
    accept.includes('text/markdown') ||
    req?.url?.includes('format=md')
  ) {
    // Map the page's URL keys to the names the renderer destructures.
    const md = renderPokerTaxCalculatorMarkdown({
      wins: query?.wins,
      losses: query?.losses,
      status: query?.status,
      expenses: query?.expenses,
      otherIncome: query?.income,
      tourneyNet: query?.tourney,
    });
    if (md) {
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('Vary', 'Accept');
      res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
      res.write(md);
      res.end();
      return { props: {} };
    }
  }
  setPublicSeoHtmlCache(res);
  return { props: {} };
}
