/**
 * AcademyInlineWidgets.jsx
 * ===========================================================================
 * Interactive visual learning widgets embedded inside Zero-To-Hero Academy
 * micro-lessons across all 5 Phases:
 *   1. SvgOvalPokerTable            - Responsive 6-Max / 9-Max oval SVG diagram
 *   2. InlinePotOddsSandbox         - Live sliders powered by pokerMath.js
 *   3. InlineMatchupVisualizer      - 5 classic matchups powered by matchupMathInsights.mjs
 *   4. InlineVarianceSimulator      - Deterministic 100-session play-credit variance curve
 *   5. InlineHandRankingsExplorer   - Interactive 10-hand rankings ladder + Kicker proof
 *   6. InlineBetSizingSimulator     - Legal minimum-raise, pot builder & short all-in rule
 *   7. InlineVerbalActionSimulator  - Say It First live casino verbal-vs-silent comparator
 *   8. InlineFirstCasinoWalkthrough - 5-step first live poker room walkthrough
 *   9. InlineBoardTextureClassifier - 5 canonical flop textures + live SPR strategy sandbox
 *  10. InlineExploitAndPloWidget    - 4-archetype exploit matrix & PLO 2+3 hand checker
 *  11. InlinePositionRangeHeatStrip - 6-Max seat-by-seat opening range & advantage explorer
 *  12. InlineTurnRiverDecisionTree  - Turn/River hand class & MDF/Alpha decision matrix
 *  13. InlineTiltResetTimer         - 60-Second 4-4-4-4 box-breathing & honest tilt check
 *  14. InlineMttPushFoldWidget      - Interactive MTT Push/Fold & ICM Bubble simulator
 * ===========================================================================
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Award,
  Building2,
  Calculator,
  CheckCircle2,
  Coins,
  Compass,
  GitBranch,
  Layers,
  MessageSquare,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Swords,
  Target,
  Wind,
  XCircle,
} from 'lucide-react';
import Card from './AcademyLessonCard';
import PracticeLanguage from './PracticeLanguage';
import SandboxPokerTable from '../../sandbox/SandboxPokerTable';
import styles from './AcademyLesson.module.css';
import Chip from '../Chip';
import {
  bluffBreakEven,
  hitByRiver,
  hitOnRiver,
  minimumDefenseFrequency,
  pct,
  requiredEquity,
  riskOfRuin,
  ruleOfFour,
  ruleOfTwo,
  stackToPot,
} from '../../../lib/learn/pokerMath';
import { computeMatchupMathInsights, formatSigned } from '../../../lib/seo/matchupMathInsights.mjs';
import { countLabel } from '../../../lib/format/countLabel.mjs';
import { resolveAcademyDeckStyle, useAcademyPrefs } from '../../../lib/academy/academyPrefs';
import { useClubArenaTableTheme } from '../../../lib/academy/useClubArenaTableTheme';

const SIX_MAX_SEATS = ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
// Keep the public component name used by authored lessons and older offline packs.
export function SvgOvalPokerTable({
  seats = SIX_MAX_SEATS,
  lang,
  highlightSeats = [],
  buttonSeat = 'BTN',
  activeSeat,
  caption,
  label,
  showPostflopArrows = false,
}) {
  const [prefs] = useAcademyPrefs();
  const spanish = (lang || prefs.courseLang) === 'es';
  const arenaTheme = useClubArenaTableTheme();
  const resolvedDeckStyle = resolveAcademyDeckStyle(prefs);
  const [postflop, setPostflop] = useState(showPostflopArrows);
  const [turnIndex, setTurnIndex] = useState(0);
  const positions = seats.length > 1 ? seats : SIX_MAX_SEATS;
  const buttonIndex = Math.max(0, positions.indexOf(buttonSeat));
  const clockwise = [...positions.slice(buttonIndex), ...positions.slice(0, buttonIndex)];
  const firstIndex = postflop ? 1 : (clockwise.indexOf('BB') + 1) % clockwise.length;
  const turn = (firstIndex + turnIndex) % clockwise.length;
  const actor = turn === 0 ? 'hero' : 'villain_' + (turn - 1);
  return (
    <section className={styles.content} aria-label={label || (spanish ? 'Orden De Acción En La Mesa' : 'Action order at the table')}>
      <strong>{label || (spanish ? 'Sigue La Acción' : 'Follow the Action')}</strong>
      <div className={styles.controls} role="group" aria-label={spanish ? 'Ronda De Apuestas' : 'Betting round'}>
        {(spanish ? ['Antes Del Flop', 'Después Del Flop'] : ['Before the Flop', 'After the Flop']).map((name, idx) => (
          <button key={name} type="button" className="sd-button" aria-pressed={Number(postflop) === idx}
            onClick={() => { setPostflop(Boolean(idx)); setTurnIndex(0); }}>
            {name}
          </button>
        ))}
      </div>
      <SandboxPokerTable readOnly simpleMode heroPosition={clockwise[0]} heroStack={100}
        heroCards={['As', 'Kd']} communityCards={postflop ? ['8s', '5h', '2c'] : []}
        street={postflop ? 'flop' : 'preflop'} pot={postflop ? clockwise.length : 1.5}
        villains={clockwise.slice(1).map(position => ({ position, stack: 100, archetype: { name: 'Player' } }))}
        activeActorKey={actor}
        deckStyle={resolvedDeckStyle}
        tableSkinId={arenaTheme?.tableId}
        roomBgId={arenaTheme?.backgroundId}
        cardBackId={arenaTheme?.cardsId}
        dealerButtonId={arenaTheme?.buttonId} />
      <p aria-live="polite" style={{ margin: 0 }}>
        {spanish ? (turnIndex === 0 ? 'Actúa Primero' : 'Actúa Después') : (turnIndex === 0 ? 'First to act' : 'Next to act')}: <strong>{clockwise[turn]}</strong>.
        {' '}{spanish ? 'El Turno Avanza En El Sentido De Las Agujas Del Reloj.' : 'Action Moves Clockwise Around The Table.'}
      </p>
      <button type="button" className="sd-button" onClick={() => setTurnIndex((turnIndex + 1) % clockwise.length)}>
        {turnIndex === clockwise.length - 1 ? (spanish ? 'Repetir El Orden' : 'Replay the Order') : (spanish ? 'Mostrar El Siguiente Asiento' : 'Show the Next Seat')}
      </button>
      {(activeSeat || highlightSeats.length > 0) && <small>{spanish ? 'Asientos En Este Ejemplo:' : 'Seats In This Example:'} {highlightSeats.length ? highlightSeats.join(', ') : activeSeat}.</small>}
      {caption && <p style={{ margin: 0 }}>{caption}</p>}
    </section>
  );
}

/**
 * 2. Interactive Pot Odds & Rule Of 4 And 2 Sandbox
 */
const DRAW_PRESETS = [
  { label: 'Set draw (2)', outs: 2 },
  { label: 'Gutshot draw (4)', outs: 4 },
  { label: 'Open-ended draw (8)', outs: 8 },
  { label: 'Flush draw (9)', outs: 9 },
  { label: 'Combo draw (15)', outs: 15 },
];

export function InlinePotOddsSandbox({ lang = 'en' } = {}) {
  const [outs, setOuts] = useState(9);
  const [potSize, setPotSize] = useState(100);
  const [facingBet, setFacingBet] = useState(50);
  const [street, setStreet] = useState('flop');

  const breakEven = requiredEquity(facingBet, potSize);
  const exactEquity = street === 'flop' ? hitByRiver(outs) : hitOnRiver(outs);
  const shortcutEquity = street === 'flop' ? ruleOfFour(outs) : ruleOfTwo(outs);
  const isBreakEven = Math.abs(exactEquity - breakEven) < Number.EPSILON;
  const isPlusEv = exactEquity > breakEven;
  const edgePct = (exactEquity - breakEven) * 100;
  // Preserve a nonzero margin when ordinary one-decimal display would
  // show a tie. All slider positions are distinguishable at five places.
  const digits = isBreakEven ? 1 : [1, 2, 3, 4, 5].find(n =>
    Number(Math.abs(edgePct).toFixed(n)) > 0 && pct(exactEquity, n) !== pct(breakEven, n)
  ) || 5;
  const margin = Math.abs(edgePct).toFixed(digits);
  const difference = `${margin} Percentage ${Number(margin) === 1 ? 'Point' : 'Points'}`;
  const oddsRatio = ((potSize + facingBet) / Math.max(facingBet, 1)).toFixed(2);

  return (
    <PracticeLanguage lang={lang}><section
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
      <p>Assume No More Betting Or Fees. You See The River And Win Exactly When You Hit A Clean Out.</p>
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
              minHeight: 44,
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
              minHeight: 44,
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
                minHeight: 44,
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
            {pct(exactEquity, digits)}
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
            {pct(breakEven, digits)}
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
          background: isBreakEven ? 'rgba(56, 189, 248, 0.14)' : isPlusEv ? 'rgba(244, 248, 255, 0.14)' : 'rgba(248, 113, 113, 0.14)',
          border: isBreakEven ? '1px solid #38BDF8' : isPlusEv ? '1px solid #F4F8FF' : '1px solid #F87171',
          color: isBreakEven ? '#BAE6FD' : isPlusEv ? '#F4F8FF' : '#FCA5A5',
          fontSize: 13.5,
          fontWeight: 800,
          lineHeight: 1.5,
        }}
      >
        {isBreakEven
          ? 'BREAK EVEN (0 EV). Calling and folding have the same expected value under these assumptions.'
          : isPlusEv
          ? `CALL (+EV) - Your ${pct(exactEquity, digits)} Exact Equity Beats The ${pct(breakEven, digits)} Break-Even Threshold By ${difference}.`
          : `FOLD (Call Is -EV) - Your ${pct(exactEquity, digits)} Exact Equity Falls Short Of The ${pct(breakEven, digits)} Break-Even Threshold By ${difference}.`}
      </div>
    </section></PracticeLanguage>
  );
}

/**
 * 3. Interactive Beginner Head-To-Head Matchup Visualizer
 */
// Count every one of the 1,712,304 boards for the exact suits shown. Split ties equally.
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
      equityA: 81.94605,
      equityB: 18.05395,
      winA: 81.714696,
      winB: 17.822595,
      tie: 0.46271,
      category: 'Overpair Vs Underpair',
      game: 'nlhe',
    },
    lessonNote:
      'Aces Start Ahead. A King Can Give Kings A Set, But The Rest Of The Board Still Matters.',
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
      equityA: 50.084243,
      equityB: 49.915757,
      winA: 49.769609,
      winB: 49.601122,
      tie: 0.629269,
      category: 'Classic Coin Flip',
      game: 'nlhe',
    },
    lessonNote:
      'Three Aces And Three Kings Can Pair Your Hand. Flushes, Straights And Shared Pairs Also Affect This Near Coin Flip.',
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
      equityA: 72.236939,
      equityB: 27.763061,
      winA: 69.900205,
      winB: 25.426326,
      tie: 4.673469,
      category: 'Kicker Domination',
      game: 'nlhe',
    },
    lessonNote:
      'On An Ace-Seven-Two Rainbow Flop, Both Players Pair The Ace. The King Kicker Leads. A Five On The Turn Would Put Ace-Five Ahead.',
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
      equityA: 81.114773,
      equityB: 18.885227,
      winA: 80.934051,
      winB: 18.704506,
      tie: 0.361443,
      category: 'Overpair Vs Suited Connectors',
      game: 'nlhe',
    },
    lessonNote:
      'Queens Start Ahead And Remove Two Queens That Jack-Ten Could Use In A Straight. The Suited Cards Can Still Make A Flush.',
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
      equityA: 66.380795,
      equityB: 33.619205,
      winA: 66.182816,
      winB: 33.421227,
      tie: 0.395958,
      category: 'Overpair Vs Overcard',
      game: 'nlhe',
    },
    lessonNote:
      'Kings Have About Twice The Equity Of Ace-Five Suited. An Ace, A Flush Or A Straight Can Change The Lead.',
  },
];

export function InlineMatchupVisualizer({ lang = 'en' } = {}) {
  const [prefs] = useAcademyPrefs();
  const resolvedDeckStyle = resolveAcademyDeckStyle(prefs);
  const [selectedId, setSelectedId] = useState('ako-vs-a5o');

  const active = useMemo(
    () => CLASSIC_MATCHUPS.find((item) => item.id === selectedId) || CLASSIC_MATCHUPS[0],
    [selectedId],
  );

  const insights = useMemo(() => computeMatchupMathInsights(active.matchup), [active]);

  return (
    <PracticeLanguage lang={lang}><section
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
                minHeight: 44,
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
          background: '#0B1C30',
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
                <Card lang={lang}
                  key={`a-${idx}`}
                  rank={c.rank}
                  suit={c.suit}
                  size="small"
                  animate="none"
                  fourColorDeck={prefs.fourColorDeck}
                  colorBlindDeck={prefs.colorBlindDeck}
                  deckStyle={resolvedDeckStyle}
                />
              ))}
            </div>
            <div>
              <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>Favorite Hand</div>
              <strong style={{ fontSize: 16, color: '#00D4FF' }}>{active.matchup.handA}</strong>
              <div style={{ fontSize: 13, fontWeight: 800, color: '#F4F8FF' }}>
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
                <Card lang={lang}
                  key={`b-${idx}`}
                  rank={c.rank}
                  suit={c.suit}
                  size="small"
                  animate="none"
                  fourColorDeck={prefs.fourColorDeck}
                  colorBlindDeck={prefs.colorBlindDeck}
                  deckStyle={resolvedDeckStyle}
                />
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
                color: '#06101F',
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
              <div style={{ fontSize: 12, color: '#94A3B8' }}>Net EV In A 100 BB Pot</div>
              <strong style={{ fontSize: 14, color: insights.netEv100BB < 0 ? '#F87171' : '#F4F8FF' }}>{formatSigned(insights.netEv100BB)} BB</strong>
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

        {insights && (
          <div style={{ fontSize: 12.5, color: '#CBD5E1', lineHeight: 1.5, display: 'flex', alignItems: 'flex-start', gap: 6 }}>
            <ArrowRight size={14} color="#38BDF8" style={{ flexShrink: 0, marginTop: 3 }} aria-hidden="true" />
            <span>
              <strong style={{ color: '#F8FAFC' }}>All-In Equity And Stack Depth:</strong>{' '}<span>With 50 BB Each In A 100 BB Pot And No Fees, The Net EV Shown Is For The First Hand. Deeper Stacks Change How Much You Risk, But The Same Two Hands Keep The Same Preflop All-In Equity.</span>
            </span>
          </div>
        )}
      </div>
    </section></PracticeLanguage>
  );
}

/**
 * 4. Deterministic 100-Session Play-Credit Educational Variance Simulator
 */
function signedBuyIns(value) {
  const amount = Math.abs(value).toFixed(1);
  return `${value < 0 ? '-' : '+'}${amount} ${Number(amount) === 1 ? 'Buy-In' : 'Buy-Ins'}`;
}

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

export function InlineVarianceSimulator({ lang = 'en' } = {}) {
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
  const lineColor = sim.actualEnd >= 0 ? '#F4F8FF' : '#F87171';

  return (
    <PracticeLanguage lang={lang}><section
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
            minHeight: 44,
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
            <strong style={{ color: '#F4F8FF' }}>+{winRate} BB/100</strong>
          </div>
          <input
            id="sp-var-winrate"
            type="range"
            min={2}
            max={10}
            step={1}
            value={winRate}
            onChange={(e) => setWinRate(Number(e.target.value))}
            style={{ width: '100%', accentColor: '#F4F8FF', cursor: 'pointer' }}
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
            <strong style={{ color: survivedBankroll ? '#00D4FF' : '#FCA5A5' }}>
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
          <strong style={{ fontSize: 15, color: sim.actualEnd >= 0 ? '#F4F8FF' : '#F87171' }}>
            {signedBuyIns(sim.actualEnd)}
          </strong>
        </div>
        <div style={{ padding: 10, borderRadius: 6, background: '#0B1220', border: '1px solid rgba(148,163,184,0.18)' }}>
          <div style={{ fontSize: 12, color: '#94A3B8' }}>Max Peak-To-Trough</div>
          <strong style={{ fontSize: 15, color: '#FCA5A5' }}>
            {signedBuyIns(-sim.maxDownswing)}
          </strong>
        </div>
        <div style={{ padding: 10, borderRadius: 6, background: '#0B1220', border: '1px solid rgba(148,163,184,0.18)' }}>
          <div style={{ fontSize: 12, color: '#94A3B8' }}>Expected EV Line</div>
          <strong style={{ fontSize: 15, color: '#38BDF8' }}>
            {signedBuyIns(sim.expectedEnd)}
          </strong>
        </div>
        <div style={{ padding: 10, borderRadius: 6, background: '#0B1220', border: '1px solid rgba(148,163,184,0.18)' }}>
          <div style={{ fontSize: 12, color: '#94A3B8' }}>Diffusion Risk Of Ruin</div>
          <strong style={{ fontSize: 15, color: rorFraction <= 0.05 ? '#F4F8FF' : '#F87171' }}>
            {pct(rorFraction, 1)}
          </strong>
        </div>
      </div>

      {/* Compare the opening bankroll with the lowest cumulative result, not the peak-to-trough drawdown. */}
      <div
        style={{
          padding: 12,
          borderRadius: 6,
          background: survivedBankroll ? 'rgba(244, 248, 255, 0.1)' : 'rgba(248, 113, 113, 0.1)',
          border: survivedBankroll ? '1px solid rgba(244, 248, 255, 0.35)' : '1px solid rgba(248, 113, 113, 0.35)',
          fontSize: 13,
          color: '#E2E8F0',
          lineHeight: 1.55,
        }}
      >
        <strong style={{ color: survivedBankroll ? '#F4F8FF' : '#FCA5A5' }}>
          Simulated Bankroll ({countLabel(bankrollBuyIns, 'Buy-In')} Selected):
        </strong>{' '}
        {survivedBankroll
          ? `The starting ${countLabel(bankrollBuyIns, 'Buy-In')} lasted through this simulation. The largest drop from a peak was ${sim.maxDownswing.toFixed(1)} buy-ins. A different run could exhaust your chips.`
          : `The starting ${countLabel(bankrollBuyIns, 'Buy-In')} ran out in this simulation. The largest drop from a peak was ${sim.maxDownswing.toFixed(1)} buy-ins. The graph continues to show the model only.`}
      </div>
    </section></PracticeLanguage>
  );
}

/**
 * 5. Interactive 10-Hand Rankings Ladder & Kicker Tie-Breaker Proof (Phase 1, Course 1.2)
 */
const HAND_RANKINGS_LADDER = [
  {
    rank: 1,
    name: 'Royal Flush',
    odds: '1 in 649,740',
    pctChance: '0.000154%',
    cards: [
      { rank: 'A', suit: 's' },
      { rank: 'K', suit: 's' },
      { rank: 'Q', suit: 's' },
      { rank: 'J', suit: 's' },
      { rank: 'T', suit: 's' },
    ],
    beats: 'Every Other Hand In Poker (Straight Flush And Below)',
    losesTo: 'Nothing - Unbeatable (Can Only Split With Another Royal Flush)',
    note: 'Ten through ace of one suit. In Hold’em, suits have equal rank.',
  },
  {
    rank: 2,
    name: 'Straight Flush',
    odds: '1 in 72,193',
    pctChance: '0.00139%',
    cards: [
      { rank: '9', suit: 'h' },
      { rank: '8', suit: 'h' },
      { rank: '7', suit: 'h' },
      { rank: '6', suit: 'h' },
      { rank: '5', suit: 'h' },
    ],
    beats: 'Four Of A Kind, Full House, Flush, And Below',
    losesTo: 'Higher Straight Flush Or Royal Flush',
    note: 'Five Sequential Cards Of The Same Suit. Ranked By Its Highest Card (A-2-3-4-5 Is A 5-High Straight Flush).',
  },
  {
    rank: 3,
    name: 'Four Of A Kind',
    odds: '1 in 4,165',
    pctChance: '0.024%',
    cards: [
      { rank: 'K', suit: 'd' },
      { rank: 'K', suit: 'c' },
      { rank: 'K', suit: 's' },
      { rank: 'K', suit: 'h' },
      { rank: '9', suit: 's' },
    ],
    beats: 'Full House, Flush, Straight, And Below',
    losesTo: 'Higher quads, the same quads with a better kicker, or a straight flush',
    note: 'All Four Suits Of The Same Rank Plus One Kicker. If Four Of A Kind Is On The Board, The Highest Fifth Card Wins.',
  },
  {
    rank: 4,
    name: 'Full House',
    odds: '1 in 694',
    pctChance: '0.144%',
    cards: [
      { rank: 'Q', suit: 'h' },
      { rank: 'Q', suit: 'd' },
      { rank: 'Q', suit: 'c' },
      { rank: '7', suit: 's' },
      { rank: '7', suit: 'h' },
    ],
    beats: 'Flush, Straight, Three Of A Kind, And Below',
    losesTo: 'A higher full house, four of a kind or a straight flush',
    note: 'Three Of One Rank Plus Two Of Another. Ranked First By The Three-Of-A-Kind Rank, Then By The Pair Rank.',
  },
  {
    rank: 5,
    name: 'Flush',
    odds: '1 in 509',
    pctChance: '0.197%',
    cards: [
      { rank: 'A', suit: 'd' },
      { rank: 'J', suit: 'd' },
      { rank: '9', suit: 'd' },
      { rank: '6', suit: 'd' },
      { rank: '3', suit: 'd' },
    ],
    beats: 'Straight, Three Of A Kind, Two Pair, And Below',
    losesTo: 'A higher flush, full house or better',
    note: 'Five cards of one suit that do not form a straight flush. Compare ranks from highest to lowest.',
  },
  {
    rank: 6,
    name: 'Straight',
    odds: '1 in 255',
    pctChance: '0.392%',
    cards: [
      { rank: 'T', suit: 'c' },
      { rank: '9', suit: 'd' },
      { rank: '8', suit: 'h' },
      { rank: '7', suit: 's' },
      { rank: '6', suit: 'c' },
    ],
    beats: 'Three Of A Kind, Two Pair, One Pair, High Card',
    losesTo: 'Higher Straight, Flush, Or Better',
    note: 'Five Consecutive Ranks Of Mixed Suits. Ace Plays High (A-K-Q-J-T) Or Low (5-4-3-2-A), Never Wrap-Around.',
  },
  {
    rank: 7,
    name: 'Three Of A Kind',
    odds: '1 in 47',
    pctChance: '2.11%',
    cards: [
      { rank: 'J', suit: 's' },
      { rank: 'J', suit: 'h' },
      { rank: 'J', suit: 'd' },
      { rank: 'A', suit: 'c' },
      { rank: '5', suit: 's' },
    ],
    beats: 'Two Pair, One Pair, And High Card',
    losesTo: 'Higher trips, the same trips with better kickers, or a straight or better',
    note: 'Three cards of one rank and two different kickers. A pocket pair plus one matching board card makes a set. One hole card plus a matching board pair makes trips.',
  },
  {
    rank: 8,
    name: 'Two Pair',
    odds: '1 in 21',
    pctChance: '4.75%',
    cards: [
      { rank: 'A', suit: 'h' },
      { rank: 'A', suit: 'c' },
      { rank: '8', suit: 'd' },
      { rank: '8', suit: 's' },
      { rank: 'K', suit: 'h' },
    ],
    beats: 'Lower Two Pair, One Pair, And High Card',
    losesTo: 'Higher two pair, the same two pair with a better kicker, or three of a kind or better',
    note: 'Two Distinct Pairs Plus One Deciding Kicker. Compare Highest Pair First, Then Lower Pair, Then The Fifth-Card Kicker.',
  },
  {
    rank: 9,
    name: 'One Pair',
    odds: '1 in 2.37',
    pctChance: '42.3%',
    cards: [
      { rank: 'T', suit: 's' },
      { rank: 'T', suit: 'h' },
      { rank: 'A', suit: 'd' },
      { rank: 'Q', suit: 'c' },
      { rank: '4', suit: 's' },
    ],
    beats: 'Lower One Pair And High Card',
    losesTo: 'A higher pair, the same pair with better kickers, or two pair or better',
    note: 'Two cards of one rank and three different kickers. If the pairs tie, compare kickers in descending order.',
  },
  {
    rank: 10,
    name: 'High Card',
    odds: '1 in 2.0',
    pctChance: '50.1%',
    cards: [
      { rank: 'A', suit: 'c' },
      { rank: 'K', suit: 'd' },
      { rank: '9', suit: 's' },
      { rank: '6', suit: 'h' },
      { rank: '2', suit: 'c' },
    ],
    beats: 'Lower High-Card Hands',
    losesTo: 'A stronger high-card hand or any pair or better',
    note: 'No Pair, Straight, Or Flush. The Highest Single Card Wins, Followed By Each Remaining Kicker In Descending Order.',
  },
];

const KICKER_PROOF_HERO = [
  { rank: 'A', suit: 'h', plays: true },
  { rank: 'K', suit: 'd', plays: true },
];
const KICKER_PROOF_VILLAIN = [
  { rank: 'A', suit: 's', plays: true },
  { rank: 'J', suit: 's', plays: true },
];
const KICKER_PROOF_BOARD = [
  { rank: 'A', suit: 'c', plays: true },
  { rank: '8', suit: 'd', plays: true },
  { rank: '8', suit: 's', plays: true },
  { rank: '4', suit: 'c', plays: false },
  { rank: '2', suit: 'h', plays: false },
];

export function InlineHandRankingsExplorer({ lang = 'en' } = {}) {
  const [prefs] = useAcademyPrefs();
  const resolvedDeckStyle = resolveAcademyDeckStyle(prefs);
  const [selectedRank, setSelectedRank] = useState(1);
  const [showKickerProof, setShowKickerProof] = useState(false);

  const active = useMemo(
    () => HAND_RANKINGS_LADDER.find((item) => item.rank === selectedRank) || HAND_RANKINGS_LADDER[0],
    [selectedRank],
  );

  return (
    <PracticeLanguage lang={lang}><section
      aria-label="Interactive 10-Hand Rankings Ladder"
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
          <Award size={16} color="#00D4FF" aria-hidden="true" />
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#F8FAFC' }}>
            Interactive 10-Hand Rankings Ladder
          </h3>
        </div>

        <button
          type="button"
          onClick={() => setShowKickerProof((prev) => !prev)}
          aria-pressed={showKickerProof}
          style={{
            minHeight: 44,
            padding: '0 12px',
            borderRadius: 6,
            border: showKickerProof ? '1px solid #F4F8FF' : '1px solid rgba(0, 212, 255, 0.35)',
            background: showKickerProof ? 'rgba(244, 248, 255, 0.18)' : 'rgba(0, 212, 255, 0.12)',
            color: showKickerProof ? '#F4F8FF' : '#BAE6FD',
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          {showKickerProof ? 'Hide Kicker & Tie-Breaker Proof' : 'Kicker & Tie-Breaker Proof'}
        </button>
      </div>

      {/* 10-Rank Selector Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: 6 }}>
        {HAND_RANKINGS_LADDER.map((item) => {
          const isSelected = item.rank === active.rank;
          return (
            <button
              key={item.rank}
              type="button"
              onClick={() => setSelectedRank(item.rank)}
              aria-pressed={isSelected}
              style={{
                minHeight: 44,
                padding: '6px 10px',
                borderRadius: 6,
                border: isSelected ? '1px solid #00D4FF' : '1px solid rgba(148, 163, 184, 0.24)',
                background: isSelected ? 'rgba(0, 212, 255, 0.18)' : '#0B1220',
                color: isSelected ? '#F8FAFC' : '#CBD5E1',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 6,
                textAlign: 'left',
              }}
            >
              <span>
                #{item.rank} {item.name}
              </span>
            </button>
          );
        })}
      </div>

      {/* Selected Hand Detail Panel */}
      <div
        style={{
          padding: 14,
          borderRadius: 8,
          background: '#0B1220',
          border: '1px solid rgba(56, 189, 248, 0.28)',
          display: 'grid',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#38BDF8', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Rank #{active.rank} Of 10
            </div>
            <div style={{ fontSize: 18, fontWeight: 900, color: '#F8FAFC' }}>{active.name}</div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <span
              style={{
                padding: '4px 10px',
                borderRadius: 6,
                background: 'rgba(0, 212, 255, 0.14)',
                border: '1px solid rgba(0, 212, 255, 0.32)',
                color: '#00D4FF',
                fontSize: 12,
                fontWeight: 800,
              }}
            >
              Rarity: {active.odds}
            </span>
            <span
              style={{
                padding: '4px 10px',
                borderRadius: 6,
                background: 'rgba(56, 189, 248, 0.12)',
                border: '1px solid rgba(56, 189, 248, 0.28)',
                color: '#BAE6FD',
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              5-Card Freq: {active.pctChance}
            </span>
          </div>
        </div>

        {/* 5-Card Visual Example */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          {active.cards.map((c, idx) => (
            <Card lang={lang}
              key={`${active.rank}-${c.rank}${c.suit}-${idx}`}
              rank={c.rank}
              suit={c.suit}
              size="small"
              animate="none"
              fourColorDeck={prefs.fourColorDeck}
              colorBlindDeck={prefs.colorBlindDeck}
              deckStyle={resolvedDeckStyle}
            />
          ))}
        </div>

        {/* Beats / Loses To Callouts */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
          <div
            style={{
              padding: 12,
              borderRadius: 6,
              background: 'rgba(244, 248, 255, 0.1)',
              border: '1px solid rgba(244, 248, 255, 0.35)',
              display: 'grid',
              gap: 4,
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 800, color: '#F4F8FF', textTransform: 'uppercase' }}>
              Beats
            </div>
            <div style={{ fontSize: 13, color: '#E2E8F0', lineHeight: 1.5 }}>{active.beats}</div>
          </div>

          <div
            style={{
              padding: 12,
              borderRadius: 6,
              background: 'rgba(248, 113, 113, 0.1)',
              border: '1px solid rgba(248, 113, 113, 0.35)',
              display: 'grid',
              gap: 4,
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 800, color: '#F87171', textTransform: 'uppercase' }}>
              Loses To
            </div>
            <div style={{ fontSize: 13, color: '#E2E8F0', lineHeight: 1.5 }}>{active.losesTo}</div>
          </div>
        </div>

        <div style={{ fontSize: 13, color: '#CBD5E1', lineHeight: 1.55 }}>{active.note}</div>
      </div>

      {/* Toggleable Kicker & Tie-Breaker Proof */}
      {showKickerProof && (
        <div
          style={{
            padding: 14,
            borderRadius: 8,
            background: '#040D18',
            border: '1px solid rgba(244, 248, 255, 0.42)',
            display: 'grid',
            gap: 12,
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 800, color: '#F4F8FF', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            Kicker &amp; Tie-Breaker Proof - Best 5-Card Rule In Action
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center' }}>
            <div style={{ display: 'grid', gap: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 800, color: '#F4F8FF' }}>Hero (Ah Kd) - Wins</span>
              <div style={{ display: 'flex', gap: 6 }}>
                {KICKER_PROOF_HERO.map((c) => (
                  <Card lang={lang}
                    key={`kp-h-${c.rank}${c.suit}`}
                    rank={c.rank}
                    suit={c.suit}
                    size="small"
                    animate="none"
                    highlighted
                    fourColorDeck={prefs.fourColorDeck}
                    colorBlindDeck={prefs.colorBlindDeck}
                    deckStyle={resolvedDeckStyle}
                  />
                ))}
              </div>
            </div>

            <div style={{ display: 'grid', gap: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 800, color: '#00D4FF' }}>Community Board (Ac 8d 8s 4c 2h)</span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {KICKER_PROOF_BOARD.map((c) => (
                  <Card lang={lang}
                    key={`kp-b-${c.rank}${c.suit}`}
                    rank={c.rank}
                    suit={c.suit}
                    size="small"
                    animate="none"
                    highlighted={c.plays}
                    dimmed={!c.plays}
                    fourColorDeck={prefs.fourColorDeck}
                    colorBlindDeck={prefs.colorBlindDeck}
                    deckStyle={resolvedDeckStyle}
                  />
                ))}
              </div>
            </div>

            <div style={{ display: 'grid', gap: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 800, color: '#FCA5A5' }}>Opponent (As Js) - Loses</span>
              <div style={{ display: 'flex', gap: 6 }}>
                {KICKER_PROOF_VILLAIN.map((c) => (
                  <Card lang={lang}
                    key={`kp-v-${c.rank}${c.suit}`}
                    rank={c.rank}
                    suit={c.suit}
                    size="small"
                    animate="none"
                    fourColorDeck={prefs.fourColorDeck}
                    colorBlindDeck={prefs.colorBlindDeck}
                    deckStyle={resolvedDeckStyle}
                  />
                ))}
              </div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
            <div style={{ padding: 10, borderRadius: 6, background: 'rgba(244, 248, 255, 0.1)', border: '1px solid rgba(244, 248, 255, 0.3)' }}>
              <strong style={{ fontSize: 13, color: '#F4F8FF', display: 'block' }}>Hero Best 5 Cards: Ah - Ac - 8d - 8s - Kd</strong>
              <span style={{ fontSize: 12.5, color: '#E2E8F0' }}>Two Pair (Aces And Eights) With King Kicker.</span>
            </div>
            <div style={{ padding: 10, borderRadius: 6, background: 'rgba(248, 113, 113, 0.1)', border: '1px solid rgba(248, 113, 113, 0.3)' }}>
              <strong style={{ fontSize: 13, color: '#FCA5A5', display: 'block' }}>Opponent Best 5 Cards: As - Ac - 8d - 8s - Js</strong>
              <span style={{ fontSize: 12.5, color: '#E2E8F0' }}>Two Pair (Aces And Eights) With Jack Kicker.</span>
            </div>
          </div>

          <div style={{ fontSize: 12.5, color: '#CBD5E1', lineHeight: 1.55 }}>
            Both Players Share Two Pair (Aces And Eights), So The 5th Card Breaks The Tie. Hero King Kicker Beats Opponent Jack Kicker, And The Board 4c And 2h Do Not Play.
          </div>
        </div>
      )}
    </section></PracticeLanguage>
  );
}

/**
 * 6. Interactive Legal Minimum-Raise & Pot-Builder Sandbox (Phase 1, Course 1.3)
 */
const BLIND_PRESETS = [
  { id: '1-2', label: '1 / 2 Chips', sb: 1, bb: 2 },
  { id: '1-3', label: '1 / 3 Chips', sb: 1, bb: 3 },
  { id: '2-5', label: '2 / 5 Chips', sb: 2, bb: 5 },
];

function breakDownChipStack(amount) {
  let remaining = Math.max(0, Math.round(amount));
  const denoms = [
    { denomination: 100, label: '100 Black Chip' },
    { denomination: 25, label: '25 Green Chip' },
    { denomination: 5, label: '5 Red Chip' },
    { denomination: 1, label: '1 White Chip' },
  ];
  const result = [];
  for (const item of denoms) {
    const count = Math.floor(remaining / item.denomination);
    if (count > 0) {
      result.push({ ...item, count });
      remaining -= count * item.denomination;
    }
  }
  return result;
}

export function InlineBetSizingSimulator({ lang = 'en' } = {}) {
  const [blindId, setBlindId] = useState('1-2');
  const [facingBet, setFacingBet] = useState(20);
  const [yourRaise, setYourRaise] = useState(60);

  const blinds = useMemo(
    () => BLIND_PRESETS.find((b) => b.id === blindId) || BLIND_PRESETS[0],
    [blindId],
  );

  const minLegalRaiseTo = facingBet + (facingBet - blinds.bb);
  const isLegalRaise = yourRaise >= minLegalRaiseTo;
  const effectiveRaise = isLegalRaise ? yourRaise : minLegalRaiseTo;
  const raiseIncrement = Math.max(effectiveRaise - facingBet, blinds.bb);
  const minLegalReRaise = effectiveRaise + raiseIncrement;
  const newPotSize = blinds.sb + blinds.bb + facingBet + effectiveRaise;
  const shortAllInExample = effectiveRaise + Math.max(1, Math.floor(raiseIncrement / 2));
  const chipBreakdown = useMemo(() => breakDownChipStack(effectiveRaise), [effectiveRaise]);

  return (
    <PracticeLanguage lang={lang}><section
      aria-label="Interactive Legal Minimum-Raise And Pot-Builder Sandbox"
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
          <Coins size={16} color="#00D4FF" aria-hidden="true" />
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#F8FAFC' }}>
            Legal Minimum-Raise &amp; Pot-Builder Sandbox
          </h3>
        </div>

        {/* Blind Presets */}
        <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
          {BLIND_PRESETS.map((preset) => {
            const selected = preset.id === blindId;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => setBlindId(preset.id)}
                aria-pressed={selected}
                style={{
                  minHeight: 44,
                  padding: '0 12px',
                  borderRadius: 6,
                  border: selected ? '1px solid #00D4FF' : '1px solid rgba(148, 163, 184, 0.26)',
                  background: selected ? 'rgba(0, 212, 255, 0.18)' : '#0B1220',
                  color: selected ? '#00D4FF' : '#CBD5E1',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Blinds {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      <p style={{fontSize:13, color:'#CBD5E1'}}>
        You And The Opener Are Outside The Blinds. No Antes Or Calls.
      </p>
      {/* Sliders */}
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
            <label htmlFor="sp-bet-sim-facing" style={{ color: '#CBD5E1', fontWeight: 700 }}>
              Preflop Open To
            </label>
            <strong style={{ color: '#38BDF8' }}>{facingBet} Chips</strong>
          </div>
          <input
            id="sp-bet-sim-facing"
            type="range"
            min={10}
            max={100}
            step={5}
            value={facingBet}
            onChange={(e) => setFacingBet(Number(e.target.value))}
            style={{ width: '100%', accentColor: '#38BDF8', cursor: 'pointer' }}
          />
          <div style={{ fontSize: 12, color: '#94A3B8' }}>
            Minimum Legal Raise Over {facingBet} Chips: <strong style={{ color: '#BAE6FD' }}>{minLegalRaiseTo} Chips</strong>
          </div>
        </div>

        <div
          style={{
            padding: 12,
            borderRadius: 6,
            background: '#0B1220',
            border: isLegalRaise ? '1px solid rgba(148, 163, 184, 0.2)' : '1px solid #F87171',
            display: 'grid',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
            <label htmlFor="sp-bet-sim-raise" style={{ color: '#CBD5E1', fontWeight: 700 }}>
              Your Raise (Total To)
            </label>
            <strong style={{ color: isLegalRaise ? '#F4F8FF' : '#F87171' }}>{yourRaise} Chips</strong>
          </div>
          <input
            id="sp-bet-sim-raise"
            type="range"
            min={15}
            max={250}
            step={1}
            value={yourRaise}
            onChange={(e) => setYourRaise(Number(e.target.value))}
            style={{ width: '100%', accentColor: isLegalRaise ? '#F4F8FF' : '#F87171', cursor: 'pointer' }}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: 12 }}>
            <span style={{ color: isLegalRaise ? '#F4F8FF' : '#FCA5A5' }}>
              {isLegalRaise ? `Legal Raise (+${raiseIncrement} Chips Increment)` : `Below Min Legal Raise (${minLegalRaiseTo} Chips)`}
            </span>
            {!isLegalRaise && (
              <button
                type="button"
                onClick={() => setYourRaise(minLegalRaiseTo)}
                style={{
                  minHeight: 44,
                  padding: '0 8px',
                  borderRadius: 4,
                  border: '1px solid #00D4FF',
                  background: 'rgba(0, 212, 255, 0.16)',
                  color: '#00D4FF',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Snap To {minLegalRaiseTo} Chips
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Live Output Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10 }}>
        <div style={{ padding: 12, borderRadius: 6, background: 'rgba(0, 212, 255, 0.08)', border: '1px solid rgba(0, 212, 255, 0.28)' }}>
          <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>Raise Increment</div>
          <div style={{ fontSize: 20, fontWeight: 900, color: '#00D4FF', marginTop: 4 }}>{raiseIncrement} Chips</div>
          <div style={{ fontSize: 12, color: '#CBD5E1', marginTop: 2 }}>
            {effectiveRaise} - {facingBet} Chips
          </div>
        </div>

        <div style={{ padding: 12, borderRadius: 6, background: 'rgba(244, 248, 255, 0.08)', border: '1px solid rgba(244, 248, 255, 0.28)' }}>
          <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>Minimum Legal Re-Raise</div>
          <div style={{ fontSize: 20, fontWeight: 900, color: '#F4F8FF', marginTop: 4 }}>{minLegalReRaise} Chips</div>
          <div style={{ fontSize: 12, color: '#CBD5E1', marginTop: 2 }}>
            {effectiveRaise} + {raiseIncrement} Chips Increment
          </div>
        </div>

        <div style={{ padding: 12, borderRadius: 6, background: 'rgba(56, 189, 248, 0.08)', border: '1px solid rgba(56, 189, 248, 0.28)' }}>
          <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>New Pot Size</div>
          <div style={{ fontSize: 20, fontWeight: 900, color: '#F8FAFC', marginTop: 4 }}>{newPotSize} Chips</div>
          <div style={{ fontSize: 12, color: '#CBD5E1', marginTop: 2 }}>
            Blinds ({blinds.sb + blinds.bb}) + {facingBet} + {effectiveRaise} Chips
          </div>
        </div>
      </div>

      {/* Visual Chip Breakdown */}
      <div
        style={{
          padding: 12,
          borderRadius: 6,
          background: '#040D18',
          border: '1px solid rgba(148, 163, 184, 0.2)',
          display: 'grid',
          gap: 10,
        }}
      >
        <div style={{ fontSize: 12, fontWeight: 800, color: '#38BDF8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
          {`Chip Stack Visual For Your ${effectiveRaise}-Chip Raise`}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center' }}>
          {chipBreakdown.map((item) => (
            <div key={item.denomination} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Chip denomination={item.denomination} size="small" animate={false} />
              <div style={{ fontSize: 12.5 }}>
                <strong style={{ color: '#F8FAFC', display: 'block' }}>{item.label}</strong>
                <span style={{ color: '#94A3B8' }}>X {countLabel(item.count, 'Chip')}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* All-In Short Raise Rule */}
      <div
        role="status"
        aria-live="polite"
        style={{
          padding: 12,
          borderRadius: 6,
          background: 'rgba(96, 165, 250, 0.1)',
          border: '1px solid rgba(96, 165, 250, 0.35)',
          fontSize: 13,
          color: '#E2E8F0',
          lineHeight: 1.55,
        }}
      >
        <strong style={{ color: '#60A5FA' }}>Short All-In (TDA Rule 49):</strong>{' '}
        {`If A Short-Stacked Opponent Goes All-In For ${shortAllInExample} Chips (A Smaller Increase Than The ${raiseIncrement}-Chip Increment Needed To Reach ${minLegalReRaise} Chips), The All-In Stands But Does`}{' '}<strong style={{ color: '#F8FAFC' }}>Not Re-Open Betting</strong> For You If Nobody Else Raises. The Original Opener Still Faces Your Full Raise.
      </div>
    </section></PracticeLanguage>
  );
}

/**
 * 7. Interactive "Say It First - Live Casino Action Builder" (Phase 2, Course 2.2)
 */
const VERBAL_ACTION_SCENARIOS = [
  {
    id: 'one-chip-raise',
    shortLabel: 'Raise To 45 With 100-Value Chip',
    situation: 'Facing A 15-Chip Bet And You Want To Raise To 45 Chips Using One 100-Value Black Chip',
    silentTrap:
      'Facing 15, One Silent Oversized Chip Calls Under TDA Rule 46. The Dealer Returns 85 In Change.',
    spokenWords: '"Raise to forty-five."',
    dealerRuling:
      'Spoken Intent Is Binding First. Say "Raise to forty-five", Then Drop The 100-Value Chip - The Dealer Makes 55 Chips Change And Puts 45 Chips Into Play.',
  },
  {
    id: 'call-25',
    shortLabel: 'Call 25-Chip Bet',
    situation: 'Facing A 25-Chip Bet And You Want To Call Cleanly Using A Larger Chip Or Stack',
    silentTrap:
      'Saying "I see your 25 and..." Or Dropping Two 25-Value Chips Silently Can Trigger A String-Bet Warning Or An Unintended 50-Chip Min-Raise.',
    spokenWords: '"Call."',
    dealerRuling:
      'One Crisp Word Locks In The 25-Chip Call Immediately. Place Your Chip(s) Forward And Let The Dealer Handle Any Change.',
  },
  {
    id: 'all-in-140',
    shortLabel: 'All-In For 140 Chips',
    situation: 'Moving Your Entire 140-Chip Stack Into The Middle Across Multiple Barrels',
    silentTrap:
      'Pushing One Stack Forward And Reaching Back For A Second Stack Without Speaking Is A String Bet - Only The First Motion Counts.',
    spokenWords: '"All-in."',
    dealerRuling:
      'Once You Declare "All-in" Clearly In Turn, You May Slide Your Stacks Forward In Separate Neat Motions With Zero String-Bet Risk.',
  },
  {
    id: 'flop-check',
    shortLabel: 'First To Act Flop Check',
    situation: 'You Are First To Act On The Flop And Want To Pass Action Without Betting',
    silentTrap:
      'Waving Your Hand Casually Or Saying "I pass" Can Be Misread As A Fold By The Dealer Or Seat To Your Left.',
    spokenWords: '"Check." (Plus Two Clear Taps On The Felt)',
    dealerRuling:
      'A Crisp Spoken "Check" Paired With Two Taps Keeps Your Cards Live And Signals Action Unmistakably Clockwise.',
  },
  {
    id: 'iso-limpers',
    shortLabel: 'Raise To 15 Over Limpers',
    situation: 'Preflop At 1/2 Blinds Over Two 2-Chip Limpers - You Want To Isolate To 15 Chips Total',
    silentTrap:
      'Under TDA Rule 45, “Raise 15” Normally Means 15 Total. State The Total First To Avoid Confusion.',
    spokenWords: '"Raise to fifteen."',
    dealerRuling:
      'Including The Word "To" Eliminates Ambiguity Between Total Bet And Raise Increment. Slide Three 5-Value Red Chips Forward In One Clean Motion.',
  },
];

export function InlineVerbalActionSimulator({ lang = 'en' } = {}) {
  const [selectedId, setSelectedId] = useState(VERBAL_ACTION_SCENARIOS[0].id);

  const active = useMemo(
    () => VERBAL_ACTION_SCENARIOS.find((item) => item.id === selectedId) || VERBAL_ACTION_SCENARIOS[0],
    [selectedId],
  );

  return (
    <PracticeLanguage lang={lang}><section
      aria-label="Say It First Live Casino Action Builder"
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
          <MessageSquare size={16} color="#00D4FF" aria-hidden="true" />
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#F8FAFC' }}>
            Say It First - Live Casino Action Builder
          </h3>
        </div>
        <span
          style={{
            padding: '4px 10px',
            borderRadius: 6,
            background: 'rgba(244, 248, 255, 0.14)',
            border: '1px solid rgba(244, 248, 255, 0.35)',
            color: '#F5F9FF',
            fontSize: 12,
            fontWeight: 700,
          }}
        >
          Clear Declarations
        </span>
      </div>

      {/* 5 Live Situation Switcher */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {VERBAL_ACTION_SCENARIOS.map((item) => {
          const selected = item.id === active.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSelectedId(item.id)}
              aria-pressed={selected}
              style={{
                minHeight: 44,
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
              {item.shortLabel}
            </button>
          );
        })}
      </div>

      {/* Current Spot Banner */}
      <div
        style={{
          padding: 12,
          borderRadius: 6,
          background: '#0B1220',
          border: '1px solid rgba(56, 189, 248, 0.28)',
          fontSize: 13.5,
          color: '#F8FAFC',
          fontWeight: 700,
        }}
      >
        <span style={{ color: '#38BDF8', fontSize: 12, textTransform: 'uppercase', display: 'block', marginBottom: 4 }}>
          Table Situation
        </span>
        {active.situation}
      </div>

      {/* Side-By-Side Trap vs Safe Comparison */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
        <div
          style={{
            padding: 14,
            borderRadius: 8,
            background: 'rgba(248, 113, 113, 0.1)',
            border: '1px solid rgba(248, 113, 113, 0.4)',
            display: 'grid',
            gap: 8,
            alignContent: 'start',
          }}
        >
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, color: '#F87171', textTransform: 'uppercase' }}>
            <XCircle size={15} aria-hidden="true" />
            <span>Silent Chip Trap (What Goes Wrong)</span>
          </div>
          <p style={{ margin: 0, fontSize: 13.5, color: '#E2E8F0', lineHeight: 1.55 }}>{active.silentTrap}</p>
        </div>

        <div
          style={{
            padding: 14,
            borderRadius: 8,
            background: 'rgba(244, 248, 255, 0.1)',
            border: '1px solid rgba(244, 248, 255, 0.42)',
            display: 'grid',
            gap: 8,
            alignContent: 'start',
          }}
        >
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, color: '#F4F8FF', textTransform: 'uppercase' }}>
            <CheckCircle2 size={15} aria-hidden="true" />
            <span>Say This In Turn</span>
          </div>
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 6,
              background: '#040D18',
              border: '1px solid #00D4FF',
              color: '#00D4FF',
              fontSize: 17,
              fontWeight: 900,
            }}
          >
            {active.spokenWords}
          </div>
          <p style={{ margin: 0, fontSize: 13, color: '#CBD5E1', lineHeight: 1.55 }}>{active.dealerRuling}</p>
        </div>
      </div>
    </section></PracticeLanguage>
  );
}

/**
 * 8. Interactive 5-Step First Live Poker Room Walkthrough (Phase 2, Course 2.4)
 */
const CASINO_WALKTHROUGH_STEPS = [
  {
    step: 1,
    title: 'Brush Desk & Waitlist',
    subtitle: 'Check In At The Poker Room Podium First',
    summary:
      'Ask the floor staff for your preferred game and stakes, such as 1/2 no-limit Hold’em. Give your name or show your player card.',
    dialogue: [
      { speaker: 'You', line: '"Hi, can I get on the 1/2 No-Limit list under Alex?"' },
      { speaker: 'Brush Desk', line: '"You are third on the board, Alex. Have a seat nearby and listen for your name."' },
    ],
    rookieMistake:
      'Walking Past The Podium And Sitting At An Empty Chair Unannounced - That Seat Often Belongs To Someone On Dinner Break Or Already Assigned From The Waitlist.',
  },
  {
    step: 2,
    title: 'Cage Buy-In & Chip Rack',
    subtitle: 'Pick Up Your Table Chip Rack Before Sitting',
    summary:
      'Ask where to buy chips and check the buy-in limits. At 1/2, a buy-in of 200 is 100 big blinds. Forty chips worth 5 each cover it.',
    dialogue: [
      { speaker: 'You', line: '"Can I get 200 in red fives for 1/2 Hold’em, please?"' },
      { speaker: 'Cashier', line: '"Forty reds in a rack - good luck at the table."' },
    ],
    rookieMistake:
      'Buying in before checking the minimum, maximum and your own loss limit.',
  },
  {
    step: 3,
    title: 'Sitting Down & Posting Blinds',
    subtitle: 'Unload In 20-Chip Stacks And Wait For The Big Blind',
    summary:
      'Take Your Called Seat, Stack Your Chips Neatly In Barrels Of 20 With Big Denominations Visible In Front, And Tell The Dealer You Will Wait For The Big Blind.',
    dialogue: [
      { speaker: 'Dealer', line: '"Welcome in! Do you want to post the 2-Chip blind now or wait for the Big Blind?"' },
      { speaker: 'You', line: '"I will wait for the Big Blind, thank you."' },
    ],
    rookieMistake:
      'Assuming you must post immediately. Ask whether you can wait for the big blind and whether a posted blind is live.',
  },
  {
    step: 4,
    title: 'Tipping Dealers & Protecting Cards',
    subtitle: 'Protect Your Hole Cards And Tip Smoothly After Winning Pots',
    summary:
      'Keep your cards visible and protected. Where tips are allowed, you can slide a chip toward the dealer after receiving the pot.',
    dialogue: [
      { speaker: 'Dealer', line: '"Two pair holds - pot pushes to Seat 4."' },
      { speaker: 'You', line: '(Slide a 1-value white chip forward) "Thank you, dealer."' },
    ],
    rookieMistake:
      'Leaving Unprotected Cards Near The Center Muck Line Where A Fast Dealer Can Accidentally Sweep Them Dead, Or Tossing Tips Into The Next Pot.',
  },
  {
    step: 5,
    title: 'Racking Up & Cashing Out',
    subtitle: 'Finish The Hand, Rack Up Cleanly, And Verify At The Cage',
    summary:
      'Wait Until The Hand Is Complete, Ask The Brush Or Dealer For An Empty Rack, Fill Your 20-Chip Barrels, Thank The Table, And Walk Straight To The Cage Counter To Settle Up.',
    dialogue: [
      { speaker: 'You', line: '"Could I grab a rack please? Good playing with everyone."' },
      { speaker: 'Cashier', line: '"Total comes to 345 Chips - three hundreds, four tens, and a five."' },
    ],
    rookieMistake:
      'Removing Chips Into Your Pocket While Still Seated (Going South Is Strictly Prohibited) Or Leaving Your Rack Unattended While Stepping Away.',
  },
];

export function InlineFirstCasinoWalkthrough({ lang = 'en' } = {}) {
  const [stepIndex, setStepIndex] = useState(0);
  const active = CASINO_WALKTHROUGH_STEPS[stepIndex] || CASINO_WALKTHROUGH_STEPS[0];

  return (
    <PracticeLanguage lang={lang}><section
      aria-label="First Live Poker Room Walkthrough"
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
          <Building2 size={16} color="#00D4FF" aria-hidden="true" />
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#F8FAFC' }}>
            First Live Poker Room Walkthrough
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
            fontWeight: 800,
          }}
        >
          Step {active.step} Of {CASINO_WALKTHROUGH_STEPS.length}
        </span>
      </div>

      {/* 5-Step Navigation Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 6 }}>
        {CASINO_WALKTHROUGH_STEPS.map((item, idx) => {
          const selected = idx === stepIndex;
          return (
            <button
              key={item.step}
              type="button"
              onClick={() => setStepIndex(idx)}
              aria-pressed={selected}
              style={{
                minHeight: 44,
                padding: '6px 10px',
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
              {item.step}. {item.title}
            </button>
          );
        })}
      </div>

      {/* Step Content Card */}
      <div
        style={{
          padding: 14,
          borderRadius: 8,
          background: '#0B1220',
          border: '1px solid rgba(56, 189, 248, 0.28)',
          display: 'grid',
          gap: 12,
        }}
      >
        <div>
          <div style={{ fontSize: 12, fontWeight: 800, color: '#38BDF8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            Step {active.step} - {active.subtitle}
          </div>
          <div style={{ fontSize: 17, fontWeight: 900, color: '#F8FAFC', marginTop: 2 }}>{active.title}</div>
          <p style={{ margin: '6px 0 0', fontSize: 13.5, color: '#CBD5E1', lineHeight: 1.55 }}>{active.summary}</p>
        </div>

        {/* Realistic Table Dialogue */}
        <div
          style={{
            padding: 12,
            borderRadius: 6,
            background: '#040D18',
            border: '1px solid rgba(0, 212, 255, 0.24)',
            display: 'grid',
            gap: 8,
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 800, color: '#00D4FF', textTransform: 'uppercase' }}>
            Realistic Table Dialogue
          </div>
          {active.dialogue.map((row, idx) => (
            <div key={idx} style={{ fontSize: 13, color: '#E2E8F0', lineHeight: 1.5 }}>
              <strong style={{ color: row.speaker === 'You' ? '#F4F8FF' : '#38BDF8' }}>{row.speaker}:</strong>{' '}
              <span>{row.line}</span>
            </div>
          ))}
        </div>

        {/* Rookie Mistake To Avoid */}
        <div
          style={{
            padding: 12,
            borderRadius: 6,
            background: 'rgba(248, 113, 113, 0.1)',
            border: '1px solid rgba(248, 113, 113, 0.38)',
            display: 'grid',
            gap: 6,
          }}
        >
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, color: '#F87171', textTransform: 'uppercase' }}>
            <ShieldAlert size={15} aria-hidden="true" />
            <span>Rookie Mistake To Avoid</span>
          </div>
          <div style={{ fontSize: 13, color: '#E2E8F0', lineHeight: 1.55 }}>{active.rookieMistake}</div>
        </div>

        {/* Prev / Next Stepper Controls */}
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
          <button
            type="button"
            disabled={stepIndex === 0}
            onClick={() => setStepIndex((prev) => Math.max(0, prev - 1))}
            style={{
              minHeight: 44,
              padding: '0 14px',
              borderRadius: 6,
              border: '1px solid rgba(148, 163, 184, 0.3)',
              background: '#040D18',
              color: stepIndex === 0 ? '#94A3B8' : '#E2E8F0',
              fontSize: 12,
              fontWeight: 700,
              cursor: stepIndex === 0 ? 'not-allowed' : 'pointer',
              opacity: stepIndex === 0 ? 0.55 : 1,
            }}
          >
            Previous Step
          </button>
          <button
            type="button"
            disabled={stepIndex === CASINO_WALKTHROUGH_STEPS.length - 1}
            onClick={() => setStepIndex((prev) => Math.min(CASINO_WALKTHROUGH_STEPS.length - 1, prev + 1))}
            style={{
              minHeight: 44,
              padding: '0 14px',
              borderRadius: 6,
              border: '1px solid #00D4FF',
              background: 'rgba(0, 212, 255, 0.16)',
              color: '#00D4FF',
              fontSize: 12,
              fontWeight: 700,
              cursor: stepIndex === CASINO_WALKTHROUGH_STEPS.length - 1 ? 'not-allowed' : 'pointer',
              opacity: stepIndex === CASINO_WALKTHROUGH_STEPS.length - 1 ? 0.55 : 1,
            }}
          >
            Next Step
          </button>
        </div>
      </div>
    </section></PracticeLanguage>
  );
}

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
      'Against several players, check back more often with weak middle pairs and ace-high hands with little chance to improve.',
    insight:
      'Few draws are available. If your opening range contains more strong kings than the caller’s range, a small continuation bet can work well.',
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
      'In A Three-Way Pot, Consider Checking Top Pair Without A Spade. A High Spade Blocks Some Flushes But Does Not Guarantee A Successful Bluff.',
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
      'With several callers, bluff less. A7 makes top pair with a weak kicker here, but A6 makes two pair.',
    insight:
      'The Preflop Raiser Holds Far More Strong Aces (AK, AQ, AJ) Than A Cold-Caller, Making Small C-Bets Very Tough To Defend Against.',
  },
];

export function InlineBoardTextureClassifier({ lang = 'en' } = {}) {
  const [prefs] = useAcademyPrefs();
  const resolvedDeckStyle = resolveAcademyDeckStyle(prefs);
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
          label: 'Low SPR (< 4)',
          color: '#F4F8FF',
          bg: 'rgba(244, 248, 255, 0.12)',
          border: 'rgba(244, 248, 255, 0.38)',
          guidance:
            'A small stack relative to the pot can make top pair worth playing for stacks. Check the board and likely opposing hands before committing.',
        }
      : spr <= 9
        ? {
            label: 'Medium SPR (4 - 9) - Tactical Zone',
            color: '#00D4FF',
            bg: 'rgba(0, 212, 255, 0.12)',
            border: 'rgba(0, 212, 255, 0.38)',
            guidance:
              'With a strong pair, consider which weaker hands can call another bet. On a dangerous board, checking may keep the pot manageable.',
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
    <PracticeLanguage lang={lang}><section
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
                minHeight: 44,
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
          background: '#0B1C30',
          border: '1px solid rgba(56, 189, 248, 0.26)',
          display: 'flex',
          flexWrap: 'wrap',
          gap: 16,
          alignItems: 'center',
        }}
      >
        <div style={{ display: 'flex', gap: 8 }}>
          {active.cards.map((c) => (
            <Card lang={lang}
              key={`${active.id}-${c.rank}${c.suit}`}
              rank={c.rank}
              suit={c.suit}
              size="small"
              animate="none"
              fourColorDeck={prefs.fourColorDeck}
              colorBlindDeck={prefs.colorBlindDeck}
              deckStyle={resolvedDeckStyle}
            />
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
          <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>Example C-Bet Frequency</div>
          <div style={{ fontSize: 14, fontWeight: 800, color: '#00D4FF', marginTop: 4 }}>{active.cbetFreq}</div>
        </div>
        <div style={{ padding: 12, borderRadius: 6, background: '#040D18', border: '1px solid rgba(56, 189, 248, 0.25)' }}>
          <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>Example Sizing</div>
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
    </section></PracticeLanguage>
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
      'In position, try raising over a limp with strong high cards, suited aces or medium pairs. Adjust the size to the callers.',
    flopTurn:
      'Bet for value more often if weaker pairs will call. Increase the size only if those hands will still pay.',
    bluffFreq: 'Bluff less against a player who rarely folds.',
    profitLever: 'Choose a bet size that weaker hands will call.',
  },
  {
    id: 'nit',
    name: 'Nit - Tight Tina',
    stats: 'VPIP 12% / PFR 9%',
    tag: 'Over-Folds',
    preflop:
      'Open more often in late position against tight blinds. If a player rarely reraises, give their reraise more credit.',
    flopTurn:
      'Try a small continuation bet on dry flops. Before calling a check-raise, consider how often this opponent bluffs.',
    bluffFreq: 'High Frequency On Dry Boards And Blind Steals Until They Push Back.',
    profitLever: 'If this player seldom bluffs the river, fold more bluff-catchers to raises.',
  },
  {
    id: 'maniac',
    name: 'Maniac - Maniac Mike',
    stats: 'VPIP 65% / PFR 42%',
    tag: 'Over-Bluffs',
    preflop:
      'Reraise for value more often against loose opens. Check the stack depth before committing hands like tens or ace-queen.',
    flopTurn:
      'Check-Call Strong Top Pairs And Overpairs To Let Them Blast Off With Air Across Multiple Streets Instead Of Raising Them Out.',
    bluffFreq: 'Bluff less and let a frequent bluffer keep betting into strong hands.',
    profitLever: 'Consider bluff-catching when the price is right and enough missed draws can bet.',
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
    bluffFreq: 'For a polarized pot-sized river bet with no raises or fees, one bluff per two value bets makes a bluff-catcher indifferent.',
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

export function InlineExploitAndPloWidget({ variant = 'exploit', lang = 'en' } = {}) {
  const [prefs] = useAcademyPrefs();
  const resolvedDeckStyle = resolveAcademyDeckStyle(prefs);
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
      <PracticeLanguage lang={lang}><section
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
                  minHeight: 44,
                  padding: '6px 12px',
                  borderRadius: 6,
                  border: selected
                    ? item.isTrap
                      ? '1px solid #F87171'
                      : '1px solid #F4F8FF'
                    : '1px solid rgba(148, 163, 184, 0.25)',
                  background: selected
                    ? item.isTrap
                      ? 'rgba(248, 113, 113, 0.16)'
                      : 'rgba(244, 248, 255, 0.16)'
                    : '#0B1220',
                  color: selected ? (item.isTrap ? '#FCA5A5' : '#F4F8FF') : '#CBD5E1',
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
                <Card lang={lang}
                  key={`plo-h-${activePlo.id}-${c.rank}${c.suit}`}
                  rank={c.rank}
                  suit={c.suit}
                  size="small"
                  animate="none"
                  highlighted={c.used}
                  dimmed={!c.used}
                  fourColorDeck={prefs.fourColorDeck}
                  colorBlindDeck={prefs.colorBlindDeck}
                  deckStyle={resolvedDeckStyle}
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
                <Card lang={lang}
                  key={`plo-b-${activePlo.id}-${c.rank}${c.suit}`}
                  rank={c.rank}
                  suit={c.suit}
                  size="small"
                  animate="none"
                  highlighted={c.used}
                  dimmed={!c.used}
                  fourColorDeck={prefs.fourColorDeck}
                  colorBlindDeck={prefs.colorBlindDeck}
                  deckStyle={resolvedDeckStyle}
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
            background: activePlo.isTrap ? 'rgba(248, 113, 113, 0.12)' : 'rgba(244, 248, 255, 0.12)',
            border: activePlo.isTrap ? '1px solid #F87171' : '1px solid #F4F8FF',
            display: 'grid',
            gap: 6,
          }}
        >
          <div style={{ fontSize: 14, fontWeight: 900, color: activePlo.isTrap ? '#FCA5A5' : '#F4F8FF' }}>
            {activePlo.verdictTitle}
          </div>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: '#BAE6FD' }}>
            Active 5-Card Combination: {activePlo.bestFive}
          </div>
          <div style={{ fontSize: 13, color: '#E2E8F0', lineHeight: 1.55 }}>{activePlo.explanation}</div>
        </div>
      </section></PracticeLanguage>
    );
  }

  return (
    <PracticeLanguage lang={lang}><section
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
                minHeight: 44,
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

        <div style={{ padding: 12, borderRadius: 6, background: 'rgba(244, 248, 255, 0.1)', border: '1px solid rgba(244, 248, 255, 0.38)', display: 'grid', gap: 4 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: '#F4F8FF', textTransform: 'uppercase' }}>
            #1 Profit Lever
          </div>
          <div style={{ fontSize: 13, color: '#F8FAFC', fontWeight: 700, lineHeight: 1.55 }}>{activeArchetype.profitLever}</div>
        </div>
      </div>
    </section></PracticeLanguage>
  );
}

/**
 * 11. Interactive 6-Max Seat-By-Seat Opening Range Explorer (Courses 1.4 & 3.2)
 */
const SEAT_RANGE_PROFILES = [
  {
    seat: 'UTG',
    fullName: 'Under The Gun (Early Position)',
    openFreq: '15%',
    heatBg: 'rgba(56, 189, 248, 0.12)',
    heatBorder: 'rgba(56, 189, 248, 0.35)',
    sampleHands: ['AA - 77', 'AKs - ATs', 'KQs - KJs', 'QJs, JTs', 'AKo - AJo, KQo'],
    advantageRating: 2,
    advantageSummary: 'Acts First Preflop With 5 Unacted Seats Behind; Frequently Out Of Position Vs Cutoff And Button.',
    beginnerMistake:
      'Opening Weak Offsuit Aces (A9o-A2o) And Dominated Offsuit Broadways (KJo, QTo) That Lose Big Pots Against Stronger Ranges Behind.',
  },
  {
    seat: 'HJ',
    fullName: 'Hijack (Middle Position)',
    openFreq: '19%',
    heatBg: 'rgba(56, 189, 248, 0.18)',
    heatBorder: 'rgba(56, 189, 248, 0.48)',
    sampleHands: ['AA - 66', 'AKs - A8s, A5s', 'KQs - KTs', 'QJs - QTs, JTs, T9s', 'AKo - ATo, KQo - KJo'],
    advantageRating: 3,
    advantageSummary: 'Four Players Act Behind You Preflop. If Only The Blinds Call, You Act Last After The Flop.',
    beginnerMistake:
      'Flat-Calling 3-Bets Out Of Position From Cutoff Or Button With Easily Dominated Hands Like KJo Or ATo Instead Of Folding Cleanly.',
  },
  {
    seat: 'CO',
    fullName: 'Cutoff (Late Position)',
    openFreq: '27%',
    heatBg: 'rgba(0, 212, 255, 0.2)',
    heatBorder: 'rgba(0, 212, 255, 0.55)',
    sampleHands: ['AA - 44', 'AKs - A2s', 'KQs - K8s', 'QJs - Q9s, J9s, 98s - 65s', 'AKo - A9o, KQo - KTo, QJo'],
    advantageRating: 4,
    advantageSummary: 'Second-Best Seat At The Table - Only The Button Can Act After You Postflop.',
    beginnerMistake:
      'Limping Instead Of Raising First In, Letting The Button And Blinds Realize Free Equity Instead Of Stealing The Pot Immediately.',
  },
  {
    seat: 'BTN',
    fullName: 'Dealer Button (Best Seat)',
    openFreq: '44%',
    heatBg: 'rgba(244, 248, 255, 0.22)',
    heatBorder: 'rgba(244, 248, 255, 0.6)',
    sampleHands: ['AA - 22', 'All Suited Aces', 'KQs - K2s, QJs - Q6s', 'Suited Connectors 54s+ & One-Gappers', 'A2o+, K9o+, QTo+, JTo'],
    advantageRating: 5,
    advantageSummary: 'On The Button You Act Last On Each Postflop Street. You See Earlier Actions But The Other Hole Cards Stay Hidden.',
    beginnerMistake:
      'Playing Far Too Tight When Folded To You On The Button, Passing Up Profitable Blind Steals With Suited Connectors And Small Pairs.',
  },
  {
    seat: 'SB',
    fullName: 'Small Blind (Worst Postflop Seat)',
    openFreq: '38%',
    heatBg: 'rgba(248, 113, 113, 0.14)',
    heatBorder: 'rgba(248, 113, 113, 0.45)',
    sampleHands: ['Raise-Or-Fold Vs BB: AA - 22', 'A2s+, K5s+, Q7s+, J8s+', 'T8s, 98s - 65s', 'A7o+, KTo+, QTo+, JTo'],
    advantageRating: 1,
    advantageSummary: 'Acts First On Every Postflop Street Against Every Other Seat - Hardest Seat To Realize Equity.',
    beginnerMistake:
      'Completing The Extra Half-Blind With Trash Hands ("It Is Only Half A Blind") And Bleeding Chips Out Of Position All Session.',
  },
  {
    seat: 'BB',
    fullName: 'Big Blind (Defending)',
    openFreq: 'Defend vs Open',
    heatBg: 'rgba(96, 165, 250, 0.16)',
    heatBorder: 'rgba(96, 165, 250, 0.48)',
    sampleHands: ['3-Bet Value: QQ+, AKs, AQs, AKo', 'Defend Call Vs BTN: Most Suited Hands, Pairs & Broadways', 'Tighten Strictly Vs UTG Opens'],
    advantageRating: 2,
    advantageSummary: 'Your big blind counts toward a call. Calling a single open closes the action if everyone else folded.',
    beginnerMistake:
      'Over-Folding To Small Late-Position Opens (Ignoring Your 1BB Discount) Or Calling Huge UTG Raises With Dominated Offsuit Hands.',
  },
];

export function InlinePositionRangeHeatStrip({ lang = 'en' } = {}) {
  const [selectedSeat, setSelectedSeat] = useState('BTN');

  const activeProfile =
    SEAT_RANGE_PROFILES.find((item) => item.seat === selectedSeat) || SEAT_RANGE_PROFILES[3];

  return (
    <PracticeLanguage lang={lang}><section
      aria-label="6-Max Seat-By-Seat Opening Range Explorer"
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
          <Compass size={16} color="#00D4FF" aria-hidden="true" />
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#F8FAFC' }}>
            6-Max Seat-By-Seat Opening Range Explorer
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
          Tap Any Seat To Inspect Range
        </span>
      </div>

      {/* 6-Seat Heat Strip */}
      <div
        role="tablist"
        aria-label="6-Max Table Seats"
        style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(92px, 1fr))', gap: 8 }}
      >
        {SEAT_RANGE_PROFILES.map((item) => {
          const isSelected = item.seat === activeProfile.seat;
          return (
            <button
              key={item.seat}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setSelectedSeat(item.seat)}
              style={{
                minHeight: 62,
                padding: '8px 10px',
                borderRadius: 6,
                border: isSelected ? '2px solid #00D4FF' : `1px solid ${item.heatBorder}`,
                background: isSelected ? 'rgba(0, 212, 255, 0.2)' : item.heatBg,
                color: '#F8FAFC',
                cursor: 'pointer',
                display: 'grid',
                gap: 4,
                textAlign: 'center',
                alignContent: 'center',
              }}
            >
              <span style={{ fontSize: 14, fontWeight: 900, color: isSelected ? '#00D4FF' : '#F8FAFC' }}>
                {item.seat}
              </span>
              <span style={{ fontSize: 12, fontWeight: 700, color: item.seat === 'BTN' ? '#F4F8FF' : '#BAE6FD' }}>
                {item.openFreq}
              </span>
            </button>
          );
        })}
      </div>

      {/* Selected Seat Detail Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
        <div
          style={{
            padding: 12,
            borderRadius: 6,
            background: '#0B1220',
            border: '1px solid rgba(0, 212, 255, 0.28)',
            display: 'grid',
            gap: 6,
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 800, color: '#00D4FF', textTransform: 'uppercase' }}>
            {activeProfile.fullName}
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
            <span style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>Sample Range:</span>
            <strong style={{ fontSize: 20, fontWeight: 900, color: '#F4F8FF' }}>{activeProfile.openFreq}</strong>
          </div>
          <div style={{ fontSize: 12, fontWeight: 800, color: '#38BDF8', textTransform: 'uppercase', marginTop: 4 }}>
            Sample Hands
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {activeProfile.sampleHands.map((handGroup) => (
              <span
                key={handGroup}
                style={{
                  padding: '3px 8px',
                  borderRadius: 4,
                  background: 'rgba(56, 189, 248, 0.14)',
                  border: '1px solid rgba(56, 189, 248, 0.3)',
                  color: '#E2E8F0',
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                {handGroup}
              </span>
            ))}
          </div>
        </div>

        <div
          style={{
            padding: 12,
            borderRadius: 6,
            background: '#0B1220',
            border: '1px solid rgba(56, 189, 248, 0.28)',
            display: 'grid',
            gap: 8,
            alignContent: 'start',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 12, fontWeight: 800, color: '#38BDF8', textTransform: 'uppercase' }}>
              Postflop Position Advantage
            </span>
            <strong style={{ fontSize: 13, color: '#F4F8FF' }}>
              {activeProfile.advantageRating} / 5 ({countLabel(activeProfile.advantageRating, 'Bar')})
            </strong>
          </div>
          <div
            aria-label={`Postflop position advantage ${activeProfile.advantageRating} out of 5`}
            style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 6 }}
          >
            {[1, 2, 3, 4, 5].map((segment) => {
              const filled = segment <= activeProfile.advantageRating;
              const barColor =
                activeProfile.advantageRating >= 4
                  ? '#F4F8FF'
                  : activeProfile.advantageRating === 1
                    ? '#F87171'
                    : '#00D4FF';
              return (
                <div
                  key={segment}
                  style={{
                    height: 12,
                    borderRadius: 4,
                    background: filled ? barColor : '#040D18',
                    border: filled ? `1px solid ${barColor}` : '1px solid rgba(148, 163, 184, 0.25)',
                  }}
                />
              );
            })}
          </div>
          <div style={{ fontSize: 13, color: '#CBD5E1', lineHeight: 1.55 }}>
            {activeProfile.advantageSummary}
          </div>
        </div>
      </div>

      {/* #1 Beginner Mistake Callout */}
      <div
        role="status"
        aria-live="polite"
        style={{
          padding: 12,
          borderRadius: 6,
          background: 'rgba(248, 113, 113, 0.12)',
          border: '1px solid rgba(248, 113, 113, 0.42)',
          display: 'grid',
          gap: 4,
        }}
      >
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, color: '#FCA5A5', textTransform: 'uppercase' }}>
          <ShieldAlert size={14} aria-hidden="true" />
          <span>#1 Beginner Mistake In This Seat ({activeProfile.seat})</span>
        </div>
        <div style={{ fontSize: 13, color: '#F8FAFC', lineHeight: 1.55 }}>
          {activeProfile.beginnerMistake}
        </div>
      </div>
    </section></PracticeLanguage>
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
        turn: 'Consider raising before a scare card slows the action. A small bet can still hide a strong hand.',
        river: 'Raise if enough weaker hands will call. If only stronger hands will continue, consider calling instead.',
      },
      66: {
        turn: 'Raise On Wet Dynamic Boards To Charge Flush And Straight Draws; Mix Calls In Position On Bone-Dry Boards To Keep Bluffs In.',
        river: 'Before raising two pair or a set, check which straights or flushes are possible and which weaker hands could pay.',
      },
      100: {
        turn: 'Calling Can Keep Bluffs In. Before Raising, Ask Which Worse Hands Can Call And Which Draws Just Got There.',
        river: 'Calling a pot-sized bet requires one-third equity before fees. Even two pair can fold if the range is too strong.',
      },
    },
  },
  {
    id: 'bluff-catcher',
    label: 'Medium Bluff-Catcher - Top Pair',
    tag: 'Showdown Value',
    plans: {
      33: {
        turn: 'Top Pair Often Has Enough To Call A Small Bet. Consider The Kicker, The Board And What The Opponent Might Bet Again On The River.',
        river: 'You Need To Win About One Time In Five. Call If Enough Weaker Hands Or Bluffs Would Bet This Size.',
      },
      66: {
        turn: 'A Strong Kicker Or A Draw Alongside Top Pair Can Help. Be More Cautious If Several Players Remain Or A Draw Just Completed.',
        river: 'Holding cards from missed draws can remove possible bluffs. Compare your equity against the entire betting range with the price to call.',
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
        turn: 'Calling 33 Into A Final Pot Of 166 Needs 19.9%. Nine Clean Outs Give 19.6% And Eight Give 17.4%. Both Need Something Extra, Such As A River Payoff.',
        river: 'If you hit, ask which worse hands could call a raise. If you miss and have no showdown value, usually fold.',
      },
      66: {
        turn: 'Call Flush Draws (9+ Outs) With Implied Odds Or Semi-Bluff Raise Combo Draws (12+ Outs); Fold Bare 8-Out Draws Without Implied Odds.',
        river: 'Check whether your completed draw can lose to a better hand. If you miss, high card rarely justifies calling this bet.',
      },
      100: {
        turn: 'Even 15 clean outs give only 32.6% with one card to come. To call a pot-sized bet, you need more, such as a likely river payoff.',
        river: 'With the nuts, consider raising for value. With a missed draw, fold unless you can beat enough bluffs or have a credible bluff of your own.',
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
        river: 'Usually fold with no showdown value. A bluff-raise needs a credible story and an opponent willing to fold.',
      },
      100: {
        turn: 'Avoid calling a pot-sized turn bet with no made hand or draw unless you have a strong reason to expect a profitable river bluff.',
        river: 'Fold by default. Blocking a strong hand alone does not mean your opponent will fold to a raise.',
      },
    },
  },
];

const LATE_STREET_SIZINGS = [
  { id: 33, label: '33% Pot', bet: 33, pot: 100 },
  { id: 66, label: '66% Pot', bet: 66, pot: 100 },
  { id: 100, label: '100% Pot', bet: 100, pot: 100 },
];

export function InlineTurnRiverDecisionTree({ lang = 'en' } = {}) {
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
    <PracticeLanguage lang={lang}><section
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
                  minHeight: 44,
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
            {`Defend Vs ${activeSizing.label} Bet`}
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
            background: 'rgba(244, 248, 255, 0.09)',
            border: '1px solid rgba(244, 248, 255, 0.36)',
            display: 'grid',
            gap: 6,
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 800, color: '#F4F8FF', textTransform: 'uppercase' }}>
            River Action Plan ({activeSizing.label})
          </div>
          <div style={{ fontSize: 13, color: '#F8FAFC', lineHeight: 1.55 }}>{activePlan.river}</div>
        </div>
      </div>
    </section></PracticeLanguage>
  );
}

/**
 * 13. Interactive 60-Second Box-Breathing & Honest Tilt Check (Course 5.3 - Tilt-Proof Mindset)
 */
const BOX_BREATH_PHASES = [
  { label: 'Inhale (4s)', cue: 'Breathe Slowly In Through Your Nose', color: '#00D4FF' },
  { label: 'Hold (4s)', cue: 'Hold Gently With Relaxed Shoulders', color: '#38BDF8' },
  { label: 'Exhale (4s)', cue: 'Exhale Smoothly Through Your Mouth', color: '#F4F8FF' },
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

export function InlineTiltResetTimer({ lang = 'en' } = {}) {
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
    <PracticeLanguage lang={lang}><section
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
              minHeight: 44,
              padding: '0 12px',
              borderRadius: 6,
              border: running ? '1px solid #F4F8FF' : '1px solid #00D4FF',
              background: running ? 'rgba(244, 248, 255, 0.16)' : 'rgba(0, 212, 255, 0.16)',
              color: running ? '#F4F8FF' : '#00D4FF',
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
              minHeight: 44,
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
          border: `1px solid ${secondsLeft === 0 ? '#F4F8FF' : activePhase.color}`,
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
                color: secondsLeft === 0 ? '#F4F8FF' : activePhase.color,
                marginTop: 2,
              }}
            >
              {secondsLeft === 0
                ? '60-Second Reset Complete'
                : `${activePhase.label} - ${phaseSecLeft}s`}
            </div>
            <div style={{ fontSize: 13, color: '#CBD5E1', marginTop: 2 }}>
              {secondsLeft === 0
                ? 'Notice how you feel, then check the three statements below. Stop if you feel unsettled.'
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
                background: 'linear-gradient(90deg, #00D4FF 0%, #38BDF8 55%, #0284C7 100%)',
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
                    background: active ? 'rgba(248, 113, 113, 0.24)' : 'rgba(244, 248, 255, 0.14)',
                    color: active ? '#FCA5A5' : '#F4F8FF',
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
          background: isTiltDetected ? 'rgba(248, 113, 113, 0.14)' : 'rgba(244, 248, 255, 0.14)',
          border: isTiltDetected ? '1px solid #F87171' : '1px solid #F4F8FF',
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
            color: isTiltDetected ? '#FCA5A5' : '#F4F8FF',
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
              : 'No warning signs selected'}
          </span>
        </div>
        <div style={{ fontSize: 13, color: '#E2E8F0', lineHeight: 1.55 }}>
          {isTiltDetected
            ? `${countLabel(riskCount, 'Tilt Trigger')} Checked. Protect Your Bankroll Today - Close The Table, Run The 60-Second Reset, And Review 2 Key Hands Calmly.`
            : 'Check your time and loss limits before continuing. Stop if you reach either limit or feel unwell.'}
        </div>
      </div>
    </section></PracticeLanguage>
  );
}

/**
 * 14. Interactive MTT Short-Stack Push/Fold & ICM Bubble Simulator
 */
const MTT_SEATS = [
  { id: 'UTG', label: 'UTG', playersBehind: 5, baseRange10Bb: 16 },
  { id: 'HJ', label: 'HJ', playersBehind: 4, baseRange10Bb: 21 },
  { id: 'CO', label: 'CO', playersBehind: 3, baseRange10Bb: 28 },
  { id: 'BTN', label: 'BTN', playersBehind: 2, baseRange10Bb: 42 },
  { id: 'SB', label: 'SB', playersBehind: 1, baseRange10Bb: 58 },
];

const MTT_ICM_STAGES = [
  {
    id: 'early',
    label: 'Early / Chip-EV',
    divisor: 1,
    factorText: '1.00x (Pure Chip-EV)',
    pressureLabel: 'Low ICM Pressure',
    accent: '#F4F8FF',
  },
  {
    id: 'bubble',
    label: 'Money Bubble (High ICM)',
    divisor: 1.38,
    factorText: '1.38x (Bubble Example)',
    pressureLabel: 'High ICM Pressure',
    accent: '#00D4FF',
  },
  {
    id: 'final-table',
    label: 'Final Table (Extreme ICM)',
    divisor: 1.62,
    factorText: '1.62x (Final Table Example)',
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

export function InlineMttPushFoldWidget({ lang = 'en' } = {}) {
  const arenaTheme = useClubArenaTableTheme('MTT');
  const [stackBb, setStackBb] = useState(10);
  const [seatId, setSeatId] = useState('CO');
  const [stageId, setStageId] = useState('early');

  const seatObj = MTT_SEATS.find((s) => s.id === seatId) || MTT_SEATS[2];
  const stageObj = MTT_ICM_STAGES.find((s) => s.id === stageId) || MTT_ICM_STAGES[0];

  const zoneMeta = useMemo(() => {
    if (stackBb <= 12) {
      return {
        label: 'Push Or Fold Example · 5-12BB',
        badgeColor: '#F4F8FF',
        badgeBg: 'rgba(244, 248, 255, 0.14)',
        badgeBorder: 'rgba(244, 248, 255, 0.42)',
        plan: 'Try A Shove Or Fold Strategy Here. A Small Open Or Limp Can Also Work Depending On The Seat And Opponents.',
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
      plan: 'Try Opening To 2 Or 2.2 Big Blinds. A Smaller Open Leaves Chips To Play After The Flop.',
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
    const chipEvPct = Math.round(Math.min(72, Math.max(8, seatObj.baseRange10Bb * stackFactor)));
    const adjustedPct = Math.round(chipEvPct / stageObj.divisor);
    const icmCutPct = Math.max(0, chipEvPct - adjustedPct);
    const hands = getMttThresholdHands(adjustedPct);

    let icmTakeaway = '';
    if (stageObj.id === 'early') {
      icmTakeaway = `From ${seatObj.label} At ${stackBb}BB With ${seatObj.playersBehind} ${seatObj.playersBehind === 1 ? 'Player' : 'Players'} Behind, The Example Starts At ${adjustedPct}%. More Players Behind Increase The Chance Of Facing A Strong Hand.`;
    } else if (stageObj.id === 'bubble') {
      icmTakeaway = `At ${seatObj.label} With ${stackBb}BB, This Bubble Example Cuts The Range By ${icmCutPct} Percentage Points, From ${chipEvPct}% To ${adjustedPct}%. Covering Opponents Can Change Which Hands You Play.`;
    } else {
      icmTakeaway = `At ${seatObj.label} With ${stackBb}BB This Example Narrows The Range From ${chipEvPct}% To ${adjustedPct}%. Actual Final Table Decisions Depend On The Payouts And Every Remaining Stack.`;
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
    <PracticeLanguage lang={lang}><section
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
      <p>These Illustrative Ranges Use Fixed Adjustments. Actual ICM Calculations Require Payouts And All Stack Sizes.</p>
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
          background: '#0B1C30',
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
                {`${seatObj.label} Seat · ${stackBb} BB Effective · ${stageObj.pressureLabel}`}
              </div>
              <div style={{ fontSize: 12.5, color: '#CBD5E1' }}>
                {seatObj.playersBehind} {seatObj.playersBehind === 1 ? 'Player' : 'Players'} Left To Act · Example Range Divisor {stageObj.factorText}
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
              {stackBb <= 12 ? 'Example Shove %' : 'Approx. Active Range %'}
            </div>
            <strong style={{ fontSize: 20, fontWeight: 900, color: '#00D4FF' }}>
              {computed.adjustedPct}%
            </strong>
          </div>
        </div>

        {/* Range Push vs Fold Bar */}
        <div style={{ display: 'grid', gap: 6 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700 }}>
            <span style={{ color: '#F4F8FF' }}>
              {stackBb <= 12 ? `Push / Shove: ${computed.adjustedPct}%` : `Playable Open / Shove: ${computed.adjustedPct}%`}
            </span>
            <span style={{ color: '#94A3B8' }}>
              Fold: {100 - computed.adjustedPct}%
              {computed.icmCutPct > 0 ? ` (Example Reduction Of ${computed.icmCutPct} Percentage Points)` : ''}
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
                background: 'linear-gradient(90deg, #00D4FF 0%, #38BDF8 100%)',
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
            <span>5 BB (Short Stack)</span>
            <span>12 BB (Example Transition)</span>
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
                    minHeight: 44,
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
                    minHeight: 44,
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
            background: 'rgba(244, 248, 255, 0.1)',
            border: '1px solid rgba(244, 248, 255, 0.36)',
            display: 'grid',
            gap: 4,
          }}
        >
          <span style={{ fontSize: 12, fontWeight: 800, color: '#F4F8FF', textTransform: 'uppercase' }}>
            {stackBb <= 12 ? 'Example Shoves' : 'Example Opens Or Shoves'}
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
            Example Folds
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
          <strong style={{ color: '#F4F8FF' }}>Plain-English ICM Takeaway: </strong>
          <span>{computed.icmTakeaway}</span>
        </div>
      </div>
    </section></PracticeLanguage>
  );
}
