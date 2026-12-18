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
import ToolPageShell from '../../src/components/tools/ToolPageShell';
import ink from '../../src/components/tools/toolResultInk.module.css';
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
import { isEmbedQuery } from '../../src/lib/seo/embedMode.mjs';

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

  const isEmbed = isEmbedQuery(router.query?.embed);

  const directAnswer = (
    <p className="sd-tool-lead">
      <strong>Direct Answer:</strong> Poker Variance Scales With The <strong>Square Root Of Hand Volume</strong> While Expected Value Grows Linearly. Even A Strong <strong>4.5 BB/100 Winner In 6-Max NLHE (85 BB/100 SD)</strong> Faces A <strong>{EXAMPLE_LOSS_PCT}% Probability Of Being A Net Loser Over 50,000 Hands</strong> And Requires About <strong>{EXAMPLE_MIN_HANDS} Hands</strong> To Prove A Positive Winrate With 95% Statistical Confidence.
    </p>
  );

  return (
    <>
      <SEOHead
        title="Poker Variance & Downswing Simulator"
        description="Calculate Poker Winrate Confidence Intervals, Probability Of Loss, Standard Deviation Swings, And Expected Downswings Across Any Hand Sample."
        canonical="/tools/variance-calculator"
        jsonLd={schema}
      />

      <ToolPageShell
        slug="variance-calculator"
        crumb="Poker Variance & Downswing Simulator"
        heading="Poker Variance & Downswing Simulator"
        helpAnswer={directAnswer}
        faqs={VARIANCE_CALCULATOR_FAQS}
        intro={isEmbed ? null : directAnswer}
        embed={isEmbed}
      >
        {!isEmbed && (
          <>
            <SmarterScheduleAlertBar
              variant="tool"
              label="Poker Variance Simulator"
              redirectPath="/tools/variance-calculator"
            />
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
          className="sd-panel sd-tool-panel"
        >
          <div className="sd-tool-panel-head">
            <h2 className="sd-section-title">
              Interactive Confidence Interval &amp; Downswing Calculator
            </h2>
            <button
              type="button"
              className="sd-button sd-primary"
              data-state={copiedLink ? 'done' : undefined}
              onClick={handleCopyScenarioLink}
            >
              {copiedLink ? 'Copied Scenario Link!' : 'Copy Shareable Scenario Link'}
            </button>
          </div>

          {/* Standard Deviation Format Presets */}
          <div className="sd-calc-presets" role="group" aria-label="Standard Deviation Format Presets">
            {SD_FORMAT_PRESETS.map((preset) => {
              const active = Number(sd) === preset.sd;
              return (
                <button
                  key={preset.id}
                  type="button"
                  className="sd-button"
                  aria-pressed={active}
                  onClick={() => setSd(preset.sd)}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          {/* Inputs Grid */}
          <div className="sd-tool-fields">
            <label className="sd-field">
              <span className="sd-field-label">True Winrate (BB/100)</span>
              <input
                className="sd-input"
                type="number"
                inputMode="decimal"
                step="0.5"
                min="-20"
                max="40"
                value={winrate}
                onChange={(e) => setWinrate(e.target.value)}
              />
            </label>

            <label className="sd-field">
              <span className="sd-field-label">Std Deviation (BB/100)</span>
              <input
                className="sd-input"
                type="number"
                inputMode="decimal"
                step="5"
                min="20"
                max="300"
                value={sd}
                onChange={(e) => setSd(e.target.value)}
              />
            </label>

            <label className="sd-field">
              <span className="sd-field-label">Total Hands Played</span>
              <input
                className="sd-input"
                type="number"
                inputMode="numeric"
                step="5000"
                min="1000"
                max="1000000"
                value={hands}
                onChange={(e) => setHands(e.target.value)}
              />
            </label>

            <label className="sd-field">
              <span className="sd-field-label">Hands Per Hour (30-250)</span>
              <input
                className="sd-input"
                type="number"
                inputMode="numeric"
                step="5"
                min="20"
                max="500"
                value={handsPerHour}
                onChange={(e) => setHandsPerHour(e.target.value)}
              />
            </label>

            <label className="sd-field">
              <span className="sd-field-label">Big Blind Size ($)</span>
              <input
                className="sd-input"
                type="number"
                inputMode="decimal"
                step="1"
                min="0.1"
                value={bigBlind}
                onChange={(e) => setBigBlind(e.target.value)}
              />
            </label>
          </div>

          {/* KPI Cards */}
          <div className="sd-tool-metrics">
            <div className="sd-metric">
              <span className="sd-metric-label">Expected Net EV (Mean)</span>
              <span className={'sd-metric-value ' + (metrics.expectedEvBb < 0 ? ink.loss : metrics.expectedEvBb > 0 ? ink.gain : '')}>
                {metrics.expectedEvBb.toLocaleString('en-US')}<span className="sd-metric-unit">BB</span>
              </span>
              <span className="sd-metric-note">
                (${metrics.expectedEvDollars.toLocaleString('en-US')}) Sample Duration: About {metrics.totalHours} Playing Hours
              </span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">Probability Of Running Below Zero</span>
              <span className="sd-metric-value sd-emphasis">
                {metrics.probLossPct}<span className="sd-metric-unit">%</span>
              </span>
              <span className="sd-metric-note">
                1-SD Sample Swing: +/-{metrics.totalStdDevBb.toLocaleString('en-US')} BB
              </span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">Minimum Hands For 95% Confidence</span>
              <span className={'sd-metric-value' + (metrics.minHands95Conf ? '' : ' sd-metric-status')}>
                {metrics.minHands95Conf ? <>{metrics.minHands95Conf.toLocaleString('en-US')}<span className="sd-metric-unit">Hands</span></> : 'N/A (Non-Positive WR)'}
              </span>
              <span className="sd-metric-note">
                Formula: (1.96 * SD / WR)^2 * 100
              </span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">
                Chance Of Ever Dropping This Far Below Your Current Bankroll (100BB BI)
              </span>
              <span className="sd-metric-value sd-metric-status">
                50% Chance: {metrics.downswing50PctBi} BI | 5% Chance: {metrics.downswing5PctBi} BI
              </span>
              <span className="sd-metric-note">
                10% Chance: {metrics.downswing10PctBi} Buy-Ins. {VARIANCE_DROP_NOTE} Uses {metrics.safeWr} BB/100 And {metrics.safeSd} BB/100 SD.
              </span>
            </div>
          </div>

          <p className="sd-tool-note">
            {VARIANCE_MODEL_NOTE}
          </p>

          {/* Confidence Intervals Table */}
          <div className="sd-tool-table-frame">
            <table className="sd-tool-table sd-stack">
              <caption>
                Winrate Confidence Intervals Across {metrics.safeHands.toLocaleString('en-US')} Hands ({metrics.safeWr} BB/100 Mean, {metrics.safeSd} BB/100 SD)
              </caption>
              <thead>
                <tr>
                  <th scope="col">Confidence Interval Band</th>
                  <th scope="col">Worst-Case Bound (BB)</th>
                  <th scope="col">Best-Case Bound (BB)</th>
                  <th scope="col">Dollar Swing Range ($)</th>
                  <th scope="col">Observed Winrate Range (BB/100)</th>
                </tr>
              </thead>
              <tbody>
                {metrics.bands.map((b) => (
                  <tr key={b.label}>
                    <td className="sd-cell-head" data-label="Confidence Interval Band">{b.label}</td>
                    <td className={b.lowBb >= 0 ? ink.gain : ink.loss} data-label="Worst-Case Bound (BB)">
                      {b.lowBb.toLocaleString('en-US')} BB
                    </td>
                    <td className={ink.gain} data-label="Best-Case Bound (BB)">
                      +{b.highBb.toLocaleString('en-US')} BB
                    </td>
                    <td className="sd-cell-value" data-label="Dollar Swing Range ($)">
                      ${b.lowDollars.toLocaleString('en-US')} To ${b.highDollars.toLocaleString('en-US')}
                    </td>
                    <td className="sd-cell-emphasis" data-label="Observed Winrate Range (BB/100)">
                      {b.lowWr} To +{b.highWr} BB/100
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {!isEmbed && (
          <>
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
          </>
        )}

        {/* Reference Matrix */}
        <section className="sd-panel sd-tool-panel">
          <h2 className="sd-section-title">
            Standard Deviation &amp; Downswing Benchmarks By Poker Format
          </h2>
          <div className="sd-tool-table-frame">
            <table className="sd-tool-table sd-stack">
              <caption>
                Every Figure Is Computed From The Standard Deviation And Winrate Shown In Its Row. The Drop Column Is The Depth You Have A 5% Chance Of Ever Falling Below Your Current Bankroll.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Poker Format</th>
                  <th scope="col">Assumed Std Dev And Winrate</th>
                  <th scope="col">Hands For 95% Confidence</th>
                  <th scope="col">Drop Ever Reached With 5% Chance</th>
                  <th scope="col">Buy-Ins For 1% Risk Of Ruin</th>
                </tr>
              </thead>
              <tbody>
                {VARIANCE_BENCHMARK_TABLE.map((row) => (
                  <tr key={row.format}>
                    <td className="sd-cell-head" data-label="Poker Format">{row.format}</td>
                    <td data-label="Assumed Std Dev And Winrate">{row.stdDev} BB/100 SD At {row.winrate.toFixed(1)} BB/100</td>
                    <td className="sd-cell-value" data-label="Hands For 95% Confidence">{row.handsFor95.toLocaleString('en-US')} Hands</td>
                    <td data-label="Drop Ever Reached With 5% Chance">{row.drop5BuyIns.toFixed(1)} Buy-Ins</td>
                    <td className="sd-cell-emphasis" data-label="Buy-Ins For 1% Risk Of Ruin">{row.buyInsForOnePctRor} Buy-Ins</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Cross-Links */}
        <section className="sd-panel sd-tool-related">
          <h2 className="sd-section-title">
            Related Smarter.Poker Bankroll, Winrate &amp; Staking Calculators
          </h2>
          <div className="sd-tool-links">
            <Link href="/tools/bankroll-calculator" className="sd-button sd-primary">
              Risk Of Ruin &amp; Bankroll Calculator
            </Link>
            <Link href="/tools/poker-winrate-calculator" className="sd-button">
              BB/100 To $/Hr Winrate Converter
            </Link>
            <Link href="/tools/staking-calculator" className="sd-button">
              Tournament Staking &amp; Markup Calculator
            </Link>
            <Link href="/tools/format-quiz" className="sd-button">
              Poker Format Selector Quiz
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
