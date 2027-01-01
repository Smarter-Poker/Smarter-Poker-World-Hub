/**
 * GET /api/public/home-games/interest?state=TX&city=Austin
 *
 * What local players are asking for, without saying who. Only groups of three
 * or more different players leave this route. Anything smaller answers
 * "not_enough_yet" and nothing else. City is optional: without it the answer
 * covers the state, still grouped by city. With a city, `players` is how many
 * different players there want any game, and is absent below three. A failed read is a 503, never a zero.
 */
import { requireServiceRoleKey } from '../../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';
import { publicHomeGamesUnavailable } from '../../../../src/lib/home-games/publicScheduleServer.mjs';
import { stateSlugToCode } from '../../../../src/lib/home-games/locationUtils';
import { cleanCity, readLocalInterest } from '../../../../src/lib/home-games/localInterest.mjs';

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
    _supabase = createClient(url, requireServiceRoleKey('public/home-games/interest'));
  }
  return _supabase;
}

export default async function handler(req, res) {
  try {
    res.setHeader('Cache-Control', 'no-store');
    if (!applyRateLimit(req, res, LIMITS.read)) return;
    if (req.method !== 'GET') {
      res.setHeader('Allow', ['GET']);
      return res.status(405).json({ success: false, error: 'Method Not Allowed' });
    }
    const state = typeof req.query.state === 'string' ? stateSlugToCode(req.query.state) : null;
    const city = cleanCity(req.query.city);
    if (!state || (req.query.city && !city)) {
      return res.status(400).json({ success: false, error: 'Choose A Valid City And State.' });
    }
    const { groups, players } = await readLocalInterest(getSupabase(), { state, city });
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=600');
    return res.status(200).json({ success: true, status: groups.length ? 'ready' : 'not_enough_yet', groups, ...(players ? { players } : {}) });
  } catch (err) {
    try { reportApiError(err, req); } catch (reportError) { console.warn('[App] Handled exception:', reportError?.message || reportError); }
    console.warn('[public/home-games/interest]', err?.message || err);
    if (!res.headersSent) return publicHomeGamesUnavailable(res);
  }
}
