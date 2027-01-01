/**
 * GET /api/gates/feature-access?featureKey=bankroll_pro
 *
 * THE ONE ANSWER EVERY BROWSER GATE ASKS FOR (2026-12-22)
 *
 * `useFeatureGate`, `useVIPGate` and `checkFeatureAccess` used to decide in the
 * browser: AvatarContext's VIP flag, an anon-client read of the caller's own
 * profile (is_vip with no expiry check), two anon-client reads of
 * premium_feature_access and, when all of that failed, a value in
 * localStorage. A value saved on the device could therefore open a gate.
 *
 * This route makes the decision where it cannot be edited: it identifies the
 * caller from their session and asks `checkServerFeatureAccess`, the same
 * function the premium API routes use, in the same order:
 *
 *   1. the one entitlement answer: Lifetime, VIP, the free first week, All-Access
 *   2. an unexpired pass for this feature
 *
 * Three answers, never two:
 *   200 { status: 'granted' }   the server says yes
 *   200 { status: 'denied' }    the server says no
 *   503 { status: 'unknown' }   the database did not answer. The screen offers
 *                               Try Again. It is neither a paywall nor a pass.
 *
 * A `denied` answer also says what the passes cost (`passes`), read from the
 * database function that charges for them, because the popup that opens on it
 * shows those prices. The answer does not wait on them: if they cannot be read,
 * `passes` is null and the popup offers no price and no purchase.
 *
 * Pinned by __tests__/no-gate-grants-from-the-device.law.test.mjs.
 */
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { checkServerFeatureAccess, isGateUnavailable } from '../../../src/lib/gates/serverFeatureGate';
import { PASSES_NOT_SOLD } from '../../../src/content/product/passes.mjs';
import { readPassPrices } from '../../../src/lib/gates/premiumPassPrices';

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('gates/feature-access');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

const FEATURE_KEY = /^[a-z][a-z0-9_]{0,63}$/;

/** The balance to show, or null when it could not be read: that is not zero. */
async function readDiamonds(supabase, userId) {
    const { data, error } = await supabase.from('profiles').select('diamonds').eq('id', userId).maybeSingle();
    if (error) {
        console.warn('[gates/feature-access] balance read failed:', error.message);
        return null;
    }
    return Number(data?.diamonds) || 0;
}

function unknown(res) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(503).json({
        success: false,
        status: 'unknown',
        hasAccess: false,
        isVip: false,
        error: 'We Could Not Confirm Your Access Right Now. Please Try Again.',
    });
}

export default async function handler(req, res) {
    if (!applyRateLimit(req, res, LIMITS.read)) return;
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

    const featureKey = String(req.query?.featureKey || '');
    if (!FEATURE_KEY.test(featureKey)) {
        return res.status(400).json({ error: 'featureKey is required' });
    }

    try {
        const supabase = getSupabase();
        // The caller is whoever their session says they are. A user id in the
        // query string or body is never read.
        const { user } = await getServerUserWithFallback(req, supabase);
        if (!user) {
            res.setHeader('Cache-Control', 'no-store');
            return res.status(401).json({ status: 'unknown', hasAccess: false, isVip: false, error: 'Authentication required' });
        }

        const access = await checkServerFeatureAccess(supabase, user.id, featureKey);
        if (isGateUnavailable(access)) return unknown(res);

        // The popup's own numbers. Neither decides anything, so neither can turn
        // an answer into a failure.
        const [passes, diamonds] = access.hasAccess
            ? [null, null]
            : await Promise.all([readPassPrices(supabase, featureKey), readDiamonds(supabase, user.id)]);

        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({
            status: access.hasAccess ? 'granted' : 'denied',
            hasAccess: access.hasAccess === true,
            isVip: access.isVip === true,
            isTrial: access.isTrial === true,
            reason: access.reason,
            expiresAt: access.expiresAt || null,
            diamonds: diamonds,
            // A pass we do not sell right now has no price to show.
            passes: passes && PASSES_NOT_SOLD.includes(featureKey) ? { ...passes, feature: null } : passes,
        });
    } catch (err) {
        if (sendServiceKeyMissing(res, err)) return;
        console.warn('[gates/feature-access] failed:', err?.message || err);
        return unknown(res);
    }
}
