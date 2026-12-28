import { tournamentStartDate } from './eventSchema.mjs';

function matches(query, ...values) {
  const text = values.flat().filter(Boolean).join(' ').toLowerCase().replaceAll('$', '');
  return String(query || '').toLowerCase().replaceAll('$', '').trim().split(/\s+/)
    .every(term => text.includes(term));
}

// Never pair separate arrays of stakes and variants. Only a game row establishes a pair.
export function cashPicks(rooms, query) {
  return rooms.flatMap(room => {
    const feed = room.live_data;
    const labels = [];
    const add = label => {
      if (typeof label === 'string' && label.trim() && matches(query, room.name, room.city, room.state, label)) {
        labels.push(label.trim());
      }
    };
    for (const game of feed?.games || []) {
      if (game?.is_stale || game?.observation_kind === 'unqualified') continue;
      add(game?.canonical?.canonicalLabel || game?.game);
    }
    if (!labels.length && Array.isArray(room.stakes_cash)) {
      room.stakes_cash.forEach(add);
    }
    if (!labels.length) return [];
    let status = 'Listed';
    if (feed?.live_count_known && !feed.is_stale && feed.tables_running > 0) {
      if (feed.data_mode === 'live') status = feed.tables_running + ' Live';
      if (feed.data_mode === 'estimated') status = 'Approx. ' + feed.tables_running;
    }
    return [{room, labels: [...new Set(labels)], status}];
  });
}

export function upcomingPicks(events, query, now = Date.now()) {
  return events.flatMap(row => {
    if (!matches(query, row.venue_name, row.city, row.state, row.game_type, row.tournament_name, row.buy_in)) return [];
    const start = tournamentStartDate({date: row.event_date, time: row.start_time,
      timeZone: row.venue_timezone || row.timezone});
    if (!start?.includes('T')) return [];
    const at = Date.parse(start);
    if (!Number.isFinite(at) || at < now) return [];
    const [hour, minute] = start.slice(11,16).split(':');
    const time = (Number(hour) % 12 || 12) + ':' + minute + (Number(hour) >= 12 ? ' PM' : ' AM');
    const date = new Date(start.slice(0,10) + 'T12:00:00Z')
      .toLocaleDateString('en-US', {month:'short',day:'numeric',timeZone:'UTC'});
    return [{row, at, time, date}];
  }).sort((a,b) => a.at - b.at);
}

// Compact schedules carry coordinates and approved logos once per venue.
export function scheduleRows(data) {
  const rows = data?.data || data?.tournaments || (Array.isArray(data) ? data : null);
  if (!Array.isArray(rows)) throw new Error('Missing schedule');
  return rows.map(row => {
    const meta = data?.venueMeta?.[row.venue_id];
    return meta ? {
      ...row,
      logo_url: row.logo_url || meta.logo || null,
      venue_slug: row.venue_slug || meta.slug || null,
      latitude: row.latitude ?? meta.lat ?? null,
      longitude: row.longitude ?? meta.lng ?? null,
    } : row;
  });
}
