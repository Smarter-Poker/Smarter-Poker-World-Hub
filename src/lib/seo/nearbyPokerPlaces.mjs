/**
 * Nearby state and city links built only from directory rows that exist.
 * Adjacency is a geographic fact. A neighbor with no listed room is omitted.
 */

import {
  cityTitleToSlug,
  stateCodeToName,
  stateCodeToSlug,
} from '../home-games/locationUtils.js';

export const US_STATE_NEIGHBORS = Object.freeze({
  AL: ['FL', 'GA', 'MS', 'TN'],
  AK: [],
  AZ: ['CA', 'CO', 'NM', 'NV', 'UT'],
  AR: ['LA', 'MO', 'MS', 'OK', 'TN', 'TX'],
  CA: ['AZ', 'NV', 'OR'],
  CO: ['AZ', 'KS', 'NE', 'NM', 'OK', 'UT', 'WY'],
  CT: ['MA', 'NY', 'RI'],
  DC: ['MD', 'VA'],
  DE: ['MD', 'NJ', 'PA'],
  FL: ['AL', 'GA'],
  GA: ['AL', 'FL', 'NC', 'SC', 'TN'],
  HI: [],
  IA: ['IL', 'MN', 'MO', 'NE', 'SD', 'WI'],
  ID: ['MT', 'NV', 'OR', 'UT', 'WA', 'WY'],
  IL: ['IA', 'IN', 'KY', 'MO', 'WI'],
  IN: ['IL', 'KY', 'MI', 'OH'],
  KS: ['CO', 'MO', 'NE', 'OK'],
  KY: ['IL', 'IN', 'MO', 'OH', 'TN', 'VA', 'WV'],
  LA: ['AR', 'MS', 'TX'],
  MA: ['CT', 'NH', 'NY', 'RI', 'VT'],
  MD: ['DC', 'DE', 'PA', 'VA', 'WV'],
  ME: ['NH'],
  MI: ['IN', 'OH', 'WI'],
  MN: ['IA', 'ND', 'SD', 'WI'],
  MO: ['AR', 'IA', 'IL', 'KS', 'KY', 'NE', 'OK', 'TN'],
  MS: ['AL', 'AR', 'LA', 'TN'],
  MT: ['ID', 'ND', 'SD', 'WY'],
  NC: ['GA', 'SC', 'TN', 'VA'],
  ND: ['MN', 'MT', 'SD'],
  NE: ['CO', 'IA', 'KS', 'MO', 'SD', 'WY'],
  NH: ['MA', 'ME', 'VT'],
  NJ: ['DE', 'NY', 'PA'],
  NM: ['AZ', 'CO', 'OK', 'TX', 'UT'],
  NV: ['AZ', 'CA', 'ID', 'OR', 'UT'],
  NY: ['CT', 'MA', 'NJ', 'PA', 'VT'],
  OH: ['IN', 'KY', 'MI', 'PA', 'WV'],
  OK: ['AR', 'CO', 'KS', 'MO', 'NM', 'TX'],
  OR: ['CA', 'ID', 'NV', 'WA'],
  PA: ['DE', 'MD', 'NJ', 'NY', 'OH', 'WV'],
  RI: ['CT', 'MA'],
  SC: ['GA', 'NC'],
  SD: ['IA', 'MN', 'MT', 'ND', 'NE', 'WY'],
  TN: ['AL', 'AR', 'GA', 'KY', 'MO', 'MS', 'NC', 'VA'],
  TX: ['AR', 'LA', 'NM', 'OK'],
  UT: ['AZ', 'CO', 'ID', 'NM', 'NV', 'WY'],
  VA: ['DC', 'KY', 'MD', 'NC', 'TN', 'WV'],
  VT: ['MA', 'NH', 'NY'],
  WA: ['ID', 'OR'],
  WI: ['IA', 'IL', 'MI', 'MN'],
  WV: ['KY', 'MD', 'OH', 'PA', 'VA'],
  WY: ['CO', 'ID', 'MT', 'NE', 'SD', 'UT'],
});

export function nearbyStatesWithRooms(stateCode, venues = []) {
  const code = String(stateCode || '').toUpperCase();
  const neighbors = US_STATE_NEIGHBORS[code] || [];
  const counts = new Map();
  for (const venue of Array.isArray(venues) ? venues : []) {
    const state = String(venue?.state || '').toUpperCase();
    if (!neighbors.includes(state)) continue;
    counts.set(state, (counts.get(state) || 0) + 1);
  }
  return neighbors
    .filter((state) => counts.get(state) > 0)
    .map((state) => ({
      code: state,
      name: stateCodeToName(state),
      venueCount: counts.get(state),
      href: `/hub/poker-near-me/in/${stateCodeToSlug(state)}`,
    }));
}

export function siblingCitiesWithRooms({ stateCode, city, venues = [] } = {}) {
  const code = String(stateCode || '').toUpperCase();
  const current = cityTitleToSlug(city);
  const counts = new Map();
  for (const venue of Array.isArray(venues) ? venues : []) {
    if (String(venue?.state || '').toUpperCase() !== code) continue;
    const name = String(venue?.city || '').trim();
    if (!name) continue;
    const slug = cityTitleToSlug(name);
    if (!slug || slug === current) continue;
    const currentRow = counts.get(slug) || { name, slug, venueCount: 0 };
    currentRow.venueCount += 1;
    counts.set(slug, currentRow);
  }
  return [...counts.values()]
    .sort((a, b) => b.venueCount - a.venueCount || a.name.localeCompare(b.name))
    .map((row) => ({
      ...row,
      href: `/hub/poker-near-me/in/${stateCodeToSlug(code)}/${row.slug}`,
    }));
}
