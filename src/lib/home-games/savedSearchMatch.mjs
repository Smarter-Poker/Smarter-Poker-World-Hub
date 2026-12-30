// Home Games saved searches: the ONE definition of what a saved search asks
// discovery for, which listed games match it, and how a match is fingerprinted.
//
// The Home Games directory page (pages/hub/home-games.js, through
// NightDirectory.jsx) and the server alert sweep
// (src/lib/home-games/savedSearchAlerts.mjs) both import this file. A second
// copy of any rule here would let the page show one set of games and the alert
// announce another; __tests__/home-game-saved-search-one-matcher.law.test.mjs
// refuses one.
//
// Everything here is pure and reads only what the public discovery API
// returns. No address, exact coordinate or member identity passes through.
import { gameStart } from './playerSchedule.mjs';
import { matchesListingChoices } from './amenityFilters.mjs';
import { parsePlace } from './locationUtils.js';
import { TRIP_NIGHTS, tripNights } from './travelSearch.mjs';

export const SAVED_SEARCH_LIMIT = 8;
export const SAVED_SEARCH_NAME_MAX = 40;
export const SAVED_SEARCH_SEEN_MAX = 500;
export const DISCOVERY_PAGE_SIZE = 100;
/** The directory reads at most this many discovery pages before it refuses. */
export const DISCOVERY_MAX_PAGES = 501;

/** The shape a saved search holds: strings, booleans and a radius. Nothing else. */
export function validSavedValue(value) {
  return typeof value?.search === 'string' && typeof value.sortBy === 'string'
    && !!value.filters && typeof value.filters === 'object'
    && ['gameType', 'selectedState', 'format'].every(k => typeof value.filters[k] === 'string')
    && ['string', 'number'].includes(typeof value.filters.radius)
    && ['tripCity', 'tripFrom', 'tripTo', 'tripStakes'].every(k => value.filters.tripCity === undefined
      ? value.filters[k] === undefined : typeof value.filters[k] === 'string')
    // A named night ("Tonight") is kept by name, never as the date it was saved on.
    && (value.filters.tripWhen === undefined
      || (value.filters.tripCity !== undefined && Object.hasOwn(TRIP_NIGHTS, value.filters.tripWhen)))
    && (value.filters.tripZone === undefined || (typeof value.filters.tripZone === 'string' && value.filters.tripZone.length <= 64))
    && !!value.prefs && typeof value.prefs === 'object' && !Array.isArray(value.prefs)
    && Object.values(value.prefs).every(v => ['string', 'boolean'].includes(typeof v));
}

/**
 * Whether two saved values ask for the same thing. The account stores a value
 * as jsonb, which does not keep key order, a radius read from the address bar is
 * a string while the select sets a number, and a night filter switched on and
 * off again is false or empty rather than absent. None of those is a different
 * search, so compare what is asked, never the text of the object.
 */
export function sameSavedValue(a, b) {
  if (!validSavedValue(a) || !validSavedValue(b)) return false;
  const radius = v => (searchUsesLocation(v) ? String(v.filters.radius) : 'Any');
  const night = v => Object.keys(v.prefs).filter(k => v.prefs[k]).sort().map(k => [k, v.prefs[k]]);
  return a.search === b.search && a.sortBy === b.sortBy && radius(a) === radius(b)
    && ['gameType', 'selectedState', 'format'].every(k => a.filters[k] === b.filters[k])
    && ['tripCity', 'tripFrom', 'tripTo', 'tripStakes', 'tripWhen'].every(k => a.filters[k] === b.filters[k])
    && JSON.stringify(night(a)) === JSON.stringify(night(b));
}

export function validSavedName(name) {
  return typeof name === 'string' && name.trim().length > 0 && name.trim().length <= SAVED_SEARCH_NAME_MAX;
}

/**
 * A search with a radius needs to know roughly where the player is. A trip or
 * a typed place ("Austin, TX") says where to look, so it does not: until
 * 2026-12-30 the radius around home then dropped every game in that place.
 */
export function searchUsesLocation(value) {
  const radius = value?.filters?.radius;
  return !value?.filters?.tripCity && !parsePlace(value?.search) && radius != null && radius !== '' && radius !== 'Any';
}

/** The value to store: a radius the search does not use is not kept, so no location is asked for. */
export function storedSearchValue(value) {
  return searchUsesLocation(value) || !value?.filters ? value : { ...value, filters: { ...value.filters, radius: 'Any' } };
}

/**
 * The only location a saved search may keep: two decimals (about a mile),
 * the precision openSeatsNearby.mjs already sends to discovery.
 */
export function coarsePoint(location) {
  const lat = Number(location?.lat);
  const lng = Number(location?.lng);
  if (location?.lat == null || location?.lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)
    || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat: Math.round(lat * 100) / 100, lng: Math.round(lng * 100) / 100 };
}

/**
 * Why a search cannot be alerted, or null when it can.
 *  - 'personal': Friends Attending and Playing Now are answered only inside the
 *    player's own signed-in session, so no server check can evaluate them.
 *  - 'location': the search has a radius and no location is available.
 */
export function alertBlocker(value, location) {
  if (!validSavedValue(value)) return 'invalid';
  if (value.prefs.friends || value.prefs.now) return 'personal';
  if (searchUsesLocation(value) && !coarsePoint(location)) return 'location';
  return null;
}

/**
 * The discovery request for a saved value. A state or a search term searches
 * nationally unless a manual search area is required. Otherwise a radius with a known location searches around it.
 */
export function discoveryParams(value, location, { keepRadius = false, now = Date.now() } = {}) {
  const filters = value?.filters || {};
  const search = String(value?.search || '').trim();
  const params = { limit: String(DISCOVERY_PAGE_SIZE) };
  const state = filters.selectedState && filters.selectedState !== 'all' ? filters.selectedState : '';
  if (state) params.state = state;
  if (search) params.search = search;
  if (filters.tripCity != null) {
    params.city = filters.tripCity;
    const nights = tripNights(filters, now);
    params.trip_from = nights.from;
    params.trip_to = nights.to;
    params.trip_format = filters.format;
    params.trip_game = filters.gameType;
    params.trip_stakes = filters.tripStakes || '';
  }
  if ((keepRadius || (!state && !search)) && searchUsesLocation(value) && location?.lat != null && location?.lng != null) {
    params.lat = String(location.lat);
    params.lng = String(location.lng);
    params.radius_miles = String(Math.min(Number(filters.radius) || 100, 500));
  }
  return params;
}

const amount = v => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

/** The next game's own buy-in when it lists one, otherwise the group's usual one. */
function buyinRange(g) {
  const next = [amount(g.next_game_buyin_min), amount(g.next_game_buyin_max)];
  const [min, max] = next.some(v => v != null) ? next : [amount(g.typical_buyin_min), amount(g.typical_buyin_max)];
  return { buyin_min: min, buyin_max: max };
}

/** Whether a player can sit down for this much. An unlisted buy-in is never assumed to fit. */
export function buyinFits(row, max) {
  const least = row?.buyin_min ?? row?.buyin_max;
  return least != null && least <= Number(max);
}

/** The listing fields every Home Games card and filter reads from a discovery group. */
export function listingFields(g) {
  return {
    page_verified: g.page_verified,
    host_verified: g.host_verified === true,
    host_reliability: g.host_reliability || null,
    amenities: g.amenities || [],
    confirmed: g.host_confirmed,
    welcoming: g.new_players_welcome,
    requires_approval: g.requires_approval,
    frequency: g.frequency,
    variant: g.next_game_type || g.default_game_type,
    stakes: g.next_game_stakes || g.default_stakes,
    format: g.next_game_format,
    next_game_id: g.next_game_id || null,
    next_game_rsvp_closed: g.next_game_rsvp_closed === true,
    next_game_format: g.next_game_format,
    next_game_structure: g.next_game_structure,
    next_game_starting_stack: g.next_game_starting_stack,
    next_game_time: g.next_game_time,
    next_game_zone: g.next_game_zone,
    next_game_date: g.next_game_date || null,
    start: g.next_game_date ? gameStart({ scheduled_date: g.next_game_date,
      start_time: g.next_game_time, timezone: g.next_game_zone }) : null,
    next_game_title: g.next_game_title || null,
    next_game_seats_left: g.next_game_rsvp_closed ? null : g.next_game_seats_left ?? null,
    distance_mi: g.distance_miles ?? null,
    ...buyinRange(g),
  };
}

/**
 * A discovery group as the directory row its filters read. The page adds its
 * own link (detailUrl); nothing that decides a match is added anywhere else.
 */
export function directoryRow(g) {
  const game = g.next_game_type || g.default_game_type;
  const stakes = g.next_game_stakes || g.default_stakes;
  return {
    id: g.id,
    slug: g.slug,
    club_code: g.club_code,
    name: g.name,
    description: g.description,
    city: g.city,
    state: g.state,
    latitude: g.latitude ?? null,
    longitude: g.longitude ?? null,
    distance_miles: g.distance_miles ?? null,
    venue_type: 'home_game',
    default_game_type: game,
    default_stakes: stakes,
    typical_buyin_min: g.typical_buyin_min,
    typical_buyin_max: g.typical_buyin_max,
    typical_day: g.typical_day,
    typical_time: g.typical_time,
    max_players: g.max_players || null,
    host_display_name: g.host?.display_name || null,
    host_avatar_url: g.host?.avatar_url || null,
    member_count: g.member_count || 0,
    saves_count: g.follower_count || 0,
    games_hosted: g.games_hosted || 0,
    ...listingFields(g),
    cover_url: g.cover_url,
    avatar_url: g.avatar_url,
    games_offered: g.games_offered?.length ? g.games_offered : game ? [`${(game || '').toUpperCase()}${stakes ? ' ' + stakes : ''}`.trim()] : [],
    schedule: [g.frequency, g.typical_day].filter(Boolean).join(' · ') || null,
    trust_score: null,
    distance_mi: g.distance_miles ?? null,
    has_tournaments: !!g.next_game_id && !!g.next_game_date && g.next_game_format === 'tournament',
  };
}

/**
 * A row can move between pages while activity changes, so a group can arrive
 * twice. One row per group: its first position, with the copy read last.
 */
export function uniqueGroups(groups) {
  return Array.from(new Map((Array.isArray(groups) ? groups : []).filter(g => g?.id != null).map(g => [String(g.id), g])).values());
}

export function browseGames(rows, details, prefs, now = Date.now()) {
  const games = [];
  for (const row of rows) {
    const personal = details[row.id];
    const live = personal?.live === true;
    const friends = personal?.friends || 0;
    const soon = row.start != null && row.start >= now && row.start <= now + 3 * 3600000;
    const recurring = ['daily', 'weekly', 'biweekly', 'monthly'].includes(row.frequency);
    const day = row.next_game_date ? new Date(row.next_game_date + 'T12:00Z').getUTCDay() : -1;
    if ((prefs.date && prefs.date !== row.next_game_date)
      || (prefs.day && Number(prefs.day) !== day)
      || (prefs.start && (!row.next_game_time || row.next_game_time.slice(0, 5) < prefs.start))
      || (prefs.format && prefs.format !== row.format)
      || (prefs.variant && row.variant !== prefs.variant)
      || (prefs.stakes && row.stakes !== prefs.stakes)
      || (prefs.inviteOnly && !row.amenities?.includes('invite_only'))
      || (prefs.invite && !row.amenities?.includes('invite'))
      || (prefs.serverIds ? !prefs.serverIds.has(String(row.id)) : !matchesListingChoices(row.amenities, prefs))
      || (prefs.welcoming && !row.welcoming) || (prefs.confirmed && !row.confirmed)
      || (prefs.entry === 'instant' && row.requires_approval !== false)
      || (prefs.entry === 'approval' && !row.requires_approval)
      || (prefs.open && !(row.next_game_seats_left > 0))
      || (prefs.now && !live) || (prefs.soon && !soon) || (prefs.verified && !row.page_verified)
      || (prefs.hostVerified && row.host_verified !== true)
      || (prefs.maxBuyin && !buyinFits(row, prefs.maxBuyin))
      || (prefs.recurring && !recurring) || (prefs.friends && !friends)) continue;
    const rank = (friends ? 16 : 0) + (live ? 8 : 0) + (soon ? 4 : 0)
      + (row.next_game_seats_left > 0 ? 2 : 0) + (row.page_verified ? 1 : 0);
    games.push({ row, live, friends, soon, recurring, rank, member: personal?.member });
  }
  return games.sort((a, b) => {
    if (prefs.sort === 'preserve') return 0;
    if (prefs.sort === 'start') return (a.row.start ?? Infinity) - (b.row.start ?? Infinity);
    if (prefs.sort !== 'distance' && a.rank !== b.rank) return b.rank - a.rank;
    return (a.row.distance_mi ?? Infinity) - (b.row.distance_mi ?? Infinity);
  });
}

export function haversineMiles(lat1, lng1, lat2, lng2) {
  const R = 3958.8;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * The directory's own filters (search text, state, game, format, radius) over
 * rows the night filters already kept. Rows gain `_distance` when a location is
 * known; a row whose distance is unknown is never dropped by the radius.
 */
export function directoryFilter(rows, value, location, now = Date.now()) {
  const filters = value?.filters || {};
  let filtered = rows;
  if (filters.tripCity != null) {
    const { from, to } = tripNights(filters, now);
    filtered = filtered.filter(row => row.next_game_date &&
      (!from || (row.next_game_date >= from && row.next_game_date <= to)) &&
      (!filters.tripCity || String(row.city || '').toLowerCase() === filters.tripCity.toLowerCase()));
  }
  const search = String(value?.search || '').trim();
  if (search) {
    const lower = search.toLowerCase();
    const place = parsePlace(search);
    const city = place?.city.toLowerCase();
    filtered = filtered.filter(v =>
      (place && v.state === place.state && (v.city || '').toLowerCase().includes(city)) ||
      (v.name || '').toLowerCase().includes(lower) ||
      (v.city || '').toLowerCase().includes(lower) ||
      (v.state || '').toLowerCase().includes(lower));
  }
  if (filters.selectedState && filters.selectedState !== 'all') {
    filtered = filtered.filter(v => v.state === filters.selectedState);
  }
  if (filters.gameType && filters.gameType !== 'all') {
    const targetGame = String(filters.gameType).toLowerCase();
    filtered = filtered.filter(v => {
      const raw = String(v.default_game_type || '').toLowerCase();
      const offered = Array.isArray(v.games_offered) ? v.games_offered.join(' ').toLowerCase() : '';
      if (targetGame === 'nlh') return raw === 'nlh' || raw === 'nlhe' || offered.includes('nlh') || offered.includes('hold');
      if (targetGame === 'plo') return raw.startsWith('plo') || offered.includes('plo') || offered.includes('omaha');
      if (targetGame === 'mixed') return raw === 'mixed' || offered.includes('mixed') || offered.includes('horse') || offered.includes('dealer');
      return raw.includes(targetGame) || offered.includes(targetGame);
    });
  }
  if (filters.format && filters.format !== 'all') {
    filtered = filtered.filter(v => {
      const fmt = String(v.next_game_format || '').toLowerCase();
      if (filters.format === 'tournament') return fmt === 'tournament';
      return fmt === 'cash' || (!fmt && Boolean(v.default_stakes));
    });
  }
  if (location && !filters.tripCity) {
    filtered = filtered.map(v => {
      const apiDist = v.distance_miles != null && Number.isFinite(Number(v.distance_miles))
        ? Number(v.distance_miles)
        : null;
      const coordDist = (v.latitude && v.longitude)
        ? haversineMiles(location.lat, location.lng, v.latitude, v.longitude)
        : null;
      return { ...v, _distance: apiDist ?? coordDist ?? null };
    });
    if (searchUsesLocation(value)) {
      const maxMiles = Number(filters.radius);
      filtered = filtered.filter(v => v._distance == null || v._distance <= maxMiles);
    }
  }
  return filtered;
}

/** A game is a new or updated match when its id, start or seat availability changes. */
export function matchFingerprint(row) {
  return [row.id, row.next_game_date, row.next_game_time, row.next_game_seats_left > 0].join(':');
}

export function matchFingerprints(rows) {
  return rows.map(matchFingerprint);
}

/**
 * Every listed game a saved value matches, from discovery groups alone. This
 * is the server's path: no signed-in session, so the personal night filters
 * (friends, playing now) are off, exactly as they are for a signed-out page.
 */
export function savedSearchMatches(value, groups, { location = null, now = Date.now() } = {}) {
  const rows = uniqueGroups(groups).map(directoryRow);
  const prefs = { ...value.prefs, now: false, friends: false, sort: 'preserve' };
  return directoryFilter(browseGames(rows, {}, prefs, now).map(game => game.row), value, location, now);
}

/**
 * Matches worth an alert: new since `seen`, with RSVPs open and at least one
 * open seat (listingFields hides the seat count once RSVPs close), and a
 * public page of their own to link to.
 */
export function freshOpenMatches(rows, seen) {
  const known = new Set(Array.isArray(seen) ? seen : []);
  return rows.filter(row => row.next_game_date && row.next_game_seats_left > 0
    && typeof row.slug === 'string' && /^[a-z0-9_-]+$/i.test(row.slug)
    && !known.has(matchFingerprint(row)));
}


// Continue even across an empty page. Publication and listing filters may
// remove every group on a page without exhausting the underlying cursor.
export async function discoverPages(readPage, enough = () => false) {
  const rows = new Map();
  let offset = 0;
  for (let page = 0; page < DISCOVERY_MAX_PAGES; page++) {
    const result = await readPage(offset);
    if (!result?.success || !Array.isArray(result.groups)) throw new Error('Discovery Unavailable');
    for (const group of result.groups) if (group?.id) rows.set(String(group.id), group);
    const current = [...rows.values()];
    if (!result.pagination?.has_more || enough(current)) return current;
    const next = result.pagination.next_offset;
    if (!Number.isSafeInteger(next) || next <= offset) throw new Error('Invalid Discovery Page');
    offset = next;
  }
  throw new Error('Narrow The Search Area And Try Again');
}
