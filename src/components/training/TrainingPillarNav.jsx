/**
 * 5-Pillar Training Hub Navigation Strip
 * Consolidates discovery across the Training suite into 5 clean pillars while
 * preserving every legacy URL and redirect.
 */
import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';

export const TRAINING_PILLARS = Object.freeze([
  {
    id: 'arena',
    label: 'Play Arena',
    href: '/hub/training',
    matchArena: true,
    matchSegments: ['/category/', '/clinic/'],
    match: [
      '/hub/training',
      '/hub/training/play-mode',
      '/hub/training/multi-table',
      '/hub/training/drill-builder',
      '/hub/training/spot-trainer',
      '/hub/training/quick-warmup',
      '/hub/training/session-warmup',
      '/hub/training/blind-defense',
      '/hub/training/bluff-catcher',
      '/hub/training/bounty-trainer',
      '/hub/training/ev-trainer',
      '/hub/training/spr-trainer',
      '/hub/training/short-deck-trainer',
      '/hub/training/multiway-postflop',
      '/hub/training/multiway-preflop',
      '/hub/training/three-way-postflop',
      '/hub/training/famous-finals',
      '/hub/training/final-table-sim',
      '/hub/training/flashcards',
      '/hub/training/quiz-builder',
      '/hub/training/quiz-gauntlet',
      '/hub/training/scenario-demo',
      '/hub/training/table-wizard',
      '/hub/training/academy',
      '/hub/training/autopilot',
      '/hub/training/coach-mode',
      '/hub/training/focus-timer',
      '/hub/training/glossary',
      '/hub/training/gto-preloader',
      '/hub/training/jarvis',
      '/hub/training/my-playbook',
      '/hub/training/skill-tree',
      '/hub/training/study-plan',
      '/hub/training/tilt-guard',
      '/hub/training/mental-journal',
      '/hub/training/training-calendar',
    ],
  },
  {
    id: 'spot-lab',
    label: 'Spot & Range Lab',
    href: '/hub/training/spot-lab',
    match: [
      '/hub/training/spot-lab',
      '/hub/training/preflop-charts',
      '/hub/training/preflop-advisor',
      '/hub/training/custom-solve',
      '/hub/training/solutions',
      '/hub/training/range-builder',
      '/hub/training/range-explorer',
      '/hub/training/range-advisor',
      '/hub/training/villain-range',
      '/hub/training/hand-lab',
      '/hub/training/hand-comparison',
      '/hub/training/mixed-strategy-lab',
      '/hub/training/nodelocking',
      '/hub/training/frequency-locking',
      '/hub/training/qre-explorer',
      '/hub/training/aggregate',
      '/hub/training/gto-vs-exploitative',
      '/hub/training/replay-theater',
      '/hub/training/player-profiles',
    ],
  },
  {
    id: 'diagnostic',
    label: 'Diagnostic & Leaks',
    href: '/hub/training/diagnostic',
    match: [
      '/hub/training/diagnostic',
      '/hub/training/hand-history-upload',
      '/hub/training/live-hud-sync',
      '/hub/training/session-dashboard',
      '/hub/training/session-notes',
      '/hub/training/weakness-scanner',
      '/hub/training/position-mastery',
      '/hub/training/analyzer',
      '/hub/training/ev-heatmap',
      '/hub/training/performance-heatmap',
      '/hub/training/gto-reports',
      '/hub/training/gto-scorecard',
      '/hub/training/reports',
      '/hub/training/progress',
      '/hub/training/bankroll-coach',
      '/hub/training/risk-analyzer',
    ],
  },
  {
    id: 'daily-pvp',
    label: 'Daily & PvP',
    href: '/hub/training/pvp-lobby',
    matchSegments: ['/tournament/'],
    match: [
      '/hub/training/pvp-lobby',
      '/hub/training/daily-challenge',
      '/hub/training/daily-goals',
      '/hub/training/challenges',
      '/hub/training/achievements',
      '/hub/training/milestones',
      '/hub/training/streaks',
      '/hub/training/leaderboard',
      '/hub/training/community-leaderboard',
      '/hub/training/study-group',
      '/hub/training/study-group-finder',
      '/hub/training/training-feed',
      '/hub/training/gto-news',
      '/hub/training/tournaments',
    ],
  },
  {
    id: 'calculators',
    label: 'Pro Calculators',
    href: '/hub/training/rake-solutions',
    match: [
      '/hub/training/rake-solutions',
      '/hub/training/custom-rake',
      '/hub/training/icm-simulator',
      '/hub/training/icm-calculator',
      '/hub/training/icm-final-table',
      '/hub/training/tournament-prep',
      '/hub/training/equity-calculator',
      '/hub/training/pot-geometry',
    ],
  },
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
        const active = (pillar.matchArena && (pathname.includes('/arena/') || pathname.includes('/play/')))
          || (Array.isArray(pillar.matchSegments) && pillar.matchSegments.some((seg) => pathname.includes(seg)))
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
