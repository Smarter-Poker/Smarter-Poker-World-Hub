/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  PLO WRAP, REDRAW & NUT-OUT ANALYZER (/tools/plo-outs-calculator)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Interactive Pot-Limit Omaha wrap, flush redraw, and nut-out analyzer computing
 * exact Turn-only, River-only, and Flop-to-River hit probabilities, enumerated
 * nut outs, and exact equity for the example hands. All math lives in
 * src/lib/poker/tools/plo-outs-calculator.mjs.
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
import r2 from '../../src/components/tools/ToolPagesR2.module.css';
import { hubProductSchema } from '../../src/lib/seo/hubPageSchema';
import { useSolvedSpotUrlSync } from '../../src/lib/seo/solvedSpotEngine';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import {
  ploWrapCatalog,
  solvePloOutsSpot,
  ploHitProbabilities,
  PLO_OUTS_METHOD_LINE,
} from '../../src/lib/poker/tools/plo-outs-calculator.mjs';
import { numberOr } from '../../src/lib/poker/tools/outs-calculator.mjs';

const pct1 = (p) => (p * 100).toFixed(1);

// Every count and percentage below is computed by the shared module from the
// example cards: out counts by dealing all 45 turn cards, equity by dealing
// all 820 turn-and-river runouts. Nothing is typed in.
const PLO_WRAP_TYPES = ploWrapCatalog().map((w) => ({
  id: w.id,
  label: w.label,
  defaultTotalOuts: w.totalOuts,
  defaultNutOuts: w.nutOuts,
  defaultDirtyOuts: w.dirtyOuts,
  exampleHand: w.exampleHand,
  tacticalNote: `Enumerated Card By Card: ${w.totalOuts} Outs (${w.nutOuts} Nut, ${w.dirtyOuts} Not The Nuts). Exact Flop Equity Against ${w.vsLabel} (${w.vsHand}) Is ${pct1(w.equityVsHand)}% Over All ${w.runouts} Turn And River Runouts, Compared With A ${pct1(w.flopToRiverHit)}% Chance Of Hitting.`,
}));

const wrapDefaults = (id) => PLO_WRAP_TYPES.find((w) => w.id === id);
const makePreset = (id, wrapType, label, potSize, betFacing) => ({
  id,
  label,
  wrapType,
  totalOuts: wrapDefaults(wrapType).defaultTotalOuts,
  nutOuts: wrapDefaults(wrapType).defaultNutOuts,
  potSize,
  betFacing,
});

const PLO_PRESETS = [
  makePreset('preset_20wrap', 'wrap20', '20-Out Mega Wrap On Rainbow Flop', 120, 120),
  makePreset('preset_ds_monster', 'dsFlushWrap', 'Wrap Plus Nut Flush Draw On Two-Tone Flop', 180, 180),
  makePreset('preset_13nut', 'wrap13', '13-Out Pure Nut Wrap Facing Pot Bet', 90, 90),
  makePreset('preset_set_redraw', 'topSetVsWrap', 'Top Set Drawing To A Full House', 250, 150),
];

const PLO_WRAP_BENCHMARK_TABLE = [
  (() => {
    const p = ploHitProbabilities(9);
    return {
      drawName: '9-Out Bare Flush Draw (Any Hand)',
      totalOuts: '9 Outs',
      turnHit: `${pct1(p.turn)}%`,
      flopToRiver: `${pct1(p.flopToRiver)}%`,
      vsTopSetAction: 'Depends On The Hands; Enter Both In The Odds Calculator',
    };
  })(),
  ...ploWrapCatalog().map((w) => ({
    drawName: `${w.label} (${w.exampleHand})`,
    totalOuts: `${w.totalOuts} Outs (${w.nutOuts} Nut / ${w.dirtyOuts} Not Nut)`,
    turnHit: `${pct1(w.turnHit)}%`,
    flopToRiver: `${pct1(w.flopToRiverHit)}%`,
    vsTopSetAction: `${pct1(w.equityVsHand)}% Vs ${w.vsLabel} (${w.vsHand})`,
  })),
];

const HIT_13 = pct1(ploHitProbabilities(13).flopToRiver);
const HIT_17 = pct1(ploHitProbabilities(17).flopToRiver);
const HIT_20 = pct1(ploHitProbabilities(20).flopToRiver);

const PLO_OUTS_FAQS = [
  {
    question: 'Why Do You Divide By 45 Unseen Cards On The Flop In Pot-Limit Omaha Instead Of 47?',
    answer:
      'In Pot-Limit Omaha You Hold 4 Hole Cards Plus 3 Flop Cards (7 Known Cards Out Of 52), Leaving Exactly 45 Unseen Cards On The Turn And 44 Unseen Cards On The River. That Slightly Increases The Per-Out Hit Percentage Compared To Texas Holdem.',
  },
  {
    question: 'What Is The Difference Between Nut Outs And Dirty Outs In A PLO Straight Wrap?',
    answer:
      'Nut Outs Give You The Unbeatable Highest Possible Straight Or Nut Flush. Dirty Outs Complete A Lower End Of A Straight Or Flush when A Two-Tone Flop Pairs Or Brings The Third Flush Card, Potentially Getting You Freerolled Or Quartered By A Higher Redraw.',
  },
  {
    question: 'How Many Outs Do You Need To Profitably Stack Off On The Flop Against A Pot-Sized Bet In PLO?',
    answer:
      `Calling A Pot-Sized All-In On The Flop Needs 33.3% Equity. Enumerated Over All 820 Runouts Against Top Set, The 13-Out Nut Wrap Example Has ${pct1(ploWrapCatalog()[0].equityVsHand)}% And The 20-Out Wrap Example Has ${pct1(ploWrapCatalog()[3].equityVsHand)}%, So Both Clear The Price. Equity Always Depends On The Two Exact Hands, Not On The Out Count Alone.`,
  },
];

export default function PloOutsCalculatorPage() {
  const router = useRouter();
  const [wrapType, setWrapType] = useState('wrap20');
  const [totalOuts, setTotalOuts] = useState(20);
  const [nutOuts, setNutOuts] = useState(wrapDefaults('wrap20').defaultNutOuts);
  const [potSize, setPotSize] = useState(120);
  const [betFacing, setBetFacing] = useState(120);
  const [activePresetId, setActivePresetId] = useState('preset_20wrap');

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
    if (q.wrap && PLO_WRAP_TYPES.some((w) => w.id === q.wrap)) {
      setWrapType(q.wrap);
    }
    if (q.outs !== undefined) setTotalOuts(Math.max(1, Math.min(30, numberOr(q.outs, 20))));
    if (q.nut !== undefined) setNutOuts(Math.max(0, Math.min(30, numberOr(q.nut, 0))));
    if (q.pot !== undefined) setPotSize(Math.max(1, numberOr(q.pot, 120)));
    if (q.bet !== undefined) setBetFacing(Math.max(0, numberOr(q.bet, 120)));
  }, [router.isReady, router.query]);

  useSolvedSpotUrlSync({
    wrap: wrapType,
    outs: totalOuts,
    nut: nutOuts,
    pot: potSize,
    bet: betFacing,
  });

  const handleSelectWrapType = (nextId) => {
    setWrapType(nextId);
    const found = PLO_WRAP_TYPES.find((w) => w.id === nextId);
    if (found) {
      setTotalOuts(found.defaultTotalOuts);
      setNutOuts(found.defaultNutOuts);
    }
  };

  const handleSelectPreset = (preset) => {
    setActivePresetId(preset.id);
    setWrapType(preset.wrapType);
    setTotalOuts(preset.totalOuts);
    setNutOuts(preset.nutOuts);
    setPotSize(preset.potSize);
    setBetFacing(preset.betFacing);
    if (router.isReady) {
      router.replace(
        {
          pathname: '/tools/plo-outs-calculator',
          query: {
            wrap: preset.wrapType,
            outs: preset.totalOuts,
            nut: preset.nutOuts,
            pot: preset.potSize,
            bet: preset.betFacing,
          },
        },
        undefined,
        { shallow: true }
      );
    }
  };

  const metrics = useMemo(() => {
    const r = solvePloOutsSpot({ outs: totalOuts, nutOuts, pot: potSize, bet: betFacing });
    const currentWrapObj = PLO_WRAP_TYPES.find((w) => w.id === wrapType) || PLO_WRAP_TYPES[0];
    const money = (x) => (Number.isFinite(x) ? `Up To $${x.toFixed(0)}` : 'Any Size');
    return {
      safeTotal: r.totalOuts,
      safeNut: r.nutOuts,
      dirtyOuts: r.dirtyOuts,
      safePot: r.pot,
      safeBet: r.bet,
      turnOnlyPct: pct1(r.turnHit),
      riverOnlyPct: pct1(r.riverHit),
      flopToRiverPct: pct1(r.flopToRiverHit),
      nutFlopToRiverPct: pct1(r.nutFlopToRiverHit),
      requiredCallEquityPct: pct1(r.required),
      maxCallOnNutOuts: money(r.maxCallOnNutOuts),
      maxCallOnAllOuts: money(r.maxCallOnAllOuts),
      isProfitableFlopCall: r.clearsOnNutOuts,
      verdictLabel:
        r.verdict === 'nut-outs-clear'
          ? 'Nut Outs Alone Clear The Price'
          : r.verdict === 'needs-dirty-outs'
            ? 'Clears Only If Non-Nut Outs Are Good'
            : 'Hit Rate Is Below The Price',
      currentWrapObj,
    };
  }, [wrapType, totalOuts, nutOuts, potSize, betFacing]);

  const canonicalPath = '/tools/plo-outs-calculator';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageDesc =
    'Calculate Exact Pot-Limit Omaha (PLO) 13-Out, 17-Out, And 20-Out Straight Wrap Hit Probabilities, Enumerated Nut Outs, Exact Equity Against Top Set, And All-In Call Thresholds.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: 'PLO Wrap And Nut-Out Calculator',
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'Pot-Limit Omaha Wrap & Draw Equity Analyzer',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools'],
        ['PLO Wrap & Nut-Out Calculator', canonicalPath],
      ],
      faqs: PLO_OUTS_FAQS,
      howTo: {
        name: 'How To Calculate PLO Straight Wrap Outs And Hit Probability',
        description: pageDesc,
        steps: [
          {
            name: 'Select Your PLO Straight Wrap Or Combo Draw Structure',
            text: 'Choose A 13-Out, 17-Out, Or 20-Out Wrap Preset Or Enter Custom Total And Nut Outs.',
          },
          {
            name: 'Enter Current Pot Size And Bet Facing You',
            text: 'Input The Flop Or Turn Pot And Villain Bet Size To Compute Required Pot-Odds Call Equity.',
          },
          {
            name: 'Compare Hit Probability Against The Price Of The Call',
            text: 'Check Next-Card And Flop-To-River Hit Rates For All Outs And For Nut Outs Only Against The Share Of The Pot An All-In Call Needs.',
          },
        ],
      },
    });
  }, [pageDesc]);

  const summaryText = `${metrics.currentWrapObj.label}: ${metrics.safeTotal} Total Outs (${metrics.safeNut} Nut Outs / ${metrics.dirtyOuts} Dirty Outs) | Turn Hit: ${metrics.turnOnlyPct}% | Flop-To-River Hit Probability: ${metrics.flopToRiverPct}% (Nut Outs Only ${metrics.nutFlopToRiverPct}%) | All-In Call Needs: ${metrics.requiredCallEquityPct}%`;

  const directAnswer = (
    <p className="sd-tool-lead">
      <strong>Direct Answer:</strong> In 4-Card Pot-Limit Omaha (PLO), You Hold 4 Hole Cards Plus 3 Flop Cards, Leaving Exactly <strong>45 Unseen Turn Cards</strong> And <strong>44 Unseen River Cards</strong>. A <strong>13-Out Classic Straight Wrap</strong> Hits By The River <strong>{HIT_13}%</strong> Of The Time, A <strong>17-Out Wrap</strong> Hits <strong>{HIT_17}%</strong>, And A <strong>20-Out Mega Wrap</strong> Hits <strong>{HIT_20}%</strong>. Hitting Is Not The Same As Winning: The Table Below Shows Exact Equity Against Top Set For Each Example Hand.
    </p>
  );

  return (
    <>
      <SEOHead
        title="PLO Wrap And Nut-Out Calculator"
        description={pageDesc}
        canonical={canonicalPath}
        jsonLd={schema}
      />

      <ToolPageShell
        slug="plo-outs-calculator"
        crumb="PLO Wrap & Nut-Out Calculator"
        heading="PLO Wrap, Redraw & Nut-Out Probability Analyzer"
        helpAnswer={directAnswer}
        faqs={PLO_OUTS_FAQS}
        intro={(
          <>
            {directAnswer}
            <div className="sd-tool-actions">
              <Link href="/search" className="sd-button">
                Press Cmd+K To Search All 400+ Tools &amp; Guides
              </Link>
            </div>
          </>
        )}
      >
        <CalculatorShareAndPresets
          toolTitle="PLO Wrap And Nut-Out Calculator"
          toolPath={canonicalPath}
          summaryText={summaryText}
          presets={PLO_PRESETS}
          onSelectPreset={handleSelectPreset}
          activePresetId={activePresetId}
        />

        <section
          aria-label="Interactive PLO Wrap & Nut-Out Solver"
          className="sd-panel sd-tool-panel"
        >
          <h2 className="sd-section-title">
            Configure PLO Wrap Archetype, Nut Outs &amp; Pot Commitment
          </h2>

          <div className="sd-tool-fields">
            <label className={'sd-field ' + r2.fullRow}>
              <span className="sd-field-label">PLO Wrap Or Draw Archetype</span>
              <select
                className="sd-select"
                value={wrapType}
                onChange={(e) => handleSelectWrapType(e.target.value)}
              >
                {PLO_WRAP_TYPES.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="sd-field">
              <span className="sd-field-label">Total Draw Outs (1 To 30)</span>
              <input
                className="sd-input"
                type="number"
                inputMode="numeric"
                min="1"
                max="30"
                value={totalOuts}
                onChange={(e) => setTotalOuts(e.target.value)}
              />
            </label>

            <label className="sd-field">
              <span className="sd-field-label">Clean Nut Outs (0 To Total)</span>
              <input
                className="sd-input"
                type="number"
                inputMode="numeric"
                min="0"
                max={totalOuts}
                value={nutOuts}
                onChange={(e) => setNutOuts(e.target.value)}
              />
            </label>

            <label className="sd-field">
              <span className="sd-field-label">Current Pot Before Bet ($)</span>
              <input
                className="sd-input"
                type="number"
                inputMode="decimal"
                min="1"
                step="10"
                value={potSize}
                onChange={(e) => setPotSize(e.target.value)}
              />
            </label>

            <label className="sd-field">
              <span className="sd-field-label">Opponent Bet Facing ($)</span>
              <input
                className="sd-input"
                type="number"
                inputMode="decimal"
                min="0"
                step="10"
                value={betFacing}
                onChange={(e) => setBetFacing(e.target.value)}
              />
            </label>
          </div>

          <div className="sd-tool-metrics">
            <div className="sd-metric">
              <span className="sd-metric-label">
                Turn-Only &amp; River-Only Hit %
              </span>
              <span className="sd-metric-value sd-emphasis">
                {metrics.turnOnlyPct}<span className="sd-metric-unit">%</span> / {metrics.riverOnlyPct}<span className="sd-metric-unit">%</span>
              </span>
              <span className="sd-metric-note">
                {metrics.safeTotal} Outs Out Of 45 Turn / 44 River Cards
              </span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">
                Flop-To-River Hit Probability
              </span>
              <span className="sd-metric-value">
                {metrics.flopToRiverPct}<span className="sd-metric-unit">%</span>
              </span>
              <span className="sd-metric-note">
                Counting Nut Outs Only: {metrics.nutFlopToRiverPct}%
              </span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">
                Nut Outs Vs Non-Nut Dirty Outs
              </span>
              <span className="sd-metric-value">
                {metrics.safeNut}<span className="sd-metric-unit">Nut</span> / {metrics.dirtyOuts}<span className="sd-metric-unit">Dirty</span>
              </span>
              <span className="sd-metric-note">
                Example: {metrics.currentWrapObj.exampleHand}
              </span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">
                Largest All-In Flop Call (Nut Outs Only)
              </span>
              <span className={'sd-metric-value ' + (metrics.isProfitableFlopCall ? r2.gain : r2.loss)}>
                {metrics.maxCallOnNutOuts}
              </span>
              <span className="sd-metric-note">
                Call Needs {metrics.requiredCallEquityPct}%: {metrics.verdictLabel}. Counting Every Out: {metrics.maxCallOnAllOuts}
              </span>
            </div>
          </div>

          <div className={r2.sub}>
            <p className={r2.subTitle}>
              Enumerated Example ({metrics.currentWrapObj.label})
            </p>
            <p>
              {metrics.currentWrapObj.tacticalNote}
            </p>
          </div>
          <p className="sd-tool-note">
            {PLO_OUTS_METHOD_LINE}
          </p>
        </section>

        <SmarterCalculatorSaveBar
          toolSlug="plo-outs-calculator"
          toolName="PLO Wrap & Nut-Out Calculator"
          eyebrow="Free PLO Draw Cloud Sync"
          title="Save This PLO Wrap & Nut-Out Spot Free"
          description="Store 13-Out To 20-Out PLO Wraps, Flush Combo Equities & Blocker-Adjusted Odds Free."
          ctaLabel="Save PLO Wrap Free"
          summaryText={summaryText}
          redirectPath={canonicalPath}
        />
        <SmarterAccountUnlockGate
          variant="calculator-pro"
          context="tools-plo-outs-calculator"
          redirectPath={canonicalPath}
        />

        <section className="sd-panel sd-tool-panel">
          <h2 className="sd-section-title">
            Pot-Limit Omaha Wrap &amp; Combo Draw Reference Matrix
          </h2>
          <div className="sd-tool-table-frame">
            <table className="sd-tool-table sd-stack">
              <caption>
                Hit Probabilities From The Hypergeometric Formula; Out Counts And Equity Enumerated From The Example Cards
              </caption>
              <thead>
                <tr>
                  <th scope="col">PLO Draw Archetype</th>
                  <th scope="col">Out Breakdown</th>
                  <th scope="col">Turn Hit %</th>
                  <th scope="col">Flop-To-River %</th>
                  <th scope="col">Exact Flop Equity (820 Runouts)</th>
                </tr>
              </thead>
              <tbody>
                {PLO_WRAP_BENCHMARK_TABLE.map((row) => (
                  <tr key={row.drawName}>
                    <td className="sd-cell-head" data-label="PLO Draw Archetype">{row.drawName}</td>
                    <td className="sd-cell-value" data-label="Out Breakdown">{row.totalOuts}</td>
                    <td className="sd-cell-value" data-label="Turn Hit %">{row.turnHit}</td>
                    <td className="sd-cell-emphasis" data-label="Flop-To-River %">{row.flopToRiver}</td>
                    <td data-label="Exact Flop Equity (820 Runouts)">{row.vsTopSetAction}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="sd-panel sd-tool-related">
          <h2 className="sd-section-title">
            Related Pot-Limit Omaha Tools &amp; Variance Research
          </h2>
          <div className="sd-tool-links">
            <Link href="/tools/plo-bet-calculator" className="sd-button sd-primary">
              PLO Pot-Limit Bet Sizing Calculator
            </Link>
            <Link href="/research/plo5-plo6-starting-hand-equity" className="sd-button">
              PLO5 And PLO6 Starting Hand Equity Tables
            </Link>
            <Link href="/research/pot-limit-omaha-plo4-plo5-plo6-equity-and-variance-study" className="sd-button">
              Study: PLO4 Vs PLO5 Vs PLO6 Equity &amp; Variance
            </Link>
            <Link href="/games/pot-limit-omaha-plo4" className="sd-button">
              Pot-Limit Omaha Strategy &amp; Rules Guide
            </Link>
            <Link href="/tools/poker-odds-calculator" className="sd-button">
              Multiway PLO4 / PLO5 / PLO6 Odds Calculator
            </Link>
          </div>
        </section>

        <SmarterConversionCta
          compact
          eyebrow="Free Smarter.Poker Account"
          title="Save PLO Wrap Probabilities & Study Omaha Equity Free"
          description="Bookmark 13-To-20 Out Wrap Math, Track PLO Sessions In Bankroll Manager, And Unlock 107 Free GTO Games."
          primaryLabel="Create Free Account"
          primaryHref="/auth/signup?redirect=/tools/plo-outs-calculator&src=plo-outs"
          secondaryLabel="Sign In"
          secondaryHref="/auth/login?redirect=/tools/plo-outs-calculator"
        />

        <FaqSection faqs={PLO_OUTS_FAQS} />

        <CitationBacklinkBox
          title="PLO Wrap And Nut-Out Calculator"
          canonicalUrl={canonicalUrl}
          badgeType="gto"
          badgeLabel="PLO Wrap Engine"
          badgeValue="45-Card Omaha Draw Solver"
          summary="Interactive Pot-Limit Omaha Wrap, Flush Redraw, And Nut-Out Equity Analyzer."
          slug="plo-outs-calculator"
        />

        <AiPromptLauncher
          title="PLO Wrap And Nut-Out Calculator"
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
    const md = renderHubToolMarkdown('/tools/plo-outs-calculator', query);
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
