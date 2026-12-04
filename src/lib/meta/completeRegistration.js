/**
 * Client door for a successful signup. Fires the pixel CompleteRegistration
 * and asks the server to send the same event_id through the Conversions API.
 * PostHog receives the first-touch campaign fields on that signup.
 */
import { capture, identify, FunnelEvents } from '../analytics';
import { firstTouchMetadata } from '../acquisition/firstTouch.mjs';
import { newMetaEventId, trackMeta } from './pixel';
import { trackRedditSignUp } from '../reddit/pixel';

const DEDUPE_PREFIX = 'sp_signup_conversion_';
const FRESH_MS = 10 * 60 * 1000;
const SKEW_MS = 60 * 1000;

export function isFreshSignup(user, now = Date.now()) {
  if (!user || !user.id) return false;
  const created = Date.parse(user.created_at || '');
  if (!Number.isFinite(created)) return false;
  if (now - created > FRESH_MS || created - now > SKEW_MS) return false;
  const signedIn = Date.parse(user.last_sign_in_at || '');
  if (Number.isFinite(signedIn) && Math.abs(signedIn - created) > SKEW_MS) return false;
  return true;
}

function claimOnce(userId) {
  try {
    const key = DEDUPE_PREFIX + userId;
    if (window.sessionStorage.getItem(key)) return false;
    window.sessionStorage.setItem(key, '1');
    return true;
  } catch (_) {
    return true;
  }
}

/**
 * @param {object} args
 * @param {string} args.userId
 * @param {string} [args.email]
 * @param {boolean} [args.posthog] When false, the caller already captured signup.
 * @param {object} [args.posthogProps]
 */
export async function reportSignupConversion({ userId, email, posthog = true, posthogProps = {} } = {}) {
  if (typeof window === 'undefined' || !userId) return { reported: false };
  if (!claimOnce(userId)) return { reported: false, duplicate: true };
  const touch = firstTouchMetadata();
  if (posthog) {
    try {
      identify(userId, touch);
      capture(FunnelEvents.SIGNUP, { ...touch, ...posthogProps });
    } catch (_) {
      /* analytics must not block signup */
    }
  }
  const eventId = newMetaEventId();
  trackMeta('CompleteRegistration', {}, eventId);
  try {
    await fetch('/api/meta/complete-registration', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId,
        email: typeof email === 'string' ? email : undefined,
        eventSourceUrl: window.location?.href || undefined,
      }),
      keepalive: true,
    });
  } catch (_) {
    /* the pixel event still stands if the server call fails */
  }
  // Reddit SignUp: same conversion id in the browser pixel and the server CAPI
  // call so Reddit deduplicates them. Both are no-ops until the Reddit pixel id
  // (and, server-side, REDDIT_CAPI_TOKEN) are set.
  try {
    trackRedditSignUp(eventId);
    await fetch('/api/reddit/sign-up', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        conversionId: eventId,
        email: typeof email === 'string' ? email : undefined,
        clickId: touch && touch.acquisition_rdt_cid ? touch.acquisition_rdt_cid : undefined,
        eventSourceUrl: window.location?.href || undefined,
      }),
      keepalive: true,
    });
  } catch (_) {
    /* Reddit reporting must never block signup */
  }
  return { reported: true, eventId, touch };
}
