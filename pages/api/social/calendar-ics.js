/**
 * RFC 5545 .ics Calendar Export API for Commander Home Games & Charity Tournaments.
 *
 * GET /api/social/calendar-ics?type=home_game&id=<uuid>
 * GET /api/social/calendar-ics?type=tournament&id=<uuid>
 * GET /api/social/calendar-ics?title=...&date=YYYY-MM-DD&time=19:00&city=...&state=...
 *
 * TIME: a home game's stored date and time are the room's own wall clock, so
 * they become an instant only through the room's zone. A listing sent by title
 * has no zone: its time is written as a floating time (no Z), which a calendar
 * shows exactly as printed. A wall clock is never stamped as UTC, and an event
 * without a real date is refused, never given an invented one.
 *
 * A home_game id may be a game or a group; a group means its next game. No
 * upcoming game, or a cancelled or draft one, is a 404.
 *
 * PRIVACY: Never leaks private/unapproved home-game street addresses or gate codes!
 * Home games ALWAYS emit "City, State (Contact The Host Directly For The Address)"
 * in the ICS LOCATION field.
 */
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { isGroupPubliclyVisible } from '../../../src/lib/home-games/locationUtils.js';
import { gameStart } from '../../../src/lib/home-games/playerSchedule.mjs';
import { readNextHomeGames, publicCalendarPage } from '../../../src/lib/home-games/publicScheduleServer.mjs';

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
    const key = requireServiceRoleKey('social/calendar-ics');
    _supabase = createClient(url, key);
  }
  return _supabase;
}

export function escapeIcsText(value) {
  return String(value || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

export function formatIcsUtcStamp(dateObj) {
  const d = dateObj instanceof Date && !Number.isNaN(dateObj.getTime()) ? dateObj : new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return (
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}` +
    `T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
  );
}

export function buildIcsDocument({
  uid,
  title,
  description = '',
  location = '',
  startDate,
  floating = false,
  durationHours = 4,
  url = 'https://smarter.poker',
  now = new Date(),
}) {
  if (!(startDate instanceof Date) || Number.isNaN(startDate.getTime())) throw new Error('Calendar Event Has No Start');
  const start = startDate;
  // A floating time carries its wall clock in the UTC fields and drops the Z.
  const stamp = (d) => (floating ? formatIcsUtcStamp(d).slice(0, -1) : formatIcsUtcStamp(d));
  const end = new Date(start.getTime() + Math.max(1, Number(durationHours) || 4) * 60 * 60 * 1000);

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Smarter.Poker//Club Commander Calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${escapeIcsText(uid || `sp-${Date.now()}@smarter.poker`)}`,
    `DTSTAMP:${formatIcsUtcStamp(now)}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${escapeIcsText(title || 'Smarter.Poker Live Event')}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    `LOCATION:${escapeIcsText(location)}`,
    `URL:${escapeIcsText(url)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return `${lines.join('\r\n')}\r\n`;
}

// A listing's printed date and time, held in the UTC fields for a floating stamp.
function parseWallClock(dateStr, timeStr) {
  if (!dateStr) return null;
  const isoDay = String(dateStr).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDay)) {
    return null;
  }
  const timeMatch = String(timeStr || '19:00').match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap]m)?/i);
  let hour = timeMatch ? Math.min(23, parseInt(timeMatch[1], 10)) : 19;
  if (timeMatch?.[3]) hour = (hour % 12) + (timeMatch[3].toLowerCase() === 'pm' ? 12 : 0);
  const hh = String(hour).padStart(2, '0');
  const mm = timeMatch ? String(Math.min(59, parseInt(timeMatch[2], 10))).padStart(2, '0') : '00';
  const d = new Date(`${isoDay}T${hh}:${mm}:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  try {
    if (req.method !== 'GET') {
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }
    if (!applyRateLimit(req, res, LIMITS.read)) return;

    const safeQ = (v) => (v ? (Array.isArray(v) ? String(v[0]) : typeof v === 'object' ? '' : String(v)) : '');
    const type = safeQ(req.query.type).toLowerCase();
    const id = safeQ(req.query.id).trim();

    let eventTitle = safeQ(req.query.title).trim().slice(0, 140);
    let eventDesc = safeQ(req.query.description).trim().slice(0, 500);
    let eventLocation = '';
    let startDate = null;
    let floating = false;
    let eventUrl = 'https://smarter.poker/hub/poker-near-me/lobby';
    let uid = `sp-event-${id || Date.now()}@smarter.poker`;
    let filename = 'smarter-poker-event.ics';

    if (type === 'home_game' && id) {
      const sb = getSupabase();
      const { data: event, error: eventError } = await sb
        .from('commander_home_games')
        .select('id, group_id, title, scheduled_date, start_time, timezone, game_type, stakes, status')
        .eq('id', id)
        .maybeSingle();
      if (eventError && eventError.code !== '22P02') throw eventError; // 22P02: not an id at all

      // A home-group card links with the group's own id.
      const { data: grp, error: groupError } = await sb
        .from('commander_home_groups')
        .select('id, name, city, state, timezone, is_active, is_private, default_game_type, default_stakes, inactivity_hidden_sent_at')
        .eq('id', event ? event.group_id : id)
        .maybeSingle();
      if (groupError && groupError.code !== '22P02') throw groupError;

      if (!grp || grp.is_active !== true || grp.is_private !== false || !isGroupPubliclyVisible(grp)) {
        return res.status(404).json({ success: false, error: 'Public home game not found' });
      }
      // A saved calendar URL cannot outlive the host's publication decision.
      const publication = await publicCalendarPage(sb, grp.id);
      if (!publication.listed) {
        return res.status(404).json({ success: false, error: 'Public home game not found' });
      }
      const hg = event || (await readNextHomeGames(sb, [grp], { select: 'title, game_type, stakes' })).get(String(grp.id));
      const startsAt = hg && ['scheduled', 'confirmed'].includes(hg.status)
        ? gameStart(hg, grp.timezone) : null;
      if (startsAt == null) {
        return res.status(404).json({ success: false, error: 'No Scheduled Game To Add To A Calendar' });
      }

      const stakes = hg.stakes || grp.default_stakes || '';
      const gameType = (hg.game_type || grp.default_game_type || 'NLH').toUpperCase();
      eventTitle = hg.title || `${grp.name} - ${gameType} ${stakes}`.trim();
      const cityState = [grp.city, grp.state].filter(Boolean).join(', ');
      // Privacy shield: NEVER emit street address or gate code in a public .ics export
      eventLocation = cityState
        ? `${cityState} (Contact The Host Directly For The Address)`
        : 'Contact The Host Directly For The Address';
      eventDesc = `Commander Home Game hosted by ${grp.name}. Stakes: ${stakes || 'TBD'} (${gameType}). Contact the host directly for the address.`;
      startDate = new Date(startsAt);
      eventUrl = publication.slug
        ? `https://smarter.poker/hub/home-games/${encodeURIComponent(publication.slug)}`
        : `https://smarter.poker/hub/commander/home-games/${encodeURIComponent(grp.id)}`;
      uid = `sp-homegame-${hg.id}@smarter.poker`;
      filename = `home-game-${String(grp.id).slice(0, 8)}.ics`;
    } else if (type === 'tournament' && id) {
      const sb = getSupabase();
      const { data: tourney } = await sb
        .from('commander_tournaments')
        .select('id, venue_id, name, tournament_type, buyin_amount, scheduled_start, status, guaranteed_pool')
        .eq('id', id)
        .maybeSingle();

      if (!tourney || !tourney.scheduled_start || tourney.status === 'cancelled') {
        return res.status(404).json({ success: false, error: 'Tournament not found' });
      }
      let venue = null;
      if (tourney.venue_id) {
        const { data: vRow } = await sb
          .from('poker_venues')
          .select('id, name, city, state, venue_type, is_active, is_suppressed, retired_at, commander_enabled')
          .eq('id', tourney.venue_id)
          .maybeSingle();
        if (
          vRow &&
          (vRow.is_active === false ||
            vRow.is_suppressed === true ||
            vRow.retired_at != null ||
            vRow.commander_enabled === false)
        ) {
          return res.status(404).json({ success: false, error: 'Tournament not found' });
        }
        venue = vRow;
      }
      const place = [venue?.name, venue?.city, venue?.state].filter(Boolean).join(', ');
      eventTitle = tourney.name || 'Poker Tournament';
      eventLocation = venue?.venue_type === 'home_game'
        ? `${[venue.city, venue.state].filter(Boolean).join(', ')} (Contact The Host Directly For The Address)`
        : (place || 'Poker Room');
      const buyinTxt = tourney.buyin_amount ? `Buy-In: $${tourney.buyin_amount}. ` : '';
      const gtdTxt = tourney.guaranteed_pool ? `Guaranteed: $${Number(tourney.guaranteed_pool).toLocaleString()}. ` : '';
      eventDesc = `${buyinTxt}${gtdTxt}Listed on Smarter.Poker.`;
      startDate = new Date(tourney.scheduled_start);
      eventUrl = venue?.id
        ? `https://smarter.poker/hub/venues/${encodeURIComponent(String(venue.id))}`
        : 'https://smarter.poker/hub/poker-near-me/lobby';
      uid = `sp-tournament-${tourney.id}@smarter.poker`;
      filename = `tournament-${String(tourney.id).slice(0, 8)}.ics`;
    } else {
      startDate = parseWallClock(safeQ(req.query.date), safeQ(req.query.time));
      floating = true;
      if (!startDate) return res.status(400).json({ success: false, error: 'A Calendar Event Needs A Date' });
      const city = safeQ(req.query.city).trim().slice(0, 80);
      const state = safeQ(req.query.state).trim().slice(0, 32);
      const isHomeGame = type === 'home_game' || safeQ(req.query.home_game) === 'true';
      const cityState = [city, state].filter(Boolean).join(', ');
      eventLocation = isHomeGame
        ? (cityState ? `${cityState} (Contact The Host Directly For The Address)` : 'Contact The Host Directly For The Address')
        : (cityState || safeQ(req.query.venue).trim().slice(0, 120) || 'Smarter.Poker');
      if (!eventTitle) eventTitle = 'Smarter.Poker Live Poker Event';
      if (!eventDesc) eventDesc = 'Scheduled poker event via Smarter.Poker.';
    }

    const ics = buildIcsDocument({
      uid,
      title: eventTitle,
      description: eventDesc,
      location: eventLocation,
      startDate,
      floating,
      url: eventUrl,
    });

    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.status(200).send(ics);
  } catch (err) {
    if (sendServiceKeyMissing(res, err)) return;
    try { reportApiError(err, req); } catch (_e) { /* non-fatal */ }
    console.warn('[calendar-ics] Error:', err?.message || err);
    if (!res.headersSent) {
      return res.status(500).json({ success: false, error: 'Could not generate calendar file' });
    }
  }
}
