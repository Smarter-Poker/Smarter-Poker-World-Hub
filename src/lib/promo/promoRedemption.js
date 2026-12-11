/**
 * The two steps of a promo code redemption that must not be read-then-write
 * (2026-12-10, route audit WH-D4). Used by /api/promo/redeem and
 * /api/promo/redeem-promo-code.
 *
 * 1. THE CLAIM. Both routes read the code, read the caller's redemption,
 *    INSERTed the redemption row and then moved `times_used` with a separate
 *    conditional UPDATE. The row and the counter were two transactions: a
 *    route that stopped between them (a timeout, a deploy, a lost connection)
 *    left a redemption that no use was taken for, which locked that account
 *    out of the code for ever and left the counter one short; a failed
 *    give-back left the reverse.
 *
 *    claimPromoCode calls public.fn_promo_code_claim (Club Arena migration
 *    20261210071226): one transaction locks the code row, refuses an
 *    inactive, expired, used-up or already redeemed code, inserts the
 *    redemption row and increments times_used. Either both happen or
 *    neither does, and the counter can never pass max_uses. The function is
 *    SECURITY DEFINER and executable by service_role only; the routes pass
 *    the account id they verified from the session, never one from the body.
 *    releasePromoCode calls fn_promo_code_release, the undo when the reward
 *    could not be applied: one transaction removes the redemption row (only
 *    while no reward is recorded on it) and gives the use back.
 *    recordRewardApplied writes what was granted on the redemption row; once
 *    it is there, the release refuses, so a paid redemption is never undone.
 *
 * 2. THE VIP DATE. /api/promo/redeem-promo-code set vip_expires_at to "now
 *    plus N days" and /api/promo/redeem did the same for a free trial, which
 *    SHORTENED a longer membership (and turned a lifetime one, stored as
 *    is_vip with no expiry, into N days). grantVipUntil only ever moves the
 *    date later, and the UPDATE itself carries that condition.
 */

/** The refusals fn_promo_code_claim answers with; anything else is an error. */
export const PROMO_CLAIM_REFUSALS = Object.freeze([
    'not_found', 'inactive', 'expired', 'already_redeemed', 'cap_reached', 'account_required', 'account_not_found',
]);

/**
 * Claim one use of a promo code for a verified account, in one transaction.
 *   { ok: true, redemptionId, promoCodeId, code, description, rewardType, rewardValue, timesUsed, maxUses }
 *   { ok: false, reason: <one of PROMO_CLAIM_REFUSALS> }   nothing was written
 *   { ok: false, reason: 'error', error }                   could not tell; nothing is assumed
 * `db` must be the service-role client.
 */
export async function claimPromoCode(db, code, accountId) {
    let answer;
    try {
        answer = await db.rpc('fn_promo_code_claim', { p_code: String(code ?? ''), p_account_id: accountId });
    } catch (error) {
        return { ok: false, reason: 'error', error };
    }
    const { data, error } = answer || {};
    if (error) return { ok: false, reason: 'error', error };
    if (!data || typeof data !== 'object') return { ok: false, reason: 'error', error: new Error('fn_promo_code_claim returned no verdict') };
    if (data.ok === true) {
        if (!data.redemption_id || !data.promo_code_id) {
            return { ok: false, reason: 'error', error: new Error('fn_promo_code_claim returned ok without a redemption') };
        }
        return {
            ok: true,
            redemptionId: data.redemption_id,
            promoCodeId: data.promo_code_id,
            code: data.code,
            description: data.description ?? null,
            rewardType: data.reward_type,
            rewardValue: data.reward_value,
            timesUsed: data.times_used,
            maxUses: data.max_uses ?? null,
        };
    }
    if (PROMO_CLAIM_REFUSALS.includes(data.reason)) return { ok: false, reason: data.reason };
    return { ok: false, reason: 'error', error: new Error(`fn_promo_code_claim answered ${JSON.stringify(data)}`) };
}

/**
 * Give a claimed use back after the reward could not be applied, so a failed
 * grant neither spends one of a capped code's uses nor locks the account out
 * of the code. One transaction in the database. If it cannot be given back
 * the account keeps a redemption with no reward (logged), never a reward
 * without a redemption.
 */
export async function releasePromoCode(db, promoCodeId, accountId, label = '') {
    try {
        const { data, error } = await db.rpc('fn_promo_code_release', { p_promo_code_id: promoCodeId, p_account_id: accountId });
        if (error) throw error;
        if (data?.ok === true) return true;
        throw new Error(`fn_promo_code_release answered ${JSON.stringify(data)}`);
    } catch (error) {
        console.error(`[promo] the claim of code ${promoCodeId} by ${accountId} was NOT released (${label}):`, error?.message || error);
        return false;
    }
}

/**
 * Record what was granted on the redemption row. Not fatal (the reward has
 * already been applied), but a miss means the row does not say what the
 * player received. Once recorded, fn_promo_code_release refuses the row.
 */
export async function recordRewardApplied(db, redemptionId, reward) {
    try {
        const { data, error } = await db
            .from('promo_code_redemptions')
            .update({ reward_applied: reward })
            .eq('id', redemptionId)
            .select('id');
        if (error) throw error;
        if (!Array.isArray(data) || data.length !== 1) throw new Error(`matched ${Array.isArray(data) ? data.length : 0} rows`);
        return true;
    } catch (error) {
        console.error('[promo] reward_applied write failed for redemption', redemptionId, error?.message || error);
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
