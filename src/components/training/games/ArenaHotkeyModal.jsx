import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { formatCoachDossierCsv, formatCoachDossierJson } from '../../../lib/training/wave9Logic.mjs';
import { countLabel } from '../../../lib/format/countLabel.mjs';

const HOTKEYS = [
  ['1 / 2 / 3 / 4', 'Select Action Option'],
  ['Enter / ->', 'Advance To Next Hand'],
  ['R', 'Retry Current Hand'],
  ['G', 'Toggle 13x13 Solver Range Matrix'],
  ['V', 'Verify PioSOLVER 3.8.0 Provenance'],
  ['J', 'Open Ask Jarvis Reasoning Drawer'],
  ['F', 'Flip Seat (Play As Villain Mirror)'],
  ['Shift + R', 'Toggle Strict RNG Mixed-Strategy Mode'],
  ['?', 'Open Or Close Hotkey Cheatsheet'],
];

function safeFilenameSlug(raw) {
  return String(raw || 'session').replace(/[^a-zA-Z0-9_-]/g, '-').replace(/-+/g, '-').slice(0, 64) || 'session';
}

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
 * Portaled to document.body so ancestor transform/overflow never clips the modal.
 */
export default function ArenaHotkeyModal({
  open,
  onClose,
  sessionDossier,
}) {
  const previousFocusRef = useRef(null);

  useEffect(() => {
    if (!open || typeof window === 'undefined') return undefined;
    previousFocusRef.current = document.activeElement;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && typeof onClose === 'function') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, { capture: true });
    return () => {
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
      const prev = previousFocusRef.current;
      if (prev && prev.isConnected && typeof prev.focus === 'function') {
        prev.focus();
      }
    };
  }, [open, onClose]);

  if (!open) return null;

  const hands = Array.isArray(sessionDossier?.hands) ? sessionDossier.hands : [];
  const slug = safeFilenameSlug(sessionDossier?.gameId);

  const handleExportCsv = () => {
    const csv = formatCoachDossierCsv(sessionDossier || { hands });
    triggerDownload(`smarter-poker-dossier-${slug}.csv`, 'text/csv;charset=utf-8', csv);
  };

  const handleExportJson = () => {
    const json = formatCoachDossierJson(sessionDossier || { hands });
    triggerDownload(`smarter-poker-dossier-${slug}.json`, 'application/json;charset=utf-8', json);
  };

  const modal = (
    <div
      data-arena-hotkey-modal="true"
      role="dialog"
      aria-modal="true"
      aria-label="Pro Grinder Hotkeys And Session Export"
      onClick={(e) => {
        if (e.target === e.currentTarget && typeof onClose === 'function') {
          onClose();
        }
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1360,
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
          <div style={{ fontSize: 13, fontWeight: 700, color: '#a5dcfb' }}>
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
                background: 'rgba(56, 189, 248, 0.18)',
                border: '1px solid rgba(56, 189, 248, 0.5)',
                borderRadius: 6,
                color: '#a5dcfb',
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

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
}
