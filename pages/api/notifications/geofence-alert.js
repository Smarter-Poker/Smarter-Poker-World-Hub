/**
 * /api/notifications/geofence-alert.js
 *
 * Server-side endpoint that sends a targeted Web Push notification
 * when a user enters a geofence zone near a poker venue.
 *
 * POST body: { userId, venueId, venueName, venueType }
 * Response:  { success, messageId?, error? }
 */

import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { authorizedAlert } from '../../../src/lib/operationalAlerts.mjs';
import { sendPushNotification } from '../../../src/lib/onesignal-server';
import { isPushConfigured } from '../../../src/lib/push/web-push';
import { reportApiError } from '../../../src/lib/apiErrorHandler';

// NOTE: Removed edge runtime — this handler uses Node.js Pages Router API (req.query/res.status/etc)
// and cannot run on Vercel Edge Runtime. Keep as Node.js runtime.


// PUSH MIGRATION 2026-08-19: OneSignal removed. Delivery is self-hosted VAPID
// Web Push; the config gate below now checks the VAPID keys instead.

// Rate-limit map: userId:venueId -> timestamp (in-memory, per-instance)
const rateLimitMap = new Map();
const RATE_LIMIT_MS = 4 * 60 * 60 * 1000; // 4 hours
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NIL_UUID = '00000000-0000-0000-0000-000000000000';


let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('notifications/geofence-alert');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

export default async function handler(req, res) {
  try {
      if (req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
      }

      if (!applyRateLimit(req, res, LIMITS.write)) return;

      const { userId, venueId, venueName, venueType } = req.body && typeof req.body === 'object' ? req.body : {};

      if (userId === undefined || userId === null || userId === '' ||
          venueId === undefined || venueId === null || venueId === '' ||
          venueName === undefined || venueName === null || venueName === '') {
          return res.status(400).json({ success: false, error: 'Missing required fields: userId, venueId, venueName' });
      }

      const safeUserId = typeof userId === 'string' ? userId.trim() : '';
      if (!UUID_RE.test(safeUserId) || safeUserId.toLowerCase() === NIL_UUID) {
          return res.status(400).json({ success: false, error: 'Invalid userId: must be a valid UUID' });
      }

      const validVenueIdType =
          typeof venueId === 'string' ||
          (typeof venueId === 'number' && Number.isSafeInteger(venueId) && venueId > 0);
      const safeVenueId = validVenueIdType ? String(venueId).trim() : '';
      if (!safeVenueId || safeVenueId.length > 64 || /[\x00-\x1f]/.test(safeVenueId)) {
          return res.status(400).json({ success: false, error: 'Invalid venueId' });
      }

      const safeVenueName = typeof venueName === 'string' ? venueName.trim() : '';
      if (!safeVenueName || safeVenueName.length > 160 || /[\x00-\x1f]/.test(safeVenueName)) {
          return res.status(400).json({ success: false, error: 'Invalid venueName' });
      }

      const hasInternalSecret = Boolean(
          (process.env.ADMIN_ROUTE_SECRET && authorizedAlert(req, process.env.ADMIN_ROUTE_SECRET, 'x-admin-secret')) ||
          (process.env.CRON_SECRET && authorizedAlert(req, process.env.CRON_SECRET))
      );

      if (!hasInternalSecret) {
          // BUG-30 FIX: Use local HMAC JWT validation instead of GoTrue network roundtrip
          const { user, status: authStatus } = await getServerUserWithFallback(req, getSupabase());
          // A session-service outage is not a bad token (serverAuth status 503).
          if (!user && authStatus === 503) return res.status(503).json({ success: false, error: 'Account verification is unavailable. Try again.' });
          if (!user) return res.status(401).json({ success: false, error: 'Invalid token' });
          if (String(user.id).toLowerCase() !== safeUserId.toLowerCase()) {
              return res.status(403).json({ success: false, error: 'Cannot send geofence alerts for other users' });
          }
      }

      if (!isPushConfigured()) {
          return res.status(503).json({ success: false, error: 'Push notifications not configured' });
      }

      // Server-side rate limit
      const rateLimitKey = `${safeUserId.toLowerCase()}:${safeVenueId}`;
      const lastSent = rateLimitMap.get(rateLimitKey);
      if (lastSent && Date.now() - lastSent < RATE_LIMIT_MS) {
          return res.status(429).json({ success: false, error: 'Rate limited - already notified for this venue recently' });
      }

      try {
          // Plain words, no emoji (CLAUDE.md rule 7): the venue type names the place.
          const venueKind = {
              casino: 'Casino',
              card_room: 'Card Room',
              poker_club: 'Poker Club',
              charity: 'Charity Game',
          }[venueType] || 'Poker Venue';

          const pushResult = await sendPushNotification({
              externalIds: [safeUserId],
              notifyType: 'venue_alert',
              heading: `${venueKind} Nearby`,
              content: `You're near ${safeVenueName}! Tap to log a session.`,
              url: `${process.env.NEXT_PUBLIC_SITE_URL || 'https://smarter.poker'}/hub/bankroll-manager?venue=${encodeURIComponent(safeVenueId)}`,
              collapseId: `geofence-${safeVenueId}`,
              data: {
                  type: 'geofence_alert',
                  venueId: safeVenueId,
                  venueName: safeVenueName,
                  venueType,
                  timestamp: new Date().toISOString(),
              },
              options: {
                  ttl: 3600,
                  small_icon: 'ic_stat_notification',
                  chrome_web_icon: `${process.env.NEXT_PUBLIC_SITE_URL || 'https://smarter.poker'}/icons/icon-192.png`,
                  ios_badgeType: 'Increase',
                  ios_badgeCount: 1,
                  android_channel_id: process.env.ONESIGNAL_GEOFENCE_CHANNEL_ID || undefined
              }
          });

          if (pushResult && pushResult.success) {
              const responseBody = {
                  success: true,
                  messageId: pushResult.notificationId || null,
                  delivered: pushResult.delivered ?? 0,
                  queued: pushResult.queued ?? 0,
              };

              // Commit rate limit only after successful send and safe response construction
              rateLimitMap.set(rateLimitKey, Date.now());

              // Prune old rate limit entries tightly to prevent memory leak
              if (rateLimitMap.size > 2000) {
                  const now = Date.now();
                  for (const [key, ts] of rateLimitMap.entries()) {
                      if (now - ts > RATE_LIMIT_MS) {
                          rateLimitMap.delete(key);
                      }
                  }
                  // Failsafe clear if still huge
                  if (rateLimitMap.size > 5000) rateLimitMap.clear();
              }

              return res.status(200).json(responseBody);
          }

          // The push provider's own error stays in the log. It used to be
          // sent to the browser, as did any thrown error's message.
          console.warn('[GeofenceAlert] push error:', pushResult?.error);
          return res.status(500).json({ success: false, error: 'Push failed' });
      } catch (err) {
          if (sendServiceKeyMissing(res, err)) return;
          console.warn('[GeofenceAlert] Server error:', err);
          return res.status(500).json({ success: false, error: 'Push failed' });
      }

  } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
