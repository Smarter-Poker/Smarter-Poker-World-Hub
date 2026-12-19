/**
 * Client door for a successful signup & high-intent post-signup activation.
 * Fires the browser pixel event and sends the matching event_id through the
 * server Conversions API so Meta deduplicates them cleanly.
 * PostHog receives the first-touch campaign fields on signup.
 */
import { capture, identify, FunnelEvents } from '../analytics';
import { firstTouchMetadata } from '../acquisition/firstTouch.mjs';
import { newMetaEventId, trackMeta, trackMetaActivation } from './pixel';
import { splitFullName } from './conversionsApi.mjs';
import { trackRedditSignUp } from '../reddit/pixel';

export { splitFullName };

const DEDUPE_PREFIX = 'sp_signup_conversion_';
const ACTIVATION_PREFIX = 'sp_meta_activation_';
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
  } catch {
    return true;
  }
}

function claimActivationOnce(eventName, userId) {
  try {
    const key = `${ACTIVATION_PREFIX}${eventName}_${userId || 'anon'}`;
    if (window.localStorage.getItem(key)) return false;
    window.localStorage.setItem(key, '1');
    return true;
  } catch {
    return true;
  }
}

/**
 * @param {object} args
 * @param {string} args.userId
 * @param {string} [args.email]
 * @param {string} [args.firstName]
 * @param {string} [args.lastName]
 * @param {string} [args.fullName]
 * @param {string} [args.leadId]
 * @param {boolean} [args.posthog] When false, the caller already captured signup.
 * @param {object} [args.posthogProps]
 */
export async function reportSignupConversion({
  userId,
  email,
  firstName,
  lastName,
  fullName,
  leadId,
  posthog = true,
  posthogProps = {},
} = {}) {
  if (typeof window === 'undefined' || !userId) return { reported: false };
  if (!claimOnce(userId)) return { reported: false, duplicate: true };
  const touch = firstTouchMetadata();
  if (posthog) {
    try {
      identify(userId, touch);
      capture(FunnelEvents.SIGNUP, { ...touch, ...posthogProps });
    } catch {
      /* analytics must not block signup */
    }
  }
  const split = (!firstName || !lastName) && fullName ? splitFullName(fullName) : {};
  const resolvedFirst = typeof firstName === 'string' && firstName.trim() ? firstName.trim() : split.firstName;
  const resolvedLast = typeof lastName === 'string' && lastName.trim() ? lastName.trim() : split.lastName;

  const eventId = newMetaEventId();
  trackMeta('CompleteRegistration', {}, eventId);
  try {
    await fetch('/api/meta/complete-registration', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId,
        userId,
        email: typeof email === 'string' ? email : undefined,
        firstName: resolvedFirst,
        lastName: resolvedLast,
        fbclid: touch && touch.acquisition_fbclid ? touch.acquisition_fbclid : undefined,
        leadId: typeof leadId === 'string' ? leadId : undefined,
        eventSourceUrl: window.location?.href || undefined,
      }),
      keepalive: true,
    });
  } catch {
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
  } catch {
    /* Reddit reporting must never block signup */
  }
  return { reported: true, eventId, touch };
}

/**
 * Fire a once-per-user high-intent activation milestone to both Meta Pixel and
 * server-side CAPI (`PhoneVerified`, `FirstHandPlayed`, `FirstDrillCompleted`,
 * `FirstTriviaCompleted`, `StartTrial`).
 */
export async function reportMetaActivation({
  eventName,
  userId,
  email,
  firstName,
  lastName,
  customData,
} = {}) {
  if (typeof window === 'undefined' || !eventName) return { reported: false };
  if (!claimActivationOnce(eventName, userId)) return { reported: false, duplicate: true };
  const touch = firstTouchMetadata();
  const eventId = newMetaEventId();
  trackMetaActivation(eventName, customData || {}, eventId);
  try {
    await fetch('/api/meta/track-event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventName,
        eventId,
        userId: typeof userId === 'string' ? userId : undefined,
        email: typeof email === 'string' ? email : undefined,
        firstName: typeof firstName === 'string' ? firstName : undefined,
        lastName: typeof lastName === 'string' ? lastName : undefined,
        fbclid: touch && touch.acquisition_fbclid ? touch.acquisition_fbclid : undefined,
        customData: customData || undefined,
        eventSourceUrl: window.location?.href || undefined,
      }),
      keepalive: true,
    });
  } catch {
    /* best-effort telemetry */
  }
  return { reported: true, eventId };
}
