/**
 * CheatSheetEquityTab.jsx
 * ===========================================================================
 * Lazy-loaded interactive tools extracted from CheatSheetDrawer.jsx:
 *   - mode="showdown": Showdown Resolver (5-card tie-breaker & kicker solver)
 *   - mode="equity":   Exact 2-Hand Holdem Equity Calculator (990 / 44 / 1 exact)
 *   - mode="sidepot":  3-Player All-In Main Pot & Side-Pot Splitter
 *
 * Preserves duplicate-card disabling (`isUsedElsewhere`), 0/1/2/3-active-stack
 * side-pot conservation proofs, and 4-color deck synchronization.
 * ===========================================================================
 */

import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Check,
  RotateCcw,
  Scale,
  Swords,
  Trophy,
} from 'lucide-react';
import { countLabel } from '../../../lib/format/countLabel.mjs';
import { getSuitPalette } from '../../../lib/academy/academyPrefs';
import {
  RANKS,
  SUITS,
  computeExactHoldemEquity,
  resolveShowdown,
} from '../../../lib/academy/showdownEvaluator';
import {
  EQUITY_PRESETS,
  SHOWDOWN_PRESETS,
} from './cheatSheetData';
import { cardAccessibleName } from './cardAccessibleName.mjs';

const RANK_OPTIONS = [...RANKS].reverse();
const FULL_DECK_CODES = RANKS.flatMap((r) => SUITS.map((s) => `${r}${s}`));
const EQUITY_STREET_OPTIONS = [
  { count: 0, label: 'Preflop (0)' },
  { count: 3, label: 'Flop (3)' },
  { count: 4, label: 'Turn (4)' },
  { count: 5, label: 'River (5)' },
];
const SUIT_NAMES = Object.freeze({
  s: 'Spades',
  h: 'Hearts',
  d: 'Diamonds',
  c: 'Clubs',
});

function formatCardFaceRank(code) {
  if (!code || typeof code !== 'string') return '';
  return code[0] === 'T' ? '10' : code[0];
}

function clampPlayCredits(value) {
  const num = Math.round(Number(value));
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(100000, num);
}

function SuitAwareHand({ text, fourColor, colorBlind = false }) {
  const tokens = String(text || '').split(/\s+/).filter(Boolean);
  return (
    <span
      style={{
        display: 'inline-flex',
        flexWrap: 'wrap',
        gap: 5,
        fontVariantNumeric: 'tabular-nums',
        fontSize: 12,
        fontWeight: 800,
      }}
    >
      {tokens.map((tok, idx) => {
        const suitChar = tok.slice(-1);
        const rankPart = tok.slice(0, -1);
        const palette = getSuitPalette(suitChar, fourColor, false, colorBlind);
        return (
          <span
            key={`${tok}-${idx}`}
            role="img"
            aria-label={cardAccessibleName(tok)}
            style={{
              padding: '1px 5px',
              borderRadius: 4,
              background: palette.bg,
              border: `1px solid ${palette.border}`,
              color: palette.fg,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 3,
            }}
          >
            <span aria-hidden="true">
              {rankPart}
              {palette.symbol}
            </span>
            {colorBlind && palette.badge && (
              <span aria-hidden="true" style={{ fontSize: 12, fontWeight: 900 }}>[{palette.badge}]</span>
            )}
          </span>
        );
      })}
    </span>
  );
}

function ShowdownCardChip({ code, fourColor, colorBlind = false, selected, highlighted, onClick, ariaLabel }) {
  const rank = formatCardFaceRank(code);
  const suitChar = code ? code[1] : 's';
  const palette = getSuitPalette(suitChar, fourColor, true, colorBlind);
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      aria-pressed={Boolean(selected)}
      data-suit-badge={colorBlind ? palette.badge : undefined}
      style={{
        minWidth: 46,
        minHeight: 54,
        padding: '4px 6px',
        borderRadius: 6,
        background: '#F8FAFC',
        border: selected
          ? '2px solid #00D4FF'
          : highlighted
            ? '2px solid #4ADE80'
            : colorBlind
              ? `2px solid ${palette.fg}`
              : '1px solid #CBD5E1',
        boxShadow: selected
          ? '0 0 0 2px rgba(0, 212, 255, 0.35)'
          : highlighted
            ? '0 0 0 2px rgba(74, 222, 128, 0.25)'
            : 'none',
        color: palette.fg,
        display: 'inline-flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        lineHeight: 1.05,
        cursor: onClick ? 'pointer' : 'default',
      }}
    >
      <span style={{ fontSize: 14, fontWeight: 900 }}>{rank}</span>
      <span style={{ fontSize: 14, fontWeight: 900, display: 'inline-flex', alignItems: 'center', gap: 2 }}>
        <span>{palette.symbol}</span>
        {colorBlind && palette.badge && (
          <span
            style={{
              fontSize: 12,
              fontWeight: 900,
              padding: '1px 3px',
              borderRadius: suitChar === 'd' ? 2 : 4,
              background: palette.bg,
              border: `1px solid ${palette.fg}`,
            }}
          >
            {palette.badge}
          </span>
        )}
      </span>
    </button>
  );
}

export function ShowdownResolverPanel({ fourColorDeck = false, colorBlindDeck = false }) {
  const [showdownPresetId, setShowdownPresetId] = useState(SHOWDOWN_PRESETS[0].id);
  const [showdownA, setShowdownA] = useState([...SHOWDOWN_PRESETS[0].playerA]);
  const [showdownB, setShowdownB] = useState([...SHOWDOWN_PRESETS[0].playerB]);
  const [showdownBoard, setShowdownBoard] = useState([...SHOWDOWN_PRESETS[0].board]);
  const [activeShowdownSlot, setActiveShowdownSlot] = useState({ group: 'playerA', index: 0 });

  const showdownResult = useMemo(
    () => resolveShowdown(showdownA, showdownB, showdownBoard),
    [showdownA, showdownB, showdownBoard]
  );

  function applyShowdownPreset(preset) {
    setShowdownPresetId(preset.id);
    setShowdownA([...preset.playerA]);
    setShowdownB([...preset.playerB]);
    setShowdownBoard([...preset.board]);
  }

  function getSlotCode(slot) {
    if (slot.group === 'playerA') return showdownA[slot.index] || 'As';
    if (slot.group === 'playerB') return showdownB[slot.index] || 'Ad';
    return showdownBoard[slot.index] || 'Ac';
  }

  function setSlotCode(slot, nextCode) {
    setShowdownPresetId(null);
    if (slot.group === 'playerA') {
      setShowdownA((prev) => prev.map((c, i) => (i === slot.index ? nextCode : c)));
    } else if (slot.group === 'playerB') {
      setShowdownB((prev) => prev.map((c, i) => (i === slot.index ? nextCode : c)));
    } else {
      setShowdownBoard((prev) => prev.map((c, i) => (i === slot.index ? nextCode : c)));
    }
  }

  function getActiveSlotLabel(slot) {
    if (slot.group === 'playerA') return `Player A - Card ${slot.index + 1}`;
    if (slot.group === 'playerB') return `Player B - Card ${slot.index + 1}`;
    const boardLabels = ['Flop 1', 'Flop 2', 'Flop 3', 'Turn', 'River'];
    return `Board - ${boardLabels[slot.index] || `Card ${slot.index + 1}`}`;
  }

  const activeSlotCode = getSlotCode(activeShowdownSlot);
  const activeRank = activeSlotCode[0] || 'A';
  const activeSuit = activeSlotCode[1] || 's';

  const otherUsedCards = new Set();
  showdownA.forEach((c, idx) => {
    if (!(activeShowdownSlot.group === 'playerA' && activeShowdownSlot.index === idx)) {
      otherUsedCards.add(c);
    }
  });
  showdownB.forEach((c, idx) => {
    if (!(activeShowdownSlot.group === 'playerB' && activeShowdownSlot.index === idx)) {
      otherUsedCards.add(c);
    }
  });
  showdownBoard.forEach((c, idx) => {
    if (!(activeShowdownSlot.group === 'board' && activeShowdownSlot.index === idx)) {
      otherUsedCards.add(c);
    }
  });

  function handleSelectRank(nextRank) {
    const preferred = `${nextRank}${activeSuit}`;
    if (!otherUsedCards.has(preferred)) {
      setSlotCode(activeShowdownSlot, preferred);
      return;
    }
    const availableSuit = SUITS.find((s) => !otherUsedCards.has(`${nextRank}${s}`));
    if (!availableSuit) return;
    setSlotCode(activeShowdownSlot, `${nextRank}${availableSuit}`);
  }

  function handleSelectSuit(nextSuit) {
    const preferred = `${activeRank}${nextSuit}`;
    if (otherUsedCards.has(preferred)) return;
    setSlotCode(activeShowdownSlot, preferred);
  }

  const activeShowdownPreset = SHOWDOWN_PRESETS.find((p) => p.id === showdownPresetId) || null;
  const bestFiveASet = new Set(showdownResult?.playerA?.bestFive || []);
  const bestFiveBSet = new Set(showdownResult?.playerB?.bestFive || []);

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <div
        style={{
          padding: 14,
          borderRadius: 8,
          background: '#06101F',
          border: '1px solid rgba(0, 212, 255, 0.32)',
          display: 'grid',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <Swords size={16} color="#00D4FF" aria-hidden="true" />
            <h3 style={{ margin: 0, fontSize: 15, color: '#00D4FF' }}>
              Who Wins This Showdown?
            </h3>
          </div>
          <span style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>
            Kicker &amp; Split-Pot Resolver
          </span>
        </div>
        <p style={{ margin: 0, fontSize: 12.5, color: '#CBD5E1', lineHeight: 1.5 }}>
          Test Iconic Beginner Tie-Breakers Or Tap Any Card Below To Build Your Own Showdown. Best 5-Card Holdem Hand Wins.
        </p>

        {/* 4 Iconic Beginner Presets */}
        <div style={{ display: 'grid', gap: 6 }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: '#94A3B8' }}>
            Beginner Showdown Presets:
          </span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {SHOWDOWN_PRESETS.map((preset) => {
              const active = showdownPresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => applyShowdownPreset(preset)}
                  style={{
                    minHeight: 44,
                    padding: '5px 10px',
                    borderRadius: 6,
                    border: active
                      ? '1px solid #00D4FF'
                      : '1px solid rgba(148, 163, 184, 0.25)',
                    background: active ? 'rgba(0, 212, 255, 0.16)' : '#0B1220',
                    color: active ? '#E0F2FE' : '#BAE6FD',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
          {activeShowdownPreset && (
            <div style={{ fontSize: 12, color: '#94A3B8', lineHeight: 1.45 }}>
              {activeShowdownPreset.note}
            </div>
          )}
        </div>

        {/* Player A & Player B Hole Cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))', gap: 10 }}>
          <div
            style={{
              padding: 10,
              borderRadius: 8,
              background: '#0B1220',
              border:
                showdownResult?.winner === 'A'
                  ? '1px solid #4ADE80'
                  : '1px solid rgba(148, 163, 184, 0.2)',
              display: 'grid',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 13, color: '#F8FAFC' }}>Player A (2 Cards)</strong>
              {showdownResult?.winner === 'A' && (
                <span style={{ fontSize: 12, fontWeight: 800, color: '#86EFAC', background: 'rgba(74,222,128,0.16)', padding: '2px 6px', borderRadius: 4 }}>
                  WINNER
                </span>
              )}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              {showdownA.map((code, idx) => (
                <ShowdownCardChip
                  key={`pa-${idx}`}
                  code={code}
                  fourColor={fourColorDeck}
                  colorBlind={colorBlindDeck}
                  selected={activeShowdownSlot.group === 'playerA' && activeShowdownSlot.index === idx}
                  highlighted={!showdownResult?.error && bestFiveASet.has(code)}
                  onClick={() => setActiveShowdownSlot({ group: 'playerA', index: idx })}
                  ariaLabel={`Select Player A Card ${idx + 1}, currently ${code}`}
                />
              ))}
            </div>
          </div>

          <div
            style={{
              padding: 10,
              borderRadius: 8,
              background: '#0B1220',
              border:
                showdownResult?.winner === 'B'
                  ? '1px solid #4ADE80'
                  : '1px solid rgba(148, 163, 184, 0.2)',
              display: 'grid',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 13, color: '#F8FAFC' }}>Player B (2 Cards)</strong>
              {showdownResult?.winner === 'B' && (
                <span style={{ fontSize: 12, fontWeight: 800, color: '#86EFAC', background: 'rgba(74,222,128,0.16)', padding: '2px 6px', borderRadius: 4 }}>
                  WINNER
                </span>
              )}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              {showdownB.map((code, idx) => (
                <ShowdownCardChip
                  key={`pb-${idx}`}
                  code={code}
                  fourColor={fourColorDeck}
                  colorBlind={colorBlindDeck}
                  selected={activeShowdownSlot.group === 'playerB' && activeShowdownSlot.index === idx}
                  highlighted={!showdownResult?.error && bestFiveBSet.has(code)}
                  onClick={() => setActiveShowdownSlot({ group: 'playerB', index: idx })}
                  ariaLabel={`Select Player B Card ${idx + 1}, currently ${code}`}
                />
              ))}
            </div>
          </div>
        </div>

        {/* 5 Board Cards */}
        <div
          style={{
            padding: 10,
            borderRadius: 8,
            background: '#0B1220',
            border: '1px solid rgba(0, 212, 255, 0.22)',
            display: 'grid',
            gap: 8,
          }}
        >
          <strong style={{ fontSize: 13, color: '#BAE6FD' }}>
            Community Board (5 Cards: Flop · Turn · River)
          </strong>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {showdownBoard.map((code, idx) => (
              <ShowdownCardChip
                key={`bd-${idx}`}
                code={code}
                fourColor={fourColorDeck}
                selected={activeShowdownSlot.group === 'board' && activeShowdownSlot.index === idx}
                highlighted={false}
                onClick={() => setActiveShowdownSlot({ group: 'board', index: idx })}
                ariaLabel={`Select Board Card ${idx + 1}, currently ${code}`}
              />
            ))}
          </div>
        </div>

        {/* Interactive Card Picker For Active Slot */}
        <div
          className="sp-no-print"
          style={{
            padding: 10,
            borderRadius: 8,
            background: '#040D18',
            border: '1px solid rgba(56, 189, 248, 0.3)',
            display: 'grid',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 12, fontWeight: 800, color: '#00D4FF' }}>
              Editing: {getActiveSlotLabel(activeShowdownSlot)}
            </span>
            <span style={{ fontSize: 12, color: '#94A3B8' }}>
              Pick Rank &amp; Suit
            </span>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {RANK_OPTIONS.map((r) => {
              const isCurRank = activeRank === r;
              const allSuitsUsed = SUITS.every((s) => otherUsedCards.has(`${r}${s}`));
              return (
                <button
                  key={`pick-r-${r}`}
                  type="button"
                  disabled={allSuitsUsed}
                  aria-pressed={isCurRank}
                  onClick={() => handleSelectRank(r)}
                  title={allSuitsUsed ? `All 4 ${r === 'T' ? '10' : r} Cards Are Already Dealt` : undefined}
                  style={{
                    minWidth: 44,
                    minHeight: 44,
                    borderRadius: 5,
                    border: isCurRank
                      ? '1px solid #00D4FF'
                      : '1px solid rgba(148, 163, 184, 0.25)',
                    background: isCurRank ? 'rgba(0, 212, 255, 0.2)' : '#0B1220',
                    color: isCurRank ? '#FFFFFF' : '#CBD5E1',
                    fontSize: 12.5,
                    fontWeight: 800,
                    opacity: allSuitsUsed ? 0.4 : 1,
                    cursor: allSuitsUsed ? 'not-allowed' : 'pointer',
                  }}
                >
                  {r === 'T' ? '10' : r}
                </button>
              );
            })}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
            {SUITS.map((s) => {
              const palette = getSuitPalette(s, fourColorDeck, false, colorBlindDeck);
              const candidate = `${activeRank}${s}`;
              const isUsedElsewhere = otherUsedCards.has(candidate);
              const isCurSuit = activeSuit === s;
              return (
                <button
                  key={`pick-s-${s}`}
                  type="button"
                  disabled={isUsedElsewhere}
                  aria-pressed={isCurSuit}
                  onClick={() => handleSelectSuit(s)}
                  title={
                    isUsedElsewhere
                      ? `${activeRank === 'T' ? '10' : activeRank} Of ${SUIT_NAMES[s]} Is Already Dealt`
                      : undefined
                  }
                  style={{
                    minHeight: 44,
                    borderRadius: 6,
                    border: isCurSuit
                      ? `2px solid ${palette.fg}`
                      : `1px solid ${palette.border}`,
                    background: isCurSuit ? palette.bg : '#0B1220',
                    color: palette.fg,
                    fontSize: 13,
                    fontWeight: 800,
                    cursor: isUsedElsewhere ? 'not-allowed' : 'pointer',
                    opacity: isUsedElsewhere ? 0.4 : 1,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 4,
                  }}
                >
                  <span>{palette.symbol}</span>
                  <span style={{ fontSize: 12 }}>{SUIT_NAMES[s]}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Live Showdown Ruling */}
        {showdownResult?.error ? (
          <div
            role="alert"
            style={{
              padding: 12,
              borderRadius: 8,
              background: 'rgba(248, 113, 113, 0.14)',
              border: '1px solid rgba(248, 113, 113, 0.4)',
              color: '#FCA5A5',
              fontSize: 13,
              fontWeight: 700,
            }}
          >
            {showdownResult.error}
          </div>
        ) : (
          <div
            role="status"
            aria-live="polite"
            style={{
              padding: 12,
              borderRadius: 8,
              background:
                showdownResult.winner === 'split'
                  ? 'rgba(56, 189, 248, 0.14)'
                  : 'rgba(74, 222, 128, 0.12)',
              border:
                showdownResult.winner === 'split'
                  ? '1px solid rgba(56, 189, 248, 0.42)'
                  : '1px solid rgba(74, 222, 128, 0.42)',
              display: 'grid',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Trophy
                size={16}
                color={showdownResult.winner === 'split' ? '#38BDF8' : '#4ADE80'}
                aria-hidden="true"
              />
              <strong
                style={{
                  fontSize: 14,
                  color: showdownResult.winner === 'split' ? '#BAE6FD' : '#86EFAC',
                }}
              >
                {showdownResult.winner === 'A'
                  ? 'Official Ruling: Player A Wins The Pot'
                  : showdownResult.winner === 'B'
                    ? 'Official Ruling: Player B Wins The Pot'
                    : 'Official Ruling: Chopped Pot (Exact Tie)'}
              </strong>
            </div>

            <div style={{ fontSize: 13, color: '#F8FAFC', lineHeight: 1.5 }}>
              {showdownResult.ruling}
            </div>

            <div style={{ display: 'grid', gap: 8 }}>
              <div style={{ padding: '8px 10px', borderRadius: 6, background: '#0B1220', border: '1px solid rgba(148,163,184,0.2)', display: 'grid', gap: 4 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <strong style={{ fontSize: 12.5, color: '#BAE6FD' }}>Player A Best 5-Card Hand</strong>
                  <span style={{ fontSize: 12, color: '#4ADE80', fontWeight: 700 }}>{showdownResult.playerA.categoryName}</span>
                </div>
                <div style={{ fontSize: 12.5, color: '#E2E8F0' }}>{showdownResult.playerA.description}</div>
                <SuitAwareHand text={showdownResult.playerA.bestFive.join(' ')} fourColor={fourColorDeck} colorBlind={colorBlindDeck} />
              </div>

              <div style={{ padding: '8px 10px', borderRadius: 6, background: '#0B1220', border: '1px solid rgba(148,163,184,0.2)', display: 'grid', gap: 4 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <strong style={{ fontSize: 12.5, color: '#BAE6FD' }}>Player B Best 5-Card Hand</strong>
                  <span style={{ fontSize: 12, color: '#4ADE80', fontWeight: 700 }}>{showdownResult.playerB.categoryName}</span>
                </div>
                <div style={{ fontSize: 12.5, color: '#E2E8F0' }}>{showdownResult.playerB.description}</div>
                <SuitAwareHand text={showdownResult.playerB.bestFive.join(' ')} fourColor={fourColorDeck} colorBlind={colorBlindDeck} />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function ExactEquityCalculatorPanel({ fourColorDeck = false, colorBlindDeck = false }) {
  const [equityPresetId, setEquityPresetId] = useState(EQUITY_PRESETS[1].id);
  const [equityHero, setEquityHero] = useState([...EQUITY_PRESETS[1].hero]);
  const [equityVillain, setEquityVillain] = useState([...EQUITY_PRESETS[1].villain]);
  const [equityBoardFull, setEquityBoardFull] = useState([...EQUITY_PRESETS[1].board]);
  const [equityBoardCount, setEquityBoardCount] = useState(EQUITY_PRESETS[1].boardCount);
  const [activeEquitySlot, setActiveEquitySlot] = useState({ group: 'hero', index: 0 });

  const activeEquityBoard = useMemo(
    () => equityBoardFull.slice(0, equityBoardCount),
    [equityBoardFull, equityBoardCount]
  );

  const equityResult = useMemo(
    () => computeExactHoldemEquity(equityHero, equityVillain, activeEquityBoard),
    [equityHero, equityVillain, activeEquityBoard]
  );

  function applyEquityPreset(preset) {
    setEquityPresetId(preset.id);
    setEquityHero([...preset.hero]);
    setEquityVillain([...preset.villain]);
    setEquityBoardFull([...preset.board]);
    setEquityBoardCount(preset.boardCount);
    setActiveEquitySlot({ group: 'hero', index: 0 });
  }

  function handleSelectEquityBoardCount(nextCount) {
    setEquityPresetId(null);
    setEquityBoardCount(nextCount);
    if (nextCount > 0) {
      setEquityBoardFull((prev) => {
        const used = new Set([...equityHero, ...equityVillain]);
        return prev.map((code, idx) => {
          if (idx >= nextCount) return code;
          if (!used.has(code)) {
            used.add(code);
            return code;
          }
          const replacement = FULL_DECK_CODES.find((c) => !used.has(c)) || code;
          used.add(replacement);
          return replacement;
        });
      });
    }
    if (activeEquitySlot.group === 'board' && activeEquitySlot.index >= nextCount) {
      setActiveEquitySlot({ group: 'hero', index: 0 });
    }
  }

  function getEquitySlotCode(slot) {
    if (slot.group === 'hero') return equityHero[slot.index] || 'As';
    if (slot.group === 'villain') return equityVillain[slot.index] || 'Kh';
    return equityBoardFull[slot.index] || '9s';
  }

  function setEquitySlotCode(slot, nextCode) {
    setEquityPresetId(null);
    if (slot.group === 'hero') {
      setEquityHero((prev) => prev.map((c, i) => (i === slot.index ? nextCode : c)));
    } else if (slot.group === 'villain') {
      setEquityVillain((prev) => prev.map((c, i) => (i === slot.index ? nextCode : c)));
    } else {
      setEquityBoardFull((prev) => prev.map((c, i) => (i === slot.index ? nextCode : c)));
    }
  }

  function getActiveEquitySlotLabel(slot) {
    if (slot.group === 'hero') return `Hero - Card ${slot.index + 1}`;
    if (slot.group === 'villain') return `Villain - Card ${slot.index + 1}`;
    const boardLabels = ['Flop 1', 'Flop 2', 'Flop 3', 'Turn', 'River'];
    return `Board - ${boardLabels[slot.index] || `Card ${slot.index + 1}`}`;
  }

  const activeEquityCode = getEquitySlotCode(activeEquitySlot);
  const activeEquityRank = activeEquityCode[0] || 'A';
  const activeEquitySuit = activeEquityCode[1] || 's';

  const equityOtherUsedCards = new Set();
  equityHero.forEach((c, idx) => {
    if (!(activeEquitySlot.group === 'hero' && activeEquitySlot.index === idx)) {
      equityOtherUsedCards.add(c);
    }
  });
  equityVillain.forEach((c, idx) => {
    if (!(activeEquitySlot.group === 'villain' && activeEquitySlot.index === idx)) {
      equityOtherUsedCards.add(c);
    }
  });
  activeEquityBoard.forEach((c, idx) => {
    if (!(activeEquitySlot.group === 'board' && activeEquitySlot.index === idx)) {
      equityOtherUsedCards.add(c);
    }
  });

  function handleSelectEquityRank(nextRank) {
    const preferred = `${nextRank}${activeEquitySuit}`;
    if (!equityOtherUsedCards.has(preferred)) {
      setEquitySlotCode(activeEquitySlot, preferred);
      return;
    }
    const availableSuit = SUITS.find((s) => !equityOtherUsedCards.has(`${nextRank}${s}`));
    if (!availableSuit) return;
    setEquitySlotCode(activeEquitySlot, `${nextRank}${availableSuit}`);
  }

  function handleSelectEquitySuit(nextSuit) {
    const preferred = `${activeEquityRank}${nextSuit}`;
    if (equityOtherUsedCards.has(preferred)) return;
    setEquitySlotCode(activeEquitySlot, preferred);
  }

  const activeEquityPreset = EQUITY_PRESETS.find((p) => p.id === equityPresetId) || null;
  const equityMethodBadge =
    equityBoardCount === 3
      ? `Exact (${equityResult?.totalBoards || 990} Runouts)`
      : equityBoardCount === 4
        ? `Exact (${equityResult?.totalBoards || 44} Runouts)`
        : equityBoardCount === 5
          ? 'Exact (1 Runout)'
          : '1,000-Runout Estimate';

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <div
        style={{
          padding: 14,
          borderRadius: 8,
          background: '#06101F',
          border: '1px solid rgba(0, 212, 255, 0.34)',
          display: 'grid',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <BarChart3 size={16} color="#00D4FF" aria-hidden="true" />
            <h3 style={{ margin: 0, fontSize: 15, color: '#00D4FF' }}>
              Instant Exact 2-Hand Equity Calculator
            </h3>
          </div>
          <span
            style={{
              padding: '3px 8px',
              borderRadius: 4,
              background: equityResult?.exact ? 'rgba(74, 222, 128, 0.14)' : 'rgba(56, 189, 248, 0.14)',
              border: equityResult?.exact
                ? '1px solid rgba(74, 222, 128, 0.42)'
                : '1px solid rgba(56, 189, 248, 0.36)',
              color: equityResult?.exact ? '#86EFAC' : '#BAE6FD',
              fontSize: 12,
              fontWeight: 800,
            }}
          >
            {equityMethodBadge}
          </span>
        </div>

        <p style={{ margin: 0, fontSize: 12.5, color: '#CBD5E1', lineHeight: 1.5 }}>
          Pick Hero Cards, Villain Cards, And Any Street (0, 3, 4, Or 5 Board Cards) For Instant Heads-Up Win, Tie, And Equity Math.
        </p>

        {/* Quick Matchup Presets */}
        <div style={{ display: 'grid', gap: 6 }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: '#94A3B8' }}>
            Quick Equity Presets:
          </span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {EQUITY_PRESETS.map((preset) => {
              const active = equityPresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => applyEquityPreset(preset)}
                  style={{
                    minHeight: 44,
                    padding: '5px 10px',
                    borderRadius: 6,
                    border: active
                      ? '1px solid #00D4FF'
                      : '1px solid rgba(148, 163, 184, 0.25)',
                    background: active ? 'rgba(0, 212, 255, 0.16)' : '#0B1220',
                    color: active ? '#E0F2FE' : '#BAE6FD',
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
          {activeEquityPreset && (
            <div style={{ fontSize: 12, color: '#94A3B8', lineHeight: 1.45 }}>
              {activeEquityPreset.note}
            </div>
          )}
        </div>

        {/* Street Selector (0 / 3 / 4 / 5 Board Cards) */}
        <div style={{ display: 'grid', gap: 6 }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: '#94A3B8' }}>
            Board Street (Community Cards):
          </span>
          <div role="group" aria-label="Equity Calculator Board Street" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {EQUITY_STREET_OPTIONS.map((opt) => {
              const active = equityBoardCount === opt.count;
              return (
                <button
                  key={opt.count}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleSelectEquityBoardCount(opt.count)}
                  style={{
                    minHeight: 44,
                    padding: '0 10px',
                    borderRadius: 6,
                    border: active ? '1px solid #4ADE80' : '1px solid rgba(148, 163, 184, 0.25)',
                    background: active ? 'rgba(74, 222, 128, 0.16)' : '#0B1220',
                    color: active ? '#86EFAC' : '#CBD5E1',
                    fontSize: 12,
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Live Visual Split Equity Bar */}
        {equityResult?.error ? (
          <div
            role="alert"
            style={{
              padding: 12,
              borderRadius: 8,
              background: 'rgba(248, 113, 113, 0.14)',
              border: '1px solid rgba(248, 113, 113, 0.4)',
              color: '#FCA5A5',
              fontSize: 13,
              fontWeight: 700,
            }}
          >
            {equityResult.error}
          </div>
        ) : (
          <div
            role="status"
            aria-live="polite"
            style={{
              padding: 12,
              borderRadius: 8,
              background: '#0B1220',
              border: '1px solid rgba(0, 212, 255, 0.32)',
              display: 'grid',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
              <span style={{ fontSize: 12.5, fontWeight: 800, color: '#4ADE80' }}>
                Hero Win: {equityResult.winAPct.toFixed(1)}% (Eq {equityResult.equityAPct.toFixed(1)}%)
              </span>
              <span style={{ fontSize: 12, fontWeight: 800, color: '#BAE6FD' }}>
                Tie: {equityResult.tiePct.toFixed(1)}%
              </span>
              <span style={{ fontSize: 12.5, fontWeight: 800, color: '#FCA5A5' }}>
                Villain Win: {equityResult.winBPct.toFixed(1)}% (Eq {equityResult.equityBPct.toFixed(1)}%)
              </span>
            </div>

            <div
              aria-label={`Hero Win ${equityResult.winAPct}%, Tie ${equityResult.tiePct}%, Villain Win ${equityResult.winBPct}%`}
              style={{
                height: 16,
                borderRadius: 6,
                background: '#040D18',
                border: '1px solid rgba(148, 163, 184, 0.28)',
                overflow: 'hidden',
                display: 'flex',
                width: '100%',
              }}
            >
              {equityResult.winAPct > 0 && (
                <div
                  style={{
                    width: `${equityResult.winAPct}%`,
                    background: '#4ADE80',
                    transition: 'width 0.2s ease',
                  }}
                />
              )}
              {equityResult.tiePct > 0 && (
                <div
                  style={{
                    width: `${equityResult.tiePct}%`,
                    background: '#38BDF8',
                    transition: 'width 0.2s ease',
                  }}
                />
              )}
              {equityResult.winBPct > 0 && (
                <div
                  style={{
                    width: `${equityResult.winBPct}%`,
                    background: '#F87171',
                    transition: 'width 0.2s ease',
                  }}
                />
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
              <div style={{ padding: '8px 10px', borderRadius: 6, background: 'rgba(74, 222, 128, 0.1)', border: '1px solid rgba(74, 222, 128, 0.3)' }}>
                <div style={{ fontSize: 12, color: '#86EFAC', fontWeight: 700 }}>Hero Win</div>
                <strong style={{ fontSize: 16, color: '#F8FAFC' }}>{equityResult.winAPct.toFixed(1)}%</strong>
              </div>
              <div style={{ padding: '8px 10px', borderRadius: 6, background: 'rgba(56, 189, 248, 0.1)', border: '1px solid rgba(56, 189, 248, 0.3)' }}>
                <div style={{ fontSize: 12, color: '#BAE6FD', fontWeight: 700 }}>Tie / Split</div>
                <strong style={{ fontSize: 16, color: '#F8FAFC' }}>{equityResult.tiePct.toFixed(1)}%</strong>
              </div>
              <div style={{ padding: '8px 10px', borderRadius: 6, background: 'rgba(248, 113, 113, 0.1)', border: '1px solid rgba(248, 113, 113, 0.3)' }}>
                <div style={{ fontSize: 12, color: '#FCA5A5', fontWeight: 700 }}>Villain Win</div>
                <strong style={{ fontSize: 16, color: '#F8FAFC' }}>{equityResult.winBPct.toFixed(1)}%</strong>
              </div>
            </div>
          </div>
        )}

        {/* Hero & Villain Hole Cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))', gap: 10 }}>
          <div
            style={{
              padding: 10,
              borderRadius: 8,
              background: '#0B1220',
              border: '1px solid rgba(74, 222, 128, 0.32)',
              display: 'grid',
              gap: 8,
            }}
          >
            <strong style={{ fontSize: 13, color: '#86EFAC' }}>Hero Hand (2 Cards)</strong>
            <div style={{ display: 'flex', gap: 8 }}>
              {equityHero.map((code, idx) => (
                <ShowdownCardChip
                  key={`eq-hero-${idx}`}
                  code={code}
                  fourColor={fourColorDeck}
                  colorBlind={colorBlindDeck}
                  selected={activeEquitySlot.group === 'hero' && activeEquitySlot.index === idx}
                  highlighted={false}
                  onClick={() => setActiveEquitySlot({ group: 'hero', index: idx })}
                  ariaLabel={`Select Hero Card ${idx + 1}, currently ${code}`}
                />
              ))}
            </div>
          </div>

          <div
            style={{
              padding: 10,
              borderRadius: 8,
              background: '#0B1220',
              border: '1px solid rgba(248, 113, 113, 0.32)',
              display: 'grid',
              gap: 8,
            }}
          >
            <strong style={{ fontSize: 13, color: '#FCA5A5' }}>Villain Hand (2 Cards)</strong>
            <div style={{ display: 'flex', gap: 8 }}>
              {equityVillain.map((code, idx) => (
                <ShowdownCardChip
                  key={`eq-vil-${idx}`}
                  code={code}
                  fourColor={fourColorDeck}
                  colorBlind={colorBlindDeck}
                  selected={activeEquitySlot.group === 'villain' && activeEquitySlot.index === idx}
                  highlighted={false}
                  onClick={() => setActiveEquitySlot({ group: 'villain', index: idx })}
                  ariaLabel={`Select Villain Card ${idx + 1}, currently ${code}`}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Active Community Board */}
        <div
          style={{
            padding: 10,
            borderRadius: 8,
            background: '#0B1220',
            border: '1px solid rgba(0, 212, 255, 0.22)',
            display: 'grid',
            gap: 8,
          }}
        >
          <strong style={{ fontSize: 13, color: '#BAE6FD' }}>
            Community Board ({equityBoardCount} {equityBoardCount === 1 ? 'Card' : 'Cards'})
          </strong>
          {activeEquityBoard.length > 0 ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {activeEquityBoard.map((code, idx) => (
                <ShowdownCardChip
                  key={`eq-bd-${idx}`}
                  code={code}
                  fourColor={fourColorDeck}
                  colorBlind={colorBlindDeck}
                  selected={activeEquitySlot.group === 'board' && activeEquitySlot.index === idx}
                  highlighted={false}
                  onClick={() => setActiveEquitySlot({ group: 'board', index: idx })}
                  ariaLabel={`Select Equity Board Card ${idx + 1}, currently ${code}`}
                />
              ))}
            </div>
          ) : (
            <div style={{ fontSize: 12.5, color: '#94A3B8' }}>
              Preflop All-In Equity (0 Board Cards). Choose Flop, Turn, Or River Above To Lock Specific Community Cards.
            </div>
          )}
        </div>

        {/* Duplicate-Prevented Card Picker */}
        <div
          className="sp-no-print"
          style={{
            padding: 10,
            borderRadius: 8,
            background: '#040D18',
            border: '1px solid rgba(56, 189, 248, 0.3)',
            display: 'grid',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 12, fontWeight: 800, color: '#00D4FF' }}>
              Editing: {getActiveEquitySlotLabel(activeEquitySlot)}
            </span>
            <span style={{ fontSize: 12, color: '#94A3B8' }}>
              Pick Rank &amp; Suit
            </span>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {RANK_OPTIONS.map((r) => {
              const isCurRank = activeEquityRank === r;
              const allSuitsUsed = SUITS.every((s) => equityOtherUsedCards.has(`${r}${s}`));
              return (
                <button
                  key={`eq-pick-r-${r}`}
                  type="button"
                  disabled={allSuitsUsed}
                  aria-pressed={isCurRank}
                  onClick={() => handleSelectEquityRank(r)}
                  style={{
                    minWidth: 44,
                    minHeight: 44,
                    borderRadius: 5,
                    border: isCurRank
                      ? '1px solid #00D4FF'
                      : '1px solid rgba(148, 163, 184, 0.25)',
                    background: isCurRank ? 'rgba(0, 212, 255, 0.2)' : '#0B1220',
                    color: isCurRank ? '#FFFFFF' : '#CBD5E1',
                    fontSize: 12.5,
                    fontWeight: 800,
                    opacity: allSuitsUsed ? 0.4 : 1,
                    cursor: allSuitsUsed ? 'not-allowed' : 'pointer',
                  }}
                >
                  {r === 'T' ? '10' : r}
                </button>
              );
            })}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
            {SUITS.map((s) => {
              const palette = getSuitPalette(s, fourColorDeck, false, colorBlindDeck);
              const candidate = `${activeEquityRank}${s}`;
              const isUsedElsewhere = equityOtherUsedCards.has(candidate);
              const isCurSuit = activeEquitySuit === s;
              return (
                <button
                  key={`eq-pick-s-${s}`}
                  type="button"
                  disabled={isUsedElsewhere}
                  aria-pressed={isCurSuit}
                  onClick={() => handleSelectEquitySuit(s)}
                  style={{
                    minHeight: 44,
                    borderRadius: 6,
                    border: isCurSuit
                      ? `2px solid ${palette.fg}`
                      : `1px solid ${palette.border}`,
                    background: isCurSuit ? palette.bg : '#0B1220',
                    color: palette.fg,
                    fontSize: 13,
                    fontWeight: 800,
                    cursor: isUsedElsewhere ? 'not-allowed' : 'pointer',
                    opacity: isUsedElsewhere ? 0.4 : 1,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 4,
                  }}
                >
                  <span>{palette.symbol}</span>
                  <span style={{ fontSize: 12 }}>{SUIT_NAMES[s]}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

export function SidePotSplitterPanel() {
  const [playerAStack, setPlayerAStack] = useState(40);
  const [playerBStack, setPlayerBStack] = useState(110);
  const [playerCStack, setPlayerCStack] = useState(180);

  const safeA = clampPlayCredits(playerAStack);
  const safeB = clampPlayCredits(playerBStack);
  const safeC = clampPlayCredits(playerCStack);
  const sortedPotPlayers = [
    { id: 'A', label: 'Player A', stack: safeA },
    { id: 'B', label: 'Player B', stack: safeB },
    { id: 'C', label: 'Player C', stack: safeC },
  ].sort((a, b) => a.stack - b.stack);
  const [shortPotPlayer, midPotPlayer, deepPotPlayer] = sortedPotPlayers;
  const activePotPlayers = sortedPotPlayers.filter((p) => p.stack > 0);
  const inactivePotPlayers = sortedPotPlayers.filter((p) => p.stack === 0);
  const minStack = shortPotPlayer.stack;
  const midStack = midPotPlayer.stack;
  const maxStack = deepPotPlayer.stack;

  let mainPot = 0;
  let sidePot1 = 0;
  let uncalledReturned = 0;
  let mainPotDetail = 'No Active Stacks Entered (All 0)';
  let sidePotDetail = 'No Side Pot Required';
  let uncalledDetail = '0 Uncalled Chips';

  if (activePotPlayers.length === 3) {
    mainPot = minStack * 3;
    sidePot1 = (midStack - minStack) * 2;
    uncalledReturned = maxStack - midStack;
    mainPotDetail = `Eligible: All 3 Players (${shortPotPlayer.label}, ${midPotPlayer.label}, ${deepPotPlayer.label}) - ${minStack} X 3`;
    sidePotDetail =
      sidePot1 > 0
        ? `Eligible: Top 2 Stacks (${midPotPlayer.label}, ${deepPotPlayer.label}) - (${midStack} - ${minStack}) X 2`
        : `No Side Pot Needed (${shortPotPlayer.label} And ${midPotPlayer.label} Match At ${minStack})`;
    uncalledDetail =
      uncalledReturned > 0
        ? `Returned To Deepest Stack (${deepPotPlayer.label}) - ${maxStack} - ${midStack}`
        : `Returned To Deepest Stack (${deepPotPlayer.label}) - 0 Uncalled`;
  } else if (activePotPlayers.length === 2) {
    const [activeShort, activeDeep] = activePotPlayers;
    const satOutLabel = inactivePotPlayers[0]?.label || 'Short Stack';
    mainPot = activeShort.stack * 2;
    sidePot1 = 0;
    uncalledReturned = activeDeep.stack - activeShort.stack;
    mainPotDetail = `Eligible: 2 Active Players (${activeShort.label}, ${activeDeep.label}) - ${activeShort.stack} X 2 (${satOutLabel} Has 0 Stack / Folded)`;
    sidePotDetail = `No Side Pot With 2 Active Players (${satOutLabel} Not In Pot)`;
    uncalledDetail =
      uncalledReturned > 0
        ? `Returned To Deeper Stack (${activeDeep.label}) - ${activeDeep.stack} - ${activeShort.stack}`
        : `Returned To Deeper Stack (${activeDeep.label}) - 0 Uncalled`;
  } else if (activePotPlayers.length === 1) {
    const [onlyActive] = activePotPlayers;
    mainPot = 0;
    sidePot1 = 0;
    uncalledReturned = onlyActive.stack;
    mainPotDetail = `No Contested Main Pot (Only ${onlyActive.label} Has Chips Committed)`;
    sidePotDetail = 'No Side Pot With 1 Active Stack';
    uncalledDetail = `Full Stack Returned Uncalled To ${onlyActive.label} (${onlyActive.stack} Play Credits)`;
  }

  const totalCommitted = safeA + safeB + safeC;
  const totalAccounted = mainPot + sidePot1 + uncalledReturned;
  const isPotConserved = totalAccounted === totalCommitted;

  return (
    <div
      style={{
        padding: 14,
        borderRadius: 8,
        background: '#06101F',
        border: '1px solid rgba(0, 212, 255, 0.34)',
        display: 'grid',
        gap: 12,
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
          <Scale size={16} color="#00D4FF" aria-hidden="true" />
          <h3 style={{ margin: 0, fontSize: 15, color: '#00D4FF' }}>
            3-Player Side-Pot Splitter
          </h3>
        </div>
        <button
          type="button"
          className="sp-no-print"
          onClick={() => {
            setPlayerAStack(40);
            setPlayerBStack(110);
            setPlayerCStack(180);
          }}
          style={{
            minHeight: 44,
            padding: '0 10px',
            borderRadius: 6,
            border: '1px solid rgba(148, 163, 184, 0.28)',
            background: '#0B1220',
            color: '#BAE6FD',
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
          }}
        >
          <RotateCcw size={13} aria-hidden="true" />
          <span>Reset (40 / 110 / 180)</span>
        </button>
      </div>

      <p style={{ margin: 0, fontSize: 12.5, color: '#CBD5E1', lineHeight: 1.5 }}>
        Enter All-In Play-Credit Stacks For 3 Players To Split Main Pot, Side Pot 1, And Uncalled Chips Returned With Exact Conservation Proof.
      </p>

      <div style={{ display: 'grid', gap: 8 }}>
        {[
          { label: 'Player A Stack', value: safeA, setter: setPlayerAStack },
          { label: 'Player B Stack', value: safeB, setter: setPlayerBStack },
          { label: 'Player C Stack', value: safeC, setter: setPlayerCStack },
        ].map((row) => (
          <div
            key={row.label}
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              padding: '8px 10px',
              borderRadius: 6,
              background: '#0B1220',
              border: '1px solid rgba(148, 163, 184, 0.18)',
            }}
          >
            <label
              htmlFor={`sp-sidepot-${row.label.toLowerCase().replace(/\s+/g, '-')}`}
              style={{ fontSize: 13, fontWeight: 700, color: '#F8FAFC' }}
            >
              {row.label}
            </label>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                className="sp-no-print"
                aria-label={`Decrease ${row.label} by 10`}
                onClick={() => row.setter((prev) => clampPlayCredits(prev - 10))}
                style={{
                  minWidth: 44,
                  minHeight: 44,
                  borderRadius: 6,
                  border: '1px solid rgba(148, 163, 184, 0.3)',
                  background: '#040D18',
                  color: '#CBD5E1',
                  fontSize: 12,
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                -10
              </button>
              <input
                id={`sp-sidepot-${row.label.toLowerCase().replace(/\s+/g, '-')}`}
                type="number"
                min={0}
                max={100000}
                step={10}
                value={row.value}
                onChange={(e) => row.setter(clampPlayCredits(e.target.value))}
                style={{
                  width: 86,
                  minHeight: 44,
                  padding: '0 8px',
                  borderRadius: 6,
                  border: '1px solid rgba(0, 212, 255, 0.38)',
                  background: '#040D18',
                  color: '#F8FAFC',
                  fontSize: 13.5,
                  fontWeight: 800,
                  textAlign: 'right',
                }}
              />
              <button
                type="button"
                className="sp-no-print"
                aria-label={`Increase ${row.label} by 10`}
                onClick={() => row.setter((prev) => clampPlayCredits(prev + 10))}
                style={{
                  minWidth: 44,
                  minHeight: 44,
                  borderRadius: 6,
                  border: '1px solid rgba(0, 212, 255, 0.38)',
                  background: 'rgba(0, 212, 255, 0.12)',
                  color: '#BAE6FD',
                  fontSize: 12,
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                +10
              </button>
            </div>
          </div>
        ))}
      </div>

      <div style={{ display: 'grid', gap: 8 }}>
        <div
          style={{
            padding: '10px 12px',
            borderRadius: 6,
            background: 'rgba(0, 212, 255, 0.1)',
            border: '1px solid rgba(0, 212, 255, 0.32)',
            display: 'grid',
            gap: 3,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <strong style={{ fontSize: 13.5, color: '#F8FAFC' }}>Main Pot</strong>
            <strong style={{ fontSize: 16, color: '#00D4FF' }}>
              {countLabel(mainPot, 'Play Credit')}
            </strong>
          </div>
          <div style={{ fontSize: 12, color: '#CBD5E1' }}>
            {mainPotDetail}
          </div>
        </div>

        <div
          style={{
            padding: '10px 12px',
            borderRadius: 6,
            background: 'rgba(56, 189, 248, 0.1)',
            border: '1px solid rgba(56, 189, 248, 0.3)',
            display: 'grid',
            gap: 3,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <strong style={{ fontSize: 13.5, color: '#F8FAFC' }}>Side Pot 1</strong>
            <strong style={{ fontSize: 16, color: '#38BDF8' }}>
              {countLabel(sidePot1, 'Play Credit')}
            </strong>
          </div>
          <div style={{ fontSize: 12, color: '#CBD5E1' }}>
            {sidePotDetail}
          </div>
        </div>

        <div
          style={{
            padding: '10px 12px',
            borderRadius: 6,
            background: '#0B1220',
            border: '1px solid rgba(148, 163, 184, 0.24)',
            display: 'grid',
            gap: 3,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <strong style={{ fontSize: 13.5, color: '#F8FAFC' }}>Uncalled Chips Returned</strong>
            <strong style={{ fontSize: 16, color: '#BAE6FD' }}>
              {countLabel(uncalledReturned, 'Play Credit')}
            </strong>
          </div>
          <div style={{ fontSize: 12, color: '#CBD5E1' }}>
            {uncalledDetail}
          </div>
        </div>
      </div>

      <div
        role="status"
        aria-live="polite"
        style={{
          padding: '9px 12px',
          borderRadius: 6,
          background: isPotConserved
            ? 'rgba(74, 222, 128, 0.12)'
            : 'rgba(248, 113, 113, 0.14)',
          border: isPotConserved
            ? '1px solid rgba(74, 222, 128, 0.38)'
            : '1px solid rgba(248, 113, 113, 0.4)',
          fontSize: 12.5,
          color: isPotConserved ? '#86EFAC' : '#FCA5A5',
          fontWeight: 700,
          display: 'flex',
          alignItems: 'center',
          gap: 6,
        }}
      >
        <Check size={14} aria-hidden="true" />
        <span>
          Conservation Proof: {mainPot} + {sidePot1} + {uncalledReturned} = {totalAccounted} (Matches A + B + C: {safeA} + {safeB} + {safeC} = {totalCommitted})
        </span>
      </div>
    </div>
  );
}

export default function CheatSheetEquityTab({
  mode = 'equity',
  fourColorDeck = false,
  colorBlindDeck = false,
}) {
  if (mode === 'showdown') {
    return <ShowdownResolverPanel fourColorDeck={fourColorDeck} colorBlindDeck={colorBlindDeck} />;
  }
  if (mode === 'sidepot') {
    return <SidePotSplitterPanel />;
  }
  return <ExactEquityCalculatorPanel fourColorDeck={fourColorDeck} colorBlindDeck={colorBlindDeck} />;
}
