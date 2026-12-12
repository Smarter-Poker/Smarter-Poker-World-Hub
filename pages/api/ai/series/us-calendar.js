import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../../src/lib/server/serviceRoleKey';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { searchTerm } from '../../../../src/lib/security/postgrestInput.mjs';
import { SERIES_2027_SCHEDULES, SERIES_2027_BASE_PATH } from '../../../../src/content/guides/series2027Schedules';

/**
 * Public AI Agent Full U.S. Poker Series Calendar API
 * GET /api/ai/series/us-calendar?query=WSOP&state=NV&limit=50
 *
 * Queries the full 680+ `poker_series` table (including 2027 & upcoming U.S. series)
 * alongside all 12 2027 planning schedule hubs.
 */
let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
    const key = requireServiceRoleKey('ai/series/us-calendar');
    _supabase = createClient(url, key);
  }
  return _supabase;
}

export default async function handler(req, res) {
  if (!applyRateLimit(req, res, LIMITS.read)) return;
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ success: false, error: 'Method Not Allowed' });
  }

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=600, s-maxage=3600, stale-while-revalidate=86400');

  const rawQuery = Array.isArray(req.query.query) ? req.query.query[0] : req.query.query;
  const rawState = Array.isArray(req.query.state) ? req.query.state[0] : req.query.state;
  const rawLimit = Array.isArray(req.query.limit) ? req.query.limit[0] : req.query.limit;
  const parsedLimit = Math.min(Math.max(parseInt(rawLimit, 10) || 50, 1), 200);
  const stateTerm = searchTerm(rawState, 40);
  const queryTerm = searchTerm(rawQuery, 80);

  try {
    let q = getSupabase()
      .from('poker_series')
      .select(
        'id, series_uid, series_name, tour, tour_code, venue_name, city, state, start_date, end_date, total_events, event_count, buy_in_min, buy_in_max, main_event_buyin, main_event_guaranteed, total_guaranteed, guarantee, source_url, schedule_pdf_url, structure_pdf_url, website',
      )
      .or('is_suppressed.is.null,is_suppressed.eq.false')
      .order('start_date', { ascending: false, nullsFirst: false })
      .limit(parsedLimit);

    if (stateTerm) {
      q = q.ilike('state', stateTerm);
    }
    if (queryTerm) {
      q = q.or(`series_name.ilike.%${queryTerm}%,venue_name.ilike.%${queryTerm}%,city.ilike.%${queryTerm}%,tour.ilike.%${queryTerm}%`);
    }

    const { data, error } = await q;
    if (error) {
      return res.status(500).json({ success: false, error: 'U.S. poker series calendar is unavailable' });
    }

    const series = (data || []).map((s) => ({
      id: String(s.id),
      name: s.series_name,
      tour: s.tour || null,
      tourCode: s.tour_code || null,
      venueName: s.venue_name || null,
      city: s.city || null,
      state: s.state || null,
      startDate: s.start_date || null,
      endDate: s.end_date || null,
      totalEvents: s.total_events || s.event_count || 0,
      buyInMin: s.buy_in_min || null,
      buyInMax: s.buy_in_max || null,
      mainEventBuyin: s.main_event_buyin || null,
      mainEventGuaranteed: s.main_event_guaranteed || null,
      totalGuaranteed: s.total_guaranteed || s.guarantee || s.main_event_guaranteed || null,
      sourceUrl: s.source_url || s.website || null,
      schedulePdfUrl: s.schedule_pdf_url || null,
      structurePdfUrl: s.structure_pdf_url || null,
      url: `https://smarter.poker/hub/series/${encodeURIComponent(String(s.id))}`,
    }));

    return res.status(200).json({
      success: true,
      count: series.length,
      planningHubs2027: SERIES_2027_SCHEDULES.map((h) => ({
        slug: h.slug,
        tourName: h.tourName,
        title: h.title,
        seasonWindow: h.seasonWindow,
        typicalMainEvent: h.typicalMainEvent,
        url: `https://smarter.poker${SERIES_2027_BASE_PATH}/${h.slug}`,
      })),
      data: series,
    });
  } catch (_err) {
    if (sendServiceKeyMissing(res, _err)) return;
    return res.status(500).json({ success: false, error: 'U.S. poker series calendar is unavailable' });
  }
}
