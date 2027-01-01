import { locationProblem, publicLocationFilter } from './memberPrivacy.mjs';
import { HOME_GAME_DIRECTORY_MAX_ROWS, fetchAllHomeGameDirectoryRows, fetchHomeGameGroupsInChunks, markHomeGameDirectoryUnavailable, publicGameTowns } from './geoDirectoryServer.mjs';
import { gameStart, nextGame } from './playerSchedule.mjs';
import { US_STATES_BY_CODE, cityTitleToSlug, isGroupPubliclyVisible } from './locationUtils.js';
import { homeListingHidden } from './publicVenueProjection.mjs';

export { publicLocationFilter };

export async function publicCalendarPage(db, groupId) {
  const { data, error } = await db.from('social_pages')
    .select('slug, is_public, home_listing:metadata->home_listing')
    .eq('linked_entity_type', 'home_group')
    .eq('linked_entity_id', String(groupId));
  if (error) throw error;
  if (!Array.isArray(data)) throw new Error('Home Game Publication Unavailable');
  if (data.some(homeListingHidden)) return { listed: false };
  return { listed: true, slug: data[0]?.slug || null };
}

// A 48-hour timezone overlap can contain more than twenty already-started
// games. Cap what we publish only after applying the room clock. Read the
// next ordered page only while we still need upcoming games.
export async function publicGameWindow(fetchPage, selectAhead) {
  const limit = 20;
  const pageSize = 50;
  const upcoming = [];
  for (let start = 0; start < HOME_GAME_DIRECTORY_MAX_ROWS; start += pageSize) {
    const { data, error } = await fetchPage(start, start + pageSize - 1);
    if (error) throw error;
    if (!Array.isArray(data)) throw new Error('Incomplete Upcoming Schedule');
    upcoming.push(...selectAhead(data));
    if (upcoming.length >= limit || data.length < pageSize) return upcoming.slice(0, limit);
  }
  throw new Error('Incomplete Upcoming Schedule');
}

// Shared public projection only. Placement and authorization stay in the
// caller-scoped RSVP RPC; this never returns player identities or addresses.
export async function addPublicHomeGameSeatCounts(supabase, games) {
  const ids = (games || []).map((game) => game.id).filter(Boolean);
  if (!ids.length) return [];
  const result = await fetchAllHomeGameDirectoryRows((start, end) => supabase
    .from('commander_home_rsvps')
    .select('id, game_id, bringing_guests')
    .in('game_id', ids)
    .eq('response', 'yes')
    .order('id', { ascending: true })
    .range(start, end));
  if (result.error || !result.complete) throw result.error || new Error('Incomplete seat counts');
  const seatsByGame = new Map();
  for (const rsvp of result.rows) {
    const guests = Number(rsvp.bringing_guests);
    const seats = 1 + (Number.isFinite(guests) ? Math.max(0, Math.trunc(guests)) : 0);
    seatsByGame.set(rsvp.game_id, (seatsByGame.get(rsvp.game_id) || 0) + seats);
  }
  const now = Date.now();
  return games.map((game) => ({
    ...game,
    rsvp_closed: game.rsvps_closed === true || (!!game.rsvp_closes_at && !(Date.parse(game.rsvp_closes_at) > now)),
    rsvp_seats: seatsByGame.get(game.id) || 0,
  }));
}

/**
 * The next game of each public group, by group id: the one definition discovery,
 * the city pages and the calendar file share. `groups` carry { id, timezone }.
 * Reads the complete schedule before choosing, so a group with a dense schedule
 * cannot hide another group's game. Throws when it cannot be read whole.
 */
export async function readNextHomeGames(supabase, groups, { select = '', now = Date.now(), format = null, firstDay, lastDay, accepts } = {}) {
  const zones = new Map((groups || []).filter((g) => g?.id != null).map((g) => [String(g.id), g.timezone]));
  const ids = [...zones.keys()];
  // Two days back is earlier than "now" in every time zone; nextGame decides.
  const from = new Date(now - 48 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const byGroup = new Map();
  for (let i = 0; i < ids.length; i += 100) {
    const result = await fetchAllHomeGameDirectoryRows((start, end) => {
      const query = supabase.from('commander_home_games')
      .select('id, group_id, scheduled_date, start_time, timezone, status' + (select ? ', ' + select : ''))
      // in-list: at most 100 group ids per request
      .in('group_id', ids.slice(i, i + 100))
      .gte('scheduled_date', firstDay && firstDay > from ? firstDay : from);
      return (lastDay ? query.lte('scheduled_date', lastDay) : query)
      // UNIFIED 2026-08-14: 'upcoming' is scheduled or confirmed only. A game
      // being played is Playing Now, never the next game.
      .in('status', ['scheduled', 'confirmed'])
      .order('scheduled_date', { ascending: true })
      .order('start_time', { ascending: true })
      .order('id', { ascending: true })
      .range(start, end);
    });
    if (result.error || !result.complete) throw result.error || new Error('Incomplete Upcoming Schedule');
    for (const row of result.rows) {
      const key = String(row.group_id);
      if (format && row.format !== format) continue;
      if (accepts && !accepts(row)) continue;
      if (!byGroup.has(key)) byGroup.set(key, []);
      byGroup.get(key).push(row);
    }
  }
  const next = new Map();
  for (const [id, rows] of byGroup) {
    const game = nextGame(rows, zones.get(id), now);
    if (game) next.set(id, game);
  }
  return next;
}

export function publicHomeGamesUnavailable(res) {
  markHomeGameDirectoryUnavailable(res);
  return res.status(503).json({
    success: false,
    error: { code: 'TEMPORARILY_UNAVAILABLE', message: 'Home Game Information Is Temporarily Unavailable. Please Try Again.' },
  });
}


// Webcal and social previews are unauthenticated exports. Require the same
// publication decision as discovery, including older promoted club pages.
// The service client must never be used as proof of access.
export async function publishedHomeSchedule(db,slug,now=Date.now()) {
  if (!slug || locationProblem(slug,slug.replace(/[-_]+/g,' '))) return null;
  const {data:page,error:pageError}=await db.from('social_pages')
    .select('slug, name, is_public, linked_entity_type, linked_entity_id, home_listing:metadata->home_listing')
    .eq('slug',slug).in('page_type',['home_game','club']).maybeSingle();
  if (pageError) throw pageError;
  if (!page || page.slug!==slug || page.linked_entity_type!=='home_group' || !page.linked_entity_id || homeListingHidden(page)) return null;
  const {data:group,error:groupError}=await db.from('commander_home_groups')
    .select('id, name, city, state, timezone, is_private, is_active, inactivity_hidden_sent_at, default_game_type, default_stakes')
    .eq('id',page.linked_entity_id).maybeSingle();
  if (groupError) throw groupError;
  if (!group || group.id!==page.linked_entity_id || group.is_private!==false || group.is_active!==true || !isGroupPubliclyVisible(group)) return null;
  const linked=await publicCalendarPage(db,group.id);
  if (!linked.listed || linked.slug!==slug) return null;

  const from=new Date(now-48*3600000).toISOString().slice(0,10);
  const events=await publicGameWindow((start,end)=>db.from('commander_home_games')
    .select('id, title, scheduled_date, start_time, end_time, timezone, status, game_type, stakes, max_players, rsvps_closed, rsvp_closes_at')
    .eq('group_id',group.id).in('status',['scheduled','confirmed']).gte('scheduled_date',from)
    .order('scheduled_date').order('start_time').order('id').range(start,end),
    rows=>rows.filter(event=>gameStart(event,group.timezone)>now));
  return publicLocationFilter({
    group:{id:group.id,slug,name:group.name||page.name,city:group.city,state:group.state,timezone:group.timezone,
      default_game_type:group.default_game_type,default_stakes:group.default_stakes},
    events,
  });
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
    // in-list: fetchHomeGameGroupsInChunks hands over 400 ids at a time
    (ids) => db.from('commander_home_groups').select('id, is_active, is_private, inactivity_hidden_sent_at').in('id', ids));
  if (groups.error || !groups.complete) throw groups.error || Error('Home Game Towns Unavailable');
  return groups.rows.some(isGroupPubliclyVisible);
}
