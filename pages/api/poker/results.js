import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
const { applyCors } = require('../../../src/lib/cors');
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { fromPokerSeriesRouteId } from '../../../src/lib/poker-near-me/seriesRouteIdentity.mjs';
import { sendJsonWithEtag } from '../../../src/lib/poker-near-me/httpCache.mjs';
import { authorizedAlert } from '../../../src/lib/operationalAlerts.mjs';
import { requireOperatorWriteSecondFactor } from '../../../src/lib/horses/operatorRoute.js';

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('poker/results');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

// setCorsHeaders was an empty leftover from the applyCors migration — removed.

export default async function handler(req, res) {
    if (!applyCors(req, res, { methods: 'GET, POST, OPTIONS', headers: 'Content-Type, x-user-id, Authorization, x-admin-secret' })) return;
  try {
    if (['POST','PUT','PATCH','DELETE'].includes(req.method)) {
      if (!applyRateLimit(req, res, LIMITS.write)) return;
    } else if (req.method === 'GET') {
      if (!applyRateLimit(req, res, LIMITS.read)) return;
    }

      try {
          if (req.method === 'GET') {
              // Default to private, no-store until DB queries succeed so 400/500 responses never cache on CDN
              res.setHeader('Cache-Control', 'private, no-store');
              return await handleGet(req, res);
          }

          if (req.method === 'POST') {
              return await handlePost(req, res);
          }

          return res.status(405).json({ success: false, error: 'Method not allowed' });
      } catch (error) {
          if (sendServiceKeyMissing(res, error)) return;
          console.warn('[Tournament Results API] Unhandled error:', error);
          return res.status(500).json({ success: false, error: 'Internal server error' });
      }

  } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}

// ---------------------------------------------------------------------------
// GET handler
// ---------------------------------------------------------------------------
async function handleGet(req, res) {
    let { series_id, tour_code, player_name, latest, limit } = req.query;

    // BUG FIX: Array Query Injection Vector
    const safeString = (val) => Array.isArray(val) ? val[0] : val;
    series_id = safeString(series_id);
    tour_code = safeString(tour_code);
    player_name = safeString(player_name);
    latest = safeString(latest);
    limit = safeString(limit);

    // --- Results for a specific series (+ leaderboard) ---------------------
    if (series_id) {
        const seriesIdNum = parseInt(series_id, 10);
        if (isNaN(seriesIdNum) || seriesIdNum < 1) {
            return res.status(400).json({ success: false, error: 'series_id must be a valid positive integer' });
        }

        // poker_series detail routes use a collision-free public namespace,
        // while tournament_results stores the original source-table id.
        const databaseSeriesId = fromPokerSeriesRouteId(seriesIdNum) || seriesIdNum;
        const { data, error } = await getSupabase()
            .from('tournament_results')
            .select('*')
            .eq('series_id', databaseSeriesId)
            .order('event_date', { ascending: true })
                .limit(100);

        if (error) {
            console.warn('[Tournament Results API] GET series_id error:', error);
            return res.status(500).json({ success: false, error: 'Internal server error' });
        }

        const leaderboard = computeLeaderboard(data);

        res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=86400');
        return sendJsonWithEtag(req, res, { success: true, data: { results: data, leaderboard } }, { prefix: 'res-s' });
    }

    // --- Results for a specific tour --------------------------------------
    if (tour_code) {
        const { data, error } = await getSupabase()
            .from('tournament_results')
            .select('*')
            .eq('tour_code', tour_code)
            .order('event_date', { ascending: false })
                .limit(100);

        if (error) {
            console.warn('[Tournament Results API] GET tour_code error:', error);
            return res.status(500).json({ success: false, error: 'Internal server error' });
        }

        res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=86400');
        return sendJsonWithEtag(req, res, { success: true, data }, { prefix: 'res-t' });
    }

    // --- Search by player name (case-insensitive partial match) ------------
    if (player_name) {
        // Escape LIKE metacharacters. Without this a bare '%' or '_' turned the
        // search into a wildcard that matched (and returned) everything.
        const searchTerm = player_name.toLowerCase().replace(/[\\%_]/g, '\\$&').trim().slice(0, 100);
        if (!searchTerm) {
            return res.status(200).json({ success: true, data: [] });
        }

        // Only the columns the search UI renders — `select('*')` pulled the full
        // nested results_json blob of every matching event, twice.
        // Column list mirrors the POST insert payload for this table minus
        // results_json.
        const SEARCH_COLUMNS = 'id, series_id, tour_code, event_name, event_number, event_date, buy_in, prize_pool, total_entries, winner_name, winner_prize';

        // 1. Match against winner_name using ilike
        const { data: winnerRows, error: winnerError } = await getSupabase()
            .from('tournament_results')
            .select(SEARCH_COLUMNS)
            .ilike('winner_name', `%${searchTerm}%`)
            .order('event_date', { ascending: false })
                .limit(100);

        if (winnerError) {
            console.warn('[Tournament Results API] GET player_name (winner) error:', winnerError);
            return res.status(500).json({ success: false, error: 'Internal server error' });
        }

        // 2. Match inside results_json – cast JSONB to text and search with ilike
        const { data: jsonRows, error: jsonError } = await getSupabase()
            .from('tournament_results')
            .select(SEARCH_COLUMNS)
            .filter('results_json::text', 'ilike', `%${searchTerm}%`)
            .order('event_date', { ascending: false })
                .limit(100);

        if (jsonError) {
            console.warn('[Tournament Results API] GET player_name (json) error:', jsonError);
            res.setHeader('Cache-Control', 'private, no-store');
            // Fall back to winner-only results if the json query fails
            return res.status(200).json({ success: true, data: winnerRows });
        }

        // Merge & deduplicate by id
        const merged = deduplicateById([...winnerRows, ...(jsonRows || [])]);

        res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=86400');
        return sendJsonWithEtag(req, res, { success: true, data: merged }, { prefix: 'res-p' });
    }

    // --- Latest results across all ----------------------------------------
    if (latest === 'true') {
        const parsedRowLimit = parseInt(limit, 10);
        const rowLimit = Math.min(Math.max(Number.isFinite(parsedRowLimit) && parsedRowLimit > 0 ? parsedRowLimit : 20, 1), 100);

        const { data, error } = await getSupabase()
            .from('tournament_results')
            .select('*')
            .order('event_date', { ascending: false })
            .limit(rowLimit);

        if (error) {
            console.warn('[Tournament Results API] GET latest error:', error);
            return res.status(500).json({ success: false, error: 'Internal server error' });
        }

        res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=86400');
        return sendJsonWithEtag(req, res, { success: true, data }, { prefix: 'res-l' });
    }

    // No recognised query parameter
    return res.status(400).json({
        success: false,
        error: 'Missing query parameter. Provide series_id, tour_code, player_name, or latest=true',
    });
}

// ---------------------------------------------------------------------------
// POST handler
// ---------------------------------------------------------------------------
async function handlePost(req, res) {
    // BUG #241 FIX: Require admin auth for writing tournament results
    // POST is used by scrapers/cron — require cron secret or admin token
    // [2026-12-10] Constant-time compares (authorizedAlert); an unset secret
    // refuses everyone. These were `===`.
    const isCron = authorizedAlert(req, process.env.CRON_SECRET);
    const isAdmin = authorizedAlert(req, process.env.ADMIN_ROUTE_SECRET, 'x-admin-secret');

    if (!isCron && !isAdmin) {
        // Fall back to JWT + platform admin role check
        const token = req.headers.authorization?.replace('Bearer ', '');
        if (token) {
            const { user: authUser, error: authErr } = await getServerUserWithFallback(req, getSupabase());
    const authData = { user: authUser };
            const user = authData?.user;
            if (user) {
                const { data: profile } = await getSupabase()
                    .from('profiles').select('role').eq('id', user.id).maybeSingle();
                if (profile?.role !== 'admin' && profile?.role !== 'superadmin') {
                    return res.status(403).json({ success: false, error: 'Admin access required' });
                }
                // An admin write outside /api/admin: a bearer token alone was
                // enough to publish a tournament result. Same second-factor
                // rule as the operator console (2026-12-10, WH-D4).
                if (!(await requireOperatorWriteSecondFactor(req, res, user.id, { name: 'poker.results' }))) return;
            } else {
                return res.status(401).json({ success: false, error: 'Invalid token' });
            }
        } else {
            return res.status(401).json({ success: false, error: 'Authentication required' });
        }
    }

    const {
        series_id,
        tour_code,
        event_name,
        event_number,
        event_date,
        buy_in,
        prize_pool,
        total_entries,
        winner_name,
        winner_prize,
        results,
    } = req.body;

    // Basic validation
    if (!series_id || !event_name || !event_date || buy_in == null || !winner_name || winner_prize == null) {
        return res.status(400).json({
            success: false,
            error: 'Missing required fields: series_id, event_name, event_date, buy_in, winner_name, winner_prize',
        });
    }

    const seriesIdNum = parseInt(series_id, 10);
    if (isNaN(seriesIdNum) || seriesIdNum < 1) {
        return res.status(400).json({ success: false, error: 'series_id must be a valid positive integer' });
    }

    const row = {
        series_id: fromPokerSeriesRouteId(seriesIdNum) || seriesIdNum,
        tour_code: tour_code || null,
        event_name,
        event_number: event_number != null ? parseInt(event_number, 10) : null,
        event_date,
        buy_in: parseFloat(buy_in),
        prize_pool: prize_pool != null ? parseFloat(prize_pool) : null,
        total_entries: total_entries != null ? parseInt(total_entries, 10) : null,
        winner_name,
        winner_prize: parseFloat(winner_prize),
        results_json: results || [],
    };

    const { data, error } = await getSupabase()
        .from('tournament_results')
        .insert([row])
        .select();

    if (error) {
        console.warn('[Tournament Results API] POST error:', error);
        return res.status(500).json({ success: false, error: 'Internal server error' });
    }

    return res.status(201).json({ success: true, data: data[0] });
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Aggregate player results across all events in a series to produce a
 * leaderboard sorted by total earnings (descending).
 */
function computeLeaderboard(rows) {
    const playerMap = {}; // key: lowercased player name -> { name, totalEarnings, cashes, wins }

    for (const row of rows) {
        // winner_name is NULL on imported / in-progress events. It used to be
        // passed straight into addToLeaderboard (which calls name.toLowerCase())
        // and dereferenced again below, so one such row threw a TypeError that
        // the outer catch turned into a 500 for the ENTIRE series results page.
        const winnerName = typeof row.winner_name === 'string' ? row.winner_name : null;
        if (winnerName) {
            addToLeaderboard(playerMap, winnerName, parseFloat(row.winner_prize) || 0, true);
        }
        const winnerKey = winnerName ? winnerName.toLowerCase() : null;

        // Walk individual results stored in results_json
        if (Array.isArray(row.results_json)) {
            for (const entry of row.results_json) {
                const name = entry && typeof entry.player_name === 'string' ? entry.player_name : null;
                if (!name) continue;
                const prize = parseFloat(entry.prize) || 0;
                const isWinner = entry.place === 1 || entry.place === '1';
                // Avoid double-counting the winner if they also appear in results_json
                if (winnerKey && name.toLowerCase() === winnerKey) continue;
                addToLeaderboard(playerMap, name, prize, isWinner);
            }
        }
    }

    return Object.values(playerMap || {})
        .sort((a, b) => b.totalEarnings - a.totalEarnings);
}

function addToLeaderboard(map, name, prize, isWin) {
    if (typeof name !== 'string' || !name.trim()) return;
    const key = name.toLowerCase();
    if (!map[key]) {
        map[key] = { name, totalEarnings: 0, cashes: 0, wins: 0 };
    }
    map[key].totalEarnings += prize;
    map[key].cashes += 1;
    if (isWin) {
        map[key].wins += 1;
    }
}

function deduplicateById(rows) {
    const seen = new Set();
    const unique = [];
    for (const row of rows) {
        if (!seen.has(row.id)) {
            seen.add(row.id);
            unique.push(row);
        }
    }
    return unique;
}
