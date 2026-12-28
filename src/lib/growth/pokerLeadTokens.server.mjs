/**
 * Server-Only HMAC-SHA256 Progressive Capture Tokens
 * ============================================================================
 * Separated from `pokerLeadEngine.mjs` so client-rendered pages importing
 * `pokerLeadEngine.mjs` never pull `node:crypto` or server secret references
 * into the Next.js Webpack browser bundle (preventing UnhandledSchemeError
 * and browserify `Function()` CSP violations).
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
