/**
 * /api/poker/venue-tournament-calendar
 *
 * Returns published tournament occurrences grouped by venue-local date.
 *
 * GET ?venue_id=1234           — all tournaments for venue
 * GET ?venue_id=1234&days=60  — dated events up to 60 days out (default: all)
 */
import { plainTournamentName } from '../../../src/lib/poker-near-me/dailyTournamentData.mjs';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { hasPublishedTournamentDate } from '../../../src/lib/poker-near-me/publishedTournamentDate.mjs';
import { isListedRoom } from '../../../src/lib/poker-near-me/listedRooms.mjs';
import { addDaysToIsoDate, venueTodayIso, weekdayOfIsoDate } from '../../../src/lib/poker-near-me/pnmToday.mjs';
import { sendJsonWithEtag } from '../../../src/lib/poker-near-me/httpCache.mjs';

// NOTE: Removed edge runtime — this handler uses Node.js Pages Router API (req.query/res.status/etc)
// and cannot run on Vercel Edge Runtime. Keep as Node.js runtime.

let _sb = null;
function getSupabase() {
    if (!_sb) {
        _sb = createClient(
            process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co',
            requireServiceRoleKey('poker/venue-tournament-calendar')
        );
    }
    return _sb;
}



const DAYS_ORDER = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday','Daily'];

function parseTime(t) {
    if (!t) return 0;
    const m = t.match(/(\d{1,2}):?(\d{2})?\s*(AM|PM)?/i);
    if (!m) return 0;
    let h = parseInt(m[1]);
    const min = parseInt(m[2] || '0');
    const p = (m[3] || '').toUpperCase();
    if (p === 'PM' && h !== 12) h += 12;
    if (p === 'AM' && h === 12) h = 0;
    return h * 60 + min;
}

function formatMoney(n) {
    if (!n) return null;
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);
}

async function handler(req, res) {
    if (req.method !== 'GET') return res.status(405).json({ success: false, error: 'Method not allowed' });

    // Every other route in this directory rate-limits; this one did not, so the
    // per-request work above could be repeated freely.
    if (!applyRateLimit(req, res, LIMITS.read)) return;

    // Default to non-cacheable until validation and DB queries succeed so
    // 400/404/500 responses can never poison the CDN cache.
    res.setHeader('Cache-Control', 'private, no-store');

    function safeStr(val) {
        if (Array.isArray(val)) return String(val[0]);
        if (typeof val !== 'string' && typeof val !== 'number') return null;
        return String(val);
    }

    const rawVenueId = safeStr(req.query.venue_id);
    const rawDays = safeStr(req.query.days);

    if (!rawVenueId) return res.status(400).json({ success: false, error: 'Missing venue_id' });

    const venueId = parseInt(rawVenueId, 10);
    if (isNaN(venueId) || venueId < 1) return res.status(400).json({ success: false, error: 'Invalid venue_id' });

    // Keep the existing inclusive day cap on explicit calendar windows.
    let parsedDays = parseInt(rawDays, 10);
    if (isNaN(parsedDays) || parsedDays < 1) parsedDays = 45;
    parsedDays = Math.min(parsedDays, 180);

    try {
        const sb = getSupabase();

        // ── 1. Fetch venue info ─────────────────────────────────────────────
        const { data: venue, error: venueError } = await sb
            .from('poker_venues')
            .select('id,name,state,city,timezone,has_tournaments,schedule_scrape_url,schedule_last_scraped_at,is_active,is_suppressed,canonical_venue_id,venue_type,source,data_quality')
            .eq('id', venueId)
            .maybeSingle();

        if (venueError) {
            res.setHeader('Cache-Control', 'private, no-store');
            return res.status(503).json({ success: false, error: 'Venue schedule temporarily unavailable' });
        }
        if (!venue) return res.status(404).json({ success: false, error: 'Venue not found' });
        // A room that is closed, suppressed, retired into a canonical row or
        // excluded has no schedule to publish, whatever rows it left behind.
        if (!isListedRoom(venue)) return res.status(404).json({ success: false, error: 'Venue not found' });
        const venueToday = venueTodayIso(venue);
        const endDate = rawDays ? addDaysToIsoDate(venueToday, parsedDays) : null;

        // Apply date bounds before the row cap so old rows cannot hide upcoming events.
        let query = sb
            .from('venue_daily_tournaments')
            .select(`
                id, venue_id, venue_name,
                day_of_week, event_date, start_time,
                tournament_name, buy_in, game_type, format,
                guaranteed, starting_stack, blind_levels, level_duration_minutes,
                rebuy_addon, late_registration, structure_sheet_url, parent_tournament_id, source_url,
                last_scraped, is_active, data_quality, flags
            `)
            .eq('venue_id', venueId)
            .eq('is_active', true)
            .in('data_quality', ['scraped_verified', 'scraped_inferred', 'manual_research'])
            .or('is_suppressed.is.null,is_suppressed.eq.false')
            .gte('event_date', venueToday);
        if (endDate) query = query.lte('event_date', endDate);
        const { data: rows, error } = await query
            .order('event_date', { ascending: true })
            .order('buy_in', { ascending: true })
            .limit(500);

        if (error) {
            console.warn('[venue-tournament-calendar] DB error:', error);
            res.setHeader('Cache-Control', 'private, no-store');
            // [W7 FIX] Return 200 with empty fallback — never 500 (breaks Promise.all callers),
            // and never publicly cache degraded fallback responses or leak raw DB error strings.
            return res.status(200).json({
                success: false,
                error: 'Tournament schedule temporarily unavailable',
                has_data: false,
                stats: { total_records: 0, recurring_entries: 0, dated_events: 0, active_days: 0 },
                weekly_schedule: {},
                active_days: [],
                calendar: {},
                calendar_dates: [],
                dated_events: [],
            });
        }

        // A generated row can have a plausible date, so check provenance
        // before enriching, counting, or exposing any events to clients.
        const dated = (rows || []).filter(hasPublishedTournamentDate)
            .sort((a, b) => a.event_date.localeCompare(b.event_date) || parseTime(a.start_time) - parseTime(b.start_time))
            .map(enrichRecord);
        const calendar = {};
        const weekdays = new Set();
        for (const event of dated) {
            (calendar[event.event_date] ||= []).push(event);
            weekdays.add(weekdayOfIsoDate(event.event_date));
        }
        const activeDays = DAYS_ORDER.filter(day => weekdays.has(day));
        const uniqueBuyins = [...new Set(dated.map(r => r.buy_in).filter(Boolean))].sort((a,b)=>a-b);
        const maxGtd = Math.max(0, ...dated.map(r => r.guaranteed || 0));

        // All DB queries succeeded; now emit public CDN cache header.
        res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=1800');
        return sendJsonWithEtag(req, res, {
            success: true,
            venue: {
                id:                   venue.id,
                name:                 venue.name,
                state:                venue.state,
                city:                 venue.city,
                has_tournaments:      venue.has_tournaments,
                schedule_last_updated: venue.schedule_last_scraped_at,
                schedule_source_url:  venue.schedule_scrape_url,
            },
            has_data: dated.length > 0,
            stats: {
                total_records:     dated.length,
                recurring_entries: 0,
                dated_events:      dated.length,
                active_days:       activeDays.length,
                buy_in_range: uniqueBuyins.length > 0
                    ? { min: uniqueBuyins[0], max: uniqueBuyins[uniqueBuyins.length - 1] }
                    : null,
                max_guaranteed:    maxGtd > 0 ? maxGtd : null,
                max_guaranteed_fmt: maxGtd > 0 ? formatMoney(maxGtd) : null,
            },
            // Keep the legacy response shape without promising a weekly recurrence.
            weekly_schedule: Object.fromEntries(DAYS_ORDER.map(day => [day, []])),
            active_days: activeDays,
            calendar,
            calendar_dates: Object.keys(calendar),
            dated_events: dated,
        }, { prefix: 'vtc' });

    } catch (err) {
        if (sendServiceKeyMissing(res, err)) return;
        console.warn('[venue-tournament-calendar] Unhandled error:', err);
        res.setHeader('Cache-Control', 'private, no-store');
        return res.status(500).json({ success: false, error: 'Internal server error' });
    }
}

// Enrich record with display helpers
function enrichRecord({ flags: _flags, ...r }) {
    return {
        ...r,
        buy_in_fmt:        r.buy_in ? `$${r.buy_in.toLocaleString()}` : null,
        guaranteed_fmt:    r.guaranteed ? `$${r.guaranteed.toLocaleString()} GTD` : null,
        starting_stack_fmt: r.starting_stack ? r.starting_stack.toLocaleString() + ' chips' : null,
        display_name:      plainTournamentName(r.tournament_name) || buildDisplayName(r),
    };
}

function buildDisplayName(r) {
    const parts = [];
    if (r.buy_in)     parts.push(`$${r.buy_in.toLocaleString()}`);
    if (r.game_type && r.game_type !== 'NLH') parts.push(r.game_type);
    else parts.push('NLH');
    if (r.format)     parts.push(r.format);
    if (r.guaranteed) parts.push(`$${r.guaranteed.toLocaleString()} GTD`);
    return parts.join(' ');
}

export const config = {
    runtime: 'nodejs',
};

export default handler;
