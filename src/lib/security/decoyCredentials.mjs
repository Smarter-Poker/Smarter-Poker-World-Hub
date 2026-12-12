// DECOY CREDENTIALS, WORLD HUB SIDE (2026-12-11, security swarm item 1).
//
// The Smarter.Poker repositories are public. Decoy values in this platform's
// own key formats are planted where a real leak would plausibly sit. WHICH
// values are decoys is recorded only in the database
// (smarter_private.security_decoy_credentials, service role only; Club Arena
// migration 20261211234233), never in a repository.
//
// A decoy is not a credential anywhere, so every route already refuses it.
// This module adds the alert and makes the refusal explicit where it is wired
// in (withCronHealth, the admin-key news routes, the middleware admin gate): a
// presented credential that is NOT one of this deployment's configured
// secrets is fingerprinted (SHA-256) and, when the fingerprint is a registered
// decoy, the request is answered with the route's normal 401 and the use is
// recorded through public.fn_security_decoy_record_use, which raises exactly
// one Production Alert per source per clock hour. Nothing here can let a
// request through: the only outcomes are "refuse now" or "carry on to the
// route's own authentication".
//
// Edge-safe (Web Crypto and fetch only): the middleware imports it too.
// Cost: the active fingerprints are cached for five minutes per instance and
// fetched only when a non-secret credential arrives; a JWT (a signed-in
// player's session) is never fingerprinted.

export const FINGERPRINT_TTL_MS = 5 * 60_000;
export const REPORT_THROTTLE_MS = 10_000;
const CREDENTIAL_HEADERS = ['x-admin-key', 'x-admin-secret', 'x-api-key', 'x-service-key', 'x-internal-key', 'x-cron-secret'];
const CONFIGURED_SECRETS = ['CRON_SECRET', 'ADMIN_API_KEY', 'ADMIN_ROUTE_SECRET', 'INTERNAL_API_KEY', 'WORKERS_CRON_SECRET'];

let cache = null;
let loading = null;
const recentReports = new Map();

export function __resetDecoyCacheForTests() {
  cache = null;
  loading = null;
  recentReports.clear();
}

export async function credentialFingerprint(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function looksLikeJwt(value) {
  return /^ey[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*$/.test(value);
}

export function plausibleCredential(value) {
  return typeof value === 'string' && value.length >= 16 && value.length <= 256 && /^[\x21-\x7e]+$/.test(value) && !looksLikeJwt(value);
}

function headerOf(headers, name) {
  if (!headers) return undefined;
  if (typeof headers.get === 'function') return headers.get(name) ?? undefined;
  const v = headers[name] ?? headers[name.toLowerCase()];
  return Array.isArray(v) ? v[0] : v;
}

function sameString(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !b) return false;
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

/** Credentials presented on a request that are not this deployment's own secrets. */
export function credentialCandidates(headers, env = process.env) {
  const out = new Set();
  const auth = headerOf(headers, 'authorization');
  if (typeof auth === 'string') {
    const m = /^Bearer\s+(\S+)\s*$/i.exec(auth);
    if (m) out.add(m[1]);
  }
  for (const h of CREDENTIAL_HEADERS) {
    const v = headerOf(headers, h);
    if (typeof v === 'string' && v.trim()) out.add(v.trim());
  }
  const secrets = CONFIGURED_SECRETS.map((k) => String(env?.[k] || '').trim()).filter(Boolean);
  return [...out].filter((v) => plausibleCredential(v) && !secrets.some((s) => sameString(v, s)));
}

function defaultDeps(env = process.env) {
  const url = String(env.NEXT_PUBLIC_SUPABASE_URL || env.SUPABASE_URL || '').trim().replace(/\/$/, '');
  const key = String(env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return {
    now: () => Date.now(),
    rpc: async (fn, args) => {
      if (!url || !key) throw new Error('decoy registry is not configured');
      const res = await fetch(`${url}/rest/v1/rpc/${fn}`, {
        method: 'POST',
        headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(args || {}),
        signal: AbortSignal.timeout(2500),
      });
      if (!res.ok) throw new Error(`decoy registry refused (${res.status})`);
      return res.json();
    },
  };
}

async function fingerprints(deps) {
  if (cache && deps.now() - cache.at < FINGERPRINT_TTL_MS) return cache.set;
  if (loading) return loading;
  loading = (async () => {
    try {
      const data = await deps.rpc('fn_security_decoy_fingerprints', {});
      if (!Array.isArray(data)) return cache?.set ?? new Set();
      const set = new Set(data.filter((v) => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v)));
      cache = { at: deps.now(), set };
      return set;
    } catch {
      return cache?.set ?? new Set();
    } finally {
      loading = null;
    }
  })();
  return loading;
}

/**
 * True when any credential on the request is a registered decoy; its use is
 * then recorded (the database alerts once per source per hour). Never throws.
 * ctx: { route, address, userAgent }.
 */
export async function presentsDecoy(headers, ctx, deps, env = process.env) {
  try {
    const candidates = credentialCandidates(headers, env);
    if (!candidates.length) return false;
    const d = deps || defaultDeps(env);
    const set = await fingerprints(d);
    if (!set.size) return false;
    for (const value of candidates) {
      const fp = await credentialFingerprint(value);
      if (!set.has(fp)) continue;
      const address = String(ctx?.address || 'unknown').slice(0, 100);
      const key = `${fp}|${address}`;
      const last = recentReports.get(key);
      if (last === undefined || d.now() - last >= REPORT_THROTTLE_MS) {
        recentReports.set(key, d.now());
        if (recentReports.size > 5000) recentReports.delete(recentReports.keys().next().value);
        try {
          await d.rpc('fn_security_decoy_record_use', {
            p_fingerprint: fp,
            p_component: 'world-hub',
            p_route: String(ctx?.route || 'unknown').split('?')[0].slice(0, 200),
            p_address: address,
            p_user_agent: ctx?.userAgent ? String(ctx.userAgent).slice(0, 300) : null,
          });
        } catch {
          /* the refusal stands even when the record cannot be written */
        }
      }
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/** The caller's address on Vercel (first x-forwarded-for hop). */
export function requestAddress(headers) {
  const fwd = headerOf(headers, 'x-forwarded-for');
  if (typeof fwd === 'string' && fwd) return fwd.split(',')[0].trim();
  return headerOf(headers, 'x-real-ip') || null;
}

/**
 * For a Next.js API route: when the request presents a decoy, answer the
 * route's normal 401 and return true (the caller returns at once).
 */
export async function refuseIfDecoy(req, res, route, deps) {
  const decoy = await presentsDecoy(
    req?.headers,
    { route: route || req?.url, address: requestAddress(req?.headers), userAgent: headerOf(req?.headers, 'user-agent') },
    deps
  );
  if (!decoy) return false;
  res.status(401).json({ error: 'Unauthorized' });
  return true;
}
