/**
 * Unshadowed Home-Game Join-By-Code Relay
 * /api/commander-home-join/[code]
 *
 * Vercel matches vercel.json's broad `/api/commander/:path*` external rewrite
 * BEFORE local dynamic routes under `pages/api/commander/**`, which previously
 * bypassed local rate limiting and `signRelayClient` (`RELAY_CLIENT_HEADER`)
 * client-IP brute-force attribution in production.
 *
 * Placing this relay outside `/api/commander/*` (same pattern as
 * `pages/api/commander-player-checkin/[id].js`) guarantees that production
 * requests execute here:
 *   1. Room-sized per-account / per-address rate limiting (`joinRelayCaller`)
 *   2. Strict `GET` / `POST` method allowlist
 *   3. Strict invite-code validation (`CODE_PATTERN`)
 *   4. Signed `RELAY_CLIENT_HEADER` (`signRelayClient`) binding Vercel's
 *      `x-real-ip` to the invite code so Commander's Postgres wrong-code
 *      limiter attributes guesses to the real client IP, never World Hub's IP
 *   5. Cross-origin credential isolation: forwards `Authorization` and
 *      `X-Idempotency-Key` ONLY — `Cookie` and `x-staff-session` are stripped.
 */
import { applyRateLimit, verifiedAccountId } from '../../../src/lib/apiRateLimit';
import { joinRelayCaller } from '../../../src/lib/home-games/joinCodeRelayBudget.mjs';
import { RELAY_CLIENT_HEADER, signRelayClient } from '../../../src/lib/commander/relayClientAddress.mjs';

const ALLOWED_METHODS = ['GET', 'POST'];
const CODE_PATTERN = /^[A-Za-z0-9_-]{4,32}$/;
const UPSTREAM_TIMEOUT_MS = 10_000;

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');

  const caller = joinRelayCaller(req, verifiedAccountId(req));
  if (!applyRateLimit(caller.request, res, caller.limit)) return;

  if (!ALLOWED_METHODS.includes(req.method)) {
    res.setHeader('Allow', ALLOWED_METHODS);
    return res.status(405).json({
      success: false,
      error: { code: 'METHOD_NOT_ALLOWED', message: `${req.method} Is Not Supported.` },
    });
  }

  const rawCode = Array.isArray(req.query.code) ? req.query.code[0] : req.query.code;
  const code = typeof rawCode === 'string' ? rawCode.trim() : '';
  if (!CODE_PATTERN.test(code)) {
    return res.status(400).json({
      success: false,
      error: { code: 'INVALID_CODE', message: 'That Invite Code Is Not Valid.' },
    });
  }

  const target = `https://commander.smarter.poker/api/home-games/join/${encodeURIComponent(code)}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  try {
    const headers = { 'Content-Type': 'application/json' };
    // Player Authorization JWT only — Cookie and x-staff-session are stripped across origins.
    if (req.headers.authorization) headers.Authorization = req.headers.authorization;

    const realIp = typeof req.headers['x-real-ip'] === 'string' ? req.headers['x-real-ip'].trim() : '';
    const signedCaller = realIp ? signRelayClient({ address: realIp, code }) : null;
    if (signedCaller) headers[RELAY_CLIENT_HEADER] = signedCaller;

    if (req.headers['x-idempotency-key']) {
      headers['X-Idempotency-Key'] = req.headers['x-idempotency-key'];
    }

    const upstream = await fetch(target, {
      method: req.method,
      headers,
      body: req.method === 'POST'
        ? (typeof req.body === 'string' || Buffer.isBuffer(req.body) ? req.body : JSON.stringify(req.body || {}))
        : undefined,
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
    console.warn('join-by-code relay error:', err?.message || err);
    return res.status(502).json({
      success: false,
      error: { code: 'UPSTREAM_ERROR', message: 'Could Not Reach The Join Service. Please Try Again.' },
    });
  } finally {
    clearTimeout(timeout);
  }
}
