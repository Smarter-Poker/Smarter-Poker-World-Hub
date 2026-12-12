/**
 * Auth & 2FA Anomaly Detection -> Production Alerts (2026-12-12, security wave 3).
 *
 * Emits deduplicated Production Alerts (via fn_record_operational_alerts) for:
 *   1. Spikes in failed 2FA checks (Auth2faFailureSpike):
 *      >= 5 failed 2FA attempts on one account within 15 minutes.
 *   2. Bursts of "Sign Out Everywhere" presses (AuthSignOutEverywhereBurst):
 *      >= 3 presses on one account within 1 hour OR >= 5 across the platform
 *      within 15 minutes.
 *   3. One browser/device hitting multiple distinct accounts
 *      (AuthMultiAccountDeviceAnomaly): >= 3 distinct accounts signing in from
 *      the same device identifier within 1 hour.
 *
 * Strictly best-effort: never blocks authentication, never throws to callers,
 * and never places raw tokens, OTPs, device cookies, emails, or phones into
 * alerts.
 */
import { createHash } from 'node:crypto';
import { alertEventKey, recordOperationalAlerts } from '../operationalAlerts.mjs';

export const AUTH_ANOMALY_SOURCE = 'worldhub.auth-anomaly';
export const ALERT_2FA_FAILURE_SPIKE = 'Auth2faFailureSpike';
export const ALERT_SIGN_OUT_EVERYWHERE_BURST = 'AuthSignOutEverywhereBurst';
export const ALERT_MULTI_ACCOUNT_DEVICE = 'AuthMultiAccountDeviceAnomaly';

export const MFA_FAILURE_THRESHOLD = 5;
export const MFA_FAILURE_WINDOW_SECONDS = 900; // 15 minutes

export const SIGN_OUT_ACCOUNT_BURST_THRESHOLD = 3;
export const SIGN_OUT_ACCOUNT_WINDOW_SECONDS = 3600; // 1 hour
export const SIGN_OUT_GLOBAL_BURST_THRESHOLD = 5;
export const SIGN_OUT_GLOBAL_WINDOW_SECONDS = 900; // 15 minutes

export const MULTI_ACCOUNT_DEVICE_THRESHOLD = 3;
export const MULTI_ACCOUNT_DEVICE_WINDOW_MS = 3600 * 1000; // 1 hour

const MAX_TRACKED_KEYS = 2000;
const mfaFailureWindows = new Map();
const signOutAccountWindows = new Map();
const signOutGlobalWindow = [];
const deviceAccountWindows = new Map();

export function __resetAuthAnomalyStateForTests() {
    mfaFailureWindows.clear();
    signOutAccountWindows.clear();
    signOutGlobalWindow.length = 0;
    deviceAccountWindows.clear();
}

function shortHash(value) {
    return createHash('sha256').update(String(value || '')).digest('hex').slice(0, 16);
}

function hourBucket(nowMs) {
    return new Date(nowMs).toISOString().slice(0, 13); // YYYY-MM-DDTHH
}

function recordSlidingCount(map, key, windowMs, nowMs) {
    let list = map.get(key);
    if (!list) {
        if (map.size >= MAX_TRACKED_KEYS) map.delete(map.keys().next().value);
        list = [];
        map.set(key, list);
    }
    const cutoff = nowMs - windowMs;
    while (list.length && list[0] < cutoff) list.shift();
    list.push(nowMs);
    return list.length;
}

async function durableThresholdExceeded(db, key, limit, windowSeconds) {
    if (!db || typeof db.rpc !== 'function') return null;
    try {
        const { data, error } = await db.rpc('check_rate_limit_strict', {
            p_key: String(key).slice(0, 240),
            p_limit: limit,
            p_window_seconds: windowSeconds,
        });
        if (error) return null;
        // check_rate_limit_strict returns true for the first `limit` hits and
        // false once the count exceeds `limit`.
        return data === false;
    } catch {
        return null;
    }
}

async function emitBestEffort(events, recordAlerts = recordOperationalAlerts) {
    if (!events.length || typeof recordAlerts !== 'function') return { alerted: false, count: 0 };
    try {
        await recordAlerts(events);
        return { alerted: true, count: events.length };
    } catch (err) {
        console.warn('[auth-anomaly] alert could not be recorded:', String(err?.message || err).slice(0, 160));
        return { alerted: false, count: 0 };
    }
}

/**
 * Record one failed 2FA verification attempt and emit Auth2faFailureSpike
 * when the account hits >= MFA_FAILURE_THRESHOLD failures inside 15 minutes.
 */
export async function record2faFailureAndAlert({
    db = null,
    userId = '',
    method = 'unknown',
    route = 'unknown',
    now = Date.now(),
    recordAlerts = recordOperationalAlerts,
} = {}) {
    try {
        if (!userId) return { alerted: false, count: 0 };
        const userHash = shortHash(userId);
        const localCount = recordSlidingCount(
            mfaFailureWindows,
            userHash,
            MFA_FAILURE_WINDOW_SECONDS * 1000,
            now
        );
        const durableExceeded = await durableThresholdExceeded(
            db,
            `anom:2fa-fail:${userHash}`,
            MFA_FAILURE_THRESHOLD - 1,
            MFA_FAILURE_WINDOW_SECONDS
        );
        const spiked = durableExceeded === true || localCount >= MFA_FAILURE_THRESHOLD;
        if (!spiked) return { alerted: false, count: localCount };

        const bucket = hourBucket(now);
        const event = {
            source: AUTH_ANOMALY_SOURCE,
            event_key: alertEventKey({
                source: AUTH_ANOMALY_SOURCE,
                alertname: ALERT_2FA_FAILURE_SPIKE,
                user_hash: userHash,
                hour: bucket,
            }),
            alertname: ALERT_2FA_FAILURE_SPIKE,
            status: 'firing',
            severity: 'warning',
            payload: {
                summary: `Repeated failed 2FA checks detected for account ${userHash} via ${String(method).slice(0, 32)} on ${String(route).slice(0, 80)}`,
                user_hash: userHash,
                method: String(method || 'unknown').slice(0, 32),
                route: String(route || 'unknown').slice(0, 80),
                observed_failures: Math.max(localCount, MFA_FAILURE_THRESHOLD),
                window_seconds: MFA_FAILURE_WINDOW_SECONDS,
                next_step: 'Inspect account_security_events and rate-limit logs for brute-force or compromised-password activity.',
            },
        };
        const sent = await emitBestEffort([event], recordAlerts);
        return { alerted: sent.alerted, count: localCount, event };
    } catch {
        return { alerted: false, count: 0 };
    }
}

/**
 * Record one "Sign Out Everywhere" execution and alert on either a per-account
 * burst (>= 3/hour) or a platform-wide burst (>= 5/15m).
 */
export async function recordSignOutEverywhereAndAlert({
    db = null,
    userId = '',
    deviceLabel = 'unknown',
    now = Date.now(),
    recordAlerts = recordOperationalAlerts,
} = {}) {
    try {
        if (!userId) return { alerted: false, events: [] };
        const userHash = shortHash(userId);
        const accountCount = recordSlidingCount(
            signOutAccountWindows,
            userHash,
            SIGN_OUT_ACCOUNT_WINDOW_SECONDS * 1000,
            now
        );
        const globalCutoff = now - SIGN_OUT_GLOBAL_WINDOW_SECONDS * 1000;
        while (signOutGlobalWindow.length && signOutGlobalWindow[0] < globalCutoff) signOutGlobalWindow.shift();
        signOutGlobalWindow.push(now);
        const globalCount = signOutGlobalWindow.length;

        const [accountDurable, globalDurable] = await Promise.all([
            durableThresholdExceeded(db, `anom:soe:acct:${userHash}`, SIGN_OUT_ACCOUNT_BURST_THRESHOLD - 1, SIGN_OUT_ACCOUNT_WINDOW_SECONDS),
            durableThresholdExceeded(db, 'anom:soe:global', SIGN_OUT_GLOBAL_BURST_THRESHOLD - 1, SIGN_OUT_GLOBAL_WINDOW_SECONDS),
        ]);

        const bucket = hourBucket(now);
        const events = [];
        if (accountDurable === true || accountCount >= SIGN_OUT_ACCOUNT_BURST_THRESHOLD) {
            events.push({
                source: AUTH_ANOMALY_SOURCE,
                event_key: alertEventKey({
                    source: AUTH_ANOMALY_SOURCE,
                    alertname: ALERT_SIGN_OUT_EVERYWHERE_BURST,
                    scope: 'account',
                    user_hash: userHash,
                    hour: bucket,
                }),
                alertname: ALERT_SIGN_OUT_EVERYWHERE_BURST,
                status: 'firing',
                severity: 'warning',
                payload: {
                    summary: `Account ${userHash} triggered Sign Out Everywhere ${Math.max(accountCount, SIGN_OUT_ACCOUNT_BURST_THRESHOLD)}+ times in 1 hour`,
                    scope: 'account',
                    user_hash: userHash,
                    device_label: String(deviceLabel || 'unknown').slice(0, 80),
                    observed_presses: Math.max(accountCount, SIGN_OUT_ACCOUNT_BURST_THRESHOLD),
                    window_seconds: SIGN_OUT_ACCOUNT_WINDOW_SECONDS,
                    next_step: 'Verify whether the player is fighting an active session hijack or credential reuse.',
                },
            });
        }
        if (globalDurable === true || globalCount >= SIGN_OUT_GLOBAL_BURST_THRESHOLD) {
            events.push({
                source: AUTH_ANOMALY_SOURCE,
                event_key: alertEventKey({
                    source: AUTH_ANOMALY_SOURCE,
                    alertname: ALERT_SIGN_OUT_EVERYWHERE_BURST,
                    scope: 'global',
                    hour: bucket,
                }),
                alertname: ALERT_SIGN_OUT_EVERYWHERE_BURST,
                status: 'firing',
                severity: 'critical',
                payload: {
                    summary: `Platform-wide burst of Sign Out Everywhere presses (${Math.max(globalCount, SIGN_OUT_GLOBAL_BURST_THRESHOLD)}+ in 15m)`,
                    scope: 'global',
                    observed_presses: Math.max(globalCount, SIGN_OUT_GLOBAL_BURST_THRESHOLD),
                    window_seconds: SIGN_OUT_GLOBAL_WINDOW_SECONDS,
                    next_step: 'Investigate potential credential-stuffing wave or spurious new-sign-in notices immediately.',
                },
            });
        }
        if (!events.length) return { alerted: false, events: [] };
        const sent = await emitBestEffort(events, recordAlerts);
        return { alerted: sent.alerted, events };
    } catch {
        return { alerted: false, events: [] };
    }
}

/**
 * Track distinct accounts signing in from one device cookie (hashed; raw cookie
 * is never stored or logged) and alert when >= 3 distinct accounts share one
 * device inside 1 hour.
 */
export async function recordDeviceAccountSightingAndAlert({
    rawDeviceId = '',
    userId = '',
    deviceLabel = 'unknown',
    now = Date.now(),
    recordAlerts = recordOperationalAlerts,
} = {}) {
    try {
        if (!rawDeviceId || !userId) return { alerted: false, distinctAccounts: 0 };
        const deviceHash = shortHash(`dev:${rawDeviceId}`);
        const userHash = shortHash(userId);

        let seenMap = deviceAccountWindows.get(deviceHash);
        if (!seenMap) {
            if (deviceAccountWindows.size >= MAX_TRACKED_KEYS) {
                deviceAccountWindows.delete(deviceAccountWindows.keys().next().value);
            }
            seenMap = new Map();
            deviceAccountWindows.set(deviceHash, seenMap);
        }
        const cutoff = now - MULTI_ACCOUNT_DEVICE_WINDOW_MS;
        for (const [uid, ts] of seenMap) {
            if (ts < cutoff) seenMap.delete(uid);
        }
        seenMap.set(userHash, now);

        const distinctAccounts = seenMap.size;
        if (distinctAccounts < MULTI_ACCOUNT_DEVICE_THRESHOLD) {
            return { alerted: false, distinctAccounts };
        }

        const bucket = hourBucket(now);
        const event = {
            source: AUTH_ANOMALY_SOURCE,
            event_key: alertEventKey({
                source: AUTH_ANOMALY_SOURCE,
                alertname: ALERT_MULTI_ACCOUNT_DEVICE,
                device_hash: deviceHash,
                hour: bucket,
            }),
            alertname: ALERT_MULTI_ACCOUNT_DEVICE,
            status: 'firing',
            severity: 'warning',
            payload: {
                summary: `Single browser/device (${deviceHash}) signed into ${distinctAccounts} distinct accounts within 1 hour`,
                device_hash: deviceHash,
                device_label: String(deviceLabel || 'unknown').slice(0, 80),
                distinct_account_count: distinctAccounts,
                window_seconds: Math.round(MULTI_ACCOUNT_DEVICE_WINDOW_MS / 1000),
                next_step: 'Check for credential stuffing, account sharing, or multi-accounting abuse on this device fingerprint.',
            },
        };
        const sent = await emitBestEffort([event], recordAlerts);
        return { alerted: sent.alerted, distinctAccounts, event };
    } catch {
        return { alerted: false, distinctAccounts: 0 };
    }
}
