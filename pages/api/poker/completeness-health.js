/**
 * GET /api/poker/completeness-health
 * Read-only US Live Poker Directory Completeness Scorecard.
 * Uses count-only (head: true) queries for minimal DB/egress footprint and edge-caches for 5 minutes.
 */
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { getTodayCST } from '../../../src/lib/trivia/getTodayCST';
import tourRegistry from '../../../data/tour-source-registry.json';

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    _supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      requireServiceRoleKey('poker/completeness-health'),
    );
  }
  return _supabase;
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  if (!applyRateLimit(req, res, LIMITS.read)) return;

  try {
    const supabase = getSupabase();
    const today = getTodayCST();

    const [
      activeVenuesRes,
      tournamentVenuesRes,
      activeDailiesRes,
      dailiesWithStackRes,
      dailiesWithBlindsRes,
      dailiesWithGtdRes,
      dbToursRes,
      upcomingTourStopsRes,
      upcomingSeriesEndDateRes,
      upcomingSeriesNullEndRes,
      upcomingTournamentSeriesEndDateRes,
      upcomingTournamentSeriesNullEndRes,
      upcomingSeriesEventsRes,
    ] = await Promise.all([
      supabase.from('poker_venues').select('id', { count: 'exact', head: true }).eq('is_active', true).or('is_suppressed.is.null,is_suppressed.eq.false').in('venue_type', ['casino', 'card_room', 'poker_club', 'charity']),
      supabase.from('poker_venues').select('id', { count: 'exact', head: true }).eq('is_active', true).or('is_suppressed.is.null,is_suppressed.eq.false').eq('has_tournaments', true),
      supabase.from('venue_daily_tournaments').select('id', { count: 'exact', head: true }).eq('is_active', true).or('is_suppressed.is.null,is_suppressed.eq.false'),
      supabase.from('venue_daily_tournaments').select('id', { count: 'exact', head: true }).eq('is_active', true).or('is_suppressed.is.null,is_suppressed.eq.false').not('starting_stack', 'is', null),
      supabase.from('venue_daily_tournaments').select('id', { count: 'exact', head: true }).eq('is_active', true).or('is_suppressed.is.null,is_suppressed.eq.false').not('level_duration_minutes', 'is', null),
      supabase.from('venue_daily_tournaments').select('id', { count: 'exact', head: true }).eq('is_active', true).or('is_suppressed.is.null,is_suppressed.eq.false').gt('guaranteed', 0),
      supabase.from('tour_source_registry').select('id', { count: 'exact', head: true }).eq('is_active', true),
      supabase.from('tour_stop_events').select('id', { count: 'exact', head: true }).gte('start_date', today),
      supabase.from('poker_series').select('id', { count: 'exact', head: true }).or('is_suppressed.is.null,is_suppressed.eq.false').gte('end_date', today),
      supabase.from('poker_series').select('id', { count: 'exact', head: true }).or('is_suppressed.is.null,is_suppressed.eq.false').is('end_date', null).gte('start_date', today),
      supabase.from('tournament_series').select('id', { count: 'exact', head: true }).or('is_suppressed.is.null,is_suppressed.eq.false').gte('end_date', today),
      supabase.from('tournament_series').select('id', { count: 'exact', head: true }).or('is_suppressed.is.null,is_suppressed.eq.false').is('end_date', null).gte('start_date', today),
      supabase.from('poker_events').select('id', { count: 'exact', head: true }).gte('start_date', today),
    ]);

    const errors = [
      activeVenuesRes.error,
      tournamentVenuesRes.error,
      activeDailiesRes.error,
      dailiesWithStackRes.error,
      dailiesWithBlindsRes.error,
      dailiesWithGtdRes.error,
      dbToursRes.error,
      upcomingTourStopsRes.error,
      upcomingSeriesEndDateRes.error,
      upcomingSeriesNullEndRes.error,
      upcomingTournamentSeriesEndDateRes.error,
      upcomingTournamentSeriesNullEndRes.error,
      upcomingSeriesEventsRes.error,
    ].filter(Boolean);

    if (errors.length > 0) {
      res.setHeader('Cache-Control', 'private, no-store');
      return res.status(503).json({
        success: false,
        error: 'Completeness metrics temporarily unavailable',
      });
    }

    const registryTours = Object.values(tourRegistry.tours || {});
    const activeRegistryTours = registryTours.filter((t) => t.is_active !== false);
    const activeDailies = activeDailiesRes.count || 0;
    const upcomingPokerSeries = (upcomingSeriesEndDateRes.count || 0) + (upcomingSeriesNullEndRes.count || 0);
    const upcomingTournamentSeries = (upcomingTournamentSeriesEndDateRes.count || 0) + (upcomingTournamentSeriesNullEndRes.count || 0);

    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
    return res.status(200).json({
      success: true,
      as_of_date: today,
      generated_at: new Date().toISOString(),
      venues: {
        active_us_cardrooms: activeVenuesRes.count || 0,
        flagged_has_tournaments: tournamentVenuesRes.count || 0,
      },
      daily_tournaments: {
        active_rows: activeDailies,
        with_starting_stack: dailiesWithStackRes.count || 0,
        with_level_duration_minutes: dailiesWithBlindsRes.count || 0,
        with_guaranteed: dailiesWithGtdRes.count || 0,
        stack_coverage_pct: activeDailies > 0 ? Math.round(((dailiesWithStackRes.count || 0) / activeDailies) * 1000) / 10 : 0,
      },
      tours: {
        registry_total: registryTours.length,
        registry_active: activeRegistryTours.length,
        registry_active_with_website: activeRegistryTours.filter((t) => Boolean(t.official_website || t.official_url)).length,
        db_active_sources: dbToursRes.count || 0,
        upcoming_tour_stop_events: upcomingTourStopsRes.count || 0,
      },
      series: {
        upcoming_or_active_series: upcomingPokerSeries,
        upcoming_or_active_tournament_series: upcomingTournamentSeries,
        upcoming_series_events: upcomingSeriesEventsRes.count || 0,
      },
    });
  } catch (err) {
    if (sendServiceKeyMissing(res, err)) return;
    try { reportApiError(err, req); } catch (_) { /* noop */ }
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
