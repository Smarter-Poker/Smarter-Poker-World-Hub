/**
 * SERVER-SIDE PREMIUM FEATURE GATE
 *
 * The decision `premiumFeatureGate.checkFeatureAccess` makes, made where an API
 * route can actually make it.
 *
 * WHY THIS EXISTS
 * ---------------
 * `checkFeatureAccess` is a browser gate. It reads localStorage, it queries
 * through the anon-key client, and when that query is refused it recovers by
 * calling `fetch('/api/vip/check-status')` with a relative URL.
 *
 * None of that works inside an API route. There is no localStorage, the anon
 * client has no session so `profiles` RLS refuses the read, and a relative
 * fetch has no origin to resolve against in Node. Every path fails, the gate
 * returns `hasAccess: false`, and the route answers 403.
 *
 * Measured, not theorised: the account that hit this is `is_vip = true` with
 * 494,455 diamonds and was still refused by /api/bankroll/scan-receipt.
 *
 * ONE ANSWER (2026-12-23)
 * -----------------------
 * Who is VIP, Lifetime, on the free first week or on the All-Access pass is
 * answered by one database function, `fn_vip_entitlement_report` (Club Arena
 * migration 20261223065216). The table features read the same one. This module
 * used to work it out again from profiles.is_vip, five API routes each worked it
 * out for themselves, and none of them knew the free week. It adds only what the
 * World Hub sells on its own: a 24-hour pass for a single feature.
 *
 *   1. fn_vip_entitlement_report: lifetime, vip, trial (the free week), pass (All-Access)
 *   2. an unexpired pass for this specific feature
 *
 * It fails CLOSED. A read that failed denies, and says that it was a failed read
 * (`isGateUnavailable`): a route answers 503 and a screen offers Try Again.
 * Neither is a paywall, because nobody said the player is not a member.
 *
 * Pinned by __tests__/one-answer-decides-every-gate.law.test.mjs.
 */

/** The deny reasons that mean "the database did not answer". */
export const GATE_UNAVAILABLE_REASONS = Object.freeze(['entitlement-unavailable', 'pass-unavailable']);

export function isGateUnavailable(access) {
    return GATE_UNAVAILABLE_REASONS.includes(access?.reason);
}

/** Answers 503 and returns true when `access` is a failed read rather than a no. */
export function sendGateUnavailable(res, access) {
    if (!isGateUnavailable(access)) return false;
    res.status(503).json({
        success: false,
        code: 'ACCESS_UNKNOWN',
        error: 'We Could Not Confirm Your Access Right Now. Please Try Again.',
    });
    return true;
}

const REASON_BY_STATE = Object.freeze({
    lifetime: 'vip',
    vip: 'vip',
    trial: 'free-week',
    pass: 'daily-pass',
    none: 'not-entitled',
});

/** The free first week, running or over; null when there is none to speak of. */
function readTrial(trial) {
    if (trial?.status !== 'started' && trial?.status !== 'ended') return null;
    if (!Number.isFinite(Date.parse(trial.started_at)) || !Number.isFinite(Date.parse(trial.ends_at))) return null;
    return { status: trial.status, startedAt: trial.started_at, endsAt: trial.ends_at };
}

/**
 * Membership as the database answers it. For a decision that belongs to members
 * only (Diamond charges waived for a VIP), read `isVip`: the free week and a pass
 * open features and never carry it.
 *
 * `trial` is the free week's own record. It outlives the week, so it can be set
 * while `state` is 'none' (the week is over) or 'vip' (the player joined).
 *
 * @returns {Promise<{state:string,isVip:boolean,endsAt:string|null,trialEndsAt:string|null,trial:object|null}|null>}
 *   null when the database did not answer or its answer could not be read
 */
export async function readVipEntitlement(supabase, userId) {
    let report;
    try {
        const { data, error } = await supabase.rpc('fn_vip_entitlement_report', { p_user_id: userId });
        if (error) throw error;
        report = data;
    } catch (e) {
        console.warn('[serverFeatureGate] entitlement read failed:', e?.message || e);
        return null;
    }
    // A player the database does not know is nobody's member.
    if (report === null) return { state: 'none', isVip: false, endsAt: null, trialEndsAt: null, trial: null };
    if (!Object.prototype.hasOwnProperty.call(REASON_BY_STATE, report?.state)) {
        console.warn('[serverFeatureGate] unreadable entitlement state:', report?.state);
        return null;
    }
    return {
        state: report.state,
        isVip: report.state === 'lifetime' || report.state === 'vip',
        endsAt: report.ends_at || null,
        trialEndsAt: report.state === 'trial' ? report.ends_at || null : null,
        trial: readTrial(report.trial),
    };
}

/**
 * @param {object} supabase service-role client
 * @param {string} userId
 * @param {string} featureKey e.g. 'bankroll_pro'
 * @returns {Promise<{hasAccess:boolean,isVip:boolean,isTrial:boolean,reason:string,expiresAt:string|null}>}
 */
export async function checkServerFeatureAccess(supabase, userId, featureKey) {
    const deny = (reason) => ({ hasAccess: false, isVip: false, isTrial: false, reason, expiresAt: null });

    if (!supabase || !userId || !featureKey) return deny('missing-arguments');

    // ---- 1. The one answer ------------------------------------------------
    const entitlement = await readVipEntitlement(supabase, userId);
    if (!entitlement) return deny('entitlement-unavailable');
    if (entitlement.state !== 'none') {
        return {
            hasAccess: true,
            isVip: entitlement.isVip,
            isTrial: entitlement.state === 'trial',
            reason: REASON_BY_STATE[entitlement.state],
            expiresAt: entitlement.endsAt,
        };
    }

    // ---- 2. A pass for this feature ---------------------------------------
    const { data: pass, error: passError } = await supabase
        .from('premium_feature_access')
        .select('expires_at')
        .eq('user_id', userId)
        .eq('feature_key', featureKey)
        .gt('expires_at', new Date().toISOString())
        .order('expires_at', { ascending: false })
        .limit(1)
        .maybeSingle();

    if (passError) {
        console.warn('[serverFeatureGate] pass read failed:', passError.message);
        return deny('pass-unavailable');
    }
    if (pass) {
        return { hasAccess: true, isVip: false, isTrial: false, reason: 'feature-pass', expiresAt: pass.expires_at };
    }
    return deny('not-entitled');
}
