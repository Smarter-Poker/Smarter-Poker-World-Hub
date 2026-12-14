/**
 * WAVE 17 USER-SCOPED TRAINING ANSWER OUTBOX STORAGE
 * -----------------------------------------------------------------------------
 * Pure browser-guarded ESM module extracted from `src/hooks/useGTOTrainer.js`.
 * Guarantees strict per-user isolation, SSR safety (`typeof window === 'undefined'`),
 * and `QuotaExceededError` resilience for offline answer submissions.
 */

export const RECORD_OUTBOX_STORAGE_PREFIX = 'sp_training_record_outbox';
export const DEFAULT_OUTBOX_MAX_ITEMS = 50;
export const OUTBOX_TTL_MS = 24 * 60 * 60 * 1000;

export function normalizeOutboxUserScope(userId) {
  if (typeof userId !== 'string') return null;
  const trimmed = userId.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function outboxKeyForUser(userId) {
  const scope = normalizeOutboxUserScope(userId);
  return scope ? `${RECORD_OUTBOX_STORAGE_PREFIX}:${scope}` : null;
}

function isStorageLike(candidate) {
  return Boolean(
    candidate
    && typeof candidate.getItem === 'function'
    && typeof candidate.setItem === 'function'
    && typeof candidate.removeItem === 'function',
  );
}

function resolveOutboxStorage(storageOverride = null) {
  if (isStorageLike(storageOverride)) return storageOverride;
  if (typeof window === 'undefined') return null;
  try {
    if (isStorageLike(window.localStorage)) return window.localStorage;
  } catch (_) {
    // Fall through to sessionStorage when localStorage is blocked or unavailable
  }
  try {
    if (isStorageLike(window.sessionStorage)) return window.sessionStorage;
  } catch (_) {
    return null;
  }
  return null;
}

function resolveLegacySessionStorage(primaryStorage) {
  if (typeof window === 'undefined') return null;
  try {
    if (isStorageLike(window.sessionStorage) && window.sessionStorage !== primaryStorage) {
      return window.sessionStorage;
    }
  } catch (_) {
    return null;
  }
  return null;
}

function entryIdentityKey(item) {
  if (!item || typeof item !== 'object') return '';
  const idem = typeof item.idempotencyKey === 'string' || typeof item.idempotencyKey === 'number'
    ? String(item.idempotencyKey).trim()
    : '';
  if (idem) return idem;
  const sub = typeof item.submissionId === 'string' || typeof item.submissionId === 'number'
    ? String(item.submissionId).trim()
    : '';
  return sub;
}

function normalizeOptionalMaxItems(maxItems) {
  if (maxItems === null || maxItems === undefined) return null;
  const num = Number(maxItems);
  return Number.isFinite(num) && num >= 1 ? Math.floor(num) : null;
}

function sanitizeEntriesForScope(items, scope, maxItems = null, now = Date.now()) {
  const cap = normalizeOptionalMaxItems(maxItems);
  const list = Array.isArray(items)
    ? items
    : items && typeof items === 'object'
      ? Object.values(items)
      : [];

  const deduped = [];
  const seenKeys = new Set();
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const it = list[i];
    if (!it || typeof it !== 'object') continue;
    const idKey = entryIdentityKey(it);
    if (!idKey) continue;
    if (String(it.userId || '') !== scope) continue;
    if (it.queuedAt !== undefined && it.queuedAt !== null && it.queuedAt !== '') {
      const queuedMs = Number(it.queuedAt);
      if (Number.isFinite(queuedMs) && now - queuedMs > OUTBOX_TTL_MS) continue;
    }
    if (seenKeys.has(idKey)) continue;
    seenKeys.add(idKey);
    deduped.push(it);
  }
  deduped.reverse();
  return cap !== null ? deduped.slice(-cap) : deduped;
}

export function loadTrainingOutbox(userId, maxItems = null, storageOverride = null) {
  const scope = normalizeOutboxUserScope(userId);
  const key = outboxKeyForUser(scope);
  const storage = resolveOutboxStorage(storageOverride);
  if (!scope || !key || !storage) return [];
  try {
    let raw = storage.getItem(key);
    let migratedFromSession = false;
    const legacySession = !storageOverride ? resolveLegacySessionStorage(storage) : null;
    if (!raw && legacySession) {
      try {
        const legacyRaw = legacySession.getItem(key);
        if (legacyRaw) {
          raw = legacyRaw;
          migratedFromSession = true;
        }
      } catch (_) {
        // Ignore legacy read errors
      }
    }
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    const valid = sanitizeEntriesForScope(parsed, scope, maxItems);
    if (migratedFromSession) {
      try {
        if (valid.length > 0) {
          storage.setItem(key, JSON.stringify(valid));
        }
        legacySession.removeItem(key);
      } catch (_) {
        // Best-effort migration
      }
    }
    return valid;
  } catch (_) {
    return [];
  }
}

export function saveTrainingOutbox(userId, items, maxItems = DEFAULT_OUTBOX_MAX_ITEMS, storageOverride = null) {
  const scope = normalizeOutboxUserScope(userId);
  const key = outboxKeyForUser(scope);
  const storage = resolveOutboxStorage(storageOverride);
  if (!scope || !key || !storage) return [];

  const valid = sanitizeEntriesForScope(items, scope, maxItems);
  try {
    if (valid.length === 0) {
      storage.removeItem(key);
    } else {
      storage.setItem(key, JSON.stringify(valid));
    }
    return valid;
  } catch (_) {
    // Graceful QuotaExceededError fallback: keep the most recent half and retry once
    if (valid.length > 1) {
      const trimmed = valid.slice(-Math.max(1, Math.floor(valid.length / 2)));
      try {
        storage.setItem(key, JSON.stringify(trimmed));
        return trimmed;
      } catch (_retryErr) {
        return [];
      }
    }
    return [];
  }
}

export function enqueueOutboxAnswer(userId, item, maxItems = DEFAULT_OUTBOX_MAX_ITEMS, storageOverride = null) {
  const scope = normalizeOutboxUserScope(userId || item?.userId);
  if (!scope || !item || typeof item !== 'object') return [];
  const itemUserScope =
    item.userId !== undefined && item.userId !== null && String(item.userId).trim() !== ''
      ? normalizeOutboxUserScope(String(item.userId))
      : null;
  if (itemUserScope && itemUserScope !== scope) {
    // Reject cross-user relabeling: never rewrite another user's answer under a different scope
    return loadTrainingOutbox(scope, null, storageOverride);
  }
  const idKey = entryIdentityKey(item);
  if (!idKey) return [];

  const cap = normalizeOptionalMaxItems(maxItems) ?? DEFAULT_OUTBOX_MAX_ITEMS;
  const existing = loadTrainingOutbox(scope, null, storageOverride).filter((entry) => entryIdentityKey(entry) !== idKey);
  const cleanIdem =
    typeof item.idempotencyKey === 'string' && item.idempotencyKey.trim()
      ? item.idempotencyKey.trim()
      : idKey;
  const cleanSub =
    typeof item.submissionId === 'string' && item.submissionId.trim()
      ? item.submissionId.trim()
      : idKey;

  const normalizedItem = {
    ...item,
    userId: scope,
    idempotencyKey: cleanIdem,
    submissionId: cleanSub,
    queuedAt: Number.isFinite(Number(item.queuedAt)) ? Number(item.queuedAt) : Date.now(),
  };

  const next = [...existing, normalizedItem].slice(-cap);
  return saveTrainingOutbox(scope, next, cap, storageOverride);
}

export function removeOutboxEntry(userId, idempotencyKey, maxItems = null, storageOverride = null) {
  const scope = normalizeOutboxUserScope(userId);
  const targetKey = typeof idempotencyKey === 'string' || typeof idempotencyKey === 'number'
    ? String(idempotencyKey).trim()
    : '';
  if (!scope) return [];
  const current = loadTrainingOutbox(scope, null, storageOverride);
  if (!targetKey) return current;
  const remaining = current.filter((entry) => entryIdentityKey(entry) !== targetKey);
  return saveTrainingOutbox(scope, remaining, maxItems, storageOverride);
}
