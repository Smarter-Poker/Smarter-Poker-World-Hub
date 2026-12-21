/**
 * Lightweight browser-only activation milestone helper for high-intent
 * post-signup conversion events (`PhoneVerified`, `FirstHandPlayed`,
 * `FirstDrillCompleted`, `FirstTriviaCompleted`, `StartTrial`).
 *
 * Kept intentionally free of signup/Reddit/OAuth helpers so Training and
 * Academy bundles never pull unrelated conversion modules into their graph.
 */
import { firstTouchMetadata } from '../acquisition/firstTouch.mjs';
import { newMetaEventId, trackMetaActivation } from './pixel';

const ACTIVATION_PREFIX = 'sp_meta_activation_';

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

function readFbclidFromFirstPartyCookie() {
  try {
    if (typeof document === 'undefined' || !document.cookie) return '';
    const pairs = document.cookie.split(';');
    for (const pair of pairs) {
      const idx = pair.indexOf('=');
      if (idx === -1) continue;
      if (pair.slice(0, idx).trim() !== 'sp_meta_attr') continue;
      const parsed = JSON.parse(decodeURIComponent(pair.slice(idx + 1).trim()));
      return typeof parsed?.fbclid === 'string' ? parsed.fbclid.trim() : '';
    }
  } catch {
    /* ignore malformed cookie */
  }
  return '';
}

async function resolveActivationAccessToken(explicitToken) {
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
 * Fire a once-per-user high-intent activation milestone to both Meta Pixel and
 * authenticated server-side CAPI (`/api/meta/track-event`).
 */
export async function reportMetaActivation({
  eventName,
  userId,
  firstName,
  lastName,
  phone,
  dedupeKey,
  accessToken,
  customData,
} = {}) {
  if (typeof window === 'undefined' || !eventName) return { reported: false };
  if (!claimActivationOnce(eventName, userId, dedupeKey)) return { reported: false, duplicate: true };
  const touch = firstTouchMetadata();
  const resolvedFbclid = (touch && touch.acquisition_fbclid) || readFbclidFromFirstPartyCookie() || undefined;
  const eventId = newMetaEventId();
  trackMetaActivation(eventName, customData || {}, eventId);
  try {
    const token = await resolveActivationAccessToken(accessToken);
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
          phone: typeof phone === 'string' && phone.trim() ? phone.trim() : undefined,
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
