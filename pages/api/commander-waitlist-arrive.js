/**
 * P5-23 — Geofenced Waitlist Arrival Check-In ("I'm Here")
 *
 * POST /api/commander-waitlist-arrive
 *   (Kept outside `/api/commander/:path*` so Vercel never rewrites requests away from World Hub.)
 *
 * Security & Verification Invariants:
 *   - Strictly authenticated via Supabase JWT (`Cache-Control: private, no-store`).
 *   - Verifies the authenticated user owns the active waitlist entry (`waiting` or `called`).
 *   - Verifies venue GPS proximity using exact Haversine distance (`evaluateGeofenceArrival`)
 *     against `poker_venues(latitude, longitude)` — rejecting spoofed, null-island, low-accuracy
 *     (`accuracyMeters > 250m`), or out-of-range (`> 300m`) coordinates.
 *   - Updates owned waitlist entry with `web_checked_in_at`, `checked_in_at`,
 *     `arrival_verified_at`, and `geofence_verified: true`, plus logs audit metadata.
 */
import { applyRateLimit, LIMITS } from '../../src/lib/apiRateLimit';
import { createClient } from '../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../src/lib/server/serviceRoleKey';
import { reportApiError } from '../../src/lib/apiErrorHandler';
import {
  DEFAULT_GEOFENCE_RADIUS_METERS,
  evaluateGeofenceArrival,
} from '../../src/lib/commander/geofenceCheckIn';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACTIVE_STATUSES = ['waiting', 'called'];

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = requireServiceRoleKey('commander-waitlist-arrive');
    _supabase = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }
  return _supabase;
}

function extractBearerToken(req) {
  const header = req?.headers?.authorization || req?.headers?.Authorization || '';
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length >= 12 ? token : null;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Authorization');

  try {
    if (!applyRateLimit(req, res, LIMITS.write)) return;

    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return res.status(405).json({ success: false, error: 'Method Not Allowed' });
    }

    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({ success: false, error: 'Authentication Required' });
    }

    const supabase = getSupabase();
    if (typeof supabase?.auth?.getUser !== 'function') {
      return res.status(503).json({ success: false, error: 'Auth Verification Unavailable' });
    }

    const { data: authData, error: authErr } = await supabase.auth.getUser(token);
    const user = authData?.user || null;
    if (authErr || !user?.id) {
      return res.status(401).json({ success: false, error: 'Invalid Or Expired Session Token' });
    }

    const body = typeof req.body === 'string'
      ? JSON.parse(req.body || '{}')
      : (req.body && typeof req.body === 'object' ? req.body : {});

    const rawVenueId = body.venue_id;
    const venueId = rawVenueId != null && String(rawVenueId).trim() !== ''
      ? String(rawVenueId).trim()
      : null;
    const waitlistId = body.waitlist_id ? String(body.waitlist_id).trim() : null;

    if (!venueId && !waitlistId) {
      return res.status(400).json({ success: false, error: 'Venue ID Or Waitlist ID Required' });
    }
    if (waitlistId && !UUID_RE.test(waitlistId)) {
      return res.status(400).json({ success: false, error: 'Invalid Waitlist ID' });
    }

    const userLat = body.lat ?? body.latitude;
    const userLng = body.lng ?? body.longitude;
    const accuracyMeters = body.accuracy_meters ?? body.accuracy ?? null;

    // 1. Verify ownership of active waitlist entry/entries
    let targetEntries = [];
    if (waitlistId) {
      const { data: entry, error: entryErr } = await supabase
        .from('commander_waitlist')
        .select('id, venue_id, player_id, status, game_type, stakes, checked_in_at, web_checked_in_at, arrival_verified_at')
        .eq('id', waitlistId)
        .maybeSingle();

      if (entryErr) {
        return res.status(500).json({ success: false, error: 'Unable To Verify Waitlist Entry' });
      }
      if (!entry) {
        return res.status(404).json({ success: false, error: 'Waitlist Entry Not Found' });
      }
      if (String(entry.player_id || '') !== String(user.id)) {
        return res.status(403).json({ success: false, error: 'Not Authorized For This Waitlist Entry' });
      }
      if (!ACTIVE_STATUSES.includes(String(entry.status || '').toLowerCase())) {
        return res.status(409).json({ success: false, error: 'Waitlist Entry Is No Longer Active' });
      }
      if (venueId && String(entry.venue_id) !== venueId) {
        return res.status(400).json({ success: false, error: 'Waitlist Entry Does Not Match Venue' });
      }
      targetEntries = [entry];
    } else {
      // in-list: bounded to 2 active waitlist statuses
      const { data: entries, error: entriesErr } = await supabase
        .from('commander_waitlist')
        .select('id, venue_id, player_id, status, game_type, stakes, checked_in_at, web_checked_in_at, arrival_verified_at')
        .eq('venue_id', venueId)
        .eq('player_id', user.id)
        .in('status', ACTIVE_STATUSES.slice(0, 2))
        .limit(20);

      if (entriesErr) {
        return res.status(500).json({ success: false, error: 'Unable To Verify Active Waitlist Entries' });
      }
      targetEntries = Array.isArray(entries) ? entries : [];
      if (targetEntries.length === 0) {
        return res.status(404).json({ success: false, error: 'No Active Waitlist Entry Found At This Venue' });
      }
    }

    const resolvedVenueId = venueId || String(targetEntries[0].venue_id);

    // 2. Load venue coordinates from poker_venues
    const { data: venue, error: venueErr } = await supabase
      .from('poker_venues')
      .select('id, name, latitude, longitude')
      .eq('id', resolvedVenueId)
      .maybeSingle();

    if (venueErr || !venue) {
      return res.status(404).json({ success: false, error: 'Venue Not Found' });
    }

    // 3. Evaluate geofence proximity & GPS accuracy
    const evaluation = evaluateGeofenceArrival({
      userLat,
      userLng,
      venueLat: venue.latitude,
      venueLng: venue.longitude,
      radiusMeters: DEFAULT_GEOFENCE_RADIUS_METERS,
      accuracyMeters,
    });

    if (!evaluation.allowed) {
      const httpStatus = evaluation.code === 'OUT_OF_GEOFENCE' ? 403 : 422;
      return res.status(httpStatus).json({
        success: false,
        code: evaluation.code,
        error: evaluation.reason,
        data: {
          distance_meters: evaluation.distanceMeters,
          radius_meters: evaluation.radiusMeters,
          accuracy_meters: evaluation.accuracyMeters,
        },
      });
    }

    // 4. Update owned waitlist entries to verified on-property
    const nowIso = new Date().toISOString();
    const entryIds = targetEntries.map((e) => e.id).filter(Boolean).slice(0, 20);

    const updatePayload = {
      checked_in_at: nowIso,
      web_checked_in_at: nowIso,
      arrival_verified_at: nowIso,
      geofence_verified: true,
    };

    // in-list: bounded to 20 owned active entries
    const { error: updateErr } = await supabase
      .from('commander_waitlist')
      .update(updatePayload)
      .eq('player_id', user.id)
      .in('id', entryIds.slice(0, 20));

    if (updateErr) {
      return res.status(500).json({ success: false, error: 'Could Not Record Geofenced Arrival' });
    }

    // 5. Log audit metadata (best-effort non-fatal if optional audit table is absent)
    const auditRecord = {
      venue_id: resolvedVenueId,
      player_id: user.id,
      waitlist_ids: entryIds,
      event_type: 'geofence_arrival_verified',
      distance_meters: Math.round(evaluation.distanceMeters),
      radius_meters: evaluation.radiusMeters,
      accuracy_meters: evaluation.accuracyMeters,
      verified_at: nowIso,
    };

    try {
      await supabase.from('commander_waitlist_audit').insert({
        venue_id: resolvedVenueId,
        player_id: user.id,
        waitlist_id: entryIds[0] || null,
        action: 'geofence_arrival_verified',
        metadata: auditRecord,
        created_at: nowIso,
      });
    } catch {
      // Optional audit table write should not block confirmed player check-in
    }

    return res.status(200).json({
      success: true,
      data: {
        arrived: true,
        geofence_verified: true,
        web_checked_in_at: nowIso,
        arrival_verified_at: nowIso,
        distance_meters: Math.round(evaluation.distanceMeters),
        radius_meters: evaluation.radiusMeters,
        accuracy_meters: evaluation.accuracyMeters,
        entries_updated: entryIds.length,
        audit: auditRecord,
      },
    });
  } catch (err) {
    if (sendServiceKeyMissing(res, err)) return;
    try { reportApiError(err, req); } catch { /* ignore */ }
    if (!res.headersSent) {
      return res.status(500).json({ success: false, error: 'Internal Server Error' });
    }
  }
}
