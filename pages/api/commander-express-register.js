/**
 * Fast-Lane Mobile Tournament Pre-Registration (`Cage Express Pay QR`, P4-26).
 *
 * Route: `/api/commander-express-register` (kept outside `/api/commander/:path*`
 * so Vercel never rewrites requests away from World Hub).
 *
 * - `GET ?tournament_id=<uuid>`: returns the authenticated player's active
 *   non-expired `reserved` hold and signed `EXPR1...` QR token if one exists.
 * - `POST { tournament_id, entry_type: 'initial' | 'reentry' }`: verifies the
 *   tournament is in `registering` or `running` status, resolves player profile
 *   and linked `commander_members` row, enforces 1 active `reserved` hold per
 *   `(tournament_id, user_id)`, creates a 30-minute hold in
 *   `public.commander_tournament_express_reservations` signed with
 *   `SUPABASE_JWT_SECRET`, emits a zero-PII `commander-venue-pulse:<venueId>`
 *   broadcast pulse (`entity: 'tournaments'`), and returns the reservation + QR token.
 */
import crypto from 'node:crypto';
import { applyRateLimit, LIMITS } from '../../src/lib/apiRateLimit.js';
import { createClient } from '../../src/lib/supabaseServerClient.js';
import { requireServiceRoleKey, sendServiceKeyMissing, serviceRoleKeyOrNull } from '../../src/lib/server/serviceRoleKey.js';
import { reportApiError } from '../../src/lib/apiErrorHandler.js';
import {
  EXPRESS_PAY_HOLD_TTL_MS,
  mintExpressPayToken,
  extractExpressPayHmac,
} from '../../src/lib/commander/expressPayQr.js';
import { emitServerVenuePulse } from '../../vendor/commander-shared/src/lib/commander/venueRealtimePulse.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_ENTRY_TYPES = new Set(['initial', 'reentry']);
const ELIGIBLE_TOURNAMENT_STATUSES = new Set([
  'registration',
  'scheduled',
  'paused',
  'registering',
  'running',
]);
const RESTRICTED_MEMBER_STATUSES = new Set(['banned', 'suspended', 'self_excluded']);

export function isTournamentEligibleForExpressRegister(tournament) {
  if (!tournament || typeof tournament !== 'object') return false;
  const status = String(tournament.status || '').trim().toLowerCase();
  if (!ELIGIBLE_TOURNAMENT_STATUSES.has(status)) return false;
  if ((status === 'running' || status === 'paused') && tournament.late_reg_open === false) {
    return false;
  }
  return true;
}

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = requireServiceRoleKey('commander-express-register');
    _supabase = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }
  return _supabase;
}

function extractBearerToken(req) {
  const header = req?.headers?.authorization || req?.headers?.Authorization || '';
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length >= 12 ? token : null;
}

function sanitizePlayerName(raw) {
  const cleaned = String(raw ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[\u2010\u2011\u2012\u2013\u2014\u2015]/g, '-')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned ? cleaned.slice(0, 80) : '';
}

function toCents(dollarsVal, centsVal) {
  if (centsVal != null && Number.isFinite(Number(centsVal))) {
    return Math.max(0, Math.round(Number(centsVal)));
  }
  if (dollarsVal != null && Number.isFinite(Number(dollarsVal))) {
    return Math.max(0, Math.round(Number(dollarsVal) * 100));
  }
  return 0;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Authorization');

  try {
    if (!applyRateLimit(req, res, req.method === 'POST' ? LIMITS.write : LIMITS.read)) return;

    if (req.method !== 'GET' && req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      return res.status(405).json({ success: false, error: 'Method Not Allowed' });
    }

    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({ success: false, error: 'Authentication Required' });
    }

    const jwtSecret = String(process.env.SUPABASE_JWT_SECRET || '').trim();
    if (!jwtSecret) {
      return res.status(503).json({
        success: false,
        error: 'Express Pay Signing Configuration Unavailable',
      });
    }

    const supabase = getSupabase();
    if (typeof supabase?.auth?.getUser !== 'function') {
      return res.status(503).json({ success: false, error: 'Auth Verification Unavailable' });
    }

    const { data: authData, error: authErr } = await supabase.auth.getUser(token);
    const user = authData?.user || null;
    if (authErr || !user?.id) {
      return res.status(401).json({ success: false, error: 'Invalid Or Expired Session Token' });
    }

    const nowMs = Date.now();

    if (req.method === 'GET') {
      const rawTid = Array.isArray(req.query?.tournament_id)
        ? req.query.tournament_id[0]
        : req.query?.tournament_id;
      const tournamentId = String(rawTid || '').trim();
      if (!UUID_RE.test(tournamentId)) {
        return res.status(400).json({ success: false, error: 'Valid Tournament ID Required' });
      }

      const { data: rows, error: lookupErr } = await supabase
        .from('commander_tournament_express_reservations')
        .select('id, venue_id, tournament_id, member_id, user_id, player_name, entry_type, buyin_cents, fee_cents, express_qr_hmac, status, expires_at, redeemed_at, tournament_entry_id, created_at')
        .eq('tournament_id', tournamentId)
        .eq('user_id', user.id)
        .eq('status', 'reserved')
        .order('created_at', { ascending: false })
        .limit(5);

      if (lookupErr) {
        return res.status(500).json({
          success: false,
          error: 'Could Not Check Express Reservation Status',
        });
      }

      const activeRow = (Array.isArray(rows) ? rows : []).find((r) => {
        const expMs = Date.parse(String(r.expires_at || ''));
        return Number.isFinite(expMs) && expMs > nowMs;
      }) || null;

      if (!activeRow) {
        return res.status(200).json({
          success: true,
          data: { reservation: null, express_qr_token: null },
        });
      }

      const expressQrToken = mintExpressPayToken(
        {
          reservationId: activeRow.id,
          venueId: activeRow.venue_id,
          tournamentId: activeRow.tournament_id,
          buyinCents: activeRow.buyin_cents,
          feeCents: activeRow.fee_cents,
          expiresAtMs: Date.parse(String(activeRow.expires_at)),
        },
        jwtSecret
      );

      return res.status(200).json({
        success: true,
        data: {
          reservation: activeRow,
          express_qr_token: expressQrToken,
        },
      });
    }

    // POST { tournament_id, entry_type }
    const body = typeof req.body === 'string'
      ? JSON.parse(req.body || '{}')
      : (req.body && typeof req.body === 'object' ? req.body : {});

    const tournamentId = String(body.tournament_id || '').trim();
    if (!UUID_RE.test(tournamentId)) {
      return res.status(400).json({ success: false, error: 'Valid Tournament ID Required' });
    }

    const rawEntryType = body.entry_type != null ? String(body.entry_type).trim().toLowerCase() : 'initial';
    if (!ALLOWED_ENTRY_TYPES.has(rawEntryType)) {
      return res.status(400).json({
        success: false,
        error: 'Entry Type Must Be Initial Or Reentry',
      });
    }

    const { data: tournament, error: tournErr } = await supabase
      .from('commander_tournaments')
      .select('id, venue_id, name, status, buyin_amount, buyin_fee, late_reg_open')
      .eq('id', tournamentId)
      .maybeSingle();

    if (tournErr || !tournament) {
      return res.status(404).json({ success: false, error: 'Tournament Not Found' });
    }

    if (tournament.venue_id != null) {
      let venueRow = null;
      let venueErr = null;
      try {
        const q = supabase
          .from('poker_venues')
          .select('id, is_active, is_suppressed, retired_at, commander_enabled')
          .eq('id', tournament.venue_id);
        const resVenue = typeof q?.maybeSingle === 'function' ? await q.maybeSingle() : { data: null, error: null };
        venueRow = resVenue?.data || null;
        venueErr = resVenue?.error || null;
      } catch (e) {
        venueErr = e || { message: 'skip' };
      }
      if (
        !venueErr &&
        venueRow &&
        (venueRow.is_active === false ||
          venueRow.is_suppressed === true ||
          venueRow.retired_at != null ||
          venueRow.commander_enabled === false)
      ) {
        return res.status(409).json({
          success: false,
          error: 'Tournament Venue Is Not Active For Express Pre-Registration',
        });
      }
    }

    if (!isTournamentEligibleForExpressRegister(tournament)) {
      return res.status(409).json({
        success: false,
        error: 'Tournament Is Not Currently Open For Express Pre-Registration',
      });
    }

    // Enforce 1 active `reserved` hold per (tournament_id, user_id)
    const { data: existingHolds, error: existingErr } = await supabase
      .from('commander_tournament_express_reservations')
      .select('id, venue_id, tournament_id, member_id, user_id, player_name, entry_type, buyin_cents, fee_cents, express_qr_hmac, status, expires_at, created_at')
      .eq('tournament_id', tournamentId)
      .eq('user_id', user.id)
      .eq('status', 'reserved')
      .order('created_at', { ascending: false })
      .limit(5);

    if (existingErr) {
      return res.status(500).json({
        success: false,
        error: 'Could Not Verify Existing Express Reservations',
      });
    }

    const staleHoldIds = [];
    let liveHold = null;
    for (const row of Array.isArray(existingHolds) ? existingHolds : []) {
      const expMs = Date.parse(String(row.expires_at || ''));
      if (Number.isFinite(expMs) && expMs > nowMs) {
        if (!liveHold) liveHold = row;
      } else if (row.id) {
        staleHoldIds.push(row.id);
      }
    }

    if (staleHoldIds.length > 0) {
      // in-list: bounded existingHolds query is capped at .limit(5)
      await supabase
        .from('commander_tournament_express_reservations')
        .update({ status: 'expired' })
        .in('id', staleHoldIds.slice(0, 5));
    }

    if (liveHold) {
      const existingToken = mintExpressPayToken(
        {
          reservationId: liveHold.id,
          venueId: liveHold.venue_id,
          tournamentId: liveHold.tournament_id,
          buyinCents: liveHold.buyin_cents,
          feeCents: liveHold.fee_cents,
          expiresAtMs: Date.parse(String(liveHold.expires_at)),
        },
        jwtSecret
      );
      return res.status(409).json({
        success: false,
        code: 'ACTIVE_RESERVATION_EXISTS',
        error: 'An Active 30-Minute Express Reservation Already Exists For This Tournament',
        data: {
          reservation: liveHold,
          express_qr_token: existingToken,
        },
      });
    }

    const [profileRes, memberRes] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, display_name, username')
        .eq('id', user.id)
        .maybeSingle(),
      supabase
        .from('commander_members')
        .select('id, venue_id, user_id, first_name, last_name, membership_status')
        .eq('venue_id', tournament.venue_id)
        .eq('user_id', user.id)
        .maybeSingle(),
    ]);

    const profile = profileRes?.data || null;
    const member = memberRes?.data || null;

    if (member) {
      const memberStatus = String(member.membership_status || 'active').trim().toLowerCase();
      if (RESTRICTED_MEMBER_STATUSES.has(memberStatus)) {
        return res.status(403).json({
          success: false,
          error: 'Club Membership Restricted At This Venue',
        });
      }
    }

    const memberCardName = member
      ? [member.first_name, member.last_name].filter(Boolean).join(' ')
      : '';
    const playerName =
      sanitizePlayerName(memberCardName)
      || sanitizePlayerName(profile?.display_name)
      || sanitizePlayerName(profile?.username)
      || 'Commander Player';

    const buyinCents = toCents(tournament.buyin_amount, tournament.buyin_cents);
    const feeCents = toCents(tournament.buyin_fee, tournament.fee_cents);
    const reservationId = crypto.randomUUID();
    const expiresAtMs = nowMs + EXPRESS_PAY_HOLD_TTL_MS;
    const expiresAtIso = new Date(expiresAtMs).toISOString();

    const expressQrToken = mintExpressPayToken(
      {
        reservationId,
        venueId: tournament.venue_id,
        tournamentId: tournament.id,
        buyinCents,
        feeCents,
        expiresAtMs,
      },
      jwtSecret
    );
    const expressQrHmac = extractExpressPayHmac(expressQrToken);

    const reservationPayload = {
      id: reservationId,
      venue_id: tournament.venue_id,
      tournament_id: tournament.id,
      member_id: member?.id || null,
      user_id: user.id,
      player_name: playerName,
      entry_type: rawEntryType,
      buyin_cents: buyinCents,
      fee_cents: feeCents,
      express_qr_hmac: expressQrHmac,
      status: 'reserved',
      expires_at: expiresAtIso,
      created_at: new Date(nowMs).toISOString(),
    };

    const { data: insertedRow, error: insertErr } = await supabase
      .from('commander_tournament_express_reservations')
      .insert(reservationPayload)
      .select('id, venue_id, tournament_id, member_id, user_id, player_name, entry_type, buyin_cents, fee_cents, express_qr_hmac, status, expires_at, created_at')
      .maybeSingle();

    if (insertErr) {
      if (String(insertErr.code || '') === '23505') {
        return res.status(409).json({
          success: false,
          code: 'ACTIVE_RESERVATION_EXISTS',
          error: 'An Active Express Reservation Already Exists For This Tournament',
        });
      }
      return res.status(500).json({
        success: false,
        error: 'Could Not Create Express Tournament Reservation',
      });
    }

    const pulseKey = serviceRoleKeyOrNull('commander-express-register:pulse');
    const supabaseUrl = String(process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
    if (pulseKey && supabaseUrl) {
      await emitServerVenuePulse({
        venueId: tournament.venue_id,
        entity: 'tournaments',
        supabaseUrl,
        serviceRoleKey: pulseKey,
      }).catch(() => null);
    }

    return res.status(201).json({
      success: true,
      data: {
        reservation: insertedRow || reservationPayload,
        express_qr_token: expressQrToken,
      },
    });
  } catch (err) {
    if (sendServiceKeyMissing(res, err)) return;
    try { reportApiError(err, req); } catch { /* ignore */ }
    if (!res.headersSent) {
      return res.status(500).json({ success: false, error: 'Internal Server Error' });
    }
  }
}
