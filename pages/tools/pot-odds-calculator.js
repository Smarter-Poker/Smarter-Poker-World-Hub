/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  POT ODDS, REQUIRED EQUITY & MINIMUM DEFENSE FREQUENCY (MDF) CALCULATOR
 * ═══════════════════════════════════════════════════════════════════════════════
 * Interactive public calculator & reference hub at /tools/pot-odds-calculator
 * (and raw Markdown at /tools/pot-odds-calculator.md).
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
import SmarterScheduleAlertBar from '../../src/components/seo/SmarterScheduleAlertBar';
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
  solvePotOdds,
  betSizeRows,
  commonDrawRows,
  POT_ODDS_METHOD_LINE,
} from '../../src/lib/poker/tools/pot-odds-calculator.mjs';
import { numberOr } from '../../src/lib/poker/tools/outs-calculator.mjs';

// Both reference tables are generated from the shared module; nothing typed in.
const STANDARD_BET_SIZES = betSizeRows();

const COMMON_DRAWS = commonDrawRows();

const POT_ODDS_CALCULATOR_FAQS = [
  {
    question: 'How Do You Calculate Pot Odds And Break-Even Equity In Poker?',
    answer:
      'Divide The Call Amount By The Final Pot Size After Your Call: Required Equity = Call / (Current Pot + Opponent Bet + Your Call). A Half-Pot Bet (50% Pot) Offers 3:1 Pot Odds And Requires 25.0% Equity To Break Even.',
  },
  {
    question: 'What Is Minimum Defense Frequency (MDF) In GTO Poker?',
    answer:
      'Minimum Defense Frequency Is The Percentage Of Your Range You Must Continue With (Call Or Raise) To Prevent An Opponent From Profitably Bluffing Any Two Cards: MDF = Pot / (Pot + Bet). Against A 50% Pot Bet, MDF Is 66.7%.',
  },
  {
    question: 'How Does The Rule Of 4 And 2 Work For Poker Outs?',
    answer:
      'Multiply Your Unseen Outs By 4 On The Flop (When Going All-In With Two Cards To Come) Or By 2 On The Turn (With One Card To Come) To Estimate Your Percentage Chance Of Completing Your Draw.',
  },
];

export default function PotOddsCalculatorPage({
  initialPot = 100,
  initialBet = 50,
  initialOuts = 9,
}) {
  const [potSize, setPotSize] = useState(initialPot);
  const [betSize, setBetSize] = useState(initialBet);
  const [outs, setOuts] = useState(initialOuts);

  useSolvedSpotUrlSync(
    { pot: potSize, bet: betSize, outs },
    {
      pot: (v) => setPotSize(Math.max(1, numberOr(v, 100))),
      bet: (v) => setBetSize(Math.max(1, numberOr(v, 50))),
      outs: (v) => setOuts(Math.max(0, Math.min(25, numberOr(v, 9)))),
    }
  );

  const metrics = useMemo(() => {
    const r = solvePotOdds({ pot: potSize, bet: betSize, outs });
    const pct = (p) => (p * 100).toFixed(1);
    return {
      safePot: r.pot,
      safeBet: r.bet,
      safeOuts: r.outs,
      totalPotBeforeCall: r.totalBeforeCall,
      finalPotAfterCall: r.finalPot,
      reqEquity: pct(r.requiredEquity),
      potOddsRatio: r.potOddsRatio.toFixed(2),
      mdf: pct(r.mdf),
      maxFoldPct: pct(r.alpha),
      bluffFreqOnRiver: pct(r.bluffShare),
      betPctOfPot: (r.betFractionOfPot * 100).toFixed(0),
      turnHitExact: pct(r.turnHit),
      riverHitExact: pct(r.riverHit),
      flopToRiverExact: pct(r.flopToRiver),
      profitableTurnCall: r.profitableTurnCall,
      profitableAllInFlopCall: r.profitableAllInFlopCall,
    };
  }, [potSize, betSize, outs]);

  const canonicalPath = '/tools/pot-odds-calculator';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageTitle = 'Poker Pot Odds & MDF Calculator';
  const pageDesc =
    'Calculate exact poker pot odds, break-even calling equity, Minimum Defense Frequency (MDF), bluff-to-value ratios, and Rule of 4 and 2 outs instantly.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: 'Smarter.Poker Pot Odds, Equity & MDF Calculator',
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'Poker Math Calculator',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools'],
        ['Pot Odds & MDF Calculator', canonicalPath],
      ],
      faqs: POT_ODDS_CALCULATOR_FAQS,
      howTo: {
        name: 'How To Calculate Poker Pot Odds, Break-Even Equity, And MDF',
        description: pageDesc,
        steps: [
          {
            name: 'Enter Current Pot And Facing Bet Size',
            text: 'Input The Pot Size Before The Bet And The Bet Amount You Are Facing To Compute Exact Pot Odds And Break-Even Equity.',
          },
          {
            name: 'Review Minimum Defense Frequency (MDF) And Bluff Ratio',
            text: 'Inspect The Exact MDF Percentage And Optimal Polarized River Bluff-To-Value Ratio For That Bet Sizing.',
          },
          {
            name: 'Compare Against Your Draw Outs',
            text: 'Select Your Number Of Unseen Outs To Verify Whether Calling One Street Or All-In On The Flop Is Positive Expected Value (+EV).',
          },
        ],
      },
    });
  }, [pageDesc]);

  const directAnswer =
    'Pot Odds Measure The Ratio Of The Current Pot To The Cost Of A Call, Determining The Exact Break-Even Equity Required To Continue Profitably. Enter Any Pot Size, Facing Bet, And Draw Outs Below To Calculate Required Calling Equity, Minimum Defense Frequency (MDF), Polarized Bluff Ratios, And Exact Hypergeometric Draw Probabilities.';

  return (
    <>
      <SEOHead
        title={pageTitle}
        description={pageDesc}
        canonical={canonicalUrl}
        jsonLd={schema}
      />

      <ToolPageShell
        slug="pot-odds-calculator"
        crumb="Pot Odds & MDF Calculator"
        heading="Poker Pot Odds, Required Equity & Minimum Defense Frequency (MDF) Calculator"
        helpAnswer={directAnswer}
        faqs={POT_ODDS_CALCULATOR_FAQS}
        intro={<p className="sd-tool-lead">{directAnswer}</p>}
      >
        <SmarterScheduleAlertBar
          variant="tool"
          label="Pot Odds & MDF Calculator"
          redirectPath="/tools/pot-odds-calculator"
        />

        <CalculatorShareAndPresets
          toolTitle="Poker Pot Odds, Required Equity And MDF Calculator"
          toolPath={canonicalPath}
          summaryText={`Pot $${metrics.safePot}, Facing Bet $${metrics.safeBet} (${metrics.betPctOfPot}% Pot): Pot Odds ${metrics.potOddsRatio}:1 | Req Equity = ${metrics.reqEquity}% | MDF = ${metrics.mdf}%`}
          presets={[
            { id: 'p_33_cbet', label: '33% Small Range C-Bet ($33 Into $100 | 4 Outs)', pot: 100, bet: 33, outs: 4 },
            { id: 'p_50_half', label: '50% Half-Pot Bet ($50 Into $100 | 9-Out Flush Draw)', pot: 100, bet: 50, outs: 9 },
            { id: 'p_75_polar', label: '75% Polarized Bet ($75 Into $100 | 8-Out OESD)', pot: 100, bet: 75, outs: 8 },
            { id: 'p_150_overbet', label: '150% River Overbet ($150 Into $100 | 15-Out Combo)', pot: 100, bet: 150, outs: 15 },
          ]}
          onSelectPreset={(p) => {
            setPotSize(p.pot);
            setBetSize(p.bet);
            setOuts(p.outs);
          }}
        />

        {/* Interactive Calculator Grid */}
        <section className="sd-tool-grid" aria-label="Pot Odds Calculator">
          <div className="sd-panel sd-tool-panel">
            <h2 className="sd-section-title">1. Spot Inputs (Pot, Bet &amp; Outs)</h2>

            <div className="sd-field">
              <label htmlFor="pot-input" className="sd-field-label">
                Pot Size Before Bet ($ Or BB)
              </label>
              <input
                id="pot-input"
                className="sd-input"
                type="number"
                inputMode="decimal"
                min="1"
                value={potSize}
                onChange={(e) => setPotSize(Number(e.target.value))}
              />
            </div>

            <div className="sd-field">
              <label htmlFor="bet-input" className="sd-field-label">
                Opponent Bet / Call Amount ($ Or BB)
              </label>
              <input
                id="bet-input"
                className="sd-input"
                type="number"
                inputMode="decimal"
                min="1"
                value={betSize}
                onChange={(e) => setBetSize(Number(e.target.value))}
              />
            </div>

            <div className="sd-field">
              <label htmlFor="outs-input" className="sd-field-label">
                Your Unseen Draw Outs (0 To 20)
              </label>
              <input
                id="outs-input"
                className="sd-input"
                type="number"
                inputMode="numeric"
                min="0"
                max="20"
                value={outs}
                onChange={(e) => setOuts(Number(e.target.value))}
              />
            </div>
          </div>

          <div className="sd-panel sd-tool-panel">
            <h2 className="sd-section-title">2. Exact Math Output ({metrics.betPctOfPot}% Pot Bet)</h2>
            <div className="sd-tool-metrics sd-tool-metrics-compact">
              <div className="sd-metric">
                <span className="sd-metric-label">Pot Odds Ratio</span>
                <span className="sd-metric-value sd-emphasis">{metrics.potOddsRatio}<span className="sd-metric-unit">: 1</span></span>
              </div>
              <div className="sd-metric">
                <span className="sd-metric-label">Break-Even Required Equity</span>
                <span className="sd-metric-value sd-emphasis">{metrics.reqEquity}<span className="sd-metric-unit">%</span></span>
              </div>
              <div className="sd-metric">
                <span className="sd-metric-label">Minimum Defense Frequency (MDF)</span>
                <span className="sd-metric-value">{metrics.mdf}<span className="sd-metric-unit">%</span></span>
                <span className="sd-metric-note">Max Fold: {metrics.maxFoldPct}%</span>
              </div>
              <div className="sd-metric">
                <span className="sd-metric-label">Polarized River Bluff Share (Caller Indifferent)</span>
                <span className="sd-metric-value">{metrics.bluffFreqOnRiver}<span className="sd-metric-unit">%</span></span>
                <span className="sd-metric-note">Of Betting Range</span>
              </div>
              <div className="sd-metric">
                <span className="sd-metric-label">1-Card Draw Equity ({metrics.safeOuts} Outs)</span>
                <span className="sd-metric-value">{metrics.turnHitExact}<span className="sd-metric-unit">%</span></span>
                <span className="sd-metric-note">{metrics.profitableTurnCall ? 'Direct +EV Call' : 'Requires Implied Odds'}</span>
              </div>
              <div className="sd-metric">
                <span className="sd-metric-label">2-Card All-In Equity ({metrics.safeOuts} Outs)</span>
                <span className="sd-metric-value">{metrics.flopToRiverExact}<span className="sd-metric-unit">%</span></span>
                <span className="sd-metric-note">{metrics.profitableAllInFlopCall ? 'Direct +EV All-In Call' : 'Below Break-Even Threshold'}</span>
              </div>
            </div>
            <p className="sd-tool-note">
              {POT_ODDS_METHOD_LINE}
            </p>
          </div>
        </section>

        <SmarterCalculatorSaveBar
          toolSlug="pot-odds-calculator"
          toolName="Pot Odds & MDF Calculator"
          eyebrow="Free Math Cloud Sync"
          title="Save This Pot Odds & MDF Spot To Your Free Cloud Account"
          description="Sync Required Calling Equity, Minimum Defense Frequency & Draw Outs Across Phone & Desktop."
          ctaLabel="Save Pot Odds Spot Free"
          summaryText={`Pot $${metrics.safePot}, Facing Bet $${metrics.safeBet} (${metrics.betPctOfPot}% Pot): Pot Odds ${metrics.potOddsRatio}:1, Req Equity ${metrics.reqEquity}%, MDF ${metrics.mdf}%`}
          redirectPath={canonicalPath}
        />
        <SmarterShareableResultCard
          path="/tools/pot-odds-calculator"
          campaignSlug="pot-odds-calculator"
          title="Share This Pot Odds & MDF Spot With Your Study Group"
          shareText="Check Out This Poker Pot Odds & MDF Calculation On Smarter.Poker!"
          ctaLabel="Save Pot Odds Spots & Get 500 Free Diamonds"
        />
        <AiQuickAnswerBox
          label="Quick Answer: Poker Pot Odds & MDF Calculator (2027)"
          summary="Calculate Exact Required Call Equity, Pot Odds Ratios, Minimum Defense Frequency (MDF), And Rule-Of-2/4 Draw Odds Instantly In Your Browser On Smarter.Poker."
          links={[
            { href: '/tools/poker-odds-calculator', label: 'Poker Odds Calculator' },
            { href: '/tools/preflop-ranges', label: 'GTO Preflop Ranges' },
            { href: '/learn/poker-hand-rankings', label: 'Poker Hand Rankings' },
          ]}
        />
        <SmarterExitIntentOffer
          context="tools-pot-odds-calculator"
          redirectPath={canonicalPath}
          headline="Before You Go: Save Your Pot Odds & Claim 500 Free Diamonds"
          subline="Create Your Free Account To Save Poker Math Spots, Track Rooms & Join KINGS CLUB."
        />
        <SmarterAccountUnlockGate
          variant="calculator-pro"
          context="tools-pot-odds-calculator"
          redirectPath={canonicalPath}
        />

        {/* Reference Table 1: Standard Bet Sizes */}
        <section className="sd-panel sd-tool-panel">
          <h2 className="sd-section-title">
            GTO Bet Sizing Cheat Sheet: Pot Odds, Required Equity &amp; MDF
          </h2>
          <div className="sd-tool-table-frame">
            <table className="sd-tool-table sd-stack">
              <caption>
                Exact Break-Even Equity, Minimum Defense Frequency, And Polarized Bluff Ratios Across Standard Bet Sizings
              </caption>
              <thead>
                <tr>
                  <th scope="col">Bet Size (% Of Pot)</th>
                  <th scope="col">Pot Odds Ratio</th>
                  <th scope="col">Required Calling Equity</th>
                  <th scope="col">Minimum Defense Frequency (MDF)</th>
                  <th scope="col">Polarized River Bluff / Value Split</th>
                </tr>
              </thead>
              <tbody>
                {STANDARD_BET_SIZES.map((row) => (
                  <tr key={row.label}>
                    <td className="sd-cell-head" data-label="Bet Size (% Of Pot)">{row.label}</td>
                    <td data-label="Pot Odds Ratio">{row.ratio}</td>
                    <td className="sd-cell-emphasis" data-label="Required Calling Equity">{row.reqEquity}</td>
                    <td className="sd-cell-value" data-label="Minimum Defense Frequency (MDF)">{row.mdf}</td>
                    <td data-label="Polarized River Bluff / Value Split">{row.bluffRatio}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Reference Table 2: Common Poker Draws */}
        <section className="sd-panel sd-tool-panel">
          <h2 className="sd-section-title">
            Poker Outs &amp; Rule Of 4 And 2 Probability Chart
          </h2>
          <div className="sd-tool-table-frame">
            <table className="sd-tool-table sd-stack">
              <caption>
                Exact Hypergeometric Draw Completion Probabilities Vs. Rule Of 4 And 2 Mental Shortcuts
              </caption>
              <thead>
                <tr>
                  <th scope="col">Drawing Hand Type</th>
                  <th scope="col">Clean Outs</th>
                  <th scope="col">1 Card (Flop To Turn)</th>
                  <th scope="col">2 Cards (Flop To River All-In)</th>
                  <th scope="col">Rule Of 4 / Rule Of 2</th>
                </tr>
              </thead>
              <tbody>
                {COMMON_DRAWS.map((d) => (
                  <tr key={d.draw}>
                    <td className="sd-cell-head" data-label="Drawing Hand Type">{d.draw}</td>
                    <td className="sd-cell-value" data-label="Clean Outs">{d.outs} Outs</td>
                    <td data-label="1 Card (Flop To Turn)">{d.flopTurn}</td>
                    <td className="sd-cell-emphasis" data-label="2 Cards (Flop To River All-In)">{d.flopRiver}</td>
                    <td data-label="Rule Of 4 / Rule Of 2">{d.rule42}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Cross-Link Navigation */}
        <section className="sd-panel sd-tool-related">
          <h2 className="sd-section-title">
            Related Smarter.Poker Calculators &amp; Strategy Guides
          </h2>
          <div className="sd-tool-links">
            <Link href="/tools/poker-odds-calculator" className="sd-button sd-primary">
              Multiway Equity Calculator
            </Link>
            <Link href="/tools/icm-calculator" className="sd-button">
              Tournament ICM Calculator
            </Link>
            <Link href="/tools/bankroll-calculator" className="sd-button">
              Bankroll &amp; Risk Of Ruin Calculator
            </Link>
            <Link href="/tools/preflop-ranges" className="sd-button">
              13x13 GTO Preflop Ranges
            </Link>
            <Link href="/learn/pot-odds" className="sd-button">
              Lesson: Pot Odds &amp; Required Equity
            </Link>
            <Link href="/learn/minimum-defense-frequency" className="sd-button">
              Lesson: Minimum Defense Frequency
            </Link>
          </div>
        </section>

        <NextStepSessionChain
          heading="Continue Studying Poker Math On Smarter.Poker"
          steps={[
            { href: '/tools/poker-odds-calculator', label: 'Multiway Poker Odds Calculator' },
            { href: '/tools/bankroll-calculator', label: 'Bankroll & Risk Of Ruin Calculator' },
            { href: '/daily-spot', label: 'Daily GTO Poker Spot' },
            { href: '/auth/signup?redirect=/tools/pot-odds-calculator&src=session-chain', label: 'Free Account + 500 Diamonds' },
          ]}
        />

        <SmarterConversionCta
          compact
          eyebrow="Free Smarter.Poker Account"
          title="Save Pot Odds & MDF Spots & Drill GTO Math Free"
          description="Bookmark Required Equity And Minimum Defense Calculations And Practice 107 GTO Training Games."
          primaryLabel="Create Free Account"
          primaryHref="/auth/signup?redirect=/tools/pot-odds-calculator&src=pot-odds"
          secondaryLabel="Sign In"
          secondaryHref="/auth/login?redirect=/tools/pot-odds-calculator"
        />

        <FaqSection faqs={POT_ODDS_CALCULATOR_FAQS} />

        <CitationBacklinkBox
          title="Poker Pot Odds, Required Equity & MDF Calculator"
          canonicalUrl={canonicalUrl}
          badgeType="gto"
          badgeLabel="GTO Math Engine"
          badgeValue="Pot Odds & MDF Solver"
          summary="Interactive Pot Odds, Required Calling Equity, Minimum Defense Frequency (MDF), And Hypergeometric Outs Calculator."
          slug="pot-odds-calculator"
        />

        <AiPromptLauncher
          title="Poker Pot Odds, Required Equity & MDF Calculator"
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
    const { renderPotOddsCalculatorMarkdown } = await import('../../src/lib/seo/markdownIngestion.mjs');
    const mdContent = renderPotOddsCalculatorMarkdown({
      pot: query?.pot,
      bet: query?.bet ?? query?.call,
      outs: query?.outs,
    });
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.write(mdContent);
    res.end();
    return { props: {} };
  }

  setPublicSeoHtmlCache(res, { req });
  return {
    props: {
      initialPot: Number(query?.pot) || 100,
      initialBet: Number(query?.bet) || 50,
      initialOuts: Number(query?.outs) || 9,
    },
  };
}
