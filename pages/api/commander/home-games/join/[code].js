/**
 * Join-by-code - passthrough proxy to the canonical commander handler.
 *
 * HISTORY
 * -------
 * 2026-07-25: this file previously held a stale POST-only reimplementation of
 * the commander join-by-code route. Because Next.js filesystem routes take
 * precedence over vercel.json rewrites, it SHADOWED the real
 * commander.smarter.poker handler: GET lookups 405'd, POST returned a
 * different shape than the client expects, and the join bypassed the
 * join_home_group RPC's validation and rate limiting. It was reduced to a
 * forwarding proxy. (The file must remain until repo tooling can delete it -
 * deleting it would let the vercel.json rewrite do this forwarding natively.)
 *
 * 2026-08-12 audit: the forwarding proxy itself was the least-defended
 * endpoint in the repo. Five HIGH findings, all fixed below.
 *
 *   1. METHOD PASSTHROUGH (§7.1). `method: req.method` forwarded DELETE /
 *      PATCH / PUT / OPTIONS / HEAD verbatim despite the docblock claiming
 *      GET+POST only. Now an explicit allowlist with a 405 + Allow header.
 *
 *   2. COOKIE FORWARDING (§7.2). The entire smarter.poker cookie jar was
 *      copied into a server-to-server request to a DIFFERENT origin,
 *      bypassing the browser's own SameSite/Domain scoping. `Authorization`
 *      is already forwarded and is the credential the upstream actually
 *      uses, so the cookie header is simply dropped.
 *
 *   3. DROPPED IDEMPOTENCY KEY (§7.3). The client generates an
 *      `X-Idempotency-Key` for joins, but the header allowlist silently
 *      discarded it - making the documented idempotency guarantee fiction
 *      and allowing a double-tap to produce two join attempts.
 *
 *   4. NO RATE LIMIT (§7.4). This was the ONLY endpoint in the repo with no
 *      limiter, in front of an invite-code oracle over a 6-8 character
 *      space. It was given LIMITS.auth (10/min).
 *      2026-12-21: guessing is guarded by Commander's own wrong-code counter
 *      in Postgres. The cap here only bounds the relay, and is sized for a
 *      room of people (src/lib/home-games/joinCodeRelayBudget.mjs).
 *
 *   5. UNVALIDATED CODE (§7.5). `code` was interpolated unchecked: an array
 *      became "a,b" and a missing value became the literal string
 *      "undefined", both of which were faithfully forwarded upstream. There
 *      was no SSRF (encodeURIComponent pins the path segment), but the
 *      upstream was doing lookups on garbage. Now shape-validated.
 *
 * Also relays upstream Retry-After / WWW-Authenticate so the client can see
 * upstream rate-limit and auth signals instead of a bare status code (§7.7).
 *
 * ROUTING (H-24, 2026-12-26): On Vercel production, vercel.json's broad
 * `/api/commander/:path*` rewrite is evaluated BEFORE dynamic routes under
 * `pages/api/commander/**`. Production UI callers (`home-games/join.js` and
 * `home-games/index.js`) therefore call the unshadowed entry point
 * `/api/commander-home-join/[code]`, which executes this exact hardened relay
 * contract outside `/api/commander/*`. This file is retained in parity for
 * `next dev` and existing route-harness law tests, with both `Cookie` and
 * `x-staff-session` stripped across origins.
 */
import { applyRateLimit, verifiedAccountId } from '../../../../../src/lib/apiRateLimit';
import { joinRelayCaller } from '../../../../../src/lib/home-games/joinCodeRelayBudget.mjs';
import { RELAY_CLIENT_HEADER, signRelayClient } from '../../../../../src/lib/commander/relayClientAddress.mjs';

const ALLOWED_METHODS = ['GET', 'POST'];

// Invite codes are short alphanumeric tokens (documented as 6-8 chars; the
// bound is deliberately loose so a future length change does not 400 every
// join, but strict enough to reject junk before it reaches the upstream).
const CODE_PATTERN = /^[A-Za-z0-9_-]{4,32}$/;

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  // (4) Rate limit before doing any work: one count per account, or per
  // address for a room of people. HG-JOIN-FITS-A-ROOM-1
  const caller = joinRelayCaller(req, verifiedAccountId(req));
  if (!applyRateLimit(caller.request, res, caller.limit)) return;

  // (1) Explicit method allowlist.
  if (!ALLOWED_METHODS.includes(req.method)) {
    res.setHeader('Allow', ALLOWED_METHODS);
    return res.status(405).json({
      success: false,
      error: { code: 'METHOD_NOT_ALLOWED', message: `${req.method} Is Not Supported.` },
    });
  }

  // (5) Validate the code before it is used for anything.
  const rawCode = Array.isArray(req.query.code) ? req.query.code[0] : req.query.code;
  const code = typeof rawCode === 'string' ? rawCode.trim() : '';
  if (!CODE_PATTERN.test(code)) {
    return res.status(400).json({
      success: false,
      error: { code: 'INVALID_CODE', message: 'That Invite Code Is Not Valid.' },
    });
  }

  const target = `https://commander.smarter.poker/api/home-games/join/${encodeURIComponent(code)}`;

  try {
    const headers = { 'Content-Type': 'application/json' };
    // (2) Authorization only - Cookie and x-staff-session are stripped across origins.
    if (req.headers.authorization) headers.Authorization = req.headers.authorization;
    // (6) Commander counts wrong codes per caller in Postgres. Every relayed
    // request reaches it from this site's address, so the caller's own
    // address (set by Vercel, not by the browser) goes with it, signed
    // (src/lib/commander/relayClientAddress.mjs). HG-RELAY-CLIENT-ADDRESS-1
    const realIp = typeof req.headers['x-real-ip'] === 'string' ? req.headers['x-real-ip'].trim() : '';
    const signedCaller = realIp ? signRelayClient({ address: realIp, code }) : null;
    if (signedCaller) headers[RELAY_CLIENT_HEADER] = signedCaller;
    // (3) Preserve the client's idempotency key.
    if (req.headers['x-idempotency-key']) {
      headers['X-Idempotency-Key'] = req.headers['x-idempotency-key'];
    }

    const upstream = await fetch(target, {
      method: req.method,
      headers,
      body: req.method === 'POST' ? JSON.stringify(req.body || {}) : undefined,
    });

    const text = await upstream.text();
    res.status(upstream.status);
    res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json');

    // (§7.7) Relay signals the client needs to behave correctly. Without
    // these an upstream 429 looks identical to a generic failure.
    for (const h of ['retry-after', 'www-authenticate']) {
      const v = upstream.headers.get(h);
      if (v) res.setHeader(h, v);
    }

    return res.send(text);
  } catch (err) {
    console.warn('join-by-code proxy error:', err?.message || err);
    return res.status(502).json({
      success: false,
      error: { code: 'UPSTREAM_ERROR', message: 'Could Not Reach The Join Service. Please Try Again.' },
    });
  }
}
