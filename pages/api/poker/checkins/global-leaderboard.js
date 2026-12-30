import { listedCheckins } from '../../../../src/lib/server/listedPlayers.mjs';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../../src/lib/server/serviceRoleKey';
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
        const key = requireServiceRoleKey('poker/checkins/global-leaderboard');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

/**
 * GET /api/poker/checkins/global-leaderboard?period=month|week|all
 * Returns top check-in users across ALL venues.
 */
export default async function handler(req, res) {
    if (req.method !== 'GET') {
        return res.status(405).json({ success: false, error: 'Method not allowed' });
    }

    if (!applyRateLimit(req, res, LIMITS.read)) return;

    // Eligibility may change even when no new visits are recorded.
    res.setHeader('Cache-Control', 'public, no-store');

    const safeQ = (v) => v ? (Array.isArray(v) ? String(v[0]) : typeof v === 'object' ? null : String(v)) : v;
    const period = safeQ(req.query.period) || 'month';

    try {
        let since = null;
        if (period === 'week') since = new Date(Date.now() - 7 * 86400000).toISOString();
        else if (period === 'month') since = new Date(Date.now() - 30 * 86400000).toISOString();

        // The old query had NO .order() and a flat .limit(5000): Postgres returns
        // rows in unspecified order, so for period=all the "top players" ranking
        // and totalCheckins were derived from an arbitrary subset that could
        // differ between two identical requests. Page deterministically through
        // the whole window instead (ordered by created_at) so the aggregate is
        // over every row, not whichever 5,000 came back first.
        const PAGE = 1000;
        const MAX_PAGES = 50; // 50k check-ins
        let checkins = [];
        let truncated = false;
        for (let page = 0; page < MAX_PAGES; page++) {
            let query = getSupabase()
                .from('venue_checkins')
                .select('user_id, user_name')
                .order('created_at', { ascending: false });
            if (since) query = query.gte('created_at', since);

            const { data: pageRows, error } = await query.range(page * PAGE, (page + 1) * PAGE - 1);
            if (error) {
                console.warn('Global leaderboard query error:', error);
                return res.status(500).json({ success: false, error: 'Internal server error' });
            }
            if (!pageRows || pageRows.length === 0) break;
            checkins = checkins.concat(pageRows);
            if (pageRows.length < PAGE) break;
            if (page === MAX_PAGES - 1) truncated = true;
        }

        checkins = await listedCheckins(getSupabase(), checkins);
        if (checkins.length === 0) {
            return res.status(200).json({ success: true, leaders: [], totalCheckins: 0 });
        }

        // Aggregate by user_id (skip anon / non-UUID)
        // Rows arrive ordered created_at DESC, so keep the FIRST (newest) non-empty user_name.
        const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        const userMap = {};
        for (const c of checkins) {
            if (!c.user_id || c.user_id.startsWith('anon-') || !UUID_RE.test(String(c.user_id))) continue;
            if (!userMap[c.user_id]) {
                userMap[c.user_id] = { user_id: c.user_id, user_name: c.user_name || null, count: 0 };
            }
            userMap[c.user_id].count++;
            if (!userMap[c.user_id].user_name && c.user_name) userMap[c.user_id].user_name = c.user_name;
        }

        const sorted = Object.values(userMap || {})
            .sort((a, b) => b.count - a.count)
            .slice(0, 10);

        // NO ACCOUNT IDS AND NO NAMES IN A SIGNED-OUT, SHARED-CACHE ANSWER
        // (2026-12-10, WH-D6). This list carried user_id, username, display
        // name and avatar for the ten most frequent check-in accounts, to any
        // signed-out caller and through the shared cache. Check-ins are
        // presence data; src/lib/poker-near-me/checkinLeaderboard.mjs is the
        // rule the venue leaderboard follows (no user_id for anybody, only the
        // caller and the caller's friends are named). This answer is public, so it can name nobody: every entry is the counted label.
        const leaders = publicLeaderboardEntries(sorted);

        return res.status(200).json({
            success: true,
            leaders,
            totalCheckins: checkins.length,
            // True when the 50k paging ceiling was hit, so the counts are a
            // most-recent-window aggregate rather than the full period.
            truncated,
            period,
        });

    } catch (err) {
        if (sendServiceKeyMissing(res, err)) return;
        try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
        console.warn('[Global Leaderboard Error]', err);
        return res.status(500).json({ success: false, error: 'Internal server error' });
    }
}
