/**
 * Push Notification Payload Redaction (2026-12-12, security wave 3).
 *
 * Push payloads traverse third-party push relays (Apple APNs, Google FCM,
 * Mozilla Autopush) and appear on locked device screens. Before any push leaves
 * the server:
 *   1. Private direct-message bodies (new_message, direct_message,
 *      messenger_message, message, dm) are genericized to "New message" so
 *      private chat content never leaks onto lockscreens or push relays.
 *   2. OTP codes (6-digit codes, backup codes), Bearer tokens, JWTs, API keys,
 *      and security alert secrets are scrubbed from title, body, url, and data.
 */
import { redactString, redactUrl } from '../security/redactSecrets.mjs';

export const PRIVATE_DM_EVENTS = Object.freeze(new Set([
    'new_message',
    'direct_message',
    'messenger_message',
    'message',
    'dm',
]));

export const GENERIC_DM_PUSH_BODY = 'New message';

const STANDALONE_OTP_PHRASE_RE = /\b((?:your\s+)?(?:verification|security|login|sign[- ]?in|2fa|mfa|one[- ]?time|otp)\s+(?:code|pin|passcode)\b[^0-9]{0,20})(\d{4,8})\b/gi;
const BACKUP_CODE_RE = /\b(backup\s+code(?:s)?\s*(?:is|are|:|=)?\s*)([0-9a-f]{8}(?:[\s,]+[0-9a-f]{8})*)\b/gi;

function scrubPushText(raw) {
    if (typeof raw !== 'string' || !raw) return raw;
    let text = redactString(raw);
    text = text.replace(STANDALONE_OTP_PHRASE_RE, '$1[REDACTED_OTP]');
    text = text.replace(BACKUP_CODE_RE, '$1[REDACTED_BACKUP_CODE]');
    return text;
}

function sanitizeDataObject(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return data;
    const out = {};
    for (const [key, value] of Object.entries(data)) {
        const lower = String(key || '').toLowerCase();
        if (/(?:otp|code|secret|token|password|backup_code|api_key|apikey|authorization|cookie)/i.test(lower)
            && !['outboxid', 'event', 'kind', 'type', 'device_id', 'receipttoken'].includes(lower)) {
            out[key] = '[REDACTED]';
        } else if (typeof value === 'string') {
            out[key] = lower === 'receipttoken' ? value : scrubPushText(value);
        } else {
            out[key] = value;
        }
    }
    return out;
}

/**
 * Return a sanitized clone of a push payload ready for Web Push / FCM relay.
 */
export function sanitizePushPayload(payload = {}) {
    if (!payload || typeof payload !== 'object') return payload;
    const event = String(payload?.data?.event || payload?.event || '').trim().toLowerCase();
    const isPrivateDm = PRIVATE_DM_EVENTS.has(event);

    const next = { ...payload };
    if (typeof next.title === 'string') {
        next.title = scrubPushText(next.title).slice(0, 120);
    }
    if (isPrivateDm) {
        next.body = GENERIC_DM_PUSH_BODY;
    } else if (typeof next.body === 'string') {
        next.body = scrubPushText(next.body).slice(0, 500);
    }
    if (typeof next.url === 'string') {
        next.url = redactUrl(next.url);
    }
    if (next.data && typeof next.data === 'object') {
        next.data = sanitizeDataObject(next.data);
    }
    return next;
}

export default { sanitizePushPayload, PRIVATE_DM_EVENTS, GENERIC_DM_PUSH_BODY };
