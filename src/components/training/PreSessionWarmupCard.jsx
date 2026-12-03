/**
 * Cross-Hub Pre-Session Warmup Widget
 * Zero-blocking client bridge linking Bankroll Manager, Tournament Prep, and
 * Poker Near Me directly into a tailored 10-hand PioSOLVER / Nash warmup.
 */
import React from 'react';
import Link from 'next/link';

const WARMUP_PROFILES = [
  {
    id: 'live-cash',
    label: 'Live $2/$5 Cash',
    liveLabel: 'Live 9-Max Straddle Cash',
    detail: 'Deep 3-Bet & Overbet Spots',
    liveDetail: 'Deep 200BB Straddle & Multiway Spots',
    href: '/hub/training/arena/cash-007?level=1&source=pre-session-warmup',
  },
  {
    id: 'mtt-bba',
    label: '9-Max BBA MTT',
    detail: 'Squeeze & Bubble ICM',
    href: '/hub/training/arena/mtt-010?level=1&source=pre-session-warmup',
  },
  {
    id: 'pko-bounty',
    label: 'PKO Bounty MTT',
    detail: 'Converged Nash Bounty Ranges',
    href: '/hub/training/arena/mtt-005?level=1&source=pre-session-warmup',
  },
  {
    id: 'sm2-leaks',
    label: '5-Min GTO Diagnostic',
    detail: 'BB/100 Leak Index & 14-Day Plan',
    href: '/hub/training/diagnostic?source=pre-session-warmup',
  },
];

export default function PreSessionWarmupCard({
  contextLabel = 'Pre-Session GTO Warmup',
  compact = false,
  venueName = '',
  gameFormat = '',
  stakesLabel = '',
}) {
  const normalizedFormat = String(gameFormat || '').toLowerCase();
  const highlightedId = normalizedFormat === 'mtt'
    ? 'mtt-bba'
    : (normalizedFormat === 'live' || normalizedFormat === 'cash')
      ? 'live-cash'
      : '';
  const resolvedHeading = venueName
    ? `${contextLabel} - ${venueName}`
    : contextLabel;
  const resolvedSubtitle = stakesLabel
    ? `Drill 10 Verified PioSOLVER 3.8.0 Or Nash Hands Tailored For ${stakesLabel} Before You Sit Down.`
    : normalizedFormat === 'live'
      ? 'Drill 10 Verified Live 9-Max Straddle & Deep-Stack PioSOLVER 3.8.0 Hands Before You Sit Down.'
      : 'Drill 10 Verified PioSOLVER 3.8.0 Or Nash Hands Before You Sit Down.';

  return (
    <section
      data-pre-session-warmup="true"
      data-warmup-format={normalizedFormat || 'default'}
      style={{
        padding: compact ? '12px 14px' : '16px 18px',
        borderRadius: 8,
        background: 'rgba(6, 20, 36, 0.88)',
        border: '1px solid rgba(56, 189, 248, 0.32)',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: '0.06em', color: '#38bdf8', textTransform: 'uppercase' }}>
            {resolvedHeading}
          </div>
          <div style={{ fontSize: 13, color: '#cbd5e1', marginTop: 2 }}>
            {resolvedSubtitle}
          </div>
        </div>
        <Link
          href="/hub/training/spot-lab"
          style={{
            fontSize: 12,
            fontWeight: 700,
            color: '#6ee7b7',
            textDecoration: 'none',
          }}
        >
          Open Spot Lab →
        </Link>
      </div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: compact ? 'repeat(2, minmax(0, 1fr))' : 'repeat(auto-fit, minmax(150px, 1fr))',
          gap: 8,
        }}
      >
        {WARMUP_PROFILES.map((item) => {
          const isHighlighted = highlightedId === item.id;
          const displayLabel = normalizedFormat === 'live' && item.liveLabel ? item.liveLabel : item.label;
          const displayDetail = normalizedFormat === 'live' && item.liveDetail ? item.liveDetail : item.detail;
          return (
            <Link
              key={item.id}
              href={item.href}
              data-warmup-profile={item.id}
              data-warmup-recommended={isHighlighted ? 'true' : undefined}
              style={{
                padding: '9px 10px',
                borderRadius: 8,
                background: isHighlighted ? 'rgba(14, 165, 233, 0.2)' : 'rgba(15, 23, 42, 0.8)',
                border: isHighlighted ? '2px solid #38bdf8' : '1px solid rgba(134, 218, 255, 0.24)',
                textDecoration: 'none',
                display: 'flex',
                flexDirection: 'column',
                gap: 2,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                <strong style={{ fontSize: 12, color: '#f8fafc' }}>{displayLabel}</strong>
                {isHighlighted && (
                  <span style={{ fontSize: 10, fontWeight: 800, color: '#6ee7b7', textTransform: 'uppercase' }}>
                    Best Fit
                  </span>
                )}
              </div>
              <span style={{ fontSize: 12, color: '#94a3b8' }}>{displayDetail}</span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
