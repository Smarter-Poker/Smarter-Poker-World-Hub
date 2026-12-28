/**
 * BROWSER-SAFE INDEXEDDB OFFLINE STUDY PACK ENGINE
 * -----------------------------------------------------------------------------
 * Persists up to 2,000 offline training spots per user + game pack in IndexedDB
 * (`smarter_poker_training_offline_v1` / `study_packs`) with strict
 * `${safeUserId}::${safeGameId}` isolation and automatic `localStorage`
 * (plus SSR memory) fallback when IndexedDB is unavailable or blocked in
 * private browsing mode.
 */

export const OFFLINE_DB_NAME = 'smarter_poker_training_offline_v1';
export const OFFLINE_DB_VERSION = 1;
export const OFFLINE_STUDY_PACK_STORE = 'study_packs';
export const OFFLINE_SYNC_QUEUE_STORE = 'sync_queue';
export const MAX_SPOTS_PER_PACK = 2000;

const LS_PACK_PREFIX = 'sp_training_offline_pack::';
const LS_SYNC_PREFIX = 'sp_training_offline_sync::';
const DEFAULT_LOCALSTORAGE_QUOTA_BYTES = 5 * 1024 * 1024; // 5 MB

// In-memory fallback used only in SSR or environments where both IndexedDB and localStorage are unavailable
const memoryPacks = new Map();
const memorySyncQueue = new Map();

function sanitizeId(raw) {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 128);
  return cleaned || null;
}

function buildPackKey(userId, gameId) {
  const safeUserId = sanitizeId(userId);
  const safeGameId = sanitizeId(gameId);
  if (!safeUserId || !safeGameId) return null;
  return {
    safeUserId,
    safeGameId,
    key: `${safeUserId}::${safeGameId}`,
  };
}

function measureByteSize(value) {
  try {
    const serialized = typeof value === 'string' ? value : JSON.stringify(value);
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(serialized).length;
    }
    if (typeof Buffer !== 'undefined') {
      return Buffer.byteLength(serialized, 'utf8');
    }
    return serialized.length * 2;
  } catch {
    return 0;
  }
}

function getLocalStorageSafe() {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      const probeKey = '__sp_offline_probe__';
      globalThis.localStorage.setItem(probeKey, '1');
      globalThis.localStorage.removeItem(probeKey);
      return globalThis.localStorage;
    }
  } catch {
    // Private browsing or SSR
  }
  return null;
}

/**
 * Returns true if IndexedDB is exposed in the current runtime environment.
 * @returns {boolean}
 */
export function isIndexedDbAvailable() {
  try {
    return typeof globalThis !== 'undefined' && Boolean(globalThis.indexedDB);
  } catch {
    return false;
  }
}

function openOfflineDb() {
  return new Promise((resolve, reject) => {
    if (!isIndexedDbAvailable()) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    try {
      const request = globalThis.indexedDB.open(OFFLINE_DB_NAME, OFFLINE_DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(OFFLINE_STUDY_PACK_STORE)) {
          db.createObjectStore(OFFLINE_STUDY_PACK_STORE, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(OFFLINE_SYNC_QUEUE_STORE)) {
          db.createObjectStore(OFFLINE_SYNC_QUEUE_STORE, { keyPath: 'key' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('IndexedDB open failed'));
      request.onblocked = () => reject(new Error('IndexedDB open blocked'));
    } catch (err) {
      reject(err);
    }
  });
}

function runIdbTransaction(storeName, mode, operation) {
  return openOfflineDb().then((db) => new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      let opResult;
      const req = operation(store);
      if (req && typeof req === 'object' && 'onsuccess' in req) {
        req.onsuccess = () => {
          opResult = req.result;
        };
        req.onerror = () => reject(req.error || new Error('IndexedDB request failed'));
      }
      tx.oncomplete = () => {
        try { db.close(); } catch { /* ignore */ }
        resolve(opResult);
      };
      tx.onerror = () => {
        try { db.close(); } catch { /* ignore */ }
        reject(tx.error || new Error('IndexedDB transaction failed'));
      };
      tx.onabort = () => {
        try { db.close(); } catch { /* ignore */ }
        reject(tx.error || new Error('IndexedDB transaction aborted'));
      };
    } catch (err) {
      try { db.close(); } catch { /* ignore */ }
      reject(err);
    }
  }));
}

function lsReadPack(key) {
  const ls = getLocalStorageSafe();
  if (ls) {
    try {
      const raw = ls.getItem(`${LS_PACK_PREFIX}${key}`);
      if (raw) return JSON.parse(raw);
    } catch {
      // Fall through to memoryPacks
    }
  }
  return memoryPacks.get(key) || null;
}

function lsWritePack(key, record) {
  const ls = getLocalStorageSafe();
  if (ls) {
    try {
      ls.setItem(`${LS_PACK_PREFIX}${key}`, JSON.stringify(record));
      memoryPacks.delete(key);
      return 'localstorage';
    } catch {
      // Quota exceeded or blocked -> fall back to memory map
    }
  }
  memoryPacks.set(key, record);
  return 'memory';
}

function lsDeletePack(key) {
  const ls = getLocalStorageSafe();
  let deleted = false;
  if (ls) {
    try {
      const fullKey = `${LS_PACK_PREFIX}${key}`;
      if (ls.getItem(fullKey) !== null) {
        ls.removeItem(fullKey);
        deleted = true;
      }
    } catch {
      // ignore
    }
  }
  if (memoryPacks.delete(key)) {
    deleted = true;
  }
  return deleted;
}

function lsListPacksForUser(safeUserId) {
  const prefix = `${safeUserId}::`;
  const byKey = new Map();
  const ls = getLocalStorageSafe();
  if (ls) {
    try {
      for (let i = 0; i < ls.length; i += 1) {
        const k = ls.key(i);
        if (!k || !k.startsWith(`${LS_PACK_PREFIX}${prefix}`)) continue;
        const raw = ls.getItem(k);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        if (parsed && parsed.userId === safeUserId && typeof parsed.key === 'string') {
          byKey.set(parsed.key, parsed);
        }
      }
    } catch {
      // fall through to include memoryPacks
    }
  }
  for (const [k, record] of memoryPacks.entries()) {
    if (k.startsWith(prefix) && record?.userId === safeUserId) {
      const existing = byKey.get(record.key || k);
      if (!existing || Number(record.updatedAtMs || 0) >= Number(existing.updatedAtMs || 0)) {
        byKey.set(record.key || k, record);
      }
    }
  }
  return [...byKey.values()];
}

/**
 * Saves an offline study pack (up to 2,000 spots) strictly isolated by
 * `${safeUserId}::${safeGameId}` with byte-size accounting and timestamp.
 *
 * @param {{ userId: string, gameId: string, spots: Array<object>, metadata?: object }} params
 */
export async function saveOfflineStudyPackIdb({
  userId,
  gameId,
  spots = [],
  metadata = {},
} = {}) {
  const identity = buildPackKey(userId, gameId);
  if (!identity) {
    return {
      ok: false,
      error: 'valid_user_and_game_required',
      engine: isIndexedDbAvailable() ? 'indexeddb' : 'localstorage',
      key: null,
      spotCount: 0,
      byteSize: 0,
      savedAt: null,
    };
  }

  const { safeUserId, safeGameId, key } = identity;
  const cappedSpots = (Array.isArray(spots) ? spots : [])
    .filter(Boolean)
    .slice(0, MAX_SPOTS_PER_PACK);
  const savedAt = new Date().toISOString();
  const updatedAtMs = Date.now();
  const safeMeta = metadata && typeof metadata === 'object' ? { ...metadata } : {};

  const record = {
    key,
    userId: safeUserId,
    gameId: safeGameId,
    spots: cappedSpots,
    spotCount: cappedSpots.length,
    metadata: safeMeta,
    savedAt,
    updatedAtMs,
    byteSize: 0,
  };
  record.byteSize = measureByteSize(record);

  if (isIndexedDbAvailable()) {
    try {
      await runIdbTransaction(OFFLINE_STUDY_PACK_STORE, 'readwrite', (store) => store.put(record));
      return {
        ok: true,
        engine: 'indexeddb',
        key,
        userId: safeUserId,
        gameId: safeGameId,
        spotCount: record.spotCount,
        byteSize: record.byteSize,
        savedAt,
      };
    } catch {
      // Fall through to localStorage fallback
    }
  }

  const engine = lsWritePack(key, record);
  return {
    ok: true,
    engine,
    key,
    userId: safeUserId,
    gameId: safeGameId,
    spotCount: record.spotCount,
    byteSize: record.byteSize,
    savedAt,
  };
}

/**
 * Loads a saved offline study pack strictly matching `${safeUserId}::${safeGameId}`.
 *
 * @param {{ userId: string, gameId: string }} params
 */
export async function loadOfflineStudyPackIdb({ userId, gameId } = {}) {
  const identity = buildPackKey(userId, gameId);
  if (!identity) return null;
  const { safeUserId, safeGameId, key } = identity;

  let record = null;
  if (isIndexedDbAvailable()) {
    try {
      record = await runIdbTransaction(OFFLINE_STUDY_PACK_STORE, 'readonly', (store) => store.get(key));
    } catch {
      record = null;
    }
  }

  if (!record) {
    record = lsReadPack(key);
  }

  if (!record || record.userId !== safeUserId || record.gameId !== safeGameId) {
    return null;
  }

  return record;
}

/**
 * Lists all offline study packs belonging strictly to `userId` (metadata summary).
 *
 * @param {{ userId: string }} params
 */
export async function listOfflineStudyPacksIdb({ userId } = {}) {
  const safeUserId = sanitizeId(userId);
  if (!safeUserId) return [];
  const prefix = `${safeUserId}::`;
  const byKey = new Map();
  const addRecord = (r) => {
    if (!r || typeof r.key !== 'string' || !r.key.startsWith(prefix) || r.userId !== safeUserId) return;
    const existing = byKey.get(r.key);
    if (!existing || Number(r.updatedAtMs || 0) >= Number(existing.updatedAtMs || 0)) {
      byKey.set(r.key, r);
    }
  };

  for (const r of lsListPacksForUser(safeUserId)) {
    addRecord(r);
  }

  if (isIndexedDbAvailable()) {
    try {
      const all = await runIdbTransaction(OFFLINE_STUDY_PACK_STORE, 'readonly', (store) => store.getAll());
      if (Array.isArray(all)) {
        for (const r of all) addRecord(r);
      }
    } catch {
      // Keep fallback localStorage + memory records already collected
    }
  }

  const records = [...byKey.values()];

  return records
    .sort((a, b) => Number(b.updatedAtMs || 0) - Number(a.updatedAtMs || 0))
    .map((r) => ({
      key: r.key,
      userId: r.userId,
      gameId: r.gameId,
      spotCount: Number(r.spotCount ?? (Array.isArray(r.spots) ? r.spots.length : 0)),
      byteSize: Number(r.byteSize || 0),
      savedAt: r.savedAt || null,
      updatedAtMs: Number(r.updatedAtMs || 0),
      metadata: r.metadata || {},
    }));
}

/**
 * Deletes an offline study pack strictly matching `${safeUserId}::${safeGameId}`.
 *
 * @param {{ userId: string, gameId: string }} params
 */
export async function deleteOfflineStudyPackIdb({ userId, gameId } = {}) {
  const identity = buildPackKey(userId, gameId);
  if (!identity) {
    return { ok: false, deleted: false, key: null };
  }
  const { key } = identity;

  let deleted = false;
  if (isIndexedDbAvailable()) {
    try {
      const existing = await runIdbTransaction(OFFLINE_STUDY_PACK_STORE, 'readonly', (store) => store.get(key));
      if (existing) {
        await runIdbTransaction(OFFLINE_STUDY_PACK_STORE, 'readwrite', (store) => store.delete(key));
        deleted = true;
      }
    } catch {
      // fall through
    }
  }

  if (lsDeletePack(key)) {
    deleted = true;
  }

  return { ok: true, deleted, key };
}

/**
 * Returns storage usage and quota estimates via `navigator.storage.estimate()`
 * when available, or calculates fallback `localStorage` footprint.
 *
 * @returns {Promise<{
 *   engine: 'indexeddb'|'localstorage',
 *   usedBytes: number,
 *   quotaBytes: number,
 *   maxSpotsPerPack: number
 * }>}
 */
export async function getOfflineStorageEstimate() {
  const hasIdb = isIndexedDbAvailable();
  if (hasIdb && typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.estimate === 'function') {
    try {
      const est = await navigator.storage.estimate();
      return {
        engine: 'indexeddb',
        usedBytes: Math.max(0, Number(est?.usage || 0)),
        quotaBytes: Math.max(0, Number(est?.quota || 0)),
        maxSpotsPerPack: MAX_SPOTS_PER_PACK,
      };
    } catch {
      // fall through to manual estimation
    }
  }

  let usedBytes = 0;
  const ls = getLocalStorageSafe();
  if (ls) {
    try {
      for (let i = 0; i < ls.length; i += 1) {
        const k = ls.key(i);
        if (!k || (!k.startsWith(LS_PACK_PREFIX) && !k.startsWith(LS_SYNC_PREFIX))) continue;
        usedBytes += measureByteSize(k) + measureByteSize(ls.getItem(k) || '');
      }
    } catch {
      // ignore
    }
  } else {
    for (const [k, v] of memoryPacks.entries()) {
      usedBytes += measureByteSize(k) + measureByteSize(v);
    }
    for (const [k, v] of memorySyncQueue.entries()) {
      usedBytes += measureByteSize(k) + measureByteSize(v);
    }
  }

  return {
    engine: hasIdb ? 'indexeddb' : 'localstorage',
    usedBytes,
    quotaBytes: DEFAULT_LOCALSTORAGE_QUOTA_BYTES,
    maxSpotsPerPack: MAX_SPOTS_PER_PACK,
  };
}

// -----------------------------------------------------------------------------
// Offline Sync Queue (Reconciles Unranked Study Sessions When Back Online)
// -----------------------------------------------------------------------------

function readFallbackSyncList(safeUserId) {
  const ls = getLocalStorageSafe();
  if (ls) {
    try {
      const raw = ls.getItem(`${LS_SYNC_PREFIX}${safeUserId}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Fall through to memorySyncQueue
    }
  }
  return [...(memorySyncQueue.get(safeUserId) || [])];
}

function writeFallbackSyncList(safeUserId, list) {
  const ls = getLocalStorageSafe();
  if (ls) {
    try {
      ls.setItem(`${LS_SYNC_PREFIX}${safeUserId}`, JSON.stringify(list));
      memorySyncQueue.delete(safeUserId);
      return;
    } catch {
      // fall back to memory
    }
  }
  memorySyncQueue.set(safeUserId, [...list]);
}

/**
 * Enqueues an offline unranked study session result under strict user isolation
 * so it can be reconciled once connectivity returns.
 *
 * @param {{ userId: string, gameId: string, result: object }} params
 */
export async function enqueueOfflineSyncResult({ userId, gameId, result } = {}) {
  const identity = buildPackKey(userId, gameId);
  if (!identity || !result || typeof result !== 'object') {
    return { ok: false, error: 'invalid_sync_payload', entry: null, queueLength: 0 };
  }
  const { safeUserId, safeGameId } = identity;
  const entryId = `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  const entry = {
    key: `${safeUserId}::${safeGameId}::${entryId}`,
    id: entryId,
    userId: safeUserId,
    gameId: safeGameId,
    result: { ...result },
    queuedAt: new Date().toISOString(),
    queuedAtMs: Date.now(),
    attempts: 0,
    lastError: null,
  };

  if (isIndexedDbAvailable()) {
    try {
      await runIdbTransaction(OFFLINE_SYNC_QUEUE_STORE, 'readwrite', (store) => store.put(entry));
      const all = await runIdbTransaction(OFFLINE_SYNC_QUEUE_STORE, 'readonly', (store) => store.getAll());
      const userItems = (Array.isArray(all) ? all : []).filter((item) => item?.userId === safeUserId);
      return { ok: true, entry, queueLength: userItems.length };
    } catch {
      // fall through to fallback queue
    }
  }

  const list = readFallbackSyncList(safeUserId);
  list.push(entry);
  writeFallbackSyncList(safeUserId, list);
  return { ok: true, entry, queueLength: list.length };
}

/**
 * Flushes all queued offline study results belonging strictly to `userId` by
 * invoking `submitFn(entry)`. Successfully synced items are removed; failed
 * items remain queued with incremented attempt counters for safe retry.
 *
 * @param {{ userId: string, submitFn: (entry: object) => Promise<any> }} params
 */
export async function flushOfflineSyncQueue({ userId, submitFn } = {}) {
  const safeUserId = sanitizeId(userId);
  if (!safeUserId || typeof submitFn !== 'function') {
    return {
      ok: false,
      error: 'valid_user_and_submit_fn_required',
      flushedCount: 0,
      failedCount: 0,
      remainingCount: 0,
      errors: [],
    };
  }

  let usingIdb = false;
  let items = [];

  if (isIndexedDbAvailable()) {
    try {
      const all = await runIdbTransaction(OFFLINE_SYNC_QUEUE_STORE, 'readonly', (store) => store.getAll());
      items = (Array.isArray(all) ? all : [])
        .filter((item) => item && item.userId === safeUserId && String(item.key || '').startsWith(`${safeUserId}::`))
        .sort((a, b) => Number(a.queuedAtMs || 0) - Number(b.queuedAtMs || 0));
      usingIdb = true;
    } catch {
      items = readFallbackSyncList(safeUserId);
    }
  } else {
    items = readFallbackSyncList(safeUserId);
  }

  let flushedCount = 0;
  let failedCount = 0;
  const remaining = [];
  const errors = [];

  let rateLimited = false;
  for (const entry of items) {
    if (rateLimited) {
      remaining.push(entry);
      continue;
    }
    try {
      const resp = await submitFn(entry);
      if (resp && typeof resp === 'object' && resp.ok === false) {
        if (resp.status === 429) {
          rateLimited = true;
          failedCount += 1;
          errors.push({ id: entry.id, error: String(resp.error || 'HTTP 429') });
          remaining.push(entry);
          continue;
        }
        throw new Error(String(resp.error || 'sync_rejected'));
      }
      flushedCount += 1;
      if (usingIdb) {
        try {
          await runIdbTransaction(OFFLINE_SYNC_QUEUE_STORE, 'readwrite', (store) => store.delete(entry.key));
        } catch {
          // ignore cleanup failure
        }
      }
    } catch (err) {
      failedCount += 1;
      const errMsg = String(err?.message || err || 'sync_failed');
      errors.push({ id: entry.id, error: errMsg });
      const updatedEntry = {
        ...entry,
        attempts: Number(entry.attempts || 0) + 1,
        lastError: errMsg,
      };
      remaining.push(updatedEntry);
      if (usingIdb) {
        try {
          await runIdbTransaction(OFFLINE_SYNC_QUEUE_STORE, 'readwrite', (store) => store.put(updatedEntry));
        } catch {
          // ignore
        }
      }
    }
  }

  if (!usingIdb) {
    writeFallbackSyncList(safeUserId, remaining);
  }

  return {
    ok: true,
    flushedCount,
    failedCount,
    remainingCount: remaining.length,
    errors,
  };
}
