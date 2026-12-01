/**
 * Report a Poker Near Me search that found nothing (discovery item 3).
 *
 * Fire and forget: a failed report never changes what the player sees. The
 * record is reduced to normalizeSearchGap's shape here (and again by the API
 * and the database), so a coordinate, user id or stray field can never leave
 * the browser. The same search is reported once per page session.
 */
import { normalizeSearchGap } from '../lib/poker-near-me/discoverySearch.mjs';

const reported = new Set();

export function recordSearchGap(input) {
  const record = normalizeSearchGap(input);
  if (!record || typeof fetch !== 'function') return false;
  const key = JSON.stringify(record);
  if (reported.has(key)) return false;
  reported.add(key);
  try {
    fetch('/api/poker/search-gaps', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: key,
      keepalive: true,
      credentials: 'omit',
    }).catch(() => {});
  } catch {
    return false;
  }
  return true;
}
