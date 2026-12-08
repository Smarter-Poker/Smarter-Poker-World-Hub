/**
 * LingoEncyclopediaModal.jsx
 * ===========================================================================
 * Searchable 120-Term Poker Lingo & Live Etiquette Encyclopedia + Active
 * Recall Flashcard Drill Mode powered by src/content/academy/lingo.js.
 * ===========================================================================
 */

import AcademyCopy from './AcademyCopy';
import { WORLD_COPY_SCOPE_CLASS } from '../../../lib/world-copy-policy.mjs';
import styles from './AcademyCourse.module.css';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import {
  BookOpen,
  CheckCircle2,
  ExternalLink,
  Globe,
  Layers,
  RotateCcw,
  Search,
  Shuffle,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import { ACADEMY_LINGO, LINGO_CATEGORIES, matchesLingoTerm } from '../../../content/academy/lingo';
import {
  ACADEMY_LANG_META,
  SUPPORTED_ACADEMY_LANGS,
  getBilingualLingo,
} from '../../../content/academy/lingoBilingual';
import {
  safeGetItem,
  safeSetItem,
  useAcademyPrefs,
} from '../../../lib/academy/academyPrefs';
import {
  hydrateAcademyStudyNotes,
  syncAcademyExtendedState,
} from '../../../lib/academy/studyNotesSync';
import { authedFetch, getAccessToken } from '../../../lib/authUtils';
import { trainingSounds } from '../../../utils/trainingSounds';
import { useHaptics } from '../../../hooks/useHaptics';

const LINGO_MASTERY_KEY = 'sp_academy_lingo_mastered_v1';
const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

const CATEGORY_WHY_IT_MATTERS = {
  'Hand Notation':
    'Recognizing shorthand like suited vs. offsuit, connectors, and pairs lets you read preflop charts and hand histories in under a second.',
  'Preflop Actions':
    'Most big mistakes start before the flop. Knowing exact preflop actions helps you protect your play-credit stack and avoid costly traps.',
  'Postflop Actions':
    'Postflop bet timing and action labels explain why opponents check-raise, float, or barrel across Flop, Turn, and River streets.',
  'Board & Outcomes':
    'Reading board texture and showdown rules prevents misreading kickers, counterfeited pairs, and draw strength when pots get large.',
  'Player Types':
    'Spotting player tendencies early lets you adjust your ranges instead of playing every opponent the exact same way.',
  'Live Rules & Etiquette':
    'Knowing official live cardroom rules keeps your hand protected, avoids binding verbal mistakes, and makes you feel like a seasoned regular.',
  'Formats & Stakes':
    'Every poker format shifts stack depth and strategy. Understanding blinds, antes, and structure keeps your decisions aligned with the game.',
};

function getWhyItMatters(entry) {
  if (!entry) return '';
  if (entry.whyItMatters) return entry.whyItMatters;
  return (
    CATEGORY_WHY_IT_MATTERS[entry.category] ||
    'Mastering table terminology keeps you calm, decisive, and fluent in every live or online poker conversation.'
  );
}

function loadMasteredSlugs() {
  try {
    const raw = safeGetItem(LINGO_MASTERY_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((s) => typeof s === 'string'));
  } catch {
    return new Set();
  }
}

function saveMasteredSlugs(slugSet) {
  try {
    safeSetItem(LINGO_MASTERY_KEY, JSON.stringify([...slugSet]));
  } catch {
    // Ignore storage quota or private browsing errors gracefully
  }
}

function shuffleArray(items) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export default function LingoEncyclopediaModal({
  isOpen,
  onClose,
  initialCategory = 'All',
  initialQuery = '',
}) {
  const haptic = useHaptics();
  const [prefs, updatePrefs] = useAcademyPrefs();
  const [mode, setMode] = useState('browse'); // 'browse' | 'flashcards'
  const [category, setCategory] = useState(initialCategory);
  const [query, setQuery] = useState(initialQuery || '');
  const [flipped, setFlipped] = useState(false);
  const [masteredSlugs, setMasteredSlugs] = useState(() => new Set());
  const masteredRef = useRef(masteredSlugs);
  masteredRef.current = masteredSlugs;
  const [deckSlugs, setDeckSlugs] = useState([]);
  const [requeueNotice, setRequeueNotice] = useState('');
  const [speechSupported, setSpeechSupported] = useState(false);
  const [speakingSlug, setSpeakingSlug] = useState(null);
  const dialogRef = useRef(null);
  const previousFocusRef = useRef(null);

  const lingoLang = SUPPORTED_ACADEMY_LANGS.includes(prefs.lingoLang)
    ? prefs.lingoLang
    : 'en';

  function handleSelectLingoLang(code) {
    if (!SUPPORTED_ACADEMY_LANGS.includes(code)) return;
    safeTap();
    const nextPrefs = updatePrefs({ lingoLang: code });
    syncAcademyExtendedState(
      { prefs: nextPrefs },
      { authedFetchFn: authedFetch, getAccessTokenFn: getAccessToken }
    );
  }

  useEffect(() => {
    if (!isOpen) return;
    if (typeof initialQuery === 'string' && initialQuery.trim()) {
      setQuery(initialQuery.trim());
      setCategory('All');
      setMode('browse');
      setFlipped(false);
    }
  }, [isOpen, initialQuery]);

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
      if (rafId !== null && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(rafId);
      }
      const prev = previousFocusRef.current;
      previousFocusRef.current = null;
      if (prev && typeof prev.focus === 'function') {
        prev.focus();
      }
    };
  }, [isOpen]);

  const safeTap = useCallback(() => {
    try {
      haptic('light');
    } catch {
      // Ignore haptics errors in unsupported environments
    }
  }, [haptic]);

  const safeSuccess = useCallback(() => {
    try {
      haptic('success');
    } catch {
      // Ignore haptics errors in unsupported environments
    }
  }, [haptic]);

  const stopSpeech = useCallback(() => {
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // Ignore speech cancellation errors in restricted browsers
    }
    setSpeakingSlug(null);
  }, []);

  useEffect(() => {
    let supported = false;
    try {
      supported =
        typeof window !== 'undefined' &&
        'speechSynthesis' in window &&
        typeof window.SpeechSynthesisUtterance === 'function';
    } catch {
      supported = false;
    }
    setSpeechSupported(supported);
    return () => {
      stopSpeech();
    };
  }, [stopSpeech]);

  const lingoBySlug = useMemo(() => {
    const map = new Map();
    ACADEMY_LINGO.forEach((item) => map.set(item.slug, item));
    return map;
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ACADEMY_LINGO.filter((item) => {
      if (category !== 'All' && item.category !== category) return false;
      if (!q) return true;
      const baseMatch =
        matchesLingoTerm(item, q) ||
        item.shortDef.toLowerCase().includes(q) ||
        (item.example || '').toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q);
      if (baseMatch || lingoLang === 'en') return baseMatch;
      const loc = getBilingualLingo(item.slug, lingoLang);
      return Boolean(
        loc?.isTranslated &&
          (loc.label.toLowerCase().includes(q) || loc.shortDef.toLowerCase().includes(q))
      );
    });
  }, [category, query, lingoLang]);

  useEffect(() => {
    if (!isOpen) return;
    const loaded = loadMasteredSlugs();
    const merged = new Set([...masteredRef.current, ...loaded]);
    masteredRef.current = merged;
    setMasteredSlugs(merged);
    const unmastered = filtered.filter((item) => !merged.has(item.slug));
    const source = unmastered.length > 0 ? unmastered : filtered;
    setDeckSlugs(source.map((item) => item.slug));
    setFlipped(false);
    setRequeueNotice('');
  }, [filtered, isOpen]);

  // Cross-device cloud hydration on open when signed in (strictly guarded behind getAccessToken)
  useEffect(() => {
    if (!isOpen) return undefined;
    if (!getAccessToken()) return undefined;
    let active = true;
    hydrateAcademyStudyNotes({
      authedFetchFn: authedFetch,
      getAccessTokenFn: getAccessToken,
    })
      .then((res) => {
        if (!active || !res?.synced || !Array.isArray(res.lingoMastered)) return;
        const hydrated = new Set(res.lingoMastered.filter((s) => typeof s === 'string'));
        masteredRef.current = hydrated;
        setMasteredSlugs(hydrated);
        setDeckSlugs((prev) => prev.filter((slug) => !hydrated.has(slug)));
      })
      .catch(() => {
        // Non-blocking cloud sync fallback
      });
    return () => {
      active = false;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      stopSpeech();
      return undefined;
    }
    function onKey(e) {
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
        return;
      }
      if (mode === 'flashcards' && (e.code === 'Space' || e.key === ' ')) {
        const tag = String(e.target?.tagName || '').toUpperCase();
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON' || tag === 'A') {
          return;
        }
        e.preventDefault();
        safeTap();
        setFlipped((f) => !f);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      stopSpeech();
    };
  }, [isOpen, mode, onClose, safeTap, stopSpeech]);

  function handleSpeakTerm(entry) {
    if (!entry || !speechSupported) return;
    safeTap();
    if (speakingSlug === entry.slug) {
      stopSpeech();
      return;
    }
    try {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      window.speechSynthesis.cancel();
      const utterance = new window.SpeechSynthesisUtterance(`${entry.term}. ${entry.shortDef}`);
      utterance.lang = 'en-US';
      utterance.rate = 0.98;
      utterance.onend = () => {
        setSpeakingSlug((current) => (current === entry.slug ? null : current));
      };
      utterance.onerror = () => {
        setSpeakingSlug((current) => (current === entry.slug ? null : current));
      };
      setSpeakingSlug(entry.slug);
      window.speechSynthesis.speak(utterance);
    } catch {
      setSpeakingSlug(null);
    }
  }

  const masteredInFiltered = useMemo(
    () => filtered.reduce((acc, item) => acc + (masteredSlugs.has(item.slug) ? 1 : 0), 0),
    [filtered, masteredSlugs]
  );
  const masteryPct = filtered.length > 0 ? Math.round((masteredInFiltered / filtered.length) * 100) : 0;
  const activeCard = deckSlugs.length > 0 ? lingoBySlug.get(deckSlugs[0]) || null : null;

  if (!isOpen) return null;

  function handleGotIt() {
    if (!activeCard) return;
    safeSuccess();
    try {
      trainingSounds?.play?.('correct');
    } catch {
      // Ignore sound playback errors in muted/restricted browsers
    }
    const next = new Set(masteredRef.current);
    next.add(activeCard.slug);
    masteredRef.current = next;
    setMasteredSlugs(next);
    saveMasteredSlugs(next);
    syncAcademyExtendedState({ lingoMastered: Array.from(next) });
    setDeckSlugs((prev) => prev.slice(1));
    setFlipped(false);
    setRequeueNotice('');
  }

  function handleReviewAgain() {
    if (!activeCard) return;
    safeTap();
    setDeckSlugs((prev) => {
      if (prev.length <= 1) return prev;
      const [current, ...rest] = prev;
      const insertAt = Math.min(3, rest.length);
      return [...rest.slice(0, insertAt), current, ...rest.slice(insertAt)];
    });
    setFlipped(false);
    setRequeueNotice(`"${activeCard.term}" Re-Queued 3 Cards Later For Active Recall.`);
  }

  function handleShuffleDeck() {
    safeTap();
    const unmastered = filtered.filter((item) => !masteredSlugs.has(item.slug));
    const source = unmastered.length > 0 ? unmastered : filtered;
    setDeckSlugs(shuffleArray(source.map((item) => item.slug)));
    setFlipped(false);
    setRequeueNotice('Deck Shuffled For Randomized Recall.');
  }

  function handleResetMastery() {
    safeTap();
    const empty = new Set();
    masteredRef.current = empty;
    setMasteredSlugs(empty);
    saveMasteredSlugs(empty);
    syncAcademyExtendedState({ lingoMastered: Array.from(empty) }, { replace: true });
    setDeckSlugs(filtered.map((item) => item.slug));
    setFlipped(false);
    setRequeueNotice('Mastery Progress Reset. Fresh Deck Ready.');
  }

  const modalNode = (
    <div
      className={WORLD_COPY_SCOPE_CLASS}
      role="presentation"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10140,
        background: 'rgba(3, 7, 18, 0.82)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 14,
        paddingTop: 'calc(14px + env(safe-area-inset-top, 0px))',
        paddingBottom: 'calc(14px + env(safe-area-inset-bottom, 0px))',
        boxSizing: 'border-box',
      }}
    >
      <button
        type="button"
        className={styles.backdropDismiss}
        aria-hidden="true"
        tabIndex={-1}
        aria-label="Close Poker Dictionary"
        onClick={onClose}
      />
      <div
        className={`smarterdesign sd-panel ${styles.dialog}`}
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="lingo-vault-modal-title"
        tabIndex={-1}
        style={{
          width: 'min(920px, 100%)',
          maxHeight: '90vh',
          overflowY: 'auto',
          borderRadius: 8,
          background: '#0B1220',
          border: '1px solid rgba(0, 212, 255, 0.32)',
          padding: 20,
          color: '#F1F5F9',
          display: 'grid',
          gap: 14,
          outline: 'none',
        }}
      >
        {/* Header With Prominent Mode Toggle */}
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <BookOpen size={20} color="#00D4FF" aria-hidden="true" />
            <div>
              <h2 id="lingo-vault-modal-title" style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
                Poker Glossary
              </h2>
              <span style={{ fontSize: 12, color: '#94A3B8' }}>
                Look Up A Poker Word Or Practice With Flashcards.
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            {/* Bilingual Language Toggle Strip (EN / ES / PT) */}
            <div
              role="group"
              aria-label="Lingo Language Toggle"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                padding: 3,
                borderRadius: 8,
                background: '#06101F',
                border: '1px solid rgba(148, 163, 184, 0.24)',
                gap: 4,
              }}
            >
              <Globe
                size={13}
                color="#38BDF8"
                aria-hidden="true"
                style={{ marginLeft: 6, marginRight: 2 }}
              />
              {SUPPORTED_ACADEMY_LANGS.map((code) => {
                const meta = ACADEMY_LANG_META[code];
                const active = lingoLang === code;
                return (
                  <button
                    key={`lingo-lang-${code}`}
                    type="button"
                    aria-pressed={active}
                    title={meta?.label || code.toUpperCase()}
                    onClick={() => handleSelectLingoLang(code)}
                    style={{
                      minHeight: 44,
                      minWidth: 44,
                      padding: '0 8px',
                      borderRadius: 6,
                      border: active ? '1px solid #4ADE80' : '1px solid transparent',
                      background: active ? 'rgba(74, 222, 128, 0.16)' : 'transparent',
                      color: active ? '#86EFAC' : '#CBD5E1',
                      fontWeight: 800,
                      fontSize: 12,
                      cursor: 'pointer',
                    }}
                  >
                    {meta?.shortLabel || code.toUpperCase()}
                  </button>
                );
              })}
            </div>

            <div
              role="group"
              aria-label="Lingo Vault Mode"
              style={{
                display: 'inline-flex',
                padding: 3,
                borderRadius: 8,
                background: '#06101F',
                border: '1px solid rgba(148, 163, 184, 0.24)',
                gap: 4,
              }}
            >
              <button
                type="button"
                aria-pressed={mode === 'browse'}
                onClick={() => setMode('browse')}
                style={{
                  minHeight: 44,
                  padding: '0 12px',
                  borderRadius: 6,
                  border: mode === 'browse' ? '1px solid #00D4FF' : '1px solid transparent',
                  background: mode === 'browse' ? 'rgba(0, 212, 255, 0.16)' : 'transparent',
                  color: mode === 'browse' ? '#E0F2FE' : '#CBD5E1',
                  fontWeight: 700,
                  fontSize: 12.5,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Layers size={14} aria-hidden="true" />
                <span>Browse Terms</span>
              </button>

              <button
                type="button"
                aria-pressed={mode === 'flashcards'}
                onClick={() => {
                  setMode('flashcards');
                  setFlipped(false);
                }}
                style={{
                  minHeight: 44,
                  padding: '0 12px',
                  borderRadius: 6,
                  border: mode === 'flashcards' ? '1px solid #4ADE80' : '1px solid transparent',
                  background: mode === 'flashcards' ? 'rgba(74, 222, 128, 0.16)' : 'transparent',
                  color: mode === 'flashcards' ? '#86EFAC' : '#CBD5E1',
                  fontWeight: 700,
                  fontSize: 12.5,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Sparkles size={14} aria-hidden="true" />
                <span>Flashcard Drill</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className={styles.dialogClose}
              aria-label="Close Poker Glossary"
              style={{
                minWidth: 44,
                minHeight: 44,
                borderRadius: 6,
                border: '1px solid rgba(148,163,184,0.25)',
                background: 'rgba(255,255,255,0.04)',
                color: '#E2E8F0',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Search + Status Bar */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <div style={{ flex: '1 1 260px', position: 'relative', display: 'flex', alignItems: 'center' }}>
            <Search size={15} color="#94A3B8" aria-hidden="true" style={{ position: 'absolute', left: 12, pointerEvents: 'none' }} />
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setFlipped(false);
              }}
              placeholder="Search A Term, Such As Flop Or Call"
              aria-label="Search Poker Lingo Terms"
              style={{
                width: '100%',
                minHeight: 44,
                padding: '0 12px 0 36px',
                borderRadius: 6,
                border: '1px solid rgba(148,163,184,0.26)',
                background: '#06101F',
                color: '#F8FAFC',
                fontSize: 16,
              }}
            />
          </div>
          <span style={{ fontSize: 12.5, color: '#94A3B8', fontWeight: 700 }}>
            Showing {filtered.length} Of {ACADEMY_LINGO.length} Terms · Mastered: {masteredInFiltered} / {filtered.length}
          </span>
        </div>

        {/* Category Filter Row */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {['All', ...LINGO_CATEGORIES].map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setCategory(cat);
                  setFlipped(false);
                }}
                style={{
                  minHeight: 44,
                  padding: '0 12px',
                  borderRadius: 6,
                  border: active ? '1px solid #38BDF8' : '1px solid rgba(148,163,184,0.2)',
                  background: active ? 'rgba(56, 189, 248, 0.16)' : 'rgba(255,255,255,0.03)',
                  color: active ? '#BAE6FD' : '#94A3B8',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {cat}
              </button>
            );
          })}
        </div>

        {/* Flashcard Drill Mode (Active Recall Trainer) */}
        {mode === 'flashcards' && (
          <div style={{ display: 'grid', gap: 14 }}>
            {/* Mastery Progress Bar + Deck Actions */}
            <div
              style={{
                padding: 12,
                borderRadius: 8,
                background: '#06101F',
                border: '1px solid rgba(0, 212, 255, 0.24)',
                display: 'grid',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <div style={{ fontSize: 13, fontWeight: 800, color: '#86EFAC' }}>
                  Mastered: {masteredInFiltered} / {filtered.length} ({masteryPct}%)
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <button
                    type="button"
                    onClick={handleShuffleDeck}
                    disabled={filtered.length === 0}
                    style={{
                      minHeight: 44,
                      padding: '0 12px',
                      borderRadius: 6,
                      border: '1px solid rgba(0, 212, 255, 0.35)',
                      background: 'rgba(0, 212, 255, 0.12)',
                      color: '#BAE6FD',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: filtered.length === 0 ? 'not-allowed' : 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                    }}
                  >
                    <Shuffle size={13} aria-hidden="true" />
                    <span>Shuffle Deck</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleResetMastery}
                    style={{
                      minHeight: 44,
                      padding: '0 12px',
                      borderRadius: 6,
                      border: '1px solid rgba(148, 163, 184, 0.3)',
                      background: 'rgba(255,255,255,0.04)',
                      color: '#CBD5E1',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                    }}
                  >
                    <RotateCcw size={13} aria-hidden="true" />
                    <span>Reset Mastery</span>
                  </button>
                </div>
              </div>
              <div
                role="progressbar"
                aria-label="Flashcard mastery progress"
                aria-valuenow={masteredInFiltered}
                aria-valuemin={0}
                aria-valuemax={filtered.length}
                style={{
                  height: 8,
                  borderRadius: 4,
                  background: 'rgba(148, 163, 184, 0.18)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${masteryPct}%`,
                    height: '100%',
                    background: 'linear-gradient(90deg, #00D4FF 0%, #4ADE80 100%)',
                    transition: 'width 0.25s ease',
                  }}
                />
              </div>
              {requeueNotice && (
                <div role="status" aria-live="polite" style={{ fontSize: 12, color: '#BAE6FD' }}>
                  {requeueNotice}
                </div>
              )}
            </div>

            {filtered.length === 0 ? (
              <div style={{ padding: 24, borderRadius: 8, background: '#06101F', border: '1px solid rgba(148,163,184,0.2)', color: '#94A3B8', fontSize: 13.5 }}>
                No Lingo Terms Matched &ldquo;{query}&rdquo;. Clear Your Search Or Pick Another Category To Drill Flashcards.
              </div>
            ) : !activeCard ? (
              <div
                style={{
                  padding: 26,
                  borderRadius: 8,
                  background: 'rgba(74, 222, 128, 0.1)',
                  border: '1px solid rgba(74, 222, 128, 0.4)',
                  display: 'grid',
                  gap: 12,
                  textAlign: 'center',
                  justifyItems: 'center',
                }}
              >
                <CheckCircle2 size={32} color="#4ADE80" aria-hidden="true" />
                <strong style={{ fontSize: 18, color: '#F8FAFC' }}>
                  Deck Mastered: {masteredInFiltered} / {filtered.length} Terms Cleared!
                </strong>
                <p style={{ margin: 0, fontSize: 13.5, color: '#CBD5E1', maxWidth: 460 }}>
                  You Mastered Every Term In This Category. Shuffle To Run A Speed-Review Pass Or Reset Mastery For A Clean Slate.
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  <button
                    type="button"
                    onClick={handleShuffleDeck}
                    style={{
                      minHeight: 44,
                      padding: '0 16px',
                      borderRadius: 6,
                      border: 'none',
                      background: '#00D4FF',
                      color: '#06101F',
                      fontWeight: 800,
                      fontSize: 13,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <Shuffle size={15} aria-hidden="true" />
                    <span>Shuffle Deck &amp; Practice Again</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleResetMastery}
                    style={{
                      minHeight: 44,
                      padding: '0 16px',
                      borderRadius: 6,
                      border: '1px solid rgba(148,163,184,0.32)',
                      background: '#0B1220',
                      color: '#E2E8F0',
                      fontWeight: 700,
                      fontSize: 13,
                      cursor: 'pointer',
                    }}
                  >
                    Reset Mastery
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: 12.5, color: '#94A3B8' }}>
                  <span>
                    Remaining In Queue: {deckSlugs.length} · Press Space Or Tap Flip Card
                  </span>
                  <button
                    type="button"
                    disabled={!speechSupported}
                    onClick={() => handleSpeakTerm(activeCard)}
                    aria-label={`Pronounce ${activeCard.term}`}
                    aria-pressed={speakingSlug === activeCard.slug}
                    title={speechSupported ? 'Hear It Spoken' : 'Speech Synthesis Unavailable'}
                    style={{
                      minWidth: 44,
                      minHeight: 44,
                      padding: '0 12px',
                      borderRadius: 6,
                      border:
                        speakingSlug === activeCard.slug
                          ? '1px solid #00D4FF'
                          : '1px solid rgba(56, 189, 248, 0.32)',
                      background:
                        speakingSlug === activeCard.slug
                          ? 'rgba(0, 212, 255, 0.2)'
                          : '#06101F',
                      color:
                        speakingSlug === activeCard.slug
                          ? '#00D4FF'
                          : '#BAE6FD',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: speechSupported ? 'pointer' : 'not-allowed',
                      opacity: speechSupported ? 1 : 0.45,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                    }}
                  >
                    <Volume2 size={15} aria-hidden="true" />
                    <span>{speakingSlug === activeCard.slug ? 'Speaking' : 'Hear It Spoken'}</span>
                  </button>
                </div>

                {/* Large Interactive Flashcard */}
                <div
                  style={{
                    minHeight: 230,
                    padding: 24,
                    borderRadius: 8,
                    border: flipped ? '1px solid #4ADE80' : '1px solid rgba(0, 212, 255, 0.38)',
                    background: '#06101F',
                    color: '#F8FAFC',
                    display: 'grid',
                    gap: 14,
                    alignContent: 'space-between',
                  }}
                >
                  <div style={{ display: 'grid', gap: 10 }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <span
                        style={{
                          padding: '3px 8px',
                          borderRadius: 4,
                          background: 'rgba(56, 189, 248, 0.14)',
                          border: '1px solid rgba(56, 189, 248, 0.35)',
                          color: '#BAE6FD',
                          fontSize: 12,
                          fontWeight: 800,
                        }}
                      >
                        {activeCard.category}
                      </span>
                      <span style={{ fontSize: 12, fontWeight: 800, color: flipped ? '#86EFAC' : '#00D4FF', textTransform: 'uppercase' }}>
                        {flipped ? 'Answer Revealed' : 'Active Recall Prompt'}
                      </span>
                    </div>

                    <strong style={{ fontSize: 24, color: '#F8FAFC', lineHeight: 1.25 }}>
                      {activeCard.term}
                    </strong>
                    {(() => {
                      const localizedCard =
                        lingoLang !== 'en' ? getBilingualLingo(activeCard.slug, lingoLang) : null;
                      if (!localizedCard?.isTranslated) return null;
                      const langShort = ACADEMY_LANG_META[lingoLang]?.shortLabel || lingoLang.toUpperCase();
                      return (
                        <div style={{ fontSize: 14, fontWeight: 800, color: '#86EFAC' }}>
                          {langShort}: {localizedCard.label}
                        </div>
                      );
                    })()}

                    {flipped ? (
                      <div style={{ display: 'grid', gap: 10, marginTop: 4 }}>
                        <div style={{ padding: 12, borderRadius: 6, background: '#0B1220', border: '1px solid rgba(148,163,184,0.2)' }}>
                          <div style={{ fontSize: 12, fontWeight: 800, color: '#00D4FF', textTransform: 'uppercase', marginBottom: 4 }}>
                            Plain-English Definition
                          </div>
                          <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.6, color: '#F1F5F9' }}>
                            <AcademyCopy text={activeCard.shortDef} />
                          </p>
                        </div>

                        {(() => {
                          const localizedCard =
                            lingoLang !== 'en' ? getBilingualLingo(activeCard.slug, lingoLang) : null;
                          if (!localizedCard?.isTranslated) return null;
                          const langLabel = ACADEMY_LANG_META[lingoLang]?.label || lingoLang.toUpperCase();
                          return (
                            <div style={{ padding: 12, borderRadius: 6, background: 'rgba(74, 222, 128, 0.08)', border: '1px solid rgba(74, 222, 128, 0.34)' }}>
                              <div style={{ fontSize: 12, fontWeight: 800, color: '#86EFAC', textTransform: 'uppercase', marginBottom: 4 }}>
                                {langLabel} Translation · {localizedCard.label}
                              </div>
                              <p style={{ margin: 0, fontSize: 14, lineHeight: 1.55, color: '#F1F5F9' }}>
                                <AcademyCopy text={localizedCard.shortDef} />
                              </p>
                            </div>
                          );
                        })()}

                        {activeCard.example && (
                          <div style={{ padding: 12, borderRadius: 6, background: '#0B1220', border: '1px solid rgba(148,163,184,0.2)' }}>
                            <div style={{ fontSize: 12, fontWeight: 800, color: '#38BDF8', textTransform: 'uppercase', marginBottom: 4 }}>
                              At-The-Table Example
                            </div>
                            <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55, color: '#CBD5E1', fontStyle: 'italic' }}>
                              {activeCard.example}
                            </p>
                          </div>
                        )}

                        <div style={{ padding: 12, borderRadius: 6, background: 'rgba(74, 222, 128, 0.08)', border: '1px solid rgba(74, 222, 128, 0.3)' }}>
                          <div style={{ fontSize: 12, fontWeight: 800, color: '#86EFAC', textTransform: 'uppercase', marginBottom: 4 }}>
                            Why It Matters
                          </div>
                          <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55, color: '#E2E8F0' }}>
                            {getWhyItMatters(activeCard)}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <p style={{ margin: '4px 0 0', fontSize: 13.5, color: '#94A3B8', lineHeight: 1.5 }}>
                        Say The Plain-English Meaning And A Table Example Out Loud Before Flipping The Card.
                      </p>
                    )}
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                    <button
                      type="button"
                      onClick={() => {
                        safeTap();
                        setFlipped((f) => !f);
                      }}
                      style={{
                        minHeight: 44,
                        padding: '0 18px',
                        borderRadius: 6,
                        border: '1px solid #00D4FF',
                        background: flipped ? 'rgba(0, 212, 255, 0.1)' : '#00D4FF',
                        color: flipped ? '#BAE6FD' : '#06101F',
                        fontWeight: 800,
                        fontSize: 13.5,
                        cursor: 'pointer',
                      }}
                    >
                      {flipped ? 'Hide Answer' : 'Flip Card (Space)'}
                    </button>
                  </div>
                </div>

                {/* Self-Grading Buttons */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  <button
                    type="button"
                    onClick={handleReviewAgain}
                    style={{
                      flex: '1 1 200px',
                      minHeight: 46,
                      padding: '0 16px',
                      borderRadius: 6,
                      border: '1px solid rgba(56, 189, 248, 0.4)',
                      background: 'rgba(56, 189, 248, 0.12)',
                      color: '#BAE6FD',
                      fontWeight: 800,
                      fontSize: 13.5,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                    }}
                  >
                    <RotateCcw size={15} aria-hidden="true" />
                    <span>Review Again (Re-Queue +3)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleGotIt}
                    style={{
                      flex: '1 1 200px',
                      minHeight: 46,
                      padding: '0 16px',
                      borderRadius: 6,
                      border: 'none',
                      background: '#4ADE80',
                      color: '#06101F',
                      fontWeight: 800,
                      fontSize: 13.5,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                    }}
                  >
                    <CheckCircle2 size={16} aria-hidden="true" />
                    <span>Got It!</span>
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* Browse Dictionary View */}
        {mode === 'browse' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 10 }}>
            {filtered.length === 0 ? (
              <div style={{ padding: 20, color: '#94A3B8', fontSize: 13.5 }}>
                No Lingo Terms Matched &ldquo;{query}&rdquo;. Try Searching &ldquo;Flop&rdquo;, &ldquo;Blinds&rdquo;, Or &ldquo;Check-Raise&rdquo;.
              </div>
            ) : (
              filtered.map((entry) => {
                const isSpeaking = speakingSlug === entry.slug;
                const isMastered = masteredSlugs.has(entry.slug);
                const localized =
                  lingoLang !== 'en' ? getBilingualLingo(entry.slug, lingoLang) : null;
                const hasLocalized = Boolean(localized?.isTranslated);
                const langShort = ACADEMY_LANG_META[lingoLang]?.shortLabel || lingoLang.toUpperCase();
                return (
                  <div
                    key={entry.slug}
                    style={{
                      padding: 14,
                      borderRadius: 8,
                      background: isSpeaking ? 'rgba(0, 212, 255, 0.08)' : '#06101F',
                      border: isSpeaking
                        ? '1px solid #00D4FF'
                        : isMastered
                          ? '1px solid rgba(74, 222, 128, 0.35)'
                          : '1px solid rgba(148,163,184,0.18)',
                      display: 'grid',
                      gap: 6,
                      alignContent: 'start',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                      <div style={{ display: 'grid', gap: 2 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: 14.5, color: isSpeaking ? '#00D4FF' : '#F8FAFC' }}>
                            {entry.term}
                          </strong>
                          {hasLocalized && (
                            <span
                              style={{
                                fontSize: 12,
                                fontWeight: 800,
                                color: '#86EFAC',
                                background: 'rgba(74, 222, 128, 0.14)',
                                border: '1px solid rgba(74, 222, 128, 0.32)',
                                padding: '1px 6px',
                                borderRadius: 4,
                              }}
                            >
                              {langShort}: {localized.label}
                            </span>
                          )}
                          {isMastered && (
                            <span
                              style={{
                                fontSize: 12,
                                fontWeight: 800,
                                color: '#86EFAC',
                                background: 'rgba(74, 222, 128, 0.14)',
                                padding: '1px 6px',
                                borderRadius: 4,
                              }}
                            >
                              Mastered
                            </span>
                          )}
                        </div>
                        <span style={{ fontSize: 12, color: '#38BDF8', fontWeight: 700 }}>
                          {entry.category}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={!speechSupported}
                        onClick={() => handleSpeakTerm(entry)}
                        aria-label={`Pronounce ${entry.term}`}
                        aria-pressed={isSpeaking}
                        title={speechSupported ? 'Hear It Spoken' : 'Speech Synthesis Unavailable'}
                        style={{
                          minWidth: 44,
                          minHeight: 44,
                          borderRadius: 6,
                          border: isSpeaking
                            ? '1px solid #00D4FF'
                            : '1px solid rgba(56, 189, 248, 0.32)',
                          background: isSpeaking
                            ? 'rgba(0, 212, 255, 0.2)'
                            : 'rgba(56, 189, 248, 0.08)',
                          color: isSpeaking ? '#00D4FF' : '#BAE6FD',
                          cursor: speechSupported ? 'pointer' : 'not-allowed',
                          opacity: speechSupported ? 1 : 0.45,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        <Volume2 size={16} aria-hidden="true" />
                      </button>
                    </div>
                    <p style={{ margin: 0, fontSize: 13, color: '#CBD5E1', lineHeight: 1.5 }}><AcademyCopy text={entry.shortDef} /></p>
                    {hasLocalized && (
                      <div
                        style={{
                          padding: '7px 9px',
                          borderRadius: 6,
                          background: 'rgba(74, 222, 128, 0.08)',
                          border: '1px solid rgba(74, 222, 128, 0.28)',
                          fontSize: 12.5,
                          color: '#DCFCE7',
                          lineHeight: 1.45,
                        }}
                      >
                        <strong style={{ color: '#86EFAC' }}>{langShort}:</strong> <AcademyCopy text={localized.shortDef} />
                      </div>
                    )}
                    {entry.example && (
                      <div style={{ fontSize: 12, color: '#94A3B8', fontStyle: 'italic' }}>{entry.example}</div>
                    )}
                    {entry.glossarySlug && (
                      <Link
                        href={`/glossary/${entry.glossarySlug}`}
                        style={{
                          minHeight: 44,
                          color: '#00D4FF',
                          fontSize: 12,
                          fontWeight: 700,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          textDecoration: 'none',
                        }}
                      >
                        <span>Full Glossary Entry</span>
                        <ExternalLink size={12} aria-hidden="true" />
                      </Link>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(modalNode, document.body);
  }
  return modalNode;
}
