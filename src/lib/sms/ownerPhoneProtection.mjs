/**
 * Canonical Owner Handset Protection (SMS Suppression Immunity)
 * =============================================================
 * Ensures accidental/spoofed inbound STOP keywords or transient carrier
 * rejection codes (e.g. 30005 / 21610) can never deactivate the owner handset
 * in `newsletter_subscribers`, insert an owner hash into
 * `smarter_private.sms_suppressed_numbers`, or scrub `profiles.phone` on
 * `OWNER_USER_ID`.
 */

export const OWNER_USER_ID = '47965354-0e56-43ef-931c-ddaab82af765';
export const DEFAULT_OWNER_SMS_PHONE = '+17088863172';

const OWNER_PHONE_ENV_KEYS = Object.freeze([
  'OWNER_ALERT_PHONE',
  'OWNER_ALERT_SMS_TO',
  'OWNER_ALERT_PHONE_E164',
  'OWNER_FORWARD_SMS_PHONE',
  'ALERT_SMS_TO',
]);

export function normalizeUsPhoneE164(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  const digits = s.replace(/\D/g, '');
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
  if (s.startsWith('+') && digits.length >= 10 && digits.length <= 15) {
    return `+${digits}`;
  }
  return null;
}

export function getProtectedOwnerPhones(env = process.env) {
  const set = new Set([DEFAULT_OWNER_SMS_PHONE]);
  const src = env && typeof env === 'object' ? env : {};
  for (const key of OWNER_PHONE_ENV_KEYS) {
    const norm = normalizeUsPhoneE164(src[key]);
    if (norm) set.add(norm);
  }
  return set;
}

export function isProtectedOwnerPhone({ phone, matchedProfiles = null, env = process.env } = {}) {
  if (
    Array.isArray(matchedProfiles) &&
    matchedProfiles.some((p) => p && String(p.id || '').trim() === OWNER_USER_ID)
  ) {
    return true;
  }
  const norm = normalizeUsPhoneE164(phone);
  if (!norm) return false;
  return getProtectedOwnerPhones(env).has(norm);
}
