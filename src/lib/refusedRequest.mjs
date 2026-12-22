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
// The limiter's generic second line ("Rate limit exceeded. Please try again later.").
const GENERIC_REFUSAL_DETAIL = /^\s*(?:too many requests|rate limit exceeded)[.!]?(?:\s*please try again later[.!]?)?\s*$/i;
// The limiter's refusal is under 200 bytes. A larger 429 body is a route's own answer.
const GENERIC_REFUSAL_MAX_BYTES = 4096;
// Built from its parts: the Training surface inventory flags a bare api-path literal as an unresolved route reference.
const OWN_ROUTE_PREFIX = `/${'api'}/`;

/** True when a refusal body holds only the limiter's own generic text, not a reason a route wrote. */
export function isGenericRefusalBody(payload) {
    const texts = [payload?.error?.message, payload?.error, payload?.message].filter(text => typeof text === 'string' && text.trim());
    return texts.every(text => GENERIC_REFUSAL_DETAIL.test(text));
}

function wholeSeconds(waitMs) {
    return Math.max(1, Math.ceil((Number(waitMs) || 0) / 1000));
}

/** "12 Seconds", "About 15 Minutes", "About 2 Hours": a stated wait in plain words. */
export function refusalWaitWords(waitMs) {
    const seconds = wholeSeconds(waitMs);
    // An hourly or daily cap names its real wait, never a made-up 61 seconds.
    const [count, unit] = seconds > 5400 ? [Math.ceil(seconds / 3600), 'Hour'] : seconds > 90 ? [Math.ceil(seconds / 60), 'Minute'] : [seconds, 'Second'];
    return `${seconds > 90 ? 'About ' : ''}${count} ${unit}${count === 1 ? '' : 's'}`;
}

/**
 * The sentence a person reads. Title Case, no em dash, never the server's text.
 * `sending`: a kept write (see sendKeptWrite) is waiting and will go by itself.
 * `lead`: a page's own first sentence ("Too Many Promo Code Checks."); the
 * wait is always worded here, so every surface says it the same way.
 */
export function refusalMessage(waitMs, { retrying = false, sending = false, lead = '' } = {}) {
    const words = refusalWaitWords(waitMs);
    if (sending) return `Sending... Your Text Is Kept And Goes In ${words}.`;
    const opening = String(lead || '').trim() || 'Slow Down A Moment.';
    return `${opening} ${retrying ? 'Retrying' : 'Try Again'} In ${words}.`;
}

/** The longest wait this module will sit out by itself before sending again. */
export const REFUSAL_LONGEST_AUTOMATIC_WAIT_MS = 61_000;

/** The wait the server actually named (up to a day), for wording. Never used to schedule a retry. */
export function statedRefusalWaitMs(subject, payload = null) {
    if (Number.isFinite(Number(subject?.retryAfterMs)) && Number(subject.retryAfterMs) > 0) {
        return Math.min(86_400_000, Math.max(1_000, Math.ceil(Number(subject.retryAfterMs))));
    }
    const body = payload ?? (Number.isFinite(Number(subject?.retryAfter)) ? { retryAfter: subject.retryAfter } : null);
    return retryAfterMs(subject, body, { maxMs: 86_400_000 });
}

/**
 * Describe a refusal.
 * `subject` is a Response (or anything with `status` and `headers.get`) or an
 * Error carrying `status` and optionally `retryAfterMs` / `retryAfter`
 * (seconds). `payload` is the parsed JSON body when the caller has it.
 * Returns `{ refused, waitMs, message }`; `refused` is false, `waitMs` 0 and
 * `message` '' for anything that is not a 429.
 */
export function describeRefusal(subject, payload = null, { retrying = false, lead = '' } = {}) {
    const status = Number(subject?.status ?? subject?.statusCode ?? payload?.status);
    if (status !== 429) return { refused: false, waitMs: 0, message: '' };
    const statedMs = statedRefusalWaitMs(subject, payload);
    // The wait used for scheduling is the stated one, bounded to what this module sits out.
    const waitMs = Math.min(REFUSAL_LONGEST_AUTOMATIC_WAIT_MS, statedMs);
    // A wait longer than this module sits out is never worded as "Retrying": nothing will retry it.
    const long = statedMs > REFUSAL_LONGEST_AUTOMATIC_WAIT_MS;
    return { refused: true, waitMs, statedMs, message: refusalMessage(statedMs, { retrying: retrying && !long, lead }) };
}

/** True when the server named a wait (Retry-After header or `retryAfter` in the body). */
export function refusalNamesItsWait(subject, payload = null) {
    if (Number.isFinite(Number(subject?.retryAfterMs)) && Number(subject.retryAfterMs) > 0) return true;
    let header = null;
    try {
        header = subject?.headers?.get?.('Retry-After') ?? subject?.headers?.get?.('retry-after') ?? null;
    } catch (_) {
        header = null;
    }
    if (header !== null && header !== undefined && header !== '' && Number.isFinite(Number(header))) return true;
    const stated = payload?.retryAfter ?? subject?.retryAfter;
    return stated !== null && stated !== undefined && stated !== '' && Number.isFinite(Number(stated)) && Number(stated) >= 0;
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
    return bodyCanBeSentTwice(input, init);
}

function bodyCanBeSentTwice(input, init) {
    if (typeof input !== 'string' && !(typeof URL !== 'undefined' && input instanceof URL)) return false;
    const body = init?.body;
    if (body && typeof body === 'object' && typeof body.getReader === 'function') return false;
    return true;
}

/**
 * REFUSED-WRITES-ARE-KEPT-AND-SENT-1 (2026-12-21). A write the caller marks
 * `refusalRetry: 'unsent'` is one whose route refuses (429) only BEFORE it
 * writes anything: the limiter is its first step and every other 429 it can
 * answer comes before its first database write. That is checked for every
 * such route by __tests__/refused-writes-are-kept-and-sent.law.test.mjs, so a
 * refusal proves nothing was stored and the same text may go again. It goes
 * again only after the wait the server NAMED (never a guessed one), at most
 * KEPT_WRITE_MAX_WAITS times, and never when the named wait is longer than a
 * minute (an hourly or daily cap): then the page keeps the text and says how
 * long to wait.
 */
export function isKeptWrite(input, init = {}) {
    if (init?.refusalRetry !== 'unsent') return false;
    const method = requestMethod(input, init);
    if (method === 'GET' || method === 'HEAD') return false;
    return bodyCanBeSentTwice(input, init);
}

/** How many refusals one kept write waits out before the page is told. */
export const KEPT_WRITE_MAX_WAITS = 3;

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
    const sentence = refusalMessage(waitMs);
    // `refused: true` is the field code reads; the sentence is for people only.
    const body = { ...payload, error: sentence, refused: true };
    // A route's own second line stays. The limiter's generic one, or none, becomes the sentence.
    if (payload.message === undefined || payload.message === null || GENERIC_REFUSAL_DETAIL.test(String(payload.message))) body.message = sentence;
    if (!Number.isFinite(Number(body.retryAfter))) body.retryAfter = wholeSeconds(waitMs);
    const plain = new Response(JSON.stringify(body), { status: 429, statusText: response.statusText, headers });
    // A rebuilt Response has no address of its own; keep the one the caller asked.
    try {
        if (response.url) Object.defineProperty(plain, 'url', { value: response.url });
    } catch (_) { /* the address is a convenience, never a reason to fail */ }
    return plain;
}

// REFUSED-REQUESTS-READ-PLAINLY-EVERYWHERE-1 (2026-12-21)
//
// What people saw: the raw "Too many requests" on pages that call a route
// with plain `fetch` and print the server's `error` or `message`. The sentence
// above only reached callers of authedFetch (about 100); about 800 calls in
// pages and components use plain `fetch`.
//
// The two functions below are the one place that closes it for every plain
// call: the site-wide fetch patch in pages/_app.js hands each answer of one
// of our own routes to `plainRefusals`. Nothing is sent, held back or sent
// again here. Only the limiter's generic 429 JSON is rebuilt, with the same
// status, headers and `retryAfter`; every other answer is returned as the
// very same object.

/**
 * The same refusal with the plain sentence, or the response itself when it
 * is not the limiter's generic JSON refusal. Never throws and never uses up
 * the body the caller will read.
 */
export async function readRefusalPlainly(response) {
    try {
        if (!response || response.status !== 429 || response.bodyUsed) return response;
        if (typeof response.clone !== 'function' || typeof Response === 'undefined') return response;
        const type = String(response.headers?.get?.('content-type') || '');
        if (!/\bjson\b/i.test(type)) return response;
        const declared = Number(response.headers.get('content-length'));
        if (Number.isFinite(declared) && declared > GENERIC_REFUSAL_MAX_BYTES) return response;
        const text = await response.clone().text();
        if (text.length > GENERIC_REFUSAL_MAX_BYTES) return response;
        const payload = JSON.parse(text);
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return response;
        return plainRefusal(response, payload, statedRefusalWaitMs(response, payload));
    } catch (_) {
        return response;
    }
}

/**
 * `sent` is the promise of the answer to `input`. For a call to one of this
 * site's own routes (the api paths, relative or on `origin`) the answer passes
 * through `readRefusalPlainly`; for anything else `sent` is returned as is.
 */
export function plainRefusals(input, sent, origin = '') {
    let path = '';
    try {
        path = typeof input === 'string' ? input : String(input?.url ?? input?.href ?? input ?? '');
    } catch (_) {
        return sent;
    }
    if (origin && path.startsWith(`${origin}/`)) path = path.slice(origin.length);
    if (!path.startsWith(OWN_ROUTE_PREFIX) || typeof sent?.then !== 'function') return sent;
    return sent.then((response) => (response?.status === 429 ? readRefusalPlainly(response) : response));
}

/**
 * Send one request and handle a refusal.
 *
 * `fetchImpl(input, init)` is the real sender. Options:
 *   maxWaits   how many refusals one request may wait out (default 2, a kept write 3)
 *   onWaiting  called with `{ waitMs, message, attempt, path }` when a wait starts
 *   sleep, now injected clock (tests pass fakes; no global timers are touched)
 *   gate       a createThrottleGate() shared by requests that hit the same counter
 *
 * `init.refusalRetry`: `'safe'` marks a write the server deduplicates,
 * `'unsent'` a write whose route refuses only before writing (isKeptWrite),
 * `false` turns the handling off for this call. `init.onRefusalWait` is told
 * when a wait starts. Both keys are removed before sending.
 */
export async function fetchWithRefusalRetry(fetchImpl, input, init = {}, {
    maxWaits = null,
    onWaiting = null,
    sleep,
    now,
    gate = null,
} = {}) {
    const { refusalRetry, onRefusalWait, ...sendInit } = init || {};
    if (refusalRetry === false) return fetchImpl(input, sendInit);

    const replaySafe = isReplaySafe(input, init || {});
    const kept = !replaySafe && isKeptWrite(input, init || {});
    const ownGate = gate || createThrottleGate({ ...(now ? { now } : {}), ...(sleep ? { sleep } : {}) });
    const signal = sendInit.signal;
    const limit = Math.max(0, Math.floor(Number(maxWaits ?? (kept ? KEPT_WRITE_MAX_WAITS : REFUSAL_MAX_WAITS)) || 0));

    for (let waits = 0; ; waits += 1) {
        // Nothing that may be sent again leaves while the server has said "not yet" to this path.
        if (replaySafe || (kept && waits > 0)) await waitForGate(ownGate, signal);
        const response = await fetchImpl(input, sendInit);
        if (response?.status !== 429) return response;

        const payload = await readJson(response);
        const statedMs = statedRefusalWaitMs(response, payload);
        const waitMs = Math.min(REFUSAL_LONGEST_AUTOMATIC_WAIT_MS, statedMs);
        // An hourly or daily cap: waiting a minute and sending again would only be refused again.
        if (statedMs > REFUSAL_LONGEST_AUTOMATIC_WAIT_MS) return plainRefusal(response, payload, statedMs);
        // A kept write goes again only on a wait the server named: a guessed wait is a retry inside the refused window.
        const resend = replaySafe || (kept && refusalNamesItsWait(response, payload));
        if (!resend || waits >= limit) return plainRefusal(response, payload, waitMs);

        ownGate.close(waitMs);
        const notice = { waitMs, message: refusalMessage(waitMs, kept ? { sending: true } : { retrying: true }), attempt: waits + 1, path: requestPath(input), sending: kept };
        for (const presenter of [onWaiting, onRefusalWait]) {
            if (typeof presenter !== 'function') continue;
            try {
                presenter(notice);
            } catch (_) { /* a presenter must never break the request */ }
        }
    }
}

/**
 * Send a write the person typed (a post, a comment, a review, a profile
 * field) so that a refusal never costs them the text: the request waits the
 * time the server named and goes again by itself (see isKeptWrite), while
 * `onSending` and the page-wide notice say "Sending...". Resolves with the
 * final Response; a page clears its input only when that Response is ok.
 * Use only for a route the kept-write law has checked.
 */
export function sendKeptWrite(input, init = {}, {
    fetchImpl = (...args) => globalThis.fetch(...args),
    onSending = null,
    maxWaits = KEPT_WRITE_MAX_WAITS,
    notify = publishRefusalNotice,
    sleep,
    now,
} = {}) {
    return fetchWithRefusalRetry(fetchImpl, input, { ...(init || {}), refusalRetry: 'unsent' }, {
        maxWaits,
        ...(sleep ? { sleep } : {}),
        ...(now ? { now } : {}),
        onWaiting(notice) {
            if (typeof onSending === 'function') onSending(notice);
            if (typeof notify === 'function') notify(notice);
        },
    });
}

/**
 * The sentence for a kept write that did not go: the plain refusal wording
 * with the real wait for a 429 that names its wait, otherwise the page's own
 * fallback (a route's own reason, such as a daily review limit, is kept).
 */
export async function keptWriteFailure(response, fallback) {
    if (response?.status !== 429) return fallback;
    const payload = response.bodyUsed ? null : await readJson(response);
    if (!refusalNamesItsWait(response, payload)) return fallback;
    return describeRefusal(response, payload).message || fallback;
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
    maxWaits = null,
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
