import { calendarStart, calendarStatus, privateCalendarEntry, tournamentSelectionQuery } from './calendarSchedule.mjs';
import { weekdayOfIsoDate } from './pnmToday.mjs';
import { hasPublishedTournamentDate } from './publishedTournamentDate.mjs';

const DAY = 86400000;

// Mirror the automatic digest's allowlist. A substring like PLO in PLO8
// must not qualify an alert for high-only Omaha.
export function alertGameMatches(types, gameType) {
  const game = String(gameType || '').trim().toLowerCase();
  return !types?.length || types.some(type =>
    type.toLowerCase() === game ||
    (type === 'Stud' && ['stud8','stud hi-lo'].includes(game)) ||
    (type === 'Omaha Hi-Lo' && ['plo8','omaha 8','omaha hi/lo'].includes(game)));
}

// A weekday alone cannot establish an alert, even on a fresh raw database row.
export function alertOccurrences(row, room, now, raw = false, frequency) {
  if (!row || !Number.isFinite(now) || privateCalendarEntry(row) || privateCalendarEntry(room) ||
      calendarStatus(row) !== 'CONFIRMED' || row.is_cancelled || row.is_canceled ||
      /^(completed|expired|deleted)$/i.test(row.status || '')) return [];
  if (!hasPublishedTournamentDate(row)) return [];
  if (raw && row.is_recurring) {
    const observed = Date.parse(row.last_scraped || row.scrape_timestamp || '');
    if (!(observed >= now - 30*DAY && observed <= now)) return [];
  }
  const event = {...row,day_of_week:weekdayOfIsoDate(row.event_date)};
  const start = calendarStart(event,room);
  if (!start || start.instant <= now || start.instant > now + DAY * (frequency === 'weekly' ? 7 : 1)) return [];
  return [{event,at:start.instant}];
}

// Only an explicit click opens the calendar. This constructs an href and
// never fetches a feed while the preview is recalculating.
export function calendarLinkForMatch(event) {
  const query = tournamentSelectionQuery([event]);
  return query ? '/api/poker/calendar-feed?day=all&'+query : null;
}

export function upcomingAlertMatches(rows, rooms, now, frequency) {
  const seen = new Set();
  return rows.flatMap(row=>alertOccurrences(row,rooms.get(String(row.venue_id)),now,false,frequency))
    .sort((a,b)=>a.at-b.at).flatMap(({event,at})=>{
      const key = JSON.stringify([event.venue_id,at,event.tournament_name || event.name,event.buy_in,event.flight]);
      if (seen.has(key)) return [];
      seen.add(key);
      return [event];
    });
}
