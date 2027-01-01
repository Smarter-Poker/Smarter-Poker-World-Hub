/**
 * POST /api/gates/purchase-pass   { featureKey, requestId }
 *
 * THE ONE WAY A PREMIUM PASS IS BOUGHT (2026-12-23)
 *
 * The browser used to do this itself: debit the Diamonds with a price it chose,
 * insert the premium_feature_access row, refund if that failed. Browser roles
 * hold neither right (correctly), so no pass could be bought at all.
 *
 * The buyer is whoever the session says it is. The price, the VIP and
 * active-pass refusals, the debit and the pass row are one database transaction,
 * `fn_purchase_premium_pass` (service_role only). A repeated requestId gets its
 * first answer and is not charged again. A price in the body is refused as an
 * unknown field, not ignored.
 *
 * A 5xx means "not confirmed": the client keeps its requestId and asks again.
 * Every other answer is final.
 *
 * Pinned by __tests__/a-pass-is-bought-on-the-server.law.test.mjs.
 */
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { setPrivateCommerceResponse } from '../../../src/lib/store/privateCommerceResponse';
import { PASSES_NOT_SOLD } from '../../../src/content/product/passes.mjs';
import { requireEmailVerifiedFor } from '../../../src/lib/emailVerifiedGate';

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('gates/purchase-pass');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

const FEATURE_KEY = /^[a-z][a-z0-9_]{0,63}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Refusals the database decided: nothing was charged. */
const REFUSAL_STATUS = {
    INVALID_REQUEST: 400,
    UNKNOWN_PASS: 400,
    INSUFFICIENT_DIAMONDS: 400,
    USER_NOT_FOUND: 404,
    VIP_INCLUDED: 409,
    FREE_WEEK_ACTIVE: 409,
    PASS_ACTIVE: 409,
    REQUEST_ID_REUSED: 409,
    CHARGE_FAILED: 409,
};

function unconfirmed(res) {
    return res.status(503).json({
        success: false,
        code: 'PURCHASE_UNCONFIRMED',
        error: 'We Could Not Confirm Your Purchase. Please Try Again. You Will Not Be Charged Twice.',
    });
}

export default async function handler(req, res) {
    setPrivateCommerceResponse(res);
    if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        return res.status(405).json({ success: false, error: 'Method Not Allowed' });
    }
    if (!applyRateLimit(req, res, LIMITS.write)) return;

    try {
        // A header, not a cookie: another site cannot make a visitor buy.
        if (!String(req.headers?.authorization || '').startsWith('Bearer ')) {
            return res.status(401).json({ success: false, code: 'SIGN_IN_REQUIRED', error: 'Please Sign In First' });
        }
        const supabase = getSupabase();
        const { user, error: authError } = await getServerUserWithFallback(req, supabase);
        if (authError || !user?.id) {
            return res.status(401).json({ success: false, code: 'SIGN_IN_REQUIRED', error: 'Please Sign In Again' });
        }

        const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
        const unknown = Object.keys(body).filter((field) => field !== 'featureKey' && field !== 'requestId');
        const { featureKey, requestId } = body;
        if (unknown.length
            || typeof featureKey !== 'string' || !FEATURE_KEY.test(featureKey)
            // PvP uses funded matches, and never checks a day pass for admission.
            || featureKey === 'trivia_pvp'
            || typeof requestId !== 'string' || !UUID.test(requestId)) {
            return res.status(400).json({
                success: false,
                code: 'INVALID_REQUEST',
                error: 'This Purchase Request Is Not Valid',
            });
        }

        if (PASSES_NOT_SOLD.includes(featureKey)) {
            return res.status(400).json({ success: false, code: 'UNKNOWN_PASS', error: 'This Pass Is Not For Sale' });
        }

        // The same proof every other Diamond purchase in the store asks for.
        const emailGate = await requireEmailVerifiedFor(supabase, user);
        if (!emailGate.ok) {
            return res.status(emailGate.status).json({
                ...emailGate.body,
                error: emailGate.status === 403
                    ? 'Please Verify Your Email Address To Buy A Pass'
                    : emailGate.body.error,
            });
        }

        const { data, error } = await supabase.rpc('fn_purchase_premium_pass', {
            p_user_id: user.id,
            p_feature_key: featureKey,
            p_request_id: requestId.toLowerCase(),
        });
        if (error) {
            console.warn('[gates/purchase-pass] purchase failed:', error.message);
            try { reportApiError(error, req); } catch { /* noop */ }
            return unconfirmed(res);
        }

        if (data?.success === true) {
            return res.status(200).json({
                success: true,
                featureKey: data.feature_key,
                cost: data.cost,
                durationHours: data.duration_hours,
                expiresAt: data.expires_at,
                balance: data.balance,
            });
        }

        const status = REFUSAL_STATUS[data?.code];
        if (!status) {
            console.warn('[gates/purchase-pass] unreadable answer:', data?.code);
            return unconfirmed(res);
        }
        return res.status(status).json({
            success: false,
            code: data.code,
            error: data.error,
            ...(data.required !== undefined ? { required: data.required } : {}),
            ...(data.balance !== undefined ? { balance: data.balance } : {}),
            ...(data.expires_at !== undefined ? { expiresAt: data.expires_at } : {}),
        });
    } catch (err) {
        if (sendServiceKeyMissing(res, err)) return;
        console.warn('[gates/purchase-pass] failed:', err?.message || err);
        try { reportApiError(err, req); } catch { /* noop */ }
        return unconfirmed(res);
    }
}
