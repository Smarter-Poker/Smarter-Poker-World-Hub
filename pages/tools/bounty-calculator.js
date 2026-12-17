/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  PKO & MYSTERY BOUNTY CHIP EQUITY & POT ODDS CALCULATOR
 * ═══════════════════════════════════════════════════════════════════════════════
 * Interactive public calculator & reference hub at /tools/bounty-calculator
 * (and raw Markdown at /tools/bounty-calculator.md).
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
  BOUNTY_DEFAULTS,
  BOUNTY_MODEL_LINE,
  bountyReferenceRows,
  solveBountySpot,
  toNumber,
} from '../../src/lib/poker/tools/bounty-calculator.mjs';
import { mysteryDrumStateRows } from '../../src/lib/poker/tools/mystery-bounty-tracker.mjs';

const fmtInt = (n) => Math.round(n).toLocaleString('en-US');

// Reference rows are generated from the shared modules for a stated example.
// Nothing in either table is typed in.
const PKO_REFERENCE_EXAMPLE = { startStack: 20000, startBounty: 50, regularPerEntry: 50, immediateSharePct: 50, pot: 30000, call: 20000 };
const PKO_REFERENCE_ROWS = bountyReferenceRows(PKO_REFERENCE_EXAMPLE);

const MYSTERY_REFERENCE_EXAMPLE = { players: 1000, startChips: 40000, fee: 300, pot: 140000, call: 100000 };
const MYSTERY_REFERENCE_NOTES = [
  'Every Unopened Envelope Has The Same Expectation',
  'Small Envelopes Pulled First Raise The Average',
  'The Average Falls The Moment The Top Prize Leaves',
];
const MYSTERY_REFERENCE_ROWS = [
  ...mysteryDrumStateRows(MYSTERY_REFERENCE_EXAMPLE).map((row, i) => ({
    scenario: row.drumState,
    avgEnvelope: `$${fmtInt(row.avgEnvelopeDollars)}`,
    chipEquiv: `+${fmtInt(row.chipEquivalent)} Chips (${row.chipEquivalentInStartStacks.toFixed(1)}x Starting Stack)`,
    requiredEquity: `${row.adjustedRequiredEquityPct.toFixed(1)}% (${row.standardRequiredEquityPct.toFixed(1)}% Without A Bounty)`,
    note: MYSTERY_REFERENCE_NOTES[i],
  })),
  (() => {
    const plain = solveBountySpot({ targetBounty: 0, pot: MYSTERY_REFERENCE_EXAMPLE.pot, call: MYSTERY_REFERENCE_EXAMPLE.call });
    return {
      scenario: 'You Do Not Cover The All-In Player (No Bounty Can Be Won)',
      avgEnvelope: '$0',
      chipEquiv: '+0 Chips',
      requiredEquity: `${plain.adjustedRequiredEquityPct.toFixed(1)}% (Plain Pot Odds)`,
      note: 'A Bounty Only Counts When You Cover The Player',
    };
  })(),
];

const BOUNTY_CALCULATOR_FAQS = [
  {
    question: 'How Do You Convert A PKO Bounty Into Tournament Chips?',
    answer:
      `Divide The Cash You Win Right Now By The Dollars Each Chip Is A Claim On (Its Share Of The Regular Prize Pool Plus The Bounty Money That Is Not Paid Out On Elimination): Bounty Chips = Cash Won Now / Dollars Per Chip, Where Dollars Per Chip = (Regular Prize Pool Dollars + Bounty Dollars Not Paid On Elimination) / Chips In Play. In A Progressive Knockout With A 20,000 Starting Stack, $50 Of Each Entry In The Regular Pool And A $50 Starting Bounty, Half The Bounty ($25) Is Paid Now, So One Starting Bounty Is Worth ${fmtInt(PKO_REFERENCE_ROWS[0].chipEquivalent)} Chips. This Is Chip-Proportional Value And Does Not Include ICM.`,
  },
  {
    question: 'How Does Bounty Power Change Required Calling Equity?',
    answer:
      'Add The Bounty Chip Equivalent Directly To The Current Pot Before Dividing Your Call Size: Adjusted Required Equity = Call / (PotBeforeCall + Call + BountyChips). The Bigger The Bounty Relative To The Pot, The Bigger The Drop.',
  },
  {
    question: 'How Do Mystery Bounty Calculations Differ From PKO Tournaments?',
    answer:
      'In A Mystery Bounty Tournament, Bounties Only Activate In The Money And Have Zero Progressive Head Growth. You Calculate The Average Remaining Envelope Value And Convert It Into Chip Equity Relative To The Remaining Regular Prize Pool.',
  },
];

export default function BountyCalculatorPage({
  initialStartingStack = 20000,
  initialStartBounty = 50,
  initialTargetBounty = 100,
  initialPotChips = 15000,
  initialCallChips = 10000,
  initialRegularPerEntry = null,
  initialImmediateSharePct = 50,
}) {
  const [startingStack, setStartingStack] = useState(initialStartingStack);
  const [startBounty, setStartBounty] = useState(initialStartBounty);
  const [targetBounty, setTargetBounty] = useState(initialTargetBounty);
  const [potChips, setPotChips] = useState(initialPotChips);
  const [callChips, setCallChips] = useState(initialCallChips);
  // Blank means "same as the starting bounty" (an even split between pool and bounty).
  const [regularPerEntry, setRegularPerEntry] = useState(initialRegularPerEntry ?? '');
  const [immediateSharePct, setImmediateSharePct] = useState(initialImmediateSharePct);

  useSolvedSpotUrlSync(
    {
      startStack: startingStack,
      startBounty,
      targetBounty,
      regular: regularPerEntry,
      nowPct: immediateSharePct,
      pot: potChips,
      call: callChips,
    },
    {
      startStack: (v) => setStartingStack(Math.max(100, toNumber(v, BOUNTY_DEFAULTS.startStack))),
      startBounty: (v) => setStartBounty(Math.max(0.01, toNumber(v, BOUNTY_DEFAULTS.startBounty))),
      targetBounty: (v) => setTargetBounty(Math.max(0, toNumber(v, BOUNTY_DEFAULTS.targetBounty))),
      regular: (v) => setRegularPerEntry(toNumber(v, '') === '' ? '' : Math.max(0.01, toNumber(v, ''))),
      nowPct: (v) => setImmediateSharePct(Math.max(0, Math.min(100, toNumber(v, BOUNTY_DEFAULTS.immediateSharePct)))),
      pot: (v) => setPotChips(Math.max(0, toNumber(v, BOUNTY_DEFAULTS.pot))),
      call: (v) => setCallChips(Math.max(1, toNumber(v, BOUNTY_DEFAULTS.call))),
    }
  );

  const metrics = useMemo(() => {
    const spot = solveBountySpot({
      startStack: startingStack,
      startBounty,
      targetBounty,
      regularPerEntry: regularPerEntry === '' ? undefined : regularPerEntry,
      immediateSharePct,
      pot: potChips,
      call: callChips,
    });

    return {
      safeStartStack: spot.startStack.toLocaleString('en-US'),
      safeStartBounty: spot.startBounty,
      safeTargetBounty: spot.targetBounty,
      safeRegularPerEntry: spot.regularPerEntry,
      immediateSharePct: spot.immediateSharePct,
      bountyCashNow: Number.isInteger(spot.bountyCashNow) ? String(spot.bountyCashNow) : spot.bountyCashNow.toFixed(2),
      bountyMultiplier: spot.bountyMultiplier.toFixed(2),
      bountyChipEquivalent: spot.chipEquivalent.toLocaleString('en-US'),
      chipPctOfStartStack: spot.chipEquivalentPctOfStartStack.toFixed(1),
      standardReqEquity: spot.standardRequiredEquityPct.toFixed(1),
      bountyAdjustedReqEquity: spot.adjustedRequiredEquityPct.toFixed(1),
      equityDiscount: spot.equityDiscountPct.toFixed(1),
      effectivePotOddsRatio: spot.effectivePotOddsRatio.toFixed(2),
    };
  }, [startingStack, startBounty, targetBounty, regularPerEntry, immediateSharePct, potChips, callChips]);

  const canonicalPath = '/tools/bounty-calculator';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageTitle = 'PKO & Mystery Bounty Chip Equity Calculator';
  const pageDesc =
    'Convert Progressive Knockout (PKO) And Mystery Bounty Dollar Values Into Tournament Chip Equivalents (Cash Won Now Divided By Dollars Per Chip) And Bounty-Adjusted Calling Pot Odds.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: 'Smarter.Poker PKO & Mystery Bounty Calculator',
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'Poker Bounty Equity Calculator',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools/poker-odds-calculator'],
        ['PKO & Mystery Bounty Calculator', canonicalPath],
      ],
      faqs: BOUNTY_CALCULATOR_FAQS,
      howTo: {
        name: 'How To Convert PKO And Mystery Bounties Into Tournament Chip Equity',
        description: pageDesc,
        steps: [
          {
            name: 'Enter Tournament Starting Stack And Initial Bounty',
            text: 'Input The Starting Stack, The Starting Bounty, And The Regular Prize Pool Dollars Per Entry So The Calculator Knows What One Chip Is Worth.',
          },
          {
            name: 'Input Target Opponent Bounty And Pot Size',
            text: 'Enter The Covered Opponent Current Bounty Alongside The Chip Pot And Required Call Amount.',
          },
          {
            name: 'Compare Standard Vs. Bounty-Adjusted Required Equity',
            text: 'Review The Chip Equivalent Added To The Pot And The Reduced Break-Even Equity Needed To Call Profitably.',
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
          <span>PKO &amp; Mystery Bounty Calculator</span>
        </nav>

        <h1 style={{ fontSize: 32, fontWeight: 800, color: '#f8fafc', margin: '0 0 14px 0', lineHeight: 1.2 }}>
          PKO &amp; Mystery Bounty Chip Equity &amp; Pot Odds Calculator
        </h1>

        <p style={{ fontSize: 17, lineHeight: 1.65, color: '#cbd5e1', margin: '0 0 22px 0' }}>
          In Progressive Knockout (PKO) And Mystery Bounty Tournaments, Eliminating A Covered Opponent Awards Immediate Cash Plus Added Bounty Equity, Lowering The Break-Even Equity Required To Call An All-In. Enter Your Tournament Starting Stack, Bounty Values, And Current Pot Below To Calculate Bounty Chip Equivalents And Adjusted Calling Thresholds.
        </p>

        <CalculatorShareAndPresets
          toolTitle="PKO And Mystery Bounty Chip Equity Calculator"
          toolPath={canonicalPath}
          summaryText={`Target Bounty $${metrics.safeTargetBounty} (${metrics.bountyMultiplier}x Start): +${metrics.bountyChipEquivalent} Chip Equiv | Adjusted Req Equity = ${metrics.bountyAdjustedReqEquity}% (-${metrics.equityDiscount}% Discount)`}
          presets={[
            { id: 'p_level1_pko', label: 'Early PKO 1x Starting Bounty (10K Call Into 12K Pot)', startStack: 20000, startBounty: 50, targetBounty: 50, pot: 12000, call: 10000 },
            { id: 'p_mid_2x', label: 'Mid-Stage 2x Doubled Bounty ($100 Target Bounty)', startStack: 20000, startBounty: 50, targetBounty: 100, pot: 15000, call: 10000 },
            { id: 'p_super_4x', label: 'Late-Stage 4x Super Bounty ($200 Target Bounty)', startStack: 20000, startBounty: 50, targetBounty: 200, pot: 35000, call: 25000 },
          ]}
          onSelectPreset={(p) => {
            setStartingStack(p.startStack);
            setStartBounty(p.startBounty);
            setTargetBounty(p.targetBounty);
            setPotChips(p.pot);
            setCallChips(p.call);
            setRegularPerEntry('');
            setImmediateSharePct(50);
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
              1. Tournament &amp; Bounty Inputs
            </h2>

            <div style={{ marginBottom: 14 }}>
              <label htmlFor="start-stack-input" style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#94a3b8', marginBottom: 6 }}>
                Tournament Starting Stack (Chips)
              </label>
              <input
                id="start-stack-input"
                type="number"
                min="1000"
                step="1000"
                value={startingStack}
                onChange={(e) => setStartingStack(Number(e.target.value))}
                style={{ width: '100%', padding: '10px 12px', background: '#070b14', border: '1px solid #334155', borderRadius: 0, color: '#f8fafc', fontSize: 16, fontWeight: 700 }}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
              <div>
                <label htmlFor="start-bounty-input" style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#94a3b8', marginBottom: 6 }}>
                  Starting Bounty ($)
                </label>
                <input
                  id="start-bounty-input"
                  type="number"
                  min="1"
                  value={startBounty}
                  onChange={(e) => setStartBounty(Number(e.target.value))}
                  style={{ width: '100%', padding: '10px 12px', background: '#070b14', border: '1px solid #334155', borderRadius: 0, color: '#f8fafc', fontSize: 16, fontWeight: 700 }}
                />
              </div>
              <div>
                <label htmlFor="target-bounty-input" style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#94a3b8', marginBottom: 6 }}>
                  Target Bounty ($)
                </label>
                <input
                  id="target-bounty-input"
                  type="number"
                  min="0"
                  value={targetBounty}
                  onChange={(e) => setTargetBounty(Number(e.target.value))}
                  style={{ width: '100%', padding: '10px 12px', background: '#070b14', border: '1px solid #334155', borderRadius: 0, color: '#f8fafc', fontSize: 16, fontWeight: 700 }}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
              <div>
                <label htmlFor="regular-per-entry-input" style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#94a3b8', marginBottom: 6 }}>
                  Regular Prize Pool Per Entry ($)
                </label>
                <input
                  id="regular-per-entry-input"
                  type="number"
                  min="0.01"
                  placeholder={`Same As Starting Bounty ($${metrics.safeStartBounty})`}
                  value={regularPerEntry}
                  onChange={(e) => setRegularPerEntry(e.target.value)}
                  style={{ width: '100%', padding: '10px 12px', background: '#070b14', border: '1px solid #334155', borderRadius: 0, color: '#f8fafc', fontSize: 16, fontWeight: 700 }}
                />
              </div>
              <div>
                <label htmlFor="immediate-share-input" style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#94a3b8', marginBottom: 6 }}>
                  Bounty Paid Now (%)
                </label>
                <input
                  id="immediate-share-input"
                  type="number"
                  min="0"
                  max="100"
                  step="5"
                  value={immediateSharePct}
                  onChange={(e) => setImmediateSharePct(e.target.value)}
                  style={{ width: '100%', padding: '10px 12px', background: '#070b14', border: '1px solid #334155', borderRadius: 0, color: '#f8fafc', fontSize: 16, fontWeight: 700 }}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label htmlFor="pot-chips-input" style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#94a3b8', marginBottom: 6 }}>
                  Pot Before Call (Chips)
                </label>
                <input
                  id="pot-chips-input"
                  type="number"
                  min="0"
                  step="500"
                  value={potChips}
                  onChange={(e) => setPotChips(Number(e.target.value))}
                  style={{ width: '100%', padding: '10px 12px', background: '#070b14', border: '1px solid #334155', borderRadius: 0, color: '#f8fafc', fontSize: 16, fontWeight: 700 }}
                />
              </div>
              <div>
                <label htmlFor="call-chips-input" style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#94a3b8', marginBottom: 6 }}>
                  Chips To Call All-In
                </label>
                <input
                  id="call-chips-input"
                  type="number"
                  min="100"
                  step="500"
                  value={callChips}
                  onChange={(e) => setCallChips(Number(e.target.value))}
                  style={{ width: '100%', padding: '10px 12px', background: '#070b14', border: '1px solid #334155', borderRadius: 0, color: '#f8fafc', fontSize: 16, fontWeight: 700 }}
                />
              </div>
            </div>
          </div>

          <div style={{ background: '#0f172a', border: '1px solid #1e293b', borderRadius: 0, padding: 24 }}>
            <h2 style={{ fontSize: 18, fontWeight: 700, color: '#f8fafc', margin: '0 0 16px 0' }}>
              2. Bounty Power &amp; Adjusted Equity Output
            </h2>
            <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.9, color: '#cbd5e1', fontSize: 15 }}>
              <li><strong>Cash Won Now:</strong> ${metrics.bountyCashNow} ({metrics.immediateSharePct}% Of The ${metrics.safeTargetBounty} Bounty, {metrics.bountyMultiplier}x Starting Bounty)</li>
              <li><strong>Bounty Chip Equivalent:</strong> <span style={{ color: '#38bdf8', fontWeight: 700 }}>+{metrics.bountyChipEquivalent} Chips</span> ({metrics.chipPctOfStartStack}% Of A Starting Stack)</li>
              <li><strong>Bounty-Adjusted Required Equity:</strong> <span style={{ color: '#34d399', fontWeight: 700 }}>{metrics.bountyAdjustedReqEquity}%</span> (When Covering Opponent)</li>
              <li><strong>Standard Non-Bounty Equity Needed:</strong> <span style={{ color: '#38bdf8', fontWeight: 700 }}>{metrics.standardReqEquity}%</span> (If Covered By Opponent)</li>
              <li><strong>Bounty Equity Discount:</strong> <span style={{ color: '#34d399', fontWeight: 700 }}>-{metrics.equityDiscount}%</span> Less Equity Required To Call</li>
              <li><strong>Effective Bounty Pot Odds Ratio:</strong> {metrics.effectivePotOddsRatio} : 1</li>
            </ul>
            <p style={{ margin: '14px 0 0 0', fontSize: 12.5, lineHeight: 1.55, color: '#94a3b8' }}>
              {BOUNTY_MODEL_LINE} Uses ${metrics.safeRegularPerEntry} Of Regular Prize Pool Per {metrics.safeStartStack} Chip Starting Stack.
            </p>
          </div>
        </section>

        <div style={{ marginBottom: 32 }}>
          <SmarterCalculatorSaveBar
            toolSlug="bounty-calculator"
            toolName="PKO & Mystery Bounty Calculator"
            eyebrow="Free Bounty Cloud Sync"
            title="Save This PKO & Mystery Bounty Spot Free"
            description="Sync Bounty Chip Equivalents, Calling Equity Discounts & MTT Knockout Spots To Your Free Account."
            ctaLabel="Save Bounty Spot Free"
            summaryText={`Target Bounty $${metrics.safeTargetBounty} (${metrics.bountyMultiplier}x): +${metrics.bountyChipEquivalent} Chips, Adjusted Req Equity ${metrics.bountyAdjustedReqEquity}%`}
            redirectPath={canonicalPath}
          />
          <SmarterAccountUnlockGate
            variant="calculator-pro"
            context="tools-bounty-calculator"
            redirectPath={canonicalPath}
          />
        </div>

        {/* Reference Table 1: PKO chip equivalents, generated from the shared module */}
        <section style={{ marginBottom: 36 }}>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: '#f8fafc', margin: '0 0 12px 0' }}>
            PKO Bounty Chip Conversion Chart (20,000 Starting Stack)
          </h2>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, background: '#0f172a', borderRadius: 0 }}>
              <caption style={{ textAlign: 'left', fontWeight: 600, padding: '8px 0', color: '#94a3b8' }}>
                Computed For A $50 Starting Bounty, $50 Of Each Entry In The Regular Prize Pool, And 50% Of The Bounty Paid Now. Dollars Per Chip Do Not Change After Registration Closes, So The Same Row Applies At Every Stage.
              </caption>
              <thead>
                <tr style={{ borderBottom: '1px solid #1e293b', color: '#38bdf8', textAlign: 'left' }}>
                  <th scope="col" style={{ padding: '10px 14px' }}>Bounty On The Covered Player</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Cash Won Now</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Chip Equivalent</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Share Of A Starting Stack</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Required Equity Calling 20,000 Into 30,000 ({PKO_REFERENCE_ROWS[0].standardRequiredEquityPct.toFixed(1)}% Without A Bounty)</th>
                </tr>
              </thead>
              <tbody>
                {PKO_REFERENCE_ROWS.map((row) => (
                  <tr key={row.multiplier} style={{ borderBottom: '1px solid #1e293b' }}>
                    <td style={{ padding: '10px 14px', fontWeight: 700, color: '#f8fafc' }}>${fmtInt(row.targetBounty)} ({row.multiplier.toFixed(1)}x Starting Bounty)</td>
                    <td style={{ padding: '10px 14px', color: '#38bdf8', fontWeight: 700 }}>${row.bountyCashNow.toFixed(2)}</td>
                    <td style={{ padding: '10px 14px', color: '#34d399', fontWeight: 700 }}>{fmtInt(row.chipEquivalent)} Chips</td>
                    <td style={{ padding: '10px 14px', color: '#cbd5e1' }}>{row.chipEquivalentPctOfStartStack.toFixed(1)}%</td>
                    <td style={{ padding: '10px 14px', color: '#38bdf8', fontWeight: 700 }}>{row.adjustedRequiredEquityPct.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Reference Table 2: Mystery Bounty envelope valuation, generated from the shared module */}
        <section style={{ marginBottom: 36 }}>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: '#f8fafc', margin: '0 0 12px 0' }}>
            Mystery Bounty Envelope Valuation Examples
          </h2>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, background: '#0f172a', borderRadius: 0 }}>
              <caption style={{ textAlign: 'left', fontWeight: 600, padding: '8px 0', color: '#94a3b8' }}>
                Computed For 1,000 Entries, A 40,000 Starting Stack, $300 Of Each Entry In The Regular Prize Pool, And A 100,000 Call Into A 140,000 Pot
              </caption>
              <thead>
                <tr style={{ borderBottom: '1px solid #1e293b', color: '#38bdf8', textAlign: 'left' }}>
                  <th scope="col" style={{ padding: '10px 14px' }}>Mystery Bounty Scenario</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Average Envelope Value</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Chip Equivalent</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Required Equity To Call</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>What To Notice</th>
                </tr>
              </thead>
              <tbody>
                {MYSTERY_REFERENCE_ROWS.map((m) => (
                  <tr key={m.scenario} style={{ borderBottom: '1px solid #1e293b' }}>
                    <td style={{ padding: '10px 14px', fontWeight: 700, color: '#f8fafc' }}>{m.scenario}</td>
                    <td style={{ padding: '10px 14px', color: '#38bdf8', fontWeight: 700 }}>{m.avgEnvelope}</td>
                    <td style={{ padding: '10px 14px', color: '#34d399', fontWeight: 700 }}>{m.chipEquiv}</td>
                    <td style={{ padding: '10px 14px', color: '#38bdf8', fontWeight: 700 }}>{m.requiredEquity}</td>
                    <td style={{ padding: '10px 14px', color: '#94a3b8' }}>{m.note}</td>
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
          title="Save PKO & Mystery Bounty Spots & Drill ICM Free"
          description="Bookmark Bounty Equity Adjustments, Track MTT Results, And Practice 107 Free GTO Training Games."
          primaryLabel="Create Free Account"
          primaryHref="/auth/signup?redirect=/tools/bounty-calculator&src=bounty-calc"
          secondaryLabel="Sign In"
          secondaryHref="/auth/login?redirect=/tools/bounty-calculator"
        />

        <FaqSection faqs={BOUNTY_CALCULATOR_FAQS} />

        <CitationBacklinkBox
          title="PKO & Mystery Bounty Chip Equity Calculator"
          canonicalUrl={canonicalUrl}
          badgeType="gto"
          badgeLabel="Tournament Bounty Calculator"
          badgeValue="PKO & Mystery Bounty"
          summary="Interactive Progressive Knockout (PKO) And Mystery Bounty Chip Conversion And Calling Odds Calculator."
          slug="bounty-calculator"
        />

        <AiPromptLauncher
          title="PKO & Mystery Bounty Chip Equity Calculator"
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
    const { renderBountyCalculatorMarkdown } = await import('../../src/lib/seo/markdownIngestion.mjs');
    const mdContent = renderBountyCalculatorMarkdown({
      startStack: query?.startStack ?? query?.startingStack,
      startBounty: query?.startBounty,
      targetBounty: query?.targetBounty,
      regular: query?.regular,
      nowPct: query?.nowPct,
      pot: query?.pot ?? query?.potChips,
      call: query?.call ?? query?.callChips,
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
      initialStartingStack: Math.max(100, toNumber(query?.startStack ?? query?.startingStack, BOUNTY_DEFAULTS.startStack)),
      initialStartBounty: Math.max(0.01, toNumber(query?.startBounty, BOUNTY_DEFAULTS.startBounty)),
      initialTargetBounty: Math.max(0, toNumber(query?.targetBounty, BOUNTY_DEFAULTS.targetBounty)),
      initialPotChips: Math.max(0, toNumber(query?.pot ?? query?.potChips, BOUNTY_DEFAULTS.pot)),
      initialCallChips: Math.max(1, toNumber(query?.call ?? query?.callChips, BOUNTY_DEFAULTS.call)),
      initialRegularPerEntry: toNumber(query?.regular, null),
      initialImmediateSharePct: Math.max(0, Math.min(100, toNumber(query?.nowPct, BOUNTY_DEFAULTS.immediateSharePct))),
    },
  };
}
