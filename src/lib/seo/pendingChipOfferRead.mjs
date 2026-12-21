// One paced reader for "does this account have a club chip offer waiting".
//
// CHIP-OFFER-READ-IS-PACED-1 (2026-12-21). What happened: on 2026-12-21 at
// 04:23 UTC the refusal record showed 119 refusals in one minute on
// /api/club-arena/my-pending-chip-offer (120 reads a minute), for one person
// who had touched nothing.
//
// Cause: KingsClubOfferBanner is on every page and asked the route again on
// EVERY `storage` event. A browser sends that event to every other document
// of the site (another tab, and the World Hub page shown inside a Club Arena
// "+" tab) each time ANY key of localStorage changes, not only the sign-in
// key. A page that saves its own state a few times a second (a table, a
// trainer, the messenger) therefore made every other open page ask a few
// times a second, and a refused answer changed nothing: the next write asked
// again, inside the refused minute.
//
// What this file guarantees, whatever events arrive:
//   - only a change of the sign-in keys counts as "the account may have
//     changed" (isSignInStorageEvent);
//   - one account is asked at most once per CHIP_OFFER_MIN_GAP_MS; in between
//     every caller gets the last answer, and callers that arrive while a
//     request is in flight share it;
//   - after a refusal (HTTP 429) nothing is asked until the time the server
//     named has passed.
// The most this page can ask is CHIP_OFFER_CEILING_PER_MINUTE per account,
// against a cap of 120.
//
// Pure: fetch and the clock are injected (the law test does).

import { retryAfterMs } from '../retryAfter.mjs';

export const CHIP_OFFER_PATH = '/api/club-arena/my-pending-chip-offer';

/** One account is asked at most this often by one page. */
export const CHIP_OFFER_MIN_GAP_MS = 30_000;

/** The most one page asks for one account in any minute (two gaps and the first). */
export const CHIP_OFFER_CEILING_PER_MINUTE = Math.floor(60_000 / CHIP_OFFER_MIN_GAP_MS) + 1;

const SIGN_IN_KEY = /^(smarter-poker-auth|sb-.*-auth-token)$/;

/**
 * Is this `storage` event about the sign-in? A null key means the whole store
 * was cleared (a sign-out does that). Every other key is some page saving its
 * own state and says nothing about who is signed in.
 */
export function isSignInStorageEvent(event) {
    if (!event || event.type !== 'storage') return true;
    const key = event.key;
    return key === null || key === undefined || SIGN_IN_KEY.test(String(key));
}

/** The account a sign-in token belongs to; the token itself when it cannot be read. */
export function accountOfToken(token) {
    try {
        const payload = String(token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
        const subject = JSON.parse(globalThis.atob(payload))?.sub;
        if (typeof subject === 'string' && subject) return subject;
    } catch (_) {
        /* not a readable token: fall through */
    }
    return String(token);
}

export function createPendingChipOfferReader({
    fetch: doFetch = (...args) => globalThis.fetch(...args),
    now = () => Date.now(),
    minGapMs = CHIP_OFFER_MIN_GAP_MS,
} = {}) {
    /** account -> { askedAt, answer, inFlight } */
    const accounts = new Map();
    let refusedUntil = 0;

    async function ask(token, entry) {
        try {
            const response = await doFetch(CHIP_OFFER_PATH, {
                credentials: 'include',
                headers: { Authorization: `Bearer ${token}` },
            });
            if (response?.status === 429) {
                let payload = null;
                try { payload = await response.json(); } catch (_) { payload = null; }
                refusedUntil = Math.max(refusedUntil, now() + retryAfterMs(response, payload, { fallbackMs: 60_000 }));
                return entry.answer;
            }
            const json = response?.ok ? await response.json() : null;
            entry.answer = json?.success && json.hasOffer ? json : null;
        } catch (_) {
            /* non-blocking: keep the last answer */
        }
        return entry.answer;
    }

    return {
        /**
         * The offer waiting for the account of `token`, or null. Never asks the
         * server more often than the gap allows, and never inside a refused window.
         */
        read(token) {
            if (!token) return Promise.resolve(null);
            const account = accountOfToken(token);
            let entry = accounts.get(account);
            if (!entry) {
                // One page holds one signed-in account at a time; a new one replaces the old.
                accounts.clear();
                entry = { askedAt: -Infinity, answer: null, inFlight: null };
                accounts.set(account, entry);
            }
            if (entry.inFlight) return entry.inFlight;
            const at = now();
            if (at < refusedUntil || at - entry.askedAt < minGapMs) return Promise.resolve(entry.answer);
            entry.askedAt = at;
            entry.inFlight = ask(token, entry).finally(() => { entry.inFlight = null; });
            return entry.inFlight;
        },
        /** The offer was claimed here: do not show the remembered answer again. */
        forget() {
            for (const entry of accounts.values()) entry.answer = null;
        },
        /** Milliseconds left of a refused window (0 when open). */
        refusedForMs() {
            return Math.max(0, refusedUntil - now());
        },
    };
}

/** The one reader of a page. Every mount of the banner shares it. */
export const pendingChipOfferReader = createPendingChipOfferReader();
