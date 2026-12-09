import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { isActiveClubMembership, isClubStaffMembership } from '../../../src/lib/club-arena/clubDataAuthorization.mjs';
/**
 * GET /api/club-arena/cashout-history?clubId=xxx
 * 
 * Returns cashout request history for the authenticated caller.
 * Includes all statuses: pending, approved, cancelled, completed.
 * Auth: Bearer token. Who sees what is decided by cashoutHistoryScope().
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
const { isUUID } = require('../../../src/lib/club-arena/validate');
const { safeErrorResponse } = require('../../../src/lib/club-arena/sanitize');
import { reportApiError } from '../../../src/lib/apiErrorHandler';

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY not configured');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

const AGENT_ROLES = new Set(['agent', 'sub_agent', 'super_agent']);

/**
 * 'club' only for an active owner, co-owner or admin; 'agent' only for an
 * active agent rank; 'self' for every other value, including an unknown or
 * missing role and a membership that is no longer active.
 */
function cashoutHistoryScope(member) {
  if (isClubStaffMembership(member)) return 'club';
  if (isActiveClubMembership(member) && AGENT_ROLES.has(member.role)) return 'agent';
  return 'self';
}

export default async function handler(req, res) {
  try {
    if (req.method !== 'GET') return res.status(405).json({ success: false, error: 'GET only' });
    if (!applyRateLimit(req, res, LIMITS.read)) return;

    const token = req.headers.authorization?.replace('Bearer ', '');
    if (!token) return res.status(401).json({ success: false, error: 'No auth token' });

    const { user: authUser, error: authErr } = await getServerUserWithFallback(req, getSupabase());
    const authData = { user: authUser };
    const user = authData?.user;
    if (authErr || !user) return res.status(401).json({ success: false, error: 'Invalid token' });

    const clubId = req.query.clubId;
    // RED TEAM: Strict UUID validation
    if (!isUUID(clubId)) return res.status(400).json({ success: false, error: 'Invalid clubId format' });

    try {
      // Verify membership. A read that fails is "could not tell" and refuses;
      // it never reads as "not restricted".
      const { data: member, error: memberError } = await getSupabase()
        .from('club_members')
        .select('role, status, is_active')
        .eq('club_id', clubId)
        .eq('user_id', user.id)
        .maybeSingle();

      if (memberError) throw memberError;
      if (!member) return res.status(403).json({ success: false, error: 'Not a club member' });

      // The scope is an ALLOWLIST (security review F4.4, 2026-12-08). It used
      // to narrow only four named roles and hand every other value the whole
      // club, so a role of 'member', a missing role or a kept row of someone
      // who had left all read every cash-out. It now mirrors the database's
      // own row policy, cashout_read_scoped, which this service-role read
      // bypasses:
      //   active owner, co-owner or admin  -> every request of the club
      //   active agent ranks               -> requests they handle, and their own
      //   anyone else                      -> their own requests only
      const scope = cashoutHistoryScope(member);

      let query = getSupabase()
        .from('cashout_requests')
        .select('*')
        .eq('club_id', clubId)
        .order('created_at', { ascending: false })
        .limit(100);

      if (scope === 'club') {
        // no further filter
      } else if (scope === 'agent') {
        query = query.or(`agent_id.eq.${user.id},player_id.eq.${user.id}`);
      } else {
        query = query.eq('player_id', user.id);
      }

      const { data: cashouts, error } = await query;
      if (error) throw error;

      // Enrich with profile names
      const playerIds = [...new Set((cashouts || []).map(c => c.player_id))];
      let profiles = {};
      if (playerIds.length > 0) {
        const { data: profs } = await getSupabase()
          .from('profiles')
          .select('id, username, display_name')
          .in('id', playerIds)
          .limit(100);
        for (const p of (profs || [])) profiles[p.id] = p;
      }

      const enriched = (cashouts || []).map(c => ({
        ...c,
        player_profile: profiles[c.player_id] || null,
      }));

      return res.status(200).json({ success: true, cashouts: enriched });
    } catch (err) {
      console.warn('[cashout-history]', err);
      return res.status(500).json(safeErrorResponse(err, 'Cashout history failed'));
    }

  } catch (err) {
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
