/**
 * SERVER-ONLY HMAC-SHA256 SIGNED CUSTOM DRILL PACK TOKENS
 * -----------------------------------------------------------------------------
 * Kept separate from browser-safe `wave9Logic.mjs` so webpack client bundles
 * never pull `node:crypto`.
 */

import { createHmac, timingSafeEqual } from 'node:crypto';

const TOKEN_SEGMENT_RE = /^[A-Za-z0-9_-]+$/;
const VALID_STREETS = new Set(['all', 'preflop', 'flop', 'turn', 'river']);
const VALID_POSITIONS = new Set(['all', 'UTG', 'UTG+1', 'UTG+2', 'LJ', 'MP', 'MP+1', 'HJ', 'CO', 'BTN', 'SB', 'BB']);
const VALID_MODES = new Set(['standard', 'adaptive', 'strict_rng']);
const VALID_VARIANTS = new Set(['nlh', 'plo4', 'plo5', 'plo6', 'plo8']);
const VALID_FORMATS = new Set(['cash', 'mtt', 'spins', 'hu', '9max']);

function resolveDrillPackSecret(explicitSecret) {
  if (explicitSecret && typeof explicitSecret === 'string') {
    return createHmac('sha256', explicitSecret).update('smarter-poker:drill-pack-key:v1').digest();
  }
  const dedicated = process.env.TRAINING_DRILL_PACK_SECRET;
  if (dedicated) {
    return createHmac('sha256', dedicated).update('smarter-poker:drill-pack-key:v1').digest();
  }
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (serviceKey) {
    return createHmac('sha256', serviceKey).update('smarter-poker:drill-pack-key:v1').digest();
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('TRAINING_DRILL_PACK_SECRET (or SUPABASE_SERVICE_ROLE_KEY) is required in production');
  }
  return createHmac('sha256', 'smarter-poker-dev-local-drill-pack-key-v1').update('smarter-poker:drill-pack-key:v1').digest();
}

export function normalizeDrillPackInput(payload = {}) {
  const rawStreet = String(payload?.street || 'all').trim().toLowerCase();
  const rawPosRaw = String(payload?.position || 'all').trim();
  const rawPos = rawPosRaw.toLowerCase() === 'all' ? 'all' : rawPosRaw.toUpperCase();
  const rawMode = String(payload?.mode || 'standard').trim().toLowerCase();
  const rawVariant = String(payload?.variant || '').trim().toLowerCase();
  const rawFormat = String(payload?.format || '').trim().toLowerCase();
  const parsedStack = Number(payload?.stackDepth);
  const stackDepth = Number.isFinite(parsedStack)
    ? Math.min(500, Math.max(5, Math.round(parsedStack)))
    : 100;
  const parsedHands = Number(payload?.handCount);
  const handCount = Number.isFinite(parsedHands)
    ? Math.min(50, Math.max(5, Math.round(parsedHands)))
    : 12;

  return {
    v: 1,
    title: String(payload?.title || 'Custom GTO Drill Pack').trim().slice(0, 80) || 'Custom GTO Drill Pack',
    gameId: String(payload?.gameId || 'cash-002').trim().slice(0, 64),
    street: VALID_STREETS.has(rawStreet) ? rawStreet : 'all',
    position: VALID_POSITIONS.has(rawPos) ? rawPos : 'all',
    stackDepth,
    handCount,
    mode: VALID_MODES.has(rawMode) ? rawMode : 'standard',
    ...(VALID_VARIANTS.has(rawVariant) ? { variant: rawVariant } : {}),
    ...(VALID_FORMATS.has(rawFormat) ? { format: rawFormat } : {}),
    creatorName: String(payload?.creatorName || 'Smarter.Poker Coach').trim().slice(0, 48) || 'Smarter.Poker Coach',
    createdAt: payload?.createdAt || new Date().toISOString(),
  };
}

export function signDrillPackToken(payload, explicitSecret) {
  const clean = normalizeDrillPackInput(payload);
  const bodyB64 = Buffer.from(JSON.stringify(clean), 'utf8').toString('base64url');
  const sig = createHmac('sha256', resolveDrillPackSecret(explicitSecret))
    .update(bodyB64)
    .digest('base64url');
  return `${bodyB64}.${sig}`;
}

export function verifyDrillPackToken(token, explicitSecret) {
  if (typeof token !== 'string' || token.length > 2048 || !token.includes('.')) {
    return { ok: false, reason: 'malformed_token' };
  }
  const parts = token.split('.');
  if (parts.length !== 2) return { ok: false, reason: 'malformed_token' };
  const [bodyB64, sig] = parts;
  if (!bodyB64 || !sig || !TOKEN_SEGMENT_RE.test(bodyB64) || !TOKEN_SEGMENT_RE.test(sig)) {
    return { ok: false, reason: 'malformed_token' };
  }
  let expected;
  try {
    expected = createHmac('sha256', resolveDrillPackSecret(explicitSecret))
      .update(bodyB64)
      .digest('base64url');
  } catch {
    return { ok: false, reason: 'signing_key_unavailable' };
  }
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, reason: 'invalid_signature' };
  }
  try {
    const parsed = JSON.parse(Buffer.from(bodyB64, 'base64url').toString('utf8'));
    if (!parsed || parsed.v !== 1 || typeof parsed.gameId !== 'string' || !parsed.gameId) {
      return { ok: false, reason: 'invalid_payload' };
    }
    return { ok: true, pack: parsed };
  } catch {
    return { ok: false, reason: 'invalid_json' };
  }
}
