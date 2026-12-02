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

function hasStorage() {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

/**
 * Persist the latest server-verified Academy progress snapshot for offline study.
 */
export function saveAcademyProgressCache(snapshot) {
  if (!hasStorage() || !snapshot || typeof snapshot !== 'object') return false;
  try {
    const payload = {
      cachedAt: new Date().toISOString(),
      snapshot,
    };
    window.localStorage.setItem(PROGRESS_CACHE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

/**
 * Load the last cached Academy progress snapshot, or null if absent/invalid.
 */
export function loadAcademyProgressCache() {
  if (!hasStorage()) return null;
  try {
    const raw = window.localStorage.getItem(PROGRESS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      if (parsed.snapshot && typeof parsed.snapshot === 'object') {
        return parsed.snapshot;
      }
      if (parsed.enrollment || parsed.summary) {
        return parsed;
      }
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Read all pending offline lesson completion entries waiting for sync.
 */
export function getOfflineCompletionQueue() {
  if (!hasStorage()) return [];
  try {
    const raw = window.localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Enqueue a lesson completion while offline, deduplicating by lessonId.
 */
export function queueOfflineLessonCompletion(payload) {
  if (!hasStorage() || !payload || typeof payload.lessonId !== 'string' || !payload.lessonId.trim()) {
    return [];
  }
  const lessonId = payload.lessonId.trim();
  const labCompleted = Boolean(payload.labCompleted);
  const existing = getOfflineCompletionQueue();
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
    window.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(nextQueue));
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
 * using the provided authenticated fetch function.
 */
export async function flushOfflineCompletionQueue(authedFetchFn) {
  if (!hasStorage() || typeof authedFetchFn !== 'function') {
    return { flushedCount: 0, remainingCount: 0, lastProgress: null };
  }

  const queue = getOfflineCompletionQueue();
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
          saveAcademyProgressCache(data);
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
      window.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(remaining));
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
