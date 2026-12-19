/**
 * Meta Pixel (browser). The id defaults to the Smarter Poker dataset and can be
 * overridden or switched off with NEXT_PUBLIC_META_PIXEL_ID (see pixelId.mjs).
 *
 * PageView is fired by pages/_app.js on the first load and on every client
 * route change. Standard events fired elsewhere:
 *   CompleteRegistration  src/lib/meta/completeRegistration.js (sign-up)
 *   Lead                  newsletter sign-up and home-game seat requests
 *   ViewContent           reels and video-library watch pages
 *
 * The script (214 KB, the largest file on most pages) waits until the page has
 * finished loading. Events are queued from the first moment, so none is lost
 * to the wait. Someone who leaves before it arrives still counts: their queued
 * PageView goes by Meta's own image address instead.
 *
 * Privacy: the pixel never loads when the browser sends Do Not Track (the signal
 * PostHog's respect_dnt already honors) or Global Privacy Control.
 */
import { resolveMetaPixelId } from './pixelId.mjs';

export function metaPixelId() {
  return resolveMetaPixelId(process.env.NEXT_PUBLIC_META_PIXEL_ID);
}

/** True when the visitor's browser asks not to be tracked. */
export function metaPrivacyBlocked() {
  if (typeof window === 'undefined') return true;
  const nav = window.navigator || {};
  return (
    String(nav.doNotTrack) === '1' ||
    String(window.doNotTrack) === '1' ||
    String(nav.msDoNotTrack) === '1' ||
    nav.globalPrivacyControl === true
  );
}

let booted = false;

/** Runs `load` once the page has loaded and gone quiet; `leave` if the visitor goes first. */
export function afterPageSettles(load, leave) {
  let done = false;
  const onHide = () => {
    if (done) return;
    done = true;
    leave();
  };
  const start = () => {
    if (done) return;
    done = true;
    window.removeEventListener('pagehide', onHide);
    load();
  };
  const idle = () => (typeof window.requestIdleCallback === 'function'
    ? window.requestIdleCallback(start, { timeout: 2000 })
    : window.setTimeout(start, 1));
  window.addEventListener('pagehide', onHide, { once: true });
  if (window.document.readyState === 'complete') idle();
  else window.addEventListener('load', idle, { once: true });
}

/** Sends queued events (PageView, CompleteRegistration, ViewContent, etc.) if the user navigates away before fbevents.js loads. */
function sendQueuedPageViews(id, queue) {
  for (const args of queue) {
    const method = args[0];
    const eventName = args[1];
    if ((method !== 'track' && method !== 'trackCustom') || typeof eventName !== 'string' || !eventName) continue;
    const query = new URLSearchParams({
      id,
      ev: eventName,
      noscript: '1',
      dl: window.location.href,
      rl: window.document.referrer || '',
    });
    const opts = args[3];
    if (opts && typeof opts === 'object' && typeof opts.eventID === 'string' && opts.eventID) {
      query.set('eid', opts.eventID);
    }
    new window.Image().src = `https://www.facebook.com/tr?${query}`;
  }
}

export function bootMetaPixel() {
  if (booted || typeof window === 'undefined') return metaPixelId();
  const id = metaPixelId();
  if (!id || metaPrivacyBlocked()) return '';
  booted = true;
  if (!window.fbq) {
    const fbq = function fbqStub() {
      fbq.callMethod ? fbq.callMethod.apply(fbq, arguments) : fbq.queue.push(arguments);
    };
    if (!window._fbq) window._fbq = fbq;
    fbq.push = fbq;
    fbq.loaded = true;
    fbq.version = '2.0';
    fbq.queue = [];
    afterPageSettles(() => {
      const script = document.createElement('script');
      script.async = true;
      script.src = 'https://connect.facebook.net/en_US/fbevents.js';
      const first = document.getElementsByTagName('script')[0];
      if (first && first.parentNode) first.parentNode.insertBefore(script, first);
      else document.head.appendChild(script);
    }, () => sendQueuedPageViews(id, fbq.queue));
    window.fbq = fbq;
  }
  window.fbq('init', id);
  return id;
}

export function trackMeta(eventName, params, eventId) {
  if (!metaPixelId() || typeof window === 'undefined' || !eventName) return false;
  if (metaPrivacyBlocked()) return false;
  bootMetaPixel();
  if (typeof window.fbq !== 'function') return false;
  if (eventId) window.fbq('track', eventName, params || {}, { eventID: eventId });
  else window.fbq('track', eventName, params || {});
  return true;
}

export function trackMetaPageView() {
  return trackMeta('PageView');
}

export function newMetaEventId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `sp-${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 10)}`;
}

const sentOnce = new Set();

/** Clears the once-per-page boot and dedupe state. Tests only. */
export function resetMetaPixelForTests() {
  booted = false;
  sentOnce.clear();
}

/**
 * Fire an event at most once per page session for a given key, so a re-render
 * or a swipe back to the same reel does not double count.
 */
export function trackMetaOnce(key, eventName, params, eventId) {
  if (!key || sentOnce.has(key)) return false;
  const sent = trackMeta(eventName, params, eventId);
  if (sent) sentOnce.add(key);
  return sent;
}

/**
 * ViewContent for one reel or video. `kind` is 'reel' or 'video'.
 * Never sends titles of private content: pass only public ids and titles.
 */
export function trackMetaViewContent({ id, kind = 'video', name } = {}) {
  if (!id) return false;
  const params = { content_ids: [String(id)], content_type: kind, content_category: kind === 'reel' ? 'Reels' : 'Video Library' };
  if (name) params.content_name = String(name).slice(0, 120);
  return trackMetaOnce(`vc:${kind}:${id}`, 'ViewContent', params);
}

/**
 * Lead for a form submission that reached the server successfully.
 * `source` is a short slug such as 'newsletter' or 'home_game_seat_request'.
 */
export function trackMetaLead(source, eventId) {
  const params = { content_name: String(source || 'lead').slice(0, 60) };
  if (eventId) return trackMeta('Lead', params, eventId);
  return trackMeta('Lead', params, newMetaEventId());
}

const STANDARD_PIXEL_EVENTS = new Set([
  'CompleteRegistration',
  'StartTrial',
  'Purchase',
  'Lead',
  'ViewContent',
  'PageView',
]);

/**
 * High-intent post-signup activation milestone (`trackCustom` for custom events,
 * `track` for Meta Standard Events like `StartTrial` and `Purchase`), deduplicated
 * by eventID so browser pixel + server CAPI stay 1:1.
 */
export function trackMetaActivation(eventName, params, eventId) {
  if (!metaPixelId() || typeof window === 'undefined' || !eventName) return false;
  if (metaPrivacyBlocked()) return false;
  bootMetaPixel();
  if (typeof window.fbq !== 'function') return false;
  const cleanName = String(eventName).slice(0, 40);
  const id = eventId || newMetaEventId();
  const method = STANDARD_PIXEL_EVENTS.has(cleanName) ? 'track' : 'trackCustom';
  window.fbq(method, cleanName, params || {}, { eventID: id });
  return true;
}
