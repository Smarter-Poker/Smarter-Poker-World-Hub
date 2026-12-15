/**
 * GET /api/profile/league-trophies?user_id=<uuid>
 *
 * Public, zero-PII Club Commander League Trophy Case endpoint for World Hub
 * player profiles. Reads service-role-only `commander_league_standings` and
 * `commander_leagues` on the server and returns ONLY allowlisted public trophy
 * and race badges:
 *   { league_id, league_name, season, rank, points, titles, badges, clinched, qualified }
 *
 * NEVER returns dollar `earnings`, `member_id`, `player_id`, or private contact fields.
 */
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import {
  isPubliclyVisibleLeague,
  sanitizePublicLeagueTrophyEntries,
} from '../../../src/lib/profile/leagueTrophyModel';

export const LEAGUE_TROPHIES_CACHE_CONTROL = 'public, max-age=120, stale-while-revalidate=300';
export const LEAGUE_TROPHIES_UNAVAILABLE = 'Trophies temporarily unavailable';
export const PROFILE_NOT_FOUND = 'Profile not found';

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
    const key = requireServiceRoleKey('profile/league-trophies');
    _supabase = createClient(url, key);
  }
  return _supabase;
}

function queryString(value) {
  if (Array.isArray(value)) value = value[0];
  return typeof value === 'string' ? value.trim() : null;
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.read)) return;

  const userId = queryString(req.query?.user_id);
  if (!userId || !UUID_RE.test(userId)) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(400).json({ success: false, error: 'Valid user_id required' });
  }

  try {
    const supabase = getSupabase();

    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('id')
      .eq('id', userId)
      .maybeSingle();

    if (profileError) {
      res.setHeader('Cache-Control', 'no-store');
      return res.status(503).json({ success: false, error: LEAGUE_TROPHIES_UNAVAILABLE });
    }
    if (!profile) {
      res.setHeader('Cache-Control', 'no-store');
      return res.status(404).json({ success: false, error: PROFILE_NOT_FOUND });
    }

    const { data: playerStandings, error: standingsErr } = await supabase
      .from('commander_league_standings')
      .select('*')
      .eq('player_id', userId)
      .limit(40);

    if (standingsErr) {
      res.setHeader('Cache-Control', 'no-store');
      return res.status(503).json({ success: false, error: LEAGUE_TROPHIES_UNAVAILABLE });
    }

    const rows = Array.isArray(playerStandings) ? playerStandings : [];
    const leagueIds = [...new Set(
      rows
        .map((r) => String(r?.league_id || '').trim())
        .filter((id) => UUID_RE.test(id))
    )].slice(0, 25);

    if (leagueIds.length === 0) {
      res.setHeader('Cache-Control', LEAGUE_TROPHIES_CACHE_CONTROL);
      return res.status(200).json({
        success: true,
        trophies: [],
        summary: { titles: 0, podiums: 0, active_races: 0, total_badges: 0 },
      });
    }

    const { data: leaguesData, error: leaguesErr } = await supabase
      .from('commander_leagues')
      .select('*')
      .in('id', leagueIds.slice(0, 25));

    if (leaguesErr) {
      res.setHeader('Cache-Control', 'no-store');
      return res.status(503).json({ success: false, error: LEAGUE_TROPHIES_UNAVAILABLE });
    }

    const visibleLeagues = (Array.isArray(leaguesData) ? leaguesData : []).filter(isPubliclyVisibleLeague);
    const visibleLeagueIds = visibleLeagues.map((l) => l.id);

    let allStandingsForLeagues = [];
    if (visibleLeagueIds.length > 0) {
      const { data: peerRows } = await supabase
        .from('commander_league_standings')
        .select('*')
        .in('league_id', visibleLeagueIds.slice(0, 25))
        .limit(1000);
      if (Array.isArray(peerRows)) {
        allStandingsForLeagues = peerRows;
      }
    }

    const { trophies, summary } = sanitizePublicLeagueTrophyEntries({
      playerId: userId,
      playerStandings: rows,
      leagues: visibleLeagues,
      allStandingsForLeagues,
    });

    res.setHeader('Cache-Control', LEAGUE_TROPHIES_CACHE_CONTROL);
    return res.status(200).json({ success: true, trophies, summary });
  } catch (err) {
    if (sendServiceKeyMissing(res, err)) return;
    try { reportApiError(err, req); } catch (_reportError) {}
    res.setHeader('Cache-Control', 'no-store');
    return res.status(503).json({ success: false, error: LEAGUE_TROPHIES_UNAVAILABLE });
  }
}
