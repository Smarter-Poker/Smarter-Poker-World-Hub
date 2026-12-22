/**
 * ══════════════════════════════════════════════════════════════════════════
 *  PUBLIC HOME GAMES — DISCOVER API
 *  GET /api/public/home-games/discover
 * ══════════════════════════════════════════════════════════════════════════
 *
 *  No auth required. Returns public home game groups joined with their
 *  social_pages (created in the unify_home_games_with_social_pages migration).
 *
 *  Query params:
 *    state=IL         — filter by state code
 *    city=Chicago     — ilike filter on city
 *    game_type=nlh    — filter by default_game_type
 *    frequency=weekly — filter by frequency
 *    limit=50         — page size (max 100, default 50)
 *    offset=0         — stable result offset for complete directory paging
 *
 *  Shape per result:
 *    { id, slug, name, city, state, country,
 *      avatar_url, cover_url, description,
 *      default_game_type, default_stakes, frequency, member_count,
 *      follower_count, post_count, view_count,
 *      home_group_id, next_game_date, next_game_title,
 *      host: { display_name, avatar_url } }
 *
 *  Current publication is rechecked on every request.
 */

import { requireServiceRoleKey } from '../../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';
import { publicHomeGamesUnavailable } from '../../../../src/lib/home-games/publicScheduleServer.mjs';
// The whole discovery decision lives in discoverHomeGames, shared in-process
// with the saved search alert sweep. This route adds only what is HTTP: the
// rate limit, the method, the cache header and the unavailable answer.
import { discoverHomeGames } from '../../../../src/lib/home-games/discoverServer.mjs';

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
    const key = requireServiceRoleKey('public/home-games/discover');
    _supabase = createClient(url, key);
  }
  return _supabase;
}

export default async function handler(req, res) {
  try {
    if (!applyRateLimit(req, res, LIMITS.read)) return;

    if (req.method !== 'GET') {
      res.setHeader('Allow', ['GET']);
      return res.status(405).json({ success: false, error: 'Method Not Allowed' });
    }

    res.setHeader('Cache-Control', 'private, no-store');

    const result = await discoverHomeGames(getSupabase, req.query);
    return res.status(result.status).json(result.body);
  } catch (err) {
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    // eslint-disable-next-line no-console
    console.warn('[public/home-games/discover]', err);
    if (!res.headersSent) {
      return publicHomeGamesUnavailable(res);
    }
  }
}
