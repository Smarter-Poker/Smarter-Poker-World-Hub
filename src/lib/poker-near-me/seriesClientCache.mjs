/**
 * Canonical URL normalization, in-flight request coalescing, and short-TTL
 * memory caching for `/api/poker/series` client reads.
 *
 * Leaf client helper: intentionally NOT imported by `pages/_app.js` so the
 * global app shell module budget stays untouched.
 */

export const POKER_SERIES_DEFAULT_TTL_MS = 30_000;
const MAX_SERIES_CACHE_ENTRIES = 64;

// Query parameters ignored by `pages/api/poker/series.js` that previously
// busted both browser and Edge CDN caches when callers appended GPS/cash filters.
export const DEAD_SERIES_QUERY_PARAMS = Object.freeze([
  'lat',
  'lng',
  'radius',
  'stakes',
  'types',
]);

const DEAD_PARAM_SET = new Set(DEAD_SERIES_QUERY_PARAMS);

const seriesInflightMap = new Map();
const seriesMemoryCache = new Map();

export function resetPokerSeriesClientCacheForTests() {
  seriesInflightMap.clear();
  seriesMemoryCache.clear();
}

/**
 * Strips dead query parameters ignored by `/api/poker/series` and sorts
 * remaining query parameters canonically so semantically identical queries
 * share one client cache entry and one CDN cache URL.
 */
export function normalizePokerSeriesUrl(rawUrl) {
  const input = String(rawUrl || '').trim();
  if (!input) return '/api/poker/series';

  const hasOrigin = /^https?:\/\//i.test(input);
  let parsed;
  try {
    parsed = new URL(input, 'https://smarter.poker');
  } catch {
    return input;
  }

  const isSeriesEndpoint = parsed.pathname === '/api/poker/series'
    || parsed.pathname.endsWith('/api/poker/series');

  const keptPairs = [];
  for (const [key, value] of parsed.searchParams.entries()) {
    if (!key) continue;
    if (isSeriesEndpoint && DEAD_PARAM_SET.has(key.toLowerCase())) continue;
    keptPairs.push([key, value]);
  }

  keptPairs.sort((a, b) => (
    a[0] === b[0] ? a[1].localeCompare(b[1]) : a[0].localeCompare(b[0])
  ));

  const canonicalParams = new URLSearchParams();
  for (const [k, v] of keptPairs) {
    canonicalParams.append(k, v);
  }

  const qs = canonicalParams.toString();
  const pathAndQuery = `${parsed.pathname}${qs ? `?${qs}` : ''}${parsed.hash || ''}`;
  return hasOrigin ? `${parsed.origin}${pathAndQuery}` : pathAndQuery;
}

function makeAbortError(signal) {
  if (signal?.reason instanceof Error) return signal.reason;
  if (typeof DOMException === 'function') {
    return new DOMException('The operation was aborted.', 'AbortError');
  }
  const err = new Error('The operation was aborted.');
  err.name = 'AbortError';
  return err;
}

function writeBoundedCache(key, entry) {
  if (seriesMemoryCache.has(key)) {
    seriesMemoryCache.delete(key);
  } else if (seriesMemoryCache.size >= MAX_SERIES_CACHE_ENTRIES) {
    const oldestKey = seriesMemoryCache.keys().next().value;
    if (oldestKey !== undefined) seriesMemoryCache.delete(oldestKey);
  }
  seriesMemoryCache.set(key, entry);
}

/**
 * Fetch JSON from `/api/poker/series` with canonical URL normalization,
 * concurrent in-flight GET deduplication, clean per-caller AbortSignal
 * detachment, and a bounded 30s LRU memory cache.
 */
export async function fetchPokerSeriesJson(
  url,
  {
    ttlMs = POKER_SERIES_DEFAULT_TTL_MS,
    signal,
    fetchImpl = globalThis.fetch,
    force = false,
    now = Date.now,
    headers,
    credentials,
  } = {},
) {
  if (typeof fetchImpl !== 'function') {
    throw new Error('fetch implementation unavailable');
  }
  if (signal?.aborted) {
    throw makeAbortError(signal);
  }

  const canonicalUrl = normalizePokerSeriesUrl(url);
  const effectiveTtlMs = Math.max(0, Number(ttlMs) || 0);
  const currentNow = typeof now === 'function' ? now() : Date.now();

  if (!force && effectiveTtlMs > 0) {
    const cached = seriesMemoryCache.get(canonicalUrl);
    if (cached) {
      const age = currentNow - cached.storedAt;
      if (age >= 0 && age < Math.min(effectiveTtlMs, cached.ttlMs)) {
        seriesMemoryCache.delete(canonicalUrl);
        seriesMemoryCache.set(canonicalUrl, cached);
        return cached.payload;
      }
      seriesMemoryCache.delete(canonicalUrl);
    }
  }

  let inflight = !force ? seriesInflightMap.get(canonicalUrl) : null;
  if (!inflight) {
    const sharedController = typeof AbortController === 'function' ? new AbortController() : null;
    const entry = {
      waiters: 0,
      controller: sharedController,
      promise: null,
    };

    const fetchOptions = {};
    if (sharedController) fetchOptions.signal = sharedController.signal;
    if (headers) fetchOptions.headers = headers;
    if (credentials) fetchOptions.credentials = credentials;

    entry.promise = (async () => {
      const res = await fetchImpl(canonicalUrl, fetchOptions);
      const payload = res && typeof res.json === 'function'
        ? await res.json().catch(() => null)
        : null;
      if (!res || !res.ok) {
        const status = res?.status || 0;
        const err = new Error(payload?.error || (status ? `Request failed with HTTP ${status}` : 'Network error'));
        if (status) err.status = status;
        err.payload = payload;
        throw err;
      }
      if (effectiveTtlMs > 0 && payload && payload?.meta?.degraded !== true) {
        const storedAt = typeof now === 'function' ? now() : Date.now();
        writeBoundedCache(canonicalUrl, {
          payload,
          storedAt,
          ttlMs: Math.max(effectiveTtlMs, POKER_SERIES_DEFAULT_TTL_MS),
        });
      }
      return payload;
    })().finally(() => {
      if (seriesInflightMap.get(canonicalUrl) === entry) {
        seriesInflightMap.delete(canonicalUrl);
      }
    });

    if (!force) {
      seriesInflightMap.set(canonicalUrl, entry);
    }
    inflight = entry;
  }

  if (!signal) {
    inflight.waiters += 1;
    try {
      return await inflight.promise;
    } finally {
      inflight.waiters = Math.max(0, inflight.waiters - 1);
    }
  }

  inflight.waiters += 1;
  return new Promise((resolve, reject) => {
    let settled = false;
    const onAbort = () => {
      if (settled) return;
      settled = true;
      inflight.waiters = Math.max(0, inflight.waiters - 1);
      if (inflight.waiters === 0 && inflight.controller) {
        if (seriesInflightMap.get(canonicalUrl) === inflight) {
          seriesInflightMap.delete(canonicalUrl);
        }
        inflight.controller.abort();
      }
      reject(makeAbortError(signal));
    };

    signal.addEventListener('abort', onAbort, { once: true });

    inflight.promise.then(
      (result) => {
        signal.removeEventListener('abort', onAbort);
        if (settled) return;
        settled = true;
        inflight.waiters = Math.max(0, inflight.waiters - 1);
        resolve(result);
      },
      (error) => {
        signal.removeEventListener('abort', onAbort);
        if (settled) return;
        settled = true;
        inflight.waiters = Math.max(0, inflight.waiters - 1);
        reject(error);
      },
    );
  });
}
