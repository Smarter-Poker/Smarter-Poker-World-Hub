/**
 * /api/venues/* — Hono catch-all router (Phase 4.4 module #2, 2026-04-27)
 *
 * Consolidates 3 previously-separate handlers (checkin/record-geofence/reviews)
 * under a single Hono app. Same pattern as /api/calls/[...slug].js (Phase 4.4
 * pilot) — auth + rate-limit middleware moved out of per-route boilerplate.
 *
 * Routes (mounted at /api/venues):
 *   POST /checkin           — record a venue checkin (12h dedup window)
 *   POST /record-geofence   — geofence ping → push notification (12h cooldown)
 *   POST /reviews           — submit review (requires checkin); the venue_review
 *                             reward is paid by award_diamonds_v2 (catalog amount)
 *
 * Replaces:
 *   pages/api/venues/checkin.js          (64 LOC)
 *   pages/api/venues/record-geofence.js  (68 LOC)
 *   pages/api/venues/reviews.js          (110 LOC)
 *   = 242 LOC of boilerplate, now ~190 LOC with shared middleware.
 *
 * Auth pattern note (vs calls/* pilot):
 *   These handlers use `getServerUserWithFallback(req, supabase)` instead of
 *   direct `getServerUserWithFallback(req, supabase)`. The fallback path does local HMAC
 *   verify before falling back to GoTrue network call, matching the post-4.1d
 *   ESM-clean pattern.
 */

import { Hono } from 'hono';
import {
  requireServiceRoleKey,
  isServiceKeyMissing,
  sendServiceKeyMissing,
  SERVICE_ROLE_KEY_MISSING,
} from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
// NOT src/lib/pushAlerts -- its sendPushNotification is a client-side stub
// (`export const sendPushNotification = async () => {}`), so this geofence
// check-in prompt was silently discarded: no outbox row, no log, no error.
// notify() fires the in-app bell and the web push together.
import { notifyVenueAlert } from '../../../src/lib/notify';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { getGrokClient } from '../../../src/lib/grokClient';
import { moderateReviewText, REVIEW_MODERATION_MAX as REVIEW_BODY_MAX } from '../../../src/lib/ai/reviewModeration.mjs';
import { safeAward } from '../../../src/lib/rewards/awardGuard';
const { getServerUserWithFallback } = require('../../../src/lib/serverAuth');

// ─── Helpers ──────────────────────────────────────────────────────────────
const safeBody = (v) => {
  if (Array.isArray(v)) return typeof v[0] === 'object' ? null : v[0];
  if (typeof v === 'string' || typeof v === 'number') return v;
  return v !== undefined ? String(v) : null;
};

// ─── Anti-farming constants ───────────────────────────────────────────────
// POST /checkin used to accept any venue_id from the client with no proof of
// presence, and POST /reviews awarded 50 diamonds for any check-in row. With
// ~3,000 venues in the directory a script could check in to each and post a
// one-character review, minting 150,000 diamonds — twice a day, because the
// dedup window is 12h per venue.
const CHECKIN_MAX_DISTANCE_M = 1000;   // generous vs the 200-500m geofence radii
// The review reward is the catalog's `venue_review` action, paid by
// award_diamonds_v2 (2026-12-10, route audit WH-D4). Until then this route paid
// a fixed 50 through the legacy balance function with NO reference id: outside
// the per-action limit, the once-per-venue rule and the daily and monthly
// caps, twice the catalog amount, up to three times a day, for a flagged
// review too, and on top of what /api/rewards/venue-review pays for the same
// review. The amount and every cap now live in one place.
const REVIEW_ACTION_KEY = 'venue_review';

/** Haversine distance in metres. */
function distanceMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Parse a body coordinate into a finite number in range, or null. */
function parseCoord(value, max) {
  const n = parseFloat(value);
  if (!Number.isFinite(n) || n < -max || n > max) return null;
  return n;
}

// ─── Hono app ─────────────────────────────────────────────────────────────
const app = new Hono().basePath('/api/venues');

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
    const key = requireServiceRoleKey('venues/[...slug]');
    _supabase = createClient(url, key);
  }
  return _supabase;
}

// Shared middleware: rate-limit + auth (all venues routes are POST writes)
app.use('*', async (c, next) => {
  // c.env is populated by the Node adapter at the bottom of this file — hono/vercel
  // does NOT pass the Node req/res through on its own, which used to leave both
  // undefined (rate limiting skipped, auth header unreadable -> permanent 401).
  const req = c.env?.req;
  const res = c.env?.res;

  if (!req) {
    console.warn('[venues] missing Node request in Hono env - cannot authenticate');
    return c.json({ success: false, error: 'Authorization required' }, 401);
  }

  if (res && !applyRateLimit(req, res, LIMITS.write)) {
    return c.body(null, 429);
  }

  try {
    const supabase = getSupabase();
    const { user: localUser } = await getServerUserWithFallback(req, supabase);
    if (!localUser) {
      return c.json({ success: false, error: 'Authorization required' }, 401);
    }
    c.set('user', localUser);
    c.set('supabase', supabase);
    await next();
  } catch (err) {
    if (isServiceKeyMissing(err)) {
      return c.json(
        { success: false, error: 'Service Temporarily Unavailable', code: SERVICE_ROLE_KEY_MISSING },
        503,
        { 'Retry-After': '60', 'Cache-Control': 'no-store' }
      );
    }
    console.warn('[venues] auth error:', err);
    return c.json({ success: false, error: 'Authorization required' }, 401);
  }
});

// ─── Routes ───────────────────────────────────────────────────────────────

// POST /api/venues/checkin
app.post('/checkin', async (c) => {
  const user = c.get('user');
  const supabase = c.get('supabase');
  const userId = user.id;

  const body = await c.req.json().catch(() => ({}));
  const venue_id = safeBody(body.venue_id);
  if (!venue_id) {
    return c.json({ success: false, error: 'venue_id required' }, 400);
  }

  const userLat = parseCoord(safeBody(body.lat ?? body.latitude), 90);
  const userLng = parseCoord(safeBody(body.lng ?? body.longitude), 180);

  try {
    // ── Proof of presence ────────────────────────────────────────────────
    // A check-in row is what unlocks the 50-diamond review reward, so it must
    // not be assertable from anywhere in the world. When the venue has
    // coordinates on file the caller has to be near them; when it does not
    // there is nothing to verify against and the check-in is allowed through.
    let locationVerified = false;
    const venueIdNumForGeo = parseInt(venue_id, 10);
    if (!isNaN(venueIdNumForGeo) && venueIdNumForGeo > 0) {
      const { data: venueGeo } = await supabase
        .from('poker_venues')
        .select('id, latitude, longitude')
        .eq('id', venueIdNumForGeo)
        .maybeSingle();

      const vLat = venueGeo ? parseCoord(venueGeo.latitude, 90) : null;
      const vLng = venueGeo ? parseCoord(venueGeo.longitude, 180) : null;

      if (vLat != null && vLng != null) {
        if (userLat == null || userLng == null) {
          return c.json({
            success: false,
            error: 'Location required to check in to this venue.',
            code: 'LOCATION_REQUIRED',
          }, 400);
        }
        const metres = distanceMeters(userLat, userLng, vLat, vLng);
        if (metres > CHECKIN_MAX_DISTANCE_M) {
          return c.json({
            success: false,
            error: 'You must be at the venue to check in.',
            code: 'TOO_FAR',
          }, 403);
        }
        locationVerified = true;
      }
    }

    const { data: recentCheckin } = await supabase
      .from('user_venue_checkins')
      .select('id, checkin_time')
      .eq('user_id', userId)
      .eq('venue_id', venue_id)
      .gte('checkin_time', new Date(Date.now() - 12 * 60 * 60 * 1000).toISOString())
      .order('checkin_time', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (recentCheckin) {
      return c.json({ success: true, message: 'Already checked in recently', checkin_id: recentCheckin.id });
    }

    const { data: newCheckin, error } = await supabase
      .from('user_venue_checkins')
      .insert({
        user_id: userId,
        venue_id: venue_id,
        checkin_time: new Date().toISOString(),
      })
      .select()
      .maybeSingle();

    if (error) {
      console.warn('[Checkin API] Insert error:', error);
      return c.json({ success: false, error: 'Failed to record checkin' }, 500);
    }

    return c.json({ success: true, checkin_id: newCheckin.id, location_verified: locationVerified });
  } catch (err) {
    console.warn('[venues/checkin] Error:', err);
    return c.json({ success: false, error: 'Internal server error' }, 500);
  }
});

// POST /api/venues/record-geofence
const GEOFENCE_COOLDOWN_MS = 12 * 60 * 60 * 1000;

app.post('/record-geofence', async (c) => {
  const user = c.get('user');
  const supabase = c.get('supabase');
  const userId = user.id;

  const body = await c.req.json().catch(() => ({}));
  const venue_id = safeBody(body.venue_id);
  const venue_name = safeBody(body.venue_name);
  if (!venue_id) {
    return c.json({ success: false, error: 'venue_id required' }, 400);
  }

  try {
    const { data: recentCheckin } = await supabase
      .from('user_venue_checkins')
      .select('checkin_time')
      .eq('user_id', userId)
      .eq('venue_id', venue_id)
      .gte('checkin_time', new Date(Date.now() - GEOFENCE_COOLDOWN_MS).toISOString())
      .order('checkin_time', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (recentCheckin) {
      return c.json({ success: true, status: 'cooldown', msg: 'Cooldown period active' });
    }

    try {
      await notifyVenueAlert(
        supabase,
        userId,
        'At the poker table?',
        `Are you currently at ${venue_name || 'a saved venue'}? Tap to check in!`,
        `/hub/venues/${venue_id}`
      );
    } catch (pushErr) {
      console.warn('[Record Geofence] Failed to send push:', pushErr);
    }

    return c.json({ success: true, message: 'Geofence ping recorded, push sent if opted in' });
  } catch (err) {
    console.warn('[venues/record-geofence] Error:', err);
    return c.json({ success: false, error: 'Internal server error' }, 500);
  }
});

// POST /api/venues/reviews
app.post('/reviews', async (c) => {
  const user = c.get('user');
  const userId = user.id;

  const body = await c.req.json().catch(() => ({}));
  const venue_id = safeBody(body.venueId);
  const rating = safeBody(body.rating);
  const title = safeBody(body.title);
  const text = safeBody(body.body);
  if (!venue_id || !rating) {
    return c.json({ success: false, error: 'venueId and rating required' }, 400);
  }

  try {
    // Use service-role client for diamond updating (RLS bypass)
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey = requireServiceRoleKey('venues/reviews');
    const { createClient: createSupClient } = require('@supabase/supabase-js');
    const adminSupabase = createSupClient(supabaseUrl, supabaseKey);

    const { data: checkin, error: checkinErr } = await adminSupabase
      .from('user_venue_checkins')
      .select('id, review_completed')
      .eq('user_id', userId)
      .eq('venue_id', venue_id)
      .eq('review_completed', false)
      .order('checkin_time', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (checkinErr || !checkin) {
      // Message matches what is actually enforced: one review per check-in.
      return c.json({ success: false, error: 'You must check in to this venue before reviewing it.' }, 403);
    }

    // venue_reviews has review_text / reviewer_name — there is no title or text
    // column, so the old insert failed with 42703 and the review was never stored.
    // Any client-supplied title is folded into the review body instead.
    const reviewBody = [title, text].filter(v => v && String(v).trim()).join('\n\n').trim();
    // Bounded like /api/poker/reviews (2026-12-10, W1-E): it was stored and
    // sent to the moderation model at any length.
    if (reviewBody.length > REVIEW_BODY_MAX) {
      return c.json({ success: false, error: `Review must be at most ${REVIEW_BODY_MAX} characters` }, 400);
    }

    let reviewerName = 'Anonymous';
    try {
      const { data: reviewerProfile } = await adminSupabase
        .from('profiles')
        .select('username, display_name')
        .eq('id', userId)
        .maybeSingle();
      reviewerName = reviewerProfile?.display_name || reviewerProfile?.username || 'Anonymous';
    } catch (_profileErr) { /* keep Anonymous */ }

    const ratingNum = parseInt(rating, 10);
    if (isNaN(ratingNum) || ratingNum < 1 || ratingNum > 5) {
      return c.json({ success: false, error: 'rating must be an integer between 1 and 5' }, 400);
    }

    // Same Grok auto-triage /api/poker/reviews applies, through the same
    // helper (2026-12-10, W1-E: the review is fenced as untrusted data and
    // only a clear PASS passes). Reviews written on this path used to bypass
    // moderation and the is_flagged column entirely, so a farmed 5-star
    // review landed straight in the public feed.
    let is_flagged = false;
    let flag_reason = null;
    if (reviewBody) {
      ({ is_flagged, flag_reason } = await moderateReviewText(process.env.XAI_API_KEY ? getGrokClient() : null, reviewBody));
    }

    const { data: savedReview, error: reviewErr } = await adminSupabase
      .from('venue_reviews')
      .insert({
        user_id: userId,
        venue_id: String(venue_id),
        rating: ratingNum,
        review_text: reviewBody || null,
        reviewer_name: reviewerName,
        // This path always has a check-in behind it, and that check-in is now
        // proximity-verified when the venue has coordinates.
        is_verified_player: true,
        is_flagged,
        flag_reason,
        created_at: new Date().toISOString(),
      })
      .select('id')
      .maybeSingle();

    if (reviewErr) {
      console.warn('[Venue Reviews] Insert error:', reviewErr);
      return c.json({ success: false, error: 'Failed to insert review' }, 500);
    }

    // Keep the venue's trust_score in step with the review average, exactly as
    // /api/poker/reviews does. Omitting it here let this path move the public
    // rating without ever recomputing the score built from it.
    try {
      const { error: trustScoreErr } = await adminSupabase.rpc('recalculate_venue_trust_score', { p_venue_id: String(venue_id) });
      if (trustScoreErr) throw trustScoreErr;
    } catch (rpcErr) {
      console.warn('[Venue Reviews] trust_score recalc failed (non-fatal):', rpcErr?.message || rpcErr);
    }

    await adminSupabase
      .from('user_venue_checkins')
      .update({ review_completed: true })
      .eq('id', checkin.id);

    // Venue names live in poker_venues (there is no `venues` table).
    let venueName = 'Venue';
    // The reward is for reviewing a room in the directory. The id comes from
    // the caller, and /checkin can only prove presence at a listed room, so an
    // id that is not one (an invented id, where the check-in column accepts
    // it) used to earn the award once per invented id. The id must be the
    // room's own number, written as that number and nothing else.
    let listedRoom = false;
    const venueIdNum = parseInt(venue_id, 10);
    if (!isNaN(venueIdNum) && venueIdNum > 0 && String(venueIdNum) === String(venue_id).trim()) {
      const { data: venueRow } = await adminSupabase
        .from('poker_venues')
        .select('id, name')
        .eq('id', venueIdNum)
        .maybeSingle();
      if (venueRow) listedRoom = true;
      if (venueRow?.name) venueName = venueRow.name;
    }

    // A review the moderation step flagged is saved for review and earns
    // nothing, as on /api/rewards/venue-review.
    if (is_flagged || !listedRoom) {
      return c.json({ success: true, message: is_flagged ? 'Review saved. It shows once it has been checked.' : 'Review saved.', held: is_flagged, diamonds_awarded: 0 });
    }

    // The reward. award_diamonds_v2 owns the amount, the per-day limit, the
    // daily and monthly caps and the ledger row. The reference id is the one
    // /api/rewards/venue-review uses, so a venue pays one account once, through
    // whichever door asks first. The review itself is always saved: a refused
    // or failed award never blocks a genuine reviewer from writing.
    const venueKey = String(venue_id);
    const award = await safeAward(adminSupabase, {
      p_user_id: userId,
      p_action_key: REVIEW_ACTION_KEY,
      p_reference_id: `${REVIEW_ACTION_KEY}_${userId}_${venueKey}`,
      p_target_id: venueKey,
      p_metadata: {
        venue_id: venueKey,
        venue_name: venueName,
        review_id: savedReview?.id || null,
        verified_by: 'venue_check_in',
      },
    });

    if (!award.ok) {
      // Non-fatal: the review is already saved. Log so the award can be reconciled.
      console.warn('[Venue Reviews] Diamond award failed (review saved):', award.error?.message || award.error);
      return c.json({ success: true, message: 'Review saved. Diamond award pending.', diamonds_awarded: 0 });
    }

    const awarded = award.data?.success === true ? Number(award.data.awarded || 0) : 0;
    if (awarded > 0) {
      return c.json({ success: true, message: `Review saved, ${awarded} diamonds awarded!`, diamonds_awarded: awarded });
    }
    return c.json({
      success: true,
      message: 'Review saved.',
      diamonds_awarded: 0,
      reason: award.data?.reason || 'not_awarded',
    });
  } catch (err) {
    if (isServiceKeyMissing(err)) {
      return c.json(
        { success: false, error: 'Service Temporarily Unavailable', code: SERVICE_ROLE_KEY_MISSING },
        503,
        { 'Retry-After': '60', 'Cache-Control': 'no-store' }
      );
    }
    console.warn('[venues/reviews] Error:', err);
    return c.json({ success: false, error: 'Internal server error' }, 500);
  }
});

// ─── Node (Pages Router) adapter ──────────────────────────────────────────
// hono/vercel's handle() expects a Web Request (Edge / App Router). This file is
// a Pages Router Node function, so we translate Node req -> Web Request here and
// pass the Node req/res through as the Hono env (used by the auth/rate-limit
// middleware above). Node 18+ provides Request/Response/Headers globally, so this
// needs no extra dependency.
function nodeHeadersToWeb(nodeHeaders) {
  const headers = new Headers();
  for (const [key, value] of Object.entries(nodeHeaders || {})) {
    if (value === undefined || value === null) continue;
    try {
      headers.set(key, Array.isArray(value) ? value.join(', ') : String(value));
    } catch (_headerErr) { /* skip invalid header */ }
  }
  return headers;
}

function toWebRequest(req) {
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  const host = req.headers.host || 'localhost';
  const url = new URL(req.url || '/', `${proto}://${host}`);
  const method = (req.method || 'GET').toUpperCase();
  const init = { method, headers: nodeHeadersToWeb(req.headers) };

  if (method !== 'GET' && method !== 'HEAD' && req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string' || Buffer.isBuffer(req.body)) {
      init.body = req.body;
    } else {
      init.body = JSON.stringify(req.body);
      init.headers.set('content-type', 'application/json');
    }
    // Length changes after re-serialization — let undici recompute it.
    init.headers.delete('content-length');
  }

  return new Request(url.toString(), init);
}

export default async function vercelHandler(req, res) {
  try {
    const response = await app.fetch(toWebRequest(req), { req, res });

    // applyRateLimit may already have answered with a 429 on the Node response
    if (res.headersSent || res.writableEnded) return;

    const body = await response.text();
    response.headers.forEach((value, key) => {
      const lower = key.toLowerCase();
      if (lower === 'content-length' || lower === 'content-encoding' || lower === 'transfer-encoding') return;
      res.setHeader(key, value);
    });
    return res.status(response.status).send(body);
  } catch (err) {
    if (sendServiceKeyMissing(res, err)) return;
    try {
      reportApiError(err, req);
    } catch (_reportError) {
      console.warn('[venues] handled exception:', _reportError?.message ?? _reportError);
    }
    console.warn('[venues] router error:', err);
    if (!res.headersSent) {
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  }
}
