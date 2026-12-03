/**
 * Cross-Device Cloud Sync for Zero-to-Hero Poker Academy Bookmarks & Personal Notes
 * ═══════════════════════════════════════════════════════════════════════════
 * Merges localStorage ('sp_academy_bookmarks_v1' + 'sp_academy_lesson_notes_v1')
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

  if (
    typeof window === 'undefined' ||
    typeof authedFetchFn !== 'function' ||
    typeof getAccessTokenFn !== 'function' ||
    !getAccessTokenFn()
  ) {
    return { bookmarks: localBookmarks, notes: localNotes, synced: false };
  }

  try {
    const res = await authedFetchFn(`/api/training/tool-records?tool_id=${TOOL_ID}&limit=5`);
    if (!res.ok) return { bookmarks: localBookmarks, notes: localNotes, synced: false };
    const json = await res.json();
    const records = Array.isArray(json?.records) ? json.records : [];
    const latest = records.find((r) => r?.payload && (Array.isArray(r.payload.bookmarks) || Array.isArray(r.payload.notes)));
    const localVisited = loadLastVisited();

    if (!latest) {
      // Push pre-login local notes, bookmarks, or resume target so they are never stranded
      if (localBookmarks.length > 0 || localNotes.length > 0 || localVisited) {
        await persistAcademyStudyNotes({
          bookmarks: localBookmarks,
          notes: localNotes,
          prefs: loadAcademyPrefs(),
          lastVisited: localVisited,
          authedFetchFn,
          getAccessTokenFn,
        });
      }
      return {
        bookmarks: localBookmarks,
        notes: localNotes,
        prefs: loadAcademyPrefs(),
        lastVisited: localVisited,
        synced: true,
      };
    }

    const remoteBookmarks = Array.isArray(latest.payload.bookmarks) ? latest.payload.bookmarks : [];
    const remoteNotes = Array.isArray(latest.payload.notes) ? latest.payload.notes : [];
    const mergedBookmarks = mergeStudyItems(localBookmarks, remoteBookmarks);
    const mergedNotes = mergeStudyItems(localNotes, remoteNotes);
    writeJsonArray(ACADEMY_BOOKMARKS_KEY, mergedBookmarks);
    writeJsonArray(ACADEMY_LESSON_NOTES_KEY, mergedNotes);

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
      Boolean(localVisited && localTs > remoteTs);

    if (needsPushBack) {
      await persistAcademyStudyNotes({
        bookmarks: mergedBookmarks,
        notes: mergedNotes,
        prefs: loadAcademyPrefs(),
        lastVisited: nextLastVisited,
        authedFetchFn,
        getAccessTokenFn,
      });
    }

    return {
      bookmarks: mergedBookmarks,
      notes: mergedNotes,
      prefs: loadAcademyPrefs(),
      lastVisited: nextLastVisited,
      synced: true,
    };
  } catch {
    return { bookmarks: localBookmarks, notes: localNotes, synced: false };
  }
}

export async function persistAcademyStudyNotes({
  bookmarks,
  notes,
  prefs,
  lastVisited,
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

  writeJsonArray(ACADEMY_BOOKMARKS_KEY, nextBookmarks);
  writeJsonArray(ACADEMY_LESSON_NOTES_KEY, nextNotes);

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
          keys: [ACADEMY_PREFS_KEY, ACADEMY_LAST_VISITED_KEY],
        },
      }),
    });
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}
