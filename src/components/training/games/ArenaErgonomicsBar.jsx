import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { detectSessionFatigue } from '../../../lib/training/wave13Engines.mjs';
import { countLabel } from '../../../lib/format/countLabel.mjs';

const THUMB_MODE_KEY = 'sp_arena_thumb_mode_v1';
const HOTKEYS_KEY = 'sp_arena_custom_hotkeys_v1';

const DEFAULT_HOTKEYS = Object.freeze({
  fold: '1',
  call: '2',
  raise: '3',
  next: 'Enter',
});

const THUMB_MODES = [
  { id: 'left', label: 'Left' },
  { id: 'center', label: 'Center' },
  { id: 'right', label: 'Right' },
];

const HOTKEY_FIELDS = [
  { key: 'fold', label: 'Fold Action' },
  { key: 'call', label: 'Check / Call Action' },
  { key: 'raise', label: 'Bet / Raise Action' },
  { key: 'next', label: 'Next Hand Advance' },
];

function readStoredThumbMode() {
  if (typeof window === 'undefined') return 'center';
  try {
    const raw = window.localStorage.getItem(THUMB_MODE_KEY);
    if (raw === 'left' || raw === 'center' || raw === 'right') return raw;
  } catch {
    // ignore storage errors
  }
  return 'center';
}

function readStoredHotkeys() {
  if (typeof window === 'undefined') return { ...DEFAULT_HOTKEYS };
  try {
    const raw = window.localStorage.getItem(HOTKEYS_KEY);
    if (!raw) return { ...DEFAULT_HOTKEYS };
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return {
        fold: String(parsed.fold || DEFAULT_HOTKEYS.fold).slice(0, 12),
        call: String(parsed.call || DEFAULT_HOTKEYS.call).slice(0, 12),
        raise: String(parsed.raise || DEFAULT_HOTKEYS.raise).slice(0, 12),
        next: String(parsed.next || DEFAULT_HOTKEYS.next).slice(0, 12),
      };
    }
  } catch {
    // ignore storage errors
  }
  return { ...DEFAULT_HOTKEYS };
}

function ArenaErgonomicsBarComponent({
  handHistory = [],
  spotPromptText = '',
  verdictText = '',
  showFeedback = false,
  onThumbModeChange = null,
  onHotkeysChange = null,
  onSaveAndReview = null,
  onResetCooldown = null,
}) {
  const [thumbMode, setThumbMode] = useState(readStoredThumbMode);
  const [commuteAudioEnabled, setCommuteAudioEnabled] = useState(false);
  const [hotkeyDrawerOpen, setHotkeyDrawerOpen] = useState(false);
  const [hotkeys, setHotkeys] = useState(readStoredHotkeys);
  const [capturingField, setCapturingField] = useState(null);
  const [resetSecondsLeft, setResetSecondsLeft] = useState(0);
  const lastSpokenRef = useRef('');

  const speechSupported = typeof window !== 'undefined'
    && 'speechSynthesis' in window
    && typeof window.SpeechSynthesisUtterance === 'function';

  // Notify parent of initial & updated thumbMode
  useEffect(() => {
    if (typeof onThumbModeChange === 'function') {
      onThumbModeChange(thumbMode);
    }
  }, [thumbMode, onThumbModeChange]);

  // Notify parent of hotkey map
  useEffect(() => {
    if (typeof onHotkeysChange === 'function') {
      onHotkeysChange(hotkeys);
    }
  }, [hotkeys, onHotkeysChange]);

  const handleSelectThumbMode = useCallback((mode) => {
    setThumbMode(mode);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(THUMB_MODE_KEY, mode);
      } catch {
        // ignore storage errors
      }
    }
  }, []);

  // Commute Audio: speak prompt before answer and verdict after grading
  useEffect(() => {
    if (!commuteAudioEnabled || !speechSupported) return undefined;
    const textToSpeak = String(showFeedback ? verdictText : spotPromptText || '').trim();
    if (!textToSpeak || textToSpeak === lastSpokenRef.current) return undefined;
    lastSpokenRef.current = textToSpeak;
    try {
      window.speechSynthesis.cancel();
      const utterance = new window.SpeechSynthesisUtterance(textToSpeak);
      utterance.rate = 1.02;
      utterance.pitch = 1.0;
      window.speechSynthesis.speak(utterance);
    } catch {
      // ignore synthesis errors on restricted browsers
    }
    return undefined;
  }, [commuteAudioEnabled, speechSupported, showFeedback, spotPromptText, verdictText]);

  // Cancel speech cleanly when disabled or unmounted
  useEffect(() => {
    if (!commuteAudioEnabled && speechSupported) {
      lastSpokenRef.current = '';
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    return () => {
      if (speechSupported) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, [commuteAudioEnabled, speechSupported]);

  // Escape dismissal & key capture for Custom Hotkey Remap drawer (capture phase so live table hotkeys never misfire)
  useEffect(() => {
    if (!hotkeyDrawerOpen || typeof window === 'undefined') return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        if (capturingField) {
          setCapturingField(null);
        } else {
          setHotkeyDrawerOpen(false);
        }
        return;
      }
      if (capturingField) {
        event.preventDefault();
        event.stopPropagation();
        const boundKey = event.key === ' ' ? 'Space' : event.key;
        setHotkeys((prev) => {
          const next = { ...prev, [capturingField]: boundKey };
          try {
            window.localStorage.setItem(HOTKEYS_KEY, JSON.stringify(next));
          } catch {
            // ignore
          }
          return next;
        });
        setCapturingField(null);
      }
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, [hotkeyDrawerOpen, capturingField]);

  // 60s Reset countdown timer
  useEffect(() => {
    if (resetSecondsLeft <= 0) return undefined;
    const id = window.setInterval(() => {
      setResetSecondsLeft((sec) => (sec <= 1 ? 0 : sec - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [resetSecondsLeft]);

  const handleResetHotkeys = useCallback(() => {
    const defaults = { ...DEFAULT_HOTKEYS };
    setHotkeys(defaults);
    setCapturingField(null);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(HOTKEYS_KEY, JSON.stringify(defaults));
      } catch {
        // ignore
      }
    }
  }, []);

  const handleStart60sReset = useCallback(() => {
    setResetSecondsLeft(60);
    if (typeof onResetCooldown === 'function') {
      onResetCooldown(60);
    }
  }, [onResetCooldown]);

  const handleSaveReviewClick = useCallback(() => {
    if (typeof onSaveAndReview === 'function') {
      onSaveAndReview();
    } else if (typeof window !== 'undefined') {
      window.location.href = '/hub/training/session-notes';
    }
  }, [onSaveAndReview]);

  const fatigueState = useMemo(
    () => detectSessionFatigue(handHistory),
    [handHistory],
  );

  return (
    <div
      data-arena-ergonomics="true"
      data-thumb-mode={thumbMode}
      style={{
        display: 'grid',
        gap: 8,
        padding: '8px 12px',
        background: 'rgba(15, 23, 42, 0.88)',
        border: '1px solid rgba(56, 189, 248, 0.3)',
        borderRadius: 8,
        color: '#f8fafc',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 8,
        }}
      >
        {/* One-Hand Thumb Mode */}
        <div
          style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}
          role="group"
          aria-label="One-Hand Thumb Mode"
        >
          <span style={{ fontSize: 12, fontWeight: 700, color: '#94a3b8' }}>Thumb Mode:</span>
          {THUMB_MODES.map((m) => {
            const active = thumbMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                aria-pressed={active}
                data-thumb-mode-option={m.id}
                onClick={() => handleSelectThumbMode(m.id)}
                style={{
                  padding: '4px 10px',
                  borderRadius: 6,
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  background: active ? 'rgba(14, 165, 233, 0.28)' : 'rgba(30, 41, 59, 0.85)',
                  border: `1px solid ${active ? '#38bdf8' : 'rgba(148, 163, 184, 0.35)'}`,
                  color: active ? '#f8fafc' : '#cbd5e1',
                }}
              >
                {m.label}
              </button>
            );
          })}
        </div>

        {/* Commute Audio & Custom Hotkeys */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            data-commute-audio-toggle="true"
            aria-pressed={commuteAudioEnabled}
            onClick={() => setCommuteAudioEnabled((prev) => !prev)}
            style={{
              padding: '4px 10px',
              borderRadius: 6,
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              background: commuteAudioEnabled ? 'rgba(16, 185, 129, 0.25)' : 'rgba(30, 41, 59, 0.85)',
              border: `1px solid ${commuteAudioEnabled ? '#34d399' : 'rgba(148, 163, 184, 0.35)'}`,
              color: commuteAudioEnabled ? '#6ee7b7' : '#cbd5e1',
            }}
          >
            {commuteAudioEnabled ? 'Commute Audio: On' : 'Commute Audio: Off'}
          </button>

          <button
            type="button"
            data-hotkey-remap-trigger="true"
            aria-expanded={hotkeyDrawerOpen}
            onClick={() => setHotkeyDrawerOpen((prev) => !prev)}
            style={{
              padding: '4px 10px',
              borderRadius: 6,
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              background: hotkeyDrawerOpen ? 'rgba(14, 165, 233, 0.28)' : 'rgba(30, 41, 59, 0.85)',
              border: `1px solid ${hotkeyDrawerOpen ? '#38bdf8' : 'rgba(148, 163, 184, 0.35)'}`,
              color: hotkeyDrawerOpen ? '#f8fafc' : '#cbd5e1',
            }}
          >
            Custom Hotkeys
          </button>
        </div>
      </div>

      {/* Custom Hotkey Remap Popover / Drawer */}
      {hotkeyDrawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Custom Hotkey Bindings"
          data-hotkey-remap-drawer="true"
          style={{
            background: 'rgba(15, 23, 42, 0.96)',
            border: '1px solid rgba(56, 189, 248, 0.45)',
            borderRadius: 8,
            padding: 12,
            display: 'grid',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
            <strong style={{ fontSize: 13, color: '#38bdf8' }}>Custom Hotkey Remap</strong>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                onClick={handleResetHotkeys}
                style={{
                  padding: '4px 10px',
                  borderRadius: 6,
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  background: 'rgba(30, 41, 59, 0.9)',
                  border: '1px solid rgba(148, 163, 184, 0.35)',
                  color: '#cbd5e1',
                }}
              >
                Reset Defaults
              </button>
              <button
                type="button"
                onClick={() => {
                  setCapturingField(null);
                  setHotkeyDrawerOpen(false);
                }}
                style={{
                  padding: '4px 10px',
                  borderRadius: 6,
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  background: 'rgba(14, 165, 233, 0.2)',
                  border: '1px solid #38bdf8',
                  color: '#f8fafc',
                }}
              >
                Done
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
            {HOTKEY_FIELDS.map((field) => {
              const isCapturing = capturingField === field.key;
              return (
                <div
                  key={field.key}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '6px 8px',
                    borderRadius: 6,
                    background: 'rgba(30, 41, 59, 0.75)',
                    border: `1px solid ${isCapturing ? '#38bdf8' : 'rgba(148, 163, 184, 0.25)'}`,
                    fontSize: 12,
                  }}
                >
                  <span style={{ color: '#e2e8f0', fontWeight: 600 }}>{field.label}</span>
                  <button
                    type="button"
                    data-hotkey-bind={field.key}
                    onClick={() => setCapturingField(isCapturing ? null : field.key)}
                    style={{
                      padding: '4px 8px',
                      borderRadius: 5,
                      fontSize: 12,
                      fontWeight: 800,
                      cursor: 'pointer',
                      minWidth: 52,
                      background: isCapturing ? 'rgba(14, 165, 233, 0.3)' : '#0f172a',
                      border: `1px solid ${isCapturing ? '#38bdf8' : 'rgba(148, 163, 184, 0.45)'}`,
                      color: isCapturing ? '#38bdf8' : '#f8fafc',
                    }}
                  >
                    {isCapturing ? 'Press Key' : hotkeys[field.key]}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Real-Time Fatigue Guardrail Banner (ONLY when fatigued === true) */}
      {fatigueState?.fatigued === true && (
        <div
          role="alert"
          data-session-fatigue-alert="true"
          style={{
            background: fatigueState.severity === 'high'
              ? 'rgba(239, 68, 68, 0.16)'
              : 'rgba(14, 165, 233, 0.16)',
            border: `1px solid ${fatigueState.severity === 'high' ? '#f87171' : '#38bdf8'}`,
            borderRadius: 8,
            padding: '10px 12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
          }}
        >
          <div style={{ display: 'grid', gap: 3, fontSize: 12 }}>
            <strong style={{ color: fatigueState.severity === 'high' ? '#f87171' : '#38bdf8', fontSize: 13 }}>
              Session Fatigue Guardrail: {Number(fatigueState.evLossRatio || 1).toFixed(2)}x EV-Loss Drift ({countLabel(fatigueState.handsAnalyzed, 'Hand')})
            </strong>
            <span style={{ color: '#e2e8f0' }}>{fatigueState.recommendation}</span>
            {resetSecondsLeft > 0 && (
              <span style={{ color: '#6ee7b7', fontWeight: 700 }}>
                Breathing Reset Active: {resetSecondsLeft}s Remaining
              </span>
            )}
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={handleSaveReviewClick}
              style={{
                padding: '6px 12px',
                borderRadius: 6,
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                background: 'rgba(16, 185, 129, 0.22)',
                border: '1px solid #34d399',
                color: '#6ee7b7',
              }}
            >
              Save &amp; Review
            </button>
            <button
              type="button"
              onClick={handleStart60sReset}
              style={{
                padding: '6px 12px',
                borderRadius: 6,
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                background: 'rgba(14, 165, 233, 0.22)',
                border: '1px solid #38bdf8',
                color: '#38bdf8',
              }}
            >
              {resetSecondsLeft > 0 ? `Resetting (${resetSecondsLeft}s)` : '60s Reset'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const ArenaErgonomicsBar = memo(ArenaErgonomicsBarComponent);
export default ArenaErgonomicsBar;
