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

import { getClipAssetUrl } from './videoProgress.js';
import { clipHasSpanishCaptions } from '../../content/academy/englishOnlyClips.mjs';

/** The files a clip needs offline; a re-made clip has no Spanish track (englishOnlyClips.mjs). */
const clipAssetExts = (slug) => (clipHasSpanishCaptions(slug) ? ['mp4', 'vtt', 'es.vtt', 'webp'] : ['mp4', 'vtt', 'webp']);

export const PROGRESS_CACHE_KEY = 'sp_academy_progress_cache_v1';
export const OFFLINE_QUEUE_KEY = 'sp_academy_offline_queue_v1';
export const OFFLINE_PHASE_PACK_PREFIX = 'sp_academy_phase_pack_v1:';
export const OFFLINE_CACHE_API_NAME = 'sp-academy-offline-v1';
export const OFFLINE_VIDEO_CACHE_API_NAME = 'sp-academy-videos-v1';
const CANONICAL_PHASE_IDS = ['phase-1', 'phase-2', 'phase-3', 'phase-4', 'phase-5'];

function hasStorage() {
  try { return typeof window !== 'undefined' && Boolean(window.localStorage); } catch { return false; }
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
    const entry = {
      lessonId, labCompleted: Boolean(existing?.labCompleted || payload.labCompleted),
      page: payload.page ?? existing?.page, answerIndex: payload.answerIndex ?? existing?.answerIndex,
      queuedAt: new Date().toISOString(),
    };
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

const MAX_OFFLINE_FLUSH_PER_PASS = 25;

async function replayOfflineQueue(authedFetchFn, uid, currentUserId) {
  let flushedCount = 0;
  let sentCount = 0;
  let lastProgress = null;
  const stillSignedIn = () => currentUserId?.() === uid;
  for (const item of getOfflineCompletionQueue(uid)) {
    if (sentCount >= MAX_OFFLINE_FLUSH_PER_PASS) break;
    if (!stillSignedIn() || (typeof navigator !== 'undefined' && navigator.onLine === false)) break;
    try {
      const key = entryKey(uid, item.lessonId);
      const before = window.localStorage.getItem(key);
      if (!before) continue;
      const entry = JSON.parse(before);
      sentCount += 1;
      const res = await authedFetchFn('/api/training/academy/lesson-complete', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lessonId: entry.lessonId, page: entry.page, answerIndex: entry.answerIndex, expectedUserId: uid }),
      });
      if (!stillSignedIn()) break;
      const data = res.ok ? await res.json() : null;
      if (res.ok && data?.success && data.userId === uid) {
        flushedCount += 1;
        lastProgress = data;
        saveAcademyProgressCache(data, uid);
      } else if (res.status === 409 || res.status === 422) {
        // Unverified legacy entries cannot block newer valid receipts. Leave them
        // for the reader to replace by studying the lesson from its saved topic.
        continue;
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

const savesInFlight = new Map();
export async function savePhasePackOffline(phaseId, lessonsById, { lang } = {}) {
  const id = normalizePhaseId(phaseId);
  if (!id || !hasStorage() || !hasCacheApi()) throw new Error('This Browser Cannot Save An Offline Chapter');
  if (savesInFlight.has(id)) return savesInFlight.get(id);
  const job = (async () => {
    const { downloadReaderPack } = await import('./offlineReaderPack.mjs');
    const receipt = await downloadReaderPack(id, lessonsById, { lang });
    const payload = { ...receipt, lessons: lessonsById };
    window.localStorage.setItem(OFFLINE_PHASE_PACK_PREFIX + id, JSON.stringify(payload));
    return payload;
  })().finally(() => savesInFlight.delete(id));
  savesInFlight.set(id, job);
  return job;
}

export async function verifiedOfflinePhasePack(phaseId) {
  const pack = loadOfflinePhasePack(phaseId);
  if (!pack || !hasCacheApi()) return null;
  try {
    const { verifyReaderFiles, validPackLessons } = await import('./offlineReaderPack.mjs');
    return validPackLessons(pack.phaseId, pack.lessons) && await verifyReaderFiles(pack) ? pack : null;
  } catch { return null; }
}

export async function listVerifiedOfflinePhases() {
  const checked = await Promise.all(CANONICAL_PHASE_IDS.map(verifiedOfflinePhasePack));
  return checked.filter(Boolean).map(({ phaseId, savedAt, lessonCount }) => ({ phaseId, savedAt, lessonCount }));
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
    if (parsed.version !== 2 || parsed.phaseId !== cleanPhaseId || parsed.lessonCount !== 20 ||
        Object.keys(parsed.lessons).length !== 20 || !Array.isArray(parsed.files) || !parsed.files.length ||
        parsed.cacheName !== 'sp-academy-reader-v2:' + cleanPhaseId + ':' + parsed.buildId) return null;
    return parsed;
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

  const verified = new Set((await listVerifiedOfflinePhases()).map(pack => pack.phaseId));
  const packs = [];
  let lessonCount = 0;
  let approxBytes = 0;

  for (const phaseId of CANONICAL_PHASE_IDS) {
    try {
      const raw = window.localStorage.getItem(`${OFFLINE_PHASE_PACK_PREFIX}${phaseId}`);
      if (!raw || !verified.has(phaseId)) continue;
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
      for (const name of await window.caches.keys()) {
        if (name.startsWith('sp-academy-reader-v2:')) cacheApiEntries += (await (await window.caches.open(name)).keys()).length;
      }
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
        for (const name of await window.caches.keys()) {
          if (name.startsWith('sp-academy-reader-v2:' + cleanPhaseId + ':')) await window.caches.delete(name);
        }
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
      for (const name of await window.caches.keys()) {
        if (name.startsWith('sp-academy-reader-v2:')) cacheCleared = await window.caches.delete(name) || cacheCleared;
      }
    } catch {
      cacheCleared = false;
    }
  }
  return { clearedPhases, cacheCleared };
}

export const savePhaseOfflinePack = savePhasePackOffline;
export const getOfflinePhasePack = loadOfflinePhasePack;
export const getAllOfflinePhasePacks = listOfflineCachedPhases;

function hasGlobalCachesApi() {
  return typeof caches !== 'undefined' && Boolean(caches) && typeof caches.open === 'function';
}

function normalizeClipSlugs(slugs) {
  if (!Array.isArray(slugs)) return [];
  const unique = new Set();
  for (const slug of slugs) {
    if (typeof slug === 'string' && slug.trim()) {
      unique.add(slug.trim());
    }
  }
  return Array.from(unique);
}

/**
 * Cache all phase Club Arena video clips (.mp4, .vtt, .webp) inside the browser
 * Cache API ('sp-academy-videos-v1') for offline playback.
 * Graceful no-op when `typeof caches === 'undefined'`.
 */
export async function cachePhaseVideos(phaseNumber, slugs = []) {
  const uniqueSlugs = normalizeClipSlugs(slugs);
  if (!hasGlobalCachesApi() || uniqueSlugs.length === 0) {
    return {
      phaseNumber,
      cachedClips: 0,
      totalClips: uniqueSlugs.length,
      cachedAssets: 0,
      attemptedAssets: uniqueSlugs.reduce((n, slug) => n + clipAssetExts(slug).length, 0),
      supported: hasGlobalCachesApi(),
    };
  }

  try {
    const cache = await caches.open(OFFLINE_VIDEO_CACHE_API_NAME);
    let cachedClips = 0;
    let cachedAssets = 0;

    await Promise.allSettled(
      uniqueSlugs.map(async (slug) => {
        const assets = clipAssetExts(slug).map((ext) => ({
          ext,
          url: getClipAssetUrl(slug, ext),
        }));
        let available = 0;
        await Promise.allSettled(
          assets.map(async ({ url }) => {
            if (!url) return;
            try {
              if (new URL(url, location.origin).origin !== location.origin) return;
              if (!await cache.match(url)) await cache.add(url);
              cachedAssets += 1;
              available += 1;
            } catch {
              // Ignore individual clip asset failures cleanly
            }
          })
        );
        if (available === assets.length) cachedClips += 1;
      })
    );

    return {
      phaseNumber,
      cachedClips,
      totalClips: uniqueSlugs.length,
      cachedAssets,
      attemptedAssets: uniqueSlugs.reduce((n, slug) => n + clipAssetExts(slug).length, 0),
      supported: true,
    };
  } catch {
    return {
      phaseNumber,
      cachedClips: 0,
      totalClips: uniqueSlugs.length,
      cachedAssets: 0,
      attemptedAssets: uniqueSlugs.reduce((n, slug) => n + clipAssetExts(slug).length, 0),
      supported: false,
    };
  }
}

/**
 * Count how many video clips for a phase are currently cached in
 * Cache API ('sp-academy-videos-v1'). Graceful no-op returning 0 when
 * `typeof caches === 'undefined'`.
 */
export async function getCachedPhaseVideosCount(phaseNumber, slugs = []) {
  const uniqueSlugs = normalizeClipSlugs(slugs);
  if (!hasGlobalCachesApi() || uniqueSlugs.length === 0) {
    return 0;
  }

  try {
    const cache = await caches.open(OFFLINE_VIDEO_CACHE_API_NAME);
    const checks = await Promise.allSettled(
      uniqueSlugs.map(async (slug) => {
        const responses = await Promise.all(clipAssetExts(slug).map(ext => cache.match(getClipAssetUrl(slug, ext))));
        return responses.every(Boolean);
      })
    );
    return checks.filter((res) => res.status === 'fulfilled' && res.value === true).length;
  } catch {
    return 0;
  }
}
