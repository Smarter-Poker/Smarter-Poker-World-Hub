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
const REPORT_WAIT_MS = 2000;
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

/** Wrap a fetch: the answer is returned unchanged, and a cancelled call is reported first. Never throws of its own. */
export function withCancelledCallAlert(baseFetch, { record = recordInStore, now = Date.now, seen = reported } = {}) {
  const doFetch = baseFetch || ((input, init) => fetch(input, init));
  return async function cancelledCallFetch(input, init) {
    const response = await doFetch(input, init);
    const fn = response.status === 500 ? calledFunction(input) : null;
    if (!fn) return response;
    let key = null;
    let timer;
    try {
      if ((await response.clone().json())?.code !== '57014') return response;
      const event = cancelledCallEvent(fn, now());
      if (seen.has(event.event_key)) return response;
      key = event.event_key;
      seen.add(key);
      // Awaited, because a serverless function is frozen once it has answered; bounded, because a player is waiting.
      await Promise.race([record([event]), new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('alert store did not answer in time')), REPORT_WAIT_MS);
      })]);
    } catch (error) {
      if (key) {
        seen.delete(key); // the next cancelled call tries again
        console.error('[cancelled call] not recorded:', fn, error?.message || error);
      }
    } finally {
      clearTimeout(timer);
    }
    return response;
  };
}
