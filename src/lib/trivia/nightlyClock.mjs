/**
 * Server-anchored clock for the Nightly Trivia Tournament page.
 *
 * The server owns every deadline. The page only needs to know "what time does
 * the server think it is right now", and it must get that right on a slow
 * phone connection and on a device whose wall clock is wrong or jumps.
 *
 *  - Elapsed time is measured on the monotonic clock (performance.now), never
 *    on Date.now(), so a wrong, skewed or adjusted device clock cannot move a
 *    deadline.
 *  - A response stamped `serverTime` took time to arrive. The display clock adds
 *    half the measured round trip (capped) so the countdown a player sees does
 *    not run behind the server on a slow connection and invite an answer the
 *    server will call late.
 *  - The conservative clock adds nothing. It can only run behind the server,
 *    never ahead, so anything destructive the page does on its own (sending
 *    the automatic time-out skip) can never fire before the server deadline
 *    and cost the player a question the server would still have accepted.
 */

/** Largest one-way latency the display clock will compensate for. */
export const MAX_LATENCY_COMPENSATION_MS = 750;

export function monotonicNow() {
    if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
        return performance.now();
    }
    return Date.now();
}

function parseServerTime(value) {
    const parsed = Date.parse(value || '');
    return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Builds an anchor from one server response.
 * `startedAt` and `receivedAt` are monotonicNow() readings taken just before
 * the request was sent and just after its body was read.
 */
export function buildClockAnchor({ serverTime, startedAt, receivedAt } = {}) {
    const serverMs = parseServerTime(serverTime);
    if (serverMs === null || !Number.isFinite(receivedAt)) return null;
    const roundTrip = Number.isFinite(startedAt) ? Math.max(0, receivedAt - startedAt) : 0;
    return {
        serverMs,
        receivedAt,
        roundTripMs: roundTrip,
        latencyMs: Math.min(MAX_LATENCY_COMPENSATION_MS, Math.round(roundTrip / 2)),
    };
}

/**
 * Keeps the better of two anchors. A fresh anchor always wins once the old one
 * is stale; within a short window the one measured over the faster round trip
 * is the more accurate reading of the server clock.
 */
export function chooseClockAnchor(current, next, { freshMs = 20_000 } = {}) {
    if (!next) return current || null;
    if (!current) return next;
    if (next.receivedAt - current.receivedAt >= freshMs) return next;
    return next.roundTripMs <= current.roundTripMs ? next : current;
}

/** Best estimate of the server clock, for countdowns the player reads. */
export function displayNowMs(anchor, now = monotonicNow(), fallback = Date.now()) {
    if (!anchor) return fallback;
    return anchor.serverMs + anchor.latencyMs + Math.max(0, now - anchor.receivedAt);
}

/** Never ahead of the server. Use for anything the page does by itself at a deadline. */
export function conservativeNowMs(anchor, now = monotonicNow(), fallback = Date.now()) {
    if (!anchor) return fallback;
    return anchor.serverMs + Math.max(0, now - anchor.receivedAt);
}
