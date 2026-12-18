/**
 * Authoritative Browser Supabase Resilience Helpers:
 *   1. Lock-free `accessToken` fast-path reader for `smarter-poker-auth`
 *      eliminating cross-tab / HubFrame `navigator.locks` contention while
 *      keeping `supabase.auth.*` (`autoRefreshToken`, sign-in, sign-out,
 *      OAuth callback, `onAuthStateChange`) 100% intact.
 *   2. Single bounded 300ms wakeup retry strictly for idempotent `GET`/`HEAD`
 *      requests failing with transient `TypeError: Load failed` /
 *      `Failed to fetch` within 5s of returning from background
 *      (`visibilitychange` -> `visible`, `pageshow`, `online`).
 *      NEVER retries `POST`, `PATCH`, `PUT`, or `DELETE`.
 */

export const AUTH_STORAGE_KEY = 'smarter-poker-auth';
export const REQUEST_TOKEN_MARGIN_MS = 60_000;
export const WAKEUP_RETRY_WINDOW_MS = 5_000;
export const WAKEUP_RETRY_DELAY_MS = 300;

/**
 * Decode a JWT's `exp` claim into epoch milliseconds without throwing.
 */
export function decodeJwtExpMs(token) {
    if (typeof token !== 'string' || !token) return null;
    try {
        const parts = token.split('.');
        if (parts.length !== 3) return null;
        const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
        const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
        const json =
            typeof atob === 'function'
                ? atob(padded)
                : typeof Buffer !== 'undefined'
                  ? Buffer.from(padded, 'base64').toString('utf8')
                  : null;
        if (!json) return null;
        const payload = JSON.parse(json);
        return typeof payload?.exp === 'number' && Number.isFinite(payload.exp) && payload.exp > 0
            ? payload.exp * 1000
            : null;
    } catch {
        return null;
    }
}

function resolveDefaultStorage() {
    if (typeof window === 'undefined') return null;
    try {
        return window.localStorage || null;
    } catch {
        return null;
    }
}

/**
 * Lock-free synchronous read of the stored Supabase session access token and
 * its expiry timestamp in milliseconds.
 */
export function readStoredSessionToken({ storage, storageKey = AUTH_STORAGE_KEY } = {}) {
    const store = storage !== undefined ? storage : resolveDefaultStorage();
    if (!store || typeof store.getItem !== 'function') return null;
    try {
        const raw = store.getItem(storageKey);
        if (!raw || typeof raw !== 'string') return null;
        const parsed = JSON.parse(raw);
        const accessToken =
            typeof parsed?.access_token === 'string' && parsed.access_token.trim()
                ? parsed.access_token.trim()
                : null;
        if (!accessToken) return null;

        let expiresAtMs = null;
        if (typeof parsed?.expires_at === 'number' && Number.isFinite(parsed.expires_at) && parsed.expires_at > 0) {
            expiresAtMs = parsed.expires_at > 1e12 ? parsed.expires_at : parsed.expires_at * 1000;
        } else {
            expiresAtMs = decodeJwtExpMs(accessToken);
        }
        if (!Number.isFinite(expiresAtMs) || expiresAtMs <= 0) return null;
        return { accessToken, expiresAtMs };
    } catch {
        return null;
    }
}

/**
 * Attaches a post-construction `accessToken` fast-path callback to a Supabase
 * client instance.
 *
 * Why post-construction: passing `accessToken` in `createClient(..., { accessToken })`
 * replaces `client.auth` with a throwing Proxy. Assigning `client.accessToken`
 * after construction leaves `client.auth.*` 100% intact while `_getSessionToken()`
 * consults `this.accessToken()` before `this.auth.getSession()`, bypassing the
 * exclusive cross-tab `lock:smarter-poker-auth` Web Lock whenever a valid token
 * (`expiresAtMs - now >= 60_000`) is already in `localStorage`.
 */
export function attachLockFreeAccessToken(
    client,
    {
        storage,
        storageKey = AUTH_STORAGE_KEY,
        marginMs = REQUEST_TOKEN_MARGIN_MS,
        now = () => Date.now(),
        isBrowser,
    } = {}
) {
    if (!client || typeof client !== 'object') {
        return { requestAccessToken: async () => null, markRealtimeSignedOut: () => {} };
    }

    const browserEnv = isBrowser !== undefined ? Boolean(isBrowser) : typeof window !== 'undefined';
    let explicitlySignedOut = false;
    let signedOutAccessToken = null;

    const markRealtimeSignedOut = () => {
        signedOutAccessToken = readStoredSessionToken({ storage, storageKey })?.accessToken ?? null;
        explicitlySignedOut = true;
        try {
            if (typeof client.realtime?.setAuth === 'function') {
                void Promise.resolve(client.realtime.setAuth(null)).catch(() => {});
            }
        } catch {
            /* best-effort realtime token clear */
        }
        try {
            if (typeof client.removeAllChannels === 'function') {
                void Promise.resolve(client.removeAllChannels()).catch(() => {});
            }
        } catch {
            /* best-effort channel teardown */
        }
    };

    const requestAccessToken = async () => {
        const stored = readStoredSessionToken({ storage, storageKey });
        const currentNow = now();

        if (explicitlySignedOut) {
            const isFreshNewToken =
                Boolean(stored?.accessToken) &&
                stored.accessToken !== signedOutAccessToken &&
                stored.expiresAtMs - currentNow >= marginMs;
            if (!isFreshNewToken) {
                return null;
            }
            explicitlySignedOut = false;
            signedOutAccessToken = null;
            return stored.accessToken;
        }

        if (stored && stored.expiresAtMs - currentNow >= marginMs) {
            return stored.accessToken;
        }

        if (typeof client.auth?.getSession !== 'function') {
            return null;
        }

        const { data } = await client.auth.getSession();
        return data?.session?.access_token ?? null;
    };

    client.accessToken = requestAccessToken;
    client.__markRealtimeSignedOut = markRealtimeSignedOut;

    if (browserEnv && typeof client.auth?.onAuthStateChange === 'function') {
        try {
            client.auth.onAuthStateChange((event, session) => {
                if (event === 'SIGNED_OUT') {
                    markRealtimeSignedOut();
                    return;
                }
                if (!session?.access_token) {
                    if (event === 'INITIAL_SESSION' && typeof client.realtime?.setAuth === 'function') {
                        void Promise.resolve(client.realtime.setAuth(null)).catch(() => {});
                    }
                    return;
                }
                if (
                    (event === 'INITIAL_SESSION' || event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') &&
                    session.access_token
                ) {
                    if (
                        explicitlySignedOut &&
                        signedOutAccessToken &&
                        session.access_token === signedOutAccessToken
                    ) {
                        return;
                    }
                    explicitlySignedOut = false;
                    signedOutAccessToken = null;
                    if (typeof client.realtime?.setAuth === 'function') {
                        void Promise.resolve(client.realtime.setAuth(session.access_token)).catch(() => {});
                    }
                }
            });

            const initialStored = readStoredSessionToken({ storage, storageKey });
            if (
                initialStored &&
                initialStored.expiresAtMs - now() >= marginMs &&
                typeof client.realtime?.setAuth === 'function'
            ) {
                void Promise.resolve(client.realtime.setAuth(initialStored.accessToken)).catch(() => {});
            }
        } catch {
            /* ignore in restricted browser environments */
        }
    }

    return { requestAccessToken, markRealtimeSignedOut };
}

export function isTransientWakeupFetchError(err) {
    if (!err || typeof err !== 'object') return false;
    if (err.name === 'AbortError' || err.code === 'ABORT_ERR') return false;
    const isTypeErr = err instanceof TypeError || err.name === 'TypeError';
    if (!isTypeErr) return false;
    const message = String(err.message || '');
    return /Load failed|Failed to fetch|NetworkError when attempting to fetch resource|The network connection was lost/i.test(
        message
    );
}

function resolveRequestMethod(input, init) {
    const raw =
        init?.method ??
        (typeof Request !== 'undefined' && input instanceof Request ? input.method : undefined) ??
        'GET';
    return String(raw).trim().toUpperCase();
}

function resolveRequestSignal(input, init) {
    return (
        init?.signal ??
        (typeof Request !== 'undefined' && input instanceof Request ? input.signal : undefined)
    );
}

function waitDelayWithSignal(ms, signal) {
    return new Promise((resolve, reject) => {
        if (signal?.aborted) {
            reject(signal.reason || new DOMException('The operation was aborted.', 'AbortError'));
            return;
        }
        let onAbort = null;
        const timer = setTimeout(() => {
            if (onAbort && signal) signal.removeEventListener('abort', onAbort);
            resolve();
        }, ms);
        if (signal && typeof signal.addEventListener === 'function') {
            onAbort = () => {
                clearTimeout(timer);
                reject(signal.reason || new DOMException('The operation was aborted.', 'AbortError'));
            };
            signal.addEventListener('abort', onAbort, { once: true });
        }
    });
}

/**
 * Wraps `fetch` with a single bounded 300ms retry strictly for idempotent
 * `GET` / `HEAD` requests that fail with `TypeError: Load failed` /
 * `Failed to fetch` within 5s of returning from background (`visibilitychange`
 * -> `visible`, `pageshow`, or `online`).
 *
 * NEVER retries `POST`, `PATCH`, `PUT`, or `DELETE`.
 */
export function createWakeupResilientFetch({
    baseFetch,
    now = () => Date.now(),
    retryWindowMs = WAKEUP_RETRY_WINDOW_MS,
    retryDelayMs = WAKEUP_RETRY_DELAY_MS,
    sleep,
    win,
    doc,
} = {}) {
    const getFetch = () => baseFetch || globalThis.fetch;
    const targetWin = win !== undefined ? win : typeof window !== 'undefined' ? window : null;
    const targetDoc = doc !== undefined ? doc : typeof document !== 'undefined' ? document : null;

    let lastWakeupAt = 0;
    const noteWakeup = (ts = now()) => {
        if (Number.isFinite(ts)) {
            lastWakeupAt = ts;
        }
    };

    const onOnline = () => noteWakeup();
    const onPageShow = () => noteWakeup();
    const onVisibilityChange = () => {
        if (!targetDoc || targetDoc.visibilityState === 'visible') {
            noteWakeup();
        }
    };

    if (targetWin && typeof targetWin.addEventListener === 'function') {
        targetWin.addEventListener('online', onOnline);
        targetWin.addEventListener('pageshow', onPageShow);
    }
    if (targetDoc && typeof targetDoc.addEventListener === 'function') {
        targetDoc.addEventListener('visibilitychange', onVisibilityChange);
    }

    const detach = () => {
        if (targetWin && typeof targetWin.removeEventListener === 'function') {
            targetWin.removeEventListener('online', onOnline);
            targetWin.removeEventListener('pageshow', onPageShow);
        }
        if (targetDoc && typeof targetDoc.removeEventListener === 'function') {
            targetDoc.removeEventListener('visibilitychange', onVisibilityChange);
        }
    };

    async function wakeupResilientFetch(input, init) {
        const fn = getFetch();
        const method = resolveRequestMethod(input, init);
        const signal = resolveRequestSignal(input, init);
        try {
            return await fn(input, init);
        } catch (err) {
            if (method !== 'GET' && method !== 'HEAD') {
                throw err;
            }
            if (signal?.aborted || !isTransientWakeupFetchError(err)) {
                throw err;
            }
            const elapsed = now() - lastWakeupAt;
            if (!(lastWakeupAt > 0 && elapsed >= 0 && elapsed <= retryWindowMs)) {
                throw err;
            }
            if (typeof sleep === 'function') {
                await sleep(retryDelayMs, signal);
            } else {
                await waitDelayWithSignal(retryDelayMs, signal);
            }
            if (signal?.aborted) {
                throw signal.reason || new DOMException('The operation was aborted.', 'AbortError');
            }
            return await fn(input, init);
        }
    }

    wakeupResilientFetch.noteWakeup = noteWakeup;
    wakeupResilientFetch.getLastWakeupAt = () => lastWakeupAt;
    wakeupResilientFetch.detach = detach;
    return wakeupResilientFetch;
}
