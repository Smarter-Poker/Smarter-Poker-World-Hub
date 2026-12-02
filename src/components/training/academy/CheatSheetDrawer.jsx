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

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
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
  Trash2,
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

const BOOKMARKS_KEY = 'sp_academy_bookmarks_v1';
const LESSON_NOTES_KEY = 'sp_academy_lesson_notes_v1';

const HAND_LADDER = [
  { rank: 1, name: 'Royal Flush', example: 'A♠ K♠ Q♠ J♠ T♠', note: 'Highest possible hand; unbeatable.' },
  { rank: 2, name: 'Straight Flush', example: '9♥ 8♥ 7♥ 6♥ 5♥', note: 'Five in sequence, same suit.' },
  { rank: 3, name: 'Four Of A Kind', example: 'Q♠ Q♥ Q♦ Q♣ A♠', note: 'Quads + highest kicker.' },
  { rank: 4, name: 'Full House', example: 'K♠ K♥ K♦ 7♣ 7♠', note: 'Three of a kind + pair (trips break ties first).' },
  { rank: 5, name: 'Flush', example: 'A♦ J♦ 8♦ 5♦ 2♦', note: 'Any 5 same suit; beats a Straight.' },
  { rank: 6, name: 'Straight', example: '8♣ 7♦ 6♥ 5♠ 4♣', note: '5 in sequence, mixed suits (A-2-3-4-5 is lowest).' },
  { rank: 7, name: 'Three Of A Kind', example: '9♠ 9♥ 9♦ A♣ J♠', note: 'Set (pocket pair) or Trips (board pair).' },
  { rank: 8, name: 'Two Pair', example: 'A♠ A♣ T♥ T♦ K♠', note: 'Highest pair wins; then 2nd pair; then kicker.' },
  { rank: 9, name: 'One Pair', example: 'J♥ J♣ A♠ 9♦ 4♣', note: '3 kickers play; never forget your kicker.' },
  { rank: 10, name: 'High Card', example: 'A♠ K♦ 9♣ 6♥ 2♠', note: 'No pair; compare highest card down to 5th.' },
];

const POT_ODDS_ROWS = [
  { label: '1/4 Pot Bet', bet: 25, pot: 100 },
  { label: '1/3 Pot Bet', bet: 33.33, pot: 100 },
  { label: '1/2 Pot Bet', bet: 50, pot: 100 },
  { label: '2/3 Pot Bet', bet: 66.67, pot: 100 },
  { label: 'Full Pot Bet', bet: 100, pot: 100 },
  { label: '1.5x Overbet', bet: 150, pot: 100 },
];

const MAGIC_FOUR_NUMBERS = [
  { label: '1/3 Pot Bet', pctText: '20%', note: 'Need 1 In 5 Wins' },
  { label: '1/2 Pot Bet', pctText: '25%', note: 'Need 1 In 4 Wins' },
  { label: '2/3 Pot Bet', pctText: '29%', note: 'Need 2 In 7 Wins' },
  { label: 'Full Pot Bet', pctText: '33%', note: 'Need 1 In 3 Wins' },
];

const OUTS_ROWS = [
  { draw: 'Pocket Pair To Set', outs: 2 },
  { draw: 'Gutshot Straight Draw', outs: 4 },
  { draw: 'Two Overcards', outs: 6 },
  { draw: 'Open-Ended Straight (OESD)', outs: 8 },
  { draw: 'Flush Draw', outs: 9 },
  { draw: 'Flush + Gutshot Combo', outs: 12 },
  { draw: 'Flush + OESD Monster Draw', outs: 15 },
];

const ETIQUETTE_LAWS = [
  'One-Chip Rule: Silently tossing ONE oversized chip facing a bet is ALWAYS a Call - say "Raise" first.',
  'No String Bets: Announce your raise amount verbally OR move all chips in ONE continuous motion.',
  'Verbal Is Binding: Saying "Call", "Raise", or "All-In" in turn locks your action immediately.',
  'Act In Turn: Never fold, check, or gesture before the action reaches your seat.',
  'Protect Your Cards: Place a chip on your hole cards; cards touching the muck are dead.',
  'One Player To A Hand: Never discuss folded cards, react to the board, or advise anyone mid-hand.',
  'Showdown Order: Last river aggressor shows first; if checked down, left of the Button shows first.',
  'No Slowrolling: Flip winning hands promptly at showdown - stalling to tease is bad form.',
  'Big Chips In Front: Always keep your highest-denomination chips visible at the front of your stack.',
  'When In Doubt, Call Floor: Stay calm and ask the dealer to call the Floor Director for any rule dispute.',
];

const TOP_FIVE_TDA = [
  { title: '1. Verbal Is Binding', detail: 'In-turn words ("Call", "Raise", "All-In") lock your action immediately.' },
  { title: '2. One-Chip Rule', detail: 'One silent oversized chip facing a bet is always a Call - announce "Raise" first.' },
  { title: '3. No String Bets', detail: 'Declare your total verbally OR push all chips in one single forward motion.' },
  { title: '4. Protect Your Cards', detail: 'Keep a card protector or chip on your hand; mucked cards are dead.' },
  { title: '5. One Player To A Hand', detail: 'Never coach, react to the board, or discuss folded cards during live action.' },
];

const TRICKY_SHOWDOWNS = [
  {
    id: 'flush-vs-straight',
    label: 'Flush Vs Straight',
    verdict: 'Flush Wins (#5 Beats #6)',
    explanation: 'Any 5-card Flush always beats any Straight, even an Ace-high Broadway Straight.',
  },
  {
    id: 'two-pair-kicker',
    label: 'Two Pair Kicker',
    verdict: 'Best 5th Card Kicker Wins',
    explanation: 'Holdem uses the best 5 cards. If both players share the same Two Pair (e.g. A-A-T-T), the highest 5th card breaks the tie - or splits if the board holds the highest 5th card.',
  },
  {
    id: 'wheel-straight',
    label: 'Wheel Straight (A-5)',
    verdict: '6-High Straight Beats Wheel (A-2-3-4-5)',
    explanation: 'In A-2-3-4-5, the Ace plays low as a 1, making it a 5-high Straight - the lowest possible Straight.',
  },
  {
    id: 'full-house-trips',
    label: 'Full House Tiebreak',
    verdict: 'Higher Three-Of-A-Kind Wins First',
    explanation: 'K-K-K-2-2 beats Q-Q-Q-A-A every time. The pair only matters if both players hold the exact same trips.',
  },
];

const BOOKMARK_TYPE_LABELS = {
  takeaway: 'Key Takeaway',
  trap: 'Beginner Trap',
  proTip: 'Winning Habit',
};

const PRINT_CSS = `
@media print {
  body * {
    visibility: hidden !important;
  }
  .sp-cheat-sheet-panel,
  .sp-cheat-sheet-panel * {
    visibility: visible !important;
  }
  .sp-cheat-sheet-backdrop {
    position: static !important;
    background: #FFFFFF !important;
  }
  .sp-cheat-sheet-panel {
    position: fixed !important;
    inset: 0 !important;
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
      if (e.key === 'Escape') onClose?.();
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

  function handlePrintReference() {
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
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
  const minStack = shortPotPlayer.stack;
  const midStack = midPotPlayer.stack;
  const maxStack = deepPotPlayer.stack;
  const mainPot = minStack * 3;
  const sidePot1 = (midStack - minStack) * 2;
  const uncalledReturned = maxStack - midStack;
  const totalCommitted = safeA + safeB + safeC;
  const totalAccounted = mainPot + sidePot1 + uncalledReturned;
  const isPotConserved = totalAccounted === totalCommitted;

  return (
    <div
      className="sp-cheat-sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Poker Pocket Cheat Sheet"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1200,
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

      <div
        className="sp-cheat-sheet-panel"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
        style={{
          width: 'min(560px, 100vw)',
          height: '100%',
          background: '#0B1220',
          borderLeft: '1px solid rgba(0, 212, 255, 0.25)',
          display: 'flex',
          flexDirection: 'column',
          color: '#F1F5F9',
        }}
      >
        <div
          style={{
            padding: '14px 18px',
            borderBottom: '1px solid rgba(148, 163, 184, 0.16)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <BookMarked size={18} color="#00D4FF" aria-hidden="true" />
            <strong style={{ fontSize: 16 }}>Pocket Reference Cheat Sheet</strong>
          </div>
          <div className="sp-no-print" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              onClick={handlePrintReference}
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
              <span>Print Pocket Reference</span>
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
                      <code style={{ fontSize: 12, color: '#00D4FF', fontWeight: 700 }}>{h.example}</code>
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

          {tab === 'positions' && (
            <div style={{ display: 'grid', gap: 12 }}>
              <div style={{ padding: 12, borderRadius: 8, background: 'rgba(0,212,255,0.08)', border: '1px solid rgba(0,212,255,0.25)' }}>
                <strong style={{ fontSize: 13, color: '#00D4FF' }}>Action Order Shift (Crucial!)</strong>
                <p style={{ margin: '6px 0 0', fontSize: 13, color: '#CBD5E1', lineHeight: 1.5 }}>
                  <strong>Preflop:</strong> Starts Immediately Left Of The Big Blind (<strong>UTG</strong>) And Ends With The Big Blind.<br />
                  <strong>Postflop (Flop/Turn/River):</strong> Starts Immediately Left Of The Dealer Button (<strong>SB</strong>) And Ends With The <strong>Button (BTN)</strong>.
                </p>
              </div>
              {[
                { seat: 'UTG (Under The Gun)', open: 'About 15%', note: 'First to act preflop. Play tightest - premiums, strong pairs & top broadways.' },
                { seat: 'HJ / MP (Hijack / Middle)', open: 'About 20-24%', note: 'Add suited broadways, medium pairs & top suited connectors.' },
                { seat: 'CO (Cutoff)', open: 'About 28%', note: 'Second-best seat. Only the Button has position on you.' },
                { seat: 'BTN (Dealer Button)', open: 'About 42%+', note: 'Most profitable seat at the table - acts LAST on Flop, Turn & River.' },
                { seat: 'SB (Small Blind)', open: 'Raise Or Fold', note: 'Worst postflop seat (acts first every street). Avoid weak limping.' },
                { seat: 'BB (Big Blind)', open: 'Defend Wide', note: 'Already invested 1BB and closes preflop action - good pot odds to defend.' },
              ].map((row) => (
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
                      <code style={{ fontSize: 12, color: '#38BDF8', fontWeight: 700 }}>{h.example}</code>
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
                      Eligible: All 3 Players ({shortPotPlayer.label}, {midPotPlayer.label}, {deepPotPlayer.label}) - {minStack} X 3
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
                      Eligible: Top 2 Stacks ({midPotPlayer.label}, {deepPotPlayer.label}) - ({midStack} - {minStack}) X 2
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
                      {uncalledReturned > 0
                        ? `Returned To Deepest Stack (${deepPotPlayer.label}) - ${maxStack} - ${midStack}`
                        : `Returned To Deepest Stack (${deepPotPlayer.label}) - 0 Uncalled`}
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
}
