/**
 * reportClientCrash — ship an error-boundary crash somewhere it survives
 *
 * Called from componentDidCatch in HubErrorBoundary and PageErrorBoundary.
 * Does three things, each independently wrapped so no failure can turn one
 * dead section into a dead page:
 *
 *   1. POST to /api/client-crash, which writes public.client_crash_log.
 *      This is the only path that outlives the tab.
 *   2. Mirror into sessionStorage under 'sp-page-crash-log' so the user (or
 *      whoever is looking over their shoulder) can read it without a network
 *      round-trip.
 *   3. console.warn, for anyone with devtools open.
 *
 * Deliberately fire-and-forget: no await, keepalive so it still lands if the
 * user navigates away, and a per-page cap so a render loop cannot hammer the
 * endpoint.
 */

import { expectedAuthRejectionReason } from './expectedAuthRejections.mjs';

const MAX_REPORTS_PER_PAGE = 5;
const HEX_SHA_RE = /^[0-9a-f]{7,40}$/i;
let reportsSent = 0;

export function buildCrashPayload({ boundary, section, error, componentStack }) {
    const inIframe = (() => {
        try { return typeof window !== 'undefined' && window.parent !== window; }
        catch (_) { return true; } // cross-origin access throws => we are framed
    })();

    // IMPORTANT: Access process.env.BUILD_COMMIT_SHA and
    // process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA as direct member
    // expressions (never optional chaining on process.env) so webpack
    // DefinePlugin / Next.js `env` statically inlines the commit SHA.
    const buildSha = (() => {
        try {
            const raw = process.env.BUILD_COMMIT_SHA || process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA || '';
            const trimmed = String(raw).trim();
            if (HEX_SHA_RE.test(trimmed)) {
                return trimmed.slice(0, 60);
            }
        } catch (_) { /* ignore */ }
        return null;
    })();

    const buildId = (() => {
        try {
            if (typeof window !== 'undefined' && window.__NEXT_DATA__?.buildId) {
                return String(window.__NEXT_DATA__.buildId).slice(0, 60);
            }
        } catch (_) { /* ignore */ }
        return null;
    })();

    return {
        boundary,
        section: section || null,
        route: typeof window !== 'undefined' ? window.location.pathname : 'SSR',
        url: typeof window !== 'undefined' ? window.location.href : 'SSR',
        errorName: error?.name || 'Error',
        message: String(error?.message || error || '').slice(0, 1000),
        stack: String(error?.stack || '').slice(0, 6000),
        componentStack: String(componentStack || '').slice(0, 6000),
        userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : null,
        embedded: inIframe,
        buildSha,
        buildId,
        t: new Date().toISOString(),
    };
}

/**
 * The signed-in player's access token, or null. /api/client-crash attributes
 * a crash to the account this token proves; it ignores any id in the body.
 */
function crashReporterToken() {
    try {
        if (typeof localStorage === 'undefined') return null;
        const parsed = JSON.parse(localStorage.getItem('smarter-poker-auth') || 'null');
        const token = parsed?.access_token || parsed?.session?.access_token || parsed?.currentSession?.access_token;
        return typeof token === 'string' && token ? token : null;
    } catch (_) {
        return null;
    }
}

export function reportClientCrash({ boundary, section, error, componentStack }) {
    const payload = buildCrashPayload({ boundary, section, error, componentStack });

    try {
        console.warn(
            `[${boundary === 'hub' ? 'HubErrorBoundary' : 'PageErrorBoundary'}] "${section || 'page'}" crashed -`,
            payload.message,
            componentStack
        );
    } catch (_) { /* console can be absent in exotic embedders */ }

    // sessionStorage mirror — readable immediately, dies with the tab
    try {
        if (typeof sessionStorage !== 'undefined') {
            const log = JSON.parse(sessionStorage.getItem('sp-page-crash-log') || '[]');
            log.push(payload);
            sessionStorage.setItem('sp-page-crash-log', JSON.stringify(log.slice(-10)));
        }
    } catch (_) { /* private mode / quota */ }

    // Durable sink
    try {
        if (
            expectedAuthRejectionReason({
                errorName: payload.errorName,
                code: error?.code || error?.status,
                errorCode: error?.error_code || error?.errorCode,
                message: payload.message,
            })
        ) {
            return payload;
        }
        if (typeof fetch !== 'function') return payload;
        if (reportsSent >= MAX_REPORTS_PER_PAGE) return payload;
        reportsSent += 1;
        const token = crashReporterToken();
        fetch('/api/client-crash', {
            method: 'POST',
            headers: token
                ? { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
                : { 'Content-Type': 'application/json' },
            keepalive: true,
            body: JSON.stringify(payload),
        }).catch(() => { /* reporting must never surface */ });
    } catch (_) { /* fetch unavailable or blocked */ }

    return payload;
}

export default reportClientCrash;
