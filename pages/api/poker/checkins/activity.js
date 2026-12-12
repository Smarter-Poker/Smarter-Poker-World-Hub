import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';
import { fetchAllRows } from '../../../../src/lib/poker-near-me/dailyTournamentData.mjs';
import { countByLocalDay, scheduleTimeZoneForVenue } from '../../../../src/lib/poker-near-me/pnmToday.mjs';

// NOTE: Removed edge runtime — this handler uses Node.js Pages Router API (req.query/res.status/etc)
// and cannot run on Vercel Edge Runtime. Keep as Node.js runtime.

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('poker/checkins/activity');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

const ACTIVITY_DAYS = 7;

/**
 * GET /api/poker/checkins/activity?venue_id=X
 * Returns daily check-in counts for the last 7 days at a venue, by the
 * VENUE's own calendar day (2026-11-29).
 *
 * This grouped by the UTC date, so every check-in after about 6 PM Central
 * (peak poker hours) counted toward the next day, and during US evenings the
 * chart's last bar was tomorrow. Popular Hours had the same defect and reads
 * the venue's zone; this reads the same zone the same way (its own
 * poker_venues.timezone, else its state's).
 */
export default async function handler(req, res) {
    if (req.method !== 'GET') {
        return res.status(405).json({ success: false, error: 'Method not allowed' });
    }

    if (!applyRateLimit(req, res, LIMITS.read)) return;

    const safeQ = (v) => v ? (Array.isArray(v) ? String(v[0]) : typeof v === 'object' ? null : String(v)) : v;
    const venue_id = safeQ(req.query.venue_id);
    if (!venue_id) {
        return res.status(400).json({ success: false, error: 'venue_id is required' });
    }

    const venueIdNum = parseInt(venue_id, 10);
    if (isNaN(venueIdNum) || venueIdNum < 1) {
        return res.status(400).json({ success: false, error: 'venue_id must be a valid positive integer' });
    }

    try {
        const now = new Date();

        // Resolve the venue's zone so the chart reads in venue-local days.
        let venueRow = null;
        try {
            const { data } = await getSupabase()
                .from('poker_venues')
                .select('state, timezone')
                .eq('id', venueIdNum)
                .maybeSingle();
            venueRow = data || null;
        } catch (_tzErr) { /* fall back to the platform zone */ }
        const timeZone = scheduleTimeZoneForVenue(venueRow);

        // Eight UTC days always cover the venue's seven local days; anything
        // outside them is dropped by the bucketing below.
        const since = new Date(now.getTime() - (ACTIVITY_DAYS + 1) * 86400000).toISOString();
        const result = await fetchAllRows(() => getSupabase()
            .from('venue_checkins')
            .select('id, created_at')
            .eq('venue_id', String(venueIdNum))
            .gte('created_at', since)
            .order('created_at', { ascending: false })
            .order('id', { ascending: false }), { maxRows: 10000 });

        if (result.error) {
            console.warn('Activity query error:', result.error);
            return res.status(500).json({ success: false, error: 'Internal server error' });
        }

        const tally = countByLocalDay(result.rows.map(c => c.created_at), {
            timeZone,
            now,
            days: ACTIVITY_DAYS,
        });
        const maxCount = Math.max(...tally.days.map(d => d.count), 1);

        res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
        return res.status(200).json({
            success: true,
            days: tally.days,
            maxCount,
            totalWeek: tally.counted,
            timezone: tally.timeZone,
            truncated: result.truncated,
        });

    } catch (err) {
        if (sendServiceKeyMissing(res, err)) return;
        try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
        console.warn('[Activity Error]', err);
        return res.status(500).json({ success: false, error: 'Internal server error' });
    }
}
