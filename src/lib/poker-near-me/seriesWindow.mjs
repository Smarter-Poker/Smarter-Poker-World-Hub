/**
 * "Upcoming" means a series a player can still go to: one that has not ended.
 *
 * /api/poker/series used start_date >= today, which dropped every series
 * already under way. On 2026-11-29 that hid 22 running series from the Poker
 * Near Me Series tab, including DeepStack Extravaganza IV and the Rock 'n' Roll
 * Poker Open. A series with no end date still needs a start date of today or
 * later, so an undated row never counts as running.
 *
 * Returns a PostgREST `or` filter body.
 */
export function currentOrUpcomingSeriesFilter(today) {
  const day = String(today || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('today must be YYYY-MM-DD');
  return `end_date.gte.${day},and(end_date.is.null,start_date.gte.${day})`;
}

/** The same rule for a row already in memory. */
export function isCurrentOrUpcomingSeries(series, today) {
  const start = String(series?.start_date || '').slice(0, 10);
  const end = String(series?.end_date || '').slice(0, 10);
  if (end) return end >= today;
  return Boolean(start) && start >= today;
}
