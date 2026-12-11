/**
 * Poker Academy shareable Course 1 certificate (2026-12-11). Server only.
 *
 * A graduate shares a link to a public certificate page
 * (/hub/training/academy/certificate/<token>) that shows only:
 *   - the display name the graduate typed for this link, or no name at all;
 *   - the graduation date and the public counts certificateStats.mjs already
 *     publishes (capstone score, courses passed, perfect exams, Academy
 *     Diamonds).
 * Never the certificate code, the profile name, the account or anything else.
 *
 * THE TOKEN. AES-256-GCM over { v, c: certificate code, n: chosen name },
 * keyed from the server's receipt secret with a purpose label. It is opaque
 * (the code cannot be read out of it) and cannot be guessed or forged
 * (128-bit authentication tag), and needs no table: the record behind it is
 * the graduate's own enrollment, re-read on every view, so a certificate
 * that is no longer verified stops rendering. A graduate who wants a
 * different name makes a new link.
 */

import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { publicCertificateStats } from './certificateStats.mjs';

export { buildShareLinkPayload } from './certificateStats.mjs';

export const SHARE_TOKEN_VERSION = 1;
export const SHARE_NAME_MAX = 40;
export const SHARE_PATH_PREFIX = '/hub/training/academy/certificate/';
// 400 leaves room for the longest allowed name in any script (40 characters
// of four bytes each seal to 302); 200 refused a 40 character Chinese name.
export const SHARE_TOKEN_RE = /^[A-Za-z0-9_-]{40,400}$/;
const CODE_RE = /^SP-Z2H-\d{4}-[A-F0-9]{6}$/;
const PURPOSE = 'smarter-poker:academy-certificate-share:v1';

export function shareSecret() {
  return process.env.TRAINING_RECEIPT_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
}

function keyFrom(secret) {
  return createHash('sha256').update(`${PURPOSE}\u0000${secret}`).digest();
}

/**
 * The name exactly as it will be printed, or '' for no name. Letters (any
 * script), digits, spaces and . ' - only; anything else is removed, runs of
 * spaces collapse, and it is cut to SHARE_NAME_MAX characters.
 */
export function cleanShareName(raw) {
  if (typeof raw !== 'string') return '';
  const cleaned = raw
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N} .'-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  // Cut by whole characters, so a letter outside the basic plane is never
  // split in half.
  return Array.from(cleaned).slice(0, SHARE_NAME_MAX).join('').trim();
}

export function sealCertificateShare({ code, name } = {}, secret = shareSecret()) {
  const cleanCode = String(code || '').trim().toUpperCase();
  if (!secret || !CODE_RE.test(cleanCode)) return null;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyFrom(secret), iv);
  const body = Buffer.from(JSON.stringify({ v: SHARE_TOKEN_VERSION, c: cleanCode, n: cleanShareName(name) }), 'utf8');
  const sealed = Buffer.concat([cipher.update(body), cipher.final()]);
  return Buffer.concat([iv, sealed, cipher.getAuthTag()]).toString('base64url');
}

/** { code, name } from a token this server sealed, or null for anything else. */
export function openCertificateShare(token, secret = shareSecret()) {
  if (!secret || typeof token !== 'string' || !SHARE_TOKEN_RE.test(token)) return null;
  try {
    const raw = Buffer.from(token, 'base64url');
    if (raw.length < 12 + 16 + 2) return null;
    const decipher = createDecipheriv('aes-256-gcm', keyFrom(secret), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(raw.length - 16));
    const body = Buffer.concat([decipher.update(raw.subarray(12, raw.length - 16)), decipher.final()]);
    const parsed = JSON.parse(body.toString('utf8'));
    if (parsed?.v !== SHARE_TOKEN_VERSION || !CODE_RE.test(String(parsed.c || ''))) return null;
    return { code: parsed.c, name: cleanShareName(parsed.n) };
  } catch {
    return null;
  }
}

export function certificateSharePath(token) {
  return `${SHARE_PATH_PREFIX}${token}`;
}

/** The only fields a share page, its API and its image ever see. */
export function publicShareView({ name, certificate }) {
  if (!certificate) return null;
  return {
    displayName: cleanShareName(name) || null,
    graduatedAt: typeof certificate.graduatedAt === 'string' ? certificate.graduatedAt : null,
    ...publicCertificateStats(certificate),
  };
}

/**
 * Read the public view behind a token: the graduate's enrollment by code,
 * still graduated, then the same certificate details the verify page uses.
 * `loadDetails` is loadCertificateDetails (injected for tests).
 */
export async function loadSharedCertificate(supabase, token, { loadDetails, secret = shareSecret() } = {}) {
  const opened = openCertificateShare(token, secret);
  if (!opened) return null;
  const { data: enrollment, error } = await supabase
    .from('academy_enrollments')
    .select('user_id, graduated_at, certificate_code, goal_track, best_streak_days, started_at')
    .eq('certificate_code', opened.code)
    .not('graduated_at', 'is', null)
    .maybeSingle();
  if (error) throw error;
  if (!enrollment) return null;
  const certificate = await loadDetails(supabase, enrollment);
  return publicShareView({ name: opened.name, certificate });
}

/**
 * POST { displayName }  (bearer JWT)  -> { url, path, view } for the caller's
 *                                        own verified certificate
 * GET  ?token=                         -> { view } (public)
 * Dependencies are injected so the route stays thin and this is tested
 * directly: supabase, getUser, loadDetails, rateLimitFn, readLimit,
 * writeLimit, origin, secret, reportError.
 */
export function createCertificateShareHandler(deps) {
  return async function handler(req, res) {
    try {
      deps.timing?.(res);
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('Vary', 'Authorization');
      const secret = deps.secret ?? shareSecret();
      if (req.method === 'GET') {
        if (!deps.rateLimitFn(req, res, deps.readLimit)) return;
        const token = typeof req.query?.token === 'string' ? req.query.token : '';
        if (!SHARE_TOKEN_RE.test(token)) return res.status(400).json({ success: false, error: 'Invalid share link' });
        const view = await loadSharedCertificate(deps.supabase, token, { loadDetails: deps.loadDetails, secret });
        if (!view) return res.status(404).json({ success: false, error: 'No verified certificate found.' });
        return res.status(200).json({ success: true, view });
      }
      if (req.method !== 'POST') {
        res.setHeader('Allow', 'GET, POST');
        return res.status(405).json({ success: false, error: 'Method not allowed' });
      }
      if (!deps.rateLimitFn(req, res, deps.writeLimit)) return;
      const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
      if (!token) return res.status(401).json({ success: false, error: 'Authentication required' });
      const { user, error: authError } = await deps.getUser(req, deps.supabase);
      if (authError || !user?.id) return res.status(401).json({ success: false, error: 'Invalid token' });
      const { data: enrollment, error } = await deps.supabase
        .from('academy_enrollments')
        .select('user_id, graduated_at, certificate_code, goal_track, best_streak_days, started_at')
        .eq('user_id', user.id)
        .not('graduated_at', 'is', null)
        .maybeSingle();
      if (error) throw error;
      if (!enrollment?.certificate_code) return res.status(404).json({ success: false, error: 'No verified graduation certificate found.' });
      const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
      const name = cleanShareName(body.displayName);
      const shareToken = sealCertificateShare({ code: enrollment.certificate_code, name }, secret);
      if (!shareToken) return res.status(503).json({ success: false, error: 'Sharing is unavailable right now.' });
      const certificate = await deps.loadDetails(deps.supabase, enrollment);
      const path = certificateSharePath(shareToken);
      const origin = String(deps.origin || 'https://smarter.poker').replace(/\/+$/, '');
      return res.status(200).json({ success: true, path, url: `${origin}${path}`, view: publicShareView({ name, certificate }) });
    } catch (err) {
      try { deps.reportError?.(err, req); } catch (_) { /* reporting never fails the request */ }
      return res.status(500).json({ success: false, error: 'Internal server error' });
    }
  };
}
