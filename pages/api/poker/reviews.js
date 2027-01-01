import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS, durableRateLimitAllows } from '../../../src/lib/apiRateLimit';
import { isUuid } from '../../../src/lib/security/postgrestInput.mjs';
const { applyCors } = require('../../../src/lib/cors');
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { getGrokClient } from '../../../src/lib/grokClient';
import { moderateReviewText } from '../../../src/lib/ai/reviewModeration.mjs';
import { sendJsonWithEtag } from '../../../src/lib/poker-near-me/httpCache.mjs';

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('poker/reviews');
        _supabase = createClient(url, key);
    }
    return _supabase;
}



const CATEGORY_KEYS = ['dealers', 'atmosphere', 'food_drinks', 'waitlist_speed', 'game_selection'];
const CATEGORY_COLUMNS = CATEGORY_KEYS.map(k => k + '_rating');

// The review form caps its text box at 2000 characters.
export const REVIEW_TEXT_MAX = 2000;
export const REVIEWER_NAME_MAX = 80;
export const REVIEW_MODERATION_DAILY_MAX = 30;

export default async function handler(req, res) {
    if (!applyCors(req, res, { methods: 'GET, POST, PUT, PATCH, DELETE, OPTIONS', headers: 'Content-Type, x-user-id, Authorization' })) return;
try {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      if (!applyRateLimit(req, res, LIMITS.write)) return;
    }

    try {
      // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
      // POST — Create a review with 5-category ratings
      // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
      if (req.method === 'POST') {
        const token = req.headers.authorization?.replace('Bearer ', '');
        if (!token) return res.status(401).json({ success: false, error: 'Auth required for reviews' });
        const { user: authUser, error: authErr } = await getServerUserWithFallback(req, getSupabase());
    const authData = { user: authUser };
        /* removed duplicate authUser */
        if (authErr || !authUser) return res.status(401).json({ success: false, error: 'Invalid token' });

        const user_id = authUser.id;

        // Enforce moderation blocks
        const { data: profileCheck } = await getSupabase().from('profiles').select('can_review').eq('id', user_id).maybeSingle();
        if (profileCheck && profileCheck.can_review === false) {
           return res.status(403).json({ success: false, error: 'Your account has been restricted from leaving reviews due to community guideline violations.' });
        }

        const { venue_id, rating, review_text, reviewer_name, category_ratings } = req.body;

        if (!venue_id || !rating) {
          return res.status(400).json({ success: false, error: 'Missing required fields: venue_id, rating' });
        }

        const venueIdStr = String(venue_id).trim();
        if (!/^\d+$/.test(venueIdStr)) {
          res.setHeader('Cache-Control', 'private, no-store');
          return res.status(400).json({ success: false, error: 'venue_id must be a numeric venue ID' });
        }
        const ratingNum = parseInt(rating, 10);
        if (isNaN(ratingNum) || ratingNum < 1 || ratingNum > 5) {
          return res.status(400).json({ success: false, error: 'Rating must be an integer between 1 and 5' });
        }

        // The review text and the shown name are bounded before anything is
        // done with them (2026-12-10, WH-D6). Both used to be stored at any
        // length, and the text was sent whole to the moderation model. A
        // non-string value threw on .trim() and answered 500.
        if ((review_text !== undefined && review_text !== null && typeof review_text !== 'string')
          || (reviewer_name !== undefined && reviewer_name !== null && typeof reviewer_name !== 'string')) {
          return res.status(400).json({ success: false, error: 'review_text and reviewer_name must be text' });
        }
        const cleanReviewText = (review_text || '').trim();
        if (cleanReviewText.length > REVIEW_TEXT_MAX) {
          return res.status(400).json({ success: false, error: `Review text must be at most ${REVIEW_TEXT_MAX} characters` });
        }
        const cleanReviewerName = (reviewer_name || '')
          .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, REVIEWER_NAME_MAX);

        // Grok AI Auto-Triage Moderation (2026-12-10, W1-E: the shared helper
        // fences the review as untrusted data and passes only a clear PASS;
        // the durable per-account cap bounds the billed calls).
        let is_flagged = false;
        let flag_reason = null;

        if (cleanReviewText) {
           const moderationAllowed = await durableRateLimitAllows(getSupabase(), {
             key: `review-moderation-model:day:${user_id}`,
             max: REVIEW_MODERATION_DAILY_MAX,
             windowSeconds: 86400,
           });
           if (!moderationAllowed) {
             res.setHeader('Retry-After', '86400');
             return res.status(429).json({ success: false, error: 'Too many reviews today, please try again tomorrow' });
           }
           ({ is_flagged, flag_reason } = await moderateReviewText(process.env.XAI_API_KEY ? getGrokClient() : null, cleanReviewText));
        }

        // Check if user is a verified player — bankroll_sessions OR user_venue_checkins
        let is_verified_player = false;
        try {
          // bankroll_sessions has NO venue_id column — it stores `venue_name`.
          // The old `.eq('venue_id', venue_id)` returned PostgREST 42703 and the
          // error was discarded, so this primary verification path silently
          // never fired. Resolve the venue's name first, then match on it.
          const { data: venueRow, error: venueLookupErr } = await getSupabase()
            .from('poker_venues')
            .select('name')
            .eq('id', venue_id)
            .maybeSingle();
          if (venueLookupErr) {
            console.warn('[reviews] venue name lookup failed:', venueLookupErr.message);
          }
          const venueName = (venueRow?.name || '').trim();
          if (venueName) {
            // Escape only the LIKE wildcards (same as live-tables.js). Commas
            // and parens are literal inside a plain `column=ilike.value` filter —
            // rewriting them to spaces made the pattern stop matching the stored
            // name for every venue with a comma or paren in it ("Horseshoe
            // Casino, Baltimore", "Golden Nugget (Las Vegas)"), which silently
            // re-broke the exact path this block exists to fix.
            const namePattern = venueName.replace(/[%_]/g, '\\$&');
            const { data: sessions, error: sessionsErr } = await getSupabase()
              .from('bankroll_sessions')
              .select('id')
              .eq('user_id', user_id)
              .ilike('venue_name', namePattern)
              .limit(1);
            if (sessionsErr) {
              console.warn('[reviews] bankroll_sessions verification query failed:', sessionsErr.message);
            }
            is_verified_player = !!(sessions && sessions.length > 0);
          }
        } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }

        // Fallback: check venue check-ins if bankroll didn't match
        if (!is_verified_player) {
          try {
            const { data: checkins } = await getSupabase()
              .from('user_venue_checkins')
              .select('id')
              .eq('user_id', user_id)
              .eq('venue_id', venueIdStr)
              .limit(1);
            is_verified_player = checkins && checkins.length > 0;
          } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }
        }

        // Also check venue_checkins (the social check-in table)
        if (!is_verified_player) {
          try {
            const { data: socialCheckins } = await getSupabase()
              .from('venue_checkins')
              .select('id')
              .eq('user_id', user_id)
              .eq('venue_id', venueIdStr)
              .limit(1);
            is_verified_player = socialCheckins && socialCheckins.length > 0;
          } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }
        }

        // Build insert payload
        const insertPayload = {
          venue_id: venueIdStr,
          user_id,
          rating: ratingNum,
          review_text: cleanReviewText || null,
          reviewer_name: cleanReviewerName || 'Anonymous',
          is_verified_player,
          helpful_count: 0,
          unhelpful_count: 0,
          is_flagged,
          flag_reason,
          created_at: new Date().toISOString(),
        };

        // Persist category ratings as first-class columns
        if (category_ratings && typeof category_ratings === 'object') {
          for (const key of CATEGORY_KEYS) {
            const val = category_ratings[key];
            if (Number.isInteger(val) && val >= 1 && val <= 5) {
              insertPayload[key + '_rating'] = val;
            }
          }
        }

        // Also store in metadata for backward compat
        const metadata = {};
        if (category_ratings && typeof category_ratings === 'object') {
          for (const [key, val] of Object.entries(category_ratings || {})) {
            if (Number.isInteger(val) && val >= 1 && val <= 5) {
              metadata[key + '_rating'] = val;
            }
          }
        }
        if (is_verified_player) metadata.verified_player = true;
        if (Object.keys(metadata || {}).length > 0) insertPayload.metadata = metadata;

        const { data, error } = await getSupabase()
          .from('venue_reviews')
          .insert(insertPayload)
          .select()
          .maybeSingle();

        if (error) {
          console.warn('Error creating review:', error);
          return res.status(500).json({ success: false, error: 'Internal server error' });
        }

        // Recalculate venue trust_score from review average
        try {
          const { error: trustScoreErr } = await getSupabase().rpc('recalculate_venue_trust_score', { p_venue_id: venueIdStr });
          if (trustScoreErr) throw trustScoreErr;
        } catch (rpcErr) {
          console.warn('[Reviews] trust_score recalc failed (non-fatal):', rpcErr.message);
        }

        return res.status(201).json({ success: true, review: data, held: is_flagged });
      }

      // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
      // GET — Fetch reviews with category averages + sorting
      // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
      if (req.method === 'GET') {
        const safeQ = (v) => v ? (Array.isArray(v) ? String(v[0]) : typeof v === 'object' ? null : String(v)) : v;
        const venue_id = safeQ(req.query.venue_id);
        const venue_ids = safeQ(req.query.venue_ids);
        const stats_only = safeQ(req.query.stats_only);
        const limit = safeQ(req.query.limit) || '20';
        const offset = safeQ(req.query.offset) || '0';
        const sort = safeQ(req.query.sort) || 'newest';

        // --- Bulk stats endpoint for venue cards ---
        if (stats_only === 'true' && (venue_ids || !venue_id)) {
          // This endpoint aggregates the integer poker_venues foreign key.
          // Discovery also contains synthetic social-page ids (`sp-*`), so
          // reject them at the API boundary even if a caller forgets to filter.
          // With no ids it answers for every reviewed room in one response.
          const ids = venue_ids
            ? venue_ids
              .split(',')
              .map(v => v.trim())
              .filter(v => /^\d+$/.test(v))
              .slice(0, 50)
            : null;
          if (ids && ids.length === 0) {
            res.setHeader('Cache-Control', 'public, s-maxage=120, stale-while-revalidate=600');
            return res.status(200).json({ success: true, stats: {} });
          }

          // PostgREST caps a single response at the project max (1000 rows), and
          // this query had no .limit()/.range() at all — so once a busy set of
          // venues held more than 1000 reviews between them the card ratings on
          // the Poker Near Me grid became an arbitrary partial average. Page
          // through instead of taking whatever the first response happened to
          // contain.
          const PAGE = 1000;
          const MAX_PAGES = 20; // 20,000 reviews across the 50 requested venues
          let allRatings = [];
          let rErr = null;
          for (let page = 0; page < MAX_PAGES; page++) {
            let ratingQuery = getSupabase()
              .from('venue_reviews')
              .select('venue_id, rating');
            // in-list: bounded to 50 ids above
            if (ids) ratingQuery = ratingQuery.in('venue_id', ids);
            const { data: ratingPage, error: pageErr } = await ratingQuery
              // Moderation: AI-flagged reviews must not count toward public ratings
              .or('is_flagged.is.null,is_flagged.eq.false')
              .order('id', { ascending: true })
              .range(page * PAGE, (page + 1) * PAGE - 1);
            if (pageErr) { rErr = pageErr; break; }
            if (!ratingPage || ratingPage.length === 0) break;
            allRatings = allRatings.concat(ratingPage);
            if (ratingPage.length < PAGE) break;
          }

          if (rErr) {
            console.warn('Error fetching bulk stats:', rErr);
            return res.status(500).json({ success: false, error: 'Internal server error' });
          }

          const stats = {};
          for (const id of ids || []) stats[id] = { avg_rating: 0, total_reviews: 0 };
          if (allRatings) {
            const buckets = {};
            for (const r of allRatings) {
              if (!buckets[r.venue_id]) buckets[r.venue_id] = [];
              buckets[r.venue_id].push(r.rating);
            }
            for (const [vid, ratings] of Object.entries(buckets || {})) {
              stats[vid] = {
                avg_rating: parseFloat((ratings.reduce((s, r) => s + r, 0) / ratings.length).toFixed(2)),
                total_reviews: ratings.length,
              };
            }
          }

          res.setHeader('Cache-Control', 'public, s-maxage=120, stale-while-revalidate=600');
          return res.status(200).json({ success: true, stats });
        }

        if (!venue_id) {
          return res.status(400).json({ success: false, error: 'venue_id is required' });
        }

        const venueIdStr = String(venue_id).trim();
        if (!/^\d+$/.test(venueIdStr)) {
          res.setHeader('Cache-Control', 'private, no-store');
          return res.status(400).json({ success: false, error: 'venue_id must be a numeric venue ID' });
        }
        const limitNum = Math.min(parseInt(limit, 10) || 20, 100);
        const offsetNum = parseInt(offset, 10) || 0;

        // ── STATS: computed over EVERY review, not the first 200 ─────────────
        // The old code pulled 200 full rows, reported `total_reviews =
        // reviews.length` and averaged those 200 — so a venue with 500 reviews
        // permanently displayed "200 reviews" with a stale average, and
        // offset > 200 returned an empty page. Stats now page over the
        // lightweight rating columns only, and the review list is paginated
        // separately in SQL.
        const STAT_PAGE = 1000;
        const STAT_MAX_PAGES = 20;
        let statRows = [];
        for (let page = 0; page < STAT_MAX_PAGES; page++) {
          const { data: statPage, error: statErr } = await getSupabase()
            .from('venue_reviews')
            .select('rating, is_verified_player, dealers_rating, atmosphere_rating, food_drinks_rating, waitlist_speed_rating, game_selection_rating')
            .eq('venue_id', venueIdStr)
            // Moderation: hide AI-flagged reviews from the public feed. Older rows
            // predating the moderation columns have is_flagged NULL, so keep those.
            .or('is_flagged.is.null,is_flagged.eq.false')
            .order('id', { ascending: true })
            .range(page * STAT_PAGE, (page + 1) * STAT_PAGE - 1);
          if (statErr) {
            console.warn('Error fetching review stats:', statErr);
            return res.status(500).json({ success: false, error: 'Internal server error' });
          }
          if (!statPage || statPage.length === 0) break;
          statRows = statRows.concat(statPage);
          if (statPage.length < STAT_PAGE) break;
        }

        // Exact total straight from Postgres, so it stays right even past the
        // stat-paging ceiling.
        let total_reviews = statRows.length;
        try {
          const { count: exactCount } = await getSupabase()
            .from('venue_reviews')
            .select('id', { count: 'exact', head: true })
            .eq('venue_id', venueIdStr)
            .or('is_flagged.is.null,is_flagged.eq.false');
          if (typeof exactCount === 'number') total_reviews = exactCount;
        } catch (countErr) {
          console.warn('[Reviews] exact count failed (non-fatal):', countErr?.message || countErr);
        }

        const avg_rating = statRows.length > 0
          ? parseFloat((statRows.reduce((sum, r) => sum + r.rating, 0) / statRows.length).toFixed(2))
          : 0;

        // Rating distribution
        const rating_distribution = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
        statRows.forEach((r) => {
          rating_distribution[r.rating] = (rating_distribution[r.rating] || 0) + 1;
        });

        // Category averages
        const category_averages = {};
        for (const col of CATEGORY_COLUMNS) {
          const vals = statRows.map(r => r[col]).filter(v => v != null && v >= 1 && v <= 5);
          category_averages[col.replace('_rating', '')] = vals.length > 0
            ? parseFloat((vals.reduce((s, v) => s + v, 0) / vals.length).toFixed(2))
            : null;
        }

        // Verified count
        const verified_count = statRows.filter(r => r.is_verified_player).length;

        // ── LIST: sorted and paged in SQL ────────────────────────────────────
        let listQuery = getSupabase()
          .from('venue_reviews')
          .select('id, user_id, venue_id, rating, review_text, reviewer_name, is_verified_player, helpful_count, unhelpful_count, dealers_rating, atmosphere_rating, food_drinks_rating, waitlist_speed_rating, game_selection_rating, created_at, metadata')
          .eq('venue_id', venueIdStr)
          .or('is_flagged.is.null,is_flagged.eq.false');

        switch (sort) {
          case 'highest':
            listQuery = listQuery.order('rating', { ascending: false }).order('created_at', { ascending: false });
            break;
          case 'lowest':
            listQuery = listQuery.order('rating', { ascending: true }).order('created_at', { ascending: false });
            break;
          case 'helpful':
            listQuery = listQuery.order('helpful_count', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false });
            break;
          case 'verified':
            listQuery = listQuery.eq('is_verified_player', true).order('created_at', { ascending: false });
            break;
          case 'newest':
          default:
            listQuery = listQuery.order('created_at', { ascending: false });
            break;
        }

        const { data: listRows, error: reviewError } = await listQuery
          .range(offsetNum, offsetNum + limitNum - 1);

        if (reviewError) {
          console.warn('Error fetching reviews:', reviewError);
          return res.status(500).json({ success: false, error: 'Internal server error' });
        }

        const paginatedReviews = listRows || [];

        // Fetch reviewer profiles (batch)
        const userIds = [...new Set(paginatedReviews.map(r => r.user_id).filter(Boolean))];
        let profileMap = {};
        if (userIds.length > 0) {
          try {
            const { data: profiles } = await getSupabase()
              .from('profiles')
              .select('id, username, avatar_url, display_name')
              .in('id', userIds);
            if (profiles) {
              for (const p of profiles) profileMap[p.id] = p;
            }
          } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }
        }

        // Attach profile to each review
        const enrichedReviews = paginatedReviews.map(r => ({
          ...r,
          profile: profileMap[r.user_id] || null,
        }));

        return sendJsonWithEtag(
          req,
          res,
          {
            success: true,
            reviews: enrichedReviews,
            avg_rating,
            total_reviews,
            rating_distribution,
            category_averages,
            verified_count,
          },
          {
            prefix: 'rev',
            cacheControl: 'public, s-maxage=120, stale-while-revalidate=600',
          },
        );
      }

      // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
      // DELETE — Remove own review
      // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
      if (req.method === 'DELETE') {
        const token = req.headers.authorization?.replace('Bearer ', '');
        if (!token) return res.status(401).json({ success: false, error: 'Auth required for delete' });
        const { user: authUser, error: authErr } = await getServerUserWithFallback(req, getSupabase());
    const authData = { user: authUser };
        /* removed duplicate authUser */
        if (authErr || !authUser) return res.status(401).json({ success: false, error: 'Invalid token' });

        const safeQ2 = (v) => Array.isArray(v) ? v[0] : v;
        const review_id = safeQ2(req.query.review_id);
        const delVenueId = safeQ2(req.query.venue_id);
        const user_id = authUser.id;

        if (!review_id) {
          return res.status(400).json({ success: false, error: 'review_id is required' });
        }

        const { data, error } = await getSupabase()
          .from('venue_reviews')
          .delete()
          .eq('id', review_id)
          .eq('user_id', user_id)
          .select();

        if (error) {
          console.warn('Error deleting review:', error);
          return res.status(500).json({ success: false, error: 'Internal server error' });
        }

        if (!data || data.length === 0) {
          return res.status(404).json({ success: false, error: 'Review not found or not owned by user' });
        }

        // Recalculate trust score after deletion. RPC errors don't throw —
        // capture explicitly so a real failure logs instead of leaving the
        // venue trust_score stale.
        const deletedVenueId = delVenueId || data[0]?.venue_id;
        if (deletedVenueId) {
          try {
            const { error: trustErr } = await getSupabase().rpc('recalculate_venue_trust_score', { p_venue_id: String(deletedVenueId) });
            if (trustErr) {
              console.warn('[Reviews DELETE] trust_score recalc RPC error (score stale):', trustErr?.message || trustErr);
            }
          } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }
        }

        return res.status(200).json({ success: true, deleted: data[0] });
      }

      // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
      // PATCH — Helpful / Unhelpful voting
      // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
      if (req.method === 'PATCH') {
        // SECURITY: a vote used to be accepted from review_id + action alone, so
        // any script could inflate helpful_count and own the "Most Helpful" sort.
        // Require a real, server-verified Supabase JWT. Deliberately NOT the
        // header-fallback helper: x-user-id (and anything else the client sends)
        // is client-controlled and is not proof of identity for a write like this.
        const token = req.headers.authorization?.replace('Bearer ', '');
        if (!token) return res.status(401).json({ success: false, error: 'Auth required to vote' });
        const { data: authData, error: authErr } = await getSupabase().auth.getUser(token);
        const authUser = authData?.user;
        if (authErr || !authUser) return res.status(401).json({ success: false, error: 'Invalid token' });

        // One account, one review: one counted vote a day (2026-12-10, WH-D6).
        // A true one-vote-ever rule needs a review_votes(user_id, review_id)
        // table with a unique key; venue_reviews has no such table (the
        // commander_venue_review_helpful table belongs to a different reviews
        // table by foreign key). Until that schema exists the durable counter
        // is the record of "this account already voted on this review today":
        // a repeat is answered as success with the stored count and changes
        // nothing, so the button is idempotent for the page.
        const { review_id, action } = req.body || {};
        if (!isUuid(review_id) || !['helpful', 'unhelpful'].includes(action)) {
          return res.status(400).json({ success: false, error: 'review_id and action ("helpful" or "unhelpful") required' });
        }

        const column = action === 'helpful' ? 'helpful_count' : 'unhelpful_count';

        // Users cannot vote on their own review.
        const { data: reviewRow, error: fetchErr } = await getSupabase()
          .from('venue_reviews')
          .select('id, user_id, helpful_count, unhelpful_count')
          .eq('id', review_id)
          .maybeSingle();

        if (fetchErr || !reviewRow) {
          return res.status(404).json({ success: false, error: 'Review not found' });
        }
        if (reviewRow.user_id && String(reviewRow.user_id) === String(authUser.id)) {
          return res.status(403).json({ success: false, error: 'You cannot vote on your own review' });
        }

        const firstVoteToday = await durableRateLimitAllows(getSupabase(), {
          key: `venue-review-vote:${review_id}:${authUser.id}`,
          max: 1,
          windowSeconds: 86400,
        });
        if (!firstVoteToday) {
          return res.status(200).json({ success: true, already_voted: true, [column]: reviewRow[column] || 0 });
        }

        // Compare-and-set increment: the plain read-then-write lost concurrent votes.
        // Retry a few times if another vote landed between our read and write.
        let current = reviewRow[column] || 0;
        let updatedRows = null;
        for (let attempt = 0; attempt < 3; attempt++) {
          const { data: updated, error: updateErr } = await getSupabase()
            .from('venue_reviews')
            .update({ [column]: current + 1 })
            .eq('id', review_id)
            .eq(column, current)
            .select(`id, ${column}`);

          if (updateErr) {
            console.warn(`Error updating ${action} count:`, updateErr);
            return res.status(500).json({ success: false, error: 'Internal server error' });
          }

          if (updated && updated.length > 0) {
            updatedRows = updated;
            break;
          }

          // Row changed underneath us — re-read and retry
          const { data: fresh } = await getSupabase()
            .from('venue_reviews')
            .select(`id, ${column}`)
            .eq('id', review_id)
            .maybeSingle();
          if (!fresh) return res.status(404).json({ success: false, error: 'Review not found' });
          current = fresh[column] || 0;
        }

        if (!updatedRows) {
          return res.status(409).json({ success: false, error: 'Vote conflicted, please retry' });
        }

        return res.status(200).json({ success: true, [column]: updatedRows[0][column] });
      }

      return res.status(405).json({ success: false, error: `Method ${req.method} not allowed` });
    } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      console.warn('Reviews API error:', err);
      return res.status(500).json({ success: false, error: 'Internal server error' });
    }

  } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
