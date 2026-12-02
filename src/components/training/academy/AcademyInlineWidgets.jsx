/**
 * AcademyInlineWidgets.jsx
 * ===========================================================================
 * Interactive visual learning widgets embedded inside Zero-To-Hero Academy
 * micro-lessons:
 *   1. SvgOvalPokerTable      - Responsive 6-Max / 9-Max oval SVG diagram
 *   2. InlinePotOddsSandbox   - Live sliders powered by pokerMath.js
 *   3. InlineMatchupVisualizer - 5 classic matchups powered by matchupMathInsights.mjs
 *   4. InlineVarianceSimulator - Deterministic 100-session play-credit variance curve
 * ===========================================================================
 */

import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Calculator,
  Compass,
  RefreshCw,
  Swords,
} from 'lucide-react';
import Card from '../Card';
import {
  hitByRiver,
  hitOnRiver,
  pct,
  requiredEquity,
  riskOfRuin,
  ruleOfFour,
  ruleOfTwo,
} from '../../../lib/learn/pokerMath';
import { computeMatchupMathInsights } from '../../../lib/seo/matchupMathInsights.mjs';
import { countLabel } from '../../../lib/format/countLabel.mjs';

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

      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        role="img"
        aria-label={`${isNineMax ? '9-Max' : '6-Max'} Poker Table Diagram Showing ${isPostflop ? 'Postflop' : 'Preflop'} Clockwise Action`}
        style={{ display: 'block', maxHeight: 310 }}
      >
        <defs>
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

        {/* Inner Dark Felt With Bright Cyan Border */}
        <rect
          x="100"
          y="76"
          width="460"
          height="204"
          rx="102"
          ry="102"
          fill="#071923"
          stroke="#00D4FF"
          strokeWidth="2.5"
        />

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
          }}
        >
          D = Dealer Button Puck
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
          background: '#0B1220',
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
