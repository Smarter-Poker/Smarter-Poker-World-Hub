import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../../src/lib/server/serviceRoleKey';
import { getServerUserWithFallback } from '../../../../src/lib/serverAuth';
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';
import { computeCheckinStreak } from '../../../../src/lib/poker-near-me/checkinBadges.mjs';
import { callerSupabase } from '../../../../src/lib/server/callerSupabase';
// 2026-12-11 (security lane X3): this table holds the caller's own rows and its
// row policy allows the command below (pg_policies read 2026-12-11), so it is
// queried with the caller's token, not the service role.


// NOTE: Removed edge runtime — this handler uses Node.js Pages Router API (req.query/res.status/etc)
// and cannot run on Vercel Edge Runtime. Keep as Node.js runtime.

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('poker/checkins/streak');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

/**
 * GET /api/poker/checkins/streak
 * The signed-in caller's own check-in streak:
 * { currentStreak, longestStreak, totalCheckins, lastCheckinDate }.
 *
 * SECURITY (2026-11-30): this took any `user_id` with no sign-in and no rate
 * limit and returned that person's last check-in date and streak, which says
 * when they were last at a poker room and whether they go every day. The
 * hardened "who's here" and check-in stats routes already refuse exactly
 * that. Identity now comes only from the JWT (getServerUserWithFallback ->
 * supabase.auth), and the answer is always the caller's own. A `user_id` for
 * anybody else is refused rather than silently answered for the caller.
 */
export default async function handler(req, res) {
    if (req.method !== 'GET') {
        return res.status(405).json({ success: false, error: 'Method not allowed' });
    }

    if (!applyRateLimit(req, res, LIMITS.read)) return;
    // Per-caller presence data: never in a shared cache.
    res.setHeader('Cache-Control', 'private, no-store');

    const safeQ = (v) => v ? (Array.isArray(v) ? String(v[0]) : typeof v === 'object' ? null : String(v)) : v;
    const requestedUserId = safeQ(req.query.user_id);

    try {
        const token = req.headers.authorization?.replace('Bearer ', '');
        if (!token) {
            return res.status(401).json({ success: false, error: 'Sign in to view your check-in streak' });
        }
        const { user: authUser, error: authErr } = await getServerUserWithFallback(req, getSupabase());
        if (authErr || !authUser) {
            return res.status(401).json({ success: false, error: 'Invalid token' });
        }
        if (requestedUserId && requestedUserId !== authUser.id) {
            return res.status(403).json({ success: false, error: 'A check-in streak is only visible to its owner' });
        }

        const { data: checkins, error } = await callerSupabase(req)
            .from('venue_checkins')
            .select('created_at')
            .eq('user_id', authUser.id)
            .order('created_at', { ascending: false })
            .limit(500);

        if (error) {
            console.warn('Streak query error:', error);
            return res.status(500).json({ success: false, error: 'Internal server error' });
        }

        return res.status(200).json({ success: true, ...computeCheckinStreak(checkins || []) });
    } catch (err) {
        if (sendServiceKeyMissing(res, err)) return;
        try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
        console.warn('[Streak API Error]', err);
        return res.status(500).json({ success: false, error: 'Internal server error' });
    }
}
