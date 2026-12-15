/**
 * Dynamic OpenGraph League Social Preview Card
 * GET /api/og/league/[id]
 *
 * Returns a 1200x630 #SMARTERDESIGN metallic navy SVG social preview card
 * (`Content-Type: image/svg+xml`, `Cache-Control: public, s-maxage=120, stale-while-revalidate=600`)
 * with strict UUID validation, rate limiting, and zero-PII public leaderboard top 3.
 */
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';
import { resolveLeagueSponsor, safeText } from '../../../../src/lib/commanderLeagueDisplay';
import { isPubliclyVisibleLeague } from '../../../../src/lib/profile/leagueTrophyModel';
import { redactPublicDisplayName, renderLeagueOgSvg } from '../../../../src/lib/og/leagueOgSvg';

export const LEAGUE_OG_CACHE_CONTROL = 'public, s-maxage=120, stale-while-revalidate=600';
const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const COMMANDER_API = process.env.COMMANDER_API_ORIGIN || 'https://commander.smarter.poker';

let _supabase = null;
function getOptionalServiceSupabase() {
  if (_supabase) return _supabase;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return null;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
  _supabase = createClient(url, key);
  return _supabase;
}

function queryString(value) {
  if (Array.isArray(value)) value = value[0];
  return typeof value === 'string' ? value.trim() : null;
}

async function loadLeagueFromSupabase(supabase, id) {
  if (!supabase) return null;
  const { data: league, error: leagueErr } = await supabase
    .from('commander_leagues')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (leagueErr || !league) return null;
  if (Boolean(league.is_practice)) return { notFound: true };
  const status = String(league.status || '').toLowerCase().trim();
  if (!['active', 'upcoming', 'completed'].includes(status)) return { notFound: true };

  if (!isPubliclyVisibleLeague(league)) {
    return {
      league,
      standings: [],
      sponsor: resolveLeagueSponsor(league),
      accruedPrizePool: Number(league.accrued_prize_pool) || 0,
    };
  }

  const { data: rawStandings } = await supabase
    .from('commander_league_standings')
    .select('*')
    .eq('league_id', id)
    .order('points', { ascending: false })
    .limit(3);

  const topRows = Array.isArray(rawStandings) ? rawStandings : [];
  const missingProfileIds = [
    ...new Set(
      topRows
        .filter((r) => !safeText(r?.player_name, '').trim() && UUID_RE.test(String(r?.player_id || '')))
        .map((r) => String(r.player_id))
    ),
  ];

  const profileMap = new Map();
  if (missingProfileIds.length > 0) {
    const { data: profiles } = await supabase
      .from('profiles')
      .select('id, display_name, username, full_name')
      .in('id', missingProfileIds.slice(0, 3));
    for (const p of Array.isArray(profiles) ? profiles : []) {
      profileMap.set(String(p.id), redactPublicDisplayName(p));
    }
  }

  const standings = topRows.map((row, idx) => ({
    rank: Number(row.rank) > 0 ? Number(row.rank) : idx + 1,
    player_name: safeText(row.player_name, '').trim() || profileMap.get(String(row.player_id)) || 'Player',
    points: Number(row.points) || 0,
  }));

  return {
    league,
    standings,
    sponsor: resolveLeagueSponsor(league),
    accruedPrizePool: Number(league.accrued_prize_pool) || 0,
  };
}

async function fetchCommanderJson(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 2500);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { accept: 'application/json' } });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function loadLeagueFromCommanderApi(id) {
  const [leagueJson, standingsJson] = await Promise.all([
    fetchCommanderJson(`${COMMANDER_API}/api/leagues/${encodeURIComponent(id)}`),
    fetchCommanderJson(`${COMMANDER_API}/api/leagues/${encodeURIComponent(id)}/public-standings`),
  ]);

  const league = leagueJson?.success ? leagueJson.data?.league : null;
  if (!league) return null;
  const sd = standingsJson?.success ? (standingsJson.data || {}) : {};
  const standings = Array.isArray(sd.standings) ? sd.standings.slice(0, 3) : [];

  return {
    league,
    standings,
    sponsor: resolveLeagueSponsor(league, sd),
    accruedPrizePool: Number(sd.summary?.accrued_prize_pool ?? league.accrued_prize_pool) || 0,
  };
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.read)) return;

  const id = queryString(req.query?.id);
  if (!id || !UUID_RE.test(id)) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(400).json({ success: false, error: 'Valid league id required' });
  }

  try {
    let model = await loadLeagueFromSupabase(getOptionalServiceSupabase(), id);
    if (!model) {
      model = await loadLeagueFromCommanderApi(id);
    }

    const svg = renderLeagueOgSvg(
      model && !model.notFound
        ? model
        : {
            league: {
              name: 'Club Commander Poker Leagues',
              season: 'Smarter.Poker',
              scoring_system: 'placement_table',
              prize_pool: 0,
            },
            standings: [],
            sponsor: null,
          }
    );

    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('Cache-Control', LEAGUE_OG_CACHE_CONTROL);
    if (req.method === 'HEAD') {
      return res.status(200).end();
    }
    return res.status(200).send(svg);
  } catch (err) {
    try { reportApiError(err, req); } catch (_reportError) {}
    const fallbackSvg = renderLeagueOgSvg({
      league: {
        name: 'Club Commander Poker Leagues',
        season: 'Smarter.Poker',
        scoring_system: 'placement_table',
      },
      standings: [],
    });
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=60');
    return res.status(200).send(fallbackSvg);
  }
}
