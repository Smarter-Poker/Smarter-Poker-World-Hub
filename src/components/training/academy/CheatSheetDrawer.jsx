/**
 * CheatSheetDrawer.jsx
 * ===========================================================================
 * Pocket Reference Drawer accessible during Academy lessons & labs (hidden
 * during graded Boss Exams):
 *   1. Hand Rankings Ladder (Royal Flush -> High Card)
 *   2. 6-Max & 9-Max Seat Positions & Preflop/Postflop Order
 *   3. Live Computed Rule-Of-4-And-2 & Pot Odds Cheat Table (pokerMath.js)
 *   4. Top 10 Live Casino & Home-Game Etiquette Laws
 *   5. My Saved Notes (sp_academy_bookmarks_v1 + sp_academy_lesson_notes_v1)
 *   6. Live Break Companion (Compact Ladder, 4 Magic Numbers, Top 5 TDA, Who Wins?)
 *   7. Host A Home Game (Dealing Mechanics, Chip Splits, Home Game Tool Links)
 *   + Print Pocket Reference with clean @media print CSS
 * ===========================================================================
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
  Home,
  Layers,
  PenLine,
  Printer,
  RotateCcw,
  Scale,
  ShieldAlert,
  Swords,
  Trash2,
  Trophy,
  Users,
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
} from '../../../lib/academy/studyNotesSync';
import {
  getSuitPalette,
  useAcademyPrefs,
} from '../../../lib/academy/academyPrefs';
import {
  RANKS,
  SUITS,
  computeExactHoldemEquity,
  resolveShowdown,
} from '../../../lib/academy/showdownEvaluator';
import {
  BOOKMARK_TYPE_LABELS,
  EQUITY_PRESETS,
  ETIQUETTE_LAWS,
  HAND_LADDER,
  MAGIC_FOUR_NUMBERS,
  OUTS_ROWS,
  POSITION_CHEAT_ROWS,
  POT_ODDS_ROWS,
  SHOWDOWN_PRESETS,
  STARTING_HAND_TIERS,
  TOP_FIVE_TDA,
  TRICKY_SHOWDOWNS,
} from './cheatSheetData';

const BOOKMARKS_KEY = 'sp_academy_bookmarks_v1';
const LESSON_NOTES_KEY = 'sp_academy_lesson_notes_v1';
const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

const RANK_OPTIONS = [...RANKS].reverse();
const FULL_DECK_CODES = RANKS.flatMap((r) => SUITS.map((s) => `${r}${s}`));
const EQUITY_STREET_OPTIONS = [
  { count: 0, label: 'Preflop (0)' },
  { count: 3, label: 'Flop (3)' },
  { count: 4, label: 'Turn (4)' },
  { count: 5, label: 'River (5)' },
];

function formatCardFaceRank(code) {
  if (!code || typeof code !== 'string') return '';
  return code[0] === 'T' ? '10' : code[0];
}

function SuitAwareHand({ text, fourColor }) {
  const tokens = String(text || '').split(/\s+/).filter(Boolean);
  return (
    <span style={{ display: 'inline-flex', flexWrap: 'wrap', gap: 5, fontVariantNumeric: 'tabular-nums', fontSize: 12, fontWeight: 800 }}>
      {tokens.map((tok, idx) => {
        const suitChar = tok.slice(-1);
        const rankPart = tok.slice(0, -1);
        const palette = getSuitPalette(suitChar, fourColor, false);
        return (
          <span
            key={`${tok}-${idx}`}
            style={{
              padding: '1px 5px',
              borderRadius: 4,
              background: palette.bg,
              border: `1px solid ${palette.border}`,
              color: palette.fg,
            }}
          >
            {rankPart}
            {palette.symbol}
          </span>
        );
      })}
    </span>
  );
}

function ShowdownCardChip({ code, fourColor, selected, highlighted, onClick, ariaLabel }) {
  const rank = formatCardFaceRank(code);
  const suitChar = code ? code[1] : 's';
  const palette = getSuitPalette(suitChar, fourColor, true);
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      aria-pressed={Boolean(selected)}
      style={{
        minWidth: 46,
        minHeight: 54,
        padding: '4px 6px',
        borderRadius: 6,
        background: '#F8FAFC',
        border: selected
          ? '2px solid #00D4FF'
          : highlighted
            ? '2px solid #4ADE80'
            : '1px solid #CBD5E1',
        boxShadow: selected
          ? '0 0 0 2px rgba(0, 212, 255, 0.35)'
          : highlighted
            ? '0 0 0 2px rgba(74, 222, 128, 0.25)'
            : 'none',
        color: palette.fg,
        display: 'inline-flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        lineHeight: 1.05,
        cursor: onClick ? 'pointer' : 'default',
      }}
    >
      <span style={{ fontSize: 14, fontWeight: 900 }}>{rank}</span>
      <span style={{ fontSize: 15, fontWeight: 900 }}>{palette.symbol}</span>
    </button>
  );
}

const PRINT_CSS = `
.sp-pocket-card-print-only {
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
  body.sp-print-pocket-card .sp-cheat-sheet-panel {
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

function clampPlayCredits(value) {
  const num = Math.round(Number(value));
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(100000, num);
}

export default function CheatSheetDrawer({ isOpen, onClose }) {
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
  const [playerAStack, setPlayerAStack] = useState(40);
  const [playerBStack, setPlayerBStack] = useState(110);
  const [playerCStack, setPlayerCStack] = useState(180);
  const [showdownPresetId, setShowdownPresetId] = useState(SHOWDOWN_PRESETS[0].id);
  const [showdownA, setShowdownA] = useState(SHOWDOWN_PRESETS[0].playerA);
  const [showdownB, setShowdownB] = useState(SHOWDOWN_PRESETS[0].playerB);
  const [showdownBoard, setShowdownBoard] = useState(SHOWDOWN_PRESETS[0].board);
  const [activeShowdownSlot, setActiveShowdownSlot] = useState({ group: 'playerA', index: 0 });
  const [equityPresetId, setEquityPresetId] = useState(EQUITY_PRESETS[1].id);
  const [equityHero, setEquityHero] = useState([...EQUITY_PRESETS[1].hero]);
  const [equityVillain, setEquityVillain] = useState([...EQUITY_PRESETS[1].villain]);
  const [equityBoardFull, setEquityBoardFull] = useState([...EQUITY_PRESETS[1].board]);
  const [equityBoardCount, setEquityBoardCount] = useState(EQUITY_PRESETS[1].boardCount);
  const [activeEquitySlot, setActiveEquitySlot] = useState({ group: 'hero', index: 0 });
  const printCleanupRef = useRef(null);
  const dialogRef = useRef(null);
  const previousFocusRef = useRef(null);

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

  const showdownResult = useMemo(
    () => resolveShowdown(showdownA, showdownB, showdownBoard),
    [showdownA, showdownB, showdownBoard]
  );

  const activeEquityBoard = useMemo(
    () => equityBoardFull.slice(0, equityBoardCount),
    [equityBoardFull, equityBoardCount]
  );

  const equityResult = useMemo(
    () => computeExactHoldemEquity(equityHero, equityVillain, activeEquityBoard),
    [equityHero, equityVillain, activeEquityBoard]
  );

  if (!isOpen) return null;

  const totalSavedCount = bookmarks.length + lessonNotes.length;

  function applyShowdownPreset(preset) {
    setShowdownPresetId(preset.id);
    setShowdownA([...preset.playerA]);
    setShowdownB([...preset.playerB]);
    setShowdownBoard([...preset.board]);
  }

  function getSlotCode(slot) {
    if (slot.group === 'playerA') return showdownA[slot.index] || 'As';
    if (slot.group === 'playerB') return showdownB[slot.index] || 'Ad';
    return showdownBoard[slot.index] || 'Ac';
  }

  function setSlotCode(slot, nextCode) {
    setShowdownPresetId(null);
    if (slot.group === 'playerA') {
      setShowdownA((prev) => prev.map((c, i) => (i === slot.index ? nextCode : c)));
    } else if (slot.group === 'playerB') {
      setShowdownB((prev) => prev.map((c, i) => (i === slot.index ? nextCode : c)));
    } else {
      setShowdownBoard((prev) => prev.map((c, i) => (i === slot.index ? nextCode : c)));
    }
  }

  function getActiveSlotLabel(slot) {
    if (slot.group === 'playerA') return `Player A - Card ${slot.index + 1}`;
    if (slot.group === 'playerB') return `Player B - Card ${slot.index + 1}`;
    const boardLabels = ['Flop 1', 'Flop 2', 'Flop 3', 'Turn', 'River'];
    return `Board - ${boardLabels[slot.index] || `Card ${slot.index + 1}`}`;
  }

  const activeSlotCode = getSlotCode(activeShowdownSlot);
  const activeRank = activeSlotCode[0] || 'A';
  const activeSuit = activeSlotCode[1] || 's';

  const otherUsedCards = new Set();
  showdownA.forEach((c, idx) => {
    if (!(activeShowdownSlot.group === 'playerA' && activeShowdownSlot.index === idx)) {
      otherUsedCards.add(c);
    }
  });
  showdownB.forEach((c, idx) => {
    if (!(activeShowdownSlot.group === 'playerB' && activeShowdownSlot.index === idx)) {
      otherUsedCards.add(c);
    }
  });
  showdownBoard.forEach((c, idx) => {
    if (!(activeShowdownSlot.group === 'board' && activeShowdownSlot.index === idx)) {
      otherUsedCards.add(c);
    }
  });

  function handleSelectRank(nextRank) {
    const preferred = `${nextRank}${activeSuit}`;
    if (!otherUsedCards.has(preferred)) {
      setSlotCode(activeShowdownSlot, preferred);
      return;
    }
    const availableSuit = SUITS.find((s) => !otherUsedCards.has(`${nextRank}${s}`));
    if (!availableSuit) return;
    setSlotCode(activeShowdownSlot, `${nextRank}${availableSuit}`);
  }

  function handleSelectSuit(nextSuit) {
    const preferred = `${activeRank}${nextSuit}`;
    if (otherUsedCards.has(preferred)) return;
    setSlotCode(activeShowdownSlot, preferred);
  }

  function applyEquityPreset(preset) {
    setEquityPresetId(preset.id);
    setEquityHero([...preset.hero]);
    setEquityVillain([...preset.villain]);
    setEquityBoardFull([...preset.board]);
    setEquityBoardCount(preset.boardCount);
    setActiveEquitySlot({ group: 'hero', index: 0 });
  }

  function handleSelectEquityBoardCount(nextCount) {
    setEquityPresetId(null);
    setEquityBoardCount(nextCount);
    if (nextCount > 0) {
      setEquityBoardFull((prev) => {
        const used = new Set([...equityHero, ...equityVillain]);
        return prev.map((code, idx) => {
          if (idx >= nextCount) return code;
          if (!used.has(code)) {
            used.add(code);
            return code;
          }
          const replacement = FULL_DECK_CODES.find((c) => !used.has(c)) || code;
          used.add(replacement);
          return replacement;
        });
      });
    }
    if (activeEquitySlot.group === 'board' && activeEquitySlot.index >= nextCount) {
      setActiveEquitySlot({ group: 'hero', index: 0 });
    }
  }

  function getEquitySlotCode(slot) {
    if (slot.group === 'hero') return equityHero[slot.index] || 'As';
    if (slot.group === 'villain') return equityVillain[slot.index] || 'Kh';
    return equityBoardFull[slot.index] || '9s';
  }

  function setEquitySlotCode(slot, nextCode) {
    setEquityPresetId(null);
    if (slot.group === 'hero') {
      setEquityHero((prev) => prev.map((c, i) => (i === slot.index ? nextCode : c)));
    } else if (slot.group === 'villain') {
      setEquityVillain((prev) => prev.map((c, i) => (i === slot.index ? nextCode : c)));
    } else {
      setEquityBoardFull((prev) => prev.map((c, i) => (i === slot.index ? nextCode : c)));
    }
  }

  function getActiveEquitySlotLabel(slot) {
    if (slot.group === 'hero') return `Hero - Card ${slot.index + 1}`;
    if (slot.group === 'villain') return `Villain - Card ${slot.index + 1}`;
    const boardLabels = ['Flop 1', 'Flop 2', 'Flop 3', 'Turn', 'River'];
    return `Board - ${boardLabels[slot.index] || `Card ${slot.index + 1}`}`;
  }

  const activeEquityCode = getEquitySlotCode(activeEquitySlot);
  const activeEquityRank = activeEquityCode[0] || 'A';
  const activeEquitySuit = activeEquityCode[1] || 's';

  const equityOtherUsedCards = new Set();
  equityHero.forEach((c, idx) => {
    if (!(activeEquitySlot.group === 'hero' && activeEquitySlot.index === idx)) {
      equityOtherUsedCards.add(c);
    }
  });
  equityVillain.forEach((c, idx) => {
    if (!(activeEquitySlot.group === 'villain' && activeEquitySlot.index === idx)) {
      equityOtherUsedCards.add(c);
    }
  });
  activeEquityBoard.forEach((c, idx) => {
    if (!(activeEquitySlot.group === 'board' && activeEquitySlot.index === idx)) {
      equityOtherUsedCards.add(c);
    }
  });

  function handleSelectEquityRank(nextRank) {
    const preferred = `${nextRank}${activeEquitySuit}`;
    if (!equityOtherUsedCards.has(preferred)) {
      setEquitySlotCode(activeEquitySlot, preferred);
      return;
    }
    const availableSuit = SUITS.find((s) => !equityOtherUsedCards.has(`${nextRank}${s}`));
    if (!availableSuit) return;
    setEquitySlotCode(activeEquitySlot, `${nextRank}${availableSuit}`);
  }

  function handleSelectEquitySuit(nextSuit) {
    const preferred = `${activeEquityRank}${nextSuit}`;
    if (equityOtherUsedCards.has(preferred)) return;
    setEquitySlotCode(activeEquitySlot, preferred);
  }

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
      bookmarks,
      notes: next,
      authedFetchFn: authedFetch,
      getAccessTokenFn: getAccessToken,
    }).catch(() => {});
  }

  function handlePrintPocketCard() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (printCleanupRef.current) {
      printCleanupRef.current();
    }
    try {
      document.body.classList.add('sp-print-pocket-card');
    } catch {
      // Ignore DOM class errors in restricted runtimes
    }
    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      try {
        document.body.classList.remove('sp-print-pocket-card');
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
  const activeShowdownPreset = SHOWDOWN_PRESETS.find((p) => p.id === showdownPresetId) || null;
  const activeEquityPreset = EQUITY_PRESETS.find((p) => p.id === equityPresetId) || null;
  const equityMethodBadge =
    equityBoardCount === 3
      ? `Exact (${equityResult?.totalBoards || 990} Runouts)`
      : equityBoardCount === 4
        ? `Exact (${equityResult?.totalBoards || 44} Runouts)`
        : equityBoardCount === 5
          ? 'Exact (1 Runout)'
          : '1,000-Runout Estimate';
  const bestFiveASet = new Set(showdownResult?.playerA?.bestFive || []);
  const bestFiveBSet = new Set(showdownResult?.playerB?.bestFive || []);

  let whoWinsVerdict = '';
  if (handAObj.rank < handBObj.rank) {
    whoWinsVerdict = `Hand A (${handAObj.name} #${handAObj.rank}) Beats Hand B (${handBObj.name} #${handBObj.rank}).`;
  } else if (handBObj.rank < handAObj.rank) {
    whoWinsVerdict = `Hand B (${handBObj.name} #${handBObj.rank}) Beats Hand A (${handAObj.name} #${handAObj.rank}).`;
  } else {
    whoWinsVerdict = `Same Category (${handAObj.name}): Highest Card / Kicker Breaks The Tie, Otherwise Split Pot (Suits Never Break Ties).`;
  }

  const safeA = clampPlayCredits(playerAStack);
  const safeB = clampPlayCredits(playerBStack);
  const safeC = clampPlayCredits(playerCStack);
  const sortedPotPlayers = [
    { id: 'A', label: 'Player A', stack: safeA },
    { id: 'B', label: 'Player B', stack: safeB },
    { id: 'C', label: 'Player C', stack: safeC },
  ].sort((a, b) => a.stack - b.stack);
  const [shortPotPlayer, midPotPlayer, deepPotPlayer] = sortedPotPlayers;
  const activePotPlayers = sortedPotPlayers.filter((p) => p.stack > 0);
  const inactivePotPlayers = sortedPotPlayers.filter((p) => p.stack === 0);
  const minStack = shortPotPlayer.stack;
  const midStack = midPotPlayer.stack;
  const maxStack = deepPotPlayer.stack;
  let mainPot = 0;
  let sidePot1 = 0;
  let uncalledReturned = 0;
  let mainPotDetail = 'No Active Stacks Entered (All 0)';
  let sidePotDetail = 'No Side Pot Required';
  let uncalledDetail = '0 Uncalled Chips';

  if (activePotPlayers.length === 3) {
    mainPot = minStack * 3;
    sidePot1 = (midStack - minStack) * 2;
    uncalledReturned = maxStack - midStack;
    mainPotDetail = `Eligible: All 3 Players (${shortPotPlayer.label}, ${midPotPlayer.label}, ${deepPotPlayer.label}) - ${minStack} X 3`;
    sidePotDetail =
      sidePot1 > 0
        ? `Eligible: Top 2 Stacks (${midPotPlayer.label}, ${deepPotPlayer.label}) - (${midStack} - ${minStack}) X 2`
        : `No Side Pot Needed (${shortPotPlayer.label} And ${midPotPlayer.label} Match At ${minStack})`;
    uncalledDetail =
      uncalledReturned > 0
        ? `Returned To Deepest Stack (${deepPotPlayer.label}) - ${maxStack} - ${midStack}`
        : `Returned To Deepest Stack (${deepPotPlayer.label}) - 0 Uncalled`;
  } else if (activePotPlayers.length === 2) {
    const [activeShort, activeDeep] = activePotPlayers;
    const satOutLabel = inactivePotPlayers[0]?.label || 'Short Stack';
    mainPot = activeShort.stack * 2;
    sidePot1 = 0;
    uncalledReturned = activeDeep.stack - activeShort.stack;
    mainPotDetail = `Eligible: 2 Active Players (${activeShort.label}, ${activeDeep.label}) - ${activeShort.stack} X 2 (${satOutLabel} Has 0 Stack / Folded)`;
    sidePotDetail = `No Side Pot With 2 Active Players (${satOutLabel} Not In Pot)`;
    uncalledDetail =
      uncalledReturned > 0
        ? `Returned To Deeper Stack (${activeDeep.label}) - ${activeDeep.stack} - ${activeShort.stack}`
        : `Returned To Deeper Stack (${activeDeep.label}) - 0 Uncalled`;
  } else if (activePotPlayers.length === 1) {
    const [onlyActive] = activePotPlayers;
    mainPot = 0;
    sidePot1 = 0;
    uncalledReturned = onlyActive.stack;
    mainPotDetail = `No Contested Main Pot (Only ${onlyActive.label} Has Chips Committed)`;
    sidePotDetail = 'No Side Pot With 1 Active Stack';
    uncalledDetail = `Full Stack Returned Uncalled To ${onlyActive.label} (${onlyActive.stack} Play Credits)`;
  }

  const totalCommitted = safeA + safeB + safeC;
  const totalAccounted = mainPot + sidePot1 + uncalledReturned;
  const isPotConserved = totalAccounted === totalCommitted;

  const drawerNode = (
    <div
      className="sp-cheat-sheet-backdrop"
      role="presentation"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10120,
        paddingTop: 'env(safe-area-inset-top, 0px)',
        boxSizing: 'border-box',
        background: 'rgba(3, 7, 18, 0.72)',
        display: 'flex',
        justifyContent: 'flex-end',
      }}
      onClick={onClose}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose?.();
      }}
    >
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
                    <strong>Flop ~{r.outs * 4}% · Turn ~{r.outs * 2}%</strong>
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

      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cheat-sheet-drawer-title"
        tabIndex={-1}
        className="sp-cheat-sheet-panel"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(560px, 100vw)',
          height: '100%',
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
            <strong id="cheat-sheet-drawer-title" style={{ fontSize: 16 }}>
              Pocket Reference Cheat Sheet
            </strong>
          </div>
          <div className="sp-no-print" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              aria-pressed={prefs.fourColorDeck}
              onClick={() => updatePrefs({ fourColorDeck: !prefs.fourColorDeck })}
              title="Toggle 4-Color Suit Deck (Blue Diamonds, Green Clubs)"
              style={{
                minHeight: 40,
                padding: '0 10px',
                borderRadius: 6,
                border: prefs.fourColorDeck
                  ? '1px solid #4ADE80'
                  : '1px solid rgba(148, 163, 184, 0.28)',
                background: prefs.fourColorDeck
                  ? 'rgba(74, 222, 128, 0.14)'
                  : 'rgba(255,255,255,0.04)',
                color: prefs.fourColorDeck ? '#86EFAC' : '#CBD5E1',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {prefs.fourColorDeck ? '4-Color Deck: On' : '4-Color Deck'}
            </button>
            <button
              type="button"
              onClick={handlePrintPocketCard}
              style={{
                minHeight: 40,
                padding: '0 12px',
                borderRadius: 6,
                border: '1px solid rgba(0, 212, 255, 0.35)',
                background: 'rgba(0, 212, 255, 0.12)',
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
              <span>Print Pocket Cheat Card</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Pocket Reference"
              style={{
                minWidth: 40,
                minHeight: 40,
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
                aria-selected={active}
                onClick={() => setTab(id)}
                style={{
                  minHeight: 38,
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
                      background: 'rgba(74, 222, 128, 0.2)',
                      color: '#86EFAC',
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

        <div style={{ flex: 1, overflowY: 'auto', padding: '16px 18px' }}>
          {tab === 'rankings' && (
            <div style={{ display: 'grid', gap: 8 }}>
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
                  Best 5-Card Hand Wins Using Any Mix Of Your 2 Hole Cards And 5 Board Cards. Suits Never Break Ties.
                </p>
                <button
                  type="button"
                  className="sp-no-print"
                  aria-pressed={quizMode}
                  onClick={handleToggleQuizMode}
                  style={{
                    minHeight: 38,
                    padding: '0 12px',
                    borderRadius: 6,
                    border: quizMode
                      ? '1px solid #4ADE80'
                      : '1px solid rgba(0, 212, 255, 0.38)',
                    background: quizMode
                      ? 'rgba(74, 222, 128, 0.14)'
                      : '#06101F',
                    color: quizMode ? '#86EFAC' : '#BAE6FD',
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
                      <strong style={{ fontSize: 14, color: '#F8FAFC' }}>
                        #{h.rank} {h.name}
                      </strong>
                      <SuitAwareHand text={h.example} fourColor={prefs.fourColorDeck} />
                    </div>
                    {isHidden ? (
                      <div style={{ marginTop: 6 }}>
                        <button
                          type="button"
                          onClick={() => handleRevealAnswer(revealKey)}
                          aria-label={`Reveal explanation for ${h.name}`}
                          style={{
                            minHeight: 34,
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
                      <div style={{ fontSize: 12, color: '#94A3B8', marginTop: 3 }}>{h.note}</div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'showdown' && (
            <div style={{ display: 'grid', gap: 14 }}>
              <div
                style={{
                  padding: 14,
                  borderRadius: 8,
                  background: '#06101F',
                  border: '1px solid rgba(0, 212, 255, 0.32)',
                  display: 'grid',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                    <Swords size={16} color="#00D4FF" aria-hidden="true" />
                    <h3 style={{ margin: 0, fontSize: 15, color: '#00D4FF' }}>
                      Who Wins This Showdown?
                    </h3>
                  </div>
                  <span style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>
                    Kicker &amp; Split-Pot Resolver
                  </span>
                </div>
                <p style={{ margin: 0, fontSize: 12.5, color: '#CBD5E1', lineHeight: 1.5 }}>
                  Test Iconic Beginner Tie-Breakers Or Tap Any Card Below To Build Your Own Showdown. Best 5-Card Holdem Hand Wins.
                </p>

                {/* 4 Iconic Beginner Presets */}
                <div style={{ display: 'grid', gap: 6 }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: '#94A3B8' }}>
                    Beginner Showdown Presets:
                  </span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {SHOWDOWN_PRESETS.map((preset) => {
                      const active = showdownPresetId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => applyShowdownPreset(preset)}
                          style={{
                            minHeight: 36,
                            padding: '5px 10px',
                            borderRadius: 6,
                            border: active
                              ? '1px solid #00D4FF'
                              : '1px solid rgba(148, 163, 184, 0.25)',
                            background: active
                              ? 'rgba(0, 212, 255, 0.16)'
                              : '#0B1220',
                            color: active ? '#E0F2FE' : '#BAE6FD',
                            fontSize: 12,
                            fontWeight: 700,
                            cursor: 'pointer',
                            textAlign: 'left',
                          }}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                  {activeShowdownPreset && (
                    <div style={{ fontSize: 12, color: '#94A3B8', lineHeight: 1.45 }}>
                      {activeShowdownPreset.note}
                    </div>
                  )}
                </div>

                {/* Player A & Player B Hole Cards */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 10 }}>
                  <div
                    style={{
                      padding: 10,
                      borderRadius: 8,
                      background: '#0B1220',
                      border:
                        showdownResult?.winner === 'A'
                          ? '1px solid #4ADE80'
                          : '1px solid rgba(148, 163, 184, 0.2)',
                      display: 'grid',
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong style={{ fontSize: 13, color: '#F8FAFC' }}>Player A (2 Cards)</strong>
                      {showdownResult?.winner === 'A' && (
                        <span style={{ fontSize: 12, fontWeight: 800, color: '#86EFAC', background: 'rgba(74,222,128,0.16)', padding: '2px 6px', borderRadius: 4 }}>
                          WINNER
                        </span>
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      {showdownA.map((code, idx) => (
                        <ShowdownCardChip
                          key={`pa-${idx}`}
                          code={code}
                          fourColor={prefs.fourColorDeck}
                          selected={activeShowdownSlot.group === 'playerA' && activeShowdownSlot.index === idx}
                          highlighted={!showdownResult?.error && bestFiveASet.has(code)}
                          onClick={() => setActiveShowdownSlot({ group: 'playerA', index: idx })}
                          ariaLabel={`Select Player A Card ${idx + 1}, currently ${code}`}
                        />
                      ))}
                    </div>
                  </div>

                  <div
                    style={{
                      padding: 10,
                      borderRadius: 8,
                      background: '#0B1220',
                      border:
                        showdownResult?.winner === 'B'
                          ? '1px solid #4ADE80'
                          : '1px solid rgba(148, 163, 184, 0.2)',
                      display: 'grid',
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong style={{ fontSize: 13, color: '#F8FAFC' }}>Player B (2 Cards)</strong>
                      {showdownResult?.winner === 'B' && (
                        <span style={{ fontSize: 12, fontWeight: 800, color: '#86EFAC', background: 'rgba(74,222,128,0.16)', padding: '2px 6px', borderRadius: 4 }}>
                          WINNER
                        </span>
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      {showdownB.map((code, idx) => (
                        <ShowdownCardChip
                          key={`pb-${idx}`}
                          code={code}
                          fourColor={prefs.fourColorDeck}
                          selected={activeShowdownSlot.group === 'playerB' && activeShowdownSlot.index === idx}
                          highlighted={!showdownResult?.error && bestFiveBSet.has(code)}
                          onClick={() => setActiveShowdownSlot({ group: 'playerB', index: idx })}
                          ariaLabel={`Select Player B Card ${idx + 1}, currently ${code}`}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                {/* 5 Board Cards */}
                <div
                  style={{
                    padding: 10,
                    borderRadius: 8,
                    background: '#0B1220',
                    border: '1px solid rgba(0, 212, 255, 0.22)',
                    display: 'grid',
                    gap: 8,
                  }}
                >
                  <strong style={{ fontSize: 13, color: '#BAE6FD' }}>
                    Community Board (5 Cards: Flop · Turn · River)
                  </strong>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {showdownBoard.map((code, idx) => (
                      <ShowdownCardChip
                        key={`bd-${idx}`}
                        code={code}
                        fourColor={prefs.fourColorDeck}
                        selected={activeShowdownSlot.group === 'board' && activeShowdownSlot.index === idx}
                        highlighted={false}
                        onClick={() => setActiveShowdownSlot({ group: 'board', index: idx })}
                        ariaLabel={`Select Board Card ${idx + 1}, currently ${code}`}
                      />
                    ))}
                  </div>
                </div>

                {/* Interactive Card Picker For Active Slot */}
                <div
                  className="sp-no-print"
                  style={{
                    padding: 10,
                    borderRadius: 8,
                    background: '#040D18',
                    border: '1px solid rgba(56, 189, 248, 0.3)',
                    display: 'grid',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 12, fontWeight: 800, color: '#00D4FF' }}>
                      Editing: {getActiveSlotLabel(activeShowdownSlot)}
                    </span>
                    <span style={{ fontSize: 12, color: '#94A3B8' }}>
                      Pick Rank &amp; Suit
                    </span>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                    {RANK_OPTIONS.map((r) => {
                      const isCurRank = activeRank === r;
                      const allSuitsUsed = SUITS.every((s) => otherUsedCards.has(`${r}${s}`));
                      return (
                        <button
                          key={`pick-r-${r}`}
                          type="button"
                          disabled={allSuitsUsed}
                          aria-pressed={isCurRank}
                          onClick={() => handleSelectRank(r)}
                          title={allSuitsUsed ? `All 4 ${r === 'T' ? '10' : r} Cards Are Already Dealt` : undefined}
                          style={{
                            minWidth: 34,
                            minHeight: 34,
                            borderRadius: 5,
                            border: isCurRank
                              ? '1px solid #00D4FF'
                              : '1px solid rgba(148, 163, 184, 0.25)',
                            background: isCurRank ? 'rgba(0, 212, 255, 0.2)' : '#0B1220',
                            color: isCurRank ? '#FFFFFF' : '#CBD5E1',
                            fontSize: 12.5,
                            fontWeight: 800,
                            opacity: allSuitsUsed ? 0.4 : 1,
                            cursor: allSuitsUsed ? 'not-allowed' : 'pointer',
                          }}
                        >
                          {r === 'T' ? '10' : r}
                        </button>
                      );
                    })}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
                    {SUITS.map((s) => {
                      const palette = getSuitPalette(s, prefs.fourColorDeck, false);
                      const candidate = `${activeRank}${s}`;
                      const isUsedElsewhere = otherUsedCards.has(candidate);
                      const isCurSuit = activeSuit === s;
                      const suitNames = { s: 'Spades', h: 'Hearts', d: 'Diamonds', c: 'Clubs' };
                      return (
                        <button
                          key={`pick-s-${s}`}
                          type="button"
                          disabled={isUsedElsewhere}
                          aria-pressed={isCurSuit}
                          onClick={() => handleSelectSuit(s)}
                          title={
                            isUsedElsewhere
                              ? `${activeRank === 'T' ? '10' : activeRank} Of ${suitNames[s]} Is Already Dealt`
                              : undefined
                          }
                          style={{
                            minHeight: 38,
                            borderRadius: 6,
                            border: isCurSuit
                              ? `2px solid ${palette.fg}`
                              : `1px solid ${palette.border}`,
                            background: isCurSuit ? palette.bg : '#0B1220',
                            color: palette.fg,
                            fontSize: 13,
                            fontWeight: 800,
                            cursor: isUsedElsewhere ? 'not-allowed' : 'pointer',
                            opacity: isUsedElsewhere ? 0.4 : 1,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 4,
                          }}
                        >
                          <span>{palette.symbol}</span>
                          <span style={{ fontSize: 12 }}>{suitNames[s]}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Live Showdown Ruling */}
                {showdownResult?.error ? (
                  <div
                    role="alert"
                    style={{
                      padding: 12,
                      borderRadius: 8,
                      background: 'rgba(248, 113, 113, 0.14)',
                      border: '1px solid rgba(248, 113, 113, 0.4)',
                      color: '#FCA5A5',
                      fontSize: 13,
                      fontWeight: 700,
                    }}
                  >
                    {showdownResult.error}
                  </div>
                ) : (
                  <div
                    role="status"
                    aria-live="polite"
                    style={{
                      padding: 12,
                      borderRadius: 8,
                      background:
                        showdownResult.winner === 'split'
                          ? 'rgba(56, 189, 248, 0.14)'
                          : 'rgba(74, 222, 128, 0.12)',
                      border:
                        showdownResult.winner === 'split'
                          ? '1px solid rgba(56, 189, 248, 0.42)'
                          : '1px solid rgba(74, 222, 128, 0.42)',
                      display: 'grid',
                      gap: 10,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Trophy
                        size={16}
                        color={showdownResult.winner === 'split' ? '#38BDF8' : '#4ADE80'}
                        aria-hidden="true"
                      />
                      <strong
                        style={{
                          fontSize: 14,
                          color: showdownResult.winner === 'split' ? '#BAE6FD' : '#86EFAC',
                        }}
                      >
                        {showdownResult.winner === 'A'
                          ? 'Official Ruling: Player A Wins The Pot'
                          : showdownResult.winner === 'B'
                            ? 'Official Ruling: Player B Wins The Pot'
                            : 'Official Ruling: Chopped Pot (Exact Tie)'}
                      </strong>
                    </div>

                    <div style={{ fontSize: 13, color: '#F8FAFC', lineHeight: 1.5 }}>
                      {showdownResult.ruling}
                    </div>

                    <div style={{ display: 'grid', gap: 8 }}>
                      <div style={{ padding: '8px 10px', borderRadius: 6, background: '#0B1220', border: '1px solid rgba(148,163,184,0.2)', display: 'grid', gap: 4 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                          <strong style={{ fontSize: 12.5, color: '#BAE6FD' }}>Player A Best 5-Card Hand</strong>
                          <span style={{ fontSize: 12, color: '#4ADE80', fontWeight: 700 }}>{showdownResult.playerA.categoryName}</span>
                        </div>
                        <div style={{ fontSize: 12.5, color: '#E2E8F0' }}>{showdownResult.playerA.description}</div>
                        <SuitAwareHand text={showdownResult.playerA.bestFive.join(' ')} fourColor={prefs.fourColorDeck} />
                      </div>

                      <div style={{ padding: '8px 10px', borderRadius: 6, background: '#0B1220', border: '1px solid rgba(148,163,184,0.2)', display: 'grid', gap: 4 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                          <strong style={{ fontSize: 12.5, color: '#BAE6FD' }}>Player B Best 5-Card Hand</strong>
                          <span style={{ fontSize: 12, color: '#4ADE80', fontWeight: 700 }}>{showdownResult.playerB.categoryName}</span>
                        </div>
                        <div style={{ fontSize: 12.5, color: '#E2E8F0' }}>{showdownResult.playerB.description}</div>
                        <SuitAwareHand text={showdownResult.playerB.bestFive.join(' ')} fourColor={prefs.fourColorDeck} />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'equity' && (
            <div style={{ display: 'grid', gap: 14 }}>
              <div
                style={{
                  padding: 14,
                  borderRadius: 8,
                  background: '#06101F',
                  border: '1px solid rgba(0, 212, 255, 0.34)',
                  display: 'grid',
                  gap: 12,
                }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                    <BarChart3 size={16} color="#00D4FF" aria-hidden="true" />
                    <h3 style={{ margin: 0, fontSize: 15, color: '#00D4FF' }}>
                      Instant Exact 2-Hand Equity Calculator
                    </h3>
                  </div>
                  <span
                    style={{
                      padding: '3px 8px',
                      borderRadius: 4,
                      background: equityResult?.exact ? 'rgba(74, 222, 128, 0.14)' : 'rgba(56, 189, 248, 0.14)',
                      border: equityResult?.exact
                        ? '1px solid rgba(74, 222, 128, 0.42)'
                        : '1px solid rgba(56, 189, 248, 0.36)',
                      color: equityResult?.exact ? '#86EFAC' : '#BAE6FD',
                      fontSize: 12,
                      fontWeight: 800,
                    }}
                  >
                    {equityMethodBadge}
                  </span>
                </div>

                <p style={{ margin: 0, fontSize: 12.5, color: '#CBD5E1', lineHeight: 1.5 }}>
                  Pick Hero Cards, Villain Cards, And Any Street (0, 3, 4, Or 5 Board Cards) For Instant Heads-Up Win, Tie, And Equity Math.
                </p>

                {/* Quick Matchup Presets */}
                <div style={{ display: 'grid', gap: 6 }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: '#94A3B8' }}>
                    Quick Equity Presets:
                  </span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {EQUITY_PRESETS.map((preset) => {
                      const active = equityPresetId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => applyEquityPreset(preset)}
                          style={{
                            minHeight: 36,
                            padding: '5px 10px',
                            borderRadius: 6,
                            border: active
                              ? '1px solid #00D4FF'
                              : '1px solid rgba(148, 163, 184, 0.25)',
                            background: active ? 'rgba(0, 212, 255, 0.16)' : '#0B1220',
                            color: active ? '#E0F2FE' : '#BAE6FD',
                            fontSize: 12,
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                  {activeEquityPreset && (
                    <div style={{ fontSize: 12, color: '#94A3B8', lineHeight: 1.45 }}>
                      {activeEquityPreset.note}
                    </div>
                  )}
                </div>

                {/* Street Selector (0 / 3 / 4 / 5 Board Cards) */}
                <div style={{ display: 'grid', gap: 6 }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: '#94A3B8' }}>
                    Board Street (Community Cards):
                  </span>
                  <div role="group" aria-label="Equity Calculator Board Street" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {EQUITY_STREET_OPTIONS.map((opt) => {
                      const active = equityBoardCount === opt.count;
                      return (
                        <button
                          key={opt.count}
                          type="button"
                          aria-pressed={active}
                          onClick={() => handleSelectEquityBoardCount(opt.count)}
                          style={{
                            minHeight: 36,
                            padding: '0 10px',
                            borderRadius: 6,
                            border: active ? '1px solid #4ADE80' : '1px solid rgba(148, 163, 184, 0.25)',
                            background: active ? 'rgba(74, 222, 128, 0.16)' : '#0B1220',
                            color: active ? '#86EFAC' : '#CBD5E1',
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

                {/* Live Visual Split Equity Bar */}
                {equityResult?.error ? (
                  <div
                    role="alert"
                    style={{
                      padding: 12,
                      borderRadius: 8,
                      background: 'rgba(248, 113, 113, 0.14)',
                      border: '1px solid rgba(248, 113, 113, 0.4)',
                      color: '#FCA5A5',
                      fontSize: 13,
                      fontWeight: 700,
                    }}
                  >
                    {equityResult.error}
                  </div>
                ) : (
                  <div
                    role="status"
                    aria-live="polite"
                    style={{
                      padding: 12,
                      borderRadius: 8,
                      background: '#0B1220',
                      border: '1px solid rgba(0, 212, 255, 0.32)',
                      display: 'grid',
                      gap: 10,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
                      <span style={{ fontSize: 12.5, fontWeight: 800, color: '#4ADE80' }}>
                        Hero Win: {equityResult.winAPct.toFixed(1)}% (Eq {equityResult.equityAPct.toFixed(1)}%)
                      </span>
                      <span style={{ fontSize: 12, fontWeight: 800, color: '#BAE6FD' }}>
                        Tie: {equityResult.tiePct.toFixed(1)}%
                      </span>
                      <span style={{ fontSize: 12.5, fontWeight: 800, color: '#FCA5A5' }}>
                        Villain Win: {equityResult.winBPct.toFixed(1)}% (Eq {equityResult.equityBPct.toFixed(1)}%)
                      </span>
                    </div>

                    <div
                      aria-label={`Hero Win ${equityResult.winAPct}%, Tie ${equityResult.tiePct}%, Villain Win ${equityResult.winBPct}%`}
                      style={{
                        height: 16,
                        borderRadius: 6,
                        background: '#040D18',
                        border: '1px solid rgba(148, 163, 184, 0.28)',
                        overflow: 'hidden',
                        display: 'flex',
                        width: '100%',
                      }}
                    >
                      {equityResult.winAPct > 0 && (
                        <div
                          style={{
                            width: `${equityResult.winAPct}%`,
                            background: '#4ADE80',
                            transition: 'width 0.2s ease',
                          }}
                        />
                      )}
                      {equityResult.tiePct > 0 && (
                        <div
                          style={{
                            width: `${equityResult.tiePct}%`,
                            background: '#38BDF8',
                            transition: 'width 0.2s ease',
                          }}
                        />
                      )}
                      {equityResult.winBPct > 0 && (
                        <div
                          style={{
                            width: `${equityResult.winBPct}%`,
                            background: '#F87171',
                            transition: 'width 0.2s ease',
                          }}
                        />
                      )}
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                      <div style={{ padding: '8px 10px', borderRadius: 6, background: 'rgba(74, 222, 128, 0.1)', border: '1px solid rgba(74, 222, 128, 0.3)' }}>
                        <div style={{ fontSize: 12, color: '#86EFAC', fontWeight: 700 }}>Hero Win</div>
                        <strong style={{ fontSize: 16, color: '#F8FAFC' }}>{equityResult.winAPct.toFixed(1)}%</strong>
                      </div>
                      <div style={{ padding: '8px 10px', borderRadius: 6, background: 'rgba(56, 189, 248, 0.1)', border: '1px solid rgba(56, 189, 248, 0.3)' }}>
                        <div style={{ fontSize: 12, color: '#BAE6FD', fontWeight: 700 }}>Tie / Split</div>
                        <strong style={{ fontSize: 16, color: '#F8FAFC' }}>{equityResult.tiePct.toFixed(1)}%</strong>
                      </div>
                      <div style={{ padding: '8px 10px', borderRadius: 6, background: 'rgba(248, 113, 113, 0.1)', border: '1px solid rgba(248, 113, 113, 0.3)' }}>
                        <div style={{ fontSize: 12, color: '#FCA5A5', fontWeight: 700 }}>Villain Win</div>
                        <strong style={{ fontSize: 16, color: '#F8FAFC' }}>{equityResult.winBPct.toFixed(1)}%</strong>
                      </div>
                    </div>
                  </div>
                )}

                {/* Hero & Villain Hole Cards */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 10 }}>
                  <div
                    style={{
                      padding: 10,
                      borderRadius: 8,
                      background: '#0B1220',
                      border: '1px solid rgba(74, 222, 128, 0.32)',
                      display: 'grid',
                      gap: 8,
                    }}
                  >
                    <strong style={{ fontSize: 13, color: '#86EFAC' }}>Hero Hand (2 Cards)</strong>
                    <div style={{ display: 'flex', gap: 8 }}>
                      {equityHero.map((code, idx) => (
                        <ShowdownCardChip
                          key={`eq-hero-${idx}`}
                          code={code}
                          fourColor={prefs.fourColorDeck}
                          selected={activeEquitySlot.group === 'hero' && activeEquitySlot.index === idx}
                          highlighted={false}
                          onClick={() => setActiveEquitySlot({ group: 'hero', index: idx })}
                          ariaLabel={`Select Hero Card ${idx + 1}, currently ${code}`}
                        />
                      ))}
                    </div>
                  </div>

                  <div
                    style={{
                      padding: 10,
                      borderRadius: 8,
                      background: '#0B1220',
                      border: '1px solid rgba(248, 113, 113, 0.32)',
                      display: 'grid',
                      gap: 8,
                    }}
                  >
                    <strong style={{ fontSize: 13, color: '#FCA5A5' }}>Villain Hand (2 Cards)</strong>
                    <div style={{ display: 'flex', gap: 8 }}>
                      {equityVillain.map((code, idx) => (
                        <ShowdownCardChip
                          key={`eq-vil-${idx}`}
                          code={code}
                          fourColor={prefs.fourColorDeck}
                          selected={activeEquitySlot.group === 'villain' && activeEquitySlot.index === idx}
                          highlighted={false}
                          onClick={() => setActiveEquitySlot({ group: 'villain', index: idx })}
                          ariaLabel={`Select Villain Card ${idx + 1}, currently ${code}`}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                {/* Active Community Board */}
                <div
                  style={{
                    padding: 10,
                    borderRadius: 8,
                    background: '#0B1220',
                    border: '1px solid rgba(0, 212, 255, 0.22)',
                    display: 'grid',
                    gap: 8,
                  }}
                >
                  <strong style={{ fontSize: 13, color: '#BAE6FD' }}>
                    Community Board ({equityBoardCount} {equityBoardCount === 1 ? 'Card' : 'Cards'})
                  </strong>
                  {activeEquityBoard.length > 0 ? (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {activeEquityBoard.map((code, idx) => (
                        <ShowdownCardChip
                          key={`eq-bd-${idx}`}
                          code={code}
                          fourColor={prefs.fourColorDeck}
                          selected={activeEquitySlot.group === 'board' && activeEquitySlot.index === idx}
                          highlighted={false}
                          onClick={() => setActiveEquitySlot({ group: 'board', index: idx })}
                          ariaLabel={`Select Equity Board Card ${idx + 1}, currently ${code}`}
                        />
                      ))}
                    </div>
                  ) : (
                    <div style={{ fontSize: 12.5, color: '#94A3B8' }}>
                      Preflop All-In Equity (0 Board Cards). Choose Flop, Turn, Or River Above To Lock Specific Community Cards.
                    </div>
                  )}
                </div>

                {/* Duplicate-Prevented Card Picker */}
                <div
                  className="sp-no-print"
                  style={{
                    padding: 10,
                    borderRadius: 8,
                    background: '#040D18',
                    border: '1px solid rgba(56, 189, 248, 0.3)',
                    display: 'grid',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 12, fontWeight: 800, color: '#00D4FF' }}>
                      Editing: {getActiveEquitySlotLabel(activeEquitySlot)}
                    </span>
                    <span style={{ fontSize: 12, color: '#94A3B8' }}>
                      Pick Rank &amp; Suit
                    </span>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                    {RANK_OPTIONS.map((r) => {
                      const isCurRank = activeEquityRank === r;
                      const allSuitsUsed = SUITS.every((s) => equityOtherUsedCards.has(`${r}${s}`));
                      return (
                        <button
                          key={`eq-pick-r-${r}`}
                          type="button"
                          disabled={allSuitsUsed}
                          aria-pressed={isCurRank}
                          onClick={() => handleSelectEquityRank(r)}
                          style={{
                            minWidth: 34,
                            minHeight: 34,
                            borderRadius: 5,
                            border: isCurRank
                              ? '1px solid #00D4FF'
                              : '1px solid rgba(148, 163, 184, 0.25)',
                            background: isCurRank ? 'rgba(0, 212, 255, 0.2)' : '#0B1220',
                            color: isCurRank ? '#FFFFFF' : '#CBD5E1',
                            fontSize: 12.5,
                            fontWeight: 800,
                            opacity: allSuitsUsed ? 0.4 : 1,
                            cursor: allSuitsUsed ? 'not-allowed' : 'pointer',
                          }}
                        >
                          {r === 'T' ? '10' : r}
                        </button>
                      );
                    })}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
                    {SUITS.map((s) => {
                      const palette = getSuitPalette(s, prefs.fourColorDeck, false);
                      const candidate = `${activeEquityRank}${s}`;
                      const isUsedElsewhere = equityOtherUsedCards.has(candidate);
                      const isCurSuit = activeEquitySuit === s;
                      const suitNames = { s: 'Spades', h: 'Hearts', d: 'Diamonds', c: 'Clubs' };
                      return (
                        <button
                          key={`eq-pick-s-${s}`}
                          type="button"
                          disabled={isUsedElsewhere}
                          aria-pressed={isCurSuit}
                          onClick={() => handleSelectEquitySuit(s)}
                          style={{
                            minHeight: 38,
                            borderRadius: 6,
                            border: isCurSuit
                              ? `2px solid ${palette.fg}`
                              : `1px solid ${palette.border}`,
                            background: isCurSuit ? palette.bg : '#0B1220',
                            color: palette.fg,
                            fontSize: 13,
                            fontWeight: 800,
                            cursor: isUsedElsewhere ? 'not-allowed' : 'pointer',
                            opacity: isUsedElsewhere ? 0.4 : 1,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 4,
                          }}
                        >
                          <span>{palette.symbol}</span>
                          <span style={{ fontSize: 12 }}>{suitNames[s]}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'positions' && (
            <div style={{ display: 'grid', gap: 12 }}>
              <div style={{ padding: 12, borderRadius: 8, background: 'rgba(0,212,255,0.08)', border: '1px solid rgba(0,212,255,0.25)' }}>
                <strong style={{ fontSize: 13, color: '#00D4FF' }}>Action Order Shift (Crucial!)</strong>
                <p style={{ margin: '6px 0 0', fontSize: 13, color: '#CBD5E1', lineHeight: 1.5 }}>
                  <strong>Preflop:</strong> Starts Immediately Left Of The Big Blind (<strong>UTG</strong>) And Ends With The Big Blind.<br />
                  <strong>Postflop (Flop/Turn/River):</strong> Starts Immediately Left Of The Dealer Button (<strong>SB</strong>) And Ends With The <strong>Button (BTN)</strong>.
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
                    <span style={{ color: '#4ADE80', fontWeight: 700 }}>{row.open}</span>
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
                    minHeight: 38,
                    padding: '0 12px',
                    borderRadius: 6,
                    border: quizMode
                      ? '1px solid #4ADE80'
                      : '1px solid rgba(0, 212, 255, 0.38)',
                    background: quizMode
                      ? 'rgba(74, 222, 128, 0.14)'
                      : '#0B1220',
                    color: quizMode ? '#86EFAC' : '#BAE6FD',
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
                          <td style={{ padding: '7px 4px', textAlign: 'right', fontWeight: 700, color: '#4ADE80' }}>
                            {isHidden ? (
                              <button
                                type="button"
                                onClick={() => handleRevealAnswer(potKey)}
                                aria-label={`Reveal required equity for ${r.label}`}
                                style={{
                                  minHeight: 32,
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
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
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
                                  minHeight: 32,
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
                                  minHeight: 32,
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
                        background: 'rgba(74, 222, 128, 0.14)',
                        border: '1px solid rgba(74, 222, 128, 0.35)',
                        color: '#86EFAC',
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

              {totalSavedCount > 0 && (
                <div className="sp-no-print" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <button
                    type="button"
                    onClick={handleCopyAllNotes}
                    style={{
                      minHeight: 38,
                      padding: '0 12px',
                      borderRadius: 6,
                      border: copiedNotes
                        ? '1px solid rgba(74, 222, 128, 0.45)'
                        : '1px solid rgba(0, 212, 255, 0.35)',
                      background: copiedNotes
                        ? 'rgba(74, 222, 128, 0.16)'
                        : 'rgba(0, 212, 255, 0.12)',
                      color: copiedNotes ? '#86EFAC' : '#BAE6FD',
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
                      minHeight: 38,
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
                </div>
              )}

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
                                        ? 'rgba(74, 222, 128, 0.16)'
                                        : 'rgba(0, 212, 255, 0.16)',
                                  color:
                                    item.type === 'trap'
                                      ? '#BAE6FD'
                                      : item.type === 'proTip'
                                        ? '#86EFAC'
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
                                minHeight: 34,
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
                                minHeight: 34,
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
                          <div style={{ fontSize: 13, color: '#E2E8F0', lineHeight: 1.55 }}>{note.text}</div>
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
              {/* (d) 3-Second Who Wins Quick Checker */}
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
                        minHeight: 38,
                        padding: '0 8px',
                        borderRadius: 6,
                        background: '#040D18',
                        border: '1px solid rgba(0, 212, 255, 0.35)',
                        color: '#F8FAFC',
                        fontSize: 13,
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
                        minHeight: 38,
                        padding: '0 8px',
                        borderRadius: 6,
                        background: '#040D18',
                        border: '1px solid rgba(56, 189, 248, 0.35)',
                        color: '#F8FAFC',
                        fontSize: 13,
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
                          minHeight: 34,
                          padding: '4px 10px',
                          borderRadius: 6,
                          border: selected ? '1px solid #4ADE80' : '1px solid rgba(148, 163, 184, 0.25)',
                          background: selected ? 'rgba(74, 222, 128, 0.16)' : '#0B1220',
                          color: selected ? '#86EFAC' : '#BAE6FD',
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
                    background: 'rgba(74, 222, 128, 0.12)',
                    border: '1px solid rgba(74, 222, 128, 0.35)',
                    fontSize: 13,
                    color: '#E2E8F0',
                    lineHeight: 1.5,
                  }}
                >
                  {trickySpot ? (
                    <>
                      <strong style={{ color: '#86EFAC', display: 'block' }}>{trickySpot.verdict}</strong>
                      <span>{trickySpot.explanation}</span>
                    </>
                  ) : (
                    <strong style={{ color: '#86EFAC' }}>{whoWinsVerdict}</strong>
                  )}
                </div>
              </div>

              {/* (b) The 4 Magic Pot-Odds Numbers */}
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
                      <strong style={{ fontSize: 20, color: '#4ADE80' }}>{item.pctText}</strong>
                      <div style={{ fontSize: 12, color: '#CBD5E1' }}>{item.note}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* (c) Top 5 TDA Rules */}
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

              {/* (a) Compact 10-Hand Rankings Ladder */}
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
                      <SuitAwareHand text={h.example} fourColor={prefs.fourColorDeck} />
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
                <h3 style={{ margin: 0, fontSize: 15, color: '#00D4FF' }}>Step-By-Step Dealing Mechanics</h3>
                <ol style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6, fontSize: 13, color: '#E2E8F0', lineHeight: 1.55 }}>
                  <li><strong>Button &amp; Blinds:</strong> Move The Dealer Button Clockwise One Seat After Every Hand. Small Blind Sits Immediately Left Of The Button; Big Blind Sits Left Of Small Blind.</li>
                  <li><strong>Deal One Card At A Time:</strong> Start With The Small Blind And Deal Clockwise Until Every Active Player Holds 2 Face-Down Hole Cards.</li>
                  <li><strong>Burn And Turn:</strong> Before Dealing The Flop (3 Cards), Turn (1 Card), And River (1 Card), Place The Top Card Face Down Into The Muck (Burn Card) So Nobody Can Mark The Next Community Card.</li>
                  <li><strong>Clean Side Pots:</strong> When A Short-Stacked Player Goes All-In, Cap The Main Pot At Their Stack Multiplied By Callers. Place All Extra Bets From Deeper Players Into A Separate Side Pot That Only Deeper Callers Can Win.</li>
                </ol>
              </div>

              {/* Live 3-Player All-In Main Pot & Side Pot Splitter */}
              <div
                style={{
                  padding: 14,
                  borderRadius: 8,
                  background: '#06101F',
                  border: '1px solid rgba(0, 212, 255, 0.34)',
                  display: 'grid',
                  gap: 12,
                }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                    <Scale size={16} color="#00D4FF" aria-hidden="true" />
                    <h3 style={{ margin: 0, fontSize: 15, color: '#00D4FF' }}>
                      3-Player Side-Pot Splitter
                    </h3>
                  </div>
                  <button
                    type="button"
                    className="sp-no-print"
                    onClick={() => {
                      setPlayerAStack(40);
                      setPlayerBStack(110);
                      setPlayerCStack(180);
                    }}
                    style={{
                      minHeight: 34,
                      padding: '0 10px',
                      borderRadius: 6,
                      border: '1px solid rgba(148, 163, 184, 0.28)',
                      background: '#0B1220',
                      color: '#BAE6FD',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                    }}
                  >
                    <RotateCcw size={13} aria-hidden="true" />
                    <span>Reset (40 / 110 / 180)</span>
                  </button>
                </div>

                <p style={{ margin: 0, fontSize: 12.5, color: '#CBD5E1', lineHeight: 1.5 }}>
                  Enter All-In Play-Credit Stacks For 3 Players To Split Main Pot, Side Pot 1, And Uncalled Chips Returned With Exact Conservation Proof.
                </p>

                <div style={{ display: 'grid', gap: 8 }}>
                  {[
                    { label: 'Player A Stack', value: safeA, setter: setPlayerAStack },
                    { label: 'Player B Stack', value: safeB, setter: setPlayerBStack },
                    { label: 'Player C Stack', value: safeC, setter: setPlayerCStack },
                  ].map((row) => (
                    <div
                      key={row.label}
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        padding: '8px 10px',
                        borderRadius: 6,
                        background: '#0B1220',
                        border: '1px solid rgba(148, 163, 184, 0.18)',
                      }}
                    >
                      <label
                        htmlFor={`sp-sidepot-${row.label.toLowerCase().replace(/\s+/g, '-')}`}
                        style={{ fontSize: 13, fontWeight: 700, color: '#F8FAFC' }}
                      >
                        {row.label}
                      </label>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <button
                          type="button"
                          className="sp-no-print"
                          aria-label={`Decrease ${row.label} by 10`}
                          onClick={() => row.setter((prev) => clampPlayCredits(prev - 10))}
                          style={{
                            minWidth: 38,
                            minHeight: 36,
                            borderRadius: 6,
                            border: '1px solid rgba(148, 163, 184, 0.3)',
                            background: '#040D18',
                            color: '#CBD5E1',
                            fontSize: 12,
                            fontWeight: 800,
                            cursor: 'pointer',
                          }}
                        >
                          -10
                        </button>
                        <input
                          id={`sp-sidepot-${row.label.toLowerCase().replace(/\s+/g, '-')}`}
                          type="number"
                          min={0}
                          max={100000}
                          step={10}
                          value={row.value}
                          onChange={(e) => row.setter(clampPlayCredits(e.target.value))}
                          style={{
                            width: 86,
                            minHeight: 36,
                            padding: '0 8px',
                            borderRadius: 6,
                            border: '1px solid rgba(0, 212, 255, 0.38)',
                            background: '#040D18',
                            color: '#F8FAFC',
                            fontSize: 13.5,
                            fontWeight: 800,
                            textAlign: 'right',
                          }}
                        />
                        <button
                          type="button"
                          className="sp-no-print"
                          aria-label={`Increase ${row.label} by 10`}
                          onClick={() => row.setter((prev) => clampPlayCredits(prev + 10))}
                          style={{
                            minWidth: 38,
                            minHeight: 36,
                            borderRadius: 6,
                            border: '1px solid rgba(0, 212, 255, 0.38)',
                            background: 'rgba(0, 212, 255, 0.12)',
                            color: '#BAE6FD',
                            fontSize: 12,
                            fontWeight: 800,
                            cursor: 'pointer',
                          }}
                        >
                          +10
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div style={{ display: 'grid', gap: 8 }}>
                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: 6,
                      background: 'rgba(0, 212, 255, 0.1)',
                      border: '1px solid rgba(0, 212, 255, 0.32)',
                      display: 'grid',
                      gap: 3,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <strong style={{ fontSize: 13.5, color: '#F8FAFC' }}>Main Pot</strong>
                      <strong style={{ fontSize: 16, color: '#00D4FF' }}>
                        {countLabel(mainPot, 'Play Credit')}
                      </strong>
                    </div>
                    <div style={{ fontSize: 12, color: '#CBD5E1' }}>
                      {mainPotDetail}
                    </div>
                  </div>

                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: 6,
                      background: 'rgba(56, 189, 248, 0.1)',
                      border: '1px solid rgba(56, 189, 248, 0.3)',
                      display: 'grid',
                      gap: 3,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <strong style={{ fontSize: 13.5, color: '#F8FAFC' }}>Side Pot 1</strong>
                      <strong style={{ fontSize: 16, color: '#38BDF8' }}>
                        {countLabel(sidePot1, 'Play Credit')}
                      </strong>
                    </div>
                    <div style={{ fontSize: 12, color: '#CBD5E1' }}>
                      {sidePotDetail}
                    </div>
                  </div>

                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: 6,
                      background: '#0B1220',
                      border: '1px solid rgba(148, 163, 184, 0.24)',
                      display: 'grid',
                      gap: 3,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <strong style={{ fontSize: 13.5, color: '#F8FAFC' }}>Uncalled Chips Returned</strong>
                      <strong style={{ fontSize: 16, color: '#BAE6FD' }}>
                        {countLabel(uncalledReturned, 'Play Credit')}
                      </strong>
                    </div>
                    <div style={{ fontSize: 12, color: '#CBD5E1' }}>
                      {uncalledDetail}
                    </div>
                  </div>
                </div>

                <div
                  role="status"
                  aria-live="polite"
                  style={{
                    padding: '9px 12px',
                    borderRadius: 6,
                    background: isPotConserved
                      ? 'rgba(74, 222, 128, 0.12)'
                      : 'rgba(248, 113, 113, 0.14)',
                    border: isPotConserved
                      ? '1px solid rgba(74, 222, 128, 0.38)'
                      : '1px solid rgba(248, 113, 113, 0.4)',
                    fontSize: 12.5,
                    color: isPotConserved ? '#86EFAC' : '#FCA5A5',
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <Check size={14} aria-hidden="true" />
                  <span>
                    Conservation Proof: {mainPot} + {sidePot1} + {uncalledReturned} = {totalAccounted} (Matches A + B + C: {safeA} + {safeB} + {safeC} = {totalCommitted})
                  </span>
                </div>
              </div>

              {/* Contextual Home Games Ecosystem Bridge */}
              <div
                style={{
                  padding: 14,
                  borderRadius: 8,
                  background: 'rgba(74, 222, 128, 0.08)',
                  border: '1px solid rgba(74, 222, 128, 0.36)',
                  display: 'grid',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Users size={16} color="#4ADE80" aria-hidden="true" />
                  <strong style={{ fontSize: 14, color: '#86EFAC' }}>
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
                    background: '#4ADE80',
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
                      Blinds 1 / 2 Play-Credits: Give Each Seat 15x White (1), 12x Red (5), And 1x Green (25) For A Clean 100-Unit Starting Stack With Minimal Change-Making.
                    </span>
                  </div>
                  <div style={{ padding: 10, borderRadius: 6, background: '#0B1220', border: '1px solid rgba(148,163,184,0.16)' }}>
                    <strong style={{ color: '#F8FAFC', display: 'block', marginBottom: 4 }}>
                      Tournament Home Game (10,000 Starting Stack)
                    </strong>
                    <span>
                      Starting Blinds 25 / 50 (15-Min Levels): Give Each Seat 12x Green (25), 12x Black (100), 7x Blue (500), And 5x Slate-Cyan (1,000) For 10,000 Total Starting Chips. Color Up 25s After Level 4.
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
