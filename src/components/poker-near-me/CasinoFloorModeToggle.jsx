import React from 'react';
import useCasinoFloorMode from '../../hooks/useCasinoFloorMode';

/**
 * Casino-Floor Ergonomics Toggle:
 * - Dim Table Mode: discreet low-glare OLED dimmer for checking schedules at a dark poker table.
 * - Save Data Mode: respects navigator.connection.saveData for 1-bar casino LTE floors.
 */
export default function CasinoFloorModeToggle() {
  const { dimMode, saveData, updateMode } = useCasinoFloorMode();

  return (
    <div
      role="group"
      aria-label="Casino Floor Display Mode"
      data-testid="casino-floor-mode-toggle"
      style={{ display: 'inline-flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}
    >
      <button
        type="button"
        aria-pressed={dimMode ? 'true' : 'false'}
        data-testid="pnm-dim-mode-btn"
        onClick={() => updateMode({ dimMode: !dimMode })}
        style={{
          minHeight: '44px',
          padding: '0 12px',
          borderRadius: '8px',
          border: dimMode ? '1px solid #38bdf8' : '1px solid rgba(148, 163, 184, 0.3)',
          background: dimMode ? '#0369a1' : 'rgba(15, 23, 42, 0.82)',
          color: '#f8fafc',
          fontSize: '12px',
          fontWeight: 600,
          cursor: 'pointer',
          whiteSpace: 'nowrap',
        }}
      >
        {dimMode ? 'Dim Table: On' : 'Dim Table'}
      </button>
      <button
        type="button"
        aria-pressed={saveData ? 'true' : 'false'}
        data-testid="pnm-save-data-btn"
        onClick={() => updateMode({ saveData: !saveData })}
        style={{
          minHeight: '44px',
          padding: '0 12px',
          borderRadius: '8px',
          border: saveData ? '1px solid #34d399' : '1px solid rgba(148, 163, 184, 0.3)',
          background: saveData ? '#065f46' : 'rgba(15, 23, 42, 0.82)',
          color: '#f8fafc',
          fontSize: '12px',
          fontWeight: 600,
          cursor: 'pointer',
          whiteSpace: 'nowrap',
        }}
      >
        {saveData ? 'Save Data: On' : 'Save Data'}
      </button>
      <style jsx global>{`
        html[data-pnm-dim='1'] body {
          filter: brightness(0.76) contrast(1.06);
        }
      `}</style>
    </div>
  );
}
