/**
 * push-client.js -- BROWSER ONLY. Push enrollment for smarter.poker.
 *
 * Flow: permission -> VAPID key -> SW ready -> subscribe -> persist to server.
 *
 * ---------------------------------------------------------------------------
 * HARDENING -- every line below exists because of a real failure. Do not
 * "simplify" this file.
 * ---------------------------------------------------------------------------
 *
 * 1. withTimeout() wraps EVERY await. iOS can wedge pushManager.subscribe()
 *    indefinitely with no error and no rejection. Without per-step timeouts the
 *    "Enabling..." spinner hangs forever and the user concludes push is broken.
 *
 * 2. Notification.requestPermission() is called FIRST, before any network
 *    fetch. iOS only honours the permission prompt while the originating user
 *    tap gesture is still active. Fetching the VAPID key first can exhaust that
 *    gesture window on a slow connection, and the OS prompt then never appears
 *    at all -- silently.
 *
 * 3. applicationServerKeyMatches() detects an existing subscription created
 *    with a different VAPID key and re-subscribes instead of leaving a
 *    subscription that will 403 on every send.
 *
 * 4. One automatic retry: if subscribe() fails, the stale subscription is
 *    force-dropped and the subscribe is attempted once more.
 */

import { getAccessToken } from './authUtils';

/**
 * AUTH NOTE: smarter.poker API routes authenticate with a Bearer JWT pulled
 * from the `smarter-poker-auth` localStorage key -- NOT with cookies. Every
 * authenticated fetch in this file must carry that header or it 401s.
 */
function authHeaders(extra) {
    const token = getAccessToken();
    return {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(extra || {}),
    };
}

const T = {
    permission: 90_000, // a human needs time to read the OS dialog
    vapid: 10_000,
    register: 10_000,
    // Raised from 30s on 2026-08-29, measured. `install` on this worker
    // precaches the whole manifest atomically before it can activate, and a
    // first-ever registration on production took about 55 SECONDS on a fast
    // desktop connection. Under 30s the wait expired while the worker was
    // still legitimately installing, `reg.active` was still null, and the user
    // was told the worker "did not start" — for a worker that was starting
    // fine. The precache is much lighter now (see workboxOptions in
    // next.config.js) but a cold phone on cellular is not, and the cost of
    // being wrong in this direction is a false error on somebody who is in the
    // middle of saying yes. Club Arena's copy of this client carries the same
    // 90s for the same reason; the two share one subscription and must not
    // disagree about when to give up.
    ready: 90_000,
    getSubscription: 8_000,
    subscribe: 20_000,
    save: 10_000,
};

function withTimeout(promise, ms, label) {
    return Promise.race([
        Promise.resolve(promise),
        new Promise((_, reject) =>
            setTimeout(() => reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s`)), ms)
        ),
    ]);
}

export function isWebPushSupported() {
    if (typeof window === 'undefined') return false;
    return (
        'serviceWorker' in navigator &&
        'PushManager' in window &&
        'Notification' in window
    );
}

export function notificationPermission() {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
}

/**
 * iOS only exposes the Push API inside an installed PWA (Add to Home Screen).
 * In a plain Safari tab isWebPushSupported() is false, and the honest answer to
 * the user is "install the app first", not "something went wrong".
 */
export function isIosStandalonePwa() {
    if (typeof window === 'undefined') return false;
    return window.navigator.standalone === true ||
        window.matchMedia?.('(display-mode: standalone)')?.matches === true;
}

export function isIos() {
    if (typeof window === 'undefined') return false;
    return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const raw = window.atob(base64);
    const output = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; ++i) output[i] = raw.charCodeAt(i);
    return output;
}

function bufferToBase64Url(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
    return window.btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** True when an existing subscription was created with the VAPID key we now use. */
function applicationServerKeyMatches(subscription, vapidKey) {
    try {
        const existing = subscription?.options?.applicationServerKey;
        if (!existing) return true; // cannot tell -- assume fine rather than churn
        return bufferToBase64Url(existing) === vapidKey;
    } catch {
        return true;
    }
}

/**
 * A STABLE ID FOR THIS BROWSER PROFILE (Dan 2026-08-30).
 *
 * The endpoint is not stable — a service-worker reinstall, cleared site data or
 * a PWA re-add makes the browser mint a fresh one — and `user_agent` is not
 * unique, because two identical iPhones on one account produce byte-identical
 * strings. So neither can be the key for "retire the endpoint this one
 * replaces", and without a key, superseded rows accumulate: measured on
 * 2026-08-29, one account held eleven active subscriptions of which nine were
 * redundant, and a single seat offer was delivered to the same iPhone twice.
 *
 * `replacesEndpoint` already covers the case where the client still remembers
 * what it is replacing. This covers the case where it does not.
 *
 * Random, not derived. It is deliberately NOT a fingerprint — no user agent, no
 * screen size, nothing about the machine. It identifies a browser profile to
 * itself and to nothing else, and clearing site data legitimately produces a
 * new one (that browser genuinely cannot be reached at the old endpoint any
 * more, so the server retiring it is correct).
 *
 * Returns null rather than throwing when storage is unavailable — private
 * windows and locked-down browsers throw on localStorage access. A missing
 * device id costs a duplicate banner; a thrown one would cost the whole
 * subscription, which is far worse.
 */
const DEVICE_ID_KEY = 'smarter-poker-push-device-id';

function deviceId() {
    try {
        const existing = window.localStorage.getItem(DEVICE_ID_KEY);
        if (existing && /^[a-z0-9-]{8,64}$/i.test(existing)) return existing;

        const fresh =
            typeof crypto !== 'undefined' && crypto.randomUUID
                ? crypto.randomUUID()
                : `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
        window.localStorage.setItem(DEVICE_ID_KEY, fresh);
        return fresh;
    } catch {
        return null;
    }
}

function deviceLabel() {
    const ua = navigator.userAgent || '';
    if (/iPhone/.test(ua)) return 'iPhone';
    if (/iPad/.test(ua)) return 'iPad';
    if (/Android/.test(ua)) return 'Android';
    if (/Macintosh/.test(ua)) return 'Mac';
    if (/Windows/.test(ua)) return 'Windows';
    return 'Browser';
}

async function fetchVapidKey() {
    const res = await withTimeout(
        fetch('/api/push/vapid-public-key'),
        T.vapid,
        'VAPID key fetch'
    );
    if (!res.ok) {
        if (res.status === 503) throw new Error('Push is not configured on this deployment yet.');
        throw new Error(`Could not load the push key (${res.status})`);
    }
    const json = await res.json();
    if (!json?.key) throw new Error('Push key response was empty');
    return json.key;
}

/**
 * Resolve once THIS registration has an active worker.
 *
 * Deliberately not `navigator.serviceWorker.ready`: that resolves only when a
 * worker is active AND CONTROLLING the current page. On the very first launch
 * of a freshly installed PWA the page is loaded before any worker controls it,
 * so `ready` waits on control we do not need — `pushManager.subscribe()` only
 * needs an ACTIVE registration.
 */
function waitForActiveWorker(reg, ms) {
    if (reg?.active) return Promise.resolve(reg);
    const pending = reg?.installing || reg?.waiting;
    if (!pending) return Promise.resolve(reg);

    return new Promise((resolve) => {
        let settled = false;
        const finish = () => {
            if (settled) return;
            settled = true;
            pending.removeEventListener('statechange', onState);
            clearTimeout(timer);
            resolve(reg);
        };
        const onState = () => {
            // 'redundant' means this worker was replaced — reg.active is the
            // one that won, so stop waiting either way.
            if (pending.state === 'activated' || pending.state === 'redundant') finish();
        };
        const timer = setTimeout(finish, ms);
        pending.addEventListener('statechange', onState);
    });
}

export async function getRegistration() {
    // Dan, 2026-08-25: "Working..." for 10-15s, then "Service worker startup
    // timed out after 30s".
    //
    // It was never slow. It was FAILING. Push used to enrol through /sw.js,
    // the next-pwa worker, whose install step precaches 818 URLs. A worker is
    // not `activated` until install RESOLVES, so all 818 downloads have to
    // finish first — and if a SINGLE one 404s or times out, install rejects,
    // the worker goes redundant, and it never activates at all. Enrolling in
    // push therefore waited on the app's entire cache layer, which has nothing
    // to do with push. Raising 10s to 30s could not fix that.
    //
    // /push/sw.js does push and nothing else: no precache, no fetch handler,
    // nothing that can fail. It registers at scope /push/ ON PURPOSE — two
    // registrations cannot share a scope, and taking / would REPLACE the app's
    // caching worker. A push subscription works from any scope.
    let reg = null;
    try {
        reg = await withTimeout(
            navigator.serviceWorker.register('/push/sw.js', {
                scope: '/push/',
                // Never let an HTTP-cached copy of the worker script decide
                // whether an update is seen. This file is tiny; always refetch.
                updateViaCache: 'none',
            }),
            T.register,
            'Service worker registration'
        );
    } catch {
        try { reg = await navigator.serviceWorker.getRegistration('/push/'); } catch { /* ignore */ }
    }

    if (reg) {
        // ASK FOR THE NEW WORKER (2026-11-11). register() with an unchanged
        // script URL only returns the existing registration: it never checks
        // for a new /push/sw.js. The browser's own update check runs on a
        // navigation inside the scope, and nothing ever navigates under /push/,
        // so a deployed push worker could stay unadopted indefinitely. On the
        // owner's Mac the /push/ worker was still version 1374 after the receipt
        // release while the app worker (updated by ServiceWorkerUpdater) was
        // 1745, and no per-push receipt arrived. update() fetches the script
        // (updateViaCache 'none'), and the worker's skipWaiting/clients.claim
        // activates a changed one at once; the subscription belongs to the
        // registration, so it survives. Not awaited and never thrown: enrolment
        // must not wait on, or fail because of, an update check.
        try {
            const pending = reg.update();
            if (pending && typeof pending.catch === 'function') pending.catch(() => {});
        } catch { /* no network or unsupported; the next sync tries again */ }
        await waitForActiveWorker(reg, T.ready);
        if (reg.active && reg.pushManager) return reg;
        // pushManager exists on a registration before it activates; if the
        // wait timed out but we can still subscribe, do not fail the user.
        if (reg.pushManager) return reg;
    }

    throw new Error('Could not start the notification service on this device.');
}


async function persistSubscription(subscription, replacedEndpoint, repairOnly) {
    const json = subscription.toJSON();
    const res = await withTimeout(
        fetch('/api/push/subscribe', {
            method: 'POST',
            headers: authHeaders(),
            body: JSON.stringify({
                endpoint: subscription.endpoint,
                keys: json.keys,
                userAgent: navigator.userAgent,
                deviceLabel: deviceLabel(),
                // Stable across re-subscribes on this browser profile, so the
                // server can retire an endpoint this one supersedes even when
                // `replacesEndpoint` is unknown. See deviceId().
                deviceId: deviceId() || undefined,
                // The endpoint this one supersedes, so the server can retire it.
                // Without this the old row stays is_active=true forever: it
                // inflates the device count on /admin/push-health and every send
                // burns a request on it until the push service finally 404s.
                replacesEndpoint: replacedEndpoint || undefined,
                // The silent sync may only refresh what this account already
                // enrolled here; the server refuses anything else (409).
                repairOnly: repairOnly === true ? true : undefined,
            }),
        }),
        T.save,
        'Saving your subscription'
    );
    if (res.status === 401) throw new Error('You need to be signed in to enable notifications.');
    // The push service already declared this endpoint dead (404/410). The
    // caller must drop it and create a fresh one; see enablePush STEP 4.
    if (res.status === 410) {
        throw Object.assign(new Error('This device\'s notification channel expired.'), { code: 'endpoint_expired' });
    }
    if (res.status === 409 && repairOnly === true) {
        throw Object.assign(new Error('This device is not enrolled for this account.'), { code: 'repair_not_enrolled' });
    }
    if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.error || `Could not save subscription (${res.status})`);
    }
    return true;
}

/**
 * Enable push on this device.
 *
 * `repairOnly` is for the silent PushSubscriptionSync ONLY: it refreshes an
 * enrollment this account already holds on this device and never creates one,
 * because browser permission belongs to the origin, not to whoever is signed
 * in. Every tap-driven caller passes nothing.
 * @param {{ repairOnly?: boolean }} [options]
 * @returns {Promise<{ ok: boolean, error?: string, permission?: string, code?: string }>}
 */
export async function enablePush(options = {}) {
    const repairOnly = options?.repairOnly === true;
    if (!isWebPushSupported()) {
        if (isIos() && !isIosStandalonePwa()) {
            return {
                ok: false,
                error: 'On iPhone and iPad, add Smarter Poker to your Home Screen first. Tap Share, then Add to Home Screen, then open it from there.',
            };
        }
        return { ok: false, error: 'This browser does not support push notifications.' };
    }

    // -- STEP 1: permission FIRST, while the tap gesture is still alive -------
    let permission = Notification.permission;
    if (repairOnly && permission !== 'granted') return { ok: false, permission, code: 'not_granted' };
    if (permission === 'default') {
        try {
            permission = await withTimeout(Notification.requestPermission(), T.permission, 'Permission prompt');
        } catch (e) {
            return { ok: false, error: e?.message || 'The permission prompt did not respond.' };
        }
    }
    if (permission !== 'granted') {
        return {
            ok: false,
            permission,
            error: permission === 'denied'
                ? 'Notifications are blocked for this site. Turn them back on in your browser settings and try again.'
                : 'Notification permission was not granted.',
        };
    }

    try {
        // -- STEP 2: key + worker --------------------------------------------
        const vapidKey = await fetchVapidKey();
        const registration = await getRegistration();

        // -- STEP 3: reuse or replace an existing subscription ----------------
        let subscription = await withTimeout(
            registration.pushManager.getSubscription(),
            T.getSubscription,
            'Reading the existing subscription'
        );

        let replacedEndpoint = null;

        if (subscription && !applicationServerKeyMatches(subscription, vapidKey)) {
            // Subscribed under a different VAPID key -- every send would 403.
            replacedEndpoint = subscription.endpoint || null;
            try { await subscription.unsubscribe(); } catch { /* ignore */ }
            subscription = null;
        }

        if (!subscription) {
            try {
                subscription = await withTimeout(
                    registration.pushManager.subscribe({
                        userVisibleOnly: true,
                        applicationServerKey: urlBase64ToUint8Array(vapidKey),
                    }),
                    T.subscribe,
                    'Subscribing this device'
                );
            } catch (firstError) {
                // -- one automatic retry: drop whatever is stuck, try once more.
                try {
                    const stale = await registration.pushManager.getSubscription();
                    if (stale) {
                        replacedEndpoint = replacedEndpoint || stale.endpoint || null;
                        await stale.unsubscribe();
                    }
                } catch { /* ignore */ }
                subscription = await withTimeout(
                    registration.pushManager.subscribe({
                        userVisibleOnly: true,
                        applicationServerKey: urlBase64ToUint8Array(vapidKey),
                    }),
                    T.subscribe,
                    'Subscribing this device (retry)'
                );
            }
        }

        // -- STEP 4: persist ---------------------------------------------------
        // Never report the endpoint we just created as the one it replaced.
        try {
            await persistSubscription(
                subscription,
                replacedEndpoint && replacedEndpoint !== subscription.endpoint ? replacedEndpoint : null,
                repairOnly
            );
        } catch (persistError) {
            if (persistError?.code !== 'endpoint_expired') throw persistError;
            // -- STEP 4b: the browser is still holding an endpoint the push
            // service has already killed (Dan's iPhone, 2026-11-02: Apple 410,
            // the phone kept the dead endpoint, every repair re-sent it).
            // Drop it, mint a fresh one, and save that, naming the dead one so
            // the server links the two as the same enrollment.
            const deadEndpoint = subscription.endpoint;
            try { await subscription.unsubscribe(); } catch { /* ignore */ }
            subscription = await withTimeout(
                registration.pushManager.subscribe({
                    userVisibleOnly: true,
                    applicationServerKey: urlBase64ToUint8Array(vapidKey),
                }),
                T.subscribe,
                'Renewing this device'
            );
            if (subscription.endpoint === deadEndpoint) {
                throw new Error('This device could not renew its notification channel. Turn notifications off and on again.');
            }
            await persistSubscription(subscription, deadEndpoint, repairOnly);
        }
        clearOptOut();
        return { ok: true, permission: 'granted', endpoint: subscription.endpoint };
    } catch (e) {
        return { ok: false, error: e?.message || 'Could not enable notifications.', code: e?.code };
    }
}

/**
 * Explicit opt-out marker.
 *
 * Turning push off does NOT revoke the OS permission — Notification.permission
 * stays 'granted'. PushSubscriptionSync only skips when permission is not
 * granted, so without this marker it would silently re-subscribe the device on
 * the next boot or visibility change, undoing a deliberate user choice. That is
 * a consent bug, not a UX wrinkle.
 */
const OPT_OUT_KEY = 'sp_push_opt_out';

export function isOptedOut() {
    try { return Boolean(localStorage.getItem(OPT_OUT_KEY)); } catch { return false; }
}
function setOptOut() {
    try { localStorage.setItem(OPT_OUT_KEY, String(Date.now())); } catch { /* ignore */ }
}
function clearOptOut() {
    try { localStorage.removeItem(OPT_OUT_KEY); } catch { /* ignore */ }
}

/** Turn push off on this device: unsubscribe locally AND deactivate server-side. */
export async function disablePush() {
    // Record the choice even if the unsubscribe below fails — the user asked
    // for off, and the sync loop must honour that regardless.
    setOptOut();
    if (!isWebPushSupported()) return { ok: true };
    try {
        const registration = await getRegistration();
        const subscription = await withTimeout(
            registration.pushManager.getSubscription(),
            T.getSubscription,
            'Reading the existing subscription'
        );
        if (subscription) {
            // Timeout the DELETE: it is awaited before the local unsubscribe, so
            // a stalled request used to block "off" entirely.
            await withTimeout(
                fetch('/api/push/subscribe', {
                    method: 'DELETE',
                    headers: authHeaders(),
                    body: JSON.stringify({ endpoint: subscription.endpoint }),
                }),
                T.save,
                'Removing your subscription'
            ).catch(() => null);
            try { await subscription.unsubscribe(); } catch { /* ignore */ }
        }
        return { ok: true };
    } catch (e) {
        return { ok: false, error: e?.message || 'Could not disable notifications.' };
    }
}

/**
 * Fire a test push from THIS device.
 *
 * Dan, 2026-11-05: tapped "Test Push Notification" on his phone, got nothing,
 * and the button said it worked. It pushed to the ACCOUNT, so it was answered
 * by his Mac (the only live enrollment) while the phone it was tapped on had
 * been silently retired by Apple three days earlier.
 *
 * The test is a tap, so it is consent: it first runs a full enablePush() on
 * this device, which heals an expired or rotated subscription, then names this
 * device's endpoint so the server can report this device's enrollment and
 * recent provider acceptance separately from other devices on the account.
 */
export async function sendTestPush() {
    // Self-test delivery is unconfirmed even if a provider accepts the request
    // or this endpoint has acknowledged a different notification before it.
    const unconfirmed = {
        providerAccepted: false, queued: false, deviceReceiptUnknown: true, presentationUnknown: true,
        thisDeviceEnrolled: null, thisDeviceProviderAcceptedRecently: null,
        deviceStatusUnknown: true, lastDeviceReceiptAt: null,
    };
    let endpoint = null;
    if (isWebPushSupported() && notificationPermission() !== 'denied' && !isOptedOut()) {
        const enrolled = await enablePush();
        if (!enrolled.ok) {
            return { ...unconfirmed, ok: false, sent: 0, thisDevice: false, error: enrolled.error || 'This device could not be enrolled for notifications.' };
        }
        endpoint = enrolled.endpoint || null;
    }
    try {
        const res = await withTimeout(
            fetch('/api/push/test', {
                method: 'POST',
                headers: authHeaders(),
                body: JSON.stringify(endpoint ? { endpoint } : {}),
            }),
            15_000,
            'Test push'
        );
        const json = await res.json().catch(() => ({}));
        if (!res.ok) return { ...unconfirmed, ok: false, error: json?.error || `Test failed (${res.status})` };
        return {
            ...unconfirmed,
            // Older APIs exposed provider acceptance as ok. Neither form
            // confirms device display, banners or sound.
            providerAccepted: json.providerAccepted === true || (json.providerAccepted === undefined && json.ok === true),
            queued: json.queued === true,
            thisDeviceEnrolled: typeof json.thisDeviceEnrolled === 'boolean' ? json.thisDeviceEnrolled : null,
            thisDeviceProviderAcceptedRecently: typeof json.thisDeviceProviderAcceptedRecently === 'boolean' ? json.thisDeviceProviderAcceptedRecently : null,
            deviceStatusUnknown: json.deviceStatusUnknown !== false,
            lastDeviceReceiptAt: typeof json.lastDeviceReceiptAt === 'string' ? json.lastDeviceReceiptAt : null,
            reason: json.reason,
            // Deprecated compatibility fields; the settings UI uses the
            // explicit transport/enrollment states above, not display success.
            ok: json.ok === true && (endpoint ? json.thisDevice === true : true),
            sent: json.sent || 0,
            thisDevice: json.thisDevice === true,
            devices: Array.isArray(json.devices) ? json.devices : [],
            error: json.ok
                ? (endpoint && json.thisDevice !== true ? (json.thisDeviceReason || 'This device was not reached.') : undefined)
                : (json.hint || json.reason),
        };
    } catch (e) {
        return { ...unconfirmed, ok: false, error: e?.message || 'Test push failed.' };
    }
}

/**
 * Is THIS device enrolled on the server, not just holding a local subscription?
 * A local PushSubscription survives the server retiring it (Apple 410), so the
 * old "has a local subscription" check showed On for a device that could never
 * be reached. Read through RLS ("user reads own push subs").
 */
export async function thisDeviceServerEnrolled(supabaseClient) {
    if (!isWebPushSupported() || !supabaseClient) return false;
    try {
        const registration = await getRegistration();
        const sub = await withTimeout(registration.pushManager.getSubscription(), T.getSubscription, 'Reading subscription');
        if (!sub?.endpoint) return false;
        const { data, error } = await supabaseClient
            .from('push_subscriptions').select('id').eq('endpoint', sub.endpoint).eq('is_active', true).limit(1);
        if (error) return null; // unknown, do not lie either way
        return Array.isArray(data) && data.length > 0;
    } catch {
        return null;
    }
}

/**
 * Did THIS account's enrollment on THIS device stop because the platform
 * retired it (endpoint expired, or pushes accepted but never displayed), not
 * because the person turned it off? Reads only the newest row for this
 * device through RLS ("user reads own push subs"). null = could not tell.
 */
export async function deviceEnrollmentStopped(supabaseClient, userId) {
    if (!supabaseClient || !userId) return null;
    const id = deviceId();
    if (!id) return null;
    try {
        const { data, error } = await supabaseClient
            .from('push_subscriptions').select('is_active, last_failure_reason, updated_at')
            .eq('user_id', userId).eq('device_id', id)
            .order('updated_at', { ascending: false }).limit(1);
        if (error || !Array.isArray(data)) return null;
        const row = data[0];
        if (!row || row.is_active === true) return false;
        const { isSystemRetirement } = await import('./push/subscription-repair.mjs');
        return Boolean(isSystemRetirement(row.last_failure_reason));
    } catch {
        return null;
    }
}

/** Read this device's push endpoint from the dedicated /push/ worker registration. */
export async function getLocalSubscriptionEndpoint() {
    if (!isWebPushSupported()) return null;
    try {
        const registration = await getRegistration();
        const sub = await withTimeout(registration.pushManager.getSubscription(), T.getSubscription, 'Reading subscription');
        return sub?.endpoint || null;
    } catch {
        return null;
    }
}

export async function requestLockScreenTest() {
    if (isOptedOut() || notificationPermission() !== 'granted') return null;
    const endpoint = await getLocalSubscriptionEndpoint();
    if (!endpoint) return null;
    const response = await withTimeout(fetch('/api/push/test', {
        method: 'POST', headers: authHeaders(),
        body: JSON.stringify({ endpoint, lockScreen: true }),
    }), 15000, 'Lock screen test');
    return response.status === 202 ? response.json() : null;
}

/** Is this specific device currently subscribed? */
export async function hasLocalSubscription() {
    return Boolean(await getLocalSubscriptionEndpoint());
}

export default { enablePush, disablePush, sendTestPush, isWebPushSupported, notificationPermission, hasLocalSubscription, getLocalSubscriptionEndpoint, thisDeviceServerEnrolled, deviceEnrollmentStopped };
