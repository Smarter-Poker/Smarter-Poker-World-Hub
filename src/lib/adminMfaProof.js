/**
 * Admin second-factor proof: the ONE verifier for the `mfa_session` and
 * `mfa_trusted_device` cookies, shared by the edge (middleware.ts) and the
 * Node handlers (src/lib/adminSecondFactor.js).
 *
 * Why this file exists (2026-12-08, review findings F6.1 / F1.3 / F2.4):
 * middleware.ts used to accept any cookie shaped `a.<recent number>.b` on
 * admin write routes and said the signature "is verified in the handler".
 * About forty admin handlers, including the SQL console, never did. A copied
 * admin token plus a made-up cookie reached every admin write.
 *
 * Token format (unchanged, minted by pages/api/auth/mfa/challenge.js and
 * check-trusted.js):
 *
 *   <userId>.<issuedAtMs>.<hex hmac-sha256 of "<userId>.<issuedAtMs>">
 *
 * Rules enforced here, all fail closed:
 *   - the signature is checked with Web Crypto `verify` (constant time);
 *   - the token must belong to the expected user (no expected user = refused);
 *   - it must not be older than its lifetime, and not issued in the future;
 *   - no signing secret = refused, never "skip the check".
 *
 * Pure module: Web Crypto only (available at the edge and in Node 18+), no
 * Node built-ins, no imports, no I/O. Safe in the edge runtime.
 */

export const MFA_SESSION_COOKIE = 'mfa_session';
export const MFA_TRUSTED_DEVICE_COOKIE = 'mfa_trusted_device';
export const MFA_SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12h, matches the mint
export const MFA_TRUSTED_DEVICE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30d, matches the mint
/** A token dated further ahead than this is refused (clock skew allowance). */
export const MFA_FUTURE_SKEW_MS = 2 * 60 * 1000;

const encoder = new TextEncoder();
const HEX_SHA256 = /^[0-9a-f]{64}$/i;
const ISSUED_AT = /^[0-9]{10,16}$/;

export const MFA_SIGNING_SECRET_MIN_LENGTH = 16;

/**
 * The one signing secret for the second-factor cookies, used by every mint
 * (pages/api/auth/mfa/challenge.js, check-trusted.js) and every verifier
 * (src/lib/mfaGate.js, middleware.ts, src/lib/adminSecondFactor.js).
 *
 * Only MFA_SESSION_SECRET (16 characters or more) is accepted (security review
 * F2.11, 2026-12-09). It used to fall back to SUPABASE_JWT_SECRET and then to
 * the service-role key, so one key served two purposes, rotating the database
 * key silently re-keyed every second-factor cookie, and an unset dedicated
 * secret degraded without anyone being told. Returns null when it is not
 * configured, and every caller treats null as "refuse" (503): a route that
 * needs the secret never signs or verifies with anything else.
 *
 * @param {Record<string, string | undefined>} [env]
 * @returns {{ secret: string, source: string } | null}
 */
export function resolveMfaSigningSecret(env = process.env) {
  const value = env?.MFA_SESSION_SECRET;
  if (typeof value === 'string' && value.length >= MFA_SIGNING_SECRET_MIN_LENGTH) {
    return { secret: value, source: 'MFA_SESSION_SECRET' };
  }
  return null;
}

function hexToBytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function bytesToHex(bytes) {
  let out = '';
  for (const b of new Uint8Array(bytes)) out += b.toString(16).padStart(2, '0');
  return out;
}

async function hmacKey(secret, usages) {
  return globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    usages
  );
}

/**
 * Constant-time comparison of two secrets. Both sides are HMAC'd with a
 * throwaway key first, so neither the length nor a matching prefix of the
 * real secret shows up in the timing. Empty or non-string input is never equal.
 */
export async function constantTimeSecretEquals(presented, expected) {
  if (typeof presented !== 'string' || typeof expected !== 'string') return false;
  if (!presented || !expected) return false;
  const key = await globalThis.crypto.subtle.generateKey(
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
  const mac = await globalThis.crypto.subtle.sign('HMAC', key, encoder.encode(expected));
  return globalThis.crypto.subtle.verify('HMAC', key, mac, encoder.encode(presented));
}

/** Mint a token. The mint routes and the tests call this; the format is the one above. */
export async function mintMfaProofToken(userId, issuedAtMs, secret) {
  if (typeof userId !== 'string' || !userId || userId.includes('.')) {
    throw new Error('mintMfaProofToken: a user id is required');
  }
  if (!Number.isSafeInteger(issuedAtMs) || issuedAtMs <= 0) {
    throw new Error('mintMfaProofToken: issuedAtMs must be a positive integer');
  }
  if (typeof secret !== 'string' || secret.length < 16) {
    throw new Error('mintMfaProofToken: a signing secret is required');
  }
  const payload = `${userId}.${issuedAtMs}`;
  const mac = await globalThis.crypto.subtle.sign('HMAC', await hmacKey(secret, ['sign']), encoder.encode(payload));
  return `${payload}.${bytesToHex(mac)}`;
}

/**
 * Verify one token. Never throws.
 *   { ok: true, userId, issuedAt }
 *   { ok: false, code }   code: missing | malformed | not_configured |
 *                               no_subject | bad_signature | wrong_user |
 *                               expired | future
 *
 * @param {string | null | undefined} token
 * @param {{ secret?: string, expectedUserId?: string, ttlMs?: number, now?: number }} [options]
 * @returns {Promise<{ ok: true, userId: string, issuedAt: number } | { ok: false, code: string }>}
 */
export async function verifyMfaProofToken(token, { secret, expectedUserId, ttlMs, now = Date.now() } = {}) {
  try {
    if (typeof token !== 'string' || !token) return { ok: false, code: 'missing' };
    const parts = token.split('.');
    if (parts.length !== 3) return { ok: false, code: 'malformed' };
    const [userId, issuedAtStr, signature] = parts;
    if (!userId || !ISSUED_AT.test(issuedAtStr) || !HEX_SHA256.test(signature)) {
      return { ok: false, code: 'malformed' };
    }
    if (typeof secret !== 'string' || secret.length < 16) return { ok: false, code: 'not_configured' };
    if (typeof expectedUserId !== 'string' || !expectedUserId) return { ok: false, code: 'no_subject' };
    if (!Number.isFinite(ttlMs) || ttlMs <= 0) return { ok: false, code: 'expired' };

    const valid = await globalThis.crypto.subtle.verify(
      'HMAC',
      await hmacKey(secret, ['verify']),
      hexToBytes(signature),
      encoder.encode(`${userId}.${issuedAtStr}`)
    );
    if (!valid) return { ok: false, code: 'bad_signature' };
    if (userId !== expectedUserId) return { ok: false, code: 'wrong_user' };

    const issuedAt = Number(issuedAtStr);
    if (issuedAt - now > MFA_FUTURE_SKEW_MS) return { ok: false, code: 'future' };
    if (now - issuedAt > ttlMs) return { ok: false, code: 'expired' };
    return { ok: true, userId, issuedAt };
  } catch {
    return { ok: false, code: 'malformed' };
  }
}

/**
 * Either cookie satisfies the gate (owner ruling 2026-08-04: one text code
 * every 30 days covers every gate). Returns the first valid proof, or the
 * most useful refusal.
 *
 * @param {{ sessionToken?: string | null, trustedToken?: string | null }} [cookies]
 * @param {{ secret?: string, expectedUserId?: string, now?: number }} [options]
 * @returns {Promise<{ ok: true, userId: string, issuedAt: number, trustedDevice: boolean } | { ok: false, code: string }>}
 */
export async function verifyMfaProofCookies(
  { sessionToken, trustedToken } = {},
  { secret, expectedUserId, now = Date.now() } = {}
) {
  const trusted = await verifyMfaProofToken(trustedToken, {
    secret, expectedUserId, ttlMs: MFA_TRUSTED_DEVICE_TTL_MS, now,
  });
  if (trusted.ok) return { ...trusted, trustedDevice: true };
  const session = await verifyMfaProofToken(sessionToken, {
    secret, expectedUserId, ttlMs: MFA_SESSION_TTL_MS, now,
  });
  if (session.ok) return { ...session, trustedDevice: false };
  // Report the refusal of whichever cookie was actually presented.
  const refusal = session.code !== 'missing' ? session : trusted;
  return { ok: false, code: refusal.code };
}

/** Read one cookie out of a Cookie header. */
export function readCookie(header, name) {
  if (typeof header !== 'string' || !header) return null;
  for (const part of header.split(/;\s*/)) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    if (part.slice(0, eq).trim() !== name) continue;
    const raw = part.slice(eq + 1);
    try { return decodeURIComponent(raw); } catch { return raw; }
  }
  return null;
}

/**
 * The `sub` claim of a bearer JWT, read WITHOUT verifying the signature.
 *
 * Edge use only: the edge cannot verify the session token, so it binds the
 * second-factor cookie to the user the bearer CLAIMS to be. That is safe
 * because the handler then verifies the same bearer: a forged bearer dies
 * there, and a real bearer for user A never matches a cookie signed for
 * user B here. Returns null when the header is not a three-part JWT with a
 * string `sub`.
 */
export function unverifiedBearerSubject(authorizationHeader) {
  if (typeof authorizationHeader !== 'string' || !authorizationHeader.startsWith('Bearer ')) return null;
  const token = authorizationHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const binary = globalThis.atob(padded);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const claims = JSON.parse(new TextDecoder().decode(bytes));
    return typeof claims?.sub === 'string' && claims.sub ? claims.sub : null;
  } catch {
    return null;
  }
}

/** Operator-safe wording for each refusal code. Title Case, no secrets. */
export function mfaRefusalMessage(code) {
  switch (code) {
    case 'not_configured': return 'Second Factor Service Is Not Configured';
    case 'expired': return 'Second Factor Expired. Confirm Your Text Code Again At /auth/mfa';
    case 'missing': return 'A Verified Second Factor Is Required. Confirm Your Text Code At /auth/mfa';
    default: return 'Second Factor Could Not Be Verified. Confirm Your Text Code Again At /auth/mfa';
  }
}
