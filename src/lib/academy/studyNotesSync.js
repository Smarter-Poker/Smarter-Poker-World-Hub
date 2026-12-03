/**
 * Cross-Device Cloud Sync for Zero-to-Hero Poker Academy Bookmarks, Notes & Extended State
 * ═══════════════════════════════════════════════════════════════════════════
 * Merges localStorage keys:
 *   - 'sp_academy_bookmarks_v1'
 *   - 'sp_academy_lesson_notes_v1'
 *   - 'sp_academy_prefs_v1'
 *   - 'sp_academy_last_visited_v1'
 *   - 'sp_academy_lingo_mastered_v1'
 *   - 'sp_academy_casino_walkthrough_v1' (mirrored with 'sp_academy_first_night_v1')
 *   - 'sp_academy_grad_bridge_v1'
 * with the canonical server-backed /api/training/tool-records store
 * (tool_id: 'academy-study-notes') whenever the learner is authenticated.
 *
 * Strictly guarded behind getAccessToken() so signed-out visitors never fire
 * 401 requests.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import {
  ACADEMY_LAST_VISITED_KEY,
  ACADEMY_PREFS_KEY,
  loadAcademyPrefs,
  loadLastVisited,
  saveAcademyPrefs,
  saveLastVisited,
} from './academyPrefs.js';

export const ACADEMY_BOOKMARKS_KEY = 'sp_academy_bookmarks_v1';
export const ACADEMY_LESSON_NOTES_KEY = 'sp_academy_lesson_notes_v1';
export const ACADEMY_LINGO_MASTERED_KEY = 'sp_academy_lingo_mastered_v1';
export const ACADEMY_CASINO_WALKTHROUGH_KEY = 'sp_academy_casino_walkthrough_v1';
const LEGACY_FIRST_NIGHT_KEY = 'sp_academy_first_night_v1';
export const ACADEMY_GRAD_BRIDGE_KEY = 'sp_academy_grad_bridge_v1';

const TOOL_ID = 'academy-study-notes';
const RECORD_KEY = 'study_notes_snapshot';

function readJsonArray(key) {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeJsonArray(key, items) {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.setItem(key, JSON.stringify(Array.isArray(items) ? items : []));
    return true;
  } catch {
    return false;
  }
}

function readJsonObject(key) {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeJsonObject(key, obj) {
  if (typeof window === 'undefined') return false;
  try {
    const safe = obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : {};
    window.localStorage.setItem(key, JSON.stringify(safe));
    return true;
  } catch {
    return false;
  }
}

function extractStringList(input) {
  if (Array.isArray(input)) {
    return input
      .filter((v) => typeof v === 'string' && v.trim().length > 0)
      .map((v) => v.trim());
  }
  if (input && typeof input === 'object') {
    return Object.entries(input)
      .filter(([, val]) => Boolean(val))
      .map(([k]) => String(k).trim())
      .filter(Boolean);
  }
  return [];
}

export function mergeLingoMastered(localSlugs = [], remoteSlugs = []) {
  const seen = new Set();
  const out = [];
  for (const slug of [...extractStringList(remoteSlugs), ...extractStringList(localSlugs)]) {
    if (!seen.has(slug)) {
      seen.add(slug);
      out.push(slug);
    }
  }
  return out.slice(0, 300);
}

export function mergeGradBridge(localBridge = [], remoteBridge = []) {
  const seen = new Set();
  const out = [];
  for (const id of [...extractStringList(remoteBridge), ...extractStringList(localBridge)]) {
    if (!seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out.slice(0, 100);
}

export function mergeCasinoWalkthrough(localState = {}, remoteState = {}) {
  const localObj =
    localState && typeof localState === 'object' && !Array.isArray(localState) ? localState : {};
  const remoteObj =
    remoteState && typeof remoteState === 'object' && !Array.isArray(remoteState)
      ? remoteState
      : {};
  const keys = new Set([...Object.keys(remoteObj), ...Object.keys(localObj)]);
  const merged = {};

  for (const key of keys) {
    const a = localObj[key];
    const b = remoteObj[key];
    if (a === undefined) {
      merged[key] = b;
      continue;
    }
    if (b === undefined) {
      merged[key] = a;
      continue;
    }

    if (typeof a === 'boolean' || typeof b === 'boolean') {
      merged[key] = Boolean(a || b);
    } else if (typeof a === 'number' || typeof b === 'number') {
      const numA = Number(a);
      const numB = Number(b);
      if (Number.isFinite(numA) && Number.isFinite(numB)) {
        merged[key] = Math.max(numA, numB);
      } else {
        merged[key] = Number.isFinite(numA) ? numA : Number.isFinite(numB) ? numB : 0;
      }
    } else if (Array.isArray(a) || Array.isArray(b)) {
      const arrA = Array.isArray(a) ? a : [];
      const arrB = Array.isArray(b) ? b : [];
      const seen = new Set();
      const combined = [];
      for (const item of [...arrB, ...arrA]) {
        const token = typeof item === 'string' || typeof item === 'number' ? String(item) : JSON.stringify(item);
        if (!seen.has(token)) {
          seen.add(token);
          combined.push(item);
        }
      }
      merged[key] = combined;
    } else if (a && b && typeof a === 'object' && typeof b === 'object') {
      merged[key] = mergeCasinoWalkthrough(a, b);
    } else {
      merged[key] = a || b;
    }
  }

  return merged;
}

function readLocalLingoMastered() {
  return mergeLingoMastered(readJsonArray(ACADEMY_LINGO_MASTERED_KEY), []);
}

function readLocalGradBridge() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(ACADEMY_GRAD_BRIDGE_KEY);
    if (!raw) return [];
    return mergeGradBridge(JSON.parse(raw), []);
  } catch {
    return [];
  }
}

function readLocalCasinoWalkthrough() {
  const primary = readJsonObject(ACADEMY_CASINO_WALKTHROUGH_KEY);
  const legacy = readJsonObject(LEGACY_FIRST_NIGHT_KEY);
  return mergeCasinoWalkthrough(primary, legacy);
}

function writeLocalCasinoWalkthrough(state) {
  const safe = state && typeof state === 'object' && !Array.isArray(state) ? state : {};
  const wrote = writeJsonObject(ACADEMY_CASINO_WALKTHROUGH_KEY, safe);
  if (typeof window !== 'undefined' && Object.keys(safe).length > 0) {
    try {
      const existingLegacy = window.localStorage.getItem(LEGACY_FIRST_NIGHT_KEY);
      if (existingLegacy || safe.completed || safe.picks) {
        window.localStorage.setItem(LEGACY_FIRST_NIGHT_KEY, JSON.stringify(safe));
      }
    } catch {
      // Ignore storage quota errors
    }
  }
  return wrote;
}

function hasArrayAdditions(mergedArr = [], remoteArr = []) {
  const remoteSet = new Set(extractStringList(remoteArr));
  return extractStringList(mergedArr).some((item) => !remoteSet.has(item));
}

function hasWalkthroughAdditions(mergedObj = {}, remoteObj = {}) {
  try {
    return JSON.stringify(mergedObj || {}) !== JSON.stringify(remoteObj || {});
  } catch {
    return false;
  }
}

export function mergeStudyItems(localItems = [], remoteItems = []) {
  const byId = new Map();
  for (const item of [...(remoteItems || []), ...(localItems || [])]) {
    if (!item || !item.id) continue;
    const prev = byId.get(item.id);
    const prevTs = Number(prev?.savedAt || 0);
    const nextTs = Number(item.savedAt || 0);
    if (!prev || nextTs >= prevTs) {
      byId.set(item.id, item);
    }
  }
  return Array.from(byId.values()).sort((a, b) => Number(b.savedAt || 0) - Number(a.savedAt || 0));
}

function hasLocalAdditionsOrUpdates(mergedItems = [], remoteItems = []) {
  const remoteById = new Map();
  for (const item of remoteItems || []) {
    if (item && item.id) {
      remoteById.set(item.id, Number(item.savedAt || 0));
    }
  }
  for (const item of mergedItems || []) {
    if (!item || !item.id) continue;
    if (!remoteById.has(item.id)) return true;
    const remoteTs = remoteById.get(item.id);
    if (Number(item.savedAt || 0) > remoteTs) return true;
  }
  return false;
}

export async function hydrateAcademyStudyNotes({ authedFetchFn, getAccessTokenFn } = {}) {
  const localBookmarks = readJsonArray(ACADEMY_BOOKMARKS_KEY);
  const localNotes = readJsonArray(ACADEMY_LESSON_NOTES_KEY);
  const localLingoMastered = readLocalLingoMastered();
  const localCasinoWalkthrough = readLocalCasinoWalkthrough();
  const localGradBridge = readLocalGradBridge();

  if (
    typeof window === 'undefined' ||
    typeof authedFetchFn !== 'function' ||
    typeof getAccessTokenFn !== 'function' ||
    !getAccessTokenFn()
  ) {
    return {
      bookmarks: localBookmarks,
      notes: localNotes,
      lingoMastered: localLingoMastered,
      casinoWalkthrough: localCasinoWalkthrough,
      gradBridge: localGradBridge,
      synced: false,
    };
  }

  try {
    const res = await authedFetchFn(`/api/training/tool-records?tool_id=${TOOL_ID}&limit=5`);
    if (!res.ok) {
      return {
        bookmarks: localBookmarks,
        notes: localNotes,
        lingoMastered: localLingoMastered,
        casinoWalkthrough: localCasinoWalkthrough,
        gradBridge: localGradBridge,
        synced: false,
      };
    }
    const json = await res.json();
    const records = Array.isArray(json?.records) ? json.records : [];
    const latest = records.find(
      (r) =>
        r?.payload &&
        (Array.isArray(r.payload.bookmarks) ||
          Array.isArray(r.payload.notes) ||
          Array.isArray(r.payload.lingoMastered) ||
          Array.isArray(r.payload.gradBridge) ||
          (r.payload.casinoWalkthrough && typeof r.payload.casinoWalkthrough === 'object') ||
          (r.payload.prefs && typeof r.payload.prefs === 'object'))
    );
    const localVisited = loadLastVisited();
    const hasAnyLocalState =
      localBookmarks.length > 0 ||
      localNotes.length > 0 ||
      Boolean(localVisited) ||
      localLingoMastered.length > 0 ||
      Object.keys(localCasinoWalkthrough).length > 0 ||
      localGradBridge.length > 0;

    if (!latest) {
      // Push pre-login local notes, bookmarks, or extended state so they are never stranded
      if (hasAnyLocalState) {
        await persistAcademyStudyNotes({
          bookmarks: localBookmarks,
          notes: localNotes,
          prefs: loadAcademyPrefs(),
          lastVisited: localVisited,
          lingoMastered: localLingoMastered,
          casinoWalkthrough: localCasinoWalkthrough,
          gradBridge: localGradBridge,
          authedFetchFn,
          getAccessTokenFn,
        });
      }
      return {
        bookmarks: localBookmarks,
        notes: localNotes,
        prefs: loadAcademyPrefs(),
        lastVisited: localVisited,
        lingoMastered: localLingoMastered,
        casinoWalkthrough: localCasinoWalkthrough,
        gradBridge: localGradBridge,
        synced: true,
      };
    }

    const remoteBookmarks = Array.isArray(latest.payload.bookmarks) ? latest.payload.bookmarks : [];
    const remoteNotes = Array.isArray(latest.payload.notes) ? latest.payload.notes : [];
    const remoteLingoMastered = extractStringList(latest.payload.lingoMastered);
    const remoteCasinoWalkthrough =
      latest.payload.casinoWalkthrough &&
      typeof latest.payload.casinoWalkthrough === 'object' &&
      !Array.isArray(latest.payload.casinoWalkthrough)
        ? latest.payload.casinoWalkthrough
        : {};
    const remoteGradBridge = extractStringList(latest.payload.gradBridge);

    const mergedBookmarks = mergeStudyItems(localBookmarks, remoteBookmarks);
    const mergedNotes = mergeStudyItems(localNotes, remoteNotes);
    const mergedLingoMastered = mergeLingoMastered(localLingoMastered, remoteLingoMastered);
    const mergedCasinoWalkthrough = mergeCasinoWalkthrough(
      localCasinoWalkthrough,
      remoteCasinoWalkthrough
    );
    const mergedGradBridge = mergeGradBridge(localGradBridge, remoteGradBridge);

    writeJsonArray(ACADEMY_BOOKMARKS_KEY, mergedBookmarks);
    writeJsonArray(ACADEMY_LESSON_NOTES_KEY, mergedNotes);
    writeJsonArray(ACADEMY_LINGO_MASTERED_KEY, mergedLingoMastered);
    writeLocalCasinoWalkthrough(mergedCasinoWalkthrough);
    writeJsonArray(ACADEMY_GRAD_BRIDGE_KEY, mergedGradBridge);

    if (latest.payload.prefs && typeof latest.payload.prefs === 'object') {
      saveAcademyPrefs(latest.payload.prefs);
    }

    const remoteVisited =
      latest.payload.lastVisited && typeof latest.payload.lastVisited === 'object'
        ? latest.payload.lastVisited
        : null;
    const remoteTs = Number(remoteVisited?.visitedAt || 0);
    const localTs = Number(localVisited?.visitedAt || 0);
    if (remoteVisited && (!localVisited || remoteTs > localTs)) {
      // Preserve exact remoteTs instead of clobbering with Date.now()
      saveLastVisited({
        ...remoteVisited,
        visitedAt: remoteTs > 0 ? remoteTs : undefined,
      });
    }

    const nextLastVisited = loadLastVisited();
    const needsPushBack =
      hasLocalAdditionsOrUpdates(mergedBookmarks, remoteBookmarks) ||
      hasLocalAdditionsOrUpdates(mergedNotes, remoteNotes) ||
      Boolean(localVisited && localTs > remoteTs) ||
      hasArrayAdditions(mergedLingoMastered, remoteLingoMastered) ||
      hasArrayAdditions(mergedGradBridge, remoteGradBridge) ||
      hasWalkthroughAdditions(mergedCasinoWalkthrough, remoteCasinoWalkthrough);

    if (needsPushBack) {
      await persistAcademyStudyNotes({
        bookmarks: mergedBookmarks,
        notes: mergedNotes,
        prefs: loadAcademyPrefs(),
        lastVisited: nextLastVisited,
        lingoMastered: mergedLingoMastered,
        casinoWalkthrough: mergedCasinoWalkthrough,
        gradBridge: mergedGradBridge,
        authedFetchFn,
        getAccessTokenFn,
      });
    }

    return {
      bookmarks: mergedBookmarks,
      notes: mergedNotes,
      prefs: loadAcademyPrefs(),
      lastVisited: nextLastVisited,
      lingoMastered: mergedLingoMastered,
      casinoWalkthrough: mergedCasinoWalkthrough,
      gradBridge: mergedGradBridge,
      synced: true,
    };
  } catch {
    return {
      bookmarks: localBookmarks,
      notes: localNotes,
      lingoMastered: localLingoMastered,
      casinoWalkthrough: localCasinoWalkthrough,
      gradBridge: localGradBridge,
      synced: false,
    };
  }
}

export async function persistAcademyStudyNotes({
  bookmarks,
  notes,
  prefs,
  lastVisited,
  lingoMastered,
  casinoWalkthrough,
  gradBridge,
  authedFetchFn,
  getAccessTokenFn,
} = {}) {
  const nextBookmarks = Array.isArray(bookmarks) ? bookmarks : readJsonArray(ACADEMY_BOOKMARKS_KEY);
  const nextNotes = Array.isArray(notes) ? notes : readJsonArray(ACADEMY_LESSON_NOTES_KEY);
  const nextPrefs = prefs && typeof prefs === 'object' ? saveAcademyPrefs(prefs) : loadAcademyPrefs();
  const nextLastVisited =
    lastVisited && typeof lastVisited === 'object'
      ? saveLastVisited(lastVisited)
      : loadLastVisited();
  const nextLingoMastered =
    lingoMastered !== undefined
      ? mergeLingoMastered(lingoMastered, [])
      : readLocalLingoMastered();
  const nextCasinoWalkthrough =
    casinoWalkthrough && typeof casinoWalkthrough === 'object' && !Array.isArray(casinoWalkthrough)
      ? mergeCasinoWalkthrough(casinoWalkthrough, readLocalCasinoWalkthrough())
      : readLocalCasinoWalkthrough();
  const nextGradBridge =
    gradBridge !== undefined ? mergeGradBridge(gradBridge, []) : readLocalGradBridge();

  writeJsonArray(ACADEMY_BOOKMARKS_KEY, nextBookmarks);
  writeJsonArray(ACADEMY_LESSON_NOTES_KEY, nextNotes);
  writeJsonArray(ACADEMY_LINGO_MASTERED_KEY, nextLingoMastered);
  writeLocalCasinoWalkthrough(nextCasinoWalkthrough);
  writeJsonArray(ACADEMY_GRAD_BRIDGE_KEY, nextGradBridge);

  if (
    typeof window === 'undefined' ||
    typeof authedFetchFn !== 'function' ||
    typeof getAccessTokenFn !== 'function' ||
    !getAccessTokenFn()
  ) {
    return false;
  }

  try {
    const total = nextBookmarks.length + nextNotes.length;
    const res = await authedFetchFn('/api/training/tool-records', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tool_id: TOOL_ID,
        record_key: RECORD_KEY,
        record_type: RECORD_KEY,
        title: `Academy Study Notes (${total})`,
        summary: `${nextBookmarks.length} Bookmarks, ${nextNotes.length} Personal Notes`,
        payload: {
          bookmarks: nextBookmarks.slice(0, 120),
          notes: nextNotes.slice(0, 120),
          prefs: nextPrefs,
          lastVisited: nextLastVisited,
          lingoMastered: nextLingoMastered.slice(0, 300),
          casinoWalkthrough: nextCasinoWalkthrough,
          gradBridge: nextGradBridge.slice(0, 100),
          keys: [
            ACADEMY_PREFS_KEY,
            ACADEMY_LAST_VISITED_KEY,
            ACADEMY_LINGO_MASTERED_KEY,
            ACADEMY_CASINO_WALKTHROUGH_KEY,
            ACADEMY_GRAD_BRIDGE_KEY,
          ],
        },
      }),
    });
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

let _extendedSyncTimer = null;

/**
 * Update any subset of Academy extended client state in localStorage immediately
 * (`prefs`, `lingoMastered`, `casinoWalkthrough`, `gradBridge`, `lastVisited`,
 * `bookmarks`, `notes`) and schedule a debounced, non-blocking cloud sync when
 * signed in (strictly guarded behind `getAccessToken()` so zero signed-out 401s
 * ever occur).
 */
export function syncAcademyExtendedState(partialPatch = {}, options = {}) {
  const patch = partialPatch && typeof partialPatch === 'object' ? partialPatch : {};
  const opts = options && typeof options === 'object' ? options : {};

  let nextPrefs = loadAcademyPrefs();
  if (patch.prefs && typeof patch.prefs === 'object') {
    nextPrefs = saveAcademyPrefs(patch.prefs);
  }

  let nextLastVisited = loadLastVisited();
  if (patch.lastVisited && typeof patch.lastVisited === 'object') {
    nextLastVisited = saveLastVisited(patch.lastVisited);
  }

  let nextBookmarks = readJsonArray(ACADEMY_BOOKMARKS_KEY);
  if (Array.isArray(patch.bookmarks)) {
    nextBookmarks = patch.bookmarks;
    writeJsonArray(ACADEMY_BOOKMARKS_KEY, nextBookmarks);
  }

  let nextNotes = readJsonArray(ACADEMY_LESSON_NOTES_KEY);
  if (Array.isArray(patch.notes)) {
    nextNotes = patch.notes;
    writeJsonArray(ACADEMY_LESSON_NOTES_KEY, nextNotes);
  }

  let nextLingoMastered = readLocalLingoMastered();
  if (patch.lingoMastered !== undefined) {
    nextLingoMastered =
      opts.replace === true
        ? mergeLingoMastered(patch.lingoMastered, [])
        : mergeLingoMastered(patch.lingoMastered, nextLingoMastered);
    writeJsonArray(ACADEMY_LINGO_MASTERED_KEY, nextLingoMastered);
  }

  let nextCasinoWalkthrough = readLocalCasinoWalkthrough();
  if (
    patch.casinoWalkthrough &&
    typeof patch.casinoWalkthrough === 'object' &&
    !Array.isArray(patch.casinoWalkthrough)
  ) {
    nextCasinoWalkthrough =
      opts.replace === true
        ? { ...patch.casinoWalkthrough }
        : mergeCasinoWalkthrough(patch.casinoWalkthrough, nextCasinoWalkthrough);
    writeLocalCasinoWalkthrough(nextCasinoWalkthrough);
  }

  let nextGradBridge = readLocalGradBridge();
  if (patch.gradBridge !== undefined) {
    nextGradBridge =
      opts.replace === true
        ? mergeGradBridge(patch.gradBridge, [])
        : mergeGradBridge(patch.gradBridge, nextGradBridge);
    writeJsonArray(ACADEMY_GRAD_BRIDGE_KEY, nextGradBridge);
  }

  const snapshot = {
    bookmarks: nextBookmarks,
    notes: nextNotes,
    prefs: nextPrefs,
    lastVisited: nextLastVisited,
    lingoMastered: nextLingoMastered,
    casinoWalkthrough: nextCasinoWalkthrough,
    gradBridge: nextGradBridge,
  };

  if (typeof window === 'undefined') {
    return snapshot;
  }

  const suppliedFetch = opts.authedFetchFn || patch.authedFetchFn;
  const suppliedTokenFn = opts.getAccessTokenFn || patch.getAccessTokenFn;
  const debounceMs =
    opts.immediate === true
      ? 0
      : Number.isFinite(Number(opts.debounceMs))
        ? Math.max(0, Number(opts.debounceMs))
        : 400;

  const runCloudPush = async () => {
    try {
      let authedFetchFn = suppliedFetch;
      let getAccessTokenFn = suppliedTokenFn;

      if (typeof authedFetchFn !== 'function' || typeof getAccessTokenFn !== 'function') {
        const authMod = await import('../authUtils.js');
        if (typeof authedFetchFn !== 'function') authedFetchFn = authMod?.authedFetch;
        if (typeof getAccessTokenFn !== 'function') getAccessTokenFn = authMod?.getAccessToken;
      }

      if (
        typeof authedFetchFn !== 'function' ||
        typeof getAccessTokenFn !== 'function' ||
        !getAccessTokenFn()
      ) {
        return;
      }

      await persistAcademyStudyNotes({
        authedFetchFn,
        getAccessTokenFn,
      });
    } catch {
      // Never throw from background cloud sync
    }
  };

  if (_extendedSyncTimer) {
    clearTimeout(_extendedSyncTimer);
    _extendedSyncTimer = null;
  }

  if (debounceMs === 0) {
    void runCloudPush();
  } else {
    _extendedSyncTimer = setTimeout(() => {
      _extendedSyncTimer = null;
      void runCloudPush();
    }, debounceMs);
  }

  return snapshot;
}
