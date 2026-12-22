/**
 * Authoritative Supabase Realtime Self-Recovery, Wake/Network-Handoff & Proactive Auth Engine
 *
 * Hardens live wallet, profile, Diamond, VIP, and Bankroll Realtime subscriptions:
 *   1. Self-recovery on `CHANNEL_ERROR`, `TIMED_OUT`, and unexpected `CLOSED` with
 *      bounded exponential backoff (no permanent retry death cap).
 *   2. Clean channel retirement before replacement (`retiringSet` + `removeChannel`)
 *      preventing Supabase SDK duplicate-join races and recursive close loops.
 *   3. Background & offline retry gating: pauses retry timers while
 *      `document.visibilityState === 'hidden'` or `navigator.onLine === false`.
 *   4. Wake & network-handoff recovery on `visibilitychange`, `online`, `pageshow`,
 *      and `navigator.connection?.addEventListener('change', ...)`.
 *   5. Proactive JWT expiry check (`exp - now < 30s`) refreshing auth via
 *      `supabase.auth.getSession()` -> `supabase.realtime.setAuth(token)` before
 *      private channel join or post-sleep rejoin.
 */

import { decodeJwtExpMs, readStoredSessionToken } from './supabaseBrowserResilience.mjs';

export const PROACTIVE_JWT_REFRESH_MARGIN_MS = 30_000;
export const DEFAULT_BACKOFF_BASE_MS = 1_000;
export const DEFAULT_BACKOFF_MAX_MS = 30_000;

const inflightAuthRefreshes = new WeakMap();

/**
 * Computes bounded exponential backoff delay in milliseconds with optional jitter
 * and ZERO permanent retry death cap (clamps exponent so long outages keep polling
 * at `maxDelayMs` until network/service recovers).
 */
export function computeBoundedBackoffMs(
    attempt,
    {
        baseDelayMs = DEFAULT_BACKOFF_BASE_MS,
        maxDelayMs = DEFAULT_BACKOFF_MAX_MS,
        jitterRatio = 0.2,
        random = Math.random,
    } = {}
) {
    const safeAttempt = Math.max(0, Number.isFinite(attempt) ? Math.floor(attempt) : 0);
    const exponent = Math.min(safeAttempt, 10);
    const raw = Math.min(maxDelayMs, baseDelayMs * 2 ** exponent);
    if (!jitterRatio || jitterRatio <= 0) return Math.round(raw);
    const spread = raw * Math.min(0.5, jitterRatio);
    const rand = typeof random === 'function' ? random() : 0.5;
    const jitter = (rand * 2 - 1) * spread;
    return Math.max(100, Math.min(maxDelayMs, Math.round(raw + jitter)));
}

/**
 * Proactively checks the active/stored JWT expiry (`exp - now < 30s`).
 * When within 30s of expiry (or missing/expired), refreshes session via
 * `supabase.auth.getSession()` and pushes the token to `supabase.realtime.setAuth(token)`
 * BEFORE opening or rejoining a private Realtime channel.
 */
export async function ensureFreshRealtimeAuth(
    supabase,
    {
        thresholdMs = PROACTIVE_JWT_REFRESH_MARGIN_MS,
        now = () => Date.now(),
        storage,
    } = {}
) {
    if (!supabase || typeof supabase !== 'object') return null;

    const currentNow = now();
    const stored = readStoredSessionToken({ storage });
    const currentRealtimeToken =
        typeof supabase.realtime?.accessToken === 'string' && supabase.realtime.accessToken
            ? supabase.realtime.accessToken
            : null;
    const candidateToken = stored?.accessToken || currentRealtimeToken;
    const candidateExpMs =
        stored?.accessToken === candidateToken && Number.isFinite(stored?.expiresAtMs)
            ? stored.expiresAtMs
            : decodeJwtExpMs(candidateToken);

    if (candidateToken && Number.isFinite(candidateExpMs) && candidateExpMs - currentNow >= thresholdMs) {
        if (currentRealtimeToken !== candidateToken && typeof supabase.realtime?.setAuth === 'function') {
            try {
                await Promise.resolve(supabase.realtime.setAuth(candidateToken));
            } catch {
                /* best effort realtime auth sync */
            }
        }
        return candidateToken;
    }

    if (typeof supabase.auth?.getSession !== 'function') {
        return candidateToken || null;
    }

    let pending = inflightAuthRefreshes.get(supabase);
    if (!pending) {
        pending = (async () => {
            try {
                const res = await supabase.auth.getSession();
                const freshToken = res?.data?.session?.access_token || null;
                if (freshToken && typeof supabase.realtime?.setAuth === 'function') {
                    await Promise.resolve(supabase.realtime.setAuth(freshToken));
                }
                return freshToken;
            } catch {
                return candidateToken || null;
            } finally {
                inflightAuthRefreshes.delete(supabase);
            }
        })();
        inflightAuthRefreshes.set(supabase, pending);
    }
    return pending;
}

function makeInstanceSuffix(random = Math.random) {
    return Math.floor(random() * 0xffffff)
        .toString(36)
        .padStart(5, '0')
        .slice(0, 6);
}

/**
 * Subscribes a Supabase Realtime channel with full self-recovery, channel retirement,
 * hidden/offline backoff gating, wake/network-handoff recovery, and proactive 30s JWT refresh.
 */
export function subscribeResilientRealtimeChannel({
    supabase,
    createChannel,
    onReconnect,
    onStatus,
    isPrivate = true,
    baseDelayMs = DEFAULT_BACKOFF_BASE_MS,
    maxDelayMs = DEFAULT_BACKOFF_MAX_MS,
    jitterRatio = 0.2,
    jwtMarginMs = PROACTIVE_JWT_REFRESH_MARGIN_MS,
    storage,
    win,
    doc,
    nav,
    now = () => Date.now(),
    random = Math.random,
    setTimer = (fn, ms) => setTimeout(fn, ms),
    clearTimer = (id) => clearTimeout(id),
} = {}) {
    if (!supabase || typeof supabase.channel !== 'function' || typeof createChannel !== 'function') {
        return {
            dispose: () => {},
            reconnectNow: () => Promise.resolve(false),
            getStatus: () => 'idle',
            getAttempt: () => 0,
        };
    }

    const targetWin = win !== undefined ? win : typeof window !== 'undefined' ? window : null;
    const targetDoc = doc !== undefined ? doc : typeof document !== 'undefined' ? document : null;
    const targetNav = nav !== undefined ? nav : typeof navigator !== 'undefined' ? navigator : null;
    const connection = targetNav?.connection || targetNav?.mozConnection || targetNav?.webkitConnection || null;

    let disposed = false;
    let activeChannel = null;
    let activeStatus = 'connecting';
    let retryAttempt = 0;
    let retryTimer = null;
    let connectGeneration = 0;
    let hasSubscribedOnce = false;
    let wasDisconnected = false;
    let deferredWhileHiddenOrOffline = false;
    const retiringChannels = new WeakSet();

    const isHidden = () => Boolean(targetDoc && targetDoc.visibilityState === 'hidden');
    const isOffline = () => Boolean(targetNav && targetNav.onLine === false);

    const clearPendingRetry = () => {
        if (retryTimer !== null) {
            clearTimer(retryTimer);
            retryTimer = null;
        }
    };

    const retireChannel = (ch) => {
        if (!ch || typeof ch !== 'object') return;
        retiringChannels.add(ch);
        if (activeChannel === ch) {
            activeChannel = null;
        }
        try {
            if (typeof supabase.removeChannel === 'function') {
                void Promise.resolve(supabase.removeChannel(ch)).catch(() => {});
            } else if (typeof ch.unsubscribe === 'function') {
                void Promise.resolve(ch.unsubscribe()).catch(() => {});
            }
        } catch {
            /* best effort channel retirement */
        }
    };

    const scheduleReconnect = (reason) => {
        if (disposed) return;
        wasDisconnected = true;
        clearPendingRetry();

        if (isHidden() || isOffline()) {
            deferredWhileHiddenOrOffline = true;
            activeStatus = 'deferred';
            return;
        }

        const attempt = retryAttempt++;
        const delay = computeBoundedBackoffMs(attempt, {
            baseDelayMs,
            maxDelayMs,
            jitterRatio,
            random,
        });
        activeStatus = 'reconnecting';
        retryTimer = setTimer(() => {
            retryTimer = null;
            if (disposed) return;
            if (isHidden() || isOffline()) {
                deferredWhileHiddenOrOffline = true;
                activeStatus = 'deferred';
                return;
            }
            void openFreshChannel(reason || 'backoff_retry');
        }, delay);
    };

    const openFreshChannel = async (reason = 'initial') => {
        if (disposed) return false;
        clearPendingRetry();

        const myGen = ++connectGeneration;
        // Retire any previous/failed channel instance BEFORE creating replacement
        // to avoid Supabase SDK duplicate-topic races.
        if (activeChannel) {
            retireChannel(activeChannel);
        }

        if (isPrivate) {
            await ensureFreshRealtimeAuth(supabase, {
                thresholdMs: jwtMarginMs,
                now,
                storage,
            });
            if (disposed || connectGeneration !== myGen) return false;
        }

        const suffix = makeInstanceSuffix(random);
        let ch = null;
        try {
            ch = createChannel(suffix);
        } catch {
            scheduleReconnect('create_failed');
            return false;
        }
        if (!ch || disposed || connectGeneration !== myGen) {
            if (ch) retireChannel(ch);
            return false;
        }

        activeChannel = ch;
        activeStatus = 'connecting';

        try {
            ch.subscribe((status, err) => {
                if (disposed || retiringChannels.has(ch) || activeChannel !== ch) {
                    return;
                }
                try {
                    onStatus?.(status, err);
                } catch {
                    /* observer error isolation */
                }

                if (status === 'SUBSCRIBED') {
                    const shouldReconcile = wasDisconnected || (hasSubscribedOnce && reason !== 'initial');
                    hasSubscribedOnce = true;
                    wasDisconnected = false;
                    deferredWhileHiddenOrOffline = false;
                    retryAttempt = 0;
                    activeStatus = 'SUBSCRIBED';
                    if (shouldReconcile) {
                        try {
                            onReconnect?.({ reason, status });
                        } catch {
                            /* callback isolation */
                        }
                    }
                    return;
                }

                if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
                    activeStatus = status;
                    retireChannel(ch);
                    scheduleReconnect(status.toLowerCase());
                }
            });
        } catch {
            retireChannel(ch);
            scheduleReconnect('subscribe_throw');
            return false;
        }

        return true;
    };

    const handleWakeOrNetworkChange = async (reason) => {
        if (disposed) return false;
        if (isHidden() || isOffline()) {
            deferredWhileHiddenOrOffline = true;
            clearPendingRetry();
            return false;
        }

        if (isPrivate) {
            await ensureFreshRealtimeAuth(supabase, {
                thresholdMs: jwtMarginMs,
                now,
                storage,
            });
            if (disposed) return false;
        }

        const channelUnhealthy =
            !activeChannel ||
            activeStatus !== 'SUBSCRIBED' ||
            wasDisconnected ||
            deferredWhileHiddenOrOffline ||
            activeChannel.state === 'closed' ||
            activeChannel.state === 'errored';

        // On network interface handoff (`connection_change`, e.g. Wi-Fi <-> cellular)
        // or when returning `online`, dead half-open TCP sockets frequently report
        // stale 'joined' state until ping timeout. Always replace cleanly on network handoff
        // or whenever unhealthy.
        if (channelUnhealthy || reason === 'connection_change' || reason === 'online') {
            retryAttempt = 0;
            wasDisconnected = true;
            deferredWhileHiddenOrOffline = false;
            return openFreshChannel(reason);
        }

        // Healthy channel returning from background sleep (`visibilitychange` / `pageshow`):
        // reconcile missed rows immediately while keeping the live subscription.
        if (reason === 'visibilitychange' || reason === 'pageshow_persisted') {
            try {
                onReconnect?.({ reason, status: activeStatus });
            } catch {
                /* callback isolation */
            }
        }
        return true;
    };

    const onVisibilityChange = () => {
        if (disposed) return;
        if (isHidden()) {
            if (retryTimer !== null) {
                clearPendingRetry();
                deferredWhileHiddenOrOffline = true;
            }
            return;
        }
        void handleWakeOrNetworkChange('visibilitychange');
    };

    const onOnline = () => {
        void handleWakeOrNetworkChange('online');
    };

    const onPageShow = (event) => {
        if (event?.persisted || wasDisconnected || deferredWhileHiddenOrOffline || activeStatus !== 'SUBSCRIBED') {
            void handleWakeOrNetworkChange(event?.persisted ? 'pageshow_persisted' : 'pageshow');
        }
    };

    const onConnectionChange = () => {
        void handleWakeOrNetworkChange('connection_change');
    };

    if (targetDoc && typeof targetDoc.addEventListener === 'function') {
        targetDoc.addEventListener('visibilitychange', onVisibilityChange);
    }
    if (targetWin && typeof targetWin.addEventListener === 'function') {
        targetWin.addEventListener('online', onOnline);
        targetWin.addEventListener('pageshow', onPageShow);
    }
    if (connection && typeof connection.addEventListener === 'function') {
        connection.addEventListener('change', onConnectionChange);
    }

    if (isOffline()) {
        deferredWhileHiddenOrOffline = true;
        wasDisconnected = true;
        activeStatus = 'deferred';
    } else {
        void openFreshChannel('initial');
    }

    const dispose = () => {
        if (disposed) return;
        disposed = true;
        connectGeneration += 1;
        clearPendingRetry();
        if (targetDoc && typeof targetDoc.removeEventListener === 'function') {
            targetDoc.removeEventListener('visibilitychange', onVisibilityChange);
        }
        if (targetWin && typeof targetWin.removeEventListener === 'function') {
            targetWin.removeEventListener('online', onOnline);
            targetWin.removeEventListener('pageshow', onPageShow);
        }
        if (connection && typeof connection.removeEventListener === 'function') {
            connection.removeEventListener('change', onConnectionChange);
        }
        if (activeChannel) {
            retireChannel(activeChannel);
        }
    };

    return {
        dispose,
        reconnectNow: (reason = 'manual') => handleWakeOrNetworkChange(reason),
        getStatus: () => activeStatus,
        getAttempt: () => retryAttempt,
    };
}
