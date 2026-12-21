/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  TOURNAMENT SATELLITE SEAT-BUBBLE & MILESTONE SURVIVAL CALCULATOR (/tools/satellite-calculator)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Computes Total Chips In Play & Target Average Seat Stack (Total_Chips / Seats_Awarded),
 * Hero Seat Probability, Satellite Bubble Factor and Required All-In Calling Equity.
 *
 * Every probability on this page comes from src/lib/poker/satelliteIcm.mjs, which
 * enumerates the Malmuth-Harville model exactly. Do not type a seat percentage,
 * bubble factor or required equity into this file: the reference table is computed
 * from the same module (pinned by __tests__/satellite-seat-math-is-exact-icm.law.test.mjs).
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
import { renderSatelliteCalculatorMarkdown } from '../../src/lib/seo/markdownIngestion.mjs';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import {
  SATELLITE_ICM_MAX_EXPLICIT_STACKS,
  formatBubbleFactor,
  parseStackList,
  premiumRuling,
  satelliteReferenceLadder,
  solveSatelliteSpot,
} from '../../src/lib/poker/satelliteIcm.mjs';
import { isEmbedQuery } from '../../src/lib/seo/embedMode.mjs';

const SATELLITE_FAQS = [
  {
    question: 'Why Should You Sometimes Fold Pocket Aces (AA) On A Satellite Bubble?',
    answer:
      'In An Equal-Prize Satellite Awarding 10 Identical Seats, Finishing 1st And Finishing 10th Pay The Exact Same Prize. When Folding Already Leaves You A Very High Seat Probability, Calling An All-In With Pocket Aces (About 85% Against A Random Hand) Risks Elimination For Very Little Additional Seat Probability. The Calculator Shows The Exact Equity A Call Needs For Your Stacks.',
  },
  {
    question: 'How Do You Calculate The Target Seat Stack In A Poker Satellite?',
    answer:
      'Multiply Total Registered Entries By The Starting Chip Stack To Find Total Chips In Play, Then Divide By The Number Of Seats Awarded (Target Seat Stack = Total Chips In Play / Seats Awarded). The Closer Your Stack Is To That Target Near The Bubble, The Less Each Extra Chip Adds To Your Seat Probability.',
  },
  {
    question: 'What Is A Milestone (Target-Stack) Satellite Tournament?',
    answer:
      'In A Milestone Satellite, Any Player Whose Chip Count Reaches A Pre-Set Target Stack (For Example 100,000 Chips From A 10,000 Starting Stack In A 1-In-10 Qualifier) Immediately Wins Their Seat And Removes Their Chips From Play.',
  },
  {
    question: 'How Does This Calculator Work Out Seat Probability?',
    answer:
      'It Uses The Malmuth-Harville Independent Chip Model: First Place Is Drawn In Proportion To Chips, Then Second Place Among The Remaining Players, Down To The Last Seat. The Result Is Enumerated Exactly, Not Estimated. Enter Every Remaining Stack For An Exact Table; If You Enter Only Your Own Stack, Every Opponent Is Assumed To Hold An Equal Share Of The Other Chips. The Model Ignores Blinds, Antes, Position And Skill.',
  },
];

export default function SatelliteCalculatorPage({
  initialTotalPlayers = 100,
  initialStartingStack = 10000,
  initialSeatsAwarded = 10,
  initialSeatValue = 1500,
  initialPlayersRemaining = 12,
  initialHeroStack = 105000,
  initialBigBlind = 4000,
}) {
  const router = useRouter();
  const [totalPlayers, setTotalPlayers] = useState(initialTotalPlayers);
  const [startingStack, setStartingStack] = useState(initialStartingStack);
  const [seatsAwarded, setSeatsAwarded] = useState(initialSeatsAwarded);
  const [seatValue, setSeatValue] = useState(initialSeatValue);
  const [playersRemaining, setPlayersRemaining] = useState(initialPlayersRemaining);
  const [heroStack, setHeroStack] = useState(initialHeroStack);
  const [bigBlind, setBigBlind] = useState(initialBigBlind);
  const [stackListText, setStackListText] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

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
    if (q.total !== undefined) setTotalPlayers(Math.max(5, Number(q.total) || 100));
    if (q.start !== undefined) setStartingStack(Math.max(100, Number(q.start) || 10000));
    if (q.seats !== undefined) setSeatsAwarded(Math.max(1, Number(q.seats) || 10));
    if (q.val !== undefined) setSeatValue(Math.max(100, Number(q.val) || 1500));
    if (q.rem !== undefined) setPlayersRemaining(Math.max(2, Number(q.rem) || 12));
    if (q.hero !== undefined) setHeroStack(Math.max(100, Number(q.hero) || 105000));
    if (q.bb !== undefined) setBigBlind(Math.max(10, Number(q.bb) || 4000));
    if (typeof q.stacks === 'string' && q.stacks) setStackListText(parseStackList(q.stacks.replace(/-/g, ' ')).join(', '));
  }, [router.isReady, router.query]);

  // Every input the page restores from the address bar is written back to it,
  // so a reload or a copied address reproduces the spot on screen. (Until
  // 2026-12-17 start, val and the stack list were read but never written, so
  // a reload silently fell back to defaults.)
  useSolvedSpotUrlSync({
    total: totalPlayers,
    start: startingStack,
    seats: seatsAwarded,
    val: seatValue,
    rem: playersRemaining,
    hero: heroStack,
    bb: bigBlind,
    stacks: parseStackList(stackListText).slice(0, SATELLITE_ICM_MAX_EXPLICIT_STACKS - 1).join('-'),
  });

  const metrics = useMemo(() => {
    const safeTotal = Math.max(2, Number(totalPlayers) || 100);
    const safeStart = Math.max(100, Number(startingStack) || 10000);
    const safeSeats = Math.max(1, Math.min(safeTotal - 1, Number(seatsAwarded) || 10));
    const safeVal = Math.max(100, Number(seatValue) || 1500);
    const safeRem = Math.max(safeSeats + 1, Number(playersRemaining) || safeSeats + 2);
    const safeHero = Math.max(100, Number(heroStack) || 105000);
    const safeBb = Math.max(10, Number(bigBlind) || 4000);

    // Every other stack, when the player has listed them. The hero's own
    // stack always comes from the Hero field, so the two cannot disagree.
    const otherStacks = parseStackList(stackListText).slice(0, SATELLITE_ICM_MAX_EXPLICIT_STACKS - 1);
    const everyStack = otherStacks.length >= 1;

    const spot = everyStack
      ? solveSatelliteSpot({ seats: safeSeats, stacks: [safeHero, ...otherStacks], heroIndex: 0, seatValue: safeVal })
      : solveSatelliteSpot({
          seats: safeSeats,
          playersRemaining: safeRem,
          totalChips: safeTotal * safeStart,
          heroStack: safeHero,
          seatValue: safeVal,
        });

    const totalChips = Math.round(spot.totalChips);
    const targetSeatStack = Math.round(spot.targetSeatStack);
    const bubbleFactorText = formatBubbleFactor(spot.bubbleFactor);
    const ladder = satelliteReferenceLadder({
      seats: safeSeats,
      playersRemaining: spot.playersRemaining,
      totalChips: spot.totalChips,
      seatValue: safeVal,
    });

    return {
      safeTotal,
      safeStart,
      safeSeats,
      safeVal,
      safeRem: spot.playersRemaining,
      safeHero,
      safeBb,
      everyStack,
      otherStacks,
      seatsAlreadyDecided: spot.playersRemaining <= safeSeats,
      totalChips,
      targetSeatStack,
      heroStackBb: (safeHero / safeBb).toFixed(1),
      targetPct: Math.round((safeHero / spot.targetSeatStack) * 100),
      seatLockPct: spot.seatProbabilityPct.toFixed(1),
      lockedDollarEv: spot.seatEquityDollars,
      bubbleFactor: bubbleFactorText === null ? 'No Profitable Call' : `${bubbleFactorText}x`,
      reqCallingEquity: spot.requiredEquityPct.toFixed(1),
      villainStack: Math.round(spot.villainStack),
      villainCoversHero: spot.villainCoversHero,
      foldAaOrKk: premiumRuling(spot),
      ladder,
    };
  }, [totalPlayers, startingStack, seatsAwarded, seatValue, playersRemaining, heroStack, bigBlind, stackListText]);

  const handleCopyScenarioLink = () => {
    if (typeof window === 'undefined' || !navigator?.clipboard) return;
    const shareUrl = `${window.location.origin}/tools/satellite-calculator?total=${metrics.safeTotal}&start=${metrics.safeStart}&seats=${metrics.safeSeats}&val=${metrics.safeVal}&rem=${metrics.safeRem}&hero=${metrics.safeHero}&bb=${metrics.safeBb}${metrics.everyStack ? `&stacks=${metrics.otherStacks.join('-')}` : ''}`;
    navigator.clipboard.writeText(shareUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const canonicalPath = '/tools/satellite-calculator';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageTitle = 'Tournament Satellite Seat-Bubble & Milestone Survival Calculator';
  const pageDesc =
    'Calculate Target Satellite Seat Stack, Exact ICM Seat Probability, Satellite Bubble Factor, And The Required All-In Calling Equity That Shows When To Fold KK Or AA.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: pageTitle,
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'Poker Satellite Seat-Bubble & ICM Survival Calculator',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools'],
        ['Satellite Seat-Bubble Calculator', canonicalPath],
      ],
      faqs: SATELLITE_FAQS,
      howTo: {
        name: 'How To Calculate Satellite Seat Lock And Bubble Calling Equity',
        description: pageDesc,
        steps: [
          {
            name: 'Input Total Entries, Starting Stack, And Identical Seats Awarded',
            text: 'Enter The Total Players Registered, Starting Stack, And Number Of Identical Satellite Seats Awarded.',
          },
          {
            name: 'Enter Remaining Players, Hero Stack, And Current Big Blind',
            text: 'Specify How Many Players Remain Near The Bubble Along With Your Current Chip Count And Big Blind. For An Exact Table, Also Enter Every Other Remaining Stack.',
          },
          {
            name: 'Check Seat Probability, Bubble Factor, And AA/KK Fold Threshold',
            text: 'Review Your Exact Required All-In Calling Equity Against A Covering Stack Before Risking Tournament Survival.',
          },
        ],
      },
    });
  }, [pageDesc]);

  const isEmbed = isEmbedQuery(router.query?.embed);

  const directAnswer = (
    <p className="sd-tool-lead">
      <strong>Direct Answer:</strong> In An Equal-Payout Satellite Where 1st Through Nth Place Win Identical Seats, Chips Above The <strong>Target Seat Stack (Total Chips / Seats Awarded)</strong> Add Very Little Seat Probability, So Bubble Factors Climb Far Above Normal Tournament Levels And Even <strong>KK Or AA Can Be A Fold</strong> Facing A Covering All-In. Every Number Below Is Exact Malmuth-Harville ICM For The Stacks You Enter.
    </p>
  );

  return (
    <>
      <SEOHead
        title="Tournament Satellite Seat-Bubble Calculator"
        description="Calculate Target Satellite Seat Stack, Exact ICM Seat Probability, Satellite Bubble Factor, And The Required All-In Calling Equity That Shows When To Fold KK Or AA."
        canonical="/tools/satellite-calculator"
        jsonLd={schema}
      />

      <ToolPageShell
        slug="satellite-calculator"
        crumb="Satellite Seat-Bubble Calculator"
        heading="Tournament Satellite Seat-Bubble & Milestone Survival Calculator"
        helpAnswer={directAnswer}
        faqs={SATELLITE_FAQS}
        embed={isEmbed}
        intro={isEmbed ? null : (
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
        {!isEmbed && (
          <CalculatorShareAndPresets
            toolTitle="Tournament Satellite Seat-Bubble Calculator"
            toolPath={canonicalPath}
            summaryText={`Satellite Bubble (${metrics.safeSeats} Seats, ${metrics.safeRem} Left): Target Stack = ${metrics.targetSeatStack.toLocaleString('en-US')} | Hero Seat Probability = ${metrics.seatLockPct}% | Bubble Factor = ${metrics.bubbleFactor} (Req Equity ${metrics.reqCallingEquity}%)`}
            presets={[
              { id: 'wsop_main_sat', label: 'WSOP $10K Main Satellite Bubble (10 Seats / 11 Left)', total: 100, start: 15000, seats: 10, val: 10000, rem: 11, hero: 145000, bb: 6000 },
              { id: 'wpt_milestone', label: 'WPT $3,500 Milestone Satellite (5 Seats / 7 Left)', total: 50, start: 20000, seats: 5, val: 3500, rem: 7, hero: 135000, bb: 8000 },
              { id: 'short_stack_sat', label: 'Short-Stack Bubble Survival (8 Seats / 9 Left)', total: 80, start: 10000, seats: 8, val: 1100, rem: 9, hero: 45000, bb: 5000 },
            ]}
            onSelectPreset={(p) => {
              setTotalPlayers(p.total);
              setStartingStack(p.start);
              setSeatsAwarded(p.seats);
              setSeatValue(p.val);
              setPlayersRemaining(p.rem);
              setHeroStack(p.hero);
              setBigBlind(p.bb);
            }}
          />
        )}

        <section className="sd-panel sd-tool-panel" aria-label="Interactive Satellite Seat-Bubble Calculator">
          <div className="sd-tool-panel-head">
            <h2 className="sd-section-title">
              Interactive Satellite Seat Probability &amp; Bubble Factor Solver
            </h2>
            <button
              type="button"
              className="sd-button sd-primary"
              onClick={handleCopyScenarioLink}
            >
              {copiedLink ? 'Copied Scenario Link!' : 'Copy Shareable Scenario Link'}
            </button>
          </div>

          <div className="sd-tool-fields">
            {[
              { label: 'Total Players Registered', val: totalPlayers, set: setTotalPlayers, step: 10 },
              { label: 'Starting Chip Stack', val: startingStack, set: setStartingStack, step: 1000 },
              { label: 'Identical Seats Awarded', val: seatsAwarded, set: setSeatsAwarded, step: 1 },
              { label: 'Seat Package Value ($)', val: seatValue, set: setSeatValue, step: 500 },
              { label: 'Players Remaining Now', val: playersRemaining, set: setPlayersRemaining, step: 1 },
              { label: 'Hero Current Chip Stack', val: heroStack, set: setHeroStack, step: 5000 },
              { label: 'Current Big Blind Size', val: bigBlind, set: setBigBlind, step: 500 },
            ].map((input) => (
              <label key={input.label} className="sd-field">
                <span className="sd-field-label">{input.label}</span>
                <input
                  className="sd-input"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  step={input.step}
                  value={input.val}
                  onChange={(e) => input.set(e.target.value)}
                />
              </label>
            ))}
          </div>

          <label className="sd-field">
            <span className="sd-field-label">Every Other Remaining Stack (Optional, Up To {SATELLITE_ICM_MAX_EXPLICIT_STACKS - 1})</span>
            <input
              className="sd-input"
              type="text"
              inputMode="text"
              value={stackListText}
              onChange={(e) => setStackListText(e.target.value)}
              placeholder="Example: 220k, 150k, 110k, 80k, 50k"
            />
          </label>
          <p className="sd-tool-notice">
            {metrics.everyStack
              ? `Exact For This Table: You Plus ${metrics.otherStacks.length} Listed ${metrics.otherStacks.length === 1 ? 'Opponent' : 'Opponents'} (${metrics.totalChips.toLocaleString('en-US')} Chips In Play). Players Remaining And Total Chips Now Come From This List.`
              : `Only Your Stack Is Entered, So Each Of The Other ${metrics.safeRem - 1} Players Is Assumed To Hold An Equal ${metrics.villainStack.toLocaleString('en-US')} Chips. List Their Stacks For An Exact Table.`}
          </p>

          {/* KPI Output Grid */}
          <div className="sd-tool-metrics">
            <div className="sd-metric">
              <span className="sd-metric-label">Target Average Seat Stack</span>
              <span className="sd-metric-value sd-emphasis">{metrics.targetSeatStack.toLocaleString('en-US')}<span className="sd-metric-unit">Chips</span></span>
              <span className="sd-metric-note">Total Chips In Play: {metrics.totalChips.toLocaleString('en-US')}</span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">Hero Seat Probability (Exact ICM)</span>
              <span className="sd-metric-value sd-emphasis">{metrics.seatLockPct}<span className="sd-metric-unit">% To Win A Seat</span></span>
              <span className="sd-metric-note">
                {metrics.targetPct}% Of Target ({metrics.heroStackBb} BB | ${metrics.lockedDollarEv.toLocaleString('en-US')} EV)
              </span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">Satellite Bubble Factor</span>
              <span className="sd-metric-value">{metrics.bubbleFactor}</span>
              <span className="sd-metric-note">{metrics.safeRem} Left For {metrics.safeSeats} Seats</span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">Required All-In Calling Equity</span>
              <span className="sd-metric-value">{metrics.reqCallingEquity}<span className="sd-metric-unit">% Eq</span></span>
              <span className="sd-metric-note">
                {metrics.seatsAlreadyDecided
                  ? 'Every Remaining Player Already Has A Seat'
                  : `Calling A ${metrics.villainStack.toLocaleString('en-US')}-Chip All-In ${metrics.villainCoversHero ? 'That Covers You' : 'From A Shorter Stack'}`}
              </span>
            </div>
          </div>

          <div className={r3.card}>
            <h3 className={r3.cardTitle}>
              Satellite Bubble Ruling For Premium Hands (QQ / KK / AA)
            </h3>
            <p className="sd-tool-readout">
              {metrics.foldAaOrKk}
            </p>
            <p className="sd-tool-note">
              Model: Malmuth-Harville ICM, Enumerated Exactly. One All-In Called For The Shorter Of The Two Stacks, No Blinds Or Antes In The Pot. Blinds, Position And Skill Are Not Modelled.
            </p>
          </div>
        </section>

        {!isEmbed && (
          <>
            <SmarterCalculatorSaveBar
              toolSlug="satellite-calculator"
              toolName="Satellite Bubble & Seat Probability Calculator"
              eyebrow="Free Satellite Cloud Sync"
              title="Save This Satellite Bubble Spot Free"
              description="Sync Target Seat Stacks, Seat Probabilities & Satellite Bubble Factors Across Devices."
              ctaLabel="Save Satellite Spot Free"
              summaryText={`Satellite Bubble (${metrics.safeSeats} Seats, ${metrics.safeRem} Left): Target Stack = ${metrics.targetSeatStack.toLocaleString('en-US')} | Hero Seat Probability = ${metrics.seatLockPct}% | Bubble Factor = ${metrics.bubbleFactor} (Req Equity ${metrics.reqCallingEquity}%)`}
              redirectPath={canonicalPath}
            />
            <SmarterAccountUnlockGate
              variant="calculator-pro"
              context="tools-satellite-calculator"
              redirectPath={canonicalPath}
            />
          </>
        )}

        {/* Reference Matrix: computed from the same exact module as the solver above */}
        <section className="sd-panel sd-tool-panel">
          <h2 className="sd-section-title">
            Seat Probability And Calling Equity By Stack Size For This Satellite
          </h2>
          <div className="sd-tool-table-frame">
            <table className="sd-tool-table sd-stack">
              <caption>
                Exact ICM With {metrics.safeRem} Players Left For {metrics.safeSeats} Seats And {metrics.totalChips.toLocaleString('en-US')} Chips In Play, Every Opponent Holding An Equal Share Of The Other Chips
              </caption>
              <thead>
                <tr>
                  <th scope="col">Hero Stack Vs Target</th>
                  <th scope="col">Hero Chips</th>
                  <th scope="col">Seat Probability</th>
                  <th scope="col">Bubble Factor</th>
                  <th scope="col">Required Calling Equity</th>
                </tr>
              </thead>
              <tbody>
                {metrics.ladder.map((row) => (
                  <tr key={row.fractionPct}>
                    <td className="sd-cell-head" data-label="Hero Stack Vs Target">{row.fractionPct}% Of Target Seat Stack</td>
                    <td data-label="Hero Chips">{Math.round(row.heroStack).toLocaleString('en-US')}</td>
                    <td className="sd-cell-emphasis" data-label="Seat Probability">{row.seatProbabilityPct.toFixed(1)}%</td>
                    <td className="sd-cell-value" data-label="Bubble Factor">{formatBubbleFactor(row.bubbleFactor) === null ? 'No Profitable Call' : `${formatBubbleFactor(row.bubbleFactor)}x`}</td>
                    <td className="sd-cell-value" data-label="Required Calling Equity">{row.requiredEquityPct.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Cross-Links */}
        <section className="sd-panel sd-tool-related">
          <h2 className="sd-section-title">
            Related Smarter.Poker ICM &amp; Tournament Survival Calculators
          </h2>
          <div className="sd-tool-links">
            <Link href="/tools/icm-calculator" className="sd-button sd-primary">
              Tournament ICM &amp; Final Table Solver
            </Link>
            <Link href="/tools/m-ratio-calculator" className="sd-button">
              Harrington M-Ratio &amp; Effective M Calculator
            </Link>
            <Link href="/tools/push-fold-calculator" className="sd-button">
              Short-Stack Push/Fold Nash Chart
            </Link>
            <Link href="/tools/staking-calculator" className="sd-button">
              Staking &amp; Markup Split Calculator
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
              title="Save Satellite Bubble Spots & Drill Milestone ICM Free"
              description="Bookmark Seat-Bubble Survival Thresholds And Practice Satellite Fold Decisions In 107 Free GTO Games."
              primaryLabel="Create Free Account"
              primaryHref="/auth/signup?redirect=/tools/satellite-calculator&src=satellite-calc"
              secondaryLabel="Sign In"
              secondaryHref="/auth/login?redirect=/tools/satellite-calculator"
            />

            <FaqSection faqs={SATELLITE_FAQS} />

            <CitationBacklinkBox
              title="Tournament Satellite Seat-Bubble Calculator"
              canonicalUrl={canonicalUrl}
              badgeType="gto"
              badgeLabel="Satellite ICM Bubble Solver"
              badgeValue="Exact Seat Probability & AA/KK Fold Math"
              summary="Interactive Tournament Satellite Seat-Bubble Calculator Computing Target Seat Stack, Exact ICM Seat Probability, And Required All-In Calling Equity."
              slug="satellite-calculator"
            />

            <AiPromptLauncher
              title="Tournament Satellite Seat-Bubble Calculator"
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
    const md = renderSatelliteCalculatorMarkdown({
      totalPlayers: query?.total,
      startingStack: query?.start,
      seatsAwarded: query?.seats,
      playersRemaining: query?.rem,
      heroStack: query?.hero,
      bb: query?.bb,
      stacks: query?.stacks,
    });
    if (md) {
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('Vary', 'Accept');
      res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
      res.write(md);
      res.end();
      return { props: {} };
    }
  }
  setPublicSeoHtmlCache(res);
  return { props: {} };
}
