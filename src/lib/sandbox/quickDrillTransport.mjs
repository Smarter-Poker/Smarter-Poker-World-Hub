// Browser-side sending of Quick Spot Drill answers, paced to the caps in
// quickDrillBudget.mjs. See that file for the root cause this fixes
// (QUICK-DRILL-REQUEST-BUDGET-1, 2026-12-21).

import { createThrottleGate, retryAfterMs } from '../retryAfter.mjs';
import {
    QUICK_DRILL_MAX_WAITS_PER_ANSWER,
    QUICK_DRILL_MIN_SEND_GAP_MS,
    QUICK_DRILL_WINDOW_MS,
} from './quickDrillBudget.mjs';

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Hands out send times at least `minGapMs` apart. A caller that arrives early
 * is held for the remainder; nothing is dropped and the order is kept.
 */
export function createDrillSendPacer({
    minGapMs = QUICK_DRILL_MIN_SEND_GAP_MS,
    now = () => Date.now(),
    sleep = defaultSleep,
} = {}) {
    let nextAt = 0;
    return {
        async turn() {
            const at = Math.max(now(), nextAt);
            nextAt = at + minGapMs;
            const wait = at - now();
            if (wait > 0) await sleep(wait);
        },
    };
}

/** One route's sending state: its pace and the wait the server last ordered. */
export function createDrillLane(options = {}) {
    return {
        pacer: createDrillSendPacer(options),
        gate: createThrottleGate({ ...(options.now ? { now: options.now } : {}), ...(options.sleep ? { sleep: options.sleep } : {}) }),
    };
}

// Each route has its own server counter, so each has its own lane.
export const quickDrillResultLane = createDrillLane();
export const quickDrillAnswerLane = createDrillLane();

async function refusalWaitMs(response) {
    let payload = null;
    try { payload = await response.clone().json(); } catch (_) { payload = null; }
    return retryAfterMs(response, payload, { maxMs: QUICK_DRILL_WINDOW_MS + 1_000 });
}

/**
 * Send one drill answer and return the server's final response.
 *
 * - Never starts closer than the lane's gap to the send before it.
 * - Refused (429): the limiter refused before the route ran, so nothing was
 *   stored. Close the lane for the server's Retry-After, tell the page
 *   (`onWait(ms)`, also called when an answer joins a wait in progress), wait it out, then send the same request once more. Never
 *   sends inside the refused window. A second refusal is returned to the page.
 * - `shouldContinue()` false after a refusal (the drill was restarted) returns
 *   the refusal without waiting.
 *
 * `send` must post the same body every time: both routes deduplicate a repeat
 * (the answer ledger, and the result's session and spot), so a repeat can
 * never be graded or counted twice.
 */
export async function sendDrillWrite(send, { lane, onWait = null, shouldContinue = null } = {}) {
    const notify = (waitMs) => {
        if (typeof onWait === 'function') { try { onWait(waitMs); } catch (_) { /* a notice must never lose the answer */ } }
    };
    let waits = 0;
    for (;;) {
        // An answer given while an earlier refusal is still being waited out
        // joins that wait instead of being sent into the refused window.
        if (!lane.gate.isOpen()) {
            if (waits === 0) notify(lane.gate.waitMs());
            await lane.gate.whenOpen();
        }
        await lane.pacer.turn();
        const response = await send();
        if (response?.status !== 429) return response;
        const waitMs = await refusalWaitMs(response);
        lane.gate.close(waitMs);
        if (waits >= QUICK_DRILL_MAX_WAITS_PER_ANSWER) return response;
        if (typeof shouldContinue === 'function' && !shouldContinue()) return response;
        waits += 1;
        notify(waitMs);
    }
}
