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
export const OFFLINE_CACHE_API_NAME = 'sp-academy-offline-v1';
const CANONICAL_PHASE_IDS = ['phase-1', 'phase-2', 'phase-3', 'phase-4', 'phase-5'];
const CORE_ARENA_STATIC_ASSETS = Object.freeze([
  '/hub/table-theme/tables/skin_classic_green.png',
  '/hub/table-theme/backgrounds/bg_midnight.jpg',
  '/hub/club-arena/cards/backs/table/classic_blue.webp',
  '/hub/club-arena/cards/4color/spades_ace.webp',
  '/hub/club-arena/cards/4color/hearts_king.webp',
]);

function hasStorage() {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

function hasCacheApi() {
  return (
    typeof window !== 'undefined' &&
    'caches' in window &&
    Boolean(window.caches) &&
    typeof window.caches.open === 'function'
  );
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

/**
 * Read all pending offline lesson completion entries waiting for sync for userId.
 */
export function getOfflineCompletionQueue(userId = null) {
  const uid = normalizeUserId(userId);
  if (!hasStorage() || !uid) return [];
  try {
    const raw = window.localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      // Discard legacy unscoped queue arrays so completions never replay onto a different account
      try {
        window.localStorage.removeItem(OFFLINE_QUEUE_KEY);
      } catch {}
      return [];
    }
    if (!parsed || typeof parsed !== 'object') return [];
    const cachedUserId = normalizeUserId(parsed.userId);
    if (!cachedUserId || cachedUserId !== uid || !Array.isArray(parsed.items)) {
      return [];
    }
    return parsed.items;
  } catch {
    return [];
  }
}

/**
 * Enqueue a lesson completion while offline, scoped to userId and deduplicated by lessonId.
 */
export function queueOfflineLessonCompletion(payload, userId = null) {
  const uid = normalizeUserId(userId ?? payload?.userId);
  if (!hasStorage() || !uid || !payload || typeof payload.lessonId !== 'string' || !payload.lessonId.trim()) {
    return [];
  }
  const lessonId = payload.lessonId.trim();
  const labCompleted = Boolean(payload.labCompleted);
  const existing = getOfflineCompletionQueue(uid);
  const idx = existing.findIndex((item) => item && item.lessonId === lessonId);
  const nextEntry = {
    lessonId,
    labCompleted: idx >= 0 ? Boolean(existing[idx].labCompleted || labCompleted) : labCompleted,
    queuedAt: new Date().toISOString(),
  };

  const nextQueue =
    idx >= 0
      ? existing.map((item, i) => (i === idx ? nextEntry : item))
      : [...existing, nextEntry];

  try {
    window.localStorage.setItem(
      OFFLINE_QUEUE_KEY,
      JSON.stringify({
        userId: uid,
        savedAt: new Date().toISOString(),
        items: nextQueue,
      })
    );
  } catch {
    // Ignore storage quota errors cleanly
  }
  return nextQueue;
}

/**
 * Clear the entire offline completion queue.
 */
export function clearOfflineCompletionQueue() {
  if (!hasStorage()) return false;
  try {
    window.localStorage.removeItem(OFFLINE_QUEUE_KEY);
    return true;
  } catch {
    return false;
  }
}

/**
 * Replay queued offline lesson completions to POST /api/training/academy/lesson-complete
 * using the provided authenticated fetch function, scoped strictly to userId.
 */
export async function flushOfflineCompletionQueue(authedFetchFn, userId = null) {
  const uid = normalizeUserId(userId);
  if (!hasStorage() || typeof authedFetchFn !== 'function' || !uid) {
    return { flushedCount: 0, remainingCount: 0, lastProgress: null };
  }

  const queue = getOfflineCompletionQueue(uid);
  if (queue.length === 0) {
    return { flushedCount: 0, remainingCount: 0, lastProgress: null };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { flushedCount: 0, remainingCount: queue.length, lastProgress: null };
  }

  let flushedCount = 0;
  let lastProgress = null;
  const remaining = [];

  for (let i = 0; i < queue.length; i += 1) {
    const item = queue[i];
    if (!item || typeof item.lessonId !== 'string' || !item.lessonId.trim()) {
      continue;
    }
    try {
      const res = await authedFetchFn('/api/training/academy/lesson-complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lessonId: item.lessonId,
          labCompleted: Boolean(item.labCompleted),
        }),
      });
      if (res.ok) {
        const data = await res.json().catch(() => null);
        if (data?.success) {
          flushedCount += 1;
          lastProgress = data;
          saveAcademyProgressCache(data, uid);
        } else {
          remaining.push(item);
        }
      } else if (res.status === 400 || res.status === 403) {
        // Permanent client/lock rejection: do not loop forever
      } else {
        remaining.push(item);
      }
    } catch {
      remaining.push(...queue.slice(i));
      break;
    }
  }

  try {
    if (remaining.length === 0) {
      window.localStorage.removeItem(OFFLINE_QUEUE_KEY);
    } else {
      window.localStorage.setItem(
        OFFLINE_QUEUE_KEY,
        JSON.stringify({
          userId: uid,
          savedAt: new Date().toISOString(),
          items: remaining,
        })
      );
    }
  } catch {
    // Ignore storage quota errors cleanly
  }

  return {
    flushedCount,
    remainingCount: remaining.length,
    lastProgress,
  };
}

export const loadOfflineCompletionQueue = getOfflineCompletionQueue;

function normalizePhaseId(phaseId) {
  if (typeof phaseId !== 'string') return null;
  const clean = phaseId.trim().toLowerCase();
  return /^phase-[1-5]$/.test(clean) ? clean : null;
}

function defaultCourseIdsForPhase(cleanPhaseId) {
  const match = /^phase-([1-5])$/.exec(cleanPhaseId || '');
  if (!match) return [];
  const num = match[1];
  return [1, 2, 3, 4].map((c) => `course-${num}-${c}`);
}

function deriveCourseIdsFromLessons(cleanPhaseId, lessonsById) {
  const derived = new Set();
  if (lessonsById && typeof lessonsById === 'object') {
    for (const key of Object.keys(lessonsById)) {
      const m = /^lesson-([1-5])-([1-4])-/.exec(key);
      if (m) derived.add(`course-${m[1]}-${m[2]}`);
    }
  }
  if (derived.size > 0) return Array.from(derived);
  return defaultCourseIdsForPhase(cleanPhaseId);
}

/**
 * Safely precache Academy phase course routes and core Club Arena static felt/card
 * artwork inside Cache API ('sp-academy-offline-v1') for true offline commute study.
 * Never throws in SSR, private browsing, or restricted browsers without Cache API.
 */
export async function precachePhaseAssetsInCacheApi(phaseId, courseIds = []) {
  const cleanPhaseId = normalizePhaseId(phaseId);
  if (!cleanPhaseId || !hasCacheApi()) {
    return { cachedCount: 0, attemptedCount: 0, urls: [], supported: false };
  }

  const normalizedCourses =
    Array.isArray(courseIds) && courseIds.length > 0
      ? courseIds
          .filter((id) => typeof id === 'string' && id.trim().length > 0)
          .map((id) => id.trim())
      : defaultCourseIdsForPhase(cleanPhaseId);

  const urls = Array.from(
    new Set([
      '/hub/training/academy',
      ...normalizedCourses.map((courseId) => `/hub/training/academy/${cleanPhaseId}/${courseId}`),
      ...CORE_ARENA_STATIC_ASSETS,
    ])
  );

  try {
    const cache = await window.caches.open(OFFLINE_CACHE_API_NAME);
    let cachedCount = 0;
    await Promise.allSettled(
      urls.map(async (url) => {
        try {
          await cache.add(url);
          cachedCount += 1;
        } catch {
          // Ignore individual network/CORS/offline failures cleanly
        }
      })
    );
    return {
      cachedCount,
      attemptedCount: urls.length,
      urls,
      supported: true,
    };
  } catch {
    return { cachedCount: 0, attemptedCount: urls.length, urls, supported: false };
  }
}

/**
 * Save a full phase lesson bundle for Offline Commute / Flight study and
 * automatically trigger Cache API route + static asset precaching.
 */
export function savePhasePackOffline(phaseId, lessonsById, courseIds = []) {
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
    const resolvedCourses =
      Array.isArray(courseIds) && courseIds.length > 0
        ? courseIds
        : deriveCourseIdsFromLessons(cleanPhaseId, lessonsById);
    void precachePhaseAssetsInCacheApi(cleanPhaseId, resolvedCourses).catch(() => {});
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
 * Remove a cached Offline Commute / Flight Phase Pack from localStorage.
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

/**
 * Inspect localStorage + Cache API storage usage for offline Academy phase packs.
 */
export async function getOfflineStorageStats() {
  if (!hasStorage()) {
    return {
      packCount: 0,
      lessonCount: 0,
      approxBytes: 0,
      cacheApiEntries: 0,
      packs: [],
    };
  }

  const packs = [];
  let lessonCount = 0;
  let approxBytes = 0;

  for (const phaseId of CANONICAL_PHASE_IDS) {
    try {
      const raw = window.localStorage.getItem(`${OFFLINE_PHASE_PACK_PREFIX}${phaseId}`);
      if (!raw) continue;
      const pack = loadOfflinePhasePack(phaseId);
      if (!pack) continue;
      const bytes = raw.length * 2;
      approxBytes += bytes;
      lessonCount += pack.lessonCount;
      packs.push({
        phaseId: pack.phaseId,
        savedAt: pack.savedAt,
        lessonCount: pack.lessonCount,
        approxBytes: bytes,
      });
    } catch {
      // Ignore storage read errors cleanly
    }
  }

  for (const extraKey of [PROGRESS_CACHE_KEY, OFFLINE_QUEUE_KEY]) {
    try {
      const raw = window.localStorage.getItem(extraKey);
      if (raw) approxBytes += raw.length * 2;
    } catch {
      // Ignore storage read errors cleanly
    }
  }

  let cacheApiEntries = 0;
  if (hasCacheApi()) {
    try {
      const cache = await window.caches.open(OFFLINE_CACHE_API_NAME);
      const keys = await cache.keys();
      cacheApiEntries = Array.isArray(keys) ? keys.length : 0;
    } catch {
      cacheApiEntries = 0;
    }
  }

  return {
    packCount: packs.length,
    lessonCount,
    approxBytes,
    cacheApiEntries,
    packs,
  };
}

/**
 * Clear 1 cached phase pack (when phaseId is passed) or all offline phase packs
 * plus matching Cache API entries cleanly.
 */
export async function clearOfflinePhasePacks(phaseId = null) {
  const clearedPhases = [];
  let cacheCleared = false;

  if (phaseId) {
    const cleanPhaseId = normalizePhaseId(phaseId);
    if (!cleanPhaseId) {
      return { clearedPhases: [], cacheCleared: false };
    }
    if (clearOfflinePhasePack(cleanPhaseId)) {
      clearedPhases.push(cleanPhaseId);
    }
    if (hasCacheApi()) {
      try {
        const cache = await window.caches.open(OFFLINE_CACHE_API_NAME);
        const keys = await cache.keys();
        const routePrefix = `/hub/training/academy/${cleanPhaseId}/`;
        await Promise.allSettled(
          keys
            .filter((req) => String(req?.url || '').includes(routePrefix))
            .map((req) => cache.delete(req))
        );
        cacheCleared = true;
      } catch {
        cacheCleared = false;
      }
    }
    return { clearedPhases, cacheCleared };
  }

  for (const pid of CANONICAL_PHASE_IDS) {
    if (clearOfflinePhasePack(pid)) {
      clearedPhases.push(pid);
    }
  }
  if (hasCacheApi() && typeof window.caches.delete === 'function') {
    try {
      cacheCleared = Boolean(await window.caches.delete(OFFLINE_CACHE_API_NAME));
    } catch {
      cacheCleared = false;
    }
  }
  return { clearedPhases, cacheCleared };
}

export const savePhaseOfflinePack = savePhasePackOffline;
export const getOfflinePhasePack = loadOfflinePhasePack;
export const getAllOfflinePhasePacks = listOfflineCachedPhases;
