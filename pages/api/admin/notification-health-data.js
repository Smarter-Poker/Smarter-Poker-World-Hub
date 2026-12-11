/**
 * Read-only notification health per type per Chicago day for the verified
 * administrator (Dan, 2026-12-11). One database statement,
 * fn_notification_health_by_type, computes every count and independently
 * verifies this actor is an admin or god (42501 otherwise). No writes.
 */
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { isNotificationHealth } from '../../../src/lib/notificationHealth.mjs';
import { applyRateLimit } from '../../../src/lib/apiRateLimit';

let _supabase = null;
function getSupabase() {
    if (!_supabase) _supabase = createClient();
    return _supabase;
}

async function handler(req, res) {
    if (req.method !== 'GET') {
        res.setHeader('Allow', 'GET');
        return res.status(405).json({ error: 'Method Not Allowed' });
    }
    if (!applyRateLimit(req, res, { max: 30, windowMs: 60_000, scope: 'notification-health-data' })) return;
    res.setHeader('Cache-Control', 'private, no-store');
    try {
        const supabase = getSupabase();
        const { user } = await getServerUserWithFallback(req, supabase);
        if (!user?.id) return res.status(401).json({ error: 'Not Authenticated' });
        const { data, error } = await supabase.rpc('fn_notification_health_by_type', { p_user_id: user.id });
        if (error?.code === '42501') return res.status(403).json({ error: 'Admin Required' });
        if (error || !isNotificationHealth(data)) {
            return res.status(503).json({ error: 'Notification Health Is Unavailable. Please Try Again.' });
        }
        return res.status(200).json(data);
    } catch {
        return res.status(503).json({ error: 'Notification Health Is Unavailable. Please Try Again.' });
    }
}

export default withAdminSecondFactor(handler);
