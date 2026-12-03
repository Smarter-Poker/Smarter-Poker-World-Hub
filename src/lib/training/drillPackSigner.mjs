/**
 * SERVER-ONLY HMAC-SHA256 SIGNED CUSTOM DRILL PACK TOKENS
 * -----------------------------------------------------------------------------
 * Kept separate from browser-safe `wave9Logic.mjs` so webpack client bundles
 * never pull `node:crypto`.
 */

import { createHmac, timingSafeEqual } from 'node:crypto';

function resolveDrillPackSecret(explicitSecret) {
  return String(
    explicitSecret
    || process.env.TRAINING_DRILL_PACK_SECRET
    || process.env.SUPABASE_SERVICE_ROLE_KEY
    || 'smarter-poker-drill-pack-v1',
  );
}

export function signDrillPackToken(payload, explicitSecret) {
  const clean = {
    v: 1,
    title: String(payload?.title || 'Custom GTO Drill Pack').slice(0, 80),
    gameId: String(payload?.gameId || 'cash-002').slice(0, 64),
    street: String(payload?.street || 'all').slice(0, 16),
    position: String(payload?.position || 'all').slice(0, 16),
    stackDepth: Number.isFinite(Number(payload?.stackDepth)) ? Number(payload.stackDepth) : 100,
    handCount: Math.min(50, Math.max(5, Number(payload?.handCount) || 12)),
    mode: String(payload?.mode || 'standard').slice(0, 24),
    creatorName: String(payload?.creatorName || 'Smarter.Poker Coach').slice(0, 48),
    createdAt: payload?.createdAt || new Date().toISOString(),
  };
  const bodyB64 = Buffer.from(JSON.stringify(clean), 'utf8').toString('base64url');
  const sig = createHmac('sha256', resolveDrillPackSecret(explicitSecret))
    .update(bodyB64)
    .digest('base64url');
  return `${bodyB64}.${sig}`;
}

export function verifyDrillPackToken(token, explicitSecret) {
  if (typeof token !== 'string' || !token.includes('.')) return { ok: false, reason: 'malformed_token' };
  const [bodyB64, sig] = token.split('.', 2);
  if (!bodyB64 || !sig) return { ok: false, reason: 'malformed_token' };
  const expected = createHmac('sha256', resolveDrillPackSecret(explicitSecret))
    .update(bodyB64)
    .digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, reason: 'invalid_signature' };
  }
  try {
    const parsed = JSON.parse(Buffer.from(bodyB64, 'base64url').toString('utf8'));
    if (!parsed || parsed.v !== 1 || !parsed.gameId) return { ok: false, reason: 'invalid_payload' };
    return { ok: true, pack: parsed };
  } catch {
    return { ok: false, reason: 'invalid_json' };
  }
}
