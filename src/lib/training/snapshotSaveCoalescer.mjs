// Saving a "whole current state" record (last write wins) without one request
// per change. Used by the Flashcards review deck.
//
// TRAINING-REQUEST-CAPS-1 (2026-12-20) root cause (flashcard progress missing
// on another device):
//   The Flashcards page sent the complete review state to
//   /api/training/tool-records every time a card was graded. That route
//   accepts 30 saves a minute and a quick reviewer grades 30 to 60 cards a
//   minute, so saves were refused. The page ignored the refusal, so the copy
//   on the server silently fell behind the copy on the device.
//
// Each save replaces the one before it, so only the newest matters. This
// keeps the newest state, sends it after a short pause in grading (and at
// least every FLASHCARD_SAVE_MAX_WAIT_MS while grading continues), never more
// often than FLASHCARD_SAVE_MIN_INTERVAL_MS, and sends it at once when the
// person leaves the page. A refused or failed save is kept and sent again
// later, so the final state is not lost.

import { retryAfterMs } from '../retryAfter.mjs';
import { mostCallsInWindow } from '../requestPace/windowCeiling.mjs';

export const FLASHCARD_SAVE_WINDOW_MS = 60_000;
// Send this long after the last graded card ...
export const FLASHCARD_SAVE_PAUSE_MS = 1_500;
// ... but never leave a graded card unsent for longer than this ...
export const FLASHCARD_SAVE_MAX_WAIT_MS = 4_000;
// ... and never start two timed saves closer together than this.
export const FLASHCARD_SAVE_MIN_INTERVAL_MS = 4_000;

// The most timed saves one open Flashcards page can send in a window. A limiter
// window is closed at both ends, so saves exactly MIN_INTERVAL apart fit
// window / interval + 1 times (16, not 15): windowCeiling.mjs.
export const FLASHCARD_TIMED_SAVE_CEILING = mostCallsInWindow(FLASHCARD_SAVE_MIN_INTERVAL_MS, FLASHCARD_SAVE_WINDOW_MS);
// Saves sent at once because the person left the page or hid the tab. Each
// needs a newly graded card first, so a handful a minute is generous.
export const FLASHCARD_LEAVE_SAVE_ALLOWANCE = 5;
// The law test holds this at or under the tool-records save cap.
export const FLASHCARD_SAVE_CEILING = FLASHCARD_TIMED_SAVE_CEILING + FLASHCARD_LEAVE_SAVE_ALLOWANCE;

// fetch({ keepalive: true }) is limited to 64 KiB of body by browsers.
export const KEEPALIVE_BODY_LIMIT_BYTES = 60_000;

/**
 * Turn a save response into what the coalescer needs to know.
 *   ok       - saved
 *   refused  - 429: wait `retryAfterMs`, then send the newest state
 *   terminal - the server will never take this body (4xx): do not resend it
 *   otherwise a server error: keep it and try again later
 */
export async function classifySnapshotSaveResponse(response) {
    if (response?.ok) return { ok: true };
    const status = Number(response?.status) || 0;
    if (status === 429) {
        let payload = null;
        try { payload = await response.clone().json(); } catch (_) { payload = null; }
        return { ok: false, refused: true, retryAfterMs: retryAfterMs(response, payload, { maxMs: FLASHCARD_SAVE_WINDOW_MS + 1_000 }) };
    }
    return { ok: false, terminal: status >= 400 && status < 500 && status !== 408 };
}

/**
 * @param {object} options
 * @param {(snapshot: any, how: { keepalive: boolean }) => Promise<{ ok: boolean, refused?: boolean, retryAfterMs?: number, terminal?: boolean }>} options.send
 */
export function createSnapshotSaveCoalescer({
    send,
    pauseMs = FLASHCARD_SAVE_PAUSE_MS,
    maxWaitMs = FLASHCARD_SAVE_MAX_WAIT_MS,
    minIntervalMs = FLASHCARD_SAVE_MIN_INTERVAL_MS,
    windowMs = FLASHCARD_SAVE_WINDOW_MS,
    now = () => Date.now(),
    setTimer = (fn, ms) => setTimeout(fn, ms),
    clearTimer = (id) => clearTimeout(id),
} = {}) {
    let pending = null;
    let hasPending = false;
    let firstUnsentAt = 0;
    let lastTimedSendAt = Number.NEGATIVE_INFINITY;
    let refusedUntil = 0;   // the server ordered a wait (429)
    let retryNotBefore = 0; // our own back-off after a server error
    let failures = 0;
    let timer = null;
    let inFlight = 0;
    let disposed = false;

    function cancelTimer() {
        if (timer !== null) clearTimer(timer);
        timer = null;
    }

    function schedule() {
        cancelTimer();
        if (!hasPending || disposed || inFlight > 0) return;
        const at = Math.max(
            Math.min(now() + pauseMs, firstUnsentAt + maxWaitMs),
            lastTimedSendAt + minIntervalMs,
            refusedUntil,
            retryNotBefore,
        );
        timer = setTimer(() => { timer = null; void transmit({ keepalive: false, timed: true }); }, Math.max(0, at - now()));
    }

    async function transmit({ keepalive, timed }) {
        if (!hasPending) return { ok: true, sent: false };
        const snapshot = pending;
        pending = null;
        hasPending = false;
        if (timed) lastTimedSendAt = now();
        inFlight += 1;
        let result;
        try {
            result = await send(snapshot, { keepalive });
        } catch (_) {
            result = { ok: false };
        }
        inFlight -= 1;
        if (result?.ok) {
            failures = 0;
        } else if (!result?.terminal) {
            // Keep it unless a newer state arrived while this one was on the wire.
            if (!hasPending) {
                pending = snapshot;
                hasPending = true;
                firstUnsentAt = now();
            }
            if (result?.refused) {
                refusedUntil = now() + Math.max(1_000, Number(result.retryAfterMs) || minIntervalMs);
            } else {
                failures += 1;
                retryNotBefore = now() + Math.min(windowMs, minIntervalMs * (2 ** failures));
            }
        }
        schedule();
        return { ok: Boolean(result?.ok), sent: true };
    }

    return {
        /** Remember the newest state; it replaces any state not yet sent. */
        update(snapshot) {
            if (disposed) return;
            if (!hasPending) firstUnsentAt = now();
            pending = snapshot;
            hasPending = true;
            schedule();
        },
        /**
         * Send the newest unsent state now (leaving the page, hiding the tab).
         * Skipped only while the server has ordered a wait: sending then would
         * be refused, and the state stays queued for the timed save.
         */
        flush({ keepalive = false } = {}) {
            if (!hasPending) return Promise.resolve({ ok: true, sent: false });
            if (now() < refusedUntil) return Promise.resolve({ ok: false, sent: false });
            cancelTimer();
            return transmit({ keepalive, timed: false });
        },
        hasUnsent() {
            return hasPending;
        },
        /** Stop timers. Call flush() first if the state must still be sent. */
        dispose() {
            disposed = true;
            cancelTimer();
        },
    };
}
