// Counts the requests the rate limiter refuses and reports them to the
// database in small batches, so the Daily Operations Digest can show them.
// RATELIMIT-REFUSALS-ARE-RECORDED-1
//
// 2026-12-20: a refusal (HTTP 429) used to leave no trace anywhere. The
// messenger showed "Too many requests" to people for days and the only way to
// learn why was to reproduce it by hand.
//
// What is sent: route with every id removed, the cap that refused, a count.
// Never an account, address, token or body.
//
// Cost and safety:
//   - nothing is sent for an allowed request;
//   - one server instance sends at most one batch every MIN_FLUSH_GAP_MS, of
//     at most MAX_ROWS rows, however many requests it refuses, so a flood of
//     refused requests cannot become a flood of database writes;
//   - a failed send is kept and added to the next batch; it never throws into
//     the request that was being answered;
//   - with no service key (a browser, a test, a preview without secrets)
//     nothing is kept or sent.
//
// The counts are a floor, not an exact figure: an instance that is shut down
// before its next batch loses what it had not yet sent.
//
// No node: imports. src/lib/apiRateLimit.js is in the browser build graph.

import { alertOnRefusals } from './rateLimitRefusalAlert.mjs';
import { isProductionRuntime } from './isProductionRuntime.mjs';

export const MIN_FLUSH_GAP_MS = 15_000;
export const BURST_WAIT_MS = 3_000;
export const MAX_PENDING_KEYS = 200;
export const MAX_ROWS = 60;
const SEPARATOR = '\u0000';
const FALLBACK_URL = 'https://kuklfnapbkmacvwxktbh.supabase.co';

const state = { pending: new Map(), scheduled: false, lastFlushAt: 0 };

/** A route with every id removed: the path only, ids replaced with ":id". */
export function refusalRoute(raw) {
    return String(raw || '').split('?')[0]
        .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id')
        // A long run is an id only when it holds a digit. Until 2026-12-21 any run of
        // 20+ characters was erased, which turned real route names such as
        // /api/club-arena/my-pending-chip-offer into /api/club-arena/:id and hid
        // which route had refused 119 requests.
        .replace(/(?=[A-Za-z_-]*\d)[A-Za-z0-9_-]{20,}/g, ':id')
        .replace(/(^|[/:])\d+(?=$|[/:])/g, '$1:id')
        .replace(/[^A-Za-z0-9/:._[\]-]/g, '')
        .slice(0, 120);
}

function environment(deps) {
    const env = deps.env || globalThis.process?.env || {};
    // Only the production site records. CI builds and preview deployments hold the
    // same database key, and their browser tests were being counted as real
    // refusals (110 on /api/trivia/rum-beacon on 2026-12-21, all from test runs).
    const live = isProductionRuntime(env);
    return { url: env.NEXT_PUBLIC_SUPABASE_URL || FALLBACK_URL, key: live ? (env.SUPABASE_SERVICE_ROLE_KEY || '') : '' };
}

// Vercel's own hook for "finish this after the response"; absent elsewhere.
function platformDefer() {
    try { return globalThis[Symbol.for('@vercel/request-context')]?.get?.()?.waitUntil || null; } catch { return null; }
}

// Where each refusal came from (page and signed in or out). Kept beside the
// totals, sent in the same batch to fn_record_rate_limit_refusal_sources. The
// totals are the record; if this second send fails its rows are dropped.
const MAX_SOURCE_KEYS = 400;
const sources = new Map();

/** The page a request came from, with ids removed, or 'unknown'. Never the query string. */
export function refusalPage(referer) {
    try {
        if (typeof referer !== 'string' || !referer) return 'unknown';
        const path = /^https?:\/\//i.test(referer) ? new URL(referer).pathname : referer;
        return refusalRoute(path) || 'unknown';
    } catch { return 'unknown'; }
}

async function sendSources(send, url, key) {
    if (sources.size === 0) return;
    const rows = [...sources.entries()].slice(0, MAX_ROWS).map(([name, n]) => {
        const [route, cap, page, caller] = name.split(SEPARATOR);
        return { route, cap, page, caller, n };
    });
    sources.clear();
    try {
        await send(`${url}/rest/v1/rpc/fn_record_rate_limit_refusal_sources`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` },
            body: JSON.stringify({ p_rows: rows }),
        });
    } catch { /* the totals were stored; the detail is best effort */ }
}

/** Send what is pending. Resolves to the number of rows the database took, or 0. */
export async function flushRefusals(deps = {}) {
    const { url, key } = environment(deps);
    const send = deps.fetch || globalThis.fetch;
    if (!key || typeof send !== 'function' || state.pending.size === 0) return 0;
    const batch = [...state.pending.entries()].slice(0, MAX_ROWS);
    for (const [name] of batch) state.pending.delete(name);
    state.lastFlushAt = (deps.now || Date.now)();
    const rows = batch.map(([name, n]) => { const [route, cap] = name.split(SEPARATOR); return { route, cap, n }; });
    try {
        const response = await send(`${url}/rest/v1/rpc/fn_record_rate_limit_refusals`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` },
            body: JSON.stringify({ p_rows: rows }),
        });
        if (!response?.ok) throw new Error(`refusal record answered ${response?.status}`);
        // A spike, or a counter that cannot be read, is emailed within the hour
        // (rateLimitRefusalAlert.mjs). It rides on this batch; it has no timer.
        await sendSources(send, url, key);
        await (deps.alert || alertOnRefusals)(rows, { env: deps.env || globalThis.process?.env || {}, fetch: send, url, key });
        return rows.length;
    } catch {
        // Keep the counts for the next batch; never lose them to one bad send.
        for (const [name, n] of batch) if (state.pending.has(name) || state.pending.size < MAX_PENDING_KEYS) state.pending.set(name, (state.pending.get(name) || 0) + n);
        return 0;
    }
}

/** Count one refused request. Never throws, never awaits. */
export function noteRefusal(route, cap, deps = {}, source = null) {
    try {
        if (typeof window !== 'undefined') return;
        if (!environment(deps).key) return;
        const cleanRoute = refusalRoute(route) || 'unknown';
        const cleanCap = String(cap || 'unknown').slice(0, 40);
        const name = `${cleanRoute}${SEPARATOR}${cleanCap}`;
        const slot = state.pending.has(name) || state.pending.size < MAX_PENDING_KEYS ? name : `other${SEPARATOR}other`;
        state.pending.set(slot, (state.pending.get(slot) || 0) + 1);
        if (source && slot === name) {
            const from = `${name}${SEPARATOR}${refusalPage(source.page)}${SEPARATOR}${source.signedIn ? 'in' : 'out'}`;
            if (sources.has(from) || sources.size < MAX_SOURCE_KEYS) sources.set(from, (sources.get(from) || 0) + 1);
        }
        if (state.scheduled) return;
        state.scheduled = true;
        const now = (deps.now || Date.now)();
        const wait = Math.max(BURST_WAIT_MS, MIN_FLUSH_GAP_MS - (now - state.lastFlushAt));
        const sleep = deps.sleep || (ms => new Promise(resolve => { const timer = setTimeout(resolve, ms); timer.unref?.(); }));
        const work = Promise.resolve(sleep(wait)).then(() => { state.scheduled = false; return flushRefusals(deps); }).catch(() => { state.scheduled = false; return 0; });
        const defer = deps.defer === undefined ? platformDefer() : deps.defer;
        if (typeof defer === 'function') { try { defer(work); } catch { /* the batch still runs */ } }
    } catch { /* counting a refusal must never break the answer */ }
}

/** Test seam: what is waiting to be sent, and a reset. */
export const pendingRefusals = () => new Map([...state.pending].map(([name, n]) => [name.replace(SEPARATOR, ' '), n]));
export const pendingRefusalSources = () => new Map([...sources].map(([name, n]) => [name.split(SEPARATOR).join(' '), n]));
export function resetRefusalsForTest() { state.pending.clear(); sources.clear(); state.scheduled = false; state.lastFlushAt = 0; }
