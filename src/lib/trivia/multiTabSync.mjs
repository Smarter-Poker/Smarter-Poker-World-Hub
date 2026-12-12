/**
 * SSR-Safe Multi-Tab Trivia Synchronization Helper
 *
 * Coordinates cross-tab state refreshes via BroadcastChannel('sp-trivia-sync-v1')
 * with an automatic window.localStorage('sp-trivia-sync-ping-v1') fallback for
 * environments where BroadcastChannel is unavailable.
 *
 * Self-originated events are filtered using a stable per-tab TAB_ID, and
 * optional accountId scoping prevents cross-account leakage across shared tabs.
 */

export const TRIVIA_SYNC_CHANNEL_NAME = 'sp-trivia-sync-v1';
export const TRIVIA_SYNC_STORAGE_KEY = 'sp-trivia-sync-ping-v1';

export const TRIVIA_SYNC_EVENT_TYPES = Object.freeze([
    'srs_updated',
    'diamonds_updated',
    'preferences_updated',
    'run_lock_changed',
]);

const VALID_EVENT_TYPE_SET = new Set(TRIVIA_SYNC_EVENT_TYPES);
const MAX_SEEN_EVENT_IDS = 128;

function generateTabId() {
    try {
        if (typeof globalThis.crypto?.randomUUID === 'function') {
            return `tab-${globalThis.crypto.randomUUID()}`;
        }
    } catch {
        // Fallback below when randomUUID is unavailable
    }
    const rand = Math.random().toString(36).slice(2, 10);
    return `tab-${Date.now().toString(36)}-${rand}`;
}

export const TAB_ID = generateTabId();

let eventSeq = 0;

function nextEventId() {
    eventSeq += 1;
    return `${TAB_ID}:${Date.now()}:${eventSeq}`;
}

function normalizeAccountId(accountId) {
    if (typeof accountId !== 'string') return null;
    const trimmed = accountId.trim();
    return trimmed.length > 0 ? trimmed : null;
}

function isBrowserRuntime() {
    return typeof window !== 'undefined';
}

function createEnvelope(type, payload, accountId) {
    return {
        eventId: nextEventId(),
        type,
        payload: payload === undefined ? null : payload,
        accountId: normalizeAccountId(accountId),
        senderTabId: TAB_ID,
        sentAt: Date.now(),
    };
}

function isValidEnvelope(raw) {
    if (!raw || typeof raw !== 'object') return false;
    if (typeof raw.type !== 'string' || !VALID_EVENT_TYPE_SET.has(raw.type)) return false;
    if (typeof raw.senderTabId !== 'string' || raw.senderTabId.length === 0) return false;
    return true;
}

/**
 * Publish a Trivia state-sync event to sibling browser tabs.
 * Safely no-ops during SSR or when the event type is unsupported.
 *
 * @param {'srs_updated'|'diamonds_updated'|'preferences_updated'|'run_lock_changed'} type
 * @param {*} [payload=null]
 * @param {{ accountId?: string|null }} [options]
 * @returns {boolean} true if dispatched via BroadcastChannel or localStorage fallback
 */
export function publishTriviaTabEvent(type, payload = null, { accountId = null } = {}) {
    if (!VALID_EVENT_TYPE_SET.has(type)) return false;
    if (!isBrowserRuntime()) return false;

    const envelope = createEnvelope(type, payload, accountId);
    let sentViaChannel = false;

    if (typeof globalThis.BroadcastChannel === 'function') {
        let channel = null;
        try {
            channel = new globalThis.BroadcastChannel(TRIVIA_SYNC_CHANNEL_NAME);
            channel.postMessage(envelope);
            sentViaChannel = true;
        } catch {
            sentViaChannel = false;
        } finally {
            if (channel) {
                try {
                    channel.close();
                } catch {
                    // Ignore close error on broken channel instances
                }
            }
        }
    }

    if (sentViaChannel) {
        return true;
    }

    // Fallback: localStorage storage event broadcast across sibling tabs
    try {
        if (window.localStorage && typeof window.localStorage.setItem === 'function') {
            window.localStorage.setItem(TRIVIA_SYNC_STORAGE_KEY, JSON.stringify(envelope));
            return true;
        }
    } catch {
        // Storage disabled or quota exceeded; fail silently without crashing UI
    }

    return false;
}

/**
 * Subscribe to Trivia multi-tab sync events from other browser tabs.
 * Ignores messages originated by this tab (matching TAB_ID) and scopes by
 * accountId when provided. Returns a clean idempotent unsubscribe function.
 *
 * @param {(event: { type: string, payload: *, accountId: string|null, senderTabId: string, sentAt: number, eventId: string }) => void} handler
 * @param {{ accountId?: string|null }} [options]
 * @returns {() => void} unsubscribe callback
 */
export function subscribeTriviaTabEvents(handler, { accountId = null } = {}) {
    if (typeof handler !== 'function' || !isBrowserRuntime()) {
        return () => {};
    }

    const expectedAccountId = normalizeAccountId(accountId);
    const seenEventIds = new Set();
    let closed = false;

    const dispatchEnvelope = (raw) => {
        if (closed || !isValidEnvelope(raw)) return;
        if (raw.senderTabId === TAB_ID) return;

        const msgAccountId = normalizeAccountId(raw.accountId);
        if (expectedAccountId !== null && msgAccountId !== expectedAccountId) {
            return;
        }

        const dedupId = typeof raw.eventId === 'string' && raw.eventId.length > 0 ? raw.eventId : null;
        if (dedupId) {
            if (seenEventIds.has(dedupId)) return;
            seenEventIds.add(dedupId);
            if (seenEventIds.size > MAX_SEEN_EVENT_IDS) {
                const oldest = seenEventIds.values().next().value;
                if (oldest !== undefined) seenEventIds.delete(oldest);
            }
        }

        try {
            handler({
                eventId: dedupId || `${raw.senderTabId}:${raw.sentAt || Date.now()}`,
                type: raw.type,
                payload: raw.payload ?? null,
                accountId: msgAccountId,
                senderTabId: raw.senderTabId,
                sentAt: typeof raw.sentAt === 'number' ? raw.sentAt : Date.now(),
            });
        } catch {
            // Isolate subscriber errors so other listeners remain healthy
        }
    };

    let channel = null;
    const onChannelMessage = (event) => {
        dispatchEnvelope(event?.data);
    };

    if (typeof globalThis.BroadcastChannel === 'function') {
        try {
            channel = new globalThis.BroadcastChannel(TRIVIA_SYNC_CHANNEL_NAME);
            if (typeof channel.addEventListener === 'function') {
                channel.addEventListener('message', onChannelMessage);
            } else {
                channel.onmessage = onChannelMessage;
            }
        } catch {
            channel = null;
        }
    }

    const onStorage = (event) => {
        if (!event || event.key !== TRIVIA_SYNC_STORAGE_KEY || !event.newValue) return;
        try {
            const parsed = JSON.parse(event.newValue);
            dispatchEnvelope(parsed);
        } catch {
            // Ignore malformed storage payloads
        }
    };

    let storageAttached = false;
    try {
        if (typeof window.addEventListener === 'function') {
            window.addEventListener('storage', onStorage);
            storageAttached = true;
        }
    } catch {
        storageAttached = false;
    }

    return () => {
        if (closed) return;
        closed = true;

        if (channel) {
            try {
                if (typeof channel.removeEventListener === 'function') {
                    channel.removeEventListener('message', onChannelMessage);
                } else {
                    channel.onmessage = null;
                }
            } catch {
                // Ignore detach error
            }
            try {
                channel.close();
            } catch {
                // Ignore close error
            }
            channel = null;
        }

        if (storageAttached) {
            try {
                window.removeEventListener('storage', onStorage);
            } catch {
                // Ignore remove error
            }
            storageAttached = false;
        }
    };
}

export default {
    TAB_ID,
    TRIVIA_SYNC_CHANNEL_NAME,
    TRIVIA_SYNC_STORAGE_KEY,
    TRIVIA_SYNC_EVENT_TYPES,
    publishTriviaTabEvent,
    subscribeTriviaTabEvents,
};
