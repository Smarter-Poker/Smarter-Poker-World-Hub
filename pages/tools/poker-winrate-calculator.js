/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  POKER WINRATE, BB/100 & HOURLY RATE VARIANCE CALCULATOR
 * ═══════════════════════════════════════════════════════════════════════════════
 * Interactive public calculator & reference hub at /tools/poker-winrate-calculator
 * (and raw Markdown at /tools/poker-winrate-calculator.md).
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
import { hubProductSchema } from '../../src/lib/seo/hubPageSchema';
import { useSolvedSpotUrlSync } from '../../src/lib/seo/solvedSpotEngine';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import {
  ANNUAL_PACE_HOURS,
  POKER_WINRATE_MODEL_NOTE,
  SAMPLE_TABLE_LIVE_HPH,
  bb100FromBbPerHour,
  readPokerWinrateInputs,
  sampleSizeRows,
  solvePokerWinrate,
  stakesBenchmarkRows,
} from '../../src/lib/poker/tools/poker-winrate-calculator.mjs';

// Both reference tables are computed by the winrate module from the pace,
// winrates and standard deviation they state. Nothing is typed in.
const STAKES_WINRATE_BENCHMARKS = stakesBenchmarkRows();
const SAMPLE_SIZE_CONFIDENCE = sampleSizeRows();
const sampleRow = (hands) => SAMPLE_SIZE_CONFIDENCE.find((row) => row.hands === hands);
// $50/Hr at a $5 big blind is 10 BB/Hr; at 28 hands per hour that is this many BB/100.
const FAQ_EXAMPLE_BB100 = bb100FromBbPerHour(50 / 5, 28).toFixed(1);

const POKER_WINRATE_CALCULATOR_FAQS = [
  {
    question: 'How Do You Convert Live Poker Hourly Rate Into BB/100?',
    answer:
      `Divide Your Hourly Dollar Winrate By The Big Blind Size To Find Big Blinds Won Per Hour (BB/Hr), Then Multiply By 100 And Divide By Hands Dealt Per Hour (Typically 27 To 30 Hands Per Hour In Live Cash Games). Winning $50/Hr At $2/$5 (10 BB/Hr At 28 Hands/Hr) Equals ${FAQ_EXAMPLE_BB100} BB/100.`,
  },
  {
    question: 'What Is A Good BB/100 Winrate In Live Vs. Online Cash Games?',
    answer:
      'In Live $1/$3 And $2/$5 No-Limit Hold\'em, Strong Winning Players Achieve 7 To 12 BB/100 (2 To 3.5 Big Blinds Per Hour). In Competitive Online 6-Max Cash Games, A Sustainable Winning Rate Is 3 To 6 BB/100 Compensated By Multi-Tabling 300+ Hands Per Hour.',
  },
  {
    question: 'How Many Hands Are Needed To Prove Your True Poker Winrate?',
    answer:
      `At An 85 BB/100 Standard Deviation, A 10,000-Hand Sample Carries A 95% Confidence Interval Of Plus Or Minus ${sampleRow(10000).ci95Margin.toFixed(1)} BB/100. It Takes 100,000 Hands To Narrow The Margin Of Error To Plus Or Minus ${sampleRow(100000).ci95Margin.toFixed(1)} BB/100.`,
  },
];

export default function PokerWinrateCalculatorPage({
  initialProfitDollars = 4500,
  initialBigBlindDollars = 5,
  initialHoursPlayed = 150,
  initialHandsPerHour = 28,
}) {
  const [profitDollars, setProfitDollars] = useState(initialProfitDollars);
  const [bigBlindDollars, setBigBlindDollars] = useState(initialBigBlindDollars);
  const [hoursPlayed, setHoursPlayed] = useState(initialHoursPlayed);
  const [handsPerHour, setHandsPerHour] = useState(initialHandsPerHour);

  useSolvedSpotUrlSync(
    { profit: profitDollars, bb: bigBlindDollars, hours: hoursPlayed, hph: handsPerHour },
    {
      profit: (v) => setProfitDollars(readPokerWinrateInputs({ profit: v }).profit),
      bb: (v) => setBigBlindDollars(readPokerWinrateInputs({ bb: v }).bigBlind),
      hours: (v) => setHoursPlayed(readPokerWinrateInputs({ hours: v }).hours),
      hph: (v) => setHandsPerHour(readPokerWinrateInputs({ hph: v }).handsPerHour),
    }
  );

  const metrics = useMemo(() => {
    // All math lives in src/lib/poker/tools/poker-winrate-calculator.mjs.
    const solved = solvePokerWinrate({
      profit: profitDollars,
      bb: bigBlindDollars,
      hours: hoursPlayed,
      hph: handsPerHour,
    });

    return {
      safeProfit: solved.profit.toLocaleString('en-US'),
      safeBb: solved.bigBlind.toFixed(2),
      safeHours: solved.hours,
      safeHph: solved.handsPerHour,
      totalHands: solved.totalHands.toLocaleString('en-US'),
      totalBbWon: solved.totalBbWon.toFixed(1),
      bbPer100: solved.bbPer100.toFixed(2),
      hourlyDollars: solved.hourlyDollars.toFixed(2),
      hourlyBb: solved.hourlyBb.toFixed(2),
      assumedSd: solved.assumedStdDevBb100,
      ci95Margin: solved.ci95Margin.toFixed(2),
      ciLow: solved.ci95Low.toFixed(2),
      ciHigh: solved.ci95High.toFixed(2),
      annualPaceDollars: Math.round(solved.annualPaceDollars).toLocaleString('en-US'),
    };
  }, [profitDollars, bigBlindDollars, hoursPlayed, handsPerHour]);

  const canonicalPath = '/tools/poker-winrate-calculator';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageTitle = 'Poker Winrate, BB/100 & Hourly Rate Calculator';
  const pageDesc =
    'Convert Live And Online Poker Session Results Between Dollars Per Hour ($/Hr), Big Blinds Per 100 Hands (BB/100), Total Hands Played, And 95% Confidence Intervals.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: 'Smarter.Poker Winrate, BB/100 & Hourly Rate Calculator',
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'Poker Winrate Calculator',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools/poker-odds-calculator'],
        ['Poker Winrate & BB/100 Calculator', canonicalPath],
      ],
      faqs: POKER_WINRATE_CALCULATOR_FAQS,
      howTo: {
        name: 'How To Convert Poker Hourly Winrate Into BB/100 And Confidence Bounds',
        description: pageDesc,
        steps: [
          {
            name: 'Enter Total Net Profit And Big Blind Size',
            text: 'Input Your Net Dollar Profit Across Your Sample And The Big Blind Stake ($2, $3, $5, Or $10).',
          },
          {
            name: 'Input Total Hours Played And Hands Per Hour',
            text: 'Use 28 Hands/Hr For Live Full-Ring Dealers, 85 Hands/Hr For Single Online 6-Max Tables, Or 320+ Hands/Hr For Multi-Tabling.',
          },
          {
            name: 'Inspect BB/100 Winrate And 95% Confidence Interval',
            text: 'Review Your Exact BB/100 Winrate, Hourly Earnings ($/Hr), And Statistical Confidence Interval Bounds.',
          },
        ],
      },
    });
  }, [pageDesc]);

  return (
    <div style={{ minHeight: '100vh', background: '#070b14', color: '#e2e8f0', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <SEOHead
        title={pageTitle}
        description={pageDesc}
        canonical={canonicalUrl}
        jsonLd={schema}
      />

      <main style={{ maxWidth: 1020, margin: '0 auto', padding: '40px 20px 80px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 18 }}>
          <Link href="/" style={{ color: '#38bdf8', textDecoration: 'none' }}>Smarter.Poker</Link>
          {' / '}
          <Link href="/tools/poker-odds-calculator" style={{ color: '#38bdf8', textDecoration: 'none' }}>Poker Tools</Link>
          {' / '}
          <span>Poker Winrate &amp; BB/100 Calculator</span>
        </nav>

        <h1 style={{ fontSize: 32, fontWeight: 800, color: '#f8fafc', margin: '0 0 14px 0', lineHeight: 1.2 }}>
          Poker Winrate, BB/100 &amp; Hourly Rate Variance Calculator
        </h1>

        <p style={{ fontSize: 17, lineHeight: 1.65, color: '#cbd5e1', margin: '0 0 22px 0' }}>
          Poker Winrate Is Standardized In Big Blinds Won Per 100 Hands (BB/100) Online And Big Blinds Won Per Hour (BB/Hr) In Live Card Rooms. Enter Your Net Profit, Stake Size, Total Hours, And Table Pace Below To Convert Between $/Hour, BB/Hour, And BB/100 While Computing Your 95% Statistical Confidence Interval.
        </p>

        <CalculatorShareAndPresets
          toolTitle="Poker Winrate, BB/100 And Hourly Rate Calculator"
          toolPath={canonicalPath}
          summaryText={`Net Profit $${metrics.safeProfit} Over ${metrics.safeHours} Hrs (${metrics.totalHands} Hands): ${metrics.bbPer100} BB/100 ($${metrics.hourlyDollars}/Hr) | 95% CI: ${metrics.ciLow} To ${metrics.ciHigh} BB/100`}
          presets={[
            { id: 'p_live_1_3', label: 'Live $1/$3 Winner ($3,600 Over 150 Hrs @ 28 Hands/Hr)', profit: 3600, bb: 3, hours: 150, hph: 28 },
            { id: 'p_live_2_5', label: 'Live $2/$5 Crusher ($9,000 Over 200 Hrs @ 28 Hands/Hr)', profit: 9000, bb: 5, hours: 200, hph: 28 },
            { id: 'p_online_4tab', label: 'Online 6-Max 4-Tabler ($3,200 Over 100 Hrs @ 320 Hands/Hr)', profit: 3200, bb: 2, hours: 100, hph: 320 },
          ]}
          onSelectPreset={(p) => {
            setProfitDollars(p.profit);
            setBigBlindDollars(p.bb);
            setHoursPlayed(p.hours);
            setHandsPerHour(p.hph);
          }}
        />

        {/* Interactive Calculator Grid */}
        <section style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
          gap: 20,
          marginBottom: 36,
        }}>
          <div style={{ background: '#0f172a', border: '1px solid #1e293b', borderRadius: 0, padding: 24 }}>
            <h2 style={{ fontSize: 18, fontWeight: 700, color: '#f8fafc', margin: '0 0 16px 0' }}>
              1. Session Sample &amp; Stake Inputs
            </h2>

            <div style={{ marginBottom: 14 }}>
              <label htmlFor="profit-input" style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#94a3b8', marginBottom: 6 }}>
                Total Net Profit ($ Won Or Lost)
              </label>
              <input
                id="profit-input"
                type="number"
                step="100"
                value={profitDollars}
                onChange={(e) => setProfitDollars(Number(e.target.value))}
                style={{ width: '100%', padding: '10px 12px', background: '#070b14', border: '1px solid #334155', borderRadius: 0, color: '#f8fafc', fontSize: 16, fontWeight: 700 }}
              />
            </div>

            <div style={{ marginBottom: 14 }}>
              <label htmlFor="bb-dollars-input" style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#94a3b8', marginBottom: 6 }}>
                Big Blind Size ($ Per 1 BB)
              </label>
              <input
                id="bb-dollars-input"
                type="number"
                min="0.05"
                step="1"
                value={bigBlindDollars}
                onChange={(e) => setBigBlindDollars(Number(e.target.value))}
                style={{ width: '100%', padding: '10px 12px', background: '#070b14', border: '1px solid #334155', borderRadius: 0, color: '#f8fafc', fontSize: 16, fontWeight: 700 }}
              />
            </div>

            <div style={{ marginBottom: 14 }}>
              <label htmlFor="hours-input" style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#94a3b8', marginBottom: 6 }}>
                Total Hours Played
              </label>
              <input
                id="hours-input"
                type="number"
                min="1"
                value={hoursPlayed}
                onChange={(e) => setHoursPlayed(Number(e.target.value))}
                style={{ width: '100%', padding: '10px 12px', background: '#070b14', border: '1px solid #334155', borderRadius: 0, color: '#f8fafc', fontSize: 16, fontWeight: 700 }}
              />
            </div>

            <div>
              <label htmlFor="hph-input" style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#94a3b8', marginBottom: 6 }}>
                Hands Dealt Per Hour (Live = 28, Online 4-Tabling = 320)
              </label>
              <input
                id="hph-input"
                type="number"
                min="10"
                max="1500"
                value={handsPerHour}
                onChange={(e) => setHandsPerHour(Number(e.target.value))}
                style={{ width: '100%', padding: '10px 12px', background: '#070b14', border: '1px solid #334155', borderRadius: 0, color: '#f8fafc', fontSize: 16, fontWeight: 700 }}
              />
            </div>
          </div>

          <div style={{ background: '#0f172a', border: '1px solid #1e293b', borderRadius: 0, padding: 24 }}>
            <h2 style={{ fontSize: 18, fontWeight: 700, color: '#f8fafc', margin: '0 0 16px 0' }}>
              2. Standardized Winrate &amp; Variance Output
            </h2>
            <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.9, color: '#cbd5e1', fontSize: 15 }}>
              <li><strong>True Standardized Winrate:</strong> <span style={{ color: '#34d399', fontWeight: 700 }}>{metrics.bbPer100} BB / 100 Hands</span></li>
              <li><strong>Hourly Winrate ($/Hr &amp; BB/Hr):</strong> <span style={{ color: '#38bdf8', fontWeight: 700 }}>${metrics.hourlyDollars} / Hr</span> ({metrics.hourlyBb} BB / Hr)</li>
              <li><strong>Estimated Total Sample Size:</strong> {metrics.totalHands} Hands ({metrics.totalBbWon} Total BB Won)</li>
              <li><strong>Estimated 95% Interval (Assumes {metrics.assumedSd} BB/100 SD):</strong> <span style={{ color: '#38bdf8', fontWeight: 700 }}>{metrics.ciLow} To {metrics.ciHigh} BB/100</span> (±{metrics.ci95Margin} BB/100)</li>
              <li><strong>{ANNUAL_PACE_HOURS.toLocaleString('en-US')}-Hour Full-Time Annual Pace:</strong> ${metrics.annualPaceDollars} / Year</li>
            </ul>
            <p style={{ margin: '14px 0 0 0', fontSize: 12, lineHeight: 1.6, color: '#94a3b8' }}>
              {POKER_WINRATE_MODEL_NOTE}
            </p>
          </div>
        </section>

        <div style={{ marginBottom: 32 }}>
          <SmarterCalculatorSaveBar
            toolSlug="poker-winrate-calculator"
            toolName="Poker Winrate Calculator"
            eyebrow="Free Winrate Cloud Sync"
            title="Save This BB/100 & Hourly Winrate Spot Free"
            description="Keep Session Winrates, Hourly Projections & 95% Confidence Bounds Synced In Your Free Account."
            ctaLabel="Save Winrate Spot Free"
            summaryText={`Net Profit $${metrics.safeProfit} Over ${metrics.safeHours} Hrs: ${metrics.bbPer100} BB/100 ($${metrics.hourlyDollars}/Hr), 95% CI ${metrics.ciLow} To ${metrics.ciHigh}`}
            redirectPath={canonicalPath}
          />
          <SmarterAccountUnlockGate
            variant="calculator-pro"
            context="tools-poker-winrate-calculator"
            redirectPath={canonicalPath}
          />
        </div>

        {/* Reference Table 1: Live & Online Winrate Benchmarks */}
        <section style={{ marginBottom: 36 }}>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: '#f8fafc', margin: '0 0 12px 0' }}>
            Live &amp; Online Cash Game Winrate Benchmarks (BB/100 Vs. BB/Hour)
          </h2>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, background: '#0f172a', borderRadius: 0 }}>
              <caption style={{ textAlign: 'left', fontWeight: 600, padding: '8px 0', color: '#94a3b8' }}>
                Comparison Of Sustainable Solid Winner And Top Crusher Winrates Across Live And Online Cash Formats
              </caption>
              <thead>
                <tr style={{ borderBottom: '1px solid #1e293b', color: '#38bdf8', textAlign: 'left' }}>
                  <th scope="col" style={{ padding: '10px 14px' }}>Cash Game Format &amp; Stake</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Typical Pace</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Solid Winner (BB/100)</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Top Crusher (BB/100)</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Solid Hourly (BB/Hr)</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Crusher Hourly (BB/Hr)</th>
                </tr>
              </thead>
              <tbody>
                {STAKES_WINRATE_BENCHMARKS.map((row) => (
                  <tr key={row.gameFormat} style={{ borderBottom: '1px solid #1e293b' }}>
                    <td style={{ padding: '10px 14px', fontWeight: 700, color: '#f8fafc' }}>{row.gameFormat}</td>
                    <td style={{ padding: '10px 14px', color: '#cbd5e1' }}>{row.handsPerHour} Hands/Hr</td>
                    <td style={{ padding: '10px 14px', color: '#38bdf8', fontWeight: 700 }}>{row.solidWinrate.toFixed(1)} BB/100</td>
                    <td style={{ padding: '10px 14px', color: '#34d399', fontWeight: 700 }}>{row.crusherWinrate.toFixed(1)} BB/100</td>
                    <td style={{ padding: '10px 14px', color: '#cbd5e1' }}>{row.solidBbPerHour.toFixed(2)} BB/Hr</td>
                    <td style={{ padding: '10px 14px', color: '#38bdf8', fontWeight: 700 }}>{row.crusherBbPerHour.toFixed(2)} BB/Hr</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Reference Table 2: Sample Size & 95% Confidence Intervals */}
        <section style={{ marginBottom: 36 }}>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: '#f8fafc', margin: '0 0 12px 0' }}>
            Sample Size Variance &amp; 95% Confidence Interval Chart (85 BB/100 SD)
          </h2>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, background: '#0f172a', borderRadius: 0 }}>
              <caption style={{ textAlign: 'left', fontWeight: 600, padding: '8px 0', color: '#94a3b8' }}>
                Standard Error, 95% Confidence Interval Widths, And Loss Probabilities For A True 4.0 BB/100 Winner
              </caption>
              <thead>
                <tr style={{ borderBottom: '1px solid #1e293b', color: '#38bdf8', textAlign: 'left' }}>
                  <th scope="col" style={{ padding: '10px 14px' }}>Hand Sample Volume</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>1 Standard Error (68% CI)</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>95% Confidence Margin</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Loss Probability (At 4 BB/100)</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Statistical Reliability</th>
                </tr>
              </thead>
              <tbody>
                {SAMPLE_SIZE_CONFIDENCE.map((s) => (
                  <tr key={s.hands} style={{ borderBottom: '1px solid #1e293b' }}>
                    <td style={{ padding: '10px 14px', fontWeight: 700, color: '#f8fafc' }}>{s.hands.toLocaleString('en-US')} Hands (~{Math.round(s.liveHours).toLocaleString('en-US')} Live Hours At {SAMPLE_TABLE_LIVE_HPH}/Hr)</td>
                    <td style={{ padding: '10px 14px', color: '#cbd5e1' }}>+/- {s.stdError.toFixed(2)} BB/100</td>
                    <td style={{ padding: '10px 14px', color: '#38bdf8', fontWeight: 700 }}>+/- {s.ci95Margin.toFixed(2)} BB/100</td>
                    <td style={{ padding: '10px 14px', color: '#38bdf8', fontWeight: 700 }}>{s.probLossPct.toFixed(1)}% Chance In Red</td>
                    <td style={{ padding: '10px 14px', color: '#34d399', fontWeight: 700 }}>{s.reliability}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Cross-Link Navigation */}
        <section style={{ marginBottom: 32, padding: 20, background: '#0f172a', borderRadius: 0, border: '1px solid #1e293b' }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: '#f8fafc', margin: '0 0 12px 0' }}>
            Related Smarter.Poker Calculators &amp; Strategy Guides
          </h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link href="/tools/poker-odds-calculator" style={{ padding: '8px 14px', background: '#1f6feb', color: '#fff', borderRadius: 0, textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              Multiway Equity Calculator
            </Link>
            <Link href="/tools/icm-calculator" style={{ padding: '8px 14px', background: '#1e293b', color: '#e2e8f0', borderRadius: 0, textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              Tournament ICM Calculator
            </Link>
            <Link href="/tools/pot-odds-calculator" style={{ padding: '8px 14px', background: '#1e293b', color: '#e2e8f0', borderRadius: 0, textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              Pot Odds &amp; MDF Calculator
            </Link>
            <Link href="/tools/bankroll-calculator" style={{ padding: '8px 14px', background: '#1e293b', color: '#e2e8f0', borderRadius: 0, textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              Bankroll &amp; Risk Of Ruin Calculator
            </Link>
            <Link href="/tools/preflop-ranges" style={{ padding: '8px 14px', background: '#1e293b', color: '#e2e8f0', borderRadius: 0, textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              13x13 GTO Preflop Ranges
            </Link>
            <Link href="/learn/hands" style={{ padding: '8px 14px', background: '#1e293b', color: '#38bdf8', borderRadius: 0, textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              169 Starting Hand Guides
            </Link>
          </div>
        </section>

        <SmarterConversionCta
          compact
          eyebrow="Free Smarter.Poker Account"
          title="Track Your Real BB/100 & Hourly Winrate Free"
          description="Log Live And Online Sessions In Bankroll Manager To Measure True Hourly Earnings And Unlock 107 GTO Games."
          primaryLabel="Create Free Account"
          primaryHref="/auth/signup?redirect=/tools/poker-winrate-calculator&src=winrate-calc"
          secondaryLabel="Sign In"
          secondaryHref="/auth/login?redirect=/tools/poker-winrate-calculator"
        />

        <FaqSection faqs={POKER_WINRATE_CALCULATOR_FAQS} />

        <CitationBacklinkBox
          title="Poker Winrate, BB/100 & Hourly Rate Calculator"
          canonicalUrl={canonicalUrl}
          badgeType="gto"
          badgeLabel="Session Analytics Engine"
          badgeValue="BB/100 To $/Hr Converter"
          summary="Interactive Live And Online Poker Winrate Converter Between BB/100 Hands And Hourly Dollar Winrate ($/Hr)."
          slug="poker-winrate-calculator"
        />

        <AiPromptLauncher
          title="Poker Winrate, BB/100 & Hourly Rate Calculator"
          canonicalUrl={canonicalUrl}
          markdownUrl={`${canonicalUrl}.md`}
        />
      </main>
    </div>
  );
}

export async function getServerSideProps({ req, res, query }) {
  const acceptHeader = String(req?.headers?.accept || '');
  const isMarkdownRequested =
    acceptHeader.includes('text/markdown') ||
    query?.format === 'md' ||
    req?.url?.includes('format=md');

  if (isMarkdownRequested) {
    const { renderPokerWinrateCalculatorMarkdown } = await import('../../src/lib/seo/markdownIngestion.mjs');
    // The page writes profit / bb / hours / hph to the URL; the module also
    // accepts the older profitDollars / bigBlindDollars / hoursPlayed /
    // handsPerHour names.
    const mdContent = renderPokerWinrateCalculatorMarkdown(query || {});
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.write(mdContent);
    res.end();
    return { props: {} };
  }

  setPublicSeoHtmlCache(res);
  const initial = readPokerWinrateInputs(query || {});
  return {
    props: {
      initialProfitDollars: initial.profit,
      initialBigBlindDollars: initial.bigBlind,
      initialHoursPlayed: initial.hours,
      initialHandsPerHour: initial.handsPerHour,
    },
  };
}
