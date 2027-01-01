/**
 * Pure pieces of the /api/poker/venues list answer, kept here so they can be
 * tested without the route (2026-11-30).
 */
import { parseTimeToMinutes } from './tournamentValue.mjs';
import { hasPublishedTournamentDate } from './publishedTournamentDate.mjs';

export function matchesScheduleDay(row, { date }) {
  return hasPublishedTournamentDate(row) && row.event_date === date;
}

/**
 * A room's tournaments on one date, in starting order, each once. A card that matched the
 * weekday alone listed four Saturdays as one (2027-01-01).
 */
export function scheduleOn(rows, date) {
  const at = (row) => parseTimeToMinutes(row.start_time) ?? 1440;
  return uniqueScheduleEntries((rows || []).filter((row) => matchesScheduleDay(row, { date }))).sort((a, b) => at(a) - at(b));
}

/** One entry per tournament as a card shows it (time, name, buy-in, game). */
export function uniqueScheduleEntries(rows) {
  const seen = new Set();
  return (rows || []).filter((row) => {
    const key = [
      String(row?.start_time || '').toLowerCase().replace(/\s+/g, ''),
      String(row?.tournament_name || '').toLowerCase().trim().replace(/\s+/g, ' '),
      Number(row?.buy_in || 0),
      String(row?.game_type || '').toLowerCase(),
    ].join('|');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * The number of listed rooms that match the request, for `total`.
 *
 * Measured 2026-11-29: `limit=200` answered 203 rows with `total: 203` (the
 * page plus three merged entries) and `has_more: true`, and the default call
 * said 471 against the directory's 467, because `total` was the length of
 * the answer, merged social pages included. When every match is in this
 * answer (first page, nothing more to fetch) the rooms in it are counted
 * after every filter; when the answer is one page of several, the database
 * count of the whole match is the total. Merged social pages, Home Games and
 * series/tour entries are not rooms.
 */
export function listedRoomTotal({ venues, matchedCount, offset = 0, hasMore = false }) {
  const rooms = (venues || []).filter((v) => v && v._merged_social !== true
    && !['series', 'tour', 'home_game'].includes(v.venue_type)).length;
  if (offset === 0 && !hasMore) return rooms;
  return Number.isFinite(matchedCount) ? matchedCount : offset + rooms;
}
