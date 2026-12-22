/**
 * SERVER-ONLY ENCRYPTED SHORT PREFILL TOKENS (?p=<token>) (2026-12-19)
 * ═══════════════════════════════════════════════════════════════════════════
 * Lets hosts send a compact, opaque personal link like:
 *   https://smarter.poker/i/ZG9YGMZ?p=<ciphertext>
 *
 * Advantages over raw ?fn=&ln=&email=&phone= links:
 *   - Zero email, phone, or name in the texted URL or in Vercel HTTP logs.
 *   - AES-256-GCM authenticated encryption: any tamper or wrong secret fails closed.
 *   - Built-in expiry (default 7 days), enforced on open.
 *   - Re-sanitized through parseSignupPrefill on both seal and open.
 *
 * SERVER ONLY: uses node:crypto and must never be imported from client bundles.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { parseSignupPrefill } from './signupPrefill.mjs';
import { normalizeKingsClubAdOffer } from './acquisition/kingsClubAdOffers.mjs';

const TOKEN_VERSION = 1;
const KEY_DOMAIN = 'smarter-poker-signup-prefill-v1';
export const DEFAULT_PREFILL_TOKEN_TTL_S = 7 * 24 * 60 * 60;
export const EMAIL_PROVEN_COOKIE = 'sp_signup_email_proven';
const EMAIL_PROVEN_COOKIE_TTL_S = 30 * 60;
const MAX_TOKEN_LEN = 1200;

function deriveKey(explicitSecret) {
  const raw = explicitSecret || process.env.SIGNUP_REFERRAL_SIGNING_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!raw) return null;
  return createHash('sha256').update(`${KEY_DOMAIN}:${raw}`).digest();
}

/**
 * Seal sanitized lead details into an authenticated, expiring base64url token.
 * Returns null if no valid details are provided or signing secret is unavailable.
 */
export function sealPrefillToken(input = {}, { ttlSeconds = DEFAULT_PREFILL_TOKEN_TTL_S, now = Date.now(), secret } = {}) {
  const key = deriveKey(secret);
  if (!key) return null;
  const clean = parseSignupPrefill({
    fn: input.firstName ?? input.fn,
    ln: input.lastName ?? input.ln,
    name: input.fullName ?? input.name,
    email: input.email,
    phone: input.phone,
  });
  const cleanOffer = normalizeKingsClubAdOffer(input.offer ?? input.offerType ?? input.adOffer);
  const cleanAdId = typeof input.adId === 'string' && input.adId.trim() ? input.adId.trim().slice(0, 64) : '';
  const cleanFormId = typeof input.formId === 'string' && input.formId.trim() ? input.formId.trim().slice(0, 64) : '';
  const rawLeadId = input.leadgenId ?? input.leadId;
  const cleanLeadId = (typeof rawLeadId === 'string' || typeof rawLeadId === 'number') && /^[0-9]{5,32}$/.test(String(rawLeadId).trim())
    ? String(rawLeadId).trim()
    : '';
  if (!clean.firstName && !clean.lastName && !clean.email && !clean.phone && !cleanOffer) return null;
  const emailProven = input.emailProven === true && Boolean(clean.email);
  const payload = {
    v: TOKEN_VERSION,
    exp: Math.floor(now / 1000) + Math.max(60, Math.min(30 * 86400, Math.floor(ttlSeconds))),
    ...(clean.firstName ? { f: clean.firstName } : {}),
    ...(clean.lastName ? { l: clean.lastName } : {}),
    ...(clean.email ? { e: clean.email } : {}),
    ...(clean.phone ? { p: clean.phone } : {}),
    ...(cleanOffer ? { o: cleanOffer } : {}),
    ...(cleanAdId ? { aid: cleanAdId } : {}),
    ...(cleanFormId ? { fid: cleanFormId } : {}),
    ...(cleanLeadId ? { lid: cleanLeadId } : {}),
    ...(emailProven ? { ep: 1 } : {}),
  };
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([Buffer.from([TOKEN_VERSION]), iv, tag, encrypted]).toString('base64url');
}

/**
 * Open and authenticate a ?p= token. Returns sanitized { firstName, lastName, email, phone }
 * or null if malformed, tampered, expired, or key unavailable. Never throws.
 */
export function openPrefillToken(rawToken, { now = Date.now(), secret } = {}) {
  if (typeof rawToken !== 'string') return null;
  const trimmed = rawToken.trim();
  if (!trimmed || trimmed.length > MAX_TOKEN_LEN || !/^[A-Za-z0-9_-]+$/.test(trimmed)) return null;
  const key = deriveKey(secret);
  if (!key) return null;
  try {
    const buf = Buffer.from(trimmed, 'base64url');
    // 1 byte version + 12 bytes IV + 16 bytes GCM tag + at least 2 bytes ciphertext
    if (buf.length < 31 || buf[0] !== TOKEN_VERSION) return null;
    const iv = buf.subarray(1, 13);
    const tag = buf.subarray(13, 29);
    const ciphertext = buf.subarray(29);
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(plaintext);
    if (!parsed || parsed.v !== TOKEN_VERSION) return null;
    const exp = Number(parsed.exp);
    if (!Number.isFinite(exp) || exp * 1000 < now) return null;
    const clean = parseSignupPrefill({ fn: parsed.f, ln: parsed.l, email: parsed.e, phone: parsed.p });
    const offer = normalizeKingsClubAdOffer(parsed.o);
    const adId = typeof parsed.aid === 'string' && parsed.aid.trim() ? parsed.aid.trim().slice(0, 64) : '';
    const formId = typeof parsed.fid === 'string' && parsed.fid.trim() ? parsed.fid.trim().slice(0, 64) : '';
    const leadgenId = typeof parsed.lid === 'string' && /^[0-9]{5,32}$/.test(parsed.lid.trim()) ? parsed.lid.trim() : '';
    const emailProven = parsed.ep === 1 && Boolean(clean.email);
    if (!clean.firstName && !clean.lastName && !clean.email && !clean.phone && !offer) return null;
    return {
      ...clean,
      ...(offer ? { offer } : {}),
      ...(adId ? { adId } : {}),
      ...(formId ? { formId } : {}),
      ...(leadgenId ? { leadgenId } : {}),
      ...(emailProven ? { emailProven: true } : {}),
    };
  } catch {
    return null;
  }
}

function appendSetCookieHeader(res, cookieLine) {
  if (!res || typeof res.setHeader !== 'function') return;
  const existing = typeof res.getHeader === 'function' ? res.getHeader('Set-Cookie') : undefined;
  const list = Array.isArray(existing) ? existing.slice() : (existing ? [existing] : []);
  list.push(cookieLine);
  res.setHeader('Set-Cookie', list);
}

/**
 * Store a verified email-link ?p= token in an HttpOnly cookie (30-min TTL)
 * so signup completion or verify-phone can prove inbox ownership server-side
 * without ever exposing the signed claim to client JavaScript.
 */
export function writeEmailProvenCookie(res, rawToken, { ttlSeconds = EMAIL_PROVEN_COOKIE_TTL_S } = {}) {
  if (!res || typeof rawToken !== 'string') return false;
  const trimmed = rawToken.trim();
  if (!trimmed || trimmed.length > MAX_TOKEN_LEN || !/^[A-Za-z0-9_-]+$/.test(trimmed)) return false;
  const maxAge = Math.max(60, Math.min(3600, Math.floor(ttlSeconds)));
  appendSetCookieHeader(
    res,
    `${EMAIL_PROVEN_COOKIE}=${encodeURIComponent(trimmed)}; Max-Age=${maxAge}; Path=/; HttpOnly; SameSite=Lax; Secure`,
  );
  return true;
}

export function clearEmailProvenCookie(res) {
  appendSetCookieHeader(
    res,
    `${EMAIL_PROVEN_COOKIE}=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax; Secure`,
  );
}

/**
 * Read and cryptographically verify the HttpOnly email-proven cookie from an
 * incoming request. Returns the lowercased proven email address, or null if
 * missing, expired, tampered, or minted without `emailProven: true`.
 */
export function readEmailProvenFromRequest(req, { now = Date.now(), secret } = {}) {
  const header = req?.headers?.cookie;
  if (typeof header !== 'string' || !header) return null;
  const prefix = `${EMAIL_PROVEN_COOKIE}=`;
  let rawValue = '';
  for (const part of header.split(';')) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      rawValue = trimmed.slice(prefix.length);
      break;
    }
  }
  if (!rawValue) return null;
  let decoded = rawValue;
  try {
    decoded = decodeURIComponent(rawValue);
  } catch {
    return null;
  }
  const opened = openPrefillToken(decoded, { now, secret });
  if (!opened || opened.emailProven !== true || !opened.email) return null;
  return String(opened.email).trim().toLowerCase() || null;
}
