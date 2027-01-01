/**
 * A database call cancelled at its time limit reaches the alert store.
 *
 * From 2026-12-30 19:32Z both reads behind Trivia's monthly championship were
 * cancelled at the 8 second limit on every request for eleven hours. Nobody was
 * told: the route logs to the console, and DatabaseCallNearItsTimeLimit reads
 * pg_stat_statements, which leaves out a statement that never finished. So the
 * server client reports it here, once a day for each function.
 */
export const CANCELLED = 'DatabaseCallCancelled';
const reported = new Set();

async function recordInStore(events) {
  // A static page imports the server client, so this file is compiled for the
  // browser too. This branch is dropped there; without it node:crypto fails the build.
  if (typeof window === 'undefined') {
    const { recordOperationalAlerts } = await import('../operationalAlerts.mjs');
    return recordOperationalAlerts(events, { retryDelaysMs: [] });
  }
  return [];
}

/** The database function a PostgREST request names, or null. */
export function calledFunction(input) {
  const url = typeof input === 'string' ? input : input?.url || String(input ?? '');
  return /\/rest\/v1\/rpc\/([a-z0-9_]+)(?:[?#]|$)/i.exec(url)?.[1] || null;
}

/** One event for one function on one Chicago day; a repeat only raises its delivery count. */
export function cancelledCallEvent(fn, nowMs) {
  const day = new Date(nowMs).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
  return {
    // The scheduled job watch's source: its Database% alerts already have a class.
    source: 'worldhub.scheduled-job-watch', event_key: `${CANCELLED}:${fn}:${day}`, alertname: CANCELLED,
    status: 'firing', severity: 'warning',
    payload: { problem_key: `${CANCELLED}:${fn}`, subject: fn,
      summary: `${fn} was cancelled at its time limit, so the page or job that asked got an error. Make it cheaper` },
  };
}

/** Vercel's own "finish this after the response". Absent elsewhere, where the process is not frozen. */
function afterTheAnswer(work) {
  try { globalThis[Symbol.for('@vercel/request-context')]?.get?.()?.waitUntil?.(work); } catch { /* the work is already running */ }
}

/** Wrap a fetch: the answer is returned unchanged and at once; a cancelled call is reported after it. Never throws of its own. */
export function withCancelledCallAlert(baseFetch, { record = recordInStore, now = Date.now, seen = reported, defer = afterTheAnswer } = {}) {
  const doFetch = baseFetch || ((input, init) => fetch(input, init));
  return async function cancelledCallFetch(input, init) {
    const response = await doFetch(input, init);
    const fn = response.status === 500 ? calledFunction(input) : null;
    if (!fn) return response;
    try {
      if ((await response.clone().json())?.code !== '57014') return response;
      const event = cancelledCallEvent(fn, now());
      const key = event.event_key;
      if (seen.has(key)) return response;
      seen.add(key);
      // A player is waiting for this failure, so nobody waits for the report.
      defer(Promise.resolve().then(() => record([event])).catch((error) => {
        seen.delete(key); // the next cancelled call tries again
        console.error('[cancelled call] not recorded:', fn, error?.message || error);
      }));
    } catch { /* not a database answer we can read */ }
    return response;
  };
}
