/**
 * Client door for a successful signup, high-intent post-signup activation,
 * and Stripe purchase pixel deduplication.
 *
 * Fires the browser pixel event and sends the matching event_id through the
 * authenticated server Conversions API so Meta deduplicates them cleanly
 * while rejecting unauthenticated bots.
 *
 * PostHog receives permanent first-touch person properties (`$set_once`)
 * including `iab_source`, `auth_method`, `utm_*`, and `has_fbclid`.
 */
import { capture, identify, FunnelEvents } from '../analytics';
import { firstTouchMetadata } from '../acquisition/firstTouch.mjs';
import { newMetaEventId, trackMeta, trackMetaActivation } from './pixel';
import { splitFullName } from './nameParts.mjs';
import {
  META_ATTR_COOKIE_NAME,
  parseMetaAttrCookie,
  readBrowserCookie,
} from './attributionCookie.mjs';
import { detectInAppBrowser } from '../auth/inAppBrowser.mjs';
import { trackRedditSignUp } from '../reddit/pixel';

export { splitFullName };

const DEDUPE_PREFIX = 'sp_signup_conversion_';
const ACTIVATION_PREFIX = 'sp_meta_activation_';
const PURCHASE_PREFIX = 'sp_meta_purchase_';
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

function claimActivationOnce(eventName, userId, dedupeKey = '') {
  try {
    const suffix = dedupeKey ? `_${dedupeKey}` : '';
    const key = `${ACTIVATION_PREFIX}${eventName}_${userId || 'anon'}${suffix}`;
    if (window.localStorage.getItem(key)) return false;
    window.localStorage.setItem(key, '1');
    return true;
  } catch {
    return true;
  }
}

function claimPurchaseOnce(sessionId) {
  try {
    const key = `${PURCHASE_PREFIX}${sessionId}`;
    if (window.localStorage.getItem(key)) return false;
    window.localStorage.setItem(key, '1');
    return true;
  } catch {
    return true;
  }
}

function readFirstPartyAttrCookie() {
  try {
    return parseMetaAttrCookie(readBrowserCookie(META_ATTR_COOKIE_NAME));
  } catch {
    return null;
  }
}

export function resolveIabSource(userAgent) {
  const ua = typeof userAgent === 'string'
    ? userAgent
    : typeof navigator !== 'undefined'
      ? navigator.userAgent || ''
      : '';
  const info = detectInAppBrowser(ua);
  if (info.isMessengerIAB) return 'messenger_iab';
  if (info.isInstagramIAB) return 'instagram_iab';
  if (info.isFacebookIAB) return 'facebook_iab';
  if (info.isInAppBrowser) return 'other_webview';
  if (/CriOS|Chrome/i.test(ua) && !/Edg/i.test(ua)) return 'chrome';
  if (/Safari/i.test(ua) && !/Chrome|CriOS/i.test(ua)) return 'safari';
  return 'web';
}

export function buildPosthogSetOnceProperties({ touch = {}, cookieAttr = null, authMethod = '', userAgent } = {}) {
  const fbclid = touch.acquisition_fbclid || cookieAttr?.fbclid || '';
  const utmSource = touch.acquisition_utm_source || cookieAttr?.utmSource || '';
  const utmMedium = touch.acquisition_utm_medium || cookieAttr?.utmMedium || '';
  const utmCampaign = touch.acquisition_utm_campaign || cookieAttr?.utmCampaign || '';
  const utmContent = touch.acquisition_utm_content || cookieAttr?.utmContent || '';
  const utmTerm = touch.acquisition_utm_term || cookieAttr?.utmTerm || '';
  const out = {
    iab_source: resolveIabSource(userAgent),
    has_fbclid: Boolean(fbclid),
  };
  if (authMethod) out.auth_method = String(authMethod).trim().toLowerCase();
  if (utmSource) out.first_utm_source = utmSource;
  if (utmMedium) out.first_utm_medium = utmMedium;
  if (utmCampaign) out.first_utm_campaign = utmCampaign;
  if (utmContent) out.first_utm_content = utmContent;
  if (utmTerm) out.first_utm_term = utmTerm;
  if (cookieAttr?.leadId) out.has_meta_lead_id = true;
  return out;
}

async function resolveClientAccessToken(explicitToken) {
  if (typeof explicitToken === 'string' && explicitToken.trim().length > 20) {
    return explicitToken.trim();
  }
  try {
    const mod = await import('../supabase');
    const sb = mod?.supabase;
    if (sb?.auth?.getSession) {
      const { data } = await sb.auth.getSession();
      const token = data?.session?.access_token;
      if (typeof token === 'string' && token.length > 20) return token;
    }
  } catch {
    /* best-effort auth token resolution */
  }
  return '';
}

/**
 * @param {object} args
 * @param {string} args.userId
 * @param {string} [args.email]
 * @param {string} [args.firstName]
 * @param {string} [args.lastName]
 * @param {string} [args.fullName]
 * @param {string} [args.leadId]
 * @param {string} [args.authMethod] e.g. 'facebook' | 'google' | 'email'
 * @param {string} [args.accessToken]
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
  authMethod,
  accessToken,
  posthog = true,
  posthogProps = {},
} = {}) {
  if (typeof window === 'undefined' || !userId) return { reported: false };
  if (!claimOnce(userId)) return { reported: false, duplicate: true };
  const touch = firstTouchMetadata();
  const cookieAttr = readFirstPartyAttrCookie();
  const setOnce = buildPosthogSetOnceProperties({ touch, cookieAttr, authMethod });

  if (posthog) {
    try {
      identify(userId, touch, setOnce);
      capture(FunnelEvents.SIGNUP, { ...touch, ...setOnce, ...posthogProps });
    } catch {
      /* analytics must not block signup */
    }
  } else {
    try {
      identify(userId, {}, setOnce);
    } catch {
      /* best-effort $set_once stamp when caller already emitted SIGNUP */
    }
  }

  const split = (!firstName || !lastName) && fullName ? splitFullName(fullName) : {};
  const resolvedFirst = typeof firstName === 'string' && firstName.trim() ? firstName.trim() : split.firstName;
  const resolvedLast = typeof lastName === 'string' && lastName.trim() ? lastName.trim() : split.lastName;
  const resolvedFbclid = (touch && touch.acquisition_fbclid) || cookieAttr?.fbclid || undefined;
  const resolvedLeadId =
    (typeof leadId === 'string' && leadId.trim()) ||
    cookieAttr?.leadId ||
    undefined;

  const eventId = newMetaEventId();
  trackMeta('CompleteRegistration', {}, eventId);
  try {
    const token = await resolveClientAccessToken(accessToken);
    if (token) {
      await fetch('/api/meta/complete-registration', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          eventId,
          firstName: resolvedFirst,
          lastName: resolvedLast,
          fbclid: resolvedFbclid,
          leadId: resolvedLeadId,
          eventSourceUrl: window.location?.href || undefined,
        }),
        keepalive: true,
      });
    }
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
  return { reported: true, eventId, touch, setOnce };
}

/**
 * Fire a once-per-user high-intent activation milestone to both Meta Pixel and
 * authenticated server-side CAPI (`PhoneVerified`, `FirstHandPlayed`,
 * `FirstDrillCompleted`, `FirstTriviaCompleted`, `StartTrial`).
 */
export async function reportMetaActivation({
  eventName,
  userId,
  firstName,
  lastName,
  dedupeKey,
  accessToken,
  customData,
} = {}) {
  if (typeof window === 'undefined' || !eventName) return { reported: false };
  if (!claimActivationOnce(eventName, userId, dedupeKey)) return { reported: false, duplicate: true };
  const touch = firstTouchMetadata();
  const cookieAttr = readFirstPartyAttrCookie();
  const resolvedFbclid = (touch && touch.acquisition_fbclid) || cookieAttr?.fbclid || undefined;
  const eventId = newMetaEventId();
  trackMetaActivation(eventName, customData || {}, eventId);
  try {
    const token = await resolveClientAccessToken(accessToken);
    if (token) {
      await fetch('/api/meta/track-event', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          eventName,
          eventId,
          dedupeKey: typeof dedupeKey === 'string' ? dedupeKey : undefined,
          firstName: typeof firstName === 'string' ? firstName : undefined,
          lastName: typeof lastName === 'string' ? lastName : undefined,
          fbclid: resolvedFbclid,
          customData: customData || undefined,
          eventSourceUrl: window.location?.href || undefined,
        }),
        keepalive: true,
      });
    }
  } catch {
    /* best-effort telemetry */
  }
  return { reported: true, eventId };
}

/**
 * Fire browser-side Meta Pixel `Purchase` or `StartTrial` on Stripe checkout
 * completion using the exact deterministic `eventId = stripe_cs_<sessionId>`
 * emitted server-side by `pages/api/store/webhooks/stripe.js`, guaranteeing
 * 1:1 deduplication without letting clients forge server-side revenue CAPI.
 */
export function reportMetaPurchasePixel({
  eventName = 'Purchase',
  sessionId,
  value,
  currency = 'USD',
  customData = {},
} = {}) {
  if (typeof window === 'undefined' || !sessionId) return { reported: false };
  const cleanSession = String(sessionId).trim();
  if (!cleanSession || !claimPurchaseOnce(cleanSession)) return { reported: false, duplicate: true };
  const eventId = `stripe_cs_${cleanSession}`;
  const params = {
    ...customData,
    currency: String(currency || 'USD').toUpperCase(),
    ...(Number.isFinite(Number(value)) && Number(value) >= 0
      ? { value: Math.round(Number(value) * 100) / 100 }
      : {}),
  };
  const cleanName = eventName === 'StartTrial' ? 'StartTrial' : 'Purchase';
  trackMetaActivation(cleanName, params, eventId);
  return { reported: true, eventId };
}
