// REQUEST-RUNAWAY-GUARD-1
//
// The last line of defence in the browser against a page that calls one route
// in a loop. Budgets stop the known cases (a page's pace and its route's cap
// read one file); this stops the unknown one: an effect that re-runs itself, a
// poll whose stop condition never matches, a retry with no wait. On 2026-12-20
// a re-read after every save ran for days before anyone saw it, and every
// video card polled every 5 seconds without end
// (docs/rate-limits/ROOT-CAUSE-AND-HARDENING-LEDGER.md).
//
// What it does, per page load:
//   - counts requests per METHOD + path (ids removed) over a sliding minute;
//   - when one of those passes RUNAWAY_CEILING it answers that method + path
//     itself, with the same refusal the server sends (429, Retry-After), for
//     RUNAWAY_COOL_OFF_MS, then starts counting again;
//   - reports it once per method + path per page load to the existing crash
//     log (/api/client-crash) and to the console.
//
// It is pure: no timers, no listeners, nothing at import. The one caller is
// the fetch patch in pages/_app.js. On the server it does nothing.
//
// The ceiling. RUNAWAY_CEILING is 600 a minute: ten a second, kept up for a
// whole minute, to one route with one method. No page is built to do that.
// The highest cap any budget file gives a route this guard watches is 400 a
// minute (messenger continuity reads), and the fastest pace a World Hub page
// is built for is 154 (training answers). The law test reads every budget
// file and fails if a cap ever reaches the ceiling, so the guard can only
// stop traffic the server is already refusing.

export const RUNAWAY_WINDOW_MS = 60_000;
export const RUNAWAY_CEILING = 600;
export const RUNAWAY_COOL_OFF_MS = 30_000;
export const RUNAWAY_REPORT_URL = '/api/client-crash';

// Never counted and never stopped. A stopped sign-in, payment, message or
// poker action costs a person more than a loop costs the server, and each of
// these has its own server-side limits.
export const RUNAWAY_EXCLUDED_PREFIXES = Object.freeze([
    '/api/auth/', // sign-in, sign-up, sign-out, password, MFA
    '/api/session/', // session start
    '/api/account/', // account state and closure
    '/api/sms/', // phone verification codes
    '/api/kyc/', // identity checks
    '/api/rg/', // responsible gaming limits
    '/api/store/', // checkout, VIP, Diamonds purchases, orders
    '/api/diamonds/', // Diamond spend
    '/api/vip/', // VIP status
    '/api/promo/', // promo code redemption
    '/api/messenger/send-message', // sending a message
    '/api/messenger/start-conversation',
    '/api/messenger/edit-message',
    '/api/messenger/delete-message',
    '/api/calls/', // placing, answering and cancelling a call
    '/api/poker/engine/', // every table action, table state and table chat
    '/api/club-arena/', // chips, cashier and club money
    '/api/live/', // going live, stream heartbeat, ending a stream
    '/api/livekit/', // call and stream tokens
    '/api/client-crash', // this guard's own report
    '/api/health',
]);

/** METHOD + path with every id removed, or null when the request is not one of ours. */
export function runawayKey(method, url, origin = '') {
    let path = typeof url === 'string' ? url : String(url?.url || url || '');
    if (origin && path.startsWith(origin)) path = path.slice(origin.length);
    if (!path.startsWith('/api/')) return null;
    path = path.split('?')[0].split('#')[0];
    const cleaned = path.split('/').map((segment) => {
        if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(segment)) return ':id';
        if (/^\d+$/.test(segment)) return ':id';
        if (segment.length >= 20 && /\d/.test(segment)) return ':id';
        return segment.replace(/[^A-Za-z0-9._[\]-]/g, '').slice(0, 60);
    }).join('/').slice(0, 160);
    return `${String(method || 'GET').toUpperCase()} ${cleaned}`;
}

export function isRunawayExcluded(key, excluded = RUNAWAY_EXCLUDED_PREFIXES) {
    const path = key.slice(key.indexOf(' ') + 1);
    // '/api/store/' covers everything under it; '/api/health' covers itself
    // and '/api/health/...', never '/api/healthy'.
    return excluded.some((prefix) => (prefix.endsWith('/')
        ? path.startsWith(prefix)
        : path === prefix || path.startsWith(`${prefix}/`)));
}

/**
 * A guard with its own counts. `check(method, url)` returns null to let the
 * request go, or { key, count, retryAfterMs } when it must not be sent.
 */
export function createRunawayGuard({
    ceiling = RUNAWAY_CEILING,
    windowMs = RUNAWAY_WINDOW_MS,
    coolOffMs = RUNAWAY_COOL_OFF_MS,
    excluded = RUNAWAY_EXCLUDED_PREFIXES,
    now = () => Date.now(),
    report = () => {},
    origin = '',
    maxKeys = 500,
} = {}) {
    const sent = new Map(); // key -> times of the requests let through, oldest first
    const stoppedUntil = new Map();
    const reported = new Set();

    function check(method, url) {
        const key = runawayKey(method, url, origin);
        if (!key || isRunawayExcluded(key, excluded)) return null;
        const at = now();

        const until = stoppedUntil.get(key);
        if (until !== undefined) {
            if (at < until) return { key, count: ceiling, retryAfterMs: until - at };
            stoppedUntil.delete(key);
            sent.delete(key);
        }

        let times = sent.get(key);
        if (!times) {
            // A page touches a few dozen routes. If the table is somehow full,
            // forget the quietest half rather than grow without limit.
            if (sent.size >= maxKeys) {
                const quiet = [...sent.entries()].sort((a, b) => a[1].length - b[1].length).slice(0, Math.ceil(maxKeys / 2));
                for (const [name] of quiet) sent.delete(name);
            }
            times = [];
            sent.set(key, times);
        }
        const cutoff = at - windowMs;
        let stale = 0;
        while (stale < times.length && times[stale] <= cutoff) stale += 1;
        if (stale) times.splice(0, stale);

        if (times.length < ceiling) {
            times.push(at);
            return null;
        }

        stoppedUntil.set(key, at + coolOffMs);
        if (!reported.has(key)) {
            reported.add(key);
            try { report({ key, count: times.length + 1, windowMs, coolOffMs }); } catch { /* a report never breaks a page */ }
        }
        return { key, count: times.length + 1, retryAfterMs: coolOffMs };
    }

    return { check, reportedKeys: () => [...reported] };
}

/** The answer a stopped request gets: the limiter's own refusal shape, so existing handling applies. */
export function runawayResponse(stop) {
    const seconds = Math.max(1, Math.ceil(stop.retryAfterMs / 1000));
    return new Response(JSON.stringify({
        success: false,
        error: 'Too many requests',
        message: 'This Page Sent Too Many Requests. Please Wait A Moment.',
        retryAfter: seconds,
        stoppedInBrowser: true,
    }), {
        status: 429,
        statusText: 'Too Many Requests',
        headers: { 'Content-Type': 'application/json', 'Retry-After': String(seconds), 'X-Stopped-In-Browser': 'request-runaway-guard' },
    });
}

/** Tell the crash log and the console, once. Never throws. */
export function reportRunaway(detail, env = globalThis) {
    const message = `Request runaway stopped: ${detail.key} sent ${detail.count} times in ${Math.round(detail.windowMs / 1000)}s`;
    try { env.console?.warn?.(`[request-runaway-guard] ${message}. Not sending it again for ${Math.round(detail.coolOffMs / 1000)}s.`); } catch { /* no console */ }
    try {
        const send = env.navigator?.sendBeacon;
        if (typeof send !== 'function' || typeof env.Blob !== 'function') return false;
        const body = JSON.stringify({
            boundary: 'page',
            section: 'request-runaway-guard',
            errorName: 'RequestRunaway',
            message,
            route: String(env.location?.pathname || '').slice(0, 300),
            url: String(env.location?.href || '').split('?')[0].slice(0, 800),
            userAgent: String(env.navigator?.userAgent || '').slice(0, 400),
            buildId: env.__NEXT_DATA__?.buildId ? String(env.__NEXT_DATA__.buildId).slice(0, 60) : undefined,
        });
        return send.call(env.navigator, RUNAWAY_REPORT_URL, new env.Blob([body], { type: 'application/json' })) !== false;
    } catch {
        return false;
    }
}

let pageGuard = null;

/**
 * The one call the fetch patch makes. Returns null to let the request go, or
 * a promise of the refusal when this method + path is in a runaway.
 * On the server it always returns null.
 */
export function stopRunawayRequest(input, init) {
    if (typeof window === 'undefined') return null;
    try {
        if (!pageGuard) {
            pageGuard = createRunawayGuard({ origin: window.location?.origin || '', report: (detail) => reportRunaway(detail, window) });
        }
        const url = typeof input === 'string' ? input : (input?.url || (input?.toString ? input.toString() : ''));
        const method = init?.method || (typeof input === 'object' && input?.method) || 'GET';
        const stop = pageGuard.check(method, url);
        return stop ? Promise.resolve(runawayResponse(stop)) : null;
    } catch {
        return null; // the guard never breaks a request
    }
}
