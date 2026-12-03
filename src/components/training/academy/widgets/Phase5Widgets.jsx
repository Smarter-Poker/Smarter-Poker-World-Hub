/**
 * Phase5Widgets.jsx
 * ===========================================================================
 * Lazy-loaded Phase 5 inline interactive sandboxes (Courses 5.1 - 5.4):
 *   - InlineVarianceSimulator
 *   - InlineExploitAndPloWidget
 *   - InlineTiltResetTimer
 *   - InlineMttPushFoldWidget
 * ===========================================================================
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Award,
  CheckCircle2,
  Layers,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Target,
  Wind,
} from 'lucide-react';
import Card from '../../Card';
import Chip from '../../Chip';
import { pct, riskOfRuin } from '../../../../lib/learn/pokerMath';
import { countLabel } from '../../../../lib/format/countLabel.mjs';
import { useClubArenaTableTheme } from '../../../../lib/academy/useClubArenaTableTheme';

/**
 * 4. Deterministic 100-Session Play-Credit Educational Variance Simulator
 */
function createSeededRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function generateVarianceCurve(winRateBb100, sampleIndex) {
  const sessions = 100;
  const handsPerSession = 300;
  const sdBb100 = 85;
  const blocks = handsPerSession / 100;
  const meanBuyInsPerSession = (winRateBb100 * blocks) / 100;
  const sdBuyInsPerSession = (sdBb100 * Math.sqrt(blocks)) / 100;

  const rng = createSeededRng(20261201 + sampleIndex * 7919);
  const points = [0];
  let cumulative = 0;
  let peak = 0;
  let maxDownswing = 0;
  let troughSession = 0;
  let lowestPoint = 0;

  for (let i = 1; i <= sessions; i += 1) {
    // Box-Muller normal deviate from deterministic PRNG
    const u1 = Math.max(rng(), 1e-6);
    const u2 = rng();
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    cumulative += meanBuyInsPerSession + z * sdBuyInsPerSession;
    points.push(cumulative);
    if (cumulative > peak) peak = cumulative;
    const drawDown = peak - cumulative;
    if (drawDown > maxDownswing) {
      maxDownswing = drawDown;
      troughSession = i;
    }
    if (cumulative < lowestPoint) {
      lowestPoint = cumulative;
    }
  }

  return {
    points,
    expectedEnd: meanBuyInsPerSession * sessions,
    actualEnd: cumulative,
    maxDownswing,
    troughSession,
    lowestPoint,
    sdBb100,
  };
}

export function InlineVarianceSimulator() {
  const [winRate, setWinRate] = useState(6);
  const [bankrollBuyIns, setBankrollBuyIns] = useState(30);
  const [sampleIndex, setSampleIndex] = useState(1);

  const sim = useMemo(
    () => generateVarianceCurve(winRate, sampleIndex),
    [winRate, sampleIndex],
  );

  const rorFraction = useMemo(
    () => riskOfRuin(winRate, sim.sdBb100, bankrollBuyIns * 100),
    [winRate, sim.sdBb100, bankrollBuyIns],
  );

  const inSafetyZone = bankrollBuyIns >= 30;
  const survivedBankroll = sim.lowestPoint > -bankrollBuyIns;

  // Build SVG path coordinates
  const svgW = 600;
  const svgH = 228;
  const padL = 48;
  const padR = 18;
  const padT = 20;
  const padB = 30;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const minVal = Math.min(-bankrollBuyIns * 0.65, sim.lowestPoint - 2, -10);
  const maxVal = Math.max(sim.expectedEnd + 4, ...sim.points, 10);
  const span = Math.max(maxVal - minVal, 1);

  const toX = (idx) => padL + (idx / 100) * plotW;
  const toY = (val) => padT + ((maxVal - val) / span) * plotH;

  const zeroY = toY(0);
  const evEndY = toY(sim.expectedEnd);
  const curvePath = sim.points
    .map((val, idx) => `${idx === 0 ? 'M' : 'L'} ${toX(idx).toFixed(1)} ${toY(val).toFixed(1)}`)
    .join(' ');
  const troughX = toX(sim.troughSession);
  const troughY = toY(sim.points[sim.troughSession] || 0);
  const lineColor = sim.actualEnd >= 0 ? '#4ADE80' : '#F87171';

  return (
    <section
      aria-label="Play-Credit Educational Math Simulation Of 100-Session Variance"
      style={{
        padding: 18,
        borderRadius: 8,
        background: '#06101F',
        border: '1px solid rgba(0, 212, 255, 0.34)',
        display: 'grid',
        gap: 14,
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <div style={{ display: 'grid', gap: 4 }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <Activity size={16} color="#00D4FF" aria-hidden="true" />
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#F8FAFC' }}>
              100-Session Variance &amp; Bankroll Simulator
            </h3>
          </div>
          <span style={{ fontSize: 12, fontWeight: 700, color: '#38BDF8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            Play-Credit Educational Math Simulation (30,000 Hands / 100 Sessions)
          </span>
        </div>

        <button
          type="button"
          onClick={() => setSampleIndex((prev) => (prev % 12) + 1)}
          style={{
            minHeight: 36,
            padding: '0 12px',
            borderRadius: 6,
            border: '1px solid rgba(0, 212, 255, 0.35)',
            background: 'rgba(0, 212, 255, 0.12)',
            color: '#BAE6FD',
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <RefreshCw size={13} aria-hidden="true" />
          <span>Run Sample #{(sampleIndex % 12) + 1}</span>
        </button>
      </div>

      {/* Sliders */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
        <div
          style={{
            padding: 12,
            borderRadius: 6,
            background: '#0B1220',
            border: '1px solid rgba(148, 163, 184, 0.18)',
            display: 'grid',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
            <label htmlFor="sp-var-winrate" style={{ color: '#CBD5E1', fontWeight: 700 }}>
              True Win Rate
            </label>
            <strong style={{ color: '#4ADE80' }}>+{winRate} BB/100</strong>
          </div>
          <input
            id="sp-var-winrate"
            type="range"
            min={2}
            max={10}
            step={1}
            value={winRate}
            onChange={(e) => setWinRate(Number(e.target.value))}
            style={{ width: '100%', accentColor: '#4ADE80', cursor: 'pointer' }}
          />
        </div>

        <div
          style={{
            padding: 12,
            borderRadius: 6,
            background: '#0B1220',
            border: '1px solid rgba(148, 163, 184, 0.18)',
            display: 'grid',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
            <label htmlFor="sp-var-bankroll" style={{ color: '#CBD5E1', fontWeight: 700 }}>
              Session Bankroll
            </label>
            <strong style={{ color: inSafetyZone ? '#00D4FF' : '#FCA5A5' }}>
              {countLabel(bankrollBuyIns, 'Buy-In')}
            </strong>
          </div>
          <input
            id="sp-var-bankroll"
            type="range"
            min={15}
            max={40}
            step={1}
            value={bankrollBuyIns}
            onChange={(e) => setBankrollBuyIns(Number(e.target.value))}
            style={{ width: '100%', accentColor: '#00D4FF', cursor: 'pointer' }}
          />
        </div>
      </div>

      {/* SVG 100-Session Line Chart */}
      <div
        style={{
          padding: 10,
          borderRadius: 8,
          background: '#040D18',
          border: '1px solid rgba(148, 163, 184, 0.2)',
        }}
      >
        <svg
          viewBox={`0 0 ${svgW} ${svgH}`}
          width="100%"
          role="img"
          aria-label={`100-Session Variance Curve At Plus ${winRate} BB Per 100 Hands With Max Downswing Of ${sim.maxDownswing.toFixed(1)} Buy-Ins`}
          style={{ display: 'block', maxHeight: 240 }}
        >
          {/* Zero Baseline */}
          <line
            x1={padL}
            y1={zeroY}
            x2={svgW - padR}
            y2={zeroY}
            stroke="#94A3B8"
            strokeWidth="1.2"
            strokeDasharray="5 4"
          />
          <text x={padL - 6} y={zeroY + 4} textAnchor="end" fill="#94A3B8" fontSize="12" fontWeight="700">
            0
          </text>

          {/* Top & Bottom Y Labels */}
          <text x={padL - 6} y={padT + 8} textAnchor="end" fill="#CBD5E1" fontSize="12" fontWeight="700">
            +{Math.round(maxVal)}
          </text>
          <text x={padL - 6} y={svgH - padB} textAnchor="end" fill="#FCA5A5" fontSize="12" fontWeight="700">
            {Math.round(minVal)}
          </text>

          {/* Expected Value Dashed Line */}
          <line
            x1={padL}
            y1={zeroY}
            x2={svgW - padR}
            y2={evEndY}
            stroke="#38BDF8"
            strokeWidth="1.6"
            strokeDasharray="4 4"
          />

          {/* Simulated 100-Session Curve */}
          <path
            d={curvePath}
            fill="none"
            stroke={lineColor}
            strokeWidth="2.5"
            strokeLinejoin="round"
          />

          {/* Max Downswing Trough Callout */}
          <circle cx={troughX} cy={troughY} r="5" fill="#F87171" stroke="#F8FAFC" strokeWidth="1.5" />

          {/* X Axis Labels */}
          <text x={padL} y={svgH - 8} textAnchor="start" fill="#94A3B8" fontSize="12">
            Session 1
          </text>
          <text x={padL + plotW / 2} y={svgH - 8} textAnchor="middle" fill="#94A3B8" fontSize="12">
            Session 50 (Sample #{sampleIndex})
          </text>
          <text x={svgW - padR} y={svgH - 8} textAnchor="end" fill="#94A3B8" fontSize="12">
            Session 100
          </text>
        </svg>
      </div>

      {/* Metrics Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: 10 }}>
        <div style={{ padding: 10, borderRadius: 6, background: '#0B1220', border: '1px solid rgba(148,163,184,0.18)' }}>
          <div style={{ fontSize: 12, color: '#94A3B8' }}>100-Session Result</div>
          <strong style={{ fontSize: 15, color: sim.actualEnd >= 0 ? '#4ADE80' : '#F87171' }}>
            {sim.actualEnd >= 0 ? '+' : ''}
            {sim.actualEnd.toFixed(1)} Buy-Ins
          </strong>
        </div>
        <div style={{ padding: 10, borderRadius: 6, background: '#0B1220', border: '1px solid rgba(148,163,184,0.18)' }}>
          <div style={{ fontSize: 12, color: '#94A3B8' }}>Max Peak-To-Trough</div>
          <strong style={{ fontSize: 15, color: '#FCA5A5' }}>
            -{sim.maxDownswing.toFixed(1)} Buy-Ins
          </strong>
        </div>
        <div style={{ padding: 10, borderRadius: 6, background: '#0B1220', border: '1px solid rgba(148,163,184,0.18)' }}>
          <div style={{ fontSize: 12, color: '#94A3B8' }}>Expected EV Line</div>
          <strong style={{ fontSize: 15, color: '#38BDF8' }}>
            +{sim.expectedEnd.toFixed(1)} Buy-Ins
          </strong>
        </div>
        <div style={{ padding: 10, borderRadius: 6, background: '#0B1220', border: '1px solid rgba(148,163,184,0.18)' }}>
          <div style={{ fontSize: 12, color: '#94A3B8' }}>Diffusion Risk Of Ruin</div>
          <strong style={{ fontSize: 15, color: rorFraction <= 0.05 ? '#4ADE80' : '#F87171' }}>
            {pct(rorFraction, 1)}
          </strong>
        </div>
      </div>

      {/* 30-Buy-In Safety Zone Explanation */}
      <div
        style={{
          padding: 12,
          borderRadius: 6,
          background: inSafetyZone && survivedBankroll ? 'rgba(74, 222, 128, 0.1)' : 'rgba(248, 113, 113, 0.1)',
          border: inSafetyZone && survivedBankroll ? '1px solid rgba(74, 222, 128, 0.35)' : '1px solid rgba(248, 113, 113, 0.35)',
          fontSize: 13,
          color: '#E2E8F0',
          lineHeight: 1.55,
        }}
      >
        <strong style={{ color: inSafetyZone ? '#86EFAC' : '#FCA5A5' }}>
          30-Buy-In Safety Zone ({countLabel(bankrollBuyIns, 'Buy-In')} Selected):
        </strong>{' '}
        {inSafetyZone
          ? `Your ${countLabel(bankrollBuyIns, 'Buy-In')} cushion sits inside the educational 30+ buy-in safety zone, absorbing a -${sim.maxDownswing.toFixed(1)} buy-in swing without forcing you out of the game.`
          : `At ${countLabel(bankrollBuyIns, 'Buy-In')}, normal short-term variance (like a -${sim.maxDownswing.toFixed(1)} buy-in swing) puts severe pressure on a winning player. Aim for at least 30 buy-ins in play-credit practice simulations.`}
      </div>
    </section>
  );
}

/**
 * 10. Interactive 4-Archetype Exploit Matrix (Phase 5, Course 5.1)
 *     & PLO "Exact 2-From-Hand + 3-From-Board" Checker (Phase 5, Course 5.4)
 */
const EXPLOIT_ARCHETYPES = [
  {
    id: 'calling-station',
    name: 'Calling Station - Passive Pete',
    stats: 'VPIP 52% / PFR 6%',
    tag: 'Never Folds',
    preflop:
      'Isolate Relentlessly In Position With Broadways, Suited Aces, And Medium Pairs Using Larger Sizing (4x - 5x BB) To Play Heads-Up.',
    flopTurn:
      'Value-Bet Thinner And Larger (75% - 100% Pot) With Top Pair And Strong Second Pair. Check Back Missed Draws That Have Zero Fold Equity.',
    bluffFreq: 'Near Zero (0% - 10%) - Never Bluff Someone Who Refuses To Fold.',
    profitLever: 'Relentless Thin Value Betting - Charge Maximum Price For Every Pair And Gutshot They Call Down.',
  },
  {
    id: 'nit',
    name: 'Nit - Tight Tina',
    stats: 'VPIP 12% / PFR 9%',
    tag: 'Over-Folds',
    preflop:
      'Steal Their Blinds Relentlessly From Cutoff, Button, And Small Blind. Respect Their 3-Bets Immediately (Heavy QQ+ And AK Weighting).',
    flopTurn:
      'Fire High-Frequency Small C-Bets (33% Pot) On Dry Flops To Collect Dead Pots. Fold One-Pair Hands Quickly Facing Their Check-Raises.',
    bluffFreq: 'High Frequency On Dry Boards And Blind Steals Until They Push Back.',
    profitLever: 'Steal Small Pots & Over-Fold To Their Aggression - Never Pay Off A Nit Raising The River.',
  },
  {
    id: 'maniac',
    name: 'Maniac - Maniac Mike',
    stats: 'VPIP 65% / PFR 42%',
    tag: 'Over-Bluffs',
    preflop:
      'Tighten Calling Ranges Out Of Position And 3-Bet Linear Value Hands (TT+, AQ+, KQs) Happily Ready To Play For Stacks.',
    flopTurn:
      'Check-Call Strong Top Pairs And Overpairs To Let Them Blast Off With Air Across Multiple Streets Instead Of Raising Them Out.',
    bluffFreq: 'Very Low (10% - 15%) - Trap With Made Hands And Call Down Lighter.',
    profitLever: 'Disciplined Bluff-Catching - Give Maniacs Rope To Hang Themselves Rather Than Out-Bluffing Them.',
  },
  {
    id: 'balanced-reg',
    name: 'Balanced Reg - Solid Sam',
    stats: 'VPIP 24% / PFR 19%',
    tag: 'Disciplined',
    preflop:
      'Respect Position Strictly, Defend Your Big Blind At Sound Frequencies, And Balance 3-Bets With Premiums Plus Suited Wheel Aces.',
    flopTurn:
      'Protect Your Checking Range So They Cannot Auto-Barrel You Off Equity. Attack Capped Check-Back Lines On Favorable Turn Cards.',
    bluffFreq: 'Balanced GTO Baseline - Match Bluff Ratios Directly To Your Chosen Bet Size.',
    profitLever: 'Position & Table Selection - Avoid Marginal OOP Wars And Concentrate Volume Against Softer Seats.',
  },
];

const PLO_BOARD_CASES = [
  {
    id: 'four-spade-trap',
    label: 'Trap: As On 4-Spade Board',
    isTrap: true,
    hole: [
      { rank: 'A', suit: 's', used: true },
      { rank: '9', suit: 'h', used: true },
      { rank: '8', suit: 'd', used: false },
      { rank: '7', suit: 'c', used: false },
    ],
    board: [
      { rank: 'K', suit: 's', used: true },
      { rank: 'Q', suit: 's', used: true },
      { rank: '6', suit: 's', used: false },
      { rank: '2', suit: 's', used: false },
      { rank: '9', suit: 'd', used: true },
    ],
    verdictTitle: 'ZERO FLUSH - Best Legal Hand Is Only One Pair Of Nines',
    bestFive: 'As + 9h (2 From Hand) + Ks + Qs + 9d (3 From Board)',
    explanation:
      'Holdem Reflex Trap! You Hold Only One Spade (As), So You Cannot Contribute Two Spades From Your Hand. Your True Hand Is Simply One Pair Of Nines With Ace-King-Queen Kickers.',
  },
  {
    id: 'nut-flush-valid',
    label: 'Valid: As Ks Nut Flush',
    isTrap: false,
    hole: [
      { rank: 'A', suit: 's', used: true },
      { rank: 'K', suit: 's', used: true },
      { rank: '8', suit: 'd', used: false },
      { rank: '7', suit: 'd', used: false },
    ],
    board: [
      { rank: 'Q', suit: 's', used: true },
      { rank: '9', suit: 's', used: true },
      { rank: '4', suit: 's', used: true },
      { rank: 'J', suit: 'c', used: false },
      { rank: '2', suit: 'h', used: false },
    ],
    verdictTitle: 'VALID NUT FLUSH - Ace-High Spade Flush Locked',
    bestFive: 'As + Ks (2 From Hand) + Qs + 9s + 4s (3 From Board)',
    explanation:
      'Two Spades In Your Hand Combine Legally With Three Spades On The Board To Create The Unbeatable Ace-High Nut Flush.',
  },
  {
    id: 'board-quads-trap',
    label: 'Trap: Four 7s On Board',
    isTrap: true,
    hole: [
      { rank: 'A', suit: 'h', used: true },
      { rank: 'K', suit: 'd', used: true },
      { rank: 'J', suit: 'c', used: false },
      { rank: '5', suit: 's', used: false },
    ],
    board: [
      { rank: '7', suit: 's', used: true },
      { rank: '7', suit: 'h', used: true },
      { rank: '7', suit: 'd', used: true },
      { rank: '7', suit: 'c', used: false },
      { rank: '2', suit: 'c', used: false },
    ],
    verdictTitle: 'NO QUADS - You Only Have Three Of A Kind (Trip Sevens)',
    bestFive: 'Ah + Kd (2 From Hand) + 7s + 7h + 7d (3 From Board)',
    explanation:
      'You Can Never Play Four Cards From The Board In PLO. You Take Three Sevens Plus Ah Kd For Trips - Any Opponent Holding Any Pocket Pair Makes A Full House And Beats You!',
  },
  {
    id: 'paired-straight',
    label: 'Valid: King-High Straight',
    isTrap: false,
    hole: [
      { rank: 'K', suit: 'h', used: true },
      { rank: 'Q', suit: 'd', used: true },
      { rank: '9', suit: 'c', used: false },
      { rank: '4', suit: 'd', used: false },
    ],
    board: [
      { rank: 'J', suit: 's', used: true },
      { rank: 'T', suit: 'c', used: true },
      { rank: '9', suit: 's', used: true },
      { rank: '9', suit: 'h', used: false },
      { rank: '2', suit: 'd', used: false },
    ],
    verdictTitle: 'VALID KING-HIGH STRAIGHT (Watch For Full Houses)',
    bestFive: 'Kh + Qd (2 From Hand) + Js + Tc + 9s (3 From Board)',
    explanation:
      'Kh And Qd Combine With Js, Tc, And 9s For A Legal King-High Straight (Beating Trip Nines). On A Paired PLO Board, Always Respect Heavy Action From Full Houses.',
  },
];

export function InlineExploitAndPloWidget({ variant = 'exploit' }) {
  const [archetypeId, setArchetypeId] = useState(EXPLOIT_ARCHETYPES[0].id);
  const [ploCaseId, setPloCaseId] = useState(PLO_BOARD_CASES[0].id);

  const activeArchetype = useMemo(
    () => EXPLOIT_ARCHETYPES.find((item) => item.id === archetypeId) || EXPLOIT_ARCHETYPES[0],
    [archetypeId],
  );

  const activePlo = useMemo(
    () => PLO_BOARD_CASES.find((item) => item.id === ploCaseId) || PLO_BOARD_CASES[0],
    [ploCaseId],
  );

  if (variant === 'plo') {
    return (
      <section
        aria-label="PLO Exact 2-From-Hand Plus 3-From-Board Checker"
        style={{
          padding: 18,
          borderRadius: 8,
          background: '#06101F',
          border: '1px solid rgba(0, 212, 255, 0.34)',
          display: 'grid',
          gap: 14,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <Layers size={16} color="#00D4FF" aria-hidden="true" />
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#F8FAFC' }}>
              PLO &ldquo;Exact 2-From-Hand + 3-From-Board&rdquo; Checker
            </h3>
          </div>
          <span
            style={{
              padding: '4px 10px',
              borderRadius: 6,
              background: 'rgba(0, 212, 255, 0.14)',
              border: '1px solid rgba(0, 212, 255, 0.32)',
              color: '#BAE6FD',
              fontSize: 12,
              fontWeight: 700,
            }}
          >
            Mandatory 2 + 3 Rule
          </span>
        </div>

        {/* 4 PLO Scenario Buttons */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {PLO_BOARD_CASES.map((item) => {
            const selected = item.id === activePlo.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setPloCaseId(item.id)}
                aria-pressed={selected}
                style={{
                  minHeight: 38,
                  padding: '6px 12px',
                  borderRadius: 6,
                  border: selected
                    ? item.isTrap
                      ? '1px solid #F87171'
                      : '1px solid #4ADE80'
                    : '1px solid rgba(148, 163, 184, 0.25)',
                  background: selected
                    ? item.isTrap
                      ? 'rgba(248, 113, 113, 0.16)'
                      : 'rgba(74, 222, 128, 0.16)'
                    : '#0B1220',
                  color: selected ? (item.isTrap ? '#FCA5A5' : '#86EFAC') : '#CBD5E1',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Highlighted 4 Hole Cards + 5 Board Cards */}
        <div
          style={{
            padding: 14,
            borderRadius: 8,
            background: '#0B1220',
            border: '1px solid rgba(56, 189, 248, 0.26)',
            display: 'flex',
            flexWrap: 'wrap',
            gap: 20,
            alignItems: 'center',
          }}
        >
          <div style={{ display: 'grid', gap: 6 }}>
            <span style={{ fontSize: 12, fontWeight: 800, color: '#00D4FF', textTransform: 'uppercase' }}>
              Your 4 Hole Cards (Must Use {countLabel(2, 'Card')})
            </span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {activePlo.hole.map((c) => (
                <Card
                  key={`plo-h-${activePlo.id}-${c.rank}${c.suit}`}
                  rank={c.rank}
                  suit={c.suit}
                  size="small"
                  animate="none"
                  highlighted={c.used}
                  dimmed={!c.used}
                />
              ))}
            </div>
          </div>

          <div style={{ display: 'grid', gap: 6 }}>
            <span style={{ fontSize: 12, fontWeight: 800, color: '#38BDF8', textTransform: 'uppercase' }}>
              5-Card Board (Must Use {countLabel(3, 'Card')})
            </span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {activePlo.board.map((c) => (
                <Card
                  key={`plo-b-${activePlo.id}-${c.rank}${c.suit}`}
                  rank={c.rank}
                  suit={c.suit}
                  size="small"
                  animate="none"
                  highlighted={c.used}
                  dimmed={!c.used}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Legal Hand Verdict Banner */}
        <div
          role="status"
          aria-live="polite"
          style={{
            padding: 14,
            borderRadius: 8,
            background: activePlo.isTrap ? 'rgba(248, 113, 113, 0.12)' : 'rgba(74, 222, 128, 0.12)',
            border: activePlo.isTrap ? '1px solid #F87171' : '1px solid #4ADE80',
            display: 'grid',
            gap: 6,
          }}
        >
          <div style={{ fontSize: 14, fontWeight: 900, color: activePlo.isTrap ? '#FCA5A5' : '#86EFAC' }}>
            {activePlo.verdictTitle}
          </div>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: '#BAE6FD' }}>
            Active 5-Card Combination: {activePlo.bestFive}
          </div>
          <div style={{ fontSize: 13, color: '#E2E8F0', lineHeight: 1.55 }}>{activePlo.explanation}</div>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="4-Archetype Exploit Matrix"
      style={{
        padding: 18,
        borderRadius: 8,
        background: '#06101F',
        border: '1px solid rgba(0, 212, 255, 0.34)',
        display: 'grid',
        gap: 14,
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <Target size={16} color="#00D4FF" aria-hidden="true" />
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#F8FAFC' }}>
            4-Archetype Exploit Matrix
          </h3>
        </div>
        <span
          style={{
            padding: '4px 10px',
            borderRadius: 6,
            background: 'rgba(56, 189, 248, 0.14)',
            border: '1px solid rgba(56, 189, 248, 0.32)',
            color: '#BAE6FD',
            fontSize: 12,
            fontWeight: 700,
          }}
        >
          {activeArchetype.stats} - {activeArchetype.tag}
        </span>
      </div>

      {/* 4 Opponent Archetype Buttons */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 6 }}>
        {EXPLOIT_ARCHETYPES.map((arch) => {
          const selected = arch.id === activeArchetype.id;
          return (
            <button
              key={arch.id}
              type="button"
              onClick={() => setArchetypeId(arch.id)}
              aria-pressed={selected}
              style={{
                minHeight: 42,
                padding: '6px 12px',
                borderRadius: 6,
                border: selected ? '1px solid #00D4FF' : '1px solid rgba(148, 163, 184, 0.25)',
                background: selected ? 'rgba(0, 212, 255, 0.18)' : '#0B1220',
                color: selected ? '#00D4FF' : '#CBD5E1',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              {arch.name}
            </button>
          );
        })}
      </div>

      {/* 4 Exploit Matrix Cells */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
        <div style={{ padding: 12, borderRadius: 6, background: '#0B1220', border: '1px solid rgba(56, 189, 248, 0.26)', display: 'grid', gap: 4 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: '#38BDF8', textTransform: 'uppercase' }}>
            Preflop Adjustment
          </div>
          <div style={{ fontSize: 13, color: '#E2E8F0', lineHeight: 1.55 }}>{activeArchetype.preflop}</div>
        </div>

        <div style={{ padding: 12, borderRadius: 6, background: '#0B1220', border: '1px solid rgba(0, 212, 255, 0.26)', display: 'grid', gap: 4 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: '#00D4FF', textTransform: 'uppercase' }}>
            Flop / Turn Exploit
          </div>
          <div style={{ fontSize: 13, color: '#E2E8F0', lineHeight: 1.55 }}>{activeArchetype.flopTurn}</div>
        </div>

        <div style={{ padding: 12, borderRadius: 6, background: '#0B1220', border: '1px solid rgba(96, 165, 250, 0.28)', display: 'grid', gap: 4 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: '#60A5FA', textTransform: 'uppercase' }}>
            Bluff Frequency
          </div>
          <div style={{ fontSize: 13, color: '#E2E8F0', lineHeight: 1.55 }}>{activeArchetype.bluffFreq}</div>
        </div>

        <div style={{ padding: 12, borderRadius: 6, background: 'rgba(74, 222, 128, 0.1)', border: '1px solid rgba(74, 222, 128, 0.38)', display: 'grid', gap: 4 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: '#4ADE80', textTransform: 'uppercase' }}>
            #1 Profit Lever
          </div>
          <div style={{ fontSize: 13, color: '#F8FAFC', fontWeight: 700, lineHeight: 1.55 }}>{activeArchetype.profitLever}</div>
        </div>
      </div>
    </section>
  );
}

/**
 * 13. Interactive 60-Second Box-Breathing & Honest Tilt Check (Course 5.3 - Tilt-Proof Mindset)
 */
const BOX_BREATH_PHASES = [
  { label: 'Inhale (4s)', cue: 'Breathe Slowly In Through Your Nose', color: '#00D4FF' },
  { label: 'Hold (4s)', cue: 'Hold Gently With Relaxed Shoulders', color: '#38BDF8' },
  { label: 'Exhale (4s)', cue: 'Exhale Smoothly Through Your Mouth', color: '#4ADE80' },
  { label: 'Hold (4s)', cue: 'Pause Calmly Before Your Next Breath', color: '#60A5FA' },
];

const TILT_CHECK_QUESTIONS = [
  { id: 'chasing', label: 'Am I Chasing Earlier Losses?' },
  { id: 'tired', label: 'Am I Playing Tired Or Rushed?' },
  { id: 'stopLoss', label: 'Have I Lost 3+ Buy-Ins Today?' },
];

const TILT_RESET_STYLES = `
  .sp-tilt-reset-widget button:focus-visible,
  .sp-tilt-reset-widget input:focus-visible {
    outline: 2px solid #00D4FF;
    outline-offset: 2px;
  }
  @media (prefers-reduced-motion: reduce) {
    .sp-tilt-reset-widget .sp-tilt-progress-fill {
      transition: none !important;
    }
  }
`;

export function InlineTiltResetTimer() {
  const [secondsLeft, setSecondsLeft] = useState(60);
  const [running, setRunning] = useState(false);
  const [tiltFlags, setTiltFlags] = useState({
    chasing: false,
    tired: false,
    stopLoss: false,
  });

  useEffect(() => {
    if (!running) return undefined;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running]);

  const elapsed = 60 - secondsLeft;
  const phaseIdx = secondsLeft === 0 ? 3 : Math.floor(elapsed / 4) % 4;
  const phaseSecLeft = secondsLeft === 0 ? 0 : 4 - (elapsed % 4);
  const activePhase = BOX_BREATH_PHASES[phaseIdx];
  const progressPct = Math.min(100, Math.round((elapsed / 60) * 100));

  const riskCount = Object.values(tiltFlags).filter(Boolean).length;
  const isTiltDetected = riskCount > 0;

  function handleToggleTimer() {
    if (secondsLeft === 0) {
      setSecondsLeft(60);
      setRunning(true);
      return;
    }
    setRunning((prev) => !prev);
  }

  function handleResetTimer() {
    setRunning(false);
    setSecondsLeft(60);
  }

  function handleToggleFlag(flagId) {
    setTiltFlags((prev) => ({ ...prev, [flagId]: !prev[flagId] }));
  }

  return (
    <section
      className="sp-tilt-reset-widget"
      aria-label="60-Second Box-Breathing And Honest Tilt Check"
      style={{
        padding: 18,
        borderRadius: 8,
        background: '#06101F',
        border: '1px solid rgba(0, 212, 255, 0.34)',
        display: 'grid',
        gap: 14,
      }}
    >
      <style dangerouslySetInnerHTML={{ __html: TILT_RESET_STYLES }} />
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <Wind size={16} color="#00D4FF" aria-hidden="true" />
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#F8FAFC' }}>
            60-Second Box-Breathing &amp; Honest Tilt Check
          </h3>
        </div>

        <div style={{ display: 'inline-flex', gap: 6 }}>
          <button
            type="button"
            onClick={handleToggleTimer}
            aria-pressed={running}
            style={{
              minHeight: 36,
              padding: '0 12px',
              borderRadius: 6,
              border: running ? '1px solid #4ADE80' : '1px solid #00D4FF',
              background: running ? 'rgba(74, 222, 128, 0.16)' : 'rgba(0, 212, 255, 0.16)',
              color: running ? '#86EFAC' : '#00D4FF',
              fontSize: 12,
              fontWeight: 800,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            {running ? <Pause size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
            <span>{running ? 'Pause' : secondsLeft === 0 ? 'Restart' : 'Start'}</span>
          </button>
          <button
            type="button"
            onClick={handleResetTimer}
            style={{
              minHeight: 36,
              padding: '0 12px',
              borderRadius: 6,
              border: '1px solid rgba(148, 163, 184, 0.28)',
              background: '#0B1220',
              color: '#CBD5E1',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <RotateCcw size={14} aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* 4-4-4-4 Box Breathing Live Display */}
      <div
        style={{
          padding: 14,
          borderRadius: 8,
          background: '#0B1220',
          border: `1px solid ${secondsLeft === 0 ? '#4ADE80' : activePhase.color}`,
          display: 'grid',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div>
            <div style={{ fontSize: 12, fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase' }}>
              4-4-4-4 Box Breathing Protocol
            </div>
            <div
              style={{
                fontSize: 20,
                fontWeight: 900,
                color: secondsLeft === 0 ? '#4ADE80' : activePhase.color,
                marginTop: 2,
              }}
            >
              {secondsLeft === 0
                ? '60-Second Reset Complete'
                : `${activePhase.label} - ${phaseSecLeft}s`}
            </div>
            <div style={{ fontSize: 13, color: '#CBD5E1', marginTop: 2 }}>
              {secondsLeft === 0
                ? 'Heart Rate Calmed. Complete The 3-Point Honest Tilt Check Below Before Playing Another Hand.'
                : activePhase.cue}
            </div>
          </div>

          <div
            style={{
              padding: '8px 14px',
              borderRadius: 6,
              background: '#040D18',
              border: '1px solid rgba(0, 212, 255, 0.3)',
              textAlign: 'center',
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 700, color: '#94A3B8' }}>Remaining</div>
            <div style={{ fontSize: 20, fontWeight: 900, color: '#F8FAFC' }}>
              {countLabel(secondsLeft, 'Second')}
            </div>
          </div>
        </div>

        {/* 4-Step Phase Strip */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
          {BOX_BREATH_PHASES.map((step, idx) => {
            const isCurrent = secondsLeft > 0 && idx === phaseIdx && (running || elapsed > 0);
            return (
              <div
                key={`${step.label}-${idx}`}
                style={{
                  padding: '6px 8px',
                  borderRadius: 6,
                  background: isCurrent ? 'rgba(0, 212, 255, 0.16)' : '#040D18',
                  border: isCurrent ? `1px solid ${step.color}` : '1px solid rgba(148, 163, 184, 0.2)',
                  color: isCurrent ? step.color : '#94A3B8',
                  fontSize: 12,
                  fontWeight: 800,
                  textAlign: 'center',
                }}
              >
                {step.label}
              </div>
            );
          })}
        </div>

        {/* Smooth Metallic Progress Bar */}
        <div style={{ display: 'grid', gap: 4 }}>
          <div
            role="progressbar"
            aria-label="60-Second Box Breathing Progress"
            aria-valuenow={progressPct}
            aria-valuemin={0}
            aria-valuemax={100}
            style={{
              height: 10,
              borderRadius: 4,
              background: '#040D18',
              border: '1px solid rgba(148, 163, 184, 0.24)',
              overflow: 'hidden',
            }}
          >
            <div
              className="sp-tilt-progress-fill"
              style={{
                width: `${progressPct}%`,
                height: '100%',
                background: 'linear-gradient(90deg, #00D4FF 0%, #38BDF8 55%, #4ADE80 100%)',
                transition: 'width 0.35s linear',
              }}
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>
            <span>Elapsed: {countLabel(elapsed, 'Second')}</span>
            <span>{progressPct}% Complete</span>
          </div>
        </div>
      </div>

      {/* 3 Quick Honest Self-Check Toggles */}
      <div style={{ display: 'grid', gap: 8 }}>
        <div style={{ fontSize: 12, fontWeight: 800, color: '#38BDF8', textTransform: 'uppercase' }}>
          Honest Tilt Self-Check (Tap Any True Statement)
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 8 }}>
          {TILT_CHECK_QUESTIONS.map((item) => {
            const active = tiltFlags[item.id];
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => handleToggleFlag(item.id)}
                style={{
                  minHeight: 46,
                  padding: '8px 12px',
                  borderRadius: 6,
                  border: active ? '1px solid #F87171' : '1px solid rgba(148, 163, 184, 0.25)',
                  background: active ? 'rgba(248, 113, 113, 0.16)' : '#0B1220',
                  color: active ? '#FCA5A5' : '#E2E8F0',
                  fontSize: 12.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  textAlign: 'left',
                }}
              >
                <span>{item.label}</span>
                <span
                  style={{
                    padding: '2px 8px',
                    borderRadius: 4,
                    background: active ? 'rgba(248, 113, 113, 0.24)' : 'rgba(74, 222, 128, 0.14)',
                    color: active ? '#FCA5A5' : '#86EFAC',
                    fontSize: 12,
                    fontWeight: 800,
                    flexShrink: 0,
                  }}
                >
                  {active ? 'Yes' : 'No'}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Dynamic Tilt Verdict Banner */}
      <div
        role="status"
        aria-live="polite"
        style={{
          padding: '12px 14px',
          borderRadius: 6,
          background: isTiltDetected ? 'rgba(248, 113, 113, 0.14)' : 'rgba(74, 222, 128, 0.14)',
          border: isTiltDetected ? '1px solid #F87171' : '1px solid #4ADE80',
          display: 'grid',
          gap: 4,
        }}
      >
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            fontSize: 14,
            fontWeight: 900,
            color: isTiltDetected ? '#FCA5A5' : '#86EFAC',
          }}
        >
          {isTiltDetected ? (
            <ShieldAlert size={16} aria-hidden="true" />
          ) : (
            <CheckCircle2 size={16} aria-hidden="true" />
          )}
          <span>
            {isTiltDetected
              ? 'Rose: Tilt Risk Detected - Lock Up Session & Log 2 Hands'
              : 'Green: Clear Head - Play Your A-Game'}
          </span>
        </div>
        <div style={{ fontSize: 13, color: '#E2E8F0', lineHeight: 1.55 }}>
          {isTiltDetected
            ? `${countLabel(riskCount, 'Tilt Trigger')} Checked. Protect Your Bankroll Today - Close The Table, Run The 60-Second Reset, And Review 2 Key Hands Calmly.`
            : 'Zero Tilt Triggers Active. Stick To Your Pre-Session Ranges, Position Discipline, And Planned Stop-Loss.'}
        </div>
      </div>
    </section>
  );
}

/**
 * 14. Interactive MTT Short-Stack Push/Fold & ICM Bubble Simulator
 */
const MTT_SEATS = [
  { id: 'UTG', label: 'UTG', playersBehind: 5, baseNash10Bb: 16 },
  { id: 'HJ', label: 'HJ', playersBehind: 4, baseNash10Bb: 21 },
  { id: 'CO', label: 'CO', playersBehind: 3, baseNash10Bb: 28 },
  { id: 'BTN', label: 'BTN', playersBehind: 2, baseNash10Bb: 42 },
  { id: 'SB', label: 'SB', playersBehind: 1, baseNash10Bb: 58 },
];

const MTT_ICM_STAGES = [
  {
    id: 'early',
    label: 'Early / Chip-EV',
    bubbleFactor: 1.0,
    factorText: '1.00x (Pure Chip-EV)',
    pressureLabel: 'Low ICM Pressure',
    accent: '#4ADE80',
  },
  {
    id: 'bubble',
    label: 'Money Bubble (High ICM)',
    bubbleFactor: 1.5,
    factorText: '1.50x (Bubble Survival Tax)',
    pressureLabel: 'High ICM Pressure',
    accent: '#00D4FF',
  },
  {
    id: 'final-table',
    label: 'Final Table (Extreme ICM)',
    bubbleFactor: 1.85,
    factorText: '1.85x (Pay-Jump Ladder)',
    pressureLabel: 'Extreme ICM Pressure',
    accent: '#F87171',
  },
];

function getMttThresholdHands(pushPct) {
  if (pushPct <= 11) {
    return {
      borderlinePush: '77+, ATs+, AJo+, KQs',
      justFold: '66, A9s, ATo, KJs, QJs',
    };
  }
  if (pushPct <= 18) {
    return {
      borderlinePush: '55+, A7s+, ATo+, KTs+, QJs, KJo',
      justFold: '44, A5s, A9o, K9s, JTs',
    };
  }
  if (pushPct <= 26) {
    return {
      borderlinePush: '44+, A2s+, A8o+, K9s+, QTs+, JTs, KTo+',
      justFold: '33, A7o, K8s, Q9s, T9s',
    };
  }
  if (pushPct <= 38) {
    return {
      borderlinePush: '22+, A2s+, A5o+, K5s+, K9o+, Q8s+, J9s+, T9s',
      justFold: 'A4o, K8o, Q9o, 98s, 87s',
    };
  }
  if (pushPct <= 52) {
    return {
      borderlinePush: '22+, A2+, K2s+, K7o+, Q6s+, Q9o+, J8s+, T8s+, 98s',
      justFold: 'K6o, Q8o, J8o, 86s, 76s',
    };
  }
  return {
    borderlinePush: '22+, A2+, K2+, Q2s+, Q7o+, J6s+, J8o+, T7s+, 97s+, 87s',
    justFold: 'Q6o, J7o, T7o, 75s, 64s',
  };
}

export function InlineMttPushFoldWidget() {
  const arenaTheme = useClubArenaTableTheme('MTT');
  const [stackBb, setStackBb] = useState(10);
  const [seatId, setSeatId] = useState('CO');
  const [stageId, setStageId] = useState('early');

  const seatObj = MTT_SEATS.find((s) => s.id === seatId) || MTT_SEATS[2];
  const stageObj = MTT_ICM_STAGES.find((s) => s.id === stageId) || MTT_ICM_STAGES[0];

  const zoneMeta = useMemo(() => {
    if (stackBb <= 12) {
      return {
        label: 'Shove Zone <12BB',
        badgeColor: '#4ADE80',
        badgeBg: 'rgba(74, 222, 128, 0.14)',
        badgeBorder: 'rgba(74, 222, 128, 0.42)',
        plan: 'Direct Push Or Fold Preflop. Avoid Raise-Folding With Under 12BB Because You Cannot Afford To Commit 20% Of Your Stack And Fold To A 3-Bet.',
      };
    }
    if (stackBb <= 20) {
      return {
        label: 'Re-Shove / Raise-Fold 13-20BB',
        badgeColor: '#00D4FF',
        badgeBg: 'rgba(0, 212, 255, 0.14)',
        badgeBorder: 'rgba(0, 212, 255, 0.42)',
        plan: 'Mix Min-Raises (2.0BB) With Selective 13-20BB Re-Shoves Over Late Opens. Keep Suited Aces And Medium Pairs Ready To Jam Over Loose Openers.',
      };
    }
    return {
      label: 'Standard Open 21-25BB',
      badgeColor: '#38BDF8',
      badgeBg: 'rgba(56, 189, 248, 0.14)',
      badgeBorder: 'rgba(56, 189, 248, 0.42)',
      plan: 'Too Deep To Open-Shove Profitably. Open 2.0BB To 2.2BB To Preserve Postflop Room And Protect Your Stack From Unnecessary Flip Variance.',
    };
  }, [stackBb]);

  const computed = useMemo(() => {
    // Stack multiplier: shorter stacks widen push %, deeper stacks tighten direct shove %
    const stackFactor =
      stackBb <= 12
        ? 1 + (10 - stackBb) * 0.065
        : stackBb <= 20
          ? Math.max(0.58, 1 - (stackBb - 10) * 0.036)
          : Math.max(0.42, 0.64 - (stackBb - 20) * 0.035);
    const chipEvPct = Math.round(Math.min(78, Math.max(8, seatObj.baseNash10Bb * stackFactor)));
    const icmDivisor =
      stageObj.id === 'early'
        ? 1
        : stageObj.id === 'bubble'
          ? 1.38
          : 1.62;
    const adjustedPct = Math.round(Math.min(72, Math.max(6, chipEvPct / icmDivisor)));
    const icmCutPct = Math.max(0, chipEvPct - adjustedPct);
    const hands = getMttThresholdHands(adjustedPct);

    let icmTakeaway = '';
    if (stageObj.id === 'early') {
      icmTakeaway = `Pure Chip-EV Mode From ${seatObj.label} At ${stackBb}BB (${seatObj.playersBehind} ${seatObj.playersBehind === 1 ? 'Player' : 'Players'} Behind): Chips Won Equal Chips Lost, So Steal The Blinds And Ante Aggressively Near The ${adjustedPct}% Nash Threshold.`;
    } else if (stageObj.id === 'bubble') {
      icmTakeaway = `Money Bubble ICM Alert From ${seatObj.label} At ${stackBb}BB: Busting Costs Your Entire Min-Cash, So Tighten By About ${icmCutPct}% Versus Chip-EV (${chipEvPct}% Down To ${adjustedPct}%). Pressure Medium Stacks Only When You Cover Them, And Fold Marginal Offsuit Kickers.`;
    } else {
      icmTakeaway = `Final Table Extreme ICM From ${seatObj.label} At ${stackBb}BB: Every Pay Jump Magnifies Bustout Cost (1.85x Bubble Factor). Cut Marginal Shoves From ${chipEvPct}% Down To ${adjustedPct}% And Wait For High-Card Blockers Or Clear Fold Equity.`;
    }

    return {
      chipEvPct,
      adjustedPct,
      icmCutPct,
      hands,
      icmTakeaway,
    };
  }, [seatObj, stageObj, stackBb]);

  return (
    <section
      aria-label="Interactive MTT Push Fold And ICM Bubble Simulator"
      style={{
        padding: 18,
        borderRadius: 8,
        background: '#06101F',
        border: '1px solid rgba(0, 212, 255, 0.36)',
        display: 'grid',
        gap: 14,
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <Award size={17} color="#00D4FF" aria-hidden="true" />
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#F8FAFC' }}>
            MTT Short-Stack Push/Fold &amp; ICM Simulator
          </h3>
        </div>

        <span
          style={{
            padding: '5px 10px',
            borderRadius: 6,
            background: zoneMeta.badgeBg,
            border: `1px solid ${zoneMeta.badgeBorder}`,
            color: zoneMeta.badgeColor,
            fontSize: 12,
            fontWeight: 800,
          }}
        >
          {zoneMeta.label}
        </span>
      </div>

      {/* Club Arena Felt Stage Header */}
      <div
        style={{
          padding: 14,
          borderRadius: 8,
          background: arenaTheme?.feltLayers
            ? `linear-gradient(rgba(4, 13, 24, 0.74), rgba(4, 13, 24, 0.82)), ${arenaTheme.feltLayers}`
            : '#0B1220',
          border: '1px solid rgba(56, 189, 248, 0.28)',
          display: 'grid',
          gap: 12,
        }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <span
              aria-hidden="true"
              style={{
                width: 26,
                height: 26,
                borderRadius: 6,
                background: arenaTheme?.dealerButton?.bg || '#F8FAFC',
                color: arenaTheme?.dealerButton?.color || '#040D18',
                border: '1px solid rgba(0, 212, 255, 0.7)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 12,
                fontWeight: 900,
              }}
            >
              D
            </span>
            <div>
              <div style={{ fontSize: 12, fontWeight: 800, color: '#BAE6FD', textTransform: 'uppercase' }}>
                {seatObj.label} Seat · {stackBb} BB Effective · {stageObj.pressureLabel}
              </div>
              <div style={{ fontSize: 12.5, color: '#CBD5E1' }}>
                {seatObj.playersBehind} {seatObj.playersBehind === 1 ? 'Player' : 'Players'} Left To Act · Bubble Factor {stageObj.factorText}
              </div>
            </div>
          </div>

          <div
            style={{
              padding: '6px 12px',
              borderRadius: 6,
              background: '#06101F',
              border: '1px solid rgba(0, 212, 255, 0.35)',
              textAlign: 'right',
            }}
          >
            <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>
              {stackBb <= 12 ? 'Approx. Nash Push %' : 'Approx. Active Range %'}
            </div>
            <strong style={{ fontSize: 20, fontWeight: 900, color: '#00D4FF' }}>
              {computed.adjustedPct}%
            </strong>
          </div>
        </div>

        {/* Range Push vs Fold Bar */}
        <div style={{ display: 'grid', gap: 6 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700 }}>
            <span style={{ color: '#86EFAC' }}>
              {stackBb <= 12 ? `Push / Shove: ${computed.adjustedPct}%` : `Playable Open / Shove: ${computed.adjustedPct}%`}
            </span>
            <span style={{ color: '#94A3B8' }}>
              Fold: {100 - computed.adjustedPct}%
              {computed.icmCutPct > 0 ? ` (Tightened -${computed.icmCutPct}% For ICM)` : ''}
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="Approximate Push Range Percentage"
            aria-valuenow={computed.adjustedPct}
            aria-valuemin={0}
            aria-valuemax={100}
            style={{
              height: 12,
              borderRadius: 6,
              background: 'rgba(15, 23, 42, 0.9)',
              border: '1px solid rgba(148, 163, 184, 0.25)',
              overflow: 'hidden',
              display: 'flex',
            }}
          >
            <div
              style={{
                width: `${computed.adjustedPct}%`,
                background: 'linear-gradient(90deg, #00D4FF 0%, #4ADE80 100%)',
                transition: 'width 0.2s ease',
              }}
            />
          </div>
        </div>
      </div>

      {/* Controls: Stack Depth Slider + Seat + Stage/ICM */}
      <div style={{ display: 'grid', gap: 12 }}>
        <div
          style={{
            padding: 12,
            borderRadius: 6,
            background: '#0B1220',
            border: '1px solid rgba(148, 163, 184, 0.2)',
            display: 'grid',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
            <label htmlFor="sp-mtt-stack-slider" style={{ color: '#CBD5E1', fontWeight: 700 }}>
              Effective Stack Depth (5 BB To 25 BB)
            </label>
            <strong style={{ color: '#00D4FF', fontSize: 14 }}>{stackBb} BB</strong>
          </div>
          <input
            id="sp-mtt-stack-slider"
            type="range"
            min={5}
            max={25}
            step={1}
            value={stackBb}
            onChange={(e) => setStackBb(Number(e.target.value))}
            style={{ width: '100%', accentColor: '#00D4FF', cursor: 'pointer' }}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#94A3B8' }}>
            <span>5 BB (Urgent Shove)</span>
            <span>12 BB (Push/Fold Cap)</span>
            <span>20 BB (Re-Shove)</span>
            <span>25 BB (Standard Open)</span>
          </div>
        </div>

        <div style={{ display: 'grid', gap: 6 }}>
          <span style={{ fontSize: 12, fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase' }}>
            Hero Seat Position
          </span>
          <div role="group" aria-label="Tournament Hero Seat" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {MTT_SEATS.map((s) => {
              const active = s.id === seatId;
              return (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSeatId(s.id)}
                  style={{
                    minHeight: 38,
                    minWidth: 58,
                    padding: '0 12px',
                    borderRadius: 6,
                    border: active ? '1px solid #00D4FF' : '1px solid rgba(148, 163, 184, 0.25)',
                    background: active ? 'rgba(0, 212, 255, 0.18)' : '#0B1220',
                    color: active ? '#00D4FF' : '#CBD5E1',
                    fontSize: 12.5,
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  {s.label}
                </button>
              );
            })}
          </div>
        </div>

        <div style={{ display: 'grid', gap: 6 }}>
          <span style={{ fontSize: 12, fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase' }}>
            Tournament Stage / ICM Pressure
          </span>
          <div role="group" aria-label="Tournament ICM Stage" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {MTT_ICM_STAGES.map((st) => {
              const active = st.id === stageId;
              return (
                <button
                  key={st.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setStageId(st.id)}
                  style={{
                    minHeight: 38,
                    padding: '0 12px',
                    borderRadius: 6,
                    border: active ? `1px solid ${st.accent}` : '1px solid rgba(148, 163, 184, 0.25)',
                    background: active ? 'rgba(0, 212, 255, 0.16)' : '#0B1220',
                    color: active ? '#F8FAFC' : '#CBD5E1',
                    fontSize: 12.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {st.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Threshold Example Hands */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
        <div
          style={{
            padding: 12,
            borderRadius: 6,
            background: 'rgba(74, 222, 128, 0.1)',
            border: '1px solid rgba(74, 222, 128, 0.36)',
            display: 'grid',
            gap: 4,
          }}
        >
          <span style={{ fontSize: 12, fontWeight: 800, color: '#86EFAC', textTransform: 'uppercase' }}>
            {stackBb <= 12 ? 'Profitable Threshold Shoves' : 'Profitable Threshold Opens / Jams'}
          </span>
          <strong style={{ fontSize: 13.5, color: '#F8FAFC', lineHeight: 1.45 }}>
            {computed.hands.borderlinePush}
          </strong>
        </div>

        <div
          style={{
            padding: 12,
            borderRadius: 6,
            background: 'rgba(248, 113, 113, 0.1)',
            border: '1px solid rgba(248, 113, 113, 0.36)',
            display: 'grid',
            gap: 4,
          }}
        >
          <span style={{ fontSize: 12, fontWeight: 800, color: '#FCA5A5', textTransform: 'uppercase' }}>
            Disciplined Folds Just Below Threshold
          </span>
          <strong style={{ fontSize: 13.5, color: '#F8FAFC', lineHeight: 1.45 }}>
            {computed.hands.justFold}
          </strong>
        </div>
      </div>

      {/* Plain-English Zone & ICM Takeaway */}
      <div
        role="status"
        aria-live="polite"
        style={{
          padding: 12,
          borderRadius: 6,
          background: '#0B1220',
          border: '1px solid rgba(56, 189, 248, 0.32)',
          display: 'grid',
          gap: 6,
          fontSize: 13,
          color: '#E2E8F0',
          lineHeight: 1.55,
        }}
      >
        <div>
          <strong style={{ color: '#00D4FF' }}>Stack Zone Plan ({zoneMeta.label}): </strong>
          <span>{zoneMeta.plan}</span>
        </div>
        <div>
          <strong style={{ color: '#86EFAC' }}>Plain-English ICM Takeaway: </strong>
          <span>{computed.icmTakeaway}</span>
        </div>
      </div>
    </section>
  );
}
