/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  POKER TOURNAMENT PAYOUT & PRIZE POOL DISTRIBUTION CALCULATOR
 *  (/tools/payout-calculator)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Interactive tournament prize pool and payout structure calculator at
 * /tools/payout-calculator.
 *
 * Every number comes from src/lib/poker/tools/payout-calculator.mjs: one prize
 * pool formula, the Smarter.Poker Default Payout Curve (a house estimate of a
 * typical structure, not an official standard) rounded so the places sum to
 * the pool exactly, and an exact equal-stack ICM money bubble factor.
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
  PAYOUT_CURVE_NAME,
  PAYOUT_DEFAULTS,
  PAYOUT_MODEL_LINE,
  PAYOUT_STRUCTURE_PRESETS,
  buildPayoutStructure,
  formatPayoutBubbleFactor,
  formatPayoutDollars,
  payoutFieldBenchmarks,
  resolvePayoutPreset,
  toNumber,
} from '../../src/lib/poker/tools/payout-calculator.mjs';

// Reference numbers quoted in the copy below are computed from the same module
// as the calculator, at a $100 buy-in with no fee, rebuys or added money.
const REFERENCE_FIELDS = payoutFieldBenchmarks(PAYOUT_DEFAULTS.preset);
const REF_100 = REFERENCE_FIELDS.find((r) => r.entries === 100);
const REF_9 = REFERENCE_FIELDS.find((r) => r.entries === 9);
const REF_1000 = REFERENCE_FIELDS.find((r) => r.entries === 1000);
const REF_100_FLAT = payoutFieldBenchmarks('top-20-flat').find((r) => r.entries === 100);
const REF_100_HEAVY = payoutFieldBenchmarks('top-10-heavy').find((r) => r.entries === 100);

const PAYOUT_CALCULATOR_FAQS = [
  {
    question: 'What Percentage Of The Field Should Get Paid In A Poker Tournament?',
    answer:
      'There Is No Single Official Figure: Each Venue Or Site Publishes Its Own Payout Sheet. Paying Roughly 10% To 20% Of Entries Is Common. This Calculator Offers House Curves Paying 10%, 15% Or 20% Of Entries As Estimates Of A Typical Structure, Not As An Official Standard.',
  },
  {
    question: 'How Much Should First Place Win In A Poker Tournament?',
    answer:
      `It Depends On The Payout Sheet. On The ${PAYOUT_CURVE_NAME} At A $100 Buy-In With No Fee, 1st Place Receives ${REF_9.firstSharePct.toFixed(1)}% Of The Pool With 9 Entries (${REF_9.placesPaid} Paid), ${REF_100.firstSharePct.toFixed(1)}% With 100 Entries (${REF_100.placesPaid} Paid) And ${REF_1000.firstSharePct.toFixed(1)}% With 1,000 Entries (${REF_1000.placesPaid} Paid). These Are House Estimates, Not Published Standards.`,
  },
  {
    question: 'How Does The Payout Structure Affect ICM Bubble Factor?',
    answer:
      `Measured By Exact ICM With Equal Stacks And One More Player Left Than Places Paid, A 100-Entry $100 Tournament Has A Money Bubble Factor Of ${formatPayoutBubbleFactor(REF_100_HEAVY.moneyBubble.bubbleFactor)}x On The Top 10% Curve, ${formatPayoutBubbleFactor(REF_100.moneyBubble.bubbleFactor)}x On The Top 15% Curve And ${formatPayoutBubbleFactor(REF_100_FLAT.moneyBubble.bubbleFactor)}x On The Top 20% Curve. A Factor Above 1x Means A Call For Your Whole Stack Needs More Than 50% Equity.`,
  },
];

export default function PayoutCalculatorPage({
  initialEntries = 45,
  initialRebuysAddOns = 15,
  initialBuyIn = 100,
  initialHouseFee = 15,
  initialAddedMoney = 500,
  initialPresetId = PAYOUT_DEFAULTS.preset,
}) {
  const [totalEntries, setTotalEntries] = useState(initialEntries);
  const [rebuysAddOns, setRebuysAddOns] = useState(initialRebuysAddOns);
  const [buyIn, setBuyIn] = useState(initialBuyIn);
  const [houseFee, setHouseFee] = useState(initialHouseFee);
  const [addedMoney, setAddedMoney] = useState(initialAddedMoney);
  const [presetId, setPresetId] = useState(initialPresetId);
  const [activeScenarioId, setActiveScenarioId] = useState('club-nightly');

  const PAYOUT_SCENARIO_PRESETS = [
    {
      id: 'sng-9max',
      label: '9-Max Single-Table SNG ($50)',
      values: { entries: 9, rebuys: 0, buyIn: 50, fee: 5, added: 0, preset: 'top-15' },
    },
    {
      id: 'club-nightly',
      label: '45-Entry Nightly Club MTT ($100)',
      values: { entries: 45, rebuys: 15, buyIn: 100, fee: 15, added: 500, preset: 'top-15' },
    },
    {
      id: 'weekend-deep',
      label: '150-Entry Weekend Deepstack ($250)',
      values: { entries: 150, rebuys: 40, buyIn: 250, fee: 35, added: 1500, preset: 'top-15' },
    },
    {
      id: 'home-flat',
      label: '20-Player Home Game Top 20% ($40)',
      values: { entries: 20, rebuys: 6, buyIn: 40, fee: 0, added: 0, preset: 'top-20-flat' },
    },
  ];

  const handleSelectScenario = (preset) => {
    setActiveScenarioId(preset.id);
    setTotalEntries(preset.values.entries);
    setRebuysAddOns(preset.values.rebuys);
    setBuyIn(preset.values.buyIn);
    setHouseFee(preset.values.fee);
    setAddedMoney(preset.values.added);
    setPresetId(preset.values.preset);
  };

  useSolvedSpotUrlSync(
    {
      entries: totalEntries,
      rebuys: rebuysAddOns,
      buyIn,
      fee: houseFee,
      added: addedMoney,
      preset: presetId,
    },
    {
      entries: (v) => setTotalEntries(Math.max(2, Math.min(5000, Math.round(toNumber(v, PAYOUT_DEFAULTS.entries))))),
      rebuys: (v) => setRebuysAddOns(Math.max(0, Math.min(5000, Math.round(toNumber(v, 0))))),
      buyIn: (v) => setBuyIn(Math.max(1, toNumber(v, PAYOUT_DEFAULTS.buyIn))),
      fee: (v) => setHouseFee(Math.max(0, toNumber(v, 0))),
      added: (v) => setAddedMoney(Math.max(0, toNumber(v, 0))),
      preset: (v) => {
        const found = resolvePayoutPreset(v);
        if (found) setPresetId(found.id);
      },
    }
  );

  // All math lives in src/lib/poker/tools/payout-calculator.mjs. An empty
  // field falls back to the default; a typed 0 stays 0.
  const payoutData = useMemo(() => {
    const structure = buildPayoutStructure({
      entries: Math.min(5000, toNumber(totalEntries, PAYOUT_DEFAULTS.entries)),
      rebuys: Math.min(5000, toNumber(rebuysAddOns, 0)),
      buyIn: toNumber(buyIn, PAYOUT_DEFAULTS.buyIn),
      fee: toNumber(houseFee, 0),
      added: toNumber(addedMoney, 0),
      preset: presetId,
    });
    return {
      safeEntries: structure.entries,
      safeRebuys: structure.rebuys,
      safeBuyIn: structure.buyIn,
      safeFee: structure.fee,
      safeAdded: structure.added,
      grossCollected: structure.grossCollected,
      totalHouseRake: structure.houseFeeRetained,
      netPrizePool: structure.prizePool,
      placesPaid: structure.placesPaid,
      activePreset: { id: structure.presetId, label: structure.presetLabel, description: structure.presetDescription },
      firstPrize: structure.firstPrize,
      minCashPrize: structure.minCash,
      moneyBubble: structure.moneyBubble,
      rows: structure.rows.map((row) => ({
        place: row.place,
        sharePct: row.sharePct.toFixed(2),
        payoutDollars: row.payout,
        buyInMultiple: row.buyInMultiple.toFixed(2),
      })),
    };
  }, [totalEntries, rebuysAddOns, buyIn, houseFee, addedMoney, presetId]);

  const benchmarkRows = useMemo(() => payoutFieldBenchmarks(presetId), [presetId]);
  const bubbleFactorText = formatPayoutBubbleFactor(payoutData.moneyBubble.bubbleFactor);

  const canonicalPath = '/tools/payout-calculator';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageTitle = 'Poker Tournament Payout & Prize Pool Calculator';
  const pageDesc =
    'Calculate Poker Tournament Prize Pools, Places Paid, Rebuy And Add-On Pools, Min-Cash Multiples And A Place-By-Place Payout Estimate That Always Sums To The Pool.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: 'Smarter.Poker Tournament Payout & Prize Pool Distribution Calculator',
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'Poker Tournament Prize Pool & Payout Structure Calculator',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools'],
        ['Tournament Payout Calculator', canonicalPath],
      ],
      faqs: PAYOUT_CALCULATOR_FAQS,
      howTo: {
        name: 'How To Generate A Poker Tournament Payout Structure',
        description: pageDesc,
        steps: [
          {
            name: 'Enter Total Entries, Rebuys/Add-Ons, And Buy-In Breakdown',
            text: 'Input Your Player Count, Rebuys, Buy-In Dollar Amount, House Staff Fee, And Any Added Guarantee Money.',
          },
          {
            name: 'Select Your Payout Structure Curve Preset',
            text: 'Choose Between Top 10% Heavy Top, Top 15% Default Curve, Top 20% Flat Club/Home Game, Or Winner-Take-All.',
          },
          {
            name: 'Review Place-By-Place Dollar Payouts',
            text: 'Copy The Rounded Dollar And Percentage Payout Schedule; The Places Always Add Up To The Prize Pool Exactly.',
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
          <span>Tournament Payout Calculator</span>
        </nav>

        <h1 style={{ fontSize: 32, fontWeight: 800, color: '#f8fafc', margin: '0 0 14px 0', lineHeight: 1.2 }}>
          Poker Tournament Payout &amp; Prize Pool Distribution Calculator
        </h1>

        <p style={{ fontSize: 16, lineHeight: 1.65, color: '#cbd5e1', margin: '0 0 28px 0' }}>
          <strong>Direct Answer:</strong> A Tournament Prize Pool Is <strong>Entries x (Buy-In - Fee) + Rebuys x Buy-In + Added Money</strong>. This Tool Splits It With The <strong>{PAYOUT_CURVE_NAME}</strong>, A House Estimate Of A Typical Structure (Not An Official Standard): At 100 Entries And A $100 Buy-In It Pays {REF_100.placesPaid} Places, {REF_100.firstSharePct.toFixed(1)}% To 1st And A {REF_100.minCashMultiple.toFixed(2)}x Min-Cash. A Real Event Uses Its Own Published Payout Sheet.
        </p>

        <CalculatorShareAndPresets
          toolTitle="Poker Tournament Payout Calculator"
          toolPath={canonicalPath}
          summaryText={`${payoutData.safeEntries} Entries (+${payoutData.safeRebuys} Rebuys) @ $${payoutData.safeBuyIn}: Net Prize Pool = ${formatPayoutDollars(payoutData.netPrizePool)} | ${payoutData.placesPaid} Places Paid | 1st Place = ${formatPayoutDollars(payoutData.firstPrize)} | Min-Cash = ${formatPayoutDollars(payoutData.minCashPrize)} (${PAYOUT_CURVE_NAME}, An Estimate)`}
          presets={PAYOUT_SCENARIO_PRESETS}
          onSelectPreset={handleSelectScenario}
          activePresetId={activeScenarioId}
        />

        {/* Interactive Payout Structure Generator */}
        <section
          aria-label="Interactive Tournament Payout Calculator"
          style={{
            background: '#101a20',
            border: '1px solid #1e293b',
            borderRadius: '2px',
            padding: 24,
            marginBottom: 36,
          }}
        >
          <h2 style={{ fontSize: 20, fontWeight: 700, color: '#25c8ff', margin: '0 0 16px 0' }}>
            Interactive Prize Pool &amp; Payout Schedule Builder
          </h2>

          {/* Structure Preset Buttons */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 20 }}>
            {PAYOUT_STRUCTURE_PRESETS.map((preset) => {
              const active = preset.id === presetId;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setPresetId(preset.id)}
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

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: 14, marginBottom: 22 }}>
            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Total Initial Entries
                <input
                  type="number"
                  min="2"
                  max="5000"
                  value={totalEntries}
                  onChange={(e) => setTotalEntries(e.target.value)}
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
                Rebuys &amp; Add-Ons
                <input
                  type="number"
                  min="0"
                  max="5000"
                  value={rebuysAddOns}
                  onChange={(e) => setRebuysAddOns(e.target.value)}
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
                Gross Buy-In ($)
                <input
                  type="number"
                  min="1"
                  step="5"
                  value={buyIn}
                  onChange={(e) => setBuyIn(e.target.value)}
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
                House / Staff Fee ($)
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={houseFee}
                  onChange={(e) => setHouseFee(e.target.value)}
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
                Added Money / Overlay ($)
                <input
                  type="number"
                  min="0"
                  step="50"
                  value={addedMoney}
                  onChange={(e) => setAddedMoney(e.target.value)}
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
          </div>

          {/* Summary KPI Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14, marginBottom: 22 }}>
            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #25c8ff' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Net Tournament Prize Pool
              </div>
              <div style={{ fontSize: 28, fontWeight: 800, color: '#25c8ff', marginTop: 4 }}>
                {formatPayoutDollars(payoutData.netPrizePool)}
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                House Fee Retained: {formatPayoutDollars(payoutData.totalHouseRake)}
              </div>
            </div>

            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #38bdf8' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                1st Place Championship Prize
              </div>
              <div style={{ fontSize: 28, fontWeight: 800, color: '#38bdf8', marginTop: 4 }}>
                {formatPayoutDollars(payoutData.firstPrize)}
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                {payoutData.rows[0]?.sharePct}% Of Total Prize Pool
              </div>
            </div>

            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #1e293b' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Total Places Paid (ITM)
              </div>
              <div style={{ fontSize: 28, fontWeight: 800, color: '#34d399', marginTop: 4 }}>
                {payoutData.placesPaid} Places
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                Min-Cash: {formatPayoutDollars(payoutData.minCashPrize)}
              </div>
            </div>

            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #1e293b' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Money Bubble Factor (Equal Stacks)
              </div>
              <div style={{ fontSize: 28, fontWeight: 800, color: '#f8fafc', marginTop: 4 }}>
                {bubbleFactorText ? `${bubbleFactorText}x` : 'No Call'}
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                Exact ICM, {payoutData.moneyBubble.playersLeft} Equal Stacks Left, All-In Call Needs {payoutData.moneyBubble.requiredEquityPct.toFixed(1)}% Equity
              </div>
            </div>
          </div>

          <p style={{ fontSize: 12, lineHeight: 1.6, color: '#94a3b8', margin: '0 0 16px 0' }}>
            {PAYOUT_MODEL_LINE} Prize Pool = Entries x (Buy-In - Fee) + Rebuys x Buy-In + Added Money. The Bubble Factor Is Exact Malmuth-Harville ICM For Equal Stacks With One More Player Left Than Places Paid; It Leaves Out Uneven Stacks, Blinds And Skill.
          </p>

          {/* Generated Payout Schedule Table */}
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, background: '#020608', borderRadius: '2px', border: '1px solid #1e293b' }}>
              <caption style={{ textAlign: 'left', fontWeight: 600, padding: '8px 12px', color: '#94a3b8' }}>
                Generated Payout Distribution ({payoutData.activePreset.label} - {payoutData.activePreset.description})
              </caption>
              <thead>
                <tr style={{ borderBottom: '1px solid #1e293b', color: '#25c8ff', textAlign: 'left' }}>
                  <th scope="col" style={{ padding: '10px 14px' }}>Finishing Position</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Prize Pool Share (%)</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Payout Amount ($)</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Buy-In Multiple</th>
                </tr>
              </thead>
              <tbody>
                {payoutData.rows.map((row) => (
                  <tr key={row.place} style={{ borderBottom: '1px solid #1e293b' }}>
                    <td style={{ padding: '10px 14px', fontWeight: 700, color: row.place === 1 ? '#38bdf8' : '#f8fafc' }}>
                      Place #{row.place}
                    </td>
                    <td style={{ padding: '10px 14px', color: '#cbd5e1' }}>{row.sharePct}%</td>
                    <td style={{ padding: '10px 14px', fontWeight: 700, color: '#34d399' }}>
                      {formatPayoutDollars(row.payoutDollars)}
                    </td>
                    <td style={{ padding: '10px 14px', color: '#25c8ff', fontWeight: 600 }}>{row.buyInMultiple}x Buy-In</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <div style={{ marginBottom: 32 }}>
          <SmarterCalculatorSaveBar
            toolSlug="payout-calculator"
            toolName="Tournament Payout & Prize Pool Calculator"
            eyebrow="Free Payout Cloud Sync"
            title="Save This Tournament Payout Structure Free"
            description="Store Net Prize Pools, Places Paid & Top-Heavy Payout Curves In Your Free Cloud Account."
            ctaLabel="Save Payout Plan Free"
            summaryText={`${payoutData.safeEntries} Entries (+${payoutData.safeRebuys} Rebuys) @ $${payoutData.safeBuyIn}: Net Prize Pool = ${formatPayoutDollars(payoutData.netPrizePool)} | ${payoutData.placesPaid} Places Paid | 1st Place = ${formatPayoutDollars(payoutData.firstPrize)} | Min-Cash = ${formatPayoutDollars(payoutData.minCashPrize)}`}
            redirectPath={canonicalPath}
          />
          <SmarterAccountUnlockGate
            variant="calculator-pro"
            context="tools-payout-calculator"
            redirectPath={canonicalPath}
          />
        </div>

        {/* Reference Table: generated from the payout module, never typed in */}
        <section style={{ marginBottom: 36 }}>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: '#f8fafc', margin: '0 0 12px 0' }}>
            Payout Structure Benchmarks By Field Size
          </h2>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, background: '#101a20', borderRadius: '2px', border: '1px solid #1e293b' }}>
              <caption style={{ textAlign: 'left', fontWeight: 600, padding: '8px 0', color: '#94a3b8' }}>
                Computed By This Calculator For The Selected Curve ({payoutData.activePreset.label}) At A $100 Buy-In With No Fee, Rebuys Or Added Money. House Estimates, Not An Official Standard.
              </caption>
              <thead>
                <tr style={{ borderBottom: '1px solid #1e293b', color: '#25c8ff', textAlign: 'left' }}>
                  <th scope="col" style={{ padding: '10px 14px' }}>Tournament Field Size</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Places Paid</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>1st Place Share</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Min-Cash Multiple</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Money Bubble Factor (Equal Stacks, Exact ICM)</th>
                </tr>
              </thead>
              <tbody>
                {benchmarkRows.map((row) => (
                  <tr key={row.entries} style={{ borderBottom: '1px solid #1e293b' }}>
                    <td style={{ padding: '10px 14px', fontWeight: 700, color: '#f8fafc' }}>{row.entries.toLocaleString('en-US')} Entries</td>
                    <td style={{ padding: '10px 14px', color: '#25c8ff', fontWeight: 700 }}>{row.placesPaid} {row.placesPaid === 1 ? 'Place' : 'Places'}</td>
                    <td style={{ padding: '10px 14px', color: '#38bdf8', fontWeight: 700 }}>{row.firstSharePct.toFixed(1)}%</td>
                    <td style={{ padding: '10px 14px', color: '#cbd5e1' }}>{row.minCashMultiple.toFixed(2)}x Buy-In</td>
                    <td style={{ padding: '10px 14px', color: '#94a3b8' }}>{formatPayoutBubbleFactor(row.moneyBubble.bubbleFactor)}x ({row.moneyBubble.requiredEquityPct.toFixed(1)}% Equity To Call)</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Cross-Links */}
        <section style={{ marginBottom: 32, padding: 20, background: '#101a20', borderRadius: '2px', border: '1px solid #1e293b' }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: '#f8fafc', margin: '0 0 12px 0' }}>
            Related Smarter.Poker Tournament Director &amp; ICM Tools
          </h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link href="/tools/icm-calculator" style={{ padding: '8px 14px', background: '#25c8ff', color: '#020608', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 700 }}>
              Malmuth-Harville ICM Calculator
            </Link>
            <Link href="/tools/blind-structure-calculator" style={{ padding: '8px 14px', background: '#020608', color: '#38bdf8', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 700 }}>
              Blind Structure &amp; Clock Generator
            </Link>
            <Link href="/tools/bounty-calculator" style={{ padding: '8px 14px', background: '#020608', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              PKO &amp; Mystery Bounty Calculator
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
          title="Save Tournament Payout Tables & Track MTT Cashes Free"
          description="Bookmark Prize Pool Structures, Log Live Results, And Unlock 107 Free GTO Training Games."
          primaryLabel="Create Free Account"
          primaryHref="/auth/signup?redirect=/tools/payout-calculator&src=payout-calc"
          secondaryLabel="Sign In"
          secondaryHref="/auth/login?redirect=/tools/payout-calculator"
        />

        <FaqSection faqs={PAYOUT_CALCULATOR_FAQS} />

        <CitationBacklinkBox
          title="Poker Tournament Payout & Prize Pool Distribution Calculator"
          canonicalUrl={canonicalUrl}
          badgeType="gto"
          badgeLabel="Payout Curve Estimate"
          badgeValue="Tournament Prize Pool Distribution"
          summary="Interactive Poker Tournament Prize Pool And Payout Structure Calculator Using The Smarter.Poker Default Payout Curve (A House Estimate) With An Exact Equal-Stack ICM Money Bubble Factor."
          slug="payout-calculator"
        />

        <AiPromptLauncher
          title="Poker Tournament Payout & Prize Pool Distribution Calculator"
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
    const { renderPayoutCalculatorMarkdown } = await import('../../src/lib/seo/markdownIngestion.mjs');
    // Same keys the page writes to the address bar (older links used
    // totalEntries, houseFee and addedMoney).
    const mdContent = renderPayoutCalculatorMarkdown({
      entries: query?.entries ?? query?.totalEntries,
      rebuys: query?.rebuys,
      buyIn: query?.buyIn ?? query?.buyin,
      fee: query?.fee ?? query?.houseFee,
      added: query?.added ?? query?.addedMoney,
      preset: query?.preset,
      paidPct: query?.paidPct,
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
      initialEntries: toNumber(query?.entries ?? query?.totalEntries, PAYOUT_DEFAULTS.entries),
      initialRebuysAddOns: toNumber(query?.rebuys, PAYOUT_DEFAULTS.rebuys),
      initialBuyIn: toNumber(query?.buyIn ?? query?.buyin, PAYOUT_DEFAULTS.buyIn),
      initialHouseFee: toNumber(query?.fee ?? query?.houseFee, PAYOUT_DEFAULTS.fee),
      initialAddedMoney: toNumber(query?.added ?? query?.addedMoney, PAYOUT_DEFAULTS.added),
      initialPresetId: (resolvePayoutPreset(query?.preset) || resolvePayoutPreset(PAYOUT_DEFAULTS.preset)).id,
    },
  };
}
