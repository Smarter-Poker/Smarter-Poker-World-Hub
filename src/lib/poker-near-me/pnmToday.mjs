/**
 * ONE "TODAY" FOR POKER NEAR ME (2026-11-29).
 *
 * Poker Near Me used four different clocks to decide what "today" is:
 *   - the daily-tournaments API and the events calendar: New York's clock,
 *     for every viewer and every venue, so after 9 PM Pacific a West Coast
 *     player asking for "today" was served tomorrow's schedule;
 *   - the series API: Central time;
 *   - home-games discover: the UTC date shifted twelve hours west;
 *   - the lobby pods and the home-game dashboard: the raw UTC date
 *     (`toISOString().slice(0, 10)`), which is already tomorrow from about
 *     6 PM Central, so tonight's game vanished exactly when players looked.
 *
 * There are only two honest answers to "what day is it":
 *   1. the VIEWER's own calendar date, which only the browser knows, and
 *   2. the VENUE's own calendar date, read in the venue's time zone.
 * A browser sends (1) as `exact_date`; a server with no viewer date uses (2)
 * per venue. `PNM_DEFAULT_TIME_ZONE` is the last resort for a venue with no
 * zone and no state, and for server-rendered HTML before the browser has
 * corrected it to the viewer's clock.
 *
 * Calendar dates are plain 'YYYY-MM-DD' strings throughout. A date-only
 * string must never be handed to `new Date(...)`: that parses it as UTC
 * midnight, which is the previous evening everywhere in the United States.
 *
 * Pure: no imports, safe for the client bundle and for node scripts.
 */

/** Central time: the platform's home zone and the series API's anchor. */
export const PNM_DEFAULT_TIME_ZONE = 'America/Chicago';

export const WEEKDAY_NAMES = Object.freeze([
  'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday',
]);

/**
 * The zone most of each state's population lives in. Twelve states span two
 * zones; for a CALENDAR DATE the dominant zone is right for all but one hour
 * of the day at the minority edge, which is why wall-clock countdowns still
 * use the stricter `qualifiedScheduleZone` (scheduleTemporal.mjs) instead.
 */
export const US_STATE_TIME_ZONES = Object.freeze({
  AL: 'America/Chicago', AK: 'America/Anchorage', AZ: 'America/Phoenix',
  AR: 'America/Chicago', CA: 'America/Los_Angeles', CO: 'America/Denver',
  CT: 'America/New_York', DC: 'America/New_York', DE: 'America/New_York',
  FL: 'America/New_York', GA: 'America/New_York', HI: 'Pacific/Honolulu',
  ID: 'America/Boise', IL: 'America/Chicago', IN: 'America/Indiana/Indianapolis',
  IA: 'America/Chicago', KS: 'America/Chicago', KY: 'America/New_York',
  LA: 'America/Chicago', ME: 'America/New_York', MD: 'America/New_York',
  MA: 'America/New_York', MI: 'America/Detroit', MN: 'America/Chicago',
  MS: 'America/Chicago', MO: 'America/Chicago', MT: 'America/Denver',
  NE: 'America/Chicago', NV: 'America/Los_Angeles', NH: 'America/New_York',
  NJ: 'America/New_York', NM: 'America/Denver', NY: 'America/New_York',
  NC: 'America/New_York', ND: 'America/Chicago', OH: 'America/New_York',
  OK: 'America/Chicago', OR: 'America/Los_Angeles', PA: 'America/New_York',
  PR: 'America/Puerto_Rico', RI: 'America/New_York', SC: 'America/New_York',
  SD: 'America/Chicago', TN: 'America/Chicago', TX: 'America/Chicago',
  UT: 'America/Denver', VT: 'America/New_York', VA: 'America/New_York',
  WA: 'America/Los_Angeles', WV: 'America/New_York', WI: 'America/Chicago',
  WY: 'America/Denver',
});

/** Every zone a US venue can be in, east to west (UTC-4 to UTC-10). */
export const US_SCHEDULE_TIME_ZONES = Object.freeze([
  'America/Puerto_Rico', 'America/New_York', 'America/Chicago', 'America/Denver',
  'America/Phoenix', 'America/Los_Angeles', 'America/Anchorage', 'Pacific/Honolulu',
]);

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 24 * 60 * 60 * 1000;

function utcNoonOf(iso) {
  const match = ISO_DATE_RE.exec(String(iso || ''));
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ms = Date.UTC(year, month - 1, day, 12);
  const check = new Date(ms);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    return null;
  }
  return ms;
}

function isoFromUtcMs(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

function asDate(at) {
  if (at === null) return null;
  const when = at instanceof Date ? at : new Date(at === undefined ? Date.now() : at);
  return Number.isFinite(when.getTime()) ? when : null;
}

/** True only for a real calendar date written 'YYYY-MM-DD' (no 2026-02-30). */
export function isIsoCalendarDate(value) {
  return utcNoonOf(value) !== null;
}

const VALID_ZONE_CACHE = new Map();
const PARTS_FMT_CACHE = new Map();

function setBoundedCache(map, key, value, maxSize = 256) {
  if (map.has(key)) {
    map.delete(key);
  } else if (map.size >= maxSize) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
  map.set(key, value);
}

/** A usable IANA zone name, or null (a bad zone must never throw). */
export function validTimeZone(timeZone) {
  if (typeof timeZone !== 'string' || !timeZone.trim()) return null;
  const zone = timeZone.trim();
  if (VALID_ZONE_CACHE.has(zone)) return VALID_ZONE_CACHE.get(zone);
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone }).format(0);
    setBoundedCache(VALID_ZONE_CACHE, zone, zone);
    return zone;
  } catch {
    setBoundedCache(VALID_ZONE_CACHE, zone, null);
    return null;
  }
}

function getZonedPartsFormatter(zone) {
  let fmt = PARTS_FMT_CACHE.get(zone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    setBoundedCache(PARTS_FMT_CACHE, zone, fmt);
  }
  return fmt;
}

function zonedParts(at, timeZone) {
  const when = asDate(at);
  const zone = validTimeZone(timeZone);
  if (!when || !zone) return null;
  const parts = getZonedPartsFormatter(zone).formatToParts(when);
  let year = '';
  let month = '';
  let day = '';
  let hour = 0;
  let minute = 0;
  for (let i = 0; i < parts.length; i += 1) {
    const p = parts[i];
    if (p.type === 'year') year = p.value;
    else if (p.type === 'month') month = p.value;
    else if (p.type === 'day') day = p.value;
    else if (p.type === 'hour') hour = Number(p.value) % 24;
    else if (p.type === 'minute') minute = Number(p.value);
  }
  return {
    iso: `${year}-${month}-${day}`,
    minutes: hour * 60 + minute,
  };
}

/** The calendar date at instant `at` in `timeZone`, or null. */
export function isoDateInTimeZone(at = new Date(), timeZone = PNM_DEFAULT_TIME_ZONE) {
  return zonedParts(at, timeZone)?.iso ?? null;
}

/** Minutes past local midnight at instant `at` in `timeZone`, or null. */
export function minutesInTimeZone(at = new Date(), timeZone = PNM_DEFAULT_TIME_ZONE) {
  return zonedParts(at, timeZone)?.minutes ?? null;
}

/**
 * The viewer's own calendar date. In a browser the local getters ARE the
 * viewer's clock; never derive this from toISOString(), which is UTC.
 */
export function viewerTodayIso(at = new Date()) {
  const when = asDate(at);
  if (!when) return null;
  const y = when.getFullYear();
  const m = String(when.getMonth() + 1).padStart(2, '0');
  const d = String(when.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** The viewer's IANA zone when the runtime exposes one, else null. */
export function viewerTimeZone() {
  try {
    return validTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
  } catch {
    return null;
  }
}

export function addDaysToIsoDate(iso, days) {
  const ms = utcNoonOf(iso);
  if (ms === null || !Number.isInteger(days)) return null;
  return isoFromUtcMs(ms + days * DAY_MS);
}

/** Whole calendar days from `fromIso` to `toIso` (negative when earlier). */
export function daysBetweenIsoDates(fromIso, toIso) {
  const from = utcNoonOf(fromIso);
  const to = utcNoonOf(toIso);
  if (from === null || to === null) return null;
  return Math.round((to - from) / DAY_MS);
}

export function weekdayOfIsoDate(iso) {
  const ms = utcNoonOf(iso);
  return ms === null ? null : WEEKDAY_NAMES[new Date(ms).getUTCDay()];
}

/** 'Monday', 'monday' or 'MONDAY' to 'Monday'; anything else to null. */
export function canonicalWeekday(value) {
  const key = String(value || '').trim().toLowerCase();
  return WEEKDAY_NAMES.find((name) => name.toLowerCase() === key) || null;
}

/** The next date (today included) on which `weekday` falls, from `fromIso`. */
export function nextIsoDateForWeekday(weekday, fromIso) {
  const target = WEEKDAY_NAMES.indexOf(canonicalWeekday(weekday));
  const fromMs = utcNoonOf(fromIso);
  if (target < 0 || fromMs === null) return null;
  const ahead = (target - new Date(fromMs).getUTCDay() + 7) % 7;
  return isoFromUtcMs(fromMs + ahead * DAY_MS);
}

/**
 * A Date at LOCAL midnight of a calendar date, for display with
 * toLocaleDateString / getDate. `new Date('2026-12-05')` is UTC midnight and
 * prints Dec 4 in every US zone; this prints Dec 5 everywhere.
 */
export function isoDateToLocalDate(iso) {
  const match = ISO_DATE_RE.exec(String(iso || '').slice(0, 10));
  if (!match || !isIsoCalendarDate(match[0])) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

/**
 * A venue's zone: its own poker_venues.timezone when valid, otherwise its
 * state's dominant zone, otherwise null.
 */
export function venueTimeZone(venue) {
  if (!venue) return null;
  const explicit = validTimeZone(venue.timezone || venue.venue_timezone);
  if (explicit) return explicit;
  const state = String(venue.state || venue.venue_state || '').trim().toUpperCase();
  return US_STATE_TIME_ZONES[state] || null;
}

/** The zone a schedule row is read in: the venue's, else the platform's. */
export function scheduleTimeZoneForVenue(venue) {
  return venueTimeZone(venue) || PNM_DEFAULT_TIME_ZONE;
}

/** The venue's own calendar date at instant `at`. */
export function venueTodayIso(venue, at = new Date()) {
  return isoDateInTimeZone(at, scheduleTimeZoneForVenue(venue));
}

/** The distinct calendar dates that are "today" somewhere in the US at `at`. */
export function usTodayIsoDates(at = new Date()) {
  const dates = new Set();
  for (const zone of US_SCHEDULE_TIME_ZONES) {
    const iso = isoDateInTimeZone(at, zone);
    if (iso) dates.add(iso);
  }
  return [...dates].sort();
}

/**
 * Count instants by calendar day in `timeZone`, for the `days` days ending
 * today there (oldest first). An instant outside those days is not counted.
 * Grouping by `toISOString().slice(0, 10)` put every evening check-in after
 * about 6 PM Central on the NEXT day, and made the last bar tomorrow.
 */
export function countByLocalDay(instants, { timeZone = PNM_DEFAULT_TIME_ZONE, now = new Date(), days = 7 } = {}) {
  const zone = validTimeZone(timeZone) || PNM_DEFAULT_TIME_ZONE;
  const today = isoDateInTimeZone(now, zone) || isoDateInTimeZone(new Date(), zone);
  const buckets = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = addDaysToIsoDate(today, -offset);
    buckets.push({ date, dayName: (weekdayOfIsoDate(date) || '').slice(0, 3), count: 0 });
  }
  const byDate = new Map(buckets.map((bucket) => [bucket.date, bucket]));
  let counted = 0;
  for (const value of instants || []) {
    const date = isoDateInTimeZone(new Date(value), zone);
    const bucket = date ? byDate.get(date) : null;
    if (bucket) { bucket.count += 1; counted += 1; }
  }
  return { days: buckets, counted, timeZone: zone };
}
