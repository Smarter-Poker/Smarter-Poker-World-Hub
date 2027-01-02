/**
 * The days a poker room's usual hours are most often wrong. Our hours are weekly, so on these
 * the page says to call, whatever they say. Calendar days are the room's own.
 */
import { isoDateInTimeZone, PNM_DEFAULT_TIME_ZONE } from './pnmToday.mjs';

const FIXED = { '01-01': "New Year's Day", '07-04': 'Independence Day', '12-24': 'Christmas Eve', '12-25': 'Christmas Day', '12-31': "New Year's Eve" };

/** Western Easter, by the anonymous Gregorian method. */
function easter(year) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return `${String(Math.floor(n / 31)).padStart(2, '0')}-${String((n % 31) + 1).padStart(2, '0')}`;
}

/** The holiday a 'YYYY-MM-DD' falls on, or null. */
export function holidayName(isoDate) {
  const [year, month, day] = String(isoDate || '').split('-').map(Number);
  if (!year || !month || !day) return null;
  const key = String(isoDate).slice(5, 10);
  if (FIXED[key]) return FIXED[key];
  if (key === easter(year)) return 'Easter';
  // The fourth Thursday of November.
  if (month === 11 && day >= 22 && day <= 28 && new Date(Date.UTC(year, 10, day)).getUTCDay() === 4) return 'Thanksgiving';
  return null;
}

/** Today's holiday where the room is, unless somebody confirmed its hours that very day. */
export function holidayAt(room, now = new Date()) {
  const zone = room?.timezone || PNM_DEFAULT_TIME_ZONE;
  const today = isoDateInTimeZone(now, zone);
  const name = holidayName(today);
  const checked = Date.parse(room?.last_verified_at || '');
  return name && !(Number.isFinite(checked) && isoDateInTimeZone(new Date(checked), zone) === today) ? name : null;
}
