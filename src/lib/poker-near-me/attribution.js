/**
 * Zero-PII outbound venue attribution helper for Poker Near Me.
 * Uses navigator.sendBeacon when available (so navigation/outbound clicks never drop events),
 * falling back to keepalive fetch. Never sends emails, phone numbers, or user IDs.
 */

/** An automated browser: our own tests open these pages all day and are not players. */
export function isAutomatedBrowser() {
  // A person checking the site by hand turns this on once: localStorage.sp_not_a_player = '1'.
  try { return navigator.webdriver === true || window.localStorage.getItem('sp_not_a_player') === '1'; } catch { return false; }
}

/** A phone or a computer, by how the screen is used. Nothing else about the reader is sent. */
export function pnmDevice() {
  try { return window.matchMedia('(pointer: coarse), (max-width: 768px)').matches ? 'phone' : 'computer'; } catch { return 'computer'; }
}

const ALLOWED_ATTRIBUTION_EVENTS = new Set([
  'page_view',
  'player_demand_optin',
  'jaqk_demo_click',
  'self_serve_trial_click',
  'directions_click',
  'call_waitlist',
  'call_click',
  'website_click',
  'calendar_subscribe',
  'embed_copy',
  'claim_click',
  'bankroll_prefill',
  'embed_referral_visit',
  'qr_scan_visit',
  'tournament_prereg_click',
  'waitlist_join_click',
  'commander_register_click',
  // What a player finished, not what they opened: how far a visit gets.
  'reminder_set',
  'going_set',
  'checkin_done',
  'tables_reported',
  'review_sent',
  'room_saved',
  'alert_saved',
  // Asked at the end of a room page (FoundIt.jsx).
  'found_it',
  'not_found',
  'missing',
  // Was our pick right (ArrivalAsk.jsx), and who was asked along (PlanToPlay.jsx).
  'pick_right',
  'pick_wrong',
  'plan_made',
  'plan_joined',
]);

const SIGNS_OF_LIFE = ['pointerdown', 'pointermove', 'touchstart', 'wheel', 'keydown'];
let waitingView = null;
let alive = false;

/**
 * A page view counts once somebody moves, touches, scrolls or types. Programs open pages with
 * an ordinary browser's name: Home Games counted 1,086 views in two days, seven from phones
 * (2027-01-02). Opening a second page replaces the first when nobody ever touched it.
 */
function whenSomebodyIsThere(send) {
  if (alive) return send();
  waitingView = send;
  if (!whenSomebodyIsThere.listening) {
    whenSomebodyIsThere.listening = true;
    const wake = (event) => {
      if (!event.isTrusted) return;
      alive = true;
      SIGNS_OF_LIFE.forEach((name) => window.removeEventListener(name, wake, true));
      waitingView?.();
      waitingView = null;
    };
    SIGNS_OF_LIFE.forEach((name) => window.addEventListener(name, wake, { capture: true, passive: true }));
  }
  return true;
}

export function trackPnmAttribution(eventType, { surface = 'venue_detail', venueId = null, target = null } = {}) {
  if (typeof window === 'undefined') return false;
  if (!ALLOWED_ATTRIBUTION_EVENTS.has(eventType) || isAutomatedBrowser()) return false;

  const payload = {
    event_type: eventType,
    surface: String(surface || 'venue_detail').slice(0, 32),
    device: pnmDevice(),
  };
  if (venueId != null && /^\d{1,12}$/.test(String(venueId).trim())) {
    payload.venue_id = Number(String(venueId).trim());
  }
  if (target) {
    payload.target = String(target).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
  }

  return eventType === 'page_view' ? whenSomebodyIsThere(() => post(payload)) : post(payload);
}

function post(payload) {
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

/** Fewer than this says more about a new counter than about the room, so it is not shown. */
export const VENUE_VIEWS_SHOWN_FROM = 20;
/**
 * Counts this room page once per browser tab and answers how often it was opened in the
 * last 30 days. null when it was counted already, cannot be read, or is too small to show.
 */
export async function countVenueView(venueId) {
  const id = Number(venueId);
  if (typeof window === 'undefined' || !Number.isInteger(id) || id < 1) return null;
  const key = `pnm-viewed-${id}`;
  try {
    const before = window.sessionStorage.getItem(key);
    if (before !== null) return Number(before) >= VENUE_VIEWS_SHOWN_FROM ? Number(before) : null;
    const response = await fetch('/api/poker/search-telemetry', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event_type: 'venue_view', surface: 'venue_detail', venue_id: id }) });
    const { views } = response.ok ? await response.json() : {};
    window.sessionStorage.setItem(key, String(Number.isInteger(views) ? views : 0));
    return Number.isInteger(views) && views >= VENUE_VIEWS_SHOWN_FROM ? views : null;
  } catch { return null; }
}

/** '/hub/poker-near-me/in/il/chicago' counts as 'locations': which page, never which city. */
export function pnmPageName(path) {
  const parts = String(path || '').split(/[?#]/)[0].split('/').filter(Boolean).slice(1);
  const [first, second] = parts;
  if (first === 'poker-near-me') return second === 'in' ? 'locations' : (second || 'lobby');
  if (['venues', 'series', 'tours'].includes(first) && second) return `${first.replace(/s$/, '')}-page`.replace('serie-', 'series-');
  return first || 'lobby';
}
