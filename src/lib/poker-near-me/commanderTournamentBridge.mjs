/**
 * Club Commander Scheduled Tournaments → Poker Near Me Live Bridge
 * ════════════════════════════════════════════════════════════════
 * Reads authoritative scheduled/active tournaments from `commander_tournaments`
 * (created/updated/cancelled by Club Commander casinos, clubs, and charities)
 * and maps them into the canonical Poker Near Me tournament shape so they appear
 * live in /api/poker/daily-tournaments, /api/poker/events-calendar,
 * /api/poker/calendar-feed, and /hub/venues/[id] without waiting on scrapes.
 */

import { isListedRoom } from './listedRooms.mjs';
import { scheduleTimeZoneForVenue, validTimeZone } from './pnmToday.mjs';

export const SERVABLE_COMMANDER_TOURNAMENT_STATUSES = Object.freeze([
  'scheduled',
  'registering',
  'registration',
  'running',
  'paused',
  'break',
  'hand_for_hand',
  'final_table',
]);

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/**
 * Convert an ISO timestamp (e.g. commander_tournaments.scheduled_start) into
 * venue-local { event_date, day_of_week, start_time } strings.
 */
export function formatCommanderStartInZone(isoString, timeZone) {
  if (!isoString) return null;
  const d = new Date(isoString);
  if (!Number.isFinite(d.getTime())) return null;
  const tz = validTimeZone(timeZone) || 'America/Chicago';
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'long',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).formatToParts(d);
    const get = (type) => parts.find((p) => p.type === type)?.value || '';
    const year = get('year');
    const month = get('month');
    const day = get('day');
    const weekday = get('weekday');
    const hour = get('hour');
    const minute = get('minute');
    const dayPeriod = (get('dayPeriod') || '').toUpperCase();
    if (!year || !month || !day) return null;
    return {
      event_date: `${year}-${month}-${day}`,
      day_of_week: DAY_NAMES.includes(weekday) ? weekday : null,
      start_time: hour && minute && dayPeriod ? `${hour}:${minute} ${dayPeriod}` : null,
    };
  } catch {
    return {
      event_date: d.toISOString().slice(0, 10),
      day_of_week: DAY_NAMES[d.getUTCDay()],
      start_time: null,
    };
  }
}

/**
 * Map a raw `commander_tournaments` row + its listed `poker_venues` record into
 * the canonical Poker Near Me tournament shape.
 * Marks `human_verified: true` and `scrape_source: 'club_commander'` so
 * operator-authored Commander schedules take precedence over scraped duplicates.
 */
export function mapCommanderTournamentRow(row, venue) {
  if (!row || !venue) return null;
  if (row.broadcast_to_smarter === false) return null;
  if (row.settings && (row.settings.test_batch != null || row.settings.is_test_data === true)) return null;
  const status = String(row.status || 'scheduled').toLowerCase();
  if (!SERVABLE_COMMANDER_TOURNAMENT_STATUSES.includes(status)) return null;

  const tz = scheduleTimeZoneForVenue(venue);
  const local = formatCommanderStartInZone(row.scheduled_start, tz);
  if (!local || !local.event_date) return null;

  const hasBuyinAmt = row.buyin_amount !== null && row.buyin_amount !== undefined && row.buyin_amount !== '';
  const buyinAmt = hasBuyinAmt ? Number(row.buyin_amount) : NaN;
  const buyinFee = Number(row.buyin_fee || 0);
  const totalBuyin = Number.isFinite(buyinAmt) && buyinAmt >= 0
    ? Math.round(buyinAmt + (Number.isFinite(buyinFee) && buyinFee > 0 ? buyinFee : 0))
    : null;
  const guaranteed = Number(row.guaranteed_pool || 0);
  const startingStack = Number(row.starting_chips || 0);
  const bountyAmount = Number(row.bounty_amount || 0);
  const feePct = totalBuyin && totalBuyin > 0 && buyinFee > 0
    ? Math.round((buyinFee / totalBuyin) * 1000) / 10
    : null;

  const gameType = String(row.variant || row.game_type || 'NLH').trim() || 'NLH';
  const format = row.tournament_type
    ? String(row.tournament_type).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
    : null;

  return {
    id: `cmd_${row.id}`,
    commander_tournament_id: row.id,
    venue_id: venue.id,
    venue_name: venue.name,
    venue_slug: venue.slug || null,
    city: venue.city || null,
    state: venue.state || null,
    latitude: venue.latitude ?? null,
    longitude: venue.longitude ?? null,
    logo_url: venue.logo_url || venue.profile_photo_url || null,
    venueType: venue.venue_type || 'poker_club',
    timezone: tz,
    venue_timezone: tz,
    commander_enabled: true,
    is_commander_tournament: true,
    is_home_game: false,
    day_of_week: local.day_of_week,
    event_date: local.event_date,
    start_time: local.start_time,
    scheduled_start: row.scheduled_start || null,
    tournament_name: String(row.name || `${totalBuyin ? `$${totalBuyin} ` : ''}${gameType} Tournament`).trim(),
    buy_in: totalBuyin,
    game_type: gameType,
    format,
    guaranteed: Number.isFinite(guaranteed) && guaranteed > 0 ? Math.round(guaranteed) : null,
    starting_stack: Number.isFinite(startingStack) && startingStack > 0 ? Math.round(startingStack) : null,
    level_duration_minutes: Number(row.level_duration_minutes || 0) > 0 ? Number(row.level_duration_minutes) : null,
    late_registration: row.late_registration_levels ? `Lvl ${row.late_registration_levels}` : (row.late_registration || null),
    bounty_amount: Number.isFinite(bountyAmount) && bountyAmount > 0 ? Math.round(bountyAmount) : null,
    fee_pct: feePct,
    status,
    current_entries: Number(row.current_entries || 0) > 0 ? Number(row.current_entries) : null,
    source_url: `https://smarter.poker/hub/venues/${encodeURIComponent(String(venue.id))}`,
    scrape_source: 'club_commander',
    data_quality: 'manual_research',
    human_verified: true,
    scrape_timestamp: row.updated_at || row.created_at || null,
  };
}

/**
 * Fetch live/scheduled Club Commander tournaments within [rangeStartIso, rangeEndIso]
 * for listed Poker Near Me venues (casinos, clubs, charities).
 */
export async function fetchCommanderTournamentsForPnm(supabase, {
  rangeStartIso,
  rangeEndIso,
  venueIds = null,
  state = null,
  search = null,
  limit = 500,
} = {}) {
  if (!supabase || typeof supabase.from !== 'function') {
    return { rows: [], degraded: false };
  }
  try {
    const baseSelect = 'id, venue_id, name, tournament_type, variant, scheduled_start, buyin_amount, buyin_fee, guaranteed_pool, starting_chips, bounty_amount, late_registration_levels, status, current_entries, broadcast_to_smarter, settings, created_at, updated_at';
    const rowLimit = Math.min(Math.max(Number(limit) || 500, 1), 1000);
    const buildTournamentQuery = (venueIdChunk = null) => {
      let q = supabase
        .from('commander_tournaments')
        .select(baseSelect)
        .or('broadcast_to_smarter.is.null,broadcast_to_smarter.eq.true')
        // in-list: bounded static constant SERVABLE_COMMANDER_TOURNAMENT_STATUSES (8 entries)
        .in('status', SERVABLE_COMMANDER_TOURNAMENT_STATUSES)
        .not('scheduled_start', 'is', null)
        .order('scheduled_start', { ascending: true })
        .limit(rowLimit);
      if (rangeStartIso) q = q.gte('scheduled_start', rangeStartIso);
      if (rangeEndIso) q = q.lte('scheduled_start', rangeEndIso);
      if (venueIdChunk) {
        // in-list: bounded chunk of <= 100 numeric venue IDs
        q = q.in('venue_id', venueIdChunk);
      }
      return q;
    };

    let tRows = [];
    if (Array.isArray(venueIds) && venueIds.length > 0) {
      const numericIds = [...new Set(venueIds.map((v) => Number(v)).filter((n) => Number.isFinite(n) && n > 0))];
      if (numericIds.length === 0) return { rows: [], degraded: false };
      for (let i = 0; i < numericIds.length; i += 100) {
        const { data: chunkData, error: chunkErr } = await buildTournamentQuery(numericIds.slice(i, i + 100));
        if (chunkErr) {
          console.warn('[commanderTournamentBridge] commander_tournaments query error:', chunkErr.message);
          return { rows: [], degraded: true };
        }
        if (Array.isArray(chunkData)) tRows.push(...chunkData);
      }
    } else {
      const { data, error: tErr } = await buildTournamentQuery(null);
      if (tErr) {
        console.warn('[commanderTournamentBridge] commander_tournaments query error:', tErr.message);
        return { rows: [], degraded: true };
      }
      tRows = Array.isArray(data) ? data : [];
    }
    if (tRows.length === 0) {
      return { rows: [], degraded: false };
    }

    const distinctVenueIds = [...new Set(tRows.map((r) => Number(r.venue_id)).filter((n) => Number.isFinite(n) && n > 0))];
    if (distinctVenueIds.length === 0) return { rows: [], degraded: false };

    const vRows = [];
    for (let i = 0; i < distinctVenueIds.length; i += 200) {
      let vq = supabase
        .from('poker_venues')
        .select('id, name, slug, city, state, latitude, longitude, logo_url, profile_photo_url, venue_type, timezone, commander_enabled, is_active, is_suppressed, canonical_venue_id, source, data_quality')
        // in-list: bounded chunk of <= 200 distinct venue IDs
        .in('id', distinctVenueIds.slice(i, i + 200))
        .eq('is_active', true);

      if (state && typeof state === 'string' && state.trim().length === 2) {
        vq = vq.eq('state', state.trim().toUpperCase());
      }

      const { data: vChunk, error: vErr } = await vq;
      if (vErr) {
        console.warn('[commanderTournamentBridge] poker_venues join error:', vErr.message);
        return { rows: [], degraded: true };
      }
      if (Array.isArray(vChunk)) vRows.push(...vChunk);
    }

    const venueById = new Map();
    for (const v of vRows) {
      if (isListedRoom(v)) venueById.set(Number(v.id), v);
    }

    const searchNeedle = search && typeof search === 'string' ? search.trim().toLowerCase() : '';
    const mapped = [];
    for (const r of tRows) {
      const venue = venueById.get(Number(r.venue_id));
      if (!venue) continue;
      const item = mapCommanderTournamentRow(r, venue);
      if (!item) continue;
      if (searchNeedle) {
        const hay = `${item.tournament_name || ''} ${item.venue_name || ''} ${item.city || ''}`.toLowerCase();
        if (!hay.includes(searchNeedle)) continue;
      }
      mapped.push(item);
    }
    return { rows: mapped, degraded: false };
  } catch (err) {
    console.warn('[commanderTournamentBridge] unexpected error:', err?.message || err);
    return { rows: [], degraded: true };
  }
}
