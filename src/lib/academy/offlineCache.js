/**
 * ZERO-TO-HERO POKER ACADEMY - OFFLINE CACHE & SYNC QUEUE
 * ===========================================================================
 * Client-safe localStorage snapshot cache and offline lesson-completion
 * replay queue for /hub/training/academy and course player pages.
 *
 * - Guards all browser APIs with `typeof window !== 'undefined'`
 * - Never calls raw fetch() directly; callers supply `authedFetch`
 * - Deduplicates queued lesson completions by lessonId
 * ===========================================================================
 */

export const PROGRESS_CACHE_KEY = 'sp_academy_progress_cache_v1';
export const OFFLINE_QUEUE_KEY = 'sp_academy_offline_queue_v1';
export const OFFLINE_PHASE_PACK_PREFIX = 'sp_academy_phase_pack_v1:';
const CANONICAL_PHASE_IDS = ['phase-1', 'phase-2', 'phase-3', 'phase-4', 'phase-5'];

function hasStorage() {
  try { return typeof window !== 'undefined' && Boolean(window.localStorage); } catch { return false; }
}

function normalizeUserId(userId) {
  if (typeof userId !== 'string') return null;
  const trimmed = userId.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Persist the latest server-verified Academy progress snapshot for offline study,
 * strictly scoped to the authenticated userId.
 */
export function saveAcademyProgressCache(snapshot, userId = null) {
  const uid = normalizeUserId(userId ?? snapshot?.userId ?? snapshot?.enrollment?.userId);
  if (!hasStorage() || !uid || !snapshot || typeof snapshot !== 'object') return false;
  try {
    const payload = {
      userId: uid,
      savedAt: new Date().toISOString(),
      data: snapshot,
    };
    window.localStorage.setItem(PROGRESS_CACHE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

/**
 * Load the last cached Academy progress snapshot for the exact userId,
 * or null if absent, unscoped, invalid, or belonging to a different user.
 */
export function loadAcademyProgressCache(userId = null) {
  const uid = normalizeUserId(userId);
  if (!hasStorage() || !uid) return null;
  try {
    const raw = window.localStorage.getItem(PROGRESS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    const cachedUserId = normalizeUserId(parsed.userId);
    if (!cachedUserId) {
      // Discard legacy unscoped cache entries so they never leak across accounts
      try {
        window.localStorage.removeItem(PROGRESS_CACHE_KEY);
      } catch {}
      return null;
    }
    if (cachedUserId !== uid) {
      return null;
    }
    if (parsed.data && typeof parsed.data === 'object') {
      return parsed.data;
    }
    if (parsed.snapshot && typeof parsed.snapshot === 'object') {
      return parsed.snapshot;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Immediately wipe the cached Academy progress snapshot (e.g. on sign-out).
 */
export function clearAcademyProgressCache() {
  if (!hasStorage()) return false;
  try {
    window.localStorage.removeItem(PROGRESS_CACHE_KEY);
    return true;
  } catch {
    return false;
  }
}

// Each item owns its key. A delayed replay cannot remove another user's queue
// or another lesson added while the request was in flight.
const entryPrefix = OFFLINE_QUEUE_KEY + ':';
const activeFlushes = new Map();
const userPrefix = uid => entryPrefix + encodeURIComponent(uid) + ':';
const entryKey = (uid, lessonId) => userPrefix(uid) + encodeURIComponent(lessonId);

function migrateOfflineQueue(uid) {
  const store = window.localStorage;
  const raw = store.getItem(OFFLINE_QUEUE_KEY);
  if (!raw) return;
  const legacy = JSON.parse(raw);
  if (Array.isArray(legacy)) { store.removeItem(OFFLINE_QUEUE_KEY); return; }
  if (legacy?.userId !== uid || !Array.isArray(legacy.items)) return;
  for (const item of legacy.items) {
    if (!item?.lessonId) continue;
    const key = entryKey(uid, item.lessonId);
    const existing = JSON.parse(store.getItem(key));
    store.setItem(key, JSON.stringify({ ...item, ...existing, labCompleted: Boolean(item.labCompleted || existing?.labCompleted) }));
  }
  store.removeItem(OFFLINE_QUEUE_KEY);
}

export function getOfflineCompletionQueue(userId = null) {
  const uid = normalizeUserId(userId);
  if (!hasStorage() || !uid) return [];
  try {
    migrateOfflineQueue(uid);
    const store = window.localStorage;
    const items = [];
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i);
      if (key?.startsWith(userPrefix(uid))) items.push(JSON.parse(store.getItem(key)));
    }
    return items.sort((a, b) => String(a.queuedAt).localeCompare(String(b.queuedAt)));
  } catch { return []; }
}

export function queueOfflineLessonCompletion(payload, userId = null) {
  const uid = normalizeUserId(userId ?? payload?.userId);
  const lessonId = typeof payload?.lessonId === 'string' && payload.lessonId.trim();
  if (!hasStorage() || !uid || !lessonId) return [];
  try {
    migrateOfflineQueue(uid);
    const key = entryKey(uid, lessonId);
    const existing = JSON.parse(window.localStorage.getItem(key));
    const entry = { lessonId, labCompleted: Boolean(existing?.labCompleted || payload.labCompleted), queuedAt: new Date().toISOString() };
    window.localStorage.setItem(key, JSON.stringify(entry));
    return getOfflineCompletionQueue(uid);
  } catch { return []; }
}

export function clearOfflineCompletionQueue() {
  if (!hasStorage()) return false;
  try {
    const store = window.localStorage;
    for (let i = store.length - 1; i >= 0; i--) {
      const key = store.key(i);
      if (key === OFFLINE_QUEUE_KEY || key?.startsWith(entryPrefix)) store.removeItem(key);
    }
    return true;
  } catch { return false; }
}

export function flushOfflineCompletionQueue(authedFetchFn, userId, currentUserId) {
  const uid = normalizeUserId(userId);
  if (activeFlushes.has(uid)) return activeFlushes.get(uid);
  const pending = replayOfflineQueue(authedFetchFn, uid, currentUserId)
    .finally(() => activeFlushes.delete(uid));
  activeFlushes.set(uid, pending);
  return pending;
}

async function replayOfflineQueue(authedFetchFn, uid, currentUserId) {
  let flushedCount = 0;
  let lastProgress = null;
  const stillSignedIn = () => currentUserId?.() === uid;
  for (const item of getOfflineCompletionQueue(uid)) {
    if (!stillSignedIn() || (typeof navigator !== 'undefined' && navigator.onLine === false)) break;
    try {
      const key = entryKey(uid, item.lessonId);
      const before = window.localStorage.getItem(key);
      if (!before) continue;
      const entry = JSON.parse(before);
      const res = await authedFetchFn('/api/training/academy/lesson-complete', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lessonId: entry.lessonId, labCompleted: Boolean(entry.labCompleted) }),
      });
      if (!stillSignedIn()) break;
      const data = res.ok ? await res.json() : null;
      if (res.ok && data?.success && data.userId === uid) {
        flushedCount += 1;
        lastProgress = data;
        saveAcademyProgressCache(data, uid);
      } else if (res.status !== 400 && res.status !== 403) {
        break;
      }
      if (window.localStorage.getItem(key) === before) window.localStorage.removeItem(key);
    } catch { break; }
  }
  return { flushedCount, remainingCount: getOfflineCompletionQueue(uid).length, lastProgress };
}

export const loadOfflineCompletionQueue = getOfflineCompletionQueue;

function normalizePhaseId(phaseId) {
  if (typeof phaseId !== 'string') return null;
  const clean = phaseId.trim().toLowerCase();
  return /^phase-[1-5]$/.test(clean) ? clean : null;
}

/**
 * Save a full phase lesson bundle for Offline Commute / Flight study.
 */
export function savePhasePackOffline(phaseId, lessonsById) {
  const cleanPhaseId = normalizePhaseId(phaseId);
  if (!hasStorage() || !cleanPhaseId || !lessonsById || typeof lessonsById !== 'object' || Array.isArray(lessonsById)) {
    return null;
  }
  const lessonCount = Object.keys(lessonsById).length;
  const savedAt = Date.now();
  const payload = {
    phaseId: cleanPhaseId,
    savedAt,
    lessonCount,
    lessons: lessonsById,
  };
  try {
    window.localStorage.setItem(`${OFFLINE_PHASE_PACK_PREFIX}${cleanPhaseId}`, JSON.stringify(payload));
    return payload;
  } catch {
    return null;
  }
}

/**
 * Load a cached Offline Commute / Flight Phase Pack, or null if absent/corrupt.
 */
export function loadOfflinePhasePack(phaseId) {
  const cleanPhaseId = normalizePhaseId(phaseId);
  if (!hasStorage() || !cleanPhaseId) return null;
  try {
    const raw = window.localStorage.getItem(`${OFFLINE_PHASE_PACK_PREFIX}${cleanPhaseId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.lessons || typeof parsed.lessons !== 'object' || Array.isArray(parsed.lessons)) {
      return null;
    }
    const lessonCount = Number.isFinite(Number(parsed.lessonCount))
      ? Number(parsed.lessonCount)
      : Object.keys(parsed.lessons).length;
    return {
      phaseId: cleanPhaseId,
      savedAt: Number.isFinite(Number(parsed.savedAt)) ? Number(parsed.savedAt) : 0,
      lessonCount,
      lessons: parsed.lessons,
    };
  } catch {
    return null;
  }
}

/**
 * List metadata for all cached Offline Commute / Flight Phase Packs (phase-1..phase-5).
 */
export function listOfflineCachedPhases() {
  if (!hasStorage()) return [];
  const results = [];
  for (const phaseId of CANONICAL_PHASE_IDS) {
    const pack = loadOfflinePhasePack(phaseId);
    if (pack) {
      results.push({
        phaseId: pack.phaseId,
        savedAt: pack.savedAt,
        lessonCount: pack.lessonCount,
      });
    }
  }
  return results;
}

/**
 * Remove a cached Offline Commute / Flight Phase Pack.
 */
export function clearOfflinePhasePack(phaseId) {
  const cleanPhaseId = normalizePhaseId(phaseId);
  if (!hasStorage() || !cleanPhaseId) return false;
  try {
    window.localStorage.removeItem(`${OFFLINE_PHASE_PACK_PREFIX}${cleanPhaseId}`);
    return true;
  } catch {
    return false;
  }
}
