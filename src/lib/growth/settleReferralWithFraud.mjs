/**
 * One World Hub door onto referral settlement.
 * Fraud is decided by fn_growth_referral_fraud_verdict before the existing
 * Club Arena settlement function pays through award_diamonds_v2.
 */
export async function settleReferralWithFraud(db, refereeId) {
    if (!db || !refereeId) return { ok: false, reason: 'invalid_input' };
    const { data: verdict, error: verdictError } = await db.rpc('fn_growth_referral_fraud_verdict', {
        p_referee: refereeId,
    });
    if (verdictError) throw verdictError;
    if (verdict?.hold) {
        if (verdict.referrer_id) {
            await db.from('growth_referral_holds').upsert({
                referee_id: refereeId,
                referrer_id: verdict.referrer_id,
                reason: verdict.reason || 'invalid_input',
                held_at: new Date().toISOString(),
            });
        }
        return { ok: true, reason: `held_${verdict.reason || 'fraud'}`, held: true, referrer_id: verdict.referrer_id || null };
    }
    const { data, error } = await db.rpc('fn_settle_signup_referral', { p_referee: refereeId });
    if (error) throw error;
    return data;
}
