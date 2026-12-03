/**
 * Phase1Widgets.jsx
 * ===========================================================================
 * Lazy-loaded Phase 1 inline interactive sandboxes (Courses 1.1 - 1.4):
 *   - SvgOvalPokerTable
 *   - InlineHandRankingsExplorer
 *   - InlineBetSizingSimulator
 *   - InlinePositionRangeHeatStrip
 * ===========================================================================
 */

import React, { useId, useMemo, useState } from 'react';
import { Award, Coins, Compass, Play, ShieldAlert } from 'lucide-react';
import Card from '../../Card';
import Chip from '../../Chip';
import { countLabel } from '../../../../lib/format/countLabel.mjs';
import { useClubArenaTableTheme } from '../../../../lib/academy/useClubArenaTableTheme';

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
