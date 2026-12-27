/**
 * Cryptographically Verified Social "Brag Card" API (P2-32)
 *
 * Lives at `/api/commander-brag-card` (deliberately outside `/api/commander/*`
 * so Vercel's `/api/commander/:path*` external rewrite never shadows it).
 *
 * POST /api/commander-brag-card
 *   Authenticates Bearer JWT, verifies in Supabase that the signed-in user
 *   genuinely owns the referenced Commander achievement, signs a tamper-evident
 *   `v1.<payload>.<hmac>` token, and returns `{ token, payload, referralUrl, verifyUrl }`.
 *
 * GET /api/commander-brag-card?token=...
 *   Public cryptographic verification endpoint checking `verifyBragCardToken(token, secret)`.
 */
import {
  signBragCardPayload,
  verifyBragCardToken,
  buildBragCardReferralUrl,
} from '@smarter-poker/commander-shared/lib/commander/bragCardContract';
import { getServerUserWithFallback } from '../../src/lib/serverAuth';
import { createClient } from '../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../src/lib/server/serviceRoleKey';
import { applyRateLimit, LIMITS } from '../../src/lib/apiRateLimit';
import { reportApiError } from '../../src/lib/apiErrorHandler';

const ALLOWED_KINDS = new Set([
  'verified_session',
  'tournament_finish',
  'high_hand',
  'league_standing',
]);

const REF_ID_RE = /^[A-Za-z0-9:_-]{1,96}$/;

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
    const key = requireServiceRoleKey('commander-brag-card');
    _supabase = createClient(url, key);
  }
  return _supabase;
}

export function resolveBragCardSecret(env = process.env) {
  const candidates = [
    env?.COMMANDER_BRAG_CARD_SECRET,
    env?.COMMANDER_PIN_SESSION_SECRET,
    env?.SUPABASE_JWT_SECRET,
    env?.CRON_SECRET,
  ];
  for (const raw of candidates) {
    if (typeof raw === 'string' && raw.trim().length >= 16) {
      return raw.trim();
    }
  }
  return null;
}

function resolveBaseOrigin(req) {
  const configured = process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL;
  if (typeof configured === 'string' && /^https?:\/\//i.test(configured.trim())) {
    return configured.trim().replace(/\/+$/, '');
  }
  const host = req?.headers?.['x-forwarded-host'] || req?.headers?.host;
  if (typeof host === 'string' && /^[A-Za-z0-9.:-]+$/.test(host.trim())) {
    const proto = String(req?.headers?.['x-forwarded-proto'] || 'https').split(',')[0].trim() === 'http'
      ? 'http'
      : 'https';
    return `${proto}://${host.trim()}`;
  }
  return 'https://smarter.poker';
}

function cleanText(val, fallback = '') {
  return String(val ?? fallback)
    .replace(/[\u2010\u2011\u2012\u2013\u2014\u2015]/g, '-')
    .trim();
}

function toIsoDate(raw) {
  if (!raw) return new Date().toISOString().slice(0, 10);
  const ms = Date.parse(String(raw));
  if (Number.isFinite(ms)) return new Date(ms).toISOString().slice(0, 10);
  return String(raw).slice(0, 10) || new Date().toISOString().slice(0, 10);
}

async function resolveVenueMeta(supabase, venueIdRaw, fallbackName) {
  const venueId = Number(venueIdRaw);
  if (!Number.isInteger(venueId) || venueId <= 0) {
    return { venueId: null, venueName: cleanText(fallbackName, 'Poker Room') };
  }
  if (fallbackName && cleanText(fallbackName)) {
    return { venueId, venueName: cleanText(fallbackName) };
  }
  const { data: venue } = await supabase
    .from('poker_venues')
    .select('id, name')
    .eq('id', venueId)
    .maybeSingle();
  return {
    venueId,
    venueName: cleanText(venue?.name, `Club Commander Venue #${venueId}`),
  };
}

async function resolvePlayerIdentity(supabase, userId, requestedAlias, requestedReferralCode) {
  const { data: profile } = await supabase
    .from('profiles')
    .select('id, display_name, username, referral_code')
    .eq('id', userId)
    .maybeSingle();

  const playerAlias = cleanText(
    profile?.display_name || profile?.username || requestedAlias,
    'Verified Player'
  ).slice(0, 80);

  const referralCode = cleanText(
    requestedReferralCode || profile?.referral_code || ''
  ).slice(0, 48) || null;

  return { playerAlias, referralCode };
}

async function verifyAndBuildAchievement(supabase, userId, kind, referenceId) {
  if (kind === 'verified_session') {
    const { data: session, error } = await supabase
      .from('commander_player_sessions')
      .select('*')
      .eq('id', referenceId)
      .maybeSingle();

    if (error) throw error;
    if (!session) return { status: 404, error: 'Verified session not found' };
    if (String(session.player_id) !== String(userId)) {
      return { status: 403, error: 'You do not own this session record' };
    }
    if (String(session.status || '').toLowerCase() !== 'completed') {
      return { status: 400, error: 'Only completed sessions can generate a verified brag card' };
    }

    const { venueId, venueName } = await resolveVenueMeta(
      supabase,
      session.venue_id,
      session.venue_name
    );
    if (!venueId) return { status: 400, error: 'Session is missing a valid venue identifier' };

    const mins = Math.max(0, Math.round(Number(session.total_time_minutes) || 0));
    const hoursPart = Math.floor(mins / 60);
    const minsPart = mins % 60;
    const durationLabel = hoursPart > 0 ? `${hoursPart}h ${minsPart}m Played` : `${minsPart}m Played`;
    const gameLabel = cleanText(
      [session.stakes, session.game_type ? String(session.game_type).toUpperCase() : 'NLH']
        .filter(Boolean)
        .join(' '),
      'Live Cash Session'
    );
    const buyinNum = Number(session.total_buyin) || 0;
    const secondaryLabel = buyinNum > 0
      ? `$${buyinNum.toLocaleString('en-US')} Buy-In - ${gameLabel}`
      : gameLabel;

    return {
      status: 200,
      achievement: {
        kind,
        venueId,
        venueName,
        headline: `Verified Live Session - ${gameLabel}`,
        statPrimary: durationLabel,
        statSecondary: secondaryLabel,
        eventDate: toIsoDate(session.check_out_at || session.check_in_at),
        referenceId,
      },
    };
  }

  if (kind === 'tournament_finish') {
    const { data: entry, error } = await supabase
      .from('commander_tournament_entries')
      .select('*')
      .eq('id', referenceId)
      .maybeSingle();

    if (error) throw error;
    if (!entry) return { status: 404, error: 'Tournament entry not found' };
    if (String(entry.player_id) !== String(userId)) {
      return { status: 403, error: 'You do not own this tournament finish' };
    }

    let tournament = entry.commander_tournaments || null;
    if (!tournament && entry.tournament_id) {
      const { data: tRow } = await supabase
        .from('commander_tournaments')
        .select('*')
        .eq('id', entry.tournament_id)
        .maybeSingle();
      tournament = tRow || null;
    }

    const { venueId, venueName } = await resolveVenueMeta(
      supabase,
      tournament?.venue_id ?? entry.venue_id,
      tournament?.venue_name ?? entry.venue_name
    );
    if (!venueId) return { status: 400, error: 'Tournament is missing a valid venue identifier' };

    const tournamentName = cleanText(tournament?.name || entry.tournament_name, 'Live Tournament');
    const payout = (Number(entry.payout_amount) || 0) + (Number(entry.bounty_winnings) || 0);
    const finishPos = Number(entry.finish_position);
    const hasFinish = Number.isInteger(finishPos) && finishPos > 0;

    const statPrimary = payout > 0
      ? `$${payout.toLocaleString('en-US')} Official Payout`
      : hasFinish
        ? `Place #${finishPos} Finish`
        : 'Verified Official Finish';
    const statSecondary = hasFinish && payout > 0
      ? `Place #${finishPos} - ${tournamentName}`
      : tournamentName;

    return {
      status: 200,
      achievement: {
        kind,
        venueId,
        venueName,
        headline: `${tournamentName} - Verified Finish`,
        statPrimary,
        statSecondary,
        eventDate: toIsoDate(tournament?.actual_start || tournament?.scheduled_start || entry.registered_at),
        referenceId,
      },
    };
  }

  if (kind === 'high_hand') {
    const { data: hand, error } = await supabase
      .from('commander_high_hands')
      .select('*')
      .eq('id', referenceId)
      .maybeSingle();

    if (error) throw error;
    if (!hand) return { status: 404, error: 'High hand record not found' };
    if (String(hand.player_id) !== String(userId)) {
      return { status: 403, error: 'You do not own this high hand record' };
    }

    const { venueId, venueName } = await resolveVenueMeta(
      supabase,
      hand.venue_id,
      hand.venue_name
    );
    if (!venueId) return { status: 400, error: 'High hand record is missing a valid venue identifier' };

    const handLabel = cleanText(hand.hand_description || hand.hand_rank || hand.cards, 'Verified High Hand');
    const prize = Number(hand.prize_amount ?? hand.payout_amount ?? hand.amount) || 0;
    const statPrimary = prize > 0
      ? `$${prize.toLocaleString('en-US')} High Hand Bonus`
      : handLabel;
    const statSecondary = prize > 0 ? handLabel : 'Official Floor Verified High Hand';

    return {
      status: 200,
      achievement: {
        kind,
        venueId,
        venueName,
        headline: `Verified High Hand - ${handLabel}`,
        statPrimary,
        statSecondary,
        eventDate: toIsoDate(hand.awarded_at || hand.verified_at || hand.created_at),
        referenceId,
      },
    };
  }

  if (kind === 'league_standing') {
    const { data: standing, error } = await supabase
      .from('commander_league_standings')
      .select('*')
      .eq('id', referenceId)
      .maybeSingle();

    if (error) throw error;
    if (!standing) return { status: 404, error: 'League standing not found' };
    if (String(standing.player_id) !== String(userId)) {
      return { status: 403, error: 'You do not own this league standing' };
    }

    let league = null;
    if (!standing.venue_id && standing.league_id) {
      const { data: lRow } = await supabase
        .from('commander_leagues')
        .select('*')
        .eq('id', standing.league_id)
        .maybeSingle();
      league = lRow || null;
    }

    const { venueId, venueName } = await resolveVenueMeta(
      supabase,
      standing.venue_id ?? league?.venue_id,
      standing.venue_name ?? league?.venue_name
    );
    if (!venueId) return { status: 400, error: 'League standing is missing a valid venue identifier' };

    const leagueName = cleanText(standing.league_name || league?.name, 'Club Commander League');
    const rankNum = Number(standing.rank ?? standing.position);
    const pointsNum = Number(standing.points ?? standing.total_points) || 0;
    const statPrimary = Number.isInteger(rankNum) && rankNum > 0
      ? `Rank #${rankNum} Overall`
      : `${pointsNum.toLocaleString('en-US')} League Points`;
    const statSecondary = `${pointsNum.toLocaleString('en-US')} Verified Points`;

    return {
      status: 200,
      achievement: {
        kind,
        venueId,
        venueName,
        headline: `${leagueName} - Official Standing`,
        statPrimary,
        statSecondary,
        eventDate: toIsoDate(standing.updated_at || standing.created_at),
        referenceId,
      },
    };
  }

  return { status: 400, error: 'Unsupported brag card kind' };
}

export default async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      if (!applyRateLimit(req, res, LIMITS.read)) return;

      const secret = resolveBragCardSecret();
      if (!secret) {
        res.setHeader('Cache-Control', 'private, no-store');
        return res.status(503).json({
          success: false,
          error: 'Brag card verification service unavailable',
        });
      }

      const rawToken = Array.isArray(req.query?.token) ? req.query.token[0] : req.query?.token;
      const tokenStr = typeof rawToken === 'string' ? rawToken.trim() : '';
      const verdict = verifyBragCardToken(tokenStr, secret);
      if (!verdict.valid || !verdict.payload) {
        res.setHeader('Cache-Control', 'private, no-store');
        return res.status(400).json({
          success: false,
          error: 'Invalid or tampered brag card token',
          reason: verdict.reason || 'invalid_token',
        });
      }

      const referralUrl = buildBragCardReferralUrl(resolveBaseOrigin(req), verdict.payload);
      res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
      return res.status(200).json({
        success: true,
        data: {
          verified: true,
          payload: verdict.payload,
          referralUrl,
        },
      });
    }

    res.setHeader('Cache-Control', 'private, no-store');

    if (req.method !== 'POST') {
      res.setHeader('Allow', ['GET', 'POST']);
      return res.status(405).json({
        success: false,
        error: 'Method not allowed',
      });
    }

    if (!applyRateLimit(req, res, LIMITS.write)) return;

    const secret = resolveBragCardSecret();
    if (!secret) {
      return res.status(503).json({
        success: false,
        error: 'Brag card signing service unavailable',
      });
    }

    const supabase = getSupabase();
    const { user } = await getServerUserWithFallback(req, supabase);
    if (!user?.id) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const kind = String(body.kind || '').trim();
    const referenceId = String(body.referenceId ?? body.reference_id ?? '').trim();

    if (!ALLOWED_KINDS.has(kind)) {
      return res.status(400).json({
        success: false,
        error: 'Unsupported brag card kind',
      });
    }
    if (!referenceId || !REF_ID_RE.test(referenceId)) {
      return res.status(400).json({
        success: false,
        error: 'Valid referenceId is required',
      });
    }

    const checked = await verifyAndBuildAchievement(supabase, user.id, kind, referenceId);
    if (checked.status !== 200 || !checked.achievement) {
      return res.status(checked.status || 400).json({
        success: false,
        error: checked.error || 'Could not verify achievement ownership',
      });
    }

    const { playerAlias, referralCode } = await resolvePlayerIdentity(
      supabase,
      user.id,
      body.playerAlias ?? body.player_alias,
      body.referralCode ?? body.referral_code
    );

    const { token, payload } = signBragCardPayload(
      {
        ...checked.achievement,
        playerAlias,
        referralCode,
      },
      secret
    );

    const baseOrigin = resolveBaseOrigin(req);
    const referralUrl = buildBragCardReferralUrl(baseOrigin, payload);
    const verifyUrl = `${baseOrigin}/api/commander-brag-card?token=${encodeURIComponent(token)}`;

    return res.status(200).json({
      success: true,
      data: {
        token,
        payload,
        referralUrl,
        verifyUrl,
      },
    });
  } catch (err) {
    if (sendServiceKeyMissing(res, err)) return;
    try { reportApiError(err, req); } catch { /* non-fatal */ }
    console.warn('[commander-brag-card] Request failed');
    if (!res.headersSent) {
      res.setHeader('Cache-Control', 'private, no-store');
      return res.status(500).json({
        success: false,
        error: 'Unable to process brag card request',
      });
    }
  }
}
