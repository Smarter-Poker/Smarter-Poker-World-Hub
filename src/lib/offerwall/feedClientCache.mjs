/**
 * Browser cache for the Earn Diamonds feed. A signed-in player sees the last
 * good list at once, then the live read replaces it. Cache is per user id.
 * A signed-out or failed read never writes. Rejected offers are not stored
 * separately: the cached payload is whatever the server last published.
 */
export const FEED_CACHE_PREFIX = 'smarter-earn-feed-cache:';
export const FEED_CACHE_MS = 60_000;

export function feedCacheKey(userId) {
  const id = String(userId || '').trim();
  return id ? `${FEED_CACHE_PREFIX}${id}` : '';
}

export function readFeedCache(storage, userId, now = Date.now()) {
  const key = feedCacheKey(userId);
  if (!key || !storage || typeof storage.getItem !== 'function') return null;
  try {
    const raw = JSON.parse(storage.getItem(key) || 'null');
    if (!raw || typeof raw !== 'object' || !raw.payload) return null;
    const at = Number(raw.at);
    if (!Number.isFinite(at) || now - at > FEED_CACHE_MS * 10) return null;
    return { payload: raw.payload, at, stale: now - at > FEED_CACHE_MS };
  } catch {
    return null;
  }
}

export function writeFeedCache(storage, userId, payload, now = Date.now()) {
  const key = feedCacheKey(userId);
  if (!key || !storage || typeof storage.setItem !== 'function' || !payload || typeof payload !== 'object') return false;
  try {
    storage.setItem(key, JSON.stringify({ at: now, payload }));
    return true;
  } catch {
    return false;
  }
}

export function clearFeedCache(storage, userId) {
  const key = feedCacheKey(userId);
  if (!key || !storage || typeof storage.removeItem !== 'function') return;
  try { storage.removeItem(key); } catch { /* private mode */ }
}
