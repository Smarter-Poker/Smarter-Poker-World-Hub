/**
 * POST /api/auth/sign-out-everywhere
 * Auth: Bearer token (the caller's own session)
 *
 * [2026-12-11, player protection] "Sign Out Everywhere" in Settings, and the
 * target of every new-sign-in notice. Acts on the VERIFIED caller only: the
 * account is whichever one the caller's own access token proves, and Supabase
 * Auth's global logout is sent WITH that token, so no request field can name
 * another account. It
 *   1. ends every session of the account (Supabase Auth admin signOut,
 *      scope 'global': every refresh token, on every device, at once; World
 *      Hub API routes refuse the old access tokens immediately because
 *      fn_ca_player_session_live reads auth.sessions);
 *   2. raises the second-factor proof epoch, so a 30-day "trusted device"
 *      cookie on another browser cannot skip the texted code on the next
 *      sign-in;
 *   3. writes an append-only audit row (account_security_events).
 * The page then signs this browser out locally. Durable cap: 5 an hour.
 */
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyDurableRateLimit } from '../../../src/lib/apiRateLimit';
import { raiseMfaProofEpoch } from '../../../src/lib/mfaProofEpoch';
import { bearerToken, describeDevice } from '../../../src/lib/security/signInDevice.mjs';
import { recordSignOutEverywhereAndAlert } from '../../../src/lib/security/authAnomalyAlerts.mjs';

export const SIGN_OUTS_PER_HOUR = 5;

let _db = null;
function getDb() {
    if (!_db) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!url || !key) return null;
        _db = createClient(url, key);
    }
    return _db;
}

async function audit(db, userId, deviceLabel, outcome, detail) {
    try {
        const { error } = await db.rpc('fn_account_sign_out_everywhere_record', {
            p_user_id: userId, p_device_label: deviceLabel, p_outcome: outcome, p_detail: detail,
        });
        if (error) console.error('[sign-out-everywhere] audit not written:', error.message);
        return !error;
    } catch (error) {
        console.error('[sign-out-everywhere] audit not written:', error?.message || error);
        return false;
    }
}

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        return res.status(405).json({ success: false, error: 'Method not allowed' });
    }
    const db = getDb();
    if (!db) return res.status(503).json({ success: false, error: 'Service unavailable' });

    const token = bearerToken(req);
    const { user, error: authErr, status } = await getServerUserWithFallback(req, db);
    if (!token || authErr || !user?.id) {
        return res.status(status === 503 ? 503 : 401).json({ success: false, error: 'Not authenticated' });
    }

    if (!(await applyDurableRateLimit(db, res, {
        key: `sign-out-everywhere:${user.id}`, max: SIGN_OUTS_PER_HOUR, windowSeconds: 3600,
    }))) return undefined;

    const deviceLabel = describeDevice(req.headers?.['user-agent']);
    let signOutError = null;
    try {
        const { error } = await db.auth.admin.signOut(token, 'global');
        signOutError = error || null;
    } catch (error) {
        signOutError = error || new Error('sign out threw');
    }
    if (signOutError) {
        console.error('[sign-out-everywhere] global sign-out failed:', signOutError?.message || signOutError);
        await audit(db, user.id, deviceLabel, 'failed', { scope: 'global', status: Number(signOutError?.status) || null });
        return res.status(502).json({ success: false, error: 'We Could Not Sign You Out Everywhere. Please Try Again.' });
    }

    const raised = await raiseMfaProofEpoch(db, user.id);
    const proofsRevoked = raised?.ok === true;
    const audited = await audit(db, user.id, deviceLabel, 'revoked', { scope: 'global', second_factor_proofs_revoked: proofsRevoked });
    await recordSignOutEverywhereAndAlert({ db, userId: user.id, deviceLabel });
    return res.status(200).json({ success: true, signedOutEverywhere: true, proofsRevoked, audited });
}
