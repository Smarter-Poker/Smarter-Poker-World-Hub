/**
 * Crawlable Poker Near Me location coverage built only from real directory rows.
 * Never invents a city, state or venue. Empty input yields empty lists.
 *
 * Kept free of server imports so the discovery SEO law can run with no install.
 */

import {
  US_STATES_BY_CODE,
  cityTitleToSlug,
  stateCodeToName,
  stateCodeToSlug,
} from '../home-games/locationUtils.js';

export function pokerNearMeLocationCoverage(venues = [], { stateLimit = 12, cityLimit = 16 } = {}) {
  const rows = Array.isArray(venues) ? venues : [];
  const stateCounts = new Map();
  const cityCounts = new Map();

  for (const venue of rows) {
    const city = String(venue?.city || '').trim();
    const state = String(venue?.state || '').trim().toUpperCase();
    if (!US_STATES_BY_CODE[state]) continue;

    const currentState = stateCounts.get(state) || {
      name: stateCodeToName(state),
      code: state,
      venueCount: 0,
      cities: new Set(),
      href: `/hub/poker-near-me/in/${stateCodeToSlug(state)}`,
    };
    currentState.venueCount += 1;
    if (city) currentState.cities.add(city.toLowerCase());
    stateCounts.set(state, currentState);

    if (!city) continue;
    const key = `${state}:${city.toLowerCase()}`;
    const currentCity = cityCounts.get(key) || {
      name: city,
      state,
      venueCount: 0,
      href: `/hub/poker-near-me/in/${stateCodeToSlug(state)}/${cityTitleToSlug(city)}`,
    };
    currentCity.venueCount += 1;
    cityCounts.set(key, currentCity);
  }

  const states = [...stateCounts.values()]
    .map((state) => ({
      name: state.name,
      code: state.code,
      venueCount: state.venueCount,
      cityCount: state.cities.size,
      href: state.href,
    }))
    .sort((a, b) => b.venueCount - a.venueCount || a.name.localeCompare(b.name))
    .slice(0, stateLimit);

  const cities = [...cityCounts.values()]
    .sort((a, b) => b.venueCount - a.venueCount || a.name.localeCompare(b.name))
    .slice(0, cityLimit);

  return {
    venueCount: rows.length,
    states,
    cities,
  };
}
