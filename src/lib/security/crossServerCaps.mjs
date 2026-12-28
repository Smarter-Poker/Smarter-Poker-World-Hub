/**
 * Caps that are counted in the database, so a new server instance or a new
 * session token cannot start a caller at zero (2026-12-21).
 *
 * The in-memory limiter (src/lib/apiRateLimit.js) keeps its counters inside
 * one server instance. On these routes going past the cap costs money
 * or sends mail, and each is called a few times per person, so one
 * database round trip per request is the right price:
 *
 *   POST /api/email/verify-code  (action resend)   signed in
 *     Sends a "verify your email" message to the account's address, and with
 *     `newEmail` first rewrites that address to anything the caller types.
 *     The 60 second cooldown is skipped when the address changes and does not
 *     exist for an account with no offer row, and every send makes a new
 *     6-digit code with five fresh guesses.
 *
 *   POST /api/news/subscribe  (ordinary subscribe)  signed out allowed
 *     Adds any address to the newsletter list and mails it a welcome message.
 *
 *   POST /api/social/geocode-locations              signed in
 *     Up to ten address lookups per request, each falling through to the
 *     billed Google Geocoding API when the free one has no answer.
 *
 *   POST /api/live-help/report-bug                  signed out allowed
 *     Files a support ticket and mails the fixed support inbox on every call.
 *     Past the cap a caller could fill that inbox, and spend the mail
 *     account's sending allowance, by reaching new server instances.
 *
 * Each helper returns { key, max, windowSeconds } for applyDurableRateLimit /
 * countDurable. A null key means "cannot be counted"; both callers refuse it.
 * Signed-in callers are named by the account id verified from the session,
 * signed-out callers by durableCallerKey(req) (an HMAC of the address).
 */

/** Resends are a button press behind a 60 second cooldown; a typo fix is one more. */
export const EMAIL_CODE_SENDS_PER_WINDOW = 10;
export const EMAIL_CODE_SEND_WINDOW_SECONDS = 3600;

/**
 * One person subscribes once. An address can be a whole card room on one
 * connection, so the allowance is sized for a room, not for one person.
 */
export const NEWSLETTER_SIGNUPS_PER_WINDOW = 20;
export const NEWSLETTER_SIGNUP_WINDOW_SECONDS = 3600;

/**
 * The page dashboard sends one request per save that has a location it has not
 * placed yet. Twenty an hour is at most 200 billed lookups an hour per account.
 */
export const PAGE_GEOCODE_REQUESTS_PER_WINDOW = 20;
export const PAGE_GEOCODE_WINDOW_SECONDS = 3600;

/** `userId` is the id verified from the session, never a body value. */
export function emailCodeSendLimit(userId) {
    return {
        key: userId ? `email-code-send:${userId}` : null,
        max: EMAIL_CODE_SENDS_PER_WINDOW,
        windowSeconds: EMAIL_CODE_SEND_WINDOW_SECONDS,
    };
}

/**
 * `ownerId` is set only when the session's own email is the address being
 * subscribed; otherwise the caller is named by `callerKey` (durableCallerKey).
 */
export function newsletterSignupLimit({ ownerId = null, callerKey = null } = {}) {
    const who = ownerId ? `u:${ownerId}` : callerKey;
    return {
        key: who ? `newsletter-signup:${who}` : null,
        max: NEWSLETTER_SIGNUPS_PER_WINDOW,
        windowSeconds: NEWSLETTER_SIGNUP_WINDOW_SECONDS,
    };
}

/** `userId` is the id verified from the session, never a body value. */
export function pageGeocodeLimit(userId) {
    return {
        key: userId ? `page-geocode:${userId}` : null,
        max: PAGE_GEOCODE_REQUESTS_PER_WINDOW,
        windowSeconds: PAGE_GEOCODE_WINDOW_SECONDS,
    };
}

/**
 * A person reports a bug when they hit one: a few in a bad session. Ten an
 * hour per account is past anything an honest person files by hand. A
 * signed-out report is counted by address, and an address can be a whole card
 * room on one connection, so that allowance is sized for a room.
 */
export const BUG_REPORTS_PER_ACCOUNT_PER_WINDOW = 10;
export const BUG_REPORTS_PER_ADDRESS_PER_WINDOW = 20;
export const BUG_REPORT_WINDOW_SECONDS = 3600;

/**
 * `userId` is the id verified from the session, never a body value; without
 * one the caller is named by `callerKey` (durableCallerKey).
 */
export function bugReportLimit({ userId = null, callerKey = null } = {}) {
    const who = userId ? `u:${userId}` : callerKey;
    return {
        key: who ? `bug-report:${who}` : null,
        max: userId ? BUG_REPORTS_PER_ACCOUNT_PER_WINDOW : BUG_REPORTS_PER_ADDRESS_PER_WINDOW,
        windowSeconds: BUG_REPORT_WINDOW_SECONDS,
    };
}

/**
 * POST /api/offerwall/missing-claim
 * One started task can be claimed once. Five new claims an hour is more than
 * a player with several late partners needs, and few enough that a script
 * cannot fill the owner queue. Counted by the signed-in account.
 */
export const MISSING_CREDIT_CLAIMS_PER_ACCOUNT_PER_WINDOW = 5;
export const MISSING_CREDIT_CLAIM_WINDOW_SECONDS = 3600;

export function missingCreditClaimLimit({ userId = null } = {}) {
    return {
        key: userId ? `missing-credit:${userId}` : null,
        max: MISSING_CREDIT_CLAIMS_PER_ACCOUNT_PER_WINDOW,
        windowSeconds: MISSING_CREDIT_CLAIM_WINDOW_SECONDS,
    };
}

/**
 * POST /api/retention/weekly-games-subscribe
 * One person asks for a confirmation email. An address can be a whole card
 * room on one connection, so the signed-out allowance is sized for a room.
 */
export const WEEKLY_GAMES_SIGNUPS_PER_WINDOW = 20;
export const WEEKLY_GAMES_SIGNUP_WINDOW_SECONDS = 3600;

export function weeklyGamesSignupLimit({ ownerId = null, callerKey = null } = {}) {
    const who = ownerId ? `u:${ownerId}` : callerKey;
    return {
        key: who ? `weekly-games-signup:${who}` : null,
        max: WEEKLY_GAMES_SIGNUPS_PER_WINDOW,
        windowSeconds: WEEKLY_GAMES_SIGNUP_WINDOW_SECONDS,
    };
}

/**
 * The same route mails an address its caller has not proved is theirs, so the
 * address has its own count whoever asks: three in a day, then nothing.
 */
export function weeklyGamesAddressLimit(addressHash) {
    return { key: addressHash ? `weekly-games-to:${addressHash}` : null, max: 3, windowSeconds: 86400 };
}
