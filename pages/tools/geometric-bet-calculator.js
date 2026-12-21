/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  GTO GEOMETRIC BET-SIZING & OVERBET PLANNER (/tools/geometric-bet-calculator)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Computes exact mathematical geometric pot-fraction g = (((2S + P)/P)^(1/n) - 1) / 2
 * so the exact same % of the pot is bet on every street to put the last chip
 * all-in on the river. Displays street-by-street table plus comparison vs
 * standard 33% / 75% / Jam line.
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
import ToolPageShell from '../../src/components/tools/ToolPageShell';
import r5 from '../../src/components/tools/ToolPagesR5.module.css';
import { hubProductSchema } from '../../src/lib/seo/hubPageSchema';
import { useSolvedSpotUrlSync } from '../../src/lib/seo/solvedSpotEngine';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import {
  GEOMETRIC_DEFAULTS,
  GEOMETRIC_METHOD_LINE,
  GEOMETRIC_MIN_POT,
  GEOMETRIC_MODES,
  parseAmount,
  solveGeometric,
} from '../../src/lib/poker/tools/geometric-bet-calculator.mjs';

const GEOMETRIC_PRESETS = [
  {
    id: 'preset_srp_100bb_3e',
    label: '100BB Single-Raised Pot (Pot 6.5BB, Stack 97BB, 3 Streets)',
    potSize: 6.5,
    effectiveStack: 97,
    streetMode: '3e',
  },
  {
    id: 'preset_3bp_100bb_3e',
    label: '100BB 3-Bet Pot (Pot 20.5BB, Stack 90BB, 3 Streets)',
    potSize: 20.5,
    effectiveStack: 90,
    streetMode: '3e',
  },
  {
    id: 'preset_turn_2e_overbet',
    label: 'Flop Check-Through -> Turn/River 2e Polarized Overbet',
    potSize: 6.5,
    effectiveStack: 97,
    streetMode: 'check_2e',
  },
  {
    id: 'preset_deep_200bb_3e',
    label: '200BB Deep Cash Pot (Pot 10BB, Stack 195BB, 3 Streets)',
    potSize: 10,
    effectiveStack: 195,
    streetMode: '3e',
  },
];

const GEOMETRIC_FAQS = [
  {
    question: 'What Is The Exact Mathematical Formula For GTO Geometric Bet Sizing?',
    answer:
      'Given Current Pot P, Effective Remaining Stack S, And Number Of Betting Streets n, The Constant Pot-Fraction Bet Size g Equals (((2S + P) / P)^(1 / n) - 1) / 2. Because Each Called Bet Multiplies The Pot By (1 + 2g), Betting g On All n Streets Grows The Final River Pot To Exactly P + 2S.',
  },
  {
    question: 'When Do GTO Solvers Prefer A 2-Street Geometric Overbet (2e) Over A 3-Street Barrel (3e)?',
    answer:
      'When The Flop Checks Through Or When You Hold A Small Flop C-Bet Followed By A Blank Turn That Locks In Your Nut Advantage, Switching To A 2-Street Geometric Overbet (Often 115% To 160% Of The Pot On Both Turn And River) Maximizes Value Extraction And Forces Maximum Indifference.',
  },
  {
    question: 'Why Is Geometric Sizing Superior To Betting 50% On The Flop And Shoving 250% On The River?',
    answer:
      'If You Bet Too Small On Early Streets And Are Forced To Jam 2.5x Pot On The River, Your Opponent Minimum Defense Frequency (MDF) Drops Below 30% On The River, Allowing Them To Call Cheaply On Early Streets And Fold Effortlessly On The River.',
  },
];

export default function GeometricBetCalculatorPage() {
  const router = useRouter();
  const [potSize, setPotSize] = useState(6.5);
  const [effectiveStack, setEffectiveStack] = useState(97);
  const [streetMode, setStreetMode] = useState('3e');
  const [activePresetId, setActivePresetId] = useState('preset_srp_100bb_3e');

  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        router.push('/search');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [router]);

  useEffect(() => {
    if (!router.isReady) return;
    const q = router.query;
    if (q.pot !== undefined) setPotSize(Math.max(GEOMETRIC_MIN_POT, parseAmount(q.pot, GEOMETRIC_DEFAULTS.pot)));
    if (q.stack !== undefined) setEffectiveStack(Math.max(0, parseAmount(q.stack, GEOMETRIC_DEFAULTS.stack)));
    if (GEOMETRIC_MODES.includes(q.mode)) setStreetMode(q.mode);
  }, [router.isReady, router.query]);

  useSolvedSpotUrlSync({
    pot: potSize,
    stack: effectiveStack,
    mode: streetMode,
  });

  const handleSelectPreset = (preset) => {
    setActivePresetId(preset.id);
    setPotSize(preset.potSize);
    setEffectiveStack(preset.effectiveStack);
    setStreetMode(preset.streetMode);
    if (router.isReady) {
      router.replace(
        {
          pathname: '/tools/geometric-bet-calculator',
          query: {
            pot: preset.potSize,
            stack: preset.effectiveStack,
            mode: preset.streetMode,
          },
        },
        undefined,
        { shallow: true }
      );
    }
  };

  const metrics = useMemo(() => {
    const r = solveGeometric({ pot: potSize, stack: effectiveStack, mode: streetMode });
    const gPct = r.fraction * 100;
    return {
      P: r.pot,
      S: r.stack,
      n: r.streets,
      spr: r.spr.toFixed(2),
      gPct: gPct.toFixed(1),
      mdfPerStreetPct: (r.mdf * 100).toFixed(1),
      alphaPct: (r.alpha * 100).toFixed(1),
      bluffSharePct: (r.bluffShare * 100).toFixed(1),
      rows: r.rows.map((row) => ({
        street: row.street,
        potBefore: row.potBefore.toFixed(1),
        betPct: `${(row.betFraction * 100).toFixed(1)}%`,
        betAmt: row.bet.toFixed(1),
        potAfterCall: row.potAfterCall.toFixed(1),
        remainingStack: row.remainingStack.toFixed(1),
      })),
      stdFlopBet: r.standardLine.flopBet.toFixed(1),
      stdTurnBet: r.standardLine.turnBet.toFixed(1),
      stdRiverBet: r.standardLine.riverBet.toFixed(1),
      stdRiverPct: (r.standardLine.riverBetFractionOfPot * 100).toFixed(0),
    };
  }, [potSize, effectiveStack, streetMode]);

  const canonicalPath = '/tools/geometric-bet-calculator';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageDesc =
    'Calculate Exact 2-Street (2e) And 3-Street (3e) GTO Geometric Bet Sizing Percentages, Street-By-Street Pot Growth, And Overbet Commitment Plans.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: 'GTO Geometric Bet Sizing Calculator',
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'GTO Geometric Bet Sizing & Overbet Solver',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools'],
        ['GTO Geometric Bet Sizing Calculator', canonicalPath],
      ],
      faqs: GEOMETRIC_FAQS,
      howTo: {
        name: 'How To Calculate 2-Street And 3-Street Geometric Bet Sizing',
        description: pageDesc,
        steps: [
          {
            name: 'Enter Current Pot Size And Remaining Effective Stack',
            text: 'Input The Starting Pot Size And Effective Stack In Big Blinds Or Dollars.',
          },
          {
            name: 'Choose 2-Street (2e) Or 3-Street (3e) Geometric Commitment',
            text: 'Select Whether You Want To Put The Remaining Stack All-In Across Two Streets Or Three Streets.',
          },
          {
            name: 'Review Exact Geometric Percentage And Street-By-Street Bet Plan',
            text: 'Apply The Constant Pot Percentage G, Required Villain MDF, Balanced Bluff Share And Break-Even Fold Frequency For That Bet Size.',
          },
        ],
      },
    });
  }, [pageDesc]);

  const summaryText = `Pot ${metrics.P}BB, Stack ${metrics.S}BB (SPR ${metrics.spr}): ${metrics.n}-Street Geometric Sizing = ${metrics.gPct}% Of Pot Per Street | Villain MDF Per Street = ${metrics.mdfPerStreetPct}% | Balanced Bluff Share Of Betting Range = ${metrics.bluffSharePct}% | Break-Even Fold Frequency (Alpha) = ${metrics.alphaPct}%`;

  const directAnswer = (
    <p className="sd-tool-lead">
      <strong>Direct Answer:</strong> The Exact Geometric Pot Fraction <strong>G = (((2S + P) / P)<sup>1/N</sup> - 1) / 2</strong> Computes The Constant Percentage Of The Pot You Must Bet Across <strong>N Streets</strong> So Your Final Chip Goes All-In On The River Without An Awkward Over-Shove Or Under-Bet.
    </p>
  );

  return (
    <>
      <SEOHead
        title="GTO Geometric Bet Sizing Calculator"
        description={pageDesc}
        canonical={canonicalPath}
        jsonLd={schema}
      />

      <ToolPageShell
        slug="geometric-bet-calculator"
        crumb="GTO Geometric Bet Sizing Calculator"
        heading="GTO Geometric Bet-Sizing & Overbet Planner (2e / 3e)"
        helpAnswer={directAnswer}
        faqs={GEOMETRIC_FAQS}
        intro={(
          <>
            {directAnswer}
            <div className={r5.searchRow}>
              <Link href="/search" className="sd-button">
                Press Cmd+K To Search All 400+ Tools &amp; Guides
              </Link>
            </div>
          </>
        )}
      >
        <CalculatorShareAndPresets
          toolTitle="GTO Geometric Bet Sizing Calculator"
          toolPath={canonicalPath}
          summaryText={summaryText}
          presets={GEOMETRIC_PRESETS}
          onSelectPreset={handleSelectPreset}
          activePresetId={activePresetId}
        />

        <section aria-label="Interactive GTO Geometric Bet Sizing Solver" className="sd-panel sd-tool-panel">
          <h2 className="sd-section-title">
            Enter Current Pot, Remaining Effective Stack &amp; Street Plan
          </h2>

          <div className="sd-tool-fields">
            <label className="sd-field">
              <span className="sd-field-label">Current Pot Size (BB Or $)</span>
              <input
                className="sd-input"
                type="number"
                inputMode="decimal"
                min="0.5"
                step="0.5"
                value={potSize}
                onChange={(e) => setPotSize(e.target.value)}
              />
            </label>
            <label className="sd-field">
              <span className="sd-field-label">Effective Remaining Stack (BB Or $)</span>
              <input
                className="sd-input"
                type="number"
                inputMode="decimal"
                min="1"
                step="1"
                value={effectiveStack}
                onChange={(e) => setEffectiveStack(e.target.value)}
              />
            </label>
            <label className="sd-field">
              <span className="sd-field-label">Streets Remaining To Get All-In</span>
              <select className="sd-select" value={streetMode} onChange={(e) => setStreetMode(e.target.value)}>
                <option value="3e">3 Streets: Flop-Turn-River (3e)</option>
                <option value="2e">2 Streets: Turn-River (2e)</option>
                <option value="check_2e">Flop Check -&gt; Turn/River 2e Overbet</option>
              </select>
            </label>
          </div>

          <div className="sd-tool-metrics">
            <div className="sd-metric">
              <span className="sd-metric-label">Constant Geometric Sizing (G)</span>
              <span className="sd-metric-value sd-emphasis">{metrics.gPct}<span className="sd-metric-unit">% Of Pot</span></span>
              <span className="sd-metric-note">Bet {metrics.gPct}% Across {metrics.n} Streets (SPR = {metrics.spr})</span>
            </div>
            <div className="sd-metric">
              <span className="sd-metric-label">Villain MDF Per Street</span>
              <span className="sd-metric-value">{metrics.mdfPerStreetPct}<span className="sd-metric-unit">% MDF</span></span>
              <span className="sd-metric-note">
                Balanced Bluff Share Of Betting Range: {metrics.bluffSharePct}% · Break-Even Fold Frequency (Alpha): {metrics.alphaPct}%
              </span>
            </div>
            <div className="sd-metric">
              <span className="sd-metric-label">Vs Standard 33% / 75% / Jam Line</span>
              <span className="sd-metric-value sd-metric-status">River Jam = {metrics.stdRiverPct}% Pot</span>
              <span className="sd-metric-note">
                33% ({metrics.stdFlopBet}) -&gt; 75% ({metrics.stdTurnBet}) -&gt; Jam ({metrics.stdRiverBet})
              </span>
            </div>
          </div>

          <div className="sd-tool-table-frame">
            <table className="sd-tool-table sd-stack">
              <caption>
                Street-By-Street Geometric Pot Growth And Remaining Stack Progression. {GEOMETRIC_METHOD_LINE}
              </caption>
              <thead>
                <tr>
                  <th scope="col">Betting Street</th>
                  <th scope="col">Pot Before Bet</th>
                  <th scope="col">Geometric %</th>
                  <th scope="col">Exact Bet Size</th>
                  <th scope="col">Pot After Call</th>
                  <th scope="col">Remaining Stack</th>
                </tr>
              </thead>
              <tbody>
                {metrics.rows.map((r) => (
                  <tr key={r.street}>
                    <td className="sd-cell-head" data-label="Betting Street">{r.street}</td>
                    <td data-label="Pot Before Bet">{r.potBefore}</td>
                    <td className="sd-cell-value" data-label="Geometric %">{r.betPct}</td>
                    <td className="sd-cell-emphasis" data-label="Exact Bet Size">{r.betAmt}</td>
                    <td className="sd-cell-value" data-label="Pot After Call">{r.potAfterCall}</td>
                    <td data-label="Remaining Stack">{r.remainingStack}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <SmarterCalculatorSaveBar
          toolSlug="geometric-bet-calculator"
          toolName="GTO Geometric Bet Sizing Calculator"
          eyebrow="Free Sizing Cloud Sync"
          title="Save This Geometric Bet Sizing Tree Free"
          description="Sync Multi-Street Geometric Bet Percentages, SPR Trees & River All-In Ratios Across Devices."
          ctaLabel="Save Geo Tree Free"
          summaryText={summaryText}
          redirectPath={canonicalPath}
        />
        <SmarterAccountUnlockGate
          variant="calculator-pro"
          context="tools-geometric-bet-calculator"
          redirectPath={canonicalPath}
        />

        <SmarterConversionCta
          compact
          eyebrow="Free Smarter.Poker Account"
          title="Save Geometric Bet Trees & Drill Turn & River GTO Free"
          description="Bookmark 2e And 3e Overbet Sizing Plans And Practice Multi-Street Sizing In 107 Free GTO Games."
          primaryLabel="Create Free Account"
          primaryHref="/auth/signup?redirect=/tools/geometric-bet-calculator&src=geo-bet"
          secondaryLabel="Sign In"
          secondaryHref="/auth/login?redirect=/tools/geometric-bet-calculator"
        />

        <FaqSection faqs={GEOMETRIC_FAQS} />

        <CitationBacklinkBox
          title="GTO Geometric Bet Sizing Calculator"
          canonicalUrl={canonicalUrl}
          badgeType="gto"
          badgeLabel="Geometric 2e/3e Engine"
          badgeValue="Multi-Street Overbet Planner"
          summary="Calculates Exact 2-Street And 3-Street Geometric Bet Sizing Percentages And Street-By-Street Pot Progression."
          slug="geometric-bet-calculator"
        />

        <AiPromptLauncher
          title="GTO Geometric Bet Sizing Calculator"
          canonicalUrl={canonicalUrl}
          markdownUrl={`${canonicalUrl}.md`}
        />
      </ToolPageShell>
    </>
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
    const { renderHubToolMarkdown } = await import('../api/hub-tool-markdown');
    const md = renderHubToolMarkdown('/tools/geometric-bet-calculator', query);
    if (md) {
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('Vary', 'Accept');
      res.write(md);
      res.end();
      return { props: {} };
    }
  }
  setPublicSeoHtmlCache(res);
  return { props: {} };
}
