import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../../src/lib/server/serviceRoleKey';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { searchTerm } from '../../../../src/lib/security/postgrestInput.mjs';
import { SERIES_2027_SCHEDULES, SERIES_2027_BASE_PATH } from '../../../../src/content/guides/series2027Schedules';

/**
 * Public AI Agent Poker Tournament Series API
 * GET /api/ai/series?query=WSOP&state=NV&limit=50
 *
 * Unifies both `poker_series` (full 680+ U.S. series including 2027 & upcoming)
 * and `tournament_series` so AI assistants and search agents see every listed
 * U.S. poker series with complete buy-in, guarantee, event count, and schedule links.
 */
let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
    const key = requireServiceRoleKey('ai/series/index');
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

  const { query, state, limit = '50' } = req.query;
  const parsedLimit = Math.min(Math.max(parseInt(Array.isArray(limit) ? limit[0] : limit, 10) || 50, 1), 200);
  const stateTerm = searchTerm(Array.isArray(state) ? state[0] : state, 40);
  const queryTerm = searchTerm(Array.isArray(query) ? query[0] : query, 80);

  try {
    const supabase = getSupabase();

    let psQuery = supabase
      .from('poker_series')
      .select(
        'id, series_uid, series_name, tour, tour_code, venue_name, city, state, start_date, end_date, total_events, event_count, buy_in_min, buy_in_max, main_event_buyin, main_event_guaranteed, total_guaranteed, guarantee, source_url, schedule_pdf_url, structure_pdf_url, website',
      )
      .or('is_suppressed.is.null,is_suppressed.eq.false')
      .order('start_date', { ascending: false, nullsFirst: false })
      .limit(parsedLimit);

    let tsQuery = supabase
      .from('tournament_series')
      .select('id, name, venue_name, city, state, start_date, end_date, total_events, main_event_buyin, main_event_guaranteed')
      .order('start_date', { ascending: false, nullsFirst: false })
      .limit(parsedLimit);

    if (stateTerm) {
      psQuery = psQuery.ilike('state', stateTerm);
      tsQuery = tsQuery.ilike('state', stateTerm);
    }
    if (queryTerm) {
      psQuery = psQuery.or(`series_name.ilike.%${queryTerm}%,venue_name.ilike.%${queryTerm}%,city.ilike.%${queryTerm}%,tour.ilike.%${queryTerm}%`);
      tsQuery = tsQuery.or(`name.ilike.%${queryTerm}%,venue_name.ilike.%${queryTerm}%,city.ilike.%${queryTerm}%`);
    }

    const [psRes, tsRes] = await Promise.all([psQuery, tsQuery]);
    if (psRes.error && tsRes.error) {
      return res.status(500).json({ success: false, error: 'Series search is unavailable' });
    }

    const seen = new Set();
    const combined = [];

    const pushRow = (row) => {
      const key = `${String(row.name || '').trim().toLowerCase()}|${String(row.startDate || '').slice(0, 10)}`;
      if (!row.name || seen.has(key)) return;
      seen.add(key);
      combined.push(row);
    };

    for (const s of psRes.data || []) {
      const sid = String(s.id);
      const name = s.series_name || '';
      const totalEvents = s.total_events || s.event_count || 0;
      const totalGuaranteed = s.total_guaranteed || s.guarantee || s.main_event_guaranteed || null;
      const ogParams = new URLSearchParams({
        id: sid,
        name,
        venue: s.venue_name || '',
        city: s.city || '',
        state: s.state || '',
        events: totalEvents ? String(totalEvents) : '',
        buyin: s.main_event_buyin ? String(s.main_event_buyin) : '',
        guarantee: totalGuaranteed ? String(totalGuaranteed) : '',
      });
      pushRow({
        id: sid,
        sourceTable: 'poker_series',
        name,
        tour: s.tour || null,
        tourCode: s.tour_code || null,
        venueName: s.venue_name || null,
        city: s.city || null,
        state: s.state || null,
        startDate: s.start_date || null,
        endDate: s.end_date || null,
        totalEvents,
        buyInMin: s.buy_in_min || null,
        buyInMax: s.buy_in_max || null,
        mainEventBuyin: s.main_event_buyin || null,
        mainEventGuaranteed: s.main_event_guaranteed || null,
        totalGuaranteed,
        sourceUrl: s.source_url || s.website || null,
        schedulePdfUrl: s.schedule_pdf_url || null,
        structurePdfUrl: s.structure_pdf_url || null,
        url: `https://smarter.poker/hub/series/${encodeURIComponent(sid)}`,
        ogImageUrl: `https://smarter.poker/api/og/series-card?${ogParams.toString()}`,
      });
    }

    for (const s of tsRes.data || []) {
      const sid = String(s.id);
      const ogParams = new URLSearchParams({
        id: sid,
        name: s.name || '',
        venue: s.venue_name || '',
        city: s.city || '',
        state: s.state || '',
        events: s.total_events ? String(s.total_events) : '',
        buyin: s.main_event_buyin ? String(s.main_event_buyin) : '',
        guarantee: s.main_event_guaranteed ? String(s.main_event_guaranteed) : '',
      });
      pushRow({
        id: sid,
        sourceTable: 'tournament_series',
        name: s.name,
        tour: null,
        tourCode: null,
        venueName: s.venue_name || null,
        city: s.city || null,
        state: s.state || null,
        startDate: s.start_date || null,
        endDate: s.end_date || null,
        totalEvents: s.total_events || 0,
        buyInMin: null,
        buyInMax: null,
        mainEventBuyin: s.main_event_buyin || null,
        mainEventGuaranteed: s.main_event_guaranteed || null,
        totalGuaranteed: s.main_event_guaranteed || null,
        sourceUrl: null,
        schedulePdfUrl: null,
        structurePdfUrl: null,
        url: `https://smarter.poker/hub/series/${encodeURIComponent(sid)}`,
        ogImageUrl: `https://smarter.poker/api/og/series-card?${ogParams.toString()}`,
      });
    }

    combined.sort((a, b) => String(b.startDate || '').localeCompare(String(a.startDate || '')));
    const series = combined.slice(0, parsedLimit);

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
    return res.status(500).json({ success: false, error: 'Series search is unavailable' });
  }
}
