/**
 * P5-24 — HMAC-Signed "Verified by Club Commander" Bankroll Seal (`verification_seal_v1`)
 *
 * Produces deterministic, tamper-evident HMAC-SHA256 verification seals for
 * completed Club Commander sessions synced into World Hub Bankroll (`bankroll_ledger`).
 */
import crypto from 'node:crypto';

export const VERIFICATION_SEAL_VERSION = 'verification_seal_v1';
export const VERIFIED_COMMANDER_LABEL = 'Verified by Club Commander';

function canonicalSealPayload({
  userId,
  sessionId,
  venueId,
  grossIn,
  grossOut,
  entryDate,
}) {
  return [
    VERIFICATION_SEAL_VERSION,
    String(userId || '').trim(),
    String(sessionId || '').trim(),
    String(venueId ?? '').trim(),
    (Math.round((Number(grossIn) || 0) * 100) / 100).toFixed(2),
    (Math.round((Number(grossOut) || 0) * 100) / 100).toFixed(2),
    String(entryDate || '').trim(),
  ].join('|');
}

/**
 * Mint an HMAC-SHA256 `verification_seal_v1` string.
 */
export function signCommanderVerificationSeal(payload, secret) {
  const key = String(secret || '').trim();
  if (!key) {
    throw new Error('Verification seal secret is required');
  }
  const canonical = canonicalSealPayload(payload);
  const digest = crypto
    .createHmac('sha256', key)
    .update(canonical, 'utf8')
    .digest('hex');
  return `${VERIFICATION_SEAL_VERSION}:${digest}`;
}

/**
 * Constant-time verification of a `verification_seal_v1` string.
 */
export function verifyCommanderVerificationSeal(seal, payload, secret) {
  const raw = String(seal || '').trim();
  const key = String(secret || '').trim();
  if (!raw || !key || !raw.startsWith(`${VERIFICATION_SEAL_VERSION}:`)) {
    return false;
  }
  const expected = signCommanderVerificationSeal(payload, key);
  const a = Buffer.from(raw, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function buildVerifiedSessionNotes(seal, extraNotes = '') {
  const prefix = `[${VERIFIED_COMMANDER_LABEL} | ${seal}]`;
  const cleanedExtra = String(extraNotes || '').trim();
  return cleanedExtra ? `${prefix} ${cleanedExtra}`.slice(0, 500) : prefix;
}
