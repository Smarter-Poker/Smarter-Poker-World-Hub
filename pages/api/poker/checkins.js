import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
const { applyCors } = require('../../../src/lib/cors');
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { idBatches } from '../../../src/lib/inBatches.mjs';

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('poker/checkins');
        _supabase = createClient(url, key);
    }
    return _supabase;
}



// Batched venue read (`venue_ids=`). The cap is explicit: a longer list is
// refused rather than silently truncated, so a caller can never believe it
// asked about a venue it did not.
export const VENUE_IDS_MAX = 25;
const VENUE_ROWS_MAX = 100; // the single-venue branch's per-venue ceiling
const BATCH_PAGE = 1000; // PostgREST project row cap

export function parseBatchVenueIds(raw) {
  const parts = String(raw).split(',').map((part) => part.trim()).filter(Boolean);
  if (parts.length === 0) return { error: 'venue_ids must list at least one venue id' };
  const ids = [];
  for (const part of parts) {
    if (!/^\d+$/.test(part) || Number(part) < 1) {
      return { error: 'venue_ids must be positive integers' };
    }
    const id = Number(part);
    if (!ids.includes(id)) ids.push(id);
  }
  if (ids.length > VENUE_IDS_MAX) {
    return { error: `venue_ids accepts at most ${VENUE_IDS_MAX} venues` };
  }
  return { ids };
}

// The venue branches show at most the last 24 hours; `since` narrows that
// window and can never widen it or point into the future.
export function resolveVenueWindowStartMs(since, nowMs = Date.now()) {
  const floorMs = nowMs - 24 * 60 * 60 * 1000;
  if (!since) return floorMs;
  const sinceMs = new Date(since).getTime();
  if (isNaN(sinceMs)) return floorMs;
  return Math.min(Math.max(sinceMs, floorMs), nowMs);
}

/**
 * What anyone may read about a check-in: that a player was here, and when. The name and note
 * went out too until 2027-01-01, to readers with no account: a log of where named people
 * physically were. Friends still see who it is, through whos-here and the friends reads.
 */
export function publicCheckin(row) {
  return { id: row.id, venue_id: row.venue_id, created_at: row.created_at, user_name: 'A Player' };
}

// Batched friends read (`friend_ids=`, 2026-11-28). The Social Feed asked
// `?user_id=<friend>` once per friend (up to 50 requests per load). The cap
// is explicit, like VENUE_IDS_MAX: a longer list is refused, never truncated.
export const FRIEND_IDS_MAX = 50;
const USER_ROWS_MAX = 100; // the single-user branch's per-user ceiling
const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export function parseBatchFriendIds(raw) {
  const parts = String(raw).split(',').map((part) => part.trim()).filter(Boolean);
  if (parts.length === 0) return { error: 'friend_ids must list at least one user id' };
  const ids = [];
  for (const part of parts) {
    if (!UUID_RE.test(part)) return { error: 'friend_ids must be valid UUIDs' };
    const id = part.toLowerCase();
    if (!ids.includes(id)) ids.push(id);
  }
  if (ids.length > FRIEND_IDS_MAX) {
    return { error: `friend_ids accepts at most ${FRIEND_IDS_MAX} users` };
  }
  return { ids };
}

// Which of `ids` the caller may read: the caller themselves and every user
// holding an ACCEPTED friendship with the caller, in either direction - the
// same rule the single-user branch applies to one id. Ids come from the
// query string, so they only ever NARROW what is read; authorization is the
// friendships table checked against the JWT identity.
async function authorizedCheckinReaders(db, callerId, ids) {
  const allowed = new Set();
  const caller = String(callerId).toLowerCase();
  if (ids.includes(caller)) allowed.add(caller);
  const others = ids.filter((id) => id !== caller);
  for (const batch of idBatches(others)) {
    const [outgoing, incoming] = await Promise.all([
      db.from('friendships').select('user_id, friend_id').eq('status', 'accepted').eq('user_id', callerId).in('friend_id', batch),
      db.from('friendships').select('user_id, friend_id').eq('status', 'accepted').eq('friend_id', callerId).in('user_id', batch),
    ]);
    if (outgoing.error || incoming.error) return { error: outgoing.error || incoming.error };
    for (const row of outgoing.data || []) allowed.add(String(row.friend_id).toLowerCase());
    for (const row of incoming.data || []) allowed.add(String(row.user_id).toLowerCase());
  }
  return { allowed: ids.filter((id) => allowed.has(id)) };
}

// Adds venue_name / venue_city / venue_state to check-in rows (both the
// single-user and the batched friends branch).
async function withVenueNames(db, rows) {
  if (!rows || rows.length === 0) return rows || [];
  const venueIds = [...new Set(rows.map((c) => parseInt(c.venue_id, 10)).filter((n) => !isNaN(n) && n > 0))];
  const venueMap = {};
  for (const batch of idBatches(venueIds)) {
    const { data: venues } = await db.from('poker_venues').select('id, name, city, state').in('id', batch);
    for (const v of venues || []) venueMap[String(v.id)] = v;
  }
  if (Object.keys(venueMap).length === 0) return rows;
  return rows.map((c) => {
    const venue = venueMap[String(c.venue_id)] || {};
    return { ...c, venue_name: venue.name || null, venue_city: venue.city || null, venue_state: venue.state || null };
  });
}

export default async function handler(req, res) {
    if (!applyCors(req, res, { methods: 'GET, POST, PUT, DELETE, OPTIONS', headers: 'Content-Type, x-user-id, Authorization' })) return;
try {
    if (['POST','PUT','PATCH','DELETE'].includes(req.method)) {
      if (!applyRateLimit(req, res, LIMITS.write)) return;
    }

    try {
      if (req.method === 'POST') {
        // Require JWT for writes
        const token = req.headers.authorization?.replace('Bearer ', '');
        if (!token) return res.status(401).json({ success: false, error: 'Auth required for check-ins' });
        const { user: authUser, error: authErr } = await getServerUserWithFallback(req, getSupabase());
    const authData = { user: authUser };
        /* removed duplicate authUser */
        if (authErr || !authUser) return res.status(401).json({ success: false, error: 'Invalid token' });

        const { venue_id, message } = req.body;
        const user_id = authUser.id;

        if (!venue_id) {
          return res.status(400).json({ success: false, error: 'Missing required field: venue_id' });
        }

        const venueIdNum = parseInt(venue_id, 10);
        if (isNaN(venueIdNum) || venueIdNum < 1) {
          return res.status(400).json({ success: false, error: 'venue_id must be a valid positive integer' });
        }

        // IDENTITY: the display name is derived server-side from the caller's
        // profile, the same way pages/api/venues/[...slug].js does for reviews.
        // It used to be taken verbatim from the request body, so a user could
        // check in under any name they liked — and that string is what
        // whos-here, the venue leaderboards and the Near Me Now feed render.
        // Falls back to the account's own metadata (which is what the client used
        // to read before sending it) so a user whose profiles row has no name yet
        // is not rendered as "Anonymous" in every public feed. Both sources are
        // account-scoped, so neither can be varied per request the way the old
        // body field could.
        // This name is PUBLIC (other users read it), so it is built only from
        // display_name / username - never the legal name (full_name is
        // owner-only, OWNER_ONLY_PROFILE_COLUMNS) or the email local part
        // (email is a sensitive column).
        const meta = authUser.user_metadata || {};
        let resolvedUserName =
          meta.display_name
          || meta.username
          || 'Anonymous';
        try {
          const { data: profileRow } = await getSupabase()
            .from('profiles')
            .select('username, display_name')
            .eq('id', user_id)
            .maybeSingle();
          resolvedUserName = profileRow?.display_name || profileRow?.username || resolvedUserName;
        } catch (_profileErr) { /* keep the metadata-derived name */ }

        // Cap the free-text message. It had no length bound at all and is
        // rendered in public feeds.
        const MESSAGE_MAX = 280;
        let safeMessage = null;
        if (message !== undefined && message !== null) {
          if (typeof message !== 'string' && typeof message !== 'number') {
            return res.status(400).json({ success: false, error: 'message must be a string' });
          }
          const trimmed = String(message).trim();
          if (trimmed.length > MESSAGE_MAX) {
            return res.status(400).json({ success: false, error: `message must be ${MESSAGE_MAX} characters or fewer` });
          }
          safeMessage = trimmed || null;
        }

        // Check for recent check-in at same venue within 4 hours
        const fourHoursAgo = new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString();

        const { data: recentCheckin, error: checkError } = await getSupabase()
          .from('venue_checkins')
          .select('id')
          .eq('user_id', user_id)
          .eq('venue_id', String(venueIdNum))
          .gte('created_at', fourHoursAgo)
          .limit(1);

        if (checkError) {
          console.warn('Error checking recent checkins:', checkError);
          // The database's own error text stays in the log; the caller gets
          // the same generic answer every other failure here returns.
          return res.status(500).json({ success: false, error: 'Internal server error' });
        }

        if (recentCheckin && recentCheckin.length > 0) {
          return res.status(429).json({ success: false, error: 'You already checked in at this venue within the last 4 hours' });
        }

        const insertData = {
          venue_id: String(venueIdNum),
          user_id,
          user_name: resolvedUserName,
          created_at: new Date().toISOString(),
        };
        if (safeMessage !== null) {
          insertData.message = safeMessage;
        }

        const { data, error } = await getSupabase()
          .from('venue_checkins')
          .insert(insertData)
          .select()
          .maybeSingle();

        if (error) {
          console.warn('Error creating checkin:', error);
          return res.status(500).json({ success: false, error: 'Internal server error' });
        }

        // Posted to the player's feed only when they ask. Until 2027-01-01 every check-in was,
        // and nothing on the screen said so.
        if (req.body.share_post === true) {
          try {
            // Look up venue name
            let venueName = 'a poker venue';
            const venueIdInt = parseInt(venue_id, 10);
            if (!isNaN(venueIdInt) && venueIdInt > 0) {
              const { data: venueRow } = await getSupabase()
                .from('poker_venues')
                .select('name, city, state')
                .eq('id', venueIdInt)
                .maybeSingle();
              if (venueRow && venueRow.name) {
                venueName = venueRow.name;
                if (venueRow.city) venueName += ' in ' + venueRow.city;
              }
            }
            const postContent = 'Just checked in at ' + venueName + '! #PokerLife';
            const { error: err_social_posts_qhn9i } = await getSupabase()
              .from('social_posts')
              .insert({
                author_id: authUser.id,
                content: postContent,
                content_type: 'text',
                visibility: 'public',
                metadata: { type: 'checkin', venue_id: venueIdNum },
                created_at: new Date().toISOString(),
              });
            if (err_social_posts_qhn9i) console.warn('[Supabase] Silent mutation failed in social_posts:', err_social_posts_qhn9i.message);
          } catch (postErr) { console.warn('[App] Handled exception:', postErr?.message || postErr); }
        }

        return res.status(201).json({ success: true, checkin: data });
      }

      if (req.method === 'GET') {
        const safeQ = (v) => v ? (Array.isArray(v) ? String(v[0]) : typeof v === 'object' ? null : String(v)) : v;
        const venue_id = safeQ(req.query.venue_id);
        const user_id = safeQ(req.query.user_id);
        const count_only = safeQ(req.query.count_only);
        const today = safeQ(req.query.today);
        const since = safeQ(req.query.since);

        // Global check-ins (last 24 hours) for map count aggregation
        if (today === 'true') {
          const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

          // This had no .limit() and no aggregation, so PostgREST silently
          // truncated it at the project row cap (1000). Once nationwide volume
          // passed 1000/24h every venue card's badge under-reported with no
          // error surfaced. Page deterministically with .range() (same pattern
          // as checkins/global-leaderboard.js) and expose `truncated`.
          const PAGE = 1000;
          const MAX_PAGES = 20; // 20,000 check-ins / 24h ceiling
          let rows = [];
          let truncated = false;
          for (let page = 0; page < MAX_PAGES; page++) {
            const { data: pageRows, error } = await getSupabase()
              .from('venue_checkins')
              .select('venue_id, id')
              .gte('created_at', twentyFourHoursAgo)
              .order('created_at', { ascending: false })
              .range(page * PAGE, (page + 1) * PAGE - 1);
            if (error) {
              console.warn('Error fetching global today checkins:', error);
              return res.status(500).json({ success: false, error: 'Internal server error' });
            }
            if (!pageRows || pageRows.length === 0) break;
            rows = rows.concat(pageRows);
            if (pageRows.length < PAGE) break;
            if (page === MAX_PAGES - 1) truncated = true;
          }

          // Pre-aggregated counts so callers do not have to tally rows themselves.
          const counts = {};
          for (const r of rows) {
            const key = String(r.venue_id);
            counts[key] = (counts[key] || 0) + 1;
          }

          res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=60');
          return res.status(200).json({ success: true, data: rows, counts, total: rows.length, truncated });
        }

        // Batched venue check-ins (2026-11-28). The Near Me Now feed asked
        // this route once PER nearby venue (up to 20 requests on every feed
        // load, and the feed reloaded on every parent re-render), which is a
        // large share of the request flood measured on /hub/poker-near-me/more.
        // `venue_ids=1,2,3` answers the same question for every listed venue
        // in ONE request. Visibility is exactly the single-venue branch's:
        // public check-in rows, 24h ceiling, `since` honoured inside it, at
        // most 100 rows per venue, newest first. The response carries one
        // `{ checkins, count }` entry per requested venue - the single-venue
        // body shape - keyed by venue id.
        const venue_ids = safeQ(req.query.venue_ids);
        if (venue_ids !== undefined && venue_ids !== null) {
          const parsed = parseBatchVenueIds(venue_ids);
          if (parsed.error) {
            return res.status(400).json({ success: false, error: parsed.error });
          }
          const ids = parsed.ids;
          const windowStart = new Date(resolveVenueWindowStartMs(since)).toISOString();
          let rows = [];
          // ids is capped at VENUE_IDS_MAX, so idBatches yields one
          // request; it keeps the list bounded for the unbatched-in guard.
          for (const batch of idBatches(ids.map(String))) {
            const wanted = batch.length * VENUE_ROWS_MAX;
            for (let offset = 0; offset < wanted; offset += BATCH_PAGE) {
              const { data: pageRows, error } = await getSupabase()
                .from('venue_checkins')
                .select('*')
                .in('venue_id', batch)
                .gte('created_at', windowStart)
                .order('created_at', { ascending: false })
                .order('id', { ascending: false })
                .range(offset, Math.min(offset + BATCH_PAGE, wanted) - 1);
              if (error) {
                console.warn('Error fetching batched checkins:', error);
                return res.status(500).json({ success: false, error: 'Internal server error' });
              }
              if (!pageRows || pageRows.length === 0) break;
              rows = rows.concat(pageRows);
              if (pageRows.length < Math.min(BATCH_PAGE, wanted - offset)) break;
            }
          }
          const venues = {};
          for (const id of ids) venues[String(id)] = { checkins: [], count: 0 };
          for (const row of rows) {
            const entry = venues[String(row.venue_id)];
            if (!entry || entry.checkins.length >= VENUE_ROWS_MAX) continue;
            entry.checkins.push(publicCheckin(row));
            entry.count = entry.checkins.length;
          }
          res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=60');
          return res.status(200).json({ success: true, venues });
        }

        // Batched friend check-ins (2026-11-28): one request for the Social
        // Feed instead of one per friend. Every id gets the single-user
        // branch's own check - the caller (from the JWT) or an accepted
        // friend of the caller - and an id that fails it is simply absent
        // from `users`: never a 403 that would confirm or deny a friendship
        // by id, and never another user's location log. Each present entry
        // is the single-user body: `{ checkins }`, newest first, at most 100,
        // venue names attached, `since` honoured.
        const friend_ids = safeQ(req.query.friend_ids);
        if (friend_ids !== undefined && friend_ids !== null) {
          const token = req.headers.authorization?.replace('Bearer ', '');
          if (!token) return res.status(401).json({ success: false, error: 'Auth required to view check-in history' });
          const { user: authUser, error: authErr } = await getServerUserWithFallback(req, getSupabase());
          if (authErr || !authUser) return res.status(401).json({ success: false, error: 'Invalid token' });
          const parsed = parseBatchFriendIds(friend_ids);
          if (parsed.error) return res.status(400).json({ success: false, error: parsed.error });

          const db = getSupabase();
          const auth = await authorizedCheckinReaders(db, authUser.id, parsed.ids);
          if (auth.error) {
            console.warn('Error checking friendships:', auth.error);
            return res.status(500).json({ success: false, error: 'Internal server error' });
          }
          const users = {};
          for (const id of auth.allowed) users[id] = { checkins: [] };
          let sinceIso = null;
          if (since) {
            const sinceDate = new Date(since);
            if (!isNaN(sinceDate.getTime())) sinceIso = sinceDate.toISOString();
          }
          let rows = [];
          for (const batch of idBatches(auth.allowed)) {
            const wanted = batch.length * USER_ROWS_MAX;
            for (let offset = 0; offset < wanted; offset += BATCH_PAGE) {
              let q = db.from('venue_checkins').select('*').in('user_id', batch);
              if (sinceIso) q = q.gte('created_at', sinceIso);
              const { data: pageRows, error } = await q
                .order('created_at', { ascending: false })
                .order('id', { ascending: false })
                .range(offset, Math.min(offset + BATCH_PAGE, wanted) - 1);
              if (error) {
                console.warn('Error fetching friend checkins:', error);
                return res.status(500).json({ success: false, error: 'Internal server error' });
              }
              if (!pageRows || pageRows.length === 0) break;
              rows = rows.concat(pageRows);
              if (pageRows.length < Math.min(BATCH_PAGE, wanted - offset)) break;
            }
          }
          const kept = [];
          for (const row of rows) {
            const entry = users[String(row.user_id).toLowerCase()];
            if (!entry || entry.checkins.length >= USER_ROWS_MAX) continue;
            entry.checkins.push(row);
            kept.push(row);
          }
          const enriched = await withVenueNames(db, kept);
          for (const id of Object.keys(users)) users[id].checkins = [];
          for (const row of enriched) users[String(row.user_id).toLowerCase()].checkins.push(row);
          res.setHeader('Cache-Control', 'private, no-store');
          return res.status(200).json({ success: true, users });
        }

        // Venue check-ins (last 24 hours)
        if (venue_id) {
          const venueIdNum = parseInt(venue_id, 10);
          if (isNaN(venueIdNum) || venueIdNum < 1) {
            return res.status(400).json({ success: false, error: 'venue_id must be a valid positive integer' });
          }

          // `since` was only honoured on the user_id branch. The Near Me Now feed
          // asks each nearby venue for check-ins since ~2h ago and then renders
          // them as current activity — with the window hardcoded at 24h it was
          // showing day-old check-ins as "now". Honour it here, clamped to the
          // 24h ceiling this branch has always enforced.
          const twentyFourHoursAgo = new Date(resolveVenueWindowStartMs(since)).toISOString();

          if (count_only === 'true') {
            const { count, error } = await getSupabase()
              .from('venue_checkins')
              .select('*', { count: 'exact', head: true })
              .eq('venue_id', String(venueIdNum))
              .gte('created_at', twentyFourHoursAgo)
                  .limit(100);

            if (error) {
              console.warn('Error counting checkins:', error);
              return res.status(500).json({ success: false, error: 'Internal server error' });
            }

            res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=60');
            return res.status(200).json({ success: true, venue_id: venueIdNum, count: count || 0 });
          }

          const { data, error } = await getSupabase()
            .from('venue_checkins')
            .select('*')
            .eq('venue_id', String(venueIdNum))
            .gte('created_at', twentyFourHoursAgo)
            .order('created_at', { ascending: false })
                .limit(100);

          if (error) {
            console.warn('Error fetching checkins:', error);
            return res.status(500).json({ success: false, error: 'Internal server error' });
          }

          const publicRows = (data || []).map(publicCheckin);
          return res.status(200).json({
            success: true,
            checkins: publicRows,
            count: publicRows.length,
          });
        }

        // User check-in history (enriched with venue names)
        if (user_id) {
          // SECURITY: a user's check-in history is a physical location log.
          // Require a JWT and only serve it to the user themselves or to an
          // accepted friend (same friendships pattern as checkins/whos-here.js).
          const token = req.headers.authorization?.replace('Bearer ', '');
          if (!token) return res.status(401).json({ success: false, error: 'Auth required to view check-in history' });
          const { user: authUser, error: authErr } = await getServerUserWithFallback(req, getSupabase());
    const authData = { user: authUser };
          /* removed duplicate authUser */
          if (authErr || !authUser) return res.status(401).json({ success: false, error: 'Invalid token' });

          if (authUser.id !== user_id) {
            // user_id is interpolated into the PostgREST .or() filter below, so it
            // must be a plain UUID — anything else could reshape the filter.
            if (!/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(user_id)) {
              return res.status(400).json({ success: false, error: 'user_id must be a valid UUID' });
            }
            const { data: friendships } = await getSupabase()
              .from('friendships')
              .select('user_id, friend_id')
              .eq('status', 'accepted')
              .or(`and(user_id.eq.${authUser.id},friend_id.eq.${user_id}),and(user_id.eq.${user_id},friend_id.eq.${authUser.id})`)
              .limit(1);
            if (!friendships || friendships.length === 0) {
              return res.status(403).json({ success: false, error: 'Not authorized to view this user\'s check-ins' });
            }
          }

          let userQuery = getSupabase()
            .from('venue_checkins')
            .select('*')
            .eq('user_id', user_id);

          // `since` was documented/sent by callers but never applied — honor it.
          if (since) {
            const sinceDate = new Date(since);
            if (!isNaN(sinceDate.getTime())) {
              userQuery = userQuery.gte('created_at', sinceDate.toISOString());
            }
          }

          const { data, error } = await userQuery
            .order('created_at', { ascending: false })
            .limit(100);

          if (error) {
            console.warn('Error fetching user checkins:', error);
            return res.status(500).json({ success: false, error: 'Internal server error' });
          }

          // Enrich with venue names from poker_venues
          const enriched = await withVenueNames(getSupabase(), data || []);

          res.setHeader('Cache-Control', 'private, no-store');
          return res.status(200).json({ success: true, checkins: enriched });
        }

        return res.status(400).json({ success: false, error: 'venue_id, venue_ids, user_id or friend_ids is required' });
      }

      return res.status(405).json({ success: false, error: `Method ${req.method} not allowed` });
    } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      console.warn('Checkins API error:', err);
      return res.status(500).json({ success: false, error: 'Internal server error' });
    }

  } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
