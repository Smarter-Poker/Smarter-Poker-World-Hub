// Browser-side sending of Training answers, paced to the caps in
// answerRecordingBudget.mjs. See that file for the root cause this fixes
// (TRAINING-REQUEST-CAPS-1, 2026-12-20).

import { createThrottleGate, retryAfterMs } from '../retryAfter.mjs';
import {
    ANSWER_WINDOW_MS,
    MAX_THROTTLE_WAITS_PER_ANSWER,
    OUTBOX_MAX_FAILURES_PER_RUN,
    OUTBOX_RETRY_BACKOFF_MS,
    RECORD_OUTBOX_MAX_ENTRIES,
    SERVER_ERROR_RETRY_DELAYS_MS,
} from './answerRecordingBudget.mjs';
import { loadTrainingOutbox, removeOutboxEntry } from './gtoTrainerOutbox.mjs';

export const RECORD_QUESTION_URL = '/api/training/record-question';

// Every trainer on the page and the queued-answer sender share this gate,
// because they all count against the one record-question cap.
export const answerRecordingGate = createThrottleGate();

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function refusalWaitMs(response) {
    let payload = null;
    try { payload = await response.clone().json(); } catch (_) { payload = null; }
    return retryAfterMs(response, payload, { maxMs: ANSWER_WINDOW_MS + 1_000 });
}

/**
 * Send one answer and return the server's final response.
 *
 * - Refused (429): close the shared gate for the server's Retry-After, wait it
 *   out, then send again. Never sends again inside the refused window.
 * - Server error (5xx): try again after 250 ms, then 500 ms (unchanged).
 * - Dropped connection: the same short retries when `retryNetworkErrors` is
 *   set (the Arena does, the batch helper never did), then the error is thrown.
 *
 * `send` must post the same body every time, so a repeat is the same signed,
 * idempotent submission and can never be graded twice.
 */
export async function sendAnswerRecording(send, {
    gate = answerRecordingGate,
    sleep = defaultSleep,
    retryNetworkErrors = false,
} = {}) {
    let errorRetries = 0;
    let throttleWaits = 0;
    for (;;) {
        // An open gate sends in the same tick, exactly as before; only a
        // server-ordered wait is waited for.
        if (!gate.isOpen()) await gate.whenOpen();
        let response;
        try {
            response = await send();
        } catch (networkError) {
            if (!retryNetworkErrors || errorRetries >= SERVER_ERROR_RETRY_DELAYS_MS.length) throw networkError;
            await sleep(SERVER_ERROR_RETRY_DELAYS_MS[errorRetries]);
            errorRetries += 1;
            continue;
        }
        if (response.status === 429) {
            gate.close(await refusalWaitMs(response));
            if (throttleWaits >= MAX_THROTTLE_WAITS_PER_ANSWER) return response;
            throttleWaits += 1;
            continue; // the gate check above waits out the refusal
        }
        if (response.status >= 500 && errorRetries < SERVER_ERROR_RETRY_DELAYS_MS.length) {
            await sleep(SERVER_ERROR_RETRY_DELAYS_MS[errorRetries]);
            errorRetries += 1;
            continue;
        }
        return response;
    }
}

/**
 * Decides when queued answers may be re-sent, so re-sending can never multiply
 * requests past OUTBOX_FLUSH_CEILING:
 *   - one run at a time (a second caller joins the run in progress);
 *   - nothing is sent while the server has ordered a wait;
 *   - after a run that left answers unsent, automatic runs wait
 *     OUTBOX_RETRY_BACKOFF_MS. A run asked for with `force` (coming back
 *     online, the drain before completion) skips that wait, never the
 *     server-ordered one.
 */
export function createOutboxFlushPacer({ gate = answerRecordingGate, now = () => Date.now() } = {}) {
    let running = null;
    let notBefore = 0;
    return {
        gate,
        mayStart({ force = false } = {}) {
            if (!gate.isOpen()) return false;
            return force || now() >= notBefore;
        },
        running() {
            return running;
        },
        track(userId, promise) {
            const entry = { userId: String(userId), promise };
            running = entry;
            const clear = () => { if (running === entry) running = null; };
            promise.then(clear, clear);
            return promise;
        },
        finished({ leftUnsent }) {
            notBefore = leftUnsent ? now() + OUTBOX_RETRY_BACKOFF_MS : 0;
        },
    };
}

export const answerOutboxFlushPacer = createOutboxFlushPacer();

/**
 * Re-send the answers queued on this device for `userId`, oldest first.
 * What is sent and when an answer leaves the queue is unchanged: accepted, or
 * rejected for good by the server (a 4xx other than 401, 408, 429). What
 * changed is how often: see createOutboxFlushPacer, and a run now stops at the
 * first refusal instead of sending the rest of the queue into a closed window.
 */
export async function flushAnswerOutbox(fetchFn, userId, {
    force = false,
    pacer = answerOutboxFlushPacer,
    storage = null,
} = {}) {
    if (!userId) return { flushed: 0, remaining: 0 };
    const readQueue = () => loadTrainingOutbox(userId, null, storage);
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return { flushed: 0, remaining: readQueue().length };
    }
    const inProgress = pacer.running();
    if (inProgress && inProgress.userId === String(userId)) return inProgress.promise;
    const queue = readQueue();
    if (queue.length === 0) return { flushed: 0, remaining: 0 };
    if (inProgress || !pacer.mayStart({ force })) return { flushed: 0, remaining: queue.length };

    const run = (async () => {
        let flushed = 0;
        let failures = 0;
        for (const item of queue.slice(0, RECORD_OUTBOX_MAX_ENTRIES)) {
            if (String(item.userId || '') !== String(userId)) continue;
            if (!pacer.gate.isOpen() || failures >= OUTBOX_MAX_FAILURES_PER_RUN) break;
            try {
                const response = await fetchFn(RECORD_QUESTION_URL, {
                    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(item),
                });
                if (response.status === 429) {
                    pacer.gate.close(await refusalWaitMs(response));
                    break;
                }
                const isTerminalClientReject = response.status >= 400
                    && response.status < 500
                    && response.status !== 401
                    && response.status !== 408;
                if (response.ok || isTerminalClientReject) {
                    flushed += 1;
                    removeOutboxEntry(userId, item.idempotencyKey || item.submissionId, null, storage);
                } else {
                    failures += 1;
                }
            } catch (_) {
                // Keep item queued in outbox until connectivity recovers
                failures += 1;
            }
        }
        const remaining = readQueue().length;
        pacer.finished({ leftUnsent: remaining > 0 });
        return { flushed, remaining };
    })();
    return pacer.track(userId, run);
}
