/**
 * Major metros whose city proper has no listed poker room, but whose nearby
 * directory rooms are real. The city URL stays the search address. The page
 * lists those nearby rooms and invents none.
 */

import { cityTitleToSlug } from '../home-games/locationUtils.js';
import { nearbyRoomsFromAnchor } from '../poker-near-me/nearbyRooms.mjs';

export const MAJOR_METRO_PAGES = Object.freeze([
  { stateCode: 'IL', city: 'Chicago', slug: 'chicago', lat: 41.8781, lng: -87.6298, radiusMiles: 90 },
  { stateCode: 'CA', city: 'Los Angeles', slug: 'los-angeles', lat: 34.0522, lng: -118.2437, radiusMiles: 60 },
  { stateCode: 'AZ', city: 'Phoenix', slug: 'phoenix', lat: 33.4484, lng: -112.074, radiusMiles: 60 },
  { stateCode: 'CA', city: 'San Diego', slug: 'san-diego', lat: 32.7157, lng: -117.1611, radiusMiles: 60 },
  { stateCode: 'IN', city: 'Indianapolis', slug: 'indianapolis', lat: 39.7684, lng: -86.1581, radiusMiles: 60 },
  { stateCode: 'CO', city: 'Denver', slug: 'denver', lat: 39.7392, lng: -104.9903, radiusMiles: 60 },
  { stateCode: 'MA', city: 'Boston', slug: 'boston', lat: 42.3601, lng: -71.0589, radiusMiles: 60 },
  { stateCode: 'TN', city: 'Nashville', slug: 'nashville', lat: 36.1627, lng: -86.7816, radiusMiles: 60 },
  { stateCode: 'TN', city: 'Memphis', slug: 'memphis', lat: 35.1495, lng: -90.049, radiusMiles: 60 },
  { stateCode: 'GA', city: 'Atlanta', slug: 'atlanta', lat: 33.749, lng: -84.388, radiusMiles: 60 },
  { stateCode: 'MN', city: 'Minneapolis', slug: 'minneapolis', lat: 44.9778, lng: -93.265, radiusMiles: 60 },
]);

export function findMajorMetro(stateCode, city) {
  const state = String(stateCode || '').trim().toUpperCase();
  const slug = cityTitleToSlug(city);
  return MAJOR_METRO_PAGES.find((metro) => metro.stateCode === state && metro.slug === slug) || null;
}

export function majorMetroRooms(metro, venues = []) {
  if (!metro) return [];
  return nearbyRoomsFromAnchor({
    anchor: { lat: metro.lat, lng: metro.lng },
    venues,
    maxMiles: metro.radiusMiles,
    limit: 16,
  });
}

export function majorMetroSitemapPaths(venues = []) {
  return MAJOR_METRO_PAGES
    .filter((metro) => majorMetroRooms(metro, venues).length > 0)
    .map((metro) => `/hub/poker-near-me/in/${metro.stateCode.toLowerCase()}/${metro.slug}`);
}
