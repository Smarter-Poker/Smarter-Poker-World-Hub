import { addDaysToIsoDate, isIsoCalendarDate, validTimeZone, venueTimeZone, weekdayOfIsoDate } from './pnmToday.mjs';
import { parseTimeToMinutes, tournamentStartInstant } from './tournamentValue.mjs';

// Subscriptions are public URLs. Never include device coordinates, street
// addresses, search history or the contents of a private game in the request.
const PUBLIC_ID = /^(?:cmd_)?(?:[1-9]\d{0,14}|[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})$/i;
const MAX_SELECTION = 40;

export function privateCalendarEntry(row) {
  return !!(row?.is_private || row?.is_home_game || row?.home_group_id || row?.address_redacted ||
    row?.is_suppressed || row?.is_active === false || /home|private/i.test([row?.venue_type,row?.venueType,row?.source].join(' ')));
}

export function cancelledEvent(row) {
  return row?.cancelled === true || row?.canceled === true || row?.flags?.cancelled === true ||
    row?.flags?.canceled === true || /^cancelled$|^canceled$/i.test(String(row?.status || '').trim());
}

export function calendarStatus(row) {
  return cancelledEvent(row) ? 'CANCELLED' : /^(?:postponed|tentative|suspended)$/i.test(String(row?.status || '')) ? 'TENTATIVE' : 'CONFIRMED';
}

export function calendarDay(raw) {
  const iso = String(raw || '').trim().split('T')[0];
  return iso !== '1970-01-01' && isIsoCalendarDate(iso) ? iso : null;
}

export function calendarZone(event, venue) {
  return validTimeZone(event?.timezone) || validTimeZone(event?.venue_timezone) ||
    venueTimeZone(venue) || venueTimeZone(event);
}

export function calendarStart(event, venue, minutes = parseTimeToMinutes(event?.start_time)) {
  const day = calendarDay(event?.event_date || event?.start_date);
  const zone = calendarZone(event, venue);
  if (!zone || !day || minutes == null) return null;
  const instant = tournamentStartInstant(zone, Date.parse(day + 'T00:00:00Z') + minutes * 60000);
  if (!Number.isFinite(instant)) return null;
  return {zone, day, instant, local: day.replaceAll('-', '') + 'T' +
    String(Math.floor(minutes / 60)).padStart(2,'0') + String(minutes % 60).padStart(2,'0') + '00'};
}

export function planEventKey(row) {
  return [row.venue_id || row.venue_name, row.event_date, row.id || row.tournament_name, row.start_time, row.buy_in].join('|');
}

export function readTournamentSelection(raw) {
  if (typeof raw !== 'string' || !raw || raw.length > 2200) return null;
  const ids = raw.split(',');
  if (ids.length > MAX_SELECTION) return null;
  const result = new Map();
  for (const value of ids) {
    const [id, day, ...extra] = value.split('~');
    if (extra.length || !PUBLIC_ID.test(id) || day !== calendarDay(day)) return null;
    if (!result.has(id)) result.set(id, new Set());
    result.get(id).add(day);
  }
  return result;
}

export function tournamentSelectionQuery(rows) {
  if (!Array.isArray(rows) || !rows.length || rows.length > MAX_SELECTION) return null;
  const venues = new Set(), ids = new Set();
  for (const row of rows) {
    const day = calendarDay(row?.event_date);
    if (!day || privateCalendarEntry(row) || !PUBLIC_ID.test(String(row.id)) ||
        !/^[1-9]\d{0,8}$/.test(String(row.venue_id))) return null;
    venues.add(row.venue_id);
    ids.add(row.id + '~' + day);
  }
  if (venues.size > 12) return null;
  return new URLSearchParams({venue_ids:[...venues].join(','),tournament_ids:[...ids].join(',')}).toString();
}

// A rescheduled dated tournament follows its authoritative ID. Recurring
// templates have no unique occurrence ID, so pin those to the chosen date.
export function calendarOccurrences(row, selection, floor, end) {
  const dates = selection?.get(String(row.id));
  if (selection && !dates) return [];
  const day = calendarDay(row.event_date);
  if (day) return [row];
  if (row.is_recurring !== true || (row.event_date && row.event_date !== '1970-01-01')) return [];
  const weekday = String(row.day_of_week || '').toLowerCase();
  const candidates = dates || Array.from({length:28}, (_, i) => addDaysToIsoDate(floor, i));
  return [...candidates].filter(date => date >= floor && (!end || date <= end) &&
    (weekday === 'daily' || weekdayOfIsoDate(date)?.toLowerCase() === weekday))
    .map(date => ({...row, id: row.id + '-' + date, event_date:date}));
}

export function calendarRevision(row) {
  const updated = Date.parse(row.updated_at || row.scrape_timestamp || '');
  if (!Number.isFinite(updated)) return [];
  const stamp = new Date(updated).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  return ['LAST-MODIFIED:' + stamp];
}

// A state download is not a prefiltered search response. Only reuse it when
// the local data can prove every requested server-side constraint.
export function offlineStateSchedule(pack, params) {
  const state = params.get('state');
  const date = calendarDay(params.get('exact_date'));
  if (!state || !date || pack?.stateCode !== state || !Array.isArray(pack.tournaments)) return null;
  for (const key of params.keys()) {
    if (!['day', 'exact_date', 'state', 'compact'].includes(key)) return null;
  }
  const tournaments = pack.tournaments.filter(row => row?.state === state && calendarDay(row.event_date) === date &&
    !privateCalendarEntry(row) && !cancelledEvent(row));
  if (!tournaments.length) return null;
  return { tournaments, stats: { total: tournaments.length, venueCount: new Set(tournaments.map(t => t.venue_id)).size } };
}
