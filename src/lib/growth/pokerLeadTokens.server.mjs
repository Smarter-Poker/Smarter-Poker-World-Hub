/**
 * Server-Only HMAC-SHA256 Progressive Capture & One-Click Unsubscribe Tokens
 * ============================================================================
 * Separated from `pokerLeadEngine.mjs` so client-rendered pages importing
 * `pokerLeadEngine.mjs` never pull `node:crypto` or server secret references
 * into the Next.js Webpack browser bundle.
 */

import crypto from 'node:crypto';

function getGrowthTokenSecret() {
  const candidates = [
    process.env.GROWTH_CAPTURE_SECRET,
    process.env.ADMIN_ROUTE_SECRET,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
  ];
  for (const c of candidates) {
    if (typeof c === 'string' && c.trim().length >= 16) return c.trim();
  }
  return 'smarter-poker-growth-fallback-dev-only-secret';
}

export function issueProgressiveCaptureToken(contactKey, vertical) {
  const nonce = crypto.randomBytes(16).toString('hex');
  const mac = crypto
    .createHmac('sha256', getGrowthTokenSecret())
    .update(`${vertical}|${contactKey}|${nonce}`)
    .digest('hex');
  const token = `${nonce}.${mac}`;
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  return { token, tokenHash };
}

export function hashProgressiveCaptureToken(token) {
  const clean = String(token || '').trim();
  if (!/^[a-f0-9]{32}\.[a-f0-9]{64}$/.test(clean)) return null;
  return crypto.createHash('sha256').update(clean).digest('hex');
}

export function issueGrowthUnsubscribeToken(contactKey) {
  const cleanKey = String(contactKey || '').trim();
  if (!cleanKey) return null;
  const payload = Buffer.from(cleanKey, 'utf8').toString('base64url');
  const mac = crypto
    .createHmac('sha256', getGrowthTokenSecret())
    .update(`unsub|${payload}`)
    .digest('hex')
    .slice(0, 40);
  return `${payload}.${mac}`;
}

export function verifyGrowthUnsubscribeToken(token) {
  const clean = String(token || '').trim();
  const dotIdx = clean.indexOf('.');
  if (dotIdx <= 0) return null;
  const payload = clean.slice(0, dotIdx);
  const sig = clean.slice(dotIdx + 1);
  if (!/^[A-Za-z0-9_-]{4,400}$/.test(payload) || !/^[a-f0-9]{40}$/.test(sig)) return null;
  const expected = crypto
    .createHmac('sha256', getGrowthTokenSecret())
    .update(`unsub|${payload}`)
    .digest('hex')
    .slice(0, 40);
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const decoded = Buffer.from(payload, 'base64url').toString('utf8');
    if (!decoded.startsWith('email:') && !decoded.startsWith('phone:') && !decoded.startsWith('handle:')) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}
