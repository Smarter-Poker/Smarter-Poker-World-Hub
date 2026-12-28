// Unified paced client for /api/training/tool-records.
// Every training tool that saves a last-write-wins snapshot or flushes a queue
// to /api/training/tool-records uses this module so all writes share the
// cross-tab TOOL_RECORDS_SAVE pace (2500 ms -> 3000 ms) and obey 429 Retry-After.

import { TOOL_RECORDS_SAVE, notePacedSend, paceDelay } from '../requestPace/pacedRouteBudget.mjs';
import {
  KEEPALIVE_BODY_LIMIT_BYTES,
  classifySnapshotSaveResponse,
  createSnapshotSaveCoalescer,
} from './snapshotSaveCoalescer.mjs';
import { retryAfterMs } from '../retryAfter.mjs';

async function resolveDefaultAuth(fetchFn, getTokenFn) {
  if (typeof fetchFn === 'function' && typeof getTokenFn === 'function') {
    return { fetchFn, getTokenFn };
  }
  const authMod = await import('../authUtils.js');
  return {
    fetchFn: typeof fetchFn === 'function' ? fetchFn : authMod.authedFetch,
    getTokenFn: typeof getTokenFn === 'function' ? getTokenFn : authMod.getAccessToken,
  };
}

export const TOOL_RECORD_SNAPSHOT_PAUSE_MS = 1_200;
export const TOOL_RECORD_SNAPSHOT_MAX_WAIT_MS = 3_000;
export const TOOL_RECORD_SNAPSHOT_MIN_INTERVAL_MS = 3_000;

/**
 * Creates a last-write-wins snapshot saver for a /api/training/tool-records key.
 * Coalesces rapid edits, shares TOOL_RECORDS_SAVE pacing across tabs, honors
 * 429 Retry-After, and supports keepalive flush on pagehide/visibilitychange.
 */
export function createToolRecordSnapshotSaver({
  pauseMs = TOOL_RECORD_SNAPSHOT_PAUSE_MS,
  maxWaitMs = TOOL_RECORD_SNAPSHOT_MAX_WAIT_MS,
  minIntervalMs = TOOL_RECORD_SNAPSHOT_MIN_INTERVAL_MS,
  fetchFn,
  getTokenFn,
} = {}) {
  return createSnapshotSaveCoalescer({
    pauseMs,
    maxWaitMs,
    minIntervalMs,
    send: async (record, { keepalive }) => {
      const auth = await resolveDefaultAuth(fetchFn, getTokenFn);
      if (!auth.getTokenFn()) return { ok: false, terminal: true };
      notePacedSend(TOOL_RECORDS_SAVE);
      const body = JSON.stringify(record);
      const response = await auth.fetchFn('/api/training/tool-records', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        ...(keepalive && body.length <= KEEPALIVE_BODY_LIMIT_BYTES ? { keepalive: true } : {}),
      });
      return classifySnapshotSaveResponse(response);
    },
  });
}

/**
 * Paced single-record writer for sequential queues (e.g. offline study sync).
 * Waits for TOOL_RECORDS_SAVE cross-tab spacing before sending, and on 429
 * honors Retry-After once before returning the outcome so bulk flushes never
 * hammer /api/training/tool-records.
 */
export async function saveToolRecordPaced(
  record,
  {
    fetchFn,
    getTokenFn,
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    maxAttempts = 2,
  } = {}
) {
  const auth = await resolveDefaultAuth(fetchFn, getTokenFn);
  if (!auth.getTokenFn()) return { ok: true, skipped: true };
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const waitMs = paceDelay(TOOL_RECORDS_SAVE, 0);
    if (waitMs > 0) await sleep(waitMs);
    notePacedSend(TOOL_RECORDS_SAVE);
    const response = await auth.fetchFn('/api/training/tool-records', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(record),
    });
    if (response.ok) return { ok: true, status: response.status };
    if (response.status === 429 && attempt + 1 < maxAttempts) {
      let payload = null;
      try { payload = await response.clone().json(); } catch { payload = null; }
      const retryMs = retryAfterMs(response, payload, { maxMs: 61_000 });
      await sleep(Math.max(TOOL_RECORDS_SAVE.minGapMs, retryMs));
      continue;
    }
    return { ok: false, status: response.status, error: `HTTP ${response.status}` };
  }
  return { ok: false, error: 'HTTP 429' };
}
