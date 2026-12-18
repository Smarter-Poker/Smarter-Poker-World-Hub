/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  2-TIER BANKROLL SHOT-TAKING, STOP-LOSS & BLENDED RISK-OF-RUIN PLANNER
 *  (pages/tools/shot-taking-calculator.js)
 * ═══════════════════════════════════════════════════════════════════════════════
 * 2-Tier Bankroll Shot-Taking Planner: Move-Down Floor, Stick Probability,
 * Ruin Through A Failed Shot And Base-Stake Rebuild Hours.
 *
 * Every number on this page comes from src/lib/poker/tools/shot-taking-calculator.mjs.
 * Do not add a formula here.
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
import { hubProductSchema } from '../../src/lib/seo/hubPageSchema';
import { useSolvedSpotUrlSync } from '../../src/lib/seo/solvedSpotEngine';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import {
  SHOT_TAKING_DEFAULTS,
  SHOT_TAKING_MODEL_LINE,
  describeShotPlan,
  finiteOr,
  formatProbabilityPct,
  formatRebuildHours,
  riskOfRuinProbability,
  shotReferenceRows,
  solveShotPlan,
} from '../../src/lib/poker/tools/shot-taking-calculator.mjs';

const SHOT_TAKING_PRESETS = [
  {
    id: 'live_2_5_to_5_10_shot',
    label: 'Live Cash Move-Up: $15,000 Bankroll ($2/$5 Base -> 3-BI Shot At $5/$10)',
    bankroll: 15000,
    baseBb: 5,
    shotBb: 10,
    stopLossBi: 3,
    wrBase: 8.5,
    wrShot: 4.5,
    sd: 85,
    hph: 30,
    targetBi: 5,
  },
  {
    id: 'live_1_3_to_2_5_shot',
    label: 'Live $1/$3 To $2/$5 Shot: $7,500 Bankroll (3-BI Stop-Loss = $1,500)',
    bankroll: 7500,
    baseBb: 3,
    shotBb: 5,
    stopLossBi: 3,
    wrBase: 10.0,
    wrShot: 6.0,
    sd: 85,
    hph: 30,
    targetBi: 5,
  },
  {
    id: 'online_100nl_to_200nl',
    label: 'Online 6-Max: $5,000 Bankroll (100NL Base -> 4-BI Shot At 200NL)',
    bankroll: 5000,
    baseBb: 1,
    shotBb: 2,
    stopLossBi: 4,
    wrBase: 5.5,
    wrShot: 3.0,
    sd: 85,
    hph: 200,
    targetBi: 5,
  },
  {
    id: 'high_stakes_10_20_shot',
    label: 'High-Stakes Shot: $45,000 Bankroll ($5/$10 Base -> 3-BI Shot At $10/$20)',
    bankroll: 45000,
    baseBb: 10,
    shotBb: 20,
    stopLossBi: 3,
    wrBase: 6.5,
    wrShot: 3.5,
    sd: 85,
    hph: 30,
    targetBi: 5,
  },
];

const dollars = (n) => `$${Math.round(n).toLocaleString('en-US')}`;

// Generated: each row is an input scenario solved by the shared module.
const SHOT_BENCHMARK_TABLE = shotReferenceRows().map(({ scenario, plan }) => ({
  transition: scenario.label,
  minShotBr: `${dollars(plan.bankroll)} (${plan.shotBuyInsNow.toFixed(1)} Shot BIs / ${(plan.bankroll / plan.baseBuyInDollars).toFixed(1)} Base BIs)`,
  stopLossTrigger: `${plan.stopLossBi} Shot Buy-Ins (${dollars(plan.stopLossDollars)} Drop To ${dollars(plan.moveDownFloorDollars)})`,
  stick: `${formatProbabilityPct(plan.stickProbability)}% At ${plan.wrShot} BB/100`,
  rebuildHours: `${formatRebuildHours(plan.rebuildHours)} At ${plan.wrBase} BB/100, ${plan.handsPerHour} Hands/Hr`,
}));

// Worked figures for the copy below, computed (never typed in).
const FAQ_UNCAPPED_ROR_PCT = formatProbabilityPct(riskOfRuinProbability(4, SHOT_TAKING_DEFAULTS.sdBb100, 1500));
const DEFAULT_PLAN = solveShotPlan(SHOT_TAKING_DEFAULTS);

const SHOT_TAKING_FAQS = [
  {
    question: 'Why Does A Mandatory Move-Down Stop-Loss Limit Shot-Taking Risk Of Ruin?',
    answer:
      `If You Stay Permanently At A Higher Stake With Only 15 Buy-Ins, A 4.0 BB/100 Winrate And An ${SHOT_TAKING_DEFAULTS.sdBb100} BB/100 Standard Deviation, The Brownian Risk Of Ruin Is ${FAQ_UNCAPPED_ROR_PCT}%. A Hard 3-Buy-In Or 4-Buy-In Stop-Loss Caps What The Shot Can Cost: If It Fails You Drop Back To Your Base Stake With The Rest Of The Bankroll Intact, And Your Remaining Risk Is The Base-Stake Risk Of Ruin From That Floor.`,
  },
  {
    question: 'How Many Shot Buy-Ins Should You Risk Before Moving Back Down?',
    answer:
      'A Common Rule Of Thumb Is To Risk 3 To 5 Buy-Ins Of The Higher Stake On A Single Shot, Sized So That A Failed Shot Still Leaves 20 To 25 Full Buy-Ins For Your Base Stake. The Calculator Shows The Exact Floor And Base Buy-Ins Left For Your Numbers.',
  },
  {
    question: 'When Should You Take A Shot At The Next Poker Stake Level?',
    answer:
      'A Common Rule Of Thumb Is To Shoot When Your Total Bankroll Reaches 18 To 22 Buy-Ins Of The Target Higher Stake And You Have A Weekend Or Prime-Evening Table Selection Window With Multiple Recreational Players At The Higher Limit.',
  },
  {
    question: 'How Is The Stick Probability Calculated?',
    answer:
      'It Is The Chance A Bankroll With Your Shot-Stake Winrate And Standard Deviation Gains The Target Number Of Buy-Ins Before It Loses The Stop-Loss Budget: (1 - Exp(-2 x Winrate x Down / SD Squared)) / (1 - Exp(-2 x Winrate x (Down + Up) / SD Squared)), With Down And Up In Big Blinds. At A Winrate Of Exactly Zero It Is Down / (Down + Up).',
  },
];

export default function ShotTakingCalculatorPage({
  initialBankroll = 15000,
  initialBaseBb = 5,
  initialShotBb = 10,
  initialStopLossBi = 3,
  initialWrBase = 8.5,
  initialWrShot = 4.5,
  initialSd = SHOT_TAKING_DEFAULTS.sdBb100,
  initialHph = SHOT_TAKING_DEFAULTS.handsPerHour,
  initialTargetBi = SHOT_TAKING_DEFAULTS.targetBi,
}) {
  const router = useRouter();
  const [bankroll, setBankroll] = useState(initialBankroll);
  const [baseBb, setBaseBb] = useState(initialBaseBb);
  const [shotBb, setShotBb] = useState(initialShotBb);
  const [stopLossBi, setStopLossBi] = useState(initialStopLossBi);
  const [wrBase, setWrBase] = useState(initialWrBase);
  const [wrShot, setWrShot] = useState(initialWrShot);
  const [sd, setSd] = useState(initialSd);
  const [hph, setHph] = useState(initialHph);
  const [targetBi, setTargetBi] = useState(initialTargetBi);
  const [activePresetId, setActivePresetId] = useState('live_2_5_to_5_10_shot');

  // Every input the page restores from the URL is also written back to it.
  // finiteOr keeps a legitimate zero (a 0 BB/100 shot winrate is a real input).
  useSolvedSpotUrlSync(
    { bankroll, baseBb, shotBb, stopLossBi, wrBase, wrShot, sd, hph, targetBi },
    {
      bankroll: (v) => setBankroll(finiteOr(v, SHOT_TAKING_DEFAULTS.bankroll)),
      baseBb: (v) => setBaseBb(finiteOr(v, SHOT_TAKING_DEFAULTS.baseBb)),
      shotBb: (v) => setShotBb(finiteOr(v, SHOT_TAKING_DEFAULTS.shotBb)),
      stopLossBi: (v) => setStopLossBi(finiteOr(v, SHOT_TAKING_DEFAULTS.stopLossBi)),
      wrBase: (v) => setWrBase(finiteOr(v, SHOT_TAKING_DEFAULTS.wrBase)),
      wrShot: (v) => setWrShot(finiteOr(v, SHOT_TAKING_DEFAULTS.wrShot)),
      sd: (v) => setSd(finiteOr(v, SHOT_TAKING_DEFAULTS.sdBb100)),
      hph: (v) => setHph(finiteOr(v, SHOT_TAKING_DEFAULTS.handsPerHour)),
      targetBi: (v) => setTargetBi(finiteOr(v, SHOT_TAKING_DEFAULTS.targetBi)),
    }
  );

  const handleSelectPreset = (preset) => {
    setActivePresetId(preset.id);
    setBankroll(preset.bankroll);
    setBaseBb(preset.baseBb);
    setShotBb(preset.shotBb);
    setStopLossBi(preset.stopLossBi);
    setWrBase(preset.wrBase);
    setWrShot(preset.wrShot);
    setSd(preset.sd);
    setHph(preset.hph);
    setTargetBi(preset.targetBi);
  };

  const plan = useMemo(
    () => solveShotPlan({ bankroll, baseBb, shotBb, stopLossBi, targetBi, wrBase, wrShot, sdBb100: sd, handsPerHour: hph }),
    [bankroll, baseBb, shotBb, stopLossBi, targetBi, wrBase, wrShot, sd, hph]
  );

  const canonicalPath = '/tools/shot-taking-calculator';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageTitle = 'Bankroll Shot-Taking Planner';
  const pageDesc =
    'Plan A Disciplined 2-Tier Poker Bankroll Move-Up Shot: Calculate The Move-Down Floor, The Probability Of Reaching Your Target Before The Floor, Ruin Risk Through A Failed Shot, And Rebuild Hours.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: pageTitle,
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: '2-Tier Bankroll Shot-Taking & Stop-Loss Risk Calculator',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools'],
        ['Bankroll Shot-Taking Planner', canonicalPath],
      ],
      faqs: SHOT_TAKING_FAQS,
      howTo: {
        name: 'How To Plan A 2-Tier Bankroll Move-Up Shot With A Hard Stop-Loss',
        description: pageDesc,
        steps: [
          {
            name: 'Enter Total Bankroll, Base Stake BB, And Target Shot Stake BB',
            text: 'Input Your Total Liquid Poker Bankroll Along With Your Current Base Stake And Higher Shot Stake.',
          },
          {
            name: 'Set Your Shot Buy-In Stop-Loss Budget And Expected Winrates',
            text: 'Choose How Many Higher-Stake Buy-Ins (Typically 3 To 5) You Will Risk Before Moving Back Down.',
          },
          {
            name: 'Lock In Your Mandatory Move-Down Bankroll Floor And Stick Probability',
            text: 'Record The Exact Dollar Bankroll Floor Where You Drop Back To Your Base Stake.',
          },
        ],
      },
    });
  }, [pageDesc]);

  const summaryText = describeShotPlan(plan);
  const isEmbed = router.query?.embed === 'true';

  return (
    <div style={{ minHeight: isEmbed ? 'auto' : '100vh', background: '#020608', color: '#e2e8f0', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <SEOHead
        title={pageTitle}
        description={pageDesc}
        canonical={canonicalUrl}
        jsonLd={schema}
      />

      <main style={{ maxWidth: 1060, margin: '0 auto', padding: isEmbed ? '16px 14px 24px' : '40px 20px 80px' }}>
        {!isEmbed && (
          <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 18 }}>
            <Link href="/" style={{ color: '#25c8ff', textDecoration: 'none' }}>Smarter.Poker</Link>
            {' / '}
            <Link href="/tools" style={{ color: '#25c8ff', textDecoration: 'none' }}>Poker Tools</Link>
            {' / '}
            <span>Bankroll Shot-Taking Planner</span>
          </nav>
        )}

        <h1 style={{ fontSize: isEmbed ? 22 : 32, fontWeight: 800, color: '#f8fafc', margin: '0 0 14px 0', lineHeight: 1.2 }}>
          2-Tier Bankroll Shot-Taking, Mandatory Move-Down &amp; Stick Probability Planner
        </h1>

        {!isEmbed && (
          <>
            <p style={{ fontSize: 16, lineHeight: 1.65, color: '#cbd5e1', margin: '0 0 24px 0' }}>
              <strong>Direct Answer:</strong> Taking A <strong>3-To-4 Buy-In Shot</strong> At The Next Stake With A Hard <strong>Move-Down Stop-Loss</strong> Caps What The Shot Can Cost. Example: A {dollars(DEFAULT_PLAN.bankroll)} Bankroll Taking A {DEFAULT_PLAN.stopLossBi}-Buy-In Shot From A {dollars(DEFAULT_PLAN.baseBb)} To A {dollars(DEFAULT_PLAN.shotBb)} Big Blind Moves Down At <strong>{dollars(DEFAULT_PLAN.moveDownFloorDollars)}</strong> And Has A <strong>{formatProbabilityPct(DEFAULT_PLAN.stickProbability)}%</strong> Chance Of Gaining {DEFAULT_PLAN.targetBi} Shot Buy-Ins First At {DEFAULT_PLAN.wrShot} BB/100 And {DEFAULT_PLAN.sdBb100} BB/100 Standard Deviation.
            </p>

            <CalculatorShareAndPresets
              toolTitle="Bankroll Shot-Taking Planner"
              toolPath={canonicalPath}
              summaryText={summaryText}
              presets={SHOT_TAKING_PRESETS}
              onSelectPreset={handleSelectPreset}
              activePresetId={activePresetId}
            />
          </>
        )}

        <section
          aria-label="Interactive 2-Tier Bankroll Shot-Taking Solver"
          style={{
            background: '#101a20',
            border: '1px solid #1e293b',
            borderRadius: '2px',
            padding: 24,
            marginBottom: 36,
          }}
        >
          <h2 style={{ fontSize: 20, fontWeight: 700, color: '#25c8ff', margin: '0 0 18px 0' }}>
            Configure Total Bankroll, Base Stake, Shot Stake &amp; Stop-Loss Buy-Ins
          </h2>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14, marginBottom: 22 }}>
            {[
              { label: 'Total Liquid Bankroll ($)', val: bankroll, set: setBankroll, step: 500, color: '#34d399' },
              { label: 'Base Stake Big Blind ($)', val: baseBb, set: setBaseBb, step: 1, color: '#25c8ff' },
              { label: 'Target Shot Big Blind ($)', val: shotBb, set: setShotBb, step: 1, color: '#38bdf8' },
              { label: 'Shot Stop-Loss Budget (Buy-Ins)', val: stopLossBi, set: setStopLossBi, step: 1, color: '#f87171' },
              { label: 'Base Stake Winrate (BB/100)', val: wrBase, set: setWrBase, step: 0.5, color: '#34d399' },
              { label: 'Shot Stake Winrate (BB/100)', val: wrShot, set: setWrShot, step: 0.5, color: '#25c8ff' },
              { label: 'Standard Deviation (BB/100)', val: sd, set: setSd, step: 5, color: '#f8fafc' },
              { label: 'Stick Target (Shot Buy-Ins Gained)', val: targetBi, set: setTargetBi, step: 1, color: '#38bdf8' },
              { label: 'Base Stake Hands Per Hour', val: hph, set: setHph, step: 5, color: '#f8fafc' },
            ].map((inp) => (
              <div key={inp.label}>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                  {inp.label}
                  <input
                    type="number"
                    step={inp.step}
                    value={inp.val}
                    onChange={(e) => inp.set(e.target.value)}
                    style={{
                      width: '100%',
                      marginTop: 6,
                      padding: '10px 12px',
                      borderRadius: '2px',
                      border: '1px solid #334155',
                      background: '#020608',
                      color: inp.color,
                      fontSize: 15,
                      fontWeight: 700,
                    }}
                  />
                </label>
              </div>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(215px, 1fr))', gap: 14 }}>
            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #f87171' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Mandatory Move-Down Trigger
              </div>
              <div style={{ fontSize: 28, fontWeight: 800, color: '#f87171', marginTop: 4 }}>
                {plan.affordable ? dollars(plan.moveDownFloorDollars) : 'Not Affordable'}
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                {plan.affordable
                  ? `Bankroll Minus ${plan.stopLossBi} Shot BIs (${dollars(plan.stopLossDollars)})`
                  : `Stop-Loss (${dollars(plan.stopLossDollars)}) Is The Whole Bankroll Or More`}
              </div>
            </div>

            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #25c8ff' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Base Cushion If Shot Fails
              </div>
              <div style={{ fontSize: 28, fontWeight: 800, color: '#25c8ff', marginTop: 4 }}>
                {plan.baseBuyInsAtFloor.toFixed(1)} Base BIs
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                Rebuild At Base Stake: {formatRebuildHours(plan.rebuildHours)} ({plan.wrBase} BB/100, {plan.handsPerHour} Hands/Hr)
              </div>
            </div>

            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #34d399' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Ruin Through A Failed Shot
              </div>
              <div style={{ fontSize: 28, fontWeight: 800, color: '#34d399', marginTop: 4 }}>
                {formatProbabilityPct(plan.ruinThroughFailedShot, 2)}%
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                Chance The Shot Fails ({formatProbabilityPct(1 - plan.stickProbability)}%) Times Base Risk Of Ruin From The Floor ({formatProbabilityPct(plan.baseRiskOfRuin, 2)}%). Lower Bound: Excludes Risk After The Shot Sticks
              </div>
            </div>

            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #38bdf8' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Stick Probability
              </div>
              <div style={{ fontSize: 28, fontWeight: 800, color: '#38bdf8', marginTop: 4 }}>
                {formatProbabilityPct(plan.stickProbability)}%
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                Reach {dollars(plan.stickTargetDollars)} (+{plan.targetBi} Shot BIs) Before {dollars(plan.moveDownFloorDollars)} At {plan.wrShot} BB/100, {plan.sdBb100} SD. Starting Depth: {plan.shotBuyInsNow.toFixed(1)} Shot BIs
              </div>
            </div>
          </div>

          <p style={{ fontSize: 12, lineHeight: 1.6, color: '#94a3b8', margin: '14px 0 0 0' }}>
            {SHOT_TAKING_MODEL_LINE}
          </p>
        </section>

        {!isEmbed && (
          <div style={{ marginBottom: 32 }}>
            <SmarterCalculatorSaveBar
              toolSlug="shot-taking-calculator"
              toolName="Bankroll Shot-Taking Planner"
              eyebrow="Free Bankroll Cloud Sync"
              title="Save This Stake Shot-Taking Plan Free"
              description="Store Move-Up Buy-In Triggers, Stop-Loss Drop-Down Rules & Risk Buffers In Your Free Account."
              ctaLabel="Save Shot Plan Free"
              summaryText={summaryText}
              redirectPath={canonicalPath}
            />
            <SmarterAccountUnlockGate
              variant="calculator-pro"
              context="tools-shot-taking-calculator"
              redirectPath={canonicalPath}
            />
          </div>
        )}

        <section style={{ marginBottom: 36 }}>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: '#f8fafc', margin: '0 0 12px 0' }}>
            2-Tier Cash Game Move-Up &amp; Stop-Loss Reference Benchmarks
          </h2>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, background: '#101a20', borderRadius: '2px', border: '1px solid #1e293b' }}>
              <caption style={{ textAlign: 'left', fontWeight: 600, padding: '8px 0', color: '#94a3b8' }}>
Example Shot Plans Solved By This Calculator: Bankroll, Stop-Loss Floor, Stick Probability And Rebuild Hours For The Stated Winrates
              </caption>
              <thead>
                <tr style={{ borderBottom: '1px solid #1e293b', color: '#25c8ff', textAlign: 'left' }}>
                  <th scope="col" style={{ padding: '10px 14px' }}>Stake Transition</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Example Shot Bankroll</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Mandatory Stop-Loss</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Stick Probability (+5 Shot BIs, 85 SD)</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Rebuild Time If The Shot Fails</th>
                </tr>
              </thead>
              <tbody>
                {SHOT_BENCHMARK_TABLE.map((row) => (
                  <tr key={row.transition} style={{ borderBottom: '1px solid #1e293b' }}>
                    <td style={{ padding: '10px 14px', fontWeight: 700, color: '#f8fafc' }}>{row.transition}</td>
                    <td style={{ padding: '10px 14px', color: '#34d399', fontWeight: 700 }}>{row.minShotBr}</td>
                    <td style={{ padding: '10px 14px', color: '#f87171', fontWeight: 700 }}>{row.stopLossTrigger}</td>
                    <td style={{ padding: '10px 14px', color: '#38bdf8', fontWeight: 700 }}>{row.stick}</td>
                    <td style={{ padding: '10px 14px', color: '#cbd5e1' }}>{row.rebuildHours}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section style={{ marginBottom: 32, padding: 20, background: '#101a20', borderRadius: '2px', border: '1px solid #1e293b' }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: '#f8fafc', margin: '0 0 12px 0' }}>
            Related Smarter.Poker Bankroll &amp; Variance Calculators
          </h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link href="/tools/bankroll-calculator" style={{ padding: '8px 14px', background: '#25c8ff', color: '#020608', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 700 }}>
              Risk Of Ruin Calculator
            </Link>
            <Link href="/tools/variance-calculator" style={{ padding: '8px 14px', background: '#020608', color: '#38bdf8', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 700 }}>
              Variance &amp; Downswing Simulator
            </Link>
            <Link href="/tools/table-selection-calculator" style={{ padding: '8px 14px', background: '#020608', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              Live Table Selection Grader
            </Link>
            <Link href="/tools" style={{ padding: '8px 14px', background: '#020608', color: '#34d399', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 700 }}>
              Explore All 52 Free Poker Calculators
            </Link>
          </div>
        </section>

        {!isEmbed && (
          <>
            <SmarterConversionCta
              compact
              eyebrow="Free Smarter.Poker Account"
              title="Track Your Stake Move-Ups & Bankroll Thresholds Free"
              description="Log Live Sessions In Bankroll Manager To Monitor Shot-Taking Triggers And Unlock 107 Free GTO Games."
              primaryLabel="Create Free Account"
              primaryHref="/auth/signup?redirect=/tools/shot-taking-calculator&src=shot-taking"
              secondaryLabel="Sign In"
              secondaryHref="/auth/login?redirect=/tools/shot-taking-calculator"
            />

            <FaqSection faqs={SHOT_TAKING_FAQS} />

            <HubPageSummary page="poker-tools" path={canonicalPath} />

            <CitationBacklinkBox
              title="Bankroll Shot-Taking Planner"
              canonicalUrl={canonicalUrl}
              badgeType="gto"
              badgeLabel="2-Tier Bankroll Engine"
              badgeValue="Shot-Taking & Stop-Loss Solver"
              summary="Calculates 2-Tier Bankroll Move-Up Shot Stop-Loss Floors, Stick Probability, And Rebuild Hours."
              slug="shot-taking-calculator"
            />

            <AiPromptLauncher
              title="Bankroll Shot-Taking Planner"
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
    const { renderHubToolMarkdown } = await import('../api/hub-tool-markdown');
    const md = renderHubToolMarkdown('/tools/shot-taking-calculator', query);
    if (md) {
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('Vary', 'Accept');
      res.write(md);
      res.end();
      return { props: {} };
    }
  }
  setPublicSeoHtmlCache(res);
  // Zero is a value: a 0 BB/100 shot winrate must survive a shared link.
  return {
    props: {
      initialBankroll: finiteOr(query?.bankroll, SHOT_TAKING_DEFAULTS.bankroll),
      initialBaseBb: finiteOr(query?.baseBb, SHOT_TAKING_DEFAULTS.baseBb),
      initialShotBb: finiteOr(query?.shotBb, SHOT_TAKING_DEFAULTS.shotBb),
      initialStopLossBi: finiteOr(query?.stopLossBi, SHOT_TAKING_DEFAULTS.stopLossBi),
      initialWrBase: finiteOr(query?.wrBase, SHOT_TAKING_DEFAULTS.wrBase),
      initialWrShot: finiteOr(query?.wrShot, SHOT_TAKING_DEFAULTS.wrShot),
      initialSd: finiteOr(query?.sd, SHOT_TAKING_DEFAULTS.sdBb100),
      initialHph: finiteOr(query?.hph, SHOT_TAKING_DEFAULTS.handsPerHour),
      initialTargetBi: finiteOr(query?.targetBi, SHOT_TAKING_DEFAULTS.targetBi),
    },
  };
}
