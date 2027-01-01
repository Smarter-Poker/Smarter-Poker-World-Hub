import { US_STATES_BY_CODE, cityTitleToSlug, isGroupPubliclyVisible } from './locationUtils.js';

export const HOME_GAME_DIRECTORY_PAGE_SIZE = 1_000;
export const HOME_GAME_DIRECTORY_MAX_ROWS = 50_000;
export const HOME_GAME_DIRECTORY_GROUP_CHUNK_SIZE = 400;

function queryFailure(message) {
  return new Error(message);
}

// Fetches every row deterministically and performs a one-row sentinel query at
// the ceiling. Callers therefore never mistake an implicit PostgREST cap for a
// complete directory response.
export async function fetchAllHomeGameDirectoryRows(
  queryPage,
  {
    pageSize = HOME_GAME_DIRECTORY_PAGE_SIZE,
    maxRows = HOME_GAME_DIRECTORY_MAX_ROWS,
  } = {},
) {
  if (typeof queryPage !== 'function') {
    return { rows: [], error: queryFailure('Home game directory query is unavailable'), complete: false };
  }

  const rows = [];
  let offset = 0;

  while (offset < maxRows) {
    const requested = Math.min(pageSize, maxRows - offset);
    let result;
    try {
      result = await queryPage(offset, offset + requested - 1);
    } catch (error) {
      return { rows: [], error, complete: false };
    }

    if (result?.error) return { rows: [], error: result.error, complete: false };
    const pageRows = Array.isArray(result?.data) ? result.data : [];
    rows.push(...pageRows);

    if (pageRows.length < requested) return { rows, error: null, complete: true };
    offset += pageRows.length;
  }

  let sentinel;
  try {
    sentinel = await queryPage(maxRows, maxRows);
  } catch (error) {
    return { rows: [], error, complete: false };
  }
  if (sentinel?.error) return { rows: [], error: sentinel.error, complete: false };
  if (Array.isArray(sentinel?.data) && sentinel.data.length > 0) {
    return {
      rows: [],
      error: queryFailure(`Home game directory exceeded ${maxRows} rows`),
      complete: false,
    };
  }

  return { rows, error: null, complete: true };
}

export async function fetchHomeGameGroupsInChunks(
  groupIds,
  queryChunk,
  { chunkSize = HOME_GAME_DIRECTORY_GROUP_CHUNK_SIZE } = {},
) {
  const ids = Array.from(new Set((groupIds || []).filter(Boolean).map(String)));
  const rows = [];

  for (let index = 0; index < ids.length; index += chunkSize) {
    let result;
    try {
      result = await queryChunk(ids.slice(index, index + chunkSize));
    } catch (error) {
      return { rows: [], error, complete: false };
    }
    if (result?.error) return { rows: [], error: result.error, complete: false };
    rows.push(...(Array.isArray(result?.data) ? result.data : []));
  }

  return { rows, error: null, complete: true };
}

export function markHomeGameDirectoryUnavailable(res) {
  if (!res) return;
  res.statusCode = 503;
  res.setHeader('Retry-After', '60');
  res.setHeader('Cache-Control', 'no-store');
}

export function homeGameDirectoryUnavailable(res, props) {
  markHomeGameDirectoryUnavailable(res);
  return {
    props: {
      ...props,
      directoryUnavailable: true,
    },
  };
}

// Where each town with a public poker night is, to the nearest hundredth of a degree, from
// GeoNames. It is the town and never the venue, so a distance is a whole number of miles to
// the town. Names are matched whole: a lookup by part of a name put Sheridan, Illinois at
// Fort Sheridan and Milton, Georgia at Hamilton (2027-01-01). A town that is not here has no
// distance and is listed after the ones that do.
const TOWNS = {
  AL: {"Homewood":[33.47,-86.8]},
  AZ: {"Mesa":[33.42,-111.82],"Phoenix":[33.45,-112.07],"Prescott Valley":[34.61,-112.32]},
  CA: {"Bakersfield":[35.37,-119.02],"Camarillo":[34.22,-119.04],"Cathedral City":[33.78,-116.47],"Costa Mesa":[33.64,-117.92],"Norco":[33.93,-117.55],"Redondo Beach":[33.85,-118.39],"San Diego":[32.72,-117.16],"San Francisco":[37.77,-122.42],"San Jose":[37.34,-121.89],"San Luis Obispo":[35.28,-120.66],"San Mateo":[37.56,-122.33],"San Pedro":[33.74,-118.29],"Santa Maria":[34.95,-120.44],"Torrance":[33.84,-118.34],"West Hills":[34.2,-118.64]},
  CO: {"Arvada":[39.8,-105.09],"Aurora":[39.73,-104.83],"Boulder":[40.01,-105.27],"Colorado Springs":[38.83,-104.82],"Denver":[39.74,-104.98],"Eaton":[40.53,-104.71],"Erie":[40.05,-105.05],"Fort Collins":[40.59,-105.08],"Greeley":[40.42,-104.71],"Lafayette":[39.99,-105.09],"Lakewood":[39.7,-105.08],"Longmont":[40.17,-105.1],"Loveland":[40.4,-105.07],"Pueblo":[38.25,-104.61],"Superior":[39.95,-105.17],"Timnath":[40.53,-104.99],"Watkins":[39.76,-104.58],"Westminster":[39.84,-105.04],"Windsor":[40.48,-104.9]},
  CT: {"Middletown":[41.56,-72.65],"Waterbury":[41.56,-73.05]},
  DE: {"Claymont":[39.8,-75.46]},
  FL: {"Atlantic Beach":[30.33,-81.4],"Boca Raton":[26.36,-80.08],"Boynton Beach":[26.53,-80.07],"Bradenton":[27.5,-82.57],"Cape Coral":[26.56,-81.95],"Coconut Creek":[26.25,-80.18],"Coral Springs":[26.27,-80.27],"Davie":[26.06,-80.23],"Deerfield Beach":[26.32,-80.1],"Delray Beach":[26.46,-80.07],"Estero":[26.44,-81.81],"Fleming Island":[30.09,-81.72],"Fort Lauderdale":[26.12,-80.14],"Fort Myers":[26.62,-81.84],"Fort Myers Beach":[26.45,-81.95],"Fort Pierce":[27.45,-80.33],"Fort Walton Beach":[30.42,-86.62],"Green Cove Springs":[29.99,-81.68],"Greenacres":[26.62,-80.13],"Hollywood":[26.01,-80.15],"Jacksonville":[30.33,-81.66],"Jensen Beach":[27.25,-80.23],"Jupiter":[26.93,-80.09],"Lake Worth":[26.62,-80.07],"Lehigh Acres":[26.63,-81.62],"Lighthouse Point":[26.28,-80.09],"Loxahatchee":[26.74,-80.28],"Marco Island":[25.94,-81.72],"Margate":[26.24,-80.21],"Melbourne":[28.08,-80.61],"Naples":[26.14,-81.8],"Neptune Beach":[30.31,-81.4],"North Fort Myers":[26.67,-81.88],"Oakland Park":[26.17,-80.13],"Orange Park":[30.17,-81.71],"Palm Beach Gardens":[26.82,-80.14],"Palm City":[27.17,-80.27],"Palm Springs":[26.64,-80.1],"Plantation":[26.13,-80.23],"Pompano Beach":[26.24,-80.12],"Port St. Lucie":[27.29,-80.35],"Royal Palm Beach":[26.71,-80.23],"Stuart":[27.2,-80.25],"Sunrise":[26.13,-80.11],"Vero Beach":[27.64,-80.4],"Wellington":[26.66,-80.24],"West Palm Beach":[26.72,-80.05],"Yulee":[30.63,-81.61]},
  GA: {"Kennesaw":[34.02,-84.62],"Milton":[34.13,-84.3],"Roswell":[34.02,-84.36],"Woodstock":[34.1,-84.52]},
  IL: {"Addison":[41.93,-87.99],"Aurora":[41.76,-88.32],"Carpentersville":[42.12,-88.26],"Channahon":[41.43,-88.23],"Chicago":[41.85,-87.65],"Downers Grove":[41.81,-88.01],"Edwardsville":[38.81,-89.95],"Hinckley":[41.77,-88.64],"Huntley":[42.17,-88.43],"Johnsburg":[42.38,-88.24],"Joliet":[41.53,-88.08],"Manhattan":[41.42,-87.99],"Millington":[41.56,-88.6],"Mokena":[41.53,-87.89],"Morris":[41.36,-88.42],"Morton Grove":[42.04,-87.78],"Niles":[42.02,-87.8],"O'Fallon":[38.59,-89.91],"Oak Lawn":[41.71,-87.76],"Palos Heights":[41.67,-87.8],"Plainfield":[41.63,-88.2],"Plano":[41.66,-88.54],"Sandwich":[41.65,-88.62],"Sheridan":[41.53,-88.68],"South Elgin":[41.99,-88.29],"Worth":[41.69,-87.8],"Yorkville":[41.64,-88.45]},
  IN: {"Camby":[39.64,-86.31],"Edinburgh":[39.35,-85.97],"Greenfield":[39.79,-85.77],"Griffith":[41.53,-87.42],"Indianapolis":[39.77,-86.16],"Rushville":[39.61,-85.45],"Shelbyville":[39.52,-85.78]},
  KS: {"Wichita":[37.69,-97.34]},
  KY: {"Fairdale":[38.11,-85.76],"Louisville":[38.25,-85.76],"Shively":[38.2,-85.82],"Vine Grove":[37.81,-85.98]},
  MA: {"Attleboro":[41.94,-71.29],"Blackstone":[42.02,-71.54],"Dracut":[42.67,-71.3],"Foxboro":[42.06,-71.24],"Framingham":[42.28,-71.42],"Lowell":[42.63,-71.32],"Medway":[42.14,-71.4],"Newton":[42.34,-71.21],"Randolph":[42.16,-71.04],"Saugus":[42.46,-71.01],"Seekonk":[41.81,-71.34],"Stoughton":[42.13,-71.1],"Taunton":[41.9,-71.09],"Walpole":[42.14,-71.25],"Westford":[42.58,-71.44],"Winchester":[42.45,-71.14]},
  MD: {"Columbia":[39.24,-76.84],"Frederick":[39.41,-77.41]},
  ME: {"Bath":[43.91,-69.82],"Caribou":[46.86,-68.01],"Damariscotta":[44.03,-69.52],"Locke Mills":[44.4,-70.71],"Naples":[43.97,-70.6],"Richmond":[44.09,-69.8],"Winthrop":[44.31,-69.98]},
  MI: {"Burton":[43,-83.62],"Davison":[43.03,-83.52],"Flint":[43.01,-83.69],"Grand Blanc":[42.93,-83.63],"Lapeer":[43.05,-83.32],"Metamora":[42.94,-83.29]},
  MN: {"Anoka":[45.2,-93.39],"Benson":[45.31,-95.6],"Brainerd":[46.36,-94.2],"Cambridge":[45.57,-93.22],"Chanhassen":[44.86,-93.53],"Clear Lake":[45.48,-93.97],"Delano":[45.04,-93.79],"Dent":[46.56,-95.76],"Detroit Lakes":[46.82,-95.85],"Dilworth":[46.88,-96.7],"Dundas":[44.43,-93.2],"East Bethel":[45.32,-93.2],"Erhard":[46.49,-96.06],"Fridley":[45.09,-93.26],"Hancock":[45.5,-95.8],"Ironton":[46.48,-93.98],"Litchfield":[45.13,-94.53],"Minneapolis":[44.98,-93.26],"Morris":[45.59,-95.91],"New Prague":[44.54,-93.58],"Perham":[46.59,-95.57],"Prior Lake":[44.71,-93.42],"Redwood Falls":[44.54,-95.12],"Rockford":[45.09,-93.73],"Sauk Rapids":[45.59,-94.17],"St Francis":[45.39,-93.36],"St Hilaire":[48.01,-96.22],"Vergas":[46.67,-95.79]},
  MO: {"Arnold":[38.43,-90.38],"Chesterfield":[38.66,-90.58],"De Soto":[38.14,-90.56],"Fort Leonard Wood":[37.71,-92.16],"Jonesburg":[38.87,-91.3],"Lemay Township":[38.53,-90.28],"Montgomery City":[38.98,-91.5],"St. Louis":[38.63,-90.2],"St. Peters":[38.8,-90.63],"Warrenton":[38.81,-91.14],"Webster Groves":[38.59,-90.36]},
  NC: {"Aberdeen":[35.13,-79.43],"Calabash":[33.89,-78.57],"Cary":[35.79,-78.78],"Jacksonville":[34.75,-77.43],"Morehead City":[34.72,-76.73],"Raleigh":[35.77,-78.64],"Rolesville":[35.92,-78.46],"Southern Pines":[35.17,-79.39],"Wilmington":[34.23,-77.94]},
  ND: {"Beulah":[47.26,-101.78],"Bismarck":[46.81,-100.78],"Buffalo":[46.93,-97.54],"Cando":[48.49,-99.21],"Casselton":[46.9,-97.21],"Clifford":[47.36,-97.41],"Devils Lake":[48.11,-98.87],"Dickinson":[46.88,-102.79],"Enderlin":[46.61,-97.61],"Fargo":[46.88,-96.79],"Forman":[46.11,-97.64],"Gwinner":[46.23,-97.66],"Halliday":[47.35,-102.34],"Hope":[47.32,-97.71],"Kenmare":[48.67,-102.08],"Killdeer":[47.37,-102.75],"Page":[47.15,-97.6],"Stanley":[48.32,-102.39],"Valley City":[46.92,-98],"Wahpeton":[46.27,-96.61],"Walhalla":[48.88,-97.8],"West Fargo":[46.87,-96.9]},
  NE: {"Adams":[40.46,-96.54],"Bridgeport":[41.67,-103.1],"Cairo":[41,-98.62],"Dalton":[41.41,-102.97],"Kearney":[40.7,-99.08],"Lincoln":[40.8,-96.67],"Norfolk":[42.03,-97.42],"North Platte":[41.12,-100.77],"Omaha":[41.26,-95.94],"Ralston":[41.21,-96.04],"Scottsbluff":[41.87,-103.67],"Wausa":[42.5,-97.56],"Wayne":[42.23,-97.02],"Winside":[42.17,-97.18]},
  NH: {"Hudson":[42.76,-71.44]},
  NJ: {"Alloway Township":[39.56,-75.36],"Dorothy":[39.4,-74.83],"East Hanover":[40.82,-74.36],"Linden":[40.62,-74.24],"Long Branch":[40.3,-73.99],"South Amboy":[40.48,-74.29],"Tuckerton":[39.6,-74.34]},
  NM: {"Albuquerque":[35.08,-106.65]},
  NV: {"Henderson":[36.04,-114.98],"Las Vegas":[36.17,-115.14]},
  NY: {"Astoria":[40.77,-73.93],"Bay Shore":[40.73,-73.25],"Bayside":[40.77,-73.78],"Bellmore":[40.67,-73.53],"Bethpage":[40.74,-73.48],"Brooklyn":[40.65,-73.95],"Centerport":[40.89,-73.38],"Cortlandt Manor":[41.28,-73.89],"East Meadow":[40.71,-73.56],"East Northport":[40.88,-73.32],"Farmingdale":[40.73,-73.45],"Greenport":[41.1,-72.36],"Hauppauge":[40.83,-73.2],"Henrietta":[43.05,-77.61],"Hewlett":[40.64,-73.7],"Lake Ronkonkoma":[40.84,-73.13],"Long Beach":[40.59,-73.66],"Long Island City":[40.74,-73.95],"Mattituck":[40.99,-72.53],"Minoa":[43.08,-76],"New York":[40.76,-73.98],"Northport":[40.9,-73.34],"Oswego":[43.46,-76.51],"Patchogue":[40.77,-73.02],"Riverhead":[40.92,-72.66],"Rochester":[43.15,-77.62],"Ronkonkoma":[40.82,-73.11],"Selden":[40.87,-73.04],"Smithtown":[40.86,-73.2],"Sound Beach":[40.96,-72.97],"Staten Island":[40.56,-74.14],"Wantagh":[40.68,-73.51],"West Islip":[40.71,-73.31],"Williston Park":[40.76,-73.64]},
  OH: {"Vandalia":[39.89,-84.2],"Westerville":[40.13,-82.93]},
  OR: {"Silverton":[45.01,-122.78]},
  PA: {"Bensalem":[40.11,-74.94],"Bethlehem":[40.63,-75.37],"Doylestown":[40.31,-75.13],"Glenside":[40.1,-75.15],"Holland":[40.17,-74.99],"Lancaster":[40.04,-76.31],"Leechburg":[40.63,-79.61],"New Hope":[40.36,-74.95],"Newtown Square":[39.99,-75.41],"Oley":[40.39,-75.79],"Oreland":[40.12,-75.18],"Trumbauersville":[40.41,-75.38]},
  RI: {"North Providence":[41.85,-71.47],"Warwick":[41.7,-71.42],"West Warwick":[41.7,-71.52]},
  SC: {"Charleston":[32.78,-79.93]},
  SD: {"Aberdeen":[45.46,-98.49],"Dell Rapids":[43.83,-96.71],"Milbank":[45.22,-96.64],"Sioux Falls":[43.55,-96.7],"Watertown":[44.9,-97.12]},
  TN: {"Ashland City":[36.27,-87.06],"Knoxville":[35.96,-83.92]},
  TX: {"Addison":[32.96,-96.83],"Arlington":[32.74,-97.11],"Austin":[30.27,-97.74],"Carrollton":[32.95,-96.89],"Coppell":[32.95,-97.02],"Georgetown":[30.63,-97.68],"Grapevine":[32.93,-97.08],"Jarrell":[30.82,-97.6],"Leander":[30.58,-97.85],"San Antonio":[29.42,-98.49]},
  UT: {"Herriman":[40.51,-112.03],"Layton":[41.06,-111.97],"Morgan":[41.04,-111.68],"Ogden":[41.22,-111.97],"Plain City":[41.3,-112.09],"Sandy":[40.59,-111.88],"West Haven":[41.2,-112.05],"West Valley City":[40.69,-112]},
  VA: {"Leesburg":[39.12,-77.56],"Springfield":[38.79,-77.19]},
  WA: {"Bellingham":[48.76,-122.49],"Issaquah":[47.53,-122.03],"Redmond":[47.67,-122.12],"Seattle":[47.61,-122.33],"Shoreline":[47.76,-122.34]},
  WI: {"New Richmond":[45.12,-92.54]},
};
const RADIANS = Math.PI / 180;

/** Miles from a point to a town, or null when either is unknown. */
/** The list above, with every town looked up since (pnm_game_towns). Unread, the list stands alone. */
export async function knownTowns(db) {
  const { data, error } = await db.from('pnm_game_towns').select('state,city,lat,lng').order('state').order('city').range(0, HOME_GAME_DIRECTORY_PAGE_SIZE - 1);
  if (error || !Array.isArray(data)) return TOWNS;
  const towns = { ...TOWNS };
  for (const { state, city, lat, lng } of data) if (Number.isFinite(lat) && Number.isFinite(lng)) towns[state] = { [city]: [lat, lng], ...towns[state] };
  return towns;
}
export const townKnown = (state, city, towns = TOWNS) => Object.hasOwn(towns, state) && Object.hasOwn(towns[state], city);

export function milesToTown(from, city, state, towns = TOWNS) {
  return townKnown(state, city, towns) ? milesToPoint(from, towns[state][city]) : null;
}
/** Whole miles from a place to a [latitude, longitude]. */
export function milesToPoint(from, town) {
  if (!town || !from) return null;
  const [lat, lng] = town;
  const half = Math.sin((lat - from.lat) * RADIANS / 2) ** 2
    + Math.cos(from.lat * RADIANS) * Math.cos(lat * RADIANS) * Math.sin((lng - from.lng) * RADIANS / 2) ** 2;
  return Math.round(7918 * Math.asin(Math.min(1, Math.sqrt(half))));
}

/** The states with a listed town inside the radius, so a nearby search reads only those. */
export const statesWithin = (from, miles, towns = TOWNS) => Object.keys(towns)
  .filter((state) => Object.keys(towns[state]).some((city) => milesToTown(from, city, state, towns) <= miles));

/** Miles between two towns of one state, or null when either is unknown. */
export const milesBetweenTowns = (state, a, b) => {
  const [lat, lng] = Object.hasOwn(TOWNS, state) && Object.hasOwn(TOWNS[state], a) ? TOWNS[state][a] : [];
  return lat === undefined ? null : milesToTown({ lat, lng }, b, state);
};

/** "Rock N Roll (RnR) Poker League" and "Rock N Roll Poker League" are one league at one address. */
export const leagueSlug = (organizer) => String(organizer || '').replace(/\s*\([^()]*\)/g, '').toLowerCase().normalize('NFKD')
  .replace(/['\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
/** A league has its own page from this many nights. Fewer is one bar. */
export const LEAGUE_NIGHTS = 3;

async function reachableGames(db, states, now) {
  const rows = [];
  for (let start = 0, page; !page || page.length === HOME_GAME_DIRECTORY_PAGE_SIZE; start += HOME_GAME_DIRECTORY_PAGE_SIZE) {
    let q = db.from('pnm_game_imports').select('id,state,city,pnm_game_sources!inner(enabled),pnm_game_contacts!inner(phone,email,organizer,kind)')
      .eq('status', 'published').eq('pnm_game_sources.enabled', true).gt('expires_at', now.toISOString())
      .or('phone.not.is.null,email.not.is.null', { referencedTable: 'pnm_game_contacts' });
    // in-list: bounded by the fifty states
    if (states) q = q.in('state', states);
    const { data, error } = await q.order('id').range(start, start + HOME_GAME_DIRECTORY_PAGE_SIZE - 1);
    if (error || !Array.isArray(data)) throw error || Error('Public Games Unavailable');
    page = data;
    rows.push(...page);
  }
  return rows;
}

/**
 * Every town with a game a player can reach, and how many it has: [{ state, city, count }].
 * Here and not in importServer.mjs: the sitemap builders also run where node: modules do not exist.
 */
export async function publicGameTowns(db, states = null, now = new Date()) {
  const towns = new Map();
  for (const { state, city } of await reachableGames(db, states, now)) {
    const key = state + '|' + city;
    towns.set(key, { state, city, count: (towns.get(key)?.count || 0) + 1 });
  }
  return [...towns.values()];
}

/** Every poker league with a page of its own, the biggest first: [{ slug, organizer, count, states }]. */
export async function publicGameLeagues(db, now = new Date()) {
  const leagues = new Map();
  for (const { state, pnm_game_contacts: contacts } of await reachableGames(db, null, now)) {
    const contact = [contacts].flat()[0];
    if (contact?.kind !== 'bar_league') continue;
    const slug = leagueSlug(contact.organizer);
    const league = leagues.get(slug) || { slug, organizer: contact.organizer.replace(/\s*\([^()]*\)/g, ''), count: 0, states: [] };
    league.count += 1;
    if (!league.states.includes(state)) league.states.push(state);
    leagues.set(slug, league);
  }
  return [...leagues.values()].filter((league) => league.slug && league.count >= LEAGUE_NIGHTS)
    .map((league) => ({ ...league, states: league.states.sort() })).sort((a, b) => b.count - a.count || a.slug.localeCompare(b.slug));
}

/**
 * Does /hub/home-games/in/<state>/<town> answer? It is a 404 for a town with nothing listed, so a page
 * that is not itself the listing asks before it links there. The same two sources the town page reads:
 * listed rooms and reachable public games. Throws when it cannot tell.
 */
export async function homeGameTownListed(db, state, city, now = new Date()) {
  const code = String(state || '').trim().toUpperCase();
  const slug = cityTitleToSlug(city);
  if (!US_STATES_BY_CODE[code] || !slug) return false;
  const here = (name) => cityTitleToSlug(name) === slug;
  if ((await publicGameTowns(db, [code], now)).some((town) => here(town.city))) return true;
  const pages = await fetchAllHomeGameDirectoryRows((from, to) => db.from('social_pages')
    .select('id, location_city, linked_entity_id').eq('page_type', 'home_game').eq('is_public', true)
    .not('slug', 'is', null).eq('location_state', code).order('id', { ascending: true }).range(from, to));
  if (pages.error || !pages.complete) throw pages.error || Error('Home Game Towns Unavailable');
  const groups = await fetchHomeGameGroupsInChunks(
    pages.rows.filter((page) => here(page.location_city)).map((page) => page.linked_entity_id),
    (ids) => db.from('commander_home_groups').select('id, is_active, is_private, inactivity_hidden_sent_at').in('id', ids));
  if (groups.error || !groups.complete) throw groups.error || Error('Home Game Towns Unavailable');
  return groups.rows.some(isGroupPubliclyVisible);
}
