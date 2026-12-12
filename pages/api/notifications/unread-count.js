/**
 * GET /api/notifications/unread-count
 *
 * Returns the authenticated user's unread notification count.
 * Used by the header bell badge. Cheap query — count only, no joins.
 */
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { FEED_VISIBLE_TYPE_OR_FILTER } from '../../../src/lib/notificationVisibility.mjs';
import { callerSupabase } from '../../../src/lib/server/callerSupabase';

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('notifications/unread-count');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

// Retained as a no-op export for existing callers; serverless lambdas do not
// share process memory, so caching counts per-lambda served stale badges for 30s.
export function invalidateUnreadCache() {
    // no-op: unread count is always read fresh with private, no-store
}

export default async function handler(req, res) {
    try {
        if (req.method !== 'GET') return res.status(405).json({ error: 'GET only' });
        if (!applyRateLimit(req, res, LIMITS.read)) return;
        res.setHeader('Cache-Control', 'private, no-store');

        const { user } = await getServerUserWithFallback(req, getSupabase());
        if (!user) return res.status(401).json({ error: 'Auth required' });

        const uid = user.id;

        const { count, error } = await callerSupabase(req)
            .from('personal_notifications')
            .select('*', { count: 'exact', head: true })
            .eq('user_id', uid)
            .or(FEED_VISIBLE_TYPE_OR_FILTER)
            .not('read', 'is', true)
            .not('is_read', 'is', true);

        if (error) {
            console.warn('[unread-count] DB error:', error.message);
            return res.status(500).json({ error: 'Failed to fetch count' });
        }

        return res.status(200).json({ count: count || 0, cached: false });
    } catch (err) {
        if (sendServiceKeyMissing(res, err)) return;
        console.warn('[unread-count] Error:', err.message);
        if (!res.headersSent) return res.status(500).json({ error: 'Internal server error' });
    }
}
