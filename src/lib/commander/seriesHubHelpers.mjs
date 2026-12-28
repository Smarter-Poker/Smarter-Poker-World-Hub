/**
 * P5-22 — Multi-Day Series / Festival Hub Pure Helpers
 *
 * Shared by:
 *   - pages/api/public/commander-series/[seriesId].js
 *   - pages/api/public/commander-series/[seriesId]/calendar.ics.js
 *   - pages/clubs/[slug]/series/[seriesId].js
 *
 * Strictly zero private/PII profile fields: only `id, display_name, username, avatar_url`.
 */

const DEFAULT_EVENT_DURATION_HOURS = 8;

const POY_DEFAULT_POINTS_BY_PLACE = {
  1: 100,
  2: 75,
  3: 60,
  4: 50,
  5: 42,
  6: 35,
  7: 28,
  8: 22,
  9: 18,
};

/**
 * RFC 5545 text escaping for SUMMARY, DESCRIPTION, LOCATION, X-WR-CALNAME.
 */
export function escapeIcsText(raw) {
  return String(raw ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n');
}

/**
 * Format a Date or ISO string into RFC 5545 UTC timestamp: YYYYMMDDTHHMMSSZ
 */
export function formatIcsUtcTimestamp(input, fallbackMs = Date.now()) {
  const ms = input instanceof Date ? input.getTime() : Date.parse(String(input || ''));
  const d = new Date(Number.isFinite(ms) ? ms : fallbackMs);
  const pad = (n) => String(n).padStart(2, '0');
  return (
    `${d.getUTCFullYear()}` +
    `${pad(d.getUTCMonth() + 1)}` +
    `${pad(d.getUTCDate())}T` +
    `${pad(d.getUTCHours())}` +
    `${pad(d.getUTCMinutes())}` +
    `${pad(d.getUTCSeconds())}Z`
  );
}

/**
 * Fold RFC 5545 lines longer than 75 octets using CRLF + single space.
 */
export function foldIcsLine(line) {
  const str = String(line ?? '');
  if (str.length <= 75) return str;
  const parts = [];
  let idx = 0;
  parts.push(str.slice(0, 75));
  idx = 75;
  while (idx < str.length) {
    parts.push(` ${str.slice(idx, idx + 74)}`);
    idx += 74;
  }
  return parts.join('\r\n');
}

/**
 * Build an RFC 5545 `.ics` calendar string for a Commander tournament series.
 */
export function buildSeriesCalendarIcs({
  series,
  venue,
  events = [],
  siteOrigin = 'https://smarter.poker',
  nowMs = Date.now(),
}) {
  const seriesName = String(series?.name || 'Club Commander Series').trim();
  const venueName = String(venue?.name || '').trim();
  const venueLocation = [venueName, venue?.address, venue?.city, venue?.state]
    .filter((v) => typeof v === 'string' && v.trim())
    .join(', ');
  const dtStamp = formatIcsUtcTimestamp(nowMs, nowMs);
  const origin = String(siteOrigin || 'https://smarter.poker').replace(/\/+$/, '');
  const slugSegment = encodeURIComponent(String(venue?.id || series?.venue_id || 'club'));
  const seriesUrl = `${origin}/clubs/${slugSegment}/series/${encodeURIComponent(String(series?.id || ''))}`;

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Smarter.Poker//Club Commander Series//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(seriesName)}`,
  ];

  const sortedEvents = [...(Array.isArray(events) ? events : [])].sort((a, b) => {
    const tA = Date.parse(String(a?.scheduled_start || '')) || 0;
    const tB = Date.parse(String(b?.scheduled_start || '')) || 0;
    return tA - tB;
  });

  for (const ev of sortedEvents) {
    if (!ev || !ev.id) continue;
    const startMs = Date.parse(String(ev.scheduled_start || series?.start_date || ''));
    const safeStartMs = Number.isFinite(startMs) ? startMs : nowMs;
    const durationHours = Number.isFinite(Number(ev.estimated_duration_hours)) && Number(ev.estimated_duration_hours) > 0
      ? Number(ev.estimated_duration_hours)
      : DEFAULT_EVENT_DURATION_HOURS;
    const endMs = safeStartMs + durationHours * 60 * 60 * 1000;

    const eventPrefix = ev.event_number ? `Event #${ev.event_number}: ` : '';
    const summary = `${eventPrefix}${String(ev.name || 'Series Event').trim()}`;

    const buyin = Number(ev.buyin_amount) || 0;
    const fee = Number(ev.buyin_fee) || 0;
    const gtd = Number(ev.guaranteed_pool) || 0;
    const descParts = [
      `Series: ${seriesName}`,
      buyin > 0 ? `Buy-In: $${buyin}${fee > 0 ? ` + $${fee}` : ''}` : null,
      gtd > 0 ? `Guaranteed: $${gtd.toLocaleString('en-US')}` : null,
      ev.game_type ? `Game: ${String(ev.game_type).toUpperCase()}` : null,
      ev.starting_chips ? `Starting Stack: ${Number(ev.starting_chips).toLocaleString('en-US')}` : null,
      `Express Registration: ${seriesUrl}`,
    ].filter(Boolean);

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:commander-event-${String(ev.id).replace(/[^a-zA-Z0-9_-]/g, '')}@smarter.poker`);
    lines.push(`DTSTAMP:${dtStamp}`);
    lines.push(`DTSTART:${formatIcsUtcTimestamp(safeStartMs, nowMs)}`);
    lines.push(`DTEND:${formatIcsUtcTimestamp(endMs, nowMs)}`);
    lines.push(`SUMMARY:${escapeIcsText(summary)}`);
    lines.push(`DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`);
    if (venueLocation) {
      lines.push(`LOCATION:${escapeIcsText(venueLocation)}`);
    }
    lines.push(`URL:${seriesUrl}`);
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return `${lines.map(foldIcsLine).join('\r\n')}\r\n`;
}

/**
 * Consolidate Series POY standings using ONLY public display fields
 * (`display_name`, `username`, `avatar_url`). Never reads or returns private fields.
 */
export function consolidateSeriesPoyStandings({
  standingsRows = [],
  entryRows = [],
  profilesById = {},
  limit = 50,
}) {
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 50));

  const pickPublicIdentity = (playerId, fallbackLabel) => {
    const prof = playerId ? profilesById[String(playerId)] : null;
    const displayName =
      (typeof prof?.display_name === 'string' && prof.display_name.trim()) ||
      (typeof prof?.username === 'string' && prof.username.trim()) ||
      (typeof fallbackLabel === 'string' && fallbackLabel.trim()) ||
      'Commander Player';
    return {
      player_id: playerId ? String(playerId) : null,
      display_name: displayName.slice(0, 64),
      username: typeof prof?.username === 'string' && prof.username.trim() ? prof.username.trim().slice(0, 48) : null,
      avatar_url: typeof prof?.avatar_url === 'string' && prof.avatar_url.trim() ? prof.avatar_url.trim() : null,
    };
  };

  if (Array.isArray(standingsRows) && standingsRows.length > 0) {
    return standingsRows
      .map((row) => {
        const identity = pickPublicIdentity(row.player_id || row.user_id, row.display_name);
        return {
          ...identity,
          points: Math.round((Number(row.points ?? row.total_points) || 0) * 100) / 100,
          cashes: Number(row.cashes ?? row.cashes_count) || 0,
          wins: Number(row.wins ?? row.wins_count) || 0,
          events_played: Number(row.events_played) || 0,
          total_payout: Math.round((Number(row.total_payout) || 0) * 100) / 100,
        };
      })
      .sort((a, b) => b.points - a.points || b.wins - a.wins || b.cashes - a.cashes)
      .slice(0, safeLimit)
      .map((row, idx) => ({ rank: idx + 1, ...row }));
  }

  const byPlayer = new Map();
  for (const entry of Array.isArray(entryRows) ? entryRows : []) {
    const pid = entry?.player_id || entry?.user_id;
    if (!pid) continue;
    const key = String(pid);
    const place = Number(entry.finish_position);
    const explicitPts = Number(entry.poy_points);
    const computedPts = Number.isFinite(explicitPts) && explicitPts > 0
      ? explicitPts
      : (POY_DEFAULT_POINTS_BY_PLACE[place] || (Number(entry.payout_amount) > 0 ? 10 : 0));
    const payout = Math.max(0, Number(entry.payout_amount) || 0);

    const cur = byPlayer.get(key) || {
      player_id: key,
      points: 0,
      cashes: 0,
      wins: 0,
      events_played: 0,
      total_payout: 0,
    };
    cur.events_played += 1;
    cur.points += computedPts;
    if (payout > 0 || (Number.isInteger(place) && place > 0 && place <= 9)) cur.cashes += 1;
    if (place === 1) cur.wins += 1;
    cur.total_payout += payout;
    byPlayer.set(key, cur);
  }

  return [...byPlayer.values()]
    .filter((r) => r.points > 0)
    .map((row) => ({
      ...pickPublicIdentity(row.player_id, null),
      points: Math.round(row.points * 100) / 100,
      cashes: row.cashes,
      wins: row.wins,
      events_played: row.events_played,
      total_payout: Math.round(row.total_payout * 100) / 100,
    }))
    .sort((a, b) => b.points - a.points || b.wins - a.wins || b.cashes - a.cashes)
    .slice(0, safeLimit)
    .map((row, idx) => ({ rank: idx + 1, ...row }));
}

export function shapePublicSeriesEvent(ev, seriesId) {
  const status = String(ev?.status || 'scheduled').trim().toLowerCase();
  const expressEligible = status === 'registering' || status === 'running';
  const settings = ev?.settings && typeof ev.settings === 'object' ? ev.settings : {};
  return {
    id: ev.id,
    venue_id: ev.venue_id,
    series_id: ev.series_id || seriesId,
    event_number: ev.event_number ?? settings.event_number ?? null,
    name: String(ev.name || 'Series Event').trim(),
    status,
    game_type: String(ev.game_type || ev.variant || ev.tournament_type || 'NLH').toUpperCase(),
    buyin_amount: Number(ev.buyin_amount) || 0,
    buyin_fee: Number(ev.buyin_fee) || 0,
    guaranteed_pool: Number(ev.guaranteed_pool) || 0,
    starting_chips: Number(ev.starting_chips) || null,
    scheduled_start: ev.scheduled_start || null,
    late_reg_open: Boolean(ev.late_reg_open),
    flight_label: ev.flight_label || null,
    is_multi_day: Boolean(ev.is_multi_day),
    entries_count: Number(ev.current_entries ?? ev.entries_count) || 0,
    max_entries: ev.max_entries != null ? Number(ev.max_entries) : null,
    express_eligible: expressEligible,
    express_register_url: '/api/commander-express-register',
  };
}
