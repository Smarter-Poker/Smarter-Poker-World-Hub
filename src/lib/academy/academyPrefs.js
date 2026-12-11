import { assessmentScoreLabel } from './assessmentSummary.mjs';
/**
 * Zero-to-Hero Poker Academy - Preferences, Guest Continuity, Resume State,
 * 30-Day ICS Study Reminder & Personal Coaching Dossier
 * ===========================================================================
 * Pure browser-safe utilities with Private-Browsing storage guards.
 * Zero external dependencies, zero real-money claims.
 * ===========================================================================
 */

import { useEffect, useState } from 'react';
import { normalizeReaderPage } from './readerPage.mjs';
import { readGuestReceipt, forgetGuestReceipt, latestGuestCompletion, readGuestItem, writeGuestItem } from './guestReaderReceipts.mjs';
import { FIVE_PILLARS, ALL_LESSONS } from '../../content/academy/curriculum.js';
import { normalizeActiveCourse, normalizeFontSize } from './academyHeaderSettings.mjs';

export const ACADEMY_PREFS_KEY = 'sp_academy_prefs_v1';
export const CLUB_ARENA_TABLE_SETTINGS_KEY = 'club-arena-table-settings';
export const ACADEMY_GUEST_PROGRESS_KEY = 'sp_academy_guest_progress_v1';
export const ACADEMY_LAST_VISITED_KEY = 'sp_academy_last_visited_v1';
export const ACADEMY_PREFS_EVENT = 'sp-academy-prefs-changed';

const VALID_LINGO_LANGS = ['en', 'es', 'pt'];
// The course language is separate from the glossary language (lingoLang):
// courseLang decides the language of lessons, practice and graded questions
// (English or Spanish, the two the course is written in); lingoLang only
// decides the glossary and cheat sheet language. Neither sets the other.
export const VALID_COURSE_LANGS = Object.freeze(['en', 'es']);
export const COURSE_LANG_QUERY_PARAM = 'lang';

export function normalizeCourseLangPref(value) {
  const lang = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return VALID_COURSE_LANGS.includes(lang) ? lang : null;
}

/**
 * The course language for a view: an explicit ?lang=en|es wins for that view,
 * then the saved preference, then English.
 */
export function resolveCourseLang(queryValue, prefs) {
  const raw = Array.isArray(queryValue) ? queryValue[0] : queryValue;
  return normalizeCourseLangPref(raw) || normalizeCourseLangPref(prefs?.courseLang) || 'en';
}

export const DEFAULT_ACADEMY_PREFS = Object.freeze({
  fourColorDeck: true,
  colorBlindDeck: false,
  fontSize: 'md', // 'sm' | 'md' | 'lg' | 'xl' (academyHeaderSettings.mjs ACADEMY_FONT_SIZES)
  soundMuted: false,
  lingoLang: 'en', // 'en' | 'es' | 'pt'
  courseLang: 'en', // 'en' | 'es'
  // The course chosen in the global header's Academy settings. A page that
  // belongs to a course shows that course; this is used everywhere else.
  activeCourse: 'course-1', // 'course-1' | 'course-2'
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
  deckStyleUpdatedAt = Date.now(),
} = {}) {
  const existingArena = readRawJsonObject(CLUB_ARENA_TABLE_SETTINGS_KEY) || {};
  const nextFourColor = Boolean(fourColorDeck);
  const nextColorBlind = Boolean(colorBlindDeck);
  const resolvedUpdatedAt =
    Number.isFinite(Number(deckStyleUpdatedAt)) && Number(deckStyleUpdatedAt) > 0
      ? Number(deckStyleUpdatedAt)
      : Date.now();
  const nextArena = {
    ...existingArena,
    fourColorDeck: nextFourColor,
    colorBlindDeck: nextColorBlind,
    fourColorDeckExplicit: true,
    deckStyleUpdatedAt: resolvedUpdatedAt,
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

export const syncClubArenaDeckSettings = syncDeckPrefsToClubArena;

// ---------------------------------------------------------------------------
// 1. Visual & Accessibility Preferences (4-Color / Color-Blind Deck + Font + Sound)
// ---------------------------------------------------------------------------

export function loadAcademyPrefs() {
  const stored = readRawJsonObject(ACADEMY_PREFS_KEY);
  const arenaSettings = readRawJsonObject(CLUB_ARENA_TABLE_SETTINGS_KEY);
  const raw = { ...DEFAULT_ACADEMY_PREFS, ...(stored || {}) };

  const academyDeckUpdatedAt =
    Number.isFinite(Number(stored?.deckStyleUpdatedAt)) && Number(stored.deckStyleUpdatedAt) > 0
      ? Number(stored.deckStyleUpdatedAt)
      : 0;
  const arenaDeckUpdatedAt =
    Number.isFinite(Number(arenaSettings?.deckStyleUpdatedAt)) &&
    Number(arenaSettings.deckStyleUpdatedAt) > 0
      ? Number(arenaSettings.deckStyleUpdatedAt)
      : 0;

  const hasExplicitFourColor = Boolean(
    stored && Object.prototype.hasOwnProperty.call(stored, 'fourColorDeck')
  );
  const hasExplicitColorBlind = Boolean(
    stored && Object.prototype.hasOwnProperty.call(stored, 'colorBlindDeck')
  );
  const arenaHasColorBlind = typeof arenaSettings?.colorBlindDeck === 'boolean';
  const arenaHasFourColor = typeof arenaSettings?.fourColorDeck === 'boolean';

  const shouldAdoptArenaDeck = Boolean(
    (arenaDeckUpdatedAt > 0 && arenaDeckUpdatedAt > academyDeckUpdatedAt) ||
      (academyDeckUpdatedAt === 0 && arenaHasColorBlind)
  );

  const fourColorDeck = shouldAdoptArenaDeck
    ? arenaHasFourColor
      ? Boolean(arenaSettings.fourColorDeck)
      : hasExplicitFourColor
        ? Boolean(stored.fourColorDeck)
        : DEFAULT_ACADEMY_PREFS.fourColorDeck
    : hasExplicitFourColor
      ? Boolean(stored.fourColorDeck)
      : arenaHasFourColor
        ? Boolean(arenaSettings.fourColorDeck)
        : DEFAULT_ACADEMY_PREFS.fourColorDeck;

  const colorBlindDeck = shouldAdoptArenaDeck
    ? arenaHasColorBlind
      ? Boolean(arenaSettings.colorBlindDeck)
      : hasExplicitColorBlind
        ? Boolean(stored.colorBlindDeck)
        : DEFAULT_ACADEMY_PREFS.colorBlindDeck
    : hasExplicitColorBlind
      ? Boolean(stored.colorBlindDeck)
      : arenaHasColorBlind
        ? Boolean(arenaSettings.colorBlindDeck)
        : DEFAULT_ACADEMY_PREFS.colorBlindDeck;

  const resolvedDeckUpdatedAt = Math.max(academyDeckUpdatedAt, shouldAdoptArenaDeck ? arenaDeckUpdatedAt : 0);

  const fontSize = normalizeFontSize(raw.fontSize) || 'md';
  const rawLang = typeof raw.lingoLang === 'string' ? raw.lingoLang.trim().toLowerCase() : 'en';
  const lingoLang = VALID_LINGO_LANGS.includes(rawLang) ? rawLang : 'en';
  const courseLang = normalizeCourseLangPref(raw.courseLang) || 'en';
  const activeCourse = normalizeActiveCourse(raw.activeCourse) || 'course-1';
  return {
    fourColorDeck,
    colorBlindDeck,
    fontSize,
    soundMuted: Boolean(raw.soundMuted),
    lingoLang,
    courseLang,
    activeCourse,
    ...(resolvedDeckUpdatedAt > 0 ? { deckStyleUpdatedAt: resolvedDeckUpdatedAt } : {}),
  };
}

export function saveAcademyPrefs(patch = {}) {
  const safePatch = patch && typeof patch === 'object' ? patch : {};
  const stored = readRawJsonObject(ACADEMY_PREFS_KEY);
  const prev = loadAcademyPrefs();
  const hasFourColorInPatch =
    Object.prototype.hasOwnProperty.call(safePatch, 'fourColorDeck') &&
    safePatch.fourColorDeck !== undefined;
  const hasColorBlindInPatch =
    Object.prototype.hasOwnProperty.call(safePatch, 'colorBlindDeck') &&
    safePatch.colorBlindDeck !== undefined;
  const deckTouched = hasFourColorInPatch || hasColorBlindInPatch;

  const nextFourColorDeck = hasFourColorInPatch
    ? Boolean(safePatch.fourColorDeck)
    : prev.fourColorDeck;
  const nextColorBlindDeck = hasColorBlindInPatch
    ? Boolean(safePatch.colorBlindDeck)
    : hasFourColorInPatch && prev.colorBlindDeck === true
      ? false
      : prev.colorBlindDeck;

  const existingUpdatedAt =
    Number.isFinite(Number(stored?.deckStyleUpdatedAt)) && Number(stored.deckStyleUpdatedAt) > 0
      ? Number(stored.deckStyleUpdatedAt)
      : 0;
  const nextDeckStyleUpdatedAt = deckTouched ? Date.now() : existingUpdatedAt;

  const patchLang =
    typeof safePatch.lingoLang === 'string' ? safePatch.lingoLang.trim().toLowerCase() : null;
  const next = {
    fourColorDeck: nextFourColorDeck,
    colorBlindDeck: nextColorBlindDeck,
    fontSize: normalizeFontSize(safePatch.fontSize) || prev.fontSize,
    soundMuted:
      safePatch.soundMuted !== undefined ? Boolean(safePatch.soundMuted) : prev.soundMuted,
    lingoLang:
      patchLang && VALID_LINGO_LANGS.includes(patchLang) ? patchLang : prev.lingoLang,
    courseLang: normalizeCourseLangPref(safePatch.courseLang) || prev.courseLang,
    activeCourse: normalizeActiveCourse(safePatch.activeCourse) || prev.activeCourse,
    ...(nextDeckStyleUpdatedAt > 0 ? { deckStyleUpdatedAt: nextDeckStyleUpdatedAt } : {}),
  };
  safeSetItem(ACADEMY_PREFS_KEY, JSON.stringify(next));
  if (deckTouched) {
    syncClubArenaDeckSettings({
      fourColorDeck: next.fourColorDeck,
      colorBlindDeck: next.colorBlindDeck,
      deckStyleUpdatedAt: nextDeckStyleUpdatedAt,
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

export function subscribeAcademyPrefs(onChange) {
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
    return () => {};
  }

  const handlePrefsEvent = (e) => {
    if (typeof onChange !== 'function') return;
    if (e?.detail && typeof e.detail === 'object') {
      onChange(e.detail);
    } else {
      onChange(loadAcademyPrefs());
    }
  };

  const handleStorageEvent = (e) => {
    if (e?.key === CLUB_ARENA_TABLE_SETTINGS_KEY) {
      let arenaSettings = null;
      try {
        arenaSettings =
          typeof e.newValue === 'string' && e.newValue
            ? JSON.parse(e.newValue)
            : readRawJsonObject(CLUB_ARENA_TABLE_SETTINGS_KEY);
      } catch {
        arenaSettings = readRawJsonObject(CLUB_ARENA_TABLE_SETTINGS_KEY);
      }

      if (arenaSettings && typeof arenaSettings === 'object' && !Array.isArray(arenaSettings)) {
        const storedAcademy = readRawJsonObject(ACADEMY_PREFS_KEY) || {};
        const nextFourColor =
          typeof arenaSettings.fourColorDeck === 'boolean'
            ? arenaSettings.fourColorDeck
            : Boolean(storedAcademy.fourColorDeck ?? DEFAULT_ACADEMY_PREFS.fourColorDeck);
        const nextColorBlind =
          typeof arenaSettings.colorBlindDeck === 'boolean'
            ? arenaSettings.colorBlindDeck
            : Boolean(storedAcademy.colorBlindDeck ?? DEFAULT_ACADEMY_PREFS.colorBlindDeck);
        const arenaTs =
          Number.isFinite(Number(arenaSettings.deckStyleUpdatedAt)) &&
          Number(arenaSettings.deckStyleUpdatedAt) > 0
            ? Number(arenaSettings.deckStyleUpdatedAt)
            : Date.now();
        const syncedAcademy = {
          ...DEFAULT_ACADEMY_PREFS,
          ...storedAcademy,
          fourColorDeck: nextFourColor,
          colorBlindDeck: nextColorBlind,
          deckStyleUpdatedAt: Math.max(arenaTs, Number(storedAcademy.deckStyleUpdatedAt || 0)),
        };
        safeSetItem(ACADEMY_PREFS_KEY, JSON.stringify(syncedAcademy));
      }

      if (typeof onChange === 'function') {
        onChange(loadAcademyPrefs());
      }
      return;
    }

    if (!e?.key || e.key === ACADEMY_PREFS_KEY) {
      if (typeof onChange === 'function') {
        onChange(loadAcademyPrefs());
      }
    }
  };

  window.addEventListener(ACADEMY_PREFS_EVENT, handlePrefsEvent);
  window.addEventListener('storage', handleStorageEvent);

  return () => {
    window.removeEventListener(ACADEMY_PREFS_EVENT, handlePrefsEvent);
    window.removeEventListener('storage', handleStorageEvent);
  };
}

export function useAcademyPrefs() {
  const [prefs, setPrefs] = useState(DEFAULT_ACADEMY_PREFS);

  useEffect(() => {
    setPrefs(loadAcademyPrefs());
    return subscribeAcademyPrefs(setPrefs);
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
        fg: onLightCard ? '#B91C1C' : '#FECACA',
        bg: onLightCard ? '#FEE2E2' : 'rgba(220,38,38,0.22)',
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
        fg: onLightCard ? '#0F766E' : '#99F6E4',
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
        fg: onLightCard ? '#0369A1' : '#38BDF8',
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
  if (fontSize === 'xl') return { body: 19.5, heading: 21, lineHeight: 1.76 };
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

const guestPreviewIds = ALL_LESSONS.filter(lesson => lesson.previewFree).map(lesson => lesson.id);

export function loadGuestProgress() {
  let raw;
  try { raw = JSON.parse(readGuestItem(ACADEMY_GUEST_PROGRESS_KEY)); } catch { /* old or unavailable storage */ }
  if (!raw || typeof raw !== 'object') raw = DEFAULT_GUEST_PROGRESS;
  const partial = guestPreviewIds.map(readGuestReceipt).find(receipt => receipt && !receipt.completed && receipt.readerPage > 1);

  return {
    partialPreview: partial || null,
    syncOwnerId: typeof raw.syncOwnerId === 'string' ? raw.syncOwnerId : null,
    sessionId: typeof raw.sessionId === 'string' && raw.sessionId.trim() ? raw.sessionId.trim() : null,
    heroHookCompleted: Boolean(raw.heroHookCompleted),
    heroHookCorrect: Boolean(raw.heroHookCorrect),
    // A legacy local list recorded visits without any graded proof. Retain
    // notes and unrelated practice; the ordered previews may be earned afresh.
    previewedLessons: Array.isArray(raw.previewedLessons)
      ? raw.previewedLessons.filter(id => typeof id === 'string' && typeof raw.previewProofs?.[id] === 'string' && raw.previewProofs[id].length > 0)
      : [],
    previewProofs: raw.previewProofs && typeof raw.previewProofs === 'object' ? raw.previewProofs : {},
    feltLabHandsPlayed: Number(raw.feltLabHandsPlayed || 0),
    feltLabHandsCorrect: Number(raw.feltLabHandsCorrect || 0),
    dailyHandSolvedDates: Array.isArray(raw.dailyHandSolvedDates)
      ? raw.dailyHandSolvedDates.filter((d) => typeof d === 'string')
      : [],
    updatedAt: raw.updatedAt || null,
  };
}

function saveGuestProgress(next) {
  const existingSessionId =
    typeof next?.sessionId === 'string' && next.sessionId.trim()
      ? next.sessionId.trim()
      : `gs-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const payload = {
    ...next,
    sessionId: existingSessionId,
    updatedAt: new Date().toISOString(),
  };
  const { partialPreview, ...stored } = payload;
  writeGuestItem(ACADEMY_GUEST_PROGRESS_KEY, JSON.stringify(stored));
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

export function recordGuestLessonPreview(lessonId, guestProof) {
  if (!lessonId || typeof lessonId !== 'string' || typeof guestProof !== 'string' || !guestProof) return loadGuestProgress();
  const cur = loadGuestProgress();
  if (cur.previewedLessons.includes(lessonId) && cur.previewProofs[lessonId] === guestProof) return cur;
  return saveGuestProgress({
    ...cur,
    previewedLessons: [...new Set([...cur.previewedLessons, lessonId])].slice(-25),
    previewProofs: { ...cur.previewProofs, [lessonId]: guestProof },
  });
}

export function clearGuestPreviewCredits() {
  for (const id of [...guestPreviewIds, latestGuestCompletion]) forgetGuestReceipt(id);
  return saveGuestProgress({ ...loadGuestProgress(), previewedLessons: [], previewProofs: {} });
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

export function hasGuestCourseToTransfer(userId) {
  const guest = loadGuestProgress();
  return Boolean(userId && (!guest.syncOwnerId || guest.syncOwnerId === userId) &&
    (guest.partialPreview || guest.previewedLessons.length));
}

export function hasGuestProgress(guest) {
  const g = guest || loadGuestProgress();
  return Boolean(
    g.partialPreview || g.heroHookCompleted ||
      g.previewedLessons.length > 0 ||
      g.feltLabHandsPlayed > 0 ||
      g.dailyHandSolvedDates.length > 0
  );
}

export function clearGuestProgress() {
  writeGuestItem(ACADEMY_GUEST_PROGRESS_KEY, null);
}

function fnv32(input, seed = 2166136261) {
  let h = seed >>> 0;
  const s = String(input || '');
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function resolveGuestSyncUserId(explicitUserId) {
  if (typeof explicitUserId === 'string' && explicitUserId.trim()) {
    return explicitUserId.trim();
  }
  const authObj = readRawJsonObject('smarter-poker-auth');
  if (typeof authObj?.user?.id === 'string' && authObj.user.id.trim()) {
    return authObj.user.id.trim();
  }
  const headerUser = readRawJsonObject('sp-cached-header-user');
  if (typeof headerUser?.id === 'string' && headerUser.id.trim()) {
    return headerUser.id.trim();
  }
  return 'authenticated-user';
}

export function buildDeterministicGuestLabRunId(userId, guestSessionSeed) {
  const base = `sp-academy-guest-lab-v1|${String(userId || 'anon')}|${String(guestSessionSeed || 'default')}`;
  const h1 = fnv32(`${base}|0`, 0x811c9dc5).toString(16).padStart(8, '0');
  const h2 = fnv32(`${base}|1`, 0x9e3779b9).toString(16).padStart(8, '0');
  const h3 = fnv32(`${base}|2`, 0x85ebca6b).toString(16).padStart(8, '0');
  const h4 = fnv32(`${base}|3`, 0xc2b2ae35).toString(16).padStart(8, '0');
  const variantNibble = ['8', '9', 'a', 'b'][parseInt(h3[0], 16) & 3];
  return `${h1}-${h2.slice(0, 4)}-4${h2.slice(5, 8)}-${variantNibble}${h3.slice(1, 4)}-${h3.slice(4, 8)}${h4}`;
}

let guestSyncPromise = null;
let guestSyncOwner = null;

async function executeSyncGuestProgressToAccount({
  authedFetchFn,
  completedLessons = [],
  userId = null,
} = {}) {
  const guest = loadGuestProgress();
  if (!hasGuestProgress(guest) || typeof authedFetchFn !== 'function' || (guest.syncOwnerId && userId !== guest.syncOwnerId)) {
    return {
      syncedLessons: 0,
      discardedLessonsCount: 0,
      failedLessonsCount: 0,
      syncedLabRun: false,
      hadGuestData: false,
    };
  }
  if (userId && !guest.syncOwnerId) {
    guest.syncOwnerId = userId;
    saveGuestProgress(guest);
  }
  const doneSet = new Set(Array.isArray(completedLessons) ? completedLessons : []);
  const pendingLessons = [...new Set(guest.previewedLessons)].filter((id) => !doneSet.has(id)).sort();
  const failedLessons = [];
  let syncedLessons = 0;
  let discardedLessonsCount = 0;

  for (const lessonId of pendingLessons) {
    try {
      const res = await authedFetchFn('/api/training/academy/lesson-complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'claim-preview', lessonId, guestProof: guest.previewProofs[lessonId], expectedUserId: userId }),
      });
      if (res?.ok) {
        syncedLessons += 1;
      } else if ([400, 403, 422].includes(res?.status)) {
        discardedLessonsCount += 1;
      } else {
        failedLessons.push(lessonId);
      }
    } catch {
      failedLessons.push(lessonId);
    }
  }

  // Read the original per-lesson receipt so already-installed browsers transfer
  // an unfinished preview even if they never created a completion record.
  let syncedReaderPage = 0;
  let partialRetry = false;
  const partial = guest.partialPreview;
  if (partial && !doneSet.has(partial.lessonId)) {
    try {
      const res = await authedFetchFn('/api/training/academy/lesson-complete', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'claim-preview-page', lessonId: partial.lessonId,
          guestProof: partial.guestProof, expectedUserId: userId }),
      });
      if (res?.ok) {
        const receipt = await res.json();
        if (receipt?.success && receipt.userId === userId && Number.isInteger(receipt.readerPage) &&
            receipt.readerPage >= partial.readerPage) syncedReaderPage = receipt.readerPage;
        else partialRetry = true;
      } else if (![400, 403, 422].includes(res?.status)) partialRetry = true;
    } catch { partialRetry = true; }
  }
  if (partial && !partialRetry) forgetGuestReceipt(partial.lessonId, partial.guestProof);
  for (const id of guest.previewedLessons) {
    if (!failedLessons.includes(id)) {
      forgetGuestReceipt(id, guest.previewProofs[id]);
      forgetGuestReceipt(latestGuestCompletion, guest.previewProofs[id]);
    }
  }

  let syncedLabRun = false;
  let labSyncRetryNeeded = false;
  let clientRunId = null;

  if (guest.feltLabHandsPlayed > 0) {
    const resolvedUid = resolveGuestSyncUserId(userId);
    const sessionToken =
      guest.sessionId ||
      guest.updatedAt ||
      `${guest.feltLabHandsPlayed}:${guest.feltLabHandsCorrect}`;
    clientRunId = buildDeterministicGuestLabRunId(resolvedUid, sessionToken);
    const boundedCorrect = Math.max(
      0,
      Math.min(guest.feltLabHandsPlayed, guest.feltLabHandsCorrect)
    );
    try {
      const labRes = await authedFetchFn('/api/training/academy/lab-run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          labId: 'felt-lab',
          mode: 'guest_sync', expectedUserId: userId,
          tier: 1,
          correctCount: boundedCorrect,
          totalCount: guest.feltLabHandsPlayed,
          clientRunId,
          metadata: { source: 'guest_continuity_sync' },
        }),
      });
      if (labRes?.ok) {
        syncedLabRun = true;
      } else if (labRes?.status !== 400 && labRes?.status !== 403) {
        labSyncRetryNeeded = true;
      }
    } catch {
      labSyncRetryNeeded = true;
    }
  }

  if (failedLessons.length === 0 && !labSyncRetryNeeded && !partialRetry) {
    clearGuestProgress();
  } else {
    // Preserve only unsynced transient failures for retry; drop completed and 400/403 lessons
    saveGuestProgress({
      ...guest,
      previewedLessons: failedLessons,
      feltLabHandsPlayed: labSyncRetryNeeded ? guest.feltLabHandsPlayed : 0,
      feltLabHandsCorrect: labSyncRetryNeeded ? guest.feltLabHandsCorrect : 0,
    });
  }

  return {
    syncedLessons, syncedReaderPage,
    courseTransferPending: partialRetry || failedLessons.length > 0,
    discardedLessonsCount,
    failedLessonsCount: failedLessons.length,
    syncedLabRun,
    clientRunId,
    hadGuestData: true,
    heroHookCompleted: guest.heroHookCompleted,
    feltLabHandsPlayed: guest.feltLabHandsPlayed,
  };
}

export async function syncGuestProgressToAccount(options = {}) {
  if (guestSyncPromise) {
    if (guestSyncOwner === (options.userId || null)) return guestSyncPromise;
    await guestSyncPromise.catch(() => {});
    return syncGuestProgressToAccount(options);
  }
  guestSyncOwner = options.userId || null;
  guestSyncPromise = executeSyncGuestProgressToAccount(options).finally(() => {
    guestSyncPromise = null;
  });
  return guestSyncPromise;
}

// ---------------------------------------------------------------------------
// 3. Exact "Resume Where You Left Off" State
// ---------------------------------------------------------------------------

export function loadLastVisited(storageKey = ACADEMY_LAST_VISITED_KEY) {
  const raw = readJsonObject(storageKey, {});
  if (!raw.phaseId || !raw.courseId) return null;
  return {
    phaseId: String(raw.phaseId),
    courseId: String(raw.courseId),
    lessonId: raw.lessonId ? String(raw.lessonId) : null,
    lessonTitle: raw.lessonTitle ? String(raw.lessonTitle) : '',
    courseTitle: raw.courseTitle ? String(raw.courseTitle) : '',
    tab: raw.tab === 'lab' ? 'lab' : 'lesson',
    ...(raw.tab === 'lab' && raw.labId ? { labId: String(raw.labId) } : {}),
    ...(raw.tab === 'lab' && raw.lastReadLessonId ? { lastReadLessonId: String(raw.lastReadLessonId) } : {}),
    ...(raw.tab === 'lab' ? { lastReadPage: normalizeReaderPage(raw.lastReadPage) } : { readerPage: normalizeReaderPage(raw.readerPage) }),
    visitedAt: Number(raw.visitedAt || 0),
  };
}

export function saveLastVisited(entry = {}, storageKey = ACADEMY_LAST_VISITED_KEY) {
  if (!entry?.phaseId || !entry?.courseId) return null;
  const rawVisitedAt = entry.visitedAt;
  const preservedTs =
    rawVisitedAt !== null &&
    rawVisitedAt !== undefined &&
    Number.isFinite(Number(rawVisitedAt)) &&
    Number(rawVisitedAt) > 0
      ? Number(rawVisitedAt)
      : Date.now();
  // A lab has a parent lesson even when the player has never opened its reader.
  // Keep the last real lesson separately so a practice visit preserves the Home action.
  const previous = entry.tab === 'lab' ? loadLastVisited(storageKey) : null;
  const lastReadLessonId = entry.lastReadLessonId || (previous?.tab === 'lesson' ? previous.lessonId : previous?.lastReadLessonId);
  const lastReadPage = entry.lastReadLessonId ? entry.lastReadPage : previous?.tab === 'lesson' ? previous.readerPage : previous?.lastReadPage;
  const payload = {
    phaseId: String(entry.phaseId),
    courseId: String(entry.courseId),
    lessonId: entry.lessonId ? String(entry.lessonId) : null,
    lessonTitle: entry.lessonTitle ? String(entry.lessonTitle) : '',
    courseTitle: entry.courseTitle ? String(entry.courseTitle) : '',
    tab: entry.tab === 'lab' ? 'lab' : 'lesson',
    ...(entry.tab === 'lab' && entry.labId ? { labId: String(entry.labId) } : {}),
    ...(entry.tab === 'lab' && lastReadLessonId ? { lastReadLessonId: String(lastReadLessonId) } : {}),
    ...(entry.tab === 'lab' ? { lastReadPage: normalizeReaderPage(lastReadPage) } : { readerPage: normalizeReaderPage(entry.readerPage) }),
    visitedAt: preservedTs,
  };
  safeSetItem(storageKey, JSON.stringify(payload));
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
    progress?.summary?.overallCompletionPct ?? progress?.overallMasteryPct ?? 0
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
    `- Reading Completion: ${overallPct}%`,
    `- First Official Submissions: ${assessmentScoreLabel(progress?.assessedMastery?.first)}`,
    `- Best Official Submissions: ${assessmentScoreLabel(progress?.assessedMastery?.best)}`,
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
    for (const n of notes) {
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
    for (const b of bookmarks) {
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
