/**
 * How many promo-code attempts are allowed, counted in the database so a new
 * server instance or a new session token cannot start a guesser at zero
 * (2026-12-20). Admin-chosen codes can be as short as four characters, and the
 * routes say whether a code exists and what it pays.
 *
 * Every attempt is counted, hit or miss, BEFORE the code is looked up. A
 * counter that cannot be read refuses the attempt.
 *
 * CHECK (signed out, /api/promo/validate-promo-code): per network address.
 * The signup page checks a code once each time it is set (it arrives from the
 * link; it is not typed letter by letter), so one person needs a few. An
 * address can be a whole card room on one connection, and a refused check
 * means the code is not carried into the new account, so the allowance is
 * sized for a room, not for one person.
 *
 * REDEEM (signed in, /api/promo/redeem and /api/promo/redeem-promo-code): per
 * verified account, one counter for both routes. Signup replays a parked code
 * from at most two doors and Settings redeems on a button press.
 */
export const PROMO_CHECKS_PER_WINDOW = 60;
export const PROMO_CHECK_WINDOW_SECONDS = 600;

export const PROMO_REDEEMS_PER_WINDOW = 10;
export const PROMO_REDEEM_WINDOW_SECONDS = 3600;

/** `callerKey` is durableCallerKey(req): an HMAC of the address, or null. */
export function promoCheckLimit(callerKey) {
    return {
        key: callerKey ? `promo-check:${callerKey}` : null,
        max: PROMO_CHECKS_PER_WINDOW,
        windowSeconds: PROMO_CHECK_WINDOW_SECONDS,
    };
}

/** `userId` is the id verified from the session, never a body value. */
export function promoRedeemLimit(userId) {
    return {
        key: userId ? `promo-redeem:${userId}` : null,
        max: PROMO_REDEEMS_PER_WINDOW,
        windowSeconds: PROMO_REDEEM_WINDOW_SECONDS,
    };
}
