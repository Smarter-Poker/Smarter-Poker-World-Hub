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
import SmarterShareableResultCard from '../../src/components/seo/SmarterShareableResultCard';
import SmarterExitIntentOffer from '../../src/components/seo/SmarterExitIntentOffer';
import CalculatorShareAndPresets from '../../src/components/tools/CalculatorShareAndPresets';
import ToolPageShell from '../../src/components/tools/ToolPageShell';
import r5 from '../../src/components/tools/ToolPagesR5.module.css';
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

  const directAnswer = (
    <p className="sd-tool-lead">
      <strong>Direct Answer:</strong> Hourly Rake Is An Estimate Built From The Room's Rule And The Table's Pace. Example: <strong>{formatRakeNumber(DEFAULT_RAKE_INPUTS.rakePercent)}% Up To A ${formatRakeDollars(DEFAULT_RAKE_INPUTS.rakeCap)} Cap Plus A ${formatRakeDollars(DEFAULT_RAKE_INPUTS.promoDrop)} Promo Drop</strong>, {formatRakeNumber(DEFAULT_RAKE_INPUTS.handsPerHour)} Hands Per Hour With {formatRakeNumber(DEFAULT_RAKE_INPUTS.rakedHandSharePct)}% Raked And A ${formatRakeDollars(DEFAULT_RAKE_INPUTS.avgRakedPot)} Average Raked Pot Costs An Equal-Share Player At A {DEFAULT_RAKE_INPUTS.players}-Handed Table <strong>${money(DEFAULT_RAKE_SPOT.hourlyPotRake)} Per Hour (${whole(DEFAULT_RAKE_SPOT.annualPotRake1000Hours)} Per 1,000 Hours)</strong>. A <strong>${formatRakeDollars(DEFAULT_RAKE_INPUTS.timeChargeHalfHour)} Per Half-Hour Timed Seat Charge</strong> Costs ${money(DEFAULT_RAKE_SPOT.hourlyTimeCharge)} Per Hour For Everyone.
    </p>
  );

  // The ten inputs, in their original order with their original bounds.
  const rakeFields = [
    { label: 'Big Blind Size ($)', value: bigBlind, set: setBigBlind, min: '1', step: '1' },
    { label: 'Rake Percentage (%)', value: rakePercent, set: setRakePercent, min: '0', max: '25', step: '1' },
    { label: 'Max Pot Rake Cap ($)', value: rakeCap, set: setRakeCap, min: '0', step: '1' },
    { label: 'Promo / BBJ Drop ($)', value: promoDrop, set: setPromoDrop, min: '0', step: '0.5' },
    { label: 'Hands Dealt Per Hour', value: handsPerHour, set: setHandsPerHour, min: '10', max: '500' },
    { label: 'Hands That Are Raked (%)', value: rakedHandSharePct, set: setRakedHandSharePct, min: '0', max: '100', step: '5' },
    { label: 'Average Raked Pot ($)', value: avgRakedPot, set: setAvgRakedPot, min: '0', step: '5' },
    { label: 'Players At The Table', value: players, set: setPlayers, min: '2', max: '10', step: '1' },
    { label: 'Your Raked Pots Won / Hr (Optional)', value: potsWonPerHour, set: setPotsWonPerHour, min: '0', max: '100', step: '0.5', placeholder: 'Blank = Equal Share' },
    { label: 'Time Charge / 30 Mins ($)', value: timeChargeHalfHour, set: setTimeChargeHalfHour, min: '0', step: '1' },
  ];

  return (
    <>
      <SEOHead
        title={pageTitle}
        description={pageDesc}
        canonical={canonicalUrl}
        jsonLd={schema}
      />

      <ToolPageShell
        slug="rake-calculator"
        crumb="Live Cash Rake & Time Calculator"
        heading="Live Cash Game Rake & Time-Charge Comparison Calculator"
        helpAnswer={directAnswer}
        faqs={RAKE_CALCULATOR_FAQS}
        intro={directAnswer}
      >
        <SmarterScheduleAlertBar
          variant="tool"
          label="Live Cash Rake Calculator"
          redirectPath="/tools/rake-calculator"
        />

        <CalculatorShareAndPresets
          toolTitle="Live Cash Game Rake & Time Calculator"
          toolPath={canonicalPath}
          summaryText={`$${metrics.safeBb} BB Live Cash (${metrics.shareBasis}): Estimated Percentage Drop Rake = $${metrics.hourlyPotRakeDollars}/Hr (${metrics.potRakeBbPer100} BB/100) Vs Timed Seat = $${metrics.hourlyTimeChargeDollars}/Hr (${metrics.timeChargeBbPer100} BB/100) | Cheaper Model: ${metrics.cheaperModel}`}
          presets={RAKE_PRESETS}
          onSelectPreset={handleSelectPreset}
          activePresetId={activePresetId}
        />

        {/* Interactive Rake vs Time Calculator */}
        <section aria-label="Interactive Rake And Time-Charge Calculator" className="sd-panel sd-tool-panel">
          <h2 className="sd-section-title">
            Interactive Percentage Drop Rake Vs. Timed Seat Collection Estimator
          </h2>

          <div className={'sd-tool-fields ' + r5.fields}>
            {rakeFields.map((f) => (
              <label key={f.label} className="sd-field">
                <span className="sd-field-label">{f.label}</span>
                <input
                  className="sd-input"
                  type="number"
                  inputMode="decimal"
                  min={f.min}
                  max={f.max}
                  step={f.step}
                  placeholder={f.placeholder}
                  value={f.value}
                  onChange={(e) => f.set(e.target.value)}
                />
              </label>
            ))}
          </div>

          {/* Side-by-Side Comparison Cards */}
          <div className="sd-tool-metrics">
            <div className="sd-metric">
              <span className="sd-metric-label">Estimated Percentage Pot Drop Rake Cost</span>
              <span className="sd-metric-value sd-emphasis">${metrics.hourlyPotRakeDollars}<span className="sd-metric-unit">/ Hr</span></span>
              <ul className={r5.steps}>
                <li><strong>Effective BB/100 Cost:</strong> {metrics.potRakeBbPer100} BB/100 ({metrics.hourlyPotRakeBb} BB/Hr)</li>
                <li><strong>Rake Per Raked Pot:</strong> ${metrics.rakePerRakedPot} ({metrics.capBinds ? `$${metrics.safeCap} Cap Binds` : `${metrics.safePct}% Of $${metrics.safeAvgPot} = $${metrics.percentRakePerPot}`} + ${metrics.safePromo} Promo)</li>
                <li><strong>Table Rake:</strong> ${metrics.tableRakePerHour} / Hr Across {metrics.rakedPotsPerHour} Raked Pots</li>
                <li><strong>Your Share:</strong> {metrics.playerRakedPotsPerHour} Raked Pots / Hr ({metrics.shareBasis}{metrics.ownPotsCapped ? '; Limited To The Raked Pots The Table Deals' : ''})</li>
                <li><strong>1,000-Hour Annual Rake Paid:</strong> ${metrics.annualPotRake1000Hrs} / Year</li>
              </ul>
            </div>
            <div className="sd-metric">
              <span className="sd-metric-label">Timed Seat Collection Cost</span>
              <span className="sd-metric-value">${metrics.hourlyTimeChargeDollars}<span className="sd-metric-unit">/ Hr</span></span>
              <ul className={r5.steps}>
                <li><strong>Effective BB/100 Cost:</strong> {metrics.timeChargeBbPer100} BB/100 ({metrics.hourlyTimeChargeBb} BB/Hr)</li>
                <li><strong>Collection Schedule:</strong> ${metrics.safeHalfHour} Every 30 Minutes ($0 Pot Drop)</li>
                <li><strong>1,000-Hour Annual Time Paid:</strong> ${metrics.annualTimeCharge1000Hrs} / Year</li>
              </ul>
            </div>
            <div className="sd-metric">
              <span className="sd-metric-label">1,000-Hour Net Model Advantage</span>
              <span className="sd-metric-value sd-emphasis">${metrics.annualSavingsDollars}<span className="sd-metric-unit">/ 1,000 Hrs</span></span>
              <span className={r5.callout}>
                <strong>Lowest-Cost Structure:</strong> {metrics.cheaperModel}, By <strong>${metrics.hourlyDiffDollars} Per Hour</strong> On These Inputs ({metrics.shareBasis}).
              </span>
            </div>
          </div>
          <p className="sd-tool-note">
            {RAKE_MODEL_LINE} {RAKE_NOT_MODELLED_LINE}
          </p>
        </section>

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
        <SmarterShareableResultCard
          path="/tools/rake-calculator"
          campaignSlug="rake-calculator"
          title="Share This Live Cash Rake Comparison With Your Poker Group"
          shareText="Compare Live Cash Game Pot Rake Vs Timed Seat Charges On Smarter.Poker!"
          ctaLabel="Save Rake Spots & Get 500 Free Diamonds"
        />
        <SmarterExitIntentOffer
          context="tools-rake-calculator"
          redirectPath={canonicalPath}
          headline="Before You Go: Save Room Rake Comparisons & 500 Free Diamonds"
          subline="Create Your Free Account To Save Live Rake Comparisons, Track Rooms & Join KINGS CLUB."
        />
        <SmarterAccountUnlockGate
          variant="calculator-pro"
          context="tools-rake-calculator"
          redirectPath={canonicalPath}
        />

        {/* Reference Table: US Regional Rake Models */}
        <section className="sd-panel sd-tool-panel">
          <h2 className="sd-section-title">
            Example Live Cash Game Rake &amp; Time Collection Structures
          </h2>
          <div className="sd-tool-table-frame">
            <table className="sd-tool-table sd-stack">
              <caption>
                {RAKE_REFERENCE_CAPTION}
              </caption>
              <thead>
                <tr>
                  <th scope="col">Example Structure</th>
                  <th scope="col">House Collection Rule</th>
                  <th scope="col">Table Cost Per Hour</th>
                  <th scope="col">Per-Player Cost Per Hour</th>
                  <th scope="col">Cost In BB/100</th>
                </tr>
              </thead>
              <tbody>
                {RAKE_REFERENCE_ROWS.map((row) => (
                  <tr key={row.id}>
                    <td className="sd-cell-head" data-label="Example Structure">{row.label}</td>
                    <td data-label="House Collection Rule">{row.rule}{row.kind === 'pot' ? ` ($${formatRakeDollars(row.avgRakedPot)} Average Raked Pot)` : ''}</td>
                    <td className="sd-cell-value" data-label="Table Cost Per Hour">${money(row.tablePerHour)} / Hr</td>
                    <td className="sd-cell-emphasis" data-label="Per-Player Cost Per Hour">${money(row.playerPerHour)} / Hr</td>
                    <td data-label="Cost In BB/100">{money(row.bbPer100)} BB/100</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Cross-Links */}
        <section className="sd-panel sd-tool-related">
          <h2 className="sd-section-title">
            Related Smarter.Poker Live Cash &amp; Regional Research Resources
          </h2>
          <div className="sd-tool-links">
            <Link href="/research/us-live-poker-room-rake-and-jackpot-benchmark" className="sd-button sd-primary">
              US Live Poker Room Rake Study
            </Link>
            <Link href="/tools/poker-winrate-calculator" className="sd-button">
              Poker Winrate &amp; BB/100 Calculator
            </Link>
            <Link href="/poker-rooms/guides" className="sd-button">
              12 US Regional Poker Market Guides
            </Link>
            <Link href="/tools/bankroll-calculator" className="sd-button">
              Bankroll &amp; Risk Of Ruin Calculator
            </Link>
            <Link href="/tools" className="sd-button">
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
      </ToolPageShell>
    </>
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
