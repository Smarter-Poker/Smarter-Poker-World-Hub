/**
 * Cage Express Pay QR Token Cryptography & Mystery-Bounty Helpers (P4-26).
 *
 * Format:
 *   `EXPR1.<base64urlPayload>.<hmacSha256Hex>`
 *
 * Uses HMAC-SHA256 over `EXPR1.<base64urlPayload>` and constant-time digest
 * verification via `crypto.timingSafeEqual`.
 */
import crypto from 'node:crypto';

export const EXPRESS_PAY_TOKEN_PREFIX = 'EXPR1';
export const EXPRESS_PAY_HOLD_TTL_MS = 30 * 60 * 1000;

function toBase64Url(utf8Text) {
  return Buffer.from(utf8Text, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function fromBase64Url(b64url) {
  const normalized = String(b64url || '')
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + '='.repeat(padLen), 'base64').toString('utf8');
}

export function computeExpressPayHmac(encodedPayload, secret) {
  return crypto
    .createHmac('sha256', String(secret))
    .update(`${EXPRESS_PAY_TOKEN_PREFIX}.${encodedPayload}`, 'utf8')
    .digest('hex');
}

export function mintExpressPayToken(
  { reservationId, venueId, tournamentId, buyinCents, feeCents, expiresAtMs } = {},
  secret
) {
  const cleanSecret = typeof secret === 'string' ? secret.trim() : '';
  if (!cleanSecret) {
    throw new Error('Express Pay QR signing secret is required');
  }
  const rid = String(reservationId ?? '').trim();
  const vid = String(venueId ?? '').trim();
  const tid = String(tournamentId ?? '').trim();
  if (!rid || !vid || !tid) {
    throw new Error('Express Pay QR requires reservationId, venueId, and tournamentId');
  }
  const buyin = Number(buyinCents);
  const fee = Number(feeCents);
  const exp = Number(expiresAtMs);
  if (!Number.isFinite(buyin) || buyin < 0 || !Number.isFinite(fee) || fee < 0) {
    throw new Error('Express Pay QR buyinCents and feeCents must be non-negative numbers');
  }
  if (!Number.isFinite(exp) || exp <= 0) {
    throw new Error('Express Pay QR expiresAtMs must be a positive timestamp');
  }

  const canonicalPayload = {
    v: 1,
    rid,
    vid,
    tid,
    buyin: Math.trunc(buyin),
    fee: Math.trunc(fee),
    exp: Math.trunc(exp),
  };

  const encodedPayload = toBase64Url(JSON.stringify(canonicalPayload));
  const hmacHex = computeExpressPayHmac(encodedPayload, cleanSecret);
  return `${EXPRESS_PAY_TOKEN_PREFIX}.${encodedPayload}.${hmacHex}`;
}

export function extractExpressPayHmac(token) {
  if (typeof token !== 'string') return null;
  const parts = token.trim().split('.');
  if (parts.length !== 3 || parts[0] !== EXPRESS_PAY_TOKEN_PREFIX) return null;
  return /^[0-9a-f]{64}$/i.test(parts[2]) ? parts[2].toLowerCase() : null;
}

export function verifyExpressPayToken(token, secret, nowMs = Date.now()) {
  const cleanSecret = typeof secret === 'string' ? secret.trim() : '';
  if (!cleanSecret) {
    return { valid: false, reason: 'missing_secret', payload: null };
  }
  if (typeof token !== 'string' || !token.trim()) {
    return { valid: false, reason: 'malformed_token', payload: null };
  }

  const parts = token.trim().split('.');
  if (parts.length !== 3 || parts[0] !== EXPRESS_PAY_TOKEN_PREFIX) {
    return { valid: false, reason: 'malformed_token', payload: null };
  }

  const [, encodedPayload, providedHex] = parts;
  if (!/^[A-Za-z0-9_-]+$/.test(encodedPayload) || !/^[0-9a-f]{64}$/i.test(providedHex)) {
    return { valid: false, reason: 'malformed_token', payload: null };
  }

  const expectedHex = computeExpressPayHmac(encodedPayload, cleanSecret);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const providedBuf = Buffer.from(providedHex.toLowerCase(), 'hex');
  if (
    expectedBuf.length !== 32
    || providedBuf.length !== 32
    || !crypto.timingSafeEqual(expectedBuf, providedBuf)
  ) {
    return { valid: false, reason: 'invalid_signature', payload: null };
  }

  let parsed = null;
  try {
    parsed = JSON.parse(fromBase64Url(encodedPayload));
  } catch {
    return { valid: false, reason: 'malformed_payload', payload: null };
  }

  if (
    !parsed
    || typeof parsed !== 'object'
    || parsed.v !== 1
    || !parsed.rid
    || !parsed.vid
    || !parsed.tid
    || !Number.isFinite(Number(parsed.buyin))
    || Number(parsed.buyin) < 0
    || !Number.isFinite(Number(parsed.fee))
    || Number(parsed.fee) < 0
    || !Number.isFinite(Number(parsed.exp))
  ) {
    return { valid: false, reason: 'malformed_payload', payload: null };
  }

  const normalizedPayload = {
    reservationId: String(parsed.rid),
    venueId: String(parsed.vid),
    tournamentId: String(parsed.tid),
    buyinCents: Math.trunc(Number(parsed.buyin)),
    feeCents: Math.trunc(Number(parsed.fee)),
    expiresAtMs: Math.trunc(Number(parsed.exp)),
  };

  const checkNow = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
  if (checkNow >= normalizedPayload.expiresAtMs) {
    return {
      valid: false,
      reason: 'token_expired',
      payload: normalizedPayload,
    };
  }

  return {
    valid: true,
    reason: null,
    hmac: expectedHex,
    payload: normalizedPayload,
  };
}

function sanitizeBountyText(val) {
  return String(val ?? '')
    .replace(/[\u2010\u2011\u2012\u2013\u2014\u2015]/g, '-')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .trim();
}

export function isMysteryBountyTournament(tourn) {
  if (!tourn || typeof tourn !== 'object') return false;
  if (tourn.is_mystery_bounty === true || tourn.has_mystery_bounty === true) return true;
  const typeStr = String(tourn.tournament_type || tourn.bounty_type || tourn.format || '').toLowerCase();
  if (typeStr.includes('mystery')) return true;
  const nameStr = String(tourn.name || '').toLowerCase();
  if (nameStr.includes('mystery bounty') || nameStr.includes('mystery-bounty')) return true;
  if (Number(tourn.mystery_bounty_pool ?? tourn.mystery_bounty_top_prize ?? 0) > 0) return true;
  if (Array.isArray(tourn.mystery_bounty_reveals) && tourn.mystery_bounty_reveals.length > 0) return true;
  if (Array.isArray(tourn.mystery_reveals) && tourn.mystery_reveals.length > 0) return true;
  return false;
}

export function normalizeMysteryBountyReveals(tournaments = [], snapshotReveals = []) {
  const reveals = [];
  const seenIds = new Set();

  const pushReveal = (raw, fallbackTournament = null, idx = 0) => {
    if (!raw || typeof raw !== 'object') return;
    const id = String(
      raw.id
      || raw.envelope_id
      || `${fallbackTournament?.id || 'mb'}-${raw.envelope_number || idx}`
    );
    if (seenIds.has(id)) return;
    seenIds.add(id);

    const amountDollars = raw.amount_cents != null && Number.isFinite(Number(raw.amount_cents))
      ? Number(raw.amount_cents) / 100
      : (Number(raw.prize_amount ?? raw.bounty_amount ?? raw.amount ?? 0) || 0);

    const tierRaw = String(raw.tier || raw.envelope_tier || '').toLowerCase();
    const isTopEnvelope = Boolean(
      raw.is_top_prize
      || raw.is_grand_bounty
      || tierRaw === 'top'
      || tierRaw === 'grand'
      || tierRaw === 'jackpot'
    );

    reveals.push({
      id,
      tournament_id: String(raw.tournament_id || fallbackTournament?.id || ''),
      tournament_name: sanitizeBountyText(
        raw.tournament_name || fallbackTournament?.name || 'Mystery Bounty Event'
      ),
      player_name: sanitizeBountyText(
        raw.player_name || raw.winner_name || raw.drawn_by || 'Verified Finalist'
      ),
      envelope_label: sanitizeBountyText(
        raw.envelope_label
        || (raw.envelope_number != null ? `Envelope #${raw.envelope_number}` : '')
        || (isTopEnvelope ? 'Top Mystery Envelope' : 'Mystery Envelope')
      ),
      amount_dollars: Math.max(0, amountDollars),
      is_top_envelope: isTopEnvelope,
      revealed_at: raw.revealed_at || raw.drawn_at || raw.created_at || null,
    });
  };

  if (Array.isArray(snapshotReveals)) {
    snapshotReveals.forEach((r, idx) => pushReveal(r, null, idx));
  }

  for (const t of Array.isArray(tournaments) ? tournaments : []) {
    const list = Array.isArray(t?.mystery_bounty_reveals)
      ? t.mystery_bounty_reveals
      : Array.isArray(t?.mystery_reveals)
        ? t.mystery_reveals
        : [];
    list.forEach((r, idx) => pushReveal(r, t, idx));
  }

  return reveals.sort((a, b) => {
    const ta = a.revealed_at ? Date.parse(a.revealed_at) : 0;
    const tb = b.revealed_at ? Date.parse(b.revealed_at) : 0;
    if (Number.isFinite(tb) && Number.isFinite(ta) && tb !== ta) return tb - ta;
    return b.amount_dollars - a.amount_dollars;
  });
}
