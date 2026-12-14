/* ═══════════════════════════════════════════════════════════════════════════
   FOLLOW NOTIFICATION API
   POST /api/notifications/follow
   
   Creates a "new_follow" notification in the database when a user follows someone.
   Uses service role to bypass RLS (notification is for the FOLLOWED user, not the caller).
   Auth: Bearer token required.
   ═══════════════════════════════════════════════════════════════════════════ */

import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';

// NOTE: Removed edge runtime — this handler uses Node.js Pages Router API (req.query/res.status/etc)
// and cannot run on Vercel Edge Runtime. Keep as Node.js runtime.


let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('notifications/follow');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

export default async function handler(req, res) {
    if (!applyRateLimit(req, res, LIMITS.write)) return;
    if (req.method !== 'POST') {
        return res.status(405).json({ success: false, error: 'Method not allowed' });
    }
    res.setHeader('Cache-Control', 'private, no-store');

    try {
        // BUG-30 FIX: Use local HMAC JWT validation instead of GoTrue network roundtrip
        const supabase = getSupabase();
        const { user } = await getServerUserWithFallback(req, supabase);
        if (!user) return res.status(401).json({ success: false, error: 'Invalid token' });

        const { followingUserId } = req.body || {};
        const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        if (typeof followingUserId !== 'string' || !uuidRe.test(followingUserId)) {
            return res.status(400).json({ success: false, error: 'Valid followingUserId required' });
        }

        // Prevent self-notification
        if (followingUserId === user.id) return res.status(200).json({ success: true, skipped: true });

        // Verify caller actually follows followingUserId so arbitrary follow spam is refused
        const { data: followRow, error: followCheckErr } = await supabase
            .from('social_follows')
            .select('follower_id')
            .eq('follower_id', user.id)
            .eq('following_id', followingUserId)
            .maybeSingle();
        if (followCheckErr) {
            console.warn('[Follow Notification] Follow check error:', followCheckErr);
            return res.status(503).json({ success: false, error: 'Could not verify follow relationship' });
        }
        if (!followRow) {
            return res.status(403).json({ success: false, error: 'Follow relationship not found' });
        }

        // Look up the follower's display name
        const { data: profile } = await supabase.from('profiles')
            .select('username')
            .eq('id', user.id)
            .maybeSingle();

        const displayName = profile?.username || 'Someone';
        const profileSegment = encodeURIComponent(profile?.username || user.id);

        // Insert notification using service role (bypasses RLS)
        const { error } = await supabase.from('notifications').insert({
            user_id: followingUserId,
            type: 'new_follow',
            title: displayName,
            message: 'started following you',
            actor_id: user.id,
            link: `/hub/user/${profileSegment}`,
            data: { follower_id: user.id }
        });

        if (error) {
            console.warn('[Follow Notification] Insert error:', error);
            return res.status(500).json({ success: false, error: 'Failed to create notification' });
        }

        return res.status(200).json({ success: true });
    } catch (e) {
        if (sendServiceKeyMissing(res, e)) return;
        try { reportApiError(e, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
        console.warn('[Follow Notification] Error:', e);
        return res.status(500).json({ success: false, error: 'Internal error' });
    }
}
