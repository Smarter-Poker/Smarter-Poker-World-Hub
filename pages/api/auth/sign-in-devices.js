/**
 * GET /api/auth/sign-in-devices
 * Auth: Bearer token (the caller's own session)
 *
 * [2026-12-11, player protection] The Settings "Where You're Signed In" list:
 * the browsers the VERIFIED caller's account has signed in from, newest first,
 * this browser first and flagged, each with whether its last session is still
 * signed in (read from auth.sessions by fn_account_sign_in_devices_list). The
 * account comes from the token alone; the device key is computed here from
 * this browser's HttpOnly cookie and never leaves the server.
 */
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { readDeviceId, deviceKey } from '../../../src/lib/security/signInDevice.mjs';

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

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    if (req.method !== 'GET') {
        res.setHeader('Allow', 'GET');
        return res.status(405).json({ success: false, error: 'Method not allowed' });
    }
    if (!applyRateLimit(req, res, LIMITS.read)) return undefined;
    const db = getDb();
    if (!db) return res.status(503).json({ success: false, error: 'Service unavailable' });

    const { user, error: authErr, status } = await getServerUserWithFallback(req, db);
    if (authErr || !user?.id) return res.status(status === 503 ? 503 : 401).json({ success: false, error: 'Not authenticated' });

    const deviceId = readDeviceId(req);
    const { data, error } = await db.rpc('fn_account_sign_in_devices_list', {
        p_user_id: user.id,
        p_this_device_key: deviceId ? deviceKey(user.id, deviceId) : null,
    });
    if (error) return res.status(503).json({ success: false, error: 'Device list unavailable' });
    const devices = (Array.isArray(data) ? data : []).map((d) => ({
        id: d.id,
        label: d.device_label,
        firstSeenAt: d.first_seen_at,
        lastSeenAt: d.last_seen_at,
        lastSignInAt: d.last_sign_in_at || null,
        signedIn: typeof d.signed_in === 'boolean' ? d.signed_in : null,
        thisDevice: d.this_device === true,
    }));
    return res.status(200).json({ success: true, devices });
}
