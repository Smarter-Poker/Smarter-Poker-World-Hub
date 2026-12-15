/**
 * AUTHENTICATED CROSS-CLUB "MY FREE ROLLS" PROGRESS & BADGES API
 * GET /api/freerolls/my-progress
 *
 * Returns the signed-in World Hub player's live freeroll qualification progress,
 * seat draw assignments, QR check-in payload, and cross-club achievement badges
 * across all Club Commander venues.
 *
 * Security & privacy invariants:
 *   1. Requires a valid Supabase Bearer JWT verified via supabase.auth.getUser(token).
 *      Always returns 401 when unauthenticated, with Cache-Control: private, no-store.
 *   2. Server key resolution uses serviceRoleKeyOrNull() and NEVER falls back to
 *      NEXT_PUBLIC_SUPABASE_ANON_KEY.
 *   3. All .in(...) queries are strictly chunked in batches of 100.
 *   4. Venue metadata passes through redactPublicVenue() and safeImageUrl().
 */
import { serviceRoleKeyOrNull } from '../../../src/lib/server/serviceRoleKey.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit.js';
import { redactPublicVenue } from '../../../src/lib/poker-near-me/publicVenuePrivacy.mjs';
import imageHosts from '../../../src/lib/security/imageHosts.js';
import { formatQualificationLabel } from './live.js';

const { safeImageUrl } = imageHosts;

const ACTIVE_FREEROLL_STATUSES = new Set(['upcoming', 'qualifying', 'running', 'closed']);

async function resolveDefaultSupabase() {
  const url = String(process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
  if (!url) return null;
  const serverKey = serviceRoleKeyOrNull('freerolls/my-progress');
  if (!serverKey) return null;
  try {
    const { createClient } = await import('../../../src/lib/supabaseServerClient.js');
    return createClient(url, serverKey);
  } catch (err) {
    if (err && err.code === 'ERR_MODULE_NOT_FOUND') {
      return null;
    }
    throw err;
  }
}

async function safeReportApiError(err, context) {
  try {
    const reporter = await import('../../../src/lib/apiErrorHandler.js');
    if (typeof reporter.reportApiError === 'function') {
      reporter.reportApiError(err, context);
      return;
    }
  } catch (_) {
    /* Isolated raw-ESM test runner fallback */
  }
  console.error('[API Error]', {
    route: context?.route || '/api/freerolls/my-progress',
    method: context?.method || 'GET',
    name: err?.name || 'Error',
    message: err?.message || String(err),
  });
}

function extractBearerToken(req) {
  const raw = String(req?.headers?.authorization || req?.headers?.Authorization || '').trim();
  const match = raw.match(/^Bearer\s+(.+)$/i);
  if (!match) return '';
  return String(match[1] || '').trim();
}

export function computePctComplete(qualRow, freerollRow) {
  if (qualRow?.is_qualified) return 100;
  const threshold = Math.max(0, Number(freerollRow?.qualification_threshold) || 0);
  const type = String(freerollRow?.qualification_type || 'open').toLowerCase();
  if (threshold <= 0) {
    return type === 'open' ? 100 : 0;
  }
  const hours = Math.max(0, Number(qualRow?.hours_logged) || 0);
  const points = Math.max(0, Number(qualRow?.points_earned) || 0);
  let current = hours;
  if (type === 'tournament_points') {
    current = points;
  } else if (type === 'hybrid') {
    current = Math.max(hours, points);
  } else if (hours <= 0 && points > 0) {
    current = points;
  }
  return Math.min(100, Math.max(0, Math.round((current / threshold) * 100)));
}

export function computeFreerollBadges({
  maxStreakWeeks = 0,
  qualifiedVenueCount = 0,
  totalQualified = 0,
} = {}) {
  const badges = [];
  if (maxStreakWeeks >= 3) {
    badges.push({
      id: 'ironman_streak',
      label: 'Ironman Streak',
      detail: `${maxStreakWeeks}-Week Qualifying Streak`,
      tier: 'gold',
    });
  }
  if (qualifiedVenueCount >= 2) {
    badges.push({
      id: 'multi_club_qualifier',
      label: 'Multi-Club Qualifier',
      detail: `Qualified At ${qualifiedVenueCount} Clubs`,
      tier: 'cyan',
    });
  }
  if (totalQualified >= 5) {
    badges.push({
      id: 'freeroll_regular',
      label: 'Freeroll Regular',
      detail: `${totalQualified} Club Freeroll Qualifications`,
      tier: 'green',
    });
  }
  return badges;
}

export async function fetchMyFreerollsProgress(
  userId,
  { getSupabase = resolveDefaultSupabase } = {}
) {
  const cleanUserId = String(userId || '').trim();
  if (!cleanUserId) {
    return {
      freerolls: [],
      badges: [],
      summary: {
        total_qualified: 0,
        active_count: 0,
        qualified_venue_count: 0,
        max_streak_weeks: 0,
        total_ironman_bonus_chips: 0,
        total_referral_bonus_chips: 0,
      },
      configured: true,
    };
  }

  const supabase = typeof getSupabase === 'function' ? await getSupabase() : getSupabase;
  if (!supabase) {
    return {
      freerolls: [],
      badges: [],
      summary: {
        total_qualified: 0,
        active_count: 0,
        qualified_venue_count: 0,
        max_streak_weeks: 0,
        total_ironman_bonus_chips: 0,
        total_referral_bonus_chips: 0,
      },
      configured: false,
    };
  }

  const { data: rawQuals, error: qualError } = await supabase
    .from('commander_freeroll_qualifications')
    .select(
      'id, freeroll_id, player_id, hours_logged, points_earned, custom_value, is_qualified, is_alternate, rsvp_status, seat_draw_table, seat_draw_seat, starting_chips, bonus_chips, streak_weeks, ironman_bonus_chips, referral_bonus_chips, referred_by_player_id, advanced_to_freeroll_id, qualified_at, updated_at'
    )
    .eq('player_id', cleanUserId)
    .order('updated_at', { ascending: false })
    .limit(200);

  if (qualError) {
    throw new Error(`commander_freeroll_qualifications query failed: ${qualError.message}`);
  }

  const qualRows = Array.isArray(rawQuals) ? rawQuals : [];
  if (qualRows.length === 0) {
    return {
      freerolls: [],
      badges: [],
      summary: {
        total_qualified: 0,
        active_count: 0,
        qualified_venue_count: 0,
        max_streak_weeks: 0,
        total_ironman_bonus_chips: 0,
        total_referral_bonus_chips: 0,
      },
      configured: true,
    };
  }

  // Batch fetch freerolls in chunks of 100
  const freerollIds = [...new Set(qualRows.map((q) => q?.freeroll_id).filter(Boolean))];
  const freerollById = new Map();

  for (let start = 0; start < freerollIds.length; start += 100) {
    const { data: frRows, error: frError } = await supabase
      .from('commander_freerolls')
      .select(
        'id, venue_id, name, description, qualification_type, qualification_threshold, qualification_period, qualification_end, scheduled_date, prize_pool, progressive_pool_accrued, prize_description, max_qualifiers, status, is_public, feeder_target_freeroll_id, alternate_call_state, settings'
      )
      .in('id', freerollIds.slice(start, start + 100));

    if (frError) {
      throw new Error(`commander_freerolls query failed: ${frError.message}`);
    }

    for (const fr of Array.isArray(frRows) ? frRows : []) {
      if (fr && fr.id) {
        freerollById.set(fr.id, fr);
      }
    }
  }

  // Batch fetch poker_venues in chunks of 100 and redact via redactPublicVenue
  const venueIds = [...new Set(
    [...freerollById.values()]
      .map((fr) => Number(fr?.venue_id))
      .filter((id) => Number.isInteger(id) && id > 0)
  )];
  const venueById = new Map();

  for (let start = 0; start < venueIds.length; start += 100) {
    const { data: venueRows, error: venueError } = await supabase
      .from('poker_venues')
      .select('id, name, city, state, slug, logo_url, address, source, data_quality, is_active, is_suppressed')
      .in('id', venueIds.slice(start, start + 100));

    if (venueError) {
      throw new Error(`poker_venues query failed: ${venueError.message}`);
    }

    for (const rawVenue of Array.isArray(venueRows) ? venueRows : []) {
      const vid = Number(rawVenue?.id);
      if (!Number.isInteger(vid)) continue;
      if (rawVenue.is_suppressed === true || rawVenue.is_active === false) continue;
      const redacted = redactPublicVenue(rawVenue);
      venueById.set(vid, {
        id: redacted.id,
        name: redacted.name || null,
        city: redacted.city || null,
        state: redacted.state || null,
        slug: redacted.slug || null,
        logo_url: safeImageUrl(redacted.logo_url) || null,
      });
    }
  }

  // Batch fetch attendance records in chunks of 100 (best-effort)
  const qualIds = [...new Set(qualRows.map((q) => q?.id).filter(Boolean))];
  const attendanceByQualId = new Map();

  for (let start = 0; start < qualIds.length; start += 100) {
    try {
      const { data: attRows, error: attError } = await supabase
        .from('commander_freeroll_attendance')
        .select('qualification_id, registered_at, checked_in_at')
        .in('qualification_id', qualIds.slice(start, start + 100));

      if (!attError && Array.isArray(attRows)) {
        for (const att of attRows) {
          if (att?.qualification_id) {
            attendanceByQualId.set(att.qualification_id, att);
          }
        }
      }
    } catch (_) {
      /* Attendance table is optional enrichment */
    }
  }

  let totalQualified = 0;
  let maxStreakWeeks = 0;
  let totalIronmanBonusChips = 0;
  let totalReferralBonusChips = 0;
  const qualifiedVenueIds = new Set();
  const activeCards = [];

  for (const q of qualRows) {
    const fr = freerollById.get(q?.freeroll_id);
    if (!fr) continue;
    const status = String(fr.status || 'upcoming').toLowerCase();
    if (status === 'cancelled') continue;

    const vid = Number(fr.venue_id);
    const venue = Number.isInteger(vid) ? venueById.get(vid) || null : null;
    const attendance = attendanceByQualId.get(q.id) || null;

    const streakWeeks = Math.max(0, Number(q.streak_weeks) || 0);
    const ironmanBonusChips = Math.max(0, Number(q.ironman_bonus_chips) || 0);
    const referralBonusChips = Math.max(0, Number(q.referral_bonus_chips) || 0);
    const isQualified = Boolean(q.is_qualified);

    if (streakWeeks > maxStreakWeeks) maxStreakWeeks = streakWeeks;
    totalIronmanBonusChips += ironmanBonusChips;
    totalReferralBonusChips += referralBonusChips;

    if (isQualified) {
      totalQualified += 1;
      if (Number.isInteger(vid) && vid > 0) {
        qualifiedVenueIds.add(vid);
      }
    }

    if (!ACTIVE_FREEROLL_STATUSES.has(status)) continue;

    const basePool = Math.max(0, Number(fr.prize_pool) || 0);
    const progressiveAccrued = Math.max(0, Number(fr.progressive_pool_accrued) || 0);
    const effectivePrizePool = Math.round((basePool + progressiveAccrued) * 100) / 100;
    const hoursLogged = Math.max(0, Number(q.hours_logged) || 0);
    const pointsEarned = Math.max(0, Number(q.points_earned) || 0);
    const threshold = Math.max(0, Number(fr.qualification_threshold) || 0);
    const pctComplete = computePctComplete(q, fr);

    // Self-scoped alternate call state: NEVER expose another player's call status or PII.
    const rawAltState =
      fr.alternate_call_state &&
      typeof fr.alternate_call_state === 'object' &&
      !Array.isArray(fr.alternate_call_state)
        ? fr.alternate_call_state
        : null;
    const isSelfAlternateCallActive = Boolean(
      rawAltState &&
      rawAltState.active === true &&
      rawAltState.player_id != null &&
      String(rawAltState.player_id).trim() === cleanUserId
    );
    const alternateCallExpiresAt = isSelfAlternateCallActive && rawAltState.expires_at
      ? String(rawAltState.expires_at)
      : null;

    activeCards.push({
      freeroll_id: fr.id,
      freeroll_name: fr.name || 'Club Event',
      status,
      venue_id: fr.venue_id ?? null,
      venue_name: venue?.name || 'Club Commander Room',
      venue_city: venue?.city || null,
      venue_state: venue?.state || null,
      venue_logo_url: venue?.logo_url || null,
      scheduled_date: fr.scheduled_date || null,
      effective_prize_pool: effectivePrizePool,
      hours_logged: hoursLogged,
      points_earned: pointsEarned,
      threshold,
      pct_complete: pctComplete,
      qualification_type: fr.qualification_type || 'open',
      qualification_label: formatQualificationLabel(fr),
      is_qualified: isQualified,
      is_alternate: Boolean(q.is_alternate),
      rsvp_status: q.rsvp_status || null,
      seat_draw_table: q.seat_draw_table ?? null,
      seat_draw_seat: q.seat_draw_seat ?? null,
      starting_chips: q.starting_chips != null ? Math.max(0, Number(q.starting_chips) || 0) : null,
      bonus_chips: Math.max(0, Number(q.bonus_chips) || 0),
      streak_weeks: streakWeeks,
      ironman_bonus_chips: ironmanBonusChips,
      referral_bonus_chips: referralBonusChips,
      feeder_target_freeroll_id: fr.feeder_target_freeroll_id || null,
      advanced_to_freeroll_id: q.advanced_to_freeroll_id || null,
      alternate_call_active: isSelfAlternateCallActive,
      alternate_call_expires_at: alternateCallExpiresAt,
      checked_in: Boolean(attendance?.checked_in_at),
      attendance_status: attendance?.checked_in_at
        ? 'checked_in'
        : attendance?.registered_at
          ? 'registered'
          : null,
      qr_payload: `FREEROLL:${fr.id}:${cleanUserId}`,
      public_standings_url: `/commander/freerolls/public/${encodeURIComponent(fr.id)}`,
      pnm_venue_url: venue
        ? `/hub/venues/${encodeURIComponent(venue.slug || venue.id)}`
        : '/hub/poker-near-me/lobby',
    });
  }

  activeCards.sort((a, b) => {
    const aTime = a.scheduled_date ? Date.parse(a.scheduled_date) : Number.POSITIVE_INFINITY;
    const bTime = b.scheduled_date ? Date.parse(b.scheduled_date) : Number.POSITIVE_INFINITY;
    const aVal = Number.isFinite(aTime) ? aTime : Number.POSITIVE_INFINITY;
    const bVal = Number.isFinite(bTime) ? bTime : Number.POSITIVE_INFINITY;
    return aVal - bVal;
  });

  const badges = computeFreerollBadges({
    maxStreakWeeks,
    qualifiedVenueCount: qualifiedVenueIds.size,
    totalQualified,
  });

  return {
    freerolls: activeCards,
    badges,
    summary: {
      total_qualified: totalQualified,
      active_count: activeCards.length,
      qualified_venue_count: qualifiedVenueIds.size,
      max_streak_weeks: maxStreakWeeks,
      total_ironman_bonus_chips: totalIronmanBonusChips,
      total_referral_bonus_chips: totalReferralBonusChips,
    },
    configured: true,
  };
}

export function createMyFreerollsProgressHandler({ getSupabase = resolveDefaultSupabase } = {}) {
  return async function myFreerollsProgressHandler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');

    if (req?.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }

    if (!applyRateLimit(req, res, LIMITS.read)) {
      return;
    }

    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({ success: false, error: 'Authentication required' });
    }

    try {
      const supabase = typeof getSupabase === 'function' ? await getSupabase() : getSupabase;
      if (!supabase) {
        return res.status(503).json({
          success: false,
          error: 'Freeroll progress service unavailable',
        });
      }

      const { data: authData, error: authError } = await supabase.auth.getUser(token);
      const userId = authData?.user?.id || null;
      if (authError || !userId) {
        return res.status(401).json({ success: false, error: 'Invalid or expired session' });
      }

      const result = await fetchMyFreerollsProgress(userId, { getSupabase: () => supabase });
      return res.status(200).json({
        success: true,
        data: {
          freerolls: result.freerolls,
          badges: result.badges,
          summary: result.summary,
        },
      });
    } catch (err) {
      await safeReportApiError(err, { route: '/api/freerolls/my-progress', method: req?.method || 'GET' });
      return res.status(500).json({
        success: false,
        error: 'Failed to load player freeroll progress',
      });
    }
  };
}

export default createMyFreerollsProgressHandler();
