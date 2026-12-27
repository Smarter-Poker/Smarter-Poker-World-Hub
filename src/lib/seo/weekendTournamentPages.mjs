/**
 * Weekend tournament pages stay live when this weekend has no published
 * events. The page then lists the next real upcoming tournaments, or the
 * rooms in that place. It never invents a tournament and never answers
 * with an empty shell.
 */

import { cityTitleToSlug } from '../home-games/locationUtils.js';
import { addDaysToIsoDate, isoDateInTimeZone } from '../poker-near-me/pnmToday.mjs';
import { tournamentsForIntent } from '../poker-near-me/intentPages.mjs';
import { tournamentEventNode } from '../poker-near-me/eventSchema.mjs';

export const WEEKEND_PAGE_REVALIDATE_S = 3600;
export const UPCOMING_WINDOW_DAYS = 14;

export function upcomingWindowDates(now = new Date(), days = UPCOMING_WINDOW_DAYS) {
  const today = isoDateInTimeZone(now);
  return Array.from({ length: days }, (_, i) => addDaysToIsoDate(today, i)).filter(Boolean);
}

export function filterTournamentsForPlace(rows, { state, city = null, dates }) {
  return tournamentsForIntent(rows, {
    state,
    city,
    intent: 'this-weekend',
    dates,
  });
}

export function weekendPageContent({ weekendRows = [], upcomingRows = [], rooms = [] }) {
  const weekend = Array.isArray(weekendRows) ? weekendRows : [];
  const upcoming = Array.isArray(upcomingRows) ? upcomingRows : [];
  const listedRooms = Array.isArray(rooms) ? rooms : [];
  if (weekend.length) {
    return { mode: 'weekend', tournaments: weekend, rooms: listedRooms };
  }
  if (upcoming.length) {
    return { mode: 'upcoming', tournaments: upcoming, rooms: listedRooms };
  }
  return { mode: 'rooms', tournaments: [], rooms: listedRooms };
}

export function weekendEventJsonLd(tournaments, pageUrl) {
  return (Array.isArray(tournaments) ? tournaments : [])
    .map((row) => tournamentEventNode(row, { pageUrl, type: 'Event', locationFallbackType: 'Place' }))
    .filter(Boolean);
}

export function cityNameFromSlug(venues, citySlug) {
  const wanted = cityTitleToSlug(citySlug);
  const match = (Array.isArray(venues) ? venues : [])
    .map((venue) => String(venue?.city || '').trim())
    .find((city) => city && cityTitleToSlug(city) === wanted);
  return match || '';
}
