/**
 * How many promo-code attempts are allowed, counted in the database so a new
 * server instance or a new session token cannot start a guesser at zero
 * (2026-12-20). Admin-chosen codes can be as short as four characters, and the
 * routes say whether a code exists and what it pays.
 *
 * CHECK (signed out, /api/promo/validate-promo-code; PROMO-WRONG-GUESSES-ONLY-1): per network address,
 * and an address can be a whole card room on one connection, where many new
 * players check the SAME real code on promo night (2026-12-21). So the check
 * has two counters:
 *
 *   - WRONG GUESSES: only a code that does not exist is counted, in the
 *     database (fn_rate_limit_hit, the lockout counter Commander already uses),
 *     and an address over the allowance is locked out for a while. Before any
 *     lookup the route asks fn_rate_limit_blocked, which reads the lockout
 *     WITHOUT counting, so a locked-out address learns nothing, not even about
 *     a real code. A real code, even an expired or used-up one, is never a
 *     guess and is never counted here.
 *   - EVERY CHECK: a coarse ceiling sized for a room of
 *     SIGNED_OUT_ROOM_PEOPLE, counted before the lookup, so one address cannot
 *     read the codes table without bound.
 *
 * A counter that cannot be read or written refuses with 503 and gives no
 * answer about the code. Until this date every check counted as a guess, so a
 * room checking one real code ran out of allowance at 60 checks.
 *
 * REDEEM (signed in, /api/promo/redeem and /api/promo/redeem-promo-code): per
 * verified account, one counter for both routes. Signup replays a parked code
 * from at most two doors and Settings redeems on a button press.
 */
import { SIGNED_OUT_ROOM_PEOPLE } from '../requestPace/sharedAddressRoom.mjs';

/** One person's checks in ten minutes: a few, and some typing slips. */
export const PROMO_CHECKS_PER_PERSON = 60;
/** Every check from one address, real code or not: a room of people. */
export const PROMO_CHECKS_PER_WINDOW = PROMO_CHECKS_PER_PERSON * SIGNED_OUT_ROOM_PEOPLE;
export const PROMO_CHECK_WINDOW_SECONDS = 600;

/**
 * Codes that do not exist, per person in ten minutes. The sign-up page checks
 * while the code is typed (at most one check every 2.5 s), so a half-typed
 * code is a wrong code: a slow typist makes three or four, plus a slip.
 */
export const PROMO_WRONG_GUESSES_PER_PERSON = 6;
/** Wrong codes from one address before it is locked out: a room of people typing. */
export const PROMO_WRONG_GUESSES_PER_WINDOW = PROMO_WRONG_GUESSES_PER_PERSON * SIGNED_OUT_ROOM_PEOPLE;
export const PROMO_WRONG_GUESS_WINDOW_MINUTES = 10;
export const PROMO_WRONG_GUESS_LOCKOUT_MINUTES = 15;
export const PROMO_WRONG_GUESS_ENDPOINT = 'promo-wrong-guess';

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

/**
 * Is this address locked out for wrong guesses? Reads the lockout without
 * counting. { ok: true } to go on, { ok: false, retryAfter } when locked out,
 * { ok: false, unreadable: true } when the database could not answer.
 */
export async function promoGuessingAllowed(supabase, callerKey) {
    if (!supabase || !callerKey) return { ok: false, unreadable: true };
    try {
        const { data, error } = await supabase.rpc('fn_rate_limit_blocked', {
            p_identifier: callerKey, p_endpoint: PROMO_WRONG_GUESS_ENDPOINT, p_identifier_type: 'ip',
        });
        if (error || typeof data !== 'number') return { ok: false, unreadable: true };
        return data > 0 ? { ok: false, retryAfter: data } : { ok: true };
    } catch {
        return { ok: false, unreadable: true };
    }
}

/**
 * Count one wrong guess. { ok: true } when it is inside the allowance,
 * { ok: false, retryAfter } when this guess went over (the address is now
 * locked out), { ok: false, unreadable: true } when it could not be counted.
 */
export async function countPromoWrongGuess(supabase, callerKey) {
    if (!supabase || !callerKey) return { ok: false, unreadable: true };
    try {
        const { data, error } = await supabase.rpc('fn_rate_limit_hit', {
            p_identifier: callerKey,
            p_endpoint: PROMO_WRONG_GUESS_ENDPOINT,
            p_max_requests: PROMO_WRONG_GUESSES_PER_WINDOW,
            p_window_minutes: PROMO_WRONG_GUESS_WINDOW_MINUTES,
            p_lockout_minutes: PROMO_WRONG_GUESS_LOCKOUT_MINUTES,
            p_identifier_type: 'ip',
        });
        if (error || !data || typeof data.allowed !== 'boolean') return { ok: false, unreadable: true };
        return data.allowed ? { ok: true } : { ok: false, retryAfter: Math.max(1, Number(data.retry_after) || 60) };
    } catch {
        return { ok: false, unreadable: true };
    }
}
