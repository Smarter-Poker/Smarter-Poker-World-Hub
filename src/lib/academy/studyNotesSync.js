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

import { storedAcademySessionUserId } from './storedSession.mjs';
import {
  safeGetItem,
  safeSetItem,
  safeRemoveItem,
  ACADEMY_LAST_VISITED_KEY,
  ACADEMY_PREFS_KEY,
  loadAcademyPrefs,
  loadLastVisited,
  saveAcademyPrefs,
  saveLastVisited,
} from './academyPrefs.js';
import { TOOL_RECORDS_SAVE, notePacedSend, pacedTimeout } from '../requestPace/pacedRouteBudget.mjs';

// Reader-position bookmarking is a pure last-write-wins snapshot. Rapid page
// turns (arrow keys, Next/Prev clicks, course skimming) used to POST
// /api/training/tool-records immediately on every visibleReaderPlace change,
// blowing past TOOL_RECORDS_SAVE (30 writes / 60 s) and dropping 429 refusals.
// Coalesce rapid turns at or above TOOL_RECORDS_SAVE.minGapMs (2500 ms ->
// 3000 ms, ceiling 21/min, below the 80% near-miss threshold) and flush with
// keepalive on pagehide/visibilitychange so closing the tab never loses place.
export const READER_POSITION_PAUSE_MS = 1_200;
export const READER_POSITION_MAX_WAIT_MS = 3_000;
export const READER_POSITION_MIN_INTERVAL_MS = 3_000;

let _rpPending = null;
let _rpOwner = null;
let _rpFirstAt = 0;
let _rpLastTimedAt = Number.NEGATIVE_INFINITY;
let _rpWaitUntil = 0;
let _rpFailures = 0;
let _rpTimer = null;
let _rpInFlight = 0;
let _rpWindow = null;

function clearRpTimer() {
  if (_rpTimer !== null) { clearTimeout(_rpTimer); _rpTimer = null; }
}

export function resetReaderPositionCoalescer() {
  clearRpTimer();
  _rpPending = null;
  _rpOwner = null;
  _rpFirstAt = 0;
  _rpLastTimedAt = Number.NEGATIVE_INFINITY;
  _rpWaitUntil = 0;
  _rpFailures = 0;
}

export function hasPendingReaderPosition(userId) {
  return Boolean(_rpPending && (!userId || _rpOwner === userId));
}

function scheduleRp() {
  clearRpTimer();
  if (!_rpPending || _rpInFlight > 0) return;
  const now = Date.now();
  const at = Math.max(
    Math.min(now + READER_POSITION_PAUSE_MS, _rpFirstAt + READER_POSITION_MAX_WAIT_MS),
    _rpLastTimedAt + READER_POSITION_MIN_INTERVAL_MS,
    _rpWaitUntil,
  );
  _rpTimer = setTimeout(() => { _rpTimer = null; void transmitRp({ keepalive: true, timed: true }); }, Math.max(0, at - now));
}

async function transmitRp({ keepalive, timed }) {
  if (!_rpPending) return { ok: true, sent: false };
  const snap = _rpPending;
  _rpPending = null;
  if (timed) _rpLastTimedAt = Date.now();
  _rpInFlight += 1;
  let ok = false;
  let terminal = false;
  let waitMs = 0;
  try {
    const currentOwner = readStoredStudyNotesOwner();
    if (currentOwner && currentOwner !== snap.userId) {
      terminal = true;
    } else {
      notePacedSend(TOOL_RECORDS_SAVE);
      const res = await snap.authedFetchFn('/api/training/tool-records', {
        method: 'POST',
        keepalive: keepalive !== false,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          expectedUserId: snap.userId,
          tool_id: TOOL_ID,
          record_key: 'reader-position',
          record_type: 'reader-position',
          payload: { lastVisited: snap.visit },
        }),
      });
      if (res?.ok) {
        ok = true;
      } else {
        const st = Number(res?.status) || 0;
        if (st === 429) {
          const ra = Number(res?.headers?.get?.('Retry-After'));
          waitMs = Math.min(61_000, Math.max(1_000, Number.isFinite(ra) && ra > 0 ? ra * 1000 : READER_POSITION_MIN_INTERVAL_MS));
        } else if (st >= 400 && st < 500 && st !== 408) {
          terminal = true;
        }
      }
    }
  } catch {
    ok = false;
  }
  _rpInFlight -= 1;
  if (ok) {
    _rpFailures = 0;
  } else if (!terminal && _rpOwner === snap.userId) {
    if (!_rpPending) { _rpPending = snap; _rpFirstAt = Date.now(); }
    if (waitMs > 0) {
      _rpWaitUntil = Math.max(_rpWaitUntil, Date.now() + waitMs);
    } else {
      _rpFailures += 1;
      _rpWaitUntil = Math.max(_rpWaitUntil, Date.now() + Math.min(60_000, READER_POSITION_MIN_INTERVAL_MS * (2 ** _rpFailures)));
    }
  }
  scheduleRp();
  return { ok, sent: true };
}

export function flushPendingReaderPosition({ keepalive = true } = {}) {
  if (!_rpPending || Date.now() < _rpWaitUntil) return Promise.resolve({ ok: !_rpPending, sent: false });
  clearRpTimer();
  return transmitRp({ keepalive, timed: false });
}

function enqueueReaderPosition(userId, visit, authedFetchFn) {
  if (_rpOwner !== userId) resetReaderPositionCoalescer();
  _rpOwner = userId;
  if (!_rpPending) _rpFirstAt = Date.now();
  _rpPending = { userId, visit, authedFetchFn };
  if (typeof window !== 'undefined' && _rpWindow !== window) {
    _rpWindow = window;
    if (typeof window.addEventListener === 'function') {
      window.addEventListener('pagehide', () => { void flushPendingReaderPosition({ keepalive: true }); });
    }
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') {
          void flushPendingReaderPosition({ keepalive: true });
        }
      });
    }
  }
  scheduleRp();
}

export const ACADEMY_BOOKMARKS_KEY = 'sp_academy_bookmarks_v1';
export const ACADEMY_LESSON_NOTES_KEY = 'sp_academy_lesson_notes_v1';
export const ACADEMY_LINGO_MASTERED_KEY = 'sp_academy_lingo_mastered_v1';
export const ACADEMY_CASINO_WALKTHROUGH_KEY = 'sp_academy_casino_walkthrough_v1';
const LEGACY_FIRST_NIGHT_KEY = 'sp_academy_first_night_v1';
export const ACADEMY_GRAD_BRIDGE_KEY = 'sp_academy_grad_bridge_v1';
export const ACADEMY_STUDY_NOTES_OWNER_KEY = 'sp_academy_study_notes_owner_v1';

export const USER_SCOPED_STUDY_NOTE_KEYS = Object.freeze([
  ACADEMY_BOOKMARKS_KEY,
  ACADEMY_LESSON_NOTES_KEY,
  ACADEMY_LAST_VISITED_KEY,
  ACADEMY_LINGO_MASTERED_KEY,
  ACADEMY_CASINO_WALKTHROUGH_KEY,
  ACADEMY_GRAD_BRIDGE_KEY,
]);

function decodeJwtSubject(token) {
  if (typeof token !== 'string') return null;
  const parts = token.trim().split('.');
  if (parts.length !== 3) return null;
  try {
    const normalized = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (normalized.length % 4)) % 4;
    const padded = normalized + '='.repeat(padLen);
    let jsonStr = '';
    if (typeof window !== 'undefined' && typeof window.atob === 'function') {
      jsonStr = window.atob(padded);
    } else if (typeof Buffer !== 'undefined') {
      jsonStr = Buffer.from(padded, 'base64').toString('utf8');
    }
    if (!jsonStr) return null;
    const payload = JSON.parse(jsonStr);
    return typeof payload?.sub === 'string' && payload.sub.trim() ? payload.sub.trim() : null;
  } catch {
    return null;
  }
}

function resolveCurrentAuthUserId(explicitUserId, getAccessTokenFn) {
  if (typeof explicitUserId === 'string' && explicitUserId.trim()) {
    return explicitUserId.trim();
  }
  const sessionUser = storedAcademySessionUserId();
  if (sessionUser) return sessionUser;
  if (typeof getAccessTokenFn === 'function') {
    try {
      const sub = decodeJwtSubject(getAccessTokenFn());
      if (sub) return sub;
    } catch {
      // Ignore token decode errors
    }
  }
  return null;
}

function readStoredStudyNotesOwner() {
  const raw = safeGetItem(ACADEMY_STUDY_NOTES_OWNER_KEY);
  return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
}

function writeStoredStudyNotesOwner(userId) {
  return typeof userId === 'string' && userId.trim() && safeSetItem(ACADEMY_STUDY_NOTES_OWNER_KEY, userId.trim());
}

function clearSixStudyNoteStorageKeys() {
  let cleared = true;
  for (const key of [...USER_SCOPED_STUDY_NOTE_KEYS, LEGACY_FIRST_NIGHT_KEY]) {
    if (!safeRemoveItem(key)) cleared = false;
  }
  return cleared;
}

export function clearUserScopedStudyNotesOnSignOut() {
  resetReaderPositionCoalescer();
  studyHydrationsByOwner.clear();
  const cleared = clearSixStudyNoteStorageKeys();
  safeRemoveItem(ACADEMY_STUDY_NOTES_OWNER_KEY);
  return cleared;
}

function pendingStudyKey(userId) {
  return `sp_academy_pending_study_v1:${userId}`;
}

function deletedStudyIds(previous, current, deleted = []) {
  const retained = new Set(current.map(item => item?.id));
  return [...new Set([...deleted, ...previous.map(item => item?.id)])].filter(id => id && !retained.has(id));
}

// Both the direct and debounced writers journal before yielding to a request or an account switch.
function savePendingStudy(userId, bookmarks, notes, deletedBookmarkIds = [], deletedNoteIds = []) {
  if (!userId) return null;
  const key = pendingStudyKey(userId);
  const prior = readJsonObject(key);
  const pending = {
    bookmarks,
    notes,
    deletedBookmarkIds: deletedStudyIds(readJsonArray(ACADEMY_BOOKMARKS_KEY), bookmarks, [
      ...(Array.isArray(prior.deletedBookmarkIds) ? prior.deletedBookmarkIds : []), ...deletedBookmarkIds,
    ]),
    deletedNoteIds: deletedStudyIds(readJsonArray(ACADEMY_LESSON_NOTES_KEY), notes, [
      ...(Array.isArray(prior.deletedNoteIds) ? prior.deletedNoteIds : []), ...deletedNoteIds,
    ]),
  };
  const serialized = JSON.stringify(pending);
  return safeSetItem(key, serialized) ? serialized : null;
}

/**
 * Enforce strict per-account study-note ownership in localStorage:
 * - If storedOwner && userId && storedOwner !== userId: wipe all 6 user-scoped keys
 *   and stamp storedOwner = userId so User A's notes never bleed into User B.
 * - If !storedOwner && userId: adopt pre-login anonymous notes once and stamp storedOwner = userId.
 */
function reconcileStudyNotesOwner(userId) {
  if (!userId || typeof userId !== 'string' || !userId.trim()) {
    return { ownerChanged: false, ownerId: readStoredStudyNotesOwner() };
  }
  const cleanUserId = userId.trim();
  const storedOwner = readStoredStudyNotesOwner();
  if (storedOwner && storedOwner !== cleanUserId) {
    resetReaderPositionCoalescer();
    clearSixStudyNoteStorageKeys();
  }
  if (storedOwner !== cleanUserId) {
    const pending = readJsonObject(pendingStudyKey(cleanUserId));
    if (Array.isArray(pending.bookmarks)) {
      writeJsonArray(ACADEMY_BOOKMARKS_KEY, mergeStudyItems(pending.bookmarks, readJsonArray(ACADEMY_BOOKMARKS_KEY)));
    }
    if (Array.isArray(pending.notes)) {
      writeJsonArray(ACADEMY_LESSON_NOTES_KEY, mergeStudyItems(pending.notes, readJsonArray(ACADEMY_LESSON_NOTES_KEY)));
    }
    writeStoredStudyNotesOwner(cleanUserId);
  }
  return { ownerChanged: Boolean(storedOwner && storedOwner !== cleanUserId), ownerId: cleanUserId };
}

export function prepareAcademyStudyOwner(userId) {
  if (userId) reconcileStudyNotesOwner(userId);
  else if (readStoredStudyNotesOwner()) clearUserScopedStudyNotesOnSignOut();
}

const GUEST_READING_PLACE_KEY = 'sp_academy_guest_reading_place_v1';

export function loadLastVisitedForReader(userId) {
  const storedOwner = readStoredStudyNotesOwner();
  if (userId) return !storedOwner || storedOwner === userId ? loadLastVisited() : null;
  return loadLastVisited(GUEST_READING_PLACE_KEY) || (!storedOwner ? loadLastVisited() : null);
}

export function saveLastVisitedForReader(entry, userId, authedFetchFn) {
  if (userId) {
    reconcileStudyNotesOwner(userId);
    const priorTime = loadLastVisited()?.visitedAt || 0;
    const visitedAt = entry.visitedAt || Math.max(Date.now(), priorTime + 1);
    const visit = saveLastVisited({ ...entry, visitedAt });
    // The visible page may move backwards without changing the earned checkpoint.
    // Coalesce rapid page turns under TOOL_RECORDS_SAVE and flush with keepalive
    // on pagehide/visibilitychange so closing the tab never loses place.
    if (visit?.tab === 'lesson' && typeof authedFetchFn === 'function') {
      enqueueReaderPosition(userId, visit, authedFetchFn);
    }
    return visit;
  }
  const guestVisit = saveLastVisited(entry, GUEST_READING_PLACE_KEY);
  // Preserve first-sign-in adoption on devices that have never held account notes.
  if (guestVisit && !readStoredStudyNotesOwner()) saveLastVisited(guestVisit);
  return guestVisit;
}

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

// A learner can save or remove a card before the cloud read finishes.
function mergeHydratedItems(before, current, remote, deleted = []) {
  const removedIds = new Set(deletedStudyIds(before, current, deleted));
  return mergeStudyItems(current, remote.filter(item => !removedIds.has(item?.id)));
}

const studyHydrationsByOwner = new Map();

export async function hydrateAcademyStudyNotes(userIdOrOptions = {}, maybeOptions = {}) {
  const opts =
    typeof userIdOrOptions === 'string'
      ? { ...(maybeOptions && typeof maybeOptions === 'object' ? maybeOptions : {}), userId: userIdOrOptions }
      : userIdOrOptions && typeof userIdOrOptions === 'object'
        ? userIdOrOptions
        : {};
  const { authedFetchFn, getAccessTokenFn } = opts;
  const resolvedUserId = resolveCurrentAuthUserId(opts.userId, getAccessTokenFn);
  const sessionOwner = resolveCurrentAuthUserId(null, getAccessTokenFn);
  if (opts.userId && sessionOwner && opts.userId !== sessionOwner) return { synced: false };

  prepareAcademyStudyOwner(resolvedUserId);

  const initialBookmarks = readJsonArray(ACADEMY_BOOKMARKS_KEY);
  const initialNotes = readJsonArray(ACADEMY_LESSON_NOTES_KEY);
  let localBookmarks = initialBookmarks;
  let localNotes = initialNotes;
  let localLingoMastered = readLocalLingoMastered();
  let localCasinoWalkthrough = readLocalCasinoWalkthrough();
  let localGradBridge = readLocalGradBridge();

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

  const inflightKey = resolvedUserId || String(getAccessTokenFn() || '__active__');
  const existingHydration = studyHydrationsByOwner.get(inflightKey);
  if (existingHydration) {
    return existingHydration;
  }

  const sameAccount = () => {
    const currentOwner = resolveCurrentAuthUserId(null, getAccessTokenFn);
    return Boolean(getAccessTokenFn()) && (!resolvedUserId || !currentOwner || resolvedUserId === currentOwner);
  };
  const runHydration = async () => {
  try {
    const res = await authedFetchFn(`/api/training/tool-records?tool_id=${TOOL_ID}&limit=5`);
    if (!res.ok) {
      if (!sameAccount()) return { synced: false };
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
    // An earlier account's response may arrive after the learner changes accounts.
    if (!sameAccount()) return { synced: false };
    const records = Array.isArray(json?.records) ? json.records : [];
    const remoteOwnerCandidate =
      resolvedUserId ||
      (typeof json?.userId === 'string' && json.userId.trim()) ||
      (typeof records[0]?.user_id === 'string' && records[0].user_id.trim()) ||
      null;

    if (remoteOwnerCandidate) reconcileStudyNotesOwner(remoteOwnerCandidate);
    localBookmarks = readJsonArray(ACADEMY_BOOKMARKS_KEY);
    localNotes = readJsonArray(ACADEMY_LESSON_NOTES_KEY);
    localLingoMastered = readLocalLingoMastered();
    localCasinoWalkthrough = readLocalCasinoWalkthrough();
    localGradBridge = readLocalGradBridge();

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
    const pending = remoteOwnerCandidate ? readJsonObject(pendingStudyKey(remoteOwnerCandidate)) : {};
    const hasPendingStudy = Array.isArray(pending.notes);
    const localVisited = loadLastVisited();
    const position = records.find(record => record.record_key === 'reader-position')?.payload?.lastVisited;
    const legacyVisit = latest?.payload?.lastVisited;
    const remoteVisited = Number(position?.visitedAt || 0) > Number(legacyVisit?.visitedAt || 0) ? position : legacyVisit;
    const remoteTs = Number(remoteVisited?.visitedAt || 0);
    const localTs = Number(localVisited?.visitedAt || 0);
    if (remoteVisited && (!localVisited || remoteTs > localTs)) {
      saveLastVisited({ ...remoteVisited, visitedAt: remoteTs || undefined });
    }
    const nextLastVisited = loadLastVisited();
    const hasAnyLocalState =
      hasPendingStudy ||
      localBookmarks.length > 0 ||
      localNotes.length > 0 ||
      Boolean(localVisited) ||
      localLingoMastered.length > 0 ||
      Object.keys(localCasinoWalkthrough).length > 0 ||
      localGradBridge.length > 0;

    let synced = true;
    if (!latest) {
      // Push pre-login local notes, bookmarks, or extended state so they are never stranded
      if (hasAnyLocalState) {
        synced = await persistAcademyStudyNotes({
          userId: remoteOwnerCandidate,
          bookmarks: localBookmarks,
          notes: localNotes,
          prefs: loadAcademyPrefs(),
          lastVisited: nextLastVisited,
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
        lastVisited: nextLastVisited,
        lingoMastered: localLingoMastered,
        casinoWalkthrough: localCasinoWalkthrough,
        gradBridge: localGradBridge,
        synced,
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

    const mergedBookmarks = mergeHydratedItems(initialBookmarks, localBookmarks, remoteBookmarks, pending.deletedBookmarkIds);
    const mergedNotes = mergeHydratedItems(initialNotes, localNotes, remoteNotes, pending.deletedNoteIds);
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

    const readerPositionOwnsPendingVisit = Boolean(
      localVisited?.tab === 'lesson' && hasPendingReaderPosition(remoteOwnerCandidate)
    );
    const needsPushBack =
      hasPendingStudy ||
      mergedBookmarks.length < remoteBookmarks.length ||
      mergedNotes.length < remoteNotes.length ||
      hasLocalAdditionsOrUpdates(mergedBookmarks, remoteBookmarks) ||
      hasLocalAdditionsOrUpdates(mergedNotes, remoteNotes) ||
      Boolean(localVisited && localTs > remoteTs && !readerPositionOwnsPendingVisit) ||
      hasArrayAdditions(mergedLingoMastered, remoteLingoMastered) ||
      hasArrayAdditions(mergedGradBridge, remoteGradBridge) ||
      hasWalkthroughAdditions(mergedCasinoWalkthrough, remoteCasinoWalkthrough);

    if (needsPushBack) {
      synced = await persistAcademyStudyNotes({
        userId: remoteOwnerCandidate,
        deletedBookmarkIds: deletedStudyIds(initialBookmarks, mergedBookmarks),
        deletedNoteIds: deletedStudyIds(initialNotes, mergedNotes),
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
      synced,
    };
  } catch {
    if (!sameAccount()) return { synced: false };
    return {
      bookmarks: localBookmarks,
      notes: localNotes,
      lingoMastered: localLingoMastered,
      casinoWalkthrough: localCasinoWalkthrough,
      gradBridge: localGradBridge,
      synced: false,
    };
  }
  };
  const promise = runHydration();
  studyHydrationsByOwner.set(inflightKey, promise);
  try {
    return await promise;
  } finally {
    if (studyHydrationsByOwner.get(inflightKey) === promise) {
      studyHydrationsByOwner.delete(inflightKey);
    }
  }
}

const studyWritesByOwner = new Map();

// Send this tab's snapshots in edit order. A slower prior save must never overwrite a newer one.
async function inStudyWriteOrder(userId, send) {
  if (!userId) return send();
  const previous = studyWritesByOwner.get(userId);
  const write = previous ? previous.then(send, send) : send();
  studyWritesByOwner.set(userId, write);
  try {
    return await write;
  } finally {
    if (studyWritesByOwner.get(userId) === write) studyWritesByOwner.delete(userId);
  }
}

export async function persistAcademyStudyNotes({
  userId,
  deletedBookmarkIds,
  deletedNoteIds,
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
  const resolvedUserId = resolveCurrentAuthUserId(userId, getAccessTokenFn);
  const currentOwner = resolveCurrentAuthUserId(null, getAccessTokenFn);
  if (userId && currentOwner && userId !== currentOwner) return false;
  if (typeof window !== 'undefined' && resolvedUserId) {
    reconcileStudyNotesOwner(resolvedUserId);
  }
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

  const pendingKey = resolvedUserId && pendingStudyKey(resolvedUserId);
  const pending = Array.isArray(bookmarks) || Array.isArray(notes)
    ? savePendingStudy(resolvedUserId, nextBookmarks, nextNotes, deletedBookmarkIds, deletedNoteIds)
    : pendingKey && safeGetItem(pendingKey);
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
    const options = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        expectedUserId: resolvedUserId || undefined,
        tool_id: TOOL_ID,
        record_key: RECORD_KEY,
        record_type: RECORD_KEY,
        title: `Academy Study Notes (${total})`,
        summary: `${nextBookmarks.length} Bookmarks, ${nextNotes.length} Personal Notes`,
        payload: {
          bookmarks: nextBookmarks,
          notes: nextNotes,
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
    };
    const res = await inStudyWriteOrder(resolvedUserId, async () => {
      const ownerAtSend = resolveCurrentAuthUserId(null, getAccessTokenFn);
      if (!getAccessTokenFn() || (resolvedUserId && ownerAtSend && ownerAtSend !== resolvedUserId)) return null;
      return authedFetchFn('/api/training/tool-records', options);
    });
    if (res?.ok && pending && safeGetItem(pendingKey) === pending) safeRemoveItem(pendingKey);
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
  const suppliedFetch = opts.authedFetchFn || patch.authedFetchFn;
  const suppliedTokenFn = opts.getAccessTokenFn || patch.getAccessTokenFn;
  const originOwner = resolveCurrentAuthUserId(null, suppliedTokenFn);
  const originToken = !originOwner && typeof suppliedTokenFn === 'function' ? suppliedTokenFn() : null;
  prepareAcademyStudyOwner(originOwner);

  let nextPrefs = loadAcademyPrefs();
  if (patch.prefs && typeof patch.prefs === 'object') {
    nextPrefs = saveAcademyPrefs(patch.prefs);
  }

  let nextLastVisited = loadLastVisited();
  if (patch.lastVisited && typeof patch.lastVisited === 'object') {
    nextLastVisited = saveLastVisited(patch.lastVisited);
  }

  const nextBookmarks = Array.isArray(patch.bookmarks) ? patch.bookmarks : readJsonArray(ACADEMY_BOOKMARKS_KEY);
  const nextNotes = Array.isArray(patch.notes) ? patch.notes : readJsonArray(ACADEMY_LESSON_NOTES_KEY);
  if (Array.isArray(patch.bookmarks) || Array.isArray(patch.notes)) {
    savePendingStudy(originOwner, nextBookmarks, nextNotes);
    writeJsonArray(ACADEMY_BOOKMARKS_KEY, nextBookmarks);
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

      const currentOwner = resolveCurrentAuthUserId(null, getAccessTokenFn);
      if (originOwner ? currentOwner !== originOwner : !originToken || getAccessTokenFn() !== originToken) return;
      await persistAcademyStudyNotes({
        userId: originOwner,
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

  _extendedSyncTimer = pacedTimeout(TOOL_RECORDS_SAVE, () => {
    _extendedSyncTimer = null;
    void runCloudPush();
  }, debounceMs);

  return snapshot;
}
