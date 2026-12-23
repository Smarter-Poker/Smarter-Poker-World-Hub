/**
 * useServerFeatureAccess: the one place a browser gate gets its answer
 * ═══════════════════════════════════════════════════════════════════════════
 * `useFeatureGate` and `useVIPGate` both stand on this hook. It asks the
 * server (`checkFeatureAccess` -> GET /api/gates/feature-access) and reports
 * one of four states:
 *
 *   loading   the server has not answered yet
 *   granted   the server said yes (VIP, the free first week, All-Access or a feature pass)
 *   denied    the server said no
 *   unknown   the server could not be reached or could not answer
 *
 * Rules a gate built on this must keep (2026-12-22):
 *   - Only `granted` opens anything. Nothing saved on the device, nothing in
 *     the auth session's metadata and no window event can produce it.
 *   - Only `denied` shows a paywall. `loading` and `unknown` never do, so a
 *     paying VIP on a slow or failing connection is not told to pay.
 *   - `unknown` is a retry state. It asks again by itself and `recheck()` asks
 *     on demand.
 *
 * The API routes enforce the same checks again for anything with real value;
 * this hook only decides what the screen offers.
 *
 * Pinned by __tests__/no-gate-grants-from-the-device.law.test.mjs.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAvatar } from '../contexts/AvatarContext';
import { checkFeatureAccess } from '../lib/gates/premiumFeatureGate';

export const GATE_STATUS = Object.freeze({
    LOADING: 'loading',
    GRANTED: 'granted',
    DENIED: 'denied',
    UNKNOWN: 'unknown',
});

/** While the answer is unknown, ask again after these waits, then keep the last. */
const UNKNOWN_RETRY_WAITS_MS = [4000, 8000, 15000, 30000];

const EMPTY = Object.freeze({
    status: GATE_STATUS.LOADING,
    hasAccess: false,
    isVip: false,
    isDailyUnlock: false,
    isTrial: false,
    trialEndsAt: null,
    expiresAt: null,
    diamonds: 0,
    passes: null,
});

/** One request per user and feature at a time, however many gates are mounted. */
const inFlight = new Map();

function askServer(userId, featureKey) {
    const key = `${userId}:${featureKey}`;
    if (inFlight.has(key)) return inFlight.get(key);
    const request = Promise.resolve()
        .then(() => checkFeatureAccess(userId, featureKey))
        .catch((e) => ({ hasAccess: false, isVip: false, expiresAt: null, diamonds: 0, unknown: true, error: e?.message || 'failed' }))
        .finally(() => inFlight.delete(key));
    inFlight.set(key, request);
    return request;
}

/** Turn the server's answer into a gate state. The only producer of `granted`. */
export function gateStateFromServerAnswer(answer) {
    if (!answer || answer.unknown === true) {
        return { ...EMPTY, status: GATE_STATUS.UNKNOWN };
    }
    const granted = answer.hasAccess === true;
    return {
        status: granted ? GATE_STATUS.GRANTED : GATE_STATUS.DENIED,
        hasAccess: granted,
        isVip: granted && answer.isVip === true,
        isDailyUnlock: granted && answer.isDailyUnlock === true,
        isTrial: granted && answer.isTrial === true,
        trialEndsAt: granted && answer.isTrial === true ? answer.trialEndsAt || null : null,
        expiresAt: granted ? answer.expiresAt || null : null,
        diamonds: Number.isFinite(answer.diamonds) ? answer.diamonds : 0,
        // What the passes cost, for the popup. It decides nothing.
        passes: granted ? null : answer.passes || null,
    };
}

/**
 * @param {string} featureKey  pass key, e.g. 'bankroll_pro', 'lives'
 * @param {{ enabled?: boolean }} [options]  enabled:false asks nothing (a free feature)
 */
export default function useServerFeatureAccess(featureKey, { enabled = true } = {}) {
    const { user, initializing } = useAvatar();
    const userId = user?.id || null;

    const [state, setState] = useState(EMPTY);
    const requestRef = useRef(0);
    const retryRef = useRef({ timer: null, count: 0 });

    const clearRetry = useCallback(() => {
        if (retryRef.current.timer) clearTimeout(retryRef.current.timer);
        retryRef.current.timer = null;
    }, []);

    const ask = useCallback(async ({ quiet = false } = {}) => {
        clearRetry();
        const request = ++requestRef.current;
        if (!enabled || initializing) return EMPTY;
        if (!userId) {
            // Signed out: nobody to be entitled. The server would say the same.
            const signedOut = { ...EMPTY, status: GATE_STATUS.DENIED };
            setState(signedOut);
            return signedOut;
        }
        if (!quiet) setState((prev) => (prev.status === GATE_STATUS.GRANTED ? prev : { ...prev, status: GATE_STATUS.LOADING }));
        const next = gateStateFromServerAnswer(await askServer(userId, featureKey));
        if (requestRef.current !== request) return next;
        setState(next);
        if (next.status === GATE_STATUS.UNKNOWN) {
            const wait = UNKNOWN_RETRY_WAITS_MS[retryRef.current.count];
            if (wait) {
                retryRef.current.count += 1;
                retryRef.current.timer = setTimeout(() => { ask({ quiet: true }); }, wait);
            }
        } else {
            retryRef.current.count = 0;
        }
        return next;
    }, [userId, featureKey, enabled, initializing, clearRetry]);

    useEffect(() => {
        setState(EMPTY);
        retryRef.current.count = 0;
        ask();
        return () => {
            requestRef.current++;
            clearRetry();
        };
    }, [ask, clearRetry]);

    // A purchase or a VIP change somewhere else on the page is a reason to ASK
    // AGAIN. It is never the answer: anybody can dispatch a window event.
    useEffect(() => {
        if (typeof window === 'undefined' || !enabled) return undefined;
        const reask = () => { retryRef.current.count = 0; ask({ quiet: true }); };
        window.addEventListener('feature-access-changed', reask);
        window.addEventListener('vip-status-changed', reask);
        return () => {
            window.removeEventListener('feature-access-changed', reask);
            window.removeEventListener('vip-status-changed', reask);
        };
    }, [ask, enabled]);

    const recheck = useCallback(() => {
        retryRef.current.count = 0;
        return ask();
    }, [ask]);

    return { ...state, userId, recheck };
}
