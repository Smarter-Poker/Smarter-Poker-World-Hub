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
  'embed_referral_visit',
  'qr_scan_visit',
  'tournament_prereg_click',
  'waitlist_join_click',
  'commander_register_click',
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

/**
 * Captures inbound ?ref=embed_<id> or ?ref=qr_<id> referrals on PNM & Commander
 * landing pages so operators can attribute embed widget and lobby QR poster traffic.
 */
export function captureInboundPnmReferral({ surface = 'venue_detail', venueId = null } = {}) {
  if (typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search || '');
    const rawRef = String(params.get('ref') || '').trim();
    if (!rawRef) return false;
    const isEmbed = /^embed_[a-zA-Z0-9_-]{1,32}$/.test(rawRef);
    const isQr = /^qr_[a-zA-Z0-9_-]{1,32}$/.test(rawRef);
    if (!isEmbed && !isQr) return false;
    const derivedVenueId = venueId != null
      ? venueId
      : (/^(?:embed|qr)_(\d{1,12})$/.exec(rawRef)?.[1] || null);
    return trackPnmAttribution(isEmbed ? 'embed_referral_visit' : 'qr_scan_visit', {
      surface,
      venueId: derivedVenueId,
      target: rawRef,
    });
  } catch {
    return false;
  }
}
