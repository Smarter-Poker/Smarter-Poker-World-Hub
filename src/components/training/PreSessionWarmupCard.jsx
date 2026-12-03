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
    detail: 'Deep 3-Bet & Overbet Spots',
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

export default function PreSessionWarmupCard({ contextLabel = 'Pre-Session GTO Warmup', compact = false }) {
  return (
    <section
      data-pre-session-warmup="true"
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
          <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: '0.06em', color: '#7dd3fc', textTransform: 'uppercase' }}>
            {contextLabel}
          </div>
          <div style={{ fontSize: 13, color: '#cbd5e1', marginTop: 2 }}>
            Drill 10 Verified PioSOLVER 3.8.0 Or Nash Hands Before You Sit Down.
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
        {WARMUP_PROFILES.map((item) => (
          <Link
            key={item.id}
            href={item.href}
            data-warmup-profile={item.id}
            style={{
              padding: '9px 10px',
              borderRadius: 8,
              background: 'rgba(15, 23, 42, 0.8)',
              border: '1px solid rgba(134, 218, 255, 0.24)',
              textDecoration: 'none',
              display: 'flex',
              flexDirection: 'column',
              gap: 2,
            }}
          >
            <strong style={{ fontSize: 12, color: '#f8fafc' }}>{item.label}</strong>
            <span style={{ fontSize: 12, color: '#94a3b8' }}>{item.detail}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
