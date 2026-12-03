/**
 * Phase3Widgets.jsx
 * ===========================================================================
 * Lazy-loaded Phase 3 inline interactive sandboxes (Courses 3.1 - 3.4):
 *   - InlinePotOddsSandbox
 *   - InlineMatchupVisualizer
 * ===========================================================================
 */

import React, { useMemo, useState } from 'react';
import { ArrowRight, Calculator, Swords } from 'lucide-react';
import Card from '../../Card';
import Chip from '../../Chip';
import {
  hitByRiver,
  hitOnRiver,
  pct,
  requiredEquity,
  ruleOfFour,
  ruleOfTwo,
} from '../../../../lib/learn/pokerMath';
import { computeMatchupMathInsights } from '../../../../lib/seo/matchupMathInsights.mjs';
import { countLabel } from '../../../../lib/format/countLabel.mjs';
import { useClubArenaTableTheme } from '../../../../lib/academy/useClubArenaTableTheme';

/**
 * 2. Interactive Pot Odds & Rule Of 4 And 2 Sandbox
 */
const DRAW_PRESETS = [
  { label: 'Set (2)', outs: 2 },
  { label: 'Gutshot (4)', outs: 4 },
  { label: 'OESD (8)', outs: 8 },
  { label: 'Flush (9)', outs: 9 },
  { label: 'Combo (15)', outs: 15 },
];

export function InlinePotOddsSandbox() {
  const [outs, setOuts] = useState(9);
  const [potSize, setPotSize] = useState(100);
  const [facingBet, setFacingBet] = useState(50);
  const [street, setStreet] = useState('flop');

  const breakEven = requiredEquity(facingBet, potSize);
  const exactEquity = street === 'flop' ? hitByRiver(outs) : hitOnRiver(outs);
  const shortcutEquity = street === 'flop' ? ruleOfFour(outs) : ruleOfTwo(outs);
  const isPlusEv = exactEquity >= breakEven;
  const edgePct = (exactEquity - breakEven) * 100;
  const oddsRatio = ((potSize + facingBet) / Math.max(facingBet, 1)).toFixed(2);

  return (
    <section
      aria-label="Interactive Pot Odds Sandbox"
      style={{
        padding: 18,
        borderRadius: 8,
        background: '#06101F',
        border: '1px solid rgba(0, 212, 255, 0.34)',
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
          <Calculator size={16} color="#00D4FF" aria-hidden="true" />
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#F8FAFC' }}>
            Interactive Pot Odds &amp; Rule Of 4 And 2 Sandbox
          </h3>
        </div>

        <div style={{ display: 'inline-flex', gap: 6 }}>
          <button
            type="button"
            onClick={() => setStreet('flop')}
            aria-pressed={street === 'flop'}
            style={{
              minHeight: 36,
              padding: '0 12px',
              borderRadius: 6,
              border: street === 'flop' ? '1px solid #00D4FF' : '1px solid rgba(148, 163, 184, 0.25)',
              background: street === 'flop' ? 'rgba(0, 212, 255, 0.18)' : 'rgba(15, 23, 42, 0.72)',
              color: street === 'flop' ? '#00D4FF' : '#CBD5E1',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Flop (Rule Of 4)
          </button>
          <button
            type="button"
            onClick={() => setStreet('turn')}
            aria-pressed={street === 'turn'}
            style={{
              minHeight: 36,
              padding: '0 12px',
              borderRadius: 6,
              border: street === 'turn' ? '1px solid #00D4FF' : '1px solid rgba(148, 163, 184, 0.25)',
              background: street === 'turn' ? 'rgba(0, 212, 255, 0.18)' : 'rgba(15, 23, 42, 0.72)',
              color: street === 'turn' ? '#00D4FF' : '#CBD5E1',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Turn (Rule Of 2)
          </button>
        </div>
      </div>

      {/* Quick Draw Presets */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {DRAW_PRESETS.map((preset) => {
          const selected = outs === preset.outs;
          return (
            <button
              key={preset.label}
              type="button"
              onClick={() => setOuts(preset.outs)}
              style={{
                minHeight: 34,
                padding: '0 10px',
                borderRadius: 6,
                border: selected ? '1px solid #38BDF8' : '1px solid rgba(148, 163, 184, 0.22)',
                background: selected ? 'rgba(56, 189, 248, 0.16)' : 'rgba(15, 23, 42, 0.65)',
                color: selected ? '#BAE6FD' : '#CBD5E1',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      {/* Sliders */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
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
            <label htmlFor="sp-pot-odds-outs" style={{ color: '#CBD5E1', fontWeight: 700 }}>
              Clean Outs
            </label>
            <strong style={{ color: '#00D4FF' }}>{countLabel(outs, 'Out')}</strong>
          </div>
          <input
            id="sp-pot-odds-outs"
            type="range"
            min={2}
            max={15}
            step={1}
            value={outs}
            onChange={(e) => setOuts(Number(e.target.value))}
            style={{ width: '100%', accentColor: '#00D4FF', cursor: 'pointer' }}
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
            <label htmlFor="sp-pot-odds-pot" style={{ color: '#CBD5E1', fontWeight: 700 }}>
              Pot Size
            </label>
            <strong style={{ color: '#38BDF8' }}>{countLabel(potSize, 'Chip')}</strong>
          </div>
          <input
            id="sp-pot-odds-pot"
            type="range"
            min={20}
            max={300}
            step={10}
            value={potSize}
            onChange={(e) => setPotSize(Number(e.target.value))}
            style={{ width: '100%', accentColor: '#38BDF8', cursor: 'pointer' }}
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
            <label htmlFor="sp-pot-odds-bet" style={{ color: '#CBD5E1', fontWeight: 700 }}>
              Facing Bet
            </label>
            <strong style={{ color: '#60A5FA' }}>{countLabel(facingBet, 'Chip')}</strong>
          </div>
          <input
            id="sp-pot-odds-bet"
            type="range"
            min={10}
            max={200}
            step={5}
            value={facingBet}
            onChange={(e) => setFacingBet(Number(e.target.value))}
            style={{ width: '100%', accentColor: '#60A5FA', cursor: 'pointer' }}
          />
        </div>
      </div>

      {/* Live Math Readouts */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
        <div
          style={{
            padding: 12,
            borderRadius: 6,
            background: 'rgba(0, 212, 255, 0.08)',
            border: '1px solid rgba(0, 212, 255, 0.25)',
          }}
        >
          <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>
            Rule Of {street === 'flop' ? '4' : '2'} Shortcut
          </div>
          <div style={{ fontSize: 20, fontWeight: 900, color: '#00D4FF', marginTop: 4 }}>
            {pct(shortcutEquity, 1)}
          </div>
          <div style={{ fontSize: 12, color: '#CBD5E1', marginTop: 2 }}>
            {outs} X {street === 'flop' ? '4' : '2'} Mental Estimate
          </div>
        </div>

        <div
          style={{
            padding: 12,
            borderRadius: 6,
            background: 'rgba(56, 189, 248, 0.08)',
            border: '1px solid rgba(56, 189, 248, 0.25)',
          }}
        >
          <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>Exact Deck Math</div>
          <div style={{ fontSize: 20, fontWeight: 900, color: '#38BDF8', marginTop: 4 }}>
            {pct(exactEquity, 1)}
          </div>
          <div style={{ fontSize: 12, color: '#CBD5E1', marginTop: 2 }}>
            {street === 'flop' ? 'Hit By River (2 Cards)' : 'Hit On River (1 Card)'}
          </div>
        </div>

        <div
          style={{
            padding: 12,
            borderRadius: 6,
            background: 'rgba(96, 165, 250, 0.08)',
            border: '1px solid rgba(96, 165, 250, 0.25)',
          }}
        >
          <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>Break-Even Pot Odds</div>
          <div style={{ fontSize: 20, fontWeight: 900, color: '#F8FAFC', marginTop: 4 }}>
            {pct(breakEven, 1)}
          </div>
          <div style={{ fontSize: 12, color: '#CBD5E1', marginTop: 2 }}>
            {oddsRatio}:1 Pot Price
          </div>
        </div>
      </div>

      {/* Verdict Banner */}
      <div
        role="status"
        aria-live="polite"
        style={{
          padding: '12px 14px',
          borderRadius: 6,
          background: isPlusEv ? 'rgba(74, 222, 128, 0.14)' : 'rgba(248, 113, 113, 0.14)',
          border: isPlusEv ? '1px solid #4ADE80' : '1px solid #F87171',
          color: isPlusEv ? '#86EFAC' : '#FCA5A5',
          fontSize: 13.5,
          fontWeight: 800,
          lineHeight: 1.5,
        }}
      >
        {isPlusEv
          ? `CALL (+EV) - Your ${pct(exactEquity, 1)} Exact Equity Beats The ${pct(breakEven, 1)} Break-Even Threshold By +${edgePct.toFixed(1)}%.`
          : `FOLD (-EV) - Your ${pct(exactEquity, 1)} Exact Equity Falls Short Of The ${pct(breakEven, 1)} Break-Even Threshold By ${Math.abs(edgePct).toFixed(1)}% (Needs Implied Odds To Continue).`}
      </div>
    </section>
  );
}

/**
 * 3. Interactive Beginner Head-To-Head Matchup Visualizer
 */
const CLASSIC_MATCHUPS = [
  {
    id: 'aa-vs-kk',
    shortLabel: 'AA vs KK',
    tag: 'Cooler',
    cardsA: [
      { rank: 'A', suit: 's' },
      { rank: 'A', suit: 'h' },
    ],
    cardsB: [
      { rank: 'K', suit: 's' },
      { rank: 'K', suit: 'd' },
    ],
    matchup: {
      handA: 'AA',
      handB: 'KK',
      equityA: 82.18,
      equityB: 17.82,
      winA: 81.95,
      winB: 17.59,
      tie: 0.46,
      category: 'Overpair Vs Underpair',
      game: 'nlhe',
    },
    lessonNote:
      'Pocket Aces Crush Pocket Kings Better Than 4.5-To-1. Kings Must Spike One Of Two Remaining Kings Or Backdoor A Straight Or Flush.',
  },
  {
    id: 'aks-vs-22',
    shortLabel: 'AKs vs 22',
    tag: 'Classic Coin Flip',
    cardsA: [
      { rank: 'A', suit: 's' },
      { rank: 'K', suit: 's' },
    ],
    cardsB: [
      { rank: '2', suit: 'h' },
      { rank: '2', suit: 'd' },
    ],
    matchup: {
      handA: 'AKs',
      handB: '22',
      equityA: 50.09,
      equityB: 49.91,
      winA: 49.77,
      winB: 49.6,
      tie: 0.63,
      category: 'Classic Coin Flip',
      game: 'nlhe',
    },
    lessonNote:
      'Six Live Overcards, Flush Equity, And Counterfeit Two-Pair Boards Make AKs A True 50/50 Race Against Pocket Deuces.',
  },
  {
    id: 'ako-vs-a5o',
    shortLabel: 'AKo vs A5o',
    tag: 'Kicker Domination',
    cardsA: [
      { rank: 'A', suit: 's' },
      { rank: 'K', suit: 'd' },
    ],
    cardsB: [
      { rank: 'A', suit: 'h' },
      { rank: '5', suit: 'c' },
    ],
    matchup: {
      handA: 'AKo',
      handB: 'A5o',
      equityA: 73.53,
      equityB: 26.47,
      winA: 71.15,
      winB: 24.1,
      tie: 4.75,
      category: 'Kicker Domination',
      game: 'nlhe',
    },
    lessonNote:
      'Why Domination Destroys Weak Aces: When An Ace Hits The Flop, A5o Loses A Big Pot To The Stronger King Kicker And Only Has 3 Clean Five Outs.',
  },
  {
    id: 'qq-vs-jts',
    shortLabel: 'QQ vs JTs',
    tag: 'Overpair Vs Suited Connectors',
    cardsA: [
      { rank: 'Q', suit: 's' },
      { rank: 'Q', suit: 'h' },
    ],
    cardsB: [
      { rank: 'J', suit: 'd' },
      { rank: 'T', suit: 'd' },
    ],
    matchup: {
      handA: 'QQ',
      handB: 'JTs',
      equityA: 81.14,
      equityB: 18.86,
      winA: 80.96,
      winB: 18.68,
      tie: 0.36,
      category: 'Overpair Vs Suited Connectors',
      game: 'nlhe',
    },
    lessonNote:
      'Pocket Queens Block Two Straight Cards (Queens) And Dominate Both Jack And Ten Pairs, Holding Over 81% Raw Preflop Equity.',
  },
  {
    id: 'kk-vs-ax',
    shortLabel: 'KK vs Ax',
    tag: 'Overcard Sweat',
    cardsA: [
      { rank: 'K', suit: 's' },
      { rank: 'K', suit: 'h' },
    ],
    cardsB: [
      { rank: 'A', suit: 'd' },
      { rank: '5', suit: 'd' },
    ],
    matchup: {
      handA: 'KK',
      handB: 'A5s',
      equityA: 66.49,
      equityB: 33.51,
      winA: 66.3,
      winB: 33.31,
      tie: 0.39,
      category: 'Overpair Vs Overcard',
      game: 'nlhe',
    },
    lessonNote:
      'Even With An Ace Overcard And Suited Wheel Outs, Pocket Kings Remain A 2-To-1 Favorite Before The Flop.',
  },
];

export function InlineMatchupVisualizer() {
  const arenaTheme = useClubArenaTableTheme();
  const [selectedId, setSelectedId] = useState('ako-vs-a5o');

  const active = useMemo(
    () => CLASSIC_MATCHUPS.find((item) => item.id === selectedId) || CLASSIC_MATCHUPS[0],
    [selectedId],
  );

  const insights = useMemo(() => computeMatchupMathInsights(active.matchup), [active]);

  return (
    <section
      aria-label="Interactive Matchup Equity Visualizer"
      style={{
        padding: 18,
        borderRadius: 8,
        background: '#06101F',
        border: '1px solid rgba(56, 189, 248, 0.34)',
        display: 'grid',
        gap: 14,
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <Swords size={16} color="#00D4FF" aria-hidden="true" />
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#F8FAFC' }}>
            Classic Preflop Matchup Visualizer
          </h3>
        </div>
        {insights && (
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
            {insights.edgeClassification}
          </span>
        )}
      </div>

      {/* Matchup Switcher */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {CLASSIC_MATCHUPS.map((item) => {
          const isSelected = item.id === active.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSelectedId(item.id)}
              aria-pressed={isSelected}
              style={{
                minHeight: 38,
                padding: '6px 12px',
                borderRadius: 6,
                border: isSelected ? '1px solid #00D4FF' : '1px solid rgba(148, 163, 184, 0.25)',
                background: isSelected ? 'rgba(0, 212, 255, 0.18)' : '#0B1220',
                color: isSelected ? '#00D4FF' : '#CBD5E1',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                gap: 2,
              }}
            >
              <span>{item.shortLabel}</span>
              <span style={{ fontSize: 12, color: isSelected ? '#BAE6FD' : '#94A3B8', fontWeight: 600 }}>
                {item.tag}
              </span>
            </button>
          );
        })}
      </div>

      {/* Cards Head-To-Head */}
      <div
        style={{
          padding: 14,
          borderRadius: 8,
          background: arenaTheme?.feltLayers
            ? `linear-gradient(rgba(4, 13, 24, 0.72), rgba(4, 13, 24, 0.78)), ${arenaTheme.feltLayers}`
            : '#0B1220',
          border: '1px solid rgba(148, 163, 184, 0.2)',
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
            gap: 14,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ display: 'flex', gap: 6 }}>
              {active.cardsA.map((c, idx) => (
                <Card key={`a-${idx}`} rank={c.rank} suit={c.suit} size="small" animate="none" />
              ))}
            </div>
            <div>
              <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>Favorite Hand</div>
              <strong style={{ fontSize: 16, color: '#00D4FF' }}>{active.matchup.handA}</strong>
              <div style={{ fontSize: 13, fontWeight: 800, color: '#4ADE80' }}>
                {active.matchup.equityA.toFixed(1)}% Equity
              </div>
            </div>
          </div>

          <div
            style={{
              padding: '4px 10px',
              borderRadius: 6,
              background: 'rgba(148, 163, 184, 0.14)',
              color: '#E2E8F0',
              fontSize: 12,
              fontWeight: 800,
            }}
          >
            VS
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>Underdog Hand</div>
              <strong style={{ fontSize: 16, color: '#F87171' }}>{active.matchup.handB}</strong>
              <div style={{ fontSize: 13, fontWeight: 800, color: '#FCA5A5' }}>
                {active.matchup.equityB.toFixed(1)}% Equity
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              {active.cardsB.map((c, idx) => (
                <Card key={`b-${idx}`} rank={c.rank} suit={c.suit} size="small" animate="none" />
              ))}
            </div>
          </div>
        </div>

        {/* Horizontal Equity Bar */}
        <div style={{ display: 'grid', gap: 6 }}>
          <div
            style={{
              height: 22,
              borderRadius: 6,
              overflow: 'hidden',
              display: 'flex',
              border: '1px solid rgba(148, 163, 184, 0.25)',
              background: '#040D18',
            }}
            role="img"
            aria-label={`${active.matchup.handA} ${active.matchup.equityA.toFixed(1)}% versus ${active.matchup.handB} ${active.matchup.equityB.toFixed(1)}%`}
          >
            <div
              style={{
                width: `${active.matchup.equityA}%`,
                background: 'linear-gradient(90deg, #00D4FF 0%, #38BDF8 100%)',
                color: '#040D18',
                fontSize: 12,
                fontWeight: 900,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {active.matchup.equityA.toFixed(1)}%
            </div>
            <div
              style={{
                width: `${active.matchup.equityB}%`,
                background: 'linear-gradient(90deg, #3B82F6 0%, #F87171 100%)',
                color: '#FFFFFF',
                fontSize: 12,
                fontWeight: 900,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {active.matchup.equityB.toFixed(1)}%
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#94A3B8' }}>
            <span>Win: {active.matchup.winA.toFixed(1)}%</span>
            <span>Chop / Tie: {active.matchup.tie.toFixed(1)}%</span>
            <span>Win: {active.matchup.winB.toFixed(1)}%</span>
          </div>
        </div>

        {/* Computed Quantitative Insights */}
        {insights && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
            <div style={{ padding: 10, borderRadius: 6, background: '#040D18', border: '1px solid rgba(148,163,184,0.16)' }}>
              <div style={{ fontSize: 12, color: '#94A3B8' }}>100BB Net EV Edge</div>
              <strong style={{ fontSize: 14, color: '#4ADE80' }}>+{insights.netEv100BB} BB</strong>
            </div>
            <div style={{ padding: 10, borderRadius: 6, background: '#040D18', border: '1px solid rgba(148,163,184,0.16)' }}>
              <div style={{ fontSize: 12, color: '#94A3B8' }}>Underdog Crack Rate</div>
              <strong style={{ fontSize: 14, color: '#FCA5A5' }}>{insights.underdogCrackRate}</strong>
            </div>
            <div style={{ padding: 10, borderRadius: 6, background: '#040D18', border: '1px solid rgba(148,163,184,0.16)' }}>
              <div style={{ fontSize: 12, color: '#94A3B8' }}>Underdog Break-Even Odds</div>
              <strong style={{ fontSize: 14, color: '#38BDF8' }}>{insights.breakEvenRatioB}</strong>
            </div>
          </div>
        )}

        <div
          style={{
            padding: 12,
            borderRadius: 6,
            background: 'rgba(0, 212, 255, 0.08)',
            border: '1px solid rgba(0, 212, 255, 0.24)',
            fontSize: 13,
            color: '#E2E8F0',
            lineHeight: 1.55,
          }}
        >
          <strong style={{ color: '#00D4FF' }}>Domination &amp; Equity Takeaway:</strong> {active.lessonNote}
        </div>

        {insights?.stackDepthPlaybook?.[2] && (
          <div style={{ fontSize: 12.5, color: '#CBD5E1', lineHeight: 1.5, display: 'flex', alignItems: 'flex-start', gap: 6 }}>
            <ArrowRight size={14} color="#38BDF8" style={{ flexShrink: 0, marginTop: 3 }} aria-hidden="true" />
            <span>
              <strong style={{ color: '#F8FAFC' }}>100BB Deep Note:</strong> {insights.stackDepthPlaybook[2].underdogPlan}
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
