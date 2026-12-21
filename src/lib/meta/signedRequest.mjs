/**
 * Meta `signed_request` HMAC-SHA256 verifier.
 *
 * Used by Facebook Data Deletion Callback (`POST /api/auth/facebook-data-deletion`)
 * and Deauthorize Callback (`POST /api/auth/facebook-deauthorize`) to verify
 * that incoming compliance webhooks genuinely originate from Meta for App
 * `838993589254717` (Smarter Poker).
 *
 * Format defined by Meta:
 *   `<base64url(hmac_sha256_sig)>.<base64url(json_payload)>`
 *
 * Fail-closed: rejects missing secret, malformed structure, unsupported
 * algorithm, invalid JSON, missing `user_id`, or signature mismatch using
 * constant-time `timingSafeEqual`.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';

const FB_USER_ID_RE = /^[0-9]{4,40}$/;

function decodeBase64UrlToBuffer(segment) {
  if (typeof segment !== 'string' || !segment || !/^[A-Za-z0-9_-]+={0,2}$/.test(segment)) {
    return null;
  }
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  try {
    return Buffer.from(normalized + pad, 'base64');
  } catch {
    return null;
  }
}

/**
 * Create a valid Meta `signed_request` string (for tests and local verification).
 */
export function createMetaSignedRequest(payload, appSecret) {
  const secret = String(appSecret || '').trim();
  if (!secret) throw new Error('appSecret is required');
  const encodedPayload = Buffer.from(
    JSON.stringify({ algorithm: 'HMAC-SHA256', ...payload }),
    'utf8'
  ).toString('base64url');
  const sig = createHmac('sha256', secret).update(encodedPayload).digest().toString('base64url');
  return `${sig}.${encodedPayload}`;
}

/**
 * Verify a Meta `signed_request` against `appSecret`.
 * Returns `{ ok: true, userId, issuedAt, payload }` or `{ ok: false, reason }`.
 */
export function verifyMetaSignedRequest(signedRequest, appSecret) {
  const secret = String(appSecret || '').trim();
  if (!secret) {
    return { ok: false, reason: 'secret_unconfigured' };
  }
  if (typeof signedRequest !== 'string' || !signedRequest.trim()) {
    return { ok: false, reason: 'missing_signed_request' };
  }
  const parts = signedRequest.trim().split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { ok: false, reason: 'malformed_signed_request' };
  }
  const [encodedSig, encodedPayload] = parts;
  const sigBuf = decodeBase64UrlToBuffer(encodedSig);
  const payloadBuf = decodeBase64UrlToBuffer(encodedPayload);
  if (!sigBuf || !payloadBuf || sigBuf.length !== 32) {
    return { ok: false, reason: 'invalid_encoding' };
  }

  let payload;
  try {
    payload = JSON.parse(payloadBuf.toString('utf8'));
  } catch {
    return { ok: false, reason: 'invalid_json' };
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, reason: 'invalid_payload' };
  }
  if (String(payload.algorithm || '').toUpperCase() !== 'HMAC-SHA256') {
    return { ok: false, reason: 'unsupported_algorithm' };
  }

  const expectedSig = createHmac('sha256', secret).update(encodedPayload).digest();
  if (expectedSig.length !== sigBuf.length || !timingSafeEqual(expectedSig, sigBuf)) {
    return { ok: false, reason: 'invalid_signature' };
  }

  const userId = String(payload.user_id || '').trim();
  if (!FB_USER_ID_RE.test(userId)) {
    return { ok: false, reason: 'invalid_user_id' };
  }

  const issuedAt = Number.isFinite(Number(payload.issued_at)) ? Number(payload.issued_at) : null;
  return {
    ok: true,
    userId,
    issuedAt,
    payload,
  };
}
