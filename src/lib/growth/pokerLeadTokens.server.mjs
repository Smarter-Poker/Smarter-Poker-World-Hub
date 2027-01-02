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
    process.env.SUPABASE_SECRET_KEY,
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

/**
 * A seat or pledge answers to the key its own phone was given (2027-01-02).
 *
 * Anybody can type somebody else's email address. Saving a record that already exists therefore keeps
 * its key, and the answer carries the key only for a new record or for a caller who already holds it.
 * `existing` needs capture_token_hash.
 */
export function keyForSavedContact({ contactKey, vertical, existing = null, presentedToken = '' }) {
  const presentedHash = hashProgressiveCaptureToken(presentedToken);
  if (existing?.capture_token_hash) {
    const holdsKey = Boolean(presentedHash) && presentedHash === existing.capture_token_hash;
    return { holdsKey, captureToken: holdsKey ? String(presentedToken).trim() : null, tokenHash: existing.capture_token_hash };
  }
  const { token, tokenHash } = issueProgressiveCaptureToken(contactKey, vertical);
  return { holdsKey: true, captureToken: token, tokenHash };
}

export function normalizeUnsubscribeContactKey(rawKey) {
  const clean = String(rawKey || '').trim();
  if (!clean) return null;
  // Handle scoped contact keys such as `table:<CODE>:email:...`, `table:<CODE>:sponsor:<N>:email:...`, `demand:<state>:<city>:email:...`
  const scopedMatch = /(?:^|:)(email|phone|handle):(.+)$/i.exec(clean);
  if (scopedMatch) {
    const kind = scopedMatch[1].toLowerCase();
    const val = scopedMatch[2].trim();
    if (!val) return null;
    if (kind === 'email') return `email:${val.toLowerCase()}`;
    if (kind === 'handle') return `handle:${val.toLowerCase().replace(/^@+/, '')}`;
    return `phone:${val}`;
  }
  // Unprefixed email fallback
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
    return `email:${clean.toLowerCase()}`;
  }
  // Unprefixed E.164 / 10+ digit phone fallback
  const digits = clean.replace(/\D/g, '');
  if (
    (clean.startsWith('+') || /^[\d()\s.-]+$/.test(clean)) &&
    digits.length >= 10 &&
    digits.length <= 15
  ) {
    const e164 = digits.length === 10 ? `+1${digits}` : `+${digits}`;
    return `phone:${e164}`;
  }
  return null;
}

export function issueGrowthUnsubscribeToken(contactKey) {
  const cleanKey = normalizeUnsubscribeContactKey(contactKey);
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
    return normalizeUnsubscribeContactKey(decoded);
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

const DEFAULT_ROLLCALL_RSVP_TTL_MS = 14 * 24 * 60 * 60 * 1000;

export function issueRollCallRsvpToken({
  leadId,
  tableCode,
  ttlMs = DEFAULT_ROLLCALL_RSVP_TTL_MS,
} = {}) {
  const cleanId = String(leadId || '').trim();
  const cleanCode = String(tableCode || '').trim().toUpperCase();
  if (!cleanId || cleanId.length > 120 || !/^[A-Z0-9-]{4,24}$/.test(cleanCode)) {
    return null;
  }
  const safeTtl =
    Number.isFinite(Number(ttlMs)) && Number(ttlMs) > 0
      ? Math.min(90 * 24 * 60 * 60 * 1000, Math.round(Number(ttlMs)))
      : DEFAULT_ROLLCALL_RSVP_TTL_MS;
  const payloadObj = {
    id: cleanId,
    c: cleanCode,
    exp: Date.now() + safeTtl,
  };
  const payload = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const mac = crypto
    .createHmac('sha256', getGrowthTokenSecret())
    .update(`rsvp|${payload}`)
    .digest('hex')
    .slice(0, 40);
  return `${payload}.${mac}`;
}

export function verifyRollCallRsvpToken(token) {
  const clean = String(token || '').trim();
  const dotIdx = clean.indexOf('.');
  if (dotIdx <= 0) return null;
  const payload = clean.slice(0, dotIdx);
  const sig = clean.slice(dotIdx + 1);
  if (!/^[A-Za-z0-9_-]{8,600}$/.test(payload) || !/^[a-f0-9]{40}$/.test(sig)) return null;
  const expected = crypto
    .createHmac('sha256', getGrowthTokenSecret())
    .update(`rsvp|${payload}`)
    .digest('hex')
    .slice(0, 40);
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed !== 'object') return null;
    if (typeof parsed.id !== 'string' || !parsed.id.trim() || parsed.id.length > 120) return null;
    const cleanCode = String(parsed.c || '').trim().toUpperCase();
    if (!/^[A-Z0-9-]{4,24}$/.test(cleanCode)) return null;
    if (!Number.isFinite(Number(parsed.exp)) || Number(parsed.exp) <= Date.now()) return null;
    return {
      leadId: parsed.id.trim(),
      tableCode: cleanCode,
      expiresAt: Number(parsed.exp),
    };
  } catch {
    return null;
  }
}

export function hashHostPin(rawPin) {
  const clean = typeof rawPin === 'string' ? rawPin.trim() : '';
  if (clean.length < 4 || clean.length > 32) return null;
  const salt = crypto.randomBytes(8).toString('hex');
  const digest = crypto.createHash('sha256').update(`${salt}:${clean}`, 'utf8').digest('hex');
  return `sha256$${salt}$${digest}`;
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

export function verifyHostPin(candidatePin, storedHash) {
  const clean = typeof candidatePin === 'string' ? candidatePin.trim() : '';
  if (clean.length < 4 || clean.length > 32 || typeof storedHash !== 'string' || !storedHash) {
    return false;
  }
  const saltedMatch = /^sha256\$([a-f0-9]{16})\$([a-f0-9]{64})$/i.exec(storedHash);
  if (saltedMatch) {
    const salt = saltedMatch[1].toLowerCase();
    const expectedHex = saltedMatch[2].toLowerCase();
    const candDigest = crypto.createHash('sha256').update(`${salt}:${clean}`, 'utf8').digest('hex');
    const a = Buffer.from(candDigest, 'utf8');
    const b = Buffer.from(expectedHex, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  if (/^[a-f0-9]{64}$/i.test(storedHash)) {
    const legacyDigest = crypto.createHash('sha256').update(clean, 'utf8').digest('hex');
    const a = Buffer.from(legacyDigest, 'utf8');
    const b = Buffer.from(storedHash.toLowerCase(), 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  return false;
}

export function generateSeatRequestId(nowMs = Date.now()) {
  return `req_${Number(nowMs).toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
}

export function sha256HexDigest(rawInput) {
  return crypto
    .createHash('sha256')
    .update(String(rawInput ?? ''), 'utf8')
    .digest('hex');
}

export function generateRandomHex(numBytes = 8) {
  const safeBytes = Math.max(1, Math.min(64, Math.round(Number(numBytes) || 8)));
  return crypto.randomBytes(safeBytes).toString('hex');
}

const DEFAULT_HOST_ROLLOVER_TTL_MS = 14 * 24 * 60 * 60 * 1000;

export function issueHostRolloverToken({
  leadId = '',
  tableCode,
  ttlMs = DEFAULT_HOST_ROLLOVER_TTL_MS,
} = {}) {
  const cleanCode = String(tableCode || '').trim().toUpperCase();
  const cleanId = String(leadId || cleanCode).trim().slice(0, 120);
  if (!cleanId || !/^[A-Z0-9-]{4,24}$/.test(cleanCode)) return null;
  const safeTtl =
    Number.isFinite(Number(ttlMs)) && Number(ttlMs) > 0
      ? Math.min(90 * 24 * 60 * 60 * 1000, Math.round(Number(ttlMs)))
      : DEFAULT_HOST_ROLLOVER_TTL_MS;
  const payloadObj = {
    purpose: 'host_rollover',
    id: cleanId,
    c: cleanCode,
    exp: Date.now() + safeTtl,
  };
  const payload = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const mac = crypto
    .createHmac('sha256', getGrowthTokenSecret())
    .update(`host_rollover|${payload}`)
    .digest('hex')
    .slice(0, 40);
  return `${payload}.${mac}`;
}

export function verifyHostRolloverToken(token) {
  const clean = String(token || '').trim();
  const dotIdx = clean.indexOf('.');
  if (dotIdx <= 0) return null;
  const payload = clean.slice(0, dotIdx);
  const sig = clean.slice(dotIdx + 1);
  if (!/^[A-Za-z0-9_-]{8,600}$/.test(payload) || !/^[a-f0-9]{40}$/.test(sig)) return null;
  const expected = crypto
    .createHmac('sha256', getGrowthTokenSecret())
    .update(`host_rollover|${payload}`)
    .digest('hex')
    .slice(0, 40);
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.purpose && parsed.purpose !== 'host_rollover') return null;
    const cleanCode = String(parsed.c || parsed.tableCode || '').trim().toUpperCase();
    const cleanId = String(parsed.id || parsed.leadId || '').trim();
    if (!cleanId || cleanId.length > 120 || !/^[A-Z0-9-]{4,24}$/.test(cleanCode)) return null;
    if (!Number.isFinite(Number(parsed.exp)) || Number(parsed.exp) <= Date.now()) return null;
    return {
      purpose: 'host_rollover',
      leadId: cleanId,
      tableCode: cleanCode,
      expiresAt: Number(parsed.exp),
    };
  } catch {
    return null;
  }
}

export const DEFAULT_EVENT_CLONE_TTL_MS = 60 * 24 * 60 * 60 * 1000;

export function issueEventCloneToken(tableCodeOrOpts, maybeOpts = {}) {
  const isObj = tableCodeOrOpts && typeof tableCodeOrOpts === 'object';
  const rawCode = isObj
    ? (tableCodeOrOpts.tableCode || tableCodeOrOpts.code || '')
    : tableCodeOrOpts;
  const rawTtl = isObj ? tableCodeOrOpts.ttlMs : maybeOpts?.ttlMs;
  const cleanCode = String(rawCode || '').trim().toUpperCase();
  if (!/^[A-Z0-9-]{4,24}$/.test(cleanCode)) return null;
  const safeTtl =
    Number.isFinite(Number(rawTtl)) && Number(rawTtl) > 0
      ? Math.min(90 * 24 * 60 * 60 * 1000, Math.round(Number(rawTtl)))
      : DEFAULT_EVENT_CLONE_TTL_MS;
  const payloadObj = {
    purpose: 'event_clone',
    c: cleanCode,
    exp: Date.now() + safeTtl,
  };
  const payload = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const mac = crypto
    .createHmac('sha256', getGrowthTokenSecret())
    .update(`event_clone|${payload}`)
    .digest('hex')
    .slice(0, 40);
  return `${payload}.${mac}`;
}

export function verifyEventCloneToken(token) {
  const clean = String(token || '').trim();
  const dotIdx = clean.indexOf('.');
  if (dotIdx <= 0) return null;
  const payload = clean.slice(0, dotIdx);
  const sig = clean.slice(dotIdx + 1);
  if (!/^[A-Za-z0-9_-]{8,600}$/.test(payload) || !/^[a-f0-9]{40}$/.test(sig)) return null;
  const expected = crypto
    .createHmac('sha256', getGrowthTokenSecret())
    .update(`event_clone|${payload}`)
    .digest('hex')
    .slice(0, 40);
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.purpose !== 'event_clone') return null;
    const cleanCode = String(parsed.c || parsed.tableCode || '').trim().toUpperCase();
    if (!/^[A-Z0-9-]{4,24}$/.test(cleanCode)) return null;
    if (!Number.isFinite(Number(parsed.exp)) || Number(parsed.exp) <= Date.now()) return null;
    return {
      ok: true,
      purpose: 'event_clone',
      tableCode: cleanCode,
      expiresAt: Number(parsed.exp),
    };
  } catch {
    return null;
  }
}
