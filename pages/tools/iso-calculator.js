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

  const isEmbed = router.query?.embed === 'true';

  return (
    <div style={{ minHeight: isEmbed ? 'auto' : '100vh', background: '#020608', color: '#e2e8f0', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <SEOHead
        title="Pre-Flop Isolation Raise Sizing Calculator"
        description="Calculate Standard Pre-Flop Isolation Raise Sizing Against Live And Online Limpers Based On Position, Number Of Limpers, And Effective Stack Depth."
        canonical="/tools/iso-calculator"
        jsonLd={schema}
      />

      <main style={{ maxWidth: 1060, margin: '0 auto', padding: isEmbed ? '16px 14px 24px' : '40px 20px 80px' }}>
        {!isEmbed && (
          <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 18 }}>
            <Link href="/" style={{ color: '#25c8ff', textDecoration: 'none' }}>Smarter.Poker</Link>
            {' / '}
            <Link href="/tools" style={{ color: '#25c8ff', textDecoration: 'none' }}>Poker Tools</Link>
            {' / '}
            <span>Pre-Flop Isolation Raise Sizing Calculator</span>
          </nav>
        )}

        <h1 style={{ fontSize: isEmbed ? 22 : 32, fontWeight: 800, color: '#f8fafc', margin: '0 0 14px 0', lineHeight: 1.2 }}>
          Pre-Flop Isolation Raise Sizing Calculator
        </h1>

        {!isEmbed && (
          <>
            <p style={{ fontSize: 16, lineHeight: 1.65, color: '#cbd5e1', margin: '0 0 22px 0' }}>
              <strong>Direct Answer:</strong> To Isolate Open-Limpers Profitably And Force Heads-Up Postflop Pots, Raise To <strong>3 BB (Online) Or 4 BB (Live) Plus 1 BB Per Limper</strong> When In Position, And Add An Extra <strong>+1.0 To +1.5 BB When Out Of Position</strong> In The Blinds.
            </p>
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
          </>
        )}

        {/* Interactive ISO Solver */}
        <section
          aria-label="Interactive Pre-Flop Isolation Raise Calculator"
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
              Interactive ISO Raise Sizing &amp; Flop SPR Calculator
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

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14, marginBottom: 22 }}>
            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Big Blind ($)
                <input
                  type="number"
                  min="0.1"
                  step="1"
                  value={bigBlind}
                  onChange={(e) => setBigBlind(e.target.value)}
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
                Number Of Limpers (1 To 6)
                <select
                  value={limpers}
                  onChange={(e) => setLimpers(Number(e.target.value))}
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
                  <option value={1}>1 Limper</option>
                  <option value={2}>2 Limpers</option>
                  <option value={3}>3 Limpers</option>
                  <option value={4}>4 Limpers</option>
                  <option value={5}>5 Limpers</option>
                  <option value={6}>6 Limpers (Family Pot)</option>
                </select>
              </label>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Hero Position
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
                    color: '#25c8ff',
                    fontSize: 15,
                    fontWeight: 700,
                  }}
                >
                  <option value="IP">In Position (BTN/CO)</option>
                  <option value="OOP">Out Of Position (SB/BB)</option>
                </select>
              </label>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Effective Stack (BB)
                <input
                  type="number"
                  min="20"
                  max="500"
                  step="10"
                  value={stackBb}
                  onChange={(e) => setStackBb(e.target.value)}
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
                Game Environment
                <select
                  value={environment}
                  onChange={(e) => setEnvironment(e.target.value)}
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
                >
                  <option value="live">Live Low-Stakes (4BB Base)</option>
                  <option value="online">Online / Tight (3BB Base)</option>
                </select>
              </label>
            </div>
          </div>

          {/* KPI Output Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14, marginBottom: 18 }}>
            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #25c8ff' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Standard Sizing Rule ISO Raise
              </div>
              <div style={{ fontSize: 28, fontWeight: 800, color: '#25c8ff', marginTop: 4 }}>
                {metrics.optimalIsoBb} BB (${metrics.optimalIsoDollars})
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                {metrics.isoFormula}
              </div>
            </div>

            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #38bdf8' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Resulting Heads-Up Flop Pot
              </div>
              <div style={{ fontSize: 28, fontWeight: 800, color: '#38bdf8', marginTop: 4 }}>
                {metrics.headsUpFlopPotBb} BB (${metrics.headsUpFlopPotDollars})
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                Dead Money Captured: {metrics.deadMoneyBb} BB (${metrics.deadMoneyDollars})
              </div>
            </div>

            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #1e293b' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Resulting Flop Stack-To-Pot Ratio
              </div>
              <div style={{ fontSize: 28, fontWeight: 800, color: '#34d399', marginTop: 4 }}>
                {metrics.flopSpr} SPR
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                At {metrics.safeStackBb} BB Effective Starting Depth
              </div>
            </div>

            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #1e293b' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                ISO Range Guideline
              </div>
              <div style={{ fontSize: 14, fontWeight: 800, color: '#f8fafc', marginTop: 6, lineHeight: 1.45 }}>
                {metrics.rangeTier}
              </div>
            </div>
          </div>
          <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.55, color: '#94a3b8' }}>
            {ISO_MODEL_LINE}
          </p>
        </section>

        {!isEmbed && (
          <div style={{ marginBottom: 32 }}>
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
          </div>
        )}

        {/* Reference Matrix */}
        <section style={{ marginBottom: 36 }}>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: '#f8fafc', margin: '0 0 12px 0' }}>
            Pre-Flop Isolation Raise Sizing &amp; Range Construction Matrix
          </h2>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, background: '#101a20', borderRadius: '2px', border: '1px solid #1e293b' }}>
              <caption style={{ textAlign: 'left', fontWeight: 600, padding: '8px 0', color: '#94a3b8' }}>
                Standard Pre-Flop Isolation Raise Formulas, Flop Pot Sizes, Resulting SPR, And Recommended Hand Ranges
              </caption>
              <thead>
                <tr style={{ borderBottom: '1px solid #1e293b', color: '#25c8ff', textAlign: 'left' }}>
                  <th scope="col" style={{ padding: '10px 14px' }}>Limper Scenario</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Standard Sizing Rule</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Heads-Up Flop Pot</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Flop SPR (Stack)</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>ISO Range Guideline</th>
                </tr>
              </thead>
              <tbody>
                {ISO_BENCHMARK_TABLE.map((row) => (
                  <tr key={row.scenario} style={{ borderBottom: '1px solid #1e293b' }}>
                    <td style={{ padding: '10px 14px', fontWeight: 700, color: '#f8fafc' }}>{row.scenario}</td>
                    <td style={{ padding: '10px 14px', color: '#25c8ff', fontWeight: 700 }}>{row.isoFormula}</td>
                    <td style={{ padding: '10px 14px', color: '#38bdf8', fontWeight: 700 }}>{row.headsUpFlopPot}</td>
                    <td style={{ padding: '10px 14px', color: '#34d399', fontWeight: 700 }}>{row.flopSpr}</td>
                    <td style={{ padding: '10px 14px', color: '#cbd5e1' }}>{row.recommendedRange}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Cross-Links */}
        <section style={{ marginBottom: 32, padding: 20, background: '#101a20', borderRadius: '2px', border: '1px solid #1e293b' }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: '#f8fafc', margin: '0 0 12px 0' }}>
            Related Smarter.Poker Preflop &amp; Postflop Sizing Calculators
          </h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link href="/tools/3bet-calculator" style={{ padding: '8px 14px', background: '#25c8ff', color: '#020608', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 700 }}>
              GTO 3-Bet, Squeeze &amp; 4-Bet Calculator
            </Link>
            <Link href="/tools/spr-calculator" style={{ padding: '8px 14px', background: '#020608', color: '#38bdf8', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 700 }}>
              SPR &amp; Geometric Bet Sizing Calculator
            </Link>
            <Link href="/tools/preflop-ranges" style={{ padding: '8px 14px', background: '#020608', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              13x13 GTO Preflop Range Matrix
            </Link>
            <Link href="/tools/rake-calculator" style={{ padding: '8px 14px', background: '#020608', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              Live Cash Game Rake Calculator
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
