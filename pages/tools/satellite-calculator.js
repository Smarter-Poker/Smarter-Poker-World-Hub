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

  const isEmbed = router.query?.embed === 'true';

  return (
    <div style={{ minHeight: isEmbed ? 'auto' : '100vh', background: '#020608', color: '#e2e8f0', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <SEOHead
        title="Tournament Satellite Seat-Bubble Calculator"
        description="Calculate Target Satellite Seat Stack, Exact ICM Seat Probability, Satellite Bubble Factor, And The Required All-In Calling Equity That Shows When To Fold KK Or AA."
        canonical="/tools/satellite-calculator"
        jsonLd={schema}
      />

      <main style={{ maxWidth: 1060, margin: '0 auto', padding: isEmbed ? '16px 14px 24px' : '40px 20px 80px' }}>
        {!isEmbed && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 18 }}>
            <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8' }}>
              <Link href="/" style={{ color: '#25c8ff', textDecoration: 'none' }}>Smarter.Poker</Link>
              {' / '}
              <Link href="/tools" style={{ color: '#25c8ff', textDecoration: 'none' }}>Poker Tools</Link>
              {' / '}
              <span>Satellite Seat-Bubble Calculator</span>
            </nav>
            <Link
              href="/search"
              style={{
                fontSize: 12,
                fontWeight: 700,
                color: '#38bdf8',
                background: '#101a20',
                border: '1px solid #334155',
                borderRadius: '2px',
                padding: '5px 10px',
                textDecoration: 'none',
              }}
            >
              Press Cmd+K To Search All 400+ Tools &amp; Guides
            </Link>
          </div>
        )}

        <h1 style={{ fontSize: isEmbed ? 22 : 32, fontWeight: 800, color: '#f8fafc', margin: '0 0 14px 0', lineHeight: 1.2 }}>
          Tournament Satellite Seat-Bubble &amp; Milestone Survival Calculator
        </h1>

        {!isEmbed && (
          <>
            <p style={{ fontSize: 16, lineHeight: 1.65, color: '#cbd5e1', margin: '0 0 22px 0' }}>
              <strong>Direct Answer:</strong> In An Equal-Payout Satellite Where 1st Through Nth Place Win Identical Seats, Chips Above The <strong>Target Seat Stack (Total Chips / Seats Awarded)</strong> Add Very Little Seat Probability, So Bubble Factors Climb Far Above Normal Tournament Levels And Even <strong>KK Or AA Can Be A Fold</strong> Facing A Covering All-In. Every Number Below Is Exact Malmuth-Harville ICM For The Stacks You Enter.
            </p>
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
          </>
        )}

        <section
          aria-label="Interactive Satellite Seat-Bubble Calculator"
          style={{
            background: '#101a20',
            border: '1px solid #1e293b',
            borderRadius: '2px',
            padding: 24,
            marginBottom: 36,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 18 }}>
            <h2 style={{ fontSize: 20, fontWeight: 700, color: '#25c8ff', margin: 0 }}>
              Interactive Satellite Seat Probability &amp; Bubble Factor Solver
            </h2>
            <button
              type="button"
              onClick={handleCopyScenarioLink}
              style={{
                padding: '8px 14px',
                background: copiedLink ? '#059669' : '#25c8ff',
                color: '#020608',
                border: 0,
                borderRadius: '2px',
                fontSize: 12,
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              {copiedLink ? 'Copied Scenario Link!' : 'Copy Shareable Scenario Link'}
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14, marginBottom: 22 }}>
            {[
              { label: 'Total Players Registered', val: totalPlayers, set: setTotalPlayers, step: 10, color: '#f8fafc' },
              { label: 'Starting Chip Stack', val: startingStack, set: setStartingStack, step: 1000, color: '#f8fafc' },
              { label: 'Identical Seats Awarded', val: seatsAwarded, set: setSeatsAwarded, step: 1, color: '#25c8ff' },
              { label: 'Seat Package Value ($)', val: seatValue, set: setSeatValue, step: 500, color: '#38bdf8' },
              { label: 'Players Remaining Now', val: playersRemaining, set: setPlayersRemaining, step: 1, color: '#f87171' },
              { label: 'Hero Current Chip Stack', val: heroStack, set: setHeroStack, step: 5000, color: '#34d399' },
              { label: 'Current Big Blind Size', val: bigBlind, set: setBigBlind, step: 500, color: '#f8fafc' },
            ].map((input) => (
              <div key={input.label}>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                  {input.label}
                  <input
                    type="number"
                    min="1"
                    step={input.step}
                    value={input.val}
                    onChange={(e) => input.set(e.target.value)}
                    style={{
                      width: '100%',
                      marginTop: 6,
                      padding: '10px 12px',
                      borderRadius: '2px',
                      border: '1px solid #334155',
                      background: '#020608',
                      color: input.color,
                      fontSize: 15,
                      fontWeight: 700,
                    }}
                  />
                </label>
              </div>
            ))}
          </div>

          <div style={{ marginBottom: 22 }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1' }}>
              Every Other Remaining Stack (Optional, Up To {SATELLITE_ICM_MAX_EXPLICIT_STACKS - 1})
              <input
                type="text"
                inputMode="text"
                value={stackListText}
                onChange={(e) => setStackListText(e.target.value)}
                placeholder="Example: 220k, 150k, 110k, 80k, 50k"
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
            <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 6, lineHeight: 1.5 }}>
              {metrics.everyStack
                ? `Exact For This Table: You Plus ${metrics.otherStacks.length} Listed ${metrics.otherStacks.length === 1 ? 'Opponent' : 'Opponents'} (${metrics.totalChips.toLocaleString('en-US')} Chips In Play). Players Remaining And Total Chips Now Come From This List.`
                : `Only Your Stack Is Entered, So Each Of The Other ${metrics.safeRem - 1} Players Is Assumed To Hold An Equal ${metrics.villainStack.toLocaleString('en-US')} Chips. List Their Stacks For An Exact Table.`}
            </div>
          </div>

          {/* KPI Output Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14, marginBottom: 18 }}>
            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #25c8ff' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Target Average Seat Stack
              </div>
              <div style={{ fontSize: 26, fontWeight: 800, color: '#25c8ff', marginTop: 4 }}>
                {metrics.targetSeatStack.toLocaleString('en-US')} Chips
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                Total Chips In Play: {metrics.totalChips.toLocaleString('en-US')}
              </div>
            </div>

            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #34d399' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Hero Seat Probability (Exact ICM)
              </div>
              <div style={{ fontSize: 26, fontWeight: 800, color: '#34d399', marginTop: 4 }}>
                {metrics.seatLockPct}% To Win A Seat
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                {metrics.targetPct}% Of Target ({metrics.heroStackBb} BB | ${metrics.lockedDollarEv.toLocaleString('en-US')} EV)
              </div>
            </div>

            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #38bdf8' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Satellite Bubble Factor
              </div>
              <div style={{ fontSize: 26, fontWeight: 800, color: '#38bdf8', marginTop: 4 }}>
                {metrics.bubbleFactor}
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                {metrics.safeRem} Left For {metrics.safeSeats} Seats
              </div>
            </div>

            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #f87171' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Required All-In Calling Equity
              </div>
              <div style={{ fontSize: 26, fontWeight: 800, color: '#f87171', marginTop: 4 }}>
                {metrics.reqCallingEquity}% Eq
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                {metrics.seatsAlreadyDecided
                  ? 'Every Remaining Player Already Has A Seat'
                  : `Calling A ${metrics.villainStack.toLocaleString('en-US')}-Chip All-In ${metrics.villainCoversHero ? 'That Covers You' : 'From A Shorter Stack'}`}
              </div>
            </div>
          </div>

          <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #1e293b' }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#38bdf8', marginBottom: 4 }}>
              Satellite Bubble Ruling For Premium Hands (QQ / KK / AA)
            </div>
            <div style={{ fontSize: 14, color: '#cbd5e1', lineHeight: 1.55 }}>
              {metrics.foldAaOrKk}
            </div>
            <div style={{ fontSize: 12, color: '#94a3b8', lineHeight: 1.5, marginTop: 8 }}>
              Model: Malmuth-Harville ICM, Enumerated Exactly. One All-In Called For The Shorter Of The Two Stacks, No Blinds Or Antes In The Pot. Blinds, Position And Skill Are Not Modelled.
            </div>
          </div>
        </section>

        {!isEmbed && (
          <div style={{ marginBottom: 32 }}>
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
          </div>
        )}

        {/* Reference Matrix: computed from the same exact module as the solver above */}
        <section style={{ marginBottom: 36 }}>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: '#f8fafc', margin: '0 0 12px 0' }}>
            Seat Probability And Calling Equity By Stack Size For This Satellite
          </h2>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, background: '#101a20', borderRadius: '2px', border: '1px solid #1e293b' }}>
              <caption style={{ textAlign: 'left', fontWeight: 600, padding: '8px 0', color: '#94a3b8' }}>
                Exact ICM With {metrics.safeRem} Players Left For {metrics.safeSeats} Seats And {metrics.totalChips.toLocaleString('en-US')} Chips In Play, Every Opponent Holding An Equal Share Of The Other Chips
              </caption>
              <thead>
                <tr style={{ borderBottom: '1px solid #1e293b', color: '#25c8ff', textAlign: 'left' }}>
                  <th scope="col" style={{ padding: '10px 14px' }}>Hero Stack Vs Target</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Hero Chips</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Seat Probability</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Bubble Factor</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Required Calling Equity</th>
                </tr>
              </thead>
              <tbody>
                {metrics.ladder.map((row) => (
                  <tr key={row.fractionPct} style={{ borderBottom: '1px solid #1e293b' }}>
                    <td style={{ padding: '10px 14px', fontWeight: 700, color: '#f8fafc' }}>{row.fractionPct}% Of Target Seat Stack</td>
                    <td style={{ padding: '10px 14px', color: '#cbd5e1' }}>{Math.round(row.heroStack).toLocaleString('en-US')}</td>
                    <td style={{ padding: '10px 14px', color: '#34d399', fontWeight: 700 }}>{row.seatProbabilityPct.toFixed(1)}%</td>
                    <td style={{ padding: '10px 14px', color: '#38bdf8', fontWeight: 700 }}>{formatBubbleFactor(row.bubbleFactor) === null ? 'No Profitable Call' : `${formatBubbleFactor(row.bubbleFactor)}x`}</td>
                    <td style={{ padding: '10px 14px', color: '#f87171', fontWeight: 700 }}>{row.requiredEquityPct.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Cross-Links */}
        <section style={{ marginBottom: 32, padding: 20, background: '#101a20', borderRadius: '2px', border: '1px solid #1e293b' }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: '#f8fafc', margin: '0 0 12px 0' }}>
            Related Smarter.Poker ICM &amp; Tournament Survival Calculators
          </h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link href="/tools/icm-calculator" style={{ padding: '8px 14px', background: '#25c8ff', color: '#020608', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 700 }}>
              Tournament ICM &amp; Final Table Solver
            </Link>
            <Link href="/tools/m-ratio-calculator" style={{ padding: '8px 14px', background: '#020608', color: '#38bdf8', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 700 }}>
              Harrington M-Ratio &amp; Effective M Calculator
            </Link>
            <Link href="/tools/push-fold-calculator" style={{ padding: '8px 14px', background: '#020608', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              Short-Stack Push/Fold Nash Chart
            </Link>
            <Link href="/tools/staking-calculator" style={{ padding: '8px 14px', background: '#020608', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              Staking &amp; Markup Split Calculator
            </Link>
            <Link href="/tools" style={{ padding: '8px 14px', background: '#020608', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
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
