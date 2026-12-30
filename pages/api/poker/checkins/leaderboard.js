import { listedCheckins } from '../../../../src/lib/server/listedPlayers.mjs';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../../src/lib/server/serviceRoleKey';
import { getServerUserWithFallback } from '../../../../src/lib/serverAuth';
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';
import { publicLeaderboardEntries } from '../../../../src/lib/poker-near-me/checkinLeaderboard.mjs';

// NOTE: Removed edge runtime — this handler uses Node.js Pages Router API (req.query/res.status/etc)
// and cannot run on Vercel Edge Runtime. Keep as Node.js runtime.

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('poker/checkins/leaderboard');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

/**
 * GET /api/poker/checkins/leaderboard?venue_id=X&period=week|month|all
 * Returns the top check-in counts at a venue, ranked by frequency.
 *
 * SECURITY (2026-11-30): this answered anonymous callers with the user_id,
 * name and avatar of a room's ten most frequent visitors. Paired with the
 * (then open) streak and badges routes, an anonymous caller could learn who
 * frequents a room and whether they were there today, which is the presence
 * data "who's here" was hardened to hide. The ranking and counts stay public;
 * no user id is ever returned, and a name, username and avatar are shown only
 * for the signed-in caller and their accepted friends, the same rule as
 * who's here (src/lib/poker-near-me/checkinLeaderboard.mjs). Everyone else is
 * "Player".
 */
export default async function handler(req, res) {
    if (req.method !== 'GET') {
        return res.status(405).json({ success: false, error: 'Method not allowed' });
    }

    if (!applyRateLimit(req, res, LIMITS.read)) return;
    // Names depend on who is asking: never in a shared cache.
    res.setHeader('Cache-Control', 'private, no-store');

    const safeQ = (v) => v ? (Array.isArray(v) ? String(v[0]) : typeof v === 'object' ? null : String(v)) : v;
    const venue_id = safeQ(req.query.venue_id);
    const period = safeQ(req.query.period) || 'month';
    if (!venue_id) {
        return res.status(400).json({ success: false, error: 'venue_id is required' });
    }

    const venueIdNum = parseInt(venue_id, 10);
    if (isNaN(venueIdNum) || venueIdNum < 1) {
        return res.status(400).json({ success: false, error: 'venue_id must be a valid positive integer' });
    }

    try {
        // Calculate time range
        let since = null;
        if (period === 'week') since = new Date(Date.now() - 7 * 86400000).toISOString();
        else if (period === 'month') since = new Date(Date.now() - 30 * 86400000).toISOString();
        // 'all' = no filter

        let query = getSupabase()
            .from('venue_checkins')
            .select('user_id, user_name')
            .eq('venue_id', String(venueIdNum));

        if (since) query = query.gte('created_at', since);

        const { data: rawCheckins, error } = await query.limit(2000);

        if (error) {
            console.warn('[Leaderboard API] Query error:', error);
            return res.status(500).json({ success: false, error: 'Database query failed' });
        }

        const checkins = await listedCheckins(getSupabase(), rawCheckins || []);
        if (checkins.length === 0) {
            return res.status(200).json({ success: true, leaders: [], totalCheckins: 0 });
        }

        // Aggregate by user_id
        const userMap = {};
        for (const c of checkins) {
            if (!c.user_id || c.user_id.startsWith('anon-')) continue;
            if (!userMap[c.user_id]) {
                userMap[c.user_id] = { user_id: c.user_id, user_name: c.user_name, count: 0 };
            }
            userMap[c.user_id].count++;
            // Keep most recent name
            if (c.user_name) userMap[c.user_id].user_name = c.user_name;
        }

        // Sort by count descending, take top 10
        const sorted = Object.values(userMap || {})
            .sort((a, b) => b.count - a.count)
            .slice(0, 10);

        // Who may be named: the signed-in caller and their accepted friends.
        // A missing or invalid token is not an error here; it names nobody.
        let viewerId = null;
        const visibleIds = new Set();
        const token = req.headers.authorization?.replace('Bearer ', '');
        if (token) {
            const { user: authUser } = await getServerUserWithFallback(req, getSupabase());
            if (authUser?.id) {
                viewerId = authUser.id;
                visibleIds.add(authUser.id);
                try {
                    const { data: friendships } = await getSupabase()
                        .from('friendships')
                        .select('user_id, friend_id')
                        .eq('status', 'accepted')
                        .or(`user_id.eq.${authUser.id},friend_id.eq.${authUser.id}`);
                    for (const f of friendships || []) {
                        visibleIds.add(f.user_id === authUser.id ? f.friend_id : f.user_id);
                    }
                } catch (friendErr) {
                    console.warn('[Leaderboard API] Friend lookup failed (non-fatal):', friendErr?.message || friendErr);
                }
            }
        }

        // Profiles are read only for people the caller may see named.
        const namedIds = sorted.map(s => s.user_id).filter(id => visibleIds.has(id));
        const profileMap = {};
        if (namedIds.length > 0) {
            const { data: profiles } = await getSupabase()
                .from('hub_listed_profiles')
                .select('id, username, display_name, avatar_url')
                .in('id', namedIds);
            for (const p of profiles || []) profileMap[p.id] = p;
        }

        return res.status(200).json({
            success: true,
            leaders: publicLeaderboardEntries(sorted, { visibleIds, viewerId, profiles: profileMap }),
            totalCheckins: checkins.length,
            period,
        });

    } catch (err) {
        if (sendServiceKeyMissing(res, err)) return;
        try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
        console.warn('[Leaderboard Error]', err);
        return res.status(500).json({ success: false, error: 'Internal server error' });
    }
}
