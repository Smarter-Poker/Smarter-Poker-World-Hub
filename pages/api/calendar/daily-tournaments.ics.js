/**
 * /api/calendar/daily-tournaments.ics
 * Live RFC 5545 iCalendar feed for U.S. state and city daily poker tournaments.
 */
import { plainTournamentName } from '../../../src/lib/poker-near-me/dailyTournamentData.mjs';
import {
  findUsStateByParam,
  formatVenueTypeLabel,
} from '../../../src/lib/seo/usDailyTournamentStates.mjs';
import { requireServiceRoleKey } from '../../../src/lib/server/serviceRoleKey.js';
import { createClient } from '../../../src/lib/supabaseServerClient.js';

const DAY_TO_BYDAY = {
  sunday: 'SU',
  sun: 'SU',
  monday: 'MO',
  mon: 'MO',
  tuesday: 'TU',
  tue: 'TU',
  wednesday: 'WE',
  wed: 'WE',
  thursday: 'TH',
  thu: 'TH',
  friday: 'FR',
  fri: 'FR',
  saturday: 'SA',
  sat: 'SA',
};

function escapeIcs(value) {
  return String(value || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function slugifyCity(city) {
  return String(city || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function parseTimeToHHMM(timeStr) {
  const s = String(timeStr || '').trim().toUpperCase();
  const m = s.match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?$/);
  if (!m) return { hh: '19', mm: '00' };
  let h = Number(m[1]);
  const min = Number(m[2] || 0);
  const mer = m[3];
  if (mer === 'PM' && h < 12) h += 12;
  if (mer === 'AM' && h === 12) h = 0;
  return {
    hh: String(Math.min(23, Math.max(0, h))).padStart(2, '0'),
    mm: String(Math.min(59, Math.max(0, min))).padStart(2, '0'),
  };
}

export default async function handler(req, res) {
  const stateParam = req.query?.state || 'NV';
  const citySlug = req.query?.city ? slugifyCity(req.query.city) : '';
  const stateMeta = findUsStateByParam(stateParam);

  if (!stateMeta) {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.status(404).send('Unknown U.S. state for daily tournaments calendar');
  }

  const events = [];
  let matchedCity = '';

  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
    const key = requireServiceRoleKey('pages/api/calendar/daily-tournaments.ics');
    const supabase = createClient(url, key);

    const { data: venues } = await supabase
      .from('poker_venues')
      .select('id, name, city, state, venue_type')
      .eq('is_active', true)
      .ilike('state', stateMeta.code)
      .limit(1000);

    const venueMap = new Map();
    const venueIds = [];
    for (const v of venues || []) {
      const id = Number(v.id);
      if (!Number.isInteger(id) || id <= 0) continue;
      if (citySlug && slugifyCity(v.city) !== citySlug) continue;
      if (citySlug && !matchedCity && v.city) matchedCity = v.city;
      venueIds.push(id);
      venueMap.set(id, {
        name: v.name || 'Poker Room',
        city: v.city || '',
        venueType: formatVenueTypeLabel(v.venue_type),
      });
    }

    for (let i = 0; i < venueIds.length; i += 200) {
      const { data: rows } = await supabase
        .from('venue_daily_tournaments')
        .select('id, venue_id, tournament_name, day_of_week, start_time, buy_in, guaranteed, game_type')
        .in('venue_id', venueIds.slice(i, i + 200))
        .eq('is_active', true)
        .limit(500);
      for (const r of rows || []) {
        const v = venueMap.get(Number(r.venue_id));
        if (!v) continue;
        events.push({
          id: r.id,
          venue: v.name,
          city: v.city,
          venueType: v.venueType,
          name: plainTournamentName(r.tournament_name) || `${r.game_type || 'NLH'} Daily Tournament`,
          day: String(r.day_of_week || 'Daily'),
          time: r.start_time || '7:00 PM',
          buyIn: r.buy_in ? `$${Number(r.buy_in).toLocaleString('en-US')}` : 'See Room',
          gtd: r.guaranteed ? ` ($${Number(r.guaranteed).toLocaleString('en-US')} GTD)` : '',
          game: r.game_type || 'NLH',
        });
      }
    }
  } catch {
    // Graceful empty calendar fallback
  }

  const nowStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const calTitle = matchedCity
    ? `${matchedCity}, ${stateMeta.name} Daily Poker Tournaments - Smarter.Poker`
    : `${stateMeta.name} Daily Poker Tournaments - Smarter.Poker`;
  const canonicalUrl = citySlug
    ? `https://smarter.poker/daily-tournaments/${stateMeta.slug}/${citySlug}`
    : `https://smarter.poker/daily-tournaments/${stateMeta.slug}`;

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Smarter.Poker//US Daily Poker Tournaments//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcs(calTitle)}`,
    'X-WR-TIMEZONE:America/New_York',
  ];

  const baseDate = '20261214';
  for (const ev of events.slice(0, 120)) {
    const { hh, mm } = parseTimeToHHMM(ev.time);
    const endH = String((Number(hh) + 3) % 24).padStart(2, '0');
    const byDay = DAY_TO_BYDAY[ev.day.trim().toLowerCase()];
    const rrule = byDay ? `RRULE:FREQ=WEEKLY;BYDAY=${byDay}` : 'RRULE:FREQ=DAILY';
    lines.push(
      'BEGIN:VEVENT',
      `UID:sp-dt-${stateMeta.code.toLowerCase()}-${ev.id}@smarter.poker`,
      `DTSTAMP:${nowStamp}`,
      `DTSTART:${baseDate}T${hh}${mm}00`,
      `DTEND:${baseDate}T${endH}${mm}00`,
      rrule,
      `SUMMARY:${escapeIcs(`${ev.buyIn} ${ev.name}${ev.gtd} @ ${ev.venue}`)}`,
      `LOCATION:${escapeIcs(`${ev.venue}, ${ev.city}, ${stateMeta.code}`)}`,
      `DESCRIPTION:${escapeIcs(`Game: ${ev.game} | Venue Type: ${ev.venueType} | Full live schedule: ${canonicalUrl}`)}`,
      `URL:${canonicalUrl}`,
      'END:VEVENT'
    );
  }

  lines.push('END:VCALENDAR', '');

  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `inline; filename="smarter-poker-${stateMeta.slug}${citySlug ? `-${citySlug}` : ''}-daily-tournaments.ics"`
  );
  res.setHeader('Cache-Control', 'public, max-age=1800, s-maxage=3600, stale-while-revalidate=86400');
  return res.status(200).send(lines.join('\r\n'));
}
