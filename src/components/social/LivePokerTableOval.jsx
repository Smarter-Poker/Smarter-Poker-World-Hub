/**
 * LivePokerTableOval
 *
 * Renders a live cash or tournament poker table on a club/casino/charity/home-game
 * social media page using the black-rail, bubble-free ocean-blue casino table felt.
 *
 * Center branding:
 *   1. Club logo on top (when available)
 *   2. Club name + table number under it
 *   3. Game & stakes (cash) OR Tournament name / level (tournament) under it
 *
 * Seat rules:
 *   - Every seated player displays their profile photo or an illustrated poker avatar
 *     (never bare letter circles).
 *   - Cash tables NEVER display player time remaining / session timers.
 *   - Tournament tables display each player's live chip stack when available
 *     (formatted as chips, never prefixed with "$").
 */
import React, { useEffect, useRef, useState } from 'react';
import { resolveSocialPlayerAvatar, fallbackSocialPlayerAvatar } from '../../lib/social/playerAvatar.mjs';

const TABLE_FELT_URL = '/images/club-arena-table/ocean-blue-felt-landscape.webp';
const ROOM_BG_URL = '/images/club-arena-table/ocean-abyss-room.webp';

function seatCoords(maxSeats) {
  const n = Number(maxSeats) || 9;
  if (n <= 6) {
    return [
      { left: 26, top: 15 },
      { left: 74, top: 15 },
      { left: 90, top: 50 },
      { left: 74, top: 85 },
      { left: 26, top: 85 },
      { left: 10, top: 50 },
    ];
  }
  if (n <= 8) {
    return [
      { left: 27, top: 14 },
      { left: 50, top: 11 },
      { left: 73, top: 14 },
      { left: 90, top: 38 },
      { left: 88, top: 72 },
      { left: 68, top: 86 },
      { left: 32, top: 86 },
      { left: 11, top: 56 },
    ];
  }
  if (n >= 10) {
    return [
      { left: 26, top: 13 },
      { left: 50, top: 10 },
      { left: 74, top: 13 },
      { left: 90, top: 33 },
      { left: 90, top: 65 },
      { left: 76, top: 85 },
      { left: 58, top: 88 },
      { left: 24, top: 85 },
      { left: 10, top: 65 },
      { left: 10, top: 33 },
    ];
  }
  // Standard 9-max poker table coordinates
  return [
    { left: 27, top: 14 },
    { left: 50, top: 11 },
    { left: 73, top: 14 },
    { left: 89, top: 34 },
    { left: 89, top: 68 },
    { left: 73, top: 86 },
    { left: 27, top: 86 },
    { left: 11, top: 68 },
    { left: 11, top: 34 },
  ];
}

export function formatChipStack(chips) {
  const n = Number(chips);
  if (!Number.isFinite(n) || n <= 0) return null;
  if (n >= 1_000_000) {
    const m = n / 1_000_000;
    return `${m % 1 === 0 ? m.toFixed(0) : m.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')}M`;
  }
  return Math.round(n).toLocaleString('en-US');
}

export default function LivePokerTableOval({
  clubName = 'Poker Club',
  clubLogoUrl = null,
  tableLabel = 'Table 1',
  gameLabel = 'NLH',
  stakesLabel = '',
  maxSeats = 9,
  seats = [],
  dealerName = null,
  isTournament = false,
  tournamentSublabel = '',
}) {
  const containerRef = useRef(null);
  const [boxWidth, setBoxWidth] = useState(640);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const update = () => {
      const w = el.clientWidth;
      if (w > 0) setBoxWidth(w);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const scale = Math.max(0.52, Math.min(1.08, boxWidth / 760));
  const coords = seatCoords(maxSeats);
  const seatCount = Math.max(2, Math.min(coords.length, Number(maxSeats) || 9));
  const seatMap = new Map();
  for (const s of Array.isArray(seats) ? seats : []) {
    if (!s || s.status === 'waitlist') continue;
    const num = Number(s.seat_number);
    if (Number.isFinite(num) && num >= 1) seatMap.set(num, s);
  }

  const avatarPx = Math.round(34 * scale);
  const pillPadY = Math.max(3, Math.round(5 * scale));
  const pillPadX = Math.max(5, Math.round(8 * scale));
  const nameFont = Math.max(9.5, +(11.5 * scale).toFixed(1));
  const subFont = Math.max(8.5, +(10 * scale).toFixed(1));
  const logoPx = Math.round(38 * scale);

  return (
    <div
      ref={containerRef}
      data-live-poker-table-oval={isTournament ? 'tournament' : 'cash'}
      style={{
        position: 'relative',
        width: '100%',
        aspectRatio: '999 / 580',
        minHeight: 220,
        backgroundImage: `linear-gradient(180deg, rgba(4, 13, 24, 0.52), rgba(4, 13, 24, 0.7)), url(${ROOM_BG_URL})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        overflow: 'hidden',
        userSelect: 'none',
      }}
    >
      {/* Black-Rail Ocean-Blue Felt Table */}
      <img
        src={TABLE_FELT_URL}
        alt=""
        aria-hidden="true"
        draggable={false}
        style={{
          position: 'absolute',
          inset: '3% 4%',
          width: '92%',
          height: '94%',
          objectFit: 'contain',
          pointerEvents: 'none',
        }}
      />

      {/* Center Felt Branding: Club Logo -> Club Name + Table # -> Game & Stakes */}
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: '50%',
          transform: 'translate(-50%, -50%)',
          textAlign: 'center',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: Math.max(2, Math.round(4 * scale)),
          maxWidth: '46%',
          pointerEvents: 'none',
        }}
      >
        {clubLogoUrl && (
          <img
            src={clubLogoUrl}
            alt={clubName}
            style={{
              width: logoPx,
              height: logoPx,
              borderRadius: '50%',
              objectFit: 'cover',
              border: '1.5px solid rgba(255, 255, 255, 0.45)',
              boxShadow: '0 2px 10px rgba(0, 0, 0, 0.55)',
              background: '#0A1829',
            }}
          />
        )}
        <div
          style={{
            fontSize: Math.max(9.5, +(11.5 * scale).toFixed(1)),
            fontWeight: 800,
            letterSpacing: '0.09em',
            textTransform: 'uppercase',
            color: 'rgba(242, 247, 255, 0.88)',
            textShadow: '0 1px 4px rgba(0,0,0,0.65)',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            maxWidth: '100%',
          }}
        >
          {clubName}{tableLabel ? ` · ${tableLabel}` : ''}
        </div>
        <div
          style={{
            fontSize: Math.max(12, +(16 * scale).toFixed(1)),
            fontWeight: 900,
            color: '#FFFFFF',
            lineHeight: 1.1,
            textShadow: '0 2px 6px rgba(0,0,0,0.65)',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            maxWidth: '100%',
          }}
        >
          {gameLabel}
        </div>
        {(stakesLabel || tournamentSublabel) && (
          <div
            style={{
              fontSize: Math.max(10, +(12.5 * scale).toFixed(1)),
              fontWeight: 700,
              color: '#CBD5E1',
              textShadow: '0 1px 4px rgba(0,0,0,0.65)',
              whiteSpace: 'nowrap',
            }}
          >
            {isTournament ? (tournamentSublabel || stakesLabel) : stakesLabel}
          </div>
        )}
      </div>

      {/* Seats Around Oval */}
      {Array.from({ length: seatCount }).map((_, idx) => {
        const seatNum = idx + 1;
        const pos = coords[idx];
        const seat = seatMap.get(seatNum) || null;
        const isOccupied = Boolean(seat);
        const isBreak = seat?.status === 'meal_break' || seat?.status === 'paused';
        const isRight = pos.left > 62;
        const seed = `${tableLabel}-s${seatNum}-${seat?.player_name || ''}`;
        const avatarSrc = isOccupied ? resolveSocialPlayerAvatar(seat?.avatar_url, seed) : null;
        const chipsFormatted = isTournament && isOccupied ? formatChipStack(seat?.current_chips) : null;

        return (
          <div
            key={seatNum}
            data-seat-number={seatNum}
            data-seat-occupied={isOccupied ? 'true' : 'false'}
            style={{
              position: 'absolute',
              left: `${pos.left}%`,
              top: `${pos.top}%`,
              transform: 'translate(-50%, -50%)',
              display: 'flex',
              flexDirection: isRight ? 'row-reverse' : 'row',
              alignItems: 'center',
              gap: Math.max(4, Math.round(7 * scale)),
              padding: `${pillPadY}px ${pillPadX}px`,
              borderRadius: Math.max(8, Math.round(12 * scale)),
              background: isOccupied ? 'rgba(6, 16, 30, 0.92)' : 'rgba(6, 16, 30, 0.62)',
              border: isOccupied
                ? '1.5px solid rgba(56, 189, 248, 0.55)'
                : '1px dashed rgba(148, 163, 184, 0.45)',
              boxShadow: isOccupied ? '0 4px 14px rgba(0, 0, 0, 0.65)' : 'none',
              maxWidth: Math.round(156 * scale),
              minWidth: isOccupied ? Math.round(104 * scale) : Math.round(72 * scale),
              zIndex: isOccupied ? 3 : 2,
            }}
          >
            {isOccupied ? (
              <img
                src={avatarSrc}
                alt={seat.player_name || `Seat ${seatNum}`}
                onError={(e) => {
                  const fallback = fallbackSocialPlayerAvatar(seed);
                  if (e.currentTarget && !e.currentTarget.src.endsWith(fallback)) {
                    e.currentTarget.src = fallback;
                  }
                }}
                style={{
                  width: avatarPx,
                  height: avatarPx,
                  borderRadius: '50%',
                  objectFit: 'cover',
                  border: '1.5px solid rgba(125, 211, 252, 0.75)',
                  background: '#0F172A',
                  flexShrink: 0,
                }}
              />
            ) : (
              <div
                style={{
                  width: Math.round(22 * scale),
                  height: Math.round(22 * scale),
                  borderRadius: '50%',
                  border: '1px solid rgba(148, 163, 184, 0.55)',
                  color: '#94A3B8',
                  fontSize: subFont,
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                {seatNum}
              </div>
            )}

            <div style={{ minWidth: 0, textAlign: isRight ? 'right' : 'left' }}>
              <div
                style={{
                  fontSize: nameFont,
                  fontWeight: 800,
                  color: isOccupied ? '#F8FAFC' : '#94A3B8',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  lineHeight: 1.15,
                }}
              >
                {isOccupied ? (seat.player_name || 'Seated Player') : 'Open'}
              </div>
              {isOccupied && isTournament && chipsFormatted && (
                <div
                  data-player-chips={chipsFormatted}
                  style={{
                    fontSize: subFont,
                    fontWeight: 800,
                    color: '#34D399',
                    fontVariantNumeric: 'tabular-nums',
                    lineHeight: 1.2,
                  }}
                >
                  {chipsFormatted} Chips
                </div>
              )}
              {isOccupied && isBreak && (
                <div style={{ fontSize: subFont, fontWeight: 700, color: '#38BDF8', lineHeight: 1.15 }}>
                  On Break
                </div>
              )}
            </div>
          </div>
        );
      })}

      {/* Dealer Puck */}
      {dealerName && (
        <div
          style={{
            position: 'absolute',
            left: '50%',
            bottom: '4%',
            transform: 'translateX(-50%)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 2,
            zIndex: 4,
            pointerEvents: 'none',
          }}
        >
          <div
            style={{
              width: Math.round(24 * scale),
              height: Math.round(24 * scale),
              borderRadius: '50%',
              background: '#F8FAFC',
              color: '#0F172A',
              fontSize: Math.max(10, +(12 * scale).toFixed(1)),
              fontWeight: 900,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 2px 8px rgba(0, 0, 0, 0.55)',
            }}
          >
            D
          </div>
          <span
            style={{
              fontSize: Math.max(9, +(10.5 * scale).toFixed(1)),
              fontWeight: 700,
              color: '#E2E8F0',
              textShadow: '0 1px 4px rgba(0, 0, 0, 0.9)',
              whiteSpace: 'nowrap',
            }}
          >
            {dealerName}
          </span>
        </div>
      )}
    </div>
  );
}
