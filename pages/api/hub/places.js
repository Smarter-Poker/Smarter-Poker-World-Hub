/** GET /api/hub/places?ids=page:..,player:..,room:.. - what a player's own pins are called and doing now. */
import { applyRateLimit } from '../../../src/lib/apiRateLimit.js';
import { getServiceSupabase } from '../../../src/lib/apiSupabase.js';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth.js';
import { isLookedUp, pagePlace, placeKind, playerPlace, roomPlace } from '../../../src/lib/hub/shortcuts.mjs';
import { fetchLiveSnapshotsForPages, fetchLiveSummariesForVenues } from '../../../src/lib/social/clubLiveSnapshot.mjs';
import { maySeePrivatePage } from '../../../src/lib/social/privatePageViewer.mjs';

// Every place a device can hold: 16 spare, four pins and two boxes, with room to grow.
const MAX = 24;
const HIDDEN_PROFILES = new Set(['banned', 'deleted', 'disabled', 'suspended']);
const POST_DAYS = 14;

async function rows(query) {
  const { data, error } = await query;
  // An unread table is not an empty one: a pin is called gone only on a real answer.
  if (error) throw error;
  return data ?? [];
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Authorization, Cookie');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).end();
  }
  if (!applyRateLimit(req, res, { max: 600, windowMs: 60000, scope: 'hub-places' })) return;
  const ids = [...new Set(String(req.query.ids ?? '').split(','))].filter(isLookedUp).slice(0, MAX);
  if (!ids.length) return res.status(400).end();
  try {
    const db = getServiceSupabase();
    const session = await getServerUserWithFallback(req, db);
    if (session.error || !session.user?.id || session.user.role !== 'authenticated') {
      return res.status(session.status === 503 ? 503 : 401).end();
    }
    const only = kind => ids.filter(id => placeKind(id) === kind).map(id => id.slice(kind.length + 1));
    const [pageIds, playerIds, roomIds] = ['page', 'player', 'room'].map(only);
    const [pages, players, rooms] = await Promise.all([
      // in-list: bounded, MAX (24) ids for the whole request, checked above
      pageIds.length ? rows(db.from('social_pages').select('id, name, avatar_url, is_public, owner_id, page_type, linked_venue_id, linked_entity_type, linked_entity_id, metadata').in('id', pageIds)) : [],
      // in-list: bounded, MAX (24) ids for the whole request, checked above
      playerIds.length ? rows(db.from('profiles').select('id, username, display_name, avatar_url, arena_avatar_url, use_avatar_as_profile_pic, status').in('id', playerIds)) : [],
      // in-list: bounded, MAX (24) ids for the whole request, checked above
      roomIds.length ? rows(db.from('poker_venues').select('id, name, profile_photo_url, logo_url, is_active, is_suppressed, commander_enabled').in('id', roomIds.map(Number))) : [],
    ]);
    // The same rule as opening the page itself, so a pin never says a page is gone while it still opens.
    // One that could not be checked is left out of the answer, and the rest still get theirs.
    const unsure = new Set();
    const mayOpen = await Promise.all(pages.map(page => page.is_public !== false || maySeePrivatePage(db, session.user.id, page)
      .catch(() => { unsure.add(pagePlace(page).id); return false; })));
    const openPages = pages.filter((_page, index) => mayOpen[index]);
    const openPlayers = players.filter(player => player.username && !HIDDEN_PROFILES.has(String(player.status ?? '').trim().toLowerCase()));
    const openRooms = rooms.filter(room => room.is_active !== false && room.is_suppressed !== true);

    // What is live is a bonus. A failure here never hides a pin or calls it gone.
    const quiet = promise => promise.catch(() => null);
    const [live, atRooms, posts] = await Promise.all([
      openPages.length ? quiet(fetchLiveSnapshotsForPages(db, openPages)) : null,
      openRooms.length ? quiet(fetchLiveSummariesForVenues(db, openRooms)) : null,
      // in-list: bounded, a subset of the MAX (24) pages read above
      openPages.length ? quiet(rows(db.from('social_page_posts').select('page_id, created_at').in('page_id', openPages.map(page => page.id))
        .eq('is_approved', true).or('visibility.eq.public,visibility.is.null')
        .gte('created_at', new Date(Date.now() - POST_DAYS * 86400000).toISOString())
        .order('created_at', { ascending: false }).limit(200))) : null,
    ]);
    const tables = snapshot => Math.max(0, Number(snapshot?.tables_running) || 0);
    const found = {};
    for (const page of openPages) {
      const { id, name, image } = pagePlace(page);
      found[id] = {
        name, image, tables: tables(live?.get(String(page.id))),
        posts: (posts ?? []).filter(post => post.page_id === page.id).slice(0, 10).map(post => post.created_at),
      };
    }
    for (const player of openPlayers) {
      const { id, name, image, slug } = playerPlace(player);
      found[id] = { name, image, slug };
    }
    for (const room of openRooms) {
      const { id, name, image } = roomPlace(room);
      found[id] = { name, image, tables: tables(atRooms?.liveByVenueId.get(String(room.id))) };
    }
    return res.status(200).json({ found, gone: ids.filter(id => !found[id] && !unsure.has(id)) });
  } catch {
    return res.status(503).end();
  }
}
