/**
 * Unified Events Calendar API
 * ============================
 * Aggregates ALL tournament data into a single searchable feed:
 *   1. venue_daily_tournaments (9,697 active) — recurring venue tournaments
 *   2. poker_series (208) — multi-day series with date ranges
 *   3. tour_stop_events (598) + tour_event_details (462) — traveling tour events
 *   4. public Commander home-game tournaments
 *
 * GET /api/poker/events-calendar
 *   ?day=Monday|Tuesday|...|all         Day filter (recurring tournaments)
 *   ?date=2026-04-18                    Specific date filter
 *   ?dateRange=today|tomorrow|week|weekend|14days|30days|60days|90days|180days|365days
 *   ?state=TX                           State filter
 *   ?city=Houston                       City filter
 *   ?lat=29.7&lng=-95.3&radius=100      GPS + radius (miles)
 *   ?minBuyin=50&maxBuyin=500           Buy-in range
 *   ?gameType=NLH|PLO|Mixed             Game type filter
 *   ?eventType=daily|series|tour|home_game|all    Event source filter
 *   ?search=Lodge                       Free text search
 *   ?sort=date|buyin|distance           Sort order
 *   ?offset=0&limit=100                 Pagination
 *   ?calMonth=2026-08                   Load all events for a specific calendar month (YYYY-MM)
 */

import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import {
  decodeScrapedTournamentText,
  fetchAllRows,
  isRecurringScheduleRow,
  isServableDailyTournamentRow,
  isServableDailyTournamentStartTime,
  isValidIsoDate,
  isValidIsoMonth,
} from '../../../src/lib/poker-near-me/dailyTournamentData.mjs';
import {
  isServableSeriesParentEvidence,
  toPokerSeriesRouteId,
} from '../../../src/lib/poker-near-me/seriesRouteIdentity.mjs';
import { listedHomeGameTournaments, homeGameTournamentZone } from '../../../src/lib/poker-near-me/dailyTournamentServing.mjs';
import { gameStart } from '../../../src/lib/home-games/playerSchedule.mjs';
import { publicDistanceToGroup } from '../../../src/lib/home-games/geoPrivacy';
import { isListedRoom } from '../../../src/lib/poker-near-me/listedRooms.mjs';
import {
  PNM_DEFAULT_TIME_ZONE,
  isoDateInTimeZone,
  isoDateToLocalDate,
  venueTodayIso,
} from '../../../src/lib/poker-near-me/pnmToday.mjs';
import { fetchCommanderTournamentsForPnm } from '../../../src/lib/poker-near-me/commanderTournamentBridge.mjs';

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
    const key = requireServiceRoleKey('poker/events-calendar');
    // [EC1 FIX] Warn if falling back to anon key — anon key means RLS applies and rows may be silently filtered.
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
      console.warn('[events-calendar] WARNING: SUPABASE_SERVICE_ROLE_KEY missing - using anon key; RLS will apply and some rows may be silently filtered.');
    }
    _supabase = createClient(url, key);
  }
  return _supabase;
}

const DAYS_ORDER = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

// For ranges beyond this many days, recurring daily events are shown as
// "next occurrence only" (one row per unique tournament) to avoid millions
// of projected rows.
const SMART_AGG_THRESHOLD = 30;
const CALENDAR_SOURCE_MAX_ROWS = 50000;
const SERVABLE_TOUR_EVENT_QUALITIES = [
  'scraped_verified',
  'scraped_inferred',
  'manual_research',
];
const SERVABLE_SERIES_QUALITIES = [
  'scraped_verified',
  'scraped_inferred',
  'manual_research',
];

function getDateKey(date) {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Project recurring day_of_week onto actual dates in [startDate, endDate].
 * For wide ranges (> SMART_AGG_THRESHOLD days), returns only the FIRST
 * occurrence to prevent billions of rows.
 */
function projectDayToDate(dayOfWeek, startDate, endDate, smartAgg = false) {
  const dayLower = (dayOfWeek || '').toLowerCase().trim();
  const dates = [];

  const isDaily = dayLower === 'daily';
  const targetDayIdx = isDaily ? -1 : DAYS_ORDER.indexOf(dayLower);

  if (!isDaily && targetDayIdx === -1) return dates;

  const current = new Date(startDate);
  while (current <= endDate) {
    if (isDaily || current.getDay() === targetDayIdx) {
      dates.push(getDateKey(current));
      // In smart-aggregation mode, only return the NEXT single occurrence
      if (smartAgg) break;
    }
    current.setDate(current.getDate() + 1);
  }
  return dates;
}

// Haversine distance in miles
function haversineMi(lat1, lng1, lat2, lng2) {
  if (lat1 == null || lng1 == null || lat2 == null || lng2 == null || isNaN(lat1) || isNaN(lng1) || isNaN(lat2) || isNaN(lng2)) return Infinity;
  const R = 3958.8;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function normalizeGameType(raw) {
  if (!raw) return 'NLH';
  const g = raw.trim().toUpperCase();
  const map = {
    'NLHE': 'NLH', 'NLH': 'NLH', 'NO-LIMIT': 'NLH', 'NO LIMIT HOLDEM': 'NLH',
    'HOLDEM': 'NLH', 'HOLD\'EM': 'NLH',
    'PLO': 'PLO', 'POT-LIMIT OMAHA': 'PLO', 'OMAHA': 'PLO',
    'O8': 'O8', 'PLO8': 'O8', 'OMAHA HI-LO': 'O8',
    'HORSE': 'HORSE', 'H.O.R.S.E.': 'HORSE',
    'STUD': 'STUD', '7-CARD STUD': 'STUD',
    'MIXED': 'MIXED', 'EIGHT GAME': 'MIXED', '8-GAME': 'MIXED',
    'LIMIT': 'LHE', 'LIMIT HE': 'LHE', 'LIMIT HOLDEM': 'LHE',
  };
  return map[g] || (g.length <= 10 ? g : g.slice(0, 10));
}

function parseTimeMinutes(timeStr) {
  if (!timeStr) return 720;
  timeStr = String(timeStr).trim();
  const match24 = timeStr.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (match24) {
    const h = parseInt(match24[1]);
    const m = parseInt(match24[2]);
    return h * 60 + m;
  }
  const match12 = timeStr.match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM|am|pm)/i);
  if (match12) {
    let h = parseInt(match12[1]);
    const m = parseInt(match12[2] || '0');
    const period = match12[3].toUpperCase();
    if (period === 'PM' && h !== 12) h += 12;
    if (period === 'AM' && h === 12) h = 0;
    return h * 60 + m;
  }
  return 720;
}

function formatMoney(amount) {
  if (!amount && amount !== 0) return null;
  if (amount >= 1000000) return '$' + (amount / 1000000).toFixed(1) + 'M';
  if (amount >= 1000) return '$' + (amount / 1000).toFixed(amount % 1000 === 0 ? 0 : 1) + 'K';
  return '$' + amount.toLocaleString();
}

// In-memory cache to massively speed up page loads for identical non-realtime queries
const routeCache = new Map();
const CACHE_TTL_MS = 60000; // 60 seconds

async function handler(req, res) {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.setHeader('Cache-Control', 'private, no-store');
        res.setHeader('Allow', 'GET, HEAD');
        return res.status(405).json({ success: false, error: 'Method not allowed' });
      }

      if (!applyRateLimit(req, res, LIMITS.read)) return;

      // Include platform CST business day in the cache key using ONLY known query keys
      // so arbitrary random query parameters cannot evict the 200-entry routeCache.
      const KNOWN_EC_KEYS = [
        'date', 'calMonth', 'dateRange', 'day', 'eventType', 'gameType', 'state', 'city', 'search',
        'minBuyin', 'maxBuyin', 'minGuaranteed', 'lat', 'lng', 'radius', 'north', 'south', 'east', 'west', 'sort',
        'limit', 'offset', 'compact', 'tour', 'venue_id',
      ];
      const cacheDayKey = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
      const sortedQuery = KNOWN_EC_KEYS
        .filter((k) => req.query && req.query[k] !== undefined && req.query[k] !== '')
        .map((k) => [k, req.query[k]]);
      const routeCacheKey = `${cacheDayKey}:${JSON.stringify(sortedQuery)}`;

      const computeWeakEtag = (obj) => {
        const rawStr = JSON.stringify(obj);
        let h1 = 0x811c9dc5;
        let h2 = 5381;
        for (let i = 0; i < rawStr.length; i += 1) {
          const c = rawStr.charCodeAt(i);
          h1 = Math.imul(h1 ^ c, 0x01000193);
          h2 = ((h2 << 5) + h2) ^ c;
        }
        return `W/"ec-${(h1 >>> 0).toString(36)}${(h2 >>> 0).toString(36)}-${rawStr.length}"`;
      };

      // CDN cache: Dynamic real-time capability override
      res.setHeader('Vary', 'Accept-Encoding');
      if (req.query._rt) {
        res.setHeader('Cache-Control', 'private, no-cache, no-store, must-revalidate');
        res.setHeader('CDN-Cache-Control', 'private, no-store');
        res.setHeader('Vercel-CDN-Cache-Control', 'private, no-store');
      } else {
        res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=1800');
        res.setHeader('CDN-Cache-Control', 'public, s-maxage=300, stale-while-revalidate=1800');
        res.setHeader('Vercel-CDN-Cache-Control', 'public, s-maxage=300, stale-while-revalidate=1800');
        
        // Memory Cache Check
        if (routeCache.has(routeCacheKey)) {
          const cached = routeCache.get(routeCacheKey);
          if (Math.abs(Date.now() - cached.time) < CACHE_TTL_MS) {
            if (cached.etag) {
              res.setHeader('ETag', cached.etag);
              const inm = String(req.headers?.['if-none-match'] || '').trim();
              if (inm && inm === cached.etag && typeof res.end === 'function') {
                return res.status(304).end();
              }
            }
            return res.status(200).json(cached.data);
          }
          routeCache.delete(routeCacheKey);
        }
      }

    let {
      day,
      date,
      dateRange = '30days',
      state,
      city,
      lat, lng, radius = '100',
      minBuyin, maxBuyin,
      minGuaranteed,
      compact,
      gameType,
      eventType = 'all',
      search,
      sort = 'date',
      offset = '0',
      limit = '200',
      calMonth,  // YYYY-MM — loads all events for a specific calendar month
    } = req.query;

    // BUG FIX: Array Query Injection Vector
    const safeString = (val) => Array.isArray(val) ? val[0] : val;
    day = safeString(day);
    date = safeString(date);
    dateRange = safeString(dateRange) || '30days';
    const rawNorth = req.query?.north;
    const rawSouth = req.query?.south;
    const rawEast = req.query?.east;
    const rawWest = req.query?.west;
    const hasAnyBound = [rawNorth, rawSouth, rawEast, rawWest].some((v) => v !== undefined && v !== '');
    let viewportBounds = null;
    if (hasAnyBound) {
      const n = Number(safeString(rawNorth));
      const s = Number(safeString(rawSouth));
      const e = Number(safeString(rawEast));
      const w = Number(safeString(rawWest));
      if (!Number.isFinite(n) || !Number.isFinite(s) || !Number.isFinite(e) || !Number.isFinite(w)
          || n < -90 || n > 90 || s < -90 || s > 90 || n <= s || e < -180 || e > 180 || w < -180 || w > 180) {
        res.setHeader('Cache-Control', 'private, no-store');
        return res.status(400).json({ success: false, error: 'Invalid map viewport bounds' });
      }
      viewportBounds = { north: n, south: s, east: e, west: w };
    }
    state = safeString(state);
    city = safeString(city);
    lat = safeString(lat);
    lng = safeString(lng);
    radius = safeString(radius) || '100';
    minBuyin = safeString(minBuyin);
    maxBuyin = safeString(maxBuyin);
    gameType = safeString(gameType);
    eventType = safeString(eventType) || 'all';
    search = safeString(search);
    sort = safeString(sort) || 'date';
    offset = safeString(offset) || '0';
    limit = safeString(limit) || '200';
    calMonth = safeString(calMonth);

    if (date && !isValidIsoDate(date)) {
      res.setHeader('Cache-Control', 'private, no-store');
      return res.status(400).json({ success: false, error: 'date must be a valid YYYY-MM-DD date' });
    }
    if (calMonth && !isValidIsoMonth(calMonth)) {
      res.setHeader('Cache-Control', 'private, no-store');
      return res.status(400).json({ success: false, error: 'calMonth must be a valid YYYY-MM month' });
    }
    if (date && calMonth) {
      res.setHeader('Cache-Control', 'private, no-store');
      return res.status(400).json({ success: false, error: 'Use either date or calMonth, not both' });
    }

    const sb = getSupabase();
    // One "today" for Poker Near Me (src/lib/poker-near-me/pnmToday.mjs). The
    // range starts on the platform-zone date; each venue's rows are then held
    // to that venue's own date, so nothing is served after its day is over.
    const now = new Date();
    const platformTodayIso = isoDateInTimeZone(now, PNM_DEFAULT_TIME_ZONE);
    const parsedOffset = Math.max(0, parseInt(offset) || 0);
    // Month and range feeds stay bounded, while an explicit date drill-down
    // may return the full day so the calendar count and opened list reconcile.
    const responseLimit = date ? 10000 : 1000;
    const parsedLimit = Math.max(1, Math.min(parseInt(limit) || 200, responseLimit));
    const hasExplicitRadius = req.query.radius != null;
    const userLat = Number(lat);
    const userLng = Number(lng);
    if ((req.query.lat != null || req.query.lng != null) &&
        (!Number.isFinite(Number(req.query.lat)) || !Number.isFinite(Number(req.query.lng)) ||
         !String(req.query.lat).trim() || !String(req.query.lng).trim() || Array.isArray(req.query.lat) || Array.isArray(req.query.lng) ||
         Math.abs(userLat) > 90 || Math.abs(userLng) > 180 || (userLat === 0 && userLng === 0) ||
         (hasExplicitRadius && (Array.isArray(req.query.radius) || !Number.isFinite(Number(req.query.radius)) || Number(req.query.radius) <= 0)))) {
      res.setHeader('Cache-Control', 'private, no-store');
      return res.status(400).json({success:false,error:'Invalid location or radius'});
    }
    const hasGps = Number.isFinite(userLat) && Number.isFinite(userLng) && Math.abs(userLat) <= 90 && Math.abs(userLng) <= 180;
    const rawRad = hasExplicitRadius ? Number(req.query.radius) : Number(radius);
    const maxRadius = Number.isFinite(rawRad) && rawRad > 0 ? Math.min(rawRad, 500) : 100;

    // Determine date range for projection (server-local midnight of the
    // platform date; getDateKey reads the same local fields back).
    const rangeStart = isoDateToLocalDate(platformTodayIso);
    let rangeEnd = new Date(rangeStart);

    // calMonth override: load the entire calendar month specified
    if (calMonth) {
      const [cy, cm] = calMonth.split('-').map(Number);
      rangeStart.setFullYear(cy, cm - 1, 1);
      rangeEnd = new Date(cy, cm, 0); // last day of the month
    } else if (date) {
      // [EC5 FIX] Was 'T00:00:00' which creates a local-timezone datetime.
      // Server TZ may differ from user's TZ; dates near midnight shift by hours.
      // Parse as 'T12:00:00Z' (noon UTC) then extract UTC components to avoid any offset drift.
      const parsedDate = new Date(date + 'T12:00:00Z');
      if (!isNaN(parsedDate.getTime())) {
        rangeStart.setFullYear(parsedDate.getUTCFullYear(), parsedDate.getUTCMonth(), parsedDate.getUTCDate());
      }
      rangeEnd = new Date(rangeStart);
    } else {
      switch (dateRange) {
        case 'today':
          break;
        case 'tomorrow':
          rangeStart.setDate(rangeStart.getDate() + 1);
          rangeEnd = new Date(rangeStart);
          break;
        case 'week':
          rangeEnd.setDate(rangeEnd.getDate() + 6);
          break;
        case 'weekend': {
          const daysTillFri = (5 - rangeStart.getDay() + 7) % 7;
          rangeStart.setDate(rangeStart.getDate() + daysTillFri);
          rangeEnd = new Date(rangeStart);
          rangeEnd.setDate(rangeEnd.getDate() + 2);
          break;
        }
        case '14days':
          rangeEnd.setDate(rangeEnd.getDate() + 13);
          break;
        case '30days':
          rangeEnd.setDate(rangeEnd.getDate() + 29);
          break;
        case '60days':
          rangeEnd.setDate(rangeEnd.getDate() + 59);
          break;
        case '90days':
          rangeEnd.setDate(rangeEnd.getDate() + 89);
          break;
        case '180days':
          rangeEnd.setDate(rangeEnd.getDate() + 179);
          break;
        case '365days':
          rangeEnd.setDate(rangeEnd.getDate() + 364);
          break;
        default:
          rangeEnd.setDate(rangeEnd.getDate() + 29);
          break;
      }
    }

    const rangeStartKey = getDateKey(rangeStart);
    const rangeEndKey = getDateKey(rangeEnd);

    // Calculate range length in days (for smart aggregation)
    const rangeDays = Math.round((rangeEnd - rangeStart) / (1000 * 60 * 60 * 24)) + 1;
    const useSmartAgg = rangeDays > SMART_AGG_THRESHOLD;

    // [EC6 FIX] Added [ and ] to state/city/gameType sanitization.
    // PostgREST uses [ in filter operator syntax — same injection vector fixed in series.js.
    const safeState = state ? state.replace(/[%_\\\[\]]/g, '').trim() : null;
    const safeCity  = city  ? city.replace(/[%_\\\[\]]/g, '').trim() : null;
    const safeGameType = gameType ? gameType.replace(/[%_\\\[\]]/g, '').trim() : null;

    // ──────────────────────────────────────────────────────────────
    // Build venue location cache for distance and state/city lookup
    // ──────────────────────────────────────────────────────────────
    const roomsByName = new Map();
    // Daily tournament rows are served only for LISTED rooms (active, not
    // suppressed, not retired into a canonical row, not excluded). A closed
    // room's rows used to keep flowing here by fuzzy venue-name match.
    const listedVenuesById = new Map();
    const venueTodayById = new Map();
    const nowMs = Date.now();
    // Per-source degradation flags. A failed PostgREST query used to be
    // indistinguishable from "no tournaments anywhere": the loops destructured
    // only `{ data }`, so an error produced `undefined`, the loop broke, and the
    // response still said success:true / total:0.
    const sourceDegraded = { venues: false, daily: false, series: false, tour: false, home: false, commander: false };

    // Fetch all independent calendar tables concurrently (venues + active event
    // sources) rather than sequentially. Five sequential paginated PostgREST scans
    // previously exceeded 4.7s on cold misses and tripped SSR's deadline into an
    // empty uncached fallback.
    const includeDaily = eventType === 'all' || eventType === 'daily';
    const includeSeries = eventType === 'all' || eventType === 'series';
    const includeTour = eventType === 'all' || eventType === 'tour';
    const includeHome = eventType === 'all' || eventType === 'home_game';
    const runSafeFetch = (fn) =>
      Promise.resolve()
        .then(fn)
        .catch((err) => ({ __threw: err }));

    const buildVenueQuery = () => {
      let query = sb.from('poker_venues')
        .select('id, name, city, state, latitude, longitude, logo_url, venue_type, timezone, is_active, is_suppressed, canonical_venue_id, source, data_quality')
        .eq('is_active', true)
        .or('is_suppressed.is.null,is_suppressed.eq.false')
        .is('canonical_venue_id', null)
        .order('id', { ascending: true });
      if (safeState) query = query.ilike('state', safeState.length === 2 ? safeState.toUpperCase() : `%${safeState}%`);
      if (safeCity) query = query.ilike('city', `%${safeCity}%`);
      return query;
    };
    const buildDailyBaseQuery = (rowMode = 'all') => {
      let query = sb.from('venue_daily_tournaments')
        // Keep `is_recurring`: expanded child rows have concrete dates but
        // still depend on the freshness of their weekly source template.
        .select('id, venue_id, venue_name, day_of_week, start_time, buy_in, game_type, tournament_name, guaranteed, starting_stack, level_duration_minutes, blind_levels, late_registration, rebuy_addon, bounty_amount, structure_sheet_url, parent_tournament_id, format, event_date, source_url, scrape_source, scrape_html_hash, scrape_batch_id, scrape_timestamp, last_scraped, data_quality, human_verified, is_recurring, flags')
        .eq('is_active', true)
        .in('data_quality', ['scraped_verified', 'scraped_inferred', 'manual_research'])
        .or('is_suppressed.is.null,is_suppressed.eq.false')
        .order('id', { ascending: true });
      if (rowMode === 'dated') {
        query = query.gte('event_date', rangeStartKey).lte('event_date', rangeEndKey);
      } else if (rowMode === 'recurring') {
        query = query.or('event_date.is.null,event_date.eq.1970-01-01');
      }
      const parsedMinBuyin = minBuyin != null && minBuyin !== '' ? parseInt(minBuyin, 10) : NaN;
      const parsedMaxBuyin = maxBuyin != null && maxBuyin !== '' ? parseInt(maxBuyin, 10) : NaN;
      if (Number.isFinite(parsedMinBuyin) && parsedMinBuyin >= 0) query = query.gte('buy_in', Math.min(parsedMinBuyin, 10000000));
      if (Number.isFinite(parsedMaxBuyin) && parsedMaxBuyin >= 0) query = query.lte('buy_in', Math.min(parsedMaxBuyin, 10000000));
      if (safeGameType && safeGameType !== 'all') query = query.ilike('game_type', `%${safeGameType}%`);
      if (search) {
        const s = search.replace(/[()'"`,;%_\\]/g, '').trim().slice(0, 200);
        if (s) query = query.or(`venue_name.ilike.%${s}%,tournament_name.ilike.%${s}%`);
      }
      return query;
    };
    const buildDailyQuery = () => buildDailyBaseQuery('dated');
    const buildDailyRecurringQuery = () => buildDailyBaseQuery('recurring');
    const buildSeriesQuery = () => {
      let query = sb.from('poker_series')
        .select('id, series_uid, series_name, venue_name, venue_id, city, state, start_date, end_date, buy_in_min, buy_in_max, main_event_buyin, total_guaranteed, main_event_guaranteed, tour_code, tour, series_type, events_count, total_events, event_count, is_featured, short_name, logo_url, website, schedule_pdf_url, structure_pdf_url, source_url, scrape_url, scrape_html_hash, scrape_timestamp, scrape_batch_id, data_quality, is_suppressed')
        .not('start_date', 'is', null)
        .lte('start_date', rangeEndKey)
        .or(`end_date.gte.${rangeStartKey},end_date.is.null`)
        .or('is_suppressed.is.null,is_suppressed.eq.false')
        // in-list: bounded static constant SERVABLE_SERIES_QUALITIES (3 entries)
        .in('data_quality', SERVABLE_SERIES_QUALITIES)
        .order('id', { ascending: true });
      if (safeState) query = query.ilike('state', safeState.length === 2 ? safeState.toUpperCase() : `%${safeState}%`);
      if (safeCity) query = query.ilike('city', `%${safeCity}%`);
      if (safeGameType && safeGameType !== 'all') query = query.ilike('series_type', `%${safeGameType}%`);
      if (search) {
        const ss = search.replace(/[()'"`,;%_\\]/g, '').trim().slice(0, 200);
        if (ss) query = query.or(`series_name.ilike.%${ss}%,venue_name.ilike.%${ss}%`);
      }
      return query;
    };
    const buildTournamentSeriesQuery = () => {
      let query = sb.from('tournament_series')
        .select('id, series_uid, name, short_name, venue, venue_name, city, state, start_date, end_date, main_event_buyin, main_event_guaranteed, total_events, events_count, tour_code, series_type, is_featured, website, source_url, scrape_url, scrape_html_hash, scrape_timestamp, scrape_batch_id, data_quality, is_suppressed')
        .not('start_date', 'is', null)
        .lte('start_date', rangeEndKey)
        .or(`end_date.gte.${rangeStartKey},end_date.is.null`)
        .or('is_suppressed.is.null,is_suppressed.eq.false')
        // in-list: bounded static constant SERVABLE_SERIES_QUALITIES (3 entries)
        .in('data_quality', SERVABLE_SERIES_QUALITIES)
        .order('id', { ascending: true });
      if (safeState) query = query.ilike('state', safeState.length === 2 ? safeState.toUpperCase() : `%${safeState}%`);
      if (safeCity) query = query.ilike('city', `%${safeCity}%`);
      if (safeGameType && safeGameType !== 'all') query = query.ilike('series_type', `%${safeGameType}%`);
      if (search) {
        const ss = search.replace(/[()'"`,;%_\\]/g, '').trim().slice(0, 200);
        if (ss) query = query.or(`name.ilike.%${ss}%,venue_name.ilike.%${ss}%,venue.ilike.%${ss}%`);
      }
      return query;
    };
    const buildTourQuery = () => {
      let query = sb.from('tour_stop_events')
        .select('id, tour_code, stop_name, stop_venue, stop_city, stop_state, event_number, event_name, start_date, start_time, buy_in, entry_fee, game_type, guarantee, starting_chips, blind_levels_min, late_reg_levels, re_entry, is_main_event, is_multi_day, is_high_roller, day_1_flights, notes, source_url, scrape_timestamp')
        .in('data_quality', SERVABLE_TOUR_EVENT_QUALITIES)
        // A calendar row must be bound to a source-owned event date.
        // Undated stop summaries belong on the tour detail surface; if
        // admitted here they appear in every requested calendar window.
        .not('start_date', 'is', null)
        .gte('start_date', rangeStartKey)
        .lte('start_date', rangeEndKey)
        .order('id', { ascending: true });
      if (safeState) query = query.ilike('stop_state', safeState.length === 2 ? safeState.toUpperCase() : `%${safeState}%`);
      const parsedMinBuyin = minBuyin != null && minBuyin !== '' ? parseInt(minBuyin, 10) : NaN;
      const parsedMaxBuyin = maxBuyin != null && maxBuyin !== '' ? parseInt(maxBuyin, 10) : NaN;
      if (Number.isFinite(parsedMinBuyin) && parsedMinBuyin >= 0) query = query.gte('buy_in', Math.min(parsedMinBuyin, 10000000));
      if (Number.isFinite(parsedMaxBuyin) && parsedMaxBuyin >= 0) query = query.lte('buy_in', Math.min(parsedMaxBuyin, 10000000));
      if (safeGameType && safeGameType !== 'all') query = query.ilike('game_type', `%${safeGameType}%`);
      if (search) {
        const ts = search.replace(/[()'"`,;%_\\]/g, '').trim().slice(0, 200);
        if (ts) query = query.or(`event_name.ilike.%${ts}%,stop_name.ilike.%${ts}%,stop_venue.ilike.%${ts}%`);
      }
      return query;
    };
    const buildHomeGameQuery = () => sb
      .from('commander_home_games')
      .select(`id, title, game_type, stakes, buyin_min, buyin_max, scheduled_date, start_time,
               max_players, rsvp_yes, status, format, starting_stack, structure, timezone, rsvps_closed, rsvp_closes_at,
               group:commander_home_groups!inner ( id, club_code, name, city, state, latitude, longitude,
                 profile_photo_url, timezone, is_private, is_active, last_activity_at, created_at,
                 visibility_override_until )`)
      .eq('format', 'tournament')
      .in('status', ['scheduled', 'confirmed', 'in_progress'])
      .gte('scheduled_date', rangeStartKey)
      .lte('scheduled_date', rangeEndKey)
      .eq('group.is_private', false)
      .eq('group.is_active', true)
      .order('id', { ascending: true });

    const [
      prefetchedVenueResult,
      prefetchedDailyResult,
      prefetchedSeriesResult,
      prefetchedTournamentSeriesResult,
      prefetchedTourResult,
      prefetchedHomeResult,
      prefetchedCommanderResult,
    ] = await Promise.all([
      runSafeFetch(() => fetchAllRows(buildVenueQuery, { maxRows: CALENDAR_SOURCE_MAX_ROWS, concurrency: 3 })),
      includeDaily
        ? Promise.all([
            runSafeFetch(() => fetchAllRows(buildDailyQuery, { maxRows: CALENDAR_SOURCE_MAX_ROWS, concurrency: 6 })),
            runSafeFetch(() => fetchAllRows(buildDailyRecurringQuery, { maxRows: CALENDAR_SOURCE_MAX_ROWS, concurrency: 6 })),
          ]).then(([datedRes, recRes]) => {
            if (datedRes?.__threw) return datedRes;
            if (recRes?.__threw) return recRes;
            return {
              rows: [...(datedRes?.rows || []), ...(recRes?.rows || [])],
              error: datedRes?.error || recRes?.error || null,
              truncated: Boolean(datedRes?.truncated || recRes?.truncated),
            };
          })
        : Promise.resolve(null),
      includeSeries ? runSafeFetch(() => fetchAllRows(buildSeriesQuery, { maxRows: CALENDAR_SOURCE_MAX_ROWS, concurrency: 2 })) : Promise.resolve(null),
      includeSeries ? runSafeFetch(() => fetchAllRows(buildTournamentSeriesQuery, { maxRows: CALENDAR_SOURCE_MAX_ROWS, concurrency: 2 })) : Promise.resolve(null),
      includeTour ? runSafeFetch(() => fetchAllRows(buildTourQuery, { maxRows: CALENDAR_SOURCE_MAX_ROWS, concurrency: 3 })) : Promise.resolve(null),
      includeHome ? runSafeFetch(() => fetchAllRows(buildHomeGameQuery, { maxRows: CALENDAR_SOURCE_MAX_ROWS, concurrency: 2 })) : Promise.resolve(null),
      includeDaily
        ? runSafeFetch(() => fetchCommanderTournamentsForPnm(sb, {
            rangeStartIso: new Date(Date.parse(`${rangeStartKey}T00:00:00.000Z`) - 24 * 60 * 60 * 1000).toISOString(),
            rangeEndIso: new Date(Date.parse(`${rangeEndKey}T23:59:59.999Z`) + 24 * 60 * 60 * 1000).toISOString(),
            state: safeState && safeState.length === 2 ? safeState.toUpperCase() : null,
            search: search || null,
          }))
        : Promise.resolve(null),
    ]);

    try {
      if (prefetchedVenueResult?.__threw) throw prefetchedVenueResult.__threw;
      const venueResult = prefetchedVenueResult;
      if (venueResult.error || venueResult.truncated) {
        sourceDegraded.venues = true;
        console.warn('[events-calendar] poker_venues incomplete:', venueResult.error?.message || `exceeded ${CALENDAR_SOURCE_MAX_ROWS} rows`);
      } else {
        for (const v of venueResult.rows) {
          if (isListedRoom(v)) {
            const vid = Number(v.id);
            listedVenuesById.set(vid, v);
            venueTodayById.set(vid, venueTodayIso(v, now));
          }
          if (v.name && listedVenuesById.has(Number(v.id))) {
            const key = v.name.toLowerCase().trim();
            if (!roomsByName.has(key)) roomsByName.set(key, []);
            roomsByName.get(key).push(v);
          }
        }
      }
    } catch (_) {
      sourceDegraded.venues = true;
      console.warn('[App] Handled exception:', _?.message || _);
    }

    // A partial room name can belong to another branch of the same chain.
    const getVenueInfo = (venueId, venueName, city, state) => {
      if (venueId != null && venueId !== '') return listedVenuesById.get(Number(venueId)) || null;
      const key = value => String(value || '').trim().toLowerCase();
      const matches = (roomsByName.get(key(venueName)) || []).filter(room =>
        (!key(city) || key(room.city) === key(city)) && (!key(state) || key(room.state) === key(state)));
      return matches.length === 1 ? matches[0] : null;
    };

    // ──────────────────────────────────────────────────────────────
    // SOURCE 1: Daily Tournaments (recurring + dated)
    // ──────────────────────────────────────────────────────────────
    let dailyEvents = [];
    if (includeDaily) {
      try {
        if (prefetchedDailyResult?.__threw) throw prefetchedDailyResult.__threw;
        const dailyResult = prefetchedDailyResult;
        const dtRows = dailyResult.error || dailyResult.truncated ? [] : dailyResult.rows;
        if (dailyResult.error || dailyResult.truncated) {
          sourceDegraded.daily = true;
          console.warn('[events-calendar] venue_daily_tournaments incomplete:', dailyResult.error?.message || `exceeded ${CALENDAR_SOURCE_MAX_ROWS} rows`);
        }

        if (dtRows) {
          for (const t of dtRows) {
            if (!isServableDailyTournamentRow(t)) continue;
            const tName = decodeScrapedTournamentText(t.tournament_name) || '';
            const dailyVenueName = decodeScrapedTournamentText(t.venue_name) || '';
            if (!tName || !dailyVenueName
              || tName.startsWith('@') || tName.startsWith('{') || tName.startsWith('[')) continue;

            // Real source-verified 8:00-9:59 AM schedules remain visible, while
            // heuristic midnight/promotion/time-parser artifacts fail closed.
            if (!isServableDailyTournamentStartTime(t)) continue;

            const venueIdNum = Number(t.venue_id);
            const venueInfo = listedVenuesById.get(venueIdNum);
            if (!venueInfo) continue;
            const venueToday = venueTodayById.get(venueIdNum) ?? venueTodayIso(venueInfo, now);

            if (safeState && venueInfo?.state?.toUpperCase() !== safeState.toUpperCase()) continue;
            if (safeCity && !venueInfo?.city?.toLowerCase().includes(safeCity.toLowerCase())) continue;

            let distanceMi = null;
            if (hasGps && venueInfo?.latitude && venueInfo?.longitude) {
              const rawMiles = haversineMi(userLat, userLng, parseFloat(venueInfo.latitude), parseFloat(venueInfo.longitude));
              if (!Number.isFinite(rawMiles) || rawMiles > maxRadius) continue;
              distanceMi = Math.round(rawMiles * 10) / 10;
            } else if (hasGps && !(venueInfo?.latitude && venueInfo?.longitude)) {
              continue;
            }

            let eventDates = [];
            const storedEventDate = String(t.event_date || '').slice(0, 10);
            if (storedEventDate && storedEventDate !== '1970-01-01') {
              if (t.event_date >= rangeStartKey && t.event_date <= rangeEndKey) {
                eventDates.push(t.event_date);
              }
            } else {
              // For long ranges: show only first occurrence per recurring tournament.
              // Project from the venue's own today when its day is ahead of the
              // range start, so the first occurrence is never an expired one.
              const projectionStart = venueToday && venueToday > rangeStartKey
                ? isoDateToLocalDate(venueToday)
                : rangeStart;
              eventDates = projectDayToDate(t.day_of_week, projectionStart, rangeEnd, useSmartAgg);
            }
            // A date that is over at the venue is never served.
            if (venueToday) eventDates = eventDates.filter(eDate => String(eDate).slice(0, 10) >= venueToday);

            for (const eDate of eventDates) {
              dailyEvents.push({
                source: 'daily',
                source_event_id: t.id,
                daily_tournament_id: t.id,
                event_date: eDate,
                is_recurring: isRecurringScheduleRow(t),
                recurrence_label: isRecurringScheduleRow(t) && useSmartAgg
                  ? (t.day_of_week || 'Weekly') : null,
                event_name: tName || (t.buy_in > 0 ? `$${t.buy_in} ${normalizeGameType(t.game_type)}` : `${normalizeGameType(t.game_type)} Tournament`),
                venue_name: dailyVenueName,
                venue_id: t.venue_id,
                city: venueInfo?.city || null,
                state: venueInfo?.state || null,
                buy_in: t.buy_in > 0 ? t.buy_in : null,
                buy_in_display: t.buy_in > 0 ? formatMoney(t.buy_in) : null,
                game_type: normalizeGameType(t.game_type),
                guaranteed: t.guaranteed > 0 ? t.guaranteed : null,
                guaranteed_display: t.guaranteed > 0 ? formatMoney(t.guaranteed) : null,
                start_time: t.start_time || null,
                starting_stack: t.starting_stack || null,
                level_duration_minutes: t.level_duration_minutes || null,
                blind_levels: t.blind_levels || null,
                late_registration: t.late_registration || null,
                rebuy_addon: t.rebuy_addon || null,
                bounty_amount: t.bounty_amount > 0 ? t.bounty_amount : null,
                structure_sheet_url: t.structure_sheet_url || null,
                source_url: t.source_url || null,
                format: t.format || null,
                distance_mi: distanceMi,
                latitude: venueInfo?.latitude ? parseFloat(venueInfo.latitude) : null,
                longitude: venueInfo?.longitude ? parseFloat(venueInfo.longitude) : null,
                logo_url: venueInfo?.logo_url || null,
                // Charity events are stored in venue_daily_tournaments alongside
                // casino dailies (the charity scrapers write here; the separate
                // charity_events_schedule table is empty and write-orphaned).
                // Tag them so the UI can filter/badge without a second source.
                is_charity: (venueInfo?.venue_type || '').toLowerCase().includes('charity'),
                // PROVENANCE: surface scrape freshness so the calendar can flag rows
                // that have not been re-verified recently, mirroring live-tables.js.
                // Unknown timestamp is treated as stale (do not imply freshness we lack).
                last_verified: t.scrape_timestamp || null,
                is_stale: t.scrape_timestamp
                  ? (nowMs - new Date(t.scrape_timestamp).getTime()) > 30 * 24 * 60 * 60 * 1000
                  : true,
              });
            }
          }
        }

        // Union authoritative Club Commander scheduled tournaments into dailyEvents
        if (prefetchedCommanderResult?.__threw || prefetchedCommanderResult?.degraded) {
          sourceDegraded.commander = true;
        } else if (Array.isArray(prefetchedCommanderResult?.rows) && prefetchedCommanderResult.rows.length > 0) {
          const parsedMinBuyinCmd = minBuyin != null && minBuyin !== '' ? parseInt(minBuyin, 10) : NaN;
          const parsedMaxBuyinCmd = maxBuyin != null && maxBuyin !== '' ? parseInt(maxBuyin, 10) : NaN;
          const normEcSlotTime = (st) => {
            if (!st) return '';
            const s = String(st).trim();
            if (/^\d{1,2}:\d{2}/.test(s) || /\d{1,2}(?::\d{2})?\s*(AM|PM)/i.test(s)) {
              return String(parseTimeMinutes(s));
            }
            return s.toLowerCase();
          };
          const cmdSlotKeys = new Set();
          const cmdMapped = [];
          for (const ct of prefetchedCommanderResult.rows) {
            if (!ct.event_date || ct.event_date < rangeStartKey || ct.event_date > rangeEndKey) continue;
            const venueToday = venueTodayById.get(Number(ct.venue_id));
            if (venueToday && ct.event_date < venueToday) continue;
            if (safeState && safeState.length !== 2 && !String(ct.state || '').toLowerCase().includes(safeState.toLowerCase())) continue;
            if (safeCity && !String(ct.city || '').toLowerCase().includes(safeCity.toLowerCase())) continue;
            if (Number.isFinite(parsedMinBuyinCmd) && (Number(ct.buy_in) || 0) < parsedMinBuyinCmd) continue;
            if (Number.isFinite(parsedMaxBuyinCmd) && (Number(ct.buy_in) || 0) > parsedMaxBuyinCmd) continue;
            if (safeGameType && safeGameType !== 'all' && !normalizeGameType(ct.game_type).toLowerCase().includes(safeGameType.toLowerCase())) continue;
            let distanceMi = null;
            if (hasGps) {
              if (ct.latitude != null && ct.longitude != null) {
                const d = haversineMi(parseFloat(lat), parseFloat(lng), parseFloat(ct.latitude), parseFloat(ct.longitude));
                if (!Number.isFinite(d)) continue;
                {
                  if (d > maxRadius) continue;
                  distanceMi = Math.round(d * 10) / 10;
                }
              } else if (hasGps) {
                continue;
              }
            }
            cmdSlotKeys.add(`${ct.venue_id}|${ct.event_date}|${normEcSlotTime(ct.start_time)}`);
            cmdMapped.push({
              source: 'daily',
              source_event_id: ct.id,
              daily_tournament_id: ct.id,
              commander_tournament_id: ct.commander_tournament_id,
              is_commander_tournament: true,
              commander_enabled: true,
              current_entries: ct.current_entries || null,
              event_date: ct.event_date,
              is_recurring: false,
              recurrence_label: null,
              event_name: ct.tournament_name,
              venue_name: ct.venue_name,
              venue_id: ct.venue_id,
              city: ct.city || null,
              state: ct.state || null,
              buy_in: ct.buy_in > 0 ? ct.buy_in : null,
              buy_in_display: ct.buy_in > 0 ? formatMoney(ct.buy_in) : null,
              game_type: normalizeGameType(ct.game_type),
              guaranteed: ct.guaranteed > 0 ? ct.guaranteed : null,
              guaranteed_display: ct.guaranteed > 0 ? formatMoney(ct.guaranteed) : null,
              start_time: ct.start_time || null,
              starting_stack: ct.starting_stack || null,
              level_duration_minutes: ct.level_duration_minutes || null,
              blind_levels: null,
              late_registration: ct.late_registration || null,
              rebuy_addon: null,
              bounty_amount: ct.bounty_amount > 0 ? ct.bounty_amount : null,
              structure_sheet_url: null,
              source_url: ct.source_url || null,
              format: ct.format || null,
              distance_mi: distanceMi,
              latitude: ct.latitude != null ? parseFloat(ct.latitude) : null,
              longitude: ct.longitude != null ? parseFloat(ct.longitude) : null,
              logo_url: ct.logo_url || null,
              is_charity: String(ct.venueType || '').toLowerCase().includes('charity'),
              last_verified: ct.scrape_timestamp || new Date().toISOString(),
              is_stale: false,
            });
          }
          if (cmdMapped.length > 0) {
            dailyEvents = dailyEvents.filter((ev) => !cmdSlotKeys.has(`${ev.venue_id}|${ev.event_date}|${normEcSlotTime(ev.start_time)}`));
            dailyEvents.push(...cmdMapped);
          }
        }
      } catch (e) {
        sourceDegraded.daily = true;
        console.warn('[events-calendar] Daily tournaments error:', e.message);
      }
    }

    // ──────────────────────────────────────────────────────────────
    // SOURCE 2: Poker Series
    // ──────────────────────────────────────────────────────────────
    let seriesEvents = [];
    if (includeSeries) {
      try {
        if (prefetchedSeriesResult?.__threw) throw prefetchedSeriesResult.__threw;
        const seriesResult = prefetchedSeriesResult;
        const seriesRows = seriesResult.error || seriesResult.truncated ? [] : seriesResult.rows;
        if (seriesResult.error || seriesResult.truncated) {
          sourceDegraded.series = true;
          console.warn('[events-calendar] poker_series incomplete:', seriesResult.error?.message || `exceeded ${CALENDAR_SOURCE_MAX_ROWS} rows`);
        }

        // Merge tournament_series rows not already represented in poker_series
        let tsRows = [];
        if (prefetchedTournamentSeriesResult) {
          if (prefetchedTournamentSeriesResult.__threw || prefetchedTournamentSeriesResult.error || prefetchedTournamentSeriesResult.truncated) {
            sourceDegraded.series = true;
            console.warn(
              '[events-calendar] tournament_series incomplete:',
              prefetchedTournamentSeriesResult.__threw?.message
                || prefetchedTournamentSeriesResult.error?.message
                || `exceeded ${CALENDAR_SOURCE_MAX_ROWS} rows`,
            );
          } else {
            tsRows = prefetchedTournamentSeriesResult.rows || [];
          }
        }
        const seenSeriesUids = new Set(seriesRows.map(r => r.series_uid).filter(Boolean));
        const seenSeriesNameDates = new Set(
          seriesRows.map(r => `${String(r.series_name || r.short_name || '').toLowerCase().trim()}|${r.start_date || ''}`)
        );
        const mergedSeriesRows = [...seriesRows];
        for (const ts of tsRows) {
          const uid = ts.series_uid || null;
          const ndKey = `${String(ts.name || ts.short_name || '').toLowerCase().trim()}|${ts.start_date || ''}`;
          if ((uid && seenSeriesUids.has(uid)) || seenSeriesNameDates.has(ndKey)) continue;
          if (uid) seenSeriesUids.add(uid);
          seenSeriesNameDates.add(ndKey);
          mergedSeriesRows.push({
            ...ts,
            series_name: ts.name || ts.short_name,
            venue_name: ts.venue_name || ts.venue || null,
            _from_tournament_series: true,
          });
        }

        if (mergedSeriesRows.length > 0) {
          for (const s of mergedSeriesRows) {
            if (!isServableSeriesParentEvidence(s)) continue;
            const seriesName = decodeScrapedTournamentText(
              s.series_name || s.short_name || '',
            );
            const seriesVenueName = decodeScrapedTournamentText(s.venue_name || '');
            if (!seriesName || (s.venue_name && !seriesVenueName)) continue;
            const sStart = s.start_date || '';
            const sEnd = s.end_date || sStart;
            if (sEnd < rangeStartKey || sStart > rangeEndKey) continue;

            const resolvedMax = s.buy_in_max ?? s.buy_in_min ?? s.main_event_buyin ?? null;
            const resolvedMin = s.buy_in_min ?? s.buy_in_max ?? s.main_event_buyin ?? null;
            if (minBuyin && (resolvedMax || 0) < parseInt(minBuyin)) continue;
            if (maxBuyin && (resolvedMin || 0) > parseInt(maxBuyin)) continue;

            const venueInfo = getVenueInfo(s.venue_id, seriesVenueName, s.city, s.state);
            let distanceMi = null;
            if (hasGps && venueInfo?.latitude && venueInfo?.longitude) {
              const rawMiles = haversineMi(userLat, userLng, parseFloat(venueInfo.latitude), parseFloat(venueInfo.longitude));
              if (!Number.isFinite(rawMiles) || rawMiles > maxRadius) continue;
              distanceMi = Math.round(rawMiles * 10) / 10;
            } else if (hasGps && !(venueInfo?.latitude && venueInfo?.longitude)) {
              continue;
            }

            // Calculate the valid overlapping date range between the search window and the series window
            const curStart = new Date(sStart + 'T12:00:00Z');
            const curEnd = new Date(sEnd + 'T12:00:00Z');
            const rStartDate = new Date(rangeStartKey + 'T12:00:00Z');
            const rEndDate = new Date(rangeEndKey + 'T12:00:00Z');
            
            const loopStart = curStart < rStartDate ? rStartDate : curStart;
            const loopEnd = curEnd > rEndDate ? rEndDate : curEnd;

            const datesToPush = [];
            let cDate = new Date(loopStart);
            while (cDate <= loopEnd) {
              datesToPush.push(getDateKey(cDate));
              cDate.setDate(cDate.getDate() + 1);
              // Safety limit to prevent memory blowout if data issue (e.g. 5 year long series)
              if (datesToPush.length > 90) break;
            }

            for (const dk of datesToPush) {
              const seriesEventObj = {
                source: 'series',
                source_event_id: s.id,
                event_date: dk,
                end_date: sEnd,
                event_name: seriesName,
                venue_name: seriesVenueName || null,
                venue_id: s.venue_id || null,
                series_id: toPokerSeriesRouteId(s.id),
                city: s.city || venueInfo?.city || null,
                state: s.state || venueInfo?.state || null,
                buy_in: s.main_event_buyin || s.buy_in_min || null,
                buy_in_display: formatMoney(s.main_event_buyin || s.buy_in_min),
                buy_in_range: s.buy_in_min && s.buy_in_max ? `${formatMoney(s.buy_in_min)} - ${formatMoney(s.buy_in_max)}` : null,
                game_type: s.series_type || 'NLH',
                guaranteed: s.total_guaranteed || s.main_event_guaranteed || null,
                guaranteed_display: formatMoney(s.total_guaranteed || s.main_event_guaranteed),
                start_time: null,
                events_count: s.total_events || s.events_count || s.event_count || null,
                tour_code: s.tour_code || s.tour || null,
                is_featured: s.is_featured || false,
                source_url: s.source_url || s.scrape_url || s.website || null,
                website: s.website || null,
                schedule_pdf_url: s.schedule_pdf_url || null,
                structure_pdf_url: s.structure_pdf_url || null,
                distance_mi: distanceMi,
                latitude: venueInfo?.latitude ? parseFloat(venueInfo.latitude) : null,
                longitude: venueInfo?.longitude ? parseFloat(venueInfo.longitude) : null,
                logo_url: venueInfo?.logo_url || null,
                // Freshness contract (same pattern as daily tournaments):
                // series data with no recent re-verification is flagged, not hidden.
                last_verified: s.scrape_timestamp || null,
                is_stale: s.scrape_timestamp
                  ? (Date.now() - new Date(s.scrape_timestamp).getTime()) > 14 * 24 * 60 * 60 * 1000
                  : true,
              };
              if (s._from_tournament_series) seriesEventObj.series_id = s.id;
              seriesEvents.push(seriesEventObj);
            }
          }
        }
      } catch (e) {
        sourceDegraded.series = true;
        console.warn('[events-calendar] Series error:', e.message);
      }
    }

    // ──────────────────────────────────────────────────────────────
    // SOURCE 3: Tour Stop Events
    // ──────────────────────────────────────────────────────────────
    let tourEvents = [];
    if (includeTour) {
      try {
        if (prefetchedTourResult?.__threw) throw prefetchedTourResult.__threw;
        const tourResult = prefetchedTourResult;
        const tourRows = tourResult.error || tourResult.truncated ? [] : tourResult.rows;
        if (tourResult.error || tourResult.truncated) {
          sourceDegraded.tour = true;
          console.warn('[events-calendar] tour_stop_events incomplete:', tourResult.error?.message || `exceeded ${CALENDAR_SOURCE_MAX_ROWS} rows`);
        }

        if (tourRows) {
          for (const t of tourRows) {
            const tourEventName = decodeScrapedTournamentText(t.event_name || '');
            const tourStopName = decodeScrapedTournamentText(t.stop_name || '');
            const tourVenueName = decodeScrapedTournamentText(t.stop_venue || '');
            if (!tourEventName || !tourStopName || (t.stop_venue && !tourVenueName)) continue;
            if (t.start_date) {
              if (t.start_date < rangeStartKey || t.start_date > rangeEndKey) continue;
            }

            if (safeCity && !t.stop_city?.toLowerCase().includes(safeCity.toLowerCase())) continue;

            const venueInfo = getVenueInfo(null, tourVenueName, t.stop_city, t.stop_state);
            let distanceMi = null;
            if (hasGps) {
              if (venueInfo?.latitude && venueInfo?.longitude) {
                const rawMiles = haversineMi(userLat, userLng, parseFloat(venueInfo.latitude), parseFloat(venueInfo.longitude));
                if (!Number.isFinite(rawMiles) || rawMiles > maxRadius) continue;
                distanceMi = Math.round(rawMiles * 10) / 10;
              } else if (hasGps) {
                continue;
              }
            }

            tourEvents.push({
              source: 'tour',
              source_event_id: t.id,
              event_date: t.start_date || null,
              event_number: t.event_number || null,
              event_name: tourEventName,
              venue_name: tourVenueName || null,
              venue_id: venueInfo?.id || null,
              tour_event_id: t.id,
              city: t.stop_city || venueInfo?.city || null,
              state: t.stop_state || venueInfo?.state || null,
              buy_in: t.buy_in || null,
              entry_fee: t.entry_fee || null,
              buy_in_display: formatMoney(t.buy_in),
              game_type: normalizeGameType(t.game_type),
              guaranteed: t.guarantee || null,
              guaranteed_display: formatMoney(t.guarantee),
              start_time: t.start_time || null,
              starting_stack: t.starting_chips || null,
              starting_chips: t.starting_chips || null,
              level_duration_minutes: t.blind_levels_min || null,
              blind_levels_min: t.blind_levels_min || null,
              late_registration: t.late_reg_levels || null,
              late_reg_levels: t.late_reg_levels || null,
              re_entry: t.re_entry ?? null,
              is_multi_day: Boolean(t.is_multi_day),
              day_1_flights: t.day_1_flights || null,
              notes: t.notes || null,
              source_url: t.source_url || null,
              tour_code: t.tour_code,
              stop_name: tourStopName,
              is_main_event: t.is_main_event || false,
              is_high_roller: t.is_high_roller || false,
              distance_mi: distanceMi,
              latitude: venueInfo?.latitude ? parseFloat(venueInfo.latitude) : null,
              longitude: venueInfo?.longitude ? parseFloat(venueInfo.longitude) : null,
              logo_url: venueInfo?.logo_url || null,
              last_verified: t.scrape_timestamp || null,
              is_stale: t.scrape_timestamp
                ? (Date.now() - new Date(t.scrape_timestamp).getTime()) > 14 * 24 * 60 * 60 * 1000
                : true,
            });
          }
        }
      } catch (e) {
        sourceDegraded.tour = true;
        console.warn('[events-calendar] Tour events error:', e.message);
      }
    }

    // ──────────────────────────────────────────────────────────────
    // MERGE + DEDUP + SORT
    // ──────────────────────────────────────────────────────────────
    // ──────────────────────────────────────────────────────────────
    // SOURCE 4: Home Games (public tournament-format games)
    // Same privacy contract as /api/public/home-games/discover: public,
    // active groups only; 45-day activity cutoff; scheduled/confirmed games;
    // grid-protected coordinates and whole-mile public distances.
    // ──────────────────────────────────────────────────────────────
    let homeEvents = [];
    if (includeHome) {
      try {
        const HG_INACTIVITY_MS = 45 * 24 * 60 * 60 * 1000;
        if (prefetchedHomeResult?.__threw) throw prefetchedHomeResult.__threw;
        const homeResult = prefetchedHomeResult;
        const hgRows = homeResult.error || homeResult.truncated ? [] : homeResult.rows;
        if (homeResult.error || homeResult.truncated) {
          sourceDegraded.home = true;
          console.warn('[events-calendar] home games incomplete:', homeResult.error?.message || `exceeded ${CALENDAR_SOURCE_MAX_ROWS} rows`);
        } else {
          const nowMs = Date.now();
          const listed = await listedHomeGameTournaments(sb, hgRows.filter(row => row.group?.id));
          for (const hg of listed) {
            const timezone = homeGameTournamentZone(hg);
            const starts = gameStart(hg, timezone);
            // The calendar can show a running game. Only a future game can open requests.
            if (hg.status !== 'in_progress' && !(starts > nowMs)) continue;
            const g = hg.group;
            if (!g || g.is_private || !g.is_active) continue;
            const homeEventName = decodeScrapedTournamentText(
              hg.title || 'Home Game Tournament',
            );
            const homeVenueName = decodeScrapedTournamentText(
              g.name || 'Private Home Game',
            );
            if (!homeEventName || !homeVenueName) continue;
            const lastActive = Math.max(
              g.last_activity_at ? Date.parse(g.last_activity_at) : 0,
              g.created_at ? Date.parse(g.created_at) : 0);
            const overrideMs = g.visibility_override_until ? Date.parse(g.visibility_override_until) : 0;
            if (nowMs - lastActive > HG_INACTIVITY_MS && overrideMs < nowMs) continue;

            if (safeState && (g.state || '').toUpperCase() !== safeState.toUpperCase()) continue;
            if (safeCity && !(g.city || '').toLowerCase().includes(safeCity.toLowerCase())) continue;

            const publicGeo = publicDistanceToGroup(
              g.id,
              g.latitude,
              g.longitude,
              hasGps ? userLat : null,
              hasGps ? userLng : null,
            );
            if (hasGps && publicGeo.raw != null) {
              if (!Number.isFinite(publicGeo.raw) || publicGeo.raw > maxRadius) continue;
            } else if (hasGps) {
              continue;
            }
            const parsedHgMin = minBuyin != null && minBuyin !== '' ? parseInt(minBuyin, 10) : NaN;
            const parsedHgMax = maxBuyin != null && maxBuyin !== '' ? parseInt(maxBuyin, 10) : NaN;
            if (Number.isFinite(parsedHgMin) && !(hg.buyin_min >= parsedHgMin)) continue;
            if (Number.isFinite(parsedHgMax) && hg.buyin_min != null && hg.buyin_min > parsedHgMax) continue;
            const hgNormGame = normalizeGameType(hg.game_type);
            if (safeGameType && safeGameType !== 'all' && !String(hgNormGame || '').toLowerCase().includes(safeGameType.toLowerCase())) continue;
            if (search) {
              const hs = String(search).trim().toLowerCase();
              if (hs && !homeEventName.toLowerCase().includes(hs) && !homeVenueName.toLowerCase().includes(hs) && !String(g.city || '').toLowerCase().includes(hs)) continue;
            }

            homeEvents.push({
              source: 'home_game',
              source_event_id: hg.id,
              event_date: hg.scheduled_date,
              event_name: homeEventName,
              venue_name: homeVenueName,
              venue_id: null,
              home_game_id: hg.id,
              home_group_id: g.id,
              slug: hg.home_group_slug,
              timezone,
              status: hg.status,
              address_redacted: true,
              location_precision: 'approximate',
              seat_event_id: hg.status !== 'in_progress' && !hg.rsvps_closed &&
                (!hg.rsvp_closes_at || Date.parse(hg.rsvp_closes_at) > nowMs) ? hg.id : null,
              starting_stack: hg.starting_stack ?? null,
              structure: hg.structure || null,
              club_code: g.club_code || null,
              city: g.city || null,
              state: g.state || null,
              buy_in: hg.buyin_min || null,
              buy_in_display: hg.buyin_min ? formatMoney(hg.buyin_min) : null,
              buy_in_range: hg.buyin_min && hg.buyin_max && hg.buyin_max !== hg.buyin_min
                ? `${formatMoney(hg.buyin_min)} - ${formatMoney(hg.buyin_max)}` : null,
              game_type: normalizeGameType(hg.game_type),
              start_time: hg.start_time || null,
              max_players: hg.max_players || null,
              rsvp_yes: hg.rsvp_yes || 0,
              // Never expose the service-role coordinate or the raw distance.
              // Public map coordinates are snapped/scattered by the shared
              // Home Games privacy primitive and distance is whole-mile only.
              distance_mi: publicGeo.miles,
              latitude: publicGeo.lat,
              longitude: publicGeo.lng,
              logo_url: null,
            });
          }
        }
      } catch (e) {
        homeEvents = [];
        sourceDegraded.home = true;
        console.warn('[events-calendar] Home games error:', e.message);
      }
    }

    let allEvents = [...dailyEvents, ...seriesEvents, ...tourEvents, ...homeEvents];

    if (viewportBounds) {
      allEvents = allEvents.filter((ev) => {
        const lat = Number(ev.latitude);
        const lng = Number(ev.longitude);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
        if (lat < viewportBounds.south || lat > viewportBounds.north) return false;
        return viewportBounds.west <= viewportBounds.east
          ? (lng >= viewportBounds.west && lng <= viewportBounds.east)
          : (lng >= viewportBounds.west || lng <= viewportBounds.east);
      });
    }

    // Optional minimum guaranteed prize pool filter (?minGuaranteed=10000)
    const minGtdNum = Number(safeString(minGuaranteed));
    if (Number.isFinite(minGtdNum) && minGtdNum > 0) {
      allEvents = allEvents.filter((e) => {
        const g = Number(e.guaranteed ?? e.guarantee ?? 0);
        return Number.isFinite(g) && g >= minGtdNum;
      });
    }

    // [EC-DAY FIX] The documented ?day= filter was parsed but never applied —
    // callers asking for Monday got every weekday back. Filter the projected
    // dates by weekday (noon-UTC anchor so the date never drifts a day).
    const requestedDayIdx = day && day !== 'all'
      ? DAYS_ORDER.indexOf(String(day).toLowerCase().trim())
      : -1;
    if (requestedDayIdx >= 0) {
      allEvents = allEvents.filter(e => {
        if (!e.event_date) return false;
        const d = new Date(`${e.event_date}T12:00:00Z`);
        if (isNaN(d.getTime())) return false;
        return d.getUTCDay() === requestedDayIdx;
      });
    }

    // Dedup repeated projections of the same source entity only. Distinct
    // source records can legitimately share venue, date, time, buy-in, and game
    // type, so a visual signature must never erase one of them.
    const seenKeys = new Set();
    allEvents = allEvents.filter(e => {
      const stableId = e.source_event_id || e.daily_tournament_id || e.series_id
        || e.tour_event_id || e.home_game_id || null;
      const key = stableId
        ? [e.source || 'unknown', String(stableId), e.event_date || ''].join('|')
        : [
            e.source || 'unknown',
            (e.event_name || '').toLowerCase().trim(),
            (e.venue_name || '').toLowerCase().trim(),
            e.event_date || '',
            (e.start_time || '').toLowerCase().trim(),
            String(e.buy_in || 0),
            (e.game_type || '').toLowerCase().trim(),
          ].join('|');
      if (seenKeys.has(key)) return false;
      seenKeys.add(key);
      return true;
    });

    // Sort (precompute start_time minutes once per event to avoid repeated regex work in comparator)
    if (sort === 'time' || sort === 'date' || !['buyin', 'buyin_desc', 'distance'].includes(sort)) {
      const sortMinByEvent = new WeakMap();
      for (const ev of allEvents) {
        sortMinByEvent.set(ev, parseTimeMinutes(ev.start_time));
      }
      if (sort === 'time') {
        allEvents.sort((a, b) => sortMinByEvent.get(a) - sortMinByEvent.get(b));
      } else {
        allEvents.sort((a, b) => {
          const dateComp = (a.event_date || 'zzzz').localeCompare(b.event_date || 'zzzz');
          if (dateComp !== 0) return dateComp;
          return sortMinByEvent.get(a) - sortMinByEvent.get(b);
        });
      }
    } else if (sort === 'buyin') {
      allEvents.sort((a, b) => (a.buy_in || 0) - (b.buy_in || 0));
    } else if (sort === 'buyin_desc') {
      allEvents.sort((a, b) => (b.buy_in || 0) - (a.buy_in || 0));
    } else if (sort === 'distance') {
      allEvents.sort((a, b) => (a.distance_mi ?? 99999) - (b.distance_mi ?? 99999));
    }

    const totalCount = allEvents.length;
    const paginatedEvents = allEvents.slice(parsedOffset, parsedOffset + parsedLimit);

    // Build date summary for calendar view (uses ALL events, not just paginated)
    const dateCountMap = {};
    for (const e of allEvents) {
      if (e.event_date) {
        dateCountMap[e.event_date] = (dateCountMap[e.event_date] || 0) + 1;
      }
    }

    // Stats — single pass. `Math.min(...buyIns)` / `Math.max(...buyIns)` spread
    // an array that reaches tens of thousands of entries on the default 30-day
    // range (each 'Daily' row projects to 30 dates), which can blow the argument
    // limit with 'RangeError: Maximum call stack size exceeded' and turn the
    // whole calendar into a 500.
    let buyInCount = 0;
    let buyInSum = 0;
    let buyInMin = 0;
    let buyInMax = 0;
    const gameTypes = {};
    for (const e of allEvents) {
      const b = e.buy_in;
      if (b != null && b > 0) {
        if (buyInCount === 0) { buyInMin = b; buyInMax = b; }
        else {
          if (b < buyInMin) buyInMin = b;
          if (b > buyInMax) buyInMax = b;
        }
        buyInCount++;
        buyInSum += b;
      }
      const gt = e.game_type || 'Unknown';
      gameTypes[gt] = (gameTypes[gt] || 0) + 1;
    }
    const sourceCounts = { daily: 0, series: 0, tour: 0, home_game: 0 };
    for (const event of allEvents) {
      if (Object.prototype.hasOwnProperty.call(sourceCounts, event.source)) {
        sourceCounts[event.source] += 1;
      }
    }

    const compactMode = safeString(compact) === '1';
    const outputEvents = compactMode
      ? paginatedEvents.map((e) => {
          const { last_verified, source_event_id, ...rest } = e;
          return rest;
        })
      : paginatedEvents;

    const responsePayload = {
      success: true,
      events: outputEvents,
      total: totalCount,
      offset: parsedOffset,
      limit: parsedLimit,
      hasMore: parsedOffset + parsedLimit < totalCount,
      dateRange: { start: rangeStartKey, end: rangeEndKey },
      rangeDays,
      useSmartAgg,
      dateCounts: dateCountMap,
      stats: {
        sources: sourceCounts,
        // True when a source's query actually errored, so the UI can say
        // "tournaments unavailable" instead of "no results".
        degraded: sourceDegraded,
        totalBeforeDedup: dailyEvents.length + seriesEvents.length + tourEvents.length + homeEvents.length,
        avgBuyin: buyInCount > 0 ? Math.round(buyInSum / buyInCount) : 0,
        minBuyin: buyInCount > 0 ? buyInMin : 0,
        maxBuyin: buyInCount > 0 ? buyInMax : 0,
        byGameType: compactMode ? undefined : gameTypes,
      },
    };

    // A degraded body must not be pinned at the edge or in the process cache —
    // it would keep serving a partial feed long after the DB recovered.
    const isDegraded = Object.values(sourceDegraded).some(Boolean);
    if (isDegraded || homeEvents.length) {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('CDN-Cache-Control', 'private, no-store');
      res.setHeader('Vercel-CDN-Cache-Control', 'private, no-store');
    }

    let etag = null;
    if (!req.query._rt && !isDegraded && !homeEvents.length) {
      etag = computeWeakEtag(responsePayload);
      res.setHeader('ETag', etag);
      routeCache.set(routeCacheKey, { time: Date.now(), data: responsePayload, etag });
      
      // Cleanup cache if it grows too large (prevent memory leak)
      if (routeCache.size > 200) {
        const oldestKey = routeCache.keys().next().value;
        routeCache.delete(oldestKey);
      }

      const inm = String(req.headers?.['if-none-match'] || '').trim();
      if (inm && inm === etag && typeof res.end === 'function') {
        return res.status(304).end();
      }
    }

    if (req.method === 'HEAD' && typeof res.end === 'function') {
      return res.status(200).end();
    }
    return res.status(200).json(responsePayload);
  } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[events-calendar] Fatal error:', err);
    // [EC7 FIX] Was res.status(200) — returning 200 for fatal errors lets Vercel CDN
    // cache the error response (s-maxage=60) and serve it to hundreds of users.
    // Changed to 500 so CDN treats it as non-cacheable and clients can't accidentally
    // mistake a cached error body for valid data.
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(500).json({
      success: false,
      error: 'Internal server error',
      events: [],
      total: 0,
      dateCounts: {},
      stats: {},
    });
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
