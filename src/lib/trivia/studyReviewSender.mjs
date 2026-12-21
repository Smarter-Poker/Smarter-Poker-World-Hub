// Sends the Study page's graded cards to /api/trivia/study-srs at the pace
// the route's cap is computed from (requestBudget.mjs, section 1b).
//
// TRIVIA-REQUEST-BUDGET-2 (2026-12-21) root cause: the Study page sent one
// `review` call the moment a card was graded and ignored the answer, against
// a cap that was never compared with how fast a drill can be answered. A
// refused review was lost: the account's review list (due counts on other
// devices and in the lobby) fell behind the device's with no message.
//
// - One call at a time, starts at least STUDY_REVIEW_MIN_INTERVAL_MS apart.
//   The first card after a pause still leaves at once.
// - Refused (429): nothing ran on the server, so the same review waits for
//   the time the server names and is sent again, STUDY_REVIEW_MAX_SENDS at
//   most.
// - Server error or dropped connection: the review may have run, so it is
//   never replayed. The card's finished state goes up in the next
//   `merge_local` call instead, which is safe to repeat.
// - Hidden or closed page: everything still waiting leaves in one
//   `merge_local` call (keepalive).

import { retryAfterMs } from '../retryAfter.mjs';
import {
    STUDY_REVIEW_MAX_SENDS,
    STUDY_REVIEW_MIN_INTERVAL_MS,
    STUDY_REVIEW_QUEUE_MAX,
    TRIVIA_BUDGET_WINDOW_MS,
} from './requestBudget.mjs';

/** The `merge_local` entry for one card as the device holds it. */
export function studyMergeEntry(questionId, record) {
    if (!questionId || !record || typeof record !== 'object') return null;
    return {
        questionId,
        box: record.box,
        nextDueAt: record.nextDueAt,
        lastReviewedAt: record.lastReviewedAt,
        streak: record.streak,
        reviews: record.reviews,
        misses: record.misses || 0,
        bookmarked: record.bookmarked === true,
        updatedAt: record.updatedAt || record.lastReviewedAt || 0,
    };
}

/**
 * @param {object} options
 * @param {(body: object, how: { keepalive: boolean }) => Promise<Response>} options.send
 *   POSTs one body to /api/trivia/study-srs.
 * @param {(questionId: string) => object|null} options.readRecord
 *   The device's current record for a card (for the merge call).
 */
export function createStudyReviewSender({
    send,
    readRecord,
    now = () => Date.now(),
    setTimer = (fn, ms) => setTimeout(fn, ms),
    clearTimer = (id) => clearTimeout(id),
} = {}) {
    if (typeof send !== 'function' || typeof readRecord !== 'function') throw new Error('send and readRecord are required');
    const queue = [];             // reviews not yet sent: { body, sends }
    const mergeIds = new Set();   // cards whose state goes up in the next merge call
    let inFlight = null;
    let nextStartAt = 0;
    let timer = null;

    const arm = (delayMs) => {
        if (timer !== null) return;
        timer = setTimer(() => { timer = null; pump(); }, Math.max(1, delayMs));
        // A waiting review must not hold a Node process (tests, server render) open.
        if (timer && typeof timer.unref === 'function') timer.unref();
    };

    const settle = async (item, response) => {
        if (response?.ok) return;
        const status = Number(response?.status) || 0;
        if (status === 429) {
            let payload = null;
            try { payload = await response.clone().json(); } catch (_) { payload = null; }
            nextStartAt = Math.max(nextStartAt, now() + retryAfterMs(response, payload, { maxMs: TRIVIA_BUDGET_WINDOW_MS + 1_000 }));
            if (item.sends < STUDY_REVIEW_MAX_SENDS) queue.unshift(item);
            else mergeIds.add(item.body.questionId);
            return;
        }
        // A 4xx is final (bad id, signed out). Anything else may have run.
        if (!(status >= 400 && status < 500) || status === 408) mergeIds.add(item.body.questionId);
    };

    function pump() {
        if (inFlight || queue.length === 0) return;
        const wait = nextStartAt - now();
        if (wait > 0) { arm(wait); return; }
        const item = queue.shift();
        item.sends += 1;
        inFlight = item;
        nextStartAt = now() + STUDY_REVIEW_MIN_INTERVAL_MS;
        let request;
        try { request = Promise.resolve(send(item.body, { keepalive: false })); } catch (error) { request = Promise.reject(error); }
        request
            .then((response) => settle(item, response), () => { mergeIds.add(item.body.questionId); })
            .then(() => {
                if (inFlight === item) inFlight = null;
                pump();
            });
    }

    return {
        /** Queue one graded card. `body` is the `review` call exactly as the page builds it. */
        enqueue(body) {
            if (!body || typeof body.questionId !== 'string' || !body.questionId) return;
            queue.push({ body, sends: 0 });
            // Past one merge batch the oldest card's state goes up with the merge instead.
            while (queue.length > STUDY_REVIEW_QUEUE_MAX) mergeIds.add(queue.shift().body.questionId);
            pump();
        },
        /**
         * The page is hidden or closing: send every waiting card's state in one
         * call. The review in flight is included, since the page may not live
         * to see it land; merging the same state twice changes nothing.
         */
        flushOnLeave() {
            const ids = new Set(mergeIds);
            for (const item of queue) ids.add(item.body.questionId);
            if (inFlight) ids.add(inFlight.body.questionId);
            if (ids.size === 0) return;
            const entries = [...ids].slice(0, STUDY_REVIEW_QUEUE_MAX)
                .map((id) => studyMergeEntry(id, readRecord(id)))
                .filter(Boolean);
            queue.length = 0;
            mergeIds.clear();
            if (timer !== null) { clearTimer(timer); timer = null; }
            if (entries.length === 0) return;
            const keep = () => { for (const entry of entries) mergeIds.add(entry.questionId); };
            let request;
            try { request = Promise.resolve(send({ action: 'merge_local', entries }, { keepalive: true })); } catch (error) { request = Promise.reject(error); }
            request.then((response) => {
                if (response?.ok) return;
                const status = Number(response?.status) || 0;
                // Refused or failed: the states wait for the next leave call.
                if (status === 429 || status === 408 || !(status >= 400 && status < 500)) keep();
            }, keep);
        },
        pendingCount() {
            return queue.length + mergeIds.size + (inFlight ? 1 : 0);
        },
    };
}
