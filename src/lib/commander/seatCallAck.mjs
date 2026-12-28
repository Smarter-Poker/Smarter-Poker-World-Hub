/**
 * Single-Flight Waitlist Seat-Call Seen Receipt Client Helper (P6-16)
 *
 * Posts authenticated player receipt to `POST /api/commander/waitlist/ack-call`
 * with strict per-entry single-flight deduplication so 30-second waitlist
 * polling and realtime ticks never emit duplicate requests for the same
 * `waitlist_id`.
 */

const acknowledgedEntryIds = new Set();
const inFlightByKey = new Map();

export function isWaitlistEntryAcked(waitlistId) {
  if (!waitlistId) return false;
  return acknowledgedEntryIds.has(String(waitlistId).trim());
}

export function markWaitlistEntryAcked(waitlistId) {
  if (!waitlistId) return;
  const clean = String(waitlistId).trim();
  if (clean) acknowledgedEntryIds.add(clean);
}

export function resetSeatCallAckCache() {
  acknowledgedEntryIds.clear();
  inFlightByKey.clear();
}

/**
 * Extract `{ waitlistId, venueId }` from a notification row or `/hub/commander/waitlist/<venueId>` link.
 */
export function extractSeatCallAckTargetFromNotification(notification) {
  if (!notification || typeof notification !== 'object') return null;
  const type = String(notification.type || '').trim().toLowerCase();
  const isSeatCall =
    type === 'seat_called'
    || type === 'waitlist_called'
    || type === 'seat_available';
  if (!isSeatCall) return null;

  const meta = notification.metadata && typeof notification.metadata === 'object'
    ? notification.metadata
    : (notification.data && typeof notification.data === 'object' ? notification.data : {});

  const waitlistId = String(
    notification.waitlist_id
    ?? meta.waitlist_id
    ?? meta.entry_id
    ?? ''
  ).trim();

  let venueId = notification.venue_id ?? meta.venue_id ?? null;
  if ((!venueId || !Number.isFinite(Number(venueId))) && typeof notification.link === 'string') {
    const m = /\/hub\/commander\/waitlist\/(\d+)/i.exec(notification.link);
    if (m) venueId = Number(m[1]);
  }
  const cleanVenueId = Number.isInteger(Number(venueId)) && Number(venueId) > 0
    ? Number(venueId)
    : null;

  if (!waitlistId && !cleanVenueId) return null;
  return {
    waitlistId: waitlistId || null,
    venueId: cleanVenueId,
  };
}

/**
 * Send idempotent `webpush_ack_at` receipt to `/api/commander/waitlist/ack-call`.
 */
export async function acknowledgeWaitlistSeatCall({
  waitlistId = null,
  venueId = null,
  token = '',
  fetchImpl = typeof fetch === 'function' ? fetch : null,
} = {}) {
  const cleanId = waitlistId ? String(waitlistId).trim() : '';
  const cleanVenueId = venueId !== null && venueId !== undefined && Number.isInteger(Number(venueId)) && Number(venueId) > 0
    ? Number(venueId)
    : null;
  const cleanToken = typeof token === 'string' ? token.trim() : '';

  if ((!cleanId && !cleanVenueId) || !cleanToken || typeof fetchImpl !== 'function') {
    return { ok: false, skipped: true };
  }

  if (cleanId && acknowledgedEntryIds.has(cleanId)) {
    return { ok: true, skipped: true, already_acknowledged: true, id: cleanId };
  }

  const flightKey = cleanId ? `entry:${cleanId}` : `venue:${cleanVenueId}`;
  if (inFlightByKey.has(flightKey)) {
    return inFlightByKey.get(flightKey);
  }

  const requestPromise = (async () => {
    try {
      const payload = {};
      if (cleanId) payload.waitlist_id = cleanId;
      if (cleanVenueId) payload.venue_id = cleanVenueId;

      const res = await fetchImpl('/api/commander/waitlist/ack-call', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cleanToken}`,
        },
        body: JSON.stringify(payload),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok || json?.success === false) {
        return {
          ok: false,
          status: res.status,
          error: json?.error?.message || 'Could Not Acknowledge Seat Call',
        };
      }

      const resolvedId = String(json?.data?.id || cleanId || '').trim();
      if (resolvedId) {
        acknowledgedEntryIds.add(resolvedId);
      }
      return {
        ok: true,
        id: resolvedId || null,
        webpush_ack_at: json?.data?.webpush_ack_at || null,
        already_acknowledged: Boolean(json?.data?.already_acknowledged),
      };
    } catch (err) {
      return {
        ok: false,
        error: err?.message || 'Network Error',
      };
    } finally {
      inFlightByKey.delete(flightKey);
    }
  })();

  inFlightByKey.set(flightKey, requestPromise);
  return requestPromise;
}
