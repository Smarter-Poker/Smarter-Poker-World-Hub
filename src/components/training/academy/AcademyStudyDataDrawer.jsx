/**
 * AcademyStudyDataDrawer.jsx
 * ===========================================================================
 * WCAG 2.1 AA Slide-Over Drawer for Poker Academy Study Data & Language:
 *   1. Offline Phase Packs & Cache API Storage Manager
 *      (getOfflineStorageStats + clearOfflinePhasePacks)
 *   2. Export Full Academy Study Data (JSON)
 *      (buildAcademyStudyDataExport -> smarter-poker-academy-study-data.json)
 *   3. Language Preferences (useAcademyPrefs)
 *      - Poker Lingo Language Selector (EN / ES / PT)
 * ===========================================================================
 */

import { WORLD_COPY_SCOPE_CLASS } from '../../../lib/world-copy-policy.mjs';
import mobileType from './AcademyMobileType.module.css';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  Database,
  Download,
  FileText,
  Globe,
  HardDrive,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import {
  clearOfflinePhasePacks,
  getOfflineStorageStats,
} from '../../../lib/academy/offlineCache';
import { buildAcademyStudyDataExport } from '../../../lib/academy/masteryIntelligence';
import { buildAcademyStudyGuideMarkdown } from '../../../lib/academy/readerShortcuts.mjs';
import {
  downloadTextFile,
  resolveAcademyDeckStyle,
  useAcademyPrefs,
} from '../../../lib/academy/academyPrefs';
import { syncAcademyExtendedState } from '../../../lib/academy/studyNotesSync';
import { authedFetch, getAccessToken } from '../../../lib/authUtils';
import {
  ACADEMY_LANG_META,
  SUPPORTED_ACADEMY_LANGS,
} from '../../../content/academy/lingoBilingual';
import { countLabel } from '../../../lib/format/countLabel.mjs';
import { useHaptics } from '../../../hooks/useHaptics';

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

const EMPTY_STATS = Object.freeze({
  packCount: 0,
  lessonCount: 0,
  approxBytes: 0,
  cacheApiEntries: 0,
  packs: [],
});

function formatPhaseLabel(phaseId) {
  const match = /^phase-([1-5])$/i.exec(String(phaseId || '').trim());
  return match ? `Phase ${match[1]}` : String(phaseId || 'Phase');
}

function formatStorageKb(bytes) {
  const safe = Number(bytes);
  if (!Number.isFinite(safe) || safe <= 0) return '0 KB';
  const kb = safe / 1024;
  if (kb < 10) return `${kb.toFixed(1)} KB`;
  return `${Math.round(kb).toLocaleString('en-US')} KB`;
}

export default function AcademyStudyDataDrawer({
  isOpen,
  onClose,
  progress = null,
  onPacksChanged = null,
}) {
  const haptic = useHaptics();
  const [prefs, updatePrefs] = useAcademyPrefs();
  const [stats, setStats] = useState(EMPTY_STATS);
  const [loadingStats, setLoadingStats] = useState(false);
  const [clearingKey, setClearingKey] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [exportConfirmed, setExportConfirmed] = useState(false);
  const [markdownExportConfirmed, setMarkdownExportConfirmed] = useState(false);

  const dialogRef = useRef(null);
  const previousFocusRef = useRef(null);

  const safeHaptic = useCallback(
    (style = 'light') => {
      try {
        haptic(style);
      } catch {
        // Ignore haptics errors in unsupported environments
      }
    },
    [haptic]
  );

  const refreshStorageStats = useCallback(async () => {
    setLoadingStats(true);
    try {
      const next = await getOfflineStorageStats();
      setStats(next || EMPTY_STATS);
    } catch {
      setStats(EMPTY_STATS);
    } finally {
      setLoadingStats(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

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
    return () => {
      if (
        rafId !== null &&
        typeof window !== 'undefined' &&
        typeof window.cancelAnimationFrame === 'function'
      ) {
        window.cancelAnimationFrame(rafId);
      }
      const prev = previousFocusRef.current;
      previousFocusRef.current = null;
      if (prev && typeof prev.focus === 'function') {
        prev.focus();
      }
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    setStatusMessage('');
    setExportConfirmed(false);
    setMarkdownExportConfirmed(false);
    refreshStorageStats();

    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Escape') {
        onClose?.();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const container = dialogRef.current;
        const focusables = Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter(
          (el) => el.offsetParent !== null || el === document.activeElement
        );
        if (focusables.length === 0) {
          e.preventDefault();
          container.focus();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const activeEl = document.activeElement;
        if (e.shiftKey) {
          if (!container.contains(activeEl) || activeEl === first || activeEl === container) {
            e.preventDefault();
            last.focus();
          }
        } else if (!container.contains(activeEl) || activeEl === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen, onClose, refreshStorageStats]);

  if (!isOpen) return null;

  async function handleClearPacks(phaseId = null) {
    if (clearingKey) return;
    setClearingKey(phaseId || 'all');
    safeHaptic('medium');
    try {
      const result = await clearOfflinePhasePacks(phaseId);
      await refreshStorageStats();
      onPacksChanged?.();
      if (phaseId) {
        setStatusMessage(
          `Cleared ${formatPhaseLabel(phaseId)} Offline Pack. Server Progress And Milestones Remain Untouched.`
        );
      } else {
        const count = Array.isArray(result?.clearedPhases) ? result.clearedPhases.length : 0;
        setStatusMessage(
          count > 0
            ? `Cleared ${countLabel(count, 'Offline Phase Pack')} And Cache Entries. Server Progress Remains Untouched.`
            : 'Offline Cache Cleared. Server Progress, Certificates, And Diamonds Remain Untouched.'
        );
      }
    } catch {
      setStatusMessage('Unable To Clear Offline Storage Right Now. Please Retry.');
    } finally {
      setClearingKey('');
    }
  }

  function handleExportStudyDataJson() {
    safeHaptic('success');
    try {
      const exportObj = buildAcademyStudyDataExport(progress);
      const serialized = JSON.stringify(exportObj, null, 2);
      const ok = downloadTextFile(
        'smarter-poker-academy-study-data.json',
        serialized,
        'application/json;charset=utf-8'
      );
      if (ok) {
        setExportConfirmed(true);
        setStatusMessage('Downloaded smarter-poker-academy-study-data.json.');
      } else {
        setStatusMessage('Browser Blocked File Download - Please Allow Downloads For Smarter.Poker.');
      }
    } catch {
      setStatusMessage('Could Not Build Academy Study Data Export Right Now.');
    }
  }

  function handleExportStudyGuideMarkdown() {
    safeHaptic('success');
    try {
      const exportObj = buildAcademyStudyDataExport(progress);
      const markdown = buildAcademyStudyGuideMarkdown({
        notes: exportObj?.localStudyState?.notes || [],
        bookmarks: exportObj?.localStudyState?.bookmarks || [],
        exportedAt: exportObj?.exportedAt || null,
      });
      const ok = downloadTextFile(
        'smarter-poker-academy-study-guide.md',
        markdown,
        'text/markdown;charset=utf-8'
      );
      if (ok) {
        setMarkdownExportConfirmed(true);
        setStatusMessage('Downloaded smarter-poker-academy-study-guide.md.');
      } else {
        setStatusMessage('Browser Blocked File Download - Please Allow Downloads For Smarter.Poker.');
      }
    } catch {
      setStatusMessage('Could Not Build Academy Study Guide Right Now.');
    }
  }

  function handleUpdatePref(patch) {
    safeHaptic('light');
    const nextPrefs = updatePrefs(patch);
    syncAcademyExtendedState(
      { prefs: nextPrefs },
      { authedFetchFn: authedFetch, getAccessTokenFn: getAccessToken }
    );
  }

  const activeLang = SUPPORTED_ACADEMY_LANGS.includes(prefs.lingoLang)
    ? prefs.lingoLang
    : 'en';
  const activeDeckStyle = resolveAcademyDeckStyle(prefs);
  const deckOptions = [
    {
      id: '4color',
      label: '4-Color Standard',
      patch: { fourColorDeck: true, colorBlindDeck: false },
    },
    {
      id: '2color',
      label: '2-Color Classic',
      patch: { fourColorDeck: false, colorBlindDeck: false },
    },
    {
      id: 'colorblind',
      label: 'Color-Blind Safe',
      patch: { fourColorDeck: true, colorBlindDeck: true },
    },
  ];

  const drawerNode = (
    <div
      className={WORLD_COPY_SCOPE_CLASS}
      role="presentation"
      onClick={onClose}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose?.();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10135,
        paddingTop: 'env(safe-area-inset-top, 0px)',
        boxSizing: 'border-box',
        background: 'rgba(3, 7, 18, 0.76)',
        display: 'flex',
        justifyContent: 'flex-end',
      }}
    >
      <div
        className={`smarterdesign sd-panel ${mobileType.readable} ${mobileType.legacyText}`}
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="academy-study-data-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(520px, 100vw)',
          height: '100%',
          borderRadius: 0,
          background: '#0B1220',
          borderLeft: '1px solid rgba(0, 212, 255, 0.28)',
          display: 'flex',
          flexDirection: 'column',
          color: '#F1F5F9',
          outline: 'none',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '14px 18px',
            borderBottom: '1px solid rgba(148, 163, 184, 0.16)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <SlidersHorizontal size={18} color="#00D4FF" aria-hidden="true" />
            <div>
              <h2
                id="academy-study-data-title"
                style={{ margin: 0, fontSize: 16.5, fontWeight: 900, color: '#F8FAFC' }}
              >
                Study Data &amp; Language
              </h2>
              <span style={{ fontSize: 12, color: '#94A3B8' }}>
                Offline Storage, Portable JSON Backup &amp; Lingo Language
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Study Data And Language"
            style={{
              minWidth: 44,
              minHeight: 44,
              borderRadius: 6,
              border: '1px solid rgba(148, 163, 184, 0.28)',
              background: 'rgba(255, 255, 255, 0.04)',
              color: '#E2E8F0',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '16px 18px',
            paddingBottom: 'max(28px, env(safe-area-inset-bottom, 0px))',
            display: 'grid',
            gap: 18,
            alignContent: 'start',
          }}
        >
          {statusMessage && (
            <div
              role="status"
              aria-live="polite"
              style={{
                padding: '10px 12px',
                borderRadius: 6,
                background: 'rgba(56, 189, 248, 0.14)',
                border: '1px solid rgba(56, 189, 248, 0.42)',
                color: '#BAE6FD',
                fontSize: 12.5,
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <CheckCircle2 size={15} aria-hidden="true" />
              <span>{statusMessage}</span>
            </div>
          )}

          {/* Section 1: Accessibility & Language Preferences */}
          <section
            aria-labelledby="study-drawer-a11y-h"
            style={{
              padding: 14,
              borderRadius: 8,
              background: '#06101F',
              border: '1px solid rgba(0, 212, 255, 0.26)',
              display: 'grid',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <Globe size={16} color="#00D4FF" aria-hidden="true" />
              <h3 id="study-drawer-a11y-h" style={{ margin: 0, fontSize: 14.5, fontWeight: 800, color: '#F8FAFC' }}>
                Card Deck &amp; Language Preferences
              </h3>
            </div>

            {/* Card Deck Style Selector (4-Color Standard / 2-Color Classic / Color-Blind Safe) */}
            <div
              style={{
                padding: 12,
                borderRadius: 6,
                background: '#0B1220',
                border: '1px solid rgba(148, 163, 184, 0.2)',
                display: 'grid',
                gap: 8,
              }}
            >
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <SlidersHorizontal size={14} color="#00D4FF" aria-hidden="true" />
                <strong style={{ fontSize: 13.5, color: '#F8FAFC' }}>
                  Card Deck Style
                </strong>
              </div>
              <span style={{ fontSize: 12, color: '#94A3B8', lineHeight: 1.4 }}>
                Syncs Across Poker Academy Lessons, Practice Tables, Exams, And Club Arena.
              </span>
              <div
                role="group"
                aria-label="Card Deck Style"
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(132px, 1fr))',
                  gap: 8,
                }}
              >
                {deckOptions.map((opt) => {
                  const active = activeDeckStyle === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleUpdatePref(opt.patch)}
                      style={{
                        minHeight: 44,
                        padding: '0 10px',
                        borderRadius: 6,
                        border: active
                          ? '1px solid #00D4FF'
                          : '1px solid rgba(148, 163, 184, 0.28)',
                        background: active
                          ? 'rgba(0, 212, 255, 0.16)'
                          : 'rgba(255, 255, 255, 0.04)',
                        color: active ? '#E0F2FE' : '#CBD5E1',
                        fontSize: 12,
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Poker Lingo Language Selector (English / Español / Português) */}
            <div
              style={{
                padding: 12,
                borderRadius: 6,
                background: '#0B1220',
                border: '1px solid rgba(148, 163, 184, 0.2)',
                display: 'grid',
                gap: 8,
              }}
            >
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Globe size={14} color="#38BDF8" aria-hidden="true" />
                <strong style={{ fontSize: 13.5, color: '#F8FAFC' }}>
                  Poker Lingo Language
                </strong>
              </div>
              <span style={{ fontSize: 12, color: '#94A3B8', lineHeight: 1.4 }}>
                Syncs Bilingual Translations Across The Lingo Vault And Hand Rankings Cheat Sheet.
              </span>
              <div
                role="group"
                aria-label="Poker Lingo Language Selector"
                style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}
              >
                {SUPPORTED_ACADEMY_LANGS.map((code) => {
                  const meta = ACADEMY_LANG_META[code];
                  const active = activeLang === code;
                  return (
                    <button
                      key={code}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleUpdatePref({ lingoLang: code })}
                      style={{
                        minHeight: 44,
                        padding: '0 8px',
                        borderRadius: 6,
                        border: active
                          ? '1px solid #00D4FF'
                          : '1px solid rgba(148, 163, 184, 0.28)',
                        background: active
                          ? 'rgba(0, 212, 255, 0.16)'
                          : 'rgba(255, 255, 255, 0.04)',
                        color: active ? '#E0F2FE' : '#CBD5E1',
                        fontSize: 12.5,
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      {meta?.label || code.toUpperCase()}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Section 2: Offline Phase Packs & Cache API Storage Manager */}
          <section
            aria-labelledby="study-drawer-offline-h"
            style={{
              padding: 14,
              borderRadius: 8,
              background: '#06101F',
              border: '1px solid rgba(56, 189, 248, 0.26)',
              display: 'grid',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                <HardDrive size={16} color="#38BDF8" aria-hidden="true" />
                <h3 id="study-drawer-offline-h" style={{ margin: 0, fontSize: 14.5, fontWeight: 800, color: '#F8FAFC' }}>
                  Offline Phase Packs &amp; Cache Storage
                </h3>
              </div>
              <button
                type="button"
                onClick={refreshStorageStats}
                disabled={loadingStats}
                aria-label="Refresh Offline Storage Stats"
                style={{
                  minHeight: 44,
                  padding: '0 12px',
                  borderRadius: 6,
                  border: '1px solid rgba(148, 163, 184, 0.28)',
                  background: 'rgba(255, 255, 255, 0.04)',
                  color: '#CBD5E1',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: loadingStats ? 'wait' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <RefreshCw size={12} aria-hidden="true" />
                <span>Refresh</span>
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
              <div style={{ padding: 10, borderRadius: 6, background: '#0B1220', border: '1px solid rgba(148, 163, 184, 0.16)' }}>
                <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>CACHED PACKS</div>
                <strong style={{ fontSize: 15, color: '#F8FAFC' }}>
                  {countLabel(stats.packCount, 'Phase Pack')}
                </strong>
              </div>
              <div style={{ padding: 10, borderRadius: 6, background: '#0B1220', border: '1px solid rgba(148, 163, 184, 0.16)' }}>
                <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>OFFLINE LESSONS</div>
                <strong style={{ fontSize: 15, color: '#38BDF8' }}>
                  {countLabel(stats.lessonCount, 'Cached Lesson')}
                </strong>
              </div>
              <div style={{ padding: 10, borderRadius: 6, background: '#0B1220', border: '1px solid rgba(148, 163, 184, 0.16)' }}>
                <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>LOCAL STORAGE</div>
                <strong style={{ fontSize: 15, color: '#00D4FF' }}>
                  {formatStorageKb(stats.approxBytes)}
                </strong>
              </div>
              <div style={{ padding: 10, borderRadius: 6, background: '#0B1220', border: '1px solid rgba(148, 163, 184, 0.16)' }}>
                <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>CACHE API ASSETS</div>
                <strong style={{ fontSize: 15, color: '#BAE6FD' }}>
                  {countLabel(stats.cacheApiEntries, 'Cache Entry', 'Cache Entries')}
                </strong>
              </div>
            </div>

            {Array.isArray(stats.packs) && stats.packs.length > 0 && (
              <div style={{ display: 'grid', gap: 6 }}>
                {stats.packs.map((pack) => (
                  <div
                    key={pack.phaseId}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 6,
                      background: '#0B1220',
                      border: '1px solid rgba(148, 163, 184, 0.18)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <div style={{ fontSize: 12.5, color: '#E2E8F0' }}>
                      <strong>{formatPhaseLabel(pack.phaseId)}</strong> ·{' '}
                      {countLabel(pack.lessonCount, 'Lesson')} ({formatStorageKb(pack.approxBytes)})
                    </div>
                    <button
                      type="button"
                      disabled={Boolean(clearingKey)}
                      onClick={() => handleClearPacks(pack.phaseId)}
                      style={{
                        minHeight: 44,
                        padding: '0 12px',
                        borderRadius: 5,
                        border: '1px solid rgba(248, 113, 113, 0.35)',
                        background: 'rgba(248, 113, 113, 0.1)',
                        color: '#FCA5A5',
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: clearingKey ? 'wait' : 'pointer',
                      }}
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div
              style={{
                padding: '9px 11px',
                borderRadius: 6,
                background: 'rgba(56, 189, 248, 0.08)',
                border: '1px solid rgba(56, 189, 248, 0.28)',
                fontSize: 12,
                color: '#CBD5E1',
                display: 'flex',
                alignItems: 'flex-start',
                gap: 7,
                lineHeight: 1.45,
              }}
            >
              <ShieldCheck size={15} color="#38BDF8" aria-hidden="true" style={{ flexShrink: 0, marginTop: 1 }} />
              <span>
                Safe Storage Reset: Clearing Offline Packs Only Frees Browser Device Cache. Server Progress, Graduation Certificates, And Lifetime Diamond Milestones Are Untouched.
              </span>
            </div>

            <button
              type="button"
              disabled={Boolean(clearingKey)}
              onClick={() => handleClearPacks(null)}
              style={{
                minHeight: 44,
                padding: '0 14px',
                borderRadius: 6,
                border: '1px solid rgba(248, 113, 113, 0.42)',
                background: 'rgba(248, 113, 113, 0.12)',
                color: '#FCA5A5',
                fontSize: 13,
                fontWeight: 800,
                cursor: clearingKey ? 'wait' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 7,
              }}
            >
              <Trash2 size={14} aria-hidden="true" />
              <span>
                {clearingKey === 'all' ? 'Clearing Offline Packs...' : 'Clear Offline Packs'}
              </span>
            </button>
          </section>

          {/* Section 3: Export Full Academy Study Data (JSON) */}
          <section
            aria-labelledby="study-drawer-export-h"
            style={{
              padding: 14,
              borderRadius: 8,
              background: '#06101F',
              border: '1px solid rgba(56, 189, 248, 0.3)',
              display: 'grid',
              gap: 10,
            }}
          >
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
              <Database size={16} color="#38BDF8" aria-hidden="true" />
              <h3 id="study-drawer-export-h" style={{ margin: 0, fontSize: 14.5, fontWeight: 800, color: '#F8FAFC' }}>
                Export Full Academy Study Data (JSON)
              </h3>
            </div>
            <p style={{ margin: 0, fontSize: 12.5, color: '#CBD5E1', lineHeight: 1.5 }}>
              Download A Clean, Portable JSON Snapshot Of Your Completed Lessons, 5-Pillar Scores, Lab Summary, Bookmarks, Personal Notes, Lingo Mastery, And Preferences Without Account Tokens. Check Your Personal Notes Before Sharing The File.
            </p>
            <div style={{ display: 'grid', gap: 8 }}>
              <button
                type="button"
                onClick={handleExportStudyDataJson}
                style={{
                  minHeight: 44,
                  padding: '0 16px',
                  borderRadius: 6,
                  border: 'none',
                  background: exportConfirmed ? '#38BDF8' : '#00D4FF',
                  color: '#06101F',
                  fontSize: 13.5,
                  fontWeight: 900,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 7,
                }}
              >
                <Download size={15} aria-hidden="true" />
                <span>
                  {exportConfirmed
                    ? 'Exported Study Data (JSON)'
                    : 'Export Full Academy Study Data (JSON)'}
                </span>
              </button>
              <button
                type="button"
                onClick={handleExportStudyGuideMarkdown}
                style={{
                  minHeight: 44,
                  padding: '0 16px',
                  borderRadius: 6,
                  border: '1px solid #38BDF8',
                  background: markdownExportConfirmed
                    ? 'rgba(56, 189, 248, 0.22)'
                    : 'rgba(56, 189, 248, 0.12)',
                  color: '#F8FAFC',
                  fontSize: 13.5,
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 7,
                }}
              >
                <FileText size={15} aria-hidden="true" />
                <span>
                  {markdownExportConfirmed
                    ? 'Downloaded Study Guide (Markdown)'
                    : 'Download Study Guide (Markdown)'}
                </span>
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(drawerNode, document.body);
  }
  return drawerNode;
}
