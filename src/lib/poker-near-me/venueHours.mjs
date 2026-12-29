/**
 * WHICH STORED HOURS A VENUE PAGE MAY PRINT (2026-12-01).
 *
 * poker_venues has hours, hours_weekday and hours_weekend and no record of
 * where any of them came from. A read of production on 2026-12-01 found two
 * values that are bulk defaults, not observations:
 *
 *   - hours_weekday '10:00am - 2:00am' with hours_weekend '10:00am - 4:00am'
 *     on 122 poker clubs in fifteen states, identically;
 *   - hours_weekday '24/7' with no weekend value on 197 rooms (165 casinos
 *     and 32 clubs, Texas Card House Austin among them, which is not open
 *     around the clock).
 *
 * Printing those would tell a player a room is open when we do not know it.
 * They, and any span too short to be a poker room's day (under three hours,
 * such as '12pm - 12:30pm'), are treated as unknown. Everything else is the
 * room's stored listing and is printed as stored, labelled by which column it
 * came from. No hours are ever invented: unknown prints "Not Listed".
 *
 * Pure: no imports.
 */

export const BULK_DEFAULT_HOURS = Object.freeze([
  { weekday: '10:00am - 2:00am', weekend: '10:00am - 4:00am' },
  { weekday: '24/7', weekend: null },
]);
export const MIN_OPEN_HOURS = 3;
const MAX_LENGTH = 80;

function clean(value) {
  if (value == null) return null;
  const text = String(value).replace(/\s+/g, ' ').trim();
  return text && text.length <= MAX_LENGTH ? text : null;
}

function toMinutes(hour, minute, period) {
  let h = Number(hour) % 12;
  if (/p/i.test(period)) h += 12;
  return h * 60 + Number(minute || 0);
}

/** Minutes a simple "h[:mm]am - h[:mm]pm" span is open, or null if not that shape. */
export function spanMinutes(text) {
  const m = String(text || '').match(/^(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m\.?\s*(?:-|\u2013|to)\s*(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m\.?$/i);
  if (!m) return null;
  const open = toMinutes(m[1], m[2], m[3]);
  const close = toMinutes(m[4], m[5], m[6]);
  const span = (close - open + 1440) % 1440;
  return span;
}

function plausible(text) {
  if (!text) return false;
  const span = spanMinutes(text);
  return span === null || span >= MIN_OPEN_HOURS * 60;
}

/**
 * @returns {{ rows: { label: string, value: string }[] } | null}
 */
export function reliableVenueHours(venue) {
  const weekday = clean(venue?.hours_weekday);
  const weekend = clean(venue?.hours_weekend);
  const general = clean(venue?.hours);
  const isDefault = BULK_DEFAULT_HOURS.some((d) => d.weekday === weekday && d.weekend === weekend);
  const rows = [];
  if (general && plausible(general)) rows.push({ label: 'Hours', value: general });
  if (!isDefault) {
    if (weekday && plausible(weekday)) rows.push({ label: weekend ? 'Weekdays' : 'Listed Hours', value: weekday });
    if (weekend && plausible(weekend)) rows.push({ label: 'Weekends', value: weekend });
  }
  return rows.length ? { rows } : null;
}

/** Only advertise nonstop play when every part of the week is covered.
 * A single weekday or weekend field never establishes a seven-day schedule.
 */
export function hasContinuousHours(venue) {
  const rows = reliableVenueHours(venue)?.rows;
  if (!rows) return false;
  const allDay = /^(?:(?:open\s+)?24\s*(?:\/\s*7|hours?(?:\s+a\s+day)?)|mo-su 00:00-24:00)$/i;
  const supplied = [venue.hours, venue.hours_weekday, venue.hours_weekend]
    .filter(value => String(value ?? '').trim());
  if (!supplied.every(value => allDay.test(clean(value)))) return false;
  return rows.some(row => row.label === 'Hours') ||
    (rows.some(row => row.label === 'Weekdays') && rows.some(row => row.label === 'Weekends'));
}

export function formatVenueHours(venue) {
  const rows = reliableVenueHours(venue)?.rows;
  if (!rows) return '';
  if (hasContinuousHours(venue)) return 'Listed As Open 24 Hours';
  return rows.map(({ label, value }) =>
    label === 'Hours' ? value : (label === 'Listed Hours' ? 'Weekdays' : label) + ' ' + value
  ).join(', ');
}
