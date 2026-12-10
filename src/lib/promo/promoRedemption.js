/**
 * The two steps of a promo code redemption that must not be read-then-write
 * (2026-12-10, route audit WH-D4). Used by /api/promo/redeem and
 * /api/promo/redeem-promo-code.
 *
 * 1. THE USE CAP. Both routes read `times_used`, compared it with `max_uses`,
 *    granted the reward, and at the very end wrote `times_used: <the value
 *    read> + 1`. Two accounts redeeming a code with one use left both passed
 *    the comparison and both were paid, and the counter then recorded one use.
 *    A code capped at 100 redemptions could be redeemed by as many accounts as
 *    arrived inside the same moment.
 *
 *    claimPromoCodeUse takes a use BEFORE anything is granted, with one
 *    conditional UPDATE: "set times_used = N + 1 where id = ? and
 *    times_used = N and is_active". Postgres applies that to one row
 *    atomically, so of any number of callers that all saw N, exactly one
 *    moves the counter; the others match zero rows, read the counter again
 *    and either try for the next use or are told the cap is reached. The
 *    counter can never pass max_uses. (PostgREST cannot express
 *    `times_used = times_used + 1` or compare two columns, so the observed
 *    value is the condition. There is no database function for this; a
 *    single function that counts and inserts in one transaction would also
 *    remove the short window described on releasePromoCodeUse.)
 *
 * 2. THE VIP DATE. /api/promo/redeem-promo-code set vip_expires_at to "now
 *    plus N days" and /api/promo/redeem did the same for a free trial, which
 *    SHORTENED a longer membership (and turned a lifetime one, stored as
 *    is_vip with no expiry, into N days). grantVipUntil only ever moves the
 *    date later, and the UPDATE itself carries that condition.
 */

const CLAIM_ATTEMPTS = 6;

/**
 * Take one use of a promo code, or say why not.
 *   { ok: true, timesUsed }
 *   { ok: false, reason: 'cap_reached' | 'inactive' | 'busy' | 'error', error? }
 * `promo` is the row the route already read: { id, times_used, max_uses }.
 */
export async function claimPromoCodeUse(db, promo) {
    let observed = Number.isInteger(promo?.times_used) ? promo.times_used : 0;
    let maxUses = promo?.max_uses ?? null;
    for (let attempt = 0; attempt < CLAIM_ATTEMPTS; attempt += 1) {
        if (maxUses !== null && observed >= maxUses) return { ok: false, reason: 'cap_reached' };
        const { data: claimed, error } = await db
            .from('promo_codes')
            .update({ times_used: observed + 1 })
            .eq('id', promo.id)
            .eq('times_used', observed)
            .eq('is_active', true)
            .select('id, times_used');
        if (error) return { ok: false, reason: 'error', error };
        if (Array.isArray(claimed) && claimed.length === 1) return { ok: true, timesUsed: observed + 1 };

        // Zero rows: another redemption moved the counter, or the code was
        // switched off. Read what is true now and decide again.
        const { data: current, error: readError } = await db
            .from('promo_codes')
            .select('times_used, max_uses, is_active')
            .eq('id', promo.id)
            .maybeSingle();
        if (readError) return { ok: false, reason: 'error', error: readError };
        if (!current || current.is_active !== true) return { ok: false, reason: 'inactive' };
        observed = Number.isInteger(current.times_used) ? current.times_used : 0;
        maxUses = current.max_uses ?? null;
    }
    return { ok: false, reason: 'busy' };
}

/**
 * Give a claimed use back after the reward could not be applied, so a failed
 * grant does not spend one of a capped code's uses. Same conditional write,
 * downward. Best effort: if it cannot be given back the code has one use
 * fewer than it should, which is the safe direction, and it is logged.
 */
export async function releasePromoCodeUse(db, promoId, label = '') {
    try {
        for (let attempt = 0; attempt < CLAIM_ATTEMPTS; attempt += 1) {
            const { data: current, error: readError } = await db
                .from('promo_codes')
                .select('times_used')
                .eq('id', promoId)
                .maybeSingle();
            if (readError) throw readError;
            const observed = Number.isInteger(current?.times_used) ? current.times_used : 0;
            if (observed <= 0) return true;
            const { data: released, error } = await db
                .from('promo_codes')
                .update({ times_used: observed - 1 })
                .eq('id', promoId)
                .eq('times_used', observed)
                .select('id');
            if (error) throw error;
            if (Array.isArray(released) && released.length === 1) return true;
        }
        throw new Error('the counter kept moving');
    } catch (error) {
        console.error(`[promo] a claimed use of code ${promoId} was NOT given back (${label}):`, error?.message || error);
        return false;
    }
}

/**
 * Make the account VIP until at least `until` (a Date). Never moves an
 * existing expiry earlier, and leaves a membership with no expiry (lifetime)
 * exactly as it is.
 *   { ok: true, expiresAt: <ISO string or null for no expiry>, extended: boolean }
 *   { ok: false, error }
 * `extendDays` adds the days to the later of now and the current
 * expiry (the Settings page's "extend" behaviour) instead of using `until`.
 */
export async function grantVipUntil(db, userId, { until = null, extendDays = null, now = new Date() } = {}) {
    const { data: profile, error: readError } = await db
        .from('profiles')
        .select('is_vip, vip_expires_at')
        .eq('id', userId)
        .maybeSingle();
    if (readError) return { ok: false, error: readError };
    if (!profile) return { ok: false, error: new Error(`VIP grant found no profile for user ${userId}`) };

    // VIP with no expiry is a lifetime membership. A dated grant adds nothing
    // to it and must not put a date on it.
    if (profile.is_vip === true && !profile.vip_expires_at) {
        return { ok: true, expiresAt: null, extended: false };
    }

    const currentMs = profile.vip_expires_at ? new Date(profile.vip_expires_at).getTime() : NaN;
    const hasCurrent = Number.isFinite(currentMs);
    let candidateMs;
    if (Number.isFinite(extendDays)) {
        const startMs = hasCurrent && currentMs > now.getTime() ? currentMs : now.getTime();
        candidateMs = startMs + extendDays * 24 * 60 * 60 * 1000;
    } else {
        candidateMs = until instanceof Date ? until.getTime() : NaN;
    }
    if (!Number.isFinite(candidateMs)) return { ok: false, error: new Error('VIP grant has no valid end date') };

    if (hasCurrent && currentMs >= candidateMs) {
        // Already VIP for longer than this grant. Keep the date; make sure the
        // flag agrees with it.
        if (profile.is_vip !== true && currentMs > now.getTime()) {
            const { error } = await db.from('profiles').update({ is_vip: true }).eq('id', userId).select('id');
            if (error) return { ok: false, error };
        }
        return { ok: true, expiresAt: new Date(currentMs).toISOString(), extended: false };
    }

    const candidateIso = new Date(candidateMs).toISOString();
    // The condition is in the UPDATE: only a row whose expiry is earlier than
    // the new date (or that has no membership at all) is written. A longer
    // membership that landed since the read above is not overwritten.
    const { data: rows, error } = await db
        .from('profiles')
        .update({ is_vip: true, vip_expires_at: candidateIso })
        .eq('id', userId)
        .or(`vip_expires_at.lt.${candidateIso},and(vip_expires_at.is.null,is_vip.is.false),and(vip_expires_at.is.null,is_vip.is.null)`)
        .select('id');
    if (error) return { ok: false, error };
    if (Array.isArray(rows) && rows.length === 1) return { ok: true, expiresAt: candidateIso, extended: true };

    // Zero rows: a longer or lifetime membership arrived in between. That is
    // a success for the player (they are VIP for at least this long); a
    // profile that is simply not VIP for that long is a failure.
    const { data: after, error: afterError } = await db
        .from('profiles')
        .select('is_vip, vip_expires_at')
        .eq('id', userId)
        .maybeSingle();
    if (afterError) return { ok: false, error: afterError };
    const afterMs = after?.vip_expires_at ? new Date(after.vip_expires_at).getTime() : NaN;
    if (after?.is_vip === true && (!after.vip_expires_at || afterMs >= candidateMs)) {
        return { ok: true, expiresAt: after.vip_expires_at || null, extended: false };
    }
    return { ok: false, error: new Error(`VIP grant matched zero rows for user ${userId}`) };
}
