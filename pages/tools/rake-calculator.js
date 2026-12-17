/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  LIVE CASH GAME RAKE & TIMED SEAT COLLECTION CALCULATOR
 *  (/tools/rake-calculator)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Interactive comparison calculator for percentage pot drop rake (10% up to cap
 * + promo/BBJ drop) vs timed seat collection ($6-$15 per half-hour) at
 * /tools/rake-calculator.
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
import SmarterScheduleAlertBar from '../../src/components/seo/SmarterScheduleAlertBar';
import SmarterCalculatorSaveBar from '../../src/components/seo/SmarterCalculatorSaveBar';
import CalculatorShareAndPresets from '../../src/components/tools/CalculatorShareAndPresets';
import { hubProductSchema } from '../../src/lib/seo/hubPageSchema';
import { useSolvedSpotUrlSync } from '../../src/lib/seo/solvedSpotEngine';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import { useRoomLabel, withPageVenueStats } from '../../src/lib/venueStatsContext.mjs';
import { getVenueStatsProps } from '../../src/lib/server/venueStats.mjs';
import {
  RAKE_DEFAULTS,
  RAKE_MODEL_LINE,
  RAKE_NOT_MODELLED_LINE,
  RAKE_REFERENCE_CAPTION,
  formatRakeDollars,
  formatRakeNumber,
  numberOr,
  rakeInputsFromQuery,
  rakeReferenceRows,
  rakeShareBasisLabel,
  solveRakeSpot,
} from '../../src/lib/poker/tools/rake-calculator.mjs';

// Every figure in the reference table, the FAQs and the direct answer is
// computed by src/lib/poker/tools/rake-calculator.mjs. Nothing here is typed in.
const RAKE_REFERENCE_ROWS = rakeReferenceRows();
const DEFAULT_RAKE_SPOT = solveRakeSpot({});
const DEFAULT_RAKE_INPUTS = DEFAULT_RAKE_SPOT.inputs;
const money = (n) => Number(n).toFixed(2);
const whole = (n) => Math.round(Number(n)).toLocaleString('en-US');

const RAKE_CALCULATOR_FAQS = [
  {
    question: 'How Much Rake Does A Live Cash Game Player Pay Per Hour?',
    answer:
      `It Depends On The Room's Rule And The Table's Pace, So It Is Always An Estimate. Example: ${formatRakeNumber(DEFAULT_RAKE_INPUTS.rakePercent)}% Up To A $${formatRakeDollars(DEFAULT_RAKE_INPUTS.rakeCap)} Cap Plus A $${formatRakeDollars(DEFAULT_RAKE_INPUTS.promoDrop)} Promo Drop, ${formatRakeNumber(DEFAULT_RAKE_INPUTS.handsPerHour)} Hands Per Hour With ${formatRakeNumber(DEFAULT_RAKE_INPUTS.rakedHandSharePct)}% Of Hands Raked And A $${formatRakeDollars(DEFAULT_RAKE_INPUTS.avgRakedPot)} Average Raked Pot Takes $${money(DEFAULT_RAKE_SPOT.tableRakePerHour)} Per Hour Off The Table. Split Equally Across ${DEFAULT_RAKE_INPUTS.players} Players That Is $${money(DEFAULT_RAKE_SPOT.hourlyPotRake)} Per Hour Each, Or $${whole(DEFAULT_RAKE_SPOT.annualPotRake1000Hours)} Over 1,000 Hours.`,
  },
  {
    question: 'Is Timed Seat Charge Cheaper Than Percentage Pot Rake?',
    answer:
      `Compare The Two Hourly Costs. In The Example Above, Pot Rake Costs An Equal-Share Player $${money(DEFAULT_RAKE_SPOT.hourlyPotRake)} Per Hour And A $${formatRakeDollars(DEFAULT_RAKE_INPUTS.timeChargeHalfHour)} Half-Hour Seat Charge Costs $${money(DEFAULT_RAKE_SPOT.hourlyTimeCharge)} Per Hour, So ${DEFAULT_RAKE_SPOT.cheaperModel} Is Cheaper By $${money(DEFAULT_RAKE_SPOT.hourlyDiffAbs)} Per Hour. Pot Rake Is Paid By Whoever Wins The Pot, So A Player Who Wins More Raked Pots Than Average Pays More Than The Equal Share And A Tight Player Pays Less; A Time Charge Is The Same For Everyone.`,
  },
  {
    question: 'How Do You Convert Live Cash Game Rake Into BB/100?',
    answer:
      `Divide Your Hourly Rake In Dollars By The Big Blind To Get Big Blinds Per Hour, Then Divide By Hands Dealt Per Hour And Multiply By 100. Paying $${money(DEFAULT_RAKE_SPOT.hourlyPotRake)} Per Hour At A $${formatRakeDollars(DEFAULT_RAKE_INPUTS.bigBlind)} Big Blind Is ${money(DEFAULT_RAKE_SPOT.hourlyPotRakeBb)} BB Per Hour, Which At ${formatRakeNumber(DEFAULT_RAKE_INPUTS.handsPerHour)} Hands Per Hour Is ${money(DEFAULT_RAKE_SPOT.potRakeBbPer100)} BB/100.`,
  },
];

function RakeCalculatorPage({
  initialBigBlind = 5,
  initialRakePercent = 10,
  initialRakeCap = 6,
  initialPromoDrop = 2,
  initialHandsPerHour = 28,
  initialRakedHandSharePct = RAKE_DEFAULTS.rakedHandSharePct,
  initialAvgRakedPot = 80,
  initialPlayers = RAKE_DEFAULTS.players,
  initialPotsWonPerHour = '',
  initialTimeChargeHalfHour = 7,
}) {
  // This page's room-count read (its venueStats prop, venueStatsContext).
  const roomLabel = useRoomLabel();
  const [bigBlind, setBigBlind] = useState(initialBigBlind);
  const [rakePercent, setRakePercent] = useState(initialRakePercent);
  const [rakeCap, setRakeCap] = useState(initialRakeCap);
  const [promoDrop, setPromoDrop] = useState(initialPromoDrop);
  const [handsPerHour, setHandsPerHour] = useState(initialHandsPerHour);
  const [rakedHandSharePct, setRakedHandSharePct] = useState(initialRakedHandSharePct);
  const [avgRakedPot, setAvgRakedPot] = useState(initialAvgRakedPot);
  const [players, setPlayers] = useState(initialPlayers);
  // Optional. Blank means the equal share across the table is used.
  const [potsWonPerHour, setPotsWonPerHour] = useState(initialPotsWonPerHour);
  const [timeChargeHalfHour, setTimeChargeHalfHour] = useState(initialTimeChargeHalfHour);
  const [activePresetId, setActivePresetId] = useState('vegas-2-5');

  const RAKE_PRESETS = [
    {
      id: 'pct-1-3',
      label: '$1/$3 (10% Up To $5 + $2)',
      values: { bb: 3, pct: 10, cap: 5, promo: 2, hph: 28, share: 70, avgpot: 45, players: 9, time: 6 },
    },
    {
      id: 'vegas-2-5',
      label: '$2/$5 (10% Up To $6 + $2)',
      values: { bb: 5, pct: 10, cap: 6, promo: 2, hph: 28, share: 70, avgpot: 80, players: 9, time: 7 },
    },
    {
      id: 'flat-5-5',
      label: '$5/$5 Flat Drop ($7 + $1)',
      // A flat drop is entered as 100% with the drop as the cap.
      values: { bb: 5, pct: 100, cap: 7, promo: 1, hph: 27, share: 70, avgpot: 80, players: 9, time: 7 },
    },
    {
      id: 'time-2-5',
      label: '$2/$5 Timed Seat Only ($13/Hr)',
      values: { bb: 5, pct: 0, cap: 0, promo: 0, hph: 30, share: 70, avgpot: 80, players: 9, time: 6.5 },
    },
  ];

  const handleSelectPreset = (preset) => {
    setActivePresetId(preset.id);
    setBigBlind(preset.values.bb);
    setRakePercent(preset.values.pct);
    setRakeCap(preset.values.cap);
    setPromoDrop(preset.values.promo);
    setHandsPerHour(preset.values.hph);
    setRakedHandSharePct(preset.values.share);
    setAvgRakedPot(preset.values.avgpot);
    setPlayers(preset.values.players);
    setPotsWonPerHour('');
    setTimeChargeHalfHour(preset.values.time);
  };

  // Every input is written to the address bar and restored from it. A zero in
  // the link stays a zero: numberOr only falls back on a blank or non-number.
  useSolvedSpotUrlSync(
    {
      bb: bigBlind,
      pct: rakePercent,
      cap: rakeCap,
      promo: promoDrop,
      hph: handsPerHour,
      share: rakedHandSharePct,
      avgpot: avgRakedPot,
      players,
      pots: potsWonPerHour,
      time: timeChargeHalfHour,
    },
    {
      bb: (v) => setBigBlind(numberOr(v, RAKE_DEFAULTS.bigBlind)),
      pct: (v) => setRakePercent(numberOr(v, RAKE_DEFAULTS.rakePercent)),
      cap: (v) => setRakeCap(numberOr(v, RAKE_DEFAULTS.rakeCap)),
      promo: (v) => setPromoDrop(numberOr(v, RAKE_DEFAULTS.promoDrop)),
      hph: (v) => setHandsPerHour(numberOr(v, RAKE_DEFAULTS.handsPerHour)),
      share: (v) => setRakedHandSharePct(numberOr(v, RAKE_DEFAULTS.rakedHandSharePct)),
      avgpot: (v) => setAvgRakedPot(numberOr(v, '')),
      players: (v) => setPlayers(numberOr(v, RAKE_DEFAULTS.players)),
      pots: (v) => setPotsWonPerHour(numberOr(v, '')),
      time: (v) => setTimeChargeHalfHour(numberOr(v, RAKE_DEFAULTS.timeChargeHalfHour)),
    }
  );

  // All arithmetic lives in src/lib/poker/tools/rake-calculator.mjs.
  const metrics = useMemo(() => {
    const spot = solveRakeSpot({
      bigBlind,
      rakePercent,
      rakeCap,
      promoDrop,
      handsPerHour,
      rakedHandSharePct,
      avgRakedPot,
      players,
      potsWonPerHour,
      timeChargeHalfHour,
    });
    const i = spot.inputs;
    return {
      spot,
      safeBb: formatRakeDollars(i.bigBlind),
      safePct: formatRakeNumber(i.rakePercent),
      safeCap: formatRakeDollars(i.rakeCap),
      safePromo: formatRakeDollars(i.promoDrop),
      safeHph: formatRakeNumber(i.handsPerHour),
      safeShare: formatRakeNumber(i.rakedHandSharePct),
      safeAvgPot: formatRakeDollars(i.avgRakedPot),
      safePlayers: i.players,
      safeHalfHour: formatRakeDollars(i.timeChargeHalfHour),
      shareBasis: rakeShareBasisLabel(spot),
      ownPotsCapped: spot.ownPotsCapped,
      capBinds: spot.capBinds,
      percentRakePerPot: spot.percentRakePerPot.toFixed(2),
      rakePerRakedPot: spot.rakePerRakedPot.toFixed(2),
      rakedPotsPerHour: formatRakeNumber(spot.rakedPotsPerHour),
      playerRakedPotsPerHour: formatRakeNumber(spot.playerRakedPotsPerHour),
      tableRakePerHour: spot.tableRakePerHour.toFixed(2),
      hourlyPotRakeDollars: spot.hourlyPotRake.toFixed(2),
      hourlyPotRakeBb: spot.hourlyPotRakeBb.toFixed(2),
      potRakeBbPer100: spot.potRakeBbPer100.toFixed(2),
      annualPotRake1000Hrs: Math.round(spot.annualPotRake1000Hours).toLocaleString('en-US'),
      hourlyTimeChargeDollars: spot.hourlyTimeCharge.toFixed(2),
      hourlyTimeChargeBb: spot.hourlyTimeChargeBb.toFixed(2),
      timeChargeBbPer100: spot.timeChargeBbPer100.toFixed(2),
      annualTimeCharge1000Hrs: Math.round(spot.annualTimeCharge1000Hours).toLocaleString('en-US'),
      hourlyDiffDollars: spot.hourlyDiffAbs.toFixed(2),
      annualSavingsDollars: Math.round(spot.annualDiff1000Hours).toLocaleString('en-US'),
      cheaperModel: spot.cheaperModel,
    };
  }, [bigBlind, rakePercent, rakeCap, promoDrop, handsPerHour, rakedHandSharePct, avgRakedPot, players, potsWonPerHour, timeChargeHalfHour]);

  const canonicalPath = '/tools/rake-calculator';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageTitle = 'Live Cash Game Rake & Time-Charge Calculator';
  const pageDesc =
    'Estimate Live Poker Room Percentage Pot Drop Rake (Rake %, Cap And Promo Drop) Against Timed Seat Collection ($/Half-Hour) In $/Hour, BB/100, And 1,000-Hour Cost, From Inputs You Can See.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: 'Smarter.Poker Live Cash Game Rake & Time-Charge Calculator',
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'Poker Rake & Hourly Cost Calculator',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools'],
        ['Live Cash Rake Calculator', canonicalPath],
      ],
      faqs: RAKE_CALCULATOR_FAQS,
      howTo: {
        name: 'How To Compare Percentage Pot Drop Rake Vs Timed Seat Charge',
        description: pageDesc,
        steps: [
          {
            name: 'Enter Stake Size, Rake Percentage, Rake Cap, And Promo Drop',
            text: 'Input The Big Blind Size, Rake Percentage, Rake Cap ($), And Promotional/Bad Beat Drop ($).',
          },
          {
            name: 'Input Table Pace, Share Of Hands Raked, Average Raked Pot, And Players',
            text: 'Set Hands Dealt Per Hour, The Share Of Hands That Are Raked, The Average Raked Pot, And Players At The Table. Optionally Enter Your Own Raked Pots Won Per Hour.',
          },
          {
            name: 'Compare Hourly Cost, BB/100 Impact, And 1,000-Hour Annual Savings',
            text: 'Review The Side-By-Side Percentage Rake Vs Time Collection Breakdown.',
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
          <span>Live Cash Rake &amp; Time Calculator</span>
        </nav>

        <h1 style={{ fontSize: 32, fontWeight: 800, color: '#f8fafc', margin: '0 0 14px 0', lineHeight: 1.2 }}>
          Live Cash Game Rake &amp; Time-Charge Comparison Calculator
        </h1>

        <SmarterScheduleAlertBar
          variant="tool"
          label="Live Cash Rake Calculator"
          redirectPath="/tools/rake-calculator"
        />

        <p style={{ fontSize: 16, lineHeight: 1.65, color: '#cbd5e1', margin: '0 0 28px 0' }}>
          <strong>Direct Answer:</strong> Hourly Rake Is An Estimate Built From The Room's Rule And The Table's Pace. Example: <strong>{formatRakeNumber(DEFAULT_RAKE_INPUTS.rakePercent)}% Up To A ${formatRakeDollars(DEFAULT_RAKE_INPUTS.rakeCap)} Cap Plus A ${formatRakeDollars(DEFAULT_RAKE_INPUTS.promoDrop)} Promo Drop</strong>, {formatRakeNumber(DEFAULT_RAKE_INPUTS.handsPerHour)} Hands Per Hour With {formatRakeNumber(DEFAULT_RAKE_INPUTS.rakedHandSharePct)}% Raked And A ${formatRakeDollars(DEFAULT_RAKE_INPUTS.avgRakedPot)} Average Raked Pot Costs An Equal-Share Player At A {DEFAULT_RAKE_INPUTS.players}-Handed Table <strong>${money(DEFAULT_RAKE_SPOT.hourlyPotRake)} Per Hour (${whole(DEFAULT_RAKE_SPOT.annualPotRake1000Hours)} Per 1,000 Hours)</strong>. A <strong>${formatRakeDollars(DEFAULT_RAKE_INPUTS.timeChargeHalfHour)} Per Half-Hour Timed Seat Charge</strong> Costs ${money(DEFAULT_RAKE_SPOT.hourlyTimeCharge)} Per Hour For Everyone.
        </p>

        <CalculatorShareAndPresets
          toolTitle="Live Cash Game Rake & Time Calculator"
          toolPath={canonicalPath}
          summaryText={`$${metrics.safeBb} BB Live Cash (${metrics.shareBasis}): Estimated Percentage Drop Rake = $${metrics.hourlyPotRakeDollars}/Hr (${metrics.potRakeBbPer100} BB/100) Vs Timed Seat = $${metrics.hourlyTimeChargeDollars}/Hr (${metrics.timeChargeBbPer100} BB/100) | Cheaper Model: ${metrics.cheaperModel}`}
          presets={RAKE_PRESETS}
          onSelectPreset={handleSelectPreset}
          activePresetId={activePresetId}
        />

        {/* Interactive Rake vs Time Calculator */}
        <section
          aria-label="Interactive Rake And Time-Charge Calculator"
          style={{
            background: '#101a20',
            border: '1px solid #1e293b',
            borderRadius: '2px',
            padding: 24,
            marginBottom: 36,
          }}
        >
          <h2 style={{ fontSize: 20, fontWeight: 700, color: '#25c8ff', margin: '0 0 18px 0' }}>
            Interactive Percentage Drop Rake Vs. Timed Seat Collection Estimator
          </h2>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: 14, marginBottom: 22 }}>
            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Big Blind Size ($)
                <input
                  type="number"
                  min="1"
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
                    color: '#f8fafc',
                    fontSize: 15,
                    fontWeight: 700,
                  }}
                />
              </label>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Rake Percentage (%)
                <input
                  type="number"
                  min="0"
                  max="25"
                  step="1"
                  value={rakePercent}
                  onChange={(e) => setRakePercent(e.target.value)}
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
                Max Pot Rake Cap ($)
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={rakeCap}
                  onChange={(e) => setRakeCap(e.target.value)}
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
                Promo / BBJ Drop ($)
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={promoDrop}
                  onChange={(e) => setPromoDrop(e.target.value)}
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
                Hands Dealt Per Hour
                <input
                  type="number"
                  min="10"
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
                Hands That Are Raked (%)
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="5"
                  value={rakedHandSharePct}
                  onChange={(e) => setRakedHandSharePct(e.target.value)}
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
                Average Raked Pot ($)
                <input
                  type="number"
                  min="0"
                  step="5"
                  value={avgRakedPot}
                  onChange={(e) => setAvgRakedPot(e.target.value)}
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
                Players At The Table
                <input
                  type="number"
                  min="2"
                  max="10"
                  step="1"
                  value={players}
                  onChange={(e) => setPlayers(e.target.value)}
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
                Your Raked Pots Won / Hr (Optional)
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.5"
                  placeholder="Blank = Equal Share"
                  value={potsWonPerHour}
                  onChange={(e) => setPotsWonPerHour(e.target.value)}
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
                Time Charge / 30 Mins ($)
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={timeChargeHalfHour}
                  onChange={(e) => setTimeChargeHalfHour(e.target.value)}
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

          {/* Side-by-Side Comparison Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16 }}>
            <div style={{ background: '#020608', padding: 18, borderRadius: '2px', border: '1px solid #25c8ff' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Estimated Percentage Pot Drop Rake Cost
              </div>
              <div style={{ fontSize: 28, fontWeight: 800, color: '#25c8ff', marginTop: 6 }}>
                ${metrics.hourlyPotRakeDollars} / Hr
              </div>
              <ul style={{ margin: '10px 0 0 0', paddingLeft: 18, fontSize: 13, lineHeight: 1.75, color: '#cbd5e1' }}>
                <li><strong>Effective BB/100 Cost:</strong> {metrics.potRakeBbPer100} BB/100 ({metrics.hourlyPotRakeBb} BB/Hr)</li>
                <li><strong>Rake Per Raked Pot:</strong> ${metrics.rakePerRakedPot} ({metrics.capBinds ? `$${metrics.safeCap} Cap Binds` : `${metrics.safePct}% Of $${metrics.safeAvgPot} = $${metrics.percentRakePerPot}`} + ${metrics.safePromo} Promo)</li>
                <li><strong>Table Rake:</strong> ${metrics.tableRakePerHour} / Hr Across {metrics.rakedPotsPerHour} Raked Pots</li>
                <li><strong>Your Share:</strong> {metrics.playerRakedPotsPerHour} Raked Pots / Hr ({metrics.shareBasis}{metrics.ownPotsCapped ? '; Limited To The Raked Pots The Table Deals' : ''})</li>
                <li><strong>1,000-Hour Annual Rake Paid:</strong> ${metrics.annualPotRake1000Hrs} / Year</li>
              </ul>
            </div>

            <div style={{ background: '#020608', padding: 18, borderRadius: '2px', border: '1px solid #38bdf8' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Timed Seat Collection Cost
              </div>
              <div style={{ fontSize: 28, fontWeight: 800, color: '#38bdf8', marginTop: 6 }}>
                ${metrics.hourlyTimeChargeDollars} / Hr
              </div>
              <ul style={{ margin: '10px 0 0 0', paddingLeft: 18, fontSize: 13, lineHeight: 1.75, color: '#cbd5e1' }}>
                <li><strong>Effective BB/100 Cost:</strong> {metrics.timeChargeBbPer100} BB/100 ({metrics.hourlyTimeChargeBb} BB/Hr)</li>
                <li><strong>Collection Schedule:</strong> ${metrics.safeHalfHour} Every 30 Minutes ($0 Pot Drop)</li>
                <li><strong>1,000-Hour Annual Time Paid:</strong> ${metrics.annualTimeCharge1000Hrs} / Year</li>
              </ul>
            </div>

            <div style={{ background: '#020608', padding: 18, borderRadius: '2px', border: '1px solid #1e293b' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                1,000-Hour Net Model Advantage
              </div>
              <div style={{ fontSize: 26, fontWeight: 800, color: '#34d399', marginTop: 6 }}>
                ${metrics.annualSavingsDollars} / 1,000 Hrs
              </div>
              <p style={{ fontSize: 13, color: '#cbd5e1', margin: '10px 0 0 0', lineHeight: 1.6 }}>
                <strong>Lowest-Cost Structure:</strong> {metrics.cheaperModel}, By <strong>${metrics.hourlyDiffDollars} Per Hour</strong> On These Inputs ({metrics.shareBasis}).
              </p>
            </div>
          </div>
          <p style={{ fontSize: 12, color: '#94a3b8', margin: '14px 0 0 0', lineHeight: 1.6 }}>
            {RAKE_MODEL_LINE} {RAKE_NOT_MODELLED_LINE}
          </p>
        </section>

        <div style={{ marginBottom: 32 }}>
          <SmarterCalculatorSaveBar
            toolSlug="rake-calculator"
            toolName="Live Cash Rake Calculator"
            eyebrow="Free Rake Study Sync"
            title="Save This Live Rake & Time-Charge Comparison Free"
            description="Save Room Drop Caps, Timed Seat Comparisons & Effective BB/100 Drag To Your Free Cloud Account."
            ctaLabel="Save Rake Spot Free"
            summaryText={`$${metrics.safeBb} BB Live Cash: Estimated Drop Rake $${metrics.hourlyPotRakeDollars}/Hr Vs Timed Seat $${metrics.hourlyTimeChargeDollars}/Hr (${metrics.cheaperModel})`}
            redirectPath={canonicalPath}
          />
          <SmarterAccountUnlockGate
            variant="calculator-pro"
            context="tools-rake-calculator"
            redirectPath={canonicalPath}
          />
        </div>

        {/* Reference Table: US Regional Rake Models */}
        <section style={{ marginBottom: 36 }}>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: '#f8fafc', margin: '0 0 12px 0' }}>
            Example Live Cash Game Rake &amp; Time Collection Structures
          </h2>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, background: '#101a20', borderRadius: '2px', border: '1px solid #1e293b' }}>
              <caption style={{ textAlign: 'left', fontWeight: 600, padding: '8px 0', color: '#94a3b8' }}>
                {RAKE_REFERENCE_CAPTION}
              </caption>
              <thead>
                <tr style={{ borderBottom: '1px solid #1e293b', color: '#25c8ff', textAlign: 'left' }}>
                  <th scope="col" style={{ padding: '10px 14px' }}>Example Structure</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>House Collection Rule</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Table Cost Per Hour</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Per-Player Cost Per Hour</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Cost In BB/100</th>
                </tr>
              </thead>
              <tbody>
                {RAKE_REFERENCE_ROWS.map((row) => (
                  <tr key={row.id} style={{ borderBottom: '1px solid #1e293b' }}>
                    <td style={{ padding: '10px 14px', fontWeight: 700, color: '#f8fafc' }}>{row.label}</td>
                    <td style={{ padding: '10px 14px', color: '#cbd5e1' }}>{row.rule}{row.kind === 'pot' ? ` ($${formatRakeDollars(row.avgRakedPot)} Average Raked Pot)` : ''}</td>
                    <td style={{ padding: '10px 14px', color: '#38bdf8', fontWeight: 700 }}>${money(row.tablePerHour)} / Hr</td>
                    <td style={{ padding: '10px 14px', color: '#25c8ff', fontWeight: 700 }}>${money(row.playerPerHour)} / Hr</td>
                    <td style={{ padding: '10px 14px', color: '#cbd5e1' }}>{money(row.bbPer100)} BB/100</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Cross-Links */}
        <section style={{ marginBottom: 32, padding: 20, background: '#101a20', borderRadius: '2px', border: '1px solid #1e293b' }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: '#f8fafc', margin: '0 0 12px 0' }}>
            Related Smarter.Poker Live Cash &amp; Regional Research Resources
          </h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link href="/research/us-live-poker-room-rake-and-jackpot-benchmark" style={{ padding: '8px 14px', background: '#25c8ff', color: '#020608', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 700 }}>
              US Live Poker Room Rake Study
            </Link>
            <Link href="/tools/poker-winrate-calculator" style={{ padding: '8px 14px', background: '#020608', color: '#38bdf8', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 700 }}>
              Poker Winrate &amp; BB/100 Calculator
            </Link>
            <Link href="/poker-rooms/guides" style={{ padding: '8px 14px', background: '#020608', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              12 US Regional Poker Market Guides
            </Link>
            <Link href="/tools/bankroll-calculator" style={{ padding: '8px 14px', background: '#020608', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              Bankroll &amp; Risk Of Ruin Calculator
            </Link>
            <Link href="/tools" style={{ padding: '8px 14px', background: '#020608', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              All Poker Calculators
            </Link>
          </div>
        </section>

        <SmarterConversionCta
          compact
          eyebrow="Free Smarter.Poker Account"
          title="Compare Live Room Rake & Track Net Hourly Profit Free"
          description={`Benchmark Drop Vs Time-Charge Across ${roomLabel} Poker Rooms And Log Net Sessions In Bankroll Manager.`}
          primaryLabel="Create Free Account"
          primaryHref="/auth/signup?redirect=/tools/rake-calculator&src=rake-calc"
          secondaryLabel="Sign In"
          secondaryHref="/auth/login?redirect=/tools/rake-calculator"
        />

        <FaqSection faqs={RAKE_CALCULATOR_FAQS} />

        <CitationBacklinkBox
          title="Live Cash Game Rake & Time-Charge Comparison Calculator"
          canonicalUrl={canonicalUrl}
          badgeType="research"
          badgeLabel="Cash Game Economics"
          badgeValue="Pot Rake Vs Time Collection"
          summary="Interactive Live Cash Game Rake And Timed Seat Collection Calculator Estimating Casino Drops In $/Hour, BB/100, And 1,000-Hour Cost From Stated Inputs."
          slug="rake-calculator"
        />

        <AiPromptLauncher
          title="Live Cash Game Rake & Time-Charge Comparison Calculator"
          canonicalUrl={canonicalUrl}
          markdownUrl={`${canonicalUrl}.md`}
        />
      </main>
    </div>
  );
}

// Initial props from the shared link, so the first paint already shows the
// linked spot. Reads the short keys the page writes and the long names.
function initialRakeProps(query) {
  const q = rakeInputsFromQuery(query);
  return {
    initialBigBlind: numberOr(q.bigBlind, 5),
    initialRakePercent: numberOr(q.rakePercent, 10),
    initialRakeCap: numberOr(q.rakeCap, 6),
    initialPromoDrop: numberOr(q.promoDrop, 2),
    initialHandsPerHour: numberOr(q.handsPerHour, 28),
    initialRakedHandSharePct: numberOr(q.rakedHandSharePct, RAKE_DEFAULTS.rakedHandSharePct),
    // No average pot in the link: the module's stated default, 16 big blinds.
    initialAvgRakedPot: solveRakeSpot(q).inputs.avgRakedPot,
    initialPlayers: numberOr(q.players, RAKE_DEFAULTS.players),
    initialPotsWonPerHour: numberOr(q.potsWonPerHour, ''),
    initialTimeChargeHalfHour: numberOr(q.timeChargeHalfHour, 7),
  };
}

export async function getServerSideProps({ req, res, query }) {
  const accept = req?.headers?.accept || '';
  const isMarkdownRequested =
    accept.includes('text/markdown') ||
    query?.format === 'md' ||
    query?.format === 'markdown' ||
    req?.url?.includes('format=md');

  if (isMarkdownRequested) {
    const { renderRakeCalculatorMarkdown } = await import('../../src/lib/seo/markdownIngestion.mjs');
    // The renderer takes the page's own URL keys (bb, pct, cap, promo, hph,
    // share, avgpot, players, pots, time) as well as the long names.
    const mdContent = renderRakeCalculatorMarkdown(rakeInputsFromQuery(query));
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.write(mdContent);
    res.end();
    return { props: {} };
  }

  setPublicSeoHtmlCache(res);
  return {
    props: {
      venueStats: await getVenueStatsProps(),
      ...initialRakeProps(query),
    },
  };
}

// The venueStats prop is the room-count read every component on this page states.
export default withPageVenueStats(RakeCalculatorPage);
