/**
 * Social Pages API - CRUD for social media pages
 *
 * GET  /api/social/pages              - List pages (with filters)
 * GET  /api/social/pages?id=<id>      - Get single page
 * GET  /api/social/pages?slug=<slug>  - Get page by slug
 * POST /api/social/pages              - Create page
 * PUT  /api/social/pages              - Update page
 * DELETE /api/social/pages?id=<id>    - Delete page
 */
import { sendServiceKeyMissing } from '../../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { requireAuth, optionalAuth } from '../../../../src/lib/auth-middleware';
import { formatSlug, validateSlug } from './check-slug';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';

import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import {
    fetchLiveSnapshotsForPages,
    isSyntheticTestClub,
    resolveCanonicalClubSlug,
} from '../../../../src/lib/social/clubLiveSnapshot.mjs';
import { invalidateMessengerClubMetadataCache } from '../../../../src/lib/messenger/clubMetadataCache.mjs';
import { maySeePrivatePage } from '../../../../src/lib/social/privatePageViewer.mjs';
import { CURRENT_MEMBER } from '../../../../src/lib/clubMembership.mjs';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        if (!supabaseUrl || !supabaseServiceKey) return null;
        _supabase = createClient(supabaseUrl, supabaseServiceKey);
    }
    return _supabase;
}

// ── What a page owner may edit (security review F6.3, 2026-12-08) ───────────
// PUT used to spread the whole request body into the row with the service
// role, so an owner could send is_verified, follower_count, page_type or
// linked_* and mark their own page verified or attach it to a real venue or
// to someone else's club. Code that reads the link then treats the page as
// that venue's or club's page, and the venue sync below writes the page's
// name, phone and address onto the linked venue. Only the columns named here
// are ever written from a request. Verification, counts, page type and every
// link are set by their own server-owned flows.
const OWNER_EDITABLE_COLUMNS = Object.freeze([
    'name', 'description', 'category', 'avatar_url', 'cover_url', 'website',
    'contact_email', 'phone', 'location_city', 'location_state', 'is_public',
    'allow_member_posts', 'require_post_approval', 'metadata', 'slug',
]);
// Keys inside `metadata` that other code reads as a link or as trust.
// A request can neither set nor clear them; the stored value always wins.
const SERVER_OWNED_METADATA_KEYS = Object.freeze([
    'linked_venue_id', 'linked_entity_type', 'linked_entity_id', 'referral_code',
    'is_verified', 'verified', 'page_type', 'owner_id', 'follower_count', 'home_listing',
]);

function ownerEditableUpdates(body) {
    const updates = {};
    for (const column of OWNER_EDITABLE_COLUMNS) {
        if (Object.prototype.hasOwnProperty.call(body || {}, column)) updates[column] = body[column];
    }
    return updates;
}

function isPlainObject(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/** Request metadata with every server-owned key taken from the stored row. */
function metadataKeepingServerKeys(requested, stored) {
    const out = { ...(isPlainObject(requested) ? requested : {}) };
    for (const key of SERVER_OWNED_METADATA_KEYS) {
        delete out[key];
        if (isPlainObject(stored) && Object.prototype.hasOwnProperty.call(stored, key)) out[key] = stored[key];
    }
    return out;
}

/**
 * True only when the caller demonstrably manages the venue: an active
 * venue_managers grant, or an active Commander owner, manager or admin of it.
 * A failed read is "could not tell" and answers false.
 */
async function callerManagesVenue(db, userId, venueId) {
    const venue = String(venueId ?? '').trim();
    if (!userId || !/^[0-9]{1,12}$|^[0-9a-f-]{36}$/i.test(venue)) return false;
    try {
        if (/^[0-9]+$/.test(venue)) {
            const { data: grant, error } = await db.from('venue_managers')
                .select('id').eq('venue_id', Number(venue)).eq('user_id', userId).eq('is_active', true)
                .limit(1).maybeSingle();
            if (!error && grant) return true;
        }
        const { data: staff, error: staffError } = await db.from('commander_staff')
            .select('id, role, user_id, linked_user_id')
            .eq('venue_id', venue).eq('is_active', true)
            .in('role', ['owner', 'manager', 'admin'])
            .or(`user_id.eq.${userId},linked_user_id.eq.${userId}`)
            .limit(1);
        if (staffError) return false;
        return Array.isArray(staff) && staff.length > 0;
    } catch (_err) {
        return false;
    }
}

// ── What a stranger may read (2026-12-09) ──────────────────────────────────
// GET is anonymous. It returned whole rows (select '*'), so anyone could read
// which account owns a page (owner_id, the owner profile's id, and an
// owner_id some pages carry inside metadata), and `?owner_id=<any id>` with
// no sign-in returned that account's non-public and home-game pages, the
// pages of every club it belongs to and its per-identity unread counts.
// The owner view is now decided from the verified bearer token, never from
// the query, and a non-owner gets the page without its owner's account id.
function viewOfPage(row, viewerId) {
    if (!row || typeof row !== 'object') return row;
    const isOwner = Boolean(viewerId) && row.owner_id === viewerId;
    if (isOwner) return { ...row, viewer_is_owner: true };
    const { owner_id: _ownerId, ...rest } = row;
    const out = { ...rest, viewer_is_owner: false };
    if (isPlainObject(out.metadata) && Object.prototype.hasOwnProperty.call(out.metadata, 'owner_id')) {
        const { owner_id: _metaOwner, ...metadata } = out.metadata;
        out.metadata = metadata;
    }
    if (isPlainObject(out.owner)) {
        const { id: _profileId, ...owner } = out.owner;
        out.owner = owner;
    }
    return out;
}

// ── Who may read a page that is not public (2026-12-10) ────────────────────
// "Public Page" off means the page is not to be found or viewed by strangers.
// The list already honoured that; the single-page reads by id, by slug and by
// linked venue did not, and handed the whole row to anyone who had the id.
// A non-public page is now read only by the people who already reach it
// through their own identity list: its owner, an active member of the club it
// is linked to, and the staff of the venue it is linked to. The viewer is the
// verified bearer token. A read that fails answers "no".
async function viewerMaySeePrivatePage(db, viewerId, page) {
    try {
        return await maySeePrivatePage(db, viewerId, page);
    } catch (_err) {
        return false;
    }
}

/** True when this viewer may be handed the page row. */
async function pageIsReadableBy(db, viewerId, page) {
    // A club promotion preserves the Commander home_group link. Its public
    // details must still come from the Home Games API, never raw metadata.
    if (page?.page_type === 'home_game' || page?.linked_entity_type === 'home_group') return false;
    if (page?.is_public !== false) return true;
    return viewerMaySeePrivatePage(db, viewerId, page);
}

/** The verified caller, or null. A token that cannot be checked is no caller. */
async function verifiedViewerId(req, db) {
    try {
        const user = await optionalAuth(req, db);
        return user?.id || null;
    } catch (_err) {
        return null;
    }
}

// Legacy redirect slugs that next.config.js permanently redirects elsewhere;
// also listed in check-slug.js RESERVED_SLUGS and enforced here as defense-in-depth.
const RESERVED_REDIRECT_SLUGS = new Set(['club-jaqk', 'clubjaqk']);

function generateSlug(name) {
    return name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .substring(0, 60) + '-' + Date.now().toString(36);
}

export default async function handler(req, res) {
  try {
      // NO CDN CACHE HEADER HERE, deliberately.
      //
      // This used to set 'public, s-maxage=60, stale-while-revalidate=300'.
      // It never took effect - vercel.json applies
      // 'no-store, no-cache, must-revalidate' to /api/(.*) and that wins - but
      // it read as though this endpoint were shared-cacheable, and it is not:
      // with owner_id + include_memberships it returns per-user unread counts
      // from fn_get_all_identity_unread_counts. If anyone ever adds a more
      // specific vercel.json rule for this path, that stale line would have
      // quietly made one account's unread counts CDN-cacheable. Removed rather
      // than left as a trap.

      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
          if (!applyRateLimit(req, res, LIMITS.write)) return;
      }

      const supabase = getSupabase();
      if (!supabase) {
          return res.status(500).json({ success: false, error: 'Server configuration error' });
      }

      if (req.method === 'GET') {
          const safeP = (v) => Array.isArray(v) ? v[0] : (v || '');
          const id = safeP(req.query.id) || null;
          const slug = safeP(req.query.slug) || null;
          const page_type = safeP(req.query.page_type);
          const owner_id = safeP(req.query.owner_id);
          const category = safeP(req.query.category);
          const rawSearch = safeP(req.query.search);
          // Sanitize: strip LIKE wildcards, cap at 200 chars
          const search = rawSearch ? rawSearch.slice(0, 200).replace(/[%_\\]/g, (c) => '\\' + c) : null;
          const followed_only = safeP(req.query.followed_only);
          const linked_venue_id = safeP(req.query.linked_venue_id);
          // These ids are written into filter text below. Anything that is not
          // an id is refused rather than passed through (security review F6.9).
          const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
          if (owner_id && !ID_RE.test(owner_id)) {
              return res.status(400).json({ success: false, error: 'Invalid id' });
          }
          if (linked_venue_id && !/^[A-Za-z0-9-]{1,64}$/.test(String(linked_venue_id))) {
              return res.status(400).json({ success: false, error: 'Invalid venue id' });
          }
          // Who is asking comes from the token alone. `owner_id` in the query
          // only selects whose pages to list; it unlocks the owner's view
          // (private and home-game pages, memberships, unread counts) only
          // when it is the verified caller.
          const viewerId = await verifiedViewerId(req, getSupabase());
          const ownerView = Boolean(owner_id) && viewerId === owner_id;
          // Whose follows are reported (is_following, followed_only) is the
          // verified caller as well. It used to be `?user_id=<any account>`,
          // so anyone could ask whether a given account follows a given page,
          // or list every page that account follows. The query value is no
          // longer read at all.
          const user_id = viewerId || '';
          const includeLive = safeP(req.query.include_live) !== 'false';
          if (includeLive) {
              res.setHeader('Cache-Control', 'private, no-store, max-age=0');
          }
          const limit = Math.min(parseInt(safeP(req.query.limit)) || 20, 100);
          const offset = Math.min(Math.max(parseInt(safeP(req.query.offset)) || 0, 0), 10000);

          // ──────────────────────────────────────────────────────────────
          //  HOME-GAME QUARANTINE (Phase 15)
          //
          //  Home groups own a row in social_pages for internal plumbing
          //  (the /hub/home-games/{slug} SSR page resolves via that row,
          //  and the follow API writes to social_page_followers). But
          //  home groups must NOT appear in any Social Pages directory
          //  surface — they have their own dedicated /hub/home-games/*
          //  UX, and exposing them as generic social pages would let
          //  users discover private home-game listings through the
          //  general social directory.
          //
          //  Every branch below that returns social_pages data now
          //  unconditionally excludes page_type='home_game'.
          //
          //  Callers that specifically want home-game data must use
          //  the dedicated endpoints:
          //    GET /api/public/home-games/{slug}
          //    GET /api/public/home-games/discover
          //
          //  The single-page-by-ID and single-page-by-slug branches
          //  return 404 with a redirect_to hint when the page_id or
          //  slug resolves to a home_game page_type. The list branch
          //  filters them out silently.
          // ──────────────────────────────────────────────────────────────

          // Single page by ID
          if (id) {
              const { data, error } = await getSupabase()
                  .from('social_pages')
                  .select('*')
                  .eq('id', id)
                  .neq('page_type', 'home_game')
                  .maybeSingle();

              if (error || !data) return res.status(404).json({ success: false, error: 'Page not found' });
              // A page that is not public answers exactly like a page that
              // does not exist, unless the verified viewer may see it.
              if (!(await pageIsReadableBy(getSupabase(), viewerId, data))) {
                  return res.status(404).json({ success: false, error: 'Page not found' });
              }

              // Get owner profile
              let owner = null;
              if (data.owner_id) {
                  const { data: profile } = await getSupabase()
                      .from('profiles')
                      .select('id, username, avatar_url')
                      .eq('id', data.owner_id)
                      .maybeSingle();
                  owner = profile;
              }

              // Check if user follows
              let is_following = false;
              if (user_id) {
                  const { data: follow } = await getSupabase()
                      .from('social_page_followers')
                      .select('id')
                      .eq('page_id', id)
                      .eq('user_id', user_id)
                      .maybeSingle();
                  is_following = !!follow;
              }

              let live_summary = null;
              if (includeLive) {
                  const snapMap = await fetchLiveSnapshotsForPages(getSupabase(), [data]);
                  live_summary = snapMap.get(String(data.id)) || null;
              }

              return res.status(200).json({
                  success: true,
                  data: viewOfPage({ ...data, owner, is_following, live_summary }, viewerId)
              });
          }

          // Single page by slug
          if (slug) {
              const { data, error } = await getSupabase()
                  .from('social_pages')
                  .select('*')
                  .eq('slug', slug)
                  .neq('page_type', 'home_game')
                  .maybeSingle();

              // #4: Slug history redirect — check if this was an old slug
              if (error || !data) {
                  const { data: historyEntry } = await getSupabase()
                      .from('slug_history')
                      .select('new_slug, page_id')
                      .eq('old_slug', slug)
                      .order('changed_at', { ascending: false })
                      .limit(1)
                      .maybeSingle();

                  if (historyEntry && historyEntry.new_slug) {
                      return res.status(200).json({
                          success: true,
                          redirect: true,
                          new_slug: historyEntry.new_slug,
                      });
                  }
                  return res.status(404).json({ success: false, error: 'Page not found' });
              }

              // A page that is not public answers exactly like a page that
              // does not exist, unless the verified viewer may see it.
              if (!(await pageIsReadableBy(getSupabase(), viewerId, data))) {
                  return res.status(404).json({ success: false, error: 'Page not found' });
              }

              // #8: Fire-and-forget view count increment
              getSupabase()
                  .rpc('increment_page_views', { page_uuid: data.id })
                  .then(() => {})
                  .catch(e => console.warn('[SocialPages] View increment failed:', e?.message || e));

              // Enrich with owner profile (same as ID lookup)
              let owner = null;
              if (data.owner_id) {
                  const { data: profile } = await getSupabase()
                      .from('profiles')
                      .select('id, username, avatar_url')
                      .eq('id', data.owner_id)
                      .maybeSingle();
                  owner = profile;
              }

              // Check if user follows
              let is_following = false;
              if (user_id) {
                  const { data: follow } = await getSupabase()
                      .from('social_page_followers')
                      .select('id')
                      .eq('page_id', data.id)
                      .eq('user_id', user_id)
                      .maybeSingle();
                  is_following = !!follow;
              }

              let live_summary = null;
              if (includeLive) {
                  const snapMap = await fetchLiveSnapshotsForPages(getSupabase(), [data]);
                  live_summary = snapMap.get(String(data.id)) || null;
              }

              return res.status(200).json({
                  success: true,
                  data: viewOfPage({ ...data, owner, is_following, live_summary }, viewerId)
              });
          }

          // Lookup by linked venue ID (returns matching social page for a venue)
          if (linked_venue_id) {
              const { data, error } = await getSupabase()
                  .from('social_pages')
                  .select('*')
                  .eq('linked_venue_id', String(linked_venue_id))
                  .neq('page_type', 'home_game')
                  .or('linked_entity_type.is.null,linked_entity_type.neq.home_group')
                  .limit(parseInt(limit, 10) || 1);

              if (error) {
                  console.warn('[SocialPages] linked_venue_id query error:', error);
                  return res.status(500).json({ success: false, error: 'Database query failed' });
              }
              // A non-public page is handed whole only to a viewer who may see
              // it. Anyone else gets the fact that the venue has a page and
              // nothing about it: the Commander app (another repository) asks
              // this without a token to decide whether to offer "create your
              // club page", and must keep getting a yes.
              const readable = [];
              for (const row of (data || [])) {
                  readable.push(await pageIsReadableBy(getSupabase(), viewerId, row));
              }
              let rows = (data || []).filter((_row, i) => readable[i]).map((p) => viewOfPage(p, viewerId));
              if (includeLive && rows.length > 0) {
                  const snapMap = await fetchLiveSnapshotsForPages(getSupabase(), rows);
                  rows = rows.map(p => ({ ...p, live_summary: snapMap.get(String(p.id)) || null }));
              }
              const withheld = (data || []).filter((_row, i) => !readable[i])
                  .map((p) => ({ id: p.id, is_public: false, restricted: true, viewer_is_owner: false }));
              return res.status(200).json({ success: true, data: [...rows, ...withheld] });
          }

          const include_memberships = safeP(req.query.include_memberships) === 'true';

          // If followed_only, join with followers. Nobody verified follows nothing.
          if (followed_only === 'true' && !user_id) {
              return res.status(200).json({ success: true, data: [], total: 0 });
          }
          let followedPageIds = null;
          if (followed_only === 'true' && user_id) {
              const { data: followedIds } = await getSupabase()
                  .from('social_page_followers')
                  .select('page_id')
                  .eq('user_id', user_id)
                  .limit(100);

              followedPageIds = (followedIds || []).map(f => f.page_id);
              if (followedPageIds.length === 0) {
                  return res.status(200).json({ success: true, data: [], total: 0 });
              }
          }

          let joinedClubIds = [];
          // A closed club is kept for its records and its members keep their
          // rows, so without this every club a person was ever in stayed in the
          // header menu as a page to act as, and its picture was fetched on every
          // page (2027-01-01). Only the identity list leaves them out.
          let closedOwnClubIds = [];
          if (owner_id && include_memberships && ownerView) {
              // Advanced Identity Lookup: find pages user owns OR is a member of (as player, agent, etc)
              try {
                  const { data: memberships } = await getSupabase()
                      .from('club_members')
                      .select('club_id')
                      .eq('user_id', owner_id)
                      // in-list: bounded, two words
                      .in('status', CURRENT_MEMBER);
                  joinedClubIds = (memberships || []).map(m => m.club_id);
                  const closedOf = async (column, values) => {
                      const closed = [];
                      for (let at = 0; at < values.length; at += 100) {
                          const { data: rows, error: closedError } = await getSupabase()
                              .from('clubs')
                              .select('id')
                              .eq('lifecycle_status', 'retired')
                              // in-list: bounded, 100 at a time
                              .in(column, values.slice(at, at + 100));
                          if (closedError) throw closedError;
                          closed.push(...(rows || []).map(c => c.id));
                      }
                      return closed;
                  };
                  const [closedJoined, closedOwn] = await Promise.all([
                      closedOf('id', joinedClubIds),
                      closedOf('owner_id', [owner_id]),
                  ]);
                  joinedClubIds = joinedClubIds.filter(id => !closedJoined.includes(id));
                  closedOwnClubIds = closedOwn;
              } catch (e) {
                  console.warn('[SocialPages] Membership lookup failed:', e);
              }
          }

          const buildSocialPagesListQuery = ({ exactCount = false, headOnly = false } = {}) => {
              let q = exactCount
                  ? getSupabase()
                      .from('social_pages')
                      .select(headOnly ? 'id' : '*', headOnly ? { count: 'exact', head: true } : { count: 'exact' })
                  : getSupabase()
                      .from('social_pages')
                      .select('*');

              // Phase 15: exclude home games from generic directory, except for
              // the verified owner listing their own pages.
              if (!ownerView) {
                  // Filter before the count and pagination. Unlinked clubs
                  // have NULL linkage, so neq alone would hide them too.
                  q = q.neq('page_type', 'home_game')
                      .or('linked_entity_type.is.null,linked_entity_type.neq.home_group');
              }

              // Non-public pages only in the verified owner's own listing.
              if (!ownerView) q = q.eq('is_public', true);

              // If the caller explicitly passes page_type, honor it BUT the
              // neq('home_game') above still applies. page_type='home_game' will
              // produce zero rows — that's intentional. Home-game consumers use
              // /api/public/home-games/discover instead.
              if (page_type) q = q.eq('page_type', page_type);

              if (owner_id) {
                  if (include_memberships && ownerView && joinedClubIds.length > 0) {
                      // OR logic: (owner_id = userId) OR (linked_entity_type = 'club' AND linked_entity_id IN (...))
                      q = q.or(`owner_id.eq.${owner_id},and(linked_entity_type.eq.club,linked_entity_id.in.(${joinedClubIds.join(',')}))`);
                  } else {
                      q = q.eq('owner_id', owner_id);
                  }
              }

              if (closedOwnClubIds.length) {
                  q = q.or(`linked_entity_type.is.null,linked_entity_type.neq.club,linked_entity_id.not.in.(${closedOwnClubIds.join(',')})`);
              }

              if (category && category !== 'all') q = q.eq('category', category);
              if (search) q = q.ilike('name', `%${search}%`);
              if (followedPageIds) {
                  // in-list: bounded by .limit(100) on social_page_followers above
                  q = q.in('id', followedPageIds);
              }
              return q;
          };

          let data;
          let error;
          let count;
          if (offset === 0) {
              // Single-pass page-0 optimization: omit { count: 'exact' } and probe limit + 1 rows.
              const probeRes = await buildSocialPagesListQuery({ exactCount: false })
                  .order('follower_count', { ascending: false })
                  .range(0, limit);
              error = probeRes.error;
              const rawRows = probeRes.data || [];
              if (!error) {
                  if (rawRows.length <= limit) {
                      data = rawRows;
                      count = rawRows.length;
                  } else {
                      data = rawRows.slice(0, limit);
                      const countRes = await buildSocialPagesListQuery({ exactCount: true, headOnly: true });
                      if (countRes.error) {
                          error = countRes.error;
                      } else {
                          count = Number.isFinite(countRes.count) ? countRes.count : rawRows.length;
                      }
                  }
              }
          } else {
              const pagedRes = await buildSocialPagesListQuery({ exactCount: true })
                  .order('follower_count', { ascending: false })
                  .range(offset, offset + limit - 1);
              data = pagedRes.data;
              error = pagedRes.error;
              count = pagedRes.count;
          }

          if (error) {
              console.warn('[SocialPages] List query error:', error);
              return res.status(500).json({ success: false, error: 'Database query failed' });
          }

          // Where the next batch starts. Test clubs are taken out below, after the
          // range is read, so a short batch does not mean the last one.
          const nextOffset = offset + (data || []).length;
          const next_offset = (data || []).length > 0 && nextOffset < count ? nextOffset : null;

          // Check follow status for each page
          let enriched = data || [];

          // Fix relative avatar URLs (e.g. /hub/club-arena/images/...)
          const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://smarter.poker';
          enriched = enriched.map(p => {
              let avatar = p.avatar_url;
              if (avatar && avatar.startsWith('/') && !avatar.startsWith('//')) {
                  avatar = `${siteUrl}${avatar}`;
              }
              return { ...p, avatar_url: avatar };
          });

          // Fetch unread counts if fetching own identities
          if (ownerView && include_memberships && enriched.length > 0) {
              try {
                  const { data: unreadCounts } = await getSupabase().rpc('fn_get_all_identity_unread_counts', {
                      p_user_id: owner_id
                  });
                  
                  if (unreadCounts) {
                      const countMap = {};
                      unreadCounts.forEach(row => {
                          if (row.entity_id) countMap[row.entity_id] = parseInt(row.unread_total) || 0;
                      });
                      
                      enriched = enriched.map(p => ({
                          ...p,
                          unread_count: countMap[p.id] || 0
                      }));
                  }
              } catch (e) {
                  console.warn('[SocialPages] Failed to fetch unread counts:', e);
              }
          }

          if (user_id && enriched.length > 0) {
              const pageIds = enriched.map(p => p.id);
              const { data: follows } = await getSupabase()
                  .from('social_page_followers')
                  .select('page_id')
                  .eq('user_id', user_id)
                  .in('page_id', pageIds)
                  .limit(100);

              const followSet = new Set((follows || []).map(f => f.page_id));
              enriched = enriched.map(p => ({
                  ...p,
                  is_following: followSet.has(p.id)
              }));
          }

          enriched = enriched.filter((p) => !isSyntheticTestClub(p));
          enriched = enriched.map((p) => viewOfPage(p, viewerId));

          if (includeLive && enriched.length > 0) {
              const snapMap = await fetchLiveSnapshotsForPages(getSupabase(), enriched);
              enriched = enriched.map(p => ({
                  ...p,
                  canonical_slug: resolveCanonicalClubSlug(p) || null,
                  live_summary: snapMap.get(String(p.id)) || null,
              }));
          }

          return res.status(200).json({ success: true, data: enriched, total: count, next_offset });

      } else if (req.method === 'POST') {
          // Require JWT auth
          const authUser = await requireAuth(req, res);
          if (!authUser) return;

          // === Report Action ===
          if (req.body.action === 'report') {
              const { page_id, reason, details } = req.body;
              if (!page_id || !reason) {
                  return res.status(400).json({ success: false, error: 'page_id and reason required' });
              }
              try {
                  const { error } = await getSupabase()
                      .from('social_page_reports')
                      .insert({
                          page_id,
                          reporter_id: authUser.id,
                          reason,
                          details: details || '',
                          status: 'pending',
                      });
                  if (error) throw error;
              } catch (e) {
                  // Never "submitted" for a report nobody will see.
                  console.warn('[SocialPages] Report error:', e.message);
                  return res.status(500).json({ success: false, error: 'Your Report Did Not Send. Please Try Again.' });
              }
              return res.status(200).json({ success: true, message: 'Report submitted' });
          }

          const { name, page_type, description, category, avatar_url, cover_url,
              website, contact_email, phone, location_city, location_state,
              linked_venue_id, is_public, allow_member_posts, require_post_approval,
              metadata, slug: rawSlug } = req.body;
          const owner_id = authUser.id;

          if (!name || !page_type) {
              return res.status(400).json({ success: false, error: 'name and page_type are required' });
          }

          // ── REGULATORY: home_game pages must come through the Club Commander
          // Home Games signup flow. Direct creation here would produce a
          // zombie social page with no underlying commander_home_groups row
          // (and would sidestep the three-entry-port unified-funnel rule).
          // The trg_autocreate_home_group_social_page trigger auto-provisions
          // the social page when a home group is created via the proper path.
          if (page_type === 'home_game') {
              return res.status(400).json({
                  success: false,
                  error: 'Home Game pages are created through Club Commander Home Games signup, not the generic Social Pages creator.',
                  code: 'HOME_GAME_WRONG_ENTRY',
                  redirect: '/hub/commander/home-games/create?from=social_pages'
              });
          }

          // Custom slug: validate if provided, otherwise auto-generate
          let slug;
          if (typeof rawSlug === 'string' && rawSlug.trim()) {
              slug = formatSlug(rawSlug);
              const validation = validateSlug(slug);
              if (!validation.valid || RESERVED_REDIRECT_SLUGS.has(slug)) {
                  return res.status(400).json({
                      success: false,
                      error: validation.valid ? 'This URL is reserved and cannot be used' : validation.error,
                  });
              }
              // Check uniqueness
              const { data: existing } = await getSupabase()
                  .from('social_pages').select('id').eq('slug', slug).maybeSingle();
              if (existing) {
                  return res.status(409).json({ success: false, error: 'This custom URL is already taken' });
              }
          } else {
              slug = generateSlug(name);
              if (!validateSlug(slug).valid || RESERVED_REDIRECT_SLUGS.has(slug)) {
                  slug = `page-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`;
              }
          }
          const referralCode = slug.substring(0, 20) + '-' + Math.random().toString(36).substring(2, 6);

          // A page may be created already linked to a venue only by someone
          // who manages that venue. The link makes the page the venue's page
          // and lets later edits sync onto the venue's own listing.
          let authorizedVenueId = null;
          if (linked_venue_id !== undefined && linked_venue_id !== null && String(linked_venue_id).trim() !== '') {
              if (!(await callerManagesVenue(getSupabase(), owner_id, linked_venue_id))) {
                  return res.status(403).json({ success: false, error: 'Not Authorized To Link This Venue', code: 'VENUE_LINK_NOT_AUTHORIZED' });
              }
              authorizedVenueId = String(linked_venue_id).trim();
          }

          const { data, error } = await getSupabase()
              .from('social_pages')
              .insert({
                  owner_id,
                  name,
                  slug,
                  page_type,
                  description: description || '',
                  category: category || 'general',
                  avatar_url,
                  cover_url,
                  website,
                  contact_email,
                  phone,
                  location_city,
                  location_state,
                  linked_venue_id: authorizedVenueId,
                  is_public: is_public !== false,
                  allow_member_posts: allow_member_posts !== false,
                  require_post_approval: require_post_approval || false,
                  metadata: { ...metadataKeepingServerKeys(metadata, null), referral_code: referralCode }
              })
              .select()
              .maybeSingle();

          if (error) {
              console.warn('[SocialPages] Insert error:', error);
              return res.status(500).json({ success: false, error: 'Failed to create page' });
          }

          if (!data) return res.status(500).json({ success: false, error: 'Failed to create page' });
          invalidateMessengerClubMetadataCache([data.id, data.linked_entity_id]);

          // Auto-follow as owner
          // MEDIUM FIX: Add error check after auto-follow insert
          const { error: followErr } = await getSupabase().from('social_page_followers').insert({
              page_id: data.id,
              user_id: owner_id,
              role: 'owner',
              status: 'approved'
          });
          if (followErr) console.warn('[SocialPages] Auto-follow failed:', followErr.message);

          // Auto-geocode primary location in background (non-blocking)
          if (data.location_city) {
              const locStr = data.location_city + (data.location_state ? ', ' + data.location_state : '');
              try {
                  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL
                      || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3000');
                  fetch(`${baseUrl}/api/social/geocode-locations`, {
                      method: 'POST',
                      headers: {
                          'Content-Type': 'application/json',
                          // geocode-locations requires auth (BUG #282) —
                          // forward the creator's token or every new page
                          // silently loses its map pin.
                          ...(req.headers.authorization ? { Authorization: req.headers.authorization } : {}),
                      },
                      body: JSON.stringify({ page_id: data.id, locations: [locStr] }),
                  }).then(r => {
                      if (!r.ok) {
                          console.warn(`[geocode] Failed for page ${data.id}: HTTP ${r.status}`);
                      } else {
                          console.debug(`[geocode] Success for page ${data.id}`);
                      }
                  }).catch(e => {
                      console.warn(`[geocode] Error for page ${data.id}:`, e.message);
                  });
              } catch (e) { console.warn('[App] Handled exception:', e?.message || e); }
          }

          return res.status(201).json({ success: true, data });

      } else if (req.method === 'PUT') {
          // Require JWT auth
          const authUser = await requireAuth(req, res);
          if (!authUser) return;

          const body = isPlainObject(req.body) ? req.body : {};
          const id = body.id;
          const owner_id = authUser.id;
          // Only the owner-editable columns are read from the request. The
          // owner, verification, counts, page type and every link are never
          // taken from it (see OWNER_EDITABLE_COLUMNS).
          const updates = ownerEditableUpdates(body);

          if (!id || typeof id !== 'string') {
              return res.status(400).json({ success: false, error: 'id is required' });
          }

          // Verify ownership and get existing data for change detection
          const { data: existing } = await getSupabase()
              .from('social_pages')
              .select('owner_id, name, slug, avatar_url, cover_url, description, location_city, location_state, page_type, metadata, linked_entity_type, linked_entity_id')
              .eq('id', id)
              .maybeSingle();

          if (!existing || existing.owner_id !== owner_id) {
              return res.status(403).json({ success: false, error: 'Not authorized' });
          }

          const isHomeGamePage = existing.page_type === 'home_game' || existing.linked_entity_type === 'home_group';
          if (isHomeGamePage) {
              const [{ locationProblem }, { listingFieldsProblem }] = await Promise.all([
                  import('../../../../src/lib/home-games/memberPrivacy.mjs'),
                  import('../../../../src/lib/home-games/listingText.mjs'),
              ]);
              const privacyIssue = locationProblem(updates.name, updates.description, updates.website, updates.phone);
              if (privacyIssue) {
                  return res.status(400).json({ success: false, error: privacyIssue });
              }
              const listingIssue = listingFieldsProblem({ name: updates.name, description: updates.description });
              if (listingIssue) {
                  return res.status(400).json({ success: false, error: listingIssue.problem });
              }
          }

          if (updates.metadata !== undefined) {
              if (updates.metadata !== null && !isPlainObject(updates.metadata)) {
                  return res.status(400).json({ success: false, error: 'metadata must be an object' });
              }
              updates.metadata = metadataKeepingServerKeys(updates.metadata, existing.metadata);
              if (isHomeGamePage) {
                  delete updates.metadata.address;
                  delete updates.metadata.street_address;
              }
          }

          // Validate custom slug if being updated
          if (updates.slug !== undefined) {
              if (typeof updates.slug === 'string' && updates.slug.trim()) {
                  updates.slug = formatSlug(updates.slug);
                  const validation = validateSlug(updates.slug);
                  if (!validation.valid || RESERVED_REDIRECT_SLUGS.has(updates.slug)) {
                      return res.status(400).json({
                          success: false,
                          error: validation.valid ? 'This URL is reserved and cannot be used' : validation.error,
                      });
                  }
                  // Check uniqueness (exclude this page)
                  if (updates.slug !== existing.slug) {
                      const { data: slugTaken } = await getSupabase()
                          .from('social_pages').select('id').eq('slug', updates.slug).neq('id', id).maybeSingle();
                      if (slugTaken) {
                          return res.status(409).json({ success: false, error: 'This custom URL is already taken' });
                      }
                      // #4: Save old slug to history for redirect support
                      if (existing.slug) {
                          const { error: historyErr } = await getSupabase().from('slug_history').insert({
                              page_id: id,
                              old_slug: existing.slug,
                              new_slug: updates.slug,
                              reason: 'changed',
                          });
                          if (historyErr) console.warn('[SocialPages] Failed to save slug history:', historyErr.message);
                      }
                  }
              } else {
                  // Don't allow setting slug to empty
                  delete updates.slug;
              }
          }

          const { data, error } = await getSupabase()
              .from('social_pages')
              .update({ ...updates, updated_at: new Date().toISOString() })
              .eq('id', id)
              .select()
              .maybeSingle();

          if (error) {
              console.warn('[SocialPages] Update error:', error);
              return res.status(500).json({ success: false, error: 'Failed to update page' });
          }
          invalidateMessengerClubMetadataCache([id, data?.id, data?.linked_entity_id, existing?.linked_entity_id]);

          // Auto-post for profile changes (non-blocking, fire-and-forget)
          const baseUrl = process.env.NEXT_PUBLIC_BASE_URL
              || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3000');
          const pageName = data.name || existing.name || 'Page';
          const entityType = existing.page_type === 'home_game' ? 'home_game' : 'club';

          const createAutoPost = (postType, mediaUrl, location) => {
              fetch(`${baseUrl}/api/social/auto-post`, {
                  method: 'POST',
                  headers: {
                      'Content-Type': 'application/json',
                      // 2026-08-15 audit: the x-internal-secret path is
                      // restricted to BOT_ACCOUNT_ID and 403'd every
                      // owner-attributed auto-post. The caller here IS the
                      // page owner — forward their token so auto-post's
                      // authenticated branch attributes the post correctly.
                      ...(req.headers.authorization ? { Authorization: req.headers.authorization } : {}),
                  },
                  body: JSON.stringify({
                      user_id: owner_id,
                      post_type: postType,
                      media_url: mediaUrl || null,
                      entity_name: pageName,
                      entity_type: entityType,
                      page_id: id,
                      location: location || null
                  }),
              }).then(r => {
                  if (!r.ok) console.warn(`[AutoPost] Failed ${postType} for page ${id}: HTTP ${r.status}`);
                  else console.debug(`[AutoPost] Created ${postType} post.`);
              }).catch(e => console.warn(`[AutoPost] Error ${postType}:`, e.message));
          };

          // Detect changes and trigger auto-posts
          if (updates.avatar_url && updates.avatar_url !== existing.avatar_url) {
              createAutoPost('profile_pic_update', updates.avatar_url);
          }
          if (updates.cover_url && updates.cover_url !== existing.cover_url) {
              createAutoPost('cover_photo_update', updates.cover_url);
          }
          // Also detect cover photo changes stored in metadata.cover_photo_url
          // (ClubPageDashboard saves cover photos to metadata, not cover_url)
          // Only fire if cover_url auto-post didn't already trigger above
          else if (updates.metadata?.cover_photo_url &&
              updates.metadata.cover_photo_url !== (existing.metadata?.cover_photo_url || null)) {
              createAutoPost('cover_photo_update', updates.metadata.cover_photo_url);
          }
          if (updates.description !== undefined && updates.description !== existing.description) {
              createAutoPost('story_update');
          }
          if ((updates.location_city && updates.location_city !== existing.location_city) ||
              (updates.location_state && updates.location_state !== existing.location_state)) {
              const city = updates.location_city || existing.location_city || '';
              const state = updates.location_state || existing.location_state || '';
              const newLoc = city + (state ? ', ' + state : '');
              createAutoPost('location_update', null, newLoc.trim());
          }

          // ── Venue Auto-Sync: push Club Page changes back to poker_venues ──
          // The venue's own listing is written only when the caller manages
          // that venue. Owning a page that carries a link is not enough: links
          // written before 2026-12-08 could be set by the page owner.
          if (data.linked_venue_id && await callerManagesVenue(getSupabase(), owner_id, data.linked_venue_id)) {
              const venueUpdates = {};
              if (updates.name && updates.name !== existing.name) venueUpdates.name = updates.name;
              if (updates.phone !== undefined) venueUpdates.phone = updates.phone;
              if (updates.metadata?.address) venueUpdates.address = updates.metadata.address;
              if (updates.location_city) venueUpdates.city = updates.location_city;
              if (updates.location_state) venueUpdates.state = updates.location_state;
              if (updates.slug && updates.slug !== existing.slug) {
                  const nextSlug = updates.slug;
                  const pageType = data.page_type || existing.page_type;
                  venueUpdates.social_hub_page_url = pageType === 'home_game'
                      ? `/hub/home-games/${encodeURIComponent(nextSlug)}`
                      : `/hub/social-pages/${encodeURIComponent(nextSlug)}`;
              }
              if (Object.keys(venueUpdates || {}).length > 0) {
                  try {
                      const rawVenueId = String(data.linked_venue_id).trim();
                      const syncVenueId = /^[0-9]+$/.test(rawVenueId) ? Number(rawVenueId) : rawVenueId;
                      const { error: venueErr } = await getSupabase().from('poker_venues')
                          .update(venueUpdates)
                          .eq('id', syncVenueId);
                      if (venueErr) console.warn('[VenueSync] Failed to sync:', venueErr.message);
                      else console.debug('[VenueSync] Synced venue updates.');
                  } catch (err) {
                      console.warn('[VenueSync] Error:', err.message);
                  }
              }
          }

          return res.status(200).json({ success: true, data });

      } else if (req.method === 'DELETE') {
          // Require JWT auth
          const authUser = await requireAuth(req, res);
          if (!authUser) return;

          const safeQ = (v) => v ? (Array.isArray(v) ? String(v[0]) : typeof v === 'object' ? null : String(v)) : v;
          const id = safeQ(req.query.id);

          if (!id) return res.status(400).json({ success: false, error: 'id is required' });

          // Verify ownership via JWT user
          const { data: existing } = await getSupabase()
              .from('social_pages')
              .select('owner_id, slug, linked_entity_id')
              .eq('id', id)
              .maybeSingle();

          if (!existing || existing.owner_id !== authUser.id) {
              return res.status(403).json({ success: false, error: 'Not authorized - only the page owner can delete' });
          }

          // #4/#10: Save slug to history before deletion (enables cooldown)
          if (existing.slug) {
              const { error: delHistoryErr } = await getSupabase().from('slug_history').insert({
                  page_id: id,
                  old_slug: existing.slug,
                  new_slug: null,
                  reason: 'deleted',
              });
              if (delHistoryErr) console.warn('[SocialPages] Failed to save slug history on delete:', delHistoryErr.message);
          }

          const { error } = await getSupabase()
              .from('social_pages')
              .delete()
              .eq('id', id);

          if (error) {
              console.warn('[SocialPages] Delete error:', error);
              return res.status(500).json({ success: false, error: 'Failed to delete page' });
          }
          invalidateMessengerClubMetadataCache([id, existing?.linked_entity_id]);
          return res.status(200).json({ success: true });

      } else {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
      }

  } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
