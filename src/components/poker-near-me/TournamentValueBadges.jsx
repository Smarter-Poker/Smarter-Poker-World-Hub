import React from 'react';
import { computeTournamentValueBadges } from '../../lib/poker-near-me/tournamentValue.mjs';

const TONE_STYLES = {
  emerald: {
    border: '1px solid rgba(16, 185, 129, 0.45)',
    background: 'rgba(16, 185, 129, 0.14)',
    color: '#6ee7b7',
  },
  sky: {
    border: '1px solid rgba(56, 189, 248, 0.45)',
    background: 'rgba(56, 189, 248, 0.14)',
    color: '#7dd3fc',
  },
  amber: {
    border: '1px solid rgba(59, 130, 246, 0.48)',
    background: 'rgba(59, 130, 246, 0.16)',
    color: '#93c5fd',
  },
  purple: {
    border: '1px solid rgba(14, 165, 233, 0.48)',
    background: 'rgba(14, 165, 233, 0.16)',
    color: '#bae6fd',
  },
  slate: {
    border: '1px solid rgba(148, 163, 184, 0.35)',
    background: 'rgba(148, 163, 184, 0.12)',
    color: '#cbd5e1',
  },
};

export default function TournamentValueBadges({ tournament, max = 3, style = {} }) {
  const badges = computeTournamentValueBadges(tournament).slice(0, max);
  if (badges.length === 0) return null;
  return (
    <span
      className="pnm-tv-badges"
      style={{
        display: 'inline-flex',
        flexWrap: 'wrap',
        gap: '5px',
        alignItems: 'center',
        ...style,
      }}
    >
      {badges.map((b) => {
        const tone = TONE_STYLES[b.tone] || TONE_STYLES.slate;
        return (
          <span
            key={b.id}
            data-badge={b.id}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              padding: '2px 8px',
              borderRadius: '999px',
              fontSize: '12px',
              fontWeight: 600,
              lineHeight: 1.25,
              letterSpacing: '0.01em',
              whiteSpace: 'nowrap',
              ...tone,
            }}
          >
            {b.label}
          </span>
        );
      })}
    </span>
  );
}
