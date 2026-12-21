// What a page does when the server refuses a request for volume (HTTP 429).
//
// REFUSED-REQUESTS-EXPLAIN-AND-RETRY-1 (2026-12-21). What people saw: the raw
// server text "Too many requests" (or a generic failure) and no retry, so the
// person had to press the button again, usually still inside the refused
// minute, which was refused again and used up more of the allowance.
//
// Cause: the limiter (src/lib/apiRateLimit.js) answers
// `{ error: 'Too many requests', retryAfter: <seconds> }` with a Retry-After
// header, and the shared client transport (authedFetch) handed that answer to
// each page unchanged. Every page printed `data.error` and none read the wait.
//
// This module is the one place that turns a refusal into a plain sentence and
// decides whether the same request may be sent again:
//   - a read (GET/HEAD), or a request the caller marks safe to replay
//     (`refusalRetry: 'safe'`, for a write the server deduplicates by its own
//     request id), waits exactly as long as the server named and is sent
//     again, at most REFUSAL_MAX_WAITS times;
//   - any other write is NEVER sent again here. It may have executed, and
//     replaying it is a money-integrity hazard. The page gets the plain
//     sentence and the wait, and the person decides.
// No request is ever sent inside the refused window (rule 2 of
// docs/rate-limits/ROOT-CAUSE-AND-HARDENING-LEDGER.md).

import { retryAfterMs, createThrottleGate } from './retryAfter.mjs';

/** How many times one request may wait out a refusal before the refusal is returned. */
export const REFUSAL_MAX_WAITS = 2;

/**
 * Route families whose own senders already wait out a refusal (training
 * transport, messenger continuity and paced sends, trivia request budget).
 * The shared wrapper leaves their requests and answers exactly as they were.
 */
export const REFUSAL_SELF_HANDLED_FAMILIES = Object.freeze(['training', 'gto', 'jarvis', 'messenger', 'trivia']);
export const REFUSAL_SELF_HANDLED_PREFIXES = Object.freeze(
    REFUSAL_SELF_HANDLED_FAMILIES.map((family) => ['', 'api', family, ''].join('/')),
);

// The limiter's own generic text. A route that wrote a specific reason of its
// own ("Code Already Sent", a named cooldown) keeps that reason.
const GENERIC_REFUSAL_TEXT = /^\s*too many requests[.!]?\s*$/i;

function wholeSeconds(waitMs) {
    return Math.max(1, Math.ceil((Number(waitMs) || 0) / 1000));
}

/** The sentence a person reads. Title Case, no em dash, never the server's text. */
export function refusalMessage(waitMs, { retrying = false } = {}) {
    const seconds = wholeSeconds(waitMs);
    const unit = seconds === 1 ? 'Second' : 'Seconds';
    return `Slow Down A Moment. ${retrying ? 'Retrying' : 'Try Again'} In ${seconds} ${unit}.`;
}

/**
 * Describe a refusal.
 * `subject` is a Response (or anything with `status` and `headers.get`) or an
 * Error carrying `status` and optionally `retryAfterMs` / `retryAfter`
 * (seconds). `payload` is the parsed JSON body when the caller has it.
 * Returns `{ refused, waitMs, message }`; `refused` is false, `waitMs` 0 and
 * `message` '' for anything that is not a 429.
 */
export function describeRefusal(subject, payload = null, { retrying = false } = {}) {
    const status = Number(subject?.status ?? subject?.statusCode ?? payload?.status);
    if (status !== 429) return { refused: false, waitMs: 0, message: '' };
    let waitMs;
    if (Number.isFinite(Number(subject?.retryAfterMs)) && Number(subject.retryAfterMs) > 0) {
        waitMs = Math.min(61_000, Math.max(1_000, Math.ceil(Number(subject.retryAfterMs))));
    } else {
        const body = payload ?? (Number.isFinite(Number(subject?.retryAfter)) ? { retryAfter: subject.retryAfter } : null);
        waitMs = retryAfterMs(subject, body);
    }
    return { refused: true, waitMs, message: refusalMessage(waitMs, { retrying }) };
}

function requestMethod(input, init) {
    const method = init?.method ?? (typeof input === 'object' && input !== null ? input.method : undefined) ?? 'GET';
    return String(method).toUpperCase();
}

function requestPath(input) {
    const raw = typeof input === 'string' ? input : String(input?.url ?? input?.href ?? input ?? '');
    const cut = raw.search(/[?#]/);
    return cut === -1 ? raw : raw.slice(0, cut);
}

/**
 * May this exact request be sent a second time?
 * Reads always. A write only when the caller says the server deduplicates it
 * (`refusalRetry: 'safe'`) and its body can be sent twice (not a stream, and
 * not a Request object whose body is spent by the first send).
 */
export function isReplaySafe(input, init = {}) {
    if (init?.refusalRetry === false) return false;
    const method = requestMethod(input, init);
    if (method === 'GET' || method === 'HEAD') return true;
    if (init?.refusalRetry !== 'safe') return false;
    if (typeof input !== 'string' && !(typeof URL !== 'undefined' && input instanceof URL)) return false;
    const body = init?.body;
    if (body && typeof body === 'object' && typeof body.getReader === 'function') return false;
    return true;
}

function abortError(signal) {
    if (signal?.reason !== undefined) return signal.reason;
    if (typeof DOMException !== 'undefined') return new DOMException('The request was aborted', 'AbortError');
    const error = new Error('The request was aborted');
    error.name = 'AbortError';
    return error;
}

// Wait for the gate, but stop at once if the caller gave up (left the page).
async function waitForGate(gate, signal) {
    if (!signal) return gate.whenOpen();
    if (signal.aborted) throw abortError(signal);
    let onAbort;
    const aborted = new Promise((_resolve, reject) => {
        onAbort = () => reject(abortError(signal));
        signal.addEventListener('abort', onAbort, { once: true });
    });
    try {
        return await Promise.race([gate.whenOpen(), aborted]);
    } finally {
        signal.removeEventListener('abort', onAbort);
    }
}

async function readJson(response) {
    try {
        return await response.clone().json();
    } catch (_) {
        return null;
    }
}

/**
 * The refusal the page finally receives: same status, same headers, same
 * `retryAfter`, but `error` is the plain sentence instead of the limiter's
 * generic text. A body that is not the limiter's generic JSON is returned
 * untouched, so a route's own specific reason is never replaced.
 */
function plainRefusal(response, payload, waitMs) {
    if (!payload || typeof payload !== 'object' || !GENERIC_REFUSAL_TEXT.test(String(payload.error ?? ''))) return response;
    if (typeof Response === 'undefined') return response;
    const headers = new Headers(response.headers);
    headers.delete('content-length');
    headers.delete('content-encoding');
    headers.set('content-type', 'application/json; charset=utf-8');
    const body = { ...payload, error: refusalMessage(waitMs), refused: true };
    if (!Number.isFinite(Number(body.retryAfter))) body.retryAfter = wholeSeconds(waitMs);
    return new Response(JSON.stringify(body), { status: 429, statusText: response.statusText, headers });
}

/**
 * Send one request and handle a refusal.
 *
 * `fetchImpl(input, init)` is the real sender. Options:
 *   maxWaits   how many refusals one request may wait out (default 2)
 *   onWaiting  called with `{ waitMs, message, attempt, path }` when a wait starts
 *   sleep, now injected clock (tests pass fakes; no global timers are touched)
 *   gate       a createThrottleGate() shared by requests that hit the same counter
 *
 * `init.refusalRetry`: `'safe'` marks a write the server deduplicates, `false`
 * turns the handling off for this call. The key is removed before sending.
 */
export async function fetchWithRefusalRetry(fetchImpl, input, init = {}, {
    maxWaits = REFUSAL_MAX_WAITS,
    onWaiting = null,
    sleep,
    now,
    gate = null,
} = {}) {
    const { refusalRetry, ...sendInit } = init || {};
    if (refusalRetry === false) return fetchImpl(input, sendInit);

    const replaySafe = isReplaySafe(input, init || {});
    const ownGate = gate || createThrottleGate({ ...(now ? { now } : {}), ...(sleep ? { sleep } : {}) });
    const signal = sendInit.signal;
    const limit = Math.max(0, Math.floor(Number(maxWaits) || 0));

    for (let waits = 0; ; waits += 1) {
        // A read never leaves while the server has said "not yet" to this path.
        if (replaySafe) await waitForGate(ownGate, signal);
        const response = await fetchImpl(input, sendInit);
        if (response?.status !== 429) return response;

        const payload = await readJson(response);
        const waitMs = retryAfterMs(response, payload);
        if (!replaySafe || waits >= limit) return plainRefusal(response, payload, waitMs);

        ownGate.close(waitMs);
        if (typeof onWaiting === 'function') {
            try {
                onWaiting({ waitMs, message: refusalMessage(waitMs, { retrying: true }), attempt: waits + 1, path: requestPath(input) });
            } catch (_) { /* a presenter must never break the request */ }
        }
    }
}

// ── Notices: one place a page-level presenter (the toast container) listens ──

const noticeListeners = new Set();

/** Subscribe to "a request is waiting out a refusal". Returns an unsubscribe function. */
export function onRefusalNotice(listener) {
    if (typeof listener !== 'function') return () => {};
    noticeListeners.add(listener);
    return () => noticeListeners.delete(listener);
}

function publishRefusalNotice(notice) {
    for (const listener of noticeListeners) {
        try {
            listener(notice);
        } catch (_) { /* never break the request */ }
    }
}

/**
 * Wrap a sender (authedFetch's inner transport) so every caller gets the
 * handling above. One gate per path, so several reads of one refused route
 * wait together instead of each asking the server again, and one notice per
 * refused window instead of one per waiting request.
 */
export function createRefusalAwareFetch(fetchImpl, {
    maxWaits = REFUSAL_MAX_WAITS,
    selfHandledPrefixes = REFUSAL_SELF_HANDLED_PREFIXES,
    notify = publishRefusalNotice,
    sleep,
    now = () => Date.now(),
} = {}) {
    const gates = new Map();
    let noticeShownUntil = 0;

    function gateFor(path) {
        let gate = gates.get(path);
        if (!gate) {
            gate = createThrottleGate({ now, ...(sleep ? { sleep } : {}) });
            gates.set(path, gate);
        }
        return gate;
    }

    return function refusalAwareFetch(input, init = {}) {
        const path = requestPath(input);
        if (selfHandledPrefixes.some((prefix) => path.startsWith(prefix))) {
            const { refusalRetry: _ignored, ...sendInit } = init || {};
            return fetchImpl(input, sendInit);
        }
        return fetchWithRefusalRetry(fetchImpl, input, init, {
            maxWaits,
            now,
            ...(sleep ? { sleep } : {}),
            gate: gateFor(path),
            onWaiting(notice) {
                if (now() < noticeShownUntil) return;
                noticeShownUntil = now() + notice.waitMs;
                if (typeof notify === 'function') notify(notice);
            },
        });
    };
}
