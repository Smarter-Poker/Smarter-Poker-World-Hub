/**
 * Which crash reports belong in production's client_crash_log.
 *
 * The daily digest counts every row as a player's crash. On 2026-12-06 it
 * reported 45; 42 were one agent's local build at http://127.0.0.1:3569, whose
 * server held production's service key and so wrote its own crashes to
 * production. A crash counts only when a deployed production server received it
 * for a page that was not served from a developer's machine.
 *
 * Fails open on an unknown page address: a real crash is never dropped because
 * its URL was missing or unreadable.
 */

import { isProductionRuntime } from './isProductionRuntime.mjs';

const LOCAL_HOST_RE = /^(localhost|.+\.localhost|.+\.local|.+\.test|0\.0\.0\.0|127(\.\d{1,3}){3}|10(\.\d{1,3}){3}|192\.168(\.\d{1,3}){2}|172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2}|\[::1\])$/i;

export function isLocalPageUrl(url) {
  try {
    return LOCAL_HOST_RE.test(new URL(String(url || '')).hostname);
  } catch {
    return false;
  }
}

/** Null when the report is production's; otherwise the reason it is not stored. */
export function nonProductionCrashReason({ url, env = process.env } = {}) {
  if (!isProductionRuntime(env)) return 'non-production-server';
  if (isLocalPageUrl(url)) return 'local-page';
  return null;
}
