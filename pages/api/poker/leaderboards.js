/**
 * Poker Leaderboards API
 *
 * GET /api/poker/leaderboards?type=<checkins|reviews|activity|overall>&period=<week|month|all>&limit=25
 *
 * Returns ranked players based on poker engagement metrics.
 */
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;


let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('poker/leaderboards');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

// Supabase caps a single response at the project max (1000 rows), so an
// unbounded select silently truncated the leaderboard input set. Page through
// with .range() (same approach events-calendar.js uses) up to a hard ceiling.
const PAGE_SIZE = 1000;
const MAX_PAGES = 20; // 20k rows ceiling — enough for the ranking window

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function fetchProfileMap(userIds) {
    const validIds = [...new Set((userIds || []).filter((id) => UUID_RE.test(String(id || ''))))];
    if (validIds.length === 0) return {};
    const { data: profiles } = await getSupabase()
        .from('profiles')
        .select('id, username, display_name, avatar_url')
        .in('id', validIds)
        .limit(100);
    const profileMap = {};
    (profiles || []).forEach(p => { profileMap[p.id] = p; });
    return profileMap;
}

// A public entry names the player (username, display name, avatar: the
// product) but never carries the account id. The answer is shared-cached for
// signed-out callers, so each entry gets an opaque key that is only unique
// inside this one response (security review WH-D7, 2026-12-10). A signed-in
// caller gets `is_viewer: true` on their own row instead of matching ids in
// the browser, and that answer is never shared-cached.
function publicEntry(profileMap, id, rank, viewerId) {
    const profile = profileMap[id];
    return {
        key: `r${rank}`,
        rank,
        user: profile
            ? { username: profile.username || null, display_name: profile.display_name || null, avatar_url: profile.avatar_url || null }
            : { username: 'Player' },
        ...(viewerId && viewerId === id ? { is_viewer: true } : {}),
    };
}

async function fetchAllRows(buildQuery) {
    let rows = [];
    let hadError = false;
    for (let page = 0; page < MAX_PAGES; page++) {
        const { data, error } = await buildQuery().range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);
        if (error) {
            console.warn('[leaderboards] paged fetch error:', error.message);
            hadError = true;
            break;
        }
        if (!data || data.length === 0) break;
        rows = rows.concat(data);
        if (data.length < PAGE_SIZE) break;
    }
    return { rows, hadError };
}

export default async function handler(req, res) {
  try {
    if (!applyRateLimit(req, res, LIMITS.read)) return;

      if (req.method !== 'GET') {
          return res.status(405).json({ error: 'Method not allowed' });
      }

      // Guard on the values getSupabase() ACTUALLY uses. This used to require
      // SUPABASE_SERVICE_ROLE_KEY at module scope with no fallback, so on any
      // deploy without it (previews, local dev) this one endpoint hard-failed
      // with an opaque 500 while every sibling route fell back to the anon key.
      if (!(supabaseUrl || process.env.NEXT_PUBLIC_SUPABASE_URL)
          || !(supabaseServiceKey || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)) {
          return res.status(500).json({ error: 'Server configuration error' });
      }

      const safeQ = (v) => v ? (Array.isArray(v) ? String(v[0]) : typeof v === 'object' ? null : String(v)) : v;
      const type = safeQ(req.query.type) || 'overall';
      const period = safeQ(req.query.period) || 'all';
      const limitRaw = safeQ(req.query.limit) || '25';
      const parsedMaxLimit = parseInt(limitRaw, 10);
      const maxLimit = Math.min(Math.max(Number.isFinite(parsedMaxLimit) && parsedMaxLimit > 0 ? parsedMaxLimit : 25, 1), 100);

      // Calculate date filter
      let dateFilter = null;
      const now = new Date();
      if (period === 'week') {
          dateFilter = new Date(now.getTime() - 7 * 86400000).toISOString();
      } else if (period === 'month') {
          dateFilter = new Date(now.getTime() - 30 * 86400000).toISOString();
      }
      
      // A caller who sends a token gets their own row marked; that answer is
      // private. A token that does not verify is treated as signed out.
      const hasAuthorization = typeof req.headers?.authorization === 'string'
          && req.headers.authorization.trim().length > 0;
      let viewerId = null;
      if (hasAuthorization) {
          try {
              const { user } = await getServerUserWithFallback(req, getSupabase());
              if (user?.id && UUID_RE.test(String(user.id))) viewerId = user.id;
          } catch (_authError) {
              viewerId = null;
          }
      }

      // Vercel Edge Caching: Serve stale while revalidating in the background.
      // Limits database hits to 1 per minute max across all users. Only the
      // signed-out answer, which marks nobody, is shared.
      res.setHeader('Cache-Control', hasAuthorization
          ? 'private, no-store'
          : 'public, s-maxage=60, stale-while-revalidate=120');

      try {
          // Keyed by user_id. The merge used to be `leaders.find(...)` inside a
          // forEach over every distinct user — O(n^2) on the aggregate path.
          const leaderMap = new Map();
          let anyFetchError = false;
          const bumpLeader = (id, field, count, weight) => {
              let entry = leaderMap.get(id);
              if (!entry) {
                  entry = { user_id: id, checkins: 0, reviews: 0, posts: 0, score: 0 };
                  leaderMap.set(id, entry);
              }
              entry[field] = count;
              entry.score += count * weight;
          };

          if (type === 'checkins' || type === 'overall') {
              const { rows: checkins, hadError } = await fetchAllRows(() => {
                  let q = getSupabase()
                      .from('venue_checkins')
                      .select('user_id, created_at')
                      .order('created_at', { ascending: false });
                  if (dateFilter) q = q.gte('created_at', dateFilter);
                  return q;
              });
              if (hadError) anyFetchError = true;

              const counts = {};
              (checkins || []).forEach(c => {
                  if (UUID_RE.test(String(c.user_id || ''))) {
                      counts[c.user_id] = (counts[c.user_id] || 0) + 1;
                  }
              });

              if (type === 'checkins') {
                  if (anyFetchError) res.setHeader('Cache-Control', 'private, no-store');
                  const sorted = Object.entries(counts || {}).sort((a, b) => b[1] - a[1]).slice(0, maxLimit);
                  const profileMap = await fetchProfileMap(sorted.map(([id]) => id));

                  return res.status(200).json({
                      type: 'checkins',
                      period,
                      leaders: sorted.map(([id, count], i) => ({
                          ...publicEntry(profileMap, id, i + 1, viewerId),
                          count,
                          metric: 'check-ins'
                      }))
                  });
              }

              // Store for overall
              Object.entries(counts || {}).forEach(([id, count]) => bumpLeader(id, 'checkins', count, 2));
          }

          if (type === 'reviews' || type === 'overall') {
              const { rows: reviews, hadError } = await fetchAllRows(() => {
                  let q = getSupabase()
                      .from('venue_reviews')
                      .select('user_id, created_at')
                      .order('created_at', { ascending: false });
                  if (dateFilter) q = q.gte('created_at', dateFilter);
                  return q;
              });
              if (hadError) anyFetchError = true;

              const counts = {};
              (reviews || []).forEach(r => {
                  if (UUID_RE.test(String(r.user_id || ''))) {
                      counts[r.user_id] = (counts[r.user_id] || 0) + 1;
                  }
              });

              if (type === 'reviews') {
                  if (anyFetchError) res.setHeader('Cache-Control', 'private, no-store');
                  const sorted = Object.entries(counts || {}).sort((a, b) => b[1] - a[1]).slice(0, maxLimit);
                  const profileMap = await fetchProfileMap(sorted.map(([id]) => id));

                  return res.status(200).json({
                      type: 'reviews',
                      period,
                      leaders: sorted.map(([id, count], i) => ({
                          ...publicEntry(profileMap, id, i + 1, viewerId),
                          count,
                          metric: 'reviews'
                      }))
                  });
              }

              Object.entries(counts || {}).forEach(([id, count]) => bumpLeader(id, 'reviews', count, 3));
          }

          if (type === 'activity' || type === 'overall') {
              const { rows: posts, hadError } = await fetchAllRows(() => {
                  let q = getSupabase()
                      .from('social_posts')
                      .select('author_id, created_at')
                      .not('is_deleted', 'is', true)
                      .not('is_flagged', 'is', true)
                      .or('visibility.is.null,visibility.eq.public')
                      .order('created_at', { ascending: false });
                  if (dateFilter) q = q.gte('created_at', dateFilter);
                  return q;
              });
              if (hadError) anyFetchError = true;

              const counts = {};
              (posts || []).forEach(p => {
                  if (UUID_RE.test(String(p.author_id || ''))) counts[p.author_id] = (counts[p.author_id] || 0) + 1;
              });

              if (type === 'activity') {
                  if (anyFetchError) res.setHeader('Cache-Control', 'private, no-store');
                  const sorted = Object.entries(counts || {}).sort((a, b) => b[1] - a[1]).slice(0, maxLimit);
                  const profileMap = await fetchProfileMap(sorted.map(([id]) => id));

                  return res.status(200).json({
                      type: 'activity',
                      period,
                      leaders: sorted.map(([id, count], i) => ({
                          ...publicEntry(profileMap, id, i + 1, viewerId),
                          count,
                          metric: 'posts'
                      }))
                  });
              }

              Object.entries(counts || {}).forEach(([id, count]) => bumpLeader(id, 'posts', count, 1));
          }

          // Overall - return combined scores
          if (anyFetchError) res.setHeader('Cache-Control', 'private, no-store');
          const leaders = Array.from(leaderMap.values());
          leaders.sort((a, b) => b.score - a.score);
          const topLeaders = leaders.slice(0, maxLimit);
          const profileMap = await fetchProfileMap(topLeaders.map(l => l.user_id));

          return res.status(200).json({
              type: 'overall',
              period,
              leaders: topLeaders.map((l, i) => ({
                  ...publicEntry(profileMap, l.user_id, i + 1, viewerId),
                  score: l.score,
                  checkins: l.checkins,
                  reviews: l.reviews,
                  posts: l.posts
              }))
          });

      } catch (error) {
          if (sendServiceKeyMissing(res, error)) return;
          console.warn('Leaderboard error:', error);
          return res.status(500).json({ error: 'Failed to load leaderboards' });
      }

  } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}

