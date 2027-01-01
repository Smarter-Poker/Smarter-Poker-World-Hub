/**
 * CheatSheetDrawer.jsx
 * ===========================================================================
 * Pocket Reference Drawer accessible during Academy lessons & labs (hidden
 * during graded Boss Exams):
 *   1. Hand Rankings Ladder (Royal Flush -> High Card)
 *   2. Showdown Resolver (lazy-loaded via CheatSheetEquityTab)
 *   3. Exact 2-Hand Equity Calculator (lazy-loaded via CheatSheetEquityTab)
 *   4. Tools & Lookup (Preflop Lookup, Rake Reality, Home-Game Builder - lazy)
 *   5. 6-Max & 9-Max Seat Positions & Preflop/Postflop Order
 *   6. Live Computed Rule-Of-4-And-2 & Pot Odds Cheat Table (pokerMath.js)
 *   7. Top 10 Live Casino & Home-Game Etiquette Laws
 *   8. My Saved Notes (sp_academy_bookmarks_v1 + sp_academy_lesson_notes_v1)
 *   9. Live Break Companion (Compact Ladder, 4 Magic Numbers, Top 5 TDA, Who Wins?)
 *  10. Host A Home Game (Dealing Mechanics, 3-Player Side-Pot Splitter, Links)
 *   + Print 1-Page Pocket Cheat Card & Print 1-Page Home-Game Table Card
 * ===========================================================================
 */

import { WORLD_COPY_SCOPE_CLASS } from '../../../lib/world-copy-policy.mjs';
import styles from './AcademyCourse.module.css';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  BarChart3,
  Bookmark,
  BookMarked,
  Calculator,
  Check,
  Compass,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  Home,
  Layers,
  Loader2,
  PenLine,
  Printer,
  ShieldAlert,
  Swords,
  Trash2,
  Users,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import {
  hitByRiver,
  hitOnRiver,
  pct,
  requiredEquity,
} from '../../../lib/learn/pokerMath';
import { countLabel } from '../../../lib/format/countLabel.mjs';
import { authedFetch, getAccessToken } from '../../../lib/authUtils';
import {
  hydrateAcademyStudyNotes,
  persistAcademyStudyNotes,
  syncAcademyExtendedState,
} from '../../../lib/academy/studyNotesSync';
import {
  getSuitPalette,
  resolveAcademyDeckStyle,
  useAcademyPrefs,
} from '../../../lib/academy/academyPrefs';
import {
  computeExactHoldemEquity,
  resolveShowdown,
} from '../../../lib/academy/showdownEvaluator';
import {
  computePillarFreshness,
  diagnoseBehavioralLeaks,
} from '../../../lib/academy/masteryIntelligence';
import {
  ACADEMY_LANG_META,
  BILINGUAL_CHEAT_SHEET_HEADERS,
  BILINGUAL_HAND_RANKINGS,
  SUPPORTED_ACADEMY_LANGS,
} from '../../../content/academy/lingoBilingual';
import {
  BOOKMARK_TYPE_LABELS,
  ETIQUETTE_LAWS,
  HAND_LADDER,
  MAGIC_FOUR_NUMBERS,
  OUTS_ROWS,
  POSITION_CHEAT_ROWS,
  POT_ODDS_ROWS,
  STARTING_HAND_TIERS,
  TOP_FIVE_TDA,
  TRICKY_SHOWDOWNS,
} from './cheatSheetData';
import { cardAccessibleName } from './cardAccessibleName.mjs';

export { computeExactHoldemEquity, resolveShowdown };
// Duplicate-card prevention (`isUsedElsewhere`) is enforced inside lazy CheatSheetEquityTab.jsx.

function DrawerTabLoadingFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        padding: 20,
        borderRadius: 8,
        background: '#06101F',
        border: '1px solid rgba(0, 212, 255, 0.28)',
        color: '#CBD5E1',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
        minHeight: 120,
        fontSize: 13,
        fontWeight: 700,
      }}
    >
      <Loader2 size={18} color="#00D4FF" aria-hidden="true" />
      <span>Loading Interactive Tool...</span>
    </div>
  );
}

const CheatSheetEquityTab = dynamic(() => import('./CheatSheetEquityTab'), {
  ssr: false,
  loading: () => <DrawerTabLoadingFallback />,
});

const CheatSheetPreflopAndTools = dynamic(() => import('./CheatSheetPreflopAndTools'), {
  ssr: false,
  loading: () => <DrawerTabLoadingFallback />,
});

const BOOKMARKS_KEY = 'sp_academy_bookmarks_v1';
const LESSON_NOTES_KEY = 'sp_academy_lesson_notes_v1';
const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

const DEFAULT_HOME_GAME_PRINT_CONFIG = Object.freeze({
  players: 6,
  gameType: 'tournament',
  stackLabel: '10,000 Starting Stack (Start 25/50 · 15-Min Levels)',
  perPlayerChips: [
    { color: 'Green', value: 25, count: 12 },
    { color: 'Black', value: 100, count: 12 },
    { color: 'Blue', value: 500, count: 7 },
    { color: 'Cyan', value: 1000, count: 5 },
  ],
  blinds: [
    { level: 'Level 1', blinds: '25 / 50', duration: '15 Min' },
    { level: 'Level 2', blinds: '50 / 100', duration: '15 Min' },
    { level: 'Level 3', blinds: '75 / 150', duration: '15 Min' },
    { level: 'Level 4', blinds: '100 / 200', duration: '15 Min' },
    { level: 'Level 5', blinds: '150 / 300', duration: '15 Min' },
    { level: 'Level 6', blinds: '200 / 400', duration: '15 Min' },
    { level: 'Level 7', blinds: '300 / 600', duration: '15 Min' },
    { level: 'Level 8', blinds: '500 / 1,000', duration: '15 Min' },
  ],
  colorUpNote: 'Color up 25-value chips after Level 5 (150 / 300) during a 10-minute break.',
});

function SuitAwareHand({ text, fourColor, colorBlind = false }) {
  const tokens = String(text || '').split(/\s+/).filter(Boolean);
  return (
    <span style={{ display: 'inline-flex', flexWrap: 'wrap', gap: 5, fontVariantNumeric: 'tabular-nums', fontSize: 12, fontWeight: 800 }}>
      {tokens.map((tok, idx) => {
        const suitChar = tok.slice(-1);
        const rankPart = tok.slice(0, -1);
        const palette = getSuitPalette(suitChar, fourColor, false, colorBlind);
        return (
          <span
            key={`${tok}-${idx}`}
            role="img"
            aria-label={cardAccessibleName(tok)}
            style={{
              padding: '1px 5px',
              borderRadius: 4,
              background: palette.bg,
              border: `1px solid ${palette.border}`,
              color: palette.fg,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 3,
            }}
          >
            <span aria-hidden="true">
              {rankPart}
              {palette.symbol}
            </span>
            {colorBlind && palette.badge && (
              <span aria-hidden="true" style={{ fontSize: 12, fontWeight: 900 }}>[{palette.badge}]</span>
            )}
          </span>
        );
      })}
    </span>
  );
}

const PRINT_CSS = `
.sp-pocket-card-print-only,
.sp-home-game-card-print-only,
.sp-personal-study-print-only {
  display: none;
}
@media print {
  body > *:not(.sp-cheat-sheet-backdrop) {
    display: none !important;
  }
  .sp-cheat-sheet-backdrop {
    position: static !important;
    inset: auto !important;
    padding: 0 !important;
    background: #FFFFFF !important;
    display: block !important;
  }
  .sp-cheat-sheet-panel {
    position: static !important;
    width: 100% !important;
    height: auto !important;
    background: #FFFFFF !important;
    color: #0F172A !important;
    border: none !important;
    overflow: visible !important;
  }
  .sp-cheat-sheet-panel * {
    color: #0F172A !important;
    border-color: #CBD5E1 !important;
    background: transparent !important;
  }
  .sp-no-print {
    display: none !important;
  }
  body.sp-print-pocket-card > *:not(.sp-cheat-sheet-backdrop) {
    display: none !important;
  }
  body.sp-print-pocket-card .sp-cheat-sheet-panel,
  body.sp-print-pocket-card .sp-home-game-card-print-only,
  body.sp-print-pocket-card .sp-personal-study-print-only {
    display: none !important;
  }
  body.sp-print-pocket-card .sp-pocket-card-print-only {
    display: block !important;
    position: static !important;
    margin: 16px !important;
    background: #FFFFFF !important;
    color: #0F172A !important;
    border: 2px solid #0F172A !important;
    border-radius: 6px !important;
    padding: 16px !important;
    font-family: system-ui, -apple-system, sans-serif !important;
  }
  body.sp-print-home-game-card > *:not(.sp-cheat-sheet-backdrop) {
    display: none !important;
  }
  body.sp-print-home-game-card .sp-cheat-sheet-panel,
  body.sp-print-home-game-card .sp-pocket-card-print-only,
  body.sp-print-home-game-card .sp-personal-study-print-only {
    display: none !important;
  }
  body.sp-print-home-game-card .sp-home-game-card-print-only {
    display: block !important;
    position: static !important;
    margin: 16px !important;
    background: #FFFFFF !important;
    color: #0F172A !important;
    border: 2px solid #0F172A !important;
    border-radius: 6px !important;
    padding: 16px !important;
    font-family: system-ui, -apple-system, sans-serif !important;
  }
  body.sp-print-personal-study > *:not(.sp-cheat-sheet-backdrop) {
    display: none !important;
  }
  body.sp-print-personal-study .sp-cheat-sheet-panel,
  body.sp-print-personal-study .sp-pocket-card-print-only,
  body.sp-print-personal-study .sp-home-game-card-print-only {
    display: none !important;
  }
  body.sp-print-personal-study .sp-personal-study-print-only {
    display: block !important;
    position: static !important;
    margin: 16px !important;
    background: #FFFFFF !important;
    color: #0F172A !important;
    border: 2px solid #0F172A !important;
    border-radius: 6px !important;
    padding: 16px !important;
    font-family: system-ui, -apple-system, sans-serif !important;
  }
}
`;

function loadBookmarksFromStorage() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(BOOKMARKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadLessonNotesFromStorage() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LESSON_NOTES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function CheatSheetDrawer({ isOpen, onClose, progress = null }) {
  const [prefs, updatePrefs] = useAcademyPrefs();
  const [tab, setTab] = useState('rankings');
  const [bookmarks, setBookmarks] = useState([]);
  const [lessonNotes, setLessonNotes] = useState([]);
  const [cloudSynced, setCloudSynced] = useState(false);
  const [copiedNotes, setCopiedNotes] = useState(false);
  const [handARank, setHandARank] = useState(5);
  const [handBRank, setHandBRank] = useState(6);
  const [activeTrickyId, setActiveTrickyId] = useState(null);
  const [quizMode, setQuizMode] = useState(false);
  const [revealedKeys, setRevealedKeys] = useState(() => new Set());
  const [homeGamePrintConfig, setHomeGamePrintConfig] = useState(DEFAULT_HOME_GAME_PRINT_CONFIG);

  const printCleanupRef = useRef(null);
  const dialogRef = useRef(null);
  const previousFocusRef = useRef(null);

  const activeLang = SUPPORTED_ACADEMY_LANGS.includes(prefs.lingoLang)
    ? prefs.lingoLang
    : 'en';
  const langHeaders =
    BILINGUAL_CHEAT_SHEET_HEADERS[activeLang] || BILINGUAL_CHEAT_SHEET_HEADERS.en;

  const bilingualRankByNum = useMemo(
    () => new Map(BILINGUAL_HAND_RANKINGS.map((entry) => [entry.rank, entry])),
    []
  );

  const pillarFreshness = useMemo(
    () => computePillarFreshness(progress),
    [progress]
  );

  const weakestPillars = useMemo(
    () =>
      [...pillarFreshness]
        .sort((a, b) => a.scorePct - b.scorePct || a.freshnessPct - b.freshnessPct)
        .slice(0, 3),
    [pillarFreshness]
  );

  const diagnosedLeaks = useMemo(
    () => diagnoseBehavioralLeaks(progress),
    [progress]
  );

  useEffect(() => {
    if (!isOpen) return undefined;
    previousFocusRef.current =
      typeof document !== 'undefined' ? document.activeElement : null;
    const prevBodyOverflow =
      typeof document !== 'undefined' && document.body
        ? document.body.style.overflow
        : '';
    if (typeof document !== 'undefined' && document.body) {
      document.body.style.overflow = 'hidden';
    }
    let rafId = null;
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      rafId = window.requestAnimationFrame(() => {
        dialogRef.current?.focus?.({ preventScroll: true });
      });
    } else {
      dialogRef.current?.focus?.({ preventScroll: true });
    }
    return () => {
      if (typeof document !== 'undefined' && document.body) {
        document.body.style.overflow = prevBodyOverflow;
      }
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

  useEffect(() => {
    if (!isOpen) return undefined;
    let cancelled = false;
    setBookmarks(loadBookmarksFromStorage());
    setLessonNotes(loadLessonNotesFromStorage());
    hydrateAcademyStudyNotes({
      authedFetchFn: authedFetch,
      getAccessTokenFn: getAccessToken,
    })
      .then((result) => {
        if (cancelled || !result) return;
        setBookmarks(Array.isArray(result.bookmarks) ? result.bookmarks : []);
        setLessonNotes(Array.isArray(result.notes) ? result.notes : []);
        setCloudSynced(Boolean(result.synced));
      })
      .catch(() => {
        // Keep localStorage snapshot intact if offline or unauthenticated
      });
    const sync = () => {
      setBookmarks(loadBookmarksFromStorage());
      setLessonNotes(loadLessonNotesFromStorage());
    };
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
        return;
      }
      const target = e.target;
      const tag = String(target?.tagName || '').toUpperCase();
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable
      ) {
        return;
      }
    };
    window.addEventListener('sp-academy-bookmarks-updated', sync);
    window.addEventListener('storage', sync);
    window.addEventListener('keydown', onKey);
    return () => {
      cancelled = true;
      window.removeEventListener('sp-academy-bookmarks-updated', sync);
      window.removeEventListener('storage', sync);
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    return () => {
      if (printCleanupRef.current) {
        printCleanupRef.current();
      }
    };
  }, []);

  if (!isOpen) return null;

  const totalSavedCount = bookmarks.length + lessonNotes.length;

  function handleToggleQuizMode() {
    setQuizMode((prev) => !prev);
    setRevealedKeys(new Set());
  }

  function handleRevealAnswer(key) {
    setRevealedKeys((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  }

  function handleDeleteBookmark(id) {
    const next = bookmarks.filter((item) => item.id !== id);
    setBookmarks(next);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(next));
        window.dispatchEvent(new Event('sp-academy-bookmarks-updated'));
      } catch {}
    }
    persistAcademyStudyNotes({
      deletedBookmarkIds: [id],
      bookmarks: next,
      notes: lessonNotes,
      authedFetchFn: authedFetch,
      getAccessTokenFn: getAccessToken,
    }).catch(() => {});
  }

  function handleDeleteLessonNote(id) {
    const next = lessonNotes.filter((item) => item.id !== id);
    setLessonNotes(next);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(LESSON_NOTES_KEY, JSON.stringify(next));
        window.dispatchEvent(new Event('sp-academy-bookmarks-updated'));
      } catch {}
    }
    persistAcademyStudyNotes({
      deletedNoteIds: [id],
      bookmarks,
      notes: next,
      authedFetchFn: authedFetch,
      getAccessTokenFn: getAccessToken,
    }).catch(() => {});
  }

  function triggerIsolatedPrint(bodyClassName) {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (printCleanupRef.current) {
      printCleanupRef.current();
    }
    try {
      document.body.classList.add(bodyClassName);
    } catch {
      // Ignore DOM class errors in restricted runtimes
    }
    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      try {
        document.body.classList.remove(bodyClassName);
      } catch {}
      try {
        window.removeEventListener('afterprint', cleanup);
      } catch {}
      if (printCleanupRef.current === cleanup) {
        printCleanupRef.current = null;
      }
    };
    printCleanupRef.current = cleanup;
    try {
      window.addEventListener('afterprint', cleanup, { once: true });
    } catch {}
    if (typeof window.print === 'function') {
      try {
        window.print();
      } catch {
        cleanup();
      }
    } else {
      cleanup();
    }
  }

  function handlePrintPocketCard() {
    triggerIsolatedPrint('sp-print-pocket-card');
  }

  function handlePrintPersonalStudyPacket() {
    triggerIsolatedPrint('sp-print-personal-study');
  }

  function handleSelectLingoLang(langCode) {
    if (!SUPPORTED_ACADEMY_LANGS.includes(langCode)) return;
    const nextPrefs = updatePrefs({ lingoLang: langCode });
    syncAcademyExtendedState(
      { prefs: nextPrefs },
      { authedFetchFn: authedFetch, getAccessTokenFn: getAccessToken }
    );
  }

  function handlePrintHomeGameCard(planConfig = null) {
    if (planConfig && Array.isArray(planConfig.perPlayerChips)) {
      setHomeGamePrintConfig(planConfig);
    }
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(() => {
        triggerIsolatedPrint('sp-print-home-game-card');
      });
    } else {
      triggerIsolatedPrint('sp-print-home-game-card');
    }
  }

  function formatBookmarksPlainText(bookmarkItems, personalNotes = []) {
    const total = bookmarkItems.length + personalNotes.length;
    const header = [
      'SMARTER.POKER ZERO-TO-HERO POKER ACADEMY - MY SAVED STUDY NOTES',
      `Saved Notes: ${countLabel(total, 'Total Note')} (${countLabel(bookmarkItems.length, 'Bookmarked Card')}, ${countLabel(personalNotes.length, 'Personal Lesson Note')})`,
      '================================================================',
      '',
    ];
    const sections = [];
    if (bookmarkItems.length > 0) {
      sections.push('--- BOOKMARKED STUDY SHEET CARDS ---', '');
      bookmarkItems.forEach((item, idx) => {
        const kind = BOOKMARK_TYPE_LABELS[item.type] || 'Study Note';
        sections.push(`${idx + 1}. [${kind}] ${item.headline || 'Academy Lesson'}\n${item.text || ''}\n`);
      });
    }
    if (personalNotes.length > 0) {
      sections.push('--- MY PERSONAL LESSON NOTES ---', '');
      personalNotes.forEach((item, idx) => {
        sections.push(`${idx + 1}. [Personal Takeaway] ${item.headline || 'Academy Lesson'}\n${item.text || ''}\n`);
      });
    }
    return [...header, ...sections].join('\n');
  }

  async function handleCopyAllNotes() {
    if (totalSavedCount === 0 || typeof window === 'undefined') return;
    const text = formatBookmarksPlainText(bookmarks, lessonNotes);
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedNotes(true);
      window.setTimeout(() => setCopiedNotes(false), 2200);
    } catch {
      // Ignore clipboard permission failures gracefully
    }
  }

  function handleExportNotesTxt() {
    if (totalSavedCount === 0 || typeof window === 'undefined') return;
    try {
      const text = formatBookmarksPlainText(bookmarks, lessonNotes);
      const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'smarter-poker-academy-study-notes.txt';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch {
      // Ignore download errors gracefully
    }
  }

  const tabs = [
    { id: 'rankings', label: 'Rankings', Icon: Layers },
    { id: 'tools', label: 'Tools & Lookup', Icon: Wrench },
    { id: 'showdown', label: 'Showdown', Icon: Swords },
    { id: 'equity', label: 'Equity Calc', Icon: BarChart3 },
    { id: 'positions', label: 'Positions', Icon: Compass },
    { id: 'math', label: 'Math', Icon: Calculator },
    { id: 'etiquette', label: 'Live Rules', Icon: ShieldAlert },
    { id: 'saved', label: 'My Saved Notes', Icon: Bookmark },
    { id: 'liveBreak', label: 'Live Break Companion', Icon: Zap },
    { id: 'homeGame', label: 'Host A Home Game', Icon: Home },
  ];

  const handAObj = HAND_LADDER.find((h) => h.rank === handARank) || HAND_LADDER[4];
  const handBObj = HAND_LADDER.find((h) => h.rank === handBRank) || HAND_LADDER[5];
  const trickySpot = TRICKY_SHOWDOWNS.find((t) => t.id === activeTrickyId) || null;

  let whoWinsVerdict = '';
  if (handAObj.rank < handBObj.rank) {
    whoWinsVerdict = `Hand A (${handAObj.name} #${handAObj.rank}) Beats Hand B (${handBObj.name} #${handBObj.rank}).`;
  } else if (handBObj.rank < handAObj.rank) {
    whoWinsVerdict = `Hand B (${handBObj.name} #${handBObj.rank}) Beats Hand A (${handAObj.name} #${handAObj.rank}).`;
  } else {
    whoWinsVerdict = `Same Category (${handAObj.name}): Compare The Made Hands First, Then Any Kickers In Order. Split If All Five Ranks Tie. Suits Never Break Ties.`;
  }

  const drawerNode = (
    <div
      className={`sp-cheat-sheet-backdrop ${WORLD_COPY_SCOPE_CLASS}`}
      role="presentation"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10120,
        boxSizing: 'border-box',
        background: 'rgba(3, 7, 18, 0.72)',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        padding: 'max(8px, env(safe-area-inset-top)) 8px max(8px, env(safe-area-inset-bottom))',
      }}
    >
      <button
        type="button"
        className={styles.backdropDismiss}
        aria-hidden="true"
        tabIndex={-1}
        aria-label="Close Pocket Cheat Sheet"
        onClick={onClose}
      />
      <style dangerouslySetInnerHTML={{ __html: PRINT_CSS }} />

      {/* Printable 1-Page Pocket Poker Cheat Card (display: none on screen) */}
      <div className="sp-pocket-card-print-only" aria-hidden="true">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', borderBottom: '2px solid #0F172A', paddingBottom: 8, marginBottom: 12 }}>
          <div>
            <div style={{ fontSize: 16, fontWeight: 900, letterSpacing: '0.02em' }}>
              Smarter.Poker Zero-To-Hero Poker Academy
            </div>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#334155' }}>
              Pocket Poker Cheat Card · Fold &amp; Keep At Your Home Game Or Study Desk
            </div>
          </div>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#334155' }}>
            Smarter.Poker/Hub/Training/Academy
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          <div>
            <h4 style={{ margin: '0 0 6px', fontSize: 12, fontWeight: 900, textTransform: 'uppercase', borderBottom: '1px solid #94A3B8', paddingBottom: 3 }}>
              Hand Rankings (10 To 1 Ladder)
            </h4>
            <div style={{ display: 'grid', gap: 3, fontSize: 12 }}>
              {[...HAND_LADDER].reverse().map((h) => (
                <div key={`print-rank-${h.rank}`} style={{ display: 'flex', justifyContent: 'space-between', gap: 6, borderBottom: '1px dotted #CBD5E1', paddingBottom: 2 }}>
                  <strong>#{h.rank} {h.name}</strong>
                  <span style={{ fontVariantNumeric: 'tabular-nums' }}>{h.example}</span>
                </div>
              ))}
            </div>
          </div>

          <div style={{ display: 'grid', gap: 10, alignContent: 'start' }}>
            <div>
              <h4 style={{ margin: '0 0 6px', fontSize: 12, fontWeight: 900, textTransform: 'uppercase', borderBottom: '1px solid #94A3B8', paddingBottom: 3 }}>
                Rule Of 2 &amp; 4 (Flop X4 / Turn X2)
              </h4>
              <div style={{ display: 'grid', gap: 2, fontSize: 12 }}>
                {OUTS_ROWS.map((r) => (
                  <div key={`print-outs-${r.draw}`} style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                    <span>{r.draw} ({r.outs} Outs)</span>
                    <strong>Flop About {r.outs * 4}% · Turn About {r.outs * 2}%</strong>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h4 style={{ margin: '0 0 6px', fontSize: 12, fontWeight: 900, textTransform: 'uppercase', borderBottom: '1px solid #94A3B8', paddingBottom: 3 }}>
                Key Pot Odds (Break-Even Equity)
              </h4>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, fontSize: 12 }}>
                {POT_ODDS_ROWS.map((r) => (
                  <div key={`print-pot-${r.label}`} style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px dotted #CBD5E1', paddingBottom: 2 }}>
                    <span>{r.label}</span>
                    <strong>{pct(requiredEquity(r.bet, r.pot), 1)}</strong>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h4 style={{ margin: '0 0 6px', fontSize: 12, fontWeight: 900, textTransform: 'uppercase', borderBottom: '1px solid #94A3B8', paddingBottom: 3 }}>
                Starting Hand Tiers
              </h4>
              <div style={{ display: 'grid', gap: 3, fontSize: 12 }}>
                {STARTING_HAND_TIERS.map((t) => (
                  <div key={t.tier}>
                    <strong>{t.tier}:</strong> {t.hands} ({t.play})
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div style={{ marginTop: 12, paddingTop: 6, borderTop: '1px solid #94A3B8', fontSize: 12, color: '#334155', display: 'flex', justifyContent: 'space-between' }}>
          <span>Suits Never Break Ties · Best 5-Card Hand Always Wins</span>
          <span>Smarter.Poker Zero-To-Hero Poker Academy · Free Play-Credit Education</span>
        </div>
      </div>

      {/* Printable 1-Page Home-Game Table Card (display: none on screen) */}
      <div className="sp-home-game-card-print-only" aria-hidden="true">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', borderBottom: '2px solid #0F172A', paddingBottom: 8, marginBottom: 12 }}>
          <div>
            <div style={{ fontSize: 16, fontWeight: 900, letterSpacing: '0.02em' }}>
              Smarter.Poker Home-Game Table Card
            </div>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#334155' }}>
              {homeGamePrintConfig.stackLabel} · {countLabel(homeGamePrintConfig.players, 'Player')}
            </div>
          </div>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#334155' }}>
            Smarter.Poker/Hub/Training/Academy
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          <div style={{ display: 'grid', gap: 10, alignContent: 'start' }}>
            <div>
              <h4 style={{ margin: '0 0 6px', fontSize: 12, fontWeight: 900, textTransform: 'uppercase', borderBottom: '1px solid #94A3B8', paddingBottom: 3 }}>
                Hand Rankings (10 To 1 Ladder)
              </h4>
              <div style={{ display: 'grid', gap: 3, fontSize: 12 }}>
                {[...HAND_LADDER].reverse().map((h) => (
                  <div key={`hg-print-rank-${h.rank}`} style={{ display: 'flex', justifyContent: 'space-between', gap: 6, borderBottom: '1px dotted #CBD5E1', paddingBottom: 2 }}>
                    <strong>#{h.rank} {h.name}</strong>
                    <span style={{ fontVariantNumeric: 'tabular-nums' }}>{h.example}</span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h4 style={{ margin: '0 0 6px', fontSize: 12, fontWeight: 900, textTransform: 'uppercase', borderBottom: '1px solid #94A3B8', paddingBottom: 3 }}>
                Default Chip Values &amp; Per-Seat Stack
              </h4>
              <div style={{ display: 'grid', gap: 3, fontSize: 12 }}>
                {(homeGamePrintConfig.perPlayerChips || []).map((chip) => (
                  <div key={`hg-chip-${chip.color}`} style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px dotted #CBD5E1', paddingBottom: 2 }}>
                    <strong>{chip.color} ({chip.value.toLocaleString()})</strong>
                    <span>{chip.count}x / Seat ({chip.count * (homeGamePrintConfig.players || 6)} Total)</span>
                  </div>
                ))}
              </div>
              {homeGamePrintConfig.colorUpNote && (
                <div style={{ fontSize: 12, color: '#334155', marginTop: 4 }}>
                  {homeGamePrintConfig.colorUpNote}
                </div>
              )}
            </div>
          </div>

          <div style={{ display: 'grid', gap: 10, alignContent: 'start' }}>
            <div>
              <h4 style={{ margin: '0 0 6px', fontSize: 12, fontWeight: 900, textTransform: 'uppercase', borderBottom: '1px solid #94A3B8', paddingBottom: 3 }}>
                Blind Schedule
              </h4>
              <div style={{ display: 'grid', gap: 3, fontSize: 12 }}>
                {(homeGamePrintConfig.blinds || []).map((row) => (
                  <div key={`hg-blind-${row.level}`} style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px dotted #CBD5E1', paddingBottom: 2 }}>
                    <strong>{row.level}: {row.blinds}</strong>
                    <span>{row.duration}</span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h4 style={{ margin: '0 0 6px', fontSize: 12, fontWeight: 900, textTransform: 'uppercase', borderBottom: '1px solid #94A3B8', paddingBottom: 3 }}>
                Top 5 Home-Game &amp; Floor Rules
              </h4>
              <div style={{ display: 'grid', gap: 4, fontSize: 12 }}>
                {TOP_FIVE_TDA.map((rule) => (
                  <div key={`hg-rule-${rule.title}`}>
                    <strong>{rule.title}:</strong> {rule.detail}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div style={{ marginTop: 12, paddingTop: 6, borderTop: '1px solid #94A3B8', fontSize: 12, color: '#334155', display: 'flex', justifyContent: 'space-between' }}>
          <span>Learn Free At Smarter.Poker/Hub/Training/Academy</span>
          <span>Host Rosters At Smarter.Poker/Hub/Home-Games</span>
        </div>
      </div>

      {/* Printable 1-Page Personal Study Packet (display: none on screen) */}
      <div className="sp-personal-study-print-only" aria-hidden="true">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', borderBottom: '2px solid #0F172A', paddingBottom: 8, marginBottom: 12 }}>
          <div>
            <div style={{ fontSize: 16, fontWeight: 900, letterSpacing: '0.02em' }}>
              Smarter.Poker Zero-To-Hero Poker Academy - Personal Study Packet
            </div>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#334155' }}>
              {countLabel(bookmarks.length, 'Bookmarked Card')} · {countLabel(lessonNotes.length, 'Personal Note')} · {countLabel(diagnosedLeaks.length, 'Diagnosed Leak')}
            </div>
          </div>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#334155' }}>
            Smarter.Poker/Hub/Training/Academy
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          <div style={{ display: 'grid', gap: 10, alignContent: 'start' }}>
            <div>
              <h4 style={{ margin: '0 0 6px', fontSize: 12, fontWeight: 900, textTransform: 'uppercase', borderBottom: '1px solid #94A3B8', paddingBottom: 3 }}>
                Bookmarked Study Cards ({countLabel(bookmarks.length, 'Card')})
              </h4>
              {bookmarks.length === 0 ? (
                <div style={{ fontSize: 12, color: '#475569' }}>
                  No Bookmarked Cards Yet - Save Key Rules Or Beginner Traps From Any Lesson.
                </div>
              ) : (
                <div style={{ display: 'grid', gap: 5, fontSize: 12 }}>
                  {bookmarks.slice(0, 8).map((item) => (
                    <div key={`ps-bm-${item.id}`} style={{ borderBottom: '1px dotted #CBD5E1', paddingBottom: 4 }}>
                      <strong>[{BOOKMARK_TYPE_LABELS[item.type] || 'Study Note'}] {item.headline || 'Academy Lesson'}</strong>
                      <div>{item.text}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h4 style={{ margin: '0 0 6px', fontSize: 12, fontWeight: 900, textTransform: 'uppercase', borderBottom: '1px solid #94A3B8', paddingBottom: 3 }}>
                Personal Lesson Notes ({countLabel(lessonNotes.length, 'Note')})
              </h4>
              {lessonNotes.length === 0 ? (
                <div style={{ fontSize: 12, color: '#475569' }}>
                  No Personal Lesson Notes Saved Yet.
                </div>
              ) : (
                <div style={{ display: 'grid', gap: 5, fontSize: 12 }}>
                  {lessonNotes.slice(0, 8).map((note) => (
                    <div key={`ps-note-${note.id}`} style={{ borderBottom: '1px dotted #CBD5E1', paddingBottom: 4 }}>
                      <strong>{note.headline || 'Academy Lesson'}</strong>
                      <div data-user-content="true">{note.text}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div style={{ display: 'grid', gap: 10, alignContent: 'start' }}>
            <div>
              <h4 style={{ margin: '0 0 6px', fontSize: 12, fontWeight: 900, textTransform: 'uppercase', borderBottom: '1px solid #94A3B8', paddingBottom: 3 }}>
                Top Diagnosed Leaks To Fix Next
              </h4>
              {diagnosedLeaks.length === 0 ? (
                <div style={{ fontSize: 12, color: '#475569' }}>
                  No Active Behavioral Leaks Flagged - Keep Drilling Your Weakest Pillars Below.
                </div>
              ) : (
                <div style={{ display: 'grid', gap: 6, fontSize: 12 }}>
                  {diagnosedLeaks.map((leak) => (
                    <div key={`ps-leak-${leak.id}`} style={{ borderBottom: '1px dotted #CBD5E1', paddingBottom: 4 }}>
                      <strong>{leak.title} ({String(leak.severity || 'watch').toUpperCase()})</strong>
                      <div>{leak.habitDescription}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h4 style={{ margin: '0 0 6px', fontSize: 12, fontWeight: 900, textTransform: 'uppercase', borderBottom: '1px solid #94A3B8', paddingBottom: 3 }}>
                Weakest Academy Pillars Focus Plan
              </h4>
              <div style={{ display: 'grid', gap: 4, fontSize: 12 }}>
                {weakestPillars.map((pillar) => (
                  <div key={`ps-pillar-${pillar.pillarId}`} style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px dotted #CBD5E1', paddingBottom: 3 }}>
                    <strong>{pillar.name}</strong>
                    <span>Mastery {pillar.scorePct}% · Freshness {pillar.freshnessPct}%</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div style={{ marginTop: 12, paddingTop: 6, borderTop: '1px solid #94A3B8', fontSize: 12, color: '#334155', display: 'flex', justifyContent: 'space-between' }}>
          <span>Personal 1-Page Study Packet · Zero-To-Hero Poker Academy</span>
          <span>Play-Credit Only Free Poker Education</span>
        </div>
      </div>

      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cheat-sheet-drawer-title"
        tabIndex={-1}
        className={`sp-cheat-sheet-panel smarterdesign sd-panel ${styles.dialog} ${styles.referencePanel}`}
        style={{
          width: 'min(720px, 100%)',
          height: 'min(88dvh, 760px)',
          background: '#0B1220',
          borderLeft: '1px solid rgba(0, 212, 255, 0.25)',
          display: 'flex',
          flexDirection: 'column',
          color: '#F1F5F9',
          outline: 'none',
        }}
      >
        <div
          style={{
            padding: '14px 18px',
            borderBottom: '1px solid rgba(148, 163, 184, 0.16)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <BookMarked size={18} color="#00D4FF" aria-hidden="true" />
            <h2 id="cheat-sheet-drawer-title" style={{ margin: 0, fontSize: 16, fontWeight: 800, lineHeight: 1.3 }}>
              Pocket Cheat Sheet
            </h2>
          </div>
          <div className="sp-no-print" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }} data-deck-style={resolveAcademyDeckStyle(prefs)}>
            <button
              type="button"
              aria-pressed={Boolean(prefs.fourColorDeck && !prefs.colorBlindDeck)}
              onClick={() => updatePrefs({ fourColorDeck: !prefs.fourColorDeck, colorBlindDeck: false })}
              title="Toggle 4-Color Suit Deck (Blue Diamonds, Green Clubs)"
              style={{
                minHeight: 44,
                padding: '0 10px',
                borderRadius: 6,
                border: prefs.fourColorDeck && !prefs.colorBlindDeck
                  ? '1px solid #7DD3FC'
                  : '1px solid rgba(148, 163, 184, 0.28)',
                background: prefs.fourColorDeck && !prefs.colorBlindDeck
                  ? 'rgba(125, 211, 252, 0.14)'
                  : 'rgba(255,255,255,0.04)',
                color: prefs.fourColorDeck && !prefs.colorBlindDeck ? '#F4F8FF' : '#CBD5E1',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {prefs.fourColorDeck && !prefs.colorBlindDeck ? '4-Color Deck: On' : '4-Color Deck'}
            </button>
            <button
              type="button"
              aria-pressed={Boolean(prefs.colorBlindDeck)}
              onClick={() => updatePrefs({ colorBlindDeck: !prefs.colorBlindDeck })}
              title="Toggle Color-Blind Safe Suit Badges ([S], [H], [D], [C])"
              style={{
                minHeight: 44,
                padding: '0 10px',
                borderRadius: 6,
                border: prefs.colorBlindDeck
                  ? '1px solid #00D4FF'
                  : '1px solid rgba(148, 163, 184, 0.28)',
                background: prefs.colorBlindDeck
                  ? 'rgba(0, 212, 255, 0.14)'
                  : 'rgba(255,255,255,0.04)',
                color: prefs.colorBlindDeck ? '#00D4FF' : '#CBD5E1',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {prefs.colorBlindDeck ? 'CVD Safe: On' : 'CVD Safe'}
            </button>
            <button
              type="button"
              onClick={handlePrintPocketCard}
              style={{
                minHeight: 44,
                padding: '0 12px',
                borderRadius: 6,
                border: '1px solid rgba(0, 212, 255, 0.35)',
                background: 'rgba(0, 212, 255, 0.12)',
                color: '#BAE6FD',
                fontSize: 12,
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                cursor: 'pointer',
              }}
            >
              <Printer size={14} aria-hidden="true" />
              <span>Print Pocket Cheat Card</span>
            </button>
            <Link
              href="/hub/training/academy/first-session-card"
              style={{
                minHeight: 44,
                padding: '0 12px',
                borderRadius: 6,
                border: '1px solid rgba(0, 212, 255, 0.35)',
                background: 'rgba(0, 212, 255, 0.12)',
                color: '#BAE6FD',
                fontSize: 12,
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                textDecoration: 'none',
              }}
            >
              <Printer size={14} aria-hidden="true" />
              <span>Print Your First Session Card</span>
            </Link>
            <button
              type="button"
              onClick={handlePrintPersonalStudyPacket}
              style={{
                minHeight: 44,
                padding: '0 12px',
                borderRadius: 6,
                border: '1px solid rgba(125, 211, 252, 0.38)',
                background: 'rgba(125, 211, 252, 0.12)',
                color: '#BAE6FD',
                fontSize: 12,
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                cursor: 'pointer',
              }}
            >
              <Printer size={14} aria-hidden="true" />
              <span>Print Personal Study Packet</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className={styles.dialogClose}
              aria-label="Close Pocket Reference"
              style={{
                minWidth: 44,
                minHeight: 44,
                borderRadius: 6,
                border: '1px solid rgba(148, 163, 184, 0.25)',
                background: 'rgba(255,255,255,0.04)',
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
        </div>

        <div
          className="sp-no-print"
          role="tablist"
          aria-label="Cheat Sheet Sections"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 6,
            padding: '10px 14px',
            borderBottom: '1px solid rgba(148, 163, 184, 0.14)',
          }}
        >
          {tabs.map(({ id, label, Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                id={`academy-reference-tab-${id}`}
                aria-controls="academy-reference-content"
                tabIndex={active ? 0 : -1}
                onKeyDown={(event) => {
                  const direction = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
                  if (!direction) return;
                  event.preventDefault();
                  const next = (tabs.findIndex(item => item.id === id) + direction + tabs.length) % tabs.length;
                  setTab(tabs[next].id);
                  event.currentTarget.parentElement.querySelectorAll('[role="tab"]')[next]?.focus();
                }}
                aria-selected={active}
                onClick={() => setTab(id)}
                style={{
                  minHeight: 44,
                  padding: '6px 10px',
                  borderRadius: 6,
                  border: active ? '1px solid #00D4FF' : '1px solid rgba(148,163,184,0.2)',
                  background: active ? 'rgba(0, 212, 255, 0.14)' : 'rgba(255,255,255,0.03)',
                  color: active ? '#00D4FF' : '#CBD5E1',
                  fontSize: 12,
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 5,
                  cursor: 'pointer',
                }}
              >
                <Icon size={14} aria-hidden="true" />
                <span>{label}</span>
                {id === 'saved' && totalSavedCount > 0 && (
                  <span
                    style={{
                      padding: '1px 6px',
                      borderRadius: 4,
                      background: 'rgba(125, 211, 252, 0.2)',
                      color: '#BAE6FD',
                      fontSize: 12,
                      fontWeight: 800,
                    }}
                  >
                    {totalSavedCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div role="tabpanel" id="academy-reference-content" aria-labelledby={`academy-reference-tab-${tab}`} style={{ flex: 1, overflowY: 'auto', padding: '16px 18px' }}>
          {tab === 'rankings' && (
            <div style={{ display: 'grid', gap: 8 }}>
              {/* Bilingual Quick-Reference Switcher (EN / ES / PT) */}
              <div
                className="sp-no-print"
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: '#06101F',
                  border: '1px solid rgba(56, 189, 248, 0.25)',
                }}
              >
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 800, color: '#BAE6FD' }}>
                  <Globe size={14} color="#00D4FF" aria-hidden="true" />
                  <span>{langHeaders.handRankings}</span>
                </div>
                <div
                  role="group"
                  aria-label="Hand Rankings Language"
                  style={{ display: 'inline-flex', gap: 4 }}
                >
                  {SUPPORTED_ACADEMY_LANGS.map((code) => {
                    const meta = ACADEMY_LANG_META[code];
                    const active = activeLang === code;
                    return (
                      <button
                        key={`cs-lang-${code}`}
                        type="button"
                        aria-pressed={active}
                        title={meta?.label || code.toUpperCase()}
                        onClick={() => handleSelectLingoLang(code)}
                        style={{
                          minWidth: 44,
                          minHeight: 44,
                          padding: '0 9px',
                          borderRadius: 5,
                          border: active
                            ? '1px solid #7DD3FC'
                            : '1px solid rgba(148, 163, 184, 0.28)',
                          background: active
                            ? 'rgba(125, 211, 252, 0.16)'
                            : 'rgba(255, 255, 255, 0.04)',
                          color: active ? '#F4F8FF' : '#CBD5E1',
                          fontSize: 12,
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        {meta?.shortLabel || code.toUpperCase()}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                  marginBottom: 4,
                }}
              >
                <p style={{ margin: 0, fontSize: 13, color: '#94A3B8', flex: '1 1 240px' }}>
                  In Hold’em, Make Your Best Five-Card Hand Using Zero, One Or Both Hole Cards And The Board. Suits Never Break Ties.
                </p>
                <button
                  type="button"
                  className="sp-no-print"
                  aria-pressed={quizMode}
                  onClick={handleToggleQuizMode}
                  style={{
                    minHeight: 44,
                    padding: '0 12px',
                    borderRadius: 6,
                    border: quizMode
                      ? '1px solid #F4F8FF'
                      : '1px solid rgba(0, 212, 255, 0.38)',
                    background: quizMode
                      ? 'rgba(125, 211, 252, 0.14)'
                      : '#06101F',
                    color: quizMode ? '#F4F8FF' : '#BAE6FD',
                    fontSize: 12,
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    cursor: 'pointer',
                  }}
                >
                  {quizMode ? (
                    <Eye size={14} aria-hidden="true" />
                  ) : (
                    <EyeOff size={14} aria-hidden="true" />
                  )}
                  <span>{quizMode ? 'Show All Answers' : 'Quiz Yourself (Hide Answers)'}</span>
                </button>
              </div>
              {HAND_LADDER.map((h) => {
                const revealKey = `rank-${h.rank}`;
                const isHidden = quizMode && !revealedKeys.has(revealKey);
                const bilingualEntry = bilingualRankByNum.get(h.rank);
                const localized = bilingualEntry?.[activeLang] || null;
                const displayName =
                  activeLang !== 'en' && localized?.name ? localized.name : h.name;
                const displayNote =
                  activeLang !== 'en' && localized?.summary ? localized.summary : h.note;
                return (
                  <div
                    key={h.rank}
                    style={{
                      padding: '10px 12px',
                      borderRadius: 8,
                      background: 'rgba(255,255,255,0.03)',
                      border: '1px solid rgba(148,163,184,0.14)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <div style={{ display: 'grid', gap: 2 }}>
                        <strong style={{ fontSize: 14, color: '#F8FAFC' }}>
                          #{h.rank} {displayName}
                        </strong>
                        {activeLang !== 'en' && displayName !== h.name && (
                          <span style={{ fontSize: 12, color: '#38BDF8', fontWeight: 700 }}>
                            EN: {h.name}
                          </span>
                        )}
                      </div>
                      <SuitAwareHand text={h.example} fourColor={prefs.fourColorDeck} colorBlind={Boolean(prefs.colorBlindDeck)} />
                    </div>
                    {isHidden ? (
                      <div style={{ marginTop: 6 }}>
                        <button
                          type="button"
                          onClick={() => handleRevealAnswer(revealKey)}
                          aria-label={`Reveal explanation for ${displayName}`}
                          style={{
                            minHeight: 44,
                            padding: '4px 10px',
                            borderRadius: 6,
                            border: '1px solid rgba(0, 212, 255, 0.35)',
                            background: '#06101F',
                            color: '#BAE6FD',
                            fontSize: 12,
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                          }}
                        >
                          <Eye size={13} aria-hidden="true" />
                          <span>Tap To Reveal</span>
                        </button>
                      </div>
                    ) : (
                      <div style={{ fontSize: 12, color: '#94A3B8', marginTop: 3 }}>{displayNote}</div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'tools' && (
            <CheatSheetPreflopAndTools onPrintHomeGameCard={handlePrintHomeGameCard} />
          )}

          {tab === 'showdown' && (
            <CheatSheetEquityTab
              mode="showdown"
              fourColorDeck={prefs.fourColorDeck}
              colorBlindDeck={Boolean(prefs.colorBlindDeck)}
            />
          )}

          {tab === 'equity' && (
            <CheatSheetEquityTab
              mode="equity"
              fourColorDeck={prefs.fourColorDeck}
              colorBlindDeck={Boolean(prefs.colorBlindDeck)}
            />
          )}

          {tab === 'positions' && (
            <div style={{ display: 'grid', gap: 12 }}>
              <div style={{ padding: 12, borderRadius: 8, background: 'rgba(0,212,255,0.08)', border: '1px solid rgba(0,212,255,0.25)' }}>
                <strong style={{ fontSize: 13, color: '#00D4FF' }}>Action Order Shift (Crucial!)</strong>
                <p style={{ margin: '6px 0 0', fontSize: 13, color: '#CBD5E1', lineHeight: 1.5 }}>
                  <strong>Preflop:</strong> Without A Straddle, Start Left Of The Big Blind (<strong>UTG</strong>). The Big Blind Can Check If Nobody Raises. A Raise Can Bring Action Back Around.<br />
                  <strong>Postflop (Flop/Turn/River):</strong> Start With The First Player Who Can Act Left Of The <strong>Button (BTN)</strong>. Heads-Up, The Button Posts The Small Blind And Acts First Preflop, Last Postflop.
                </p>
              </div>
              {POSITION_CHEAT_ROWS.map((row) => (
                <div
                  key={row.seat}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 8,
                    background: 'rgba(255,255,255,0.03)',
                    border: '1px solid rgba(148,163,184,0.14)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                    <strong style={{ color: '#F8FAFC' }}>{row.seat}</strong>
                    <span style={{ color: '#7DD3FC', fontWeight: 700 }}>{row.open}</span>
                  </div>
                  <div style={{ fontSize: 12, color: '#94A3B8', marginTop: 3 }}>{row.note}</div>
                </div>
              ))}
            </div>
          )}

          {tab === 'math' && (
            <div style={{ display: 'grid', gap: 14 }}>
              <div
                className="sp-no-print"
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                  padding: '10px 12px',
                  borderRadius: 8,
                  background: '#06101F',
                  border: '1px solid rgba(0, 212, 255, 0.24)',
                }}
              >
                <span style={{ fontSize: 12, color: '#CBD5E1', fontWeight: 700 }}>
                  {quizMode
                    ? 'Active Recall On - Tap Any Hidden Percentage To Verify'
                    : 'Memorize The 4 Magic Numbers (20/25/29/33%) & Rule Of 4 And 2'}
                </span>
                <button
                  type="button"
                  aria-pressed={quizMode}
                  onClick={handleToggleQuizMode}
                  style={{
                    minHeight: 44,
                    padding: '0 12px',
                    borderRadius: 6,
                    border: quizMode
                      ? '1px solid #F4F8FF'
                      : '1px solid rgba(0, 212, 255, 0.38)',
                    background: quizMode
                      ? 'rgba(125, 211, 252, 0.14)'
                      : '#0B1220',
                    color: quizMode ? '#F4F8FF' : '#BAE6FD',
                    fontSize: 12,
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    cursor: 'pointer',
                  }}
                >
                  {quizMode ? (
                    <Eye size={14} aria-hidden="true" />
                  ) : (
                    <EyeOff size={14} aria-hidden="true" />
                  )}
                  <span>{quizMode ? 'Show All Answers' : 'Quiz Yourself (Hide Answers)'}</span>
                </button>
              </div>

              <div>
                <h3 style={{ margin: '0 0 8px', fontSize: 14, color: '#00D4FF' }}>
                  Pot Odds Break-Even Equity (Live Computed)
                </h3>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid rgba(148,163,184,0.2)', textAlign: 'left', color: '#94A3B8' }}>
                      <th style={{ padding: '6px 4px' }}>Villain Bet Size</th>
                      <th style={{ padding: '6px 4px', textAlign: 'right' }}>Equity Needed To Call</th>
                    </tr>
                  </thead>
                  <tbody>
                    {POT_ODDS_ROWS.map((r) => {
                      const potKey = `pot-${r.label}`;
                      const isHidden = quizMode && !revealedKeys.has(potKey);
                      return (
                        <tr key={r.label} style={{ borderBottom: '1px solid rgba(148,163,184,0.1)' }}>
                          <td style={{ padding: '7px 4px' }}>{r.label}</td>
                          <td style={{ padding: '7px 4px', textAlign: 'right', fontWeight: 700, color: '#7DD3FC' }}>
                            {isHidden ? (
                              <button
                                type="button"
                                onClick={() => handleRevealAnswer(potKey)}
                                aria-label={`Reveal required equity for ${r.label}`}
                                style={{
                                  minHeight: 44,
                                  padding: '3px 10px',
                                  borderRadius: 6,
                                  border: '1px solid rgba(0, 212, 255, 0.35)',
                                  background: '#06101F',
                                  color: '#BAE6FD',
                                  fontSize: 12,
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                }}
                              >
                                Tap To Reveal
                              </button>
                            ) : (
                              pct(requiredEquity(r.bet, r.pot), 1)
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div>
                <h3 style={{ margin: '0 0 8px', fontSize: 14, color: '#38BDF8' }}>
                  Outs &amp; Rule Of 4 And 2 Vs. Exact Odds
                </h3>
                <div style={{ width: '100%', overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
                  <table style={{ width: '100%', minWidth: 340, borderCollapse: 'collapse', fontSize: 12 }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid rgba(148,163,184,0.2)', textAlign: 'left', color: '#94A3B8' }}>
                        <th style={{ padding: '6px 4px' }}>Draw</th>
                        <th style={{ padding: '6px 4px', textAlign: 'right' }}>Outs</th>
                        <th style={{ padding: '6px 4px', textAlign: 'right' }}>Flop (X4 / Exact)</th>
                        <th style={{ padding: '6px 4px', textAlign: 'right' }}>Turn (X2 / Exact)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {OUTS_ROWS.map((r) => {
                        const flopKey = `outs-flop-${r.draw}`;
                        const turnKey = `outs-turn-${r.draw}`;
                        const hideFlop = quizMode && !revealedKeys.has(flopKey);
                        const hideTurn = quizMode && !revealedKeys.has(turnKey);
                        return (
                          <tr key={r.draw} style={{ borderBottom: '1px solid rgba(148,163,184,0.1)' }}>
                            <td style={{ padding: '7px 4px' }}>{r.draw}</td>
                            <td style={{ padding: '7px 4px', textAlign: 'right', fontWeight: 700 }}>{r.outs}</td>
                            <td style={{ padding: '7px 4px', textAlign: 'right', color: '#00D4FF' }}>
                              {hideFlop ? (
                                <button
                                  type="button"
                                  onClick={() => handleRevealAnswer(flopKey)}
                                  aria-label={`Reveal flop hit percentage for ${r.draw}`}
                                  style={{
                                    minHeight: 44,
                                    padding: '3px 8px',
                                    borderRadius: 6,
                                    border: '1px solid rgba(0, 212, 255, 0.35)',
                                    background: '#06101F',
                                    color: '#BAE6FD',
                                    fontSize: 12,
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                  }}
                                >
                                  Tap To Reveal
                                </button>
                              ) : (
                                `${r.outs * 4}% / ${pct(hitByRiver(r.outs), 1)}`
                              )}
                            </td>
                            <td style={{ padding: '7px 4px', textAlign: 'right', color: '#CBD5E1' }}>
                              {hideTurn ? (
                                <button
                                  type="button"
                                  onClick={() => handleRevealAnswer(turnKey)}
                                  aria-label={`Reveal turn hit percentage for ${r.draw}`}
                                  style={{
                                    minHeight: 44,
                                    padding: '3px 8px',
                                    borderRadius: 6,
                                    border: '1px solid rgba(0, 212, 255, 0.35)',
                                    background: '#06101F',
                                    color: '#BAE6FD',
                                    fontSize: 12,
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                  }}
                                >
                                  Tap To Reveal
                                </button>
                              ) : (
                                `${r.outs * 2}% / ${pct(hitOnRiver(r.outs), 1)}`
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {tab === 'etiquette' && (
            <ol style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 10, fontSize: 13, lineHeight: 1.5 }}>
              {ETIQUETTE_LAWS.map((rule, idx) => (
                <li key={idx} style={{ color: '#E2E8F0' }}>
                  {rule}
                </li>
              ))}
            </ol>
          )}

          {tab === 'saved' && (
            <div style={{ display: 'grid', gap: 12 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <strong style={{ fontSize: 14, color: '#00D4FF' }}>My Saved Study Sheet</strong>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  {cloudSynced && (
                    <span
                      style={{
                        padding: '2px 8px',
                        borderRadius: 4,
                        background: 'rgba(125, 211, 252, 0.14)',
                        border: '1px solid rgba(125, 211, 252, 0.35)',
                        color: '#BAE6FD',
                        fontSize: 12,
                        fontWeight: 700,
                      }}
                    >
                      Cloud Synced
                    </span>
                  )}
                  <span style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>
                    {countLabel(totalSavedCount, 'Saved Note')}
                  </span>
                </div>
              </div>

              <div className="sp-no-print" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <button
                  type="button"
                  onClick={handlePrintPersonalStudyPacket}
                  style={{
                    minHeight: 44,
                    padding: '0 12px',
                    borderRadius: 6,
                    border: '1px solid rgba(125, 211, 252, 0.4)',
                    background: 'rgba(125, 211, 252, 0.14)',
                    color: '#BAE6FD',
                    fontSize: 12.5,
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    cursor: 'pointer',
                  }}
                >
                  <Printer size={14} aria-hidden="true" />
                  <span>Print Personal Study Packet</span>
                </button>

                {totalSavedCount > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={handleCopyAllNotes}
                      style={{
                        minHeight: 44,
                        padding: '0 12px',
                        borderRadius: 6,
                        border: copiedNotes
                          ? '1px solid rgba(244, 248, 255, 0.45)'
                          : '1px solid rgba(0, 212, 255, 0.35)',
                        background: copiedNotes
                          ? 'rgba(244, 248, 255, 0.16)'
                          : 'rgba(0, 212, 255, 0.12)',
                        color: copiedNotes ? '#F4F8FF' : '#BAE6FD',
                        fontSize: 12.5,
                        fontWeight: 700,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        cursor: 'pointer',
                      }}
                    >
                      {copiedNotes ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                      <span>{copiedNotes ? 'Copied!' : 'Copy All Notes'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleExportNotesTxt}
                      style={{
                        minHeight: 44,
                        padding: '0 12px',
                        borderRadius: 6,
                        border: '1px solid rgba(56, 189, 248, 0.35)',
                        background: 'rgba(56, 189, 248, 0.12)',
                        color: '#E2E8F0',
                        fontSize: 12.5,
                        fontWeight: 700,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        cursor: 'pointer',
                      }}
                    >
                      <Download size={14} color="#38BDF8" aria-hidden="true" />
                      <span>Export .TXT</span>
                    </button>
                  </>
                )}
              </div>

              {totalSavedCount === 0 ? (
                <div
                  style={{
                    padding: 18,
                    borderRadius: 8,
                    background: '#06101F',
                    border: '1px solid rgba(56, 189, 248, 0.25)',
                    display: 'grid',
                    gap: 8,
                    fontSize: 13,
                    color: '#CBD5E1',
                    lineHeight: 1.55,
                  }}
                >
                  <strong style={{ color: '#F8FAFC' }}>No Saved Notes Yet</strong>
                  <span>
                    Open Any Academy Lesson And Tap <strong>Save To My Study Sheet</strong> On A Key Takeaways, Beginner Trap, Or Winning Habit Card - Or Write A Personal Takeaway In <strong>My 1-Sentence Lesson Takeaway</strong> - To Pin It Right Here For Fast Pre-Session Review.
                  </span>
                </div>
              ) : (
                <>
                  {bookmarks.length > 0 && (
                    <div style={{ display: 'grid', gap: 10 }}>
                      {bookmarks.map((item) => (
                        <div
                          key={item.id}
                          style={{
                            padding: 12,
                            borderRadius: 8,
                            background: '#06101F',
                            border: '1px solid rgba(148, 163, 184, 0.2)',
                            display: 'grid',
                            gap: 8,
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                            <div style={{ display: 'grid', gap: 4 }}>
                              <span
                                style={{
                                  width: 'fit-content',
                                  padding: '2px 8px',
                                  borderRadius: 4,
                                  background:
                                    item.type === 'trap'
                                      ? 'rgba(96, 165, 250, 0.16)'
                                      : item.type === 'proTip'
                                        ? 'rgba(244, 248, 255, 0.16)'
                                        : 'rgba(0, 212, 255, 0.16)',
                                  color:
                                    item.type === 'trap'
                                      ? '#BAE6FD'
                                      : item.type === 'proTip'
                                        ? '#F4F8FF'
                                        : '#00D4FF',
                                  fontSize: 12,
                                  fontWeight: 800,
                                }}
                              >
                                {BOOKMARK_TYPE_LABELS[item.type] || 'Study Note'}
                              </span>
                              <strong style={{ fontSize: 13.5, color: '#F8FAFC' }}>{item.headline}</strong>
                            </div>

                            <button
                              type="button"
                              className="sp-no-print"
                              onClick={() => handleDeleteBookmark(item.id)}
                              aria-label={`Delete saved note from ${item.headline}`}
                              style={{
                                minHeight: 44,
                                padding: '0 10px',
                                borderRadius: 6,
                                border: '1px solid rgba(248, 113, 113, 0.35)',
                                background: 'rgba(248, 113, 113, 0.12)',
                                color: '#FCA5A5',
                                fontSize: 12,
                                fontWeight: 700,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                              }}
                            >
                              <Trash2 size={13} aria-hidden="true" />
                              <span>Delete</span>
                            </button>
                          </div>
                          <div style={{ fontSize: 13, color: '#E2E8F0', lineHeight: 1.55 }}>{item.text}</div>
                        </div>
                      ))}
                    </div>
                  )}

                  {lessonNotes.length > 0 && (
                    <div style={{ display: 'grid', gap: 10, marginTop: bookmarks.length > 0 ? 6 : 0 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 800, color: '#38BDF8', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                          <PenLine size={14} aria-hidden="true" />
                          <span>My Personal Lesson Notes</span>
                        </div>
                        <span style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>
                          {countLabel(lessonNotes.length, 'Personal Note')}
                        </span>
                      </div>

                      {lessonNotes.map((note) => (
                        <div
                          key={note.id}
                          style={{
                            padding: 12,
                            borderRadius: 8,
                            background: '#06101F',
                            border: '1px solid rgba(56, 189, 248, 0.3)',
                            display: 'grid',
                            gap: 8,
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                            <div style={{ display: 'grid', gap: 4 }}>
                              <span
                                style={{
                                  width: 'fit-content',
                                  padding: '2px 8px',
                                  borderRadius: 4,
                                  background: 'rgba(56, 189, 248, 0.16)',
                                  color: '#BAE6FD',
                                  fontSize: 12,
                                  fontWeight: 800,
                                }}
                              >
                                Personal Takeaway
                              </span>
                              <strong style={{ fontSize: 13.5, color: '#F8FAFC' }}>{note.headline || 'Academy Lesson'}</strong>
                            </div>

                            <button
                              type="button"
                              className="sp-no-print"
                              onClick={() => handleDeleteLessonNote(note.id)}
                              aria-label={`Delete personal lesson note from ${note.headline || 'Academy Lesson'}`}
                              style={{
                                minHeight: 44,
                                padding: '0 10px',
                                borderRadius: 6,
                                border: '1px solid rgba(248, 113, 113, 0.35)',
                                background: 'rgba(248, 113, 113, 0.12)',
                                color: '#FCA5A5',
                                fontSize: 12,
                                fontWeight: 700,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                              }}
                            >
                              <Trash2 size={13} aria-hidden="true" />
                              <span>Delete</span>
                            </button>
                          </div>
                          <div data-user-content="true" style={{ fontSize: 13, color: '#E2E8F0', lineHeight: 1.55 }}>{note.text}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {tab === 'liveBreak' && (
            <div style={{ display: 'grid', gap: 16 }}>
              <div
                style={{
                  padding: 14,
                  borderRadius: 8,
                  background: '#06101F',
                  border: '1px solid rgba(0, 212, 255, 0.34)',
                  display: 'grid',
                  gap: 10,
                }}
              >
                <div style={{ fontSize: 13, fontWeight: 800, color: '#00D4FF', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  3-Second Who Wins? Quick Checker
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <label style={{ display: 'grid', gap: 4, fontSize: 12, color: '#CBD5E1', fontWeight: 700 }}>
                    <span>Hand A</span>
                    <select
                      value={handARank}
                      onChange={(e) => {
                        setHandARank(Number(e.target.value));
                        setActiveTrickyId(null);
                      }}
                      style={{
                        minHeight: 44,
                        padding: '0 8px',
                        borderRadius: 6,
                        background: '#040D18',
                        border: '1px solid rgba(0, 212, 255, 0.35)',
                        color: '#F8FAFC',
                        fontSize: 16,
                        fontWeight: 700,
                      }}
                    >
                      {HAND_LADDER.map((h) => (
                        <option key={`a-${h.rank}`} value={h.rank}>
                          #{h.rank} {h.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label style={{ display: 'grid', gap: 4, fontSize: 12, color: '#CBD5E1', fontWeight: 700 }}>
                    <span>Hand B</span>
                    <select
                      value={handBRank}
                      onChange={(e) => {
                        setHandBRank(Number(e.target.value));
                        setActiveTrickyId(null);
                      }}
                      style={{
                        minHeight: 44,
                        padding: '0 8px',
                        borderRadius: 6,
                        background: '#040D18',
                        border: '1px solid rgba(56, 189, 248, 0.35)',
                        color: '#F8FAFC',
                        fontSize: 16,
                        fontWeight: 700,
                      }}
                    >
                      {HAND_LADDER.map((h) => (
                        <option key={`b-${h.rank}`} value={h.rank}>
                          #{h.rank} {h.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {TRICKY_SHOWDOWNS.map((spot) => {
                    const selected = activeTrickyId === spot.id;
                    return (
                      <button
                        key={spot.id}
                        type="button"
                        onClick={() => setActiveTrickyId(selected ? null : spot.id)}
                        style={{
                          minHeight: 44,
                          padding: '4px 10px',
                          borderRadius: 6,
                          border: selected ? '1px solid #7DD3FC' : '1px solid rgba(148, 163, 184, 0.25)',
                          background: selected ? 'rgba(125, 211, 252, 0.16)' : '#0B1220',
                          color: selected ? '#F4F8FF' : '#BAE6FD',
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {spot.label}
                      </button>
                    );
                  })}
                </div>

                <div
                  role="status"
                  aria-live="polite"
                  style={{
                    padding: 10,
                    borderRadius: 6,
                    background: 'rgba(125, 211, 252, 0.12)',
                    border: '1px solid rgba(125, 211, 252, 0.35)',
                    fontSize: 13,
                    color: '#E2E8F0',
                    lineHeight: 1.5,
                  }}
                >
                  {trickySpot ? (
                    <>
                      <strong style={{ color: '#BAE6FD', display: 'block' }}>{trickySpot.verdict}</strong>
                      <span>{trickySpot.explanation}</span>
                    </>
                  ) : (
                    <strong style={{ color: '#BAE6FD' }}>{whoWinsVerdict}</strong>
                  )}
                </div>
              </div>

              <div style={{ display: 'grid', gap: 8 }}>
                <h3 style={{ margin: 0, fontSize: 14, color: '#00D4FF' }}>The 4 Magic Pot-Odds Numbers</h3>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
                  {MAGIC_FOUR_NUMBERS.map((item) => (
                    <div
                      key={item.label}
                      style={{
                        padding: 10,
                        borderRadius: 6,
                        background: '#06101F',
                        border: '1px solid rgba(0, 212, 255, 0.25)',
                      }}
                    >
                      <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>{item.label}</div>
                      <strong style={{ fontSize: 20, color: '#7DD3FC' }}>{item.pctText}</strong>
                      <div style={{ fontSize: 12, color: '#CBD5E1' }}>{item.note}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ display: 'grid', gap: 8 }}>
                <h3 style={{ margin: 0, fontSize: 14, color: '#38BDF8' }}>Top 5 Live TDA Rules</h3>
                {TOP_FIVE_TDA.map((rule) => (
                  <div
                    key={rule.title}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 6,
                      background: '#06101F',
                      border: '1px solid rgba(148, 163, 184, 0.16)',
                      fontSize: 12.5,
                      lineHeight: 1.45,
                    }}
                  >
                    <strong style={{ color: '#F8FAFC' }}>{rule.title}:</strong>{' '}
                    <span style={{ color: '#CBD5E1' }}>{rule.detail}</span>
                  </div>
                ))}
              </div>

              <div style={{ display: 'grid', gap: 6 }}>
                <h3 style={{ margin: 0, fontSize: 14, color: '#00D4FF' }}>Compact 10-Hand Rankings Ladder</h3>
                <div style={{ display: 'grid', gap: 4 }}>
                  {HAND_LADDER.map((h) => (
                    <div
                      key={`compact-${h.rank}`}
                      style={{
                        padding: '6px 10px',
                        borderRadius: 6,
                        background: 'rgba(255,255,255,0.03)',
                        border: '1px solid rgba(148,163,184,0.14)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        fontSize: 12.5,
                      }}
                    >
                      <strong style={{ color: '#F8FAFC' }}>
                        #{h.rank} {h.name}
                      </strong>
                      <SuitAwareHand text={h.example} fourColor={prefs.fourColorDeck} colorBlind={Boolean(prefs.colorBlindDeck)} />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'homeGame' && (
            <div style={{ display: 'grid', gap: 14 }}>
              <div
                style={{
                  padding: 14,
                  borderRadius: 8,
                  background: '#06101F',
                  border: '1px solid rgba(0, 212, 255, 0.28)',
                  display: 'grid',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <h3 style={{ margin: 0, fontSize: 15, color: '#00D4FF' }}>Step-By-Step Dealing Mechanics</h3>
                  <button
                    type="button"
                    className="sp-no-print"
                    onClick={() => handlePrintHomeGameCard(homeGamePrintConfig)}
                    style={{
                      minHeight: 44,
                      padding: '0 10px',
                      borderRadius: 6,
                      border: '1px solid rgba(0, 212, 255, 0.38)',
                      background: 'rgba(0, 212, 255, 0.14)',
                      color: '#BAE6FD',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <Printer size={13} aria-hidden="true" />
                    <span>Print 1-Page Home-Game Table Card</span>
                  </button>
                </div>
                <ol style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6, fontSize: 13, color: '#E2E8F0', lineHeight: 1.55 }}>
                  <li><strong>Button &amp; Blinds:</strong> With Three Or More Players And No Seat Changes, Move The Button One Seat Clockwise. The Next Two Seats Post The Small Blind And Big Blind In Order.</li>
                  <li><strong>Deal One Card At A Time:</strong> Start Left Of The Button And Deal Clockwise Until Every Active Player Holds Two Face-Down Hole Cards.</li>
                  <li><strong>Burn And Turn:</strong> Before Dealing The Flop (3 Cards), Turn (1 Card), And River (1 Card), Set Aside One Burn Card Face Down. Keep Burn Cards Separate From Folded Hands.</li>
                  <li><strong>Clean Side Pots (Main Pot, Side Pot 1 &amp; Uncalled Chips Returned):</strong> With Three Players All-In, Each Contributes The Shortest Stack To The Main Pot. Any Additional Chips Matched By Two Players Form A Side Pot. Return Unmatched Chips.</li>
                </ol>
              </div>

              {/* Lazy-Loaded 3-Player Side-Pot Splitter */}
              <CheatSheetEquityTab
                mode="sidepot"
                fourColorDeck={prefs.fourColorDeck}
                colorBlindDeck={Boolean(prefs.colorBlindDeck)}
              />

              {/* Contextual Home Games Ecosystem Bridge */}
              <div
                style={{
                  padding: 14,
                  borderRadius: 8,
                  background: 'rgba(125, 211, 252, 0.08)',
                  border: '1px solid rgba(125, 211, 252, 0.36)',
                  display: 'grid',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Users size={16} color="#7DD3FC" aria-hidden="true" />
                  <strong style={{ fontSize: 14, color: '#BAE6FD' }}>
                    Organize &amp; Invite Friends To Your Home Game On Smarter.Poker
                  </strong>
                </div>
                <p style={{ margin: 0, fontSize: 12.5, color: '#E2E8F0', lineHeight: 1.5 }}>
                  Run Private Play-Credit Home Game Nights With Roster Invites, Seat RSVPs, Blind Structures, And Clean Group Standings Directly Inside The Smarter.Poker Hub.
                </p>
                <Link
                  href="/hub/home-games"
                  style={{
                    minHeight: 44,
                    padding: '0 14px',
                    borderRadius: 6,
                    background: '#7DD3FC',
                    color: '#06101F',
                    fontSize: 13,
                    fontWeight: 800,
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <span>Organize &amp; Invite Friends To Your Home Game On Smarter.Poker</span>
                  <ExternalLink size={15} aria-hidden="true" />
                </Link>
              </div>

              <div
                style={{
                  padding: 14,
                  borderRadius: 8,
                  background: '#06101F',
                  border: '1px solid rgba(148, 163, 184, 0.2)',
                  display: 'grid',
                  gap: 10,
                }}
              >
                <h3 style={{ margin: 0, fontSize: 15, color: '#38BDF8' }}>Recommended Play-Credit Chip Distributions</h3>
                <div style={{ display: 'grid', gap: 8, fontSize: 13, color: '#CBD5E1', lineHeight: 1.5 }}>
                  <div style={{ padding: 10, borderRadius: 6, background: '#0B1220', border: '1px solid rgba(148,163,184,0.16)' }}>
                    <strong style={{ color: '#F8FAFC', display: 'block', marginBottom: 4 }}>
                      Cash-Style Home Game (100BB Starting Stack)
                    </strong>
                    <span>
                      Blinds 1 / 2 Play-Credits: Give Each Seat 15x White (1), 12x Red (5), And 5x Green (25) For A Clean 200-Unit (100 BB) Starting Stack With Minimal Change-Making.
                    </span>
                  </div>
                  <div style={{ padding: 10, borderRadius: 6, background: '#0B1220', border: '1px solid rgba(148,163,184,0.16)' }}>
                    <strong style={{ color: '#F8FAFC', display: 'block', marginBottom: 4 }}>
                      Tournament Home Game (10,000 Starting Stack)
                    </strong>
                    <span>
                      Starting Blinds 25 / 50 (15-Min Levels): Give Each Seat 12x Green (25), 12x Black (100), 7x Blue (500), And 5x Slate-Cyan (1,000) For 10,000 Total Starting Chips. Color Up 25s After Level 5 (150 / 300).
                    </span>
                  </div>
                </div>
              </div>

              <div style={{ display: 'grid', gap: 8 }}>
                <Link
                  href="/tools/home-game-director"
                  style={{
                    minHeight: 44,
                    padding: '0 14px',
                    borderRadius: 6,
                    background: '#00D4FF',
                    color: '#06101F',
                    fontSize: 13,
                    fontWeight: 800,
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <span>Open Home Game Director (Blind Clock &amp; Timer)</span>
                  <ExternalLink size={15} aria-hidden="true" />
                </Link>
                <Link
                  href="/tools/home-game-kit"
                  style={{
                    minHeight: 44,
                    padding: '0 14px',
                    borderRadius: 6,
                    border: '1px solid rgba(56, 189, 248, 0.4)',
                    background: 'rgba(56, 189, 248, 0.14)',
                    color: '#BAE6FD',
                    fontSize: 13,
                    fontWeight: 800,
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <span>Open Home Game Kit (Chip Calculator &amp; Rules)</span>
                  <ExternalLink size={15} aria-hidden="true" />
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(drawerNode, document.body);
  }
  return drawerNode;
}
