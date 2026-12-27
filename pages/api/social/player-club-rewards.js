/**
 * Authenticated Player Club Rewards, Comps, Hours & Self-Exclusion API
 *
 * GET /api/social/player-club-rewards?venue_id=<optional>
 *
 * Returns the signed-in player's real Commander membership comp balance,
 * hours tracked, freeroll progress, and active self-exclusion status.
 * Always sets Cache-Control: private, no-store, max-age=0.
 */
import { exactEmailPattern } from '../../../src/lib/security/exactEmailPattern.mjs';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireAuth } from '../../../src/lib/auth-middleware';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';

const EXCLUDED_STATUSES = ['self_excluded', 'banned', 'suspended'];
const DEFAULT_FREEROLL_TARGET_HOURS = 20;

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
    const key = requireServiceRoleKey('social/player-club-rewards');
    _supabase = createClient(url, key);
  }
  return _supabase;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  try {
    if (req.method !== 'GET') {
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }
    if (!applyRateLimit(req, res, LIMITS.read)) return;

    const authUser = await requireAuth(req, res);
    if (!authUser) return;

    const supabase = getSupabase();
    const rawVenueId = Array.isArray(req.query.venue_id) ? req.query.venue_id[0] : req.query.venue_id;
    const venueId = rawVenueId && /^\d+$/.test(String(rawVenueId)) ? parseInt(String(rawVenueId), 10) : null;

    const userEmail = authUser.email ? String(authUser.email).trim().toLowerCase() : null;
    const memberSelect =
      'id, venue_id, membership_tier, membership_status, comp_balance, comp_lifetime_earned, total_hours_played, total_visits, time_balance_minutes, qr_code';

    const queries = [];
    {
      let q = supabase.from('commander_members').select(memberSelect).eq('user_id', authUser.id).limit(25);
      if (venueId) q = q.eq('venue_id', venueId);
      queries.push(q.then((r) => r.data || []).catch(() => []));
    }
    if (userEmail) {
      let q = supabase.from('commander_members').select(memberSelect).ilike('email', exactEmailPattern(userEmail)).limit(25);
      if (venueId) q = q.eq('venue_id', venueId);
      queries.push(q.then((r) => r.data || []).catch(() => []));
    }
    {
      let q = supabase.from('commander_members').select(memberSelect).eq('qr_code', String(authUser.id)).limit(25);
      if (venueId) q = q.eq('venue_id', venueId);
      queries.push(q.then((r) => r.data || []).catch(() => []));
    }

    const resultSets = await Promise.all(queries);
    const byId = new Map();
    for (const rows of resultSets) {
      for (const m of rows || []) {
        if (m && m.id && !byId.has(String(m.id))) {
          byId.set(String(m.id), m);
        }
      }
    }
    const members = Array.from(byId.values());

    let compBalance = 0;
    let compLifetimeEarned = 0;
    let totalHoursPlayed = 0;
    let totalVisits = 0;
    let timeBalanceMinutes = 0;
    let selfExcluded = false;

    for (const m of members) {
      compBalance += Number(m.comp_balance || 0);
      compLifetimeEarned += Number(m.comp_lifetime_earned || 0);
      totalHoursPlayed += Number(m.total_hours_played || 0);
      totalVisits += Number(m.total_visits || 0);
      timeBalanceMinutes += Number(m.time_balance_minutes || 0);
      const status = String(m.membership_status || '').toLowerCase();
      if (EXCLUDED_STATUSES.includes(status)) {
        selfExcluded = true;
      }
    }

    const freerollTarget = DEFAULT_FREEROLL_TARGET_HOURS;
    const progressHours = Number((totalHoursPlayed % freerollTarget).toFixed(1));
    const displayHours = totalHoursPlayed >= freerollTarget && progressHours === 0 ? freerollTarget : progressHours;
    const freerollProgressPct = Math.min(100, Math.round((displayHours / freerollTarget) * 100));

    return res.status(200).json({
      success: true,
      rewards: {
        comp_balance: Number(compBalance.toFixed(2)),
        comp_lifetime_earned: Number(compLifetimeEarned.toFixed(2)),
        total_hours_played: Number(totalHoursPlayed.toFixed(1)),
        freeroll_hours: displayHours,
        freeroll_target_hours: freerollTarget,
        freeroll_progress_pct: freerollProgressPct,
        total_visits: totalVisits,
        time_balance_minutes: timeBalanceMinutes,
        membership_tier: members[0]?.membership_tier || 'Member',
        self_excluded: selfExcluded,
        clubs_linked: members.length,
      },
      updated_at: new Date().toISOString(),
    });
  } catch (err) {
    if (sendServiceKeyMissing(res, err)) return;
    try { reportApiError(err, req); } catch { /* non-fatal */ }
    return res.status(500).json({ success: false, error: 'Failed to load club rewards' });
  }
}
