// What a Home Games screen does when a background refresh fails (2026-12-22).
//
// WHY. Loaders treated every failure alike: they replaced what was on the
// screen with an error, which unmounted the lineup, the draft or the form
// inside it, although nothing had been refused. My Poker Nights lost a seated
// player's lineup that way, and the planner threw away half-written messages.
//
// THE RULE, for every loader in __tests__/home-game-loaders-keep-verified-data.law.test.mjs:
//   - no answer (offline, dropped request, timeout, throttled, 5xx): keep what
//     was last verified for the SAME account and the SAME room, and say that it
//     may have changed. The next good read replaces it.
//   - a decision (401, 403, 404 or a raised refusal), or another account or
//     room: clear it.
import { isRefusal } from './offlineQueue.mjs';

export const MAY_HAVE_CHANGED = 'Connection Trouble. Showing What Was Last Verified, It May Have Changed.';

/** True when the server gave no decision, so what was last verified may stay. */
export function isNoAnswer(error) {
  const status = Number(error?.status);
  if (status > 0) return status === 408 || status === 429 || status >= 500;
  return !isRefusal(error); // No HTTP status: each browser words a dead request differently.
}

/** A Supabase reply's failure as one error that keeps its HTTP status. */
export function readFailure({ error, status } = {}, words = 'Unreadable Answer') {
  return Object.assign(new Error(error?.message || words), { code: error?.code, status: error ? status : undefined });
}
