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

const ALLOWED_TRIAGE_TABLES = new Set(['captured', 'social']);
const ALLOWED_TRIAGE_ACTIONS = new Set(['contacted', 'vip_starred', 'snooze_7d', 'suppressed']);
const DEFAULT_TRIAGE_TTL_MS = 14 * 24 * 60 * 60 * 1000;

export function issueOwnerLeadTriageToken({
  leadTable,
  leadId,
  action,
  ttlMs = DEFAULT_TRIAGE_TTL_MS,
} = {}) {
  const cleanTable = String(leadTable || '').trim();
  const cleanId = String(leadId || '').trim();
  const cleanAction = String(action || '').trim();
  if (
    !ALLOWED_TRIAGE_TABLES.has(cleanTable) ||
    !ALLOWED_TRIAGE_ACTIONS.has(cleanAction) ||
    !cleanId ||
    cleanId.length > 120
  ) {
    return null;
  }
  const safeTtl =
    Number.isFinite(Number(ttlMs)) && Number(ttlMs) > 0
      ? Math.min(90 * 24 * 60 * 60 * 1000, Math.round(Number(ttlMs)))
      : DEFAULT_TRIAGE_TTL_MS;
  const payloadObj = {
    t: cleanTable,
    id: cleanId,
    a: cleanAction,
    exp: Date.now() + safeTtl,
  };
  const payload = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const mac = crypto
    .createHmac('sha256', getGrowthTokenSecret())
    .update(`triage|${payload}`)
    .digest('hex')
    .slice(0, 40);
  return `${payload}.${mac}`;
}

export function verifyOwnerLeadTriageToken(token) {
  const clean = String(token || '').trim();
  const dotIdx = clean.indexOf('.');
  if (dotIdx <= 0) return null;
  const payload = clean.slice(0, dotIdx);
  const sig = clean.slice(dotIdx + 1);
  if (!/^[A-Za-z0-9_-]{8,600}$/.test(payload) || !/^[a-f0-9]{40}$/.test(sig)) return null;
  const expected = crypto
    .createHmac('sha256', getGrowthTokenSecret())
    .update(`triage|${payload}`)
    .digest('hex')
    .slice(0, 40);
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed !== 'object') return null;
    if (!ALLOWED_TRIAGE_TABLES.has(parsed.t)) return null;
    if (!ALLOWED_TRIAGE_ACTIONS.has(parsed.a)) return null;
    if (typeof parsed.id !== 'string' || !parsed.id.trim() || parsed.id.length > 120) return null;
    if (!Number.isFinite(Number(parsed.exp)) || Number(parsed.exp) <= Date.now()) return null;
    return {
      leadTable: parsed.t,
      leadId: parsed.id.trim(),
      action: parsed.a,
      expiresAt: Number(parsed.exp),
    };
  } catch {
    return null;
  }
}

export function hashHostPin(rawPin) {
  const clean = typeof rawPin === 'string' ? rawPin.trim() : '';
  if (clean.length < 4 || clean.length > 32) return null;
  return crypto.createHash('sha256').update(clean, 'utf8').digest('hex');
}

export function isValidAssistantPin(rawPin) {
  const clean = typeof rawPin === 'string' ? rawPin.trim() : '';
  return /^[A-Za-z0-9]{4,12}$/.test(clean);
}

export function hashAssistantPin(rawPin) {
  const clean = typeof rawPin === 'string' ? rawPin.trim() : '';
  if (!isValidAssistantPin(clean)) return null;
  return hashHostPin(clean);
}

export function verifyHostPin(candidatePin, expectedSha256Hex) {
  const candDigest = hashHostPin(candidatePin);
  if (!candDigest || typeof expectedSha256Hex !== 'string' || !expectedSha256Hex) return false;
  const a = Buffer.from(candDigest, 'utf8');
  const b = Buffer.from(expectedSha256Hex, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function generateSeatRequestId(nowMs = Date.now()) {
  return `req_${Number(nowMs).toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
}
