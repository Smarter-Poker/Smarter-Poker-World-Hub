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

  return (
    <div style={{ minHeight: '100vh', background: '#020608', color: '#e2e8f0', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <SEOHead
        title={pageTitle}
        description={pageDesc}
        canonical={canonicalUrl}
        jsonLd={schema}
      />

      <main style={{ maxWidth: 1060, margin: '0 auto', padding: '40px 20px 80px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 18 }}>
          <Link href="/" style={{ color: '#25c8ff', textDecoration: 'none' }}>Smarter.Poker</Link>
          {' / '}
          <Link href="/tools" style={{ color: '#25c8ff', textDecoration: 'none' }}>Poker Tools</Link>
          {' / '}
          <span>3-Bet &amp; 4-Bet Sizing Calculator</span>
        </nav>

        <h1 style={{ fontSize: 32, fontWeight: 800, color: '#f8fafc', margin: '0 0 14px 0', lineHeight: 1.2 }}>
          GTO Preflop 3-Bet, Squeeze, 4-Bet &amp; Minimum Defense Calculator
        </h1>

        <p style={{ fontSize: 16, lineHeight: 1.65, color: '#cbd5e1', margin: '0 0 28px 0' }}>
          <strong>Direct Answer:</strong> At 100BB Stack Depth, The Standard 3-Bet Sizing Rule Is <strong>3.0x The Open Size In Position (IP)</strong> And <strong>4.0x The Open Size Out Of Position (OOP)</strong>, Adding <strong>+1.0x Per Cold-Caller</strong> For Multiway Squeezes. When Facing A 3-Bet, The Standard 4-Bet Rule Is <strong>2.15x In Position</strong> And <strong>2.45x Out Of Position</strong>. These Sizes Are A Convention; The Fold Equity, MDF, Pot Odds And SPR Shown For Them Are Exact Arithmetic.
        </p>

        <CalculatorShareAndPresets
          toolTitle="GTO 3-Bet, 4-Bet & Squeeze Sizing Calculator"
          toolPath={canonicalPath}
          summaryText={`${metrics.safeStack}BB ${position} Vs ${metrics.safeOpen}BB Open (+${metrics.safeCallers} Callers): Standard Rule 3-Bet = ${metrics.recommendedThreeBetBb}BB (${metrics.baseMultiplier}x) | Villain MDF = ${metrics.villainMdfPct}% | Standard Rule 4-Bet = ${metrics.optimalFourBetBb}BB | Flop SPR = ${metrics.flopSprIfCalled}`}
          presets={THREE_BET_PRESETS}
          onSelectPreset={handleSelectPreset}
          activePresetId={activePresetId}
        />

        {/* Interactive 3-Bet / 4-Bet Solver */}
        <section
          aria-label="Interactive 3-Bet And 4-Bet Calculator"
          style={{
            background: '#101a20',
            border: '1px solid #1e293b',
            borderRadius: '2px',
            padding: 24,
            marginBottom: 36,
          }}
        >
          <h2 style={{ fontSize: 20, fontWeight: 700, color: '#25c8ff', margin: '0 0 18px 0' }}>
            Interactive 3-Bet, Squeeze &amp; 4-Bet Sizing Calculator
          </h2>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 16, marginBottom: 22 }}>
            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Original Open Raise Size (BB)
                <input
                  type="number"
                  min="2.0"
                  max="15.0"
                  step="0.5"
                  value={openSizeBb}
                  onChange={(e) => setOpenSizeBb(e.target.value)}
                  style={{
                    width: '100%',
                    marginTop: 6,
                    padding: '10px 12px',
                    borderRadius: '2px',
                    border: '1px solid #334155',
                    background: '#020608',
                    color: '#f8fafc',
                    fontSize: 16,
                    fontWeight: 700,
                  }}
                />
              </label>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Cold-Callers In Between
                <input
                  type="number"
                  min="0"
                  max="7"
                  step="1"
                  value={callersBetween}
                  onChange={(e) => setCallersBetween(e.target.value)}
                  style={{
                    width: '100%',
                    marginTop: 6,
                    padding: '10px 12px',
                    borderRadius: '2px',
                    border: '1px solid #334155',
                    background: '#020608',
                    color: '#f8fafc',
                    fontSize: 16,
                    fontWeight: 700,
                  }}
                />
              </label>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Effective Stack Depth (BB)
                <input
                  type="number"
                  min="15"
                  max="500"
                  step="5"
                  value={effectiveStackBb}
                  onChange={(e) => setEffectiveStackBb(e.target.value)}
                  style={{
                    width: '100%',
                    marginTop: 6,
                    padding: '10px 12px',
                    borderRadius: '2px',
                    border: '1px solid #334155',
                    background: '#020608',
                    color: '#f8fafc',
                    fontSize: 16,
                    fontWeight: 700,
                  }}
                />
              </label>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Hero Postflop Position
                <select
                  value={position}
                  onChange={(e) => setPosition(e.target.value)}
                  style={{
                    width: '100%',
                    marginTop: 6,
                    padding: '10px 12px',
                    borderRadius: '2px',
                    border: '1px solid #334155',
                    background: '#020608',
                    color: '#f8fafc',
                    fontSize: 16,
                    fontWeight: 700,
                  }}
                >
                  <option value="IP">In Position (BTN / CO / HJ)</option>
                  <option value="OOP">Out Of Position (SB / BB)</option>
                </select>
              </label>
            </div>
          </div>

          {/* KPI Output Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14, marginBottom: 18 }}>
            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #25c8ff' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Standard Sizing Rule {metrics.safeCallers > 0 ? 'Squeeze' : '3-Bet'} ({metrics.baseMultiplier}x)
              </div>
              <div style={{ fontSize: 28, fontWeight: 800, color: '#25c8ff', marginTop: 4 }}>
                {metrics.recommendedThreeBetBb} BB
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                Flop Pot: {metrics.flopPotIfCalled} BB · Flop SPR: {metrics.flopSprIfCalled}
              </div>
            </div>

            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #38bdf8' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Pot Odds Offered To Opener
              </div>
              <div style={{ fontSize: 28, fontWeight: 800, color: '#38bdf8', marginTop: 4 }}>
                {metrics.potOddsOfferedPct}%
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                Opener Calls {metrics.callNeededByOpener} BB Into A Final Pot Of {metrics.potAfterOpenerCalls} BB
              </div>
            </div>

            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #1e293b' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Villain Minimum Defense (MDF)
              </div>
              <div style={{ fontSize: 28, fontWeight: 800, color: '#34d399', marginTop: 4 }}>
                {metrics.villainMdfPct}%
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                Break-Even Bluff Fold %: {metrics.villainFoldEquityBreakEvenPct}%
              </div>
            </div>

            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #1e293b' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Villain Standard Rule 4-Bet
              </div>
              <div style={{ fontSize: 28, fontWeight: 800, color: '#f8fafc', marginTop: 4 }}>
                {metrics.optimalFourBetBb} BB
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                {metrics.isFourBetAllIn ? 'All-In: The Rule Size Reaches 36% Of The Stack' : `Guideline: ${metrics.valueToBluffRatio}`}
              </div>
            </div>
          </div>
          <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.55, color: '#94a3b8' }}>
            {THREE_BET_MODEL_LINE}
          </p>
        </section>

        <div style={{ marginBottom: 32 }}>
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
        </div>

        {/* Reference Table */}
        <section style={{ marginBottom: 36 }}>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: '#f8fafc', margin: '0 0 12px 0' }}>
            3-Bet, Squeeze &amp; 4-Bet Sizing Reference Matrix
          </h2>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, background: '#101a20', borderRadius: '2px', border: '1px solid #1e293b' }}>
              <caption style={{ textAlign: 'left', fontWeight: 600, padding: '8px 0', color: '#94a3b8' }}>
                Standard Sizing Rule Multipliers With Computed Pot Odds, Minimum Defense Frequencies, And 4-Bet Counters
              </caption>
              <thead>
                <tr style={{ borderBottom: '1px solid #1e293b', color: '#25c8ff', textAlign: 'left' }}>
                  <th scope="col" style={{ padding: '10px 14px' }}>Preflop Configuration</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Standard Sizing Rule</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Pot Odds Offered</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Villain MDF</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Standard Rule 4-Bet Counter</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Value : Bluff Guideline</th>
                </tr>
              </thead>
              <tbody>
                {THREE_BET_BENCHMARK_TABLE.map((row) => (
                  <tr key={row.scenario} style={{ borderBottom: '1px solid #1e293b' }}>
                    <td style={{ padding: '10px 14px', fontWeight: 700, color: '#f8fafc' }}>{row.scenario}</td>
                    <td style={{ padding: '10px 14px', color: '#25c8ff', fontWeight: 700 }}>{row.sizingRule}</td>
                    <td style={{ padding: '10px 14px', color: '#38bdf8', fontWeight: 700 }}>{row.potOddsOffered}</td>
                    <td style={{ padding: '10px 14px', color: '#34d399', fontWeight: 700 }}>{row.villainMdf}</td>
                    <td style={{ padding: '10px 14px', color: '#cbd5e1' }}>{row.fourBetCounter}</td>
                    <td style={{ padding: '10px 14px', color: '#94a3b8' }}>{row.valueToBluffGuideline}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Cross-Links */}
        <section style={{ marginBottom: 32, padding: 20, background: '#101a20', borderRadius: '2px', border: '1px solid #1e293b' }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: '#f8fafc', margin: '0 0 12px 0' }}>
            Related Smarter.Poker Preflop Range &amp; GTO Calculators
          </h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link href="/tools/preflop-ranges" style={{ padding: '8px 14px', background: '#25c8ff', color: '#020608', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 700 }}>
              13x13 GTO Preflop Range Matrix
            </Link>
            <Link href="/tools/spr-calculator" style={{ padding: '8px 14px', background: '#020608', color: '#38bdf8', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 700 }}>
              SPR &amp; Geometric Bet Calculator
            </Link>
            <Link href="/tools/pot-odds-calculator" style={{ padding: '8px 14px', background: '#020608', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              Pot Odds &amp; MDF Calculator
            </Link>
            <Link href="/tools/push-fold-calculator" style={{ padding: '8px 14px', background: '#020608', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              Short-Stack Push/Fold Charts
            </Link>
            <Link href="/tools" style={{ padding: '8px 14px', background: '#020608', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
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
      </main>
    </div>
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
