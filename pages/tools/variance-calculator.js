/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  POKER VARIANCE & DOWNSWING SIMULATOR (/tools/variance-calculator)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Interactive poker winrate confidence interval, standard deviation swing,
 * probability of loss, and expected downswing threshold simulator.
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
import SmarterScheduleAlertBar from '../../src/components/seo/SmarterScheduleAlertBar';
import SmarterScheduleEmbedBox from '../../src/components/seo/SmarterScheduleEmbedBox';
import SmarterCalculatorSaveBar from '../../src/components/seo/SmarterCalculatorSaveBar';
import CalculatorShareAndPresets from '../../src/components/tools/CalculatorShareAndPresets';
import { hubProductSchema } from '../../src/lib/seo/hubPageSchema';
import { useSolvedSpotUrlSync } from '../../src/lib/seo/solvedSpotEngine';
import { renderVarianceCalculatorMarkdown } from '../../src/lib/seo/markdownIngestion.mjs';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import {
  VARIANCE_DROP_NOTE,
  VARIANCE_MODEL_NOTE,
  dropDepthRatio,
  solveVariance,
  varianceBenchmarkRows,
} from '../../src/lib/poker/tools/variance-calculator.mjs';

const SD_FORMAT_PRESETS = [
  { id: 'nlhe-6max', label: 'NLHE 6-Max (85 BB/100)', sd: 85 },
  { id: 'nlhe-fr', label: 'NLHE Full Ring (65 BB/100)', sd: 65 },
  { id: 'live-cash', label: 'Live Cash (75 BB/100)', sd: 75 },
  { id: 'plo-6max', label: 'PLO 6-Max (135 BB/100)', sd: 135 },
  { id: 'plo5', label: 'PLO5 (165 BB/100)', sd: 165 },
];

// Reference rows are computed by the variance module from the winrate and
// standard deviation each row states. Nothing in this table is typed in.
const VARIANCE_BENCHMARK_TABLE = varianceBenchmarkRows();

// The worked example quoted in the Direct Answer and the FAQ, solved by the
// same module as the calculator so the prose can never drift from the tool.
const EXAMPLE = solveVariance({ wr: 4.5, sd: 85, hands: 50000 });
const EXAMPLE_MIN_HANDS = EXAMPLE.minHands95.toLocaleString('en-US');
const EXAMPLE_LOSS_PCT = EXAMPLE.probLossPct.toFixed(1);
const PLO4_DEPTH_RATIO = dropDepthRatio(135, 85).toFixed(1);
const PLO5_DEPTH_RATIO = dropDepthRatio(165, 85).toFixed(1);

const VARIANCE_CALCULATOR_FAQS = [
  {
    question: 'How Do You Calculate Poker Variance And Confidence Intervals?',
    answer:
      'Over N Hundred-Hand Blocks (N = Total Hands / 100), Expected Value Scales Linearly As N * Winrate, While Standard Deviation Scales With The Square Root Of Volume As Sqrt(N) * SD_100. Your 95.4% Confidence Interval Is Expected EV Plus Or Minus 2.0 Standard Deviations.',
  },
  {
    question: 'How Many Hands Are Needed To Prove A Winning Poker Winrate With 95% Confidence?',
    answer:
      `The Minimum Sample Size For 95% Statistical Confidence That Your True Winrate Exceeds Zero Is N_Hands = ((1.96 * SD_100) / Winrate)^2 * 100. A 4.5 BB/100 Winner With An 85 BB/100 Standard Deviation Needs About ${EXAMPLE_MIN_HANDS} Hands Before Zero Falls Outside The 95% Confidence Interval.`,
  },
  {
    question: 'Why Do PLO Players Experience Much Larger Downswings Than Hold\'em Players?',
    answer:
      `Because Pot-Limit Omaha Equities Run Much Closer Together Preflop And Postflop (Often 55% Vs 45%), Standard Deviation Rises From About 85 BB/100 In NLHE To 135-165 BB/100 In PLO. Drop Depth Scales With Variance (Standard Deviation Squared) Divided By Winrate, So At The Same Winrate PLO4 Drops Run About ${PLO4_DEPTH_RATIO}x Deeper And PLO5 Drops About ${PLO5_DEPTH_RATIO}x Deeper.`,
  },
];

export default function VarianceCalculatorPage({
  initialWinrate = 4.5,
  initialSd = 85,
  initialHands = 50000,
  initialHandsPerHour = 85,
  initialBigBlind = 5,
}) {
  const router = useRouter();
  const [winrate, setWinrate] = useState(initialWinrate);
  const [sd, setSd] = useState(initialSd);
  const [hands, setHands] = useState(initialHands);
  const [handsPerHour, setHandsPerHour] = useState(initialHandsPerHour);
  const [bigBlind, setBigBlind] = useState(initialBigBlind);
  const [copiedLink, setCopiedLink] = useState(false);

  // Restores go through the module's own parser so a shared wr=0 stays 0.
  const restore = useMemo(
    () => ({
      wr: (v) => setWinrate(solveVariance({ wr: v }).winrate),
      sd: (v) => setSd(solveVariance({ sd: v }).stdDev),
      hands: (v) => setHands(Math.min(1000000, solveVariance({ hands: v }).hands)),
      hph: (v) => setHandsPerHour(solveVariance({ hph: v }).handsPerHour),
      bb: (v) => setBigBlind(solveVariance({ bb: v }).bigBlind),
    }),
    []
  );

  useEffect(() => {
    if (!router.isReady) return;
    const q = router.query;
    Object.keys(restore).forEach((key) => {
      if (q[key] !== undefined) restore[key](q[key]);
    });
  }, [router.isReady, router.query, restore]);

  useSolvedSpotUrlSync({ wr: winrate, sd, hands, hph: handsPerHour, bb: bigBlind }, restore);

  const metrics = useMemo(() => {
    // All math lives in src/lib/poker/tools/variance-calculator.mjs.
    // A cleared winrate field means zero, as it always has on this page.
    const solved = solveVariance({ wr: winrate === '' ? 0 : winrate, sd, hands, hph: handsPerHour, bb: bigBlind });
    const drop = (n) => (n === null ? 'Any Depth' : n.toFixed(1));

    return {
      safeWr: solved.winrate,
      safeSd: solved.stdDev,
      safeHands: solved.hands,
      safeHph: solved.handsPerHour,
      safeBb: solved.bigBlind,
      totalHours: solved.hours.toFixed(0),
      expectedEvBb: Math.round(solved.evBb),
      expectedEvDollars: Math.round(solved.evDollars),
      totalStdDevBb: Math.round(solved.sdBb),
      totalStdDevDollars: Math.round(solved.sdDollars),
      probLossPct: solved.probLossPct.toFixed(2),
      minHands95Conf: solved.minHands95,
      downswing50PctBi: drop(solved.drop50BuyIns),
      downswing10PctBi: drop(solved.drop10BuyIns),
      downswing5PctBi: drop(solved.drop5BuyIns),
      bands: solved.bands.map((band) => ({
        label: band.label,
        sdMult: band.sdMult,
        lowBb: Math.round(band.lowBb),
        highBb: Math.round(band.highBb),
        lowDollars: Math.round(band.lowDollars),
        highDollars: Math.round(band.highDollars),
        lowWr: band.lowWinrate.toFixed(2),
        highWr: band.highWinrate.toFixed(2),
      })),
    };
  }, [winrate, sd, hands, handsPerHour, bigBlind]);

  const handleCopyScenarioLink = () => {
    if (typeof window === 'undefined' || !navigator?.clipboard) return;
    const shareUrl = `${window.location.origin}/tools/variance-calculator?wr=${metrics.safeWr}&sd=${metrics.safeSd}&hands=${metrics.safeHands}&hph=${metrics.safeHph}&bb=${metrics.safeBb}`;
    navigator.clipboard.writeText(shareUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const canonicalPath = '/tools/variance-calculator';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageDesc =
    'Calculate Poker Winrate Confidence Intervals, Probability Of Loss, Standard Deviation Swings, And Expected Downswings Across Any Hand Sample.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: 'Smarter.Poker Variance & Downswing Simulator',
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'Poker Variance & Standard Deviation Confidence Calculator',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools'],
        ['Poker Variance & Downswing Simulator', canonicalPath],
      ],
      faqs: VARIANCE_CALCULATOR_FAQS,
      howTo: {
        name: 'How To Simulate Poker Variance And Confidence Intervals',
        description: pageDesc,
        steps: [
          {
            name: 'Enter Your True Winrate And Format Standard Deviation',
            text: 'Input Your Expected True Winrate In BB/100 And Select A Format Standard Deviation Preset (NLHE 6-Max 85, PLO 135, Or Live Cash 75).',
          },
          {
            name: 'Set Total Hands Played, Hands Per Hour, And Big Blind Size',
            text: 'Specify Your Sample Volume From 1,000 To 1,000,000 Hands And Your Stake Big Blind Dollar Value.',
          },
          {
            name: 'Inspect 1-SD, 2-SD, And 3-SD Confidence Intervals And Loss Probability',
            text: 'Review Your Probability Of Running Below Zero And The Drop Depths You Have A 50%, 10% And 5% Chance Of Ever Reaching, In 100BB Buy-Ins.',
          },
        ],
      },
    });
  }, [pageDesc]);

  const isEmbed = router.query?.embed === 'true';

  return (
    <div style={{ minHeight: isEmbed ? 'auto' : '100vh', background: '#020608', color: '#e2e8f0', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <SEOHead
        title="Poker Variance & Downswing Simulator"
        description="Calculate Poker Winrate Confidence Intervals, Probability Of Loss, Standard Deviation Swings, And Expected Downswings Across Any Hand Sample."
        canonical="/tools/variance-calculator"
        jsonLd={schema}
      />

      <main style={{ maxWidth: 1060, margin: '0 auto', padding: isEmbed ? '16px 14px 24px' : '40px 20px 80px' }}>
        {!isEmbed && (
          <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 18 }}>
            <Link href="/" style={{ color: '#25c8ff', textDecoration: 'none' }}>Smarter.Poker</Link>
            {' / '}
            <Link href="/tools" style={{ color: '#25c8ff', textDecoration: 'none' }}>Poker Tools</Link>
            {' / '}
            <span>Poker Variance &amp; Downswing Simulator</span>
          </nav>
        )}

        <h1 style={{ fontSize: isEmbed ? 22 : 32, fontWeight: 800, color: '#f8fafc', margin: '0 0 14px 0', lineHeight: 1.2 }}>
          Poker Variance &amp; Downswing Simulator
        </h1>

        {!isEmbed && (
          <>
            <SmarterScheduleAlertBar
              variant="tool"
              label="Poker Variance Simulator"
              redirectPath="/tools/variance-calculator"
            />
            <p style={{ fontSize: 16, lineHeight: 1.65, color: '#cbd5e1', margin: '0 0 22px 0' }}>
              <strong>Direct Answer:</strong> Poker Variance Scales With The <strong>Square Root Of Hand Volume</strong> While Expected Value Grows Linearly. Even A Strong <strong>4.5 BB/100 Winner In 6-Max NLHE (85 BB/100 SD)</strong> Faces A <strong>{EXAMPLE_LOSS_PCT}% Probability Of Being A Net Loser Over 50,000 Hands</strong> And Requires About <strong>{EXAMPLE_MIN_HANDS} Hands</strong> To Prove A Positive Winrate With 95% Statistical Confidence.
            </p>
            <CalculatorShareAndPresets
              toolTitle="Poker Variance And Downswing Simulator"
              toolPath={canonicalPath}
              summaryText={`${metrics.safeWr} BB/100 Winrate (${metrics.safeSd} BB/100 SD) Over ${metrics.safeHands.toLocaleString('en-US')} Hands: Expected EV = ${metrics.expectedEvBb.toLocaleString('en-US')} BB | Loss Probability = ${metrics.probLossPct}%`}
              presets={[
                { id: 'p_online_6max', label: 'Online 6-Max Winner (4.5 BB/100, 85 SD, 50K Hands)', wr: 4.5, sd: 85, hands: 50000, hph: 200, bb: 2 },
                { id: 'p_live_crusher', label: 'Live $2/$5 Crusher (9.0 BB/100, 75 SD, 30K Hands)', wr: 9.0, sd: 75, hands: 30000, hph: 30, bb: 5 },
                { id: 'p_plo_highvar', label: 'PLO 6-Max Specialist (5.0 BB/100, 135 SD, 100K Hands)', wr: 5.0, sd: 135, hands: 100000, hph: 150, bb: 5 },
              ]}
              onSelectPreset={(p) => {
                setWinrate(p.wr);
                setSd(p.sd);
                setHands(p.hands);
                setHandsPerHour(p.hph);
                setBigBlind(p.bb);
              }}
            />
          </>
        )}

        {/* Interactive Simulator */}
        <section
          aria-label="Interactive Poker Variance Simulator"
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
              Interactive Confidence Interval &amp; Downswing Calculator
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

          {/* Standard Deviation Format Presets */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 20 }}>
            {SD_FORMAT_PRESETS.map((preset) => {
              const active = Number(sd) === preset.sd;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setSd(preset.sd)}
                  style={{
                    padding: '8px 14px',
                    background: active ? '#25c8ff' : '#020608',
                    border: active ? '1px solid #25c8ff' : '1px solid #334155',
                    borderRadius: '2px',
                    color: active ? '#020608' : '#e2e8f0',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          {/* Inputs Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: 14, marginBottom: 22 }}>
            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                True Winrate (BB/100)
                <input
                  type="number"
                  step="0.5"
                  min="-20"
                  max="40"
                  value={winrate}
                  onChange={(e) => setWinrate(e.target.value)}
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
                Std Deviation (BB/100)
                <input
                  type="number"
                  step="5"
                  min="20"
                  max="300"
                  value={sd}
                  onChange={(e) => setSd(e.target.value)}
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
                />
              </label>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Total Hands Played
                <input
                  type="number"
                  step="5000"
                  min="1000"
                  max="1000000"
                  value={hands}
                  onChange={(e) => setHands(e.target.value)}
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
                Hands Per Hour (30-250)
                <input
                  type="number"
                  step="5"
                  min="20"
                  max="500"
                  value={handsPerHour}
                  onChange={(e) => setHandsPerHour(e.target.value)}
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
                Big Blind Size ($)
                <input
                  type="number"
                  step="1"
                  min="0.1"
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
          </div>

          {/* KPI Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14, marginBottom: 22 }}>
            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #25c8ff' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Expected Net EV (Mean)
              </div>
              <div style={{ fontSize: 26, fontWeight: 800, color: '#25c8ff', marginTop: 4 }}>
                {metrics.expectedEvBb.toLocaleString('en-US')} BB (${metrics.expectedEvDollars.toLocaleString('en-US')})
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                Sample Duration: ~{metrics.totalHours} Playing Hours
              </div>
            </div>

            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #38bdf8' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Probability Of Running Below Zero
              </div>
              <div style={{ fontSize: 26, fontWeight: 800, color: '#38bdf8', marginTop: 4 }}>
                {metrics.probLossPct}%
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                1-SD Sample Swing: +/-{metrics.totalStdDevBb.toLocaleString('en-US')} BB
              </div>
            </div>

            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #1e293b' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Minimum Hands For 95% Confidence
              </div>
              <div style={{ fontSize: 26, fontWeight: 800, color: '#34d399', marginTop: 4 }}>
                {metrics.minHands95Conf ? `${metrics.minHands95Conf.toLocaleString('en-US')} Hands` : 'N/A (Non-Positive WR)'}
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                Formula: (1.96 * SD / WR)^2 * 100
              </div>
            </div>

            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #1e293b' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Chance Of Ever Dropping This Far Below Your Current Bankroll (100BB BI)
              </div>
              <div style={{ fontSize: 18, fontWeight: 800, color: '#f8fafc', marginTop: 6 }}>
                50% Chance: {metrics.downswing50PctBi} BI | 5% Chance: {metrics.downswing5PctBi} BI
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                10% Chance: {metrics.downswing10PctBi} Buy-Ins. {VARIANCE_DROP_NOTE} Uses {metrics.safeWr} BB/100 And {metrics.safeSd} BB/100 SD.
              </div>
            </div>
          </div>

          <p style={{ margin: '0 0 18px 0', fontSize: 12, lineHeight: 1.6, color: '#94a3b8' }}>
            {VARIANCE_MODEL_NOTE}
          </p>

          {/* Confidence Intervals Table */}
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, background: '#020608', borderRadius: '2px', border: '1px solid #1e293b' }}>
              <caption style={{ textAlign: 'left', fontWeight: 600, padding: '8px 12px', color: '#94a3b8' }}>
                Winrate Confidence Intervals Across {metrics.safeHands.toLocaleString('en-US')} Hands ({metrics.safeWr} BB/100 Mean, {metrics.safeSd} BB/100 SD)
              </caption>
              <thead>
                <tr style={{ borderBottom: '1px solid #1e293b', color: '#25c8ff', textAlign: 'left' }}>
                  <th scope="col" style={{ padding: '10px 14px' }}>Confidence Interval Band</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Worst-Case Bound (BB)</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Best-Case Bound (BB)</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Dollar Swing Range ($)</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Observed Winrate Range (BB/100)</th>
                </tr>
              </thead>
              <tbody>
                {metrics.bands.map((b) => (
                  <tr key={b.label} style={{ borderBottom: '1px solid #1e293b' }}>
                    <td style={{ padding: '10px 14px', fontWeight: 700, color: '#f8fafc' }}>{b.label}</td>
                    <td style={{ padding: '10px 14px', fontWeight: 700, color: b.lowBb >= 0 ? '#34d399' : '#f87171' }}>
                      {b.lowBb.toLocaleString('en-US')} BB
                    </td>
                    <td style={{ padding: '10px 14px', fontWeight: 700, color: '#34d399' }}>
                      +{b.highBb.toLocaleString('en-US')} BB
                    </td>
                    <td style={{ padding: '10px 14px', color: '#38bdf8', fontWeight: 700 }}>
                      ${b.lowDollars.toLocaleString('en-US')} To ${b.highDollars.toLocaleString('en-US')}
                    </td>
                    <td style={{ padding: '10px 14px', color: '#25c8ff', fontWeight: 600 }}>
                      {b.lowWr} To +{b.highWr} BB/100
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {!isEmbed && (
          <div style={{ marginBottom: 32 }}>
            <SmarterCalculatorSaveBar
              toolSlug="variance-calculator"
              toolName="Poker Variance Simulator"
              eyebrow="Free Variance Cloud Sync"
              title="Save This Variance & Downswing Simulation Free"
              description="Store Winrate Confidence Intervals, Loss Probability & Downswing Benchmarks In Your Free Account."
              ctaLabel="Save Variance Spot Free"
              summaryText={`${metrics.safeWr} BB/100 (${metrics.safeSd} SD) Over ${metrics.safeHands.toLocaleString('en-US')} Hands: Mean EV ${metrics.expectedEvBb.toLocaleString('en-US')} BB, Loss Risk ${metrics.probLossPct}%`}
              redirectPath={canonicalPath}
            />
            <SmarterAccountUnlockGate
              variant="calculator-pro"
              context="tools-variance-calculator"
              redirectPath={canonicalPath}
            />
            <SmarterScheduleEmbedBox
              embedUrl="https://smarter.poker/tools/variance-calculator?embed=1"
              label="Embed This Free Variance Simulator On Your Site"
              iframeTitle="Smarter.Poker Free Variance Simulator"
              description="Paste This Zero-Cookie Iframe On Any Poker Blog, Bankroll Guide, Or Club Site To Give Readers An Interactive Variance Simulator."
              height={580}
            />
          </div>
        )}

        {/* Reference Matrix */}
        <section style={{ marginBottom: 36 }}>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: '#f8fafc', margin: '0 0 12px 0' }}>
            Standard Deviation &amp; Downswing Benchmarks By Poker Format
          </h2>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, background: '#101a20', borderRadius: '2px', border: '1px solid #1e293b' }}>
              <caption style={{ textAlign: 'left', fontWeight: 600, padding: '8px 0', color: '#94a3b8' }}>
                Every Figure Is Computed From The Standard Deviation And Winrate Shown In Its Row. The Drop Column Is The Depth You Have A 5% Chance Of Ever Falling Below Your Current Bankroll.
              </caption>
              <thead>
                <tr style={{ borderBottom: '1px solid #1e293b', color: '#25c8ff', textAlign: 'left' }}>
                  <th scope="col" style={{ padding: '10px 14px' }}>Poker Format</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Assumed Std Dev And Winrate</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Hands For 95% Confidence</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Drop Ever Reached With 5% Chance</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Buy-Ins For 1% Risk Of Ruin</th>
                </tr>
              </thead>
              <tbody>
                {VARIANCE_BENCHMARK_TABLE.map((row) => (
                  <tr key={row.format} style={{ borderBottom: '1px solid #1e293b' }}>
                    <td style={{ padding: '10px 14px', fontWeight: 700, color: '#f8fafc' }}>{row.format}</td>
                    <td style={{ padding: '10px 14px', color: '#25c8ff', fontWeight: 700 }}>{row.stdDev} BB/100 SD At {row.winrate.toFixed(1)} BB/100</td>
                    <td style={{ padding: '10px 14px', color: '#38bdf8', fontWeight: 700 }}>{row.handsFor95.toLocaleString('en-US')} Hands</td>
                    <td style={{ padding: '10px 14px', color: '#cbd5e1' }}>{row.drop5BuyIns.toFixed(1)} Buy-Ins</td>
                    <td style={{ padding: '10px 14px', color: '#34d399', fontWeight: 700 }}>{row.buyInsForOnePctRor} Buy-Ins</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Cross-Links */}
        <section style={{ marginBottom: 32, padding: 20, background: '#101a20', borderRadius: '2px', border: '1px solid #1e293b' }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: '#f8fafc', margin: '0 0 12px 0' }}>
            Related Smarter.Poker Bankroll, Winrate &amp; Staking Calculators
          </h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link href="/tools/bankroll-calculator" style={{ padding: '8px 14px', background: '#25c8ff', color: '#020608', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 700 }}>
              Risk Of Ruin &amp; Bankroll Calculator
            </Link>
            <Link href="/tools/poker-winrate-calculator" style={{ padding: '8px 14px', background: '#020608', color: '#38bdf8', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 700 }}>
              BB/100 To $/Hr Winrate Converter
            </Link>
            <Link href="/tools/staking-calculator" style={{ padding: '8px 14px', background: '#020608', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              Tournament Staking &amp; Markup Calculator
            </Link>
            <Link href="/tools/format-quiz" style={{ padding: '8px 14px', background: '#020608', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              Poker Format Selector Quiz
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
              title="Track Your Real Variance & Downswing Recovery Free"
              description="Log Cash & MTT Sessions In Bankroll Manager To Compare Real Results Against Variance Models Free."
              primaryLabel="Create Free Account"
              primaryHref="/auth/signup?redirect=/tools/variance-calculator&src=variance-calc"
              secondaryLabel="Sign In"
              secondaryHref="/auth/login?redirect=/tools/variance-calculator"
            />

            <FaqSection faqs={VARIANCE_CALCULATOR_FAQS} />

            <CitationBacklinkBox
              title="Poker Variance & Downswing Simulator"
              canonicalUrl={canonicalUrl}
              badgeType="gto"
              badgeLabel="Variance & Confidence Solver"
              badgeValue="1-SD / 2-SD / 3-SD & Downswing Math"
              summary="Interactive Poker Variance Simulator Computing Confidence Intervals, Probability Of Loss, And Expected Downswing Thresholds."
              slug="variance-calculator"
            />

            <AiPromptLauncher
              title="Poker Variance & Downswing Simulator"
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
    const renderToolDocumentationMarkdown = () =>
      renderVarianceCalculatorMarkdown({
        wr: query?.wr ?? query?.winrate,
        sd: query?.sd ?? query?.stdDev,
        hands: query?.hands,
      });
    const md = renderToolDocumentationMarkdown('variance-calculator');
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
