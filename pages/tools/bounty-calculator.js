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
import ToolPageShell from '../../src/components/tools/ToolPageShell';
import { buildInternalBridgeHref } from '../../src/components/growth/GrowthContextualSeoBridge';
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

  const introText =
    'In Progressive Knockout (PKO) And Mystery Bounty Tournaments, Eliminating A Covered Opponent Awards Immediate Cash Plus Added Bounty Equity, Lowering The Break-Even Equity Required To Call An All-In. Enter Your Tournament Starting Stack, Bounty Values, And Current Pot Below To Calculate Bounty Chip Equivalents And Adjusted Calling Thresholds.';

  return (
    <>
      <SEOHead
        title={pageTitle}
        description={pageDesc}
        canonical={canonicalUrl}
        jsonLd={schema}
      />

      <ToolPageShell
        slug="bounty-calculator"
        crumb="PKO & Mystery Bounty Calculator"
        heading="PKO & Mystery Bounty Chip Equity & Pot Odds Calculator"
        helpAnswer={introText}
        faqs={BOUNTY_CALCULATOR_FAQS}
        intro={<p className="sd-tool-lead">{introText}</p>}
      >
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
        <section className="sd-tool-grid" aria-label="PKO And Mystery Bounty Calculator">
          <div className="sd-panel sd-tool-panel">
            <h2 className="sd-section-title">
              1. Tournament &amp; Bounty Inputs
            </h2>

            <div className="sd-tool-fields">
              <div className="sd-field">
                <label htmlFor="start-stack-input" className="sd-field-label">
                  Tournament Starting Stack (Chips)
                </label>
                <input
                  id="start-stack-input"
                  className="sd-input"
                  type="number"
                  inputMode="numeric"
                  min="1000"
                  step="1000"
                  value={startingStack}
                  onChange={(e) => setStartingStack(Number(e.target.value))}
                />
              </div>

              <div className="sd-field">
                <label htmlFor="start-bounty-input" className="sd-field-label">
                  Starting Bounty ($)
                </label>
                <input
                  id="start-bounty-input"
                  className="sd-input"
                  type="number"
                  inputMode="decimal"
                  min="1"
                  value={startBounty}
                  onChange={(e) => setStartBounty(Number(e.target.value))}
                />
              </div>

              <div className="sd-field">
                <label htmlFor="target-bounty-input" className="sd-field-label">
                  Target Bounty ($)
                </label>
                <input
                  id="target-bounty-input"
                  className="sd-input"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  value={targetBounty}
                  onChange={(e) => setTargetBounty(Number(e.target.value))}
                />
              </div>

              <div className="sd-field">
                <label htmlFor="regular-per-entry-input" className="sd-field-label">
                  Regular Prize Pool Per Entry ($)
                </label>
                <input
                  id="regular-per-entry-input"
                  className="sd-input"
                  type="number"
                  inputMode="decimal"
                  min="0.01"
                  placeholder={`Same As Starting Bounty ($${metrics.safeStartBounty})`}
                  value={regularPerEntry}
                  onChange={(e) => setRegularPerEntry(e.target.value)}
                />
              </div>

              <div className="sd-field">
                <label htmlFor="immediate-share-input" className="sd-field-label">
                  Bounty Paid Now (%)
                </label>
                <input
                  id="immediate-share-input"
                  className="sd-input"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  max="100"
                  step="5"
                  value={immediateSharePct}
                  onChange={(e) => setImmediateSharePct(e.target.value)}
                />
              </div>

              <div className="sd-field">
                <label htmlFor="pot-chips-input" className="sd-field-label">
                  Pot Before Call (Chips)
                </label>
                <input
                  id="pot-chips-input"
                  className="sd-input"
                  type="number"
                  inputMode="numeric"
                  min="0"
                  step="500"
                  value={potChips}
                  onChange={(e) => setPotChips(Number(e.target.value))}
                />
              </div>

              <div className="sd-field">
                <label htmlFor="call-chips-input" className="sd-field-label">
                  Chips To Call All-In
                </label>
                <input
                  id="call-chips-input"
                  className="sd-input"
                  type="number"
                  inputMode="numeric"
                  min="100"
                  step="500"
                  value={callChips}
                  onChange={(e) => setCallChips(Number(e.target.value))}
                />
              </div>
            </div>
          </div>

          <div className="sd-panel sd-tool-panel">
            <h2 className="sd-section-title">
              2. Bounty Power &amp; Adjusted Equity Output
            </h2>
            <div className="sd-tool-metrics sd-tool-metrics-compact">
              <div className="sd-metric">
                <span className="sd-metric-label">Cash Won Now</span>
                <span className="sd-metric-value">${metrics.bountyCashNow}</span>
                <span className="sd-metric-note">{metrics.immediateSharePct}% Of The ${metrics.safeTargetBounty} Bounty, {metrics.bountyMultiplier}x Starting Bounty</span>
              </div>
              <div className="sd-metric">
                <span className="sd-metric-label">Bounty Chip Equivalent</span>
                <span className="sd-metric-value sd-emphasis">+{metrics.bountyChipEquivalent}<span className="sd-metric-unit">Chips</span></span>
                <span className="sd-metric-note">{metrics.chipPctOfStartStack}% Of A Starting Stack</span>
              </div>
              <div className="sd-metric">
                <span className="sd-metric-label">Bounty-Adjusted Required Equity</span>
                <span className="sd-metric-value sd-emphasis">{metrics.bountyAdjustedReqEquity}<span className="sd-metric-unit">%</span></span>
                <span className="sd-metric-note">When Covering Opponent</span>
              </div>
              <div className="sd-metric">
                <span className="sd-metric-label">Standard Non-Bounty Equity Needed</span>
                <span className="sd-metric-value">{metrics.standardReqEquity}<span className="sd-metric-unit">%</span></span>
                <span className="sd-metric-note">If Covered By Opponent</span>
              </div>
              <div className="sd-metric">
                <span className="sd-metric-label">Bounty Equity Discount</span>
                <span className="sd-metric-value">-{metrics.equityDiscount}<span className="sd-metric-unit">%</span></span>
                <span className="sd-metric-note">Less Equity Required To Call</span>
              </div>
              <div className="sd-metric">
                <span className="sd-metric-label">Effective Bounty Pot Odds Ratio</span>
                <span className="sd-metric-value">{metrics.effectivePotOddsRatio}<span className="sd-metric-unit">: 1</span></span>
              </div>
            </div>
            <p className="sd-tool-note">
              {BOUNTY_MODEL_LINE} Uses ${metrics.safeRegularPerEntry} Of Regular Prize Pool Per {metrics.safeStartStack} Chip Starting Stack.
            </p>
          </div>
        </section>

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

        {/* Reference Table 1: PKO chip equivalents, generated from the shared module */}
        <section className="sd-panel sd-tool-panel">
          <h2 className="sd-section-title">
            PKO Bounty Chip Conversion Chart (20,000 Starting Stack)
          </h2>
          <div className="sd-tool-table-frame">
            <table className="sd-tool-table sd-stack">
              <caption>
                Computed For A $50 Starting Bounty, $50 Of Each Entry In The Regular Prize Pool, And 50% Of The Bounty Paid Now. Dollars Per Chip Do Not Change After Registration Closes, So The Same Row Applies At Every Stage.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Bounty On The Covered Player</th>
                  <th scope="col">Cash Won Now</th>
                  <th scope="col">Chip Equivalent</th>
                  <th scope="col">Share Of A Starting Stack</th>
                  <th scope="col">Required Equity Calling 20,000 Into 30,000 ({PKO_REFERENCE_ROWS[0].standardRequiredEquityPct.toFixed(1)}% Without A Bounty)</th>
                </tr>
              </thead>
              <tbody>
                {PKO_REFERENCE_ROWS.map((row) => (
                  <tr key={row.multiplier}>
                    <td className="sd-cell-head" data-label="Bounty On The Covered Player">${fmtInt(row.targetBounty)} ({row.multiplier.toFixed(1)}x Starting Bounty)</td>
                    <td className="sd-cell-value" data-label="Cash Won Now">${row.bountyCashNow.toFixed(2)}</td>
                    <td className="sd-cell-emphasis" data-label="Chip Equivalent">{fmtInt(row.chipEquivalent)} Chips</td>
                    <td data-label="Share Of A Starting Stack">{row.chipEquivalentPctOfStartStack.toFixed(1)}%</td>
                    <td className="sd-cell-value" data-label="Required Equity To Call">{row.adjustedRequiredEquityPct.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Reference Table 2: Mystery Bounty envelope valuation, generated from the shared module */}
        <section className="sd-panel sd-tool-panel">
          <h2 className="sd-section-title">
            Mystery Bounty Envelope Valuation Examples
          </h2>
          <div className="sd-tool-table-frame">
            <table className="sd-tool-table sd-stack">
              <caption>
                Computed For 1,000 Entries, A 40,000 Starting Stack, $300 Of Each Entry In The Regular Prize Pool, And A 100,000 Call Into A 140,000 Pot
              </caption>
              <thead>
                <tr>
                  <th scope="col">Mystery Bounty Scenario</th>
                  <th scope="col">Average Envelope Value</th>
                  <th scope="col">Chip Equivalent</th>
                  <th scope="col">Required Equity To Call</th>
                  <th scope="col">What To Notice</th>
                </tr>
              </thead>
              <tbody>
                {MYSTERY_REFERENCE_ROWS.map((m) => (
                  <tr key={m.scenario}>
                    <td className="sd-cell-head" data-label="Mystery Bounty Scenario">{m.scenario}</td>
                    <td className="sd-cell-value" data-label="Average Envelope Value">{m.avgEnvelope}</td>
                    <td className="sd-cell-emphasis" data-label="Chip Equivalent">{m.chipEquiv}</td>
                    <td className="sd-cell-value" data-label="Required Equity To Call">{m.requiredEquity}</td>
                    <td data-label="What To Notice">{m.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Cross-Link Navigation */}
        <section className="sd-panel sd-tool-related">
          <h2 className="sd-section-title">
            Related Smarter.Poker Calculators &amp; Strategy Guides
          </h2>
          <div className="sd-tool-links">
            <Link href="/tools/poker-odds-calculator" className="sd-button sd-primary">
              Multiway Equity Calculator
            </Link>
            <Link href="/tools/icm-calculator" className="sd-button">
              Tournament ICM Calculator
            </Link>
            <Link href="/tools/pot-odds-calculator" className="sd-button">
              Pot Odds &amp; MDF Calculator
            </Link>
            <Link href="/tools/bankroll-calculator" className="sd-button">
              Bankroll &amp; Risk Of Ruin Calculator
            </Link>
            <Link href="/tools/preflop-ranges" className="sd-button">
              13x13 GTO Preflop Ranges
            </Link>
            <Link href="/learn/hands" className="sd-button">
              169 Starting Hand Guides
            </Link>
          </div>
        </section>

        <SmarterConversionCta
          compact
          eyebrow="Free Smarter.Poker Account"
          title="Save PKO & Mystery Bounty Spots & Drill ICM Free"
          description="Bookmark Bounty Equity Adjustments, Track MTT Results, And Practice 107 GTO Training Games."
          primaryLabel="Create Free Account"
          primaryHref="/auth/signup?redirect=/tools/bounty-calculator&src=bounty-calc"
          secondaryLabel="Sign In"
          secondaryHref="/auth/login?redirect=/tools/bounty-calculator"
        />

        <section
          className="sd-panel sd-tool-related"
          aria-label="Home Game And Bar League Live TD Kit"
          data-vertical="home_games"
        >
          <h2 className="sd-section-title">
            Host A Knockout Or Bounty Night With A Live Smart-TV Blind Clock
          </h2>
          <p className="sd-tool-readout">
            Pair Your Knockout Bounty Structure With A Full-Screen TV Blind Timer, Printable QR Table-Tents, And Automated Pub Or Home League Standings.
          </p>
          <div className="sd-tool-links">
            <Link
              href={buildInternalBridgeHref('/start/home-game', 'bounty-calculator')}
              className="sd-button sd-primary"
            >
              Launch Home Game TV Clock &amp; QR Kit
            </Link>
            <Link
              href={buildInternalBridgeHref('/start/charity-poker', 'bounty-calculator')}
              className="sd-button"
            >
              Plan Charity Poker Fundraiser
            </Link>
            <Link
              href={buildInternalBridgeHref('/start/bar-league', 'bounty-calculator')}
              className="sd-button"
            >
              Launch Bar &amp; Pub Poker League Suite
            </Link>
          </div>
        </section>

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
      </ToolPageShell>
    </>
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
    res.setHeader('X-Robots-Tag', 'noindex, follow');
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
