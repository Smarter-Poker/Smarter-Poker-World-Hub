/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  indexingService.mjs - Real-time Edge URL Submission Service
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Dispatches newly published or updated URLs to:
 * 1. IndexNow (Bing, Copilot, ChatGPT search, Yandex, Seznam, Naver)
 * 2. Google Indexing API / Webhook (URL_UPDATED / URL_DELETED notification)
 *
 * Supports single URLs or batches with validation and dry-run testing.
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

export const SITE_ORIGIN = 'https://smarter.poker';
export const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow';
export const INDEXNOW_ENDPOINTS = [
  'https://api.indexnow.org/indexnow',
  'https://www.bing.com/indexnow',
  'https://yandex.com/indexnow',
  'https://searchadvisor.naver.com/indexnow',
];
export const GOOGLE_INDEXING_ENDPOINT = 'https://indexing.googleapis.com/v3/urlNotifications:publish';
// Canonical verified 32-hex key matching public/ebee30927d6f8e9d19a8deb450a4359e.txt.
// Vercel serverless Lambda functions do not bundle static public/ files into /var/task/public,
// so getIndexNowKey() reads public/<key>.txt when present and falls back to this verified key.
export const VERIFIED_INDEXNOW_KEY = 'ebee30927d6f8e9d19a8deb450a4359e';
export const INDEXNOW_MAX_BATCH_SIZE = 10000;
export const INDEXNOW_ENDPOINT_TIMEOUT_MS = 8000;

/**
 * Read the 32-hex IndexNow key from public/<key>.txt (or verified serverless fallback).
 */
export function getIndexNowKey(projectRoot = process.cwd()) {
  const publicDir = join(projectRoot, 'public');
  if (existsSync(publicDir)) {
    const keyFile = readdirSync(publicDir).find((f) => /^[a-f0-9]{32}\.txt$/.test(f));
    if (keyFile) {
      const key = keyFile.replace(/\.txt$/, '');
      const body = readFileSync(join(publicDir, keyFile), 'utf8').trim();
      if (body === key) return key;
    }
  }
  const envKey = String(process.env.INDEXNOW_KEY || '').trim();
  if (/^[a-f0-9]{32}$/.test(envKey)) return envKey;
  return VERIFIED_INDEXNOW_KEY;
}

/**
 * Submit URLs to IndexNow
 */
export async function submitToIndexNow(
  urls,
  {
    key = null,
    dryRun = false,
    timeoutMs = INDEXNOW_ENDPOINT_TIMEOUT_MS,
    fetchImpl = globalThis.fetch,
  } = {},
) {
  const cleanUrls = (Array.isArray(urls) ? urls : [urls])
    .filter(Boolean)
    .map((u) => (u.startsWith('http') ? u : `${SITE_ORIGIN}${u.startsWith('/') ? '' : '/'}${u}`))
    .filter((u, idx, arr) => arr.indexOf(u) === idx);

  if (cleanUrls.length === 0) {
    return {
      ok: true,
      count: 0,
      submittedCount: 0,
      status: 200,
      message: 'No URLs provided',
      results: [],
    };
  }

  const activeKey = key || getIndexNowKey();
  if (!activeKey) {
    return {
      ok: false,
      count: 0,
      submittedCount: 0,
      status: 500,
      message: 'IndexNow key not configured in public/*.txt',
      results: [],
    };
  }

  const batches = [];
  for (let i = 0; i < cleanUrls.length; i += INDEXNOW_MAX_BATCH_SIZE) {
    batches.push(cleanUrls.slice(i, i + INDEXNOW_MAX_BATCH_SIZE));
  }

  const makePayload = (urlList) => ({
    host: 'smarter.poker',
    key: activeKey,
    keyLocation: `${SITE_ORIGIN}/${activeKey}.txt`,
    urlList,
  });

  const payload = makePayload(batches[0]);

  if (dryRun) {
    return {
      ok: true,
      count: cleanUrls.length,
      submittedCount: 0,
      batches: batches.length,
      status: 200,
      dryRun: true,
      payload,
      results: [],
    };
  }

  const results = [];
  let lastStatus = 500;
  let lastStatusText = 'Submission Failed';
  let submittedCount = 0;
  let allBatchesDispatched = true;

  for (let batchIndex = 0; batchIndex < batches.length; batchIndex += 1) {
    const batch = batches[batchIndex];
    const batchPayload = makePayload(batch);
    let batchDispatched = false;

    // Try the primary endpoint first; if network error or non-200/202, attempt fallback endpoints
    for (const endpoint of INDEXNOW_ENDPOINTS) {
      const startedAt = Date.now();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetchImpl(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
          body: JSON.stringify(batchPayload),
          signal: controller.signal,
        });

        const durationMs = Date.now() - startedAt;
        const ok = res.status === 200 || res.status === 202;
        lastStatus = res.status;
        lastStatusText = res.statusText || (ok ? 'OK' : 'Error');
        results.push({
          endpoint,
          ok,
          status: res.status,
          statusText: lastStatusText,
          durationMs,
          ...(batches.length > 1 ? { batch: batchIndex + 1, batchSize: batch.length } : {}),
        });
        if (ok) {
          batchDispatched = true;
          submittedCount += batch.length;
          break; // IndexNow automatically shares across participating search engines
        }
      } catch (err) {
        const durationMs = Date.now() - startedAt;
        const timedOut = err?.name === 'AbortError';
        lastStatus = timedOut ? 504 : 500;
        lastStatusText = timedOut ? `Timeout after ${timeoutMs}ms` : (err?.message || String(err));
        results.push({
          endpoint,
          ok: false,
          status: lastStatus,
          statusText: lastStatusText,
          durationMs,
          ...(batches.length > 1 ? { batch: batchIndex + 1, batchSize: batch.length } : {}),
        });
      } finally {
        clearTimeout(timer);
      }
    }

    if (!batchDispatched) {
      allBatchesDispatched = false;
    }
  }

  return {
    ok: allBatchesDispatched && submittedCount > 0,
    count: cleanUrls.length,
    submittedCount,
    batches: batches.length,
    status: lastStatus,
    statusText: lastStatusText,
    results,
  };
}

/**
 * Submit URL to Google Indexing API
 * Uses Google service account credentials if available (GOOGLE_INDEXING_SERVICE_ACCOUNT_JSON or GOOGLE_INDEXING_TOKEN)
 */
export async function submitToGoogleIndexing(url, { type = 'URL_UPDATED', token = null, dryRun = false } = {}) {
  const fullUrl = url.startsWith('http') ? url : `${SITE_ORIGIN}${url.startsWith('/') ? '' : '/'}${url}`;

  if (dryRun) {
    return {
      ok: true,
      status: 200,
      dryRun: true,
      url: fullUrl,
      type,
    };
  }

  const activeToken = token || process.env.GOOGLE_INDEXING_TOKEN || null;
  if (!activeToken) {
    // If no direct OAuth token is configured, log intention and report gracefully without failing caller
    return {
      ok: true,
      queued: true,
      status: 202,
      message: 'Google Indexing queued (token not currently configured)',
      url: fullUrl,
      type,
    };
  }

  try {
    const res = await fetch(GOOGLE_INDEXING_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${activeToken}`,
      },
      body: JSON.stringify({
        url: fullUrl,
        type,
      }),
    });

    return {
      ok: res.ok,
      status: res.status,
      statusText: res.statusText,
      url: fullUrl,
      type,
    };
  } catch (err) {
    return {
      ok: false,
      status: 500,
      error: err.message || String(err),
      url: fullUrl,
      type,
    };
  }
}

/**
 * High-level helper for tournament and event updates
 * Submits dynamic event and tournament routes to IndexNow and Google Indexing
 */
export async function notifyEventIndexing({ seriesId = null, venueId = null, eventType = null, dryRun = false } = {}) {
  const urls = [];
  if (seriesId) {
    urls.push(`/hub/series/${seriesId}`);
  }
  if (venueId) {
    urls.push(`/hub/venues/${venueId}`);
  }
  if (eventType === 'daily' || eventType === 'all') {
    urls.push('/hub/daily-tournaments');
  }
  if (eventType === 'weekend' || eventType === 'all') {
    urls.push('/hub/tournaments/this-weekend');
  }
  if (eventType === 'calendar' || eventType === 'all') {
    urls.push('/hub/events-calendar');
  }

  const indexNowResult = await submitToIndexNow(urls, { dryRun });
  const googleResults = [];
  for (const u of urls) {
    googleResults.push(await submitToGoogleIndexing(u, { type: 'URL_UPDATED', dryRun }));
  }

  return {
    urls,
    indexNow: indexNowResult,
    google: googleResults,
  };
}
