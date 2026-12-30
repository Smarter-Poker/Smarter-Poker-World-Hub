/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  MYSTERY BOUNTY ENVELOPE REMOVAL & LIVE EV TRACKER
 *  (pages/tools/mystery-bounty-tracker.js)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Live Day-2 Mystery Bounty Remaining Envelope Removal Tracker with interactive
 * counts for top/mid/min tiers, dynamically recomputing average bounty value,
 * chip-equivalence, and bounty odds discount.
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
import ToolPageShell from '../../src/components/tools/ToolPageShell';
import { buildInternalBridgeHref } from '../../src/components/growth/GrowthContextualSeoBridge';
import { hubProductSchema } from '../../src/lib/seo/hubPageSchema';
import { useSolvedSpotUrlSync } from '../../src/lib/seo/solvedSpotEngine';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import {
  MYSTERY_DEFAULTS,
  MYSTERY_MODEL_LINE,
  mysteryDrumStateRows,
  solveMysteryBountySpot,
} from '../../src/lib/poker/tools/mystery-bounty-tracker.mjs';
import { toNumber } from '../../src/lib/poker/tools/bounty-calculator.mjs';
import { isEmbedQuery } from '../../src/lib/seo/embedMode.mjs';

const MYSTERY_PRESETS = [
  {
    id: 'wsop_millions_fresh',
    label: 'Day-2 Start: $100K Top Bounty Still In Drum (40 Envelopes)',
    pool: 200000,
    topBounty: 50000,
    envelopes: 40,
    players: 1000,
    startChips: 40000,
    fee: 300,
  },
  {
    id: 'top_bounty_pulled',
    label: 'Post-Pull: $50K Top Envelope Pulled ($85K Left / 28 Envelopes)',
    pool: 85000,
    topBounty: 10000,
    envelopes: 28,
    players: 1000,
    startChips: 40000,
    fee: 300,
  },
  {
    id: 'late_drum_jackpot_hunt',
    label: 'Jackpot Hunt: $50K Still Alive In Only 8 Envelopes!',
    pool: 68000,
    topBounty: 50000,
    envelopes: 8,
    players: 1000,
    startChips: 40000,
    fee: 300,
  },
  {
    id: 'regional_500_mystery',
    label: 'Regional $500 Mystery Bounty ($25K Pool / 25 Envelopes)',
    pool: 25000,
    topBounty: 7500,
    envelopes: 25,
    players: 220,
    startChips: 30000,
    fee: 150,
  },
];

const fmtInt = (n) => Math.round(n).toLocaleString('en-US');

// Generated from the shared module for the example event named in the caption.
const MYSTERY_BENCHMARK_TABLE = mysteryDrumStateRows().map((row) => ({
  drumState: row.drumState,
  avgEnvelope: `$${fmtInt(row.avgEnvelopeDollars)}`,
  chipEquivalent: `+${fmtInt(row.chipEquivalent)} Chips (${row.chipEquivalentInStartStacks.toFixed(1)}x Starting Stack)`,
  requiredEquity: `${row.adjustedRequiredEquityPct.toFixed(1)}% (${row.standardRequiredEquityPct.toFixed(1)}% Without A Bounty)`,
}));

const MYSTERY_FAQS = [
  {
    question: 'How Do You Calculate The Expected Value Of A Mystery Bounty Envelope On Day 2?',
    answer:
      'At Any Moment On Day 2, Every Unopened Envelope In The Drum Has An Identical Mathematical Expectation Equal To The Remaining Unclaimed Bounty Prize Pool Divided By The Number Of Remaining Unopened Envelopes.',
  },
  {
    question: 'How Do You Convert A Mystery Bounty Dollar Average Into Tournament Chips?',
    answer:
      'Divide The Average Envelope By The Dollars Each Chip Is Worth In The Regular Prize Pool: Chips = Average Envelope / (Regular Prize Pool Dollars / Chips In Play). With 1,000 Entries, A 40,000 Starting Stack And $300 Of Each Entry In The Regular Pool, One Chip Is Worth $0.0075, So A $5,000 Average Envelope Equals 666,667 Chips. This Is Chip-Proportional Value And Does Not Include ICM.',
  },
  {
    question: 'What Happens Strategically The Moment The Top Mystery Bounty Envelope Is Pulled?',
    answer:
      'The Remaining Pool Drops By The Full Top Prize While The Envelope Count Drops By Only One, So The Average Falls At Once. Example: $200,000 In 40 Envelopes Averages $5,000. Pull The $50,000 Top Prize And $150,000 In 39 Envelopes Averages $3,846, A 23.1% Drop, So Bounty Calls Should Tighten Immediately.',
  },
];

export default function MysteryBountyTrackerPage({
  initialPool = 200000,
  initialTopBounty = 50000,
  initialEnvelopes = 40,
  initialPlayers = 1000,
  initialStartChips = 40000,
  initialFee = 300,
  initialPot = 140000,
  initialCall = 100000,
}) {
  const router = useRouter();
  const [pool, setPool] = useState(initialPool);
  const [topBounty, setTopBounty] = useState(initialTopBounty);
  const [envelopes, setEnvelopes] = useState(initialEnvelopes);
  const [players, setPlayers] = useState(initialPlayers);
  const [startChips, setStartChips] = useState(initialStartChips);
  const [fee, setFee] = useState(initialFee);
  const [potChips, setPotChips] = useState(initialPot);
  const [callChips, setCallChips] = useState(initialCall);
  const [topPulled, setTopPulled] = useState(false);
  const [activePresetId, setActivePresetId] = useState('wsop_millions_fresh');

  useSolvedSpotUrlSync(
    { pool, topBounty, envelopes, players, startChips, fee, pot: potChips, call: callChips },
    {
      pool: (v) => setPool(Math.max(0, toNumber(v, MYSTERY_DEFAULTS.pool))),
      topBounty: (v) => setTopBounty(Math.max(0, toNumber(v, MYSTERY_DEFAULTS.topBounty))),
      envelopes: (v) => setEnvelopes(Math.max(1, Math.round(toNumber(v, MYSTERY_DEFAULTS.envelopes)))),
      players: (v) => setPlayers(Math.max(1, Math.round(toNumber(v, MYSTERY_DEFAULTS.players)))),
      startChips: (v) => setStartChips(Math.max(1, Math.round(toNumber(v, MYSTERY_DEFAULTS.startChips)))),
      fee: (v) => setFee(Math.max(0.01, toNumber(v, MYSTERY_DEFAULTS.fee))),
      pot: (v) => setPotChips(Math.max(0, toNumber(v, MYSTERY_DEFAULTS.pot))),
      call: (v) => setCallChips(Math.max(1, toNumber(v, MYSTERY_DEFAULTS.call))),
    }
  );

  const handleSelectPreset = (preset) => {
    setActivePresetId(preset.id);
    setPool(preset.pool);
    setTopBounty(preset.topBounty);
    setEnvelopes(preset.envelopes);
    setPlayers(preset.players);
    setStartChips(preset.startChips);
    setFee(preset.fee);
    // Example call scaled to the event: 2.5 starting stacks into a 3.5 starting stack pot. Both stay editable.
    setPotChips(preset.startChips * 3.5);
    setCallChips(preset.startChips * 2.5);
    setTopPulled(false);
  };

  const metrics = useMemo(() => {
    const spot = solveMysteryBountySpot({
      pool,
      topBounty,
      envelopes,
      players,
      startChips,
      fee,
      topPulled,
      pot: potChips,
      call: callChips,
    });

    return {
      activePool: Math.round(spot.activePool),
      activeEnvelopes: spot.activeEnvelopes,
      avgEnvelopeDollars: Math.round(spot.avgEnvelopeDollars),
      onePullTopProbPct: spot.topPullProbPct.toFixed(2),
      bountyChipEquivalent: spot.chipEquivalent,
      chipInStartStacks: spot.chipEquivalentInStartStacks.toFixed(1),
      pot: Math.round(spot.pot),
      call: Math.round(spot.call),
      stdReqEquity: spot.standardRequiredEquityPct.toFixed(1),
      bountyAdjReqEquity: spot.adjustedRequiredEquityPct.toFixed(1),
      equityDiscountPct: spot.equityDiscountPct.toFixed(1),
    };
  }, [pool, topBounty, envelopes, players, startChips, fee, topPulled, potChips, callChips]);

  const canonicalPath = '/tools/mystery-bounty-tracker';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageTitle = 'Mystery Bounty Envelope Tracker';
  const pageDesc =
    'Track Day-2 Mystery Bounty Remaining Envelopes And Top Jackpots In Real Time: Calculate Live Average Envelope EV, Tournament Chip Equivalence, And Calling Odds Discounts.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: pageTitle,
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'Mystery Bounty Envelope Removal & Chip EV Tracker',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools'],
        ['Mystery Bounty Envelope Tracker', canonicalPath],
      ],
      faqs: MYSTERY_FAQS,
      howTo: {
        name: 'How To Track Live Day-2 Mystery Bounty Envelopes And Chip Equivalents',
        description: pageDesc,
        steps: [
          {
            name: 'Enter Remaining Unclaimed Bounty Pool And Unopened Envelopes',
            text: 'Input Total Remaining Bounty Dollars In The Drum, Top Jackpot Prize, And Number Of Unopened Envelopes.',
          },
          {
            name: 'Toggle Top Envelope Removal As Jackpots Are Pulled',
            text: 'Check Off Pulled Top Envelopes To Instantly Recompute The Dropped Average Envelope Dollar Value.',
          },
          {
            name: 'Apply Live Chip Equivalence And Calling Equity Discount',
            text: 'Use The Computed Tournament Chip Bonus To Adjust Your Covering All-In Calling Ranges.',
          },
        ],
      },
    });
  }, [pageDesc]);

  const summaryText = `Day-2 Mystery Bounty Drum ($${metrics.activePool.toLocaleString('en-US')} Pool Across ${metrics.activeEnvelopes} Envelopes): Avg Envelope = $${metrics.avgEnvelopeDollars.toLocaleString('en-US')} (+${metrics.bountyChipEquivalent.toLocaleString('en-US')} Chips) | Calling Equity Discount = -${metrics.equityDiscountPct}%`;
  const isEmbed = isEmbedQuery(router.query?.embed);

  const directAnswer = (
    <p className="sd-tool-lead">
      <strong>Direct Answer:</strong> Unlike Fixed Knockouts, Day-2 <strong>Mystery Bounty Envelope Value Fluctuates After Every Single Elimination</strong>. Whenever Small Envelopes Are Pulled While The Top Jackpot Remains In The Drum, Average Bounty Value Surges; The Instant The Top Jackpot Is Pulled, Average Envelope Value Falls At Once.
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
        slug="mystery-bounty-tracker"
        crumb="Mystery Bounty Envelope Tracker"
        heading="Live Day-2 Mystery Bounty Envelope Removal & Chip Equity Tracker"
        helpAnswer={directAnswer}
        faqs={MYSTERY_FAQS}
        intro={isEmbed ? null : directAnswer}
        embed={isEmbed}
      >
        {!isEmbed && (
          <CalculatorShareAndPresets
            toolTitle="Mystery Bounty Envelope Tracker"
            toolPath={canonicalPath}
            summaryText={summaryText}
            presets={MYSTERY_PRESETS}
            onSelectPreset={handleSelectPreset}
            activePresetId={activePresetId}
          />
        )}

        <section
          aria-label="Interactive Mystery Bounty Envelope Drum Tracker"
          className="sd-panel sd-tool-panel"
        >
          <div className="sd-tool-panel-head">
            <h2 className="sd-section-title">
              Live Day-2 Mystery Bounty Drum &amp; Envelope Removal Console
            </h2>
            <button
              type="button"
              className="sd-button"
              aria-pressed={topPulled}
              onClick={() => setTopPulled((prev) => !prev)}
            >
              {topPulled ? 'Top Jackpot Pulled (Click To Restore)' : 'Simulate Top Jackpot Pulled From Drum'}
            </button>
          </div>

          <div className="sd-tool-fields">
            {[
              { label: 'Remaining Bounty Pool ($)', val: pool, set: setPool, step: 5000 },
              { label: 'Top Jackpot Envelope ($)', val: topBounty, set: setTopBounty, step: 2500 },
              { label: 'Remaining Unopened Envelopes', val: envelopes, set: setEnvelopes, step: 1 },
              { label: 'Total Day-1 Tournament Entries', val: players, set: setPlayers, step: 50 },
              { label: 'Day-1 Starting Chip Stack', val: startChips, set: setStartChips, step: 5000 },
              { label: 'Regular Prize Pool Per Entry ($)', val: fee, set: setFee, step: 25 },
              { label: 'Pot Before Your Call (Chips)', val: potChips, set: setPotChips, step: 5000 },
              { label: 'Chips To Call The All-In', val: callChips, set: setCallChips, step: 5000 },
            ].map((inp) => (
              <label key={inp.label} className="sd-field">
                <span className="sd-field-label">{inp.label}</span>
                <input
                  className="sd-input"
                  type="number"
                  inputMode="decimal"
                  step={inp.step}
                  value={inp.val}
                  onChange={(e) => inp.set(e.target.value)}
                />
              </label>
            ))}
          </div>

          <div className="sd-tool-metrics">
            <div className="sd-metric">
              <span className="sd-metric-label">Live Average Envelope EV</span>
              <span className="sd-metric-value sd-emphasis">
                ${metrics.avgEnvelopeDollars.toLocaleString('en-US')}
              </span>
              <span className="sd-metric-note">
                ${metrics.activePool.toLocaleString('en-US')} Across {metrics.activeEnvelopes} Envelopes
              </span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">Tournament Chip Equivalence</span>
              <span className="sd-metric-value sd-emphasis">
                +{metrics.bountyChipEquivalent.toLocaleString('en-US')}<span className="sd-metric-unit">Chips</span>
              </span>
              <span className="sd-metric-note">
                {metrics.chipInStartStacks}x Starting Stack, Added To The Pot When You Cover
              </span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">1-Pull Top Jackpot Odds</span>
              <span className="sd-metric-value">
                {metrics.onePullTopProbPct}<span className="sd-metric-unit">%</span>
              </span>
              <span className="sd-metric-note">
                {topPulled ? 'Top Jackpot Already Claimed' : `1 In ${metrics.activeEnvelopes} Next Pull`}
              </span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">All-In Calling Equity Discount</span>
              <span className="sd-metric-value">
                -{metrics.equityDiscountPct}<span className="sd-metric-unit">% Req Eq</span>
              </span>
              <span className="sd-metric-note">
                Calling {metrics.call.toLocaleString('en-US')} Into {metrics.pot.toLocaleString('en-US')}: {metrics.stdReqEquity}% To {metrics.bountyAdjReqEquity}%
              </span>
            </div>
          </div>
          <p className="sd-tool-note">
            {MYSTERY_MODEL_LINE}
          </p>
        </section>

        {!isEmbed && (
          <>
            <SmarterCalculatorSaveBar
              toolSlug="mystery-bounty-tracker"
              toolName="Mystery Bounty Envelope Tracker"
              eyebrow="Free Bounty Cloud Sync"
              title="Save This Mystery Bounty Envelope State Free"
              description="Track Remaining Top Envelopes, Live Average Bounty Value & Calling Equity Discounts Free."
              ctaLabel="Save Bounty Board Free"
              summaryText={summaryText}
              redirectPath={canonicalPath}
            />
            <SmarterAccountUnlockGate
              variant="calculator-pro"
              context="tools-mystery-bounty-tracker"
              redirectPath={canonicalPath}
            />
          </>
        )}

        <section className="sd-panel sd-tool-panel">
          <h2 className="sd-section-title">
            Day-2 Mystery Bounty Drum State Examples
          </h2>
          <div className="sd-tool-table-frame">
            <table className="sd-tool-table sd-stack">
              <caption>
                Computed For 1,000 Entries, A 40,000 Starting Stack, $300 Of Each Entry In The Regular Prize Pool, And A 100,000 Call Into A 140,000 Pot
              </caption>
              <thead>
                <tr>
                  <th scope="col">Day-2 Drum Configuration</th>
                  <th scope="col">Average Envelope EV</th>
                  <th scope="col">Chip Equivalence</th>
                  <th scope="col">Required Equity To Call</th>
                </tr>
              </thead>
              <tbody>
                {MYSTERY_BENCHMARK_TABLE.map((row) => (
                  <tr key={row.drumState}>
                    <td className="sd-cell-head" data-label="Day-2 Drum Configuration">{row.drumState}</td>
                    <td className="sd-cell-emphasis" data-label="Average Envelope EV">{row.avgEnvelope}</td>
                    <td className="sd-cell-value" data-label="Chip Equivalence">{row.chipEquivalent}</td>
                    <td data-label="Required Equity To Call">{row.requiredEquity}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="sd-panel sd-tool-related">
          <h2 className="sd-section-title">
            Related Smarter.Poker Bounty &amp; Tournament ICM Calculators
          </h2>
          <div className="sd-tool-links">
            <Link href="/tools/bounty-calculator" className="sd-button sd-primary">
              PKO Bounty Chip Calculator
            </Link>
            <Link href="/tools/icm-calculator" className="sd-button">
              Final Table ICM Calculator
            </Link>
            <Link href="/tools/bubble-factor-calculator" className="sd-button">
              Bubble Factor Matrix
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
              title="Save Mystery Bounty Pulls & Track Day-2 Equity Free"
              description="Bookmark Remaining Envelope Values, Log Tournament Cashes, And Try 107 GTO Games."
              primaryLabel="Create Free Account"
              primaryHref="/auth/signup?redirect=/tools/mystery-bounty-tracker&src=mystery-bounty"
              secondaryLabel="Sign In"
              secondaryHref="/auth/login?redirect=/tools/mystery-bounty-tracker"
            />

            <section
              className="sd-panel sd-tool-related"
              aria-label="Home Game And Bar League Live TD Kit"
              data-vertical="bar_leagues"
            >
              <h2 className="sd-section-title">
                Run A Mystery Bounty Night With A Live Smart-TV Blind Clock &amp; QR Table-Tent
              </h2>
              <p className="sd-tool-readout">
                Display Live Blind Levels And Remaining Players On Any Living-Room Or Bar TV And Seat Guests Instantly With Printable QR Table-Tents.
              </p>
              <div className="sd-tool-links">
                <Link
                  href={buildInternalBridgeHref('/start/home-game', 'mystery-bounty-tracker')}
                  className="sd-button sd-primary"
                >
                  Launch Home Game TV Clock &amp; QR Kit
                </Link>
                <Link
                  href={buildInternalBridgeHref('/start/charity-poker', 'mystery-bounty-tracker')}
                  className="sd-button"
                >
                  Plan Charity Poker Fundraiser
                </Link>
                <Link
                  href={buildInternalBridgeHref('/start/bar-league', 'mystery-bounty-tracker')}
                  className="sd-button"
                >
                  Launch Bar &amp; Pub Poker League Suite
                </Link>
              </div>
            </section>

            <FaqSection faqs={MYSTERY_FAQS} />

            <HubPageSummary page="poker-tools" path={canonicalPath} />

            <CitationBacklinkBox
              title="Mystery Bounty Envelope Tracker"
              canonicalUrl={canonicalUrl}
              badgeType="gto"
              badgeLabel="Mystery Bounty Engine"
              badgeValue="Day-2 Drum & Chip EV Tracker"
              summary="Live Day-2 Mystery Bounty Envelope Removal Tracker Computing Average Envelope Dollar EV And Tournament Chip Equivalence."
              slug="mystery-bounty-tracker"
            />

            <AiPromptLauncher
              title="Mystery Bounty Envelope Tracker"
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
    const { renderHubToolMarkdown } = await import('../api/hub-tool-markdown');
    const md = renderHubToolMarkdown('/tools/mystery-bounty-tracker', query);
    if (md) {
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('Vary', 'Accept');
      res.setHeader('X-Robots-Tag', 'noindex, follow');
      res.write(md);
      res.end();
      return { props: {} };
    }
  }
  setPublicSeoHtmlCache(res);
  return {
    props: {
      initialPool: Math.max(0, toNumber(query?.pool, MYSTERY_DEFAULTS.pool)),
      initialTopBounty: Math.max(0, toNumber(query?.topBounty ?? query?.top, MYSTERY_DEFAULTS.topBounty)),
      initialEnvelopes: Math.max(1, Math.round(toNumber(query?.envelopes ?? query?.env, MYSTERY_DEFAULTS.envelopes))),
      initialPlayers: Math.max(1, Math.round(toNumber(query?.players, MYSTERY_DEFAULTS.players))),
      initialStartChips: Math.max(1, Math.round(toNumber(query?.startChips, MYSTERY_DEFAULTS.startChips))),
      initialFee: Math.max(0.01, toNumber(query?.fee, MYSTERY_DEFAULTS.fee)),
      initialPot: Math.max(0, toNumber(query?.pot, MYSTERY_DEFAULTS.pot)),
      initialCall: Math.max(1, toNumber(query?.call, MYSTERY_DEFAULTS.call)),
    },
  };
}
