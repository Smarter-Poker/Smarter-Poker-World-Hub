import { plainTournamentName } from '../../../src/lib/poker-near-me/dailyTournamentData.mjs';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { searchTerm } from '../../../src/lib/security/postgrestInput.mjs';
import {
  findUsStateByParam,
  formatVenueTypeLabel,
  dailyTournamentsStatePath,
} from '../../../src/lib/seo/usDailyTournamentStates.mjs';

/**
 * Public AI Agent U.S. Daily & Nightly Poker Tournaments API
 * GET /api/ai/daily-tournaments?state=NV&query=Wynn&limit=50
 *
 * Structured, zero-auth JSON endpoint exposing live U.S. nightly/daily poker
 * tournaments with venue type, buy-in, guarantee, start time, structure details,
 * and canonical Smarter.Poker URLs for AI assistants and search engines.
 */
let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
    const key = requireServiceRoleKey('ai/daily-tournaments');
    _supabase = createClient(url, key);
  }
  return _supabase;
}

export default async function handler(req, res) {
  if (!applyRateLimit(req, res, LIMITS.read)) return;
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ success: false, error: 'Method Not Allowed' });
  }

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=1800, stale-while-revalidate=86400');

  const rawState = Array.isArray(req.query.state) ? req.query.state[0] : req.query.state;
  const rawQuery = Array.isArray(req.query.query) ? req.query.query[0] : req.query.query;
  const rawLimit = Array.isArray(req.query.limit) ? req.query.limit[0] : req.query.limit;
  const parsedLimit = Math.min(Math.max(parseInt(rawLimit, 10) || 50, 1), 200);
  const stateMeta = findUsStateByParam(rawState);
  const queryTerm = searchTerm(rawQuery, 80);

  try {
    const supabase = getSupabase();
    let venueQuery = supabase
      .from('poker_venues')
      .select('id, name, city, state, venue_type')
      .eq('is_active', true)
      .limit(2000);
    if (stateMeta) {
      venueQuery = venueQuery.ilike('state', stateMeta.code);
    }
    const { data: venues, error: vErr } = await venueQuery;
    if (vErr) {
      return res.status(500).json({ success: false, error: 'Daily tournament lookup unavailable' });
    }

    const venueMap = new Map();
    const venueIds = [];
    for (const v of venues || []) {
      const id = Number(v.id);
      if (!Number.isInteger(id) || id <= 0) continue;
      venueIds.push(id);
      venueMap.set(id, {
        id,
        name: v.name || 'Poker Room',
        city: v.city || '',
        state: String(v.state || '').toUpperCase(),
        venueType: formatVenueTypeLabel(v.venue_type),
      });
    }

    if (stateMeta && venueIds.length === 0) {
      return res.status(200).json({
        success: true,
        state: { code: stateMeta.code, name: stateMeta.name, slug: stateMeta.slug },
        directoryUrl: 'https://smarter.poker/daily-tournaments',
        interactiveUrl: 'https://smarter.poker/hub/daily-tournaments',
        count: 0,
        data: [],
      });
    }

    const rawRows = [];
    const CHUNK = 200;
    const chunks = stateMeta
      ? Array.from({ length: Math.ceil(venueIds.length / CHUNK) }, (_, idx) => venueIds.slice(idx * CHUNK, (idx + 1) * CHUNK))
      : [null];

    for (const chunkIds of chunks) {
      let q = supabase
        .from('venue_daily_tournaments')
        .select(
          'id, venue_id, venue_name, day_of_week, event_date, start_time, buy_in, game_type, format, guaranteed, tournament_name, starting_stack, blind_levels, level_duration_minutes, late_registration, rebuy_addon, structure_sheet_url, source_url',
        )
        .eq('is_active', true)
        .or('is_suppressed.is.null,is_suppressed.eq.false')
        .order('guaranteed', { ascending: false, nullsFirst: false })
        .order('buy_in', { ascending: true })
        .limit(parsedLimit);

      if (chunkIds) {
        q = q.in('venue_id', chunkIds.slice(0, CHUNK));
      }
      if (queryTerm) {
        q = q.or(`venue_name.ilike.%${queryTerm}%,tournament_name.ilike.%${queryTerm}%,game_type.ilike.%${queryTerm}%`);
      }

      const { data: chunkData, error } = await q;
      if (error) {
        return res.status(500).json({ success: false, error: 'Daily tournament lookup unavailable' });
      }
      if (chunkData && chunkData.length > 0) rawRows.push(...chunkData);
    }

    rawRows.sort((a, b) => (b.guaranteed || 0) - (a.guaranteed || 0) || (a.buy_in || 0) - (b.buy_in || 0));
    const data = rawRows.slice(0, parsedLimit);

    const tournaments = (data || []).map((t) => {
      const v = venueMap.get(Number(t.venue_id));
      const stateCode = v?.state || stateMeta?.code || null;
      return {
        id: t.id,
        venueId: Number(t.venue_id),
        venueName: v?.name || t.venue_name,
        city: v?.city || null,
        state: stateCode,
        venueType: v?.venueType || 'Poker Room',
        dayOfWeek: t.day_of_week || null,
        eventDate: t.event_date || null,
        startTime: t.start_time || null,
        buyIn: t.buy_in,
        gameType: t.game_type || 'NLH',
        format: t.format || null,
        guaranteed: t.guaranteed || null,
        tournamentName: plainTournamentName(t.tournament_name),
        startingStack: t.starting_stack || null,
        blindLevels: t.blind_levels || (t.level_duration_minutes ? `${t.level_duration_minutes}m` : null),
        lateRegistration: t.late_registration || null,
        rebuyAddon: t.rebuy_addon || null,
        sourceUrl: t.structure_sheet_url || t.source_url || null,
        venueUrl: `https://smarter.poker/hub/venues/${encodeURIComponent(String(t.venue_id))}`,
        stateHubUrl: stateCode ? `https://smarter.poker${dailyTournamentsStatePath(stateCode)}` : 'https://smarter.poker/daily-tournaments',
      };
    });

    return res.status(200).json({
      success: true,
      state: stateMeta ? { code: stateMeta.code, name: stateMeta.name, slug: stateMeta.slug } : null,
      directoryUrl: 'https://smarter.poker/daily-tournaments',
      interactiveUrl: 'https://smarter.poker/hub/daily-tournaments',
      count: tournaments.length,
      data: tournaments,
    });
  } catch (err) {
    if (sendServiceKeyMissing(res, err)) return;
    return res.status(500).json({ success: false, error: 'Daily tournament lookup unavailable' });
  }
}
