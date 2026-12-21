/**
 * Server-Only 6-Digit Email Verification Code & Claim-IP Hashing Helpers.
 *
 * Eliminates mobile In-App Browser (Facebook / Instagram) tab-switching drop-off
 * by letting players type a 6-digit code directly inside /hub/verify-phone or the
 * persistent in-app unlock banner (while keeping the 1-click email link intact).
 *
 * Security invariants:
 *   - Cryptographically random 6-digit code via crypto.randomInt(100000, 1000000).
 *   - Stored ONLY as HMAC-SHA256(secret, "email-code:" + userId + ":" + lowerEmail + ":" + code).
 *   - Constant-time comparison via crypto.timingSafeEqual.
 *   - 30-minute TTL, max 5 failed attempts, 60-second resend cooldown.
 */
import crypto from 'node:crypto';

export const EMAIL_CODE_TTL_MS = 30 * 60 * 1000;
export const EMAIL_CODE_MAX_ATTEMPTS = 5;
export const EMAIL_CODE_RESEND_COOLDOWN_MS = 60 * 1000;

function codeSecret(override) {
  return (
    override
    || process.env.EMAIL_VERIFY_SECRET
    || process.env.SUPABASE_SERVICE_ROLE_KEY
    || 'dev-email-verify-code-fallback'
  ).trim();
}

export function generateSixDigitEmailCode() {
  return String(crypto.randomInt(100000, 1000000));
}

export function normalizeSixDigitEmailCode(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  return /^\d{6}$/.test(digits) ? digits : '';
}

export function hashEmailVerifyCode({ userId, email, code, secret } = {}) {
  const cleanCode = normalizeSixDigitEmailCode(code);
  const cleanUser = String(userId || '').trim().toLowerCase();
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanCode || !cleanUser || !cleanEmail) return '';
  return crypto
    .createHmac('sha256', codeSecret(secret))
    .update(`email-code:${cleanUser}:${cleanEmail}:${cleanCode}`)
    .digest('hex');
}

export function verifyEmailVerifyCodeHash({ userId, email, code, expectedHash, secret } = {}) {
  if (typeof expectedHash !== 'string' || !/^[0-9a-f]{64}$/i.test(expectedHash.trim())) {
    return false;
  }
  const actual = hashEmailVerifyCode({ userId, email, code, secret });
  if (!actual || actual.length !== 64) return false;
  try {
    return crypto.timingSafeEqual(
      Buffer.from(actual, 'hex'),
      Buffer.from(expectedHash.trim().toLowerCase(), 'hex'),
    );
  } catch {
    return false;
  }
}

export function hashClaimIpAddress(rawIp, secret) {
  const ip = String(rawIp || '').split(',')[0].trim().toLowerCase();
  if (!ip || ip.length > 64) return '';
  return crypto
    .createHmac('sha256', codeSecret(secret))
    .update(`claim-ip:${ip}`)
    .digest('hex');
}

export function maskEmailAddress(rawEmail) {
  const clean = String(rawEmail || '').trim().toLowerCase();
  const at = clean.indexOf('@');
  if (at < 1) return '';
  const local = clean.slice(0, at);
  const domain = clean.slice(at + 1);
  if (local.length <= 2) return `${local[0]}***@${domain}`;
  return `${local[0]}${local[1]}***@${domain}`;
}
