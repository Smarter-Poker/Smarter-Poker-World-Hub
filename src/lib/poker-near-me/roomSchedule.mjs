/**
 * One schedule for a room page. The page used to print two: the dated feed, and the
 * room's own rows grouped by a day name that is sometimes a date, so January 18 came
 * before January 14 and the same tournament appeared twice.
 */
import { weekdayOfIsoDate } from './pnmToday.mjs';
import { parseTimeToMinutes } from './tournamentValue.mjs';

const WEEK = ['Daily', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const dated = (row) => {
  const iso = String(row?.event_date || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) && iso !== '1970-01-01' ? iso : null;
};
const identity = (row) => [dated(row), parseTimeToMinutes(row?.start_time) ?? row?.start_time, Number(row?.buy_in) || 0].join('|');

/** Groups in the order they happen: dated ones by date, then the weekly ones from Monday. */
export function roomScheduleGroups(rows, feed = []) {
  const known = new Map((feed || []).filter((row) => dated(row)).map((row) => [identity(row), row]));
  const groups = new Map();
  for (const source of rows || []) {
    const iso = dated(source);
    const match = iso ? known.get(identity(source)) : null;
    const row = { ...source, ...(match ? { id: match.id, tournament_name: source.tournament_name || match.tournament_name } : {}),
      day_of_week: iso ? weekdayOfIsoDate(iso) : source.day_of_week || 'Unknown' };
    const key = iso || row.day_of_week;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  const order = (key) => (/^\d{4}/.test(key) ? key : `9999-${String(WEEK.indexOf(key) < 0 ? 99 : WEEK.indexOf(key)).padStart(2, '0')}`);
  return Object.fromEntries([...groups].sort(([a], [b]) => order(a).localeCompare(order(b)))
    .map(([key, list]) => [key, list.sort((a, b) => (parseTimeToMinutes(a.start_time) ?? 9999) - (parseTimeToMinutes(b.start_time) ?? 9999))]));
}

/** Feed rows the room's own schedule does not already show, soonest first. */
export function feedOnlyRows(groups, feed = []) {
  const shown = new Set(Object.values(groups || {}).flat().map(identity));
  return (feed || []).filter((row) => !dated(row) || !shown.has(identity(row)))
    .sort((a, b) => String(dated(a) || '9999').localeCompare(String(dated(b) || '9999')) || (parseTimeToMinutes(a.start_time) ?? 9999) - (parseTimeToMinutes(b.start_time) ?? 9999));
}
