/**
 * DOES THIS SERIES PLAY AT THIS ROOM (2026-11-30).
 *
 * The venue page's "Related Series" block asked /api/poker/series for its
 * default list, which is the 70 earliest-starting series of all time, and
 * then kept the ones at this venue that had not finished. All 70 were long
 * over, so the block was empty on every room page. The match now runs on the
 * server, over the current and upcoming catalog, through this one rule.
 *
 * A series belongs to a room when it carries the room's id, or when its venue
 * name and the room's name are the same name once alias-resolved and stripped
 * of generic descriptors ("Casino", "Poker Room"). A blank or very short
 * name never matches: every string contains '', and that once listed 22
 * unrelated series on every room page. Two different states never match.
 */
import { normalizeForMatch, normalizeVenueName, resolveVenueName } from './venueMatching.js';
export { normalizeForMatch, normalizeVenueName, resolveVenueName };

const MIN_KEY_LENGTH = 4;

export function seriesBelongsToVenue(series, venue) {
  if (!series || !venue) return false;
  if (venue.id !== undefined && venue.id !== null
    && series.venue_id !== undefined && series.venue_id !== null
    && String(series.venue_id) === String(venue.id)) return true;

  const venueKey = normalizeVenueName(venue.name || '');
  if (venueKey.length < MIN_KEY_LENGTH) return false;
  const seriesKey = normalizeVenueName(series.venue || series.venue_name || '');
  if (seriesKey.length < MIN_KEY_LENGTH) return false;

  const venueState = String(venue.state || '').trim().toUpperCase();
  const seriesState = String(series.state || '').trim().toUpperCase();
  if (venueState && seriesState && venueState !== seriesState) return false;

  return seriesKey === venueKey || seriesKey.includes(venueKey) || venueKey.includes(seriesKey);
}

/** A venue id from a query string: a positive integer, or null. */
export function parseSeriesVenueId(value) {
  const text = String(Array.isArray(value) ? value[0] : value ?? '').trim();
  if (!/^\d{1,10}$/.test(text)) return null;
  const id = Number(text);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}
