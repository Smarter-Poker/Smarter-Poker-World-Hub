/**
 * POKER ACADEMY OFFLINE-TO-ONLINE COMPLETION SYNC QUEUE
 * ===========================================================================
 * Account-scoped (userId) persistent localStorage queue for signed-in lesson
 * completions recorded while offline or during a transient 5xx/network outage.
 *
 *   - Keyed per account: sp_academy_offline_completions_v1:<userId>
 *   - Capped at 100 entries per account and deduplicated by lessonId
 *   - Never throws when localStorage is unavailable or full
 *   - Idempotent flush: stops on network/5xx/401/408/429 without dropping
 *     remaining items; removes on 2xx or permanent 4xx (400/403/404/409/422)
 *   - Strictly ignores entries belonging to any other userId
 * ===========================================================================
 */

export const OFFLINE_COMPLETIONS_PREFIX = 'sp_academy_offline_completions_v1:';
export const MAX_OFFLINE_COMPLETIONS = 100;
export const OFFLINE_SAVED_STATUS = 'Saved Offline. Will Sync When Online.';
export const OFFLINE_SYNCED_STATUS = 'Offline Progress Synced To Your Account.';

const PERMANENT_4XX = new Set([400, 403, 404, 409, 422]);
const activeFlushes = new Map();

function normalizeUserId(userId) {
  if (typeof userId !== 'string') return null;
  const trimmed = userId.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeLessonId(lessonId) {
  if (typeof lessonId !== 'string') return null;
  const trimmed = lessonId.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeCourseType(courseType, lessonId = '') {
  if (courseType === 'course-2' || String(lessonId).startsWith('lesson-c2-')) return 'course-2';
  return 'course-1';
}

function browserStorage() {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function offlineCompletionsKey(userId) {
  const uid = normalizeUserId(userId);
  return uid ? OFFLINE_COMPLETIONS_PREFIX + uid : null;
}

function sanitizeEntries(raw, uid) {
  if (!Array.isArray(raw)) return [];
  const byLesson = new Map();
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    if (normalizeUserId(item.userId) !== uid) continue;
    const lessonId = normalizeLessonId(item.lessonId);
    if (!lessonId) continue;
    const payload = item.payload && typeof item.payload === 'object' && !Array.isArray(item.payload) ? item.payload : {};
    byLesson.delete(lessonId);
    byLesson.set(lessonId, {
      userId: uid,
      lessonId,
      courseType: normalizeCourseType(item.courseType, lessonId),
      payload,
      queuedAt: typeof item.queuedAt === 'string' && item.queuedAt ? item.queuedAt : new Date().toISOString(),
    });
  }
  const deduped = [...byLesson.values()];
  return deduped.length > MAX_OFFLINE_COMPLETIONS ? deduped.slice(-MAX_OFFLINE_COMPLETIONS) : deduped;
}

/** Read all queued offline completions belonging strictly to `userId`. */
export function readOfflineCompletions(userId, storage = browserStorage()) {
  const key = offlineCompletionsKey(userId);
  if (!key || !storage) return [];
  try {
    const raw = storage.getItem(key);
    if (!raw) return [];
    return sanitizeEntries(JSON.parse(raw), normalizeUserId(userId));
  } catch {
    return [];
  }
}

function writeOfflineCompletions(userId, entries, storage) {
  const key = offlineCompletionsKey(userId);
  if (!key || !storage) return false;
  try {
    if (!entries.length) {
      storage.removeItem(key);
    } else {
      storage.setItem(key, JSON.stringify(entries));
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Enqueue (or replace by lessonId) an offline completion for `userId`.
 * Returns the updated queue array, or [] when input is invalid or storage fails.
 */
export function enqueueOfflineCompletion(
  { userId, lessonId, courseType, payload = {} } = {},
  storage = browserStorage()
) {
  const uid = normalizeUserId(userId);
  const lid = normalizeLessonId(lessonId);
  if (!uid || !lid || !storage) return [];
  const existing = readOfflineCompletions(uid, storage).filter((item) => item.lessonId !== lid);
  const entry = {
    userId: uid,
    lessonId: lid,
    courseType: normalizeCourseType(courseType, lid),
    payload: payload && typeof payload === 'object' && !Array.isArray(payload) ? { ...payload } : {},
    queuedAt: new Date().toISOString(),
  };
  const next = [...existing, entry].slice(-MAX_OFFLINE_COMPLETIONS);
  if (!writeOfflineCompletions(uid, next, storage)) return [];
  return next;
}

/** Remove one queued lesson completion for `userId` and return the remaining entries. */
export function removeOfflineCompletion(userId, lessonId, storage = browserStorage()) {
  const uid = normalizeUserId(userId);
  const lid = normalizeLessonId(lessonId);
  if (!uid || !lid || !storage) return [];
  const existing = readOfflineCompletions(uid, storage);
  const next = existing.filter((item) => item.lessonId !== lid);
  if (next.length !== existing.length) writeOfflineCompletions(uid, next, storage);
  return next;
}

/** True when a browser is offline or a request failed due to network/5xx error. */
export function isOfflineOrTransientFailure(response = null, error = null) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  if (error) return true;
  if (!response || typeof response.status !== 'number') return true;
  return response.status === 0 || response.status >= 500;
}

function responseStatus(result) {
  if (result && typeof result.status === 'number' && Number.isFinite(result.status)) return result.status;
  if (result && result.ok === true) return 200;
  return 0;
}

async function runFlush({ uid, sendFn, courseType, currentUserId, storage }) {
  let flushedCount = 0;
  let droppedCount = 0;
  let lastResult = null;
  const syncedLessonIds = [];
  const stillOwner = () => (typeof currentUserId === 'function' ? currentUserId() === uid : true);
  const isOnline = () => (typeof navigator === 'undefined' || navigator.onLine !== false);

  const snapshot = readOfflineCompletions(uid, storage).filter(
    (item) => item.userId === uid && (!courseType || item.courseType === courseType)
  );

  for (const item of snapshot) {
    if (!stillOwner() || !isOnline()) break;
    let result;
    try {
      result = await sendFn(item);
    } catch {
      // Network/transport failure: stop without dropping this or later entries.
      break;
    }
    if (!stillOwner()) break;
    const status = responseStatus(result);
    if (status >= 200 && status < 300) {
      removeOfflineCompletion(uid, item.lessonId, storage);
      flushedCount += 1;
      syncedLessonIds.push(item.lessonId);
      lastResult = result;
    } else if (PERMANENT_4XX.has(status)) {
      removeOfflineCompletion(uid, item.lessonId, storage);
      droppedCount += 1;
    } else {
      // 5xx, 401, 408, 429, or unknown status: keep in queue for next online retry.
      break;
    }
  }

  const remaining = readOfflineCompletions(uid, storage).filter(
    (item) => !courseType || item.courseType === courseType
  );
  return { flushedCount, droppedCount, remainingCount: remaining.length, syncedLessonIds, lastResult };
}

/**
 * Flush queued completions for `userId` sequentially and idempotently.
 * Concurrent calls for the same (userId, courseType) coalesce to one run.
 */
export function flushOfflineCompletions({
  userId,
  sendFn,
  courseType = null,
  currentUserId = null,
  storage = browserStorage(),
} = {}) {
  const uid = normalizeUserId(userId);
  if (!uid || typeof sendFn !== 'function' || !storage) {
    return Promise.resolve({ flushedCount: 0, droppedCount: 0, remainingCount: 0, syncedLessonIds: [], lastResult: null });
  }
  const key = `${uid}::${courseType || 'all'}`;
  if (activeFlushes.has(key)) return activeFlushes.get(key);
  const run = runFlush({ uid, sendFn, courseType, currentUserId, storage }).finally(() => {
    activeFlushes.delete(key);
  });
  activeFlushes.set(key, run);
  return run;
}
