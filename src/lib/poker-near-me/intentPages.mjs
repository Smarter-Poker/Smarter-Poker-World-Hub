/**
 * SEARCH-INTENT LANDING PAGES FOR POKER NEAR ME (2026-12-01).
 *
 * People search the directory by what they want to play and when, not only
 * by place: "PLO games in Texas", "daily poker tournaments under $100 in
 * Florida", "poker tournaments this weekend in Las Vegas". The directory
 * already answered "poker rooms in <state>" and "<city>"
 * (/hub/poker-near-me/in/...), the national weekend page and the national
 * game guides (/poker-rooms/by-game). These are the missing combinations:
 *
 *   /hub/poker-near-me/in/<state>/games/<game>              rooms with that game
 *   /hub/poker-near-me/in/<state>/tournaments/under-100     next 7 days, $100 or less
 *   /hub/poker-near-me/in/<state>/tournaments/this-weekend  Friday to Sunday
 *   /hub/poker-near-me/in/<state>/<city>/this-weekend       Friday to Sunday
 *
 * A PAGE EXISTS ONLY WHEN IT HAS SOMETHING TO SAY. Thin pages cost the
 * whole site in search, so every page has a floor of real rooms or real
 * tournaments (the constants below). The page, the sitemap and every
 * internal link apply the same functions in this module to the same data,
 * so a URL is listed or linked only when the page would answer 200, and a
 * page under its floor answers 404.
 *
 * Pure: no network, no database. Server loading is intentPagesServer.mjs.
 * __tests__/pnm-intent-landing-pages.law.test.mjs holds the rules in place.
 */
import { describeLateRegWindow } from './tournamentValue.mjs';
import { MAJOR_METRO_PAGES } from '../seo/majorMetroPages.mjs';
import { milesFrom } from './localDiscovery.mjs';
import { US_STATES_BY_CODE, cityTitleToSlug } from '../home-games/locationUtils.js';

export const MIN_GAME_ROOMS = 3;
export const MIN_STATE_TOURNAMENTS = 5;
export const MIN_STATE_TOURNAMENT_ROOMS = 2;
export const MIN_CITY_TOURNAMENTS = 5;
export const BUDGET_BUY_IN_LIMIT = 100;
export const BUDGET_WINDOW_DAYS = 7;

/** games_offered values (poker_venues) that each game page lists. */
export const INTENT_GAMES = Object.freeze([
  { slug: 'plo', label: 'PLO', title: 'PLO Games', values: ['PLO'] },
  { slug: 'limit-holdem', label: "Limit Hold'em", title: "Limit Hold'em Games", values: ['Limit HE'] },
  { slug: 'mixed-games', label: 'Mixed Games', title: 'Mixed Games', values: ['Mixed'] },
  { slug: 'limit-omaha', label: 'Limit Omaha', title: 'Limit Omaha Games', values: ['Limit Omaha'] },
  { slug: 'big-o', label: 'Big O', title: 'Big O Games', values: ['Big O'] },
  { slug: 'seven-card-stud', label: 'Seven Card Stud', title: 'Seven Card Stud Games', values: ['7-Stud'] },
]);

export const STATE_TOURNAMENT_INTENTS = Object.freeze(['under-100', 'this-week', 'this-weekend']);
export const CITY_TOURNAMENT_INTENTS = Object.freeze(['this-week', 'this-weekend']);

const EXCLUDED_VENUE_TYPES = new Set(['series', 'tour', 'home_game']);

export function intentGameBySlug(slug) {
  return INTENT_GAMES.find((game) => game.slug === String(slug || '').toLowerCase()) || null;
}

/** The same listing rule the venue sitemap applies (sitemapRoutes.js). */
export function isIntentListedVenue(venue) {
  const id = String(venue?.id ?? '').trim();
  if (!id || !String(venue?.name ?? '').trim()) return false;
  if (EXCLUDED_VENUE_TYPES.has(String(venue?.venue_type ?? '').trim().toLowerCase())) return false;
  if (venue?.is_active === false || venue?.is_suppressed === true) return false;
  if (venue?.is_social_page === true || id.startsWith('sp-')) return false;
  return true;
}

export function venueOffersGame(venue, game) {
  if (!game || !Array.isArray(venue?.games_offered)) return false;
  const wanted = new Set(game.values.map((value) => value.toLowerCase()));
  return venue.games_offered.some((value) => wanted.has(String(value || '').trim().toLowerCase()));
}

/** Rooms in one state that list the game, by name. */
export function roomsForGame(venues, stateCode, game) {
  const state = String(stateCode || '').toUpperCase();
  return (Array.isArray(venues) ? venues : [])
    .filter((venue) => isIntentListedVenue(venue)
      && String(venue.state || '').trim().toUpperCase() === state
      && venueOffersGame(venue, game))
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));
}

export function gamePagePath(stateCode, gameSlug) {
  return `/hub/poker-near-me/in/${String(stateCode).toLowerCase()}/games/${gameSlug}`;
}

export function stateTournamentPagePath(stateCode, intent) {
  return `/hub/poker-near-me/in/${String(stateCode).toLowerCase()}/tournaments/${intent}`;
}

export function cityTournamentPagePath(stateCode, city, intent) {
  return `/hub/poker-near-me/in/${String(stateCode).toLowerCase()}/${cityTitleToSlug(city)}/${intent}`;
}

/** The days a page covers, in words. */
export function intentWindowWords(intent) {
  return intent === 'this-weekend' ? 'This Friday To Sunday' : 'In The Next Seven Days';
}

/** Every (state, game) pair with enough rooms for a page. */
export function gameIntentInventory(venues) {
  const out = [];
  const states = new Set((Array.isArray(venues) ? venues : [])
    .map((venue) => String(venue?.state || '').trim().toUpperCase())
    .filter((code) => US_STATES_BY_CODE[code]));
  for (const state of [...states].sort()) {
    for (const game of INTENT_GAMES) {
      const rooms = roomsForGame(venues, state, game);
      if (rooms.length >= MIN_GAME_ROOMS) {
        out.push({ state, game: game.slug, count: rooms.length, path: gamePagePath(state, game.slug) });
      }
    }
  }
  return out;
}

function buyInOf(row) {
  const value = Number(row?.buy_in);
  return Number.isFinite(value) ? value : null;
}

function isRoomRow(row) {
  const id = Number(row?.venue_id);
  return Number.isSafeInteger(id) && id > 0 && Boolean(String(row?.venue_name || '').trim());
}

/** "Under $100": a stored buy-in above zero and at most the limit. */
export function isBudgetTournament(row) {
  const buyIn = buyInOf(row);
  return buyIn !== null && buyIn > 0 && buyIn <= BUDGET_BUY_IN_LIMIT;
}

function dedupeRows(rows) {
  const seen = new Set();
  const out = [];
  for (const row of rows) {
    const key = [row.venue_id, String(row.event_date || '').slice(0, 10), String(row.start_time || ''), String(row.tournament_name || '').toLowerCase()].join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(row);
  }
  return out;
}

function sortRows(rows) {
  return [...rows].sort((a, b) => String(a.event_date).localeCompare(String(b.event_date))
    || minutesOf(a.start_time) - minutesOf(b.start_time)
    || String(a.venue_name).localeCompare(String(b.venue_name)));
}

function minutesOf(value) {
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?\s*([AP]M)?$/i.exec(String(value || '').trim());
  if (!match) return 24 * 60;
  let hour = Number(match[1]);
  const period = (match[3] || '').toUpperCase();
  if (period === 'PM' && hour !== 12) hour += 12;
  if (period === 'AM' && hour === 12) hour = 0;
  return hour * 60 + Number(match[2]);
}

/**
 * The tournaments one page lists. `rows` are /api/poker/daily-tournaments
 * rows for the dates the intent covers; `dates` limits them to that window.
 */
export function tournamentsForIntent(rows, { state, city = null, intent, dates, metro = null, now = null }) {
  const code = String(state || '').toUpperCase();
  const dateSet = new Set((dates || []).map((d) => String(d).slice(0, 10)));
  const citySlug = city ? cityTitleToSlug(city) : null;
  const picked = (Array.isArray(rows) ? rows : []).filter((row) => isRoomRow(row)
    && (metro ? milesFrom(metro, { lat: row.latitude, lng: row.longitude }) <= metro.radiusMiles
      : String(row.state || '').toUpperCase() === code)
    && dateSet.has(String(row.event_date || '').slice(0, 10))
    && (metro || !citySlug || cityTitleToSlug(row.city) === citySlug)
    && (intent !== 'under-100' || isBudgetTournament(row))
    && !(now && describeLateRegWindow(row, row.venue_timezone || row.timezone, now).status === 'started'));
  return sortRows(dedupeRows(picked));
}

export function roomCount(rows) {
  return new Set((rows || []).map((row) => Number(row.venue_id))).size;
}

/** Does a tournament page have enough to exist? */
export function tournamentPageQualifies(rows, { city = null } = {}) {
  if (city) return rows.length >= MIN_CITY_TOURNAMENTS;
  return rows.length >= MIN_STATE_TOURNAMENTS && roomCount(rows) >= MIN_STATE_TOURNAMENT_ROOMS;
}

/**
 * Every qualifying tournament page, from one national read of the rows for
 * the budget window and the weekend.
 */
export function tournamentIntentInventory(rows, { budgetDates, weekendDates, now = null }) {
  const out = [];
  const states = new Set();
  const citiesByState = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const code = String(row?.state || '').toUpperCase();
    if (!US_STATES_BY_CODE[code] || !isRoomRow(row)) continue;
    states.add(code);
    const city = String(row.city || '').trim();
    if (city && cityTitleToSlug(city)) {
      if (!citiesByState.has(code)) citiesByState.set(code, new Map());
      citiesByState.get(code).set(cityTitleToSlug(city), city);
    }
  }
  for (const state of [...states].sort()) {
    const budget = tournamentsForIntent(rows, { now, state, intent: 'under-100', dates: budgetDates });
    if (tournamentPageQualifies(budget)) {
      out.push({ state, intent: 'under-100', count: budget.length, path: stateTournamentPagePath(state, 'under-100') });
    }
    // The week is the same seven days the budget page covers.
    const windows = { 'this-week': budgetDates, 'this-weekend': weekendDates };
    for (const intent of CITY_TOURNAMENT_INTENTS) {
      const found = tournamentsForIntent(rows, { now, state, intent, dates: windows[intent] });
      if (tournamentPageQualifies(found)) out.push({ state, intent, count: found.length, path: stateTournamentPagePath(state, intent) });
    }
    for (const [, city] of [...(citiesByState.get(state) || new Map())].sort()) {
      for (const intent of CITY_TOURNAMENT_INTENTS) {
        const cityRows = tournamentsForIntent(rows, { now, state, city, intent, dates: windows[intent] });
        if (tournamentPageQualifies(cityRows, { city })) {
          out.push({ state, city, intent, count: cityRows.length, path: cityTournamentPagePath(state, city, intent) });
        }
      }
    }
  }
  // Chicago has no card room inside the city. Its page lists the rooms around it.
  for (const metro of MAJOR_METRO_PAGES) {
    if (citiesByState.get(metro.stateCode)?.has(metro.slug)) continue;
    for (const [intent, dates] of [['this-week', budgetDates], ['this-weekend', weekendDates]]) {
      const around = tournamentsForIntent(rows, { now, metro, intent, dates });
      if (tournamentPageQualifies(around, { city: metro.city })) {
        out.push({ state: metro.stateCode, city: metro.city, near: true, intent, count: around.length, path: cityTournamentPagePath(metro.stateCode, metro.city, intent) });
      }
    }
  }
  return out;
}

/** Title Case page titles (scripts/ci/check-title-case.mjs). */
export function gamePageTitle(game, stateName) {
  return `${game.title} In ${stateName}`;
}

export function tournamentPageTitle(intent, placeName, near = false) {
  return intent === 'under-100'
    ? `Daily Poker Tournaments Under $${BUDGET_BUY_IN_LIMIT} In ${placeName}`
    : `Poker Tournaments ${intent === 'this-week' ? 'This Week' : 'This Weekend'} ${near ? 'Near' : 'In'} ${placeName}`;
}
