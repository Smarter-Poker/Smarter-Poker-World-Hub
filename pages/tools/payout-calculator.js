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

import React, { useState, useMemo, useRef } from 'react';
import Link from 'next/link';
import SEOHead from '../../src/components/seo/SEOHead';
import AiPromptLauncher from '../../src/components/seo/AiPromptLauncher';
import CitationBacklinkBox from '../../src/components/seo/CitationBacklinkBox';
import FaqSection from '../../src/components/seo/FaqSection';
import SmarterConversionCta from '../../src/components/seo/SmarterConversionCta';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import SmarterCalculatorSaveBar from '../../src/components/seo/SmarterCalculatorSaveBar';
import CalculatorShareAndPresets from '../../src/components/tools/CalculatorShareAndPresets';
import ToolPageShell from '../../src/components/tools/ToolPageShell';
import { buildInternalBridgeHref } from '../../src/components/growth/GrowthContextualSeoBridge';
import r3 from '../../src/components/tools/ToolPagesR3.module.css';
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
  const captureMountedRef = useRef(Date.now() - 2500);
  const [organizerEmail, setOrganizerEmail] = useState('');
  const [organizerVertical, setOrganizerVertical] = useState('poker_clubs');
  const [captureBusy, setCaptureBusy] = useState(false);
  const [captureFeedback, setCaptureFeedback] = useState(null);
  const [capturedTableCode, setCapturedTableCode] = useState('');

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
      featureList: [
        'Exact Net Prize Pool Formula Including Rebuys, Add-Ons & House Fees',
        'Top 10%, Top 15%, Top 20%, And Winner-Take-All Payout Curves',
        'Malmuth-Harville Equal-Stack ICM Money Bubble Factor Solver',
        '1-Click 4K Lobby TV Payout Board & Live Club JAQK Tournament Room Handoff',
      ],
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

  const handleOrganizerCaptureSubmit = async (e) => {
    e.preventDefault();
    if (captureBusy) return;
    const cleanEmail = organizerEmail.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setCaptureFeedback({ type: 'error', text: 'Enter A Valid Organizer Email To Receive This Payout Sheet.' });
      return;
    }
    setCaptureBusy(true);
    setCaptureFeedback(null);
    const roleByVertical = {
      poker_clubs: 'club_manager',
      home_games: 'host',
      charities: 'charity_organizer',
      bar_leagues: 'bar_league_host',
    };
    const resolvedRoleType = roleByVertical[organizerVertical] || 'host';
    const payoutSchedule = payoutData.rows.slice(0, 24).map((r) => {
      const sharePctVal =
        typeof r.sharePct === 'number' && Number.isFinite(r.sharePct) ? r.sharePct : 0;
      return {
        place: r.place,
        pct: Math.round(sharePctVal),
        sharePct: sharePctVal,
        amount: r.payoutDollars,
        payoutDollars: r.payoutDollars,
      };
    });
    const summaryLines = [
      `Net Prize Pool: ${formatPayoutDollars(payoutData.netPrizePool)} (${payoutData.safeEntries} Entries + ${payoutData.safeRebuys} Rebuys @ $${payoutData.safeBuyIn}) | ${payoutData.placesPaid} Places Paid`,
      ...payoutData.rows.slice(0, 10).map(
        (r) => `Place #${r.place}: ${formatPayoutDollars(r.payoutDollars)} (${r.sharePct}%)`
      ),
    ];
    try {
      const res = await fetch('/api/growth/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanEmail,
          vertical: organizerVertical,
          roleType: resolvedRoleType,
          expectedPlayers: payoutData.safeEntries,
          elapsedMs: Math.max(1800, Date.now() - captureMountedRef.current),
          honeypot: '',
          landingPath: canonicalPath,
          toolConfig: {
            sourceTool: 'payout-calculator',
            entries: payoutData.safeEntries,
            expectedPlayers: payoutData.safeEntries,
            rebuys: payoutData.safeRebuys,
            buyIn: payoutData.safeBuyIn,
            netPrizePool: payoutData.netPrizePool,
            placesPaid: payoutData.placesPaid,
            payoutSchedule,
            summaryLines,
          },
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.ok) {
        setCaptureFeedback({
          type: 'error',
          text: json?.error || 'Unable To Email Payout Structure Right Now. Please Try Again.',
        });
        return;
      }
      if (json.tableCode) setCapturedTableCode(String(json.tableCode));
      setCaptureFeedback({
        type: 'ok',
        text: json.tableCode
          ? `Payout Structure Saved To Table ${json.tableCode}. Check Your Inbox Or Launch On 4K Lobby TV Below.`
          : 'Payout Structure Sent To Your Inbox.',
      });
    } catch {
      setCaptureFeedback({
        type: 'error',
        text: 'Network Error Saving Payout Structure. Please Try Again.',
      });
    } finally {
      setCaptureBusy(false);
    }
  };

  const directAnswer = (
    <p className="sd-tool-lead">
      <strong>Direct Answer:</strong> A Tournament Prize Pool Is <strong>Entries × (Buy-In - Fee) + Rebuys × Buy-In + Added Money</strong>. This Tool Splits It With The <strong>{PAYOUT_CURVE_NAME}</strong>, A House Estimate Of A Typical Structure (Not An Official Standard): At 100 Entries And A $100 Buy-In It Pays {REF_100.placesPaid} Places, {REF_100.firstSharePct.toFixed(1)}% To 1st And A {REF_100.minCashMultiple.toFixed(2)}x Min-Cash. A Real Event Uses Its Own Published Payout Sheet.
    </p>
  );

  return (
    <>
      <SEOHead
        title={pageTitle}
        description={pageDesc}
        canonical={canonicalUrl}
        jsonLd={schema}
      />

      <ToolPageShell
        slug="payout-calculator"
        crumb="Tournament Payout Calculator"
        heading="Poker Tournament Payout & Prize Pool Distribution Calculator"
        helpAnswer={directAnswer}
        faqs={PAYOUT_CALCULATOR_FAQS}
        intro={directAnswer}
      >
        <CalculatorShareAndPresets
          toolTitle="Poker Tournament Payout Calculator"
          toolPath={canonicalPath}
          summaryText={`${payoutData.safeEntries} Entries (+${payoutData.safeRebuys} Rebuys) @ $${payoutData.safeBuyIn}: Net Prize Pool = ${formatPayoutDollars(payoutData.netPrizePool)} | ${payoutData.placesPaid} Places Paid | 1st Place = ${formatPayoutDollars(payoutData.firstPrize)} | Min-Cash = ${formatPayoutDollars(payoutData.minCashPrize)} (${PAYOUT_CURVE_NAME}, An Estimate)`}
          presets={PAYOUT_SCENARIO_PRESETS}
          onSelectPreset={handleSelectScenario}
          activePresetId={activeScenarioId}
        />

        {/* Interactive Payout Structure Generator */}
        <section className="sd-panel sd-tool-panel" aria-label="Interactive Tournament Payout Calculator">
          <h2 className="sd-section-title">
            Interactive Prize Pool &amp; Payout Schedule Builder
          </h2>

          {/* Structure Preset Buttons */}
          <div className={r3.choices}>
            {PAYOUT_STRUCTURE_PRESETS.map((preset) => {
              const active = preset.id === presetId;
              return (
                <button
                  key={preset.id}
                  type="button"
                  className="sd-button"
                  aria-pressed={active}
                  onClick={() => setPresetId(preset.id)}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <div className="sd-tool-fields">
            <label className="sd-field">
              <span className="sd-field-label">Total Initial Entries</span>
              <input
                className="sd-input"
                type="number"
                inputMode="numeric"
                min="2"
                max="5000"
                value={totalEntries}
                onChange={(e) => setTotalEntries(e.target.value)}
              />
            </label>

            <label className="sd-field">
              <span className="sd-field-label">Rebuys &amp; Add-Ons</span>
              <input
                className="sd-input"
                type="number"
                inputMode="numeric"
                min="0"
                max="5000"
                value={rebuysAddOns}
                onChange={(e) => setRebuysAddOns(e.target.value)}
              />
            </label>

            <label className="sd-field">
              <span className="sd-field-label">Gross Buy-In ($)</span>
              <input
                className="sd-input"
                type="number"
                inputMode="decimal"
                min="1"
                step="5"
                value={buyIn}
                onChange={(e) => setBuyIn(e.target.value)}
              />
            </label>

            <label className="sd-field">
              <span className="sd-field-label">House / Staff Fee ($)</span>
              <input
                className="sd-input"
                type="number"
                inputMode="decimal"
                min="0"
                step="1"
                value={houseFee}
                onChange={(e) => setHouseFee(e.target.value)}
              />
            </label>

            <label className="sd-field">
              <span className="sd-field-label">Added Money / Overlay ($)</span>
              <input
                className="sd-input"
                type="number"
                inputMode="decimal"
                min="0"
                step="50"
                value={addedMoney}
                onChange={(e) => setAddedMoney(e.target.value)}
              />
            </label>
          </div>

          {/* Summary KPI Cards */}
          <div className="sd-tool-metrics">
            <div className="sd-metric">
              <span className="sd-metric-label">Net Tournament Prize Pool</span>
              <span className="sd-metric-value sd-emphasis">{formatPayoutDollars(payoutData.netPrizePool)}</span>
              <span className="sd-metric-note">House Fee Retained: {formatPayoutDollars(payoutData.totalHouseRake)}</span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">1st Place Championship Prize</span>
              <span className="sd-metric-value sd-emphasis">{formatPayoutDollars(payoutData.firstPrize)}</span>
              <span className="sd-metric-note">{payoutData.rows[0]?.sharePct}% Of Total Prize Pool</span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">Total Places Paid (ITM)</span>
              <span className="sd-metric-value">{payoutData.placesPaid}<span className="sd-metric-unit">Places</span></span>
              <span className="sd-metric-note">Min-Cash: {formatPayoutDollars(payoutData.minCashPrize)}</span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">Money Bubble Factor (Equal Stacks)</span>
              <span className="sd-metric-value">
                {bubbleFactorText ? `${bubbleFactorText}x` : 'No Call'}
              </span>
              <span className="sd-metric-note">
                Exact ICM, {payoutData.moneyBubble.playersLeft} Equal Stacks Left, All-In Call Needs {payoutData.moneyBubble.requiredEquityPct.toFixed(1)}% Equity
              </span>
            </div>
          </div>

          <p className="sd-tool-note">
            {PAYOUT_MODEL_LINE} Prize Pool = Entries × (Buy-In - Fee) + Rebuys × Buy-In + Added Money. The Bubble Factor Is Exact Malmuth-Harville ICM For Equal Stacks With One More Player Left Than Places Paid; It Leaves Out Uneven Stacks, Blinds And Skill.
          </p>

          {/* Generated Payout Schedule Table */}
          <div className="sd-tool-table-frame">
            <table className="sd-tool-table sd-stack">
              <caption>
                Generated Payout Distribution ({payoutData.activePreset.label} - {payoutData.activePreset.description})
              </caption>
              <thead>
                <tr>
                  <th scope="col">Finishing Position</th>
                  <th scope="col">Prize Pool Share (%)</th>
                  <th scope="col">Payout Amount ($)</th>
                  <th scope="col">Buy-In Multiple</th>
                </tr>
              </thead>
              <tbody>
                {payoutData.rows.map((row) => (
                  <tr key={row.place}>
                    <td className={row.place === 1 ? 'sd-cell-head sd-cell-emphasis' : 'sd-cell-head'} data-label="Finishing Position">
                      Place #{row.place}
                    </td>
                    <td data-label="Prize Pool Share (%)">{row.sharePct}%</td>
                    <td className="sd-cell-value" data-label="Payout Amount ($)">
                      {formatPayoutDollars(row.payoutDollars)}
                    </td>
                    <td className="sd-cell-emphasis" data-label="Buy-In Multiple">{row.buyInMultiple}x Buy-In</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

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

        <section
          className="sd-panel sd-tool-panel"
          aria-label="Organizer Live Payout Board Conversion Bar"
          data-testid="organizer-tool-conversion-bar"
        >
          <h2 className="sd-section-title">
            Email Me This Structure, Launch On 4K Lobby TV, Or Test Live 24/7 Club JAQK
          </h2>
          <p className="sd-tool-readout">
            Send This {formatPayoutDollars(payoutData.netPrizePool)} Prize Pool ({payoutData.placesPaid} Places Paid) Schedule To Your Inbox And Display Live Payouts On Any Smart TV.
          </p>

          <form onSubmit={handleOrganizerCaptureSubmit}>
            <div className="sd-tool-fields">
              <label className="sd-field">
                <span className="sd-field-label">Organizer Email Address</span>
                <input
                  className="sd-input"
                  type="email"
                  required
                  value={organizerEmail}
                  onChange={(e) => setOrganizerEmail(e.target.value)}
                  placeholder="td@yourpokerroom.com"
                />
              </label>
              <label className="sd-field">
                <span className="sd-field-label">Organizer Format</span>
                <select
                  className="sd-select"
                  value={organizerVertical}
                  onChange={(e) => setOrganizerVertical(e.target.value)}
                >
                  <option value="poker_clubs">Poker Room / Card Club</option>
                  <option value="home_games">Home Poker Game</option>
                  <option value="charities">Nonprofit Charity Gala</option>
                  <option value="bar_leagues">Bar / Pub Poker League</option>
                </select>
              </label>
            </div>
            <div className="sd-tool-actions">
              <button
                type="submit"
                className="sd-button sd-primary"
                disabled={captureBusy}
              >
                {captureBusy ? 'Sending Payouts...' : 'Email Me This Structure'}
              </button>
            </div>
          </form>

          {captureFeedback ? (
            <p role="status" className="sd-tool-note">
              {captureFeedback.text}
            </p>
          ) : null}

          <div className="sd-tool-links">
            <Link
              href={
                capturedTableCode
                  ? `/tv/${encodeURIComponent(capturedTableCode)}`
                  : `/start/home-game?players=${payoutData.safeEntries}&buyIn=${payoutData.safeBuyIn}`
              }
              className="sd-button sd-primary"
            >
              Launch On 4K Lobby TV
            </Link>
            <a
              href="https://commander.smarter.poker/commander/tournaments?demo=jaqk&fast=1&role=td"
              className="sd-button"
            >
              Test Full 24/7 Live Club JAQK Room
            </a>
            <Link href="/start/home-game" className="sd-button">
              Free Home Game TV Clock Kit
            </Link>
            <Link href="/start/charity-poker" className="sd-button">
              Charity Poker Gala Kit
            </Link>
          </div>
        </section>
        <SmarterAccountUnlockGate
          variant="calculator-pro"
          context="tools-payout-calculator"
          redirectPath={canonicalPath}
        />

        {/* Reference Table: generated from the payout module, never typed in */}
        <section className="sd-panel sd-tool-panel">
          <h2 className="sd-section-title">
            Payout Structure Benchmarks By Field Size
          </h2>
          <div className="sd-tool-table-frame">
            <table className="sd-tool-table sd-stack">
              <caption>
                Computed By This Calculator For The Selected Curve ({payoutData.activePreset.label}) At A $100 Buy-In With No Fee, Rebuys Or Added Money. House Estimates, Not An Official Standard.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Tournament Field Size</th>
                  <th scope="col">Places Paid</th>
                  <th scope="col">1st Place Share</th>
                  <th scope="col">Min-Cash Multiple</th>
                  <th scope="col">Money Bubble Factor (Equal Stacks, Exact ICM)</th>
                </tr>
              </thead>
              <tbody>
                {benchmarkRows.map((row) => (
                  <tr key={row.entries}>
                    <td className="sd-cell-head" data-label="Tournament Field Size">{row.entries.toLocaleString('en-US')} Entries</td>
                    <td className="sd-cell-emphasis" data-label="Places Paid">{row.placesPaid} {row.placesPaid === 1 ? 'Place' : 'Places'}</td>
                    <td className="sd-cell-value" data-label="1st Place Share">{row.firstSharePct.toFixed(1)}%</td>
                    <td data-label="Min-Cash Multiple">{row.minCashMultiple.toFixed(2)}x Buy-In</td>
                    <td data-label="Money Bubble Factor (Equal Stacks, Exact ICM)">{formatPayoutBubbleFactor(row.moneyBubble.bubbleFactor)}x ({row.moneyBubble.requiredEquityPct.toFixed(1)}% Equity To Call)</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Cross-Links */}
        <section className="sd-panel sd-tool-related">
          <h2 className="sd-section-title">
            Related Smarter.Poker Tournament Director &amp; ICM Tools
          </h2>
          <div className="sd-tool-links">
            <Link href="/tools/icm-calculator" className="sd-button sd-primary">
              Malmuth-Harville ICM Calculator
            </Link>
            <Link href="/tools/blind-structure-calculator" className="sd-button">
              Blind Structure &amp; Clock Generator
            </Link>
            <Link href="/tools/bounty-calculator" className="sd-button">
              PKO &amp; Mystery Bounty Calculator
            </Link>
            <Link href="/tools/push-fold-calculator" className="sd-button">
              Short-Stack Push/Fold Charts
            </Link>
            <Link href="/tools" className="sd-button">
              All Poker Calculators
            </Link>
          </div>
        </section>

        <SmarterConversionCta
          compact
          eyebrow="Free Smarter.Poker Account"
          title="Save Tournament Payout Tables & Track MTT Cashes Free"
          description="Bookmark Prize Pool Structures, Log Live Results, And Try 107 GTO Training Games."
          primaryLabel="Create Free Account"
          primaryHref="/auth/signup?redirect=/tools/payout-calculator&src=payout-calc"
          secondaryLabel="Sign In"
          secondaryHref="/auth/login?redirect=/tools/payout-calculator"
        />

        <section
          className="sd-panel sd-tool-related"
          aria-label="Home Game And Bar League Live TD Kit"
          data-vertical="home_games"
        >
          <h2 className="sd-section-title">
            Run This Payout Sheet On A Live Smart-TV Blind Clock &amp; QR Table-Tent
          </h2>
          <p className="sd-tool-readout">
            Turn Your Tournament Payout Structure Into A Full-Screen Living-Room Or Pub Poker TV Blind Timer With Zero-Download Mobile Player QR Check-In.
          </p>
          <div className="sd-tool-links">
            <Link
              href={buildInternalBridgeHref('/start/home-game', 'payout-calculator')}
              className="sd-button sd-primary"
            >
              Launch Home Game TV Clock &amp; QR Kit
            </Link>
            <Link
              href={buildInternalBridgeHref('/start/charity-poker', 'payout-calculator')}
              className="sd-button"
            >
              Plan Charity Poker Fundraiser
            </Link>
            <Link
              href={buildInternalBridgeHref('/start/bar-league', 'payout-calculator')}
              className="sd-button"
            >
              Launch Bar &amp; Pub Poker League Suite
            </Link>
          </div>
        </section>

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
      </ToolPageShell>
    </>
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
    res.setHeader('X-Robots-Tag', 'noindex, follow');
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
