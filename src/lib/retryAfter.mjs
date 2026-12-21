// How long a refused ("429 Too many requests") caller must wait, and one small
// gate that makes every sender on a page wait together.
//
// TRAINING-REQUEST-CAPS-1 (2026-12-20). Root cause this file exists for: three
// Training / Personal Assistant senders answered a 429 by trying again 250 ms
// and 500 ms later. The limiter counts refused requests too and its window is
// 60 seconds, so both retries were certain to be refused as well and each one
// used up more of the allowance. A refused sender now waits exactly as long as
// the server says (src/lib/apiRateLimit.js sends Retry-After seconds and the
// same number as `retryAfter` in the body) and only then sends again.

/**
 * Milliseconds to wait before sending again.
 * Reads the Retry-After header first, then the JSON body's `retryAfter`
 * (both are whole seconds). Never returns less than 1 second for a refusal
 * and never more than `maxMs`.
 */
export function retryAfterMs(response, payload = null, { fallbackMs = 5_000, maxMs = 61_000 } = {}) {
    let seconds = NaN;
    try {
        const header = response?.headers?.get?.('Retry-After') ?? response?.headers?.get?.('retry-after');
        if (header !== null && header !== undefined && header !== '') seconds = Number(header);
    } catch (_) {
        seconds = NaN;
    }
    if (!Number.isFinite(seconds) || seconds < 0) seconds = Number(payload?.retryAfter);
    const wanted = Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : fallbackMs;
    return Math.min(maxMs, Math.max(1_000, Math.ceil(wanted)));
}

/**
 * One closed-until time shared by every sender that hits the same server
 * counter (four multi-table trainers and the queued-answer sender all count
 * against one cap). `close(ms)` is called when the server refuses; `waitMs()`
 * says how long is left; `whenOpen()` resolves once sending is allowed again.
 */
export function createThrottleGate({ now = () => Date.now(), sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) } = {}) {
    let closedUntil = 0;
    return {
        close(ms) {
            const until = now() + Math.max(0, Number(ms) || 0);
            if (until > closedUntil) closedUntil = until;
            return closedUntil;
        },
        waitMs() {
            return Math.max(0, closedUntil - now());
        },
        isOpen() {
            return closedUntil <= now();
        },
        async whenOpen() {
            // Loop: another sender may close the gate again while this one sleeps.
            for (let wait = Math.max(0, closedUntil - now()); wait > 0; wait = Math.max(0, closedUntil - now())) {
                await sleep(wait);
            }
        },
        reset() {
            closedUntil = 0;
        },
    };
}
