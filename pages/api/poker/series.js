/**
 * Tournament Series API - Serves all 70 tournament series from JSON data
 * Supports filtering by id, upcoming, type, tour, search, date range
 * Tries Supabase DB first, falls back to JSON data file
 */
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { createClient } from '../../../src/lib/supabaseServerClient';
import seriesJson from '../../../data/poker-tour-series-2026.json';
import seriesSourceRegistry from '../../../data/series_source_registry.json';
import allVenuesData from '../../../data/poker-venue-directory-snapshot.json';
import { buildVenueIndex, cleanScrapedCity } from '../../../src/lib/poker-near-me/cityFromScrape';
import { currentOrUpcomingSeriesFilter } from '../../../src/lib/poker-near-me/seriesWindow.mjs';
import { latestSeriesDataTimestamp } from '../../../src/lib/poker-near-me/seriesDirectory.mjs';
import {
  normalizeForMatch,
  normalizeVenueName,
  parseSeriesVenueId,
  resolveVenueName,
  seriesBelongsToVenue,
} from '../../../src/lib/poker-near-me/seriesVenueMatch.mjs';
import wsopEvents from '../../../data/wsop-2026-events.json';
import wptEvents from '../../../data/wpt-2026-events.json';
import wsopCEvents from '../../../data/wsopc-2026-events.json';
import msptEvents from '../../../data/mspt-2026-events.json';
import rgpsEvents from '../../../data/rgps-2026-events.json';
import venetianEvents from '../../../data/venetian-2026-events.json';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { getTodayCST } from '../../../src/lib/trivia/getTodayCST';
import { plainTournamentName,
  decodeScrapedTournamentText,
  fetchAllRows,
} from '../../../src/lib/poker-near-me/dailyTournamentData.mjs';
import {
  POKER_SERIES_ROUTE_ID_OFFSET,
  fromPokerSeriesRouteId,
  isServableSeriesParentEvidence,
  reconcileTournamentSeriesEvidence,
  toPokerSeriesRouteId,
} from '../../../src/lib/poker-near-me/seriesRouteIdentity.mjs';

const primaryBundledSeries = Array.isArray(seriesJson) ? seriesJson : (seriesJson.series_2026 || []);
const registryBundledSeries = Object.values(seriesSourceRegistry || {}).map((series) => ({
  series_uid: series.series_uid,
  name: series.series_name,
  short_name: series.series_name,
  tour: null,
  venue: null,
  city: null,
  state: null,
  start_date: null,
  end_date: null,
  total_events: series.event_count || 0,
  main_event_buyin: null,
  main_event_guaranteed: null,
  series_type: 'regional',
  source_url: series.source_url || null,
  is_featured: false,
  logo_url: null,
  is_suppressed: false,
}));
const bundledSeries = primaryBundledSeries.length > 0 ? primaryBundledSeries : registryBundledSeries;

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('poker/series');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

/**
 * ID NAMESPACING — the list path merges `tournament_series` and `poker_series`,
 * two independent int4 sequences, and used to emit each row's own primary key
 * as `id`. The single-series path resolves an id by trying tournament_series
 * FIRST, so any id present in both tables always returned the tournament_series
 * row — a poker_series card opened a completely different series' detail page.
 *
 * poker_series rows are now emitted with their id offset by this constant, which
 * makes the id unambiguous while keeping it numeric (the detail page also feeds
 * it to /api/poker/results, /api/poker/follow and /api/poker/activity).
 * Ids BELOW the offset keep the legacy resolution order, so existing links and
 * follow/activity rows for tournament_series pages are unaffected.
 */
const SERVABLE_EVENT_QUALITIES = ['scraped_verified', 'scraped_inferred', 'manual_research'];
const SERVABLE_SERIES_QUALITIES = ['scraped_verified', 'scraped_inferred', 'manual_research'];
const SERIES_EVENT_PAGE_SIZE = 1000;
const SERIES_EVENT_MAX_ROWS = 50000;
const SERIES_UID_CHUNK_SIZE = 100;

const TOURNAMENT_SERIES_SELECT = [
  'id',
  'name',
  'short_name',
  'location',
  'start_date',
  'end_date',
  'main_event_buyin',
  'main_event_guaranteed',
  'total_events',
  'series_type',
  'is_featured',
  'venue_name',
  'website',
  'scrape_url',
  'last_scraped',
  'events_count',
  'series_uid',
  'tour_code',
  'venue',
  'city',
  'state',
  'source_url',
  'last_scraped_at',
  'data_quality',
  'scrape_html_hash',
  'scrape_timestamp',
  'scrape_confidence',
  'scrape_batch_id',
  'is_suppressed',
].join(', ');

const POKER_SERIES_SELECT = [
  'id',
  'series_uid',
  'series_name',
  'short_name',
  'tour',
  'tour_code',
  'tier',
  'series_type',
  'venue_name',
  'venue_id',
  'city',
  'state',
  'start_date',
  'end_date',
  'total_events',
  'events_count',
  'event_count',
  'buy_in_min',
  'buy_in_max',
  'total_guaranteed',
  'main_event_buyin',
  'main_event_guaranteed',
  'source_url',
  'scrape_url',
  'website',
  'schedule_pdf_url',
  'structure_pdf_url',
  'is_featured',
  'logo_url',
  'last_scraped',
  'scrape_timestamp',
  'updated_at',
  'data_quality',
  'scrape_html_hash',
  'scrape_confidence',
  'scrape_batch_id',
  'is_suppressed',
].join(', ');

const POKER_EVENTS_FULL_SELECT = [
  'id',
  'event_uid',
  'series_uid',
  'event_name',
  'event_number',
  'series_event_number',
  'event_type',
  'buy_in',
  'fee',
  'starting_stack',
  'blind_levels',
  'level_duration_minutes',
  'number_of_levels',
  'guarantee',
  'prize_pool',
  'entries',
  'start_date',
  'start_time',
  'end_date',
  'day_of_week',
  'day_number',
  'flight',
  'late_reg_levels',
  're_entry',
  're_entry_limit',
  'unlimited_re_entry',
  'rebuy_addon',
  'bounty_amount',
  'satellite_to',
  'payout_levels',
  'structure_sheet_url',
  'max_entries',
  'min_players_to_run',
  'registration_opens',
  'online_registration_url',
  'age_requirement',
  'is_special_event',
  'is_recurring',
  'game_type',
  'format',
  'venue_name',
  'city',
  'state',
  'timezone',
  'notes',
  'source',
  'data_quality',
  'scrape_timestamp',
].join(', ');

function decodeSeriesEventPayload(event) {
  if (!event || typeof event !== 'object') return event;
  const eventName = decodeScrapedTournamentText(event.event_name);
  const tournamentName = plainTournamentName(event.tournament_name);
  if (!eventName && !tournamentName) return null;
  return {
    ...event,
    event_name: eventName,
    tournament_name: tournamentName,
    venue_name: decodeScrapedTournamentText(event.venue_name),
  };
}

/**
 * A CITY IS A CITY (AEO phase 3, 2026-09-19). The scrapers write the venue
 * and the city into the city field run together whenever the source page did
 * not separate them, and 64 of the 225 series in the sitemap carry one:
 * "Wynn Las Vegas Las Vegas", "Thunder Valley Casino Lincoln". Resolved here,
 * once, against the venue directory, so the page title, the meta
 * description, the visible location and addressLocality all agree.
 */
let _venueIndex = null;
function venueIndex() {
  // Built from the same venuesList the cross-link lookup below uses, on
  // first request rather than at module load, because that list is declared
  // after this function.
  if (!_venueIndex) _venueIndex = buildVenueIndex(venuesList);
  return _venueIndex;
}

function decodeSeriesPayload(series) {
  if (!series || typeof series !== 'object') return series;
  const decodedName = decodeScrapedTournamentText(series.name);
  const decodedSeriesName = decodeScrapedTournamentText(series.series_name);
  const canonicalTitle = decodedSeriesName || decodedName;
  if (!canonicalTitle) return null;
  const decodeNullable = (val) => (val == null ? null : (decodeScrapedTournamentText(val) || null));
  return {
    ...series,
    city: cleanScrapedCity(decodeScrapedTournamentText(series.city), venueIndex()),
    name: decodedName || canonicalTitle,
    series_name: decodedSeriesName || canonicalTitle,
    short_name: decodeNullable(series.short_name),
    venue: decodeNullable(series.venue),
    venue_name: decodeNullable(series.venue_name),
    events: Array.isArray(series.events)
      ? series.events.map(decodeSeriesEventPayload).filter(Boolean)
      : series.events,
  };
}

/**
 * Fetch every eligible event for the requested series identities. PostgREST
 * caps one response at 1,000 rows, and production already exceeds the former
 * five-page ceiling. Any failed or bounded-out chunk returns no rows so a
 * partial national sample can never be reported as complete event counts.
 */
async function fetchPokerEventsForSeries(seriesUids, { includeEvents = false } = {}) {
  const uniqueUids = [...new Set((seriesUids || []).filter(Boolean).map(String))];
  const allRows = [];
  let pagesFetched = 0;

  for (let index = 0; index < uniqueUids.length; index += SERIES_UID_CHUNK_SIZE) {
    const uidChunk = uniqueUids.slice(index, index + SERIES_UID_CHUNK_SIZE);
    const result = await fetchAllRows(
      () => getSupabase()
        .from('poker_events')
        .select(includeEvents ? POKER_EVENTS_FULL_SELECT : 'id, series_uid, event_name, venue_name, start_date')
        .in('series_uid', uidChunk)
        .in('data_quality', SERVABLE_EVENT_QUALITIES)
        // Generic dollar-sign HTML scanning cannot prove which currency value
        // is the buy-in (legacy rows repeatedly promoted guarantees as entry
        // fees). Keep every generic-fallback path private unless a human
        // explicitly verified the row; source-bound extractors remain eligible.
        .or('source.not.in.(html_fallback,cardplayer,venue_subpage,venue_website,bravo_venue,source_url,pdf_fallback),human_verified.eq.true')
        .order('series_uid', { ascending: true })
        .order('start_date', { ascending: true })
        .order('id', { ascending: true }),
      { pageSize: SERIES_EVENT_PAGE_SIZE, maxRows: SERIES_EVENT_MAX_ROWS },
    );
    pagesFetched += result.pagesFetched;
    if (result.error || result.truncated
      || allRows.length + result.rows.length > SERIES_EVENT_MAX_ROWS) {
      return {
        rows: [],
        error: result.error,
        truncated: result.truncated
          || allRows.length + result.rows.length > SERIES_EVENT_MAX_ROWS,
        pagesFetched,
      };
    }
    allRows.push(...result.rows);
  }

  return { rows: allRows, error: null, truncated: false, pagesFetched };
}

// Map tour codes to their pre-imported event data
const TOUR_EVENT_DATA = {
  WSOP: wsopEvents,
  WPT: wptEvents,
  WSOPC: wsopCEvents,
  MSPT: msptEvents,
  RGPS: rgpsEvents,
  VENETIAN: venetianEvents,
};

// Build venue name → ID and ID → venue lookups for cross-linking
const venuesList = Array.isArray(allVenuesData) ? allVenuesData : allVenuesData.venues || [];
const venueNameLookup = {};
const venueNormLookup = new Map();
const venueCoreLookup = new Map();
const venueCoreCounts = new Map();
const venueByIdLookup = new Map();
venuesList.forEach(v => {
  if (v.id != null) venueByIdLookup.set(String(v.id), v);
  if (v.name && v.id) {
    venueNameLookup[v.name.toLowerCase()] = v.id;
    for (const nm of [normalizeForMatch(v.name), normalizeForMatch(resolveVenueName(v.name))]) {
      if (nm && !venueNormLookup.has(nm)) venueNormLookup.set(nm, v.id);
    }
    const core = normalizeVenueName(v.name);
    if (core) venueCoreCounts.set(core, (venueCoreCounts.get(core) || 0) + 1);
  }
});
venuesList.forEach(v => {
  if (!v.name || !v.id) return;
  const core = normalizeVenueName(v.name);
  if (core && venueCoreCounts.get(core) === 1 && !venueCoreLookup.has(core)) {
    venueCoreLookup.set(core, v.id);
  }
});

function lookupVenueById(venueId) {
  if (venueId == null || venueId === '') return null;
  return venueByIdLookup.get(String(venueId)) || null;
}

function findVenueId(venueName, stateHint = null) {
  if (!venueName) return null;
  const raw = String(venueName).trim();
  if (!raw || raw.length < 4 || raw.toLowerCase() === 'unknown') return null;
  const wantState = stateHint ? String(stateHint).trim().toUpperCase() : null;
  const stateMatches = (id) => {
    if (!wantState) return true;
    const lv = lookupVenueById(id);
    if (!lv?.state) return true;
    return String(lv.state).trim().toUpperCase() === wantState;
  };
  const lower = raw.toLowerCase();
  if (venueNameLookup[lower] && stateMatches(venueNameLookup[lower])) return venueNameLookup[lower];
  const norm = normalizeForMatch(raw);
  if (norm && venueNormLookup.has(norm) && stateMatches(venueNormLookup.get(norm))) return venueNormLookup.get(norm);
  const aliasNorm = normalizeForMatch(resolveVenueName(raw));
  if (aliasNorm && venueNormLookup.has(aliasNorm) && stateMatches(venueNormLookup.get(aliasNorm))) return venueNormLookup.get(aliasNorm);
  const core = normalizeVenueName(raw);
  if (core && core.length >= 4 && venueCoreLookup.has(core) && stateMatches(venueCoreLookup.get(core))) return venueCoreLookup.get(core);
  return null;
}

/**
 * Map JSON series entries to API objects with numeric IDs
 */
function mapSeriesToApi(seriesArray) {
  return seriesArray.map((s, index) => ({
    id: index + 1,
    series_uid: s.series_uid,
    name: s.name,
    short_name: s.short_name,
    tour: s.tour,
    tour_code: s.tour, // expose tour as tour_code for filtering
    venue: s.venue,
    venue_id: findVenueId(s.venue),
    city: s.city,
    state: s.state,
    start_date: s.start_date,
    end_date: s.end_date,
    total_events: s.total_events,
    main_event_buyin: s.main_event_buyin,
    main_event_guaranteed: s.main_event_guaranteed || null,
    series_type: s.series_type,
    source_url: s.source_url,
    is_featured: s.is_featured,
    logo_url: s.logo_url || null, // BUG FIX: was missing — JSON fallback path lost all logos
    // Carried through so callers can filter AFTER ids are assigned. Filtering the
    // raw array first shifted every id (index+1) and made list ids disagree with
    // the by-id lookup, so clicking a card opened the wrong series.
    is_suppressed: !!s.is_suppressed,
  }));
}

/**
 * Load events for a specific series from the tour's event data file.
 * Different tour files have different structures:
 *   - WSOP: { metadata, events: [...] } (single series, flat events)
 *   - WPT/Venetian: { metadata, series: [{ series_uid, events }] }
 *   - WSOPC/MSPT/RGPS: { metadata, stops: [{ stop_uid, events }] }
 */
function loadEventsForSeries(series) {
  const tourCode = (series.tour_code || series.tour || '').toUpperCase();
  const eventData = TOUR_EVENT_DATA[tourCode];
  if (!eventData) return null;

  try {
    const seriesUid = series.series_uid;

    // WSOP: flat events array (single series)
    if (tourCode === 'WSOP' && eventData.events) {
      // Check if this series matches the main WSOP event file
      if (seriesUid === 'WSOP-2026' || seriesUid === eventData.metadata?.series_uid) {
        return eventData.events;
      }
      // For other WSOP series (e.g., WSOP Europe), filter by date range
      if (series.start_date && series.end_date) {
        return eventData.events.filter(
          (e) => e.start_date >= series.start_date && e.start_date <= series.end_date
        );
      }
      return null;
    }

    // WPT / Venetian: series array with series_uid
    if (eventData.series) {
      const match = eventData.series.find((s) => s.series_uid === seriesUid);
      return match ? match.events : null;
    }

    // WSOPC / MSPT / RGPS: stops array with stop_uid
    if (eventData.stops) {
      const match = eventData.stops.find((s) => s.stop_uid === seriesUid);
      return match ? match.events : null;
    }

    return null;
  } catch (err) {
    console.warn(`Failed to load events for tour ${tourCode}:`, err.message);
    return null;
  }
}

function setNoStoreHeaders(res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('CDN-Cache-Control', 'private, no-store');
  res.setHeader('Vercel-CDN-Cache-Control', 'private, no-store');
}

function hydrateTournamentSeriesParent(ts, psTwin = null) {
  let singleSeries = {
    ...ts,
    name: ts.name || ts.series_name || '',
    series_name: ts.series_name || ts.name || '',
    source_table: 'tournament_series',
  };
  if (psTwin && isServableSeriesParentEvidence(psTwin)) {
    singleSeries = reconcileTournamentSeriesEvidence(singleSeries, psTwin);
  }
  if (singleSeries.venue_id == null) {
    const candidateName = (singleSeries.venue_name && String(singleSeries.venue_name).toLowerCase() !== 'unknown')
      ? singleSeries.venue_name
      : singleSeries.venue;
    const matchedId = findVenueId(candidateName, singleSeries.state);
    if (matchedId != null) singleSeries.venue_id = matchedId;
  }
  if (singleSeries.venue_id != null) {
    const lv = lookupVenueById(singleSeries.venue_id);
    if (lv?.slug) singleSeries.venue_slug = lv.slug;
    if ((!singleSeries.venue_name || String(singleSeries.venue_name).toLowerCase() === 'unknown') && lv?.name) {
      singleSeries.venue_name = lv.name;
      singleSeries.venue = lv.name;
    }
  }
  return singleSeries;
}

function shapePokerSeriesParent(ps, routeNumericId) {
  const resolvedSingleVenueId = ps.venue_id ?? findVenueId(ps.venue_name, ps.state);
  const linkedSingleVenue = lookupVenueById(resolvedSingleVenueId);
  const rawPsVenue = ps.venue_name && String(ps.venue_name).trim();
  const resolvedSingleVenueName = (rawPsVenue && rawPsVenue.toLowerCase() !== 'unknown')
    ? rawPsVenue
    : (linkedSingleVenue?.name || rawPsVenue || '');
  const resolvedSingleEventCount = ps.total_events || ps.events_count || ps.event_count || 0;
  return {
    id: routeNumericId,
    source_table: 'poker_series',
    source_id: ps.id,
    name: ps.series_name || ps.name,
    series_name: ps.series_name || ps.name,
    short_name: ps.short_name || ps.tour_code || ps.tour || null,
    series_uid: ps.series_uid,
    tour: ps.tour || ps.tour_code || null,
    tour_code: ps.tour_code || ps.tour || null,
    venue: resolvedSingleVenueName,
    venue_name: resolvedSingleVenueName,
    venue_id: resolvedSingleVenueId,
    venue_slug: linkedSingleVenue?.slug || null,
    city: ps.city || linkedSingleVenue?.city || null,
    state: ps.state || linkedSingleVenue?.state || null,
    start_date: ps.start_date,
    end_date: ps.end_date,
    total_events: resolvedSingleEventCount,
    event_count: resolvedSingleEventCount,
    events_count: resolvedSingleEventCount,
    buy_in_min: ps.buy_in_min ?? null,
    buy_in_max: ps.buy_in_max ?? null,
    total_guaranteed: ps.total_guaranteed,
    main_event_buyin: ps.main_event_buyin,
    main_event_guaranteed: ps.main_event_guaranteed || ps.total_guaranteed,
    series_type: ps.series_type || (ps.tier === 'A' ? 'major' : ps.tier === 'B' ? 'circuit' : 'regional'),
    source_url: ps.source_url,
    scrape_url: ps.scrape_url || null,
    website: ps.website || null,
    schedule_pdf_url: ps.schedule_pdf_url || null,
    structure_pdf_url: ps.structure_pdf_url || null,
    is_featured: Boolean(ps.is_featured),
    logo_url: ps.logo_url,
    last_scraped: ps.last_scraped || null,
    scrape_timestamp: ps.scrape_timestamp || null,
    updated_at: ps.updated_at || null,
  };
}

function buildWeakEtag(prefix, payloadToHash) {
  const rawStr = JSON.stringify(payloadToHash);
  let h1 = 0x811c9dc5;
  let h2 = 5381;
  for (let i = 0; i < rawStr.length; i += 1) {
    const c = rawStr.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = ((h2 << 5) + h2) ^ c;
  }
  return `W/"${prefix}-${(h1 >>> 0).toString(36)}${(h2 >>> 0).toString(36)}-${rawStr.length}"`;
}

async function handler(req, res) {
  try {
    if (!applyRateLimit(req, res, LIMITS.read)) return;

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.setHeader('Allow', 'GET, HEAD');
      setNoStoreHeaders(res);
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }

    // Browser short-TTL (30s) + CDN cache (300s fresh, 600s SWR)
    // Set AFTER method guard so non-GET responses are never cached
    res.setHeader('Cache-Control', 'public, max-age=30, s-maxage=300, stale-while-revalidate=600');
    res.setHeader('CDN-Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
    res.setHeader('Vercel-CDN-Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');

    try {
      let {
        id,
        ids,
        upcoming,
        type,
        tour,
        search,
        start_date,
        end_date,
        limit = 70,
        include_events,
        include_unscheduled,
        venue_id,
      } = req.query;

      // BUG FIX: Array Query Injection Vector
      // Protects .replace() and .trim() from throwing TypeErrors if multiple identically named params are passed
      const safeString = (val) => Array.isArray(val) ? val[0] : val;
      const hasIdsParam = ids !== undefined;
      const rawIdsJoined = Array.isArray(ids) ? ids.join(',') : (ids !== undefined ? String(ids) : undefined);
      id = safeString(id);
      upcoming = safeString(upcoming);
      type = safeString(type);
      tour = safeString(tour);
      search = safeString(search);
      start_date = safeString(start_date);
      end_date = safeString(end_date);
      limit = safeString(limit);
      include_events = safeString(include_events);
      include_unscheduled = safeString(include_unscheduled);
      // ?venue_id= scopes the list to one room (the venue page's Related
      // Series). A malformed id is refused rather than silently ignored,
      // which would answer with the national list.
      const venueFilterId = venue_id === undefined || venue_id === '' ? null : parseSeriesVenueId(venue_id);
      if (venue_id !== undefined && venue_id !== '' && venueFilterId === null) {
        setNoStoreHeaders(res);
        return res.status(400).json({ success: false, error: 'Invalid venue_id parameter' });
      }

      // [S-P2 FIX] Validate date params — invalid format causes PostgREST cast errors (500).
      // Silently null out any date that isn't a strict YYYY-MM-DD ISO date string.
      const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
      if (start_date && !ISO_DATE.test(start_date)) start_date = null;
      if (end_date && !ISO_DATE.test(end_date)) end_date = null;

      // [API-S1 FIX] Was Math.min(..., 300) — meaning the list endpoint max was 300 even with
      // 999+ series in DB. Raised to 999 to match the actual query range below.
      const parsedLimit = Math.max(1, Math.min(parseInt(limit, 10) || 70, 999));

      // --- Batch series by IDs (?ids=1,2,3) ---
      if (hasIdsParam) {
        const rawTokens = String(rawIdsJoined ?? '').split(',');
        if (
          rawTokens.length === 0
          || rawTokens.some((tok) => {
            const trimmed = tok.trim();
            if (!/^[1-9]\d*$/.test(trimmed)) return true;
            const num = Number(trimmed);
            return !Number.isSafeInteger(num) || num < 1;
          })
        ) {
          setNoStoreHeaders(res);
          return res.status(400).json({ success: false, error: 'Invalid ids parameter' });
        }

        const uniqueBatchIds = [...new Set(rawTokens.map((tok) => Number(tok.trim())))];
        if (uniqueBatchIds.length < 1 || uniqueBatchIds.length > 50) {
          setNoStoreHeaders(res);
          return res.status(400).json({ success: false, error: 'ids parameter supports 1 to 50 series IDs' });
        }

        const resolvedByRouteId = new Map();
        const withheldLegacyIds = new Set();
        let batchDegraded = false;
        const batchWarnings = [];

        try {
          const validRouteIds = uniqueBatchIds.filter((numId) => numId !== POKER_SERIES_ROUTE_ID_OFFSET);
          const legacyRouteIds = validRouteIds.filter((numId) => fromPokerSeriesRouteId(numId) === null);

          const tsMap = new Map();
          if (legacyRouteIds.length > 0) {
            const { data: tsRows, error: tsErr } = await getSupabase()
              .from('tournament_series')
              .select(TOURNAMENT_SERIES_SELECT)
              // in-list: bounded by MAX_BATCH_IDS (50)
              .in('id', legacyRouteIds);
            if (tsErr) throw tsErr;
            for (const row of tsRows || []) {
              tsMap.set(Number(row.id), row);
            }
          }

          const servableTsRows = [];
          for (const legacyId of legacyRouteIds) {
            const ts = tsMap.get(legacyId);
            if (!ts) continue;
            if (!isServableSeriesParentEvidence(ts)) {
              // tournament_series owns this legacy ID and withheld/suppressed it;
              // skip cleanly without falling back to an unrelated poker_series PK.
              withheldLegacyIds.add(legacyId);
              continue;
            }
            servableTsRows.push(ts);
          }

          const twinByUid = new Map();
          const twinUids = [...new Set(servableTsRows.map((row) => row.series_uid).filter(Boolean))];
          if (twinUids.length > 0) {
            const { data: psTwins, error: psTwinErr } = await getSupabase()
              .from('poker_series')
              .select(POKER_SERIES_SELECT)
              // in-list: bounded by MAX_BATCH_IDS (50)
              .in('series_uid', twinUids)
              .or('is_suppressed.is.null,is_suppressed.eq.false')
              // in-list: bounded SERVABLE_SERIES_QUALITIES constant
              .in('data_quality', SERVABLE_SERIES_QUALITIES);
            if (psTwinErr) throw psTwinErr;
            for (const twin of psTwins || []) {
              if (twin.series_uid && !twinByUid.has(twin.series_uid) && isServableSeriesParentEvidence(twin)) {
                twinByUid.set(twin.series_uid, twin);
              }
            }
          }

          for (const ts of servableTsRows) {
            const shaped = hydrateTournamentSeriesParent(ts, ts.series_uid ? twinByUid.get(ts.series_uid) : null);
            resolvedByRouteId.set(Number(ts.id), shaped);
          }

          const neededPsTargets = [];
          for (const routeId of validRouteIds) {
            if (resolvedByRouteId.has(routeId) || withheldLegacyIds.has(routeId)) continue;
            const decodedPsId = fromPokerSeriesRouteId(routeId);
            const psPk = decodedPsId !== null ? decodedPsId : routeId;
            neededPsTargets.push({ routeId, psPk });
          }

          if (neededPsTargets.length > 0) {
            const uniquePsPks = [...new Set(neededPsTargets.map((t) => t.psPk))];
            const { data: psRows, error: psErr } = await getSupabase()
              .from('poker_series')
              .select(POKER_SERIES_SELECT)
              // in-list: bounded by MAX_BATCH_IDS (50)
              .in('id', uniquePsPks);
            if (psErr) throw psErr;
            const psByPk = new Map();
            for (const ps of psRows || []) {
              psByPk.set(Number(ps.id), ps);
            }
            for (const { routeId, psPk } of neededPsTargets) {
              const ps = psByPk.get(psPk);
              if (!ps || !isServableSeriesParentEvidence(ps)) continue;
              resolvedByRouteId.set(routeId, shapePokerSeriesParent(ps, routeId));
            }
          }
        } catch (dbErr) {
          if (sendServiceKeyMissing(res, dbErr)) return;
          console.warn('[App] Handled exception:', dbErr?.message || dbErr);
          setNoStoreHeaders(res);
          return res.status(503).json({
            success: false,
            error: 'Series catalog is temporarily unavailable',
          });
        }

        const orderedBatch = uniqueBatchIds
          .map((routeId) => resolvedByRouteId.get(routeId))
          .filter(Boolean);

        const wantBatchEvents = include_events === 'true';
        for (const s of orderedBatch) {
          s.events = [];
          s.events_count = null;
          s.event_count = null;
          s.total_events = null;
        }

        const batchUids = orderedBatch.map((s) => s.series_uid).filter(Boolean);
        if (batchUids.length > 0) {
          try {
            const eventResult = await fetchPokerEventsForSeries(batchUids, { includeEvents: wantBatchEvents });
            if (eventResult.error || eventResult.truncated) {
              batchDegraded = true;
              batchWarnings.push(eventResult.truncated ? 'poker_events_scan_truncated' : 'poker_events_read_incomplete');
            } else {
              const eventsByUid = {};
              for (const rawEvt of eventResult.rows) {
                const evt = decodeSeriesEventPayload(rawEvt);
                if (!evt) continue;
                if (!eventsByUid[evt.series_uid]) eventsByUid[evt.series_uid] = [];
                eventsByUid[evt.series_uid].push(evt);
              }
              for (const s of orderedBatch) {
                if (!s.series_uid) continue;
                const rows = eventsByUid[s.series_uid] || [];
                s.events_count = rows.length;
                s.event_count = rows.length;
                s.total_events = rows.length;
                if (wantBatchEvents) {
                  const seriesVenue = s.venue || s.venue_name || '';
                  const seriesVenueId = s.venue_id || null;
                  s.events = rows.map((evt) => decodeSeriesEventPayload({
                    ...evt,
                    venue_name: (evt.venue_name && evt.venue_name !== 'Unknown') ? evt.venue_name : seriesVenue,
                    venue_id: evt.venue_id || seriesVenueId,
                  })).filter(Boolean);
                }
              }
            }
          } catch (evtErr) {
            batchDegraded = true;
            batchWarnings.push('poker_events_read_failed');
            console.warn('[App] Handled exception:', evtErr?.message || evtErr);
          }
        }

        const resolvedArray = orderedBatch.map(decodeSeriesPayload).filter(Boolean);
        if (batchDegraded) {
          setNoStoreHeaders(res);
        } else {
          res.setHeader('Cache-Control', 'public, max-age=30, s-maxage=300, stale-while-revalidate=600');
          res.setHeader('CDN-Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
          res.setHeader('Vercel-CDN-Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
        }
        res.setHeader('Vary', 'Accept-Encoding');

        const batchBody = {
          success: true,
          data: resolvedArray,
          total: resolvedArray.length,
          meta: {
            generatedAt: new Date().toISOString(),
            lastUpdated: latestSeriesDataTimestamp(resolvedArray),
            degraded: batchDegraded,
            source: 'database',
            warnings: batchWarnings,
          },
        };
        if (!batchDegraded) {
          const etag = buildWeakEtag('sb', { data: resolvedArray, total: resolvedArray.length });
          res.setHeader('ETag', etag);
          const inm = String(req.headers?.['if-none-match'] || '').trim();
          if (inm && inm === etag && typeof res.end === 'function') {
            return res.status(304).end();
          }
        }
        return res.status(200).json(batchBody);
      }

      // --- Single series by ID ---
      // CRITICAL: Must search BOTH tables since list endpoint merges tournament_series
      // AND poker_series. Cards link to real DB IDs from either table.
      if (id) {
        const idStr = String(id).trim();
        const numericId = /^\d+$/.test(idStr) ? parseInt(idStr, 10) : NaN;
        if (isNaN(numericId) || numericId < 1) {
          res.setHeader('Cache-Control', 'private, no-store');
          return res.status(400).json({ success: false, error: 'Invalid id parameter' });
        }

        // Namespaced ids are unambiguously poker_series rows (see
        // POKER_SERIES_ROUTE_ID_OFFSET). Below it, keep the legacy resolution order so
        // links minted before this change still resolve.
        const decodedPokerSeriesId = fromPokerSeriesRouteId(numericId);
        const isNamespacedPokerSeries = decodedPokerSeriesId !== null;
        // The namespace boundary itself is not a valid route because source
        // primary keys begin at one.
        if (numericId === POKER_SERIES_ROUTE_ID_OFFSET) {
          res.setHeader('Cache-Control', 'private, no-store');
          return res.status(404).json({ success: false, error: 'Series not found' });
        }
        const pokerSeriesId = isNamespacedPokerSeries ? decodedPokerSeriesId : numericId;

        let singleSeries = null;
        try {
          // Search tournament_series first (skipped for namespaced poker_series ids)
          const { data: ts, error: tsErr } = isNamespacedPokerSeries
            ? { data: null, error: null }
            : await getSupabase()
                .from('tournament_series')
                .select(TOURNAMENT_SERIES_SELECT)
                .eq('id', numericId)
                .maybeSingle();

          // A legacy numeric id is ambiguous across tournament_series and
          // poker_series. If the precedence table cannot be read, continuing
          // could resolve the same id from poker_series (or the bundled index)
          // and return an entirely different series. Fail closed instead.
          if (tsErr) {
            throw tsErr;
          }

          if (ts) {
            if (!isServableSeriesParentEvidence(ts)) {
              // An explicitly suppressed parent was withdrawn on purpose: say
              // so (410) so the page can tell crawlers to drop the URL.
              if (ts.is_suppressed === true) {
                res.setHeader('Cache-Control', 'public, s-maxage=300');
                return res.status(410).json({ success: false, error: 'Series removed' });
              }
              res.setHeader('Cache-Control', 'private, no-store');
          return res.status(404).json({ success: false, error: 'Series not found' });
            }
            singleSeries = {
              ...ts,
              name: ts.name || ts.series_name || '',
              series_name: ts.series_name || ts.name || '',
              source_table: 'tournament_series',
            };

            // The two historical parent tables overlap. Reconcile metadata only
            // from a newer poker_series observation of the exact same source;
            // the helper preserves this tournament_series route id.
            if (ts.series_uid) {
              const { data: psTwinRows, error: psTwinError } = await getSupabase()
                .from('poker_series')
                .select(POKER_SERIES_SELECT)
                .eq('series_uid', ts.series_uid)
                .or('is_suppressed.is.null,is_suppressed.eq.false')
                .in('data_quality', SERVABLE_SERIES_QUALITIES)
                .limit(1);
              if (psTwinError) throw psTwinError;
              const psTwin = Array.isArray(psTwinRows) ? psTwinRows[0] : psTwinRows;
              if (psTwin && isServableSeriesParentEvidence(psTwin)) {
                singleSeries = reconcileTournamentSeriesEvidence(singleSeries, psTwin);
              }
            }
            if (singleSeries.venue_id == null) {
              const candidateName = (singleSeries.venue_name && String(singleSeries.venue_name).toLowerCase() !== 'unknown')
                ? singleSeries.venue_name
                : singleSeries.venue;
              const matchedId = findVenueId(candidateName, singleSeries.state);
              if (matchedId != null) singleSeries.venue_id = matchedId;
            }
            if (singleSeries.venue_id != null) {
              const lv = lookupVenueById(singleSeries.venue_id);
              if (lv?.slug) singleSeries.venue_slug = lv.slug;
              if ((!singleSeries.venue_name || String(singleSeries.venue_name).toLowerCase() === 'unknown') && lv?.name) {
                singleSeries.venue_name = lv.name;
                singleSeries.venue = lv.name;
              }
            }
          }

          // If not found in tournament_series, check poker_series
          if (!singleSeries) {
            const { data: ps, error: psErr } = await getSupabase()
              .from('poker_series')
              .select(POKER_SERIES_SELECT)
              .eq('id', pokerSeriesId)
              .maybeSingle();

            if (psErr) {
              throw psErr;
            }

            if (ps) {
              if (!isServableSeriesParentEvidence(ps)) {
                if (ps.is_suppressed === true) {
                  res.setHeader('Cache-Control', 'public, s-maxage=300');
                  return res.status(410).json({ success: false, error: 'Series removed' });
                }
                res.setHeader('Cache-Control', 'private, no-store');
          return res.status(404).json({ success: false, error: 'Series not found' });
              }
              // Normalize poker_series fields to match tournament_series shape.
              // Echo back the id exactly as the caller sent it so the detail
              // page's follow/activity/results keys stay stable.
              const resolvedSingleVenueId = ps.venue_id ?? findVenueId(ps.venue_name, ps.state);
              const linkedSingleVenue = lookupVenueById(resolvedSingleVenueId);
              const rawPsVenue = ps.venue_name && String(ps.venue_name).trim();
              const resolvedSingleVenueName = (rawPsVenue && rawPsVenue.toLowerCase() !== 'unknown')
                ? rawPsVenue
                : (linkedSingleVenue?.name || rawPsVenue || '');
              const resolvedSingleEventCount = ps.total_events || ps.events_count || ps.event_count || 0;
              singleSeries = {
                id: numericId,
                source_table: 'poker_series',
                source_id: ps.id,
                name: ps.series_name || ps.name,
                series_name: ps.series_name || ps.name,
                short_name: ps.short_name || ps.tour_code || ps.tour || null,
                series_uid: ps.series_uid,
                tour: ps.tour || ps.tour_code || null,
                tour_code: ps.tour_code || ps.tour || null,
                venue: resolvedSingleVenueName,
                venue_name: resolvedSingleVenueName,
                venue_id: resolvedSingleVenueId,
                venue_slug: linkedSingleVenue?.slug || null,
                city: ps.city || linkedSingleVenue?.city || null,
                state: ps.state || linkedSingleVenue?.state || null,
                start_date: ps.start_date,
                end_date: ps.end_date,
                total_events: resolvedSingleEventCount,
                event_count: resolvedSingleEventCount,
                events_count: resolvedSingleEventCount,
                buy_in_min: ps.buy_in_min ?? null,
                buy_in_max: ps.buy_in_max ?? null,
                total_guaranteed: ps.total_guaranteed,
                main_event_buyin: ps.main_event_buyin,
                main_event_guaranteed: ps.main_event_guaranteed || ps.total_guaranteed,
                series_type: ps.series_type || (ps.tier === 'A' ? 'major' : ps.tier === 'B' ? 'circuit' : 'regional'),
                source_url: ps.source_url,
                scrape_url: ps.scrape_url || null,
                website: ps.website || null,
                schedule_pdf_url: ps.schedule_pdf_url || null,
                structure_pdf_url: ps.structure_pdf_url || null,
                is_featured: Boolean(ps.is_featured),
                logo_url: ps.logo_url,
                last_scraped: ps.last_scraped || null,
                scrape_timestamp: ps.scrape_timestamp || null,
                updated_at: ps.updated_at || null,
              };
            }
          }
        } catch (dbErr) {
          if (sendServiceKeyMissing(res, dbErr)) return;
          console.warn('[App] Handled exception:', dbErr?.message || dbErr);
          res.setHeader('Cache-Control', 'private, no-store');
          return res.status(503).json({
            success: false,
            error: 'Series catalog is temporarily unavailable',
          });
        }

        if (!singleSeries) {
          res.setHeader('Cache-Control', 'private, no-store');
          return res.status(404).json({ success: false, error: 'Series not found' });
        }

        let detailDegraded = !singleSeries.source_table;
        const detailWarnings = [];

        // Try to load events for this series
        // Bundled schedules are a fallback for bundled parents only. A
        // source-bound DB parent must derive its count and children from the
        // eligible poker_events read below; otherwise a quarantined DB cohort
        // can be silently revived from an old JSON snapshot.
        const events = singleSeries.source_table ? null : loadEventsForSeries(singleSeries);
        if (events) {
          singleSeries.events = events.map(decodeSeriesEventPayload).filter(Boolean);
          singleSeries.events_count = singleSeries.events.length;
          singleSeries.event_count = singleSeries.events.length;
          singleSeries.total_events = singleSeries.events.length;
        } else if (singleSeries.source_table) {
          singleSeries.events = [];
          singleSeries.events_count = null;
          singleSeries.event_count = null;
          singleSeries.total_events = null;
        }

        // Also try DB events enrichment
        if (singleSeries.series_uid) {
          try {
            const eventResult = await fetchPokerEventsForSeries(
              [singleSeries.series_uid],
              { includeEvents: true },
            );
            if (eventResult.error || eventResult.truncated) {
              detailDegraded = true;
              detailWarnings.push('poker_events_read_incomplete');
              singleSeries.events = [];
              singleSeries.events_count = null;
              singleSeries.event_count = null;
              singleSeries.total_events = null;
            } else if (singleSeries.source_table || eventResult.rows.length > 0) {
              const verifiedEvents = eventResult.rows
                .map(decodeSeriesEventPayload)
                .filter(Boolean);
              singleSeries.events = verifiedEvents;
              // A complete zero-row read is evidence too. Reset every public
              // count so quarantined children cannot survive through a legacy
              // parent's cached total_events value.
              const verifiedEventCount = singleSeries.events.length;
              singleSeries.events_count = verifiedEventCount;
              singleSeries.event_count = verifiedEventCount;
              singleSeries.total_events = verifiedEventCount;
            }
          } catch (e) {
            detailDegraded = true;
            detailWarnings.push('poker_events_read_failed');
            singleSeries.events = [];
            singleSeries.events_count = null;
            singleSeries.event_count = null;
            singleSeries.total_events = null;
            console.warn('[App] Handled exception:', e);
          }
        }

        singleSeries = decodeSeriesPayload(singleSeries);
        if (!singleSeries) {
          setNoStoreHeaders(res);
          return res.status(404).json({ success: false, error: 'Series not found' });
        }
        if (detailDegraded) {
          setNoStoreHeaders(res);
        } else {
          res.setHeader('Cache-Control', 'public, max-age=30, s-maxage=300, stale-while-revalidate=600');
          res.setHeader('CDN-Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
          res.setHeader('Vercel-CDN-Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
        }
        res.setHeader('Vary', 'Accept-Encoding');
        const singleBody = {
          success: true,
          data: singleSeries,
          total: 1,
          meta: {
            generatedAt: new Date().toISOString(),
            degraded: detailDegraded,
            source: singleSeries.source_table || 'static_bundle',
            warnings: detailWarnings,
          },
        };
        if (!detailDegraded) {
          const etag = buildWeakEtag('s1', { data: singleSeries, total: 1 });
          res.setHeader('ETag', etag);
          const inm = String(req.headers?.['if-none-match'] || '').trim();
          if (inm && inm === etag && typeof res.end === 'function') {
            return res.status(304).end();
          }
        }
        return res.status(200).json(singleBody);
      }

      // --- List series with filters ---

      // Try Supabase first
      let seriesData = null;
      let seriesSource = 'database';
      let degraded = false;
      const sourceWarnings = [];
      try {
        const rawStateForLimit = String(Array.isArray(req.query?.state) ? req.query.state[0] : (req.query?.state || '')).trim().toUpperCase();
        const hasStateFilterForLimit = Boolean(rawStateForLimit && /^[A-Z]{2}$/.test(rawStateForLimit));
        const rawMinGtdForLimit = Number(Array.isArray(req.query?.minGuaranteed) ? req.query.minGuaranteed[0] : req.query?.minGuaranteed);
        const hasMinGtdFilterForLimit = Number.isFinite(rawMinGtdForLimit) && rawMinGtdForLimit > 0;
        // Query both tournament_series AND poker_series tables for maximum coverage
        let query = getSupabase()
          .from('tournament_series')
          .select(TOURNAMENT_SERIES_SELECT)
          // [S-BUG-1 FIX] .eq('is_suppressed', false) excluded rows where is_suppressed=NULL.
          // Use .or() to match both NULL and false — never serve explicitly suppressed series.
          .or('is_suppressed.is.null,is_suppressed.eq.false')
          .in('data_quality', SERVABLE_SERIES_QUALITIES)
          .order('start_date', { ascending: true })
          // Post-merge filters (venue/state/minGuaranteed) read the full window
          // rather than truncating the first page of the national list.
          .limit((venueFilterId || hasStateFilterForLimit || hasMinGtdFilterForLimit) ? 999 : Math.min(parsedLimit, 999));

        if (upcoming === 'true') {
          const today = getTodayCST(); // Phase 77 — CST anchor: "upcoming" filter doesn't drop today's series at 6pm CST
          query = query.or(currentOrUpcomingSeriesFilter(today));
        }

        if (type) {
          query = query.eq('series_type', type);
        }

        if (tour) {
          // Strip ILIKE wildcards to prevent injection
          // [API-S4 FIX] Added [ and ] to sanitization — PostgREST uses [ ] in filter operators.
          // Without stripping them, a crafted tour= param like 'WSOP]' could break the filter chain.
          const safeTour = tour.replace(/[()'",.;%_\\\[\]]/g, ' ').trim().slice(0, 50);
          if (safeTour) {
              // tournament_series has name/short_name/venue_name/location — no `tour`,
              // `venue` or `city` columns; filtering on them errored and silently
              // dropped the whole DB branch back to the static JSON file.
              query = query.or(`name.ilike.%${safeTour}%,short_name.ilike.%${safeTour}%`);
          }
        }

        if (search) {
          // Strip ILIKE wildcards to prevent injection
          const safeSearch = search.replace(/[()'",.;%_\\\[\]]/g, ' ').trim().slice(0, 100);
          if (safeSearch) {
              query = query.or(
                `name.ilike.%${safeSearch}%,short_name.ilike.%${safeSearch}%,venue_name.ilike.%${safeSearch}%,location.ilike.%${safeSearch}%`
              );
          }
        }

        if (start_date) {
          query = query.gte('start_date', start_date);
        }
        if (end_date) {
          query = query.lte('start_date', end_date);
        }

        // [S-P1 FIX] Run tournament_series + poker_series queries IN PARALLEL — was sequential.
        // Promise.all reduces API latency by ~80ms (two independent DB round trips → one).
        let psQuery = getSupabase()
          .from('poker_series')
          .select(POKER_SERIES_SELECT)
          // [S-BUG-1 FIX] Same is_suppressed NULL fix for poker_series
          .or('is_suppressed.is.null,is_suppressed.eq.false')
          .in('data_quality', SERVABLE_SERIES_QUALITIES)
          .order('start_date', { ascending: true })
          .limit(999);

        // BUG FIX: Must apply identical display filters to poker_series or it dumps all 999
        // remaining series into the merged result set, overriding search/tour/upcoming filters.
        if (upcoming === 'true') {
          const today = getTodayCST(); // Phase 77 — CST anchor: "upcoming" filter doesn't drop today's series at 6pm CST
          psQuery = psQuery.or(currentOrUpcomingSeriesFilter(today));
        }
        if (type) {
          const tierMap = { major: 'A', circuit: 'B', regional: 'C', 'mid-major': 'C', weekly: 'C' };
          if (tierMap[type]) psQuery = psQuery.eq('tier', tierMap[type]);
        }
        if (tour) {
          const safeTour = tour.replace(/[()'",.;%_\\\[\]]/g, ' ').trim().slice(0, 50);
          // poker_series has tour/tour_code/series_name/short_name (there is no `name` column)
          if (safeTour) psQuery = psQuery.or(`tour.ilike.%${safeTour}%,tour_code.ilike.%${safeTour}%,series_name.ilike.%${safeTour}%`);
        }
        if (search) {
          const safeSearch = search.replace(/[()'",.;%_\\\[\]]/g, ' ').trim().slice(0, 100);
          if (safeSearch) {
            psQuery = psQuery.or(
              `series_name.ilike.%${safeSearch}%,short_name.ilike.%${safeSearch}%,venue_name.ilike.%${safeSearch}%,city.ilike.%${safeSearch}%`
            );
          }
        }
        if (start_date) psQuery = psQuery.gte('start_date', start_date);
        if (end_date) psQuery = psQuery.lte('start_date', end_date);

        const [{ data, error }, { data: psData, error: psError }] = await Promise.all([query, psQuery]);
        if (error) {
          degraded = true;
          sourceWarnings.push('tournament_series_unavailable');
        }
        if (psError) {
          degraded = true;
          sourceWarnings.push('poker_series_unavailable');
        }
        if (error || psError) {
          res.setHeader('Cache-Control', 'private, no-store');
          return res.status(503).json({
            success: false,
            error: 'Series catalog is temporarily unavailable',
            meta: { degraded: true, warnings: sourceWarnings },
          });
        }
        // [B1 FIX] Declare pokerSeriesData here — was missing 'let' causing ReferenceError
        // in strict mode, crashing the try block and falling through to empty JSON fallback.
        let pokerSeriesData = (psData || []).filter(
          row => isServableSeriesParentEvidence(row),
        );

        // Merge only when the shared UID is backed by exact newer source
        // evidence. A same-name or mismatched-source row is not proof that two
        // independently keyed parents are the same event series.
        const mergedMap = new Map();
        const uidMap = new Map();
        if (!error && data) {
          for (const s of data.filter(row => isServableSeriesParentEvidence(row))) {
            const entry = { ...s, series_uid: s.series_uid || null, source_table: 'tournament_series' };
            mergedMap.set(`tournament_series:${s.id}`, entry);
            if (s.series_uid && !uidMap.has(s.series_uid)) uidMap.set(s.series_uid, entry);
          }
        }
        // Overlay poker_series data (has series_uid for event linking)
        for (const ps of pokerSeriesData) {
          const uid = ps.series_uid;
          // If the UID exists in both tables, reconcile it only when exact
          // source evidence proves both rows describe the same series.
          if (uid && uidMap.has(uid)) {
            const existing = uidMap.get(uid);
            const reconciled = reconcileTournamentSeriesEvidence(existing, ps);
            if (reconciled !== existing) {
              Object.assign(existing, reconciled, { series_uid: uid });
              continue;
            }
          }
          
          // New series — add it. The id is namespaced (see
          // POKER_SERIES_ROUTE_ID_OFFSET) so /api/poker/series?id=<this> cannot
          // resolve to an unrelated tournament_series row with the same int4 pk.
          const resolvedVenueId = ps.venue_id ?? findVenueId(ps.venue_name, ps.state);
          const linkedVenue = lookupVenueById(resolvedVenueId);
          const resolvedVenueName = (ps.venue_name && String(ps.venue_name).trim())
            ? ps.venue_name
            : (linkedVenue?.name || ps.venue_name || '');
          const resolvedEventCount = ps.total_events || ps.events_count || ps.event_count || 0;
          const newEntry = {
            id: toPokerSeriesRouteId(ps.id),
            source_table: 'poker_series',
            source_id: ps.id,
            name: ps.series_name || ps.name,
            series_name: ps.series_name || ps.name,
            short_name: ps.short_name || ps.tour_code || ps.tour || null,
            series_uid: uid,
            tour: ps.tour || ps.tour_code || null,
            tour_code: ps.tour_code || ps.tour || null,
            venue: resolvedVenueName,
            venue_name: resolvedVenueName,
            venue_id: resolvedVenueId,
            venue_slug: linkedVenue?.slug || null,
            city: ps.city || linkedVenue?.city || null,
            state: ps.state || linkedVenue?.state || null,
            start_date: ps.start_date,
            end_date: ps.end_date,
            total_events: resolvedEventCount,
            event_count: resolvedEventCount,
            events_count: resolvedEventCount,
            buy_in_min: ps.buy_in_min ?? null,
            buy_in_max: ps.buy_in_max ?? null,
            total_guaranteed: ps.total_guaranteed,
            main_event_guaranteed: ps.main_event_guaranteed,
            main_event_buyin: ps.main_event_buyin,
            is_new: resolvedEventCount === 0,
            series_type: ps.series_type || (ps.tier === 'A' ? 'major' : ps.tier === 'B' ? 'circuit' : 'regional'),
            source_url: ps.source_url,
            scrape_url: ps.scrape_url || null,
            website: ps.website || null,
            schedule_pdf_url: ps.schedule_pdf_url || null,
            structure_pdf_url: ps.structure_pdf_url || null,
            is_featured: Boolean(ps.is_featured),
            logo_url: ps.logo_url || null,
            // When the source was last read. Without these the directory's
            // freshness stamp could only see the legacy tournament_series
            // rows and read "2026-03-29" on a catalog scraped that night.
            last_scraped: ps.last_scraped || null,
            scrape_timestamp: ps.scrape_timestamp || null,
            updated_at: ps.updated_at || null,
          };
          mergedMap.set(`poker_series:${ps.id}`, newEntry);
          if (uid && !uidMap.has(uid)) uidMap.set(uid, newEntry);
        }

        // Hydrate series_name, venue_id, and venue_slug across all merged rows
        // (including legacy tournament_series rows that stored only `name`).
        for (const entry of mergedMap.values()) {
          if (!entry.series_name && entry.name) entry.series_name = entry.name;
          if (!entry.name && entry.series_name) entry.name = entry.series_name;
          if (entry.venue_id == null) {
            const candidateName = (entry.venue_name && String(entry.venue_name).toLowerCase() !== 'unknown')
              ? entry.venue_name
              : entry.venue;
            const matchedId = findVenueId(candidateName, entry.state);
            if (matchedId != null) entry.venue_id = matchedId;
          }
          if (!entry.venue_slug && entry.venue_id != null) {
            const lv = lookupVenueById(entry.venue_id);
            if (lv?.slug) entry.venue_slug = lv.slug;
            if ((!entry.venue_name || String(entry.venue_name).toLowerCase() === 'unknown') && lv?.name) {
              entry.venue_name = lv.name;
              entry.venue = lv.name;
            }
          }
        }

        // Sort dated series chronologically first; push undated rows to the end.
        // Omit undated zero-event stubs from the default feed unless requested.
        const includeUnscheduled = include_unscheduled === 'true';
        const merged = [...mergedMap.values()]
          .filter((s) => includeUnscheduled || Boolean(s.start_date || s.end_date || Number(s.event_count || s.total_events) > 0))
          .sort((a, b) =>
            (a.start_date || '9999-99-99').localeCompare(b.start_date || '9999-99-99')
          );

        // A complete zero-row read is authoritative. Bundled files are build
        // snapshots without current provenance and cannot revive parents that
        // the quality filter intentionally withheld.
        seriesData = merged;
      } catch (dbErr) {
        degraded = true;
        seriesData = [];
        sourceWarnings.push('database_query_failed');
        console.warn('[App] Handled exception:', dbErr?.message || dbErr);
      }

      let decodedSeriesData = (Array.isArray(seriesData) ? seriesData : []).map(decodeSeriesPayload).filter(Boolean);
      if (venueFilterId) {
        const { data: venueRow, error: venueError } = await getSupabase()
          .from('poker_venues')
          .select('id, name, state')
          .eq('id', venueFilterId)
          .maybeSingle();
        if (venueError) {
          res.setHeader('Cache-Control', 'private, no-store');
          return res.status(503).json({
            success: false,
            error: 'Series catalog is temporarily unavailable',
            meta: { degraded: true, warnings: ['venue_lookup_failed'] },
          });
        }
        decodedSeriesData = venueRow
          ? decodedSeriesData.filter((series) => seriesBelongsToVenue(series, venueRow))
          : [];
      }
      const compactMode = String(Array.isArray(req.query?.compact) ? req.query.compact[0] : (req.query?.compact || '')) === '1';
      const stateFilter = String(Array.isArray(req.query?.state) ? req.query.state[0] : (req.query?.state || '')).trim().toUpperCase();
      const minGtdRaw = Number(Array.isArray(req.query?.minGuaranteed) ? req.query.minGuaranteed[0] : req.query?.minGuaranteed);
      if (stateFilter && /^[A-Z]{2}$/.test(stateFilter)) {
        decodedSeriesData = decodedSeriesData.filter((s) => String(s.state || '').trim().toUpperCase() === stateFilter);
      }
      if (Number.isFinite(minGtdRaw) && minGtdRaw > 0) {
        decodedSeriesData = decodedSeriesData.filter((s) => {
          const g = Number(s.main_event_guaranteed || s.total_guaranteed || 0);
          return Number.isFinite(g) && g >= minGtdRaw;
        });
      }
      const total = decodedSeriesData.length;
      let limited = decodedSeriesData.slice(0, parsedLimit);
      if (seriesSource === 'database') {
        // Parent-maintained totals are not proof of currently servable child
        // rows. Keep them unknown until the complete bounded child scan below
        // establishes an exact count.
        for (const series of limited) {
          series.events_count = null;
          series.event_count = null;
          series.total_events = null;
          series.events = [];
        }
      }
      // The newest source read across the rows served: a data time, never
      // the request time, and null when no row records one.
      const sourceLastUpdated = latestSeriesDataTimestamp(limited);

      // Enrich each series with events from poker_events.
      //
      // The list endpoint used to attach the FULL event row of every event of
      // every series (select('*'), up to 5 x 999 rows) and then fall back to
      // attaching the entire JSON event file for anything still empty — a
      // multi-megabyte body pinned at the edge for 15 minutes by s-maxage=900,
      // for card grids that only render name, dates, venue and event count.
      // Full events are now opt-in via ?include_events=true; the default path
      // fetches only the series_uid column and derives events_count from it.
      const wantEvents = include_events === 'true';
      try {
        const seriesUids = limited
          .map(s => s.series_uid)
          .filter(Boolean);

        if (seriesUids.length > 0) {
          const eventResult = await fetchPokerEventsForSeries(
            seriesUids,
            { includeEvents: wantEvents },
          );
          if (eventResult.error || eventResult.truncated) {
            degraded = true;
            sourceWarnings.push(
              eventResult.truncated
                ? 'poker_events_scan_truncated'
                : 'poker_events_read_failed',
            );
          } else {
            const eventsBySeries = {};
            for (const rawEvent of eventResult.rows) {
              const evt = decodeSeriesEventPayload(rawEvent);
              if (!evt) continue;
              if (!eventsBySeries[evt.series_uid]) eventsBySeries[evt.series_uid] = [];
              eventsBySeries[evt.series_uid].push(evt);
            }
            for (const s of limited) {
              if (s.series_uid) {
                const rows = eventsBySeries[s.series_uid] || [];
                s.events_count = rows.length;
                s.event_count = rows.length;
                s.total_events = rows.length;
                if (wantEvents) {
                  const seriesVenue = s.venue || s.venue_name || '';
                  const seriesVenueId = s.venue_id || null;
                  // Propagate series venue to events missing venue_name
                  s.events = rows.map(evt => decodeSeriesEventPayload({
                    ...evt,
                    venue_name: (evt.venue_name && evt.venue_name !== 'Unknown') ? evt.venue_name : seriesVenue,
                    venue_id: evt.venue_id || seriesVenueId,
                  })).filter(Boolean);
                }
              }
            }
          }
        }
      } catch (evtErr) {
        degraded = true;
        sourceWarnings.push('poker_events_read_failed');
        console.warn('[App] Handled exception:', evtErr?.message || evtErr);
      }

      res.setHeader(
        'Cache-Control',
        degraded ? 'private, no-store' : 'public, max-age=30, s-maxage=900, stale-while-revalidate=86400',
      );
      res.setHeader(
        'CDN-Cache-Control',
        degraded ? 'private, no-store' : 'public, s-maxage=900, stale-while-revalidate=86400',
      );
      res.setHeader(
        'Vercel-CDN-Cache-Control',
        degraded ? 'private, no-store' : 'public, s-maxage=900, stale-while-revalidate=86400',
      );
      res.setHeader('Vary', 'Accept-Encoding');
      if (compactMode) {
        limited = limited.map((s) => ({
          id: s.id,
          series_uid: s.series_uid ?? null,
          name: s.name,
          series_name: s.series_name ?? s.name,
          tour: s.tour ?? null,
          tour_code: s.tour_code ?? s.short_name ?? null,
          venue: s.venue ?? s.venue_name ?? null,
          venue_name: s.venue_name ?? s.venue ?? null,
          venue_id: s.venue_id ?? null,
          venue_slug: s.venue_slug ?? null,
          city: s.city ?? null,
          state: s.state ?? null,
          start_date: s.start_date ?? null,
          end_date: s.end_date ?? null,
          events_count: s.events_count ?? s.event_count ?? s.total_events ?? null,
          main_event_buyin: s.main_event_buyin ?? null,
          main_event_guaranteed: s.main_event_guaranteed ?? null,
          total_guaranteed: s.total_guaranteed ?? null,
          series_type: s.series_type ?? null,
          logo_url: s.logo_url ?? null,
          source_url: s.source_url ?? null,
          is_featured: Boolean(s.is_featured),
          last_scraped: s.last_scraped ?? null,
        }));
      }
      const listPayload = {
        success: true,
        data: limited,
        total,
        untruncatedTotal: total,
        hasMore: total > limited.length,
        meta: {
          generatedAt: new Date().toISOString(),
          lastUpdated: sourceLastUpdated,
          degraded,
          source: seriesSource,
          warnings: sourceWarnings,
        },
      };
      if (!degraded) {
        const rawStr = JSON.stringify({ data: limited, total: listPayload.total });
        let h1 = 0x811c9dc5;
        let h2 = 5381;
        for (let i = 0; i < rawStr.length; i += 1) {
          const c = rawStr.charCodeAt(i);
          h1 = Math.imul(h1 ^ c, 0x01000193);
          h2 = ((h2 << 5) + h2) ^ c;
        }
        const etag = `W/"sl-${(h1 >>> 0).toString(36)}${(h2 >>> 0).toString(36)}-${rawStr.length}"`;
        res.setHeader('ETag', etag);
        const inm = String(req.headers?.['if-none-match'] || '').trim();
        if (inm && inm === etag && typeof res.end === 'function') {
          return res.status(304).end();
        }
      }
      return res.status(200).json(listPayload);
    } catch (error) {
      if (sendServiceKeyMissing(res, error)) return;
      console.warn('Series API error:', error);
      res.setHeader('Cache-Control', 'private, no-store');
      return res.status(503).json({
        success: false,
        error: 'Series catalog is temporarily unavailable',
      });
    }

  } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) {
      res.setHeader('Cache-Control', 'private, no-store');
      return res.status(500).json({ success: false, error: 'Internal server error' });
    }
  }
}


export default async function routeHandler(req, res) {
    try {
        return await handler(req, res);
    } catch (error) {
        if (sendServiceKeyMissing(res, error)) return;
        reportApiError(error, req);
        if (!res.headersSent) {
            res.status(500).json({
                error: 'Internal server error',
                ...(process.env.NODE_ENV === 'development' ? { message: error.message } : {}),
            });
        }
    }
}
