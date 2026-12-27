/**
 * Lightweight, zero-bloat SEO conversion funnel telemetry helper.
 *
 * Uses active window.posthog when already initialized, or falls back to a tiny
 * non-blocking navigator.sendBeacon call to PostHog's capture endpoint so
 * conversion clicks (which immediately navigate to OAuth or /auth/signup) are
 * never dropped mid-redirect and never pull 190KB of SDK JS into SEO pages.
 */

const POSTHOG_CAPTURE_URL = 'https://us.i.posthog.com/capture/';
const SESSION_ID_KEY = 'sp_seo_funnel_sid_v1';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function getSeoFunnelSessionId() {
  if (typeof window === 'undefined') return 'anon';
  try {
    const raw = window.localStorage?.getItem(SESSION_ID_KEY);
    if (raw) {
      if (raw.startsWith('{')) {
        const parsed = JSON.parse(raw);
        if (parsed?.sid && (!parsed.ts || Date.now() - parsed.ts < SESSION_TTL_MS)) {
          return parsed.sid;
        }
      } else {
        return raw;
      }
    }
    let sid = window.sessionStorage?.getItem(SESSION_ID_KEY);
    if (!sid) {
      sid = `seo_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    }
    try {
      window.sessionStorage?.setItem(SESSION_ID_KEY, sid);
      window.localStorage?.setItem(SESSION_ID_KEY, JSON.stringify({ sid, ts: Date.now() }));
    } catch (_) {
      /* ignore storage restrictions */
    }
    return sid;
  } catch (_) {
    return 'seo_anon';
  }
}

function getSessionDistinctId() {
  return getSeoFunnelSessionId();
}

export function trackSeoFunnelEvent(event, properties = {}) {
  if (typeof window === 'undefined') return;
  try {
    if (window.navigator?.doNotTrack === '1' || window.doNotTrack === '1') return;
    const payloadProps = {
      ...properties,
      $current_url: window.location?.href || '',
      $pathname: window.location?.pathname || '',
      $referrer: typeof document !== 'undefined' ? document.referrer || '' : '',
    };

    if (window.posthog && typeof window.posthog.capture === 'function') {
      window.posthog.capture(event, payloadProps);
      return;
    }

    const key = (process.env.NEXT_PUBLIC_POSTHOG_KEY || process.env.NEXT_PUBLIC_GUIDE_POSTHOG_KEY || '').trim();
    if (!key) return;

    const body = JSON.stringify({
      api_key: key,
      event,
      distinct_id: getSessionDistinctId(),
      properties: payloadProps,
    });

    // Use CORS-safelisted text/plain so cross-origin navigator.sendBeacon never
    // fails CORS preflight against PostHog's wildcard ACAO header (application/json
    // with sendBeacon's credentials:include is rejected by Chromium & Safari).
    let queued = false;
    if (typeof window.navigator?.sendBeacon === 'function') {
      try {
        queued = window.navigator.sendBeacon(
          POSTHOG_CAPTURE_URL,
          new Blob([body], { type: 'text/plain;charset=UTF-8' }),
        );
      } catch (_) {
        queued = false;
      }
    }
    if (!queued && typeof window.fetch === 'function') {
      window.fetch(POSTHOG_CAPTURE_URL, {
        method: 'POST',
        mode: 'cors',
        credentials: 'omit',
        keepalive: true,
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body,
      }).catch(() => {});
    }
  } catch (_) {
    /* telemetry must never disrupt user conversion flow */
  }
}
