import React, { useState } from 'react';

const MICRO_REASONS = [
  { id: 'rake_changed', label: 'Rake Changed' },
  { id: 'game_broke', label: 'Game Broke' },
  { id: 'tournament_canceled', label: 'Tournament Canceled' },
  { id: 'hours_changed', label: 'Hours Changed' },
];

/**
 * 1-Tap Crowdsourced Floor-Truth Micro-Report Bar.
 * Lets players flag real-time floor discrepancies in 1 tap via the existing venue report flow.
 */
export default function FloorTruthMicroReport({ venueId, onReportWithReason }) {
  const [selected, setSelected] = useState('');
  if (!venueId || typeof onReportWithReason !== 'function') return null;

  const handleTap = (reason) => {
    setSelected(reason.id);
    onReportWithReason(reason.label);
  };

  return (
    <div
      role="group"
      aria-label="Quick Floor Truth Micro Reports"
      data-testid="floor-truth-micro-report"
      style={{
        margin: '10px 0',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: '6px',
      }}
    >
      <span style={{ fontSize: '12px', fontWeight: 700, color: '#94a3b8' }}>At The Floor? Flag Update:</span>
      {MICRO_REASONS.map((r) => (
        <button
          key={r.id}
          type="button"
          onClick={() => handleTap(r)}
          style={{
            minHeight: '44px',
            padding: '0 12px',
            borderRadius: '8px',
            border: selected === r.id ? '1px solid #38bdf8' : '1px solid rgba(148, 163, 184, 0.28)',
            background: selected === r.id ? 'rgba(56, 189, 248, 0.22)' : 'rgba(15, 23, 42, 0.78)',
            color: '#f8fafc',
            fontSize: '12px',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          {r.label}
        </button>
      ))}
    </div>
  );
}
