/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  POKER STACK-TO-POT RATIO (SPR) & GEOMETRIC BET SIZING CALCULATOR
 *  (/tools/spr-calculator)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Interactive postflop SPR and multi-street geometric bet sizing calculator at
 * /tools/spr-calculator (and raw Markdown at /tools/spr-calculator.md).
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
import CalculatorShareAndPresets from '../../src/components/tools/CalculatorShareAndPresets';
import ToolPageShell from '../../src/components/tools/ToolPageShell';
import r5 from '../../src/components/tools/ToolPagesR5.module.css';
import { hubProductSchema } from '../../src/lib/seo/hubPageSchema';
import { useSolvedSpotUrlSync } from '../../src/lib/seo/solvedSpotEngine';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import {
  SPR_DEFAULTS,
  SPR_METHOD_LINE,
  SPR_MIN_POT,
  parseAmount,
  parseSprQuery,
  solveSpr,
  sprReferenceRows,
} from '../../src/lib/poker/tools/spr-calculator.mjs';

// Every sizing cell is computed by the shared module. Never typed in.
const SPR_BENCHMARK_TABLE = sprReferenceRows();

const SPR_CALCULATOR_FAQS = [
  {
    question: 'How Do You Calculate Stack-To-Pot Ratio (SPR) In Poker?',
    answer:
      'Divide The Effective Remaining Chip Stack (The Smaller Stack Between The Active Contenders) By The Current Pot Size At The Start Of The Street: SPR = Effective Stack / Pot Size. A 400 Stack Into A 100 Flop Pot Equals An SPR Of 4.0.',
  },
  {
    question: 'What Is The Geometric Bet Sizing Formula In GTO Poker?',
    answer:
      'Geometric Bet Sizing Computes The Exact Constant Pot Percentage Bet (s) Required To Put All Remaining Chips Into The Pot Across N Streets: s = 0.5 * ((1 + 2 * SPR)^(1 / N) - 1). At SPR 4.0 Over 3 Streets, Geometric Sizing Is 54.0% Pot On Flop, Turn, And River.',
  },
  {
    question: 'What SPR Is Considered Stack-Committed For Top Pair Or Overpairs?',
    answer:
      'When Flop SPR Is 3.0 Or Lower (Typical In 3-Bet And 4-Bet Pots), Overpairs And Top Pair Top Kicker Are Generally Stack-Committed Against Balanced Ranges. Above SPR 8.0, One-Pair Hands Must Exercise Pot Control.',
  },
];

export default function SprCalculatorPage({
  initialPot = 100,
  initialEffectiveStack = 400,
}) {
  const [potSize, setPotSize] = useState(initialPot);
  const [effectiveStack, setEffectiveStack] = useState(initialEffectiveStack);

  useSolvedSpotUrlSync(
    { pot: potSize, stack: effectiveStack },
    {
      pot: (v) => setPotSize(Math.max(SPR_MIN_POT, parseAmount(v, SPR_DEFAULTS.pot))),
      stack: (v) => setEffectiveStack(Math.max(0, parseAmount(v, SPR_DEFAULTS.stack))),
    }
  );

  const metrics = useMemo(() => {
    const r = solveSpr({ pot: potSize, stack: effectiveStack });
    return {
      safePot: r.pot,
      safeStack: r.stack,
      spr: r.spr.toFixed(2),
      geo1Pct: (r.geo1 * 100).toFixed(1),
      geo2Pct: (r.geo2 * 100).toFixed(1),
      geo3Pct: (r.geo3 * 100).toFixed(1),
      twoStreetBet1: Math.round(r.twoStreet.bet1),
      twoStreetPotAfter1: Math.round(r.twoStreet.potAfter1),
      twoStreetBet2: Math.round(r.twoStreet.bet2),
      threeStreetFlopBet: Math.round(r.threeStreet.flopBet),
      potOnTurn: Math.round(r.threeStreet.potOnTurn),
      threeStreetTurnBet: Math.round(r.threeStreet.turnBet),
      potOnRiver: Math.round(r.threeStreet.potOnRiver),
      threeStreetRiverBet: Math.round(r.threeStreet.riverBet),
      zoneTitle: r.zone.title,
      zoneAdvice: r.zone.advice,
    };
  }, [potSize, effectiveStack]);

  const canonicalPath = '/tools/spr-calculator';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageTitle = 'Poker SPR & Geometric Bet Sizing Calculator';
  const pageDesc =
    'Calculate Exact Poker Stack-To-Pot Ratio (SPR), Postflop Commitment Thresholds, And 1-Street, 2-Street, And 3-Street Geometric Bet Sizing Percentages Instantly.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: 'Smarter.Poker SPR & Geometric Bet Sizing Calculator',
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'Poker Math & GTO Bet Sizing Calculator',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools'],
        ['SPR & Geometric Calculator', canonicalPath],
      ],
      faqs: SPR_CALCULATOR_FAQS,
      howTo: {
        name: 'How To Calculate Stack-To-Pot Ratio (SPR) And Geometric Bet Sizing',
        description: pageDesc,
        steps: [
          {
            name: 'Enter Current Pot Size And Effective Remaining Stack',
            text: 'Input The Pot At The Start Of The Flop Or Turn And The Smaller Remaining Chip Stack.',
          },
          {
            name: 'Inspect Exact SPR And Strategic Commitment Zone',
            text: 'Review Whether The Hand Falls In A Low, Medium, Or Deep SPR Commitment Zone.',
          },
          {
            name: 'Apply 2-Street Or 3-Street Geometric Bet Sizing',
            text: 'Use The Exact Street-By-Street Chip Bet Amounts To Build The Pot Smoothly To All-In.',
          },
        ],
      },
    });
  }, [pageDesc]);

  const directAnswer = (
    <p className="sd-tool-lead">
      <strong>Direct Answer:</strong> Stack-To-Pot Ratio Is Calculated By Dividing The <strong>Effective Remaining Stack By The Current Pot Size</strong> (<code>SPR = Effective Stack / Pot</code>). To Put All Remaining Chips In Smoothly Using Equal Percentage Bets Across <code>N</code> Streets, GTO Solvers Use The <strong>Geometric Bet Sizing Formula</strong>: <code>S = 0.5 * ((1 + 2 * SPR)^(1 / N) - 1)</code>.
    </p>
  );

  return (
    <>
      <SEOHead
        title={pageTitle}
        description={pageDesc}
        canonical={canonicalUrl}
        jsonLd={schema}
      />

      <ToolPageShell
        slug="spr-calculator"
        crumb="SPR & Geometric Sizing Calculator"
        heading="Poker Stack-To-Pot Ratio (SPR) & Geometric Bet Sizing Calculator"
        helpAnswer={directAnswer}
        faqs={SPR_CALCULATOR_FAQS}
        intro={directAnswer}
      >
        <CalculatorShareAndPresets
          toolTitle="Poker SPR And Geometric Bet Sizing Calculator"
          toolPath={canonicalPath}
          summaryText={`Flop Pot ${metrics.safePot}, Effective Stack ${metrics.safeStack} (${metrics.spr} SPR): 3-Street Geo = ${metrics.geo3Pct}% Pot | 2-Street Geo = ${metrics.geo2Pct}% Pot`}
          presets={[
            { id: 'p_4bet_pot', label: '4-Bet Pot Low SPR (45 BB Pot / 78 BB Stack = 1.73 SPR)', pot: 45, stack: 78 },
            { id: 'p_3bet_pot', label: '100BB 3-Bet Pot (22 BB Pot / 89 BB Stack = 4.05 SPR)', pot: 22, stack: 89 },
            { id: 'p_srp_hu', label: '100BB Single-Raised Pot (7.5 BB Pot / 97 BB Stack = 12.9 SPR)', pot: 7.5, stack: 97 },
            { id: 'p_deep_cash', label: '200BB Deep Live Cash ($60 Pot / $970 Stack = 16.2 SPR)', pot: 60, stack: 970 },
          ]}
          onSelectPreset={(p) => {
            setPotSize(p.pot);
            setEffectiveStack(p.stack);
          }}
        />

        {/* Interactive SPR & Geometric Calculator */}
        <section aria-label="Interactive SPR & Geometric Bet Sizing Calculator" className="sd-panel sd-tool-panel">
          <h2 className="sd-section-title">
            Interactive SPR &amp; Multi-Street Geometric Sizing Solver
          </h2>

          <div className="sd-tool-fields">
            <label className="sd-field">
              <span className="sd-field-label">Current Pot Size (Chips Or BB)</span>
              <input
                className="sd-input"
                type="number"
                inputMode="decimal"
                min="1"
                step="5"
                value={potSize}
                onChange={(e) => setPotSize(e.target.value)}
              />
            </label>
            <label className="sd-field">
              <span className="sd-field-label">Effective Remaining Stack (Smaller Stack)</span>
              <input
                className="sd-input"
                type="number"
                inputMode="decimal"
                min="1"
                step="10"
                value={effectiveStack}
                onChange={(e) => setEffectiveStack(e.target.value)}
              />
            </label>
          </div>

          {/* KPI Output Cards */}
          <div className="sd-tool-metrics sd-tool-metrics-compact">
            <div className="sd-metric">
              <span className="sd-metric-label">Stack-To-Pot Ratio (SPR)</span>
              <span className="sd-metric-value sd-emphasis">{metrics.spr}<span className="sd-metric-unit">SPR</span></span>
              <span className="sd-metric-note">
                {metrics.safeStack.toLocaleString('en-US')} Stack / {metrics.safePot.toLocaleString('en-US')} Pot
              </span>
            </div>
            <div className="sd-metric">
              <span className="sd-metric-label">3-Street Geometric Bet %</span>
              <span className="sd-metric-value sd-emphasis">{metrics.geo3Pct}<span className="sd-metric-unit">% Pot</span></span>
              <span className="sd-metric-note">Equal % On Flop, Turn &amp; River</span>
            </div>
            <div className="sd-metric">
              <span className="sd-metric-label">2-Street Geometric Bet %</span>
              <span className="sd-metric-value">{metrics.geo2Pct}<span className="sd-metric-unit">% Pot</span></span>
              <span className="sd-metric-note">Equal % Across Two Streets (Turn + River)</span>
            </div>
            <div className="sd-metric">
              <span className="sd-metric-label">1-Street All-In Shove %</span>
              <span className="sd-metric-value">{metrics.geo1Pct}<span className="sd-metric-unit">% Pot</span></span>
              <span className="sd-metric-note">Immediate Single-Street All-In</span>
            </div>
          </div>

          {/* Strategic Zone Banner */}
          <div className="sd-metric">
            <span className={r5.calloutTitle}>{metrics.zoneTitle}</span>
            <span className={r5.callout}>{metrics.zoneAdvice}</span>
          </div>
          <p className="sd-tool-note">
            {SPR_METHOD_LINE}
          </p>

          {/* Exact Chip Progression Breakdown */}
          <div className="sd-tool-metrics">
            <div className="sd-metric">
              <span className={r5.calloutTitle}>
                3-Street Geometric Progression ({metrics.geo3Pct}% Pot Per Street)
              </span>
              <ul className={r5.steps}>
                <li><strong>Flop Bet ({metrics.geo3Pct}%):</strong> {metrics.threeStreetFlopBet.toLocaleString('en-US')} Into {metrics.safePot.toLocaleString('en-US')}</li>
                <li><strong>Turn Bet ({metrics.geo3Pct}%):</strong> {metrics.threeStreetTurnBet.toLocaleString('en-US')} Into {metrics.potOnTurn.toLocaleString('en-US')}</li>
                <li><strong>River All-In ({metrics.geo3Pct}%):</strong> {metrics.threeStreetRiverBet.toLocaleString('en-US')} Into {metrics.potOnRiver.toLocaleString('en-US')}</li>
              </ul>
            </div>
            <div className="sd-metric">
              <span className={r5.calloutTitle}>
                2-Street Geometric Progression ({metrics.geo2Pct}% Pot Per Street)
              </span>
              <ul className={r5.steps}>
                <li><strong>Street 1 Bet ({metrics.geo2Pct}%):</strong> {metrics.twoStreetBet1.toLocaleString('en-US')} Into {metrics.safePot.toLocaleString('en-US')}</li>
                <li><strong>Street 2 All-In ({metrics.geo2Pct}%):</strong> {metrics.twoStreetBet2.toLocaleString('en-US')} Into {metrics.twoStreetPotAfter1.toLocaleString('en-US')}</li>
                <li><strong>Final All-In Pot Size:</strong> {(metrics.safePot + 2 * metrics.safeStack).toLocaleString('en-US')} Total Chips</li>
              </ul>
            </div>
          </div>
        </section>

        <SmarterCalculatorSaveBar
          toolSlug="spr-calculator"
          toolName="SPR & Geometric Sizing Calculator"
          eyebrow="Free SPR Cloud Sync"
          title="Save This SPR & Geometric Sizing Plan Free"
          description="Store Stack-To-Pot Ratios, Commitment Zones & Multi-Street Geometric Trees In Your Free Account."
          ctaLabel="Save SPR Spot Free"
          summaryText={`Pot ${metrics.safePot}, Stack ${metrics.safeStack} (${metrics.spr} SPR): 3-Street Geo ${metrics.geo3Pct}% Pot, 2-Street Geo ${metrics.geo2Pct}% Pot`}
          redirectPath={canonicalPath}
        />
        <SmarterAccountUnlockGate
          variant="calculator-pro"
          context="tools-spr-calculator"
          redirectPath={canonicalPath}
        />

        {/* Reference Table: Geometric Bet Sizing By SPR */}
        <section className="sd-panel sd-tool-panel">
          <h2 className="sd-section-title">
            Geometric Bet Sizing Reference Chart Across Common SPRs
          </h2>
          <div className="sd-tool-table-frame">
            <table className="sd-tool-table sd-stack">
              <caption>
                1-Street, 2-Street, And 3-Street Geometric Bet Percentages Computed By This Calculator, With Rule Of Thumb Commitment Notes
              </caption>
              <thead>
                <tr>
                  <th scope="col">Flop SPR</th>
                  <th scope="col">Common Preflop Configuration</th>
                  <th scope="col">1-Street Jam %</th>
                  <th scope="col">2-Street Geo %</th>
                  <th scope="col">3-Street Geo %</th>
                  <th scope="col">Commitment Rule Of Thumb</th>
                </tr>
              </thead>
              <tbody>
                {SPR_BENCHMARK_TABLE.map((row) => (
                  <tr key={row.spr}>
                    <td className="sd-cell-head" data-label="Flop SPR">{row.spr}</td>
                    <td data-label="Common Preflop Configuration">{row.preflopSpot}</td>
                    <td data-label="1-Street Jam %">{row.geo1}</td>
                    <td className="sd-cell-value" data-label="2-Street Geo %">{row.geo2}</td>
                    <td className="sd-cell-emphasis" data-label="3-Street Geo %">{row.geo3}</td>
                    <td data-label="Commitment Rule Of Thumb">{row.commitmentRule}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Cross-Link Navigation */}
        <section className="sd-panel sd-tool-related">
          <h2 className="sd-section-title">
            Related Smarter.Poker Calculators &amp; GTO Strategy Guides
          </h2>
          <div className="sd-tool-links">
            <Link href="/tools" className="sd-button sd-primary">
              All Poker Calculators
            </Link>
            <Link href="/tools/pot-odds-calculator" className="sd-button">
              Pot Odds &amp; MDF Calculator
            </Link>
            <Link href="/tools/poker-odds-calculator" className="sd-button">
              Multiway Equity Calculator
            </Link>
            <Link href="/tools/preflop-ranges" className="sd-button">
              13x13 GTO Preflop Ranges
            </Link>
            <Link href="/learn/stack-to-pot-ratio" className="sd-button">
              Lesson: SPR Strategy Guide
            </Link>
            <Link href="/research/gto-vs-population-preflop-and-postflop-leak-study" className="sd-button">
              Study: GTO Vs. Population Postflop Leak Benchmark
            </Link>
          </div>
        </section>

        <SmarterConversionCta
          compact
          eyebrow="Free Smarter.Poker Account"
          title="Save SPR Commitment Plans & Drill Postflop GTO Free"
          description="Bookmark Stack-To-Pot Ratios And Geometric Sizing Trees And Practice 107 Free GTO Training Games."
          primaryLabel="Create Free Account"
          primaryHref="/auth/signup?redirect=/tools/spr-calculator&src=spr-calc"
          secondaryLabel="Sign In"
          secondaryHref="/auth/login?redirect=/tools/spr-calculator"
        />

        <FaqSection faqs={SPR_CALCULATOR_FAQS} />

        <CitationBacklinkBox
          title="Poker Stack-To-Pot Ratio (SPR) & Geometric Bet Sizing Calculator"
          canonicalUrl={canonicalUrl}
          badgeType="gto"
          badgeLabel="Postflop Geometric Solver"
          badgeValue="SPR & Multi-Street Bet Sizing"
          summary="Interactive Stack-To-Pot Ratio (SPR) And Multi-Street Geometric Bet Sizing Calculator For 1-Street, 2-Street, And 3-Street All-In Progressions."
          slug="spr-calculator"
        />

        <AiPromptLauncher
          title="Poker Stack-To-Pot Ratio (SPR) & Geometric Bet Sizing Calculator"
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
    const { renderSprCalculatorMarkdown } = await import('../../src/lib/seo/markdownIngestion.mjs');
    const mdContent = renderSprCalculatorMarkdown(parseSprQuery(query || {}));
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.write(mdContent);
    res.end();
    return { props: {} };
  }

  setPublicSeoHtmlCache(res);
  return {
    props: {
      initialPot: parseSprQuery(query || {}).pot,
      initialEffectiveStack: parseSprQuery(query || {}).stack,
    },
  };
}
