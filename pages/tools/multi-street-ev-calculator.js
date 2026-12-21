/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  MULTI-STREET BARREL EV & CUMULATIVE FOLD-EQUITY SOLVER
 *  (pages/tools/multi-street-ev-calculator.js)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Flop-Turn-River Double & Triple-Barrel Cumulative Fold-Equity, Pot-Growth
 * Geometry, and Multi-Street Bluff Breakeven Solver.
 *
 * House style: Title Case, zero em dashes, #SmarterCasinoRealism theme.
 */

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import SEOHead from '../../src/components/seo/SEOHead';
import HubPageSummary from '../../src/components/seo/HubPageSummary';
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
  BARREL_METHOD_LINE,
  barrelFaqFigures,
  barrelReferenceRows,
  parseBarrelQuery,
  solveBarrelLine,
} from '../../src/lib/poker/tools/multi-street-ev-calculator.mjs';
import { isEmbedQuery } from '../../src/lib/seo/embedMode.mjs';

const MULTI_STREET_PRESETS = [
  {
    id: 'std_triple_barrel_33_75_100',
    label: 'Standard Triple Barrel: 33% Flop -> 75% Turn -> 100% River (12% Draw Eq)',
    pot: 6.5,
    fBet: 33,
    fFold: 32,
    tBet: 75,
    tFold: 42,
    rBet: 100,
    rFold: 48,
    eq: 12,
  },
  {
    id: 'overbet_scare_card_line',
    label: 'Turn Scare Card + River 150% Overbet Jam (33% -> 66% -> 150%)',
    pot: 8.5,
    fBet: 33,
    fFold: 28,
    tBet: 66,
    tFold: 40,
    rBet: 150,
    rFold: 58,
    eq: 8,
  },
  {
    id: 'three_bet_pot_barrels',
    label: '3-Bet Pot Double Barrel + River All-In (25% -> 50% -> 85%)',
    pot: 21.5,
    fBet: 25,
    fFold: 24,
    tBet: 50,
    tFold: 38,
    rBet: 85,
    rFold: 46,
    eq: 15,
  },
  {
    id: 'sticky_station_warning',
    label: 'Vs Calling Station: High Bet Sizes With Low River Folds (22% River Fold)',
    pot: 10.0,
    fBet: 50,
    fFold: 25,
    tBet: 75,
    tFold: 30,
    rBet: 100,
    rFold: 22,
    eq: 6,
  },
];

// Every cell is computed by the shared module. Never typed in.
const BARREL_BENCHMARK_TABLE = barrelReferenceRows();
const BARREL_FAQ = barrelFaqFigures();

const MULTI_STREET_FAQS = [
  {
    question: 'How Do You Calculate Cumulative Fold Equity Across A 3-Street Triple Barrel?',
    answer:
      'Multiply Villain Continuing Frequencies Across All Three Streets: Reach_Showdown = (1 - Flop_Fold) * (1 - Turn_Fold) * (1 - River_Fold). Cumulative Fold Equity Equals 1 - Reach_Showdown. Even If An Opponent Only Folds 30% On The Flop, 40% On The Turn, And 48% On The River, They Fold ' + BARREL_FAQ.cumulativeFoldExamplePct.toFixed(1) + '% Cumulatively Across All Three Barrels.',
  },
  {
    question: 'Why Does A Failed River Barrel Cost So Much More Than A Failed Flop C-Bet?',
    answer:
      'Because Each Called Street Multiplies The Pot By (1 + 2 * Bet_Fraction), The River Bet Is Fired Into A Pot That Is 4x To 6x Larger Than The Flop Pot. Even If Cumulative Fold Equity Exceeds 75%, A Low River Fold Frequency Against A Calling Station Destroys The Entire Multi-Street Line EV.',
  },
  {
    question: 'What Is The Exact GTO Compound Minimum Defense Frequency From Flop To River?',
    answer:
      'Against A Standard 33% Flop, 75% Turn, And 100% River Triple Barrel, A Defender Adhering Strictly To Per-Street MDF (' +
      BARREL_FAQ.mdfPcts.map((x) => x.toFixed(1) + '%').join(' * ') +
      ') Can Only Bring ' +
      BARREL_FAQ.mdfReachPct.toFixed(1) +
      '% Of Their Initial Flop Range To River Showdown.',
  },
];

export default function MultiStreetEvCalculatorPage({
  initialPot = 6.5,
  initialFBet = 33,
  initialFFold = 32,
  initialTBet = 75,
  initialTFold = 42,
  initialRBet = 100,
  initialRFold = 48,
  initialEq = 12,
}) {
  const router = useRouter();
  const [pot, setPot] = useState(initialPot);
  const [fBet, setFBet] = useState(initialFBet);
  const [fFold, setFFold] = useState(initialFFold);
  const [tBet, setTBet] = useState(initialTBet);
  const [tFold, setTFold] = useState(initialTFold);
  const [rBet, setRBet] = useState(initialRBet);
  const [rFold, setRFold] = useState(initialRFold);
  const [eq, setEq] = useState(initialEq);
  const [activePresetId, setActivePresetId] = useState('std_triple_barrel_33_75_100');

  useSolvedSpotUrlSync(
    { pot, fBet, fFold, tBet, tFold, rBet, rFold, eq },
    {
      pot: (v) => setPot(parseBarrelQuery({ pot: v }).pot),
      fBet: (v) => setFBet(parseBarrelQuery({ fBet: v }).fBet),
      fFold: (v) => setFFold(parseBarrelQuery({ fFold: v }).fFold),
      tBet: (v) => setTBet(parseBarrelQuery({ tBet: v }).tBet),
      tFold: (v) => setTFold(parseBarrelQuery({ tFold: v }).tFold),
      rBet: (v) => setRBet(parseBarrelQuery({ rBet: v }).rBet),
      rFold: (v) => setRFold(parseBarrelQuery({ rFold: v }).rFold),
      eq: (v) => setEq(parseBarrelQuery({ eq: v }).eq),
    }
  );

  const handleSelectPreset = (preset) => {
    setActivePresetId(preset.id);
    setPot(preset.pot);
    setFBet(preset.fBet);
    setFFold(preset.fFold);
    setTBet(preset.tBet);
    setTFold(preset.tFold);
    setRBet(preset.rBet);
    setRFold(preset.rFold);
    setEq(preset.eq);
  };

  const metrics = useMemo(() => {
    const r = solveBarrelLine({ pot, fBet, fFold, tBet, tFold, rBet, rFold, eq });
    return {
      P0: r.pots.flop.toFixed(1),
      B1: r.bets.flop.toFixed(1),
      P1: r.pots.turn.toFixed(1),
      B2: r.bets.turn.toFixed(1),
      P2: r.pots.river.toFixed(1),
      B3: r.bets.river.toFixed(1),
      P3: r.pots.final.toFixed(1),
      totalHeroInvestedAll3: r.totalRisked.toFixed(1),
      cumulativeFoldPct: r.cumulativeFoldPct.toFixed(1),
      showdownReachPct: r.showdownReachPct.toFixed(1),
      totalLineEv: r.ev.toFixed(2),
      isPositiveEv: r.ev >= 0,
    };
  }, [pot, fBet, fFold, tBet, tFold, rBet, rFold, eq]);

  const canonicalPath = '/tools/multi-street-ev-calculator';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageTitle = 'Multi-Street Barrel EV Solver';
  const pageDesc =
    'Calculate Flop-Turn-River Double And Triple-Barrel Cumulative Fold Equity, Street-By-Street Pot Growth Geometry, And Total Multi-Street Bluff Expected Value.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: pageTitle,
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'Multi-Street Triple-Barrel Fold Equity & EV Solver',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools'],
        ['Multi-Street Barrel EV Solver', canonicalPath],
      ],
      faqs: MULTI_STREET_FAQS,
      howTo: {
        name: 'How To Calculate Cumulative Fold Equity And Triple-Barrel Expected Value',
        description: pageDesc,
        steps: [
          {
            name: 'Enter Starting Flop Pot And Street-By-Street Bet Percentages',
            text: 'Set The Flop Pot Size And Your Planned Flop, Turn, And River Bet Percentages Of Pot.',
          },
          {
            name: 'Input Villain Street Fold Percentages And Hero Showdown Equity',
            text: 'Estimate Villain Fold Frequencies On Each Street And Your Residual Draw Equity When Called.',
          },
          {
            name: 'Evaluate Cumulative Fold Equity, Final River Pot, And Net Line EV',
            text: 'Inspect Whether Cumulative Fold Equity And Draw Realization Produce A +EV Multi-Street Barrel.',
          },
        ],
      },
    });
  }, [pageDesc]);

  const summaryText = `Triple Barrel Into ${metrics.P0} BB Pot (${fBet}%/${tBet}%/${rBet}% Sizing, ${fFold}%/${tFold}%/${rFold}% Folds, ${eq}% Eq): Cumulative Fold Equity = ${metrics.cumulativeFoldPct}% | Final River Pot = ${metrics.P3} BB | Total Line EV = ${metrics.isPositiveEv ? '+' : ''}${metrics.totalLineEv} BB`;
  const isEmbed = isEmbedQuery(router.query?.embed);

  const directAnswer = (
    <p className="sd-tool-lead">
      <strong>Direct Answer:</strong> Cumulative Fold Equity Across Three Streets Equals <strong>1 - ((1 - F<sub>Flop</sub>) &times; (1 - F<sub>Turn</sub>) &times; (1 - F<sub>River</sub>))</strong>. While Three Modest Street Fold Rates (32%, 42%, And 48%) Combine For <strong>79.5% Cumulative Fold Equity</strong>, The Exponentially Growing River Bet Demands Sufficient River Fold Frequency To Remain +EV.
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
        slug="multi-street-ev-calculator"
        crumb="Multi-Street Barrel EV Solver"
        heading="Multi-Street Double & Triple-Barrel Cumulative Fold-Equity & EV Solver"
        helpAnswer={directAnswer}
        faqs={MULTI_STREET_FAQS}
        intro={isEmbed ? null : directAnswer}
        embed={isEmbed}
      >
        {!isEmbed && (
          <CalculatorShareAndPresets
            toolTitle="Multi-Street Barrel EV Solver"
            toolPath={canonicalPath}
            summaryText={summaryText}
            presets={MULTI_STREET_PRESETS}
            onSelectPreset={handleSelectPreset}
            activePresetId={activePresetId}
          />
        )}

        <section aria-label="Interactive Multi-Street Barrel EV Solver" className="sd-panel sd-tool-panel">
          <h2 className="sd-section-title">
            Configure Flop, Turn &amp; River Bet Percentages And Fold Frequencies
          </h2>

          <div className="sd-tool-fields">
            {[
              { label: 'Starting Flop Pot (BB Or $)', val: pot, set: setPot, step: 0.5 },
              { label: 'Flop Bet Sizing (% Of Pot)', val: fBet, set: setFBet, step: 5 },
              { label: 'Villain Flop Fold (%)', val: fFold, set: setFFold, step: 2 },
              { label: 'Turn Bet Sizing (% Of Pot)', val: tBet, set: setTBet, step: 5 },
              { label: 'Villain Turn Fold (%)', val: tFold, set: setTFold, step: 2 },
              { label: 'River Bet Sizing (% Of Pot)', val: rBet, set: setRBet, step: 5 },
              { label: 'Villain River Fold (%)', val: rFold, set: setRFold, step: 2 },
              { label: 'Hero Equity When Called (%)', val: eq, set: setEq, step: 1 },
            ].map((inp) => (
              <label key={inp.label} className="sd-field">
                <span className="sd-field-label">{inp.label}</span>
                <input
                  className="sd-input"
                  type="number"
                  inputMode="decimal"
                  step={inp.step}
                  value={inp.val}
                  onChange={(e) => inp.set(e.target.value)}
                />
              </label>
            ))}
          </div>

          <div className="sd-tool-metrics">
            <div className="sd-metric">
              <span className="sd-metric-label">3-Street Cumulative Fold Equity</span>
              <span className="sd-metric-value sd-emphasis">{metrics.cumulativeFoldPct}<span className="sd-metric-unit">%</span></span>
              <span className="sd-metric-note">Only {metrics.showdownReachPct}% Reaches River Showdown</span>
            </div>
            <div className="sd-metric">
              <span className="sd-metric-label">Street Bet Progression</span>
              <span className="sd-metric-value">
                {metrics.B1} -&gt; {metrics.B2} -&gt; {metrics.B3}<span className="sd-metric-unit">BB</span>
              </span>
              <span className="sd-metric-note">Total Risked Across 3 Barrels: {metrics.totalHeroInvestedAll3} BB</span>
            </div>
            <div className="sd-metric">
              <span className="sd-metric-label">Final Called River Pot</span>
              <span className="sd-metric-value">{metrics.P3}<span className="sd-metric-unit">BB</span></span>
              <span className="sd-metric-note">Turn Pot: {metrics.P1} BB | River Start Pot: {metrics.P2} BB</span>
            </div>
            <div className="sd-metric">
              <span className="sd-metric-label">Total Multi-Street Line EV</span>
              <span className={'sd-metric-value ' + (metrics.isPositiveEv ? r5.gain : r5.loss)}>
                {metrics.isPositiveEv ? '+' : ''}{metrics.totalLineEv}<span className="sd-metric-unit">BB</span>
              </span>
              <span className="sd-metric-note">
                {metrics.isPositiveEv ? '+EV Multi-Street Barrel Line' : '-EV Barrel: Abort Early Or Check'}
              </span>
            </div>
          </div>
          <p className="sd-tool-note">
            {BARREL_METHOD_LINE}
          </p>
        </section>

        {!isEmbed && (
          <>
            <SmarterCalculatorSaveBar
              toolSlug="multi-street-ev-calculator"
              toolName="Multi-Street Barrel EV Solver"
              eyebrow="Free Barrel EV Cloud Sync"
              title="Save This Multi-Street Barrel EV Tree Free"
              description="Store Flop, Turn & River Fold-Equity Chains Alongside Exact Bluff Profitability Across Devices."
              ctaLabel="Save Barrel Tree Free"
              summaryText={summaryText}
              redirectPath={canonicalPath}
            />
            <SmarterAccountUnlockGate
              variant="calculator-pro"
              context="tools-multi-street-ev-calculator"
              redirectPath={canonicalPath}
            />
          </>
        )}

        <section className="sd-panel sd-tool-panel">
          <h2 className="sd-section-title">
            Multi-Street Pot-Growth &amp; Compound MDF Reference Table
          </h2>
          <div className="sd-tool-table-frame">
            <table className="sd-tool-table sd-stack">
              <caption>
                Pot Growth And Cumulative Folds If The Defender Continues At Exactly The Minimum Defence Frequency On Every Street, Computed By This Calculator
              </caption>
              <thead>
                <tr>
                  <th scope="col">3-Street Sizing Line</th>
                  <th scope="col">Pot-Growth Multipliers</th>
                  <th scope="col">Per-Street MDF</th>
                  <th scope="col">Showdown Reach</th>
                  <th scope="col">Cumulative Fold % At MDF</th>
                </tr>
              </thead>
              <tbody>
                {BARREL_BENCHMARK_TABLE.map((row) => (
                  <tr key={row.line}>
                    <td className="sd-cell-head" data-label="3-Street Sizing Line">{row.line}</td>
                    <td className="sd-cell-value" data-label="Pot-Growth Multipliers">{row.potGrowth}</td>
                    <td className="sd-cell-value" data-label="Per-Street MDF">{row.perStreetMdf}</td>
                    <td data-label="Showdown Reach">{row.cumulativeContinue}</td>
                    <td className="sd-cell-emphasis" data-label="Cumulative Fold % At MDF">{row.cumulativeFold}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="sd-panel sd-tool-related">
          <h2 className="sd-section-title">
            Related Smarter.Poker Postflop &amp; Geometric Calculators
          </h2>
          <div className="sd-tool-links">
            <Link href="/tools/geometric-bet-calculator" className="sd-button sd-primary">
              Geometric 2e/3e Overbet Planner
            </Link>
            <Link href="/tools/bluff-catching-calculator" className="sd-button">
              River Bluff-Catching Solver
            </Link>
            <Link href="/tools/board-texture-analyzer" className="sd-button">
              Flop Board Texture Analyzer
            </Link>
            <Link href="/tools" className="sd-button">
              Explore All 52 Free Poker Calculators
            </Link>
          </div>
        </section>

        {!isEmbed && (
          <>
            <SmarterConversionCta
              compact
              eyebrow="Free Smarter.Poker Account"
              title="Save Triple-Barrel EV Lines & Drill Postflop GTO Free"
              description="Bookmark Multi-Street Fold-Equity Calculations And Practice Bluff Lines In 107 Free GTO Games."
              primaryLabel="Create Free Account"
              primaryHref="/auth/signup?redirect=/tools/multi-street-ev-calculator&src=multi-street-ev"
              secondaryLabel="Sign In"
              secondaryHref="/auth/login?redirect=/tools/multi-street-ev-calculator"
            />

            <FaqSection faqs={MULTI_STREET_FAQS} />

            <HubPageSummary page="poker-tools" path={canonicalPath} />

            <CitationBacklinkBox
              title="Multi-Street Barrel EV Solver"
              canonicalUrl={canonicalUrl}
              badgeType="gto"
              badgeLabel="Triple-Barrel Engine"
              badgeValue="Cumulative Fold Equity & EV"
              summary="Calculates Flop-Turn-River Double And Triple-Barrel Cumulative Fold Equity, Pot Growth Geometry, And Total Line EV."
              slug="multi-street-ev-calculator"
            />

            <AiPromptLauncher
              title="Multi-Street Barrel EV Solver"
              canonicalUrl={canonicalUrl}
              markdownUrl={`${canonicalUrl}.md`}
            />
          </>
        )}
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
    const md = renderHubToolMarkdown('/tools/multi-street-ev-calculator', query);
    if (md) {
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('Vary', 'Accept');
      res.write(md);
      res.end();
      return { props: {} };
    }
  }
  setPublicSeoHtmlCache(res);
  return {
    props: (() => {
      const q = parseBarrelQuery(query || {});
      return {
        initialPot: q.pot,
        initialFBet: q.fBet,
        initialFFold: q.fFold,
        initialTBet: q.tBet,
        initialTFold: q.tFold,
        initialRBet: q.rBet,
        initialRFold: q.rFold,
        initialEq: q.eq,
      };
    })(),
  };
}
