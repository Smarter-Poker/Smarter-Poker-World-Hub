// Leak Finder audit progress: how often the page asks, and how many asks and
// starts the server must therefore accept. One source for both sides.
//
// TRAINING-REQUEST-CAPS-1 (2026-12-20) root cause ("Too many requests", then
// audit progress freezes):
//   1. The page asks for progress every 2 seconds while an audit runs, which
//      is 30 asks a minute. /api/assistant/leaks/audit-jobs accepted 30
//      requests a minute IN TOTAL: progress asks, the page-open restore and
//      the Start Audit press all spent the same allowance. The page was built
//      to use 100% of the cap before a person pressed anything.
//   2. A refused ask was counted as a failure. Three in a row stopped the
//      progress watcher and showed the refusal as an audit error, while the
//      audit itself was still running on the server.
//
// The caps below are computed from the poll interval. Change the interval and
// the cap follows; __tests__/training-assistant-request-caps.law.test.mjs
// fails if the hook's timer stops using this constant.

import { createThrottleGate } from '../retryAfter.mjs';
import { mostCallsInWindow } from '../requestPace/windowCeiling.mjs';

export const LEAK_AUDIT_POLL_INTERVAL_MS = 2_000;
export const LEAK_AUDIT_WINDOW_MS = 60_000;

// The same sign-in can have the Leak Finder visible in two windows at once
// (a hidden tab does not ask). Both share one counter.
export const LEAK_AUDIT_OPEN_VIEWS = 2;

// Asks a person causes directly: opening the page (restore) and coming back
// to the tab (one immediate ask each time).
export const LEAK_AUDIT_DIRECT_READ_ALLOWANCE = 20;

// Start Audit / Full Re-Audit presses. Unchanged: this is what the route
// allowed before, it just no longer shares a counter with progress asks.
export const LEAK_AUDIT_START_ALLOWANCE = 30;

export const LEAK_AUDIT_POLL_CEILING = mostCallsInWindow(LEAK_AUDIT_POLL_INTERVAL_MS, LEAK_AUDIT_WINDOW_MS) * LEAK_AUDIT_OPEN_VIEWS;

export const LEAK_AUDIT_LIMITS = Object.freeze({
    read: Object.freeze({ max: LEAK_AUDIT_POLL_CEILING + LEAK_AUDIT_DIRECT_READ_ALLOWANCE, windowMs: LEAK_AUDIT_WINDOW_MS }),
    write: Object.freeze({ max: LEAK_AUDIT_START_ALLOWANCE, windowMs: LEAK_AUDIT_WINDOW_MS }),
});

// A real failure (not a refusal) this many times in a row stops the watcher.
export const LEAK_AUDIT_MAX_CONSECUTIVE_FAILURES = 3;

/**
 * The decisions the progress watcher makes, kept out of React so they can be
 * tested. A refusal (429) pauses asking until the server's Retry-After has
 * passed and is never counted as a failure; only real failures can stop it.
 */
export function createLeakAuditPollState({ now = () => Date.now() } = {}) {
    const gate = createThrottleGate({ now });
    let consecutiveFailures = 0;
    return {
        /** False while the server has asked this page to wait. */
        maySend() {
            return gate.isOpen();
        },
        pausedForMs() {
            return gate.waitMs();
        },
        onSuccess() {
            consecutiveFailures = 0;
        },
        /** @returns {{ stop: boolean, throttled: boolean }} */
        onError(error) {
            if (error?.status === 429) {
                gate.close(Number(error.retryAfterMs) > 0 ? Number(error.retryAfterMs) : LEAK_AUDIT_POLL_INTERVAL_MS);
                return { stop: false, throttled: true };
            }
            consecutiveFailures += 1;
            const stop = error?.status === 401
                || error?.status === 403
                || consecutiveFailures >= LEAK_AUDIT_MAX_CONSECUTIVE_FAILURES;
            return { stop, throttled: false };
        },
        /** A new watch starts with a clean failure count; a server-ordered wait still stands. */
        resetFailures() {
            consecutiveFailures = 0;
        },
    };
}
