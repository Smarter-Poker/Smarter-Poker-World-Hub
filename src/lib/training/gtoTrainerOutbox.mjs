/**
 * WAVE 17 USER-SCOPED TRAINING ANSWER OUTBOX STORAGE
 * -----------------------------------------------------------------------------
 * Pure browser-guarded ESM module extracted from `src/hooks/useGTOTrainer.js`.
 * Guarantees strict per-user isolation, SSR safety (`typeof window === 'undefined'`),
 * and `QuotaExceededError` resilience for offline answer submissions.
 */

export const RECORD_OUTBOX_STORAGE_PREFIX = 'sp_training_record_outbox';
export const DEFAULT_OUTBOX_MAX_ITEMS = 50;

export function normalizeOutboxUserScope(userId) {
  if (typeof userId !== 'string') return null;
  const trimmed = userId.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function outboxKeyForUser(userId) {
  const scope = normalizeOutboxUserScope(userId);
  return scope ? `${RECORD_OUTBOX_STORAGE_PREFIX}:${scope}` : null;
}

function resolveOutboxStorage() {
  if (typeof window === 'undefined') return null;
  try {
    if (window.sessionStorage) return window.sessionStorage;
  } catch (_) {
    return null;
  }
  return null;
}

function entryIdentityKey(item) {
  if (!item || typeof item !== 'object') return '';
  const raw = item.idempotencyKey ?? item.submissionId;
  return typeof raw === 'string' || typeof raw === 'number' ? String(raw).trim() : '';
}

function sanitizeEntriesForScope(items, scope, maxItems) {
  const cap = Math.max(1, Number.isFinite(Number(maxItems)) ? Math.floor(Number(maxItems)) : DEFAULT_OUTBOX_MAX_ITEMS);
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
    if (seenKeys.has(idKey)) continue;
    seenKeys.add(idKey);
    deduped.push(it);
  }
  deduped.reverse();
  return deduped.slice(-cap);
}

export function loadTrainingOutbox(userId) {
  const scope = normalizeOutboxUserScope(userId);
  const key = outboxKeyForUser(scope);
  const storage = resolveOutboxStorage();
  if (!scope || !key || !storage) return [];
  try {
    const raw = storage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return sanitizeEntriesForScope(parsed, scope, DEFAULT_OUTBOX_MAX_ITEMS);
  } catch (_) {
    return [];
  }
}

export function saveTrainingOutbox(userId, items, maxItems = DEFAULT_OUTBOX_MAX_ITEMS) {
  const scope = normalizeOutboxUserScope(userId);
  const key = outboxKeyForUser(scope);
  const storage = resolveOutboxStorage();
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

export function enqueueOutboxAnswer(userId, item, maxItems = DEFAULT_OUTBOX_MAX_ITEMS) {
  const scope = normalizeOutboxUserScope(userId || item?.userId);
  if (!scope || !item || typeof item !== 'object') return [];
  const idKey = entryIdentityKey(item);
  if (!idKey) return [];

  const cap = Math.max(1, Number.isFinite(Number(maxItems)) ? Math.floor(Number(maxItems)) : DEFAULT_OUTBOX_MAX_ITEMS);
  const existing = loadTrainingOutbox(scope).filter((entry) => entryIdentityKey(entry) !== idKey);
  const normalizedItem = {
    ...item,
    userId: scope,
    idempotencyKey: item.idempotencyKey || idKey,
    submissionId: item.submissionId || idKey,
    queuedAt: Number.isFinite(Number(item.queuedAt)) ? Number(item.queuedAt) : Date.now(),
  };

  const next = [...existing, normalizedItem].slice(-cap);
  return saveTrainingOutbox(scope, next, cap);
}

export function removeOutboxEntry(userId, idempotencyKey) {
  const scope = normalizeOutboxUserScope(userId);
  const targetKey = typeof idempotencyKey === 'string' || typeof idempotencyKey === 'number'
    ? String(idempotencyKey).trim()
    : '';
  if (!scope) return [];
  const current = loadTrainingOutbox(scope);
  if (!targetKey) return current;
  const remaining = current.filter((entry) => entryIdentityKey(entry) !== targetKey);
  return saveTrainingOutbox(scope, remaining, DEFAULT_OUTBOX_MAX_ITEMS);
}
