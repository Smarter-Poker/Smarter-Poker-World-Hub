import React from 'react';
import { formatCoachDossierCsv, formatCoachDossierJson } from '../../../lib/training/wave9Logic.mjs';
import { countLabel } from '../../../lib/format/countLabel.mjs';

const HOTKEYS = [
  ['1 / 2 / 3 / 4', 'Select Action Option'],
  ['Enter / Space', 'Advance To Next Hand'],
  ['G', 'Toggle 13x13 Solver Range Matrix'],
  ['V', 'Verify PioSOLVER 3.8.0 Provenance'],
  ['J', 'Open Ask Jarvis Reasoning Drawer'],
  ['F', 'Flip Seat (Play As Villain Mirror)'],
  ['R', 'Toggle Strict RNG Mixed-Strategy Mode'],
  ['?', 'Open Or Close Hotkey Cheatsheet'],
];

function triggerDownload(filename, mime, content) {
  if (typeof window === 'undefined') return;
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Code-split Unified Pro-Grinder Hotkey Map (?) + Post-Session Coach Dossier CSV/JSON Export.
 */
export default function ArenaHotkeyModal({
  open,
  onClose,
  sessionDossier,
}) {
  if (!open) return null;

  const hands = Array.isArray(sessionDossier?.hands) ? sessionDossier.hands : [];

  const handleExportCsv = () => {
    const csv = formatCoachDossierCsv(sessionDossier || { hands });
    triggerDownload(`smarter-poker-dossier-${sessionDossier?.gameId || 'session'}.csv`, 'text/csv;charset=utf-8', csv);
  };

  const handleExportJson = () => {
    const json = formatCoachDossierJson(sessionDossier || { hands });
    triggerDownload(`smarter-poker-dossier-${sessionDossier?.gameId || 'session'}.json`, 'application/json;charset=utf-8', json);
  };

  return (
    <div
      data-arena-hotkey-modal="true"
      role="dialog"
      aria-modal="true"
      aria-label="Pro Grinder Hotkeys And Session Export"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1250,
        background: 'rgba(2, 6, 23, 0.84)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        style={{
          background: '#0f172a',
          border: '1px solid rgba(56, 189, 248, 0.45)',
          borderRadius: 8,
          width: 'min(540px, 100%)',
          padding: 18,
          color: '#f8fafc',
          display: 'grid',
          gap: 14,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ margin: 0, fontSize: 16, color: '#38bdf8' }}>Pro Grinder Hotkeys &amp; Coach Dossier</h2>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: '#1e293b',
              border: '1px solid rgba(148, 163, 184, 0.4)',
              borderRadius: 6,
              color: '#f8fafc',
              fontSize: 12,
              padding: '5px 10px',
              cursor: 'pointer',
            }}
          >
            Close
          </button>
        </div>

        <div style={{ display: 'grid', gap: 6 }}>
          {HOTKEYS.map(([keyCombo, desc]) => (
            <div
              key={keyCombo}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                background: '#1e293b',
                borderRadius: 6,
                padding: '7px 10px',
                fontSize: 12,
              }}
            >
              <span style={{ color: '#e2e8f0' }}>{desc}</span>
              <kbd
                style={{
                  background: '#0f172a',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  borderRadius: 4,
                  padding: '2px 8px',
                  color: '#38bdf8',
                  fontWeight: 700,
                  fontSize: 12,
                }}
              >
                {keyCombo}
              </kbd>
            </div>
          ))}
        </div>

        <div
          style={{
            borderTop: '1px solid rgba(148, 163, 184, 0.25)',
            paddingTop: 12,
            display: 'grid',
            gap: 8,
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 700, color: '#6ee7b7' }}>
            Export Coach Dossier ({countLabel(hands.length, 'Hand')} Logged)
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={handleExportCsv}
              style={{
                background: 'rgba(14, 165, 233, 0.2)',
                border: '1px solid rgba(56, 189, 248, 0.5)',
                borderRadius: 6,
                color: '#38bdf8',
                fontSize: 12,
                fontWeight: 600,
                padding: '8px 14px',
                cursor: 'pointer',
              }}
            >
              Download CSV Dossier
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              style={{
                background: 'rgba(34, 197, 94, 0.18)',
                border: '1px solid rgba(34, 197, 94, 0.5)',
                borderRadius: 6,
                color: '#6ee7b7',
                fontSize: 12,
                fontWeight: 600,
                padding: '8px 14px',
                cursor: 'pointer',
              }}
            >
              Download JSON Dossier
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
