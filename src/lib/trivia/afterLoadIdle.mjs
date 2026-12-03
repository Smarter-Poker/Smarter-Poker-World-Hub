/**
 * Runs a speculative task (route prefetching, warmups) only after the page has
 * finished loading, then waits `delayMs`, then an idle slot.
 *
 * Why: the Trivia lobby's prefetches used to start their timers at component
 * mount. On a cold phone load the page's `load` event arrives several seconds
 * after mount, so "3.5 seconds later" still landed inside the load and the
 * Phase 11 cold mobile budget counted every prefetched page and its
 * stylesheets as queries (18 against a budget of 16). Anchoring the delay to
 * `load` keeps speculative work out of the first view on every connection.
 *
 * Returns a cancel function. Safe to call during server rendering (no-op).
 */
export function runAfterLoadIdle(task, { delayMs = 0, idleTimeoutMs = 2000, win } = {}) {
    const w = win || (typeof window === 'undefined' ? null : window);
    if (!w || typeof task !== 'function') return () => {};
    let cancelled = false;
    let timer = null;
    let idleId = null;

    const fire = () => {
        if (!cancelled) task();
    };
    const afterDelay = () => {
        if (cancelled) return;
        if (typeof w.requestIdleCallback === 'function') {
            idleId = w.requestIdleCallback(fire, { timeout: idleTimeoutMs });
        } else {
            fire();
        }
    };
    const start = () => {
        if (cancelled) return;
        timer = w.setTimeout(afterDelay, Math.max(0, delayMs));
    };

    if (w.document?.readyState === 'complete') start();
    else w.addEventListener('load', start, { once: true });

    return () => {
        cancelled = true;
        w.removeEventListener?.('load', start);
        if (timer !== null) w.clearTimeout(timer);
        if (idleId !== null && typeof w.cancelIdleCallback === 'function') w.cancelIdleCallback(idleId);
    };
}

/** Delay after `load` before the lobby warms the free one-tap mode routes. */
export const LOBBY_MODE_PREFETCH_DELAY_MS = 2500;
/** Delay after `load` before the lobby warms its five secondary subpages. */
export const LOBBY_SUBPAGE_PREFETCH_DELAY_MS = 4000;
