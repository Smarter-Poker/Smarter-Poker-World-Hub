/**
 * Zero-PII outbound venue attribution helper for Poker Near Me.
 * Uses navigator.sendBeacon when available (so navigation/outbound clicks never drop events),
 * falling back to keepalive fetch. Never sends emails, phone numbers, or user IDs.
 */

const ALLOWED_ATTRIBUTION_EVENTS = new Set([
  'directions_click',
  'call_waitlist',
  'calendar_subscribe',
  'embed_copy',
  'claim_click',
  'bankroll_prefill',
]);

export function trackPnmAttribution(eventType, { surface = 'venue_detail', venueId = null, target = null } = {}) {
  if (typeof window === 'undefined') return false;
  if (!ALLOWED_ATTRIBUTION_EVENTS.has(eventType)) return false;

  const payload = {
    event_type: eventType,
    surface: String(surface || 'venue_detail').slice(0, 32),
  };
  if (venueId != null && /^\d{1,12}$/.test(String(venueId).trim())) {
    payload.venue_id = Number(String(venueId).trim());
  }
  if (target) {
    payload.target = String(target).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
  }

  const body = JSON.stringify(payload);
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([body], { type: 'application/json' });
      const sent = navigator.sendBeacon('/api/poker/search-telemetry', blob);
      if (sent) return true;
    }
    if (typeof fetch === 'function') {
      fetch('/api/poker/search-telemetry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: true,
      }).catch(() => {});
      return true;
    }
    return false;
  } catch {
    return false;
  }
}
