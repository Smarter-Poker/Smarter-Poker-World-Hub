/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  POKER WINRATE CONFIDENCE-INTERVAL & SAMPLE SIZE CALCULATOR (/tools/winrate-confidence-calculator)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Computes 70%, 95%, and 99% Confidence Interval bounds ([Low, High]),
 * Probability of Being a True Losing Player (P(Winrate < 0) via normal CDF),
 * and Required Hands/Hours to prove winrate within +/- 2 bb/100.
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
import { hubProductSchema } from '../../src/lib/seo/hubPageSchema';
import { useSolvedSpotUrlSync } from '../../src/lib/seo/solvedSpotEngine';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';

import {
  MARGIN_TABLE_NLH_SD,
  MARGIN_TABLE_PLO_SD,
  TARGET_MARGIN_BB100,
  WINRATE_CONFIDENCE_MODEL_NOTE,
  handsForTargetMarginNlh,
  margin95Bb100,
  marginTableRows,
  solveWinrateConfidence,
} from '../../src/lib/poker/tools/winrate-confidence-calculator.mjs';

const CONFIDENCE_PRESETS = [
  {
    id: 'preset_online_nlh_50k',
    label: 'Online NLH Grinder (5.5 BB/100 Over 50,000 Hands)',
    unitMode: 'bb100',
    observedWinrate: 5.5,
    stdDev: 85,
    sampleHands: 50000,
    handsPerHour: 250,
  },
  {
    id: 'preset_live_2_5_500hr',
    label: 'Live $2/$5 Pro (9.0 BB/100 Over 15,000 Hands / 500 Hrs)',
    unitMode: 'bb100',
    observedWinrate: 9.0,
    stdDev: 95,
    sampleHands: 15000,
    handsPerHour: 30,
  },
  {
    id: 'preset_plo_high_var',
    label: 'Online PLO4 Grinder (6.0 BB/100, 130 SD Over 40,000 Hands)',
    unitMode: 'bb100',
    observedWinrate: 6.0,
    stdDev: 130,
    sampleHands: 40000,
    handsPerHour: 220,
  },
  {
    id: 'preset_live_hourly_dollars',
    label: 'Live Cash Tracker ($45/Hr Winrate, $450/Hr SD Over 300 Hrs)',
    unitMode: 'hourly',
    observedWinrate: 45,
    stdDev: 450,
    sampleHands: 9000,
    handsPerHour: 30,
  },
];

// Margin rows are computed by the confidence module. Nothing is typed in.
const SAMPLE_BENCHMARK_TABLE = marginTableRows();
const TARGET_HANDS_NLH = handsForTargetMarginNlh();
const LIVE_YEAR_MARGIN = margin95Bb100(90, 30000).toFixed(1);

const WINRATE_CONF_FAQS = [
  {
    question: 'How Do You Calculate The 95% Confidence Interval Around Your Poker Winrate?',
    answer:
      'Divide Your Standard Deviation Per 100 Hands By The Square Root Of (Total Hands / 100) To Find Your Standard Error (SE). Multiply SE By 1.96 To Get Your 95% Confidence Margin: True Winrate Lies Within Observed Winrate +/- (1.96 * SE) With 95% Probability.',
  },
  {
    question: 'Why Do Live Cash Game Players Need Hundreds Of Hours To Prove Their True Hourly Winrate?',
    answer:
      `Live Cash Tables Deal Roughly 27 To 32 Hands Per Hour. A Full Year Of 1,000 Live Hours At 30 Hands Per Hour Equals Only 30,000 Hands, Where A Standard Deviation Of 90 BB/100 Still Produces A 95% Margin Of Error Of +/- ${LIVE_YEAR_MARGIN} BB/100.`,
  },
  {
    question: 'How Many Hands Are Needed To Prove Your Winrate Within +/- 2 BB/100?',
    answer:
      `Using The Formula N_100 = (1.96 * SD / ${TARGET_MARGIN_BB100.toFixed(1)})^2, A Standard 6-Max NLH Grinder With An ${MARGIN_TABLE_NLH_SD} BB/100 Standard Deviation Needs About ${Math.round(TARGET_HANDS_NLH / 100).toLocaleString('en-US')} Blocks Of 100 Hands (${TARGET_HANDS_NLH.toLocaleString('en-US')} Total Hands) To Pin Down Their True Winrate Within +/- ${TARGET_MARGIN_BB100.toFixed(1)} BB/100 At 95% Confidence.`,
  },
];

export default function WinrateConfidenceCalculatorPage() {
  const router = useRouter();
  const [unitMode, setUnitMode] = useState('bb100');
  const [observedWinrate, setObservedWinrate] = useState(5.5);
  const [stdDev, setStdDev] = useState(85);
  const [sampleHands, setSampleHands] = useState(50000);
  const [handsPerHour, setHandsPerHour] = useState(250);
  const [activePresetId, setActivePresetId] = useState('preset_online_nlh_50k');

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

  // Restores go through the module's own parser so a shared wr=0 stays 0.
  // `winrate` is accepted as an alias of `wr`.
  useEffect(() => {
    if (!router.isReady) return;
    const q = router.query;
    if (q.mode === 'bb100' || q.mode === 'hourly') setUnitMode(q.mode);
    const wrParam = q.wr ?? q.winrate;
    if (wrParam !== undefined) setObservedWinrate(solveWinrateConfidence({ wr: wrParam }).winrate);
    if (q.sd !== undefined) setStdDev(solveWinrateConfidence({ sd: q.sd }).stdDev);
    if (q.hands !== undefined) setSampleHands(solveWinrateConfidence({ hands: q.hands }).hands);
    if (q.hph !== undefined) setHandsPerHour(solveWinrateConfidence({ hph: q.hph }).handsPerHour);
  }, [router.isReady, router.query]);

  useSolvedSpotUrlSync({
    mode: unitMode,
    wr: observedWinrate,
    sd: stdDev,
    hands: sampleHands,
    hph: handsPerHour,
  });

  const handleSelectPreset = (preset) => {
    setActivePresetId(preset.id);
    setUnitMode(preset.unitMode);
    setObservedWinrate(preset.observedWinrate);
    setStdDev(preset.stdDev);
    setSampleHands(preset.sampleHands);
    setHandsPerHour(preset.handsPerHour);
    if (router.isReady) {
      router.replace(
        {
          pathname: '/tools/winrate-confidence-calculator',
          query: {
            mode: preset.unitMode,
            wr: preset.observedWinrate,
            sd: preset.stdDev,
            hands: preset.sampleHands,
            hph: preset.handsPerHour,
          },
        },
        undefined,
        { shallow: true }
      );
    }
  };

  const metrics = useMemo(() => {
    // All math lives in src/lib/poker/tools/winrate-confidence-calculator.mjs.
    const solved = solveWinrateConfidence({
      mode: unitMode,
      // A cleared winrate field means zero, as it always has on this page.
      wr: observedWinrate === '' ? 0 : observedWinrate,
      sd: stdDev,
      hands: sampleHands,
      hph: handsPerHour,
    });
    const count = (n) => (n === null ? null : n.toLocaleString('en-US'));

    // BB/100 mode: sample for a +/- 2 BB/100 margin from the SD entered.
    // Hourly mode: the SD is in dollars, so the card reports the sample at
    // which zero leaves the 95% interval at the observed hourly rate instead.
    const sampleCard =
      solved.mode === 'bb100'
        ? {
            title: `Sample For A 95% Margin Of +/- ${TARGET_MARGIN_BB100} BB/100`,
            primary: `${count(solved.handsForTargetMargin)} Hands`,
            secondary: `Approx ${count(solved.hoursForTargetMargin)} Hours At ${solved.handsPerHour} Hands/Hr, From Your ${solved.stdDev} BB/100 SD`,
          }
        : {
            title: 'Sample For The 95% Interval To Exclude Zero',
            primary: solved.hoursToExcludeZero === null ? 'N/A (Winrate Is Not Positive)' : `${count(solved.hoursToExcludeZero)} Hours`,
            secondary:
              solved.hoursToExcludeZero === null
                ? 'A Non-Positive Observed Winrate Can Never Exclude Zero From Below'
                : `Approx ${count(solved.handsToExcludeZero)} Hands At ${solved.handsPerHour} Hands/Hr, From Your $${solved.stdDev}/Hr SD`,
          };

    return {
      safeWr: solved.winrate,
      safeSd: solved.stdDev,
      safeHands: solved.hands,
      safeHph: solved.handsPerHour,
      hoursPlayed: Math.round(solved.hours),
      standardError: solved.standardError.toFixed(2),
      ci70Low: solved.ci70.low.toFixed(2),
      ci70High: solved.ci70.high.toFixed(2),
      ci95Low: solved.ci95.low.toFixed(2),
      ci95High: solved.ci95.high.toFixed(2),
      ci99Low: solved.ci99.low.toFixed(2),
      ci99High: solved.ci99.high.toFixed(2),
      probTrueLosingPct: solved.probTrueLosingPct.toFixed(1),
      sampleCard,
      unitLabel: solved.unitLabel,
    };
  }, [unitMode, observedWinrate, stdDev, sampleHands, handsPerHour]);

  const canonicalPath = '/tools/winrate-confidence-calculator';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageDesc =
    'Calculate 70%, 95%, And 99% Poker Winrate Confidence Intervals, Probability Of Being A True Losing Player, And Required Sample Size In Hands And Live Hours.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: 'Poker Winrate Confidence Calculator',
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'Poker Winrate Confidence Interval & Sample Size Calculator',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools'],
        ['Winrate Confidence Calculator', canonicalPath],
      ],
      faqs: WINRATE_CONF_FAQS,
      howTo: {
        name: 'How To Calculate Your Poker Winrate Confidence Interval And Loss Probability',
        description: pageDesc,
        steps: [
          {
            name: 'Choose Online (BB/100) Or Live Cash (BB/Hr) Winrate Mode',
            text: 'Toggle Between Online Big Blinds Per 100 Hands And Live Cash Game Hourly Winrate.',
          },
          {
            name: 'Enter Observed Winrate, Standard Deviation, And Sample Size',
            text: 'Input Your Measured Winrate, Format Standard Deviation, And Total Hands Or Live Hours Logged.',
          },
          {
            name: 'Inspect 70%, 95%, And 99% Confidence Bounds And True-Loser Probability',
            text: 'Review Your True Winrate Confidence Intervals And The Exact Sample Size Needed For +-2 BB/100 Precision.',
          },
        ],
      },
    });
  }, [pageDesc]);

  const summaryText = `Observed Winrate: ${metrics.safeWr} ${metrics.unitLabel} (SD ${metrics.safeSd} Over ${metrics.safeHands.toLocaleString('en-US')} Hands / ${metrics.hoursPlayed} Hrs) | 95% CI: [${metrics.ci95Low}, ${metrics.ci95High}] ${metrics.unitLabel} | P(True Winrate < 0): ${metrics.probTrueLosingPct}%`;

  const directAnswer = (
    <p className="sd-tool-lead">
      <strong>Direct Answer:</strong> Because Texas Holdem Carries An Average Standard Deviation Of <strong>85 To 100 BB/100</strong> (And Pot-Limit Omaha <strong>125 To 145 BB/100</strong>), Even A <strong>50,000-Hand Sample</strong> Still Has A 95% Confidence Margin Of <strong>+/- {margin95Bb100(MARGIN_TABLE_NLH_SD, 50000).toFixed(1)} BB/100</strong> At An {MARGIN_TABLE_NLH_SD} BB/100 Standard Deviation. Use This Calculator To Compute Your 70%, 95%, And 99% Winrate Bounds.
    </p>
  );
  const fields = [
    { key: 'wr', label: `Observed Winrate (${metrics.unitLabel})`, value: observedWinrate, set: setObservedWinrate, step: '0.5' },
    { key: 'sd', label: `Standard Deviation (${metrics.unitLabel})`, value: stdDev, set: setStdDev, min: '5', step: '5' },
    { key: 'hands', label: 'Total Hands Played', value: sampleHands, set: setSampleHands, min: '100', step: '1000' },
    { key: 'hph', label: 'Hands Per Hour (30 Live / 250 Online)', value: handsPerHour, set: setHandsPerHour, min: '15', max: '1000', step: '5' },
  ];

  return (
    <>
      <SEOHead
        title="Poker Winrate Confidence Calculator"
        description={pageDesc}
        canonical={canonicalPath}
        jsonLd={schema}
      />

      <ToolPageShell
        slug="winrate-confidence-calculator"
        crumb="Winrate Confidence Calculator"
        heading="Poker Winrate Confidence-Interval & Sample Size Calculator"
        helpAnswer={directAnswer}
        faqs={WINRATE_CONF_FAQS}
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
          toolTitle="Poker Winrate Confidence Calculator"
          toolPath={canonicalPath}
          summaryText={summaryText}
          presets={CONFIDENCE_PRESETS}
          onSelectPreset={handleSelectPreset}
          activePresetId={activePresetId}
        />

        <section
          aria-label="Interactive Winrate Confidence Solver"
          className="sd-panel sd-tool-panel"
        >
          <h2 className="sd-section-title">
            Enter Observed Winrate, Standard Deviation &amp; Hand Sample
          </h2>

          <div className="sd-tool-fields">
            <label className="sd-field">
              <span className="sd-field-label">Measurement Mode</span>
              <select
                className="sd-select"
                value={unitMode}
                onChange={(e) => setUnitMode(e.target.value)}
              >
                <option value="bb100">BB/100 Hands Mode</option>
                <option value="hourly">Live Hourly ($/Hr) Mode</option>
              </select>
            </label>

            {fields.map((field) => (
              <label key={field.key} className="sd-field">
                <span className="sd-field-label">{field.label}</span>
                <input
                  className="sd-input"
                  type="number"
                  inputMode="decimal"
                  min={field.min}
                  max={field.max}
                  step={field.step}
                  value={field.value}
                  onChange={(e) => field.set(e.target.value)}
                />
              </label>
            ))}
          </div>

          <div className="sd-tool-metrics">
            <div className="sd-metric">
              <span className="sd-metric-label">70% Confidence Interval (1 SD)</span>
              <span className="sd-metric-value sd-metric-status">
                [{metrics.ci70Low}, {metrics.ci70High}]<span className="sd-metric-unit">{metrics.unitLabel}</span>
              </span>
              <span className="sd-metric-note">
                Standard Error: +/- {metrics.standardError} {metrics.unitLabel}
              </span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">95% Confidence Interval (1.96 SD)</span>
              <span className="sd-metric-value sd-emphasis sd-metric-status">
                [{metrics.ci95Low}, {metrics.ci95High}]<span className="sd-metric-unit">{metrics.unitLabel}</span>
              </span>
              <span className="sd-metric-note">
                99% CI Bounds: [{metrics.ci99Low}, {metrics.ci99High}]
              </span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">P(True Winrate &lt; 0) Losing Risk</span>
              <span className="sd-metric-value sd-emphasis">
                {metrics.probTrueLosingPct}<span className="sd-metric-unit">%</span>
              </span>
              <span className="sd-metric-note">
                Normal CDF Probability You Are Actually Under 0
              </span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">{metrics.sampleCard.title}</span>
              <span className="sd-metric-value sd-metric-status">
                {metrics.sampleCard.primary}
              </span>
              <span className="sd-metric-note">
                {metrics.sampleCard.secondary}
              </span>
            </div>
          </div>
          <p className="sd-tool-note">
            {WINRATE_CONFIDENCE_MODEL_NOTE}
          </p>
        </section>

        <SmarterCalculatorSaveBar
          toolSlug="winrate-confidence-calculator"
          toolName="Poker Winrate Confidence Calculator"
          eyebrow="Free Sample Cloud Sync"
          title="Save This Winrate Confidence Interval Free"
          description="Store Observed BB/100 Winrates, Sample Sizes & True-Winrate Confidence Ranges Across Devices."
          ctaLabel="Save Confidence Spot Free"
          summaryText={summaryText}
          redirectPath={canonicalPath}
        />
        <SmarterAccountUnlockGate
          variant="calculator-pro"
          context="tools-winrate-confidence-calculator"
          redirectPath={canonicalPath}
        />

        <section className="sd-panel sd-tool-panel">
          <h2 className="sd-section-title">
            95% Winrate Margin Of Error By Sample Size (NLH Vs PLO)
          </h2>
          <div className="sd-tool-table-frame">
            <table className="sd-tool-table sd-stack">
              <caption>
                Comparison Of 95% Confidence Margins Between NLH ({MARGIN_TABLE_NLH_SD} BB/100 SD) And PLO4 ({MARGIN_TABLE_PLO_SD} BB/100 SD), Computed As 1.96 × SD / Square Root Of (Hands / 100)
              </caption>
              <thead>
                <tr>
                  <th scope="col">Hand Sample Size</th>
                  <th scope="col">NLH 95% Margin</th>
                  <th scope="col">PLO4 95% Margin</th>
                  <th scope="col">Statistical Reliability</th>
                </tr>
              </thead>
              <tbody>
                {SAMPLE_BENCHMARK_TABLE.map((row) => (
                  <tr key={row.sampleSize}>
                    <td className="sd-cell-head" data-label="Hand Sample Size">{row.sampleSize}</td>
                    <td className="sd-cell-emphasis" data-label="NLH 95% Margin">+/- {row.nlhMargin95.toFixed(1)} BB/100</td>
                    <td className="sd-cell-value" data-label="PLO4 95% Margin">+/- {row.ploMargin95.toFixed(1)} BB/100</td>
                    <td data-label="Statistical Reliability">{row.reliability}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <SmarterConversionCta
          compact
          eyebrow="Free Smarter.Poker Account"
          title="Track Your Sample Size & True Winrate Confidence Free"
          description="Log Every Live And Online Session In Bankroll Manager To Build Verified Sample Size And Unlock 107 GTO Games."
          primaryLabel="Create Free Account"
          primaryHref="/auth/signup?redirect=/tools/winrate-confidence-calculator&src=winrate-confidence"
          secondaryLabel="Sign In"
          secondaryHref="/auth/login?redirect=/tools/winrate-confidence-calculator"
        />

        <FaqSection faqs={WINRATE_CONF_FAQS} />

        <CitationBacklinkBox
          title="Poker Winrate Confidence Calculator"
          canonicalUrl={canonicalUrl}
          badgeType="gto"
          badgeLabel="Winrate CI Engine"
          badgeValue="70% / 95% / 99% Interval Solver"
          summary="Calculates Poker Winrate Confidence Intervals, True Losing Probability, And Sample Size Requirements."
          slug="winrate-confidence-calculator"
        />

        <AiPromptLauncher
          title="Poker Winrate Confidence Calculator"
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
    const md = renderHubToolMarkdown('/tools/winrate-confidence-calculator', query);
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
