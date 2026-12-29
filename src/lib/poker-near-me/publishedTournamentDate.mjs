// A weekday or a recent scrape cannot establish a particular occurrence.
export function hasPublishedTournamentDate(row) {
  const flags = row?.flags;
  if (Array.isArray(flags) ? flags.includes('pnm_recurring_projection') : flags?.pnm_recurring_projection) return false;
  const date = String(row?.event_date ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date === '1970-01-01') return false;
  const time = Date.parse(date);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === date;
}
