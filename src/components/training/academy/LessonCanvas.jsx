/**
 * LessonCanvas.jsx
 * ===========================================================================
 * Renders a complete Zero-To-Hero micro-lesson with:
 *   - Real custom deck visuals via Card.tsx
 *   - Real chip denomination visuals via Chip.tsx
 *   - Responsive 6-Max / 9-Max SVG Oval Poker Table diagrams
 *   - Contextual interactive sandboxes across all 5 Phases (13 inline widgets)
 *   - Live math boxes (computed by pokerMath.js)
 *   - Clickable inline Lingo popovers (reading academy/lingo.js & /glossary)
 *   - In-lesson bookmarks ("Save To My Study Sheet") & personal 1-sentence takeaways
 *   - Hands-free Web Speech Audio Narrator with 0.85x / 1.0x / 1.25x speed toggle
 *   - Reading Comfort Toggle ("Large / High-Contrast Mode")
 *   - Myth-Buster card, Beginner Trap alert, Winning Habit box
 *   - Ungraded inline Quick Comprehension Check
 * ===========================================================================
 */

import React, { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  CheckCircle2,
  Compass,
  ExternalLink,
  Eye,
  Gamepad2,
  Headphones,
  HelpCircle,
  Lightbulb,
  PenLine,
  Save,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  Wallet,
} from 'lucide-react';
import Card from '../Card';
import Chip from '../Chip';
import AcademyWidgetErrorBoundary from './AcademyWidgetErrorBoundary';
import {
  getLessonFontScale,
  getSuitPalette,
  useAcademyPrefs,
} from '../../../lib/academy/academyPrefs';
import { hydrateAcademyStudyNotes, persistAcademyStudyNotes } from '../../../lib/academy/studyNotesSync';
import { recordAcademyFunnelEvent } from '../../../lib/academy/academyTelemetry';
import { resolveLessonAudioUrl } from '../../../lib/academy/masteryIntelligence';
import { authedFetch, getAccessToken } from '../../../lib/authUtils';
import { trainingSounds } from '../../../utils/trainingSounds';
import { useHaptics } from '../../../hooks/useHaptics';
import { countLabel } from '../../../lib/format/countLabel.mjs';

const SvgOvalPokerTable = dynamic(
  () => import('./AcademyInlineWidgets').then((m) => m.SvgOvalPokerTable),
  { ssr: false }
);
const InlineHandRankingsExplorer = dynamic(
  () => import('./AcademyInlineWidgets').then((m) => m.InlineHandRankingsExplorer),
  { ssr: false }
);
const InlineBetSizingSimulator = dynamic(
  () => import('./AcademyInlineWidgets').then((m) => m.InlineBetSizingSimulator),
  { ssr: false }
);
const InlinePositionRangeHeatStrip = dynamic(
  () => import('./AcademyInlineWidgets').then((m) => m.InlinePositionRangeHeatStrip),
  { ssr: false }
);
const InlineVerbalActionSimulator = dynamic(
  () => import('./AcademyInlineWidgets').then((m) => m.InlineVerbalActionSimulator),
  { ssr: false }
);
const InlineFirstCasinoWalkthrough = dynamic(
  () => import('./AcademyInlineWidgets').then((m) => m.InlineFirstCasinoWalkthrough),
  { ssr: false }
);
const InlineMatchupVisualizer = dynamic(
  () => import('./AcademyInlineWidgets').then((m) => m.InlineMatchupVisualizer),
  { ssr: false }
);
const InlinePotOddsSandbox = dynamic(
  () => import('./AcademyInlineWidgets').then((m) => m.InlinePotOddsSandbox),
  { ssr: false }
);
const InlineBoardTextureClassifier = dynamic(
  () => import('./AcademyInlineWidgets').then((m) => m.InlineBoardTextureClassifier),
  { ssr: false }
);
const InlineTurnRiverDecisionTree = dynamic(
  () => import('./AcademyInlineWidgets').then((m) => m.InlineTurnRiverDecisionTree),
  { ssr: false }
);
const InlineExploitAndPloWidget = dynamic(
  () => import('./AcademyInlineWidgets').then((m) => m.InlineExploitAndPloWidget),
  { ssr: false }
);
const InlineTiltResetTimer = dynamic(
  () => import('./AcademyInlineWidgets').then((m) => m.InlineTiltResetTimer),
  { ssr: false }
);
const InlineVarianceSimulator = dynamic(
  () => import('./AcademyInlineWidgets').then((m) => m.InlineVarianceSimulator),
  { ssr: false }
);
const InlineMttPushFoldWidget = dynamic(
  () => import('./AcademyInlineWidgets').then((m) => m.InlineMttPushFoldWidget),
  { ssr: false }
);
const InlineDeckAndChipsExplorer = dynamic(
  () => import('./AcademyPhaseFinalWidgets').then((m) => m.InlineDeckAndChipsExplorer),
  { ssr: false }
);
const InlineTableTalkTranslator = dynamic(
  () => import('./AcademyPhaseFinalWidgets').then((m) => m.InlineTableTalkTranslator),
  { ssr: false }
);
const InlineEtiquetteMeter = dynamic(
  () => import('./AcademyPhaseFinalWidgets').then((m) => m.InlineEtiquetteMeter),
  { ssr: false }
);
const InlineFacingRaiseMatrix = dynamic(
  () => import('./AcademyPhaseFinalWidgets').then((m) => m.InlineFacingRaiseMatrix),
  { ssr: false }
);

function escapeRegexChars(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildInlineLingoMatcher(lingoList = []) {
  const phraseMap = new Map();
  for (const item of lingoList) {
    if (!item?.term || !item?.slug) continue;
    const base = item.term.replace(/\s*\([^)]*\)/g, '').trim();
    const candidates = base.includes('/') || base.includes('&') ? [] : [base];
    for (const raw of candidates) {
      const clean = raw.trim();
      if (clean.length < 4) continue;
      const key = clean.toLowerCase();
      if (!phraseMap.has(key)) {
        phraseMap.set(key, item);
      }
    }
  }
  const phrases = Array.from(phraseMap.keys()).sort((a, b) => b.length - a.length);
  if (phrases.length === 0) return { phraseMap, regex: null };
  const pattern = `(?<![A-Za-z0-9-])(${phrases.map(escapeRegexChars).join('|')})(?![A-Za-z0-9-])`;
  return { phraseMap, regex: new RegExp(pattern, 'gi') };
}

let cachedLingoModule = null;
let cachedLingoMatcher = null;
let lingoLoadPromise = null;

function loadAcademyLingoLazy() {
  if (cachedLingoModule) return Promise.resolve(cachedLingoModule);
  if (!lingoLoadPromise) {
    lingoLoadPromise = Promise.all([
      import('../../../content/academy/lingo'),
      import('../../../content/academy/lingoBilingual').catch(() => null),
    ])
      .then(([mod, bilingualMod]) => {
        cachedLingoModule = {
          ...(mod || {}),
          getBilingualLingo: bilingualMod?.getBilingualLingo || null,
          langMeta: bilingualMod?.ACADEMY_LANG_META || null,
        };
        cachedLingoMatcher = buildInlineLingoMatcher(mod?.ACADEMY_LINGO || []);
        return cachedLingoModule;
      })
      .catch(() => null);
  }
  return lingoLoadPromise;
}

function tokenizeParagraphWithLingo(text, matcher, maxMatches = 3) {
  if (typeof text !== 'string' || !text || !matcher?.regex) {
    return [{ type: 'text', value: text || '' }];
  }
  const tokens = [];
  const seenSlugs = new Set();
  let lastIndex = 0;
  let matchCount = 0;

  matcher.regex.lastIndex = 0;
  let match = matcher.regex.exec(text);
  while (match && matchCount < maxMatches) {
    const matchedText = match[0];
    const item = matcher.phraseMap.get(matchedText.toLowerCase());
    if (item && !seenSlugs.has(item.slug)) {
      if (match.index > lastIndex) {
        tokens.push({ type: 'text', value: text.slice(lastIndex, match.index) });
      }
      tokens.push({ type: 'lingo', label: matchedText, item });
      seenSlugs.add(item.slug);
      lastIndex = match.index + matchedText.length;
      matchCount += 1;
    }
    match = matcher.regex.exec(text);
  }

  if (lastIndex < text.length) {
    tokens.push({ type: 'text', value: text.slice(lastIndex) });
  }
  return tokens.length > 0 ? tokens : [{ type: 'text', value: text }];
}

const INLINE_CARD_REGEX = /(?<![A-Za-z0-9])(10|[AKQJT2-9])([♠♥♦♣])/g;
const SUIT_ARIA_NAMES = Object.freeze({
  '♠': 'Spades',
  '♥': 'Hearts',
  '♦': 'Diamonds',
  '♣': 'Clubs',
});
const DECK_PREVIEW_SUITS = ['♠', '♥', '♦', '♣'];
const FONT_SIZE_OPTIONS = [
  { id: 'sm', label: 'A-', ariaLabel: 'Small Lesson Text Size' },
  { id: 'md', label: 'A', ariaLabel: 'Default Lesson Text Size' },
  { id: 'lg', label: 'A+', ariaLabel: 'Large Lesson Text Size' },
];

function renderTextWithCardPills(text, fourColorDeck, keyPrefix = 'txt') {
  if (typeof text !== 'string' || !text) return text;
  if (!/[♠♥♦♣]/.test(text)) return text;

  const nodes = [];
  let lastIndex = 0;
  let partIdx = 0;
  INLINE_CARD_REGEX.lastIndex = 0;
  let match = INLINE_CARD_REGEX.exec(text);

  while (match) {
    if (match.index > lastIndex) {
      nodes.push(
        <React.Fragment key={`${keyPrefix}-t-${partIdx}`}>
          {text.slice(lastIndex, match.index)}
        </React.Fragment>
      );
      partIdx += 1;
    }
    const rank = match[1];
    const suit = match[2];
    const palette = getSuitPalette(suit, fourColorDeck, false);
    const rankWord = rank === 'T' ? '10' : rank;
    nodes.push(
      <span
        key={`${keyPrefix}-c-${partIdx}`}
        aria-label={`${rankWord} of ${SUIT_ARIA_NAMES[suit] || 'Suit'}`}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 1,
          padding: '0 5px',
          margin: '0 1px',
          borderRadius: 4,
          background: palette.bg,
          border: `1px solid ${palette.border}`,
          color: palette.fg,
          fontWeight: 800,
          fontSize: '0.92em',
          lineHeight: 1.25,
          fontVariantNumeric: 'tabular-nums',
          verticalAlign: 'baseline',
          whiteSpace: 'nowrap',
        }}
      >
        <span>{rank}</span>
        <span aria-hidden="true">{palette.symbol}</span>
      </span>
    );
    partIdx += 1;
    lastIndex = match.index + match[0].length;
    match = INLINE_CARD_REGEX.exec(text);
  }

  if (nodes.length === 0) return text;
  if (lastIndex < text.length) {
    nodes.push(
      <React.Fragment key={`${keyPrefix}-t-end`}>
        {text.slice(lastIndex)}
      </React.Fragment>
    );
  }
  return nodes;
}

function deriveCourseIdFromLessonId(lessonId) {
  if (typeof lessonId !== 'string' || !lessonId.startsWith('lesson-')) return '';
  const parts = lessonId.split('-');
  if (parts.length >= 3 && parts[1] && parts[2]) {
    return `course-${parts[1]}-${parts[2]}`;
  }
  return '';
}

function derivePhaseIdFromLessonId(lessonId) {
  if (typeof lessonId !== 'string' || !lessonId.startsWith('lesson-')) return '';
  const parts = lessonId.split('-');
  if (parts.length >= 2 && parts[1]) {
    return `phase-${parts[1]}`;
  }
  return '';
}

const BOOKMARKS_KEY = 'sp_academy_bookmarks_v1';
const LESSON_NOTES_KEY = 'sp_academy_lesson_notes_v1';
const READING_COMFORT_KEY = 'sp_academy_reading_comfort_v1';
const SPEECH_SPEED_OPTIONS = [
  { rate: 0.85, label: '0.85x' },
  { rate: 1.0, label: '1.0x' },
  { rate: 1.25, label: '1.25x' },
];

function readBookmarksSafe() {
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

function writeBookmarksSafe(items) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(items));
    window.dispatchEvent(new Event('sp-academy-bookmarks-updated'));
  } catch {}
}

function readLessonNotesSafe() {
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

function writeLessonNotesSafe(items) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LESSON_NOTES_KEY, JSON.stringify(items));
    window.dispatchEvent(new Event('sp-academy-bookmarks-updated'));
  } catch {}
}

function parseCardCode(code) {
  if (!code || typeof code !== 'string') return { rank: 'A', suit: 's' };
  const trimmed = code.trim();
  if (trimmed.length === 3 && trimmed.startsWith('10')) {
    return { rank: 'T', suit: trimmed[2].toLowerCase() };
  }
  return { rank: trimmed[0].toUpperCase(), suit: trimmed[1]?.toLowerCase() || 's' };
}

function CardRow({ codes = [], label }) {
  if (!codes || codes.length === 0) return null;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {label && (
        <span style={{ fontSize: 12, fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
          {label}
        </span>
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {codes.map((code, idx) => {
          const { rank, suit } = parseCardCode(code);
          return <Card key={`${code}-${idx}`} rank={rank} suit={suit} size="small" animate="none" />;
        })}
      </div>
    </div>
  );
}

function buildTableHighlightProps(tableHighlight) {
  const rawSeats = Array.isArray(tableHighlight?.seats) ? tableHighlight.seats : [];
  const rawActive = Array.isArray(tableHighlight?.active) ? tableHighlight.active : [];
  const isPostflop =
    (rawSeats[0] === 'SB' && rawSeats[1] === 'BB') ||
    /postflop/i.test(tableHighlight?.note || '') ||
    /postflop/i.test(tableHighlight?.label || '');
  const hasSubsetOnly = rawActive.length === 0 && rawSeats.length > 0 && rawSeats.length < 6;
  const isNineMax = rawSeats.some((s) => ['UTG+1', 'UTG+2', 'LJ'].includes(s));

  let seats = rawSeats;
  if (hasSubsetOnly) {
    if (isNineMax) {
      seats = ['UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
    } else if (rawSeats.includes('MP')) {
      seats = ['UTG', 'MP', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
    } else {
      seats = ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
    }
  }

  const highlightSeats = rawActive.length > 0 ? rawActive : rawSeats;

  return {
    seats,
    highlightSeats,
    buttonSeat: 'BTN',
    activeSeat: highlightSeats[0] || null,
    caption: tableHighlight?.note || '',
    label: tableHighlight?.label || '',
    showPostflopArrows: isPostflop,
  };
}

export default function LessonCanvas({
  lesson,
  lessonMeta = null,
  course = null,
  playlistMode = false,
  onTogglePlaylistMode,
  onRequestNextLesson,
  onRequestPrevLesson,
  hasNextLesson = false,
  hasPrevLesson = false,
}) {
  const haptic = useHaptics();
  const [prefs, updatePrefs] = useAcademyPrefs();
  const [lingoState, setLingoState] = useState(() =>
    cachedLingoModule
      ? {
          matcher: cachedLingoMatcher || { phraseMap: new Map(), regex: null },
          getLingoBySlug: cachedLingoModule.getLingoBySlug || null,
          getBilingualLingo: cachedLingoModule.getBilingualLingo || null,
          langMeta: cachedLingoModule.langMeta || null,
        }
      : {
          matcher: { phraseMap: new Map(), regex: null },
          getLingoBySlug: null,
          getBilingualLingo: null,
          langMeta: null,
        }
  );
  const [selectedQuickIdx, setSelectedQuickIdx] = useState(null);
  const [activeLingo, setActiveLingo] = useState(null);
  const [inlineLingoPopover, setInlineLingoPopover] = useState(null);
  const [speaking, setSpeaking] = useState(false);
  const [speechRate, setSpeechRate] = useState(1.0);
  const [speechSupported, setSpeechSupported] = useState(false);
  const [htmlAudioSupported, setHtmlAudioSupported] = useState(false);
  const [localPlaylistMode, setLocalPlaylistMode] = useState(Boolean(playlistMode));
  const [bookmarks, setBookmarks] = useState([]);
  const [lessonNotes, setLessonNotes] = useState([]);
  const [noteDraft, setNoteDraft] = useState('');
  const [noteSavedNotice, setNoteSavedNotice] = useState(false);
  const [readingComfort, setReadingComfort] = useState(false);
  const resolvedLessonId = String(lessonMeta?.id || lesson?.id || '');
  const speechSeqRef = useRef(0);
  const audioElRef = useRef(null);
  const audioLessonIdRef = useRef('');
  const activeLessonIdRef = useRef(resolvedLessonId);
  const hadSavedNoteRef = useRef(false);
  const prevSavedNoteTextRef = useRef('');

  const isPlaylistControlled = typeof onTogglePlaylistMode === 'function';
  const activePlaylistMode = isPlaylistControlled ? Boolean(playlistMode) : localPlaylistMode;
  const playlistModeRef = useRef(activePlaylistMode);
  const hasNextLessonRef = useRef(Boolean(hasNextLesson));
  const hasPrevLessonRef = useRef(Boolean(hasPrevLesson));
  const onRequestNextLessonRef = useRef(onRequestNextLesson);
  const onRequestPrevLessonRef = useRef(onRequestPrevLesson);
  const speechRateRef = useRef(speechRate);
  const startSpeechRef = useRef(null);
  const stopSpeechRef = useRef(null);
  const pauseAudioRef = useRef(null);
  const lastAutoPlayedLessonRef = useRef('');

  playlistModeRef.current = activePlaylistMode;
  hasNextLessonRef.current = Boolean(hasNextLesson);
  hasPrevLessonRef.current = Boolean(hasPrevLesson);
  onRequestNextLessonRef.current = onRequestNextLesson;
  onRequestPrevLessonRef.current = onRequestPrevLesson;
  speechRateRef.current = speechRate;

  const studioAudioUrl = resolveLessonAudioUrl(resolvedLessonId);
  const canPlayAudio = speechSupported || (Boolean(studioAudioUrl) && htmlAudioSupported);

  function cleanupHtmlAudio() {
    const el = audioElRef.current;
    if (!el) return;
    try {
      el.onended = null;
      el.onerror = null;
      el.pause();
      if (typeof el.removeAttribute === 'function') {
        el.removeAttribute('src');
      }
      el.src = '';
    } catch {}
    audioElRef.current = null;
    audioLessonIdRef.current = '';
  }

  useEffect(() => {
    let active = true;
    if (cachedLingoModule) return undefined;
    loadAcademyLingoLazy().then((mod) => {
      if (!active || !mod) return;
      setLingoState({
        matcher: cachedLingoMatcher || { phraseMap: new Map(), regex: null },
        getLingoBySlug: mod.getLingoBySlug || null,
        getBilingualLingo: mod.getBilingualLingo || null,
        langMeta: mod.langMeta || null,
      });
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    try {
      setSpeechSupported(
        typeof window !== 'undefined' &&
          'speechSynthesis' in window &&
          Boolean(window.speechSynthesis) &&
          typeof window.SpeechSynthesisUtterance !== 'undefined'
      );
      setHtmlAudioSupported(typeof window !== 'undefined' && typeof window.Audio === 'function');
    } catch {
      setSpeechSupported(false);
      setHtmlAudioSupported(false);
    }
    const initialNotes = readLessonNotesSafe();
    setBookmarks(readBookmarksSafe());
    setLessonNotes(initialNotes);
    const initialMatch = initialNotes.find((item) => item.lessonId === activeLessonIdRef.current);
    hadSavedNoteRef.current = Boolean(initialMatch);
    prevSavedNoteTextRef.current = initialMatch?.text || '';
    if (typeof window !== 'undefined') {
      try {
        setReadingComfort(window.localStorage.getItem(READING_COMFORT_KEY) === '1');
      } catch {}
    }
    hydrateAcademyStudyNotes({
      authedFetchFn: authedFetch,
      getAccessTokenFn: getAccessToken,
    })
      .then((res) => {
        if (cancelled || !res?.synced) return;
        setBookmarks(res.bookmarks);
        setLessonNotes(res.notes);
        const currentLid = activeLessonIdRef.current;
        const syncedNote = res.notes.find((item) => item.lessonId === currentLid);
        if (syncedNote?.text) {
          hadSavedNoteRef.current = true;
          prevSavedNoteTextRef.current = syncedNote.text;
          setNoteDraft((prev) => (prev ? prev : syncedNote.text));
        }
      })
      .catch(() => {});

    const syncBookmarks = () => {
      const nextBookmarks = readBookmarksSafe();
      const nextNotes = readLessonNotesSafe();
      setBookmarks(nextBookmarks);
      setLessonNotes(nextNotes);
      const currentLid = activeLessonIdRef.current;
      if (!currentLid) return;
      const matchingNote = nextNotes.find((item) => item.lessonId === currentLid);
      if (!matchingNote) {
        if (hadSavedNoteRef.current) {
          hadSavedNoteRef.current = false;
          prevSavedNoteTextRef.current = '';
          setNoteDraft('');
          setNoteSavedNotice(false);
        }
      } else {
        const previousSavedText = prevSavedNoteTextRef.current;
        hadSavedNoteRef.current = true;
        prevSavedNoteTextRef.current = matchingNote.text;
        setNoteDraft((prev) => (prev === '' || prev === previousSavedText ? matchingNote.text : prev));
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('sp-academy-bookmarks-updated', syncBookmarks);
      window.addEventListener('storage', syncBookmarks);
      return () => {
        cancelled = true;
        window.removeEventListener('sp-academy-bookmarks-updated', syncBookmarks);
        window.removeEventListener('storage', syncBookmarks);
      };
    }
    return () => {
      cancelled = true;
    };
  }, []);

  // Reset per-lesson interactive state & stop narration cleanly whenever lesson changes
  useEffect(() => {
    setSelectedQuickIdx(null);
    setActiveLingo(null);
    setInlineLingoPopover(null);
    speechSeqRef.current += 1;
    setSpeaking(false);
    setNoteSavedNotice(false);
    const currentLid = resolvedLessonId;
    activeLessonIdRef.current = currentLid;
    const existing = readLessonNotesSafe().find((item) => item.lessonId === currentLid);
    hadSavedNoteRef.current = Boolean(existing);
    prevSavedNoteTextRef.current = existing?.text || '';
    setNoteDraft(existing?.text || '');
    cleanupHtmlAudio();
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    } catch {}
    return () => {
      speechSeqRef.current += 1;
      cleanupHtmlAudio();
      try {
        if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis) {
          window.speechSynthesis.cancel();
        }
      } catch {}
    };
  }, [resolvedLessonId, lesson?.headline]);

  useEffect(() => {
    const lid = resolvedLessonId;
    if (!lid) return;
    const phaseId = course?.phaseId || derivePhaseIdFromLessonId(lid);
    const courseId = course?.id || deriveCourseIdFromLessonId(lid);
    recordAcademyFunnelEvent({
      eventType: 'lesson_view',
      phaseId,
      courseId,
      lessonId: lid,
    });
  }, [resolvedLessonId, course?.id, course?.phaseId]);

  // Auto-start reading the next lesson aloud when Hands-Free Audio Course Playlist Mode is active
  useEffect(() => {
    const currentLid = resolvedLessonId;
    if (!activePlaylistMode) {
      lastAutoPlayedLessonRef.current = '';
      return undefined;
    }
    if (!canPlayAudio || !currentLid || lastAutoPlayedLessonRef.current === currentLid) {
      return undefined;
    }
    lastAutoPlayedLessonRef.current = currentLid;
    const timerId =
      typeof window !== 'undefined'
        ? window.setTimeout(() => {
            if (playlistModeRef.current && activeLessonIdRef.current === currentLid) {
              startSpeechRef.current?.(speechRateRef.current);
            }
          }, 120)
        : null;
    return () => {
      if (timerId !== null && typeof window !== 'undefined') {
        window.clearTimeout(timerId);
      }
    };
  }, [resolvedLessonId, activePlaylistMode, canPlayAudio]);

  // Wire OS Lock-Screen / CarPlay / Bluetooth Media Session metadata & transport controls
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !navigator.mediaSession) {
      return undefined;
    }
    const ms = navigator.mediaSession;
    try {
      if (typeof window !== 'undefined' && typeof window.MediaMetadata === 'function') {
        ms.metadata = new window.MediaMetadata({
          title: lesson?.headline || lessonMeta?.title || 'Poker Academy Lesson',
          artist: 'Smarter.Poker Zero-To-Hero Academy',
          album: course?.title || 'Zero-To-Hero Poker Academy',
        });
      }
      ms.playbackState = speaking ? 'playing' : 'paused';
      ms.setActionHandler('play', () => {
        startSpeechRef.current?.(speechRateRef.current);
      });
      ms.setActionHandler('pause', () => {
        pauseAudioRef.current?.();
      });
      ms.setActionHandler(
        'previoustrack',
        hasPrevLessonRef.current ? () => onRequestPrevLessonRef.current?.() : null
      );
      ms.setActionHandler(
        'nexttrack',
        hasNextLessonRef.current ? () => onRequestNextLessonRef.current?.() : null
      );
    } catch {
      // Ignore browser MediaSession restrictions gracefully
    }
    return () => {
      try {
        ms.setActionHandler('play', null);
        ms.setActionHandler('pause', null);
        ms.setActionHandler('previoustrack', null);
        ms.setActionHandler('nexttrack', null);
      } catch {
        // Ignore cleanup errors
      }
    };
  }, [resolvedLessonId, lesson?.headline, lessonMeta?.title, course?.title, speaking, hasNextLesson, hasPrevLesson]);

  if (!lesson) return null;

  const lessonId = resolvedLessonId;
  const effectiveCourseId = course?.id || deriveCourseIdFromLessonId(lessonId);
  const fourColorDeck = Boolean(prefs.fourColorDeck);
  const lingoLang = prefs?.lingoLang === 'es' || prefs?.lingoLang === 'pt' ? prefs.lingoLang : 'en';
  const fontScale = getLessonFontScale(prefs.fontSize);
  const fontBump = readingComfort ? 2.5 : 0;
  const fontOffset = (fontScale.body - 15) + fontBump;
  const bodyLineHeight = readingComfort ? Math.max(1.75, fontScale.lineHeight) : fontScale.lineHeight;
  const primaryTextColor = readingComfort ? '#FFFFFF' : '#E2E8F0';
  const secondaryTextColor = readingComfort ? '#FFFFFF' : '#CBD5E1';
  const cardSurfaceBg = readingComfort ? '#040D18' : 'rgba(15, 23, 42, 0.72)';
  const bannerSurfaceBg = readingComfort ? '#040D18' : 'rgba(0, 212, 255, 0.08)';

  function handleToggleFourColorDeck() {
    const nextPrefs = updatePrefs({ fourColorDeck: !fourColorDeck });
    persistAcademyStudyNotes({
      prefs: nextPrefs,
      authedFetchFn: authedFetch,
      getAccessTokenFn: getAccessToken,
    }).catch(() => {});
  }

  function handleSelectFontSize(nextSize) {
    const nextPrefs = updatePrefs({ fontSize: nextSize });
    persistAcademyStudyNotes({
      prefs: nextPrefs,
      authedFetchFn: authedFetch,
      getAccessTokenFn: getAccessToken,
    }).catch(() => {});
  }

  function handleToggleReadingComfort() {
    setReadingComfort((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(READING_COMFORT_KEY, next ? '1' : '0');
        } catch {}
      }
      return next;
    });
  }

  function isBookmarked(type) {
    const bookmarkId = `${lessonId}::${type}`;
    return bookmarks.some((item) => item.id === bookmarkId);
  }

  function handleToggleBookmark(type, text) {
    if (!text) return;
    const bookmarkId = `${lessonId}::${type}`;
    const current = readBookmarksSafe();
    const exists = current.some((item) => item.id === bookmarkId);
    let updated;
    if (exists) {
      updated = current.filter((item) => item.id !== bookmarkId);
    } else {
      updated = [
        {
          id: bookmarkId,
          lessonId,
          headline: lesson.headline || 'Academy Lesson',
          type,
          text,
          savedAt: Date.now(),
        },
        ...current,
      ];
    }
    writeBookmarksSafe(updated);
    setBookmarks(updated);
    persistAcademyStudyNotes({
      bookmarks: updated,
      notes: readLessonNotesSafe(),
      authedFetchFn: authedFetch,
      getAccessTokenFn: getAccessToken,
    }).catch(() => {});
  }

  function buildLessonSpeechText() {
    const parts = [lesson.headline, lesson.summary];
    for (const sec of lesson.sections || []) {
      if (sec.heading) parts.push(sec.heading);
      if (Array.isArray(sec.paragraphs)) parts.push(...sec.paragraphs);
      if (Array.isArray(sec.bullets)) parts.push(...sec.bullets);
    }
    if (lesson.mythBuster) {
      parts.push(`Myth Buster. Myth: ${lesson.mythBuster.myth}. Truth: ${lesson.mythBuster.truth}.`);
    }
    if (lesson.beginnerTrap) parts.push(`Beginner Trap: ${lesson.beginnerTrap}`);
    if (lesson.proTip) parts.push(`Winning Habit: ${lesson.proTip}`);
    return parts.filter(Boolean).join('. ');
  }

  function stopSpeech() {
    speechSeqRef.current += 1;
    cleanupHtmlAudio();
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis?.cancel();
      }
    } catch {}
    setSpeaking(false);
  }

  function pauseAudio() {
    const activeAudio = audioElRef.current;
    if (activeAudio && !activeAudio.paused && !activeAudio.ended) {
      try {
        activeAudio.pause();
        setSpeaking(false);
        return;
      } catch {
        // Fall through to full stop
      }
    }
    stopSpeech();
  }

  function startWebSpeechPlayback(expectedSeq, rateValue) {
    if (expectedSeq !== speechSeqRef.current) return;
    if (!speechSupported || typeof window === 'undefined') {
      setSpeaking(false);
      return;
    }
    try {
      const synth = window.speechSynthesis;
      if (!synth) {
        setSpeaking(false);
        return;
      }
      synth.cancel();
      const utterance = new SpeechSynthesisUtterance(buildLessonSpeechText());
      utterance.rate = rateValue;
      utterance.onend = () => {
        if (expectedSeq === speechSeqRef.current) {
          setSpeaking(false);
          if (playlistModeRef.current && hasNextLessonRef.current) {
            onRequestNextLessonRef.current?.();
          }
        }
      };
      utterance.onerror = () => {
        if (expectedSeq === speechSeqRef.current) setSpeaking(false);
      };
      setSpeaking(true);
      synth.speak(utterance);
    } catch {
      if (expectedSeq === speechSeqRef.current) setSpeaking(false);
    }
  }

  function startSpeechWithRate(rateValue) {
    if (!canPlayAudio || typeof window === 'undefined') return;

    // Resume an already-loaded paused studio/neural audio track for this exact lesson
    const existingAudio = audioElRef.current;
    if (
      existingAudio &&
      audioLessonIdRef.current === lessonId &&
      existingAudio.paused &&
      !existingAudio.ended
    ) {
      const seq = speechSeqRef.current;
      try {
        existingAudio.playbackRate = rateValue;
        setSpeaking(true);
        const resumePromise = existingAudio.play();
        if (resumePromise && typeof resumePromise.catch === 'function') {
          resumePromise.catch(() => {
            if (seq !== speechSeqRef.current) return;
            cleanupHtmlAudio();
            startWebSpeechPlayback(seq, speechRateRef.current);
          });
        }
        return;
      } catch {
        cleanupHtmlAudio();
      }
    }

    speechSeqRef.current += 1;
    const seq = speechSeqRef.current;
    cleanupHtmlAudio();
    try {
      if ('speechSynthesis' in window && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    } catch {}

    const resolvedTrackUrl = resolveLessonAudioUrl(lessonId);
    if (resolvedTrackUrl && typeof window.Audio === 'function') {
      let fellBack = false;
      const fallbackToWebSpeech = () => {
        if (fellBack || seq !== speechSeqRef.current) return;
        fellBack = true;
        cleanupHtmlAudio();
        startWebSpeechPlayback(seq, speechRateRef.current);
      };

      try {
        const audio = new window.Audio(resolvedTrackUrl);
        audio.preload = 'auto';
        audio.playbackRate = rateValue;
        audioElRef.current = audio;
        audioLessonIdRef.current = lessonId;

        audio.onended = () => {
          if (seq !== speechSeqRef.current) return;
          cleanupHtmlAudio();
          setSpeaking(false);
          if (playlistModeRef.current && hasNextLessonRef.current) {
            onRequestNextLessonRef.current?.();
          }
        };
        audio.onerror = () => {
          fallbackToWebSpeech();
        };

        setSpeaking(true);
        const playPromise = audio.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {
            fallbackToWebSpeech();
          });
        }
        return;
      } catch {
        fallbackToWebSpeech();
        return;
      }
    }

    startWebSpeechPlayback(seq, rateValue);
  }

  startSpeechRef.current = startSpeechWithRate;
  stopSpeechRef.current = stopSpeech;
  pauseAudioRef.current = pauseAudio;

  function handleToggleSpeech() {
    if (!canPlayAudio || typeof window === 'undefined') return;
    if (speaking) {
      stopSpeech();
      return;
    }
    startSpeechWithRate(speechRate);
  }

  function handleToggleAudioPlaylist() {
    const nextEnabled = !activePlaylistMode;
    if (isPlaylistControlled) {
      onTogglePlaylistMode?.(nextEnabled);
    } else {
      setLocalPlaylistMode(nextEnabled);
    }
    if (nextEnabled) {
      lastAutoPlayedLessonRef.current = lessonId;
      if (!speaking) {
        startSpeechWithRate(speechRate);
      }
    } else {
      lastAutoPlayedLessonRef.current = '';
    }
  }

  function handleSelectSpeechRate(nextRate) {
    setSpeechRate(nextRate);
    speechRateRef.current = nextRate;
    if (speaking) {
      if (audioElRef.current && !audioElRef.current.paused) {
        try {
          audioElRef.current.playbackRate = nextRate;
          return;
        } catch {}
      }
      startSpeechWithRate(nextRate);
    }
  }

  const savedLessonNote = lessonNotes.find((item) => item.lessonId === lessonId) || null;

  function handleSaveLessonNote() {
    const trimmed = noteDraft.trim();
    if (!trimmed || !lessonId) return;
    const current = readLessonNotesSafe();
    const noteId = `note::${lessonId}`;
    const entry = {
      id: noteId,
      lessonId,
      headline: lesson.headline || 'Academy Lesson',
      text: trimmed,
      savedAt: Date.now(),
    };
    const updated = [entry, ...current.filter((item) => item.lessonId !== lessonId && item.id !== noteId)];
    hadSavedNoteRef.current = true;
    prevSavedNoteTextRef.current = trimmed;
    writeLessonNotesSafe(updated);
    setLessonNotes(updated);
    setNoteDraft(trimmed);
    setNoteSavedNotice(true);
    persistAcademyStudyNotes({
      bookmarks: readBookmarksSafe(),
      notes: updated,
      authedFetchFn: authedFetch,
      getAccessTokenFn: getAccessToken,
    }).catch(() => {});
  }

  function handleDeleteLessonNote() {
    if (!lessonId) return;
    const current = readLessonNotesSafe();
    const noteId = `note::${lessonId}`;
    const updated = current.filter((item) => item.lessonId !== lessonId && item.id !== noteId);
    hadSavedNoteRef.current = false;
    prevSavedNoteTextRef.current = '';
    writeLessonNotesSafe(updated);
    setLessonNotes(updated);
    setNoteDraft('');
    setNoteSavedNotice(false);
    persistAcademyStudyNotes({
      bookmarks: readBookmarksSafe(),
      notes: updated,
      authedFetchFn: authedFetch,
      getAccessTokenFn: getAccessToken,
    }).catch(() => {});
  }

  function handleSelectQuick(idx) {
    setSelectedQuickIdx(idx);
    const isRight = idx === lesson.quickCheck?.answerIndex;
    if (isRight) {
      trainingSounds.play('correct');
      haptic('success');
    } else {
      trainingSounds.play('incorrect');
      haptic('medium');
    }
  }

  const lingoItems = lingoState.getLingoBySlug
    ? (lesson.lingoSlugs || [])
        .map((slug) => lingoState.getLingoBySlug(slug))
        .filter(Boolean)
    : [];

  const trapSaved = isBookmarked('trap');
  const takeawaySaved = isBookmarked('takeaway');
  const proTipSaved = isBookmarked('proTip');
  const showBankrollBridge = effectiveCourseId === 'course-5-3';
  const showClubArenaBridge = lessonId === 'lesson-2-3-5' || lessonId === 'lesson-2-4-5';
  const showLiveRoomsBridge =
    (effectiveCourseId === 'course-2-3' || effectiveCourseId === 'course-2-4') && !showClubArenaBridge;

  return (
    <article style={{ display: 'grid', gap: 18 }}>
      {/* Answer-First Summary Banner + 4-Color Deck + Text Size + Hands-Free Audio Narrator */}
      <div
        style={{
          padding: '16px 18px',
          borderRadius: 8,
          background: bannerSurfaceBg,
          border: readingComfort ? '1px solid #00D4FF' : '1px solid rgba(0, 212, 255, 0.25)',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 8 }}>
          <div style={{ fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#00D4FF' }}>
            Core Takeaway · About {lesson.durationMin || 4} Min Read
          </div>

          <div
            role="toolbar"
            aria-label="Lesson Reading And Audio Controls"
            style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}
          >
            {/* 1-Tap 2-Color / 4-Color Deck Toggle */}
            <button
              type="button"
              onClick={handleToggleFourColorDeck}
              aria-pressed={fourColorDeck}
              aria-label={fourColorDeck ? 'Switch To 2-Color Deck' : 'Switch To 4-Color Deck'}
              style={{
                minHeight: 38,
                padding: '0 10px',
                borderRadius: 6,
                border: fourColorDeck ? '1px solid #00D4FF' : '1px solid rgba(148, 163, 184, 0.28)',
                background: fourColorDeck ? 'rgba(0, 212, 255, 0.18)' : 'rgba(6, 16, 31, 0.72)',
                color: fourColorDeck ? '#FFFFFF' : '#CBD5E1',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <span aria-hidden="true" style={{ display: 'inline-flex', alignItems: 'center', gap: 2, fontSize: 13 }}>
                {DECK_PREVIEW_SUITS.map((suit) => {
                  const pal = getSuitPalette(suit, fourColorDeck, false);
                  return (
                    <span key={suit} style={{ color: pal.fg, fontWeight: 900 }}>
                      {pal.symbol}
                    </span>
                  );
                })}
              </span>
              <span>{fourColorDeck ? '4-Color Deck' : '2-Color Deck'}</span>
            </button>

            {/* Reading Font Size A- / A / A+ */}
            <div
              role="group"
              aria-label="Lesson Text Size"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}
            >
              {FONT_SIZE_OPTIONS.map((opt) => {
                const active = prefs.fontSize === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleSelectFontSize(opt.id)}
                    aria-pressed={active}
                    aria-label={opt.ariaLabel}
                    style={{
                      minHeight: 38,
                      minWidth: 34,
                      padding: '0 8px',
                      borderRadius: 6,
                      border: active ? '1px solid #00D4FF' : '1px solid rgba(148, 163, 184, 0.25)',
                      background: active ? 'rgba(0, 212, 255, 0.18)' : 'rgba(6, 16, 31, 0.72)',
                      color: active ? '#00D4FF' : '#CBD5E1',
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

            <button
              type="button"
              onClick={handleToggleReadingComfort}
              aria-pressed={readingComfort}
              style={{
                minHeight: 38,
                padding: '0 12px',
                borderRadius: 6,
                border: readingComfort ? '1px solid #00D4FF' : '1px solid rgba(148, 163, 184, 0.28)',
                background: readingComfort ? 'rgba(0, 212, 255, 0.2)' : 'rgba(6, 16, 31, 0.72)',
                color: readingComfort ? '#FFFFFF' : '#CBD5E1',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Eye size={14} aria-hidden="true" />
              <span>{readingComfort ? 'High-Contrast On' : 'High-Contrast'}</span>
            </button>

            {canPlayAudio && (
              <>
                <button
                  type="button"
                  onClick={handleToggleSpeech}
                  aria-pressed={speaking}
                  style={{
                    minHeight: 38,
                    padding: '0 12px',
                    borderRadius: 6,
                    border: speaking ? '1px solid #4ADE80' : '1px solid rgba(0, 212, 255, 0.35)',
                    background: speaking ? 'rgba(74, 222, 128, 0.16)' : 'rgba(6, 16, 31, 0.72)',
                    color: speaking ? '#86EFAC' : '#E0F2FE',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  {speaking ? <Square size={12} aria-hidden="true" /> : <Volume2 size={14} aria-hidden="true" />}
                  <span>{speaking ? 'Stop Audio' : 'Listen To Lesson'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleToggleAudioPlaylist}
                  aria-pressed={activePlaylistMode}
                  title="Hands-Free Course Audio Playlist: Auto-Advance And Read The Next Lesson Aloud"
                  style={{
                    minHeight: 38,
                    padding: '0 12px',
                    borderRadius: 6,
                    border: activePlaylistMode
                      ? '1px solid #4ADE80'
                      : '1px solid rgba(56, 189, 248, 0.35)',
                    background: activePlaylistMode
                      ? 'rgba(74, 222, 128, 0.18)'
                      : 'rgba(6, 16, 31, 0.72)',
                    color: activePlaylistMode ? '#86EFAC' : '#BAE6FD',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <Headphones size={14} aria-hidden="true" />
                  <span>{activePlaylistMode ? 'Course Audio Playlist: On' : 'Course Audio Playlist'}</span>
                </button>
                <div
                  role="group"
                  aria-label="Audio Playback Speed"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                >
                  {SPEECH_SPEED_OPTIONS.map((opt) => {
                    const active = speechRate === opt.rate;
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => handleSelectSpeechRate(opt.rate)}
                        aria-pressed={active}
                        aria-label={`Set narration playback speed to ${opt.label}`}
                        style={{
                          minHeight: 38,
                          padding: '0 9px',
                          borderRadius: 6,
                          border: active ? '1px solid #00D4FF' : '1px solid rgba(148,163,184,0.25)',
                          background: active ? 'rgba(0, 212, 255, 0.18)' : 'rgba(6, 16, 31, 0.72)',
                          color: active ? '#00D4FF' : '#CBD5E1',
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
        <h2 style={{ margin: '0 0 8px', fontSize: readingComfort ? 'clamp(22px, 2.8vw, 27px)' : 'clamp(19px, 2.5vw, 24px)', fontWeight: 800, color: '#FFFFFF' }}>
          {lesson.headline}
        </h2>
        <p style={{ margin: 0, fontSize: fontScale.body + fontBump, lineHeight: bodyLineHeight, color: primaryTextColor }}>
          {renderTextWithCardPills(lesson.summary, fourColorDeck, 'summary')}
        </p>
        {lessonId && (
          <div
            style={{
              marginTop: 12,
              paddingTop: 12,
              borderTop: '1px solid rgba(0, 212, 255, 0.22)',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
            }}
          >
            <div style={{ fontSize: 12.5 + fontOffset, color: secondaryTextColor, lineHeight: 1.45 }}>
              Test This Concept Right Away On The 1:1 Club Arena Practice Table.
            </div>
            <Link
              href={`/hub/training/academy/felt-lab?spot=${encodeURIComponent(lessonId)}`}
              data-academy-felt-spot-bridge="true"
              onClick={() => haptic('light')}
              style={{
                minHeight: 42,
                padding: '6px 14px',
                borderRadius: 6,
                background: '#00D4FF',
                color: '#06101F',
                fontSize: 13,
                fontWeight: 900,
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
                maxWidth: '100%',
              }}
            >
              <Gamepad2 size={15} style={{ flexShrink: 0 }} aria-hidden="true" />
              <span>Practice This Exact Spot On The Felt</span>
              <ArrowRight size={14} style={{ flexShrink: 0 }} aria-hidden="true" />
            </Link>
          </div>
        )}
      </div>

      {/* Rich Lesson Sections */}
      {(lesson.sections || []).map((section, idx) => (
        <section
          key={idx}
          style={{
            padding: '18px 20px',
            borderRadius: 8,
            background: cardSurfaceBg,
            border: readingComfort ? '1px solid rgba(56, 189, 248, 0.32)' : '1px solid rgba(148, 163, 184, 0.16)',
            display: 'grid',
            gap: 12,
          }}
        >
          <h3 style={{ margin: 0, fontSize: fontScale.heading + 1 + fontBump, fontWeight: 700, color: '#FFFFFF' }}>{section.heading}</h3>

          {(section.paragraphs || []).map((para, pIdx) => {
            const paraKey = `${idx}-${pIdx}`;
            const tokens = tokenizeParagraphWithLingo(para, lingoState.matcher, 3);
            const activePop = inlineLingoPopover?.paraKey === paraKey ? inlineLingoPopover.item : null;
            return (
              <div key={pIdx} style={{ display: 'grid', gap: 6 }}>
                <p style={{ margin: 0, fontSize: fontScale.body + fontBump, lineHeight: bodyLineHeight, color: secondaryTextColor }}>
                  {tokens.map((tok, tIdx) => {
                    if (tok.type !== 'lingo') {
                      return (
                        <React.Fragment key={tIdx}>
                          {renderTextWithCardPills(tok.value, fourColorDeck, `${paraKey}-${tIdx}`)}
                        </React.Fragment>
                      );
                    }
                    const isOpen = activePop?.slug === tok.item.slug;
                    return (
                      <button
                        key={`${tok.item.slug}-${tIdx}`}
                        type="button"
                        onClick={() =>
                          setInlineLingoPopover((prev) =>
                            prev?.paraKey === paraKey && prev?.item?.slug === tok.item.slug
                              ? null
                              : { paraKey, item: tok.item }
                          )
                        }
                        aria-expanded={isOpen}
                        title={`Decode "${tok.item.term}"`}
                        style={{
                          display: 'inline',
                          padding: '0 2px',
                          margin: 0,
                          border: 'none',
                          borderBottom: isOpen ? '2px solid #00D4FF' : '1px dotted #38BDF8',
                          borderRadius: 4,
                          background: isOpen ? 'rgba(0, 212, 255, 0.16)' : 'transparent',
                          color: isOpen ? '#FFFFFF' : '#BAE6FD',
                          fontSize: 'inherit',
                          lineHeight: 'inherit',
                          fontFamily: 'inherit',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {tok.label}
                      </button>
                    );
                  })}
                </p>
                {activePop && (() => {
                  const bilingualPop =
                    lingoLang !== 'en' && typeof lingoState.getBilingualLingo === 'function'
                      ? lingoState.getBilingualLingo(activePop.slug, lingoLang)
                      : null;
                  const showBilingualPop = Boolean(bilingualPop && bilingualPop.isTranslated);
                  return (
                    <div
                      role="region"
                      aria-label={`Poker Lingo Definition: ${activePop.term}`}
                      style={{
                        padding: '10px 12px',
                        borderRadius: 6,
                        background: '#040D18',
                        border: '1px solid rgba(0, 212, 255, 0.35)',
                        fontSize: 13 + fontOffset,
                        lineHeight: bodyLineHeight,
                        display: 'grid',
                        gap: 5,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <strong style={{ color: '#00D4FF' }}>
                          {activePop.term} ({activePop.category})
                        </strong>
                        <button
                          type="button"
                          onClick={() => setInlineLingoPopover(null)}
                          style={{
                            minHeight: 30,
                            padding: '0 8px',
                            borderRadius: 4,
                            border: '1px solid rgba(148, 163, 184, 0.28)',
                            background: '#0B1220',
                            color: '#CBD5E1',
                            fontSize: 12,
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          Close
                        </button>
                      </div>
                      <div style={{ color: primaryTextColor }}>{activePop.shortDef}</div>
                      {showBilingualPop && (
                        <div
                          data-lingo-lang={bilingualPop.lang}
                          style={{
                            padding: '7px 10px',
                            borderRadius: 5,
                            background: 'rgba(56, 189, 248, 0.08)',
                            border: '1px solid rgba(56, 189, 248, 0.28)',
                            display: 'grid',
                            gap: 3,
                          }}
                        >
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <span
                              style={{
                                fontSize: 11,
                                fontWeight: 800,
                                color: '#06101F',
                                background: '#38BDF8',
                                borderRadius: 3,
                                padding: '1px 5px',
                              }}
                            >
                              {lingoState.langMeta?.[bilingualPop.lang]?.shortLabel || bilingualPop.lang.toUpperCase()}
                            </span>
                            <strong style={{ color: '#E0F2FE' }}>{bilingualPop.label}</strong>
                          </div>
                          <div style={{ color: secondaryTextColor }}>{bilingualPop.shortDef}</div>
                        </div>
                      )}
                      {activePop.example && (
                        <div style={{ color: readingComfort ? '#E2E8F0' : '#94A3B8', fontSize: 12.5 + fontOffset }}>
                          <em>Example:</em> {renderTextWithCardPills(activePop.example, fourColorDeck, `pop-${activePop.slug}`)}
                        </div>
                      )}
                      {activePop.glossarySlug && (
                        <div>
                          <Link
                            href={`/glossary/${activePop.glossarySlug}`}
                            style={{ color: '#38BDF8', fontSize: 12, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                          >
                            Read Full Glossary Page <ExternalLink size={12} aria-hidden="true" />
                          </Link>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            );
          })}

          {Array.isArray(section.bullets) && section.bullets.length > 0 && (
            <ul style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 7, fontSize: Math.max(13, fontScale.body - 0.5) + fontBump, lineHeight: bodyLineHeight, color: primaryTextColor }}>
              {section.bullets.map((b, bIdx) => (
                <li key={bIdx}>{renderTextWithCardPills(b, fourColorDeck, `bul-${idx}-${bIdx}`)}</li>
              ))}
            </ul>
          )}

          {section.cards && (
            <div
              style={{
                padding: 14,
                borderRadius: 8,
                background: readingComfort ? '#040D18' : 'rgba(6, 16, 31, 0.85)',
                border: '1px solid rgba(0, 212, 255, 0.18)',
                display: 'flex',
                flexWrap: 'wrap',
                gap: 18,
                alignItems: 'center',
              }}
            >
              <CardRow codes={section.cards.hero} label="Your Hand" />
              <CardRow codes={section.cards.board} label="Community Board" />
              <CardRow codes={section.cards.villain} label="Opponent Hand" />
              {section.cards.caption && (
                <div style={{ flex: '1 1 220px', fontSize: 13 + fontOffset, color: readingComfort ? '#FFFFFF' : '#94A3B8', lineHeight: bodyLineHeight }}>
                  {renderTextWithCardPills(section.cards.caption, fourColorDeck, `cap-${idx}`)}
                </div>
              )}
            </div>
          )}

          {Array.isArray(section.chips) && section.chips.length > 0 && (
            <div
              style={{
                padding: 14,
                borderRadius: 8,
                background: readingComfort ? '#040D18' : 'rgba(6, 16, 31, 0.85)',
                border: '1px solid rgba(148, 163, 184, 0.18)',
                display: 'flex',
                flexWrap: 'wrap',
                gap: 16,
                alignItems: 'center',
              }}
            >
              {section.chips.map((c, cIdx) => (
                <div key={cIdx} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <Chip denomination={c.denomination} size="medium" animate={false} />
                  <div style={{ fontSize: 12.5 + fontOffset }}>
                    <strong style={{ color: '#F8FAFC', display: 'block' }}>{c.label}</strong>
                    {c.count != null && <span style={{ color: readingComfort ? '#FFFFFF' : '#94A3B8' }}>X {countLabel(c.count, 'Chip')}</span>}
                  </div>
                </div>
              ))}
            </div>
          )}

          {section.tableHighlight && (
            <AcademyWidgetErrorBoundary label="Interactive Poker Table Diagram">
              <SvgOvalPokerTable {...buildTableHighlightProps(section.tableHighlight)} />
            </AcademyWidgetErrorBoundary>
          )}

          {section.mathBox && (
            <div
              style={{
                padding: 14,
                borderRadius: 8,
                background: readingComfort ? '#040D18' : 'rgba(74, 222, 128, 0.08)',
                border: '1px solid rgba(74, 222, 128, 0.35)',
                display: 'grid',
                gap: 6,
                fontSize: 13.5 + fontOffset,
                lineHeight: bodyLineHeight,
              }}
            >
              <strong style={{ color: '#4ADE80' }}>{section.mathBox.formula}</strong>
              {section.mathBox.inputs && (
                <div style={{ color: secondaryTextColor }}>
                  {renderTextWithCardPills(section.mathBox.inputs, fourColorDeck, `math-in-${idx}`)}
                </div>
              )}
              <div style={{ color: '#FFFFFF', fontWeight: 700 }}>
                {renderTextWithCardPills(section.mathBox.result, fourColorDeck, `math-res-${idx}`)}
              </div>
              {section.mathBox.ruleOf4And2 && (
                <div style={{ fontSize: 12.5 + fontOffset, color: readingComfort ? '#FFFFFF' : '#94A3B8' }}>
                  {renderTextWithCardPills(section.mathBox.ruleOf4And2, fourColorDeck, `math-r42-${idx}`)}
                </div>
              )}
            </div>
          )}
        </section>
      ))}

      {/* Contextual Interactive Sandboxes Across All 20 Courses (5 Phases) */}
      {lessonId.startsWith('lesson-1-1-') && (
        <AcademyWidgetErrorBoundary label="Deck And Chips Explorer">
          <InlineDeckAndChipsExplorer />
        </AcademyWidgetErrorBoundary>
      )}
      {lessonId.startsWith('lesson-1-2-') && (
        <AcademyWidgetErrorBoundary label="Hand Rankings Explorer">
          <InlineHandRankingsExplorer />
        </AcademyWidgetErrorBoundary>
      )}
      {lessonId.startsWith('lesson-1-3-') && (
        <AcademyWidgetErrorBoundary label="Bet Sizing Simulator">
          <InlineBetSizingSimulator />
        </AcademyWidgetErrorBoundary>
      )}
      {(lessonId.startsWith('lesson-1-4-') || lessonId.startsWith('lesson-3-2-')) && (
        <AcademyWidgetErrorBoundary label="Position Range Heat Strip">
          <InlinePositionRangeHeatStrip />
        </AcademyWidgetErrorBoundary>
      )}
      {lessonId.startsWith('lesson-2-1-') && (
        <AcademyWidgetErrorBoundary label="Table Talk Translator">
          <InlineTableTalkTranslator />
        </AcademyWidgetErrorBoundary>
      )}
      {lessonId.startsWith('lesson-2-2-') && (
        <AcademyWidgetErrorBoundary label="Verbal Action Simulator">
          <InlineVerbalActionSimulator />
        </AcademyWidgetErrorBoundary>
      )}
      {lessonId.startsWith('lesson-2-3-') && (
        <AcademyWidgetErrorBoundary label="Etiquette Meter">
          <InlineEtiquetteMeter />
        </AcademyWidgetErrorBoundary>
      )}
      {lessonId.startsWith('lesson-2-4-') && (
        <AcademyWidgetErrorBoundary label="First Casino Walkthrough">
          <InlineFirstCasinoWalkthrough />
        </AcademyWidgetErrorBoundary>
      )}
      {lessonId.startsWith('lesson-3-1-') && (
        <AcademyWidgetErrorBoundary label="Hand Matchup Visualizer">
          <InlineMatchupVisualizer />
        </AcademyWidgetErrorBoundary>
      )}
      {lessonId.startsWith('lesson-3-3-') && (
        <AcademyWidgetErrorBoundary label="Facing Raise Matrix">
          <InlineFacingRaiseMatrix />
        </AcademyWidgetErrorBoundary>
      )}
      {lessonId.startsWith('lesson-3-4-') && (
        <AcademyWidgetErrorBoundary label="Pot Odds Sandbox">
          <InlinePotOddsSandbox />
        </AcademyWidgetErrorBoundary>
      )}
      {(lessonId.startsWith('lesson-4-1-') || lessonId.startsWith('lesson-4-2-')) && (
        <AcademyWidgetErrorBoundary label="Board Texture Classifier">
          <InlineBoardTextureClassifier />
        </AcademyWidgetErrorBoundary>
      )}
      {(lessonId.startsWith('lesson-4-3-') || lessonId.startsWith('lesson-4-4-')) && (
        <AcademyWidgetErrorBoundary label="Turn And River Decision Tree">
          <InlineTurnRiverDecisionTree />
        </AcademyWidgetErrorBoundary>
      )}
      {lessonId.startsWith('lesson-5-1-') && (
        <AcademyWidgetErrorBoundary label="Player Exploit Sandbox">
          <InlineExploitAndPloWidget variant="exploit" />
        </AcademyWidgetErrorBoundary>
      )}
      {(lessonId === 'lesson-5-2-1' || lessonId === 'lesson-5-2-2') && (
        <AcademyWidgetErrorBoundary label="Cash Vs Tournament Variance Simulator">
          <InlineVarianceSimulator />
        </AcademyWidgetErrorBoundary>
      )}
      {(lessonId === 'lesson-5-2-3' || lessonId === 'lesson-5-2-4') && (
        <AcademyWidgetErrorBoundary label="Short-Stack Push/Fold And ICM Bubble Simulator">
          <InlineMttPushFoldWidget />
        </AcademyWidgetErrorBoundary>
      )}
      {lessonId === 'lesson-5-2-5' && (
        <AcademyWidgetErrorBoundary label="Short-Handed Final Table Range Strip">
          <InlinePositionRangeHeatStrip />
        </AcademyWidgetErrorBoundary>
      )}
      {lessonId.startsWith('lesson-5-3-') && lessonId !== 'lesson-5-3-4' && (
        <AcademyWidgetErrorBoundary label="Variance Simulator">
          <InlineVarianceSimulator />
        </AcademyWidgetErrorBoundary>
      )}
      {lessonId === 'lesson-5-3-4' && (
        <AcademyWidgetErrorBoundary label="Tilt Reset Timer">
          <InlineTiltResetTimer />
        </AcademyWidgetErrorBoundary>
      )}
      {(lessonId === 'lesson-5-4-1' || lessonId === 'lesson-5-4-2') && (
        <AcademyWidgetErrorBoundary label="Street-By-Street Hold'Em Playbook Tree">
          <InlineTurnRiverDecisionTree />
        </AcademyWidgetErrorBoundary>
      )}
      {lessonId === 'lesson-5-4-3' && (
        <AcademyWidgetErrorBoundary label="Capstone Pot Odds Sandbox">
          <InlinePotOddsSandbox />
        </AcademyWidgetErrorBoundary>
      )}
      {lessonId === 'lesson-5-4-4' && (
        <AcademyWidgetErrorBoundary label="Capstone Exploit Matrix">
          <InlineExploitAndPloWidget variant="exploit" />
        </AcademyWidgetErrorBoundary>
      )}
      {lessonId === 'lesson-5-4-5' && (
        <AcademyWidgetErrorBoundary label="Pot-Limit Omaha Sandbox">
          <InlineExploitAndPloWidget variant="plo" />
        </AcademyWidgetErrorBoundary>
      )}

      {/* Contextual Smarter.Poker Ecosystem Graduation Bridges */}
      {showClubArenaBridge && (
        <aside
          aria-label="Smarter.Poker Club Arena Bridge"
          style={{
            padding: '16px 18px',
            borderRadius: 8,
            background: 'linear-gradient(135deg, rgba(0, 212, 255, 0.1) 0%, rgba(74, 222, 128, 0.1) 100%)',
            border: '1px solid rgba(0, 212, 255, 0.42)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, flex: '1 1 260px' }}>
            <Gamepad2 size={20} color="#00D4FF" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
            <div style={{ display: 'grid', gap: 4 }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: '#00D4FF', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
                Online &amp; Club Arena Practice Bridge
              </div>
              <div style={{ fontSize: 14 + fontOffset, fontWeight: 800, color: '#FFFFFF' }}>
                Practice Clean Online Table Etiquette Inside Smarter.Poker Club Arena
              </div>
              <div style={{ fontSize: 13 + fontOffset, color: secondaryTextColor, lineHeight: bodyLineHeight }}>
                Rehearse Auto-Post Blinds, Time-Bank Discipline, And Friendly Play-Credit Tables At Zero Risk.
              </div>
            </div>
          </div>
          <Link
            href="/hub/club-arena"
            style={{
              minHeight: 44,
              padding: '0 16px',
              borderRadius: 6,
              background: '#00D4FF',
              color: '#06101F',
              fontSize: 13,
              fontWeight: 900,
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              whiteSpace: 'nowrap',
            }}
          >
            <span>Open Club Arena</span>
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </aside>
      )}
      {showBankrollBridge && (
        <aside
          aria-label="Smarter.Poker Bankroll Manager Bridge"
          style={{
            padding: '16px 18px',
            borderRadius: 8,
            background: 'linear-gradient(135deg, rgba(0, 212, 255, 0.1) 0%, rgba(74, 222, 128, 0.1) 100%)',
            border: '1px solid rgba(0, 212, 255, 0.42)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, flex: '1 1 260px' }}>
            <Wallet size={20} color="#00D4FF" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
            <div style={{ display: 'grid', gap: 4 }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: '#00D4FF', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
                Smarter.Poker Ecosystem Bridge
              </div>
              <div style={{ fontSize: 14 + fontOffset, fontWeight: 800, color: '#FFFFFF' }}>
                Put This Lesson Into Action: Open Smarter.Poker Bankroll Manager
              </div>
              <div style={{ fontSize: 13 + fontOffset, color: secondaryTextColor, lineHeight: bodyLineHeight }}>
                Track Session Buy-Ins, Stop-Loss Rules, And Long-Term Variance In Your Free Personal Bankroll Log.
              </div>
            </div>
          </div>
          <Link
            href="/hub/bankroll-manager"
            style={{
              minHeight: 44,
              padding: '0 16px',
              borderRadius: 6,
              background: '#00D4FF',
              color: '#06101F',
              fontSize: 13,
              fontWeight: 900,
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              whiteSpace: 'nowrap',
            }}
          >
            <span>Open Bankroll Manager</span>
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </aside>
      )}

      {showLiveRoomsBridge && (
        <aside
          aria-label="Smarter.Poker Poker Near Me Bridge"
          style={{
            padding: '16px 18px',
            borderRadius: 8,
            background: 'linear-gradient(135deg, rgba(56, 189, 248, 0.1) 0%, rgba(74, 222, 128, 0.1) 100%)',
            border: '1px solid rgba(74, 222, 128, 0.42)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, flex: '1 1 260px' }}>
            <Compass size={20} color="#4ADE80" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
            <div style={{ display: 'grid', gap: 4 }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: '#4ADE80', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
                Live Cardroom Graduation Bridge
              </div>
              <div style={{ fontSize: 14 + fontOffset, fontWeight: 800, color: '#FFFFFF' }}>
                Ready For Your First Live Room? Browse Listed Poker Rooms Near You
              </div>
              <div style={{ fontSize: 13 + fontOffset, color: secondaryTextColor, lineHeight: bodyLineHeight }}>
                Explore Listed Cardrooms, Live Stakes, And Active Waitlists Before Stepping Onto The Felt.
              </div>
            </div>
          </div>
          <Link
            href="/hub/poker-near-me/lobby"
            style={{
              minHeight: 44,
              padding: '0 16px',
              borderRadius: 6,
              background: '#4ADE80',
              color: '#06101F',
              fontSize: 13,
              fontWeight: 900,
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              whiteSpace: 'nowrap',
            }}
          >
            <span>Browse Poker Near Me</span>
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </aside>
      )}

      {/* Myth-Buster + Beginner Trap + Pro Tip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
        {lesson.mythBuster && (
          <div style={{ padding: 14, borderRadius: 8, background: readingComfort ? '#040D18' : 'rgba(96, 165, 250, 0.1)', border: '1px solid rgba(96, 165, 250, 0.35)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, color: '#60A5FA', marginBottom: 6 }}>
              <Sparkles size={14} aria-hidden="true" /> MYTH-BUSTER
            </div>
            <div style={{ fontSize: 13 + fontOffset, color: primaryTextColor, lineHeight: bodyLineHeight, marginBottom: 6 }}>
              <strong>Myth:</strong> &ldquo;{renderTextWithCardPills(lesson.mythBuster.myth, fourColorDeck, 'myth')}&rdquo;
            </div>
            <div style={{ fontSize: 13 + fontOffset, color: secondaryTextColor, lineHeight: bodyLineHeight }}>
              <strong>Truth:</strong> {renderTextWithCardPills(lesson.mythBuster.truth, fourColorDeck, 'truth')}
            </div>
          </div>
        )}

        {lesson.beginnerTrap && (
          <div style={{ padding: 14, borderRadius: 8, background: readingComfort ? '#040D18' : 'rgba(59, 130, 246, 0.1)', border: '1px solid rgba(59, 130, 246, 0.35)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, color: '#60A5FA', marginBottom: 6 }}>
                <AlertTriangle size={14} aria-hidden="true" /> BEGINNER TRAP
              </div>
              <div style={{ fontSize: 13 + fontOffset, color: primaryTextColor, lineHeight: bodyLineHeight }}>
                {renderTextWithCardPills(lesson.beginnerTrap, fourColorDeck, 'trap')}
              </div>
            </div>
            <div>
              <button
                type="button"
                onClick={() => handleToggleBookmark('trap', lesson.beginnerTrap)}
                aria-pressed={trapSaved}
                style={{
                  minHeight: 34,
                  padding: '0 10px',
                  borderRadius: 6,
                  border: trapSaved ? '1px solid #4ADE80' : '1px solid rgba(56, 189, 248, 0.35)',
                  background: trapSaved ? 'rgba(74, 222, 128, 0.16)' : 'rgba(6, 16, 31, 0.72)',
                  color: trapSaved ? '#86EFAC' : '#BAE6FD',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                {trapSaved ? <BookmarkCheck size={14} aria-hidden="true" /> : <Bookmark size={14} aria-hidden="true" />}
                <span>{trapSaved ? 'Saved To Study Sheet' : 'Save To My Study Sheet'}</span>
              </button>
            </div>
          </div>
        )}

        {lesson.proTip && (
          <div style={{ padding: 14, borderRadius: 8, background: readingComfort ? '#040D18' : 'rgba(74, 222, 128, 0.1)', border: '1px solid rgba(74, 222, 128, 0.35)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, color: '#4ADE80', marginBottom: 6 }}>
                <Lightbulb size={14} aria-hidden="true" /> WINNING HABIT
              </div>
              <div style={{ fontSize: 13 + fontOffset, color: primaryTextColor, lineHeight: bodyLineHeight }}>
                {renderTextWithCardPills(lesson.proTip, fourColorDeck, 'protip')}
              </div>
            </div>
            <div>
              <button
                type="button"
                onClick={() => handleToggleBookmark('proTip', lesson.proTip)}
                aria-pressed={proTipSaved}
                style={{
                  minHeight: 34,
                  padding: '0 10px',
                  borderRadius: 6,
                  border: proTipSaved ? '1px solid #4ADE80' : '1px solid rgba(74, 222, 128, 0.35)',
                  background: proTipSaved ? 'rgba(74, 222, 128, 0.16)' : 'rgba(6, 16, 31, 0.72)',
                  color: proTipSaved ? '#86EFAC' : '#CBD5E1',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                {proTipSaved ? <BookmarkCheck size={14} aria-hidden="true" /> : <Bookmark size={14} aria-hidden="true" />}
                <span>{proTipSaved ? 'Saved To Study Sheet' : 'Save To My Study Sheet'}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Key Takeaways */}
      {Array.isArray(lesson.keyTakeaways) && lesson.keyTakeaways.length > 0 && (
        <div
          style={{
            padding: 16,
            borderRadius: 8,
            background: readingComfort ? '#040D18' : 'rgba(255,255,255,0.03)',
            border: readingComfort ? '1px solid rgba(0, 212, 255, 0.35)' : '1px solid rgba(148,163,184,0.16)',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: '#00D4FF', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Key Takeaways &amp; Lesson Summary
            </div>
            <button
              type="button"
              onClick={() => handleToggleBookmark('takeaway', lesson.keyTakeaways.join(' | '))}
              aria-pressed={takeawaySaved}
              style={{
                minHeight: 34,
                padding: '0 10px',
                borderRadius: 6,
                border: takeawaySaved ? '1px solid #4ADE80' : '1px solid rgba(0, 212, 255, 0.35)',
                background: takeawaySaved ? 'rgba(74, 222, 128, 0.16)' : 'rgba(6, 16, 31, 0.72)',
                color: takeawaySaved ? '#86EFAC' : '#BAE6FD',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              {takeawaySaved ? <BookmarkCheck size={14} aria-hidden="true" /> : <Bookmark size={14} aria-hidden="true" />}
              <span>{takeawaySaved ? 'Saved To Study Sheet' : 'Save To My Study Sheet'}</span>
            </button>
          </div>
          <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6, fontSize: 13.5 + fontOffset, lineHeight: bodyLineHeight, color: primaryTextColor }}>
            {lesson.keyTakeaways.map((k, idx) => (
              <li key={idx}>{renderTextWithCardPills(k, fourColorDeck, `tk-${idx}`)}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Interactive Lingo Chips */}
      {lingoItems.length > 0 && (
        <div style={{ padding: 14, borderRadius: 8, background: cardSurfaceBg, border: '1px solid rgba(148, 163, 184, 0.16)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, color: '#38BDF8', marginBottom: 8 }}>
            <BookOpen size={14} aria-hidden="true" /> TAP ANY LINGO WORD TO DECODE IT
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {lingoItems.map((item) => {
              const isSelected = activeLingo?.slug === item.slug;
              return (
                <button
                  key={item.slug}
                  type="button"
                  onClick={() => setActiveLingo(isSelected ? null : item)}
                  style={{
                    minHeight: 38,
                    padding: '6px 12px',
                    borderRadius: 6,
                    border: isSelected ? '1px solid #38BDF8' : '1px solid rgba(56, 189, 248, 0.3)',
                    background: isSelected ? 'rgba(56, 189, 248, 0.18)' : 'rgba(56, 189, 248, 0.06)',
                    color: '#BAE6FD',
                    fontSize: 12.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {item.term}
                </button>
              );
            })}
          </div>
          {activeLingo && (() => {
            const bilingualChip =
              lingoLang !== 'en' && typeof lingoState.getBilingualLingo === 'function'
                ? lingoState.getBilingualLingo(activeLingo.slug, lingoLang)
                : null;
            const showBilingualChip = Boolean(bilingualChip && bilingualChip.isTranslated);
            return (
              <div
                role="region"
                aria-label={`Poker Lingo Definition: ${activeLingo.term}`}
                style={{ marginTop: 10, padding: 12, borderRadius: 8, background: '#040D18', border: '1px solid rgba(56, 189, 248, 0.25)', fontSize: 13 + fontOffset, lineHeight: bodyLineHeight }}
              >
                <strong style={{ color: '#38BDF8' }}>{activeLingo.term}</strong> ({activeLingo.category}):{' '}
                <span style={{ color: primaryTextColor }}>{activeLingo.shortDef}</span>
                {showBilingualChip && (
                  <div
                    data-lingo-lang={bilingualChip.lang}
                    style={{
                      marginTop: 8,
                      padding: '7px 10px',
                      borderRadius: 5,
                      background: 'rgba(56, 189, 248, 0.08)',
                      border: '1px solid rgba(56, 189, 248, 0.28)',
                      display: 'grid',
                      gap: 3,
                    }}
                  >
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 800,
                          color: '#06101F',
                          background: '#38BDF8',
                          borderRadius: 3,
                          padding: '1px 5px',
                        }}
                      >
                        {lingoState.langMeta?.[bilingualChip.lang]?.shortLabel || bilingualChip.lang.toUpperCase()}
                      </span>
                      <strong style={{ color: '#E0F2FE' }}>{bilingualChip.label}</strong>
                    </div>
                    <div style={{ color: secondaryTextColor }}>{bilingualChip.shortDef}</div>
                  </div>
                )}
                {activeLingo.example && (
                  <div style={{ marginTop: 4, color: readingComfort ? '#E2E8F0' : '#94A3B8' }}>
                    <em>Example:</em> {renderTextWithCardPills(activeLingo.example, fourColorDeck, `chip-${activeLingo.slug}`)}
                  </div>
                )}
                {activeLingo.glossarySlug && (
                  <div style={{ marginTop: 6 }}>
                    <Link
                      href={`/glossary/${activeLingo.glossarySlug}`}
                      style={{ color: '#00D4FF', fontSize: 12, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                    >
                      Read Full Glossary Page <ExternalLink size={12} aria-hidden="true" />
                    </Link>
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {/* Ungraded Quick Check */}
      {lesson.quickCheck && (
        <div style={{ padding: 16, borderRadius: 8, background: readingComfort ? '#040D18' : 'rgba(15, 23, 42, 0.85)', border: '1px solid rgba(0, 212, 255, 0.24)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, color: '#00D4FF', marginBottom: 8 }}>
            <HelpCircle size={15} aria-hidden="true" /> QUICK SELF-CHECK (UNGRADED)
          </div>
          <p style={{ margin: '0 0 10px', fontSize: 14 + fontOffset, lineHeight: bodyLineHeight, fontWeight: 700, color: '#FFFFFF' }}>
            {renderTextWithCardPills(lesson.quickCheck.prompt, fourColorDeck, 'qc-prompt')}
          </p>
          <div style={{ display: 'grid', gap: 8 }}>
            {(lesson.quickCheck.options || []).map((opt, idx) => {
              const chosen = selectedQuickIdx === idx;
              const isAnswer = idx === lesson.quickCheck.answerIndex;
              const showState = selectedQuickIdx !== null;
              let border = '1px solid rgba(148,163,184,0.22)';
              let bg = 'rgba(255,255,255,0.03)';
              if (showState && isAnswer) {
                border = '1px solid #4ADE80';
                bg = 'rgba(74, 222, 128, 0.14)';
              } else if (showState && chosen && !isAnswer) {
                border = '1px solid #F87171';
                bg = 'rgba(248, 113, 113, 0.14)';
              }
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleSelectQuick(idx)}
                  style={{
                    minHeight: 44,
                    padding: '10px 14px',
                    borderRadius: 8,
                    border,
                    background: bg,
                    color: '#FFFFFF',
                    fontSize: 13.5 + fontOffset,
                    lineHeight: bodyLineHeight,
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                >
                  {renderTextWithCardPills(opt, fourColorDeck, `qc-opt-${idx}`)}
                </button>
              );
            })}
          </div>
          {selectedQuickIdx !== null && (
            <div style={{ marginTop: 10, padding: 10, borderRadius: 8, background: 'rgba(74, 222, 128, 0.08)', fontSize: 13 + fontOffset, lineHeight: bodyLineHeight, color: primaryTextColor, display: 'flex', gap: 8, alignItems: 'flex-start' }}>
              <CheckCircle2 size={16} color="#4ADE80" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
              <span>{renderTextWithCardPills(lesson.quickCheck.feedback, fourColorDeck, 'qc-fb')}</span>
            </div>
          )}
        </div>
      )}

      {/* Personal 1-Sentence Lesson Takeaway Scratchpad */}
      <section
        aria-label="My 1-Sentence Lesson Takeaway"
        style={{
          padding: 16,
          borderRadius: 8,
          background: readingComfort ? '#040D18' : '#06101F',
          border: '1px solid rgba(0, 212, 255, 0.28)',
          display: 'grid',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, color: '#00D4FF', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
            <PenLine size={14} aria-hidden="true" />
            <span>My 1-Sentence Lesson Takeaway</span>
          </div>
          {(noteSavedNotice || (savedLessonNote && savedLessonNote.text === noteDraft.trim())) && (
            <span
              role="status"
              aria-live="polite"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '3px 8px',
                borderRadius: 4,
                background: 'rgba(74, 222, 128, 0.14)',
                border: '1px solid rgba(74, 222, 128, 0.35)',
                color: '#86EFAC',
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              <CheckCircle2 size={13} aria-hidden="true" />
              <span>Saved To My Study Notes</span>
            </span>
          )}
        </div>

        <label htmlFor={`sp-lesson-note-${lessonId}`} style={{ fontSize: 13 + fontOffset, color: secondaryTextColor, lineHeight: bodyLineHeight }}>
          Summarize Your Main Lesson Rule In 1 Clear Sentence So It Shows Up Inside Your Pocket Cheat Sheet Notes.
        </label>

        <textarea
          id={`sp-lesson-note-${lessonId}`}
          rows={2}
          maxLength={280}
          value={noteDraft}
          onChange={(e) => {
            setNoteDraft(e.target.value);
            if (noteSavedNotice) setNoteSavedNotice(false);
          }}
          placeholder="Example: Open Tight From UTG And Widen Aggressively On The Button..."
          style={{
            width: '100%',
            boxSizing: 'border-box',
            padding: '10px 12px',
            borderRadius: 6,
            background: '#040D18',
            border: '1px solid rgba(56, 189, 248, 0.32)',
            color: '#F8FAFC',
            fontSize: 13.5 + fontOffset,
            lineHeight: 1.5,
            fontFamily: 'inherit',
            resize: 'vertical',
          }}
        />

        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div style={{ display: 'inline-flex', flexWrap: 'wrap', gap: 8 }}>
            <button
              type="button"
              onClick={handleSaveLessonNote}
              disabled={!noteDraft.trim()}
              style={{
                minHeight: 38,
                padding: '0 14px',
                borderRadius: 6,
                border: noteDraft.trim() ? '1px solid #00D4FF' : '1px solid rgba(148, 163, 184, 0.22)',
                background: noteDraft.trim() ? 'rgba(0, 212, 255, 0.18)' : 'rgba(15, 23, 42, 0.5)',
                color: noteDraft.trim() ? '#00D4FF' : '#94A3B8',
                fontSize: 12.5,
                fontWeight: 800,
                cursor: noteDraft.trim() ? 'pointer' : 'not-allowed',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Save size={14} aria-hidden="true" />
              <span>{savedLessonNote ? 'Update Takeaway' : 'Save Takeaway'}</span>
            </button>

            {savedLessonNote && (
              <button
                type="button"
                onClick={handleDeleteLessonNote}
                style={{
                  minHeight: 38,
                  padding: '0 12px',
                  borderRadius: 6,
                  border: '1px solid rgba(248, 113, 113, 0.35)',
                  background: 'rgba(248, 113, 113, 0.12)',
                  color: '#FCA5A5',
                  fontSize: 12.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Trash2 size={14} aria-hidden="true" />
                <span>Delete Note</span>
              </button>
            )}
          </div>

          <span style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>
            {noteDraft.length} / 280
          </span>
        </div>
      </section>
    </article>
  );
}
