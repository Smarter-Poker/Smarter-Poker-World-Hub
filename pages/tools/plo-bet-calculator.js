/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  POT-LIMIT OMAHA (PLO) MAX BET & DOUBLE-BOARD BOMB POT CALCULATOR
 *  (/tools/plo-bet-calculator)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Interactive Pot-Limit maximum bet/raise solver, preflop pot progression table,
 * and double-board bomb pot split equity & quartering risk calculator at
 * /tools/plo-bet-calculator.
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
  PLO_METHOD_LINE,
  PLO_PROGRESSION_NOTE,
  bombPotCall,
  parseAmount,
  parsePloQuery,
  ploPresets,
  ploProgressionRows,
  potLimitRaise,
} from '../../src/lib/poker/tools/plo-bet-calculator.mjs';

// Preset results and every progression row are computed by the shared module.
const PLO_PRESETS = ploPresets();

const PLO_PREFLOP_PROGRESSION_TABLE = ploProgressionRows();

const PLO_BET_CALCULATOR_FAQS = [
  {
    question: 'How Do You Quickly Calculate A Maximum Pot-Sized Raise In PLO?',
    answer:
      'Use The Casino Dealer 3x Shortcut Formula: Multiply The Last Bet Facing You By 3, Then Add All Trailing Calls In Between And The Previous Pot, Meaning Every Other Chip Already In The Middle (Max Total Bet = 3 * Last Bet + Trail Calls + Previous Pot). Preflop With Nobody In Yet, The Big Blind Is The Last Bet And The Small Blind Is The Previous Pot.',
  },
  {
    question: 'What Is A Pot-Sized Open Raise From UTG In Pot-Limit Omaha?',
    answer:
      'In A Standard 2-Blind PLO Game (0.5 BB Small Blind And 1.0 BB Big Blind), A Pot-Sized Open From Under The Gun Equals 3.5 Big Blinds (3 * 1.0 BB Big Blind + 0.5 BB Small Blind). Each Limper Adds Exactly 1.0 BB To The Maximum Pot Raise.',
  },
  {
    question: 'How Does Quartering Work In A Double-Board PLO Bomb Pot?',
    answer:
      'In A Double-Board Bomb Pot Where Half The Pot Is Awarded To Each Board, Holding The Nuts On Board 1 Only Guarantees 50% Equity Unless You Also Contest Board 2. If You Tie Board 1 And Lose Board 2, You Receive Only 25% Of The Pot (Quartered), Which Loses Money When Calling A Full-Pot River Bet.',
  },
];

export default function PloBetCalculatorPage({
  initialPreviousPot = 20,
  initialLastBet = 15,
  initialTrailCalls = 0,
  initialHeroAlreadyIn = 0,
  initialBombPotPool = 160,
  initialRiverBetToCall = 120,
  initialBoard1Equity = 100,
  initialBoard2Equity = 25,
}) {
  const [previousPot, setPreviousPot] = useState(initialPreviousPot);
  const [lastBet, setLastBet] = useState(initialLastBet);
  const [trailCalls, setTrailCalls] = useState(initialTrailCalls);
  const [heroAlreadyIn, setHeroAlreadyIn] = useState(initialHeroAlreadyIn);

  const [bombPotPool, setBombPotPool] = useState(initialBombPotPool);
  const [riverBetToCall, setRiverBetToCall] = useState(initialRiverBetToCall);
  const [board1Equity, setBoard1Equity] = useState(initialBoard1Equity);
  const [board2Equity, setBoard2Equity] = useState(initialBoard2Equity);
  const [activePresetId, setActivePresetId] = useState('postflop-raise');

  useSolvedSpotUrlSync(
    {
      pot: previousPot,
      bet: lastBet,
      calls: trailCalls,
      hero: heroAlreadyIn,
      bomb: bombPotPool,
      riverCall: riverBetToCall,
      b1: board1Equity,
      b2: board2Equity,
    },
    {
      pot: (v) => setPreviousPot(Math.max(0, parseAmount(v, 20))),
      bet: (v) => setLastBet(Math.max(0, parseAmount(v, 15))),
      calls: (v) => setTrailCalls(Math.max(0, parseAmount(v, 0))),
      hero: (v) => setHeroAlreadyIn(Math.max(0, parseAmount(v, 0))),
      bomb: (v) => setBombPotPool(Math.max(0, parseAmount(v, 160))),
      riverCall: (v) => setRiverBetToCall(Math.max(0, parseAmount(v, 120))),
      b1: (v) => setBoard1Equity(Math.max(0, Math.min(100, parseAmount(v, 100)))),
      b2: (v) => setBoard2Equity(Math.max(0, Math.min(100, parseAmount(v, 25)))),
    }
  );

  const applyPreset = (preset) => {
    setActivePresetId(preset.id);
    setPreviousPot(preset.previousPot);
    setLastBet(preset.lastBet);
    setTrailCalls(preset.trailCalls);
    setHeroAlreadyIn(preset.heroAlreadyIn);
  };

  const betMetrics = useMemo(() => {
    const r = potLimitRaise({ previousPot, lastBet, trailCalls, heroAlreadyIn });
    return {
      safePrevPot: r.previousPot.toFixed(1),
      safeLastBet: r.lastBet.toFixed(1),
      safeTrail: r.trailCalls.toFixed(1),
      safeHeroIn: r.heroAlreadyIn.toFixed(1),
      callAmountNeeded: r.callAmount.toFixed(1),
      currentTablePot: r.potBeforeCall.toFixed(1),
      potAfterHeroCall: r.potAfterCall.toFixed(1),
      maxRaiseOnTop: r.maxRaiseOnTop.toFixed(1),
      maxTotalBetToLine: r.maxRaiseTo.toFixed(1),
      additionalChipsRequired: r.additionalChips.toFixed(1),
      resultingPotIfVillainCalls: r.potIfLastBettorCalls.toFixed(1),
      halfPotTotalBet: r.halfPotRaiseTo.toFixed(1),
      twoThirdsPotTotalBet: r.twoThirdsPotRaiseTo.toFixed(1),
    };
  }, [previousPot, lastBet, trailCalls, heroAlreadyIn]);

  const bombMetrics = useMemo(() => {
    const b = bombPotCall({
      pool: parseAmount(bombPotPool, 0),
      bet: parseAmount(riverBetToCall, 0),
      board1EquityPct: parseAmount(board1Equity, 0),
      board2EquityPct: parseAmount(board2Equity, 0),
    });
    return {
      safePool: b.pool.toFixed(0),
      safeBet: b.bet.toFixed(0),
      combinedEquityPct: b.combinedEquityPct.toFixed(1),
      requiredEquityPct: b.requiredEquityPct.toFixed(1),
      finalPotAfterCall: b.finalPot.toFixed(0),
      expectedReturn: b.expectedReturn.toFixed(1),
      netCallEv: b.callEv.toFixed(1),
      isProfitableCall: b.callEv >= 0,
      quarterLossIfChoppedOneBoard: b.quarteredResult.toFixed(1),
    };
  }, [bombPotPool, riverBetToCall, board1Equity, board2Equity]);

  const canonicalPath = '/tools/plo-bet-calculator';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageTitle = 'Pot-Limit Omaha (PLO) Max Bet & Bomb Pot Calculator';
  const pageDesc =
    'Calculate Exact Pot-Limit Omaha (PLO) Maximum Bet And Raise Sizes Using The 3x Plus Trail Dealer Shortcut, Pre-Flop Pot Progressions, And Double-Board Bomb Pot Split Equity.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: 'Smarter.Poker Pot-Limit Omaha (PLO) Max Bet & Bomb Pot Calculator',
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'Pot-Limit Omaha Bet Sizing & Bomb Pot Calculator',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools'],
        ['PLO Max Bet & Bomb Pot Calculator', canonicalPath],
      ],
      faqs: PLO_BET_CALCULATOR_FAQS,
      howTo: {
        name: 'How To Calculate Maximum Pot-Limit Bets And Double-Board Bomb Pot EV',
        description: pageDesc,
        steps: [
          {
            name: 'Enter Previous Pot, Last Bet, And Trailing Calls',
            text: 'Input The Pot At The Start Of The Street, The Bet Facing You, And Any Callers In Between.',
          },
          {
            name: 'Read The Exact 3x Shortcut Total Bet And Raise On Top',
            text: 'Inspect The Total Bet To The Betting Line And The Additional Chips Required From Your Stack.',
          },
          {
            name: 'Evaluate Double-Board Bomb Pot Split Equity And Quartering Risk',
            text: 'Enter Your Equity On Board 1 And Board 2 To Compute Net Call EV Against A Pot-Sized Bet.',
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
          <span>PLO Max Bet &amp; Bomb Pot Calculator</span>
        </nav>

        <h1 style={{ fontSize: 32, fontWeight: 800, color: '#f8fafc', margin: '0 0 14px 0', lineHeight: 1.2 }}>
          Pot-Limit Omaha (PLO) Max Bet &amp; Double-Board Bomb Pot Calculator
        </h1>

        <p style={{ fontSize: 16, lineHeight: 1.65, color: '#cbd5e1', margin: '0 0 28px 0' }}>
          <strong>Direct Answer:</strong> In Pot-Limit Omaha, The Maximum Legal Raise Equals The <strong>Full Size Of The Pot After You First Call The Bet Facing You</strong>. Professional Dealers Compute The Total Bet In One Step Using The <strong>3x Plus Trail Formula</strong>: <code>Max Bet = (3 * Last Bet) + Trailing Calls + Previous Pot</code>.
        </p>

        <CalculatorShareAndPresets
          toolTitle="PLO Max Bet & Bomb Pot Calculator"
          toolPath={canonicalPath}
          summaryText={`PLO Pot-Limit Raise: Previous Pot ${betMetrics.safePrevPot} BB + Last Bet ${betMetrics.safeLastBet} BB + Trail ${betMetrics.safeTrail} BB -> Max Total Bet = ${betMetrics.maxTotalBetToLine} BB (Raise On Top: +${betMetrics.maxRaiseOnTop} BB)`}
          presets={PLO_PRESETS}
          onSelectPreset={applyPreset}
          activePresetId={activePresetId}
        />

        {/* Interactive Pot-Limit Bet Solver */}
        <section
          aria-label="Interactive Pot-Limit Bet Calculator"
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
              1. Interactive Pot-Limit Maximum Raise Solver (3x Dealer Formula)
            </h2>
            <span style={{ fontSize: 12, fontWeight: 700, color: '#38bdf8', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Formula: 3 * Last Bet + Trail + Previous Pot
            </span>
          </div>

          {/* Preset Scenario Buttons */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 20 }}>
            {PLO_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset)}
                style={{
                  padding: '8px 14px',
                  background: '#020608',
                  border: '1px solid #25c8ff',
                  borderRadius: '2px',
                  color: '#25c8ff',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 16, marginBottom: 22 }}>
            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Previous Pot (Before Current Street Bets)
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={previousPot}
                  onChange={(e) => setPreviousPot(e.target.value)}
                  style={{
                    width: '100%',
                    marginTop: 6,
                    padding: '10px 12px',
                    borderRadius: '2px',
                    border: '1px solid #334155',
                    background: '#020608',
                    color: '#f8fafc',
                    fontSize: 16,
                    fontWeight: 700,
                  }}
                />
              </label>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Last Bet / Raise Facing Hero
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={lastBet}
                  onChange={(e) => setLastBet(e.target.value)}
                  style={{
                    width: '100%',
                    marginTop: 6,
                    padding: '10px 12px',
                    borderRadius: '2px',
                    border: '1px solid #334155',
                    background: '#020608',
                    color: '#f8fafc',
                    fontSize: 16,
                    fontWeight: 700,
                  }}
                />
              </label>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Trailing Calls In Between
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={trailCalls}
                  onChange={(e) => setTrailCalls(e.target.value)}
                  style={{
                    width: '100%',
                    marginTop: 6,
                    padding: '10px 12px',
                    borderRadius: '2px',
                    border: '1px solid #334155',
                    background: '#020608',
                    color: '#f8fafc',
                    fontSize: 16,
                    fontWeight: 700,
                  }}
                />
              </label>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Hero Chips Already Posted This Street
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={heroAlreadyIn}
                  onChange={(e) => setHeroAlreadyIn(e.target.value)}
                  style={{
                    width: '100%',
                    marginTop: 6,
                    padding: '10px 12px',
                    borderRadius: '2px',
                    border: '1px solid #334155',
                    background: '#020608',
                    color: '#f8fafc',
                    fontSize: 16,
                    fontWeight: 700,
                  }}
                />
              </label>
            </div>
          </div>

          {/* KPI Output Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14, marginBottom: 18 }}>
            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #25c8ff' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Maximum Pot-Sized Total Bet
              </div>
              <div style={{ fontSize: 28, fontWeight: 800, color: '#25c8ff', marginTop: 4 }}>
                {betMetrics.maxTotalBetToLine}
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                3 * {betMetrics.safeLastBet} + {betMetrics.safeTrail} + {betMetrics.safePrevPot}
              </div>
            </div>

            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #38bdf8' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Pot After Hero Calls ({betMetrics.callAmountNeeded})
              </div>
              <div style={{ fontSize: 28, fontWeight: 800, color: '#38bdf8', marginTop: 4 }}>
                {betMetrics.potAfterHeroCall}
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                Exact Raise Amount Added On Top Of Call
              </div>
            </div>

            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #1e293b' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                New Pot If Villain Calls
              </div>
              <div style={{ fontSize: 28, fontWeight: 800, color: '#34d399', marginTop: 4 }}>
                {betMetrics.resultingPotIfVillainCalls}
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                50% Pot Total: {betMetrics.halfPotTotalBet} · 67% Pot: {betMetrics.twoThirdsPotTotalBet}
              </div>
            </div>
          </div>
          <p style={{ fontSize: 12, color: '#94a3b8', margin: '12px 0 0 0', lineHeight: 1.5 }}>
            {PLO_METHOD_LINE} Previous Pot Means Every Chip In The Middle Other Than The Bet You Face, The Calls Of That Bet And Your Own Chips This Street. New Pot If Villain Calls Assumes Only The Last Bettor Calls.
          </p>
        </section>

        {/* Double-Board Bomb Pot Split Equity & Quartering Calculator */}
        <section
          aria-label="Double-Board Bomb Pot Split Equity Calculator"
          style={{
            background: '#101a20',
            border: '1px solid #1e293b',
            borderRadius: '2px',
            padding: 24,
            marginBottom: 36,
          }}
        >
          <h2 style={{ fontSize: 20, fontWeight: 700, color: '#38bdf8', margin: '0 0 12px 0' }}>
            2. Double-Board PLO Bomb Pot Split Equity &amp; Quartering Risk Solver
          </h2>
          <p style={{ fontSize: 14, color: '#cbd5e1', margin: '0 0 18px 0', lineHeight: 1.55 }}>
            In Double-Board PLO Bomb Pots, Half Of The Pot Is Awarded To Board 1 And Half To Board 2. Getting <strong>Freerolled Or Quartered</strong> On One Board While Blanked On The Other Is The Single Largest EV Leak In Modern Live Cash Games.
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16, marginBottom: 20 }}>
            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Current Bomb Pot Size ($)
                <input
                  type="number"
                  min="10"
                  step="10"
                  value={bombPotPool}
                  onChange={(e) => setBombPotPool(e.target.value)}
                  style={{
                    width: '100%',
                    marginTop: 6,
                    padding: '10px 12px',
                    borderRadius: '2px',
                    border: '1px solid #334155',
                    background: '#020608',
                    color: '#f8fafc',
                    fontSize: 16,
                    fontWeight: 700,
                  }}
                />
              </label>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Villain Bet Facing Hero ($)
                <input
                  type="number"
                  min="0"
                  step="10"
                  value={riverBetToCall}
                  onChange={(e) => setRiverBetToCall(e.target.value)}
                  style={{
                    width: '100%',
                    marginTop: 6,
                    padding: '10px 12px',
                    borderRadius: '2px',
                    border: '1px solid #334155',
                    background: '#020608',
                    color: '#f8fafc',
                    fontSize: 16,
                    fontWeight: 700,
                  }}
                />
              </label>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Hero Board 1 Equity (%)
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="5"
                  value={board1Equity}
                  onChange={(e) => setBoard1Equity(e.target.value)}
                  style={{
                    width: '100%',
                    marginTop: 6,
                    padding: '10px 12px',
                    borderRadius: '2px',
                    border: '1px solid #334155',
                    background: '#020608',
                    color: '#f8fafc',
                    fontSize: 16,
                    fontWeight: 700,
                  }}
                />
              </label>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Hero Board 2 Equity (%)
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="5"
                  value={board2Equity}
                  onChange={(e) => setBoard2Equity(e.target.value)}
                  style={{
                    width: '100%',
                    marginTop: 6,
                    padding: '10px 12px',
                    borderRadius: '2px',
                    border: '1px solid #334155',
                    background: '#020608',
                    color: '#f8fafc',
                    fontSize: 16,
                    fontWeight: 700,
                  }}
                />
              </label>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #1e293b' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Combined Two-Board Equity
              </div>
              <div style={{ fontSize: 26, fontWeight: 800, color: '#25c8ff', marginTop: 4 }}>
                {bombMetrics.combinedEquityPct}%
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                Required Break-Even Equity: {bombMetrics.requiredEquityPct}%
              </div>
            </div>

            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #1e293b' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Expected Net Call EV ($)
              </div>
              <div style={{ fontSize: 26, fontWeight: 800, color: bombMetrics.isProfitableCall ? '#34d399' : '#f87171', marginTop: 4 }}>
                ${bombMetrics.netCallEv}
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                Final Pot After Call: ${bombMetrics.finalPotAfterCall}
              </div>
            </div>

            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #1e293b' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Quartered Outcome (25% Share)
              </div>
              <div style={{ fontSize: 26, fontWeight: 800, color: '#38bdf8', marginTop: 4 }}>
                ${bombMetrics.quarterLossIfChoppedOneBoard}
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                Net Result If Tied On 1 Board &amp; Scooped On 2nd
              </div>
            </div>
          </div>
        </section>

        <div style={{ marginBottom: 32 }}>
          <SmarterCalculatorSaveBar
            toolSlug="plo-bet-calculator"
            toolName="PLO Max Bet & Pot-Limit Raise Calculator"
            eyebrow="Free PLO Math Cloud Sync"
            title="Save This PLO Pot-Limit Bet Sizing Spot Free"
            description="Sync Exact 3x-Plus-Trail Pot-Limit Raises, Bomb Pot Pools & PLO Sizing Rules Across Devices."
            ctaLabel="Save PLO Bet Spot Free"
            summaryText={`PLO Pot-Limit Raise: Previous Pot ${betMetrics.safePrevPot} BB + Last Bet ${betMetrics.safeLastBet} BB + Trail ${betMetrics.safeTrail} BB -> Max Total Bet = ${betMetrics.maxTotalBetToLine} BB (Raise On Top: +${betMetrics.maxRaiseOnTop} BB)`}
            redirectPath={canonicalPath}
          />
          <SmarterAccountUnlockGate
            variant="calculator-pro"
            context="tools-plo-bet-calculator"
            redirectPath={canonicalPath}
          />
        </div>

        {/* Reference Table: Preflop Pot-Limit Progression */}
        <section style={{ marginBottom: 36 }}>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: '#f8fafc', margin: '0 0 12px 0' }}>
            Standard PLO Pre-Flop Pot-Sized Raise Progression Chart (100 BB)
          </h2>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, background: '#101a20', borderRadius: '2px', border: '1px solid #1e293b' }}>
              <caption style={{ textAlign: 'left', fontWeight: 600, padding: '8px 0', color: '#94a3b8' }}>
                Pre-Flop Open, Isolation, 3-Bet, Squeeze, And 4-Bet Pot-Limit Sizes Computed By This Calculator. {PLO_PROGRESSION_NOTE}
              </caption>
              <thead>
                <tr style={{ borderBottom: '1px solid #1e293b', color: '#25c8ff', textAlign: 'left' }}>
                  <th scope="col" style={{ padding: '10px 14px' }}>Pre-Flop Action Step</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Pot Before Action</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Bet Facing</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Max Pot Bet</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Pot If Called</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Dealer 3x Shortcut Math</th>
                </tr>
              </thead>
              <tbody>
                {PLO_PREFLOP_PROGRESSION_TABLE.map((row) => (
                  <tr key={row.actionStep} style={{ borderBottom: '1px solid #1e293b' }}>
                    <td style={{ padding: '10px 14px', fontWeight: 700, color: '#f8fafc' }}>{row.actionStep}</td>
                    <td style={{ padding: '10px 14px', color: '#cbd5e1' }}>{row.potBefore}</td>
                    <td style={{ padding: '10px 14px', color: '#94a3b8' }}>{row.lastBetToCall}</td>
                    <td style={{ padding: '10px 14px', color: '#25c8ff', fontWeight: 700 }}>{row.maxPotBet}</td>
                    <td style={{ padding: '10px 14px', color: '#38bdf8', fontWeight: 700 }}>{row.resultingPotIfCalled}</td>
                    <td style={{ padding: '10px 14px', color: '#cbd5e1' }}>{row.shortcutMath}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Cross-Links */}
        <section style={{ marginBottom: 32, padding: 20, background: '#101a20', borderRadius: '2px', border: '1px solid #1e293b' }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: '#f8fafc', margin: '0 0 12px 0' }}>
            Related Smarter.Poker PLO &amp; Postflop Math Tools
          </h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link href="/tools" style={{ padding: '8px 14px', background: '#25c8ff', color: '#020608', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 700 }}>
              All Poker Calculators
            </Link>
            <Link href="/tools/poker-odds-calculator" style={{ padding: '8px 14px', background: '#020608', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              PLO4 / PLO5 / PLO6 Equity Calculator
            </Link>
            <Link href="/tools/plo-outs-calculator" style={{ padding: '8px 14px', background: '#020608', color: '#38bdf8', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              PLO Wrap &amp; Nut-Out Calculator
            </Link>
            <Link href="/research/pot-limit-omaha-plo4-plo5-plo6-equity-and-variance-study" style={{ padding: '8px 14px', background: '#020608', color: '#38bdf8', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              Study: PLO4 Vs PLO5 Vs PLO6 Equity &amp; Variance
            </Link>
            <Link href="/games/pot-limit-omaha-plo4" style={{ padding: '8px 14px', background: '#020608', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              Pot-Limit Omaha Rules &amp; Strategy Guide
            </Link>
            <Link href="/tools/spr-calculator" style={{ padding: '8px 14px', background: '#020608', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              SPR &amp; Geometric Bet Calculator
            </Link>
            <Link href="/tools/pot-odds-calculator" style={{ padding: '8px 14px', background: '#020608', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              Pot Odds &amp; MDF Calculator
            </Link>
            <Link href="/tools/rake-calculator" style={{ padding: '8px 14px', background: '#020608', color: '#38bdf8', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              Live Cash Rake &amp; Time Calculator
            </Link>
          </div>
        </section>

        <SmarterConversionCta
          compact
          eyebrow="Free Smarter.Poker Account"
          title="Save PLO Pot-Limit Sizing Spots & Master Omaha Free"
          description="Bookmark PLO & Double-Board Bomb Pot Math, Track Live Omaha Sessions, And Unlock 107 Free GTO Games."
          primaryLabel="Create Free Account"
          primaryHref="/auth/signup?redirect=/tools/plo-bet-calculator&src=plo-bet"
          secondaryLabel="Sign In"
          secondaryHref="/auth/login?redirect=/tools/plo-bet-calculator"
        />

        <FaqSection faqs={PLO_BET_CALCULATOR_FAQS} />

        <CitationBacklinkBox
          title="Pot-Limit Omaha (PLO) Max Bet & Double-Board Bomb Pot Calculator"
          canonicalUrl={canonicalUrl}
          badgeType="gto"
          badgeLabel="Pot-Limit Math Solver"
          badgeValue="PLO Max Bet & Bomb Pot EV"
          summary="Interactive Pot-Limit Omaha (PLO) Maximum Bet Calculator Using The 3x Plus Trail Dealer Shortcut And Double-Board Bomb Pot Split Equity Solver."
          slug="plo-bet-calculator"
        />

        <AiPromptLauncher
          title="Pot-Limit Omaha (PLO) Max Bet & Double-Board Bomb Pot Calculator"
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
    const { renderPloBetCalculatorMarkdown } = await import('../../src/lib/seo/markdownIngestion.mjs');
    const mdContent = renderPloBetCalculatorMarkdown(parsePloQuery(query || {}));
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.write(mdContent);
    res.end();
    return { props: {} };
  }

  setPublicSeoHtmlCache(res);
  return {
    props: {
      ...(() => {
        const spot = parsePloQuery(query || {});
        return {
          initialPreviousPot: spot.previousPot,
          initialLastBet: spot.lastBet,
          initialTrailCalls: spot.trailCalls,
          initialHeroAlreadyIn: spot.heroAlreadyIn,
        };
      })(),
      initialBombPotPool: Math.max(0, parseAmount(query?.bomb ?? query?.bombPotPool, 160)),
      initialRiverBetToCall: Math.max(0, parseAmount(query?.riverCall ?? query?.riverBetToCall, 120)),
      initialBoard1Equity: Math.max(0, Math.min(100, parseAmount(query?.b1 ?? query?.board1Equity, 100))),
      initialBoard2Equity: Math.max(0, Math.min(100, parseAmount(query?.b2 ?? query?.board2Equity, 25))),
    },
  };
}
