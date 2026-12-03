/**
 * Phase4Widgets.jsx
 * ===========================================================================
 * Lazy-loaded Phase 4 inline interactive sandboxes (Courses 4.1 - 4.4):
 *   - InlineBoardTextureClassifier
 *   - InlineTurnRiverDecisionTree
 * ===========================================================================
 */

import React, { useMemo, useState } from 'react';
import { GitBranch, Layers, Play } from 'lucide-react';
import Card from '../../Card';
import Chip from '../../Chip';
import {
  bluffBreakEven,
  minimumDefenseFrequency,
  pct,
  requiredEquity,
  stackToPot,
} from '../../../../lib/learn/pokerMath';
import { countLabel } from '../../../../lib/format/countLabel.mjs';
import { useClubArenaTableTheme } from '../../../../lib/academy/useClubArenaTableTheme';

/**
 * 9. Interactive Flop Board-Texture & SPR Strategy Sandbox (Phase 4, Courses 4.1 & 4.2)
 */
const CANONICAL_FLOP_TEXTURES = [
  {
    id: 'dry-rainbow',
    label: 'Dry Rainbow K-7-2r',
    textureClass: 'Dry & Disconnected',
    cards: [
      { rank: 'K', suit: 's' },
      { rank: '7', suit: 'd' },
      { rank: '2', suit: 'c' },
    ],
    cbetFreq: '75% - 85% (High Frequency)',
    sizing: '25% - 33% Pot (Small Range Bet)',
    multiway:
      'Cut C-Bet Frequency Nearly In Half Multiway. Check Back Weak Middle Pairs And Ace-High With Zero Backdoor Equity.',
    insight:
      'Preflop Raiser Holds Huge Nut And Range Advantage With Virtually No Draws Present, Making Small Range C-Bets Highly Profitable.',
  },
  {
    id: 'wet-connected',
    label: 'Wet Connected J-T-8 Two-Tone',
    textureClass: 'Wet & Coordinated',
    cards: [
      { rank: 'J', suit: 'h' },
      { rank: 'T', suit: 'h' },
      { rank: '8', suit: 'd' },
    ],
    cbetFreq: '30% - 40% (Selective & Polarized)',
    sizing: '66% - 75% Pot (Large Protection Bet)',
    multiway:
      'Check Almost All Single-Pair Hands Multiway; Bet Mainly Sets, Made Straights, And High-Equity Flush Plus Straight Combo Draws.',
    insight:
      'Callers Connect Heavily With Two Pairs, Straights, And Combo Draws. Checking Frequently Protects Your Medium-Strength Hands.',
  },
  {
    id: 'paired-board',
    label: 'Paired 8-8-3',
    textureClass: 'Paired & Static',
    cards: [
      { rank: '8', suit: 's' },
      { rank: '8', suit: 'c' },
      { rank: '3', suit: 'h' },
    ],
    cbetFreq: '70% - 80% (High Frequency)',
    sizing: '25% - 33% Pot (Small Equity-Denial Bet)',
    multiway:
      'Slow Down Rapidly If Called By Two Players - Multiway Callers On Paired Low Boards Hold Trips Or Sticky Pocket Pairs Much More Often.',
    insight:
      'Neither Player Flops An Eight Often, So Overpairs And High Cards Retain Strong Equity While Small Bets Fold Out Overcards.',
  },
  {
    id: 'monotone',
    label: 'Monotone Q-9-5 Spades',
    textureClass: 'Monotone (Single-Suit Board)',
    cards: [
      { rank: 'Q', suit: 's' },
      { rank: '9', suit: 's' },
      { rank: '5', suit: 's' },
    ],
    cbetFreq: '35% - 45% (Careful & Blocker-Driven)',
    sizing: '33% Pot (Small To Control Stack Commitment)',
    multiway:
      'Never Barrel Air Without The Ace Or King Of Spades Blocker. Check Back Bare Top Pair Without A Spade In Three-Way Pots.',
    insight:
      'Made Flushes Already Exist On The Flop. Use Small Sizing To Deny Free Cards Without Bloating The Pot Against Flushed Ranges.',
  },
  {
    id: 'ace-high',
    label: 'Ace-High A-6-2r',
    textureClass: 'Ace-High Static',
    cards: [
      { rank: 'A', suit: 'd' },
      { rank: '6', suit: 's' },
      { rank: '2', suit: 'h' },
    ],
    cbetFreq: '70% - 80% (High Frequency)',
    sizing: '25% - 33% Pot (Small Range C-Bet)',
    multiway:
      'Trim Pure Bluffs Multiway; Value-Bet Strong Top Pair (AT+) Confidently And Check Back Weak A4-A7 For Pot Control.',
    insight:
      'The Preflop Raiser Holds Far More Strong Aces (AK, AQ, AJ) Than A Cold-Caller, Making Small C-Bets Very Tough To Defend Against.',
  },
];

export function InlineBoardTextureClassifier() {
  const arenaTheme = useClubArenaTableTheme();
  const [selectedId, setSelectedId] = useState(CANONICAL_FLOP_TEXTURES[0].id);
  const [effectiveStack, setEffectiveStack] = useState(180);
  const [flopPot, setFlopPot] = useState(30);

  const active = useMemo(
    () => CANONICAL_FLOP_TEXTURES.find((t) => t.id === selectedId) || CANONICAL_FLOP_TEXTURES[0],
    [selectedId],
  );

  const spr = stackToPot(effectiveStack, Math.max(flopPot, 1));
  const sprZone =
    spr < 4
      ? {
          label: 'Low SPR (< 4) - Committed Zone',
          color: '#4ADE80',
          bg: 'rgba(74, 222, 128, 0.12)',
          border: 'rgba(74, 222, 128, 0.38)',
          guidance:
            'Top Pair Good Kicker And Overpairs Are Stack-Off Hands. Favor Clean Two-Street Value Bets And Do Not Fold Strong One-Pair Hands.',
        }
      : spr <= 9
        ? {
            label: 'Medium SPR (4 - 9) - Tactical Zone',
            color: '#00D4FF',
            bg: 'rgba(0, 212, 255, 0.12)',
            border: 'rgba(0, 212, 255, 0.38)',
            guidance:
              'Play Two Streets For Value With Strong One-Pair Hands And Save Full-Stack Commitment For Two Pair, Sets, Or Nutted Combo Draws.',
          }
        : {
            label: 'High SPR (> 9) - Deep-Stack Zone',
            color: '#60A5FA',
            bg: 'rgba(96, 165, 250, 0.12)',
            border: 'rgba(96, 165, 250, 0.38)',
            guidance:
              'Implied Odds Dominate Deep Stacked. One Pair Is Rarely Worth Playing For Stacks - Favor Sets, Straights, Nut Flushes, And Pot Control.',
          };

  return (
    <section
      aria-label="Interactive Flop Board-Texture And SPR Strategy Sandbox"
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
            Flop Board-Texture &amp; SPR Strategy Sandbox
          </h3>
        </div>
        <span
          style={{
            padding: '4px 10px',
            borderRadius: 6,
            background: sprZone.bg,
            border: `1px solid ${sprZone.border}`,
            color: sprZone.color,
            fontSize: 12,
            fontWeight: 800,
          }}
        >
          SPR {spr.toFixed(1)}
        </span>
      </div>

      {/* 5 Flop Texture Switcher */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {CANONICAL_FLOP_TEXTURES.map((tex) => {
          const selected = tex.id === active.id;
          return (
            <button
              key={tex.id}
              type="button"
              onClick={() => setSelectedId(tex.id)}
              aria-pressed={selected}
              style={{
                minHeight: 38,
                padding: '6px 12px',
                borderRadius: 6,
                border: selected ? '1px solid #00D4FF' : '1px solid rgba(148, 163, 184, 0.25)',
                background: selected ? 'rgba(0, 212, 255, 0.18)' : '#0B1220',
                color: selected ? '#00D4FF' : '#CBD5E1',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {tex.label}
            </button>
          );
        })}
      </div>

      {/* Board Cards + Texture Classification */}
      <div
        style={{
          padding: 14,
          borderRadius: 8,
          background: arenaTheme?.feltLayers
            ? `linear-gradient(rgba(4, 13, 24, 0.72), rgba(4, 13, 24, 0.78)), ${arenaTheme.feltLayers}`
            : '#0B1220',
          border: '1px solid rgba(56, 189, 248, 0.26)',
          display: 'flex',
          flexWrap: 'wrap',
          gap: 16,
          alignItems: 'center',
        }}
      >
        <div style={{ display: 'flex', gap: 8 }}>
          {active.cards.map((c) => (
            <Card key={`${active.id}-${c.rank}${c.suit}`} rank={c.rank} suit={c.suit} size="small" animate="none" />
          ))}
        </div>
        <div style={{ flex: '1 1 220px', display: 'grid', gap: 4 }}>
          <span style={{ fontSize: 12, fontWeight: 800, color: '#38BDF8', textTransform: 'uppercase' }}>
            {active.textureClass}
          </span>
          <strong style={{ fontSize: 15, color: '#F8FAFC' }}>{active.label}</strong>
          <span style={{ fontSize: 13, color: '#CBD5E1', lineHeight: 1.5 }}>{active.insight}</span>
        </div>
      </div>

      {/* Interactive SPR Sliders */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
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
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
            <label htmlFor="sp-spr-stack" style={{ color: '#CBD5E1', fontWeight: 700 }}>
              Effective Stack Behind
            </label>
            <strong style={{ color: '#00D4FF' }}>{countLabel(effectiveStack, 'Chip')}</strong>
          </div>
          <input
            id="sp-spr-stack"
            type="range"
            min={50}
            max={400}
            step={10}
            value={effectiveStack}
            onChange={(e) => setEffectiveStack(Number(e.target.value))}
            style={{ width: '100%', accentColor: '#00D4FF', cursor: 'pointer' }}
          />
        </div>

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
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
            <label htmlFor="sp-spr-pot" style={{ color: '#CBD5E1', fontWeight: 700 }}>
              Flop Pot Size
            </label>
            <strong style={{ color: '#38BDF8' }}>{countLabel(flopPot, 'Chip')}</strong>
          </div>
          <input
            id="sp-spr-pot"
            type="range"
            min={15}
            max={150}
            step={5}
            value={flopPot}
            onChange={(e) => setFlopPot(Number(e.target.value))}
            style={{ width: '100%', accentColor: '#38BDF8', cursor: 'pointer' }}
          />
        </div>
      </div>

      {/* Live Strategy Output Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
        <div style={{ padding: 12, borderRadius: 6, background: '#040D18', border: '1px solid rgba(0, 212, 255, 0.25)' }}>
          <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>C-Bet Frequency</div>
          <div style={{ fontSize: 14, fontWeight: 800, color: '#00D4FF', marginTop: 4 }}>{active.cbetFreq}</div>
        </div>
        <div style={{ padding: 12, borderRadius: 6, background: '#040D18', border: '1px solid rgba(56, 189, 248, 0.25)' }}>
          <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>Recommended Sizing</div>
          <div style={{ fontSize: 14, fontWeight: 800, color: '#BAE6FD', marginTop: 4 }}>{active.sizing}</div>
        </div>
        <div style={{ padding: 12, borderRadius: 6, background: sprZone.bg, border: `1px solid ${sprZone.border}` }}>
          <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>SPR Commitment Zone</div>
          <div style={{ fontSize: 14, fontWeight: 800, color: sprZone.color, marginTop: 4 }}>{sprZone.label}</div>
        </div>
      </div>

      {/* SPR & Multiway Adjustments */}
      <div style={{ display: 'grid', gap: 8 }}>
        <div
          style={{
            padding: 12,
            borderRadius: 6,
            background: sprZone.bg,
            border: `1px solid ${sprZone.border}`,
            fontSize: 13,
            color: '#E2E8F0',
            lineHeight: 1.55,
          }}
        >
          <strong style={{ color: sprZone.color }}>SPR {spr.toFixed(1)} Plan:</strong> {sprZone.guidance}
        </div>
        <div
          style={{
            padding: 12,
            borderRadius: 6,
            background: '#0B1220',
            border: '1px solid rgba(148, 163, 184, 0.22)',
            fontSize: 13,
            color: '#CBD5E1',
            lineHeight: 1.55,
          }}
        >
          <strong style={{ color: '#F8FAFC' }}>Multiway Adjustment:</strong> {active.multiway}
        </div>
      </div>
    </section>
  );
}

/**
 * 12. Interactive Turn & River Decision Matrix (Courses 4.3 & 4.4)
 */
const LATE_STREET_HAND_CLASSES = [
  {
    id: 'strong-value',
    label: 'Strong Value - Two Pair+',
    tag: 'Top Of Range',
    plans: {
      33: {
        turn: 'Fast-Play Raise For Value (3x-3.5x). Small Turn Bets Usually Represent Thin Value Or Draws - Build The Pot Now Before Action-Killing Rivers.',
        river: 'Raise For Clear Value. Opponents Betting 33% Pot On The River Often Hold Medium One-Pair Hands That Will Pay Off A Sized Raise.',
      },
      66: {
        turn: 'Raise On Wet Dynamic Boards To Charge Flush And Straight Draws; Mix Calls In Position On Bone-Dry Boards To Keep Bluffs In.',
        river: 'Raise Top Two Pair And Sets For Value; Call Vulnerable Bottom Two Pair When The Board Completes Straight Or Flush Draws.',
      },
      100: {
        turn: 'Never Fold Two Pair+. Call To Let Polarized Bluffs Fire Again On The River, Or Shove When Effective SPR Drops Below 2.',
        river: 'Call Pure Against Polarized Full-Pot Bets With Medium Two Pair; Raise Only Nutted Sets, Flushes, And Full Houses.',
      },
    },
  },
  {
    id: 'bluff-catcher',
    label: 'Medium Bluff-Catcher - Top Pair',
    tag: 'Showdown Value',
    plans: {
      33: {
        turn: 'Pure High-Frequency Call. Facing A 33% Pot Bet Requires Defending Most Of Your Range To Meet MDF - Folding Top Pair Here Is A Major Leak.',
        river: 'Mandatory Bluff-Catch Call. You Only Need To Win Around 1 In 5 Times Against A Small River Bet, Making Top Pair An Easy Call.',
      },
      66: {
        turn: 'Call Top Pair With Good Kickers And Backdoor Equity; Fold Weak Kickers When Multiway Or When Draws Complete Cleanly.',
        river: 'Check Blockers First: Call Top Pair When You Unblock Missed Flush And Straight Draws; Fold If You Hold The Missed-Draw Suits.',
      },
      100: {
        turn: 'Defend Selectively Near The Top Of Your One-Pair Range. Keep Strong Kickers That Beat Thin Value And Unblock Opponent Bluffs.',
        river: 'Strict Discipline Spot: Facing A Polarized Pot-Sized River Bet, Only Call Your Best Bluff-Catchers Unless Villain Over-Bluffs.',
      },
    },
  },
  {
    id: 'high-equity-draw',
    label: 'High-Equity Draw - Flush/OESD',
    tag: 'Semi-Bluff / Draw',
    plans: {
      33: {
        turn: 'Profitable Direct Call Or Semi-Bluff Raise. Cheap 33% Pricing Beats Even Single-Street Draw Odds, And Raising Applies Fold Equity.',
        river: 'If Hit: Raise For Thick Value. If Missed: Fold Almost Always Unless You Hold Nut-Blocker Cards Against A Capped Weak Range.',
      },
      66: {
        turn: 'Call Flush Draws (9+ Outs) With Implied Odds Or Semi-Bluff Raise Combo Draws (12+ Outs); Fold Bare 8-Out Draws Without Implied Odds.',
        river: 'If Hit: Raise Or Value-Jam Cleanly. If Missed: Snap Fold - Calling With High Card Facing A 66% River Barrel Burns Chips.',
      },
      100: {
        turn: 'Only Continue Combo Draws (12+ Outs) Or Nut Flush Draws With Overcards And Implied Odds; Fold Marginal Single Draws To Full-Pot Pressure.',
        river: 'If Hit: Call Or Raise Nuts Depending On Board Texture. If Missed: Pure Fold Immediately - Never Hero-Call A Busted Draw.',
      },
    },
  },
  {
    id: 'missed-air',
    label: 'Missed Air With Blockers',
    tag: 'Blocker Candidate',
    plans: {
      33: {
        turn: 'Selective Float In Position Only When Holding A Key Nut Blocker (Such As The Ace Of The Flush Suit) With A Planned River Bluff.',
        river: 'Occasional Polarized Bluff-Raise Candidate ONLY If Your Hand Blocks Villain Nut Value And Your Line Credibly Represents The Nuts.',
      },
      66: {
        turn: 'Fold Almost All Pure Air Facing A 66% Turn Barrel. Save Blocker Bluffs For Nodes Where Villain Checks And Caps Their Range.',
        river: 'Pure Fold Facing A 66% River Bet. Use Blocker Air To Fire Your Own Polarized River Bluff Only When Checked To.',
      },
      100: {
        turn: 'Snap Fold Immediately. Large Full-Pot Sizing Destroys Floating EV And Leaves No Room For Light Bluff-Raises.',
        river: 'Pure Fold Facing Polarized Full-Pot Bets. Keep Your Chips For High-Leverage Spots Where Fold Equity Actually Exists.',
      },
    },
  },
];

const LATE_STREET_SIZINGS = [
  { id: 33, label: '33% Pot', bet: 33, pot: 100 },
  { id: 66, label: '66% Pot', bet: 66, pot: 100 },
  { id: 100, label: '100% Pot', bet: 100, pot: 100 },
];

export function InlineTurnRiverDecisionTree() {
  const [handClassId, setHandClassId] = useState('bluff-catcher');
  const [sizingId, setSizingId] = useState(66);

  const activeHand =
    LATE_STREET_HAND_CLASSES.find((h) => h.id === handClassId) || LATE_STREET_HAND_CLASSES[1];
  const activeSizing =
    LATE_STREET_SIZINGS.find((s) => s.id === sizingId) || LATE_STREET_SIZINGS[1];

  const mdf = minimumDefenseFrequency(activeSizing.bet, activeSizing.pot);
  const alpha = bluffBreakEven(activeSizing.bet, activeSizing.pot);
  const potOdds = requiredEquity(activeSizing.bet, activeSizing.pot);
  const activePlan = activeHand.plans[activeSizing.id];

  return (
    <section
      aria-label="Interactive Turn And River Decision Matrix"
      style={{
        padding: 18,
        borderRadius: 8,
        background: '#06101F',
        border: '1px solid rgba(0, 212, 255, 0.34)',
        display: 'grid',
        gap: 14,
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <GitBranch size={16} color="#00D4FF" aria-hidden="true" />
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#F8FAFC' }}>
            Turn &amp; River Decision Matrix
          </h3>
        </div>

        {/* Facing Bet Sizing Toggle */}
        <div role="group" aria-label="Facing Bet Sizing" style={{ display: 'inline-flex', flexWrap: 'wrap', gap: 6 }}>
          {LATE_STREET_SIZINGS.map((sizing) => {
            const selected = sizing.id === activeSizing.id;
            return (
              <button
                key={sizing.id}
                type="button"
                aria-pressed={selected}
                onClick={() => setSizingId(sizing.id)}
                style={{
                  minHeight: 36,
                  padding: '0 12px',
                  borderRadius: 6,
                  border: selected ? '1px solid #00D4FF' : '1px solid rgba(148, 163, 184, 0.25)',
                  background: selected ? 'rgba(0, 212, 255, 0.18)' : '#0B1220',
                  color: selected ? '#00D4FF' : '#CBD5E1',
                  fontSize: 12,
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {sizing.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 4 Hand Class Selector Buttons */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: 8 }}>
        {LATE_STREET_HAND_CLASSES.map((cls) => {
          const selected = cls.id === activeHand.id;
          return (
            <button
              key={cls.id}
              type="button"
              aria-pressed={selected}
              onClick={() => setHandClassId(cls.id)}
              style={{
                minHeight: 46,
                padding: '8px 12px',
                borderRadius: 6,
                border: selected ? '1px solid #38BDF8' : '1px solid rgba(148, 163, 184, 0.24)',
                background: selected ? 'rgba(56, 189, 248, 0.18)' : '#0B1220',
                color: selected ? '#BAE6FD' : '#CBD5E1',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              {cls.label}
            </button>
          );
        })}
      </div>

      {/* Live Computed MDF, Alpha & Pot Odds Readouts */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))', gap: 10 }}>
        <div
          style={{
            padding: 12,
            borderRadius: 6,
            background: 'rgba(0, 212, 255, 0.08)',
            border: '1px solid rgba(0, 212, 255, 0.28)',
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 700, color: '#94A3B8' }}>Minimum Defense (MDF)</div>
          <div style={{ fontSize: 20, fontWeight: 900, color: '#00D4FF', marginTop: 4 }}>{pct(mdf, 1)}</div>
          <div style={{ fontSize: 12, color: '#CBD5E1', marginTop: 2 }}>
            Defend Vs {activeSizing.label} Bet
          </div>
        </div>

        <div
          style={{
            padding: 12,
            borderRadius: 6,
            background: 'rgba(56, 189, 248, 0.08)',
            border: '1px solid rgba(56, 189, 248, 0.28)',
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 700, color: '#94A3B8' }}>Bluff Break-Even (Alpha)</div>
          <div style={{ fontSize: 20, fontWeight: 900, color: '#38BDF8', marginTop: 4 }}>{pct(alpha, 1)}</div>
          <div style={{ fontSize: 12, color: '#CBD5E1', marginTop: 2 }}>
            Fold Rate Bluffs Need
          </div>
        </div>

        <div
          style={{
            padding: 12,
            borderRadius: 6,
            background: 'rgba(96, 165, 250, 0.08)',
            border: '1px solid rgba(96, 165, 250, 0.28)',
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 700, color: '#94A3B8' }}>Call Pot Odds Needed</div>
          <div style={{ fontSize: 20, fontWeight: 900, color: '#F8FAFC', marginTop: 4 }}>{pct(potOdds, 1)}</div>
          <div style={{ fontSize: 12, color: '#CBD5E1', marginTop: 2 }}>
            Equity To Break Even
          </div>
        </div>
      </div>

      {/* Turn & River Action Plan Cards */}
      <div
        role="status"
        aria-live="polite"
        style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 10 }}
      >
        <div
          style={{
            padding: 14,
            borderRadius: 6,
            background: '#0B1220',
            border: '1px solid rgba(0, 212, 255, 0.3)',
            display: 'grid',
            gap: 6,
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 800, color: '#00D4FF', textTransform: 'uppercase' }}>
            Turn Action Plan ({activeSizing.label})
          </div>
          <div style={{ fontSize: 13, color: '#E2E8F0', lineHeight: 1.55 }}>{activePlan.turn}</div>
        </div>

        <div
          style={{
            padding: 14,
            borderRadius: 6,
            background: 'rgba(74, 222, 128, 0.09)',
            border: '1px solid rgba(74, 222, 128, 0.36)',
            display: 'grid',
            gap: 6,
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 800, color: '#4ADE80', textTransform: 'uppercase' }}>
            River Action Plan ({activeSizing.label})
          </div>
          <div style={{ fontSize: 13, color: '#F8FAFC', lineHeight: 1.55 }}>{activePlan.river}</div>
        </div>
      </div>
    </section>
  );
}
