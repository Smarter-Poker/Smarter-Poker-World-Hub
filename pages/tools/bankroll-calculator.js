/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  POKER BANKROLL MANAGEMENT & RISK OF RUIN CALCULATOR
 * ═══════════════════════════════════════════════════════════════════════════════
 * Interactive public calculator & reference hub at /tools/bankroll-calculator
 * (and raw Markdown at /tools/bankroll-calculator.md).
 *
 * House style: Title Case, zero em dashes.
 */

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import SEOHead from '../../src/components/seo/SEOHead';
import AiPromptLauncher from '../../src/components/seo/AiPromptLauncher';
import CitationBacklinkBox from '../../src/components/seo/CitationBacklinkBox';
import FaqSection from '../../src/components/seo/FaqSection';
import SmarterConversionCta from '../../src/components/seo/SmarterConversionCta';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import SmarterCalculatorSaveBar from '../../src/components/seo/SmarterCalculatorSaveBar';
import SmarterShareableResultCard from '../../src/components/seo/SmarterShareableResultCard';
import SmarterExitIntentOffer from '../../src/components/seo/SmarterExitIntentOffer';
import AiQuickAnswerBox from '../../src/components/seo/AiQuickAnswerBox';
import NextStepSessionChain from '../../src/components/seo/NextStepSessionChain';
import CalculatorShareAndPresets from '../../src/components/tools/CalculatorShareAndPresets';
import ToolPageShell from '../../src/components/tools/ToolPageShell';
import { hubProductSchema } from '../../src/lib/seo/hubPageSchema';
import { useSolvedSpotUrlSync } from '../../src/lib/seo/solvedSpotEngine';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import {
  BANKROLL_LIMITS,
  BANKROLL_MODEL_NOTE,
  bankrollBenchmarkRows,
  solveBankroll,
} from '../../src/lib/poker/tools/bankroll-calculator.mjs';

// Reference rows are computed by the bankroll module from the winrate and
// standard deviation each row states. Nothing in this table is typed in.
const VARIANCE_BENCHMARKS = bankrollBenchmarkRows();
const benchmarkById = (id) => VARIANCE_BENCHMARKS.find((row) => row.id === id);
const NLH_6MAX_ROW = benchmarkById('nlh-6max-online');
const PLO4_ROW = benchmarkById('plo4-6max');
const PLO5_ROW = benchmarkById('plo5-deep');

const BANKROLL_CALCULATOR_FAQS = [
  {
    question: 'How Do You Calculate Risk Of Ruin In Poker?',
    answer:
      'Risk Of Ruin (RoR) Is Computed Using The Brownian Motion Formula RoR = exp(-2 * Winrate * Bankroll / Variance), Where Winrate And Standard Deviation Are Measured In Big Blinds Per 100 Hands (BB/100) And Bankroll Is Measured In Total Big Blinds.',
  },
  {
    question: 'How Many Buy-Ins Do You Need For Cash Games Vs. PLO?',
    answer:
      `It Depends On Winrate And Standard Deviation. By The Risk Of Ruin Formula, A 6-Max No-Limit Hold'em Player Winning ${NLH_6MAX_ROW.winrate.toFixed(1)} BB/100 With An ${NLH_6MAX_ROW.stdDev} BB/100 Standard Deviation Needs ${NLH_6MAX_ROW.buyInsForOnePct} Buy-Ins For A 1% Risk Of Ruin And ${NLH_6MAX_ROW.buyInsForFivePct} For 5%. A PLO4 Player At ${PLO4_ROW.winrate.toFixed(1)} BB/100 And ${PLO4_ROW.stdDev} Standard Deviation Needs ${PLO4_ROW.buyInsForOnePct}, And A PLO5 Player At ${PLO5_ROW.winrate.toFixed(1)} BB/100 And ${PLO5_ROW.stdDev} Needs ${PLO5_ROW.buyInsForOnePct}, Because Required Bankroll Grows With The Square Of Standard Deviation.`,
  },
  {
    question: 'Why Do Multi-Table Tournaments Require Larger Bankrolls Than Cash Games?',
    answer:
      'Top-Heavy Tournament Payout Structures Concentrate Most Of The Prize Pool In The Top Few Finishes, So Results Swing Far More Per Buy-In Than Cash Games. A Common Rule Of Thumb Is 100 To 150 Buy-Ins For Large-Field Tournaments. That Is A Rule Of Thumb, Not An Output Of This Calculator, Which Models Cash Game Winrates Only.',
  },
];

export default function BankrollCalculatorPage({
  initialWinrate = 5,
  initialStdDev = 85,
  initialBuyIns = 30,
  initialBuyInDollars = 300,
}) {
  const [winrate, setWinrate] = useState(initialWinrate);
  const [stdDev, setStdDev] = useState(initialStdDev);
  const [buyIns, setBuyIns] = useState(initialBuyIns);
  const [buyInDollars, setBuyInDollars] = useState(initialBuyInDollars);

  useSolvedSpotUrlSync(
    { wr: winrate, sd: stdDev, bi: buyIns, dollars: buyInDollars },
    {
      wr: (v) => setWinrate(solveBankroll({ wr: v }).winrate),
      sd: (v) => setStdDev(solveBankroll({ sd: v }).stdDev),
      bi: (v) => setBuyIns(solveBankroll({ bi: v }).buyIns),
      dollars: (v) => setBuyInDollars(solveBankroll({ dollars: v }).buyInDollars),
    }
  );

  const stats = useMemo(() => {
    // All math lives in src/lib/poker/tools/bankroll-calculator.mjs.
    const solved = solveBankroll({ wr: winrate, sd: stdDev, bi: buyIns, dollars: buyInDollars });
    const dollarsText = (n) => (n === null ? 'N/A' : n.toLocaleString('en-US'));
    const buyInsText = (n) => (n === null ? 'No Finite Bankroll (Winrate Is Not Positive)' : `${n} Buy-Ins`);

    return {
      wr: solved.winrate.toFixed(1),
      sd: solved.stdDev.toFixed(0),
      bi: solved.buyIns,
      dollars: solved.buyInDollars,
      totalBankrollDollars: solved.bankrollDollars.toLocaleString('en-US'),
      rorPct: solved.riskOfRuinDisplay,
      buyInsForOnePctRor: solved.buyInsForOnePct === null ? 'N/A' : solved.buyInsForOnePct,
      buyInsForFivePctRor: solved.buyInsForFivePct === null ? 'N/A' : solved.buyInsForFivePct,
      onePctText: buyInsText(solved.buyInsForOnePct),
      fivePctText: buyInsText(solved.buyInsForFivePct),
      onePctDollars: dollarsText(solved.onePctDollars),
      fivePctDollars: dollarsText(solved.fivePctDollars),
    };
  }, [winrate, stdDev, buyIns, buyInDollars]);

  const canonicalPath = '/tools/bankroll-calculator';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageTitle = 'Poker Bankroll & Risk Of Ruin Calculator';
  const pageDesc =
    'Calculate exact poker bankroll requirements, Risk of Ruin (RoR) probabilities, and buy-in buffers for NLH, PLO, and MTTs from winrate and variance.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: 'Smarter.Poker Bankroll & Risk Of Ruin Calculator',
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'Poker Bankroll Calculator',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools/poker-odds-calculator'],
        ['Bankroll & Risk Of Ruin Calculator', canonicalPath],
      ],
      faqs: BANKROLL_CALCULATOR_FAQS,
      howTo: {
        name: 'How To Calculate Poker Bankroll Requirements And Risk Of Ruin',
        description: pageDesc,
        steps: [
          {
            name: 'Enter True Winrate (BB/100)',
            text: 'Input Your Expected True Winrate In Big Blinds Per 100 Hands After Rake.',
          },
          {
            name: 'Select Game Standard Deviation (BB/100)',
            text: 'Use 70 BB/100 For Live Full-Ring NLH, 85 BB/100 For Online 6-Max NLH, Or 135+ BB/100 For Pot-Limit Omaha.',
          },
          {
            name: 'Evaluate Risk Of Ruin And Required Buy-Ins',
            text: 'Review Your Exact Risk Of Ruin Percentage And The Buy-In Thresholds Required For 5% And 1% Risk Of Ruin.',
          },
        ],
      },
    });
  }, [pageDesc]);

  const introText =
    'Risk Of Ruin Measures The Mathematical Probability Of Depleting Your Entire Poker Bankroll Given Your True Winrate (BB/100), Standard Deviation (SD), And Total Buy-Ins. Use The Interactive Calculator Below To Compute Your Exact Downswing Survival Odds And Required Buy-In Buffer Across Cash Games, Pot-Limit Omaha, And Tournaments.';

  return (
    <>
      <SEOHead
        title={pageTitle}
        description={pageDesc}
        canonical={canonicalUrl}
        jsonLd={schema}
      />

      <ToolPageShell
        slug="bankroll-calculator"
        crumb="Bankroll & Risk Of Ruin Calculator"
        heading="Poker Bankroll Management & Risk Of Ruin (RoR) Calculator"
        helpAnswer={introText}
        faqs={BANKROLL_CALCULATOR_FAQS}
        intro={<p className="sd-tool-lead">{introText}</p>}
      >
        <CalculatorShareAndPresets
          toolTitle="Poker Bankroll And Risk Of Ruin Calculator"
          toolPath={canonicalPath}
          summaryText={`${stats.bi} Buy-Ins ($${stats.totalBankrollDollars}) At ${stats.wr} BB/100 (${stats.sd} SD): Risk Of Ruin = ${stats.rorPct}% | 1% Pro Threshold = ${stats.buyInsForOnePctRor} Buy-Ins`}
          presets={[
            { id: 'p_live_1_3', label: 'Live $1/$3 Grinder (8.0 BB/100, 70 SD, 25 Buy-Ins)', wr: 8, sd: 70, bi: 25, dollars: 300 },
            { id: 'p_online_6max', label: 'Online 6-Max Reg (4.5 BB/100, 85 SD, 40 Buy-Ins)', wr: 4.5, sd: 85, bi: 40, dollars: 200 },
            { id: 'p_plo4_deep', label: 'PLO4 Specialist (5.0 BB/100, 135 SD, 85 Buy-Ins)', wr: 5, sd: 135, bi: 85, dollars: 500 },
            { id: 'p_live_2_5', label: 'Live $2/$5 Pro (9.0 BB/100, 75 SD, 30 Buy-Ins)', wr: 9, sd: 75, bi: 30, dollars: 500 },
          ]}
          onSelectPreset={(p) => {
            setWinrate(p.wr);
            setStdDev(p.sd);
            setBuyIns(p.bi);
            setBuyInDollars(p.dollars);
          }}
        />

        {/* Interactive Calculator Grid */}
        <section className="sd-tool-grid" aria-label="Bankroll And Risk Of Ruin Calculator">
          <div className="sd-panel sd-tool-panel">
            <h2 className="sd-section-title">
              1. Bankroll &amp; Variance Parameters
            </h2>

            <div className="sd-field">
              <label htmlFor="wr-input" className="sd-field-label">
                True Winrate (BB / 100 Hands)
              </label>
              <input
                id="wr-input"
                className="sd-input"
                type="number"
                inputMode="decimal"
                step="0.5"
                min={BANKROLL_LIMITS.winrate.min}
                value={winrate}
                onChange={(e) => setWinrate(Number(e.target.value))}
              />
            </div>

            <div className="sd-field">
              <label htmlFor="sd-input" className="sd-field-label">
                Standard Deviation (BB / 100 Hands)
              </label>
              <input
                id="sd-input"
                className="sd-input"
                type="number"
                inputMode="decimal"
                min={BANKROLL_LIMITS.stdDev.min}
                max={BANKROLL_LIMITS.stdDev.max}
                value={stdDev}
                onChange={(e) => setStdDev(Number(e.target.value))}
              />
            </div>

            <div className="sd-field">
              <label htmlFor="bi-input" className="sd-field-label">
                Current Bankroll (Number Of 100BB Buy-Ins)
              </label>
              <input
                id="bi-input"
                className="sd-input"
                type="number"
                inputMode="decimal"
                min={BANKROLL_LIMITS.buyIns.min}
                max="500"
                value={buyIns}
                onChange={(e) => setBuyIns(Number(e.target.value))}
              />
            </div>

            <div className="sd-field">
              <label htmlFor="dollars-input" className="sd-field-label">
                Single 100BB Buy-In Amount ($)
              </label>
              <input
                id="dollars-input"
                className="sd-input"
                type="number"
                inputMode="decimal"
                min="10"
                value={buyInDollars}
                onChange={(e) => setBuyInDollars(Number(e.target.value))}
              />
            </div>
          </div>

          <div className="sd-panel sd-tool-panel">
            <h2 className="sd-section-title">
              2. Risk Of Ruin &amp; Capital Output
            </h2>
            <div className="sd-tool-metrics sd-tool-metrics-compact">
              <div className="sd-metric">
                <span className="sd-metric-label">Total Bankroll Capital</span>
                <span className="sd-metric-value sd-emphasis">${stats.totalBankrollDollars}</span>
                <span className="sd-metric-note">{stats.bi} Buy-Ins</span>
              </div>
              <div className="sd-metric">
                <span className="sd-metric-label">Risk Of Ruin (RoR) At Fixed Stakes</span>
                <span className="sd-metric-value sd-emphasis">{stats.rorPct}<span className="sd-metric-unit">%</span></span>
              </div>
              <div className="sd-metric">
                <span className="sd-metric-label">5% Risk Of Ruin Threshold</span>
                <span className="sd-metric-value sd-metric-status">{stats.fivePctText}</span>
                <span className="sd-metric-note">${stats.fivePctDollars}</span>
              </div>
              <div className="sd-metric">
                <span className="sd-metric-label">1% Professional Bankroll Threshold</span>
                <span className="sd-metric-value sd-metric-status">{stats.onePctText}</span>
                <span className="sd-metric-note">${stats.onePctDollars}</span>
              </div>
            </div>
            <p className="sd-tool-readout">
              <strong>Assumed Winrate &amp; Volatility:</strong> {stats.wr} BB/100 Winrate At {stats.sd} BB/100 Standard Deviation
            </p>
            <p className="sd-tool-note">
              {BANKROLL_MODEL_NOTE}
            </p>
          </div>
        </section>

        <SmarterCalculatorSaveBar
          toolSlug="bankroll-calculator"
          toolName="Bankroll & Risk Of Ruin Calculator"
          eyebrow="Free Bankroll Cloud Sync"
          title="Save This Bankroll & Risk Of Ruin Plan Free"
          description="Keep Winrate, Standard Deviation & Buy-In Thresholds Synced With Your Free Bankroll Manager."
          ctaLabel="Save Bankroll Plan Free"
          summaryText={`${stats.bi} Buy-Ins ($${stats.totalBankrollDollars}) At ${stats.wr} BB/100 (${stats.sd} SD): Risk Of Ruin ${stats.rorPct}%, 1% Threshold ${stats.buyInsForOnePctRor} Buy-Ins`}
          redirectPath={canonicalPath}
        />
        <SmarterShareableResultCard
          path="/tools/bankroll-calculator"
          campaignSlug="bankroll-calculator"
          title="Share This Poker Bankroll & Risk Of Ruin Plan"
          shareText="Calculate Your Poker Bankroll Buy-In Requirements & Risk Of Ruin On Smarter.Poker!"
          ctaLabel="Save Bankroll Plan & Get 500 Free Diamonds"
        />
        <AiQuickAnswerBox
          label="Quick Answer: Poker Bankroll & Risk Of Ruin Calculator (2027)"
          summary="Compute Required Cash-Game And Tournament Buy-In Bankrolls, Variance Swings, And Mathematical Risk Of Ruin Based On Your Winrate And Standard Deviation On Smarter.Poker."
          links={[
            { href: '/compare/best-free-poker-bankroll-tracker-apps', label: 'Best Bankroll Tracker Apps' },
            { href: '/tools/icm-calculator', label: 'Tournament ICM Calculator' },
            { href: '/daily-tournaments', label: 'Daily Poker Tournaments' },
          ]}
        />
        <SmarterExitIntentOffer
          context="tools-bankroll-calculator"
          redirectPath={canonicalPath}
          headline="Before You Go: Save Your Bankroll Plan & Claim 500 Free Diamonds"
          subline="Create Your Free Account To Sync Bankroll Plans, Track Sessions & Join KINGS CLUB."
        />
        <SmarterAccountUnlockGate
          variant="calculator-pro"
          context="tools-bankroll-calculator"
          redirectPath={canonicalPath}
        />

        {/* Reference Table */}
        <section className="sd-panel sd-tool-panel">
          <h2 className="sd-section-title">
            Standard Deviation &amp; Buy-In Requirements By Poker Format
          </h2>
          <div className="sd-tool-table-frame">
            <table className="sd-tool-table sd-stack">
              <caption>
                Buy-Ins Computed By The Risk Of Ruin Formula From The Winrate And Standard Deviation Shown In Each Row. Cash Games Only; Tournaments Are Not Modelled.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Poker Format &amp; Structure</th>
                  <th scope="col">Assumed Standard Deviation</th>
                  <th scope="col">Assumed Winrate</th>
                  <th scope="col">Buy-Ins For 1% Risk Of Ruin</th>
                  <th scope="col">Buy-Ins For 5% Risk Of Ruin</th>
                </tr>
              </thead>
              <tbody>
                {VARIANCE_BENCHMARKS.map((row) => (
                  <tr key={row.format}>
                    <td className="sd-cell-head" data-label="Poker Format & Structure">{row.format}</td>
                    <td data-label="Assumed Standard Deviation">{row.stdDev} BB/100</td>
                    <td className="sd-cell-value" data-label="Assumed Winrate">{row.winrate.toFixed(1)} BB/100</td>
                    <td className="sd-cell-emphasis" data-label="Buy-Ins For 1% Risk Of Ruin">{row.buyInsForOnePct} Buy-Ins</td>
                    <td className="sd-cell-value" data-label="Buy-Ins For 5% Risk Of Ruin">{row.buyInsForFivePct} Buy-Ins</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Cross-Link Navigation */}
        <section className="sd-panel sd-tool-related">
          <h2 className="sd-section-title">
            Related Smarter.Poker Calculators &amp; Research Studies
          </h2>
          <div className="sd-tool-links">
            <Link href="/hub/bankroll-manager" className="sd-button sd-primary">
              Open Full Bankroll &amp; Tax Tracker
            </Link>
            <Link href="/tools/pot-odds-calculator" className="sd-button">
              Pot Odds &amp; MDF Calculator
            </Link>
            <Link href="/tools/icm-calculator" className="sd-button">
              Tournament ICM Calculator
            </Link>
            <Link href="/research/pot-limit-omaha-plo4-plo5-plo6-equity-and-variance-study" className="sd-button">
              Research: Equity Variance &amp; Bankroll Risk Of Ruin Study
            </Link>
            <Link href="/learn/risk-of-ruin" className="sd-button">
              Lesson: Bankroll Management &amp; Risk Of Ruin
            </Link>
          </div>
        </section>

        <NextStepSessionChain
          heading="Continue Building Your Poker Edge On Smarter.Poker"
          steps={[
            { href: '/tools/pot-odds-calculator', label: 'Pot Odds & MDF Calculator' },
            { href: '/tools/icm-calculator', label: 'Tournament ICM Calculator' },
            { href: '/freerolls', label: '5 Free Daily Poker Freerolls' },
            { href: '/auth/signup?redirect=/tools/bankroll-calculator&src=session-chain', label: 'Free Account + 500 Diamonds' },
          ]}
        />

        <SmarterConversionCta
          compact
          eyebrow="Free Smarter.Poker Account"
          title="Track Your Live Bankroll & Risk Of Ruin Free"
          description="Log Cash & Tournament Sessions In Bankroll Manager, Monitor Live Variance, And Try 107 GTO Games."
          primaryLabel="Create Free Account"
          primaryHref="/auth/signup?redirect=/tools/bankroll-calculator&src=bankroll-calc"
          secondaryLabel="Sign In"
          secondaryHref="/auth/login?redirect=/tools/bankroll-calculator"
        />

        <FaqSection faqs={BANKROLL_CALCULATOR_FAQS} />

        <CitationBacklinkBox
          title="Poker Bankroll Management & Risk Of Ruin Calculator"
          canonicalUrl={canonicalUrl}
          badgeType="gto"
          badgeLabel="Variance & RoR Engine"
          badgeValue="Brownian Risk Of Ruin Formula"
          summary="Interactive Poker Bankroll Risk Of Ruin And Required Buy-In Calculator From Winrate And Standard Deviation."
          slug="bankroll-calculator"
        />

        <AiPromptLauncher
          title="Poker Bankroll Management & Risk Of Ruin Calculator"
          canonicalUrl={canonicalUrl}
          markdownUrl={`${canonicalUrl}.md`}
        />
      </ToolPageShell>
    </>
  );
}

export async function getServerSideProps({ req, res, query }) {
  const acceptHeader = String(req?.headers?.accept || '');
  const isMarkdownRequested =
    acceptHeader.includes('text/markdown') ||
    query?.format === 'md' ||
    req?.url?.includes('format=md');

  if (isMarkdownRequested) {
    const { renderBankrollCalculatorMarkdown } = await import('../../src/lib/seo/markdownIngestion.mjs');
    // The page writes wr / sd / bi / dollars to the URL; the module also
    // accepts the older winrate / stdDev / buyIns names.
    const mdContent = renderBankrollCalculatorMarkdown(query || {});
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.write(mdContent);
    res.end();
    return { props: {} };
  }

  setPublicSeoHtmlCache(res, { req });
  const initial = solveBankroll(query || {});
  return {
    props: {
      initialWinrate: initial.winrate,
      initialStdDev: initial.stdDev,
      initialBuyIns: initial.buyIns,
      initialBuyInDollars: initial.buyInDollars,
    },
  };
}
