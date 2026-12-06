/**
 * Zero-to-Hero Poker Academy - Preferences, Guest Continuity, Resume State,
 * 30-Day ICS Study Reminder & Personal Coaching Dossier
 * ===========================================================================
 * Pure browser-safe utilities with Private-Browsing storage guards.
 * Zero external dependencies, zero real-money claims.
 * ===========================================================================
 */

import { useEffect, useState } from 'react';
import { FIVE_PILLARS } from '../../content/academy/curriculum.js';

export const ACADEMY_PREFS_KEY = 'sp_academy_prefs_v1';
export const CLUB_ARENA_TABLE_SETTINGS_KEY = 'club-arena-table-settings';
export const ACADEMY_GUEST_PROGRESS_KEY = 'sp_academy_guest_progress_v1';
export const ACADEMY_LAST_VISITED_KEY = 'sp_academy_last_visited_v1';
export const ACADEMY_PREFS_EVENT = 'sp-academy-prefs-changed';

const VALID_LINGO_LANGS = ['en', 'es', 'pt'];

export const DEFAULT_ACADEMY_PREFS = Object.freeze({
  fourColorDeck: true,
  colorBlindDeck: false,
  fontSize: 'md', // 'sm' | 'md' | 'lg'
  soundMuted: false,
  lingoLang: 'en', // 'en' | 'es' | 'pt'
});

function getSafeBrowserStorage() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
    if (
      typeof localStorage !== 'undefined' &&
      localStorage &&
      typeof localStorage.getItem === 'function'
    ) {
      return localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function safeGetItem(key) {
  const storage = getSafeBrowserStorage();
  if (!storage) return null;
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

export function safeSetItem(key, value) {
  const storage = getSafeBrowserStorage();
  if (!storage) return false;
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function safeRemoveItem(key) {
  const storage = getSafeBrowserStorage();
  if (!storage) return false;
  try {
    storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

function readRawJsonObject(key) {
  const raw = safeGetItem(key);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function readJsonObject(key, fallback) {
  const parsed = readRawJsonObject(key);
  if (parsed) {
    return { ...fallback, ...parsed };
  }
  return { ...fallback };
}

export function resolveAcademyDeckStyle(prefs) {
  if (prefs?.colorBlindDeck) return 'colorblind';
  if (prefs?.fourColorDeck === false) return '2color';
  return '4color';
}

export function syncDeckPrefsToClubArena({
  fourColorDeck = true,
  colorBlindDeck = false,
} = {}) {
  const existingArena = readRawJsonObject(CLUB_ARENA_TABLE_SETTINGS_KEY) || {};
  const nextFourColor = Boolean(fourColorDeck);
  const nextColorBlind = Boolean(colorBlindDeck);
  const nextArena = {
    ...existingArena,
    fourColorDeck: nextFourColor,
    colorBlindDeck: nextColorBlind,
    fourColorDeckExplicit: true,
  };
  if (Array.isArray(existingArena.locallyTouched)) {
    const touched = new Set(existingArena.locallyTouched);
    touched.add('fourColorDeck');
    touched.add('colorBlindDeck');
    nextArena.locallyTouched = Array.from(touched);
  }
  safeSetItem(CLUB_ARENA_TABLE_SETTINGS_KEY, JSON.stringify(nextArena));
  return nextArena;
}

// ---------------------------------------------------------------------------
// 1. Visual & Accessibility Preferences (4-Color / Color-Blind Deck + Font + Sound)
// ---------------------------------------------------------------------------

export function loadAcademyPrefs() {
  const stored = readRawJsonObject(ACADEMY_PREFS_KEY);
  const arenaSettings = readRawJsonObject(CLUB_ARENA_TABLE_SETTINGS_KEY);
  const raw = { ...DEFAULT_ACADEMY_PREFS, ...(stored || {}) };

  const hasExplicitFourColor = Boolean(
    stored && Object.prototype.hasOwnProperty.call(stored, 'fourColorDeck')
  );
  const hasExplicitColorBlind = Boolean(
    stored && Object.prototype.hasOwnProperty.call(stored, 'colorBlindDeck')
  );

  const fourColorDeck = hasExplicitFourColor
    ? Boolean(stored.fourColorDeck)
    : typeof arenaSettings?.fourColorDeck === 'boolean'
      ? arenaSettings.fourColorDeck
      : DEFAULT_ACADEMY_PREFS.fourColorDeck;

  const colorBlindDeck = hasExplicitColorBlind
    ? Boolean(stored.colorBlindDeck)
    : typeof arenaSettings?.colorBlindDeck === 'boolean'
      ? arenaSettings.colorBlindDeck
      : DEFAULT_ACADEMY_PREFS.colorBlindDeck;

  const fontSize = ['sm', 'md', 'lg'].includes(raw.fontSize) ? raw.fontSize : 'md';
  const rawLang = typeof raw.lingoLang === 'string' ? raw.lingoLang.trim().toLowerCase() : 'en';
  const lingoLang = VALID_LINGO_LANGS.includes(rawLang) ? rawLang : 'en';
  return {
    fourColorDeck,
    colorBlindDeck,
    fontSize,
    soundMuted: Boolean(raw.soundMuted),
    lingoLang,
  };
}

export function saveAcademyPrefs(patch = {}) {
  const current = loadAcademyPrefs();
  const patchLang =
    typeof patch.lingoLang === 'string' ? patch.lingoLang.trim().toLowerCase() : null;
  const next = {
    fourColorDeck:
      patch.fourColorDeck !== undefined ? Boolean(patch.fourColorDeck) : current.fourColorDeck,
    colorBlindDeck:
      patch.colorBlindDeck !== undefined ? Boolean(patch.colorBlindDeck) : current.colorBlindDeck,
    fontSize:
      patch.fontSize && ['sm', 'md', 'lg'].includes(patch.fontSize)
        ? patch.fontSize
        : current.fontSize,
    soundMuted:
      patch.soundMuted !== undefined ? Boolean(patch.soundMuted) : current.soundMuted,
    lingoLang:
      patchLang && VALID_LINGO_LANGS.includes(patchLang) ? patchLang : current.lingoLang,
  };
  safeSetItem(ACADEMY_PREFS_KEY, JSON.stringify(next));
  if (patch.fourColorDeck !== undefined || patch.colorBlindDeck !== undefined) {
    syncDeckPrefsToClubArena({
      fourColorDeck: next.fourColorDeck,
      colorBlindDeck: next.colorBlindDeck,
    });
  }
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try {
      window.dispatchEvent(new CustomEvent(ACADEMY_PREFS_EVENT, { detail: next }));
    } catch {
      // Ignore synthetic event errors in restricted webviews.
    }
  }
  return next;
}

export function useAcademyPrefs() {
  const [prefs, setPrefs] = useState(DEFAULT_ACADEMY_PREFS);

  useEffect(() => {
    setPrefs(loadAcademyPrefs());
    if (typeof window === 'undefined') return undefined;
    const handleChange = (e) => {
      if (e?.detail) {
        setPrefs(e.detail);
      } else {
        setPrefs(loadAcademyPrefs());
      }
    };
    window.addEventListener(ACADEMY_PREFS_EVENT, handleChange);
    window.addEventListener('storage', handleChange);
    return () => {
      window.removeEventListener(ACADEMY_PREFS_EVENT, handleChange);
      window.removeEventListener('storage', handleChange);
    };
  }, []);

  const updatePrefs = (patch) => {
    const next = saveAcademyPrefs(patch);
    setPrefs(next);
    return next;
  };

  return [prefs, updatePrefs];
}

export function getSuitPalette(suitChar, fourColor = false, onLightCard = true, colorBlind = false) {
  const s = String(suitChar || '').toLowerCase();
  const isHeart = s === 'h' || s === '♥';
  const isDiamond = s === 'd' || s === '♦';
  const isClub = s === 'c' || s === '♣';
  if (colorBlind) {
    if (isHeart) {
      return {
        fg: onLightCard ? '#DC2626' : '#FECACA',
        bg: onLightCard ? '#FECACA' : 'rgba(220,38,38,0.22)',
        border: 'rgba(220,38,38,0.52)',
        symbol: '♥',
        badge: 'H',
      };
    }
    if (isDiamond) {
      return {
        fg: onLightCard ? '#1D4ED8' : '#BFDBFE',
        bg: onLightCard ? '#BFDBFE' : 'rgba(29,78,216,0.22)',
        border: 'rgba(29,78,216,0.52)',
        symbol: '♦',
        badge: 'D',
      };
    }
    if (isClub) {
      return {
        fg: onLightCard ? '#0D9488' : '#99F6E4',
        bg: onLightCard ? '#CCFBF1' : 'rgba(13,148,136,0.22)',
        border: 'rgba(13,148,136,0.52)',
        symbol: '♣',
        badge: 'C',
      };
    }
    return {
      fg: onLightCard ? '#0F172A' : '#E2E8F0',
      bg: onLightCard ? '#E2E8F0' : 'rgba(226,232,240,0.16)',
      border: onLightCard ? 'rgba(15,23,42,0.4)' : 'rgba(148,163,184,0.45)',
      symbol: '♠',
      badge: 'S',
    };
  }
  if (isHeart) {
    return {
      fg: onLightCard ? '#DC2626' : '#F87171',
      bg: onLightCard ? 'rgba(239,68,68,0.12)' : 'rgba(239,68,68,0.18)',
      border: 'rgba(239,68,68,0.45)',
      symbol: '♥',
    };
  }
  if (isDiamond) {
    if (fourColor) {
      return {
        fg: onLightCard ? '#0284C7' : '#38BDF8',
        bg: onLightCard ? 'rgba(2,132,199,0.12)' : 'rgba(56,189,248,0.2)',
        border: 'rgba(56,189,248,0.5)',
        symbol: '♦',
      };
    }
    return {
      fg: onLightCard ? '#DC2626' : '#F87171',
      bg: onLightCard ? 'rgba(239,68,68,0.12)' : 'rgba(239,68,68,0.18)',
      border: 'rgba(239,68,68,0.45)',
      symbol: '♦',
    };
  }
  if (isClub) {
    if (fourColor) {
      return {
        fg: onLightCard ? '#15803D' : '#4ADE80',
        bg: onLightCard ? 'rgba(21,128,61,0.12)' : 'rgba(74,222,128,0.18)',
        border: 'rgba(74,222,128,0.48)',
        symbol: '♣',
      };
    }
    return {
      fg: onLightCard ? '#0F172A' : '#E2E8F0',
      bg: onLightCard ? 'rgba(15,23,42,0.08)' : 'rgba(226,232,240,0.14)',
      border: onLightCard ? 'rgba(15,23,42,0.25)' : 'rgba(148,163,184,0.4)',
      symbol: '♣',
    };
  }
  return {
    fg: onLightCard ? '#0F172A' : '#E2E8F0',
    bg: onLightCard ? 'rgba(15,23,42,0.08)' : 'rgba(226,232,240,0.14)',
    border: onLightCard ? 'rgba(15,23,42,0.25)' : 'rgba(148,163,184,0.4)',
    symbol: '♠',
  };
}

export function getLessonFontScale(fontSize = 'md') {
  if (fontSize === 'sm') return { body: 13.5, heading: 15, lineHeight: 1.58 };
  if (fontSize === 'lg') return { body: 17, heading: 18, lineHeight: 1.72 };
  return { body: 15, heading: 16, lineHeight: 1.65 };
}

// ---------------------------------------------------------------------------
// 2. Guest-to-Account Continuity (Preserves Signed-Out Progress Until Login)
// ---------------------------------------------------------------------------

const DEFAULT_GUEST_PROGRESS = Object.freeze({
  heroHookCompleted: false,
  heroHookCorrect: false,
  previewedLessons: [],
  feltLabHandsPlayed: 0,
  feltLabHandsCorrect: 0,
  dailyHandSolvedDates: [],
  updatedAt: null,
});

export function loadGuestProgress() {
  const raw = readJsonObject(ACADEMY_GUEST_PROGRESS_KEY, DEFAULT_GUEST_PROGRESS);
  return {
    heroHookCompleted: Boolean(raw.heroHookCompleted),
    heroHookCorrect: Boolean(raw.heroHookCorrect),
    previewedLessons: Array.isArray(raw.previewedLessons)
      ? raw.previewedLessons.filter((id) => typeof id === 'string')
      : [],
    feltLabHandsPlayed: Number(raw.feltLabHandsPlayed || 0),
    feltLabHandsCorrect: Number(raw.feltLabHandsCorrect || 0),
    dailyHandSolvedDates: Array.isArray(raw.dailyHandSolvedDates)
      ? raw.dailyHandSolvedDates.filter((d) => typeof d === 'string')
      : [],
    updatedAt: raw.updatedAt || null,
  };
}

function saveGuestProgress(next) {
  const payload = { ...next, updatedAt: new Date().toISOString() };
  safeSetItem(ACADEMY_GUEST_PROGRESS_KEY, JSON.stringify(payload));
  return payload;
}

export function recordGuestHeroHook({ correct = false } = {}) {
  const cur = loadGuestProgress();
  return saveGuestProgress({
    ...cur,
    heroHookCompleted: true,
    heroHookCorrect: cur.heroHookCorrect || Boolean(correct),
  });
}

export function recordGuestLessonPreview(lessonId) {
  if (!lessonId || typeof lessonId !== 'string') return loadGuestProgress();
  const cur = loadGuestProgress();
  if (cur.previewedLessons.includes(lessonId)) return cur;
  return saveGuestProgress({
    ...cur,
    previewedLessons: [...cur.previewedLessons, lessonId].slice(-25),
  });
}

export function recordGuestFeltLabHand({ correct = false } = {}) {
  const cur = loadGuestProgress();
  return saveGuestProgress({
    ...cur,
    feltLabHandsPlayed: cur.feltLabHandsPlayed + 1,
    feltLabHandsCorrect: cur.feltLabHandsCorrect + (correct ? 1 : 0),
  });
}

export function recordGuestDailyHand(dateKey) {
  if (!dateKey || typeof dateKey !== 'string') return loadGuestProgress();
  const cur = loadGuestProgress();
  if (cur.dailyHandSolvedDates.includes(dateKey)) return cur;
  return saveGuestProgress({
    ...cur,
    dailyHandSolvedDates: [...cur.dailyHandSolvedDates, dateKey].slice(-30),
  });
}

export function hasGuestProgress(guest) {
  const g = guest || loadGuestProgress();
  return Boolean(
    g.heroHookCompleted ||
      g.previewedLessons.length > 0 ||
      g.feltLabHandsPlayed > 0 ||
      g.dailyHandSolvedDates.length > 0
  );
}

export function clearGuestProgress() {
  safeRemoveItem(ACADEMY_GUEST_PROGRESS_KEY);
}

export async function syncGuestProgressToAccount({
  authedFetchFn,
  completedLessons = [],
} = {}) {
  const guest = loadGuestProgress();
  if (!hasGuestProgress(guest) || typeof authedFetchFn !== 'function') {
    return { syncedLessons: 0, failedLessonsCount: 0, hadGuestData: false };
  }
  const doneSet = new Set(Array.isArray(completedLessons) ? completedLessons : []);
  const pendingLessons = guest.previewedLessons.filter((id) => !doneSet.has(id));
  const failedLessons = [];
  let syncedLessons = 0;

  for (const lessonId of pendingLessons) {
    try {
      const res = await authedFetchFn('/api/training/academy/lesson-complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lessonId, timeSpentSeconds: 90 }),
      });
      if (res?.ok) {
        syncedLessons += 1;
      } else {
        failedLessons.push(lessonId);
      }
    } catch {
      failedLessons.push(lessonId);
    }
  }

  if (failedLessons.length === 0) {
    clearGuestProgress();
  } else {
    // Preserve only unsynced lessons for next retry; drop lessons already synced or completed
    saveGuestProgress({
      ...guest,
      previewedLessons: failedLessons,
    });
  }

  return {
    syncedLessons,
    failedLessonsCount: failedLessons.length,
    hadGuestData: true,
    heroHookCompleted: guest.heroHookCompleted,
    feltLabHandsPlayed: guest.feltLabHandsPlayed,
  };
}

// ---------------------------------------------------------------------------
// 3. Exact "Resume Where You Left Off" State
// ---------------------------------------------------------------------------

export function loadLastVisited() {
  const raw = readJsonObject(ACADEMY_LAST_VISITED_KEY, {});
  if (!raw.phaseId || !raw.courseId) return null;
  return {
    phaseId: String(raw.phaseId),
    courseId: String(raw.courseId),
    lessonId: raw.lessonId ? String(raw.lessonId) : null,
    lessonTitle: raw.lessonTitle ? String(raw.lessonTitle) : '',
    courseTitle: raw.courseTitle ? String(raw.courseTitle) : '',
    tab: raw.tab === 'lab' ? 'lab' : 'lesson',
    visitedAt: Number(raw.visitedAt || 0),
  };
}

export function saveLastVisited(entry = {}) {
  if (!entry?.phaseId || !entry?.courseId) return null;
  const rawVisitedAt = entry.visitedAt;
  const preservedTs =
    rawVisitedAt !== null &&
    rawVisitedAt !== undefined &&
    Number.isFinite(Number(rawVisitedAt)) &&
    Number(rawVisitedAt) > 0
      ? Number(rawVisitedAt)
      : Date.now();
  const payload = {
    phaseId: String(entry.phaseId),
    courseId: String(entry.courseId),
    lessonId: entry.lessonId ? String(entry.lessonId) : null,
    lessonTitle: entry.lessonTitle ? String(entry.lessonTitle) : '',
    courseTitle: entry.courseTitle ? String(entry.courseTitle) : '',
    tab: entry.tab === 'lab' ? 'lab' : 'lesson',
    visitedAt: preservedTs,
  };
  safeSetItem(ACADEMY_LAST_VISITED_KEY, JSON.stringify(payload));
  return payload;
}

// ---------------------------------------------------------------------------
// 4. 1-Click 30-Day Recurring ICS Study Reminder Calendar Generator
// ---------------------------------------------------------------------------

function pad2(n) {
  return String(Math.max(0, Math.floor(Number(n) || 0))).padStart(2, '0');
}

function formatIcsLocalDateTime(dateObj) {
  return [
    dateObj.getFullYear(),
    pad2(dateObj.getMonth() + 1),
    pad2(dateObj.getDate()),
    'T',
    pad2(dateObj.getHours()),
    pad2(dateObj.getMinutes()),
    '00',
  ].join('');
}

function foldIcsLine(line) {
  const maxOctets = 75;
  const encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
  const byteLen = (str) => (encoder ? encoder.encode(str).length : str.length);
  if (byteLen(line) <= maxOctets) return line;
  const chunks = [];
  let current = '';
  let limit = maxOctets;
  for (const ch of line) {
    if (byteLen(current + ch) > limit && current.length > 0) {
      chunks.push(current);
      current = ch;
      limit = maxOctets - 1;
    } else {
      current += ch;
    }
  }
  if (current.length > 0) chunks.push(current);
  return chunks.join('\r\n ');
}

export function buildStudyScheduleIcs({
  hour = 20,
  minute = 0,
  durationMinutes = 15,
  days = 30,
  startDate = null,
} = {}) {
  const safeHour =
    typeof hour === 'number' && Number.isFinite(hour)
      ? Math.max(0, Math.min(23, Math.floor(hour)))
      : hour !== null && hour !== undefined && String(hour).trim() !== '' && Number.isFinite(Number(hour))
        ? Math.max(0, Math.min(23, Math.floor(Number(hour))))
        : 20;
  const safeMinute =
    typeof minute === 'number' && Number.isFinite(minute)
      ? Math.max(0, Math.min(59, Math.floor(minute)))
      : minute !== null && minute !== undefined && String(minute).trim() !== '' && Number.isFinite(Number(minute))
        ? Math.max(0, Math.min(59, Math.floor(Number(minute))))
        : 0;
  const rawDuration = Number(durationMinutes);
  const safeDuration =
    Number.isFinite(rawDuration) && rawDuration > 0
      ? Math.min(90, Math.max(5, Math.floor(rawDuration)))
      : 15;
  const rawDays = Number(days);
  const safeDays =
    Number.isFinite(rawDays) && rawDays > 0
      ? Math.max(1, Math.min(60, Math.floor(rawDays)))
      : 30;

  const parsedStart = startDate ? new Date(startDate) : new Date();
  const hasValidStartDate = Boolean(startDate) && !Number.isNaN(parsedStart.getTime());
  const start = hasValidStartDate ? parsedStart : new Date();
  start.setHours(safeHour, safeMinute, 0, 0);
  if (!hasValidStartDate && start.getTime() < Date.now()) {
    start.setDate(start.getDate() + 1);
  }
  const end = new Date(start.getTime() + safeDuration * 60 * 1000);
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const uid = `sp-academy-30day-${start.getFullYear()}${pad2(start.getMonth() + 1)}${pad2(
    start.getDate()
  )}@smarter.poker`;

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Smarter.Poker//Zero-to-Hero Poker Academy//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${formatIcsLocalDateTime(start)}`,
    `DTEND:${formatIcsLocalDateTime(end)}`,
    `RRULE:FREQ=DAILY;COUNT=${safeDays}`,
    'SUMMARY:Smarter.Poker Academy - 15-Min Poker Study Session',
    'DESCRIPTION:Protect Your Streak! Complete 1 Micro-Lesson + 2 Mistake Vault Spots + 1 Interactive Lab at https://smarter.poker/hub/training/academy (Play-Credit Only, Free Poker Education).',
    'URL:https://smarter.poker/hub/training/academy',
    'BEGIN:VALARM',
    'TRIGGER:-PT10M',
    'ACTION:DISPLAY',
    'DESCRIPTION:Time For Your 15-Minute Smarter.Poker Academy Session!',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return `${lines.map(foldIcsLine).join('\r\n')}\r\n`;
}

export function downloadTextFile(filename, content, mimeType = 'text/plain;charset=utf-8') {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  try {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  } catch {
    return false;
  }
}

export function downloadStudyScheduleIcs(options = {}) {
  const ics = buildStudyScheduleIcs(options);
  return downloadTextFile('smarter-poker-academy-30-day-schedule.ics', ics, 'text/calendar;charset=utf-8');
}

// ---------------------------------------------------------------------------
// 5. 1-Click Personal Academy Coaching Dossier Builder
// ---------------------------------------------------------------------------

export function buildCoachingDossierMarkdown({
  progress = null,
  bookmarks = [],
  notes = [],
  recommendedDrills = [],
} = {}) {
  const generatedAt = new Date().toISOString().slice(0, 10);
  const overallPct = Number(
    progress?.overallMasteryPct ?? progress?.summary?.overallCompletionPct ?? 0
  );
  const completedCount = Array.isArray(progress?.completedLessons)
    ? progress.completedLessons.length
    : Array.isArray(progress?.completedLessonIds)
      ? progress.completedLessonIds.length
      : Number(progress?.summary?.completedLessonsCount || 0);
  const streak = Number(progress?.streakDays ?? progress?.enrollment?.streakDays ?? 0);
  const currentDay = Number(progress?.currentDay ?? progress?.enrollment?.currentDay ?? 1);
  const pillarMap = progress?.pillarScores && typeof progress.pillarScores === 'object'
    ? progress.pillarScores
    : {};
  const pillarList = Array.isArray(progress?.pillars) ? progress.pillars : [];
  const leakTopics = Array.isArray(progress?.leakRadar)
    ? progress.leakRadar
    : Array.isArray(progress?.beginnerLeakRadar)
      ? progress.beginnerLeakRadar
      : [];

  const pillarLines = FIVE_PILLARS.map((pillar) => {
    const fromArray = pillarList.find((p) => p?.id === pillar.id)?.scorePct;
    const score = Number(pillarMap[pillar.id] ?? fromArray ?? 0);
    return `- ${pillar.name}: ${Math.round(Number.isFinite(score) ? score : 0)}%`;
  });

  const lines = [
    '# Smarter.Poker Zero-to-Hero Poker Academy - Personal Coaching Dossier',
    `Generated: ${generatedAt}`,
    'URL: https://smarter.poker/hub/training/academy',
    '',
    '## Overall Progress Snapshot',
    `- Overall Mastery: ${overallPct}%`,
    `- Lessons Completed: ${completedCount} / 100`,
    `- Current Study Streak: ${streak} Day${streak === 1 ? '' : 's'}`,
    `- Study Day: Day ${currentDay} of 30`,
    '',
    '## 5-Pillar Readiness Breakdown',
    ...pillarLines,
    '',
  ];

  if (leakTopics.length > 0) {
    lines.push('## Priority Leaks To Fix Next');
    for (const item of leakTopics.slice(0, 5)) {
      const label = item?.label || item?.topic || item?.courseTitle || item?.pillar || 'Core Concept';
      const details = [];
      if (item?.missCount != null && Number.isFinite(Number(item.missCount))) {
        const misses = Math.max(0, Math.floor(Number(item.missCount)));
        details.push(`${misses} ${misses === 1 ? 'Miss' : 'Misses'}`);
      }
      if (item?.reviewLessonTitle) {
        details.push(`Review: ${item.reviewLessonTitle}`);
      }
      if (item?.courseTitle && item.courseTitle !== label) {
        details.push(`Course: ${item.courseTitle}`);
      }
      const suffix = details.length > 0 ? ` (${details.join(' | ')})` : '';
      lines.push(`- ${label}${suffix}`);
    }
    lines.push('');
  }

  if (recommendedDrills.length > 0) {
    lines.push('## Next Recommended GTO Training Drills');
    for (const drill of recommendedDrills.slice(0, 5)) {
      lines.push(`- ${drill.name || drill.id}: https://smarter.poker/hub/training/arena/${drill.id}?level=1`);
    }
    lines.push('');
  }

  if (Array.isArray(notes) && notes.length > 0) {
    lines.push('## Personal Lesson Takeaways');
    for (const n of notes.slice(0, 25)) {
      if (!n || typeof n !== 'object') continue;
      const heading = n.headline || n.lessonTitle || n.courseTitle || n.lessonId || n.id || 'Academy Lesson';
      const body = n.text || n.note || '';
      const savedTs = Number(n.savedAt || 0);
      const savedDate =
        savedTs > 0 && Number.isFinite(savedTs)
          ? ` (${new Date(savedTs).toISOString().slice(0, 10)})`
          : '';
      lines.push(`- [${heading}]${savedDate}: ${body}`);
    }
    lines.push('');
  }

  if (Array.isArray(bookmarks) && bookmarks.length > 0) {
    lines.push('## Bookmarked Lessons For Review');
    for (const b of bookmarks.slice(0, 25)) {
      if (!b || typeof b !== 'object') continue;
      const title = b.headline || b.lessonTitle || b.title || b.lessonId || b.id || 'Academy Lesson';
      const typeTag = b.type ? `[${String(b.type).toUpperCase()}] ` : '';
      const courseTag = b.courseTitle ? ` (${b.courseTitle})` : '';
      const snippet = b.text ? ` - ${b.text}` : '';
      lines.push(`- ${typeTag}${title}${courseTag}${snippet}`);
    }
    lines.push('');
  }

  lines.push('---');
  lines.push('Smarter.Poker Zero-to-Hero Poker Academy - Free, Play-Credit Only Poker Education.');
  return lines.join('\n');
}
