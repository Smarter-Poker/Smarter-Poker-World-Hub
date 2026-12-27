import { locationQuery, localRows } from '../../../src/lib/poker-near-me/localDiscovery.mjs';
/**
 * Daily Tournaments API
 *
 * Source: venue_daily_tournaments table (several hundred venues, several thousand served rows)
 * Live-scraped data by tournament-schedule-daemon (72h cycle)
 *
 * Endpoints:
 *   GET /api/poker/daily-tournaments - Get daily tournament schedules
 *   GET /api/poker/daily-tournaments?day=Monday - Filter by day
 *   GET /api/poker/daily-tournaments?state=TX - Filter by state
 *   GET /api/poker/daily-tournaments?venue=Lodge - Search by venue name
 *   GET /api/poker/daily-tournaments?exact_date=2026-11-29 - The viewer's own date
 *   GET /api/poker/daily-tournaments?venue_ids=1,2&starts_after_min=-30&starts_before_min=360
 *       - Starts at these venues from 30 minutes ago to 6 hours ahead, each
 *         read on the venue's own clock (the Near Me Now feed)
 *
 * WHICH DAY (2026-11-29): a browser sends the viewer's date as exact_date.
 * Without one, "today" and a weekday name are read per venue in the venue's
 * own zone (src/lib/poker-near-me/dailyTournamentServing.mjs). This used to
 * be New York's clock for every viewer and venue, so after 9 PM Pacific a
 * West Coast "today" was tomorrow, and on Saturday "Friday" meant next week.
 */
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import crypto from 'node:crypto';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { createClient } from '../../../src/lib/supabaseServerClient';
import tournamentVenues from '../../../data/tournament-venues.json';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { safeImageUrl } from '../../../src/lib/security/imageHosts.js';
import {
  combineDailyTournamentQueryResults,
  decodeScrapedTournamentText,
  fetchAllRows,
  fetchAllDailyTournamentRows,
  formatStoredTournamentStartTime,
  isSafeScrapedTournamentText,
  isServableDailyTournamentRow,
  isServableDailyTournamentStartTime,
  matchesHomeGameTournamentFilters,
  normalizeTournamentGuarantee,
  sanitizePublicTournamentRow,
} from '../../../src/lib/poker-near-me/dailyTournamentData.mjs';
import { applyListedRoomFilter } from '../../../src/lib/poker-near-me/listedRooms.mjs';
import { redactPublicVenue } from '../../../src/lib/poker-near-me/publicVenuePrivacy.mjs';
import {
  anchorDateForTimeZone,
  candidateAnchorDates,
  candidateAnchorWeekdays,
  collapseDuplicateDailyTournaments,
  homeGameServesAnchor,
  parseStartWindow,
  qualifyDailyTournamentRows,
  resolveDailyTournamentAnchor,
} from '../../../src/lib/poker-near-me/dailyTournamentServing.mjs';
import { PNM_DEFAULT_TIME_ZONE, isoDateInTimeZone, minutesInTimeZone, weekdayOfIsoDate } from '../../../src/lib/poker-near-me/pnmToday.mjs';
import { fetchCommanderTournamentsForPnm } from '../../../src/lib/poker-near-me/commanderTournamentBridge.mjs';

let _supabase = null;
const dtRouteCache = new Map();
const DT_CACHE_TTL_MS = 60 * 1000;
const DT_KNOWN_CACHE_KEYS = [
    'day', 'exact_date', 'state', 'venue', 'type', 'minBuyin', 'maxBuyin',
    'game_type', 'gameType', 'minGuaranteed', 'sort', 'venue_id', 'venue_ids',
    'include_groups', 'compact', 'limit',
];
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('poker/daily-tournaments');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

function parseTime(timeStr) {
    if (!timeStr) return -1;
    const t = timeStr.trim();
    // HH:MM:SS optional AM/PM
    let m = t.match(/^(\d{1,2}):(\d{2}):\d{2}\s*([AP]M)?$/i);
    if (m) {
        let h = parseInt(m[1]), mn = parseInt(m[2]), p = (m[3] || '').toUpperCase();
        if (p === 'PM' && h !== 12) h += 12;
        if (p === 'AM' && h === 12) h = 0;
        return h * 60 + mn;
    }
    // HH:MM optional AM/PM
    m = t.match(/^(\d{1,2}):(\d{2})\s*([AP]M)?$/i);
    if (m) {
        let h = parseInt(m[1]), mn = parseInt(m[2]), p = (m[3] || '').toUpperCase();
        if (p === 'PM' && h !== 12) h += 12;
        if (p === 'AM' && h === 12) h = 0;
        return h * 60 + mn;
    }
    // Bare hour with AM/PM: "7PM", "10 AM", "1 PM"
    m = t.match(/^(\d{1,2})\s*([AP]M)$/i);
    if (m) {
        let h = parseInt(m[1]), p = m[2].toUpperCase();
        if (p === 'PM' && h !== 12) h += 12;
        if (p === 'AM' && h === 12) h = 0;
        return h * 60;
    }
    return -1;
}

async function handler(req, res) {
  try {
    // CDN cache: Dynamic response cache conditionally overriding for websocket refreshes
    if (req.method === 'GET' || req.method === 'HEAD') {
      if (req.query._rt) {
        // Break 120s Edge Cache bounds when `useVenueRealtime` is asserting live mutations
        res.setHeader('Cache-Control', 'private, no-cache, no-store, must-revalidate');
        res.setHeader('CDN-Cache-Control', 'private, no-store');
        res.setHeader('Vercel-CDN-Cache-Control', 'private, no-store');
      } else {
        // [2026-08-30 DB-load pass] 15s barely collapsed anything: the backing
        // data changes on scraper cadence (hours), while the ILIKE day-filter
        // query behind this route runs 1-4s on the DB. Two minutes fresh +
        // five minutes stale-while-revalidate keeps the page instant and cuts
        // origin hits by ~8x.
        res.setHeader('Cache-Control', 'public, s-maxage=120, stale-while-revalidate=300');
        res.setHeader('CDN-Cache-Control', 'public, s-maxage=120, stale-while-revalidate=300');
        res.setHeader('Vercel-CDN-Cache-Control', 'public, s-maxage=120, stale-while-revalidate=300');
      }
    }

    if (!applyRateLimit(req, res, LIMITS.read)) return;

      if (req.method !== 'GET' && req.method !== 'HEAD') {
          res.setHeader('Allow', 'GET, HEAD');
          res.setHeader('Cache-Control', 'private, no-store');
          return res.status(405).json({ success: false, error: 'Method not allowed' });
      }

      try {

          const scope = locationQuery(req.query);
          if (scope === false) {
              res.setHeader('Cache-Control', 'private, no-store');
              return res.status(400).json({success:false, error:'Supply valid coordinates and a positive radius.'});
          }
          const {
              day: _day,
              exact_date: _exact_date,
              state: _state,
              venue: _venue,
              type: _type,
              minBuyin: _minBuyin,
              maxBuyin: _maxBuyin,
              game_type: _game_type,
              gameType: _gameType,
              minGuaranteed: _minGuaranteed,
              sort: _sort = 'time',
              venue_id: _venue_id,
              venue_ids: _venue_ids,
              starts_after_min: _starts_after_min,
              starts_before_min: _starts_before_min,
              include_groups: _include_groups,
              compact: _compact,
              limit: _limit
          } = req.query;

          // [B1 FIX] Guard against array injection — Next.js parses ?day[]=A&day[]=B as an array.
          // Pass to ilike as [object Array] which silently breaks the filter.
          const safeStr = (v) => Array.isArray(v) ? v[0] : v;
          const includeGroupsRaw = String(safeStr(_include_groups) || '').toLowerCase();
          const includeGroups = includeGroupsRaw === '1' || includeGroupsRaw === 'true';
          const compactRaw = String(safeStr(_compact) || '').toLowerCase();
          const compactMode = compactRaw === '1' || compactRaw === 'true';
          const day = safeStr(_day);
          const exact_date = safeStr(_exact_date);
          const state = safeStr(_state);
          const venue = safeStr(_venue);
          const type = safeStr(_type);
          const minBuyin = safeStr(_minBuyin);
          const maxBuyin = safeStr(_maxBuyin);
          const game_type = safeStr(_game_type ?? _gameType);
          const minGuaranteed = safeStr(_minGuaranteed);
          const sort = safeStr(_sort) || 'time';
          const venue_id = safeStr(_venue_id);
          const venue_ids = safeStr(_venue_ids);
          const rawLimitParam = safeStr(_limit);
          const sourceWarnings = [];
          const safeStateParam = state ? state.replace(/[()'",.;%_\\]/g, '').trim().slice(0, 50) : null;
          const now = new Date();

          // WHICH DAY. exact_date is the viewer's own date and binds every venue
          // to it. Otherwise "today" (no day) and a weekday name are read per
          // venue in the venue's own zone; day=all serves every current date.
          const cleanExactDate = exact_date ? String(exact_date).trim() : null;
          const startWindow = parseStartWindow(safeStr(_starts_after_min), safeStr(_starts_before_min));
          if (startWindow.error) {
              res.setHeader('Cache-Control', 'private, no-store');
              return res.status(400).json({ success: false, error: startWindow.error });
          }
          const anchor = resolveDailyTournamentAnchor({
              day: day == null ? null : String(day),
              exactDate: cleanExactDate,
              window: startWindow.window,
          });
          if (anchor.error) {
              res.setHeader('Cache-Control', 'private, no-store');
              return res.status(400).json({ success: false, error: anchor.error });
          }
          const isSpecificDay = anchor.kind !== 'all';
          // The single date reported back (and the platform-zone reading when
          // venues differ). Per-venue dates come from candidateDates below.
          const targetDateStr = anchorDateForTimeZone(anchor, PNM_DEFAULT_TIME_ZONE, now);
          const targetDay = targetDateStr ? weekdayOfIsoDate(targetDateStr) : 'all';
          const candidateDates = candidateAnchorDates(anchor, now);
          const candidateWeekdays = candidateAnchorWeekdays(anchor, now);

          const canUseRouteCache = !scope && !req.query._rt && !startWindow.window;
          const dtCacheKey = canUseRouteCache
              ? `${candidateDates.join(',')}:${JSON.stringify(DT_KNOWN_CACHE_KEYS.filter((k) => req.query?.[k] !== undefined && req.query?.[k] !== '').map((k) => [k, req.query[k]]))}`
              : null;
          if (dtCacheKey && dtRouteCache.has(dtCacheKey)) {
              const cached = dtRouteCache.get(dtCacheKey);
              if (Math.abs(Date.now() - cached.time) < DT_CACHE_TTL_MS) {
                  if (cached.etag) {
                      res.setHeader('ETag', cached.etag);
                      res.setHeader('Vary', 'Accept-Encoding');
                      if (req.headers['if-none-match'] === cached.etag && typeof res.end === 'function') {
                          return res.status(304).end();
                      }
                  }
                  if (req.method === 'HEAD' && typeof res.end === 'function') {
                      return res.status(200).end();
                  }
                  return res.status(200).json(cached.data);
              }
              dtRouteCache.delete(dtCacheKey);
          }

          // venue_ids scopes the read to the caller's nearby rooms (Near Me Now).
          let requestedVenueIds = null;
          if (venue_ids != null && String(venue_ids).trim() !== '') {
              const parts = String(venue_ids).split(',').map(part => part.trim()).filter(Boolean);
              if (parts.length === 0 || parts.length > 300 || parts.some(part => !/^\d{1,9}$/.test(part))) {
                  res.setHeader('Cache-Control', 'private, no-store');
                  return res.status(400).json({ success: false, error: 'venue_ids must be 1 to 300 numeric venue ids' });
              }
              requestedVenueIds = [...new Set(parts.map(part => Number.parseInt(part, 10)))].filter(id => id > 0);
          }

          let stateVenueIds = safeStateParam ? [] : null;

          // Resolve state to venue IDs before the schedule query. State lives on
          // poker_venues, not venue_daily_tournaments; fetching the full national
          // schedule and filtering in JS was both slow and prone to DB timeouts.
          if (safeStateParam) {
              const stateVenueResult = await fetchAllRows(
                  () => applyListedRoomFilter(getSupabase()
                      .from('poker_venues')
                      .select('id'))
                      .eq('state', safeStateParam.toUpperCase())
                      .order('id', { ascending: true }),
              );
              if (stateVenueResult.error || stateVenueResult.truncated) {
                  res.setHeader('Cache-Control', 'private, no-store');
                  console.warn(
                      '[daily-tournaments] state venue lookup incomplete:',
                      stateVenueResult.error?.message || 'row ceiling exceeded',
                  );
                  return res.status(503).json({
                      success: false,
                      error: 'State venue lookup unavailable',
                      meta: {
                          generatedAt: new Date().toISOString(),
                          degraded: true,
                          source: 'unavailable',
                          warnings: ['state_venue_lookup_unavailable'],
                      },
                      tournaments: [],
                      byTimeSlot: { morning: [], afternoon: [], evening: [], tbd: [] },
                      stateCounts: {},
                      byState: {},
                      stats: { total: 0 },
                  });
              }
              stateVenueIds = stateVenueResult.rows
                  .map(v => Number(v.id))
                  .filter(Number.isFinite);
          }

          const defaultLimit = anchor.kind === 'all' ? 3500 : 999;
          const effectiveCompactMode = compactMode || (anchor.kind === 'all' && compactRaw !== '0' && compactRaw !== 'false');
          const rawLimit = rawLimitParam !== undefined && rawLimitParam !== '' ? parseInt(rawLimitParam, 10) : defaultLimit;
          const parsedLimit = Math.min(Math.max(Number.isFinite(rawLimit) ? rawLimit : defaultLimit, 1), 5000);
          const requestedVenueId = venue_id ? String(venue_id).trim() : null;
          const parsedVenueId = requestedVenueId && /^\d+$/.test(requestedVenueId)
              ? Number.parseInt(requestedVenueId, 10)
              : Number.NaN;
          const requestedHomeVenueId = requestedVenueId
              && /^home_game_[a-z0-9-]+$/i.test(requestedVenueId)
              ? requestedVenueId
              : null;
          if (requestedVenueId
              && !(Number.isInteger(parsedVenueId) && parsedVenueId > 0)
              && !requestedHomeVenueId) {
              res.setHeader('Cache-Control', 'private, no-store');
              return res.status(400).json({ success: false, error: 'venue_id is invalid' });
          }
          const safeVenue = venue ? venue.replace(/[,().%_\\'";]/g, '').trim().slice(0, 100) : null;
          const safeGameType = game_type && game_type !== 'all'
              ? game_type.replace(/[()'",.;%_\\]/g, '').trim().slice(0, 50)
              : null;

          // Supabase/PostgREST caps responses at 1,000 rows. Build a fresh,
          // deterministically ordered query for every page so no venue or buy-in
          // range is silently omitted from national discovery.
          const buildTournamentQuery = (rowMode = 'all') => {
              let query = getSupabase()
                  .from('venue_daily_tournaments')
                  .select(`
                      id,
                      venue_id,
                      venue_name,
                      day_of_week,
                      event_date,
                      start_time,
                      buy_in,
                      game_type,
                      format,
                      guaranteed,
                      tournament_name,
                      rebuy_addon,
                      starting_stack,
                      blind_levels,
                      level_duration_minutes,
                      late_registration,
                      structure_sheet_url,
                      parent_tournament_id,
                      source_url,
                      scrape_source,
                      scrape_html_hash,
                      scrape_batch_id,
                      last_scraped,
                      scrape_timestamp,
                      data_quality,
                      human_verified,
                      is_recurring,
                      flags,
                      is_active
                  `)
                  .eq('is_active', true)
                  .or('is_suppressed.is.null,is_suppressed.eq.false')
                  .in('data_quality', ['scraped_verified', 'scraped_inferred', 'manual_research']);

              if (stateVenueIds) {
                  query = stateVenueIds.length > 0
                      ? query.in('venue_id', stateVenueIds)
                      : query.eq('venue_id', -1);
              }
              // Concrete rows and undated templates are queried independently.
              // This keeps the exact-date predicate strict while preserving
              // the small set of fresh schedules written as templates by
              // non-daemon sources.
              //
              // A day request reads every date the anchor can mean at some US
              // venue right now (one date, or two around midnight); each row is
              // then bound to its own venue's date by qualifyDailyTournamentRows.
              if (rowMode === 'dated') {
                  query = candidateDates.length === 1
                      ? query.eq('event_date', candidateDates[0])
                      // in-list: bounded one date per US zone (US_SCHEDULE_TIME_ZONES, 8; 2 in practice)
                      : query.in('event_date', candidateDates);
              } else if (rowMode === 'recurring') {
                  const weekdayFilter = candidateWeekdays
                      .map(weekday => `day_of_week.ilike.${weekday}`)
                      .concat('day_of_week.ilike.daily')
                      .join(',');
                  query = query
                      .or('event_date.is.null,event_date.eq.1970-01-01')
                      .eq('is_recurring', true)
                      .or(weekdayFilter);
              }
              // in-list: bounded venue_ids is validated to at most 300 ids above
              if (requestedVenueIds) query = query.in('venue_id', requestedVenueIds);
              if (Number.isInteger(parsedVenueId) && parsedVenueId > 0) {
                  query = query.eq('venue_id', parsedVenueId);
              } else if (requestedHomeVenueId) {
                  query = query.eq('venue_id', -1);
              }
              if (safeVenue) query = query.ilike('venue_name', `%${safeVenue}%`);
              if (safeGameType) query = query.ilike('game_type', `%${safeGameType}%`);
              if (minGuaranteed !== undefined && minGuaranteed !== '') {
                  const parsedMinGtd = parseInt(minGuaranteed, 10);
                  if (Number.isFinite(parsedMinGtd) && parsedMinGtd >= 0) {
                      query = query.gte('guaranteed', Math.min(parsedMinGtd, 10000000));
                  }
              }
              if (minBuyin !== undefined && minBuyin !== '') {
                  const parsedMinBuyin = parseInt(minBuyin, 10);
                  if (Number.isFinite(parsedMinBuyin) && parsedMinBuyin >= 0) {
                      query = query.gte('buy_in', Math.min(parsedMinBuyin, 10000000));
                  }
              }
              if (maxBuyin !== undefined && maxBuyin !== '') {
                  const parsedMaxBuyin = parseInt(maxBuyin, 10);
                  if (Number.isFinite(parsedMaxBuyin) && parsedMaxBuyin >= 0) {
                      query = query.lte('buy_in', Math.min(parsedMaxBuyin, 10000000));
                  }
              }
              return query.order('buy_in', { ascending: true }).order('id', { ascending: true });
          };

          let scheduleResult;
          if (isSpecificDay) {
              const [datedResult, recurringResult] = await Promise.all([
                  fetchAllDailyTournamentRows(() => buildTournamentQuery('dated')),
                  fetchAllDailyTournamentRows(() => buildTournamentQuery('recurring')),
              ]);
              scheduleResult = combineDailyTournamentQueryResults({
                  dated: datedResult,
                  recurring: recurringResult,
              });
          } else {
              const allResult = await fetchAllDailyTournamentRows(
                  () => buildTournamentQuery('all'),
                  { concurrency: 4 },
              );
              scheduleResult = combineDailyTournamentQueryResults({ all: allResult });
          }
          if (scheduleResult.readErrorCount > 0) {
              res.setHeader('Cache-Control', 'private, no-store');
              return res.status(503).json({
                  success: false,
                  error: 'Daily tournament source incomplete',
                  meta: {
                      generatedAt: new Date().toISOString(),
                      degraded: true,
                      source: 'unavailable',
                      warnings: ['daily_tournament_read_incomplete'],
                      readErrorCount: scheduleResult.readErrorCount,
                      failedCohorts: scheduleResult.failedCohorts,
                      pagesFetched: scheduleResult.pagesFetched,
                  },
                  tournaments: [],
                  byTimeSlot: { morning: [], afternoon: [], evening: [], tbd: [] },
                  stateCounts: {},
                  byState: {},
                  stats: { total: 0 },
              });
          }
          const staleRecurringCount = scheduleResult.rows.filter(
              row => !isServableDailyTournamentRow(row),
          ).length;
          const freshScheduleRows = scheduleResult.rows
              .filter(row => isServableDailyTournamentRow(row));
          const unverifiedMorningCount = freshScheduleRows.filter(
              row => !isServableDailyTournamentStartTime(row),
          ).length;
          const servableScheduleRows = freshScheduleRows
              .filter(row => isServableDailyTournamentStartTime(row));
          const unsafeTextCount = servableScheduleRows.filter(row => (
              !isSafeScrapedTournamentText(row.tournament_name)
              || !isSafeScrapedTournamentText(row.venue_name)
          )).length;
          const textSafeRows = servableScheduleRows
              .filter(row => isSafeScrapedTournamentText(row.tournament_name)
                  && isSafeScrapedTournamentText(row.venue_name));

          // A row is served only when its venue is a LISTED room: active, not
          // suppressed, not retired into a canonical row, not excluded. The same
          // read gives each venue's zone (for its date) and its state and city.
          // Closed rooms kept serving their schedule (Roundtree, retired
          // 2026-11-29, still had 11 tournaments in the national feed) because
          // this read was a best-effort enrichment that never filtered.
          const dbVenueInfoById = new Map();
          const scheduleVenueIds = [...new Set(
              textSafeRows
                  .map(row => Number(row.venue_id))
                  .filter(vid => Number.isInteger(vid) && vid > 0)
          )];
          try {
              const CHUNK = 300;
              const chunkSlices = [];
              for (let i = 0; i < scheduleVenueIds.length; i += CHUNK) {
                  chunkSlices.push(scheduleVenueIds.slice(i, i + CHUNK));
              }
              const chunkResults = await Promise.all(chunkSlices.map(async (idSlice) => {
                  const { data: pvRows, error: pvError } = await applyListedRoomFilter(getSupabase()
                      .from('poker_venues')
                      .select('id, slug, state, city, timezone, venue_type, address, zip, latitude, longitude, commander_enabled, source, data_quality, logo_url, profile_photo_url'))
                      .in('id', idSlice);
                  if (pvError) throw pvError;
                  return pvRows || [];
              }));
              for (const pvRows of chunkResults) {
                  (pvRows || []).forEach(v => dbVenueInfoById.set(Number(v.id), redactPublicVenue(v)));
              }
          } catch (pvErr) {
              if (sendServiceKeyMissing(res, pvErr)) return;
              console.warn('[daily-tournaments] listed venue lookup failed:', pvErr?.message || pvErr);
              res.setHeader('Cache-Control', 'private, no-store');
              return res.status(503).json({
                  success: false,
                  error: 'Venue lookup unavailable',
                  meta: {
                      generatedAt: new Date().toISOString(),
                      degraded: true,
                      source: 'unavailable',
                      warnings: ['listed_venue_lookup_unavailable'],
                  },
                  tournaments: [],
                  byTimeSlot: { morning: [], afternoon: [], evening: [], tbd: [] },
                  stateCounts: {},
                  byState: {},
                  stats: { total: 0 },
              });
          }
          const qualified = qualifyDailyTournamentRows(textSafeRows, {
              anchor,
              venuesById: dbVenueInfoById,
              now,
              window: startWindow.window,
          });
          const dbTournaments = qualified.rows;
          const error = scheduleResult.error;
          if (scheduleResult.truncated) sourceWarnings.push('daily_tournament_scan_truncated');
          if (staleRecurringCount > 0) sourceWarnings.push('stale_recurring_schedules_suppressed');
          if (unverifiedMorningCount > 0) {
              sourceWarnings.push('unverified_morning_schedules_suppressed');
              console.warn(
                  `[daily-tournaments] Suppressed ${unverifiedMorningCount} rows without trusted morning-time evidence`,
              );
          }
          if (unsafeTextCount > 0) sourceWarnings.push('unsafe_tournament_text_suppressed');

          // [P2-C FIX] Run charity + tour queries IN PARALLEL — was sequential (2 round trips).
          // Promise.all reduces API latency by ~50ms on every page load.
          // [2026-08-14 unification] Both reads below targeted tables that are
          // permanently empty in production and have NO writers:
          //   - charity_events_schedule  (0 rows): all nine charity scrapers write
          //     charity events into venue_daily_tournaments, so they already flow
          //     through the main query above (tagged is_charity in events-calendar
          //     via poker_venues.venue_type). This dead read guaranteed the charity
          //     section was always empty while burning a round trip.
          //   - poker_tour_series_events (0 rows): dead third store for tour/series
          //     data; the real stores are tour_stop_events + poker_series, served by
          //     /api/poker/events-calendar and /api/poker/tours|series.
          // Kept as empty arrays so the response shape is unchanged.
          const dbCharityEvents = [];
          const dbToursEvents = [];

          let tournaments = [];
          let rawCount = 0;
          let dedupedCount = 0;

          if (!error && dbTournaments && dbTournaments.length > 0) {
              rawCount = dbTournaments.length;
              
              // ═══════════════════════════════════════════════════════════
              // DEDUP LAYER: one row per real tournament. Two collectors often
              // write the same event ("12:00PM" from PokerAtlas, "12:00 PM" from
              // the room's own site) and one collector can write a renamed
              // venue's schedule twice. The higher-quality row is kept
              // (scraped_verified over scraped_inferred), and a recurring row and
              // a one-off event on another date never erase each other.
              // ═══════════════════════════════════════════════════════════
              const collapsed = collapseDuplicateDailyTournaments(dbTournaments);
              const dedupedTournaments = collapsed.rows;
              dedupedCount = collapsed.removed;

              // ═══════════════════════════════════════════════════════════
              // FLIGHT CLUSTERING LAYER: Group multi-flights / recurring days
              // ═══════════════════════════════════════════════════════════
              const clusteredTournaments = [];
              const groupMap = new Map();
              
              for (const t of dedupedTournaments) {
                  let clusterKey = t.parent_tournament_id || null;
                  
                  if (!clusterKey && t.tournament_name) {
                      const name = t.tournament_name.toLowerCase();
                      const hasFlight = name.match(/\b(flight[s]?\s*[a-z0-9]+|day\s*1[a-z]?)\b/i);
                      if (hasFlight) {
                          const baseName = name.replace(/\b(flight[s]?\s*[a-z0-9]+|day\s*1[a-z]?)\b/gi, '').trim();
                          clusterKey = `heuristic_${t.venue_id}_${t.buy_in}_${baseName}`;
                      }
                  }
                  
                  if (clusterKey) {
                      if (!groupMap.has(clusterKey)) {
                          groupMap.set(clusterKey, {
                              ...t,
                              is_clustered: true,
                              flights: [t]
                          });
                      } else {
                          groupMap.get(clusterKey).flights.push(t);
                      }
                  } else {
                      clusteredTournaments.push(t);
                  }
              }
              
              for (const group of groupMap.values()) {
                  if (group.flights.length > 1) {
                      group.flights.sort((a,b) => parseTime(a.start_time) - parseTime(b.start_time));
                      clusteredTournaments.push(group);
                  } else {
                      clusteredTournaments.push(group.flights[0]); // Don't cluster singletons
                  }
              }
              
              // Enrich with venue data.
              //
              // data/tournament-venues.json only carries ~206 venues while
              // venue_daily_tournaments spans far more venues, so every tournament whose
              // venue_name was not an exact lowercase match in that file got
              // state:null — and the ?state= filter further down then deleted it.
              // State-filtered queries silently omitted venues that exist in the
              // DB, and groupByState bucketed them as 'Unknown'.
              //
              // poker_venues is now the primary source for state/city (resolved by
              // the numeric venue_id the rows already carry); the static file is
              // only a fallback for rows with no venue_id.
              const venueMap = new Map();
              tournamentVenues.venues.forEach(v => {
                  venueMap.set(v.name.toLowerCase(), v);
              });

              tournaments = clusteredTournaments.map(t => {
                  const tournamentName = decodeScrapedTournamentText(t.tournament_name);
                  const venueName = decodeScrapedTournamentText(t.venue_name);
                  if (!tournamentName || !venueName) return null;
                  const venueInfo = venueMap.get(t.venue_name?.toLowerCase()) || {};
                  const dbInfo = dbVenueInfoById.get(Number(t.venue_id)) || {};
                  return {
                      ...t,
                      venue_name: venueName,
                      tournament_name: tournamentName,
                      flights: Array.isArray(t.flights)
                          ? t.flights
                              .map(flight => {
                                  const flightName = decodeScrapedTournamentText(flight.tournament_name);
                                  return flightName ? { ...flight, tournament_name: flightName } : null;
                              })
                              .filter(Boolean)
                          : t.flights,
                      state: dbInfo.state || venueInfo.state || null,
                      city: dbInfo.city || venueInfo.city || null,
                      venue_timezone: dbInfo.timezone || null,
                      venue_address: dbInfo.address || null,
                      venue_zip: dbInfo.zip || null,
                      venueType: dbInfo.venue_type || venueInfo.type || 'Unknown',
                      pokerAtlasUrl: venueInfo.pokerAtlasUrl || t.source_url
                  };
              }).filter(Boolean);
              tournaments = tournaments.map((t) => {
                  const dbExtra = dbVenueInfoById.get(Number(t.venue_id)) || {};
                  return {
                      ...t,
                      latitude: t.latitude ?? dbExtra.latitude ?? null,
                      longitude: t.longitude ?? dbExtra.longitude ?? null,
                      venue_slug: t.venue_slug ?? dbExtra.slug ?? null,
                      commander_enabled: Boolean(t.commander_enabled || dbExtra.commander_enabled),
                      guaranteed: normalizeTournamentGuarantee(t.guaranteed, t.buy_in, t.tournament_name),
                  };
              });
          }
          if (error) {
              sourceWarnings.push(error.code === '57014' ? 'schedule_query_timeout' : 'schedule_query_unavailable');
              console.warn('[daily-tournaments] venue_daily_tournaments query error (non-fatal):', error.message);
          }

          // NOTE: charity / tour-series / home-game integration and the state+type
          // filters run REGARDLESS of whether venue_daily_tournaments returned rows.
          // They used to be nested inside the "has DB tournaments" branch, so a day
          // with zero venue tournaments dropped every charity, tour stop and home game.
          // Integrate charity events dynamically FIRST
          if (dbCharityEvents && dbCharityEvents.length > 0) {
              dbCharityEvents.forEach(c => {
                  tournaments.push({
                      id: `charity_${c.id}`,
                      venue_id: `charity_${c.id}`,
                      venue_name: c.charity_name,
                      venueType: 'Charity',
                      day_of_week: c.start_date, // Mapped for sorting/fallback
                      // No real start time is scraped for charity events — emit null (TBD)
                      // instead of an invented 12:00 PM that users read as a real time.
                      start_time: c.start_time || null,
                      buy_in: 0, // Or extract if available
                      game_type: 'NLH',
                      format: c.event_description,
                      guaranteed: 0,
                      tournament_name: c.charity_name + " Event",
                      source_url: c.source_url,
                      state: c.state,
                      city: c.location_address, // Use address as locator
                      pokerAtlasUrl: c.source_url
                  });
              });
          }
          
          // Integrate traveling tours and series events dynamically FIRST
          if (dbToursEvents && dbToursEvents.length > 0) {
              dbToursEvents.forEach(e => {
                  tournaments.push({
                      id: `tour_event_${e.id}`,
                      venue_id: `tour_event_${e.id}`,
                      venue_name: e.venue_name || e.event_name,
                      venueType: 'Tournament Series',
                      day_of_week: e.event_date,
                      // Same as charity: null means "TBD" to the frontend (parseTime -> -1).
                      start_time: e.start_time || null,
                      buy_in: e.buy_in || 0,
                      game_type: 'NLH', // General mapping
                      format: e.tour_code + " Event",
                      guaranteed: e.guaranteed || 0,
                      tournament_name: e.event_name,
                      source_url: e.source_url,
                      state: e.state,
                      city: e.location_address, // Use address as locator
                      pokerAtlasUrl: e.source_url
                  });
              });
          }

          // ═══════════════════════════════════════════════════════════
          //  PHASE 20 — HOME GAME TOURNAMENT UNION
          // ═══════════════════════════════════════════════════════════
          //
          // Dan's directive: "Home-game tournaments should surface in
          // Daily Tournaments pages."
          //
          // Uses the Phase 16B `format` column on commander_home_games
          // (values 'cash'|'tournament') and the Phase 18 activity filter
          // on commander_home_groups (last_activity_at / created_at /
          // visibility_override_until).
          //
          // STRICT RULES:
          //   1. Only format='tournament' home games surface here
          //   2. A concrete day/date request is bound to targetDateStr because
          //      home games are one-off events, not recurring templates.
          //      day=all intentionally includes every scheduled date.
          //   3. Parent group MUST be public + active + pass the 45-day
          //      activity filter. Dan's explicit clarification: "Auto-
          //      scheduled tournaments do NOT count as activity." So
          //      the group itself needs recent human engagement for
          //      its future tournaments to surface.
          //   4. status must be 'scheduled' or 'in_progress' — not
          //      'cancelled' or 'completed'
          //
          // Follows the same read-time UNION pattern Phase 19 uses for
          // /api/poker/venues (no cross-table FK writes; home groups
          // stay in their own schema island).
          try {
              const HG_INACTIVITY_DAYS = 45;
              const hgInactivityCutoff = new Date(
                  Date.now() - HG_INACTIVITY_DAYS * 24 * 60 * 60 * 1000
              ).toISOString();
              const hgNow = new Date().toISOString();

              const buildHomeGameQuery = () => {
                  let query = getSupabase()
                      .from('commander_home_games')
                      .select(`
                          id,
                          title,
                          description,
                          game_type,
                          stakes,
                          buyin_min,
                          buyin_max,
                          scheduled_date,
                          start_time,
                          max_players,
                          rsvp_yes,
                          status,
                          format,
                          neighborhood,
                          approximate_lat,
                          approximate_lng,
                          group:commander_home_groups!inner (
                              id,
                              club_code,
                              name,
                              city,
                              state,
                              latitude,
                              longitude,
                              profile_photo_url,
                              is_private,
                              is_active,
                              last_activity_at,
                              created_at,
                              visibility_override_until
                          )
                      `)
                      .eq('format', 'tournament')
                      .in('status', ['scheduled', 'confirmed', 'in_progress'])
                      .eq('group.is_private', false)
                      .eq('group.is_active', true);
                  // `day=all` means all scheduled dates. A concrete weekday or
                  // exact_date remains bound to its single resolved date.
                  if (isSpecificDay && targetDateStr) {
                      // in-list: bounded one date per US zone (US_SCHEDULE_TIME_ZONES, 8; 2 in practice)
                      query = query.in('scheduled_date', candidateDates);
                  }
                  return query.order('id', { ascending: true });
              };

              const homeGameResult = await fetchAllRows(buildHomeGameQuery);
              const dbHomeGameTourneys = homeGameResult.error || homeGameResult.truncated
                  ? []
                  : homeGameResult.rows;
              if (homeGameResult.error || homeGameResult.truncated) {
                  sourceWarnings.push('home_game_schedule_unavailable');
                  console.warn(
                      '[daily-tournaments] Home game UNION query incomplete:',
                      homeGameResult.error?.message || 'row ceiling exceeded',
                  );
              } else if (dbHomeGameTourneys && dbHomeGameTourneys.length > 0) {
                  // Apply the 45-day activity filter client-side (PostgREST
                  // won't do compound OR across the joined table reliably).
                  const cutoffMs = Date.parse(hgInactivityCutoff);
                  const nowMs    = Date.parse(hgNow);
                  const activeHomeGames = dbHomeGameTourneys.filter((hg) => {
                      const g = hg.group;
                      if (!g || g.is_private || !g.is_active) return false;
                      const lastActivityMs = g.last_activity_at ? Date.parse(g.last_activity_at) : 0;
                      const createdAtMs    = g.created_at        ? Date.parse(g.created_at)        : 0;
                      const overrideMs     = g.visibility_override_until ? Date.parse(g.visibility_override_until) : 0;
                      return lastActivityMs >= cutoffMs
                          || createdAtMs    >= cutoffMs
                          || overrideMs     >  nowMs;
                  }).filter(hg => !requestedVenueIds && matchesHomeGameTournamentFilters(hg, {
                      venueId: requestedVenueId,
                      venue: safeVenue,
                      gameType: safeGameType,
                      minBuyin,
                      maxBuyin,
                      targetDate: null,
                  }) && homeGameServesAnchor(hg, {
                      // The group's own date for this anchor, in its state's
                      // zone; a game whose date has passed is never served.
                      anchor,
                      now,
                      window: startWindow.window,
                  }));

                  // Optional state filter (applied the same way charity/
                  // tour filters are applied below — but safer to apply
                  // it at push-time here using the joined group's state).
                  // UNIFICATION (audit 2026-08-14): batch-resolve public slugs so
                  // the client can build the CANONICAL /hub/home-games/<slug>
                  // URL. Before this, the payload carried only home_group_id,
                  // and the panel deep-linked players into the HOST CONSOLE
                  // (/hub/commander/home-games/<uuid>) — an auth-walled,
                  // host-only surface — because it had nothing else to use.
                  const hgGroupIds = Array.from(new Set(
                      activeHomeGames.map((hg) => String(hg.group?.id)).filter(Boolean)
                  ));
                  const slugByGroupId = {};
                  if (hgGroupIds.length > 0) {
                      try {
                          const { data: hgPages, error: hgPagesError } = await getSupabase()
                              .from('social_pages')
                              .select('slug, linked_entity_id')
                              .eq('linked_entity_type', 'home_group')
                              .eq('is_public', true)
                              .not('slug', 'is', null)
                              .in('linked_entity_id', hgGroupIds);
                          if (hgPagesError) throw hgPagesError;
                          for (const pRow of hgPages || []) {
                              slugByGroupId[String(pRow.linked_entity_id)] = pRow.slug;
                          }
                      } catch (slugErr) {
                          sourceWarnings.push('home_game_slug_lookup_unavailable');
                          console.warn('[daily-tournaments] slug resolution (non-fatal):', slugErr?.message);
                      }
                  }

                  const filteredByState = safeStateParam
                      ? activeHomeGames.filter((hg) =>
                          (hg.group?.state || '').toUpperCase() === safeStateParam.toUpperCase()
                      )
                      : activeHomeGames;

                  filteredByState.forEach((hg) => {
                      const g = hg.group || {};
                      const groupName = decodeScrapedTournamentText(g.name || 'Home Game');
                      const tournamentName = decodeScrapedTournamentText(
                          hg.title || `${g.name || 'Home Game'} Tournament`,
                      );
                      if (!groupName || !tournamentName) return;
                      // Map buyin to the shape charity/tour events use
                      const buyIn = hg.buyin_min || 0;

                      // Only a valid stored time may become a public time.
                      // Missing or malformed source data remains null/TBD.
                      const displayStartTime = formatStoredTournamentStartTime(hg.start_time);

                      tournaments.push({
                          id:                `home_game_${hg.id}`,
                          venue_id:          `home_game_${g.id || hg.id}`,  // string, distinguishable from int venue_ids
                          venue_name:        groupName,
                          venueType:         'Home Game',
                          day_of_week:       hg.scheduled_date,
                          start_time:        displayStartTime,
                          buy_in:            buyIn,
                          game_type:         (hg.game_type || 'NLH').toUpperCase(),
                          format:            decodeScrapedTournamentText(hg.title) || 'Home Tournament',
                          guaranteed:        0,
                          tournament_name:   tournamentName,
                          source_url:        null,  // Populated by discover /home-games/{slug} on frontend
                          state:             g.state,
                          city:              g.city,
                          logo_url:          null,
                          is_home_game:      true,                           // extra UI signal
                          home_group_id:     g.id,
                          // Canonical navigation keys (audit 2026-08-14).
                          // The old comment on home_group_id claimed it was
                          // "for deep-linking to /home-games/{slug}" — it is a
                          // UUID and that route does not exist. These two are
                          // what the shared homeGameUrl() builder consumes.
                          home_group_slug:   slugByGroupId[String(g.id)] || null,
                          home_group_club_code: g.club_code || null,
                          rsvp_yes:          hg.rsvp_yes || 0,
                          max_players:       hg.max_players,
                          pokerAtlasUrl:     null,
                      });
                  });
              }
          } catch (hgIntegrationErr) {
              sourceWarnings.push('home_game_schedule_unavailable');
              console.warn('[daily-tournaments] Home game UNION failed (non-fatal):', hgIntegrationErr?.message || hgIntegrationErr);
          }
          // ═══════════════════════════════════════════════════════════
          //  END PHASE 20
          // ═══════════════════════════════════════════════════════════

          // ═══════════════════════════════════════════════════════════
          //  CLUB COMMANDER SCHEDULED TOURNAMENTS UNION
          //  Authoritative operator-created schedules from `commander_tournaments`
          //  surface live on Poker Near Me without waiting on scraper cycles and
          //  take precedence over stale scraped rows for the same slot.
          // ═══════════════════════════════════════════════════════════
          try {
              const cmdStartBase = isSpecificDay && candidateDates.length > 0
                  ? candidateDates[0]
                  : new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
              const cmdEndBase = isSpecificDay && candidateDates.length > 0
                  ? candidateDates[candidateDates.length - 1]
                  : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
              // Pad by 1 day on each edge to handle UTC vs venue-local timezone offsets
              const cmdRangeStartIso = new Date(`${cmdStartBase}T00:00:00.000Z`).getTime() - 24 * 60 * 60 * 1000;
              const cmdRangeEndIso = new Date(`${cmdEndBase}T23:59:59.999Z`).getTime() + 24 * 60 * 60 * 1000;
              const cmdVenueIdsFilter = requestedVenueIds
                  ? requestedVenueIds
                  : (requestedVenueId ? [requestedVenueId] : null);
              const cmdResult = await fetchCommanderTournamentsForPnm(getSupabase(), {
                  rangeStartIso: new Date(cmdRangeStartIso).toISOString(),
                  rangeEndIso: new Date(cmdRangeEndIso).toISOString(),
                  venueIds: cmdVenueIdsFilter,
                  state: safeStateParam || null,
                  search: safeVenue || null,
              });
              if (cmdResult.degraded) {
                  sourceWarnings.push('commander_tournaments_unavailable');
              } else if (Array.isArray(cmdResult.rows) && cmdResult.rows.length > 0) {
                  const candidateDateSet = new Set(candidateDates);
                  const parsedMinBuyinCmd = minBuyin !== undefined && minBuyin !== '' ? parseInt(minBuyin, 10) : NaN;
                  const parsedMaxBuyinCmd = maxBuyin !== undefined && maxBuyin !== '' ? parseInt(maxBuyin, 10) : NaN;
                  const filteredCmdRows = cmdResult.rows.filter((ct) => {
                      const venueToday = isoDateInTimeZone(now, ct.timezone);
                      if (venueToday && ct.event_date < venueToday) return false;
                      if (isSpecificDay && candidateDateSet.size > 0 && !candidateDateSet.has(ct.event_date)) {
                          return false;
                      }
                      if (startWindow.window) {
                          const scheduledMs = ct.scheduled_start ? Date.parse(ct.scheduled_start) : NaN;
                          if (Number.isFinite(scheduledMs)) {
                              const delta = Math.round((scheduledMs - now.getTime()) / 60000);
                              if (delta < startWindow.window.afterMin || delta > startWindow.window.beforeMin) return false;
                          } else {
                              if (venueToday && ct.event_date !== venueToday) return false;
                              const startMins = parseTime(ct.start_time);
                              const nowMins = minutesInTimeZone(now, ct.timezone);
                              if (startMins < 0 || nowMins == null) return false;
                              const delta = startMins - nowMins;
                              if (delta < startWindow.window.afterMin || delta > startWindow.window.beforeMin) return false;
                          }
                      }
                      if (Number.isFinite(parsedMinBuyinCmd) && (Number(ct.buy_in) || 0) < parsedMinBuyinCmd) return false;
                      if (Number.isFinite(parsedMaxBuyinCmd) && (Number(ct.buy_in) || 0) > parsedMaxBuyinCmd) return false;
                      if (safeGameType && safeGameType !== 'all' && !String(ct.game_type || '').toLowerCase().includes(safeGameType.toLowerCase())) {
                          return false;
                      }
                      return true;
                  });
                  if (filteredCmdRows.length > 0) {
                      const normSlotTime = (st) => {
                          const m = parseTime(st);
                          return m >= 0 ? String(m) : String(st || '').toLowerCase().trim();
                      };
                      const cmdSlotKeys = new Set(
                          filteredCmdRows.map((ct) => `${ct.venue_id}|${ct.event_date}|${normSlotTime(ct.start_time)}`)
                      );
                      // Authoritative Commander schedule supersedes scraped duplicate for the same venue+date+start_time
                      tournaments = tournaments.filter((t) => {
                          if (t.is_commander_tournament) return true;
                          const slotKey = `${t.venue_id}|${t.event_date || ''}|${normSlotTime(t.start_time)}`;
                          return !cmdSlotKeys.has(slotKey);
                      });
                      for (const ct of filteredCmdRows) {
                          tournaments.push({
                              ...ct,
                              source_url: ct.source_url ?? null,
                          });
                      }
                  }
              }
          } catch (cmdErr) {
              sourceWarnings.push('commander_tournaments_unavailable');
              console.warn('[daily-tournaments] Commander tournaments UNION failed (non-fatal):', cmdErr?.message || cmdErr);
          }

          // Filter by state if provided (Ensures Charity/Tours are caught)
          if (safeStateParam) {
              tournaments = tournaments.filter(t =>
                  t.state?.toUpperCase() === safeStateParam.toUpperCase()
              );
          }

          // Filter by venue type (normalizes card_room <-> poker_club and home_game <-> Home Game)
          if (type) {
              const normType = String(type).toLowerCase().trim();
              tournaments = tournaments.filter(t => {
                  const vt = String(t.venueType || '').toLowerCase().trim();
                  if (normType === 'card_room' || normType === 'poker_club' || normType === 'club') {
                      return vt.includes('card_room') || vt.includes('card room') || vt.includes('poker_club') || vt.includes('poker club');
                  }
                  if (normType === 'home_game' || normType === 'home_games' || normType === 'home game') {
                      return Boolean(t.is_home_game) || vt.includes('home_game') || vt.includes('home game');
                  }
                  return vt.includes(normType);
              });
          }

          // Filter by minGuaranteed post-UNION so $0-guaranteed home games are excluded
          if (minGuaranteed !== undefined && minGuaranteed !== '') {
              const parsedMinGtdPost = parseInt(minGuaranteed, 10);
              if (Number.isFinite(parsedMinGtdPost) && parsedMinGtdPost > 0) {
                  const clampedMinGtd = Math.min(parsedMinGtdPost, 10000000);
                  tournaments = tournaments.filter(t => (Number(t.guaranteed) || 0) >= clampedMinGtd);
              }
          }

          // ═══════════════════════════════════════════════════════════
          // VENUE LOGO ENRICHMENT: Reuse already-fetched chunked poker_venues rows
          // and only query any remaining uncached numeric IDs in bounded chunks.
          // ═══════════════════════════════════════════════════════════
          const logoMap = new Map();
          dbVenueInfoById.forEach((v, id) => {
              const img = safeImageUrl(v.logo_url) || null;
              if (img) logoMap.set(id, img);
          });
          const missingLogoVenueIds = [...new Set(
              tournaments
                  .map(t => t.venue_id)
                  .filter(id => id && !isNaN(Number(id)) && Number(id) > 0)
                  .map(id => Number(id))
                  .filter(id => !dbVenueInfoById.has(id))
          )];
          if (missingLogoVenueIds.length > 0) {
              try {
                  const LOGO_CHUNK = 200;
                  for (let i = 0; i < missingLogoVenueIds.length; i += LOGO_CHUNK) {
                      const { data: venueLogos, error: venueLogoError } = await getSupabase()
                          .from('poker_venues')
                          .select('id, logo_url, profile_photo_url')
                          .in('id', missingLogoVenueIds.slice(i, i + LOGO_CHUNK));
                      if (venueLogoError) throw venueLogoError;
                      (venueLogos || []).forEach(v => logoMap.set(
                          Number(v.id),
                          safeImageUrl(v.logo_url) || null,
                      ));
                  }
              } catch (logoErr) {
                  sourceWarnings.push('venue_logo_enrichment_unavailable');
                  console.warn('[daily-tournaments] Logo batch-fetch failed (non-fatal):', logoErr.message);
              }
          }
          if (logoMap.size > 0) {
              tournaments = tournaments.map(t => ({
                  ...t,
                  logo_url: logoMap.get(Number(t.venue_id)) || safeImageUrl(t.logo_url) || null,
              }));
          }

          // Scope every source before sorting, limiting, grouping, or counting.
          if (scope) tournaments = localRows(tournaments, scope, scope.radius);

          // Sort by chosen field
          if (sort === 'buyin') {
              tournaments.sort((a, b) => (a.buy_in || 0) - (b.buy_in || 0));
          } else if (sort === 'guaranteed') {
              tournaments.sort((a, b) => (b.guaranteed || 0) - (a.guaranteed || 0));
          } else {
              // Default: sort by time. parseTime returns -1 for null/TBD start
              // times (charity + tour-series rows deliberately emit null), which
              // used to float every TBD event above the 10 AM tournaments.
              // Sort them last instead.
              const timeKey = (t) => {
                  const mins = parseTime(t.start_time);
                  return mins < 0 ? Number.MAX_SAFE_INTEGER : mins;
              };
              if (anchor.kind === 'all') {
                  // On day=all, sort by date first then time-of-day so today/tomorrow's
                  // evening & nightly tournaments are never sliced off behind later days' morning events.
                  const dateKey = (t) => String(t.event_date || '9999-99-99');
                  tournaments.sort((a, b) => dateKey(a).localeCompare(dateKey(b)) || (timeKey(a) - timeKey(b)));
              } else {
                  tournaments.sort((a, b) => timeKey(a) - timeKey(b));
              }
          }

          // Apply `limit` ONCE, before the groupings are derived. Previously the
          // slice was applied only to `tournaments` while byTimeSlot / byState /
          // stats were built over the full untruncated set — the same objects
          // appeared up to three times in one (CDN-cached) body and stats.total
          // reported a number the paginating client could never reach.
          const untruncatedTotal = tournaments.length;
          const hasMore = untruncatedTotal > parsedLimit;
          tournaments = tournaments.slice(0, parsedLimit);

          // Coverage stats derived from the data actually being served, rather
          // than from constants frozen inside data/tournament-venues.json (which
          // under-reported the venue count by a third and advertised a
          // months-old refresh timestamp on a 72h scrape cycle).
          const distinctVenues = new Set(
              tournaments.map(t => (t.venue_id != null ? String(t.venue_id) : (t.venue_name || ''))).filter(Boolean)
          ).size;
          let lastUpdated = null;
          for (const t of tournaments) {
              if (t.last_scraped && (!lastUpdated || t.last_scraped > lastUpdated)) lastUpdated = t.last_scraped;
          }

          // Strip internal scraper columns and attach decision-intelligence fields
          // (fee_pct, entries_to_cover, structure_speed) before serializing.
          const sanitizedTournaments = tournaments.map(sanitizePublicTournamentRow);
          const stripEmptyCompactFields = (obj) => {
              const out = {};
              for (const [k, v] of Object.entries(obj)) {
                  if (v !== null && v !== undefined && v !== false && v !== '') out[k] = v;
              }
              return out;
          };
          const publicTournaments = effectiveCompactMode
              ? sanitizedTournaments.map((t) => stripEmptyCompactFields({
                  id: t.id,
                  venue_id: t.venue_id,
                  venue_name: t.venue_name,
                  city: t.city,
                  state: t.state,
                  day_of_week: t.day_of_week,
                  event_date: t.event_date,
                  start_time: t.start_time,
                  buy_in: t.buy_in,
                  game_type: t.game_type,
                  format: t.format,
                  guaranteed: t.guaranteed,
                  tournament_name: t.tournament_name,
                  starting_stack: t.starting_stack ?? t.starting_chips ?? null,
                  blind_levels: t.blind_levels ?? null,
                  level_duration_minutes: t.level_duration_minutes ?? null,
                  late_registration: t.late_registration ?? null,
                  rebuy_addon: t.rebuy_addon ?? null,
                  bounty_amount: t.bounty_amount ?? null,
                  structure_sheet_url: t.structure_sheet_url ?? null,
                  source_url: t.source_url ?? null,
                  structure_speed: t.structure_speed ?? null,
                  entries_to_cover: t.entries_to_cover ?? null,
                  fee_pct: t.fee_pct ?? null,
                  venueType: t.venueType && t.venueType !== 'Unknown' ? t.venueType : null,
                  timezone: t.venue_timezone ?? t.timezone ?? null,
                  commander_enabled: Boolean(t.commander_enabled),
                  is_commander_tournament: Boolean(t.is_commander_tournament),
                  commander_tournament_id: t.commander_tournament_id ?? null,
                  current_entries: t.current_entries ?? null,
                  status: t.is_commander_tournament ? (t.status ?? null) : null,
                  is_home_game: Boolean(t.is_home_game),
                  home_group_id: t.home_group_id ?? null,
                  club_code: t.home_group_club_code ?? t.club_code ?? null,
                  slug: t.home_group_slug ?? t.slug ?? null,
                  pokerAtlasUrl: t.pokerAtlasUrl ?? null,
              }))
              : sanitizedTournaments;
          // Deduplicate per-venue coordinates, logo, and slug into a compact venueMeta
          // dictionary keyed by venue_id so 3,500+ rows stay well under 2MB
          // while preserving exact venue URLs, logos, and drive-time math.
          const venueMeta = {};
          for (const t of sanitizedTournaments) {
              if (t.venue_id == null) continue;
              const key = String(t.venue_id);
              if (venueMeta[key]) continue;
              const entry = {};
              if (t.venue_slug) entry.slug = t.venue_slug;
              if (t.logo_url) entry.logo = t.logo_url;
              const latNum = t.latitude != null && t.latitude !== '' ? Number(t.latitude) : NaN;
              const lngNum = t.longitude != null && t.longitude !== '' ? Number(t.longitude) : NaN;
              if (Number.isFinite(latNum) && (latNum !== 0 || lngNum !== 0)) entry.lat = Math.round(latNum * 1e4) / 1e4;
              if (Number.isFinite(lngNum) && (latNum !== 0 || lngNum !== 0)) entry.lng = Math.round(lngNum * 1e4) / 1e4;
              if (Object.keys(entry).length > 0) venueMeta[key] = entry;
          }
          const stateCounts = countByField(publicTournaments, 'state');

          // Routine data-hygiene suppression counts stay in meta.warnings for
          // observability, but only real source failures or scan truncations
          // mark the response degraded and disable CDN caching.
          const ROUTINE_HYGIENE_WARNINGS = new Set([
              'stale_recurring_schedules_suppressed',
              'unverified_morning_schedules_suppressed',
              'unsafe_tournament_text_suppressed',
          ]);
          const hasDegradedWarning = sourceWarnings.some(w => !ROUTINE_HYGIENE_WARNINGS.has(w));
          if (scope || hasDegradedWarning) {
              res.setHeader('Cache-Control', 'private, no-store');
              res.setHeader('CDN-Cache-Control', 'private, no-store');
              res.setHeader('Vercel-CDN-Cache-Control', 'private, no-store');
          }
          const payload = {
              success: true,
              meta: {
                  generatedAt: new Date().toISOString(),
                  degraded: hasDegradedWarning,
                  compact: effectiveCompactMode,
                  source: error ? 'supplemental_sources' : 'venue_daily_tournaments',
                  warnings: sourceWarnings,
                  pagesFetched: scheduleResult.pagesFetched,
                  rowsScanned: scheduleResult.rows.length,
                  truncated: scheduleResult.truncated,
              },
              day: targetDay,
              // Which clock decided the date: the viewer's own (exact_date) or
              // each venue's own zone. `date` is the platform-zone reading.
              date: targetDateStr,
              dateBasis: anchor.kind === 'date' ? 'viewer_date' : anchor.kind === 'all' ? 'all_current_dates' : 'venue_local',
              totalVenues: distinctVenues,
              lastUpdated,
              venueMeta,
              tournaments: publicTournaments,
              stateCounts,
              // Compact state-key map by default (eliminates 3x payload triplication;
              // callers needing legacy full-object byTimeSlot/byState pass ?include_groups=1).
              byState: includeGroups && !effectiveCompactMode ? groupByState(publicTournaments) : stateCounts,
              stats: {
                  total: publicTournaments.length,
                  untruncatedTotal,
                  hasMore,
                  venueCount: new Set(publicTournaments.map(t => t.venue_name)).size,
                  avgBuyin: publicTournaments.length > 0
                      ? Math.round(publicTournaments.reduce((sum, t) => sum + (t.buy_in || 0), 0) / publicTournaments.length)
                      : 0,
                  byType: countByField(publicTournaments, 'venueType'),
                  byGameType: countByField(publicTournaments, 'game_type'),
                  dedup: {
                      raw_db_rows: rawCount,
                      duplicates_removed: dedupedCount,
                      unlisted_venue_suppressed: qualified.dropped.unlisted_venue,
                      past_date_suppressed: qualified.dropped.past_date,
                      outside_start_window: qualified.dropped.outside_window,
                      suspicious_pre10am_suppressed: unverifiedMorningCount,
                      stale_recurring_suppressed: staleRecurringCount,
                      unsafe_text_suppressed: unsafeTextCount,
                      charity_events: (dbCharityEvents || []).length,
                      tour_events: (dbToursEvents || []).length,
                  }
              }
          };
          if (includeGroups && !effectiveCompactMode) {
              payload.byTimeSlot = groupByTimeSlot(publicTournaments);
          }
          if (!hasDegradedWarning && !req.query._rt) {
              const etagHash = crypto
                  .createHash('sha256')
                  .update(JSON.stringify({
                      day: payload.day,
                      date: payload.date,
                      totalVenues: payload.totalVenues,
                      compact: effectiveCompactMode,
                      includeGroups,
                      venueMeta,
                      tournaments: publicTournaments,
                  }))
                  .digest('hex')
                  .slice(0, 24);
              const etag = `W/"dt-${etagHash}"`;
              if (dtCacheKey) {
                  if (!dtRouteCache.has(dtCacheKey) && dtRouteCache.size >= 120) {
                      const oldest = dtRouteCache.keys().next().value;
                      if (oldest !== undefined) dtRouteCache.delete(oldest);
                  }
                  dtRouteCache.set(dtCacheKey, { time: Date.now(), etag, data: payload });
              }
              res.setHeader('ETag', etag);
              res.setHeader('Vary', 'Accept-Encoding');
              if (String(req.headers?.['if-none-match'] || '').trim() === etag) {
                  return res.status(304).end();
              }
          }
          if (req.method === 'HEAD' && typeof res.end === 'function') {
              return res.status(200).end();
          }
          return res.status(200).json(payload);

      } catch (error) {
          if (sendServiceKeyMissing(res, error)) return;
          console.warn('Daily tournaments API error:', error);
          // [DT-2 FIX] Return 500 so CDN does NOT cache this error as a valid 200 response.
          // The outer catch prevents crashing — this inner catch handles query-level failures.
          res.setHeader('Cache-Control', 'private, no-store');
          return res.status(500).json({
              success: false,
              error: 'Daily tournaments query failed',
              meta: { generatedAt: new Date().toISOString(), degraded: true, source: 'unavailable', warnings: ['request_failed'] },
              tournaments: [],
              byTimeSlot: { morning: [], afternoon: [], evening: [], tbd: [] },
              stateCounts: {},
              byState: {},
              stats: { total: 0 }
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
// NOTE: generateFallbackSchedule was removed — only real scraped data is served


function groupByTimeSlot(tournaments) {
    const slots = {
        morning: [],   // Before 12pm
        afternoon: [], // 12pm - 5pm
        evening: [],   // 5pm+
        tbd: []        // No published start time
    };

    tournaments.forEach(t => {
        const time = parseTime(t.start_time);
        // parseTime returns -1 for null/unparseable times. Charity events and
        // tour-series events deliberately emit start_time:null to mean TBD, and
        // those were all being presented to the user as morning tournaments.
        if (time < 0) slots.tbd.push(t);
        else if (time < 720) slots.morning.push(t);
        else if (time < 1020) slots.afternoon.push(t);
        else slots.evening.push(t);
    });

    return slots;
}

function groupByState(tournaments) {
    const byState = {};
    tournaments.forEach(t => {
        const state = t.state || 'Unknown';
        if (!byState[state]) byState[state] = [];
        byState[state].push(t);
    });
    return byState;
}

function countByField(tournaments, field) {
    const counts = {};
    tournaments.forEach(t => {
        const value = t[field] || 'Unknown';
        counts[value] = (counts[value] || 0) + 1;
    });
    return counts;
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
