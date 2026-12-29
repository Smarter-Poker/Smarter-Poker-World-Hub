import { calendarDay, calendarStart, calendarStatus, privateCalendarEntry, tournamentSelectionQuery } from './calendarSchedule.mjs';
import { addDaysToIsoDate, weekdayOfIsoDate, venueTodayIso } from './pnmToday.mjs';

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

// Both preview surfaces use a real occurrence, never the viewer's weekday.
// The daily feed resolves recurring dates. Only the raw database reader should
// generate occurrences, and only from a recently observed recurring schedule.
export function alertOccurrences(row, room, now, raw = false) {
  if (!row || !Number.isFinite(now) || privateCalendarEntry(row) || privateCalendarEntry(room) ||
      calendarStatus(row) !== 'CONFIRMED' || row.is_cancelled || row.is_canceled ||
      /^(completed|expired|deleted)$/i.test(row.status || '')) return [];
  const date = calendarDay(row.event_date);
  if (raw && (row.is_recurring || row.flags?.pnm_recurring_projection || (Array.isArray(row.flags) && row.flags.includes('pnm_recurring_projection')) || !date)) {
    const observed = Date.parse(row.last_scraped || row.scrape_timestamp || '');
    if (!(observed >= now - 30*DAY && observed <= now)) return [];
  }
  let dates = [date];
  if (!date) {
    if (!raw || !row.is_recurring || (row.event_date && row.event_date !== '1970-01-01')) return [];
    const today = venueTodayIso({...room,timezone:row.timezone || room?.timezone},new Date(now));
    const token = String(row.day_of_week || '').trim().toLowerCase();
    dates = [today,addDaysToIsoDate(today,1),addDaysToIsoDate(today,2)].filter(day=>{
      const name = weekdayOfIsoDate(day)?.toLowerCase();
      return token === 'daily' || token === name || token === name?.slice(0,3);
    });
  }
  return dates.flatMap(day=>{
    const event = {...row,event_date:day,day_of_week:weekdayOfIsoDate(day)};
    const start = calendarStart(event,room);
    if (!start || start.instant <= now || start.instant > now + DAY) return [];
    return [{event,at:start.instant}];
  });
}

// Only an explicit click opens the calendar. This constructs an href and
// never fetches a feed while the preview is recalculating.
export function calendarLinkForMatch(event) {
  const query = tournamentSelectionQuery([event]);
  return query ? '/api/poker/calendar-feed?day=all&'+query : null;
}

export function upcomingAlertMatches(rows, rooms, now) {
  const seen = new Set();
  return rows.flatMap(row=>alertOccurrences(row,rooms.get(String(row.venue_id)),now))
    .sort((a,b)=>a.at-b.at).flatMap(({event,at})=>{
      const key = JSON.stringify([event.venue_id,at,event.tournament_name || event.name,event.buy_in,event.flight]);
      if (seen.has(key)) return [];
      seen.add(key);
      return [event];
    });
}
