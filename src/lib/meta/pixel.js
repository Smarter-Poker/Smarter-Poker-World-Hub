/**
 * Meta Pixel. Does nothing unless NEXT_PUBLIC_META_PIXEL_ID is a numeric id.
 * PageView is fired by the app on the first load and on client route changes.
 */

const PIXEL_ID = String(process.env.NEXT_PUBLIC_META_PIXEL_ID || '').trim();
const PIXEL_RE = /^\d{5,20}$/;

export function metaPixelId() {
  return PIXEL_RE.test(PIXEL_ID) ? PIXEL_ID : '';
}

let booted = false;

export function bootMetaPixel() {
  if (booted || typeof window === 'undefined') return metaPixelId();
  const id = metaPixelId();
  if (!id) return '';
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
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://connect.facebook.net/en_US/fbevents.js';
    const first = document.getElementsByTagName('script')[0];
    if (first && first.parentNode) first.parentNode.insertBefore(script, first);
    else document.head.appendChild(script);
    window.fbq = fbq;
  }
  window.fbq('init', id);
  return id;
}

export function trackMeta(eventName, params, eventId) {
  if (!metaPixelId() || typeof window === 'undefined' || !eventName) return false;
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
