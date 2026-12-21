// One sender for every flow that posts a messenger message per recipient.
//
// MSGR-PACED-SEND-1 (2026-12-20). What it guarantees:
//   - Pace by design: this tab never makes more than PACED_SEND_BUDGET sends
//     in any stretch of one server window (plus a margin), so the server's
//     per-minute cap is not reached by this code however long the list is.
//     Short lists go out at once; only the part over the budget waits.
//   - One requestId per message, made once and kept through every retry, so
//     a retry is answered as a replay of the first send and never a duplicate.
//   - A 429 (another tab or device used the allowance) waits for Retry-After
//     and retries that same message. The waiting is bounded; when it runs
//     out the rest is reported as not sent instead of being dropped.
//   - The caller gets exactly which messages were sent and which were not,
//     and the not-sent ones can be handed straight back in to retry.
//
// Pure: fetch, sleep and the clock can be injected (the law test does).

import { MESSAGE_SEND_LIMIT, PACED_SEND_BUDGET } from './sendBudget.mjs';

export const SEND_MESSAGE_PATH = '/api/messenger/send-message';

// Covers the gap between when a request leaves here and when the server
// counts it, so two sends a full window apart here are never in one window there.
export const PACING_MARGIN_MS = 2_000;

// 429s one run accepts before it stops and reports the rest as not sent.
export const MAX_REFUSALS_PER_RUN = 3;

const TRANSIENT_RETRY_DELAY_MS = 1_000;

// When this tab's paced requests left. Shared by every flow in the tab.
const tabLedger = [];

const defaultSleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export function newRequestId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    const bytes = new Uint8Array(16);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(bytes);
    else bytes.forEach((_, i) => { bytes[i] = Math.floor(Math.random() * 256); });
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function refusalWaitMs(seconds) {
    const ms = Number(seconds) > 0 ? Number(seconds) * 1000 : MESSAGE_SEND_LIMIT.windowMs;
    return Math.min(Math.max(ms, 1000), MESSAGE_SEND_LIMIT.windowMs) + 500;
}

/**
 * Send messages one after another, inside the server's send cap.
 *
 * Each message: { key, conversationId | openConversation, content,
 *   message_type?, media_metadata?, requestId? }.
 * `openConversation` (async, returns the conversation id) is for flows that
 * must create the thread first; it may throw an Error carrying `status` and
 * `retryAfter` (seconds) and a 429 from it is waited out like a send's.
 *
 * Resolves { sent, notSent, total, refusals }. Entries are the messages with
 * their requestId (and conversationId once known); a notSent entry also has
 * `reason`: 'throttled' (the server kept refusing; nothing was sent),
 * 'refused' (the server will not accept it; retrying will not help) or
 * 'failed' (no confirmed answer). Pass notSent back in to retry.
 */
export async function sendPaced(messages, {
    fetch: doFetch = globalThis.fetch,
    sleep = defaultSleep,
    now = Date.now,
    headers = () => ({}),
    onProgress = null,
    maxRefusals = MAX_REFUSALS_PER_RUN,
    ledger = tabLedger,
    makeRequestId = newRequestId,
} = {}) {
    const queue = (messages || []).map(({ reason: _previous, ...message }) => (
        { ...message, requestId: message.requestId || makeRequestId() }
    ));
    const sent = [];
    const notSent = [];
    let refusals = 0;

    const span = MESSAGE_SEND_LIMIT.windowMs + PACING_MARGIN_MS;
    async function takeSlot() {
        for (;;) {
            const t = now();
            while (ledger.length && t - ledger[0] >= span) ledger.shift();
            if (ledger.length < PACED_SEND_BUDGET) { ledger.push(t); return; }
            await sleep(ledger[0] + span - t);
        }
    }

    async function attempt(message) {
        try {
            if (!message.conversationId) {
                message.conversationId = await message.openConversation();
                if (!message.conversationId) return { kind: 'failed' };
            }
            const body = { conversationId: message.conversationId, requestId: message.requestId, content: message.content };
            if (message.message_type !== undefined) body.message_type = message.message_type;
            if (message.media_metadata !== undefined) body.media_metadata = message.media_metadata;
            const response = await doFetch(SEND_MESSAGE_PATH, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(await headers()) },
                body: JSON.stringify(body),
            });
            const data = await response.json().catch(() => ({}));
            if (response.ok && data?.success === true) return { kind: 'sent' };
            if (response.status === 429) {
                return { kind: 'throttled', waitMs: refusalWaitMs(response.headers?.get?.('Retry-After') || data?.retryAfter) };
            }
            return { kind: response.status >= 500 ? 'failed' : 'refused' };
        } catch (error) {
            if (error?.status === 429) return { kind: 'throttled', waitMs: refusalWaitMs(error.retryAfter) };
            return { kind: error?.status >= 400 && error.status < 500 ? 'refused' : 'failed' };
        }
    }

    async function deliver(message) {
        let retriedTransient = false;
        for (;;) {
            await takeSlot();
            const result = await attempt(message);
            if (result.kind === 'sent' || result.kind === 'refused') return result.kind;
            if (result.kind === 'throttled') {
                refusals += 1;
                if (refusals > maxRefusals) return 'throttled';
                await sleep(result.waitMs);
            } else {
                // No confirmed answer. The same requestId makes one more try safe.
                if (retriedTransient) return 'failed';
                retriedTransient = true;
                await sleep(TRANSIENT_RETRY_DELAY_MS);
            }
        }
    }

    for (const message of queue) {
        // Once the server has refused past the bound, nothing more is tried.
        const outcome = refusals > maxRefusals ? 'throttled' : await deliver(message);
        const { openConversation: _open, ...plain } = message;
        const entry = message.openConversation && !message.conversationId ? message : plain;
        if (outcome === 'sent') sent.push(entry);
        else notSent.push({ ...entry, reason: outcome });
        onProgress?.({ done: sent.length + notSent.length, sent: sent.length, total: queue.length });
    }

    return { sent, notSent, total: queue.length, refusals };
}

/**
 * The line shown after a send, from the real counts. Never claims more than
 * was sent: "Sent To 3 Friends", "Sent To 42 Of 45 Friends", "Sent To 0 Of 2 Groups".
 */
export function sendOutcomeText({ sent, total, one, many }) {
    const count = Math.max(0, Math.min(Number(sent) || 0, Number(total) || 0));
    if (count === total && total > 0) return `Sent To ${count} ${count === 1 ? one : many}`;
    return `Sent To ${count} Of ${total} ${total === 1 ? one : many}`;
}

/** Why one message was not sent, in the product's words (never the server's). */
export function notSentText(reason, what = 'Message') {
    if (reason === 'throttled') return `${what} Not Sent. Messenger Is Busy, Please Try Again In A Minute.`;
    if (reason === 'refused') return `${what} Could Not Be Sent To This Person.`;
    return `${what} Not Sent. Please Try Again.`;
}
