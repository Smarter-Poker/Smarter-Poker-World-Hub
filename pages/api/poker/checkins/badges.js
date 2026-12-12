import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../../src/lib/server/serviceRoleKey';
import { getServerUserWithFallback } from '../../../../src/lib/serverAuth';
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';
import { computeCheckinBadges, computeCheckinStreak } from '../../../../src/lib/poker-near-me/checkinBadges.mjs';

// NOTE: Removed edge runtime — this handler uses Node.js Pages Router API (req.query/res.status/etc)
// and cannot run on Vercel Edge Runtime. Keep as Node.js runtime.

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('poker/checkins/badges');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

/**
 * GET /api/poker/checkins/badges
 * Achievement badges earned from the signed-in caller's own check-ins.
 *
 * SECURITY (2026-11-30): this took any `user_id` with no sign-in and no rate
 * limit and returned how many rooms and states that person had visited, how
 * often they went to one room and their longest daily streak: a routine,
 * readable by anyone who had a user id. Identity now comes only from the JWT,
 * the answer is the caller's own, and a `user_id` for anybody else is refused.
 * The badge list (and its non-emoji icons) is shared with the profile
 * aggregate: src/lib/poker-near-me/checkinBadges.mjs.
 */
export default async function handler(req, res) {
    if (req.method !== 'GET') {
        return res.status(405).json({ success: false, error: 'Method not allowed' });
    }

    if (!applyRateLimit(req, res, LIMITS.read)) return;
    res.setHeader('Cache-Control', 'private, no-store');

    const safeQ = (v) => v ? (Array.isArray(v) ? String(v[0]) : typeof v === 'object' ? null : String(v)) : v;
    const requestedUserId = safeQ(req.query.user_id);

    try {
        const token = req.headers.authorization?.replace('Bearer ', '');
        if (!token) {
            return res.status(401).json({ success: false, error: 'Sign in to view your check-in badges' });
        }
        const { user: authUser, error: authErr } = await getServerUserWithFallback(req, getSupabase());
        if (authErr || !authUser) {
            return res.status(401).json({ success: false, error: 'Invalid token' });
        }
        if (requestedUserId && requestedUserId !== authUser.id) {
            return res.status(403).json({ success: false, error: 'Check-in badges are only visible to their owner' });
        }

        const { data: checkins, error } = await getSupabase()
            .from('venue_checkins')
            .select('venue_id, created_at')
            .eq('user_id', authUser.id)
            .order('created_at', { ascending: false })
            .limit(2000);

        if (error) {
            console.warn('Badges query error:', error);
            return res.status(500).json({ success: false, error: 'Internal server error' });
        }

        const rows = checkins || [];
        const total = rows.length;
        if (total === 0) {
            return res.status(200).json({ success: true, badges: [], totalCheckins: 0 });
        }

        const venueCountMap = {};
        for (const c of rows) venueCountMap[c.venue_id] = (venueCountMap[c.venue_id] || 0) + 1;
        const uniqueVenues = Object.keys(venueCountMap).length;
        const maxAtOneVenue = Math.max(0, ...Object.values(venueCountMap));

        const venueIds = Object.keys(venueCountMap).map(v => parseInt(v, 10)).filter(n => !isNaN(n) && n > 0);
        let uniqueStates = 0;
        if (venueIds.length > 0) {
            const { data: venues } = await getSupabase()
                .from('poker_venues')
                .select('id, state')
                .in('id', venueIds);
            if (venues) uniqueStates = new Set(venues.map(v => v.state).filter(Boolean)).size;
        }

        const { longestStreak } = computeCheckinStreak(rows);
        const { badges, nextBadge } = computeCheckinBadges({ total, maxAtOneVenue, uniqueVenues, uniqueStates, longestStreak });

        return res.status(200).json({
            success: true,
            badges,
            totalCheckins: total,
            uniqueVenues,
            uniqueStates,
            longestStreak,
            maxAtOneVenue,
            nextBadge,
        });
    } catch (err) {
        if (sendServiceKeyMissing(res, err)) return;
        try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
        console.warn('[Badges Error]', err);
        return res.status(500).json({ success: false, error: 'Internal server error' });
    }
}
