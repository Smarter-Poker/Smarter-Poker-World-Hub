/**
 * GET /api/poker/coverage-audit
 *
 * Read-only, fail-closed US Poker Directory coverage & detail completeness audit.
 * Reports exact live database counts for:
 *   - Active US poker venues, tournament-enabled venues, and venues with daily schedules
 *   - Active nightly/daily tournaments and field completeness (buy-in, start time,
 *     starting stack, blind levels, late reg, guarantees, structure sheet URLs)
 *   - Active US poker tours (registry + DB), poker series, upcoming series, and events
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey } from '../../../src/lib/server/serviceRoleKey';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import tourRegistry from '../../../data/tour-source-registry.json';

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('poker/coverage-audit');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

export default async function handler(req, res) {
    try {
        if (req.method !== 'GET') {
            res.setHeader('Allow', 'GET');
            return res.status(405).json({ success: false, error: 'Method not allowed' });
        }
        if (!applyRateLimit(req, res, LIMITS.read)) return;
        res.setHeader('Cache-Control', 'private, no-store');

        const sb = getSupabase();
        const todayIso = new Date().toISOString().slice(0, 10);

        const [
            activeVenuesRes,
            tournVenuesRes,
            dailyTotalRes,
            dailyWithStackRes,
            dailyWithLevelsRes,
            dailyWithLateRegRes,
            dailyWithGtdRes,
            dailyWithStructRes,
            dailyRichRes,
            seriesTotalRes,
            seriesUpcomingRes,
            eventsTotalRes,
            dbToursRes,
        ] = await Promise.all([
            sb.from('poker_venues').select('*', { count: 'exact', head: true }).neq('is_active', false),
            sb.from('poker_venues').select('*', { count: 'exact', head: true }).neq('is_active', false).eq('has_tournaments', true),
            sb.from('venue_daily_tournaments').select('*', { count: 'exact', head: true }).eq('is_active', true),
            sb.from('venue_daily_tournaments').select('*', { count: 'exact', head: true }).eq('is_active', true).gt('starting_stack', 0),
            sb.from('venue_daily_tournaments').select('*', { count: 'exact', head: true }).eq('is_active', true).gt('level_duration_minutes', 0),
            sb.from('venue_daily_tournaments').select('*', { count: 'exact', head: true }).eq('is_active', true).not('late_registration', 'is', null),
            sb.from('venue_daily_tournaments').select('*', { count: 'exact', head: true }).eq('is_active', true).gt('guaranteed', 0),
            sb.from('venue_daily_tournaments').select('*', { count: 'exact', head: true }).eq('is_active', true).not('structure_sheet_url', 'is', null),
            sb.from('venue_daily_tournaments').select('*', { count: 'exact', head: true }).eq('is_active', true).gte('scrape_completeness_score', 60),
            sb.from('poker_series').select('*', { count: 'exact', head: true }),
            sb.from('poker_series').select('*', { count: 'exact', head: true }).gte('end_date', todayIso),
            sb.from('poker_events').select('*', { count: 'exact', head: true }),
            sb.from('tour_source_registry').select('tour_code', { count: 'exact', head: true }).neq('is_active', false),
        ]);

        const firstErr = [
            activeVenuesRes, tournVenuesRes, dailyTotalRes, dailyWithStackRes,
            dailyWithLevelsRes, dailyWithLateRegRes, dailyWithGtdRes, dailyWithStructRes,
            dailyRichRes, seriesTotalRes, seriesUpcomingRes, eventsTotalRes, dbToursRes,
        ].find((r) => r.error)?.error;

        if (firstErr) {
            console.warn('[coverage-audit] DB query error:', firstErr.message);
            return res.status(503).json({ success: false, error: 'Coverage audit temporarily unavailable' });
        }

        const registryTours = Object.entries(tourRegistry?.tours || {}).filter(([, t]) => t?.is_active !== false);
        const dailyTotal = dailyTotalRes.count || 0;
        const pct = (n) => (dailyTotal > 0 ? Math.round((n / dailyTotal) * 1000) / 10 : 0);

        return res.status(200).json({
            success: true,
            generatedAt: new Date().toISOString(),
            venues: {
                activeTotal: activeVenuesRes.count || 0,
                withTournamentsFlag: tournVenuesRes.count || 0,
            },
            dailyTournaments: {
                activeTotal: dailyTotal,
                richRows: dailyRichRes.count || 0,
                richPct: pct(dailyRichRes.count || 0),
                withStartingStack: dailyWithStackRes.count || 0,
                withStartingStackPct: pct(dailyWithStackRes.count || 0),
                withBlindLevels: dailyWithLevelsRes.count || 0,
                withBlindLevelsPct: pct(dailyWithLevelsRes.count || 0),
                withLateRegistration: dailyWithLateRegRes.count || 0,
                withGuaranteed: dailyWithGtdRes.count || 0,
                withStructureSheetUrl: dailyWithStructRes.count || 0,
            },
            tours: {
                activeRegistryTotal: registryTours.length,
                activeDbTotal: dbToursRes.count || 0,
            },
            series: {
                total: seriesTotalRes.count || 0,
                upcomingOrActive: seriesUpcomingRes.count || 0,
                indexedEvents: eventsTotalRes.count || 0,
            },
        });
    } catch (err) {
        try { reportApiError(err, req); } catch (_) { /* best-effort */ }
        console.warn('[coverage-audit] Exception:', err?.message || err);
        if (!res.headersSent) {
            return res.status(500).json({ success: false, error: 'Internal server error' });
        }
    }
}
