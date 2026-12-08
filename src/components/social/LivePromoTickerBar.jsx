/**
 * Live High-Hand Countdown & Tournament Overlay Ticker Bar
 *
 * Displays active High Hand leader + live 1-second countdown timer and
 * Tournament Guarantee Overlay alerts on Social Media club cards, Club Social
 * Pages, Poker Near Me venue detail pages, /embed/club/[slug], and /display/[slug].
 *
 * Uses strictly approved dark-console cyan/emerald/slate accents (zero yellow/gold/amber/purple/pink).
 */
import React, { useState, useEffect } from 'react';
import { Flame, Trophy, Clock } from 'lucide-react';

function formatCountdown(targetIso, nowMs) {
  if (!targetIso) return null;
  const targetMs = Date.parse(targetIso);
  if (!Number.isFinite(targetMs)) return null;
  const diffSec = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export default function LivePromoTickerBar({
  highHandTicker = null,
  tournaments = [],
  progressiveJackpots = [],
  compact = false,
  highContrast = false,
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  const hasTimer = Boolean(highHandTicker?.next_payout_at);
  useEffect(() => {
    if (!hasTimer) return undefined;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [hasTimer]);

  const overlayTournaments = (Array.isArray(tournaments) ? tournaments : []).filter(
    (t) => Number(t?.overlay_amount || 0) > 0
  );
  const topOverlay = overlayTournaments.sort((a, b) => Number(b.overlay_amount || 0) - Number(a.overlay_amount || 0))[0] || null;
  const activeJackpots = (Array.isArray(progressiveJackpots) ? progressiveJackpots : []).filter(
    (j) => j && Number(j.current_amount || 0) > 0
  );
  const topJackpot = activeJackpots[0] || null;

  if (!highHandTicker && !topOverlay && !topJackpot) return null;

  const countdown = formatCountdown(highHandTicker?.next_payout_at, nowMs);
  const bg = highContrast ? '#000000' : '#0F172A';
  const border = highContrast ? '2px solid #38BDF8' : '1px solid #334155';

  if (compact) {
    return (
      <div
        data-testid="live-promo-ticker-compact"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 6,
          marginTop: 6,
        }}
      >
        {highHandTicker && (
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              padding: '3px 8px',
              borderRadius: 999,
              background: 'rgba(16, 185, 129, 0.16)',
              border: '1px solid rgba(16, 185, 129, 0.45)',
              color: '#34D399',
              fontSize: 11,
              fontWeight: 700,
            }}
          >
            <Flame size={11} />
            High Hand{highHandTicker.prize_amount ? ` $${Number(highHandTicker.prize_amount).toLocaleString()}` : ''}
            {countdown ? ` · ${countdown}` : ''}
          </span>
        )}
        {topJackpot && (
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              padding: '3px 8px',
              borderRadius: 999,
              background: 'rgba(56, 189, 248, 0.16)',
              border: '1px solid rgba(56, 189, 248, 0.45)',
              color: '#38BDF8',
              fontSize: 11,
              fontWeight: 700,
            }}
          >
            <Flame size={11} />
            {topJackpot.name || 'Bad Beat Jackpot'} ${Number(topJackpot.current_amount).toLocaleString()}
          </span>
        )}
        {topOverlay && (
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              padding: '3px 8px',
              borderRadius: 999,
              background: 'rgba(34, 211, 238, 0.15)',
              border: '1px solid rgba(34, 211, 238, 0.4)',
              color: '#22D3EE',
              fontSize: 11,
              fontWeight: 700,
            }}
          >
            <Trophy size={11} />
            ${Number(topOverlay.overlay_amount).toLocaleString()} Overlay Live
          </span>
        )}
      </div>
    );
  }

  return (
    <div
      data-testid="live-promo-ticker"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        padding: '10px 12px',
        borderRadius: 10,
        background: bg,
        border,
      }}
    >
      {highHandTicker && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '3px 8px',
                borderRadius: 6,
                background: 'rgba(16, 185, 129, 0.18)',
                color: '#34D399',
                fontSize: 11,
                fontWeight: 800,
                letterSpacing: '0.02em',
              }}
            >
              <Flame size={12} />
              Live High Hand
            </span>
            <span style={{ fontSize: 13, fontWeight: 800, color: '#F8FAFC' }}>
              {highHandTicker.hand_description || 'Qualifying High Hand'}
            </span>
            <span style={{ fontSize: 12, color: '#94A3B8' }}>
              {highHandTicker.player_name}
              {highHandTicker.table_number != null ? ` · Table ${highHandTicker.table_number}` : ''}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {highHandTicker.prize_amount != null && Number(highHandTicker.prize_amount) > 0 && (
              <span style={{ fontSize: 14, fontWeight: 800, color: '#34D399' }}>
                ${Number(highHandTicker.prize_amount).toLocaleString()}
              </span>
            )}
            {countdown && (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  padding: '3px 8px',
                  borderRadius: 6,
                  background: '#1E293B',
                  border: '1px solid #334155',
                  color: '#38BDF8',
                  fontSize: 12,
                  fontWeight: 800,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                <Clock size={12} />
                Next Payout {countdown}
              </span>
            )}
          </div>
        </div>
      )}

      {topJackpot && (
        <div
          data-testid="live-jackpot-odometer"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 8,
            paddingTop: highHandTicker ? 8 : 0,
            borderTop: highHandTicker ? '1px solid #1E293B' : 'none',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '3px 8px',
                borderRadius: 6,
                background: 'rgba(56, 189, 248, 0.16)',
                color: '#38BDF8',
                fontSize: 11,
                fontWeight: 800,
              }}
            >
              <Flame size={12} />
              Progressive Jackpot
            </span>
            <span style={{ fontSize: 13, fontWeight: 700, color: '#F8FAFC' }}>
              {topJackpot.name || 'Bad Beat Jackpot'}
            </span>
          </div>
          <div style={{ fontSize: 15, fontWeight: 900, color: '#34D399', fontVariantNumeric: 'tabular-nums' }}>
            ${Number(topJackpot.current_amount).toLocaleString()}
          </div>
        </div>
      )}

      {topOverlay && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 8,
            paddingTop: highHandTicker ? 8 : 0,
            borderTop: highHandTicker ? '1px solid #1E293B' : 'none',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '3px 8px',
                borderRadius: 6,
                background: 'rgba(34, 211, 238, 0.16)',
                color: '#22D3EE',
                fontSize: 11,
                fontWeight: 800,
              }}
            >
              <Trophy size={12} />
              Overlay Alert
            </span>
            <span style={{ fontSize: 13, fontWeight: 700, color: '#F8FAFC' }}>
              {topOverlay.name}
            </span>
            {topOverlay.current_level != null && (
              <span style={{ fontSize: 12, color: '#94A3B8' }}>
                Level {topOverlay.current_level}
              </span>
            )}
          </div>
          <div style={{ fontSize: 13, fontWeight: 800, color: '#22D3EE' }}>
            ${Number(topOverlay.overlay_amount).toLocaleString()} Overlay
            {topOverlay.guaranteed_pool ? ` · $${Number(topOverlay.guaranteed_pool).toLocaleString()} GTD` : ''}
          </div>
        </div>
      )}
    </div>
  );
}
