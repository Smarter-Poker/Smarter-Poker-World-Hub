// Counts the requests the rate limiter refuses and reports them to the
// database in small batches, so the Daily Operations Digest can show them.
// RATELIMIT-REFUSALS-ARE-RECORDED-1
//
// 2026-12-20: a refusal (HTTP 429) used to leave no trace anywhere. The
// messenger showed "Too many requests" to people for days and the only way to
// learn why was to reproduce it by hand.
//
// What is sent: route with every id removed, the cap that refused, a count.
// Never an address, token or body. Since 2026-12-21 the account of a caller
// whose sign-in token was VERIFIED is sent to its own 14-day record (see
// RATELIMIT-REFUSALS-NAME-THE-PLAYER-1 below); the totals still carry none.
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

import { alertOnPlayerRefusals, alertOnRefusals } from './rateLimitRefusalAlert.mjs';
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

// RATELIMIT-REFUSAL-CLIENT-KIND-1 (2026-12-22). A request with no page (no
// Referer) is not one of our pages asking. /api/poker/series was refused 67
// and 83 times on 2026-12-21 and 22 with page "unknown", and nothing kept
// could say whether that was a search crawler, a script or a browser, so the
// question "is this a crawler?" had no answer. The kind of client is now kept
// in place of "unknown": one of four words, never the User-Agent itself.
const CRAWLER = /bot\b|bot[/;) ]|crawl|spider|slurp|archiver|preview|facebookexternalhit|bingpreview|lighthouse|pagespeed|headless|gptbot|chatgpt|claude|anthropic|perplexity|ccbot|bytespider|amazonbot|applebot|duckduck|yandex|baidu|semrush|ahrefs|mj12|dotbot|petalbot/i;
const SCRIPT = /^(?:curl|wget|python|node|undici|axios|go-http-client|okhttp|java|ruby|php|libwww|postman|insomnia|httpie|got |deno|bun|aiohttp|httpx|guzzle|scrapy|restsharp|dart)/i;

/** What kind of client a User-Agent says it is: 'crawler', 'script', 'browser' or 'unnamed'. */
export function refusalClient(userAgent) {
    const agent = typeof userAgent === 'string' ? userAgent.trim() : '';
    if (!agent) return 'unnamed';
    if (CRAWLER.test(agent)) return 'crawler';
    if (SCRIPT.test(agent)) return 'script';
    return /^Mozilla\//.test(agent) ? 'browser' : 'script';
}

/** Where a refusal came from: its page, or for a request with no page the kind of client. */
export function refusalOrigin(source) {
    const page = refusalPage(source?.page);
    return page === 'unknown' && source && 'agent' in source ? `no-page:${refusalClient(source.agent)}` : page;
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

// ── Refusals of a PROVEN signed-in account (RATELIMIT-REFUSALS-NAME-THE-PLAYER-1, 2026-12-21) ──
// The totals above never say who was refused, so one player refused ten times
// in an hour never reached the volume alert, and support could not answer
// "why did it say Too Many Requests to me". apiRateLimit.js passes the account
// only when the sign-in token's signature was verified (verifiedAccountId);
// an unproven token is never recorded under anyone's name. Sampled telemetry
// (a cap ending ':sampled') is never a refusal a person met and is not kept.
// Sent in the same batch to fn_record_rate_limit_account_refusals, which keeps
// the rows 14 days and answers each account's refusals this hour.
const MAX_ACCOUNT_KEYS = 400;
const accounts = new Map();
const accountPages = new Map(); // account -> Map<page, count> for top_page in player refusal alerts
const ACCOUNT_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAMPLED = ':sampled';

// ── Counters that came close: 80% of the cap in one window (RATELIMIT-NEAR-MISS-1) ──
// Counted in memory exactly like refusals and sent in the same batch, so a
// busy route costs no database write per request. apiRateLimit.js notes a
// counter once per window, on the request that reaches NEAR_MISS_SHARE of it.
export const NEAR_MISS_SHARE = 0.8;
const MAX_NEAR_MISS_KEYS = 200;
const nearMisses = new Map();

/** The count at which a counter of this cap has come close, or 0 when the cap is too small to say. */
export function nearMissAt(max) {
    const cap = Math.trunc(Number(max));
    if (!Number.isFinite(cap) || cap < 1) return 0;
    const at = Math.ceil(cap * NEAR_MISS_SHARE);
    return at < cap ? at : 0;
}

async function post(send, url, key, rpc, rows) {
    return send(`${url}/rest/v1/rpc/${rpc}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` },
        body: JSON.stringify({ p_rows: rows }),
    });
}

// Each detail record is best effort: a failed send keeps its counts for the
// next batch (bounded like the totals) and never throws into the batch.
function takeBatch(map) {
    const batch = [...map.entries()].slice(0, MAX_ROWS);
    for (const [name] of batch) map.delete(name);
    return batch;
}
function putBack(map, batch, limit) {
    for (const [name, n] of batch) if (map.has(name) || map.size < limit) map.set(name, (map.get(name) || 0) + n);
}

async function sendAccounts(send, url, key, deps) {
    if (accounts.size === 0) return;
    const batch = takeBatch(accounts);
    const rows = batch.map(([name, n]) => { const [account, route, cap] = name.split(SEPARATOR); return { account, route, cap, n }; });
    const topPageByAccount = new Map();
    for (const { account } of rows) {
        const pages = accountPages.get(account);
        if (pages && pages.size > 0) {
            const [topPage] = [...pages.entries()].sort((a, b) => b[1] - a[1])[0];
            if (topPage && topPage !== 'unknown') topPageByAccount.set(account, topPage);
        }
    }
    try {
        const response = await post(send, url, key, 'fn_record_rate_limit_account_refusals', rows);
        if (!response?.ok) throw new Error(`account refusal record answered ${response?.status}`);
        for (const { account } of rows) accountPages.delete(account);
        const rawAnswer = await response.json().catch(() => null);
        const answer = Array.isArray(rawAnswer)
            ? rawAnswer.map((entry) => {
                const topPage = entry?.account ? topPageByAccount.get(String(entry.account).toLowerCase()) : null;
                return topPage && !entry.top_page ? { ...entry, top_page: topPage } : entry;
            })
            : rawAnswer;
        await (deps.playerAlert || alertOnPlayerRefusals)(answer, { env: deps.env || globalThis.process?.env || {}, fetch: send, url, key });
    } catch {
        putBack(accounts, batch, MAX_ACCOUNT_KEYS);
    }
}

async function sendNearMisses(send, url, key) {
    if (nearMisses.size === 0) return;
    const batch = takeBatch(nearMisses);
    const rows = batch.map(([name, n]) => { const [route, cap] = name.split(SEPARATOR); return { route, cap, n }; });
    try {
        const response = await post(send, url, key, 'fn_record_rate_limit_near_misses', rows);
        if (!response?.ok) throw new Error(`near-miss record answered ${response?.status}`);
    } catch {
        putBack(nearMisses, batch, MAX_NEAR_MISS_KEYS);
    }
}

/** Send what is pending. Resolves to the number of refusal-total rows the database took, or 0. */
export async function flushRefusals(deps = {}) {
    const { url, key } = environment(deps);
    const send = deps.fetch || globalThis.fetch;
    if (!key || typeof send !== 'function') return 0;
    if (state.pending.size === 0 && accounts.size === 0 && nearMisses.size === 0) return 0;
    state.lastFlushAt = (deps.now || Date.now)();
    if (state.pending.size === 0) {
        // Nothing was refused in this batch, but a player record or a near miss waits.
        await sendAccounts(send, url, key, deps);
        await sendNearMisses(send, url, key);
        return 0;
    }
    const batch = [...state.pending.entries()].slice(0, MAX_ROWS);
    for (const [name] of batch) state.pending.delete(name);
    const rows = batch.map(([name, n]) => { const [route, cap] = name.split(SEPARATOR); return { route, cap, n }; });
    try {
        const response = await post(send, url, key, 'fn_record_rate_limit_refusals', rows);
        if (!response?.ok) throw new Error(`refusal record answered ${response?.status}`);
        // A spike, or a counter that cannot be read, is emailed within the hour
        // (rateLimitRefusalAlert.mjs). It rides on this batch; it has no timer.
        await sendSources(send, url, key);
        await sendAccounts(send, url, key, deps);
        await sendNearMisses(send, url, key);
        await (deps.alert || alertOnRefusals)(rows, { env: deps.env || globalThis.process?.env || {}, fetch: send, url, key });
        return rows.length;
    } catch {
        // Keep the counts for the next batch; never lose them to one bad send.
        putBack(state.pending, batch, MAX_PENDING_KEYS);
        return 0;
    }
}

// One batch per instance per gap, for refusals and near misses alike.
function scheduleFlush(deps) {
    if (state.scheduled) return;
    state.scheduled = true;
    const now = (deps.now || Date.now)();
    const wait = Math.max(BURST_WAIT_MS, MIN_FLUSH_GAP_MS - (now - state.lastFlushAt));
    const sleep = deps.sleep || (ms => new Promise(resolve => { const timer = setTimeout(resolve, ms); timer.unref?.(); }));
    const work = Promise.resolve(sleep(wait)).then(() => { state.scheduled = false; return flushRefusals(deps); }).catch(() => { state.scheduled = false; return 0; });
    const defer = deps.defer === undefined ? platformDefer() : deps.defer;
    if (typeof defer === 'function') { try { defer(work); } catch { /* the batch still runs */ } }
}

/** Count one counter that reached NEAR_MISS_SHARE of its cap. Never throws, never awaits. */
export function noteNearMiss(route, cap, deps = {}) {
    try {
        if (typeof window !== 'undefined') return;
        if (!environment(deps).key) return;
        const name = `${refusalRoute(route) || 'unknown'}${SEPARATOR}${String(cap || 'unknown').slice(0, 40)}`;
        const slot = nearMisses.has(name) || nearMisses.size < MAX_NEAR_MISS_KEYS ? name : `other${SEPARATOR}other`;
        nearMisses.set(slot, (nearMisses.get(slot) || 0) + 1);
        scheduleFlush(deps);
    } catch { /* counting must never break the answer */ }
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
            const from = `${name}${SEPARATOR}${refusalOrigin(source)}${SEPARATOR}${source.signedIn ? 'in' : 'out'}`;
            if (sources.has(from) || sources.size < MAX_SOURCE_KEYS) sources.set(from, (sources.get(from) || 0) + 1);
        }
        // A proven account only, and never a sampled beacon.
        if (source && slot === name && typeof source.account === 'string' && ACCOUNT_SHAPE.test(source.account) && !cleanCap.endsWith(SAMPLED)) {
            const acct = source.account.toLowerCase();
            const who = `${acct}${SEPARATOR}${name}`;
            if (accounts.has(who) || accounts.size < MAX_ACCOUNT_KEYS) accounts.set(who, (accounts.get(who) || 0) + 1);
            const page = refusalOrigin(source);
            if (page && page !== 'unknown' && (accountPages.has(acct) || accountPages.size < MAX_ACCOUNT_KEYS)) {
                const map = accountPages.get(acct) || new Map();
                if (map.has(page) || map.size < 20) map.set(page, (map.get(page) || 0) + 1);
                accountPages.set(acct, map);
            }
        }
        scheduleFlush(deps);
    } catch { /* counting a refusal must never break the answer */ }
}

/** Test seam: what is waiting to be sent, and a reset. */
export const pendingRefusals = () => new Map([...state.pending].map(([name, n]) => [name.replace(SEPARATOR, ' '), n]));
export const pendingRefusalSources = () => new Map([...sources].map(([name, n]) => [name.split(SEPARATOR).join(' '), n]));
export const pendingAccountRefusals = () => new Map([...accounts].map(([name, n]) => [name.split(SEPARATOR).join(' '), n]));
export const pendingNearMisses = () => new Map([...nearMisses].map(([name, n]) => [name.split(SEPARATOR).join(' '), n]));
export function resetRefusalsForTest() { state.pending.clear(); sources.clear(); accounts.clear(); accountPages.clear(); nearMisses.clear(); state.scheduled = false; state.lastFlushAt = 0; }
