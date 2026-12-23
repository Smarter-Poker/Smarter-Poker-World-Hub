/**
 * Shared, per-account cache for the authenticated PvP quote (2026-12-22).
 *
 * The quote (/api/trivia/pvp/quote) is the only authority on whether this
 * account may play its first PvP match free. Two surfaces read it: the PvP
 * call to action in the Trivia lobby and the "First Match Free" badge on the
 * World Hub's Trivia card. They share this one cache so walking from the hub
 * into the lobby within the window costs one request, not two, and so both
 * surfaces always agree on what the server said.
 *
 * - The read is keyed by account: a sign-out or account switch never reuses
 *   another account's answer.
 * - Concurrent readers share one in-flight request.
 * - A refused answer (401, 503 while PvP is not released, a failed RPC) is
 *   remembered as "no quote" for the window so a closed feature is not
 *   hammered; a network failure is not remembered and is retried next time.
 * - The fetch is injected (the browser passes authedFetch) so this module has
 *   no browser or Supabase dependency and is pinned by node tests.
 */

export const PVP_QUOTE_PATH = '/api/trivia/pvp/quote';
export const PVP_QUOTE_CACHE_TTL_MS = 30_000;

const quoteCache = new Map();

/** Test seam and account-switch hook: forget every cached quote. */
export function resetPvpQuoteCache() {
    quoteCache.clear();
}

/**
 * @param {string|null} accountKey  the signed-in account; no key, no request
 * @param {object} options
 * @param {Function} options.fetchImpl  authedFetch in the browser
 * @param {number} [options.nowMs]
 * @returns {Promise<object|null>} the quote DTO, or null when none is available
 */
export function readPvpQuote(accountKey, { fetchImpl, nowMs = Date.now() } = {}) {
    if (typeof accountKey !== 'string' || accountKey.length === 0) return Promise.resolve(null);
    if (typeof fetchImpl !== 'function') return Promise.resolve(null);
    const cached = quoteCache.get(accountKey);
    if (cached?.promise) return cached.promise;
    if (cached && nowMs - cached.at < PVP_QUOTE_CACHE_TTL_MS) return Promise.resolve(cached.quote);
    let promise;
    try {
        promise = Promise.resolve(fetchImpl(PVP_QUOTE_PATH, { method: 'GET', cache: 'no-store', credentials: 'same-origin' }));
    } catch (_error) {
        promise = Promise.reject(_error);
    }
    promise = promise
        .then((resp) => (resp && resp.ok ? Promise.resolve(resp.json()).catch(() => null) : null))
        .then((payload) => {
            const quote = payload && typeof payload === 'object' && payload.success === true ? payload : null;
            quoteCache.set(accountKey, { quote, at: Date.now(), promise: null });
            return quote;
        })
        .catch(() => {
            quoteCache.delete(accountKey);
            return null;
        });
    quoteCache.set(accountKey, { quote: null, at: 0, promise });
    return promise;
}
