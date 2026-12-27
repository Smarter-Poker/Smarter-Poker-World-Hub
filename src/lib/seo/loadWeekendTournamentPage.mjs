import { fetchPokerVenueLocation, resolveStateSlug } from '../poker-near-me/locationPages.js';
import { findMajorMetro, majorMetroRooms } from './majorMetroPages.mjs';
import { cityTitleToSlug } from '../home-games/locationUtils.js';
import {
  fetchIntentRows,
  publicTournamentRow,
  weekendWindowDates,
} from '../poker-near-me/intentPagesServer.mjs';
import {
  cityNameFromSlug,
  filterTournamentsForPlace,
  upcomingWindowDates,
  weekendPageContent,
} from './weekendTournamentPages.mjs';

const SITE_ORIGIN = 'https://smarter.poker';

export async function loadWeekendTournamentPage({ stateSlug, citySlug = null }) {
  const state = resolveStateSlug(stateSlug);
  if (!state) return { notFound: true };

  const location = await fetchPokerVenueLocation({ state: state.code });
  if (location.degraded && !(location.venues || []).length) {
    return { unavailable: true, state, city: null, content: weekendPageContent({}), rooms: [] };
  }

  let city = null;
  let rooms = location.venues || [];
  if (citySlug) {
    const requested = String(citySlug).trim();
    city = cityNameFromSlug(rooms, requested);
    const metro = findMajorMetro(state.code, requested);
    if (!city && metro) {
      const national = await fetchPokerVenueLocation({ state: undefined }).catch(() => ({ venues: [] }));
      rooms = majorMetroRooms(metro, national.venues || []);
      city = metro.city;
    } else if (city) {
      rooms = rooms.filter((venue) => cityTitleToSlug(venue.city) === cityTitleToSlug(city));
      if (!rooms.length && metro) {
        const national = await fetchPokerVenueLocation({ state: undefined }).catch(() => ({ venues: [] }));
        rooms = majorMetroRooms(metro, national.venues || []);
      }
    }
    if (!city || !rooms.length) return { notFound: true };
  } else if (!rooms.length) {
    return { notFound: true };
  }

  const weekendDates = weekendWindowDates();
  const upcomingDates = upcomingWindowDates();
  const weekend = weekendDates.length
    ? await fetchIntentRows({ origin: SITE_ORIGIN, dates: weekendDates, state: state.code })
    : { complete: true, rows: [] };
  const upcoming = await fetchIntentRows({ origin: SITE_ORIGIN, dates: upcomingDates, state: state.code });
  if (!weekend.complete && !upcoming.complete) {
    return { unavailable: true, state, city, content: weekendPageContent({ rooms }), rooms };
  }

  const weekendRows = weekend.complete
    ? filterTournamentsForPlace(weekend.rows, { state: state.code, city, dates: weekendDates }).map(publicTournamentRow)
    : [];
  const upcomingRows = upcoming.complete
    ? filterTournamentsForPlace(upcoming.rows, { state: state.code, city, dates: upcomingDates }).map(publicTournamentRow)
    : [];

  return {
    state,
    city,
    rooms,
    unavailable: false,
    content: weekendPageContent({ weekendRows, upcomingRows, rooms }),
  };
}
