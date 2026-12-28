/**
 * P5-22 — Public Series RFC 5545 Calendar Feed (.ICS)
 *
 * GET /api/public/commander-series/[seriesId]/calendar.ics
 *   Generates an RFC 5545 `text/calendar; charset=utf-8` feed for all events in
 *   a published Club Commander tournament series.
 */
import { applyRateLimit, LIMITS } from '../../../../../src/lib/apiRateLimit';
import { createClient } from '../../../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../../../src/lib/server/serviceRoleKey';
import { reportApiError } from '../../../../../src/lib/apiErrorHandler';
import { buildSeriesCalendarIcs } from '../../../../../src/lib/commander/seriesHubHelpers.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAFE_SLUG_RE = /^[a-zA-Z0-9_-]{1,120}$/;

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = requireServiceRoleKey('public/commander-series/[seriesId]/calendar.ics');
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

    const rawId = Array.isArray(req.query?.seriesId) ? req.query.seriesId[0] : req.query?.seriesId;
    const seriesId = String(rawId || '').trim();
    if (!seriesId || (!UUID_RE.test(seriesId) && !SAFE_SLUG_RE.test(seriesId))) {
      return res.status(400).json({ success: false, error: 'Valid Series Identifier Required' });
    }

    const supabase = getSupabase();

    const seriesQuery = supabase
      .from('commander_tournament_series')
      .select('id, venue_id, name, slug, start_date, end_date, is_published, metadata');

    const { data: series, error: seriesErr } = UUID_RE.test(seriesId)
      ? await seriesQuery.eq('id', seriesId).maybeSingle()
      : await seriesQuery.eq('slug', seriesId).maybeSingle();

    if (seriesErr) {
      return res.status(500).json({ success: false, error: 'Unable To Load Series Calendar' });
    }

    const seriesMeta = series?.metadata && typeof series.metadata === 'object' ? series.metadata : {};
    const seriesStatus = String(seriesMeta.status || (series?.is_published ? 'published' : 'draft')).trim().toLowerCase();
    if (!series || series.is_published === false || seriesStatus === 'draft' || seriesStatus === 'cancelled') {
      return res.status(404).json({ success: false, error: 'Tournament Series Not Found' });
    }

    const [venueRes, eventsRes] = await Promise.all([
      series.venue_id
        ? supabase
            .from('poker_venues')
            .select('id, name, address, city, state')
            .eq('id', series.venue_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      supabase
        .from('commander_tournaments')
        .select(
          'id, venue_id, series_id, name, status, variant, tournament_type, buyin_amount, buyin_fee, guaranteed_pool, starting_chips, scheduled_start, settings'
        )
        .eq('series_id', series.id)
        .order('scheduled_start', { ascending: true })
        .limit(100),
    ]);

    const normalizedEvents = (Array.isArray(eventsRes?.data) ? eventsRes.data : []).map((ev) => ({
      ...ev,
      event_number: ev?.settings?.event_number ?? null,
      game_type: ev.variant || ev.tournament_type || 'NLH',
    }));

    const icsBody = buildSeriesCalendarIcs({
      series,
      venue: venueRes?.data || null,
      events: normalizedEvents,
      siteOrigin: process.env.NEXT_PUBLIC_SITE_URL || 'https://smarter.poker',
    });

    const safeFileSlug = String(series.slug || series.id).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'series';
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="commander-series-${safeFileSlug}.ics"`);
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
    return res.status(200).send(icsBody);
  } catch (err) {
    if (sendServiceKeyMissing(res, err)) return;
    try { reportApiError(err, req); } catch { /* ignore */ }
    if (!res.headersSent) {
      return res.status(500).json({ success: false, error: 'Internal Server Error' });
    }
  }
}
