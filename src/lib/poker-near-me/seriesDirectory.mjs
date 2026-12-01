/**
 * WHAT THE SERIES DIRECTORY SHOWS FIRST (2026-11-30).
 *
 * /hub/poker-series loaded all 361 series, 295 of them already over, sorted
 * by start date oldest first, so the first card was a December 2025 event.
 * A series that was neither running nor about to start fell through to the
 * label "Scheduled", which is what every finished series said. The freshness
 * stamp read "Snapshot 2026-03-29" because the newest timestamp it could see
 * came from the 50 legacy tournament_series rows: the poker_series rows,
 * scraped that same night, reached the page without their scrape time.
 *
 * One reading of a series' place in time, shared by the page and its server
 * preview, so the label, the filter and the order cannot disagree:
 *
 *   live       today falls inside its dates
 *   upcoming   it has not started yet
 *   completed  its last day is before today
 *   undated    it carries no date at all
 *
 * The server snapshot reads "today" as the America/Chicago calendar day, the
 * anchor /api/poker/series uses for upcoming=true; after hydration the page
 * reads the reader's own day. The rule for "has not ended" is
 * isCurrentOrUpcomingSeries, which that API's database filter mirrors.
 */
import { isCurrentOrUpcomingSeries } from './seriesWindow.mjs';

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const day = (value) => {
  const text = String(value || '').slice(0, 10);
  return ISO_DAY.test(text) ? text : '';
};

const centralParts = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Chicago',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** The America/Chicago calendar day of an instant, as YYYY-MM-DD. */
export function seriesDirectoryToday(value = new Date()) {
  const instant = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(instant.getTime())) return null;
  const parts = Object.fromEntries(centralParts.formatToParts(instant).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/**
 * The reader's own calendar day, YYYY-MM-DD. After hydration the page labels
 * and filters by the day the reader is living in, as it always has; before
 * hydration (and on the server) it uses seriesDirectoryToday of the snapshot
 * time, so the cached HTML and the first browser render agree.
 */
export function localCalendarDay(value = new Date()) {
  const instant = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(instant.getTime())) return null;
  const pad = (n) => String(n).padStart(2, '0');
  return `${instant.getFullYear()}-${pad(instant.getMonth() + 1)}-${pad(instant.getDate())}`;
}

export function seriesStatus(series, today) {
  const start = day(series?.start_date);
  const end = day(series?.end_date) || start;
  if (!start && !end) return 'undated';
  if (!ISO_DAY.test(String(today || ''))) return 'undated';
  if (!isCurrentOrUpcomingSeries({ start_date: start, end_date: end }, today)) return 'completed';
  if (start && start <= today) return 'live';
  return 'upcoming';
}

export const SERIES_STATUS_LABELS = Object.freeze({
  live: 'Live Now',
  upcoming: 'Upcoming',
  completed: 'Completed',
  undated: 'Dates Not Announced',
});

/**
 * The status filter. "current" is the default view: running and upcoming.
 * Finished series are shown only when a reader asks for them.
 */
export const SERIES_STATUS_FILTERS = Object.freeze(['current', 'live', 'upcoming', 'completed', 'all']);
export const DEFAULT_SERIES_STATUS_FILTER = 'current';

export function seriesFilterIncludesPast(filter) {
  return filter === 'completed' || filter === 'all';
}

export function matchesSeriesStatusFilter(series, filter, today) {
  const status = seriesStatus(series, today);
  switch (filter) {
    case 'all': return true;
    case 'live': return status === 'live';
    case 'upcoming': return status === 'upcoming';
    case 'completed': return status === 'completed';
    case 'current':
    default:
      return status === 'live' || status === 'upcoming';
  }
}

const RANK = { live: 0, upcoming: 1, undated: 2, completed: 3 };

/**
 * Soonest first: running series (the one ending soonest first, since it is
 * the one a reader can still catch for the shortest time), then upcoming by
 * start date, then undated, then finished ones most recent first.
 */
export function compareSeriesSoonestFirst(a, b, today) {
  const sa = seriesStatus(a, today);
  const sb = seriesStatus(b, today);
  if (RANK[sa] !== RANK[sb]) return RANK[sa] - RANK[sb];
  const startA = day(a?.start_date);
  const startB = day(b?.start_date);
  const endA = day(a?.end_date) || startA;
  const endB = day(b?.end_date) || startB;
  if (sa === 'live') return endA.localeCompare(endB) || startA.localeCompare(startB);
  if (sa === 'completed') return endB.localeCompare(endA) || startB.localeCompare(startA);
  return (startA || '9999-12-31').localeCompare(startB || '9999-12-31');
}

export function orderSeriesSoonestFirst(rows, today) {
  return [...(Array.isArray(rows) ? rows : [])].sort((a, b) => compareSeriesSoonestFirst(a, b, today));
}

const DATA_TIME_FIELDS = ['last_scraped', 'scrape_timestamp', 'last_scraped_at', 'updated_at'];

/**
 * When the series data itself was last checked at its source: the newest
 * scrape time across the rows, as an ISO instant. Never the fetch time, and
 * null when no row says, so the page shows no stamp rather than a guess.
 */
export function latestSeriesDataTimestamp(rows) {
  let latest = null;
  for (const row of Array.isArray(rows) ? rows : []) {
    for (const field of DATA_TIME_FIELDS) {
      const raw = row?.[field];
      if (!raw) continue;
      // A timestamp without a zone is a database UTC value.
      const text = String(raw);
      const ms = Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(text) ? text : `${text.replace(' ', 'T')}Z`);
      if (!Number.isFinite(ms)) continue;
      if (latest === null || ms > latest) latest = ms;
      break;
    }
  }
  return latest === null ? null : new Date(latest).toISOString();
}
