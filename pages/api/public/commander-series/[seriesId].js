/**
 * P5-22 — Public Multi-Day Series / Festival Hub API
 *
 * GET /api/public/commander-series/[seriesId]
 *   Returns published `commander_tournament_series` metadata, linked
 *   `commander_tournaments` schedule, consolidated Series POY top standings
 *   (public display names ONLY — zero private/PII profile fields), and
 *   Express Registration links.
 */
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../../src/lib/server/serviceRoleKey';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';
import {
  consolidateSeriesPoyStandings,
  shapePublicSeriesEvent,
} from '../../../../src/lib/commander/seriesHubHelpers.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAFE_SLUG_RE = /^[a-zA-Z0-9_-]{1,120}$/;

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = requireServiceRoleKey('public/commander-series/[seriesId]');
    _supabase = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }
  return _supabase;
}

export default async function handler(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');

  try {
    if (!applyRateLimit(req, res, LIMITS.read)) return;

    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return res.status(405).json({ success: false, error: 'Method Not Allowed' });
    }

    res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=60');

    const rawId = Array.isArray(req.query?.seriesId) ? req.query.seriesId[0] : req.query?.seriesId;
    const seriesId = String(rawId || '').trim();
    if (!seriesId || (!UUID_RE.test(seriesId) && !SAFE_SLUG_RE.test(seriesId))) {
      return res.status(400).json({ success: false, error: 'Valid Series Identifier Required' });
    }

    const supabase = getSupabase();

    const seriesQuery = supabase
      .from('commander_tournament_series')
      .select(
        'id, venue_id, name, description, slug, start_date, end_date, status, total_guaranteed, total_prize_pool, poy_enabled, poy_rules, banner_url, is_published, created_at'
      );

    const { data: series, error: seriesErr } = UUID_RE.test(seriesId)
      ? await seriesQuery.eq('id', seriesId).maybeSingle()
      : await seriesQuery.eq('slug', seriesId).maybeSingle();

    if (seriesErr) {
      return res.status(500).json({ success: false, error: 'Unable To Load Tournament Series' });
    }

    const seriesStatus = String(series?.status || '').trim().toLowerCase();
    if (!series || series.is_published === false || seriesStatus === 'draft' || seriesStatus === 'cancelled') {
      return res.status(404).json({ success: false, error: 'Tournament Series Not Found' });
    }

    const [venueRes, eventsRes, poyRes] = await Promise.all([
      series.venue_id
        ? supabase
            .from('poker_venues')
            .select('id, name, address, city, state, country, latitude, longitude, website, profile_photo_url')
            .eq('id', series.venue_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      supabase
        .from('commander_tournaments')
        .select(
          'id, venue_id, series_id, event_number, name, status, game_type, buyin_amount, buyin_fee, guaranteed_pool, starting_chips, scheduled_start, late_reg_ends_at, flight_label, is_multi_day, entries_count, max_entries'
        )
        .eq('series_id', series.id)
        .order('scheduled_start', { ascending: true })
        .limit(100),
      supabase
        .from('commander_series_poy_standings')
        .select('player_id, points, cashes, wins, events_played, total_payout')
        .eq('series_id', series.id)
        .order('points', { ascending: false })
        .limit(50),
    ]);

    const rawEvents = Array.isArray(eventsRes?.data) ? eventsRes.data : [];
    const events = rawEvents.map((ev) => shapePublicSeriesEvent(ev, series.id));

    let standingsRows = Array.isArray(poyRes?.data) ? poyRes.data : [];
    let entryRows = [];

    if (standingsRows.length === 0 && events.length > 0) {
      const eventIds = events.map((e) => e.id).filter(Boolean).slice(0, 50);
      if (eventIds.length > 0) {
        // in-list: bounded to 50 series events
        const { data: entries } = await supabase
          .from('commander_tournament_entries')
          .select('player_id, finish_position, payout_amount, poy_points')
          .in('tournament_id', eventIds.slice(0, 50))
          .not('player_id', 'is', null)
          .limit(500);
        entryRows = Array.isArray(entries) ? entries : [];
      }
    }

    const candidatePlayerIds = [
      ...new Set(
        [
          ...standingsRows.map((r) => r?.player_id),
          ...entryRows.map((r) => r?.player_id),
        ]
          .filter((id) => typeof id === 'string' && UUID_RE.test(id))
      ),
    ].slice(0, 100);

    const profilesById = {};
    if (candidatePlayerIds.length > 0) {
      // Strictly public profile columns only (no private or owner-only fields)
      // in-list: bounded to 100 player IDs
      const { data: profiles } = await supabase
        .from('profiles')
        .select('id, display_name, username, avatar_url')
        .in('id', candidatePlayerIds.slice(0, 100));

      for (const p of Array.isArray(profiles) ? profiles : []) {
        if (p?.id) profilesById[String(p.id)] = p;
      }
    }

    const poyStandings = consolidateSeriesPoyStandings({
      standingsRows,
      entryRows,
      profilesById,
      limit: 50,
    });

    const encodedSeriesId = encodeURIComponent(String(series.id));

    return res.status(200).json({
      success: true,
      data: {
        series: {
          id: series.id,
          venue_id: series.venue_id,
          name: series.name,
          description: series.description || null,
          slug: series.slug || null,
          start_date: series.start_date || null,
          end_date: series.end_date || null,
          status: seriesStatus || 'published',
          total_guaranteed: Number(series.total_guaranteed) || 0,
          total_prize_pool: Number(series.total_prize_pool) || 0,
          poy_enabled: series.poy_enabled !== false,
          poy_rules: series.poy_rules || null,
          banner_url: series.banner_url || null,
        },
        venue: venueRes?.data || null,
        events,
        poy_standings: poyStandings,
        calendar_ics_url: `/api/public/commander-series/${encodedSeriesId}/calendar.ics`,
        express_register_endpoint: '/api/commander-express-register',
      },
    });
  } catch (err) {
    if (sendServiceKeyMissing(res, err)) return;
    try { reportApiError(err, req); } catch { /* ignore */ }
    if (!res.headersSent) {
      return res.status(500).json({ success: false, error: 'Internal Server Error' });
    }
  }
}
