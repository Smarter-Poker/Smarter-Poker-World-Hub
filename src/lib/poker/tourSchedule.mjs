// Directory stop summaries are not event-level evidence. In particular, older
// research rows called a whole stop "Main Event" with a guessed buy-in.
const QUALITIES = ['scraped_verified', 'manual_research', 'scraped_inferred'];
const day = (value) => {
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(String(value || ''))) return null;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value ? value : null;
};
const text = (value) => String(value || '').trim();
// Punctuation/spacing are presentation, not a new physical stop. Keep dates,
// complete ranges and places in the identity so repeat visits remain distinct.
const identityText = value => text(value).normalize('NFKC').toLowerCase()
  .replace(/[\u2010-\u2015\u2212]/g, '-').replace(/\s*-\s*/g, '-')
  .replace(/\s+/g, ' ');
export function tourStopIdentityKey({ name, start, end, venue, city, state }) {
  return JSON.stringify([identityText(name), start || '', end || start || '',
    identityText(venue), identityText(city), identityText(state)]);
}
const host = (value) => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password
      ? url.hostname.toLowerCase().replace(/^www\./, '') : null;
  } catch { return null; }
};
const dateLabel = (value) => new Date(`${value}T00:00:00Z`).toLocaleDateString('en-US', {
  month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
}).replace(',', '');

/** Stable, complete pages; a failed/oversized read never certifies a partial set. */
export async function readTourScheduleRows(client) {
  const rows = [];
  const pageSize = 1000;
  for (let offset = 0; offset < 20000; offset += pageSize) {
    const { data, error } = await client.from('tour_stop_events')
      .select('id,tour_code,stop_name,stop_venue,stop_city,stop_state,stop_start_date,stop_end_date,start_date,source_url,scrape_url,scrape_timestamp,scrape_html_hash,scrape_script,data_quality')
      .in('data_quality', QUALITIES)
      .order('id', { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (error || !Array.isArray(data)) throw new Error('Tour schedule database read failed');
    rows.push(...data);
    if (data.length < pageSize) return rows;
  }
  throw new Error('Tour schedule database exceeds bounded complete read');
}

/** One tour's rows, read the same way: complete pages, never a partial set. */
export async function readTourScheduleRowsForTour(client, tourCode) {
  const code = String(tourCode || '').trim().toUpperCase();
  if (!/^[A-Z0-9_-]{1,32}$/.test(code)) throw new Error('Invalid tour code');
  const rows = [];
  const pageSize = 1000;
  for (let offset = 0; offset < 20000; offset += pageSize) {
    const { data, error } = await client.from('tour_stop_events')
      .select('id,tour_code,stop_name,stop_venue,stop_city,stop_state,stop_start_date,stop_end_date,start_date,source_url,scrape_url,scrape_timestamp,scrape_html_hash,scrape_script,data_quality')
      .eq('tour_code', code)
      // in-list: bounded the three servable data-quality labels
      .in('data_quality', QUALITIES)
      .order('id', { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (error || !Array.isArray(data)) throw new Error('Tour schedule database read failed');
    rows.push(...data);
    if (data.length < pageSize) return rows;
  }
  throw new Error('Tour schedule database exceeds bounded complete read');
}

/**
 * WHERE A TOUR PUBLISHES ITS SCHEDULE (2026-11-30).
 *
 * /api/poker/tour-schedule built the list of hosts a stop may come from out
 * of the bundled registry alone whenever the bundle knew the tour, and only
 * asked the live tour_source_registry row for tours the bundle did not
 * carry. The bundle names lipspoker.org for LIPS and rungoodgear.com for
 * RGPS; the stops are published on lipstour.com and rungood.com, which is
 * what the live row says. Every LIPS and RGPS stop was refused, the endpoint
 * answered total_stops: 0, and the tour pages could never replace the
 * static list. /api/poker/tours already read the live row, so it listed the
 * stops the schedule endpoint denied.
 *
 * The identity is now the union of both: the bundle's site and source URLs
 * (what the endpoint already accepted) and the live row's site, schedule URL
 * and alternates.
 */
export function tourScheduleSourceIdentity(tourCode, bundled, liveRow) {
  const code = String(tourCode || '').trim().toUpperCase();
  const urls = [
    bundled?.official_website,
    ...Object.values(bundled?.source_urls || {}),
    liveRow?.official_website,
    liveRow?.schedule_url,
    ...(Array.isArray(liveRow?.alternate_urls) ? liveRow.alternate_urls : []),
  ].filter((value) => typeof value === 'string' && value.trim()).map((value) => value.trim());
  return {
    tour_code: code,
    official_website: liveRow?.official_website || bundled?.official_website || null,
    schedule_url: liveRow?.schedule_url || bundled?.source_urls?.primary || null,
    alternate_urls: [...new Set(urls)],
  };
}

/** Only dated, source-attributed stops on the tour's configured primary domain. */
export function databaseTourStops(rows, tours) {
  const tourByCode = new Map(tours.map(tour => [tour.tour_code, tour]));
  const groups = new Map();
  for (const row of rows) {
    const tour = tourByCode.get(row.tour_code);
    if (!tour || !QUALITIES.includes(row.data_quality)) continue;
    // The collector can prove a dated STOP without an event-level structure.
    // Legacy inferred rows without the owning collector's evidence stay out.
    if (row.data_quality === 'scraped_inferred'
      && (!/^[a-f0-9]{64}$/i.test(String(row.scrape_html_hash || ''))
        || row.scrape_script !== 'tour_stealth_scraper.py')) continue;
    const source = row.source_url || row.scrape_url;
    if (row.tour_code === 'CLUBWPTG' && source === 'https://www.worldpokertour.com/article/everything-you-need-to-know-about-the-clubwpt-gold-5m-freeroll/'
        && row.data_quality === 'scraped_inferred') continue;
    const sourceHost = host(source);
    const primaryHosts = [tour.official_website, tour.schedule_url, ...(tour.alternate_urls || [])]
      .map(host).filter(Boolean);
    const primarySource = sourceHost && primaryHosts.some(primary => sourceHost === primary || sourceHost.endsWith(`.${primary}`));
    // These three championships publish their dated flights in one host-venue PDF.
    const venueSchedule = ['WPT', 'WPTPRIME', 'CLUBWPTG'].includes(row.tour_code)
      && /^https:\/\/cdn\.wynnresorts\.com\/image\/upload\/v[0-9]+\/visitwynn_pdfs_files\/Poker\/WPT\/WPT_World_Championship_Schedule\.pdf$/.test(source);
    // The companion terms PDF is evidence only for the two named
    // championships, with the host venue and full date pair present.
    const venueTerms = /^https:\/\/cdn\.wynnresorts\.com\/image\/upload\/v[0-9]+\/visitwynn_pdfs_files\/Poker\/WPT\/WPT_World_Championship_Structures\.pdf$/.test(source)
      && ((row.tour_code === 'WPTPRIME' && row.stop_name === 'WPT Prime Championship')
        || (row.tour_code === 'CLUBWPTG' && row.stop_name === 'Super Gold Million Mystery Bounty'))
      && row.stop_venue === 'Wynn Las Vegas' && row.stop_city === 'Las Vegas' && row.stop_state === 'NV'
      && day(row.stop_start_date) && day(row.stop_end_date);
    if (!primarySource && !venueSchedule && !venueTerms) continue;
    const observed = Date.parse(row.scrape_timestamp || '');
    if (!Number.isFinite(observed)) continue;
    const start = day(row.stop_start_date || row.start_date);
    const end = day(row.stop_end_date || row.stop_start_date || row.start_date);
    const name = text(row.stop_name);
    const venue = text(row.stop_venue);
    const city = text(row.stop_city);
    const state = text(row.stop_state);
    if (!start || !end || end < start || !name) continue;
    const key = `${row.tour_code}|${tourStopIdentityKey({ name, start, end, venue, city, state })}`;
    const previous = groups.get(key);
    if (previous && Date.parse(previous.scrape_timestamp) >= observed) continue;
    groups.set(key, {
      tour: row.tour_code, name, short_name: name, venue: venue || null,
      city: city || null, state: state || null,
      location: [city, state].filter(Boolean).join(', ') || venue || null,
      dates: start === end ? dateLabel(start) : `${dateLabel(start)} - ${dateLabel(end)}`,
      start_date: start, end_date: end,
      source_url: source, scrape_timestamp: new Date(observed).toISOString(),
      data_quality: row.data_quality, schedule_source: 'database_recorded',
      // No buy-in, event name/count, game or live-activity claim is inferred.
    });
  }
  return [...groups.values()].sort((a, b) => a.start_date.localeCompare(b.start_date) || a.name.localeCompare(b.name));
}

export function attachDatabaseTourSchedules(tours, rows) {
  const stops = databaseTourStops(rows, tours);
  return tours.map(tour => {
    const schedule = stops.filter(stop => stop.tour === tour.tour_code);
    if (!schedule.length) return { ...tour, schedule_source: 'bundled_registry', schedule_last_updated: null };
    return {
      ...tour, stops_2026: schedule, series_2026: [],
      schedule_source: 'database_recorded',
      schedule_last_updated: schedule.map(stop => stop.scrape_timestamp).sort().at(-1),
    };
  });
}
