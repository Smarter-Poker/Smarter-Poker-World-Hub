/**
 * /api/poker/tour-schedule
 * ========================
 * Returns full event-level schedule for one or all tours.
 * Powers the Smarter.Poker Standard tour event display.
 *
 * GET /api/poker/tour-schedule?tour_code=WSOP
 * GET /api/poker/tour-schedule?tour_code=WSOP&stop_name=2026+WSOP+Main+Series
 * GET /api/poker/tour-schedule?tour_code=WSOP&stop=current
 * GET /api/poker/tour-schedule?tour_code=WSOP&stop=next
 * GET /api/poker/tour-schedule?tour_code=WSOP&all_stops=true
 */

import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { decodeScrapedTournamentText, fetchAllRows } from '../../../src/lib/poker-near-me/dailyTournamentData.mjs';
import tourRegistry from '../../../data/tour-source-registry.json';
import { databaseTourStops, tourScheduleSourceIdentity, tourStopIdentityKey } from '../../../src/lib/poker/tourSchedule.mjs';
import { tourCalendarToday } from '../../../src/lib/poker-near-me/tourStopCalendar.mjs';
import {
  SERVABLE_TOUR_EVENT_QUALITIES,
  SERVABLE_TOUR_DETAIL_QUALITIES,
  dedupeTourDetailRows,
  isServableTourDetailRow,
  isServableTourStopEventRow,
  mergeTourScheduleEvents,
} from '../../../src/lib/poker-near-me/tourScheduleData.mjs';

const TOUR_STOP_EVENTS_SELECT = [
  'id',
  'tour_code',
  'stop_name',
  'stop_venue',
  'stop_city',
  'stop_state',
  'stop_start_date',
  'stop_end_date',
  'event_number',
  'event_name',
  'game_type',
  'buy_in',
  'entry_fee',
  'guarantee',
  'starting_chips',
  'blind_levels_min',
  'late_reg_levels',
  'start_date',
  'start_time',
  'is_main_event',
  'is_multi_day',
  're_entry',
  'is_high_roller',
  'is_ladies_event',
  'is_seniors_event',
  'day_1_flights',
  'notes',
  'source_url',
  'scrape_url',
  'scrape_html_hash',
  'scrape_timestamp',
  'scrape_script',
  'data_quality',
].join(', ');

const TOUR_EVENT_DETAILS_SELECT = [
  'id',
  'tour_code',
  'series_name',
  'event_number',
  'event_number_raw',
  'event_name',
  'game_type',
  'event_type',
  'buy_in',
  'guaranteed',
  'start_date',
  'event_date',
  'start_time',
  'reg_open_time',
  'starting_chips',
  'starting_stack',
  'levels',
  'pdf_source_url',
  'source_url',
  'scrape_html_hash',
  'scrape_timestamp',
  'scraped_at',
  'data_quality',
].join(', ');

const decodeTourEventPayload = (event) => {
  if (!event || typeof event !== 'object') return null;
  const eventName = decodeScrapedTournamentText(event.event_name);
  const stopName = decodeScrapedTournamentText(event.stop_name);
  const stopVenue = decodeScrapedTournamentText(event.stop_venue);
  if (!eventName
    || (event.stop_name && !stopName)
    || (event.stop_venue && !stopVenue)) return null;
  return {
    ...event,
    event_name: eventName,
    stop_name: stopName,
    stop_venue: stopVenue || null,
    notes: decodeScrapedTournamentText(event.notes) || null,
  };
};

// NOTE: Removed edge runtime — this handler uses Node.js Pages Router API (req.query/res.status/etc)
// and cannot run on Vercel Edge Runtime. Keep as Node.js runtime.

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        _supabase = createClient(
            process.env.NEXT_PUBLIC_SUPABASE_URL,
            requireServiceRoleKey('poker/tour-schedule')
        );
    }
    return _supabase;
}


// Smarter.Poker Standard: canonical buy-in color tier system
const BUY_IN_TIER = (amount) => {
  if (!amount) return 'tbd';
  if (amount < 500) return 'value';       // Green: <$500
  if (amount < 1000) return 'low';        // Cyan: $500-$999
  if (amount < 2500) return 'mid';        // Blue: $1K-$2.4K
  if (amount < 10000) return 'midhi';     // Purple: $2.5K-$9.9K
  if (amount < 25000) return 'high';      // Gold: $10K-$24.9K
  if (amount < 100000) return 'super';    // Platinum: $25K-$99.9K
  return 'ultra';                          // Diamond: $100K+
};

// Smarter.Poker Standard: canonical game type normalization
const normalizeGameType = (raw) => {
  if (!raw) return 'TBD';
  const g = raw.trim().toUpperCase();
  const map = {
    'NLHE': 'NLH', 'NLH': 'NLH', 'NO-LIMIT': 'NLH', 'NO LIMIT HOLDEM': 'NLH',
    'PLO': 'PLO', 'POT-LIMIT OMAHA': 'PLO', 'OMAHA': 'PLO',
    'O8': 'O8', 'PLO8': 'O8', 'OMAHA HI-LO': 'O8', 'OMAHA HI/LO': 'O8',
    'HORSE': 'HORSE', 'H.O.R.S.E.': 'HORSE', 'H.O.R.S.E': 'HORSE',
    'STUD': 'STUD', '7-CARD STUD': 'STUD',
    'STUD 8': 'STUD-8', 'STUD HI-LO': 'STUD-8',
    'RAZZ': 'RAZZ',
    'MIXED': 'MIXED', 'EIGHT GAME': 'MIXED', '8-GAME': 'MIXED',
    'LIMIT HE': 'LHE', 'LIMIT HOLDEM': 'LHE', 'LIMIT HOLD\'EM': 'LHE',
    'SHORT DECK': 'SHORT', 'SHORT DECK NLH': 'SHORT',
    '2-7': '2-7', 'LOWBALL': '2-7', 'NL 2-7': '2-7',
    '5-CARD PLO': 'PLO5', 'FIVE CARD PLO': 'PLO5',
  };
  return map[g] || raw.slice(0, 10).toUpperCase();
};

// Smarter.Poker Standard: format money for display
const formatMoney = (amount) => {
  if (!amount && amount !== 0) return 'TBD';
  if (amount >= 1000000) return '$' + (amount / 1000000).toFixed(1) + 'M';
  if (amount >= 1000) return '$' + (amount / 1000).toFixed(0) + 'K';
  return '$' + amount.toLocaleString();
};

/**
 * Midnight "today" on the platform's poker calendar (America/Chicago), the
 * same day the tour cards, the tours API and the series API use, so one
 * stop cannot be live on one surface and over on another. Stop dates parse
 * as UTC midnights, so the comparison is against a UTC midnight too.
 */
function getTourCalendarToday() {
    return new Date(`${tourCalendarToday()}T00:00:00Z`);
}

// Determine current and next stop based on today's date
const classifyStops = (events, today, summaries = []) => {
  if (!events?.length && !summaries.length) return { current: null, next: null, future: [], past: [] };

  // Names repeat across dates and rooms. Preserve the physical dated stop.
  const stopKey = (name, start, venue, end, city, state) => tourStopIdentityKey({ name, start, venue, end, city, state });
  const stopMap = {};
  for (const summary of summaries) {
    stopMap[stopKey(summary.name, summary.start_date, summary.venue, summary.end_date, summary.city, summary.state)] = {
      stop_name: summary.name,
      stop_venue: summary.venue,
      stop_city: summary.city,
      stop_state: summary.state,
      stop_start_date: summary.start_date,
      stop_end_date: summary.end_date,
      source_url: summary.source_url,
      scrape_timestamp: summary.scrape_timestamp,
      data_quality: summary.data_quality,
      schedule_scope: 'stop_summary',
      events: [],
    };
  }
  for (const e of events) {
    const key = stopKey(e.stop_name, e.stop_start_date, e.stop_venue, e.stop_end_date, e.stop_city, e.stop_state);
    if (!stopMap[key]) {
      stopMap[key] = {
        stop_name: e.stop_name,
        stop_venue: e.stop_venue,
        stop_city: e.stop_city,
        stop_state: e.stop_state,
        stop_start_date: e.stop_start_date,
        stop_end_date: e.stop_end_date,
        events: [],
      };
    }
    stopMap[key].events.push(e);
    stopMap[key].schedule_scope = 'event_schedule';
  }

  const stops = Object.values(stopMap || {}).sort((a, b) => {
    if (!a.stop_start_date) return 1;
    if (!b.stop_start_date) return -1;
    return new Date(a.stop_start_date) - new Date(b.stop_start_date);
  });

  let current = null, next = null;
  const future = [], past = [];

  for (const stop of stops) {
    // Skip events with no usable start_date. `new Date(null)` is 1970-01-01 —
    // a VALID Date, not NaN — so folding those in pinned min/max to the epoch
    // and classified the stop as long past. Registry-fallback stops carry no
    // dates at all and were all being bucketed as 'past' because of this.
    const eventDates = stop.events
      .map(ev => (ev && ev.start_date ? new Date(ev.start_date) : null))
      .filter(d => d && !isNaN(d.getTime()));
    const minEventDate = eventDates.length ? eventDates.reduce((min, d) => (d < min ? d : min)) : null;
    const maxEventDate = eventDates.length ? eventDates.reduce((max, d) => (d > max ? d : max)) : null;

    const start = stop.stop_start_date ? new Date(stop.stop_start_date) : minEventDate;
    let end = stop.stop_end_date ? new Date(stop.stop_end_date) : maxEventDate;
    if (!end) end = start;

    if (!start) {
      future.push(stop);
      continue;
    }

    if (end >= today && start <= today) {
      if (!current) current = stop;
      else future.push({ ...stop, stop_type: 'current' });
    } else if (start > today) {
      if (!next) next = stop;
      else future.push(stop);
    } else {
      past.push(stop);
    }
  }

  return { current, next, future, past };
};

// Build Smarter.Poker Standard event record
const standardizeEvent = (row) => ({
  id: row.id,
  tour_code: row.tour_code,
  stop_name: decodeScrapedTournamentText(row.stop_name),
  stop_venue: decodeScrapedTournamentText(row.stop_venue) || null,
  stop_city: row.stop_city || null,
  stop_state: row.stop_state || null,
  stop_start_date: row.stop_start_date || null,
  stop_end_date: row.stop_end_date || null,

  // Event identity
  event_number: row.event_number || null,
  event_name: decodeScrapedTournamentText(row.event_name),
  game_type: normalizeGameType(row.game_type),
  game_type_raw: row.game_type || null,

  // Buy-in (Smarter.Poker Standard: always in whole dollars)
  buy_in: row.buy_in || null,
  buy_in_display: formatMoney(row.buy_in),
  buy_in_tier: BUY_IN_TIER(row.buy_in),
  entry_fee: row.entry_fee || null,
  total_cost: row.buy_in && row.entry_fee ? row.buy_in + row.entry_fee : row.buy_in || null,
  guarantee: row.guarantee || null,
  guarantee_display: formatMoney(row.guarantee),

  // Structure
  starting_chips: row.starting_chips || null,
  starting_chips_display: row.starting_chips ? row.starting_chips.toLocaleString() : 'TBD',
  blind_levels_min: row.blind_levels_min || null,
  late_reg_levels: row.late_reg_levels || null,
  late_registration: row.late_registration || (row.late_reg_levels ? `Level ${row.late_reg_levels}` : null),

  // Timing
  start_date: row.start_date || null,
  start_time: row.start_time || null,
  start_display: row.start_date
    ? new Date(row.start_date + 'T00:00:00').toLocaleDateString('en-US', {
        month: 'short', day: 'numeric', year: 'numeric'
      })
    : 'TBD',

  // Flags
  is_main_event: row.is_main_event || false,
  is_multi_day: row.is_multi_day || false,
  re_entry: row.re_entry || false,
  is_high_roller: row.is_high_roller || (row.buy_in >= 25000),
  is_ladies_event: row.is_ladies_event || false,
  is_seniors_event: row.is_seniors_event || false,
  day_1_flights: row.day_1_flights || null,
  notes: row.notes || null,

  // Provenance (source of truth)
  source_url: row.source_url,
  scrape_timestamp: row.scrape_timestamp,
  data_quality: row.data_quality,
});

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  // Standard read rate limit (this was the only poker API without one)
  if (!applyRateLimit(req, res, LIMITS.read)) return;

  // Array injection guards — Next.js passes ?key[]=val as an array; PostgREST crashes on array input
  const safeQ = (v) => v ? (Array.isArray(v) ? String(v[0]) : typeof v === 'object' ? null : String(v)) : v;
  const tour_code = safeQ(req.query.tour_code);
  const stop_name = safeQ(req.query.stop_name);
  const stop = safeQ(req.query.stop);        // 'current', 'next', or undefined = all
  const all_stops = safeQ(req.query.all_stops);   // 'true' = return all stops grouped
  const pdf_detail = safeQ(req.query.pdf_detail);  // 'true' = also fetch from tour_event_details (PDF-extracted)
  const rawLimit = safeQ(req.query.limit);
  const limit = Math.max(1, Math.min(parseInt(rawLimit) || 500, 2000));

  if (!tour_code) {
    return res.status(400).json({ error: 'tour_code is required' });
  }

  try {
    const supabase = getSupabase();

    // Query tour_stop_events table
    const buildQuery = () => {
      let query = supabase
      .from('tour_stop_events')
      .select(TOUR_STOP_EVENTS_SELECT)
      .eq('tour_code', tour_code.toUpperCase())
      .in('data_quality', SERVABLE_TOUR_EVENT_QUALITIES)
      .or('start_date.not.is.null,stop_start_date.not.is.null')
      .order('start_date', { ascending: true })
      .order('event_number', { ascending: true })
      .order('id', { ascending: true });

    // Guard: treat empty string stop_name as no filter to prevent leaking all events
    // Escape LIKE wildcards to prevent pattern injection attacks
    if (stopNameFilter) {
      query = query.ilike('stop_name', `%${stopNameFilter}%`);
    }
      return query;
    };

    const stopNameFilter = stop_name && String(stop_name).replace(/[%_]/g, '\\$&').slice(0, 200).trim();
    const primaryRead = await fetchAllRows(buildQuery, { pageSize: 1000, maxRows: 20000 });
    if (primaryRead.error || primaryRead.truncated) throw primaryRead.error || new Error('Tour schedule read is incomplete');
    const rawEvents = primaryRead.rows;

    // PDF-extracted details are explicit opt-in. The base endpoint must never
    // leak historical schedule-summary placeholders from this secondary table.
    let pdfEvents = [];
    if (pdf_detail === 'true') {
      const buildPdfQuery = () => {
        let pdfQuery = supabase
        .from('tour_event_details')
        .select(TOUR_EVENT_DETAILS_SELECT)
        .eq('tour_code', tour_code.toUpperCase())
        .eq('data_quality', SERVABLE_TOUR_DETAIL_QUALITIES[0])
        .order('start_date', { ascending: true })
        .order('event_number', { ascending: true })
        .order('id', { ascending: true });

      if (stopNameFilter) {
        pdfQuery = pdfQuery.ilike('series_name', `%${stopNameFilter.substring(0, 30)}%`);
      }
        return pdfQuery;
      };

      const pdfRead = await fetchAllRows(buildPdfQuery, { pageSize: 1000, maxRows: 20000 });
      const pdfRaw = pdfRead.rows;
      const pdfError = pdfRead.error || (pdfRead.truncated ? new Error('Tour detail read is incomplete') : null);
      if (pdfError) {
        try { reportApiError(pdfError, req); } catch (_reportError) {
          console.warn('[App] Handled exception:', _reportError?.message || _reportError);
        }
        res.setHeader('Cache-Control', 'private, no-store');
        return res.status(503).json({
          success: false,
          error: 'Tour detail schedule is temporarily unavailable',
          tour_code: tour_code.toUpperCase(),
          detail_source: 'tour_event_details',
        });
      }

      const validPdfRows = dedupeTourDetailRows(
        (pdfRaw || []).filter((row) => isServableTourDetailRow(
          row,
          tour_code.toUpperCase(),
        )),
      );
      pdfEvents = validPdfRows.map(row => ({
        id: `pdf_${row.id}`,
        tour_code: row.tour_code,
        series_name: row.series_name,
        stop_name: row.series_name || stop_name || tour_code,
        stop_venue: null,
        stop_city: null,
        stop_state: null,
        stop_start_date: row.start_date || null,
        stop_end_date: null,
        event_number: row.event_number || null,
        event_number_raw: row.event_number_raw || null,
        event_name: row.event_name,
        game_type: normalizeGameType(row.game_type),
        buy_in: row.buy_in || null,
        buy_in_display: formatMoney(row.buy_in),
        buy_in_tier: BUY_IN_TIER(row.buy_in),
        entry_fee: null,
        guarantee: row.guaranteed || null,
        guarantee_display: formatMoney(row.guaranteed),
        starting_chips: row.starting_chips || null,
        starting_chips_display: row.starting_chips ? row.starting_chips.toLocaleString() : 'TBD',
        blind_levels_min: row.levels || null,
        start_date: row.start_date || null,
        start_time: row.start_time || null,
        reg_open_time: row.reg_open_time || null,
        start_display: row.start_date
          ? new Date(row.start_date + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
          : 'TBD',
        date: row.start_date
          ? new Date(row.start_date + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
          : null,
        day_of_week: null,
        is_main_event: row.event_type === 'main_event' || /main\s*event/i.test(row.event_name || ''),
        is_multi_day: false,
        re_entry: false,
        is_high_roller: (row.buy_in || 0) >= 25000,
        is_ladies_event: row.event_type === 'ladies',
        is_seniors_event: row.event_type === 'seniors',
        event_type: row.event_type || null,
        source_url: row.pdf_source_url || null,
        scrape_timestamp: row.scrape_timestamp || row.scraped_at || null,
        data_quality: row.data_quality,
        pdf_source_url: row.pdf_source_url || null,
      }));
    }

    const today = getTourCalendarToday();

    // Standardize DB events
    const dbEvents = (rawEvents || [])
      .filter((row) => isServableTourStopEventRow(row, tour_code.toUpperCase()))
      .map(standardizeEvent);

    // Merge only exact series/event/date/name identities. The shared helper
    // keeps primary provenance intact and adds every appended detail key to its
    // seen set, eliminating repeated physical PDF rows.
    let events;
    if (dbEvents.length > 0) {
      events = mergeTourScheduleEvents(dbEvents, pdfEvents);
    } else if (pdfEvents.length > 0) {
      events = mergeTourScheduleEvents([], pdfEvents);
    } else {
      // A complete empty database read is authoritative. Registry entries are
      // source-discovery hints, not dated observations, so they must never be
      // promoted into a public schedule when provenance filtering returns no
      // servable rows.
      events = [];
    }

    events = events.map(decodeTourEventPayload).filter(Boolean);

    // A sourced festival date remains useful even when its individual event
    // schedule is unpublished. Never turn a historical stop placeholder into
    // a "Main Event" or carry its unsupported buy-in into this response.
    // Where this tour publishes its stops: the bundled registry AND the live
    // tour_source_registry row. The live row used to be read only for tours
    // the bundle did not know, so LIPS and RGPS, whose bundled sites are not
    // where their stops are published, answered total_stops: 0.
    const registryTour = tourRegistry.tours?.[tour_code.toUpperCase()] || null;
    let liveRegistryRow = null;
    if (rawEvents?.length) {
      const { data, error } = await supabase.from('tour_source_registry')
        .select('tour_code,official_website,schedule_url,alternate_urls')
        .eq('tour_code', tour_code.toUpperCase()).eq('is_active', true).maybeSingle();
      if (error) throw error;
      liveRegistryRow = data || null;
    }
    const summaryTours = registryTour || liveRegistryRow
      ? [tourScheduleSourceIdentity(tour_code, registryTour, liveRegistryRow)]
      : [];
    const summaries = databaseTourStops(rawEvents || [], summaryTours);
    const classified = classifyStops(events, today, summaries);

    const sendCachedJson = (payload) => {
      res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
      res.setHeader('Vary', 'Accept-Encoding');
      const rawStr = JSON.stringify(payload);
      let h1 = 0x811c9dc5;
      let h2 = 5381;
      for (let i = 0; i < rawStr.length; i += 1) {
        const c = rawStr.charCodeAt(i);
        h1 = Math.imul(h1 ^ c, 0x01000193);
        h2 = ((h2 << 5) + h2) ^ c;
      }
      const etag = `W/"ts-${(h1 >>> 0).toString(36)}${(h2 >>> 0).toString(36)}-${rawStr.length}"`;
      res.setHeader('ETag', etag);
      const inm = String(req.headers?.['if-none-match'] || '').trim();
      if (inm && inm === etag && typeof res.end === 'function') {
        return res.status(304).end();
      }
      return res.status(200).json(payload);
    };

    if (stop === 'current') {
      const stopData = classified.current || classified.next;
      if (!stopData) {
        return sendCachedJson({
          success: true,
          tour_code,
          stop_type: 'none',
          message: 'No current or upcoming stops found',
          events: [],
          data_source: 'database',
        });
      }
      return sendCachedJson({
        success: true,
        tour_code,
        stop_type: classified.current ? 'current' : 'next',
        stop: {
          name: stopData.stop_name,
          venue: stopData.stop_venue,
          city: stopData.stop_city,
          state: stopData.stop_state,
          start_date: stopData.stop_start_date,
          end_date: stopData.stop_end_date,
        },
        events: stopData.events,
        total_events: stopData.events.length,
        next_stop: classified.next ? {
          name: classified.next.stop_name,
          start_date: classified.next.stop_start_date,
        } : null,
        data_source: 'database',
      });
    }

    if (stop === 'next') {
      const stopData = classified.next;
      if (!stopData) {
        return sendCachedJson({
          success: true, tour_code, stop_type: 'none', events: [], data_source: 'database'
        });
      }
      return sendCachedJson({
        success: true,
        tour_code,
        stop_type: 'next',
        stop: {
          name: stopData.stop_name,
          venue: stopData.stop_venue,
          city: stopData.stop_city,
          state: stopData.stop_state,
          start_date: stopData.stop_start_date,
          end_date: stopData.stop_end_date,
        },
        events: stopData.events,
        total_events: stopData.events.length,
        data_source: 'database',
      });
    }

    // Default: return all events grouped by stop
    if (all_stops === 'true') {
      const allStops = [
        ...(classified.current ? [{ ...classified.current, stop_type: 'current' }] : []),
        ...(classified.next ? [{ ...classified.next, stop_type: 'next' }] : []),
        ...classified.future.map(s => ({ ...s, stop_type: s.stop_type || 'future' })),
        ...classified.past.map(s => ({ ...s, stop_type: 'past' })),
      ];
      return sendCachedJson({
        success: true,
        tour_code,
        current_stop: classified.current?.stop_name || null,
        next_stop: classified.next?.stop_name || null,
        total_stops: allStops.length,
        total_events: events.length,
        stops: allStops,
        data_source: 'database',
      });
    }

    // Default: return flat list with classification metadata
    return sendCachedJson({
      success: true,
      tour_code,
      current_stop: classified.current?.stop_name || null,
      next_stop: classified.next?.stop_name || null,
      total_events: events.length,
      events: events.slice(0, limit),
      data_source: 'database',
    });

  } catch (err) {
    if (sendServiceKeyMissing(res, err)) return;
    console.warn('[tour-schedule] Error:', err);
    try { reportApiError(err, req); } catch (_reportError) {
      console.warn('[App] Handled exception:', _reportError?.message || _reportError);
    }
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(503).json({
      success: false,
      error: 'Tour schedule is temporarily unavailable',
      tour_code: tour_code?.toUpperCase(),
    });
  }
}
