/**
 * apiRateLimit.js — Local override of @smarter-poker/commander-shared/lib/apiRateLimit
 *
 * Fixes two bugs in the shared package:
 * 1. getIdentifier: auth.slice(7, 39) captured JWT HEADER bytes (identical for ALL users).
 *    Fixed to use the last 32 chars of the token (signature segment — unique per user+session).
 * 2. X-Forwarded-For leftmost value is client-controlled (spoofable).
 *    Fixed to prefer x-real-ip (set by Vercel infra), then rightmost x-forwarded-for value.
 */

// Re-export the rateLimit function from the shared package but with our fixed applyRateLimit
import { LIMITS } from '@smarter-poker/commander-shared/lib/apiRateLimit.js';
export { LIMITS };
import { noteRefusal } from './rateLimitRefusals.mjs';
// Namespace import: route tests link a double of this module that may supply
// only noteRefusal; a named import of a newer export would fail to link there.
import * as refusalRecord from './rateLimitRefusals.mjs';

const store = new Map();

// Clean up expired entries every 5 min
if (typeof setInterval !== 'undefined') {
    const interval = setInterval(() => {
        const now = Date.now();
        for (const [key, entry] of store.entries()) {
            if (now > entry.reset) store.delete(key);
        }
    }, 5 * 60 * 1000);
    if (interval.unref) interval.unref();
}

function getIpIdentifier(req) {
    // Prefer x-real-ip (set by Vercel infra, not spoofable by client).
    // x-forwarded-for leftmost value is client-controlled and trivially spoofed.
    const realIp = req.headers?.['x-real-ip'];
    if (realIp) return 'ip:' + realIp.trim();

    const forwarded = req.headers?.['x-forwarded-for'];
    if (forwarded) {
        const parts = forwarded.split(',');
        return 'ip:' + parts[parts.length - 1].trim();
    }

    return 'ip:' + (req.socket?.remoteAddress || 'unknown');
}

function getTokenIdentifier(req) {
    // Per-user bucketing: LAST 32 chars of the JWT (signature segment —
    // unique per user+session; the first chars are the same header for all
    // Supabase tokens). NOTE: this value is attacker-supplied and NOT
    // verified here, which is why the IP bucket below is always enforced too.
    const auth = req.headers?.authorization;
    if (auth?.startsWith('Bearer ') && auth.length > 39) {
        return 'u:' + auth.slice(-32);
    }
    return null;
}

// ── A verified sign-in is counted by ACCOUNT (RATELIMIT-VERIFIED-ACCOUNT-1, 2026-12-21) ──
// A Bearer value is caller-supplied, so on its own it cannot be trusted to name
// a caller: that is why the address is always counted too, with 5x headroom
// when a token is present. The cost of that rule fell on real players: every
// signed-in person behind one address (a card room's Wi-Fi, a home game, a
// phone carrier's shared address) drew on the same address allowance, so the
// 14th player in one room was refused on Nightly Trivia and the 7th on Time
// Attack while each was inside their own cap.
//
// A Supabase access token is signed: ES256 with the project's published keys
// (what production issues), or HS256 with SUPABASE_JWT_SECRET. Checking that
// signature is local arithmetic: no database, and no network on the request. A token that
// verifies, has not expired and names an account is proof of WHO is calling,
// so that caller is counted by account alone, at the route's cap. Everything
// else (no token, a made-up token, an expired one, the anon key, a different
// algorithm) is counted exactly as before: by token tail and by address.
// Minting a new token does not reset an account's count, and the only way to
// get another count is another real account.
const UUID_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const verifiedCache = new Map(); // token -> { account, exp }
const VERIFIED_CACHE_MAX = 5000;

function fromBase64Url(text) {
    return Buffer.from(String(text).replace(/-/g, '+').replace(/_/g, '/'), 'base64');
}

// Public signing keys, from the project's published key set
// (<project>/auth/v1/.well-known/jwks.json). They are public by design. The
// set is fetched in the background the first time a token names a key this
// instance does not hold, at most once a minute; a request never waits for
// it. Until the keys arrive a token is simply not proven, which is the old
// behaviour (counted by token and address), never a refusal.
const signingKeys = new Map(); // kid -> KeyObject
let signingKeysAskedAt = 0;
const SIGNING_KEYS_RETRY_MS = 60_000;

function signingKeysUrl() {
    const base = String(process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/+$/, '');
    return /^https:\/\/[a-z0-9.-]+$/i.test(base) ? `${base}/auth/v1/.well-known/jwks.json` : null;
}

/** Test seam and loader: install a published key set. Returns how many keys were accepted. */
export function installSigningKeys(jwks, crypto = nodeCrypto()) {
    let accepted = 0;
    if (!crypto || !Array.isArray(jwks?.keys)) return accepted;
    for (const jwk of jwks.keys.slice(0, 8)) {
        try {
            if (jwk?.kty !== 'EC' || jwk.crv !== 'P-256' || typeof jwk.kid !== 'string' || jwk.d) continue;
            signingKeys.set(jwk.kid, crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y }, format: 'jwk' }));
            accepted += 1;
        } catch { /* a key that does not parse is not a key */ }
    }
    return accepted;
}
export function resetSigningKeysForTest() { signingKeys.clear(); signingKeysAskedAt = 0; verifiedCache.clear(); }
// Test seam: forget every in-memory count. Test files share one process in CI
// (_test-guards-exist imports them all), so two laws that used the same account
// on the same route shared one count: the load law's player 99 started a run
// already over its cap (2026-12-21). A law that counts calls resets first.
export function resetRateLimitCountsForTest() { store.clear(); }

function signingKey(crypto, kid, now) {
    if (typeof kid !== 'string' || !kid) return null;
    const held = signingKeys.get(kid);
    if (held) return held;
    const url = signingKeysUrl();
    if (url && typeof fetch === 'function' && now - signingKeysAskedAt >= SIGNING_KEYS_RETRY_MS) {
        signingKeysAskedAt = now;
        try {
            Promise.resolve(fetch(url, { signal: AbortSignal.timeout(4000) }))
                .then(res => (res && res.ok ? res.json() : null))
                .then(jwks => { if (jwks) installSigningKeys(jwks, crypto); })
                .catch(() => { /* asked again after SIGNING_KEYS_RETRY_MS */ });
        } catch { /* never let key loading touch the request */ }
    }
    return null;
}

/** The account a request's Bearer token proves, or null. Never throws. */
export function verifiedAccountId(req, now = Date.now()) {
    try {
        const auth = req?.headers?.authorization;
        if (typeof auth !== 'string' || !auth.startsWith('Bearer ')) return null;
        const token = auth.slice(7).trim();
        if (token.length < 60 || token.length > 4096) return null;
        const cached = verifiedCache.get(token);
        if (cached) return cached.exp * 1000 > now ? cached.account : null;
        const crypto = nodeCrypto();
        if (!crypto) return null;
        const parts = token.split('.');
        if (parts.length !== 3) return null;
        const header = JSON.parse(fromBase64Url(parts[0]).toString('utf8'));
        const signed = `${parts[0]}.${parts[1]}`;
        const provided = fromBase64Url(parts[2]);
        if (header?.alg === 'ES256') {
            // This project signs access tokens with ES256 (found 2026-12-21: the
            // HS256 check alone proved nobody in production). The public keys are
            // read from the project's own published key set, see signingKey().
            const key = signingKey(crypto, header.kid, now);
            if (!key || provided.length !== 64) return null;
            if (!crypto.verify('sha256', Buffer.from(signed), { key, dsaEncoding: 'ieee-p1363' }, provided)) return null;
        } else if (header?.alg === 'HS256') {
            const secret = process.env.SUPABASE_JWT_SECRET || '';
            if (secret.length < 16) return null;
            const expected = crypto.createHmac('sha256', secret).update(signed).digest();
            if (provided.length !== expected.length || !crypto.timingSafeEqual(provided, expected)) return null;
        } else {
            return null;
        }
        const claims = JSON.parse(fromBase64Url(parts[1]).toString('utf8'));
        const exp = Number(claims?.exp);
        if (!Number.isFinite(exp) || exp * 1000 <= now) return null;
        if (claims.role !== 'authenticated' || typeof claims.sub !== 'string' || !UUID_SHAPE.test(claims.sub)) return null;
        if (verifiedCache.size >= VERIFIED_CACHE_MAX) verifiedCache.clear();
        const account = claims.sub.toLowerCase();
        verifiedCache.set(token, { account, exp });
        return account;
    } catch {
        return null;
    }
}

function bumpBucket(key, now, windowMs) {
    let entry = store.get(key);
    if (!entry || now > entry.reset) {
        entry = { count: 0, reset: now + windowMs };
    }
    entry.count++;
    store.set(key, entry);
    return entry;
}

// ── Internal SSR loopback token (security review F6.2, 2026-12-08) ──────────
// A server-rendered page that calls this app's own API must not be throttled.
// The token that proves such a call used to be the first 32 characters of the
// service-role key, base64 encoded, sent as a request header. Nothing is
// derived from the service-role key any more. The token is
//   HMAC-SHA256(key = INTERNAL_SSR_TOKEN, or CRON_SECRET when that is unset,
//               message = INTERNAL_SSR_TOKEN_LABEL), hex
// so the header carries no part of either secret. INTERNAL_SSR_TOKEN is an
// optional dedicated secret; CRON_SECRET is already set in every environment,
// so no new variable is needed for this to work. With neither set there is no
// bypass and the call is rate limited like any other (the safe failure).
// src/lib/poker-near-me/seriesSeo.mjs builds the same value with Web Crypto
// and sends it only to this app's own fixed origin.
export const INTERNAL_SSR_TOKEN_LABEL = 'sp-internal-ssr:v1';

// node:crypto is reached at call time, not imported: a page that imports an
// API route's helper for getServerSideProps (pages/hub/poker-tours.js does)
// puts this file in the browser build graph, where a node: import fails the
// build (server-only-modules-stay-out-of-page-components.law.test.mjs).
// Where the runtime cannot supply it there is no bypass, which is the safe side.
function nodeCrypto() {
    try {
        return globalThis.process?.getBuiltinModule?.('node:crypto') || null;
    } catch {
        return null;
    }
}

let internalSsrTokenCache = { secret: null, token: null };
function expectedInternalSsrToken(crypto) {
    const secret = process.env.INTERNAL_SSR_TOKEN || process.env.CRON_SECRET || '';
    if (secret.length < 16) return null; // an unset or trivially short secret grants nothing
    if (internalSsrTokenCache.secret !== secret) {
        internalSsrTokenCache = {
            secret,
            token: crypto.createHmac('sha256', secret).update(INTERNAL_SSR_TOKEN_LABEL).digest('hex'),
        };
    }
    return internalSsrTokenCache.token;
}

function isInternalSsrRequest(req) {
    const userAgent = req?.headers?.['user-agent'];
    if (userAgent !== 'sp-ssr') return false;
    const providedToken = req?.headers?.['x-sp-internal-ssr'];
    if (typeof providedToken !== 'string' || !providedToken) return false;
    const crypto = nodeCrypto();
    if (!crypto) return false;
    const expectedToken = expectedInternalSsrToken(crypto);
    if (!expectedToken) return false;
    const provided = Buffer.from(providedToken);
    const expected = Buffer.from(expectedToken);
    return provided.length === expected.length && crypto.timingSafeEqual(provided, expected);
}

// Headroom multiplier for the IP bucket when a Bearer token is present, so
// legitimate shared-IP users (offices, CGNAT) don't starve each other.
const IP_HEADROOM = 5;

// `sampled: true` is for telemetry the page never waits on (speed beacons):
// past the cap it is counted under its own "…:sampled" label, which the hourly
// alert ignores, instead of as a refusal a person met (RATELIMIT-SAMPLED-1).
//
// `signedInUncapped: true` is for a person tidying their own rows: a PROVEN
// account is never refused, and everyone else is counted at the cap
// (NOTIFICATION-DELETE-UNCAPPED-1). Only for a route that can touch nothing
// but the caller's own rows and costs nobody anything.
export function rateLimit(req, { max = 60, windowMs = 60_000, scope = '', sampled = false, signedInUncapped = false } = {}) {
    // Verified internal SSR loopback calls (e.g. from getServerSideProps during crawler index passes)
    // must not be throttled or fail with 429/503.
    if (isInternalSsrRequest(req)) {
        return {
            ok: true,
            remaining: 999999,
            reset: Date.now() + windowMs,
            headers: {
                'X-RateLimit-Limit': '999999',
                'X-RateLimit-Remaining': '999999',
                'X-RateLimit-Reset': String(Math.floor((Date.now() + windowMs) / 1000)),
            },
        };
    }

    // [2026-07-25] DUAL-BUCKET enforcement. The old implementation keyed
    // SOLELY on the Bearer header when one was present — but that value is
    // attacker-supplied and unvalidated, so sending a random 40-char Bearer
    // per request minted a fresh bucket every time: unlimited signup spam on
    // unauthenticated endpoints, and TOTP brute-force via refresh-token
    // rotation on the MFA endpoints. The IP bucket is now ALWAYS enforced;
    // the token bucket is enforced additionally when present.
    // [2026-12-20] ONE COUNTER PER CAP (RATELIMIT-ONE-COUNTER-PER-CAP-1). The counter used to be named by the
    // address alone, so a route that applies two caps to one address (reads
    // at 120 a minute, saves at 30) kept a single count for both, and a save
    // was refused once reads + saves passed the SAVE cap. That is what showed
    // "Too many requests" above the messenger composer: draft re-reads spent
    // the allowance for draft saves. The cap is now part of the counter's
    // name, so traffic under one cap can never use up another cap's allowance.
    const endpoint = `${(req.url?.split('?')[0] || '') + scope}::${max}/${windowMs}`;
    const now = Date.now();

    const account = verifiedAccountId(req, now);
    if (signedInUncapped && account) return { ok: true, remaining: max, reset: now + windowMs, headers: {} };
    const tokenId = account ? null : getTokenIdentifier(req);
    const ipId = getIpIdentifier(req);

    const results = [];
    const capLabel = (bucketMax) => `${max}/${windowMs}${bucketMax === max ? '' : ':address'}${sampled ? ':sampled' : ''}`;
    // A counter that reaches 80% of its cap is noted once per window
    // (RATELIMIT-NEAR-MISS-1): counted in memory, sent with the refusal batch,
    // so routes one busy evening away from refusing people can be seen.
    const comeClose = (entry, bucketMax) => {
        const at = refusalRecord.nearMissAt?.(bucketMax) || 0;
        if (at && entry.count === at) refusalRecord.noteNearMiss?.(req.url, capLabel(bucketMax));
    };
    if (account) {
        // Proven account: counted by account alone (see verifiedAccountId).
        const entry = bumpBucket(`acct:${account}::${endpoint}`, now, windowMs);
        comeClose(entry, max);
        results.push({ max, remaining: Math.max(0, max - entry.count), ok: entry.count <= max, reset: entry.reset });
    } else if (tokenId) {
        const entry = bumpBucket(`${tokenId}::${endpoint}`, now, windowMs);
        comeClose(entry, max);
        results.push({ max, remaining: Math.max(0, max - entry.count), ok: entry.count <= max, reset: entry.reset });
    }
    if (!account) {
        const ipMax = tokenId ? max * IP_HEADROOM : max;
        const entry = bumpBucket(`${ipId}::${endpoint}`, now, windowMs);
        comeClose(entry, ipMax);
        results.push({ max: ipMax, remaining: Math.max(0, ipMax - entry.count), ok: entry.count <= ipMax, reset: entry.reset });
    }

    // Report the failing bucket if any, else the tightest one.
    const rep = results.find((r) => !r.ok) ||
        results.reduce((a, b) => (a.remaining <= b.remaining ? a : b));

    // Every refusal is counted for the Daily Operations Digest (route with ids
    // removed, cap, count; see rateLimitRefusals.mjs). Allowed requests cost nothing.
    if (!rep.ok) {
        // Which page sent it and whether the caller was signed in go to the
        // refusal-source record (ids are removed from both before they are kept).
        const bearer = typeof req.headers?.authorization === 'string' && req.headers.authorization.startsWith('Bearer ');
        noteRefusal(req.url, capLabel(rep.max), {}, { page: req.headers?.referer, signedIn: Boolean(account) || bearer, account: account && !sampled ? account : null, agent: req.headers?.['user-agent'] });
        // `account` reaches the 14-day per-player record only when the token was
        // PROVEN and the call is not sampled (RATELIMIT-REFUSALS-NAME-THE-PLAYER-1).
    }

    return {
        ok: rep.ok,
        remaining: rep.remaining,
        reset: rep.reset,
        retryAfter: rep.ok ? undefined : Math.ceil((rep.reset - now) / 1000),
        headers: {
            'X-RateLimit-Limit': String(rep.max),
            'X-RateLimit-Remaining': String(rep.remaining),
            'X-RateLimit-Reset': String(Math.floor(rep.reset / 1000)),
        },
    };
}

export function applyRateLimit(req, res, opts = {}) {
    const result = rateLimit(req, opts);
    Object.entries(result.headers || {}).forEach(([k, v]) => res.setHeader(k, v));
    if (!result.ok && opts.sampled) {
        // A sample past its cap is not stored and nobody is told to wait.
        res.setHeader('Cache-Control', 'private, no-store');
        res.status(202).json({ ok: true, recorded: false, sampled: true });
        return false;
    }
    if (!result.ok) {
        res.setHeader('Cache-Control', 'private, no-store');
        if (result.retryAfter) res.setHeader('Retry-After', String(result.retryAfter));
        res.status(429).json({
            success: false,
            error: 'Too many requests',
            message: 'Rate limit exceeded. Please try again later.',
            retryAfter: result.retryAfter,
        });
        return false;
    }
    return true;
}

// A durable counter that could not be read refuses the request (it fails safe).
// That refusal is recorded under "unavailable:<what was being counted>" so it
// shows in the digest and is emailed within the hour: until 2026-12-21 it was
// only a console line. The key's last part (account or address) is dropped.
function noteUnreadableCounter(key) {
    noteRefusal(`unavailable:${String(key).split(':').slice(0, -1).join(':') || 'key'}`, 'counter-unreadable');
}

/** Durable companion for expensive authenticated routes. */
export async function applyDurableRateLimit(supabase, res, {
    key, max = 30, windowSeconds = 60,
} = {}) {
    if (!supabase || !key) {
        res.status(503).json({ success: false, error: 'Rate-limit authority unavailable' });
        return false;
    }
    const { data, error } = await supabase.rpc('check_rate_limit_strict', {
        p_key: String(key).slice(0, 240),
        p_limit: Math.max(1, Math.trunc(max)),
        p_window_seconds: Math.max(1, Math.trunc(windowSeconds)),
    });
    if (error) {
        console.warn('[RateLimit] Durable authority failed closed:', error.message);
        noteUnreadableCounter(key);
        res.status(503).json({ success: false, error: 'Request protection is temporarily unavailable' });
        return false;
    }
    if (data !== true) {
        noteRefusal(`durable:${String(key).split(':').slice(0, -1).join(':') || 'key'}`, `${Math.max(1, Math.trunc(max))}/${Math.max(1, Math.trunc(windowSeconds))}s`);
        res.setHeader('Retry-After', String(windowSeconds));
        res.status(429).json({ success: false, error: 'Too many requests', retryAfter: windowSeconds });
        return false;
    }
    return true;
}

// ── Durable cap for writes that take signed-out callers (2026-12-10, WH-D6) ──
// The in-memory buckets above live in one serverless instance: a new instance
// starts every caller at zero, so on their own they do not bound how many rows
// a signed-out caller can add to a first-party table. These two helpers put
// the same durable counter the paid routes use (check_rate_limit_strict) in
// front of such a write, without answering for the route: the caller decides
// what "over the cap" looks like (for telemetry: the row is not recorded and
// the page is not sent an error).

/**
 * A stable, non-reversible name for the network address a request came from,
 * for use inside a durable rate-limit key. The address itself is never stored:
 * the key carries an HMAC of it under a server secret (INTERNAL_SSR_TOKEN, or
 * CRON_SECRET), so a reader of rate_limit_buckets cannot list addresses.
 * Returns null when no secret of usable length is set or the runtime has no
 * node:crypto; callers treat null as "cannot count", which is the refusing side.
 */
export function durableCallerKey(req) {
    const crypto = nodeCrypto();
    const secret = process.env.INTERNAL_SSR_TOKEN || process.env.CRON_SECRET || '';
    if (!crypto || secret.length < 16) return null;
    const address = getIpIdentifier(req);
    return 'a:' + crypto.createHmac('sha256', secret).update('sp-durable-caller:v1:' + address).digest('hex').slice(0, 32);
}

/**
 * Count one hit against a durable key. True only when the database counted the
 * hit and it is inside the cap. Every other outcome (no client, no key, a
 * database error, a thrown call, over the cap) is false. Never writes to res.
 */
export async function durableRateLimitAllows(supabase, { key, max = 30, windowSeconds = 60 } = {}) {
    if (!supabase || !key) return false;
    try {
        const { data, error } = await supabase.rpc('check_rate_limit_strict', {
            p_key: String(key).slice(0, 240),
            p_limit: Math.max(1, Math.trunc(max)),
            p_window_seconds: Math.max(1, Math.trunc(windowSeconds)),
        });
        if (error) {
            console.warn('[RateLimit] Durable authority failed closed:', error.message);
            noteUnreadableCounter(key);
            return false;
        }
        return data === true;
    } catch (err) {
        console.warn('[RateLimit] Durable authority failed closed:', err?.message || err);
        noteUnreadableCounter(key);
        return false;
    }
}
