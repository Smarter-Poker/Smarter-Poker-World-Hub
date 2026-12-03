/**
 * FeltLabHandImportModal.jsx
 * ===========================================================================
 * WCAG 2.1 AA portaled modal allowing players to paste any poker hand summary
 * or choose from 3 realistic Club Arena sample hands, preview parsed Hero /
 * Board cards with canonical Club Arena <Card /> visuals, see Auto-Matched
 * Academy Lessons, and load the hand straight onto the 1:1 Club Arena felt.
 * ===========================================================================
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ClipboardPaste,
  ExternalLink,
  Play,
  Sparkles,
  X,
} from 'lucide-react';
import Card from '../../Card';
import { useHaptics } from '../../../../hooks/useHaptics';
import { countLabel } from '../../../../lib/format/countLabel.mjs';
import {
  SAMPLE_CLUB_ARENA_HANDS,
  parsePastedHandForFeltLab,
} from './feltLabVariantsData';

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export default function FeltLabHandImportModal({
  isOpen,
  onClose,
  onLoadHand,
  cardBackUrl,
  fourColorDeck = false,
}) {
  const haptic = useHaptics();
  const [mounted, setMounted] = useState(false);
  const [rawText, setRawText] = useState(SAMPLE_CLUB_ARENA_HANDS[0].rawText);
  const [activeSampleId, setActiveSampleId] = useState(SAMPLE_CLUB_ARENA_HANDS[0].id);
  const dialogRef = useRef(null);
  const previousFocusRef = useRef(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!isOpen) return undefined;
    previousFocusRef.current =
      typeof document !== 'undefined' ? document.activeElement : null;

    let rafId = null;
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      rafId = window.requestAnimationFrame(() => {
        dialogRef.current?.focus?.({ preventScroll: true });
      });
    } else {
      dialogRef.current?.focus?.({ preventScroll: true });
    }

    const handleKeyDown = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose?.();
        return;
      }
      if (e.key === 'Tab') {
        const container = dialogRef.current;
        if (!container) return;
        const focusables = Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR));
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || document.activeElement === container) {
            e.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', handleKeyDown);
    }

    return () => {
      if (rafId !== null && typeof window !== 'undefined' && window.cancelAnimationFrame) {
        window.cancelAnimationFrame(rafId);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('keydown', handleKeyDown);
      }
      const prev = previousFocusRef.current;
      if (prev && typeof prev.focus === 'function') {
        try {
          prev.focus({ preventScroll: true });
        } catch {
          // Ignore detached focus target
        }
      }
    };
  }, [isOpen, onClose]);

  const parsed = useMemo(() => parsePastedHandForFeltLab(rawText), [rawText]);

  const handlePickSample = (sample) => {
    haptic('light');
    setActiveSampleId(sample.id);
    setRawText(sample.rawText);
  };

  const handleLoad = () => {
    if (!parsed.ok || !parsed.hand) return;
    haptic('success');
    onLoadHand?.(parsed.hand, parsed.matchedLessons);
    onClose?.();
  };

  if (!isOpen || !mounted || typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose?.();
        }
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          onClose?.();
        }
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1100,
        background: 'rgba(2, 6, 23, 0.82)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sp-fl-import-title"
        tabIndex={-1}
        style={{
          width: '100%',
          maxWidth: 740,
          maxHeight: '90vh',
          overflowY: 'auto',
          borderRadius: 10,
          background: '#06101F',
          border: '1px solid rgba(0, 212, 255, 0.5)',
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.65)',
          padding: 20,
          color: '#F1F5F9',
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
          outline: 'none',
        }}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12,
                fontWeight: 800,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                color: '#00D4FF',
                marginBottom: 4,
              }}
            >
              <ClipboardPaste size={14} aria-hidden="true" />
              <span>Club Arena Hand Replayer</span>
            </div>
            <h2
              id="sp-fl-import-title"
              style={{ margin: 0, fontSize: 20, fontWeight: 900, color: '#F8FAFC' }}
            >
              Replay My Hand On The 1:1 Club Arena Felt
            </h2>
          </div>

          <button
            type="button"
            aria-label="Close Hand Import Modal"
            onClick={() => {
              haptic('light');
              onClose?.();
            }}
            style={{
              minHeight: 40,
              minWidth: 40,
              padding: '6px 10px',
              borderRadius: 6,
              border: '1px solid rgba(148, 163, 184, 0.35)',
              background: '#0B1220',
              color: '#CBD5E1',
              fontSize: 12,
              fontWeight: 800,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 4,
            }}
          >
            <X size={16} aria-hidden="true" />
            <span>Close</span>
          </button>
        </div>

        {/* 3 Realistic Sample Club Arena Hands */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span
            style={{
              fontSize: 12,
              fontWeight: 800,
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              color: '#94A3B8',
            }}
          >
            Or Load A Realistic Club Arena Sample Hand (3)
          </span>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: 8,
            }}
          >
            {SAMPLE_CLUB_ARENA_HANDS.map((sample) => {
              const selected = activeSampleId === sample.id && rawText === sample.rawText;
              return (
                <button
                  key={sample.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => handlePickSample(sample)}
                  style={{
                    minHeight: 54,
                    padding: '8px 10px',
                    borderRadius: 8,
                    border: selected
                      ? '1px solid #00D4FF'
                      : '1px solid rgba(148, 163, 184, 0.28)',
                    background: selected ? 'rgba(0, 212, 255, 0.14)' : '#0B1220',
                    color: selected ? '#F8FAFC' : '#CBD5E1',
                    textAlign: 'left',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 3,
                  }}
                >
                  <span style={{ fontSize: 12, fontWeight: 800, color: selected ? '#00D4FF' : '#E2E8F0' }}>
                    {sample.label}
                  </span>
                  <span style={{ fontSize: 12, color: '#94A3B8', lineHeight: 1.35 }}>
                    {sample.summary}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Paste Textarea */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <label
            htmlFor="sp-fl-import-textarea"
            style={{
              fontSize: 12,
              fontWeight: 800,
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              color: '#94A3B8',
            }}
          >
            Paste Hand Summary (Hero Cards, Board, Position, Pot, Bet, Notes)
          </label>
          <textarea
            id="sp-fl-import-textarea"
            rows={5}
            value={rawText}
            onChange={(e) => {
              setActiveSampleId(null);
              setRawText(e.target.value);
            }}
            placeholder="Hero (BTN): Ah Kh | Board: Qh 9h 2c | Pot: $34 | Facing Bet: $16 | Notes: Facing Turn Barrel"
            style={{
              width: '100%',
              padding: 12,
              borderRadius: 8,
              border: '1px solid rgba(56, 189, 248, 0.42)',
              background: '#0B1220',
              color: '#F8FAFC',
              fontSize: 13,
              lineHeight: 1.5,
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
              resize: 'vertical',
            }}
          />
        </div>

        {/* Live Parsed Preview OR Validation Error */}
        {!parsed.ok ? (
          <div
            role="alert"
            style={{
              padding: '10px 12px',
              borderRadius: 8,
              background: 'rgba(248, 113, 113, 0.12)',
              border: '1px solid rgba(248, 113, 113, 0.45)',
              color: '#FCA5A5',
              fontSize: 12,
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <AlertCircle size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
            <span>{parsed.error}</span>
          </div>
        ) : (
          <div
            style={{
              padding: 14,
              borderRadius: 8,
              background: '#0B1220',
              border: '1px solid rgba(74, 222, 128, 0.4)',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <CheckCircle2 size={15} color="#4ADE80" aria-hidden="true" />
                <strong style={{ fontSize: 13, color: '#86EFAC' }}>
                  Parsed Ready For Street-By-Street Replay
                </strong>
              </div>
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 800,
                  padding: '3px 8px',
                  borderRadius: 6,
                  background: 'rgba(0, 212, 255, 0.14)',
                  border: '1px solid rgba(0, 212, 255, 0.45)',
                  color: '#00D4FF',
                }}
              >
                {parsed.preview.variantLabel} · {parsed.preview.heroPos} · Pot ${parsed.preview.pot}
              </span>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 800, color: '#94A3B8' }}>
                  Hero Cards ({countLabel(parsed.preview.heroCards.length, 'Card')})
                </span>
                <div style={{ display: 'flex', gap: 4 }}>
                  {parsed.preview.heroCards.map((c) => (
                    <Card
                      key={`imp-h-${c.rank}${c.suit}`}
                      rank={c.rank}
                      suit={c.suit}
                      size="tiny"
                      cardBackUrl={cardBackUrl}
                      fourColorDeck={fourColorDeck}
                    />
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 800, color: '#94A3B8' }}>
                  Board Preview ({countLabel(parsed.preview.boardCards.length, 'Card')})
                </span>
                <div style={{ display: 'flex', gap: 4 }}>
                  {parsed.preview.boardCards.length > 0 ? (
                    parsed.preview.boardCards.map((c) => (
                      <Card
                        key={`imp-b-${c.rank}${c.suit}`}
                        rank={c.rank}
                        suit={c.suit}
                        size="tiny"
                        cardBackUrl={cardBackUrl}
                        fourColorDeck={fourColorDeck}
                      />
                    ))
                  ) : (
                    <span style={{ fontSize: 12, color: '#CBD5E1', fontWeight: 700 }}>
                      Auto-Dealt Runout On Felt
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Auto-Matched Academy Lessons */}
            {parsed.matchedLessons.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 12,
                    fontWeight: 800,
                    color: '#38BDF8',
                  }}
                >
                  <Sparkles size={14} aria-hidden="true" />
                  <span>
                    Auto-Matched Academy Lessons ({countLabel(parsed.matchedLessons.length, 'Lesson')})
                  </span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {parsed.matchedLessons.map((lesson) => (
                    <div
                      key={lesson.lessonId}
                      style={{
                        padding: '8px 10px',
                        borderRadius: 6,
                        background: '#06101F',
                        border: '1px solid rgba(56, 189, 248, 0.28)',
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                      }}
                    >
                      <div style={{ flex: '1 1 260px' }}>
                        <div style={{ fontSize: 12, fontWeight: 800, color: '#F8FAFC' }}>
                          {lesson.title}
                        </div>
                        <div style={{ fontSize: 12, color: '#94A3B8', marginTop: 2 }}>
                          {lesson.reason}
                        </div>
                      </div>
                      <Link
                        href={lesson.href}
                        onClick={() => onClose?.()}
                        style={{
                          minHeight: 34,
                          padding: '4px 10px',
                          borderRadius: 6,
                          border: '1px solid rgba(56, 189, 248, 0.45)',
                          background: 'rgba(56, 189, 248, 0.14)',
                          color: '#BAE6FD',
                          fontSize: 12,
                          fontWeight: 800,
                          textDecoration: 'none',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        <BookOpen size={13} aria-hidden="true" />
                        <span>Study Lesson</span>
                        <ExternalLink size={12} aria-hidden="true" />
                      </Link>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Footer Actions */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 10,
            paddingTop: 4,
          }}
        >
          <button
            type="button"
            onClick={() => {
              haptic('light');
              onClose?.();
            }}
            style={{
              minHeight: 44,
              padding: '0 16px',
              borderRadius: 8,
              border: '1px solid rgba(148, 163, 184, 0.35)',
              background: '#0B1220',
              color: '#CBD5E1',
              fontSize: 13,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Cancel
          </button>

          <button
            type="button"
            disabled={!parsed.ok}
            onClick={handleLoad}
            style={{
              minHeight: 44,
              padding: '0 18px',
              borderRadius: 8,
              border: 'none',
              background: parsed.ok
                ? 'linear-gradient(135deg, #00D4FF, #0284C7)'
                : 'rgba(148, 163, 184, 0.22)',
              color: parsed.ok ? '#04131C' : '#64748B',
              fontSize: 13,
              fontWeight: 900,
              cursor: parsed.ok ? 'pointer' : 'not-allowed',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <Play size={15} aria-hidden="true" />
            <span>Load Hand Onto Felt</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
