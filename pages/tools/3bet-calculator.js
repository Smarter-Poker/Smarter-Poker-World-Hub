/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  GTO PREFLOP 3-BET, 4-BET, SQUEEZE & MINIMUM DEFENSE CALCULATOR
 *  (/tools/3bet-calculator)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Interactive In-Position (IP) and Out-Of-Position (OOP) 3-bet, squeeze, 4-bet,
 * and Minimum Defense Frequency (MDF) solver at /tools/3bet-calculator.
 *
 * House style: Title Case, zero em dashes, #SmarterCasinoRealism theme.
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
  THREE_BET_DEFAULTS,
  THREE_BET_MODEL_LINE,
  normalizePosition,
  solveThreeBetSpot,
  threeBetBenchmarkRows,
  toNumber,
} from '../../src/lib/poker/tools/3bet-calculator.mjs';

// Generated from the shared module. Only the scenario inputs are written down.
const THREE_BET_BENCHMARK_TABLE = threeBetBenchmarkRows();

const THREE_BET_CALCULATOR_FAQS = [
  {
    question: 'What Is The Standard 3-Bet Size In Position Vs Out Of Position?',
    answer:
      'At 100 Big Blinds Effective Depth, The Standard Sizing Rule Is 3.0x The Open Size When In Position (For Example, 7.5 BB Against A 2.5 BB Open) And 4.0x The Open Size When Out Of Position In The Blinds (10.0 BB Against A 2.5 BB Open). This Is A Widely Used Convention, Not Solver Output.',
  },
  {
    question: 'How Much Should You Add To A 3-Bet Squeeze For Each Caller?',
    answer:
      'Under The Standard Sizing Rule, Add 1.0x The Original Open Raise Size For Every Cold-Caller In Between, Plus An Extra 0.5x At 140 Big Blinds Or Deeper. Against A 2.5 BB Open And 1 Caller, Squeeze To 10.0 BB In Position (4x) Or 12.5 BB From The Blinds (5x).',
  },
  {
    question: 'What Is The Standard 4-Bet Size In 100BB No-Limit Hold\'em?',
    answer:
      'This Calculator Uses A Standard Sizing Rule: 2.15x The 3-Bet Size When In Position Facing An Out-Of-Position 3-Bet, 2.45x When Out Of Position Facing An In-Position 3-Bet, And All-In Whenever That 4-Bet Would Reach 36% Of The Effective Stack. It Is A Convention, Not Solver Output.',
  },
];

export default function ThreeBetCalculatorPage({
  initialOpenSizeBb = 2.5,
  initialCallersBetween = 0,
  initialEffectiveStackBb = 100,
  initialPosition = 'IP',
}) {
  const [openSizeBb, setOpenSizeBb] = useState(initialOpenSizeBb);
  const [callersBetween, setCallersBetween] = useState(initialCallersBetween);
  const [effectiveStackBb, setEffectiveStackBb] = useState(initialEffectiveStackBb);
  const [position, setPosition] = useState(initialPosition);
  const [activePresetId, setActivePresetId] = useState('ip-vs-2.5');

  const THREE_BET_PRESETS = [
    {
      id: 'ip-vs-2.5',
      label: '100BB IP 3-Bet Vs 2.5BB Open (7.5BB)',
      values: { open: 2.5, callers: 0, stack: 100, pos: 'IP' },
    },
    {
      id: 'oop-vs-2.5',
      label: '100BB OOP Blind 3-Bet Vs 2.5BB Open (10BB)',
      values: { open: 2.5, callers: 0, stack: 100, pos: 'OOP' },
    },
    {
      id: 'oop-squeeze-1',
      label: '100BB OOP Squeeze Vs 2.5BB + 1 Caller (12.5BB)',
      values: { open: 2.5, callers: 1, stack: 100, pos: 'OOP' },
    },
    {
      id: 'live-deep-squeeze',
      label: '150BB Live IP Squeeze Vs 4BB + 2 Callers (22BB)',
      values: { open: 4.0, callers: 2, stack: 150, pos: 'IP' },
    },
  ];

  const handleSelectPreset = (preset) => {
    setActivePresetId(preset.id);
    setOpenSizeBb(preset.values.open);
    setCallersBetween(preset.values.callers);
    setEffectiveStackBb(preset.values.stack);
    setPosition(preset.values.pos);
  };

  useSolvedSpotUrlSync(
    { open: openSizeBb, callers: callersBetween, stack: effectiveStackBb, pos: position },
    {
      open: (v) => setOpenSizeBb(Math.max(2.0, Math.min(15.0, toNumber(v, THREE_BET_DEFAULTS.open)))),
      callers: (v) => setCallersBetween(Math.max(0, Math.min(7, Math.round(toNumber(v, THREE_BET_DEFAULTS.callers))))),
      stack: (v) => setEffectiveStackBb(Math.max(15, Math.min(500, toNumber(v, THREE_BET_DEFAULTS.stack)))),
      pos: (v) => setPosition(normalizePosition(v)),
    }
  );

  const metrics = useMemo(() => {
    const spot = solveThreeBetSpot({
      open: openSizeBb,
      callers: callersBetween,
      stack: effectiveStackBb,
      pos: position,
    });

    return {
      safeOpen: spot.open.toFixed(1),
      safeCallers: spot.callers,
      safeStack: spot.stack.toFixed(0),
      isIp: spot.isIp,
      baseMultiplier: spot.ruleMultiplier.toFixed(1),
      recommendedThreeBetBb: spot.threeBetBb.toFixed(1),
      callNeededByOpener: spot.callNeededByOpener.toFixed(1),
      potAfterOpenerCalls: spot.potAfterOpenerCalls.toFixed(1),
      potOddsOfferedPct: spot.potOddsOfferedPct.toFixed(1),
      villainFoldEquityBreakEvenPct: spot.breakEvenFoldEquityPct.toFixed(1),
      villainMdfPct: spot.villainMdfPct.toFixed(1),
      optimalFourBetBb: spot.fourBetBb.toFixed(1),
      isFourBetAllIn: spot.isFourBetAllIn,
      flopPotIfCalled: spot.flopPotIfCalled.toFixed(1),
      flopSprIfCalled: spot.flopSprIfCalled.toFixed(2),
      valueToBluffRatio: spot.valueToBluffGuideline,
    };
  }, [openSizeBb, callersBetween, effectiveStackBb, position]);

  const canonicalPath = '/tools/3bet-calculator';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageTitle = 'GTO 3-Bet, 4-Bet, Squeeze & MDF Sizing Calculator';
  const pageDesc =
    'Calculate Standard In-Position (IP) And Out-Of-Position (OOP) 3-Bet, Multiway Squeeze, And 4-Bet Sizes In Big Blinds With Minimum Defense Frequency (MDF) And Resulting Flop SPR.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: 'Smarter.Poker GTO 3-Bet, 4-Bet & Minimum Defense Calculator',
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'GTO Preflop 3-Bet & 4-Bet Sizing Calculator',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools'],
        ['3-Bet & 4-Bet Sizing Calculator', canonicalPath],
      ],
      faqs: THREE_BET_CALCULATOR_FAQS,
      howTo: {
        name: 'How To Calculate Standard 3-Bet, Squeeze, And 4-Bet Sizes',
        description: pageDesc,
        steps: [
          {
            name: 'Select Open Raise Size And Number Of Cold-Callers',
            text: 'Enter Villain\'s Open Size In Big Blinds (2.0 BB To 6.0 BB) And Any Callers In Between.',
          },
          {
            name: 'Toggle In-Position (IP) Or Out-Of-Position (OOP) And Stack Depth',
            text: 'Specify Whether You Will Act Last Postflop (IP) Or First From The Blinds (OOP).',
          },
          {
            name: 'Read The Standard Rule 3-Bet, Villain MDF, And 4-Bet Counter-Size',
            text: 'Apply The Standard Rule 3-Bet Size, The Computed MDF And Flop SPR, And The Value-To-Bluff Guideline.',
          },
        ],
      },
    });
  }, [pageDesc]);

  const directAnswer = (
    <p className="sd-tool-lead">
      <strong>Direct Answer:</strong> At 100BB Stack Depth, The Standard 3-Bet Sizing Rule Is <strong>3.0x The Open Size In Position (IP)</strong> And <strong>4.0x The Open Size Out Of Position (OOP)</strong>, Adding <strong>+1.0x Per Cold-Caller</strong> For Multiway Squeezes. When Facing A 3-Bet, The Standard 4-Bet Rule Is <strong>2.15x In Position</strong> And <strong>2.45x Out Of Position</strong>. These Sizes Are A Convention; The Fold Equity, MDF, Pot Odds And SPR Shown For Them Are Exact Arithmetic.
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
        slug="3bet-calculator"
        crumb="3-Bet & 4-Bet Sizing Calculator"
        heading="GTO Preflop 3-Bet, Squeeze, 4-Bet & Minimum Defense Calculator"
        helpAnswer={directAnswer}
        faqs={THREE_BET_CALCULATOR_FAQS}
        intro={directAnswer}
      >
        <CalculatorShareAndPresets
          toolTitle="GTO 3-Bet, 4-Bet & Squeeze Sizing Calculator"
          toolPath={canonicalPath}
          summaryText={`${metrics.safeStack}BB ${position} Vs ${metrics.safeOpen}BB Open (+${metrics.safeCallers} Callers): Standard Rule 3-Bet = ${metrics.recommendedThreeBetBb}BB (${metrics.baseMultiplier}x) | Villain MDF = ${metrics.villainMdfPct}% | Standard Rule 4-Bet = ${metrics.optimalFourBetBb}BB | Flop SPR = ${metrics.flopSprIfCalled}`}
          presets={THREE_BET_PRESETS}
          onSelectPreset={handleSelectPreset}
          activePresetId={activePresetId}
        />

        {/* Interactive 3-Bet / 4-Bet Solver */}
        <section aria-label="Interactive 3-Bet And 4-Bet Calculator" className="sd-panel sd-tool-panel">
          <h2 className="sd-section-title">
            Interactive 3-Bet, Squeeze &amp; 4-Bet Sizing Calculator
          </h2>

          <div className="sd-tool-fields">
            <label className="sd-field">
              <span className="sd-field-label">Original Open Raise Size (BB)</span>
              <input
                className="sd-input"
                type="number"
                inputMode="decimal"
                min="2.0"
                max="15.0"
                step="0.5"
                value={openSizeBb}
                onChange={(e) => setOpenSizeBb(e.target.value)}
              />
            </label>
            <label className="sd-field">
              <span className="sd-field-label">Cold-Callers In Between</span>
              <input
                className="sd-input"
                type="number"
                inputMode="numeric"
                min="0"
                max="7"
                step="1"
                value={callersBetween}
                onChange={(e) => setCallersBetween(e.target.value)}
              />
            </label>
            <label className="sd-field">
              <span className="sd-field-label">Effective Stack Depth (BB)</span>
              <input
                className="sd-input"
                type="number"
                inputMode="decimal"
                min="15"
                max="500"
                step="5"
                value={effectiveStackBb}
                onChange={(e) => setEffectiveStackBb(e.target.value)}
              />
            </label>
            <label className="sd-field">
              <span className="sd-field-label">Hero Postflop Position</span>
              <select className="sd-select" value={position} onChange={(e) => setPosition(e.target.value)}>
                <option value="IP">In Position (BTN / CO / HJ)</option>
                <option value="OOP">Out Of Position (SB / BB)</option>
              </select>
            </label>
          </div>

          {/* KPI Output Grid */}
          <div className="sd-tool-metrics">
            <div className="sd-metric">
              <span className="sd-metric-label">
                Standard Sizing Rule {metrics.safeCallers > 0 ? 'Squeeze' : '3-Bet'} ({metrics.baseMultiplier}x)
              </span>
              <span className="sd-metric-value sd-emphasis">{metrics.recommendedThreeBetBb}<span className="sd-metric-unit">BB</span></span>
              <span className="sd-metric-note">Flop Pot: {metrics.flopPotIfCalled} BB · Flop SPR: {metrics.flopSprIfCalled}</span>
            </div>
            <div className="sd-metric">
              <span className="sd-metric-label">Pot Odds Offered To Opener</span>
              <span className="sd-metric-value">{metrics.potOddsOfferedPct}<span className="sd-metric-unit">%</span></span>
              <span className="sd-metric-note">Opener Calls {metrics.callNeededByOpener} BB Into A Final Pot Of {metrics.potAfterOpenerCalls} BB</span>
            </div>
            <div className="sd-metric">
              <span className="sd-metric-label">Villain Minimum Defense (MDF)</span>
              <span className="sd-metric-value sd-emphasis">{metrics.villainMdfPct}<span className="sd-metric-unit">%</span></span>
              <span className="sd-metric-note">Break-Even Bluff Fold %: {metrics.villainFoldEquityBreakEvenPct}%</span>
            </div>
            <div className="sd-metric">
              <span className="sd-metric-label">Villain Standard Rule 4-Bet</span>
              <span className="sd-metric-value">{metrics.optimalFourBetBb}<span className="sd-metric-unit">BB</span></span>
              <span className="sd-metric-note">
                {metrics.isFourBetAllIn ? 'All-In: The Rule Size Reaches 36% Of The Stack' : `Guideline: ${metrics.valueToBluffRatio}`}
              </span>
            </div>
          </div>
          <p className="sd-tool-note">
            {THREE_BET_MODEL_LINE}
          </p>
        </section>

        <SmarterCalculatorSaveBar
          toolSlug="3bet-calculator"
          toolName="3-Bet, 4-Bet & Squeeze Calculator"
          eyebrow="Free Preflop Cloud Sync"
          title="Save This 3-Bet & Squeeze Sizing Spot Free"
          description="Sync 3-Bet Multipliers, Villain MDF Thresholds & Optimal 4-Bet Sizings Across Phone & Desktop."
          ctaLabel="Save 3-Bet Spot Free"
          summaryText={`${metrics.safeStack}BB ${position} Vs ${metrics.safeOpen}BB Open (+${metrics.safeCallers} Callers): Standard Rule 3-Bet = ${metrics.recommendedThreeBetBb}BB (${metrics.baseMultiplier}x) | Villain MDF = ${metrics.villainMdfPct}% | Standard Rule 4-Bet = ${metrics.optimalFourBetBb}BB | Flop SPR = ${metrics.flopSprIfCalled}`}
          redirectPath={canonicalPath}
        />
        <SmarterAccountUnlockGate
          variant="calculator-pro"
          context="tools-3bet-calculator"
          redirectPath={canonicalPath}
        />

        {/* Reference Table */}
        <section className="sd-panel sd-tool-panel">
          <h2 className="sd-section-title">
            3-Bet, Squeeze &amp; 4-Bet Sizing Reference Matrix
          </h2>
          <div className="sd-tool-table-frame">
            <table className="sd-tool-table sd-stack">
              <caption>
                Standard Sizing Rule Multipliers With Computed Pot Odds, Minimum Defense Frequencies, And 4-Bet Counters
              </caption>
              <thead>
                <tr>
                  <th scope="col">Preflop Configuration</th>
                  <th scope="col">Standard Sizing Rule</th>
                  <th scope="col">Pot Odds Offered</th>
                  <th scope="col">Villain MDF</th>
                  <th scope="col">Standard Rule 4-Bet Counter</th>
                  <th scope="col">Value : Bluff Guideline</th>
                </tr>
              </thead>
              <tbody>
                {THREE_BET_BENCHMARK_TABLE.map((row) => (
                  <tr key={row.scenario}>
                    <td className="sd-cell-head" data-label="Preflop Configuration">{row.scenario}</td>
                    <td className="sd-cell-emphasis" data-label="Standard Sizing Rule">{row.sizingRule}</td>
                    <td className="sd-cell-value" data-label="Pot Odds Offered">{row.potOddsOffered}</td>
                    <td className="sd-cell-value" data-label="Villain MDF">{row.villainMdf}</td>
                    <td data-label="Standard Rule 4-Bet Counter">{row.fourBetCounter}</td>
                    <td data-label="Value : Bluff Guideline">{row.valueToBluffGuideline}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Cross-Links */}
        <section className="sd-panel sd-tool-related">
          <h2 className="sd-section-title">
            Related Smarter.Poker Preflop Range &amp; GTO Calculators
          </h2>
          <div className="sd-tool-links">
            <Link href="/tools/preflop-ranges" className="sd-button sd-primary">
              13x13 GTO Preflop Range Matrix
            </Link>
            <Link href="/tools/spr-calculator" className="sd-button">
              SPR &amp; Geometric Bet Calculator
            </Link>
            <Link href="/tools/pot-odds-calculator" className="sd-button">
              Pot Odds &amp; MDF Calculator
            </Link>
            <Link href="/tools/push-fold-calculator" className="sd-button">
              Short-Stack Push/Fold Charts
            </Link>
            <Link href="/tools" className="sd-button">
              All Poker Calculators
            </Link>
          </div>
        </section>

        <SmarterConversionCta
          compact
          eyebrow="Free Smarter.Poker Account"
          title="Save Your 3-Bet & 4-Bet Spots & Drill GTO Ranges Free"
          description="Bookmark Preflop 3-Bet, Squeeze, And MDF Calculations And Practice 107 Free GTO Training Games."
          primaryLabel="Create Free Account"
          primaryHref="/auth/signup?redirect=/tools/3bet-calculator&src=3bet-calc"
          secondaryLabel="Sign In"
          secondaryHref="/auth/login?redirect=/tools/3bet-calculator"
        />

        <FaqSection faqs={THREE_BET_CALCULATOR_FAQS} />

        <CitationBacklinkBox
          title="GTO Preflop 3-Bet, Squeeze, 4-Bet & Minimum Defense Calculator"
          canonicalUrl={canonicalUrl}
          badgeType="gto"
          badgeLabel="Preflop Sizing Calculator"
          badgeValue="3-Bet, Squeeze & 4-Bet Sizing"
          summary="Interactive GTO Preflop 3-Bet, Multiway Squeeze, 4-Bet, And Minimum Defense Frequency (MDF) Calculator."
          slug="3bet-calculator"
        />

        <AiPromptLauncher
          title="GTO Preflop 3-Bet, Squeeze, 4-Bet & Minimum Defense Calculator"
          canonicalUrl={canonicalUrl}
          markdownUrl={`${canonicalUrl}.md`}
        />
      </ToolPageShell>
    </>
  );
}

export async function getServerSideProps({ req, res, query }) {
  const accept = req?.headers?.accept || '';
  const isMarkdownRequested =
    accept.includes('text/markdown') ||
    query?.format === 'md' ||
    query?.format === 'markdown' ||
    req?.url?.includes('format=md');

  if (isMarkdownRequested) {
    const { renderThreeBetCalculatorMarkdown } = await import('../../src/lib/seo/markdownIngestion.mjs');
    const mdContent = renderThreeBetCalculatorMarkdown({
      open: query?.open ?? query?.openSize ?? query?.openSizeBb,
      callers: query?.callers,
      pos: query?.pos ?? query?.position,
      stack: query?.stack ?? query?.effectiveStackBb,
      threeBetSize: query?.threeBetSize,
    });
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.write(mdContent);
    res.end();
    return { props: {} };
  }

  setPublicSeoHtmlCache(res);
  return {
    props: {
      initialOpenSizeBb: Math.max(2.0, Math.min(15.0, toNumber(query?.open ?? query?.openSize ?? query?.openSizeBb, THREE_BET_DEFAULTS.open))),
      initialCallersBetween: Math.max(0, Math.min(7, Math.round(toNumber(query?.callers, THREE_BET_DEFAULTS.callers)))),
      initialEffectiveStackBb: Math.max(15, Math.min(500, toNumber(query?.stack ?? query?.effectiveStackBb, THREE_BET_DEFAULTS.stack))),
      initialPosition: normalizePosition(query?.pos ?? query?.position),
    },
  };
}
