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
 * 2. NO VIP. Until 2026-12-10 the routes wrote "now plus N days" over a
 *    member's VIP expiry; grantVipUntil then only ever moved it later. Since
 *    2026-12-17 a promo code grants no VIP at all (VIP is only ever bought),
 *    so grantVipUntil is gone and VIP reward types are refused, see
 *    promoRewardGrantsVip below.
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
 * Promo codes never grant VIP (Dan, 2026-12-17, verbatim: "$1 VIP ONLY COVERS
 * EVERYTHING"). VIP is only ever bought: the $1 first month and the
 * $20 monthly Card subscription, the paid Diamond and gift terms and
 * Lifetime. These reward types used to write is_vip / vip_expires_at through
 * grantVipUntil (deleted with this change): `vip_days` (VIP30), `vip_trial`,
 * `free_trial` and `lifetime_commander_club_vip` (TODDERFORLIFE). A code that
 * still carries one is refused and its claim given back, so nothing is spent
 * and no VIP is written. A member who already holds VIP keeps it untouched.
 * Pinned by __tests__/vip-is-only-ever-bought.law.test.mjs.
 */
export const VIP_PROMO_REWARD_TYPES = Object.freeze(['vip_days', 'vip_trial', 'free_trial', 'lifetime_commander_club_vip']);

export const VIP_IS_ONLY_BOUGHT_MESSAGE = 'Promo Codes No Longer Include VIP. VIP Is Only Available As A Membership You Join, Starting At $1 For The First Month.';

/** The reward types a redemption really pays. Any other is refused and its claim given back. */
export const PAID_PROMO_REWARD_TYPES = Object.freeze(['signup_bonus', 'diamonds']);

/** Large Diamond codes need a verified phone, on every page that redeems one. */
export function promoRewardNeedsPhone(rewardType, rewardValue) {
    return PAID_PROMO_REWARD_TYPES.includes(rewardType) && rewardValue >= 500;
}
export const PROMO_PHONE_REFUSAL = Object.freeze({
    success: false,
    error: 'Verify Your Phone Number In Settings To Redeem This Code.',
    requiresPhoneVerification: true,
});
export async function phoneIsVerified(supabase, userId) {
    const { data } = await supabase.from('profiles').select('phone_verified').eq('id', userId).maybeSingle();
    return data?.phone_verified === true;
}

export const PROMO_REWARD_NOT_AVAILABLE_MESSAGE = 'This Promo Code Has No Reward To Give Right Now. Nothing Was Used.';

export function promoRewardGrantsVip(rewardType) {
    return VIP_PROMO_REWARD_TYPES.includes(String(rewardType || ''));
}
