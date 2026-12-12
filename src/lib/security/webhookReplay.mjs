/**
 * Shared Inbound Webhook Replay Protection & Durable Event-ID Idempotency
 * (2026-12-12, security wave 3).
 *
 * Enforces:
 *   1. Timestamp freshness window (default 300 seconds / 5 minutes) to reject
 *      stale replays even when a signature is valid.
 *   2. Durable event_id deduplication via PostgreSQL `check_rate_limit_strict`
 *      (limit=1 over ttlSeconds >= 2x timestamp skew window), ensuring an
 *      event_id cannot be replayed across serverless instances.
 */
import { createHash } from 'node:crypto';

export const WEBHOOK_MAX_SKEW_SECONDS = 300;
export const WEBHOOK_DEFAULT_IDEMPOTENCY_TTL_SECONDS = 900;

/**
 * Parse a webhook timestamp (Unix seconds, Unix milliseconds, or ISO string)
 * and verify it falls within +/- maxSkewSeconds of nowMs.
 */
export function verifyWebhookTimestamp(
    rawTimestamp,
    { maxSkewSeconds = WEBHOOK_MAX_SKEW_SECONDS, nowMs = Date.now() } = {}
) {
    if (rawTimestamp === undefined || rawTimestamp === null || rawTimestamp === '') {
        return { ok: false, reason: 'missing_timestamp' };
    }
    let tsMs = NaN;
    if (typeof rawTimestamp === 'number') {
        if (!Number.isFinite(rawTimestamp) || rawTimestamp <= 0) {
            return { ok: false, reason: 'invalid_timestamp' };
        }
        tsMs = rawTimestamp > 1e12 ? rawTimestamp : rawTimestamp * 1000;
    } else if (typeof rawTimestamp === 'string') {
        const trimmed = rawTimestamp.trim();
        if (!trimmed) return { ok: false, reason: 'missing_timestamp' };
        if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
            const num = Number(trimmed);
            if (!Number.isFinite(num) || num <= 0) return { ok: false, reason: 'invalid_timestamp' };
            tsMs = num > 1e12 ? num : num * 1000;
        } else {
            tsMs = Date.parse(trimmed);
        }
    }
    if (!Number.isFinite(tsMs) || tsMs <= 0) {
        return { ok: false, reason: 'invalid_timestamp' };
    }
    const skewSeconds = Math.abs(Math.floor((nowMs - tsMs) / 1000));
    if (skewSeconds > maxSkewSeconds) {
        return { ok: false, reason: 'stale_timestamp', skewSeconds };
    }
    return { ok: true, skewSeconds, timestampMs: tsMs };
}

/** Deterministic key hashed so attacker-controlled event IDs stay bounded. */
export function webhookIdempotencyKey(provider, eventId) {
    const cleanProvider = String(provider || 'webhook').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32) || 'webhook';
    const digest = createHash('sha256').update(`${cleanProvider}:${String(eventId || '').trim()}`).digest('hex').slice(0, 48);
    return `wh-evt:${cleanProvider}:${digest}`;
}

/**
 * Atomically claim an inbound webhook event_id using the existing durable
 * PostgreSQL `check_rate_limit_strict` RPC (limit 1 over ttlSeconds).
 *
 * Returns:
 *   { claimed: true, duplicate: false }                -> first delivery, proceed
 *   { claimed: false, duplicate: true }                -> replay, return 200 duplicate
 *   { claimed: false, duplicate: false, unavailable }  -> DB RPC error (caller decides 503 vs best-effort)
 */
export async function claimWebhookEventId(
    db,
    { provider, eventId, ttlSeconds = WEBHOOK_DEFAULT_IDEMPOTENCY_TTL_SECONDS } = {}
) {
    const cleanId = String(eventId || '').trim();
    if (!cleanId) return { claimed: true, duplicate: false, skipped: 'no_event_id' };
    if (!db || typeof db.rpc !== 'function') {
        return { claimed: false, duplicate: false, unavailable: true };
    }
    try {
        const key = webhookIdempotencyKey(provider, cleanId);
        const { data, error } = await db.rpc('check_rate_limit_strict', {
            p_key: key,
            p_limit: 1,
            p_window_seconds: ttlSeconds,
        });
        if (error) {
            return { claimed: false, duplicate: false, unavailable: true, error };
        }
        if (data === true) {
            return { claimed: true, duplicate: false };
        }
        if (data === false) {
            return { claimed: false, duplicate: true };
        }
        return { claimed: false, duplicate: false, unavailable: true };
    } catch (error) {
        return { claimed: false, duplicate: false, unavailable: true, error };
    }
}
