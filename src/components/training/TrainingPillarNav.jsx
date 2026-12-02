/**
 * 5-Pillar Training Hub Navigation Strip
 * Consolidates discovery across the Training suite into 5 clean pillars while
 * preserving every legacy URL and redirect.
 */
import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';

export const TRAINING_PILLARS = Object.freeze([
  { id: 'arena', label: 'Play Arena', href: '/hub/training', match: ['/hub/training'], matchArena: true },
  { id: 'spot-lab', label: 'Spot & Range Lab', href: '/hub/training/spot-lab', match: ['/hub/training/spot-lab', '/hub/training/preflop-charts', '/hub/training/custom-solve'] },
  { id: 'diagnostic', label: 'Diagnostic & Leaks', href: '/hub/training/diagnostic', match: ['/hub/training/diagnostic', '/hub/training/hand-history-upload', '/hub/training/live-hud-sync'] },
  { id: 'daily-pvp', label: 'Daily & PvP', href: '/hub/training/pvp-lobby', match: ['/hub/training/pvp-lobby', '/hub/training/daily-challenge'] },
  { id: 'calculators', label: 'Pro Calculators', href: '/hub/training/rake-solutions', match: ['/hub/training/rake-solutions', '/hub/training/custom-rake', '/hub/training/icm-simulator', '/hub/training/tournament-prep'] },
]);

export default function TrainingPillarNav() {
  const router = useRouter();
  const pathname = router?.pathname || '';

  return (
    <nav
      aria-label="Training Five Pillar Navigation"
      data-training-pillar-nav="true"
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: 6,
        marginTop: 8,
        padding: '6px 8px',
        borderRadius: 10,
        background: 'rgba(6, 18, 32, 0.72)',
        border: '1px solid rgba(134, 218, 255, 0.2)',
      }}
    >
      {TRAINING_PILLARS.map((pillar) => {
        const active = (pillar.matchArena && pathname.includes('/arena/'))
          || pillar.match.some((m) => (m === '/hub/training' ? pathname === m : pathname.startsWith(m)));
        return (
          <Link
            key={pillar.id}
            href={pillar.href}
            data-training-pillar={pillar.id}
            aria-current={active ? 'page' : undefined}
            style={{
              padding: '5px 10px',
              borderRadius: 7,
              fontSize: 12,
              fontWeight: 700,
              textDecoration: 'none',
              border: active ? '1px solid rgba(56, 189, 248, 0.7)' : '1px solid rgba(255,255,255,0.1)',
              background: active ? 'rgba(14, 165, 233, 0.24)' : 'rgba(15, 23, 42, 0.55)',
              color: active ? '#e0f2fe' : '#cbd5e1',
            }}
          >
            {pillar.label}
          </Link>
        );
      })}
    </nav>
  );
}
