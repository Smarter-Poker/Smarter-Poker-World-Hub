/**
 * Top poker cities by listed room count, plus major metros whose city
 * proper has no room (Chicago is the home market example). Ranking uses
 * the same directory rows the city pages render. Invents no city.
 */

import { cityTitleToSlug } from '../home-games/locationUtils.js';
import { US_STATES_BY_CODE } from '../home-games/locationUtils.js';
import { MAJOR_METRO_PAGES, majorMetroRooms } from './majorMetroPages.mjs';
import { isIntentListedVenue } from '../poker-near-me/intentPages.mjs';

export const TOP_POKER_CITY_LIMIT = 50;

function cityKey(state, city) {
  return `${String(state || '').toUpperCase()}/${cityTitleToSlug(city)}`;
}

export function rankPokerCitiesByVenueCount(venues = [], { limit = TOP_POKER_CITY_LIMIT } = {}) {
  const counts = new Map();
  for (const venue of Array.isArray(venues) ? venues : []) {
    if (!isIntentListedVenue(venue)) continue;
    const state = String(venue.state || '').trim().toUpperCase();
    const city = String(venue.city || '').trim();
    if (!US_STATES_BY_CODE[state] || !cityTitleToSlug(city)) continue;
    const key = cityKey(state, city);
    const current = counts.get(key) || { state, city, slug: cityTitleToSlug(city), venueCount: 0, metro: false };
    current.venueCount += 1;
    counts.set(key, current);
  }

  for (const metro of MAJOR_METRO_PAGES) {
    const key = cityKey(metro.stateCode, metro.city);
    if (counts.has(key)) continue;
    const rooms = majorMetroRooms(metro, venues);
    if (!rooms.length) continue;
    counts.set(key, {
      state: metro.stateCode,
      city: metro.city,
      slug: metro.slug,
      venueCount: rooms.length,
      metro: true,
    });
  }

  return [...counts.values()]
    .sort((a, b) => b.venueCount - a.venueCount || a.city.localeCompare(b.city) || a.state.localeCompare(b.state))
    .slice(0, Math.max(0, Number(limit) || TOP_POKER_CITY_LIMIT))
    .map((row, index) => ({
      ...row,
      rank: index + 1,
      path: `/hub/poker-near-me/in/${row.state.toLowerCase()}/${row.slug}`,
      weekendPath: `/hub/poker-near-me/in/${row.state.toLowerCase()}/${row.slug}/this-weekend`,
    }));
}

export function statesWithPokerRooms(venues = []) {
  const states = new Set();
  for (const venue of Array.isArray(venues) ? venues : []) {
    if (!isIntentListedVenue(venue)) continue;
    const state = String(venue.state || '').trim().toUpperCase();
    if (US_STATES_BY_CODE[state]) states.add(state);
  }
  return [...states].sort();
}
