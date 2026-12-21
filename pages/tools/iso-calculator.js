/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  PRE-FLOP ISOLATION RAISE SIZING CALCULATOR (/tools/iso-calculator)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Interactive pre-flop isolation raise sizing solver against live and online
 * limpers based on Hero position, number of limpers, effective stack depth,
 * and game environment.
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
import { renderIsoCalculatorMarkdown } from '../../src/lib/seo/markdownIngestion.mjs';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import {
  ISO_DEFAULTS,
  ISO_MODEL_LINE,
  isoBenchmarkRows,
  isoSizing,
  normalizeIsoEnvironment,
  normalizeIsoPosition,
  toNumber,
} from '../../src/lib/poker/tools/iso-calculator.mjs';
import { isEmbedQuery } from '../../src/lib/seo/embedMode.mjs';

// Generated from the shared sizing function. Only the scenario inputs are written down.
const ISO_BENCHMARK_TABLE = isoBenchmarkRows().map((row) => ({
  scenario: row.scenario,
  isoFormula: row.formulaText,
  headsUpFlopPot: `${row.flopPotBb.toFixed(1)} BB`,
  flopSpr: `${row.spr.toFixed(2)} SPR (${Math.round(row.stackBb)} BB)`,
  recommendedRange: row.rangeGuideline,
}));

const ISO_CALCULATOR_FAQS = [
  {
    question: 'What Is The Standard Pre-Flop Isolation Raise Sizing Formula Against Limpers?',
    answer:
      'The Standard Sizing Rule (A Convention, Not Solver Output) Is Base Open (3 BB Online Or 4 BB In Live Low-Stakes Cash) Plus 1 BB For Every Limper, Plus An Additional 1.0 BB (Online) Or 1.5 BB (Live) When Isolating Out Of Position From The Blinds, Plus 0.5 BB At 150 BB Or Deeper.',
  },
  {
    question: 'Why Do You Size Larger When Isolating Limpers From The Blinds?',
    answer:
      'When You Raise Over Limpers From The Small Blind Or Big Blind, You Will Act First On All Three Postflop Streets (Out Of Position). Sizing Up By An Extra 1.0 BB To 1.5 BB Adds Pre-Flop Fold Equity Against Weak Limping Ranges And Lowers The Postflop Stack-To-Pot Ratio (SPR), Which Reduces Positional Disadvantage.',
  },
  {
    question: 'Should Your Isolation Range Be Polarized Or Merged Linear?',
    answer:
      'Because Limpers Rarely Back-Raise 3-Bet And Frequently Call Too Wide With Dominated Offsuit Broadways And Weak Aces, Your Isolation Range Should Always Be A Merged Linear Value Range (Top 12% Value Heavy Out Of Position Or Top 18% Merged Linear In Position) Rather Than A Polarized Bluff Range.',
  },
];

export default function IsoCalculatorPage({
  initialBigBlind = 5,
  initialLimpers = 2,
  initialPosition = 'IP',
  initialStackBb = 100,
  initialEnvironment = 'live',
}) {
  const router = useRouter();
  const [bigBlind, setBigBlind] = useState(initialBigBlind);
  const [limpers, setLimpers] = useState(initialLimpers);
  const [position, setPosition] = useState(initialPosition);
  const [stackBb, setStackBb] = useState(initialStackBb);
  const [environment, setEnvironment] = useState(initialEnvironment);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    if (!router.isReady) return;
    const q = router.query;
    if (q.bb !== undefined) setBigBlind(Math.max(0.01, toNumber(q.bb, ISO_DEFAULTS.bb)));
    if (q.limpers !== undefined) setLimpers(Math.max(1, Math.min(6, Math.round(toNumber(q.limpers, ISO_DEFAULTS.limpers)))));
    if (q.pos !== undefined) setPosition(normalizeIsoPosition(q.pos));
    if (q.stack !== undefined) setStackBb(Math.max(20, Math.min(500, toNumber(q.stack, ISO_DEFAULTS.stackBb))));
    if (q.env !== undefined) setEnvironment(normalizeIsoEnvironment(q.env));
  }, [router.isReady, router.query]);

  useSolvedSpotUrlSync(
    { bb: bigBlind, limpers, pos: position, stack: stackBb, env: environment },
    {}
  );

  const metrics = useMemo(() => {
    const spot = isoSizing({
      bb: bigBlind,
      limpers: Math.min(6, Math.max(1, Math.round(toNumber(limpers, ISO_DEFAULTS.limpers)))),
      pos: position,
      stackBb: Math.max(20, toNumber(stackBb, ISO_DEFAULTS.stackBb)),
      env: environment,
    });

    return {
      safeBb: spot.bb,
      safeLimpers: spot.limpers,
      isIp: spot.isIp,
      safeStackBb: spot.stackBb,
      isLive: spot.isLive,
      optimalIsoBb: spot.isoBb.toFixed(1),
      optimalIsoDollars: Math.round(spot.isoDollars),
      isoFormula: spot.formulaText,
      deadMoneyBb: spot.deadMoneyBb.toFixed(1),
      deadMoneyDollars: Math.round(spot.deadMoneyDollars),
      headsUpFlopPotBb: spot.flopPotBb.toFixed(1),
      headsUpFlopPotDollars: Math.round(spot.flopPotDollars),
      flopSpr: spot.spr.toFixed(2),
      rangeTier: spot.rangeGuideline,
    };
  }, [bigBlind, limpers, position, stackBb, environment]);

  const handleCopyScenarioLink = () => {
    if (typeof window === 'undefined' || !navigator?.clipboard) return;
    const shareUrl = `${window.location.origin}/tools/iso-calculator?bb=${metrics.safeBb}&limpers=${metrics.safeLimpers}&pos=${metrics.isIp ? 'IP' : 'OOP'}&stack=${metrics.safeStackBb}&env=${metrics.isLive ? 'live' : 'online'}`;
    navigator.clipboard.writeText(shareUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const canonicalPath = '/tools/iso-calculator';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageDesc =
    'Calculate Standard Pre-Flop Isolation Raise Sizing Against Live And Online Limpers Based On Position, Number Of Limpers, And Effective Stack Depth.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: 'Smarter.Poker Pre-Flop Isolation Raise Sizing Calculator',
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'Poker Pre-Flop Isolation Raise Sizing Calculator',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools'],
        ['Pre-Flop Isolation Calculator', canonicalPath],
      ],
      faqs: ISO_CALCULATOR_FAQS,
      howTo: {
        name: 'How To Size Pre-Flop Isolation Raises Against Limpers',
        description: pageDesc,
        steps: [
          {
            name: 'Select Game Environment And Big Blind Dollar Size',
            text: 'Choose Between Live Low-Stakes (4BB Base) Or Online / Tight (3BB Base) And Input Your Big Blind Stake.',
          },
          {
            name: 'Enter Number Of Limpers (1 To 6) And Hero Position (IP Vs OOP)',
            text: 'Specify How Many Players Limped Ahead Of You And Whether You Are In Position (BTN/CO) Or Out Of Position (SB/BB).',
          },
          {
            name: 'Apply The Standard Rule ISO Size, Flop SPR, And Range Guideline',
            text: 'Use The Computed Big Blind And Dollar Raise Size Along With The Recommended Merged Linear Hand Range.',
          },
        ],
      },
    });
  }, [pageDesc]);

  const isEmbed = isEmbedQuery(router.query?.embed);

  const directAnswer = (
    <p className="sd-tool-lead">
      <strong>Direct Answer:</strong> To Isolate Open-Limpers Profitably And Force Heads-Up Postflop Pots, Raise To <strong>3 BB (Online) Or 4 BB (Live) Plus 1 BB Per Limper</strong> When In Position, And Add An Extra <strong>+1.0 To +1.5 BB When Out Of Position</strong> In The Blinds.
    </p>
  );

  return (
    <>
      <SEOHead
        title="Pre-Flop Isolation Raise Sizing Calculator"
        description="Calculate Standard Pre-Flop Isolation Raise Sizing Against Live And Online Limpers Based On Position, Number Of Limpers, And Effective Stack Depth."
        canonical="/tools/iso-calculator"
        jsonLd={schema}
      />

      <ToolPageShell
        slug="iso-calculator"
        crumb="Pre-Flop Isolation Raise Sizing Calculator"
        heading="Pre-Flop Isolation Raise Sizing Calculator"
        helpAnswer={directAnswer}
        faqs={ISO_CALCULATOR_FAQS}
        intro={isEmbed ? null : directAnswer}
        embed={isEmbed}
      >
        {!isEmbed && (
          <CalculatorShareAndPresets
            toolTitle="Pre-Flop Isolation Raise Sizing Calculator"
            toolPath={canonicalPath}
            summaryText={`ISO Vs ${metrics.safeLimpers} Limper(s) (${metrics.isIp ? 'In Position' : 'Out Of Position'}, $${metrics.safeBb} BB): Standard Rule ISO = ${metrics.optimalIsoBb} BB ($${metrics.optimalIsoDollars}) | Flop SPR = ${metrics.flopSpr}`}
            presets={[
              { id: 'live_2limp_ip', label: 'Live $2/$5: 2 Limpers In Position (6.0 BB / $30)', bb: 5, limpers: 2, pos: 'IP', stack: 100, env: 'live' },
              { id: 'live_3limp_oop', label: 'Live $1/$3: 3 Limpers From SB/BB (8.5 BB / $26)', bb: 3, limpers: 3, pos: 'OOP', stack: 100, env: 'live' },
              { id: 'online_1limp_ip', label: 'Online 6-Max: 1 Limper In Position (4.0 BB)', bb: 2, limpers: 1, pos: 'IP', stack: 100, env: 'online' },
            ]}
            onSelectPreset={(p) => {
              setBigBlind(p.bb);
              setLimpers(p.limpers);
              setPosition(p.pos);
              setStackBb(p.stack);
              setEnvironment(p.env);
            }}
          />
        )}

        {/* Interactive ISO Solver */}
        <section aria-label="Interactive Pre-Flop Isolation Raise Calculator" className="sd-panel sd-tool-panel">
          <div className="sd-tool-panel-head">
            <h2 className="sd-section-title">
              Interactive ISO Raise Sizing &amp; Flop SPR Calculator
            </h2>
            <button
              type="button"
              className={'sd-button sd-primary' + (copiedLink ? ' ' + r5.copied : '')}
              onClick={handleCopyScenarioLink}
            >
              {copiedLink ? 'Copied Scenario Link!' : 'Copy Shareable Scenario Link'}
            </button>
          </div>

          <div className="sd-tool-fields">
            <label className="sd-field">
              <span className="sd-field-label">Big Blind ($)</span>
              <input
                className="sd-input"
                type="number"
                inputMode="decimal"
                min="0.1"
                step="1"
                value={bigBlind}
                onChange={(e) => setBigBlind(e.target.value)}
              />
            </label>
            <label className="sd-field">
              <span className="sd-field-label">Number Of Limpers (1 To 6)</span>
              <select className="sd-select" value={limpers} onChange={(e) => setLimpers(Number(e.target.value))}>
                <option value={1}>1 Limper</option>
                <option value={2}>2 Limpers</option>
                <option value={3}>3 Limpers</option>
                <option value={4}>4 Limpers</option>
                <option value={5}>5 Limpers</option>
                <option value={6}>6 Limpers (Family Pot)</option>
              </select>
            </label>
            <label className="sd-field">
              <span className="sd-field-label">Hero Position</span>
              <select className="sd-select" value={position} onChange={(e) => setPosition(e.target.value)}>
                <option value="IP">In Position (BTN/CO)</option>
                <option value="OOP">Out Of Position (SB/BB)</option>
              </select>
            </label>
            <label className="sd-field">
              <span className="sd-field-label">Effective Stack (BB)</span>
              <input
                className="sd-input"
                type="number"
                inputMode="decimal"
                min="20"
                max="500"
                step="10"
                value={stackBb}
                onChange={(e) => setStackBb(e.target.value)}
              />
            </label>
            <label className="sd-field">
              <span className="sd-field-label">Game Environment</span>
              <select className="sd-select" value={environment} onChange={(e) => setEnvironment(e.target.value)}>
                <option value="live">Live Low-Stakes (4BB Base)</option>
                <option value="online">Online / Tight (3BB Base)</option>
              </select>
            </label>
          </div>

          {/* KPI Output Grid */}
          <div className="sd-tool-metrics">
            <div className="sd-metric">
              <span className="sd-metric-label">Standard Sizing Rule ISO Raise</span>
              <span className="sd-metric-value sd-emphasis">
                {metrics.optimalIsoBb}<span className="sd-metric-unit">BB (${metrics.optimalIsoDollars})</span>
              </span>
              <span className="sd-metric-note">{metrics.isoFormula}</span>
            </div>
            <div className="sd-metric">
              <span className="sd-metric-label">Resulting Heads-Up Flop Pot</span>
              <span className="sd-metric-value">
                {metrics.headsUpFlopPotBb}<span className="sd-metric-unit">BB (${metrics.headsUpFlopPotDollars})</span>
              </span>
              <span className="sd-metric-note">Dead Money Captured: {metrics.deadMoneyBb} BB (${metrics.deadMoneyDollars})</span>
            </div>
            <div className="sd-metric">
              <span className="sd-metric-label">Resulting Flop Stack-To-Pot Ratio</span>
              <span className="sd-metric-value sd-emphasis">
                {metrics.flopSpr}<span className="sd-metric-unit">SPR</span>
              </span>
              <span className="sd-metric-note">At {metrics.safeStackBb} BB Effective Starting Depth</span>
            </div>
            <div className="sd-metric">
              <span className="sd-metric-label">ISO Range Guideline</span>
              <span className="sd-metric-value sd-metric-status">{metrics.rangeTier}</span>
            </div>
          </div>
          <p className="sd-tool-note">
            {ISO_MODEL_LINE}
          </p>
        </section>

        {!isEmbed && (
          <>
            <SmarterCalculatorSaveBar
              toolSlug="iso-calculator"
              toolName="Pre-Flop Isolation Raise Sizing Calculator"
              eyebrow="Free Preflop Cloud Sync"
              title="Save This Isolation Raise Sizing Spot Free"
              description="Sync Limper Adjustments, In-Position ISO Sizings & Resulting Flop SPR Plans Across Devices."
              ctaLabel="Save ISO Spot Free"
              summaryText={`ISO Vs ${metrics.safeLimpers} Limper(s) (${metrics.isIp ? 'In Position' : 'Out Of Position'}, ${metrics.safeBb} BB): Standard Rule ISO = ${metrics.optimalIsoBb} BB (${metrics.optimalIsoDollars}) | Flop SPR = ${metrics.flopSpr}`}
              redirectPath={canonicalPath}
            />
            <SmarterAccountUnlockGate
              variant="calculator-pro"
              context="tools-iso-calculator"
              redirectPath={canonicalPath}
            />
          </>
        )}

        {/* Reference Matrix */}
        <section className="sd-panel sd-tool-panel">
          <h2 className="sd-section-title">
            Pre-Flop Isolation Raise Sizing &amp; Range Construction Matrix
          </h2>
          <div className="sd-tool-table-frame">
            <table className="sd-tool-table sd-stack">
              <caption>
                Standard Pre-Flop Isolation Raise Formulas, Flop Pot Sizes, Resulting SPR, And Recommended Hand Ranges
              </caption>
              <thead>
                <tr>
                  <th scope="col">Limper Scenario</th>
                  <th scope="col">Standard Sizing Rule</th>
                  <th scope="col">Heads-Up Flop Pot</th>
                  <th scope="col">Flop SPR (Stack)</th>
                  <th scope="col">ISO Range Guideline</th>
                </tr>
              </thead>
              <tbody>
                {ISO_BENCHMARK_TABLE.map((row) => (
                  <tr key={row.scenario}>
                    <td className="sd-cell-head" data-label="Limper Scenario">{row.scenario}</td>
                    <td className="sd-cell-emphasis" data-label="Standard Sizing Rule">{row.isoFormula}</td>
                    <td className="sd-cell-value" data-label="Heads-Up Flop Pot">{row.headsUpFlopPot}</td>
                    <td className="sd-cell-value" data-label="Flop SPR (Stack)">{row.flopSpr}</td>
                    <td data-label="ISO Range Guideline">{row.recommendedRange}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Cross-Links */}
        <section className="sd-panel sd-tool-related">
          <h2 className="sd-section-title">
            Related Smarter.Poker Preflop &amp; Postflop Sizing Calculators
          </h2>
          <div className="sd-tool-links">
            <Link href="/tools/3bet-calculator" className="sd-button sd-primary">
              GTO 3-Bet, Squeeze &amp; 4-Bet Calculator
            </Link>
            <Link href="/tools/spr-calculator" className="sd-button">
              SPR &amp; Geometric Bet Sizing Calculator
            </Link>
            <Link href="/tools/preflop-ranges" className="sd-button">
              13x13 GTO Preflop Range Matrix
            </Link>
            <Link href="/tools/rake-calculator" className="sd-button">
              Live Cash Game Rake Calculator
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
              title="Save Preflop Isolation Spots & Crush Live Limpers Free"
              description="Bookmark Live Cash Iso-Raise Sizings And Practice Exploitative Preflop Play In 107 Free GTO Games."
              primaryLabel="Create Free Account"
              primaryHref="/auth/signup?redirect=/tools/iso-calculator&src=iso-calc"
              secondaryLabel="Sign In"
              secondaryHref="/auth/login?redirect=/tools/iso-calculator"
            />

            <FaqSection faqs={ISO_CALCULATOR_FAQS} />

            <CitationBacklinkBox
              title="Pre-Flop Isolation Raise Sizing Calculator"
              canonicalUrl={canonicalUrl}
              badgeType="gto"
              badgeLabel="Pre-Flop ISO Sizing Calculator"
              badgeValue="Limper Isolation & Flop SPR"
              summary="Interactive Pre-Flop Isolation Raise Sizing Calculator Against Live And Online Limpers With Resulting Flop SPR And Range Tiers."
              slug="iso-calculator"
            />

            <AiPromptLauncher
              title="Pre-Flop Isolation Raise Sizing Calculator"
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
    const md = renderIsoCalculatorMarkdown({
      limpers: query?.limpers,
      pos: query?.pos,
      stack: query?.stack,
      env: query?.env,
      bb: query?.bb,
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
