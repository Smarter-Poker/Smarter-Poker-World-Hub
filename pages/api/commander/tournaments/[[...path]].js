/**
 * Tournament API - dual-mode passthrough proxy to the canonical Commander app.
 *
 * WHY THIS EXISTS
 * ---------------
 * 1. Player-facing tournament pages (/hub/commander/tournaments,
 *    /hub/commander/tournament/[id]/{index,clock,my-status,register},
 *    /hub/my-tournaments) fetch /api/commander/tournaments/* on smarter.poker.
 *    For unauthenticated or player-JWT requests (and always for /:id/my-checkin),
 *    this proxy enforces strict player method allowlisting (PUT allowed ONLY on
 *    /:id/my-checkin, PATCH refused) and strips cookies and staff headers.
 * 2. Staff tournament pages hosted via smarter.poker/commander/* also call
 *    /api/commander/tournaments/* with x-staff-session or
 *    x-commander-device-credential across GET/POST/PUT/PATCH/DELETE. When a
 *    non-checkin tournament request carries an explicit staff session or
 *    registered device credential header, this proxy transparently forwards
 *    that staff/device credential (never cookies) and permits GET/POST/PUT/PATCH/DELETE
 *    so staff tournament operations on smarter.poker/commander/* are never 405-blocked.
 *
 * Pure fetch proxy - no Supabase client needed.
 */
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';

const UPSTREAM_BASE = 'https://commander.smarter.poker/api/tournaments';
const PLAYER_ALLOWED_METHODS = ['GET', 'POST', 'DELETE', 'PUT'];
const STAFF_ALLOWED_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
const BODY_METHODS = ['POST', 'DELETE', 'PUT', 'PATCH'];
const PUT_ROUTE = /^my-checkin$/;
const UPSTREAM_TIMEOUT_MS = 10_000;

// Path segments are uuids or short route words (my, clock, entries, story,
// my-chips, media-feed, staking-splits, dinner-preorders, structure, etc.).
const SEGMENT_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export default async function handler(req, res) {
  const existingCacheControl = typeof res.getHeader === 'function'
    ? res.getHeader('Cache-Control')
    : res.headers?.['cache-control'];
  if (!existingCacheControl) {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  }
  res.setHeader('Vary', 'Authorization, X-Staff-Session, X-Commander-Device-Credential');

  if (!applyRateLimit(req, res, req.method === 'GET' ? LIMITS.read : LIMITS.write)) return;

  const rawPath = req.query?.path;
  const segments = rawPath === undefined ? [] : Array.isArray(rawPath) ? rawPath : [rawPath];
  const isMyCheckinPath = segments.length === 2 && typeof segments[1] === 'string' && PUT_ROUTE.test(segments[1]);

  const staffSessionHeader = typeof req.headers?.['x-staff-session'] === 'string'
    ? req.headers['x-staff-session'].trim()
    : '';
  const deviceCredentialHeader = typeof req.headers?.['x-commander-device-credential'] === 'string'
    ? req.headers['x-commander-device-credential'].trim()
    : '';

  // /:id/my-checkin is strictly a player-only surface; staff/device credentials
  // only unlock staff methods on non-my-checkin tournament operations.
  const isStaffOrDeviceRequest = !isMyCheckinPath && Boolean(staffSessionHeader || deviceCredentialHeader);
  const allowedMethods = isStaffOrDeviceRequest ? STAFF_ALLOWED_METHODS : PLAYER_ALLOWED_METHODS;

  if (!allowedMethods.includes(req.method)) {
    res.setHeader('Allow', allowedMethods);
    return res.status(405).json({
      success: false,
      error: { code: 'METHOD_NOT_ALLOWED', message: `${req.method} is not supported.` },
    });
  }

  for (const seg of segments) {
    if (typeof seg !== 'string' || !SEGMENT_PATTERN.test(seg)) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_PATH', message: 'That tournament path is not valid.' },
      });
    }
  }

  // For player/unauthenticated requests, PUT reaches ONLY /:id/my-checkin.
  if (!isStaffOrDeviceRequest && req.method === 'PUT' && !isMyCheckinPath) {
    res.setHeader('Allow', ['GET', 'POST', 'DELETE']);
    return res.status(405).json({
      success: false,
      error: { code: 'METHOD_NOT_ALLOWED', message: 'PUT is not supported on this path.' },
    });
  }

  const qIndex = (req.url || '').indexOf('?');
  const queryString = qIndex >= 0 ? req.url.slice(qIndex) : '';

  const suffix = segments.map(encodeURIComponent).join('/');
  const target = `${UPSTREAM_BASE}${suffix ? `/${suffix}` : ''}${queryString}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  try {
    const headers = { 'Content-Type': req.headers?.['content-type'] || 'application/json' };
    if (req.headers?.authorization) headers.Authorization = req.headers.authorization;
    const idemHeader = typeof req.headers?.['x-idempotency-key'] === 'string'
      ? req.headers['x-idempotency-key'].trim()
      : '';
    if (idemHeader) {
      headers['X-Idempotency-Key'] = idemHeader;
    }
    if (isStaffOrDeviceRequest) {
      if (staffSessionHeader) headers['x-staff-session'] = staffSessionHeader;
      if (deviceCredentialHeader) headers['x-commander-device-credential'] = deviceCredentialHeader;
    }

    let body;
    if (BODY_METHODS.includes(req.method)) {
      const raw = req.body;
      body = (typeof raw === 'string' || Buffer.isBuffer(raw))
        ? raw
        : JSON.stringify(raw || {});
    }

    const upstream = await fetch(target, {
      method: req.method,
      headers,
      body,
      redirect: 'error',
      signal: controller.signal,
    });

    const text = await upstream.text();
    res.status(upstream.status);
    res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json');

    for (const h of ['retry-after', 'www-authenticate']) {
      const v = upstream.headers.get(h);
      if (v) res.setHeader(h, v);
    }

    return res.send(text);
  } catch (err) {
    console.warn('tournaments proxy error:', err?.message || err);
    return res.status(502).json({
      success: false,
      error: { code: 'UPSTREAM_UNREACHABLE', message: 'Tournament Service Unreachable' },
    });
  } finally {
    clearTimeout(timeout);
  }
}
