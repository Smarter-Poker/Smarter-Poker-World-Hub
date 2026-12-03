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

import React, { useEffect, useId, useMemo, useState } from 'react';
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
import Card from '../Card';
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
import { computeMatchupMathInsights } from '../../../lib/seo/matchupMathInsights.mjs';
import { countLabel } from '../../../lib/format/countLabel.mjs';
import { useClubArenaTableTheme } from '../../../lib/academy/useClubArenaTableTheme';

const SIX_MAX_SEATS = ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
const NINE_MAX_SEATS = ['UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'];

const IP_SEATS = new Set(['BTN', 'CO']);
const OOP_SEATS = new Set(['SB', 'BB']);

function normalizeTableSeats(seats) {
  if (!Array.isArray(seats) || seats.length === 0) return SIX_MAX_SEATS;
  return seats;
}

/**
 * 1. Responsive SVG 6-Max / 9-Max Oval Poker Table
 */
export function SvgOvalPokerTable({
  seats = SIX_MAX_SEATS,
  highlightSeats = [],
  buttonSeat = 'BTN',
  activeSeat = null,
  caption = '',
  label = '',
  showPostflopArrows = false,
}) {
  const arenaTheme = useClubArenaTableTheme();
  const patternUid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const feltPatternId = `sp-arena-felt-${patternUid}`;
  const [streetMode, setStreetMode] = useState(showPostflopArrows ? 'postflop' : 'preflop');

  const seatList = useMemo(() => {
    const raw = normalizeTableSeats(seats);
    // Keep clockwise cycle visually anchored so UTG sits at upper-left when present
    const utgIdx = raw.indexOf('UTG');
    if (utgIdx > 0) {
      return [...raw.slice(utgIdx), ...raw.slice(0, utgIdx)];
    }
    return raw;
  }, [seats]);

  const highlightSet = useMemo(() => {
    const arr = Array.isArray(highlightSeats) ? highlightSeats : [];
    const next = new Set(arr);
    if (activeSeat) next.add(activeSeat);
    return next;
  }, [highlightSeats, activeSeat]);

  const isNineMax = seatList.length > 6;
  const width = 660;
  const height = 356;
  const cx = width / 2;
  const cy = height / 2;
  const seatRx = isNineMax ? 264 : 254;
  const seatRy = isNineMax ? 132 : 126;
  const startAngleDeg = isNineMax ? -160 : -150;

  const positionedSeats = useMemo(() => {
    const total = Math.max(seatList.length, 1);
    return seatList.map((name, idx) => {
      const deg = startAngleDeg + (360 / total) * idx;
      const rad = (deg * Math.PI) / 180;
      const x = cx + seatRx * Math.cos(rad);
      const y = cy + seatRy * Math.sin(rad);
      // Unit vector inward toward table center for dealer button & blind chips
      const dx = cx - x;
      const dy = cy - y;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      return {
        name,
        x,
        y,
        innerX: x + ux * 46,
        innerY: y + uy * 38,
        isHighlighted: highlightSet.has(name),
        isActive: activeSeat === name,
        isButton: name === buttonSeat,
        isSB: name === 'SB',
        isBB: name === 'BB',
        isIP: IP_SEATS.has(name),
        isOOP: OOP_SEATS.has(name),
      };
    });
  }, [seatList, startAngleDeg, cx, cy, seatRx, seatRy, highlightSet, activeSeat, buttonSeat]);

  const isPostflop = streetMode === 'postflop';
  const arrowColor = isPostflop ? '#4ADE80' : '#00D4FF';

  return (
    <div
      style={{
        padding: 14,
        borderRadius: 8,
        background: '#06101F',
        border: '1px solid rgba(0, 212, 255, 0.28)',
        display: 'grid',
        gap: 10,
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            fontSize: 12,
            fontWeight: 800,
            color: '#00D4FF',
            textTransform: 'uppercase',
            letterSpacing: '0.06em',
          }}
        >
          <Compass size={14} aria-hidden="true" />
          <span>{label || (isNineMax ? '9-Max Table Geometry' : '6-Max Table Geometry')}</span>
        </div>

        <div style={{ display: 'inline-flex', gap: 6 }}>
          <button
            type="button"
            onClick={() => setStreetMode('preflop')}
            aria-pressed={!isPostflop}
            style={{
              minHeight: 34,
              padding: '0 10px',
              borderRadius: 6,
              border: !isPostflop ? '1px solid #00D4FF' : '1px solid rgba(148, 163, 184, 0.25)',
              background: !isPostflop ? 'rgba(0, 212, 255, 0.16)' : 'rgba(15, 23, 42, 0.72)',
              color: !isPostflop ? '#00D4FF' : '#CBD5E1',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Preflop Order
          </button>
          <button
            type="button"
            onClick={() => setStreetMode('postflop')}
            aria-pressed={isPostflop}
            style={{
              minHeight: 34,
              padding: '0 10px',
              borderRadius: 6,
              border: isPostflop ? '1px solid #4ADE80' : '1px solid rgba(148, 163, 184, 0.25)',
              background: isPostflop ? 'rgba(74, 222, 128, 0.16)' : 'rgba(15, 23, 42, 0.72)',
              color: isPostflop ? '#86EFAC' : '#CBD5E1',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Postflop Order
          </button>
        </div>
      </div>

      <div
        style={{
          borderRadius: 8,
          padding: 6,
          background: arenaTheme?.feltLayers
            ? `linear-gradient(rgba(4, 13, 24, 0.84), rgba(4, 13, 24, 0.88)), ${arenaTheme.feltLayers}`
            : '#040D18',
          border: '1px solid rgba(56, 189, 248, 0.22)',
        }}
      >
        <svg
          viewBox={`0 0 ${width} ${height}`}
          width="100%"
          role="img"
          aria-label={`${isNineMax ? '9-Max' : '6-Max'} Poker Table Diagram Showing ${isPostflop ? 'Postflop' : 'Preflop'} Clockwise Action`}
          style={{ display: 'block', maxHeight: 310 }}
        >
          <defs>
            {arenaTheme?.feltUrl && (
              <pattern
                id={feltPatternId}
                patternUnits="userSpaceOnUse"
                x="100"
                y="76"
                width="460"
                height="204"
              >
                <image
                  href={arenaTheme.feltUrl}
                  x="0"
                  y="0"
                  width="460"
                  height="204"
                  preserveAspectRatio="xMidYMid slice"
                />
              </pattern>
            )}
            <marker
              id="sp-table-arrow-cyan"
              viewBox="0 0 10 10"
              refX="7"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#00D4FF" />
            </marker>
            <marker
              id="sp-table-arrow-green"
              viewBox="0 0 10 10"
              refX="7"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#4ADE80" />
            </marker>
          </defs>

          {/* Outer Metallic Rail */}
          <rect
            x="84"
            y="60"
            width="492"
            height="236"
            rx="118"
            ry="118"
            fill="#1E293B"
            stroke="#38BDF8"
            strokeWidth="2"
          />

          {/* Inner Club Arena Felt With Bright Cyan Border */}
          <rect
            x="100"
            y="76"
            width="460"
            height="204"
            rx="102"
            ry="102"
            fill={arenaTheme?.feltUrl ? `url(#${feltPatternId})` : '#071923'}
            stroke="#00D4FF"
            strokeWidth="2.5"
          />
          {arenaTheme?.feltUrl && (
            <rect
              x="100"
              y="76"
              width="460"
              height="204"
              rx="102"
              ry="102"
              fill="rgba(4, 13, 24, 0.54)"
              pointerEvents="none"
            />
          )}

        {/* Dashed Inner Betting Line */}
        <rect
          x="124"
          y="100"
          width="412"
          height="156"
          rx="78"
          ry="78"
          fill="none"
          stroke="rgba(0, 212, 255, 0.22)"
          strokeDasharray="6 6"
          strokeWidth="1.25"
        />

        {/* Clockwise Action Arrows (Top Arc + Bottom Arc) */}
        <path
          d="M 222 120 A 155 62 0 0 1 438 120"
          fill="none"
          stroke={arrowColor}
          strokeWidth="2.2"
          strokeDasharray={isPostflop ? '0' : '6 4'}
          markerEnd={isPostflop ? 'url(#sp-table-arrow-green)' : 'url(#sp-table-arrow-cyan)'}
        />
        <path
          d="M 438 236 A 155 62 0 0 1 222 236"
          fill="none"
          stroke={arrowColor}
          strokeWidth="2.2"
          strokeDasharray={isPostflop ? '0' : '6 4'}
          markerEnd={isPostflop ? 'url(#sp-table-arrow-green)' : 'url(#sp-table-arrow-cyan)'}
        />

        {/* Center Felt Legend */}
        <text
          x={cx}
          y={cy - 12}
          textAnchor="middle"
          fill={arrowColor}
          fontSize="13"
          fontWeight="800"
        >
          {isPostflop ? 'POSTFLOP CLOCKWISE: SB FIRST -> BTN LAST' : 'PREFLOP CLOCKWISE: UTG FIRST -> BB LAST'}
        </text>
        <text
          x={cx}
          y={cy + 10}
          textAnchor="middle"
          fill="#CBD5E1"
          fontSize="12"
          fontWeight="600"
        >
          {isPostflop
            ? 'Button Acts Last On Flop, Turn, And River (Max Info)'
            : 'Under The Gun Acts First; Big Blind Closes Preflop'}
        </text>
        <text
          x={cx}
          y={cy + 30}
          textAnchor="middle"
          fill="#94A3B8"
          fontSize="12"
          fontWeight="600"
        >
          IP = In Position (CO / BTN) | OOP = Out Of Position (SB / BB)
        </text>

        {/* Dealer Puck & Forced Blind Chips */}
        {positionedSeats.map((seat) => (
          <g key={`markers-${seat.name}`}>
            {seat.isButton && (
              <g transform={`translate(${seat.innerX}, ${seat.innerY})`}>
                {arenaTheme?.dealerButton ? (
                  <foreignObject x="-14" y="-14" width="28" height="28">
                    <div
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 8,
                        background: arenaTheme.dealerButton.bg,
                        color: arenaTheme.dealerButton.color,
                        border: '2px solid #00D4FF',
                        boxSizing: 'border-box',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 12,
                        fontWeight: 900,
                        lineHeight: 1,
                      }}
                    >
                      D
                    </div>
                  </foreignObject>
                ) : (
                  <>
                    <circle r="13" fill="#F8FAFC" stroke="#00D4FF" strokeWidth="2.2" />
                    <text
                      x="0"
                      y="4"
                      textAnchor="middle"
                      fill="#040D18"
                      fontSize="12"
                      fontWeight="900"
                    >
                      D
                    </text>
                  </>
                )}
              </g>
            )}
            {seat.isSB && (
              <g transform={`translate(${seat.innerX}, ${seat.innerY})`}>
                <rect
                  x="-22"
                  y="-11"
                  width="44"
                  height="22"
                  rx="4"
                  fill="#0B1220"
                  stroke="#38BDF8"
                  strokeWidth="1.5"
                />
                <text
                  x="0"
                  y="4"
                  textAnchor="middle"
                  fill="#BAE6FD"
                  fontSize="12"
                  fontWeight="800"
                >
                  0.5B
                </text>
              </g>
            )}
            {seat.isBB && (
              <g transform={`translate(${seat.innerX}, ${seat.innerY})`}>
                <rect
                  x="-20"
                  y="-11"
                  width="40"
                  height="22"
                  rx="4"
                  fill="#0B1220"
                  stroke="#4ADE80"
                  strokeWidth="1.5"
                />
                <text
                  x="0"
                  y="4"
                  textAnchor="middle"
                  fill="#86EFAC"
                  fontSize="12"
                  fontWeight="800"
                >
                  1BB
                </text>
              </g>
            )}
          </g>
        ))}

        {/* Seat Nodes */}
        {positionedSeats.map((seat) => {
          const boxW = seat.name.length > 4 ? 70 : 62;
          const boxH = 30;
          const fill = seat.isHighlighted ? '#00D4FF' : '#0B1220';
          const textColor = seat.isHighlighted ? '#040D18' : '#E2E8F0';
          const stroke = seat.isActive
            ? '#4ADE80'
            : seat.isHighlighted
              ? '#BAE6FD'
              : 'rgba(148, 163, 184, 0.45)';
          const posTag = seat.isIP ? 'IP' : seat.isOOP ? 'OOP' : null;
          const tagFill = seat.isIP ? '#4ADE80' : '#F87171';

          return (
            <g key={seat.name} transform={`translate(${seat.x}, ${seat.y})`}>
              {seat.isActive && (
                <rect
                  x={-boxW / 2 - 4}
                  y={-boxH / 2 - 4}
                  width={boxW + 8}
                  height={boxH + 8}
                  rx="8"
                  fill="none"
                  stroke="#4ADE80"
                  strokeWidth="1.6"
                  strokeDasharray="4 3"
                />
              )}
              <rect
                x={-boxW / 2}
                y={-boxH / 2}
                width={boxW}
                height={boxH}
                rx="6"
                fill={fill}
                stroke={stroke}
                strokeWidth={seat.isHighlighted ? '2' : '1.4'}
              />
              <text
                x="0"
                y="4"
                textAnchor="middle"
                fill={textColor}
                fontSize="12"
                fontWeight="800"
              >
                {seat.name}
              </text>
              {posTag && (
                <g transform={`translate(${boxW / 2 - 2}, ${-boxH / 2 - 4})`}>
                  <rect
                    x="-16"
                    y="-10"
                    width="34"
                    height="18"
                    rx="4"
                    fill="#040D18"
                    stroke={tagFill}
                    strokeWidth="1.2"
                  />
                  <text
                    x="1"
                    y="3"
                    textAnchor="middle"
                    fill={tagFill}
                    fontSize="12"
                    fontWeight="800"
                  >
                    {posTag}
                  </text>
                </g>
              )}
            </g>
          );
        })}
      </svg>
      </div>

      {/* Seat Badges & Note */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <span
          style={{
            padding: '4px 8px',
            borderRadius: 6,
            background: 'rgba(74, 222, 128, 0.14)',
            border: '1px solid rgba(74, 222, 128, 0.35)',
            color: '#86EFAC',
            fontSize: 12,
            fontWeight: 700,
          }}
        >
          IP = In Position (CO, BTN)
        </span>
        <span
          style={{
            padding: '4px 8px',
            borderRadius: 6,
            background: 'rgba(248, 113, 113, 0.14)',
            border: '1px solid rgba(248, 113, 113, 0.35)',
            color: '#FCA5A5',
            fontSize: 12,
            fontWeight: 700,
          }}
        >
          OOP = Out Of Position (SB, BB)
        </span>
        <span
          style={{
            padding: '4px 8px',
            borderRadius: 6,
            background: 'rgba(0, 212, 255, 0.12)',
            border: '1px solid rgba(0, 212, 255, 0.3)',
            color: '#BAE6FD',
            fontSize: 12,
            fontWeight: 700,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <span
            aria-hidden="true"
            style={{
              width: 18,
              height: 18,
              borderRadius: 4,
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
          <span>Dealer Button Puck</span>
        </span>
      </div>

      {caption && (
        <div style={{ fontSize: 13, color: '#CBD5E1', lineHeight: 1.55 }}>{caption}</div>
      )}
    </div>
  );
}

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
    note: 'Ten Through Ace Of The Exact Same Suit. All Four Suits Are Strictly Equal In Holdem.',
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
    losesTo: 'Higher Four Of A Kind Or Straight Flush',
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
    losesTo: 'Higher Trips In A Full House Or Four Of A Kind',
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
    losesTo: 'Higher-Ranked Flush Or Full House',
    note: 'Any Five Cards Of The Same Suit In Any Order. Compare The Highest Card First, Then Second Highest Down To The Fifth.',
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
    losesTo: 'Higher Trips, Straight, Flush, Or Better',
    note: 'Three Matching Ranks Plus Two Kickers. A Pocket Pair Hitting One Board Card Is A Disguised Set; Two Board Cards Make Trips.',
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
    losesTo: 'Higher Top Pair, Higher Second Pair, Or Three Of A Kind',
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
    losesTo: 'Higher One Pair, Two Pair, Or Better',
    note: 'Two Matching Ranks Plus Three Kickers. Most Showdowns In No-Limit Holdem Are Decided By One Pair And Kicker Strength.',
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
    losesTo: 'Any One Pair Or Stronger',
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

export function InlineHandRankingsExplorer() {
  const [selectedRank, setSelectedRank] = useState(1);
  const [showKickerProof, setShowKickerProof] = useState(false);

  const active = useMemo(
    () => HAND_RANKINGS_LADDER.find((item) => item.rank === selectedRank) || HAND_RANKINGS_LADDER[0],
    [selectedRank],
  );

  return (
    <section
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
            minHeight: 36,
            padding: '0 12px',
            borderRadius: 6,
            border: showKickerProof ? '1px solid #4ADE80' : '1px solid rgba(0, 212, 255, 0.35)',
            background: showKickerProof ? 'rgba(74, 222, 128, 0.18)' : 'rgba(0, 212, 255, 0.12)',
            color: showKickerProof ? '#86EFAC' : '#BAE6FD',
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
                minHeight: 40,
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
            <Card key={`${active.rank}-${c.rank}${c.suit}-${idx}`} rank={c.rank} suit={c.suit} size="small" animate="none" />
          ))}
        </div>

        {/* Beats / Loses To Callouts */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
          <div
            style={{
              padding: 12,
              borderRadius: 6,
              background: 'rgba(74, 222, 128, 0.1)',
              border: '1px solid rgba(74, 222, 128, 0.35)',
              display: 'grid',
              gap: 4,
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 800, color: '#4ADE80', textTransform: 'uppercase' }}>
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
            border: '1px solid rgba(74, 222, 128, 0.42)',
            display: 'grid',
            gap: 12,
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 800, color: '#4ADE80', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            Kicker &amp; Tie-Breaker Proof - Best 5-Card Rule In Action
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center' }}>
            <div style={{ display: 'grid', gap: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 800, color: '#4ADE80' }}>Hero (Ah Kd) - Wins</span>
              <div style={{ display: 'flex', gap: 6 }}>
                {KICKER_PROOF_HERO.map((c) => (
                  <Card key={`kp-h-${c.rank}${c.suit}`} rank={c.rank} suit={c.suit} size="small" animate="none" highlighted />
                ))}
              </div>
            </div>

            <div style={{ display: 'grid', gap: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 800, color: '#00D4FF' }}>Community Board (Ac 8d 8s 4c 2h)</span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {KICKER_PROOF_BOARD.map((c) => (
                  <Card
                    key={`kp-b-${c.rank}${c.suit}`}
                    rank={c.rank}
                    suit={c.suit}
                    size="small"
                    animate="none"
                    highlighted={c.plays}
                    dimmed={!c.plays}
                  />
                ))}
              </div>
            </div>

            <div style={{ display: 'grid', gap: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 800, color: '#FCA5A5' }}>Opponent (As Js) - Loses</span>
              <div style={{ display: 'flex', gap: 6 }}>
                {KICKER_PROOF_VILLAIN.map((c) => (
                  <Card key={`kp-v-${c.rank}${c.suit}`} rank={c.rank} suit={c.suit} size="small" animate="none" />
                ))}
              </div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
            <div style={{ padding: 10, borderRadius: 6, background: 'rgba(74, 222, 128, 0.1)', border: '1px solid rgba(74, 222, 128, 0.3)' }}>
              <strong style={{ fontSize: 13, color: '#86EFAC', display: 'block' }}>Hero Best 5 Cards: Ah - Ac - 8d - 8s - Kd</strong>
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
    </section>
  );
}

/**
 * 6. Interactive Legal Minimum-Raise & Pot-Builder Sandbox (Phase 1, Course 1.3)
 */
const BLIND_PRESETS = [
  { id: '1-2', label: '$1 / $2', sb: 1, bb: 2 },
  { id: '1-3', label: '$1 / $3', sb: 1, bb: 3 },
  { id: '2-5', label: '$2 / $5', sb: 2, bb: 5 },
];

function breakDownChipStack(amount) {
  let remaining = Math.max(0, Math.round(amount));
  const denoms = [
    { denomination: 100, label: '$100 Black' },
    { denomination: 25, label: '$25 Green' },
    { denomination: 5, label: '$5 Red' },
    { denomination: 1, label: '$1 White' },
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

export function InlineBetSizingSimulator() {
  const [blindId, setBlindId] = useState('1-2');
  const [facingBet, setFacingBet] = useState(20);
  const [yourRaise, setYourRaise] = useState(60);

  const blinds = useMemo(
    () => BLIND_PRESETS.find((b) => b.id === blindId) || BLIND_PRESETS[0],
    [blindId],
  );

  const minLegalRaiseTo = Math.max(facingBet * 2, facingBet + blinds.bb);
  const isLegalRaise = yourRaise >= minLegalRaiseTo;
  const effectiveRaise = isLegalRaise ? yourRaise : minLegalRaiseTo;
  const raiseIncrement = Math.max(effectiveRaise - facingBet, blinds.bb);
  const minLegalReRaise = effectiveRaise + raiseIncrement;
  const newPotSize = blinds.sb + blinds.bb + facingBet + effectiveRaise;
  const shortAllInExample = effectiveRaise + Math.max(1, Math.floor(raiseIncrement / 2));
  const chipBreakdown = useMemo(() => breakDownChipStack(effectiveRaise), [effectiveRaise]);

  return (
    <section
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
                  minHeight: 36,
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
              Facing Bet
            </label>
            <strong style={{ color: '#38BDF8' }}>${facingBet}</strong>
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
            Minimum Legal Raise Over ${facingBet}: <strong style={{ color: '#BAE6FD' }}>${minLegalRaiseTo}</strong>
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
            <strong style={{ color: isLegalRaise ? '#4ADE80' : '#F87171' }}>${yourRaise}</strong>
          </div>
          <input
            id="sp-bet-sim-raise"
            type="range"
            min={20}
            max={250}
            step={5}
            value={yourRaise}
            onChange={(e) => setYourRaise(Number(e.target.value))}
            style={{ width: '100%', accentColor: isLegalRaise ? '#4ADE80' : '#F87171', cursor: 'pointer' }}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: 12 }}>
            <span style={{ color: isLegalRaise ? '#86EFAC' : '#FCA5A5' }}>
              {isLegalRaise ? `Legal Raise (+$${raiseIncrement} Increment)` : `Below Min Legal Raise ($${minLegalRaiseTo})`}
            </span>
            {!isLegalRaise && (
              <button
                type="button"
                onClick={() => setYourRaise(minLegalRaiseTo)}
                style={{
                  minHeight: 30,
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
                Snap To ${minLegalRaiseTo}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Live Output Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10 }}>
        <div style={{ padding: 12, borderRadius: 6, background: 'rgba(0, 212, 255, 0.08)', border: '1px solid rgba(0, 212, 255, 0.28)' }}>
          <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>Raise Increment</div>
          <div style={{ fontSize: 20, fontWeight: 900, color: '#00D4FF', marginTop: 4 }}>${raiseIncrement}</div>
          <div style={{ fontSize: 12, color: '#CBD5E1', marginTop: 2 }}>
            ${effectiveRaise} - ${facingBet}
          </div>
        </div>

        <div style={{ padding: 12, borderRadius: 6, background: 'rgba(74, 222, 128, 0.08)', border: '1px solid rgba(74, 222, 128, 0.28)' }}>
          <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>Minimum Legal Re-Raise</div>
          <div style={{ fontSize: 20, fontWeight: 900, color: '#4ADE80', marginTop: 4 }}>${minLegalReRaise}</div>
          <div style={{ fontSize: 12, color: '#CBD5E1', marginTop: 2 }}>
            ${effectiveRaise} + ${raiseIncrement} Increment
          </div>
        </div>

        <div style={{ padding: 12, borderRadius: 6, background: 'rgba(56, 189, 248, 0.08)', border: '1px solid rgba(56, 189, 248, 0.28)' }}>
          <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>New Pot Size</div>
          <div style={{ fontSize: 20, fontWeight: 900, color: '#F8FAFC', marginTop: 4 }}>${newPotSize}</div>
          <div style={{ fontSize: 12, color: '#CBD5E1', marginTop: 2 }}>
            Blinds (${blinds.sb + blinds.bb}) + ${facingBet} + ${effectiveRaise}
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
          Chip Stack Visual For Your ${effectiveRaise} Raise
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
        <strong style={{ color: '#60A5FA' }}>All-In Short Raise Rule (TDA Rule 47):</strong>{' '}
        If A Short-Stacked Opponent Goes All-In For ${shortAllInExample} (Less Than The Full ${raiseIncrement} Increment Needed To Reach ${minLegalReRaise}), Their All-In Stands Legally, But It Does <strong style={{ color: '#F8FAFC' }}>Not Re-Open Betting</strong> For Players Who Already Acted.
      </div>
    </section>
  );
}

/**
 * 7. Interactive "Say It First - Live Casino Action Builder" (Phase 2, Course 2.2)
 */
const VERBAL_ACTION_SCENARIOS = [
  {
    id: 'one-chip-raise',
    shortLabel: 'Raise To $45 With $100 Chip',
    situation: 'Facing A $15 Bet And You Want To Raise To $45 Using One $100 Black Chip',
    silentTrap:
      'Tossing A Single $100 Chip Across The Line Silently Triggers The One-Chip Rule (TDA Rule 45). The Dealer Must Rule It A $15 Call And Return $85 Change - Your Raise Is Lost.',
    spokenWords: '"Raise to forty-five."',
    dealerRuling:
      'Spoken Intent Is Binding First. Say "Raise to forty-five", Then Drop The $100 Chip - The Dealer Makes $55 Change And Puts $45 Into Play.',
  },
  {
    id: 'call-25',
    shortLabel: 'Call $25 Bet',
    situation: 'Facing A $25 Bet And You Want To Call Cleanly Using A Larger Chip Or Stack',
    silentTrap:
      'Saying "I see your $25 and..." Or Dropping Two $25 Chips Silently Can Trigger A String-Bet Warning Or An Unintended $50 Min-Raise.',
    spokenWords: '"Call."',
    dealerRuling:
      'One Crisp Word Locks In The $25 Call Immediately. Place Your Chip(s) Forward And Let The Dealer Handle Any Change.',
  },
  {
    id: 'all-in-140',
    shortLabel: 'All-In For $140',
    situation: 'Moving Your Entire $140 Stack Into The Middle Across Multiple Barrels',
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
    shortLabel: 'Raise To $15 Over Limpers',
    situation: 'Preflop At $1/$2 Over Two $2 Limpers - You Want To Isolate To $15 Total',
    silentTrap:
      'Saying "Raise $15" Without The Word "To" Can Be Ruled As $15 MORE On Top Of $2 ($17 Total), And Pushing Chips One By One Risks A String Bet.',
    spokenWords: '"Raise to fifteen."',
    dealerRuling:
      'Including The Word "To" Eliminates Ambiguity Between Total Bet And Raise Increment. Slide Three $5 Red Chips Forward In One Clean Motion.',
  },
];

export function InlineVerbalActionSimulator() {
  const [selectedId, setSelectedId] = useState(VERBAL_ACTION_SCENARIOS[0].id);

  const active = useMemo(
    () => VERBAL_ACTION_SCENARIOS.find((item) => item.id === selectedId) || VERBAL_ACTION_SCENARIOS[0],
    [selectedId],
  );

  return (
    <section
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
            background: 'rgba(74, 222, 128, 0.14)',
            border: '1px solid rgba(74, 222, 128, 0.35)',
            color: '#86EFAC',
            fontSize: 12,
            fontWeight: 700,
          }}
        >
          100% TDA Rule Safe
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
            background: 'rgba(74, 222, 128, 0.1)',
            border: '1px solid rgba(74, 222, 128, 0.42)',
            display: 'grid',
            gap: 8,
            alignContent: 'start',
          }}
        >
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, color: '#4ADE80', textTransform: 'uppercase' }}>
            <CheckCircle2 size={15} aria-hidden="true" />
            <span>Exact Binding Spoken Words (100% TDA Safe)</span>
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
    </section>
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
      'Walk Straight To The Front Desk (The Brush Podium), Ask For The Stake You Want (Such As $1/$2 Or $1/$3 No-Limit Holdem), And Give Your First Name Or Players Card.',
    dialogue: [
      { speaker: 'You', line: '"Hi, can I get on the $1/$2 No-Limit list under Alex?"' },
      { speaker: 'Brush Desk', line: '"You are third on the board, Alex. Have a seat nearby and listen for your name."' },
    ],
    rookieMistake:
      'Walking Past The Podium And Sitting At An Empty Chair Unannounced - That Seat Often Belongs To Someone On Dinner Break Or Already Assigned From The Waitlist.',
  },
  {
    step: 2,
    title: 'Cage Buy-In & Chip Rack',
    subtitle: 'Convert Cash To Table Chips Before Sitting',
    summary:
      'Ask The Brush Whether To Buy Chips At The Main Cage Or From A Table Chip Runner. A Standard First Buy-In Is 100 Big Blinds ($200 At $1/$2) Carried In A Clear Plastic Rack.',
    dialogue: [
      { speaker: 'You', line: '"$200 in red $5 chips for $1/$2 Holdem, please."' },
      { speaker: 'Cashier', line: '"Forty reds in a rack - good luck at the table."' },
    ],
    rookieMistake:
      'Buying In For The Table Minimum (20-30 Big Blinds) Where A Single Flop Bet Commits Your Stack, Or Handing Cash To A Dealer Mid-Hand.',
  },
  {
    step: 3,
    title: 'Sitting Down & Posting Blinds',
    subtitle: 'Unload In 20-Chip Stacks And Wait For The Big Blind',
    summary:
      'Take Your Called Seat, Stack Your Chips Neatly In Barrels Of 20 With Big Denominations Visible In Front, And Tell The Dealer You Will Wait For The Big Blind.',
    dialogue: [
      { speaker: 'Dealer', line: '"Welcome in! Do you want to post the $2 blind now or wait for the Big Blind?"' },
      { speaker: 'You', line: '"I will wait for the Big Blind, thank you."' },
    ],
    rookieMistake:
      'Posting A Dead Blind From Early Position Just To Get Dealt Two Hands Earlier - Waiting For The Big Blind Saves Free Chips Every Session.',
  },
  {
    step: 4,
    title: 'Tipping Dealers & Protecting Cards',
    subtitle: 'Protect Your Hole Cards And Tip Smoothly After Winning Pots',
    summary:
      'Keep A Single Chip Or Card Guard On Top Of Your Two Cards Whenever You Are In A Hand. Slide A $1 White Chip (Or $2-$5 On Big Pots) Toward The Dealer When You Drag A Pot.',
    dialogue: [
      { speaker: 'Dealer', line: '"Two pair holds - pot pushes to Seat 4."' },
      { speaker: 'You', line: '(Slide a $1 white chip forward) "Thank you, dealer."' },
    ],
    rookieMistake:
      'Leaving Unprotected Cards Near The Center Muck Line Where A Fast Dealer Can Accidentally Sweep Them Dead, Or Tossing Tips Into The Next Pot.',
  },
  {
    step: 5,
    title: 'Racking Up & Cashing Out',
    subtitle: 'Finish The Hand, Rack Up Cleanly, And Verify At The Cage',
    summary:
      'Wait Until The Hand Is Complete, Ask The Brush Or Dealer For An Empty Rack, Fill Your 20-Chip Barrels, Thank The Table, And Walk Straight To The Casino Cage To Cash Out.',
    dialogue: [
      { speaker: 'You', line: '"Could I grab a rack please? Good playing with everyone."' },
      { speaker: 'Cashier', line: '"Total comes to $345 - three hundreds, two twenties, and a five."' },
    ],
    rookieMistake:
      'Removing Chips Into Your Pocket While Still Seated (Going South Is Strictly Prohibited) Or Leaving Your Rack Unattended While Stepping Away.',
  },
];

export function InlineFirstCasinoWalkthrough() {
  const [stepIndex, setStepIndex] = useState(0);
  const active = CASINO_WALKTHROUGH_STEPS[stepIndex] || CASINO_WALKTHROUGH_STEPS[0];

  return (
    <section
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
                minHeight: 40,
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
              <strong style={{ color: row.speaker === 'You' ? '#4ADE80' : '#38BDF8' }}>{row.speaker}:</strong>{' '}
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
              minHeight: 36,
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
              minHeight: 36,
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
    </section>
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
    advantageSummary: 'Only 4 Seats Left Behind; Gains Solid Postflop Position Whenever Both Blinds Defend.',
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
    heatBg: 'rgba(74, 222, 128, 0.22)',
    heatBorder: 'rgba(74, 222, 128, 0.6)',
    sampleHands: ['AA - 22', 'All Suited Aces', 'KQs - K2s, QJs - Q6s', 'Suited Connectors 54s+ & One-Gappers', 'A2o+, K9o+, QTo+, JTo'],
    advantageRating: 5,
    advantageSummary: 'Maximum Leverage - Guaranteed To Act Last On Flop, Turn, And River With Complete Information.',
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
    fullName: 'Big Blind (Closing Action Defender)',
    openFreq: 'Defend vs Open',
    heatBg: 'rgba(96, 165, 250, 0.16)',
    heatBorder: 'rgba(96, 165, 250, 0.48)',
    sampleHands: ['3-Bet Value: QQ+, AKs, AQs, AKo', 'Defend Call Vs BTN: Most Suited Hands, Pairs & Broadways', 'Tighten Strictly Vs UTG Opens'],
    advantageRating: 2,
    advantageSummary: 'Already Has 1BB Invested And Closes Preflop Action, Offering Strong Pot Odds Despite Acting Early Postflop.',
    beginnerMistake:
      'Over-Folding To Small Late-Position Opens (Ignoring Your 1BB Discount) Or Calling Huge UTG Raises With Dominated Offsuit Hands.',
  },
];

export function InlinePositionRangeHeatStrip() {
  const [selectedSeat, setSelectedSeat] = useState('BTN');

  const activeProfile =
    SEAT_RANGE_PROFILES.find((item) => item.seat === selectedSeat) || SEAT_RANGE_PROFILES[3];

  return (
    <section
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
              <span style={{ fontSize: 12, fontWeight: 700, color: item.seat === 'BTN' ? '#86EFAC' : '#BAE6FD' }}>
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
            <span style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>Opening Frequency:</span>
            <strong style={{ fontSize: 20, fontWeight: 900, color: '#4ADE80' }}>{activeProfile.openFreq}</strong>
          </div>
          <div style={{ fontSize: 12, fontWeight: 800, color: '#38BDF8', textTransform: 'uppercase', marginTop: 4 }}>
            Sample Opening Hands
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
            <strong style={{ fontSize: 13, color: '#4ADE80' }}>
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
                  ? '#4ADE80'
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
