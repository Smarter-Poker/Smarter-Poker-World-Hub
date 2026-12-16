/**
 * API: GET /api/poker/calendar-feed
 *
 * Live subscribable RFC 5545 (.ics) poker tournament calendar feed for:
 *   - A single venue:     /api/poker/calendar-feed?venue_id=1828
 *   - A trip / watchlist: /api/poker/calendar-feed?venue_ids=1828,2499&start=2026-12-01&end=2026-12-15
 *   - A series itinerary: /api/poker/calendar-feed?series_ids=468&event_ids=1,2
 *   - A state / day feed: /api/poker/calendar-feed?state=NV&day=today
 *
 * Apple Calendar, Google Calendar, and Outlook can subscribe directly to this
 * URL so schedule updates stay automatically synchronized.
 */
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import crypto from 'node:crypto';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit } from '../../../src/lib/apiRateLimit';
import { cleanIcsText } from '../../../src/lib/poker-near-me/calendarExport.mjs';
import { readVenueTournamentRows, qualifyVenueTournamentRows } from '../../../src/lib/poker-near-me/dailyTournamentData.mjs';
import { parseTimeToMinutes } from '../../../src/lib/poker-near-me/tournamentValue.mjs';
import { fromPokerSeriesRouteId, toPokerSeriesRouteId } from '../../../src/lib/poker-near-me/seriesRouteIdentity.mjs';
import { fetchCommanderTournamentsForPnm } from '../../../src/lib/poker-near-me/commanderTournamentBridge.mjs';

let _sb = null;
function getSupabase() {
  if (!_sb) {
    _sb = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      requireServiceRoleKey('poker/calendar-feed'),
    );
  }
  return _sb;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_VENUE_IDS = 12;
const MAX_EVENTS = 120;

function formatIcsLocalDateTime(isoDate, minutesOfDay) {
  const ymd = String(isoDate).replace(/-/g, '');
  const hh = String(Math.floor(minutesOfDay / 60) % 24).padStart(2, '0');
  const mm = String(minutesOfDay % 60).padStart(2, '0');
  return `${ymd}T${hh}${mm}00`;
}

function addMinutesToYmd(isoDate, startMinutes, deltaMinutes) {
  const total = startMinutes + deltaMinutes;
  const dayOverflow = Math.floor(total / 1440);
  const rem = ((total % 1440) + 1440) % 1440;
  if (dayOverflow === 0) return formatIcsLocalDateTime(isoDate, rem);
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + dayOverflow));
  const nextYmd = `${dt.getUTCFullYear()}${String(dt.getUTCMonth() + 1).padStart(2, '0')}${String(dt.getUTCDate()).padStart(2, '0')}`;
  const hh = String(Math.floor(rem / 60)).padStart(2, '0');
  const mm = String(rem % 60).padStart(2, '0');
  return `${nextYmd}T${hh}${mm}00`;
}

export function buildVenueTournamentsIcs({ calendarName, venuesById, tournaments, generatedAt = new Date() }) {
  const dtstamp = generatedAt.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Smarter.Poker//Poker Near Me Calendar Feed//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${cleanIcsText(calendarName || 'Smarter.Poker Schedule')}`,
    'X-WR-CALDESC:Live poker tournament schedule from Smarter.Poker Poker Near Me',
    'REFRESH-INTERVAL;VALUE=DURATION:PT6H',
    'X-PUBLISHED-TTL:PT6H',
  ];

  const rows = (tournaments || []).slice(0, MAX_EVENTS);
  for (const t of rows) {
    const eventDate = t.event_date ? String(t.event_date).slice(0, 10) : null;
    if (!eventDate || !ISO_DATE_RE.test(eventDate)) continue;
    const venue = venuesById.get(Number(t.venue_id)) || {};
    const tz = venue.timezone || 'America/Chicago';
    const startMin = parseTimeToMinutes(t.start_time);
    const titleParts = [
      t.buy_in ? `$${Number(t.buy_in).toLocaleString('en-US')}` : null,
      t.tournament_name || t.game_type || 'Daily Tournament',
      t.guaranteed ? `($${Number(t.guaranteed).toLocaleString('en-US')} GTD)` : null,
    ].filter(Boolean);
    const summary = `${venue.name || t.venue_name || 'Poker Room'} - ${titleParts.join(' ')}`;
    const location = [venue.name || t.venue_name, venue.address, venue.city, venue.state].filter(Boolean).join(', ');
    const cmdTournamentId = t.commander_tournament_id ? encodeURIComponent(String(t.commander_tournament_id)) : null;
    const cmdRegisterUrl = cmdTournamentId
      ? `https://smarter.poker/hub/commander/tournament/${cmdTournamentId}/register`
      : null;
    const cmdClockUrl = cmdTournamentId
      ? `https://smarter.poker/hub/commander/tournament/${cmdTournamentId}/clock`
      : null;
    const blindsText = t.blind_levels || (t.level_duration_minutes ? `${t.level_duration_minutes} min` : null);
    const descParts = [
      venue.name ? `Room: ${venue.name}` : null,
      t.buy_in ? `Buy-In: $${Number(t.buy_in).toLocaleString('en-US')}` : null,
      t.guaranteed ? `Guaranteed: $${Number(t.guaranteed).toLocaleString('en-US')}` : null,
      t.starting_stack ? `Starting Stack: ${t.starting_stack}` : null,
      blindsText ? `Blinds: ${blindsText}` : null,
      t.late_registration ? `Late Reg: ${t.late_registration}` : null,
      cmdRegisterUrl ? `Register: ${cmdRegisterUrl}` : null,
      cmdClockUrl ? `Live Clock: ${cmdClockUrl}` : null,
      t.series_id
        ? `Details: https://smarter.poker/hub/series/${encodeURIComponent(String(t.series_id))}`
        : `Details: https://smarter.poker/hub/venues/${encodeURIComponent(String(t.venue_id || ''))}`,
    ].filter(Boolean);

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:pnm-vdt-${t.id || `${t.venue_id}-${eventDate}-${startMin ?? 0}`}@smarter.poker`);
    lines.push(`DTSTAMP:${dtstamp}`);
    if (startMin != null) {
      lines.push(`DTSTART;TZID=${tz}:${formatIcsLocalDateTime(eventDate, startMin)}`);
      lines.push(`DTEND;TZID=${tz}:${addMinutesToYmd(eventDate, startMin, 240)}`);
    } else {
      const ymd = eventDate.replace(/-/g, '');
      lines.push(`DTSTART;VALUE=DATE:${ymd}`);
      lines.push(`DTEND;VALUE=DATE:${nextIsoDayCompact(eventDate)}`);
    }
    lines.push(`SUMMARY:${cleanIcsText(summary)}`);
    if (location) lines.push(`LOCATION:${cleanIcsText(location)}`);
    lines.push(`DESCRIPTION:${cleanIcsText(descParts.join('\n'))}`);
    if (cmdRegisterUrl) lines.push(`URL:${cmdRegisterUrl}`);
    else if (t.series_id) lines.push(`URL:https://smarter.poker/hub/series/${encodeURIComponent(String(t.series_id))}`);
    else if (t.venue_id) lines.push(`URL:https://smarter.poker/hub/venues/${encodeURIComponent(String(t.venue_id))}`);
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return `${lines.map(foldIcsLine).join('\r\n')}\r\n`;
}

/**
 * RFC 5545 §3.1: Content lines MUST NOT exceed 75 octets (UTF-8 bytes).
 * Fold long lines with CRLF + single SPACE without splitting multi-byte chars.
 */
export function foldIcsLine(line) {
  const str = String(line || '');
  if (Buffer.byteLength(str, 'utf8') <= 75) return str;
  const out = [];
  let current = '';
  let currentBytes = 0;
  let maxBytes = 75;
  for (const ch of str) {
    const chBytes = Buffer.byteLength(ch, 'utf8');
    if (currentBytes + chBytes > maxBytes && current.length > 0) {
      out.push(current);
      current = ` ${ch}`;
      currentBytes = 1 + chBytes;
      maxBytes = 75;
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }
  if (current.length > 0) out.push(current);
  return out.join('\r\n');
}

function isRealIsoDate(raw) {
  if (!ISO_DATE_RE.test(raw)) return false;
  const [y, m, d] = raw.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function nextIsoDayCompact(ymdDash) {
  const [y, m, d] = ymdDash.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + 1));
  return `${dt.getUTCFullYear()}${String(dt.getUTCMonth() + 1).padStart(2, '0')}${String(dt.getUTCDate()).padStart(2, '0')}`;
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, { max: 40, windowMs: 60_000, keyPrefix: 'pnm-calendar-feed' })) {
    return;
  }

  const rawVenueId = Array.isArray(req.query.venue_id) ? req.query.venue_id[0] : req.query.venue_id;
  const rawVenueIds = Array.isArray(req.query.venue_ids) ? req.query.venue_ids[0] : req.query.venue_ids;
  const rawSeriesIds = Array.isArray(req.query.series_ids) ? req.query.series_ids[0] : req.query.series_ids;
  const rawEventIds = Array.isArray(req.query.event_ids) ? req.query.event_ids[0] : req.query.event_ids;
  const rawState = Array.isArray(req.query.state) ? req.query.state[0] : req.query.state;
  const rawDay = Array.isArray(req.query.day) ? req.query.day[0] : req.query.day;
  const rawStart = Array.isArray(req.query.start) ? req.query.start[0] : req.query.start;
  const rawEnd = Array.isArray(req.query.end) ? req.query.end[0] : req.query.end;

  const idTokens = [
    ...(rawVenueId ? [String(rawVenueId)] : []),
    ...(rawVenueIds ? String(rawVenueIds).split(',') : []),
  ]
    .map((s) => s.trim())
    .filter(Boolean);

  const seriesTokens = rawSeriesIds
    ? String(rawSeriesIds).split(',').map((s) => s.trim()).filter(Boolean)
    : [];

  const stateToken = rawState ? String(rawState).trim().toUpperCase() : '';
  const dayToken = rawDay ? String(rawDay).trim().toLowerCase() : '';

  const eventFilterSet = rawEventIds
    ? new Set(String(rawEventIds).split(',').map((s) => s.trim()).filter(Boolean).slice(0, 80))
    : null;

  const hasVenueMode = idTokens.length > 0;
  const hasSeriesMode = !hasVenueMode && seriesTokens.length > 0;
  const hasStateOrDayMode = !hasVenueMode && !hasSeriesMode && (Boolean(stateToken) || Boolean(dayToken));

  if (!hasVenueMode && !hasSeriesMode && !hasStateOrDayMode) {
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(400).json({
      success: false,
      error: `Provide 1 to ${MAX_VENUE_IDS} numeric venue_id or venue_ids values, series_ids, state, or day`,
    });
  }
  if (stateToken && !/^[A-Z]{2}$/.test(stateToken)) {
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(400).json({
      success: false,
      error: 'state must be a 2-letter US state code',
    });
  }
  const VALID_DAYS = new Set(['all', 'today', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'daily']);
  if (dayToken && !VALID_DAYS.has(dayToken)) {
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(400).json({
      success: false,
      error: 'day must be all, today, daily, or a weekday name',
    });
  }
  if (hasVenueMode && (idTokens.length > MAX_VENUE_IDS || idTokens.some((t) => !/^\d{1,9}$/.test(t)))) {
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(400).json({
      success: false,
      error: `Provide 1 to ${MAX_VENUE_IDS} numeric venue_id or venue_ids values`,
    });
  }
  if (hasSeriesMode && (seriesTokens.length > 6 || seriesTokens.some((t) => !/^\d{1,9}$/.test(t)))) {
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(400).json({
      success: false,
      error: 'Provide 1 to 6 numeric series_ids values',
    });
  }
  if (rawStart && !isRealIsoDate(String(rawStart).trim())) {
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(400).json({ success: false, error: 'start must be a valid YYYY-MM-DD date' });
  }
  if (rawEnd && !isRealIsoDate(String(rawEnd).trim())) {
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(400).json({ success: false, error: 'end must be a valid YYYY-MM-DD date' });
  }
  const startDate = rawStart ? String(rawStart).trim() : '';
  const endDate = rawEnd ? String(rawEnd).trim() : '';
  if (startDate && endDate && startDate > endDate) {
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(400).json({ success: false, error: 'start must be on or before end' });
  }

  if (hasSeriesMode) {
    const seriesIds = [...new Set(seriesTokens.map((t) => Number.parseInt(t, 10)))].filter((n) => n > 0).slice(0, 6);
    try {
      const sb = getSupabase();
      const tsIds = [];
      const psIds = [];
      for (const routeId of seriesIds) {
        const decoded = fromPokerSeriesRouteId(routeId);
        if (decoded !== null) {
          psIds.push(decoded);
        } else {
          tsIds.push(routeId);
        }
      }

      const [tsRes, psRes] = await Promise.all([
        tsIds.length > 0
          ? sb
              .from('tournament_series')
              .select('id, series_uid, name, short_name, venue_name, city, state, start_date, end_date, is_suppressed')
              // in-list: bounded max 6 series IDs
              .in('id', tsIds.slice(0, 6))
          : Promise.resolve({ data: [], error: null }),
        psIds.length > 0
          ? sb
              .from('poker_series')
              .select('id, series_uid, series_name, venue_name, city, state, start_date, end_date, is_suppressed')
              // in-list: bounded max 6 series IDs
              .in('id', psIds.slice(0, 6))
          : Promise.resolve({ data: [], error: null }),
      ]);
      if (tsRes.error) throw tsRes.error;
      if (psRes.error) throw psRes.error;

      const foundTsIds = new Set((tsRes.data || []).map((r) => Number(r.id)));
      const fallbackPsIds = tsIds.filter((id) => !foundTsIds.has(id)).slice(0, 6);
      let fallbackPsRows = [];
      if (fallbackPsIds.length > 0) {
        const fbRes = await sb
          .from('poker_series')
          .select('id, series_uid, series_name, venue_name, city, state, start_date, end_date, is_suppressed')
          // in-list: bounded max 6 fallback series IDs
          .in('id', fallbackPsIds.slice(0, 6));
        if (fbRes.error) throw fbRes.error;
        fallbackPsRows = fbRes.data || [];
      }

      const combinedRows = [
        ...(tsRes.data || []).map((s) => ({ ...s, route_id: s.id, series_name: s.name || s.short_name || 'Poker Series' })),
        ...(psRes.data || []).map((s) => ({ ...s, route_id: toPokerSeriesRouteId(s.id), series_name: s.series_name || 'Poker Series' })),
        ...fallbackPsRows.map((s) => ({ ...s, route_id: toPokerSeriesRouteId(s.id), series_name: s.series_name || 'Poker Series' })),
      ];
      const activeSeries = combinedRows.filter((s) => !s.is_suppressed);
      if (activeSeries.length === 0) {
        res.setHeader('Cache-Control', 'private, no-store');
        return res.status(404).json({ success: false, error: 'No active series found' });
      }
      const seriesUids = [...new Set(activeSeries.map((s) => s.series_uid).filter(Boolean))].slice(0, 6);
      let rawEvts = [];
      if (seriesUids.length > 0) {
        const { data: evRows, error: evErr } = await sb
          .from('poker_events')
          .select('id, event_number, event_name, start_date, start_time, buy_in, guarantee, game_type, series_uid, venue_name')
          // in-list: bounded max 6 series UIDs
          .in('series_uid', seriesUids.slice(0, 6))
          .order('start_date', { ascending: true })
          .limit(300);
        if (evErr) throw evErr;
        rawEvts = Array.isArray(evRows) ? evRows : [];
      }
      const seriesByUid = new Map(activeSeries.map((s) => [String(s.series_uid), s]));
      const venuesById = new Map();
      let normalized = rawEvts
        .filter((ev) => {
          if (!eventFilterSet || eventFilterSet.size === 0) return true;
          const idMatch = ev.id != null && eventFilterSet.has(String(ev.id));
          const numMatch = ev.event_number != null && eventFilterSet.has(String(ev.event_number));
          return idMatch || numMatch;
        })
        .map((ev, idx) => {
          const parent = seriesByUid.get(String(ev.series_uid)) || activeSeries[0];
          const parentRouteId = parent.route_id ?? parent.id;
          const synthVenueId = Number(parentRouteId) || (idx + 1);
          const st = String(parent.state || '').trim().toUpperCase();
          const seriesTz = ['NV', 'CA', 'WA', 'OR'].includes(st)
            ? 'America/Los_Angeles'
            : ['CO', 'AZ', 'UT', 'NM', 'MT', 'WY', 'ID'].includes(st)
              ? 'America/Denver'
              : ['TX', 'IL', 'MN', 'MO', 'OK', 'LA', 'WI', 'IA', 'KS', 'NE', 'AR', 'AL', 'MS', 'TN'].includes(st)
                ? 'America/Chicago'
                : 'America/New_York';
          if (!venuesById.has(synthVenueId)) {
            venuesById.set(synthVenueId, {
              id: synthVenueId,
              name: ev.venue_name || parent.venue_name || parent.series_name || 'Poker Series',
              city: parent.city || '',
              state: parent.state || '',
              timezone: seriesTz,
            });
          }
          return {
            id: ev.id || `series-${parentRouteId}-${ev.event_number || idx}`,
            venue_id: synthVenueId,
            series_id: parentRouteId,
            event_date: ev.start_date ? String(ev.start_date).slice(0, 10) : (parent.start_date ? String(parent.start_date).slice(0, 10) : null),
            start_time: ev.start_time || null,
            buy_in: ev.buy_in ?? null,
            guaranteed: ev.guarantee ?? null,
            game_type: ev.game_type || 'NLH',
            tournament_name: ev.event_name || `${parent.series_name} Event ${ev.event_number || idx + 1}`,
          };
        })
        .filter((ev) => {
          if (!ev.event_date) return false;
          if (startDate && ev.event_date < startDate) return false;
          if (endDate && ev.event_date > endDate) return false;
          return true;
        });

      // If individual events aren't published yet for a requested series, emit its parent festival entry
      if (normalized.length === 0 && rawEvts.length === 0 && (!eventFilterSet || eventFilterSet.size === 0)) {
        normalized = activeSeries
          .filter((s) => {
            if (!s.start_date) return false;
            const d = String(s.start_date).slice(0, 10);
            if (startDate && d < startDate) return false;
            if (endDate && d > endDate) return false;
            return true;
          })
          .map((parent, idx) => {
            const parentRouteId = parent.route_id ?? parent.id;
            const synthVenueId = Number(parentRouteId) || (idx + 1);
            const st = String(parent.state || '').trim().toUpperCase();
            const seriesTz = ['NV', 'CA', 'WA', 'OR'].includes(st)
              ? 'America/Los_Angeles'
              : ['CO', 'AZ', 'UT', 'NM', 'MT', 'WY', 'ID'].includes(st)
                ? 'America/Denver'
                : ['TX', 'IL', 'MN', 'MO', 'OK', 'LA', 'WI', 'IA', 'KS', 'NE', 'AR', 'AL', 'MS', 'TN'].includes(st)
                  ? 'America/Chicago'
                  : 'America/New_York';
            if (!venuesById.has(synthVenueId)) {
              venuesById.set(synthVenueId, {
                id: synthVenueId,
                name: parent.venue_name || parent.series_name || 'Poker Series',
                city: parent.city || '',
                state: parent.state || '',
                timezone: seriesTz,
              });
            }
            return {
              id: `series-parent-${parentRouteId}`,
              venue_id: synthVenueId,
              series_id: parentRouteId,
              event_date: String(parent.start_date).slice(0, 10),
              start_time: null,
              buy_in: null,
              guaranteed: null,
              game_type: 'NLH',
              tournament_name: parent.series_name,
            };
          });
      }

      const calName = activeSeries.length === 1
        ? `${activeSeries[0].series_name} Itinerary`
        : `Smarter.Poker Series Itinerary (${activeSeries.length} Series)`;
      const etagHash = crypto
        .createHash('sha256')
        .update(JSON.stringify({
          calName,
          seriesIds,
          eventFilter: eventFilterSet ? [...eventFilterSet].sort() : null,
          events: normalized.slice(0, MAX_EVENTS).map((t) => [t.id, t.event_date, t.start_time, t.buy_in, t.guaranteed, t.tournament_name]),
        }))
        .digest('hex')
        .slice(0, 24);
      const etag = `W/"cal-s-${etagHash}"`;
      res.setHeader('ETag', etag);
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Cache-Control', 'public, s-maxage=1800, stale-while-revalidate=7200');
      if (req.headers['if-none-match'] === etag) {
        return res.status(304).end();
      }
      res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
      res.setHeader('Content-Disposition', 'inline; filename="smarter-poker-itinerary.ics"');
      if (req.method === 'HEAD') return res.status(200).end();
      const ics = buildVenueTournamentsIcs({ calendarName: calName, venuesById, tournaments: normalized });
      return res.status(200).send(ics);
    } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      console.warn('[calendar-feed] Series itinerary error:', err?.message || err);
      res.setHeader('Cache-Control', 'private, no-store');
      return res.status(503).json({ success: false, error: 'Calendar feed temporarily unavailable' });
    }
  }

  const venueIds = [...new Set(idTokens.map((t) => Number.parseInt(t, 10)))].filter((n) => n > 0).slice(0, MAX_VENUE_IDS);
  try {
    const sb = getSupabase();
    let activeVenues = [];
    if (hasStateOrDayMode) {
      let stateQuery = sb
        .from('poker_venues')
        .select('id, name, address, city, state, timezone, is_active, is_suppressed, has_tournaments')
        .eq('is_active', true)
        .or('is_suppressed.is.null,is_suppressed.eq.false')
        .is('canonical_venue_id', null)
        .or('has_tournaments.eq.true,commander_enabled.eq.true');
      if (stateToken) {
        stateQuery = stateQuery.eq('state', stateToken);
      }
      const { data: stateVenues, error: svErr } = await stateQuery
        .order('id', { ascending: true })
        .limit(50);
      if (svErr) throw svErr;
      activeVenues = (stateVenues || []).filter((v) => v.is_active !== false && !v.is_suppressed);
      if (activeVenues.length === 0) {
        res.setHeader('Cache-Control', 'private, no-store');
        return res.status(404).json({ success: false, error: 'No active tournament venues found for that filter' });
      }
    } else {
      const { data: venues, error: vErr } = await sb
        .from('poker_venues')
        .select('id, name, address, city, state, timezone, is_active, is_suppressed')
        // in-list: bounded max MAX_VENUE_IDS (12) venue IDs
        .in('id', venueIds.slice(0, MAX_VENUE_IDS));
      if (vErr) throw vErr;

      activeVenues = (venues || []).filter((v) => v.is_active !== false && !v.is_suppressed);
      if (activeVenues.length === 0) {
        res.setHeader('Cache-Control', 'private, no-store');
        return res.status(404).json({ success: false, error: 'No active venues found' });
      }
    }
    const venuesById = new Map(activeVenues.map((v) => [Number(v.id), v]));
    const activeIds = activeVenues.map((v) => Number(v.id));

    const todayIso = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
    const startBound = rawStart ? String(rawStart).trim() : todayIso;
    const endBound = rawEnd ? String(rawEnd).trim() : null;
    const weekdayName = dayToken && dayToken !== 'all' && dayToken !== 'today' ? dayToken : null;

    const [{ rows, error: tErr }, cmdResult] = await Promise.all([
      readVenueTournamentRows(sb, activeIds),
      fetchCommanderTournamentsForPnm(sb, {
        rangeStartIso: new Date(Date.parse(`${startBound}T00:00:00.000Z`) - 24 * 60 * 60 * 1000).toISOString(),
        rangeEndIso: endBound
          ? new Date(Date.parse(`${endBound}T23:59:59.999Z`) + 24 * 60 * 60 * 1000).toISOString()
          : undefined,
        venueIds: activeIds,
      }),
    ]);
    if (tErr) throw tErr;

    const filterByCalendarBounds = (t) => {
      const d = t.event_date ? String(t.event_date).slice(0, 10) : null;
      if (!d) return false;
      if (d < startBound) return false;
      if (endBound && d > endBound) return false;
      if (dayToken === 'today' && d !== todayIso) return false;
      if (weekdayName) {
        const dow = String(t.day_of_week || '').trim().toLowerCase();
        if (dow && dow !== 'daily' && dow !== weekdayName) return false;
      }
      return true;
    };

    const cmdSlotTimeKey = (st) => {
      const mins = parseTimeToMinutes(st);
      return mins != null ? String(mins) : String(st || '').toLowerCase().trim();
    };
    const cmdQualified = (!cmdResult?.degraded && Array.isArray(cmdResult?.rows))
      ? cmdResult.rows.filter(filterByCalendarBounds)
      : [];
    const cmdSlotKeys = new Set(
      cmdQualified.map((ct) => `${ct.venue_id}|${ct.event_date}|${cmdSlotTimeKey(ct.start_time)}`)
    );

    const qualified = [
      ...qualifyVenueTournamentRows(rows || []).filter((t) => {
        if (!filterByCalendarBounds(t)) return false;
        const d = String(t.event_date || '').slice(0, 10);
        return !cmdSlotKeys.has(`${t.venue_id}|${d}|${cmdSlotTimeKey(t.start_time)}`);
      }),
      ...cmdQualified,
    ];

    qualified.sort((a, b) => {
      const dateCmp = String(a.event_date || '').localeCompare(String(b.event_date || ''));
      if (dateCmp !== 0) return dateCmp;
      const ma = parseTimeToMinutes(a.start_time);
      const mb = parseTimeToMinutes(b.start_time);
      if (ma != null && mb != null) return ma - mb;
      if (ma != null) return -1;
      if (mb != null) return 1;
      return String(a.start_time || '').localeCompare(String(b.start_time || ''));
    });

    const calName = hasStateOrDayMode
      ? (stateToken
        ? `Smarter.Poker ${stateToken} Daily Tournaments`
        : 'Smarter.Poker Featured Daily Tournaments')
      : (activeVenues.length === 1
        ? `${activeVenues[0].name} Poker Schedule`
        : `Smarter.Poker Trip Schedule (${activeVenues.length} Rooms)`);
    const etagHash = crypto
      .createHash('sha256')
      .update(JSON.stringify({
        calName,
        stateToken: stateToken || null,
        dayToken: dayToken || null,
        startBound,
        endBound,
        ids: activeIds,
        events: qualified.slice(0, MAX_EVENTS).map((t) => [
          t.id,
          t.event_date,
          t.start_time,
          t.buy_in,
          t.guaranteed,
          t.tournament_name,
          t.commander_tournament_id || null,
          t.late_registration || null,
        ]),
      }))
      .digest('hex')
      .slice(0, 24);
    const etag = `W/"cal-${etagHash}"`;
    res.setHeader('Vary', 'Accept-Encoding');
    if (cmdResult?.degraded) {
      res.setHeader('Cache-Control', 'private, no-store');
    } else {
      res.setHeader('ETag', etag);
      res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=7200');
      if (req.headers['if-none-match'] === etag) {
        return res.status(304).end();
      }
    }

    const ics = buildVenueTournamentsIcs({ calendarName: calName, venuesById, tournaments: qualified });

    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', 'inline; filename="smarter-poker-schedule.ics"');
    if (req.method === 'HEAD' && typeof res.end === 'function') {
      return res.status(200).end();
    }
    return res.status(200).send(ics);
  } catch (err) {
    if (sendServiceKeyMissing(res, err)) return;
    console.warn('[calendar-feed] Error:', err?.message || err);
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(503).json({ success: false, error: 'Calendar feed temporarily unavailable' });
  }
}
