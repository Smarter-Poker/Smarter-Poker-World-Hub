/**
 * Conditional ETag / If-None-Match JSON fetcher for Poker Near Me SWR & polling.
 * Avoids re-downloading 2MB+ JSON payloads during periodic background refreshes
 * when the server's weak ETag matches (HTTP 304 Not Modified).
 */

const MAX_ETAG_ENTRIES = 120;
const etagMemoryCache = new Map();

export function __resetEtagFetchCache() {
  etagMemoryCache.clear();
}

export async function etagFetchJson(url, options = {}, fetchImpl = globalThis.fetch) {
  if (typeof fetchImpl !== 'function') {
    throw new Error('fetch implementation unavailable');
  }
  const key = String(url || '');
  const cached = etagMemoryCache.get(key);
  const headers = { ...(options.headers || {}) };
  if (cached?.etag && !headers['If-None-Match'] && !headers['if-none-match']) {
    headers['If-None-Match'] = cached.etag;
  }
  const res = await fetchImpl(key, { ...options, headers });
  if (res.status === 304 && cached) {
    return cached.data;
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(data?.error || `Request failed with HTTP ${res.status}`);
    err.status = res.status;
    err.payload = data;
    throw err;
  }
  const nextEtag = typeof res.headers?.get === 'function' ? res.headers.get('etag') : null;
  if (nextEtag && data != null) {
    if (!etagMemoryCache.has(key) && etagMemoryCache.size >= MAX_ETAG_ENTRIES) {
      const oldestKey = etagMemoryCache.keys().next().value;
      if (oldestKey !== undefined) etagMemoryCache.delete(oldestKey);
    }
    etagMemoryCache.set(key, { etag: nextEtag, data });
  }
  return data;
}
