/**
 * indexNowPing.mjs
 * Lightweight real-time IndexNow payload builder and ping helper for
 * Smarter.Poker. Wraps src/lib/seo/indexingService.mjs so any route, API
 * handler, or CLI tool can construct a verified IndexNow payload or trigger
 * an immediate multi-engine ping (IndexNow, Bing, Yandex, Naver).
 */
import {
  SITE_ORIGIN,
  INDEXNOW_ENDPOINT,
  INDEXNOW_ENDPOINTS,
  getIndexNowKey,
  submitToIndexNow,
} from './indexingService.mjs';

export {
  SITE_ORIGIN,
  INDEXNOW_ENDPOINT,
  INDEXNOW_ENDPOINTS,
  getIndexNowKey,
};

/**
 * Normalize one or more relative or absolute URLs and build a compliant
 * IndexNow JSON payload using the verified key from public/<key>.txt.
 */
export function buildIndexNowPayload(urls, { key = null } = {}) {
  const activeKey = key || getIndexNowKey();
  const cleanUrls = (Array.isArray(urls) ? urls : [urls])
    .filter(Boolean)
    .map((u) => String(u).trim())
    .filter(Boolean)
    .map((u) => (u.startsWith('http') ? u : `${SITE_ORIGIN}${u.startsWith('/') ? '' : '/'}${u}`))
    .filter((u, idx, arr) => arr.indexOf(u) === idx);

  return {
    host: 'smarter.poker',
    key: activeKey,
    keyLocation: activeKey ? `${SITE_ORIGIN}/${activeKey}.txt` : null,
    urlList: cleanUrls.slice(0, 10000),
  };
}

/**
 * Ping IndexNow endpoints for a single URL or array of URLs.
 */
export async function pingIndexNow(urls, { key = null, dryRun = false } = {}) {
  return submitToIndexNow(urls, { key, dryRun });
}

/**
 * Fail-open, timeout-bounded publish-time IndexNow notifier for API routes and
 * ingestion workers. Guarantees a slow or failing IndexNow network call can
 * never throw or block a real publish response.
 */
export async function notifyPublishedUrls(
  urls,
  { timeoutMs = 4000, dryRun = false, key = null, submitImpl = submitToIndexNow } = {},
) {
  const payload = buildIndexNowPayload(urls, { key });
  if (!payload.urlList.length) {
    return { ok: true, attempted: false, count: 0, timedOut: false };
  }
  if (dryRun) {
    return { ok: true, attempted: false, dryRun: true, count: payload.urlList.length, timedOut: false, urls: payload.urlList };
  }
  let timer;
  try {
    const timeoutPromise = new Promise((resolve) => {
      timer = setTimeout(
        () => resolve({ ok: false, attempted: true, count: payload.urlList.length, timedOut: true }),
        timeoutMs,
      );
    });
    const res = await Promise.race([
      Promise.resolve()
        .then(() => submitImpl(payload.urlList, { key, dryRun: false }))
        .then((r) => ({
          ok: Boolean(r?.ok),
          attempted: true,
          count: payload.urlList.length,
          status: r?.status ?? 200,
          timedOut: false,
        })),
      timeoutPromise,
    ]);
    return res;
  } catch (err) {
    return {
      ok: false,
      attempted: true,
      count: payload.urlList.length,
      timedOut: false,
      error: err?.message || String(err),
    };
  } finally {
    clearTimeout(timer);
  }
}
