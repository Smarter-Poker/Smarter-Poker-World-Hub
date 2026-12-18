/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  TOURNAMENT LATE-REGISTRATION & RE-ENTRY ICM EV CALCULATOR (/tools/late-reg-calculator)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Prices one late-registration starting stack with exact Malmuth-Harville ICM
 * (every opponent still in assumed to hold an equal stack) against a payout
 * ladder built by the payout calculator module, from buy-in, fee %, total
 * entries and % of the field remaining. All math lives in
 * src/lib/poker/tools/late-reg-calculator.mjs. The projected net EV lines add
 * the player's own ROI and skill-kept inputs and are labelled as estimates.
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
import r3 from '../../src/components/tools/ToolPagesR3.module.css';
import { hubProductSchema } from '../../src/lib/seo/hubPageSchema';
import { useSolvedSpotUrlSync } from '../../src/lib/seo/solvedSpotEngine';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import {
  LATE_REG_DEFAULTS,
  LATE_REG_MODEL_LINE,
  LATE_REG_PROJECTION_LINE,
  formatSignedPct,
  lateRegReferenceLadder,
  solveLateRegSpot,
} from '../../src/lib/poker/tools/late-reg-calculator.mjs';
import { PAYOUT_STRUCTURE_PRESETS, resolvePayoutPreset, toNumber } from '../../src/lib/poker/tools/payout-calculator.mjs';

const LATE_REG_PRESETS = [
  {
    id: 'preset_max_late_15bb',
    label: 'Max Late-Reg At 15BB (50% Field Eliminated)',
    buyIn: 500,
    rakePct: 10,
    totalEntries: 400,
    fieldRemainingPct: 50,
    lateRegBb: 15,
    playerRoiPct: 18,
  },
  {
    id: 'preset_25bb_circuit',
    label: 'Circuit Event At 25BB (65% Field Remaining)',
    buyIn: 1100,
    rakePct: 11,
    totalEntries: 650,
    fieldRemainingPct: 65,
    lateRegBb: 25,
    playerRoiPct: 22,
  },
  {
    id: 'preset_wsop_freeze',
    label: 'WSOP $1,500 Late Entry At 20BB (55% Left)',
    buyIn: 1500,
    rakePct: 11,
    totalEntries: 2200,
    fieldRemainingPct: 55,
    lateRegBb: 20,
    playerRoiPct: 25,
  },
  {
    id: 'preset_online_high_rake',
    label: 'Online $109 MTT Max Late-Reg At 15BB (45% Left)',
    buyIn: 109,
    rakePct: 8.3,
    totalEntries: 1000,
    fieldRemainingPct: 45,
    lateRegBb: 15,
    playerRoiPct: 12,
  },
];

// Figures quoted in the copy are computed from the same module as the
// calculator, for the page's opening inputs.
const DEFAULT_SPOT = solveLateRegSpot(LATE_REG_DEFAULTS);
const money = (n) => Number(n).toFixed(2);

const LATE_REG_FAQS = [
  {
    question: 'Why Does Late-Registering A Poker Tournament Increase Your Starting Stack ICM Dollar Value?',
    answer:
      `The Prize Pool Already Holds Every Entry, But Only The Survivors Can Win It, And ICM Values A Short Stack At More Than Its Share Of The Chips. With ${DEFAULT_SPOT.playersRemaining} Of ${DEFAULT_SPOT.entries} Entries Left And Equal Opponent Stacks, Exact Malmuth-Harville ICM Prices One Starting Stack At ${DEFAULT_SPOT.icmMultiplier.toFixed(3)}x Its Level 1 Value (${formatSignedPct(DEFAULT_SPOT.freeIcmPct)}). The Gain Is Real But Modest, And It Depends On The Payout Ladder: Under Winner-Take-All It Is Zero.`,
  },
  {
    question: 'When Is Entering At Level 1 More Profitable Than Max Late-Registration?',
    answer:
      'Entering At Level 1 Is More Profitable When The Skill Edge You Give Up By Skipping The Early Levels Is Worth More Than The ICM Gain From Waiting. The Calculator Shows Both Sides Using Your Own ROI And The Share Of Your Edge You Expect To Keep; Those Two Inputs Are Your Assumptions, Not Computed Values.',
  },
  {
    question: 'How Does Late-Registration Affect Your Tournament Hourly Winrate ($/Hr)?',
    answer:
      'Late-Registering Removes The Hours Spent In The Early Levels From Each Entry, So The Same Dollar EV Is Earned In Less Time. This Calculator Prices The Stack, Not The Hours: Divide Each Net EV By The Hours You Expect To Play To Compare Hourly Rates.',
  },
];

export default function LateRegCalculatorPage() {
  const router = useRouter();
  const [buyIn, setBuyIn] = useState(500);
  const [rakePct, setRakePct] = useState(10);
  const [totalEntries, setTotalEntries] = useState(400);
  const [fieldRemainingPct, setFieldRemainingPct] = useState(50);
  const [lateRegBb, setLateRegBb] = useState(15);
  const [playerRoiPct, setPlayerRoiPct] = useState(18);
  const [skillKeptPct, setSkillKeptPct] = useState(LATE_REG_DEFAULTS.keepPct);
  const [payoutPresetId, setPayoutPresetId] = useState(LATE_REG_DEFAULTS.payout);
  const [activePresetId, setActivePresetId] = useState('preset_max_late_15bb');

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
    // An empty value falls back to the default; a typed 0 stays 0.
    if (q.buyin !== undefined) setBuyIn(Math.max(1, toNumber(q.buyin, LATE_REG_DEFAULTS.buyIn)));
    if (q.rake !== undefined) setRakePct(Math.max(0, Math.min(90, toNumber(q.rake, LATE_REG_DEFAULTS.rakePct))));
    if (q.entries !== undefined) setTotalEntries(Math.max(2, toNumber(q.entries, LATE_REG_DEFAULTS.entries)));
    if (q.rem !== undefined) setFieldRemainingPct(Math.max(0, Math.min(100, toNumber(q.rem, LATE_REG_DEFAULTS.remPct))));
    if (q.bb !== undefined) setLateRegBb(toNumber(q.bb, LATE_REG_DEFAULTS.bb));
    if (q.roi !== undefined) setPlayerRoiPct(toNumber(q.roi, LATE_REG_DEFAULTS.roiPct));
    if (q.keep !== undefined) setSkillKeptPct(Math.max(0, Math.min(100, toNumber(q.keep, LATE_REG_DEFAULTS.keepPct))));
    if (q.payout !== undefined) {
      const found = resolvePayoutPreset(q.payout);
      if (found) setPayoutPresetId(found.id);
    }
  }, [router.isReady, router.query]);

  useSolvedSpotUrlSync({
    buyin: buyIn,
    rake: rakePct,
    entries: totalEntries,
    rem: fieldRemainingPct,
    bb: lateRegBb,
    roi: playerRoiPct,
    keep: skillKeptPct,
    payout: payoutPresetId,
  });

  const handleSelectPreset = (preset) => {
    setActivePresetId(preset.id);
    setBuyIn(preset.buyIn);
    setRakePct(preset.rakePct);
    setTotalEntries(preset.totalEntries);
    setFieldRemainingPct(preset.fieldRemainingPct);
    setLateRegBb(preset.lateRegBb);
    setPlayerRoiPct(preset.playerRoiPct);
    if (router.isReady) {
      router.replace(
        {
          pathname: '/tools/late-reg-calculator',
          query: {
            buyin: preset.buyIn,
            rake: preset.rakePct,
            entries: preset.totalEntries,
            rem: preset.fieldRemainingPct,
            bb: preset.lateRegBb,
            roi: preset.playerRoiPct,
            keep: skillKeptPct,
            payout: payoutPresetId,
          },
        },
        undefined,
        { shallow: true }
      );
    }
  };

  // All math lives in src/lib/poker/tools/late-reg-calculator.mjs.
  const spotInput = useMemo(
    () => ({
      buyIn,
      rakePct,
      entries: totalEntries,
      remPct: fieldRemainingPct,
      bb: lateRegBb,
      roiPct: playerRoiPct,
      keepPct: skillKeptPct,
      payout: payoutPresetId,
    }),
    [buyIn, rakePct, totalEntries, fieldRemainingPct, lateRegBb, playerRoiPct, skillKeptPct, payoutPresetId]
  );

  const metrics = useMemo(() => {
    const spot = solveLateRegSpot(spotInput);
    return {
      spot,
      safeBuyIn: spot.buyIn,
      safeRake: spot.rakePct,
      safeEntries: spot.entries,
      safeRemainingPct: spot.remPct,
      safeBb: spot.bb,
      safeRoi: spot.roiPct,
      netBuyInToPool: money(spot.level1StackValue),
      lateRegIcmEntryValue: money(spot.icmEntryValue),
      freeIcmDollarGained: money(spot.freeIcmDollars),
      freeIcmPctGained: spot.freeIcmPct.toFixed(1),
      level1NetEv: money(spot.level1NetEv),
      lateRegNetEv: money(spot.lateRegNetEv),
      requiredRoiAtLevel1: spot.breakEvenEdgeLevel1Pct === null ? '0.0' : spot.breakEvenEdgeLevel1Pct.toFixed(1),
      requiredRoiAtLateReg: spot.breakEvenEdgeLateRegPct === null ? '0.0' : spot.breakEvenEdgeLateRegPct.toFixed(1),
    };
  }, [spotInput]);

  const ladderRows = useMemo(() => lateRegReferenceLadder(spotInput), [spotInput]);

  const canonicalPath = '/tools/late-reg-calculator';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageDesc =
    'Price A Tournament Late-Registration Starting Stack With Exact Malmuth-Harville ICM (Equal Opponent Stacks), See The ICM Equity Gained Over Level 1, And Compare Projected Net EV.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: 'Tournament Late-Reg ICM EV Calculator',
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'Tournament Late-Registration & Re-Entry ICM Calculator',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools'],
        ['Tournament Late-Reg ICM Calculator', canonicalPath],
      ],
      faqs: LATE_REG_FAQS,
      howTo: {
        name: 'How To Calculate Tournament Late-Registration ICM Equity Gain',
        description: pageDesc,
        steps: [
          {
            name: 'Enter Tournament Buy-In, Rake Percentage, And Total Entries',
            text: 'Input The Gross Buy-In, House Rake Fee Percentage, And Projected Total Field Size.',
          },
          {
            name: 'Set Remaining Field Percentage And Late-Reg Stack Depth',
            text: 'Enter The Percentage Of Entrants Still Alive At Max Late-Reg And Your Starting Big Blind Stack.',
          },
          {
            name: 'Compare Level 1 Vs Max Late-Reg ICM Entry Value And Net EV',
            text: 'Inspect The ICM Dollar Equity Gained And The Edge Over The Field Needed To Break Even.',
          },
        ],
      },
    });
  }, [pageDesc]);

  const summaryText = `$${metrics.safeBuyIn} MTT (${metrics.safeRake}% Rake, ${metrics.spot.playersRemaining} Of ${metrics.safeEntries} Entries Left At ${metrics.safeBb}BB): Level 1 Stack Value = $${metrics.netBuyInToPool} | Late-Reg ICM Stack Value = $${metrics.lateRegIcmEntryValue} (${formatSignedPct(metrics.spot.freeIcmPct)} ICM Equity, Exact ICM With Equal Opponent Stacks, ${metrics.spot.payoutLabel})`;

  const directAnswer = (
    <p className="sd-tool-lead">
      <strong>Direct Answer:</strong> A Late-Registration Starting Stack Is Worth More Than The Same Stack At Level 1, But By Less Than Often Claimed. With <strong>{DEFAULT_SPOT.playersRemaining} Of {DEFAULT_SPOT.entries} Entries Left</strong> And Equal Opponent Stacks, Exact Malmuth-Harville ICM Prices It At <strong>{DEFAULT_SPOT.icmMultiplier.toFixed(3)}x Its Level 1 Value ({formatSignedPct(DEFAULT_SPOT.freeIcmPct)})</strong> On The {DEFAULT_SPOT.payoutLabel}. The Gain Depends On The Payout Ladder And On How Uneven The Remaining Stacks Are.
    </p>
  );

  return (
    <>
      <SEOHead
        title="Tournament Late-Reg ICM EV Calculator"
        description={pageDesc}
        canonical={canonicalPath}
        jsonLd={schema}
      />

      <ToolPageShell
        slug="late-reg-calculator"
        crumb="Tournament Late-Reg ICM EV Calculator"
        heading="Tournament Late-Registration & Re-Entry ICM EV Calculator"
        helpAnswer={directAnswer}
        faqs={LATE_REG_FAQS}
        intro={(
          <>
            {directAnswer}
            <div className={r3.inlineRow}>
              <Link href="/search" className="sd-button">
                Press Cmd+K To Search All 400+ Tools &amp; Guides
              </Link>
            </div>
          </>
        )}
      >
        <CalculatorShareAndPresets
          toolTitle="Tournament Late-Reg ICM EV Calculator"
          toolPath={canonicalPath}
          summaryText={summaryText}
          presets={LATE_REG_PRESETS}
          onSelectPreset={handleSelectPreset}
          activePresetId={activePresetId}
        />

        <section className="sd-panel sd-tool-panel" aria-label="Interactive Late-Registration ICM Calculator">
          <h2 className="sd-section-title">
            Configure Buy-In, Rake, Field Attrition &amp; Late-Reg Stack Depth
          </h2>

          <div className="sd-tool-fields">
            <label className="sd-field">
              <span className="sd-field-label">Total Tournament Buy-In ($)</span>
              <input
                className="sd-input"
                type="number"
                inputMode="decimal"
                min="5"
                step="50"
                value={buyIn}
                onChange={(e) => setBuyIn(e.target.value)}
              />
            </label>

            <label className="sd-field">
              <span className="sd-field-label">Rake &amp; Staff Fee (% Of Buy-In)</span>
              <input
                className="sd-input"
                type="number"
                inputMode="decimal"
                min="0"
                max="30"
                step="0.5"
                value={rakePct}
                onChange={(e) => setRakePct(e.target.value)}
              />
            </label>

            <label className="sd-field">
              <span className="sd-field-label">Total Tournament Entries</span>
              <input
                className="sd-input"
                type="number"
                inputMode="numeric"
                min="2"
                step="50"
                value={totalEntries}
                onChange={(e) => setTotalEntries(e.target.value)}
              />
            </label>

            <label className="sd-field">
              <span className="sd-field-label">% Field Remaining At Late-Reg</span>
              <input
                className="sd-input"
                type="number"
                inputMode="decimal"
                min="1"
                max="100"
                step="5"
                value={fieldRemainingPct}
                onChange={(e) => setFieldRemainingPct(e.target.value)}
              />
            </label>

            <label className="sd-field">
              <span className="sd-field-label">Late-Reg Starting Depth (BB, Display Only)</span>
              <select
                className="sd-select"
                value={lateRegBb}
                onChange={(e) => setLateRegBb(Number(e.target.value))}
              >
                {[15, 20, 25, 30].map((bbVal) => (
                  <option key={bbVal} value={bbVal}>
                    {bbVal} Big Blinds At Entry
                  </option>
                ))}
              </select>
            </label>

            <label className="sd-field">
              <span className="sd-field-label">Your Full-Tournament ROI (%)</span>
              <input
                className="sd-input"
                type="number"
                inputMode="decimal"
                min="-30"
                max="150"
                step="1"
                value={playerRoiPct}
                onChange={(e) => setPlayerRoiPct(e.target.value)}
              />
            </label>

            <label className="sd-field">
              <span className="sd-field-label">Skill Edge Kept Entering Late (%, Your Assumption)</span>
              <input
                className="sd-input"
                type="number"
                inputMode="decimal"
                min="0"
                max="100"
                step="5"
                value={skillKeptPct}
                onChange={(e) => setSkillKeptPct(e.target.value)}
              />
            </label>

            <label className="sd-field">
              <span className="sd-field-label">Payout Structure</span>
              <select
                className="sd-select"
                value={payoutPresetId}
                onChange={(e) => setPayoutPresetId(e.target.value)}
              >
                {PAYOUT_STRUCTURE_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="sd-tool-metrics">
            <div className="sd-metric">
              <span className="sd-metric-label">Level 1 Starting Stack Value</span>
              <span className="sd-metric-value">${metrics.netBuyInToPool}</span>
              <span className="sd-metric-note">Projected Level 1 Net EV (Your {metrics.safeRoi}% ROI): ${metrics.level1NetEv}</span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">Late-Reg ICM Entry Value</span>
              <span className="sd-metric-value sd-emphasis">${metrics.lateRegIcmEntryValue}</span>
              <span className="sd-metric-note">Projected Late-Reg Net EV ({metrics.spot.keepPct}% Of Edge Kept): ${metrics.lateRegNetEv}</span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">ICM Equity Gained Over Level 1</span>
              <span className="sd-metric-value sd-emphasis">+${metrics.freeIcmDollarGained} ({formatSignedPct(metrics.spot.freeIcmPct)})</span>
              <span className="sd-metric-note">
                {metrics.spot.playersRemaining} Of {metrics.spot.entries} Left, {metrics.spot.placesPaid} Paid, Cash Chance {metrics.spot.cashProbabilityPct.toFixed(1)}%
              </span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">Break-Even Edge Over The Field</span>
              <span className="sd-metric-value">{metrics.requiredRoiAtLateReg}<span className="sd-metric-unit">%</span></span>
              <span className="sd-metric-note">Vs {metrics.requiredRoiAtLevel1}% Needed At Level 1</span>
            </div>
          </div>

          <p className="sd-tool-note">
            {LATE_REG_MODEL_LINE} Here: You Hold 1 Starting Stack ({metrics.safeBb} BB), Each Of The {metrics.spot.playersRemaining - 1} Opponents Holds {metrics.spot.opponentStackStarts.toFixed(2)} Starting Stacks ({metrics.spot.opponentStackBb.toFixed(1)} BB), And The Prize Pool Of ${metrics.spot.prizePool.toLocaleString('en-US')} Is Paid On The {metrics.spot.payoutLabel}. Break-Even Edge = (Buy-In - Stack Value) / Stack Value. {LATE_REG_PROJECTION_LINE}
          </p>
        </section>

        <SmarterCalculatorSaveBar
          toolSlug="late-reg-calculator"
          toolName="Tournament Late-Reg ICM EV Calculator"
          eyebrow="Free MTT Cloud Sync"
          title="Save This Late-Registration ICM EV Spot Free"
          description="Store Late-Entry Equity Boosts, Starting Stack Depths & Tournament ROI Projections Free."
          ctaLabel="Save Late-Reg Spot Free"
          summaryText={summaryText}
          redirectPath={canonicalPath}
        />
        <SmarterAccountUnlockGate
          variant="calculator-pro"
          context="tools-late-reg-calculator"
          redirectPath={canonicalPath}
        />

        <section className="sd-panel sd-tool-panel">
          <h2 className="sd-section-title">
            Tournament Field Attrition &amp; Late-Registration ICM Boost Matrix
          </h2>
          <div className="sd-tool-table-frame">
            <table className="sd-tool-table sd-stack">
              <caption>
                Exact Malmuth-Harville Value Of One Starting Stack By Share Of Field Remaining, Computed For Your Inputs Above (${metrics.safeBuyIn} Buy-In, {metrics.safeRake}% Fee, {metrics.safeEntries} Entries, {metrics.spot.payoutLabel}), Equal Opponent Stacks Assumed
              </caption>
              <thead>
                <tr>
                  <th scope="col">Field Remaining</th>
                  <th scope="col">ICM Equity Boost</th>
                  <th scope="col">Stack Value</th>
                  <th scope="col">Break-Even Edge</th>
                  <th scope="col">Share Of Fee Recovered</th>
                </tr>
              </thead>
              <tbody>
                {ladderRows.map((row) => (
                  <tr key={row.remPct}>
                    <td className="sd-cell-head" data-label="Field Remaining">{row.remPct}% ({row.playersRemaining} Of {row.entries} Players)</td>
                    <td className="sd-cell-emphasis" data-label="ICM Equity Boost">{formatSignedPct(row.freeIcmPct)}</td>
                    <td className="sd-cell-value" data-label="Stack Value">${money(row.icmEntryValue)}</td>
                    <td data-label="Break-Even Edge">{row.breakEvenEdgeLateRegPct === null ? 'N/A' : `${row.breakEvenEdgeLateRegPct.toFixed(1)}%`}</td>
                    <td data-label="Share Of Fee Recovered">{row.feeRecoveredPct === null ? 'No Fee' : `${row.feeRecoveredPct.toFixed(1)}%`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <SmarterConversionCta
          compact
          eyebrow="Free Smarter.Poker Account"
          title="Save Late-Registration ICM Spots & Track MTT EV Free"
          description="Bookmark Re-Entry Equity Calculations, Log Tournament ROI, And Practice 107 Free GTO Games."
          primaryLabel="Create Free Account"
          primaryHref="/auth/signup?redirect=/tools/late-reg-calculator&src=late-reg"
          secondaryLabel="Sign In"
          secondaryHref="/auth/login?redirect=/tools/late-reg-calculator"
        />

        <FaqSection faqs={LATE_REG_FAQS} />

        <CitationBacklinkBox
          title="Tournament Late-Reg ICM EV Calculator"
          canonicalUrl={canonicalUrl}
          badgeType="gto"
          badgeLabel="Late-Reg ICM Calculator"
          badgeValue="Exact Equal-Stack ICM"
          summary="Prices A Late-Registration Starting Stack With Exact Malmuth-Harville ICM Against Equal Opponent Stacks And A Stated Payout Ladder, With The Break-Even Edge Over The Field."
          slug="late-reg-calculator"
        />

        <AiPromptLauncher
          title="Tournament Late-Reg ICM EV Calculator"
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
    const md = renderHubToolMarkdown('/tools/late-reg-calculator', query);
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
