import { isValidIsoDate } from './dailyTournamentData.mjs';

// Discovery compares printed calendar dates, not observed game activity.
// Keep the existing Eastern discovery day; never infer a source date/year.
export function discoveryDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type).value).join('-');
}

export function scheduleDateBucket(row, today = discoveryDate()) {
  const start = row?.start_date ?? row?.event_date;
  const end = row?.end_date || start;
  if (!isValidIsoDate(start) || start === '1970-01-01' || !isValidIsoDate(end) || end < start) return { group: 1, date: '' };
  return { group: end >= today ? 0 : 2, date: start };
}

/** Upcoming dates, undated schedules, then recent history; all rows retained. */
export function orderDiscoverySchedules(rows, today = discoveryDate(), select = row => row) {
  return (Array.isArray(rows) ? rows : []).map((row, index) => ({ row, index, ...scheduleDateBucket(select(row), today) }))
    .sort((a, b) => a.group - b.group || (a.group === 2 ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)) || a.index - b.index)
    .map(item => item.row);
}

/**
 * The state menu on Series and Tours. 'all' is the player's own area, EVERY_STATE
 * is the whole country, and anything else is one state. Choosing a state used to
 * search only inside the chosen miles, so any state but the player's own showed 0.
 */
export const EVERY_STATE = 'US';
export function eventsForChoice(nearby, everywhere, choice) {
  const rows = choice === 'all' || !Array.isArray(everywhere) ? nearby : everywhere;
  return Array.isArray(rows) ? rows : [];
}
export function areaWords(radius) {
  return radius === 'any' || radius === 'all' ? '' : ` Within ${Number(radius) || 50} Miles`;
}

export function nextTourSchedule(tour, today = discoveryDate()) {
  const rows = ['upcoming_series', 'stops_2026', 'series_2026'].flatMap(field => Array.isArray(tour?.[field]) ? tour[field] : []);
  const schedules = orderDiscoverySchedules(rows, today);
  return schedules.find(row => scheduleDateBucket(row, today).group === 0) || null;
}

// Consume only the stops already admitted by localTours. Headquarters and
// regions describe the operator, not where a player can enter a tournament.
function stopRegion(row) {
  return String(row.state || row.location?.split(',').pop() || '').trim().toUpperCase();
}

export function tourStopsInArea(tour, state = 'all') {
  const rows = Object.entries(tour).flatMap(([key, value]) =>
    /^(?:(?:stops|series)(?:_\d{4})?|upcoming_series)$/.test(key) && Array.isArray(value) ? value : []);
  const seen = new Set();
  return orderDiscoverySchedules(rows.filter(row => {
    if (!row) return false;
    const region = stopRegion(row);
    if (state !== 'all' && region !== state) return false;
    const key = JSON.stringify([row.venue_id, row.venue, row.name, row.city, region, row.start_date || row.event_date, row.end_date, row.location]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }));
}

// Apply the same constraints to the individual stops used by cards, pins and calendar.
export function scopeTourDirectory(tours, state, query, range, datesFor) {
  const q = query.trim().toLowerCase();
  const contains = value => String(value || '').toLowerCase().includes(q);
  return tours.flatMap(tour => {
    const wholeTour = !q || contains(tour.tour_name) || contains(tour.tour_code);
    const scoped = {...tour, headquarters: null};
    for (const [key, rows] of Object.entries(tour)) {
      if (!/^(?:(?:stops|series)(?:_\d{4})?|upcoming_series)$/.test(key) || !Array.isArray(rows)) continue;
      scoped[key] = rows.filter(row => {
        if (!row || (state !== 'all' && stopRegion(row) !== state)) return false;
        if (!wholeTour && ![row.name,row.venue,row.location,row.city,row.state,row.short_name,row.dates].some(contains)) return false;
        if (!range) return true;
        const dates = datesFor(row);
        return dates && dates.end >= range.start && dates.start <= range.end;
      });
    }
    if (Array.isArray(scoped.upcoming_series)) {
      scoped.upcoming_series_total = scoped.upcoming_series.length;
      scoped.has_schedule = scoped.upcoming_series_total > 0;
    }
    scoped.areaStops = tourStopsInArea(scoped);
    return scoped.areaStops.length ? [scoped] : [];
  });
}
