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
 * Token format (minted by pages/api/auth/mfa/challenge.js and
 * check-trusted.js through src/lib/mfaGate.js signMfaProofToken):
 *
 *   <userId>.<issuedAtMs>.<proofEpoch>.<hex hmac-sha256 of "<userId>.<issuedAtMs>.<proofEpoch>">
 *
 * THE PROOF EPOCH (2026-12-10, finding F2.12). A proof used to stay valid
 * after a password change, a re-enrolment or a turned-off factor, because
 * nothing in the signed payload could be moved on the server. The mint now
 * signs the factor row's user_mfa_factors.proof_epoch (NULL read as 0) into
 * the token, and raising that counter (src/lib/mfaProofEpoch.js) voids every
 * proof minted before. A token minted before this change has three parts,
 *   <userId>.<issuedAtMs>.<hex hmac-sha256 of "<userId>.<issuedAtMs>">,
 * and is read as epoch 0, so existing sessions keep working until the first
 * raise. The two forms sign different strings, so neither can be turned into
 * the other.
 *
 * WHO CHECKS THE EPOCH. This module only compares a token's epoch with
 * `minEpoch` when the caller passes one. The edge (middleware.ts) cannot read
 * the database and passes none: it checks signature, user, lifetime and
 * issue time only. The Node verifiers read the current epoch and pass it:
 * src/lib/adminSecondFactor.js (every admin route) and src/lib/mfaGate.js
 * (the step-up gates, which parse the same format).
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
const PROOF_EPOCH = /^[0-9]{1,9}$/;

/** A factor row's proof epoch. NULL, missing or not a non-negative integer reads as 0. */
export function proofEpochOf(row) {
  const value = row?.proof_epoch;
  return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

/**
 * The signing secret, resolved in the SAME order the mint uses
 * (pages/api/auth/mfa/challenge.js, check-trusted.js, src/lib/mfaGate.js).
 * The dedicated secret wins, then the Supabase JWT secret (what production
 * signs with). The service-role key is never a signing key (2026-12-10): it
 * is a database credential, and the fallback existed only for a deployment
 * with neither secret, which production is not (SUPABASE_JWT_SECRET is set on
 * hub-vanguard). Every mint and verifier resolves through this one function.
 * Returns null when nothing is configured, and every caller treats null as
 * "refuse".
 *
 * @param {Record<string, string | undefined>} [env]
 * @returns {{ secret: string, source: string } | null}
 */
export function resolveMfaSigningSecret(env = process.env) {
  const candidates = [
    ['MFA_SESSION_SECRET', env?.MFA_SESSION_SECRET],
    ['SUPABASE_JWT_SECRET', env?.SUPABASE_JWT_SECRET],
  ];
  for (const [source, value] of candidates) {
    if (typeof value === 'string' && value.length >= 16) return { secret: value, source };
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

/** Mint a token. The tests call this; the format is the one above (src/lib/mfaGate.js signMfaProofToken is its Node twin). */
export async function mintMfaProofToken(userId, issuedAtMs, secret, proofEpoch = 0) {
  if (typeof userId !== 'string' || !userId || userId.includes('.')) {
    throw new Error('mintMfaProofToken: a user id is required');
  }
  if (!Number.isSafeInteger(issuedAtMs) || issuedAtMs <= 0) {
    throw new Error('mintMfaProofToken: issuedAtMs must be a positive integer');
  }
  if (typeof secret !== 'string' || secret.length < 16) {
    throw new Error('mintMfaProofToken: a signing secret is required');
  }
  if (!Number.isSafeInteger(proofEpoch) || proofEpoch < 0 || !PROOF_EPOCH.test(String(proofEpoch))) {
    throw new Error('mintMfaProofToken: proofEpoch must be a non-negative integer');
  }
  const payload = `${userId}.${issuedAtMs}.${proofEpoch}`;
  const mac = await globalThis.crypto.subtle.sign('HMAC', await hmacKey(secret, ['sign']), encoder.encode(payload));
  return `${payload}.${bytesToHex(mac)}`;
}

/**
 * Verify one token. Never throws.
 *   { ok: true, userId, issuedAt, epoch }
 *   { ok: false, code }   code: missing | malformed | not_configured |
 *                               no_subject | bad_signature | wrong_user |
 *                               expired | future | superseded
 *
 * `minEpoch` is the factor's current proof epoch, read by a Node caller. A
 * token signed with a lower epoch is `superseded`. Without it (the edge) the
 * epoch is not compared.
 *
 * @param {string | null | undefined} token
 * @param {{ secret?: string, expectedUserId?: string, ttlMs?: number, now?: number, minEpoch?: number }} [options]
 * @returns {Promise<{ ok: true, userId: string, issuedAt: number, epoch: number } | { ok: false, code: string }>}
 */
export async function verifyMfaProofToken(token, { secret, expectedUserId, ttlMs, now = Date.now(), minEpoch } = {}) {
  try {
    if (typeof token !== 'string' || !token) return { ok: false, code: 'missing' };
    const parts = token.split('.');
    if (parts.length !== 3 && parts.length !== 4) return { ok: false, code: 'malformed' };
    const [userId, issuedAtStr] = parts;
    const epochStr = parts.length === 4 ? parts[2] : null;
    const signature = parts[parts.length - 1];
    if (!userId || !ISSUED_AT.test(issuedAtStr) || !HEX_SHA256.test(signature)) {
      return { ok: false, code: 'malformed' };
    }
    if (epochStr !== null && !PROOF_EPOCH.test(epochStr)) return { ok: false, code: 'malformed' };
    const signedPayload = epochStr === null ? `${userId}.${issuedAtStr}` : `${userId}.${issuedAtStr}.${epochStr}`;
    if (typeof secret !== 'string' || secret.length < 16) return { ok: false, code: 'not_configured' };
    if (typeof expectedUserId !== 'string' || !expectedUserId) return { ok: false, code: 'no_subject' };
    if (!Number.isFinite(ttlMs) || ttlMs <= 0) return { ok: false, code: 'expired' };

    const valid = await globalThis.crypto.subtle.verify(
      'HMAC',
      await hmacKey(secret, ['verify']),
      hexToBytes(signature),
      encoder.encode(signedPayload)
    );
    if (!valid) return { ok: false, code: 'bad_signature' };
    if (userId !== expectedUserId) return { ok: false, code: 'wrong_user' };

    const issuedAt = Number(issuedAtStr);
    if (issuedAt - now > MFA_FUTURE_SKEW_MS) return { ok: false, code: 'future' };
    if (now - issuedAt > ttlMs) return { ok: false, code: 'expired' };
    // A token from before the epoch existed is epoch 0.
    const epoch = epochStr === null ? 0 : Number(epochStr);
    if (minEpoch !== undefined && minEpoch !== null) {
      // A caller that asks for the comparison must give a real number; a
      // garbled current epoch is a refusal, never a skipped check.
      if (!Number.isSafeInteger(minEpoch) || minEpoch < 0) return { ok: false, code: 'superseded' };
      if (epoch < minEpoch) return { ok: false, code: 'superseded' };
    }
    return { ok: true, userId, issuedAt, epoch };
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
 * @param {{ secret?: string, expectedUserId?: string, now?: number, minEpoch?: number }} [options]
 * @returns {Promise<{ ok: true, userId: string, issuedAt: number, epoch: number, trustedDevice: boolean } | { ok: false, code: string }>}
 */
export async function verifyMfaProofCookies(
  { sessionToken, trustedToken } = {},
  { secret, expectedUserId, now = Date.now(), minEpoch } = {}
) {
  const trusted = await verifyMfaProofToken(trustedToken, {
    secret, expectedUserId, ttlMs: MFA_TRUSTED_DEVICE_TTL_MS, now, minEpoch,
  });
  if (trusted.ok) return { ...trusted, trustedDevice: true };
  const session = await verifyMfaProofToken(sessionToken, {
    secret, expectedUserId, ttlMs: MFA_SESSION_TTL_MS, now, minEpoch,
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

/**
 * The claims of a bearer JWT, decoded WITHOUT verifying the signature, or
 * null. Edge use only, for the same reason as unverifiedBearerSubject above:
 * the handler verifies the same bearer (src/lib/adminSecondFactor.js) before
 * anything it says is trusted.
 */
export function unverifiedBearerClaims(authorizationHeader) {
  if (typeof authorizationHeader !== 'string' || !authorizationHeader.startsWith('Bearer ')) return null;
  const parts = authorizationHeader.slice(7).trim().split('.');
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const binary = globalThis.atob(padded);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const claims = JSON.parse(new TextDecoder().decode(bytes));
    return claims && typeof claims === 'object' ? claims : null;
  } catch {
    return null;
  }
}

/** How long an authenticator (aal2) sign-in stands in for a proof cookie: the session cookie's 12 hours. */
export const TOTP_PROOF_TTL_MS = MFA_SESSION_TTL_MS;

/**
 * THE AUTHENTICATOR APP AS A SECOND-FACTOR PROOF (2026-12-11, wave 2).
 *
 * Supabase Auth MFA puts `aal: 'aal2'` and an `amr` entry
 * `{ method: 'totp', timestamp: <seconds> }` into the signed access token
 * once a code from the authenticator app has been verified for that sign-in.
 * Club Arena and Club Commander staff doors read exactly that. This decides
 * whether a set of claims is such a proof for `expectedUserId`:
 *
 *   - the subject is the expected user (no expected user = refused);
 *   - aal is 'aal2' AND the amr names 'totp' with a numeric timestamp (an
 *     aal2 from any other method is not this factor);
 *   - the code was verified within `ttlMs` (default 12 hours) and not in the
 *     future;
 *   - when `notBefore` (ms) is given, the code was verified at or after it.
 *     The Node verifier passes the factor row's last change (updated_at,
 *     which raising the proof epoch moves), so a password change, a factor
 *     change or Sign Out Everywhere voids an authenticator sign-in made
 *     before it exactly as it voids an older cookie.
 *
 * Pure: it does not check the token's signature. The edge calls it on
 * unverified claims to let the request reach the handler; the handler calls
 * it on claims whose signature it verified.
 *
 * @param {any} claims
 * @param {{ expectedUserId?: string, now?: number, ttlMs?: number, notBefore?: number }} [options]
 * @returns {{ ok: true, verifiedAt: number } | { ok: false, code: string }}
 */
export function totpProofFromClaims(claims, { expectedUserId, now = Date.now(), ttlMs = TOTP_PROOF_TTL_MS, notBefore } = {}) {
  if (!claims || typeof claims !== 'object') return { ok: false, code: 'missing' };
  if (typeof expectedUserId !== 'string' || !expectedUserId || claims.sub !== expectedUserId) {
    return { ok: false, code: 'wrong_user' };
  }
  if (claims.aal !== 'aal2') return { ok: false, code: 'missing' };
  const amr = Array.isArray(claims.amr) ? claims.amr : [];
  let latest = null;
  for (const entry of amr) {
    if (!entry || typeof entry !== 'object' || entry.method !== 'totp') continue;
    const ts = Number(entry.timestamp);
    if (Number.isFinite(ts) && ts > 0 && (latest === null || ts > latest)) latest = ts;
  }
  if (latest === null) return { ok: false, code: 'missing' };
  const verifiedAt = latest * 1000;
  if (verifiedAt > now + MFA_FUTURE_SKEW_MS) return { ok: false, code: 'future' };
  if (now - verifiedAt > ttlMs) return { ok: false, code: 'expired' };
  if (notBefore !== undefined) {
    if (!Number.isFinite(notBefore)) return { ok: false, code: 'superseded' };
    if (verifiedAt < notBefore) return { ok: false, code: 'superseded' };
  }
  return { ok: true, verifiedAt };
}

/** Operator-safe wording for each refusal code. Title Case, no secrets. */
export function mfaRefusalMessage(code) {
  switch (code) {
    case 'not_configured': return 'Second Factor Service Is Not Configured';
    case 'expired': return 'Second Factor Expired. Confirm Your Code Again At /auth/mfa';
    case 'superseded': return 'Second Factor Was Reset On This Account. Confirm Your Code Again At /auth/mfa';
    case 'missing': return 'A Verified Second Factor Is Required. Confirm Your Code At /auth/mfa';
    default: return 'Second Factor Could Not Be Verified. Confirm Your Code Again At /auth/mfa';
  }
}
