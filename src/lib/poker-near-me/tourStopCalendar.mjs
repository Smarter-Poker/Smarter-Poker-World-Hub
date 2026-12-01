/**
 * ONE CALENDAR FOR TOUR STOPS (2026-11-30).
 *
 * Tour pages printed a bundled 2026 stop list as the schedule: mostly past
 * stops, no year, nothing marked as over, while the database held the real
 * upcoming stops. The bundled list kept its year only in its key name
 * (stops_2026) and in a SCHEDULE_YEAR constant, so "Apr 11 - Apr 12" meant
 * 2026 forever, and the Tours page said "2026 Season" in plain text.
 *
 * Stops now carry ISO start_date and end_date (the database stops always
 * did; the bundled registry was given them), and every surface reads a stop
 * through this module:
 *
 *   tourStopRange      the stop's ISO dates; a bare "Apr 11 - Apr 12" with no
 *                      year and no ISO dates is undated, never assumed
 *   tourStopTiming     live / upcoming / past against one calendar day, the
 *                      platform's America/Chicago poker day
 *   isTourStopLive     LIVE NOW needs today inside the stop's dates AND the
 *                      stop to belong to the tour that prints the badge
 *   tourSeasonLabel    "2026 Season", "2026-2027 Season", derived from the
 *                      dates of the stops still to come
 *   tourPageSchedule   database stops first (upcoming, then past marked
 *                      past); the bundled list only when the database has
 *                      none, and then only its stops that have not ended
 */
import { getPokerCalendarDateKey, parseStopDates } from '../../utils/tourGeoUtils.js';

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const isoDay = (value) => {
  const text = String(value || '').slice(0, 10);
  if (!ISO_DAY.test(text)) return null;
  const parsed = new Date(`${text}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === text ? text : null;
};
const isoOf = (date) => (date instanceof Date && Number.isFinite(date.getTime())
  ? date.toISOString().slice(0, 10)
  : null);

/** The platform's poker calendar day (America/Chicago), YYYY-MM-DD. */
export function tourCalendarToday(now = new Date()) {
  return getPokerCalendarDateKey(now);
}

/**
 * A stop's dates as ISO days, or null when the stop cannot be dated. A dates
 * string is read only when it names its own year.
 */
export function tourStopRange(stop) {
  const start = isoDay(stop?.start_date);
  if (start) {
    const end = isoDay(stop?.end_date) || start;
    return end >= start ? { start, end } : null;
  }
  const text = String(stop?.dates || '');
  if (!/\b20\d{2}\b/.test(text)) return null;
  let parsed = null;
  try { parsed = parseStopDates(text); } catch { parsed = null; }
  const from = isoOf(parsed?.start);
  if (!from) return null;
  const to = isoOf(parsed?.end) || from;
  return to >= from ? { start: from, end: to } : null;
}

export function tourStopTiming(range, today) {
  if (!range || !ISO_DAY.test(String(today || ''))) return null;
  if (range.end < today) return 'past';
  if (range.start <= today) return 'live';
  return 'upcoming';
}

/**
 * LIVE NOW. The stop must belong to the tour asking (a stop handed to a card
 * from another tour's schedule never lights it) and today must fall inside
 * the stop's own dates.
 */
export function isTourStopLive(stop, tourCode, today) {
  const owner = String(stop?.tour || stop?.tour_code || '').trim().toUpperCase();
  const asking = String(tourCode || '').trim().toUpperCase();
  if (owner && asking && owner !== asking) return false;
  return tourStopTiming(tourStopRange(stop), today) === 'live';
}

const label = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', {
  month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
});

/** "Dec 8, 2026" or "Nov 13, 2026 - Nov 29, 2026": always with the year. */
export function formatTourStopDates(range) {
  if (!range) return null;
  return range.start === range.end ? label(range.start) : `${label(range.start)} - ${label(range.end)}`;
}

/** The season the stops still to come fall in, from their own dates. */
export function tourSeasonLabel(stops, today) {
  const years = new Set();
  for (const stop of Array.isArray(stops) ? stops : []) {
    const range = tourStopRange(stop);
    if (!range || tourStopTiming(range, today) === 'past') continue;
    years.add(Number(range.start.slice(0, 4)));
    years.add(Number(range.end.slice(0, 4)));
  }
  if (!years.size) return null;
  const sorted = [...years].sort((a, b) => a - b);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  return first === last ? `${first} Season` : `${first}-${last} Season`;
}

const compareForPage = (a, b) => {
  const rank = { live: 0, upcoming: 1, past: 2 };
  if (rank[a.timing] !== rank[b.timing]) return rank[a.timing] - rank[b.timing];
  if (a.timing === 'past') return b.end_date.localeCompare(a.end_date) || b.start_date.localeCompare(a.start_date);
  return a.start_date.localeCompare(b.start_date) || a.end_date.localeCompare(b.end_date);
};

function dated(stop, today) {
  const range = tourStopRange(stop);
  const timing = tourStopTiming(range, today);
  if (!range || !timing) return null;
  return {
    ...stop,
    start_date: range.start,
    end_date: range.end,
    dates: formatTourStopDates(range),
    timing,
  };
}

/**
 * The stops a tour page shows and where they came from.
 *
 *   database  every dated database stop: live and upcoming soonest first,
 *             then past ones, most recent first, marked timing 'past'
 *   registry  the database had none: the bundled stops that have not ended
 *   none      neither has a stop to show
 */
export function tourPageSchedule({ databaseStops = [], registryStops = [], today }) {
  const fromDatabase = (Array.isArray(databaseStops) ? databaseStops : [])
    .map((stop) => dated(stop, today)).filter(Boolean).sort(compareForPage);
  if (fromDatabase.length) return { stops: fromDatabase, source: 'database' };
  const fromRegistry = (Array.isArray(registryStops) ? registryStops : [])
    .map((stop) => dated(stop, today)).filter((stop) => stop && stop.timing !== 'past').sort(compareForPage);
  if (fromRegistry.length) return { stops: fromRegistry, source: 'registry' };
  return { stops: [], source: 'none' };
}

/** Bundled events still to come, dated with their year. Undated ones are dropped. */
export function upcomingRegistryEvents(events, today) {
  return (Array.isArray(events) ? events : [])
    .map((event) => dated(event, today))
    .filter((event) => event && event.timing !== 'past')
    .sort(compareForPage);
}
