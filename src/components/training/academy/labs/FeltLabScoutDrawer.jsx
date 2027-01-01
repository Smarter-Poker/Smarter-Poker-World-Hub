import React from 'react';
import { X, Eye } from 'lucide-react';

export default function FeltLabScoutDrawer({ player, isCurrentVillain = false, onClose }) {
  if (!player) return null;

  return (
    <div
      role="region"
      aria-label={`${player.name} Archetype Scouting Card`}
      style={{
        padding: 14,
        borderRadius: 8,
        background: '#06101F',
        border: `1px solid ${player.accent || '#38BDF8'}`,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <style
        dangerouslySetInnerHTML={{
          __html: `
        .sp-fl-scout-drawer-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 10px;
        }
        @media (max-width: 768px) {
          .sp-fl-scout-drawer-grid {
            grid-template-columns: minmax(0, 1fr);
          }
        }
      `,
        }}
      />

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <Eye size={15} color={player.accent || '#00D4FF'} aria-hidden="true" />
          <strong style={{ fontSize: 'var(--academy-copy, 1.125rem)', color: '#F8FAFC' }}>{player.name}</strong>
          <span
            style={{
              fontSize: 'var(--academy-detail, 1rem)',
              fontWeight: 800,
              padding: '3px 8px',
              borderRadius: 6,
              background: '#0B1220',
              border: `1px solid ${player.accent || '#38BDF8'}`,
              color: player.accent || '#38BDF8',
            }}
          >
            {player.archetypeTag}
          </span>
          {player.style && (
            <span
              style={{
                fontSize: 'var(--academy-detail, 1rem)',
                fontWeight: 700,
                padding: '3px 8px',
                borderRadius: 6,
                background: 'rgba(148, 163, 184, 0.12)',
                border: '1px solid rgba(148, 163, 184, 0.3)',
                color: '#CBD5E1',
              }}
            >
              Style: {player.style}
            </span>
          )}
          {isCurrentVillain && (
            <span
              style={{
                fontSize: 'var(--academy-detail, 1rem)',
                fontWeight: 800,
                padding: '3px 8px',
                borderRadius: 6,
                background: 'rgba(0, 212, 255, 0.14)',
                border: '1px solid rgba(0, 212, 255, 0.45)',
                color: '#00D4FF',
              }}
            >
              Current Hand Opponent
            </span>
          )}
        </div>

        <button
          type="button"
          aria-label="Close Archetype Scouting Card"
          onClick={onClose}
          style={{
            minHeight: 44,
            minWidth: 44,
            padding: '4px 10px',
            borderRadius: 6,
            border: '1px solid rgba(148, 163, 184, 0.35)',
            background: '#0B1220',
            color: '#CBD5E1',
            fontSize: 'var(--academy-detail, 1rem)',
            fontWeight: 700,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 4,
          }}
        >
          <X size={15} aria-hidden="true" />
          <span>Close</span>
        </button>
      </div>

      <div className="sp-fl-scout-drawer-grid">
        <div
          style={{
            padding: 10,
            borderRadius: 6,
            background: '#0B1220',
            border: '1px solid rgba(148, 163, 184, 0.24)',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          <span
            style={{
              fontSize: 'var(--academy-detail, 1rem)',
              fontWeight: 800,
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
              color: '#94A3B8',
            }}
          >
            Typical VPIP / PFR Range
          </span>
          <strong style={{ fontSize: 16, fontWeight: 900, color: player.accent || '#38BDF8' }}>
            {player.vpipPfr}
          </strong>
          <span style={{ fontSize: 'var(--academy-detail, 1rem)', color: '#CBD5E1', lineHeight: 1.45 }}>{player.note}</span>
        </div>

        <div
          style={{
            padding: 10,
            borderRadius: 6,
            background: '#0B1220',
            border: '1px solid rgba(248, 113, 113, 0.32)',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          <span
            style={{
              fontSize: 'var(--academy-detail, 1rem)',
              fontWeight: 800,
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
              color: '#FCA5A5',
            }}
          >
            #1 Leak To Exploit
          </span>
          <span style={{ fontSize: 'var(--academy-detail, 1rem)', color: '#E2E8F0', lineHeight: 1.45 }}>
            {player.topLeak}
          </span>
        </div>

        <div
          style={{
            padding: 10,
            borderRadius: 6,
            background: '#0B1220',
            border: '1px solid rgba(125, 211, 252, 0.32)',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          <span
            style={{
              fontSize: 'var(--academy-detail, 1rem)',
              fontWeight: 800,
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
              color: '#BAE6FD',
            }}
          >
            Exact Counter-Play Adjustment
          </span>
          <span style={{ fontSize: 'var(--academy-detail, 1rem)', color: '#E2E8F0', lineHeight: 1.45 }}>
            {player.counterPlay}
          </span>
        </div>
      </div>

      <div style={{ fontSize: 'var(--academy-detail, 1rem)', color: '#94A3B8' }}>
        Press Esc To Close · Scouting Opponents Does Not Affect Your Hand Score
      </div>
    </div>
  );
}
