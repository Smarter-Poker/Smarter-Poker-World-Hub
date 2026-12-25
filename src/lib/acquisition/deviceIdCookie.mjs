/**
 * Signed First-Party Device ID Cookie (`sp_did`) & Verified Google OAuth Helper.
 *
 * 1. `sp_did` is a tamper-evident HttpOnly cookie (`<uuid>.<hmac24>`) stamped
 *    on `/i/[code]` and `/auth/signup` and read on verification/join routes so
 *    `fn_claim_kings_club_ad_offer(p_device_id)` enforces same-device multi-account
 *    anti-farming protection without any browser fingerprinting library.
 * 2. `isVerifiedGoogleOAuthUser(authUser)` returns true ONLY for genuine Google
 *    OAuth accounts with a confirmed, non-disposable email address, allowing
 *    instant 1-step phone-to-payout unlock (eliminating the email verification
 *    drop-off for Google signups while keeping 6-digit email verification for
 *    Email/Password and Facebook signups).
 */
import crypto from 'node:crypto';
import { isDisposableEmail } from '../antiAbuse.js';

export const DEVICE_ID_COOKIE = 'sp_did';
const DEVICE_COOKIE_MAX_AGE_SEC = 365 * 24 * 60 * 60;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function signingSecret(override) {
  return (
    override
    || process.env.EMAIL_VERIFY_SECRET
    || process.env.SUPABASE_SERVICE_ROLE_KEY
    || 'dev-device-cookie-fallback'
  ).trim();
}

function signDeviceId(uuid, secret) {
  return crypto
    .createHmac('sha256', signingSecret(secret))
    .update(`sp-did:${uuid.toLowerCase()}`)
    .digest('hex')
    .slice(0, 24);
}

function parseRawCookie(cookieHeader, name) {
  if (typeof cookieHeader !== 'string' || !cookieHeader) return '';
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return '';
}

export function verifySignedDeviceToken(rawToken, { secret } = {}) {
  if (typeof rawToken !== 'string') return null;
  const parts = rawToken.trim().split('.');
  if (parts.length !== 2) return null;
  const [uuid, sig] = parts;
  if (!UUID_RE.test(uuid) || !/^[0-9a-f]{24}$/i.test(sig)) return null;
  const expected = signDeviceId(uuid, secret);
  try {
    const ok = crypto.timingSafeEqual(
      Buffer.from(sig.toLowerCase(), 'utf8'),
      Buffer.from(expected, 'utf8'),
    );
    return ok ? uuid.toLowerCase() : null;
  } catch {
    return null;
  }
}

export function readDeviceIdFromRequest(req, { secret } = {}) {
  const raw = parseRawCookie(req?.headers?.cookie || '', DEVICE_ID_COOKIE);
  return verifySignedDeviceToken(raw, { secret });
}

export function appendSetCookie(res, cookieStr) {
  if (!res || typeof res.setHeader !== 'function') return;
  const existing = typeof res.getHeader === 'function' ? res.getHeader('Set-Cookie') : undefined;
  if (!existing) {
    res.setHeader('Set-Cookie', [cookieStr]);
  } else if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing, cookieStr]);
  } else {
    res.setHeader('Set-Cookie', [String(existing), cookieStr]);
  }
}

export function ensureDeviceIdCookie(req, res, { secret, secure } = {}) {
  const existing = readDeviceIdFromRequest(req, { secret });
  if (existing) return existing;
  const uuid = crypto.randomUUID().toLowerCase();
  const token = `${uuid}.${signDeviceId(uuid, secret)}`;
  const isSecure = typeof secure === 'boolean'
    ? secure
    : (process.env.NODE_ENV === 'production' || req?.headers?.['x-forwarded-proto'] === 'https');
  const attrs = [
    `${DEVICE_ID_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${DEVICE_COOKIE_MAX_AGE_SEC}`,
    'HttpOnly',
    'SameSite=Lax',
    ...(isSecure ? ['Secure'] : []),
  ];
  appendSetCookie(res, attrs.join('; '));
  return uuid;
}

/**
 * True ONLY for Google OAuth accounts whose email Google already verified and
 * that are not on a disposable inbox domain. Never returns true for Facebook
 * or email/password accounts.
 */
export function isVerifiedGoogleOAuthUser(authUser) {
  if (!authUser || typeof authUser !== 'object') return false;
  const email = typeof authUser.email === 'string' ? authUser.email.trim().toLowerCase() : '';
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return false;
  if (isDisposableEmail(email)) return false;

  const provider = String(authUser.app_metadata?.provider || '').trim().toLowerCase();
  const identities = Array.isArray(authUser.identities) ? authUser.identities : [];
  const googleIdentity = identities.find((i) => String(i?.provider || '').trim().toLowerCase() === 'google');

  if (provider !== 'google' && !googleIdentity) return false;
  const googleVerifiedFlag = googleIdentity?.identity_data?.email_verified;
  if (googleVerifiedFlag === false) return false;
  return Boolean(googleVerifiedFlag === true || authUser.email_confirmed_at);
}

/**
 * True ONLY for Facebook OAuth accounts whose email Facebook explicitly
 * confirmed (`email_verified === true` and Supabase `email_confirmed_at` set)
 * and that are not on a disposable inbox domain. Allows verified 1-Click
 * Facebook ad signups to unlock their KINGS CLUB offer immediately upon SMS
 * OTP without a redundant second 6-digit email code challenge.
 */
export function isVerifiedFacebookOAuthUser(authUser) {
  if (!authUser || typeof authUser !== 'object') return false;
  const email = typeof authUser.email === 'string' ? authUser.email.trim().toLowerCase() : '';
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return false;
  if (isDisposableEmail(email)) return false;

  const provider = String(authUser.app_metadata?.provider || '').trim().toLowerCase();
  const identities = Array.isArray(authUser.identities) ? authUser.identities : [];
  const fbIdentity = identities.find((i) => String(i?.provider || '').trim().toLowerCase() === 'facebook');

  if (provider !== 'facebook' && !fbIdentity) return false;
  const idVerified = fbIdentity?.identity_data?.email_verified;
  const metaVerified = authUser.user_metadata?.email_verified;
  if (idVerified === false || metaVerified === false || String(metaVerified).toLowerCase() === 'false') {
    return false;
  }
  const hasExplicitTrue = idVerified === true
    || metaVerified === true
    || String(metaVerified || '').trim().toLowerCase() === 'true';
  return Boolean(hasExplicitTrue && authUser.email_confirmed_at);
}
