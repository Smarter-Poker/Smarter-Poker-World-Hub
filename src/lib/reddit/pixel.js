/**
 * Reddit Pixel (browser). Off until NEXT_PUBLIC_REDDIT_PIXEL_ID is set (see pixelId.mjs).
 *
 * Events (Reddit standard events):
 *   PageVisit    pages/_app.js, first load + every client route change
 *   SignUp       src/lib/meta/completeRegistration.js (successful sign-up), with a
 *                conversionId that the server CAPI call reuses for deduplication
 *   ViewContent  reels and video-library watch pages (same call sites as Meta)
 *
 * Privacy: never loads when the browser sends Do Not Track or Global Privacy
 * Control (same rule as the Meta pixel and PostHog). No email or other PII is
 * passed to the browser pixel; hashed email goes server-side only.
 */
import { resolveRedditPixelId } from './pixelId.mjs';
import { metaPrivacyBlocked } from '../meta/pixel.js';

const PIXEL_ID = resolveRedditPixelId(process.env.NEXT_PUBLIC_REDDIT_PIXEL_ID);

export function redditPixelId() {
  return PIXEL_ID;
}

let booted = false;

export function bootRedditPixel() {
  if (booted || typeof window === 'undefined') return redditPixelId();
  const id = redditPixelId();
  if (!id || metaPrivacyBlocked()) return '';
  booted = true;
  if (!window.rdt) {
    const rdt = function rdtStub() {
      rdt.sendEvent ? rdt.sendEvent.apply(rdt, arguments) : rdt.callQueue.push(arguments);
    };
    rdt.callQueue = [];
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://www.redditstatic.com/ads/pixel.js';
    const first = document.getElementsByTagName('script')[0];
    if (first && first.parentNode) first.parentNode.insertBefore(script, first);
    else document.head.appendChild(script);
    window.rdt = rdt;
  }
  window.rdt('init', id, { optOut: false, useDecimalCurrencyValues: true });
  return id;
}

/** eventName: 'PageVisit' | 'SignUp' | 'ViewContent' | 'Lead' | ... */
export function trackReddit(eventName, metadata) {
  if (!redditPixelId() || typeof window === 'undefined' || !eventName) return false;
  if (metaPrivacyBlocked()) return false;
  bootRedditPixel();
  if (typeof window.rdt !== 'function') return false;
  if (metadata && Object.keys(metadata).length) window.rdt('track', eventName, metadata);
  else window.rdt('track', eventName);
  return true;
}

export function trackRedditPageVisit() {
  return trackReddit('PageVisit');
}

/** SignUp with the same conversionId the server sends to CAPI. */
export function trackRedditSignUp(conversionId) {
  return trackReddit('SignUp', conversionId ? { conversionId: String(conversionId) } : undefined);
}

const sentOnce = new Set();

export function resetRedditPixelForTests() {
  booted = false;
  sentOnce.clear();
}

/** ViewContent for one reel or video, once per id per page session. */
export function trackRedditViewContent({ id, kind = 'video', name } = {}) {
  if (!id) return false;
  const key = `vc:${kind}:${id}`;
  if (sentOnce.has(key)) return false;
  const products = [{ id: String(id), category: kind === 'reel' ? 'Reels' : 'Video Library' }];
  if (name) products[0].name = String(name).slice(0, 120);
  const sent = trackReddit('ViewContent', { products });
  if (sent) sentOnce.add(key);
  return sent;
}
