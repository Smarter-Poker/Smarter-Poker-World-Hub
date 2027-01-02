/**
 * ONE "LAST CHECKED" STAMP FOR EVERY VENUE PAGE BLOCK (2026-12-01).
 *
 * The venue page shows schedules, live games and series that come from
 * different collectors on different clocks. Each block now says when its own
 * data was last read, in the same words and the same format:
 *
 *   Last Checked Dec 1, 2026, 9:20 AM CST
 *
 * The stamp is assembled from Intl parts rather than taken from
 * toLocaleString, so the server render and the browser render produce the
 * same characters (newer ICU builds put a narrow no-break space before AM/PM,
 * older ones a plain space, which is a hydration mismatch). The zone is the
 * venue's own, so a player reads the time where the room is.
 *
 * Only a real timestamp the API returned is ever printed. No timestamp, or
 * one in the future, prints nothing rather than a guess.
 *
 * Pure: no imports.
 */

export const LAST_CHECKED_PREFIX = 'Last Checked';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FUTURE_TOLERANCE_MS = 5 * 60 * 1000;

function validZone(timeZone) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return timeZone;
  } catch {
    return 'America/New_York';
  }
}

export function newestTimestamp(values = []) {
  let best = null;
  for (const value of Array.isArray(values) ? values : []) {
    if (!value) continue;
    const ms = Date.parse(String(value));
    if (Number.isFinite(ms) && (best === null || ms > best)) best = ms;
  }
  return best === null ? null : new Date(best).toISOString();
}

/**
 * @returns {string|null} e.g. "Dec 1, 2026, 9:20 AM CST", or null when the
 *   value is missing, unparseable or in the future.
 */
export function formatLastChecked(value, { timeZone = 'America/New_York', withTime = true, nowMs = Date.now() } = {}) {
  if (!value) return null;
  const ms = Date.parse(String(value));
  if (!Number.isFinite(ms) || ms > nowMs + FUTURE_TOLERANCE_MS) return null;
  const zone = validZone(timeZone || 'America/New_York');
  const parts = {};
  for (const part of new Intl.DateTimeFormat('en-US', {
    timeZone: zone, year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: '2-digit', hour12: true, timeZoneName: 'short',
  }).formatToParts(new Date(ms))) {
    parts[part.type] = part.value;
  }
  const date = `${MONTHS[Number(parts.month) - 1]} ${Number(parts.day)}, ${parts.year}`;
  if (!withTime) return date;
  const period = String(parts.dayPeriod || '').toUpperCase();
  return `${date}, ${Number(parts.hour)}:${parts.minute} ${period}${parts.timeZoneName ? ` ${parts.timeZoneName}` : ''}`;
}

export function lastCheckedCopy(value, options = {}) {
  const formatted = formatLastChecked(value, options);
  return formatted ? `${LAST_CHECKED_PREFIX} ${formatted}` : null;
}

const SCHEDULE_GOOD_FOR_MS = 180 * 86_400_000;

/**
 * A weekly game schedule nobody has touched for six months is history, not a
 * schedule. One without dates (a home game's own week) is taken as current.
 */
export function scheduleIsCurrent(schedule, nowMs = Date.now()) {
  if (!schedule) return false;
  const newest = newestTimestamp(Object.values(schedule).flat().map((entry) => entry?.updated_at));
  return newest === null || nowMs - Date.parse(newest) < SCHEDULE_GOOD_FOR_MS;
}

const TOURNAMENT_GOOD_FOR_MS = 21 * 86_400_000;

/** A tournament nobody has read again for three weeks may have moved. No date at all counts as old. */
export function isOldListing(checkedAt, nowMs = Date.now()) {
  const at = Date.parse(String(checkedAt || ''));
  return !Number.isFinite(at) || nowMs - at > TOURNAMENT_GOOD_FOR_MS;
}

/** One line under a room's hours. A room nobody has confirmed says that, never its hours alone. */
export function factsCheckedLine(checkedAt, timeZone) {
  const when = formatLastChecked(checkedAt, { timeZone, withTime: false });
  return when ? `Hours, Phone And Stakes Checked ${when}` : 'We Have Not Confirmed These. Call Before You Go.';
}
