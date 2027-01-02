import { isAtRoom, rewardAgreement } from '../../../src/lib/poker-near-me/tableReportReward.mjs';
import { safeAward } from '../../../src/lib/rewards/awardGuard';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import allVenuesData from '../../../data/poker-venue-directory-snapshot.json';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
const { applyCors } = require('../../../src/lib/cors');
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { fetchCommanderLiveBridge } from '../../../src/lib/poker-near-me/commanderBridge.mjs';

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('poker/live-games');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

// Build venue name lookup (live_games.venue_id is TEXT)
const venuesList = Array.isArray(allVenuesData) ? allVenuesData : allVenuesData.venues || [];
const venueNameMap = {};
venuesList.forEach(v => { if (v.id && v.name) venueNameMap[String(v.id)] = v.name; });

// What a live game report shows the public (2026-12-10, route audit WH-D4).
// The two reads below answer signed-out callers as the service role and
// selected every column, so each answer carried live_games.user_id: the
// account id of the player who reported the game, tied to a card room and a
// time. The reporter is checked server-side where it matters (DELETE) and is
// never published.
const PUBLIC_LIVE_GAME_COLUMNS =
    'id, venue_id, game_type, stakes, table_count, wait_time, game_quality, notes, confirmation_count, is_active, created_at, expires_at';

export const LIVE_GAME_REPORT_LIMITS = Object.freeze({
    gameType: 40, stakes: 40, notes: 500, maxTables: 50, maxWaitMinutes: 720,
});

// Printable text only: control characters and the bidirectional and
// zero-width format characters are removed, runs of whitespace become one space.
function cleanReportText(value) {
    return String(value)
        .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function wholeNumber(value) {
    if (typeof value === 'number') return Number.isInteger(value) ? value : NaN;
    if (typeof value === 'string' && /^\d{1,9}$/.test(value.trim())) return Number(value.trim());
    return NaN;
}

/**
 * The one reader of a live game report body. Returns either { error } or the
 * exact values that will be stored. Nothing outside this shape reaches the row.
 */
export function parseLiveGameReport(body) {
    const b = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
    const L = LIVE_GAME_REPORT_LIMITS;
    if (b.venue_id === undefined || b.venue_id === null || b.venue_id === ''
        || b.game_type === undefined || b.game_type === null || b.game_type === ''
        || b.stakes === undefined || b.stakes === null || b.stakes === '') {
        return { error: 'Missing required fields: venue_id, game_type, stakes' };
    }
    const venueId = wholeNumber(b.venue_id);
    if (!Number.isInteger(venueId) || venueId < 1 || venueId > 2147483647) {
        return { error: 'venue_id must be a valid positive integer' };
    }
    if (typeof b.game_type !== 'string' || typeof b.stakes !== 'string') {
        return { error: 'game_type and stakes must be text' };
    }
    const gameType = cleanReportText(b.game_type);
    const stakes = cleanReportText(b.stakes);
    if (!gameType || gameType.length > L.gameType || !/^[A-Za-z0-9][A-Za-z0-9 .,'&+()\/-]*$/.test(gameType)) {
        return { error: `game_type must be a game name of at most ${L.gameType} characters` };
    }
    if (!stakes || stakes.length > L.stakes || !/^[A-Za-z0-9$\u00a3\u20ac][A-Za-z0-9 $\u00a3\u20ac.,+()\/-]*$/.test(stakes)) {
        return { error: `stakes must be a stakes label of at most ${L.stakes} characters` };
    }
    let tableCount = 1;
    if (b.table_count !== undefined && b.table_count !== null && b.table_count !== '') {
        tableCount = wholeNumber(b.table_count);
        if (!Number.isInteger(tableCount) || tableCount < 1 || tableCount > L.maxTables) {
            return { error: `table_count must be a whole number from 1 to ${L.maxTables}` };
        }
    }
    let waitTime = null;
    if (b.wait_time !== undefined && b.wait_time !== null && b.wait_time !== '') {
        waitTime = wholeNumber(b.wait_time);
        if (!Number.isInteger(waitTime) || waitTime < 0 || waitTime > L.maxWaitMinutes) {
            return { error: `wait_time must be whole minutes from 0 to ${L.maxWaitMinutes}` };
        }
    }
    let notes = null;
    if (b.notes !== undefined && b.notes !== null && b.notes !== '') {
        if (typeof b.notes !== 'string') return { error: 'notes must be text' };
        const cleaned = cleanReportText(b.notes);
        if (cleaned.length > L.notes) return { error: `notes must be at most ${L.notes} characters` };
        notes = cleaned || null;
    }
    return { venue_id: venueId, game_type: gameType, stakes, table_count: tableCount, wait_time: waitTime, notes };
}

function enrichGamesWithVenue(games) {
  return (games || []).map(g => ({
    ...g,
    venue_name: venueNameMap[String(g.venue_id)] || 'Unknown Venue',
  }));
}

function liveGameDedupKey(g) {
  return `${String(g?.venue_id ?? '')}::${String(g?.game_type || '').trim().toUpperCase()}::${String(g?.stakes || '').trim().replace(/^\$/, '')}`;
}



export default async function handler(req, res) {
    if (!applyCors(req, res, { methods: 'GET, POST, PUT, DELETE, OPTIONS', headers: 'Content-Type, x-user-id, Authorization' })) return;
try {
    if (req.method === 'GET') {
      if (!applyRateLimit(req, res, LIMITS.read)) return;
    } else if (['POST','PUT','PATCH','DELETE'].includes(req.method)) {
      if (!applyRateLimit(req, res, LIMITS.write)) return;
    }

    try {
      const safeQ = (v) => v ? (Array.isArray(v) ? String(v[0]) : typeof v === 'object' ? null : String(v)) : v;
      if (req.method === 'POST') {
        // Require JWT for writes
        const token = req.headers.authorization?.replace('Bearer ', '');
        if (!token) return res.status(401).json({ success: false, error: 'Auth required for live game reports' });
        const { user: authUser, error: authErr } = await getServerUserWithFallback(req, getSupabase());
    const authData = { user: authUser };
        /* removed duplicate authUser */
        if (authErr || !authUser) return res.status(401).json({ success: false, error: 'Invalid token' });

        // Every field of a report is validated and bounded here (2026-12-10,
        // WH-D6). The route used to store game_type, stakes, notes and
        // wait_time exactly as sent, for any venue number, and publish them on
        // the venue page and the Near Me feed. Any signed-in player may still
        // report a game at any listed room: that product rule is unchanged.
        const report = parseLiveGameReport(req.body);
        if (report.error) {
          return res.status(400).json({ success: false, error: report.error });
        }
        const user_id = authUser.id;
        const venueIdNum = report.venue_id;

        const { data: venueRow, error: venueErr } = await getSupabase()
          .from('poker_venues')
          .select('id, latitude, longitude')
          .eq('id', venueIdNum)
          .maybeSingle();
        if (venueErr) {
          console.warn('Error checking live game venue:', venueErr?.message || venueErr);
          return res.status(503).json({ success: false, error: 'Live game reports are temporarily unavailable' });
        }
        if (!venueRow) {
          return res.status(404).json({ success: false, error: 'Venue not found' });
        }

        const now = new Date();
        const expiresAt = new Date(now.getTime() + 4 * 60 * 60 * 1000);

        const insertData = {
          venue_id: String(venueIdNum),
          user_id,
          game_type: report.game_type,
          stakes: report.stakes,
          table_count: report.table_count,
          at_room: isAtRoom(venueRow, req.body?.here),
          created_at: now.toISOString(),
          expires_at: expiresAt.toISOString(),
        };
        if (report.wait_time !== null) insertData.wait_time = report.wait_time;
        if (report.notes !== null) insertData.notes = report.notes;

        const { data, error } = await getSupabase()
          .from('live_games')
          .insert(insertData)
          .select(PUBLIC_LIVE_GAME_COLUMNS)
          .maybeSingle();

        if (error) {
          console.warn('Error creating live game:', error);
          return res.status(500).json({ success: false, error: 'Internal server error' });
        }

        // Both players are paid when this agrees with another player's report; a report stands either way.
        const diamonds = await rewardAgreement({ supabase: getSupabase(), award: safeAward, mine: { ...insertData, venue_id: venueIdNum }, now,
          onAgreed: async (reporters) => {
            // Loaded only when a game is confirmed: no other report needs the notification gateway.
            const [{ tellPlayersGameIsOn }, { notify }] = await Promise.all([import('../../../src/lib/poker-near-me/gameOnAlerts.mjs'), import('../../../src/lib/notify')]);
            return tellPlayersGameIsOn({ supabase: getSupabase(), notify, report: { ...insertData, venue_id: venueIdNum }, reporters });
          } });
        return res.status(201).json({ success: true, game: data, diamonds, at_room: insertData.at_room });
      }

      if (req.method === 'GET') {
        // Live Commander floor + user-reported live games change in real time.
        res.setHeader('Cache-Control', 'private, no-store, max-age=0');
        const venue_id = safeQ(req.query.venue_id);
        const active = safeQ(req.query.active);
        const game_type = safeQ(req.query.game_type);
        const now = new Date().toISOString();

        // Active games for a specific venue (merged with live Commander floor)
        if (venue_id) {
          const venueIdNum = parseInt(venue_id, 10);
          if (isNaN(venueIdNum) || venueIdNum < 1) {
            return res.status(400).json({ success: false, error: 'venue_id must be a valid positive integer' });
          }

          let query = getSupabase()
            .from('live_games')
            .select(PUBLIC_LIVE_GAME_COLUMNS)
            .eq('venue_id', String(venueIdNum))
            .gt('expires_at', now)
            .order('created_at', { ascending: false })
                .limit(100);

          if (game_type) {
            query = query.eq('game_type', game_type)
                .limit(100);
          }

          const [{ data, error }, cmdBridge] = await Promise.all([
            query,
            fetchCommanderLiveBridge(getSupabase(), { venueId: venueIdNum }).catch(() => ({
              commanderGamesFlat: [],
              homeGamesFlat: [],
            })),
          ]);

          if (error) {
            console.warn('Error fetching live games:', error);
            return res.status(500).json({ success: false, error: 'Internal server error' });
          }

          const cmdGames = (cmdBridge.commanderGamesFlat || []).filter((g) =>
            !game_type || String(g.game_type || '').toLowerCase() === String(game_type).toLowerCase()
          );
          const reportedGames = enrichGamesWithVenue(data);
          // Dedup by normalized (venue_id, game_type, stakes) with Commander live authoritative
          const seenKeys = new Set(cmdGames.map((g) => liveGameDedupKey(g)));
          const merged = [
            ...cmdGames,
            ...reportedGames.filter((g) => !seenKeys.has(liveGameDedupKey(g))),
          ];

          return res.status(200).json({ success: true, games: merged });
        }

        // All active games grouped by venue (merged with live Commander floors + public Commander home games)
        if (active === 'true') {
          const parsedLimit = parseInt(safeQ(req.query.limit), 10);
          const maxRows = Math.min(Math.max(Number.isFinite(parsedLimit) ? parsedLimit : 100, 1), 100);

          let query = getSupabase()
            .from('live_games')
            .select(PUBLIC_LIVE_GAME_COLUMNS)
            .gt('expires_at', now)
            .order('created_at', { ascending: false })
                .limit(maxRows);

          if (game_type) {
            query = query.eq('game_type', game_type)
                .limit(maxRows);
          }

          const [{ data, error }, cmdBridge] = await Promise.all([
            query,
            fetchCommanderLiveBridge(getSupabase()).catch(() => ({
              commanderGamesFlat: [],
              homeGamesFlat: [],
            })),
          ]);

          if (error) {
            console.warn('Error fetching active games:', error);
            return res.status(500).json({ success: false, error: 'Internal server error' });
          }

          const filterByType = (arr) => (arr || []).filter((g) =>
            !game_type || String(g.game_type || '').toLowerCase() === String(game_type).toLowerCase()
          );
          const cmdGames = filterByType(cmdBridge.commanderGamesFlat);
          const cmdHomeGames = filterByType(cmdBridge.homeGamesFlat);
          const reported = enrichGamesWithVenue(data);

          // Dedup user reports against authoritative Commander games by (venue_id, game_type, stakes)
          // rather than suppressing unrelated game types/stakes at the same Commander venue.
          const seenKeys = new Set(cmdGames.map((g) => liveGameDedupKey(g)));
          const merged = [
            ...cmdGames,
            ...cmdHomeGames,
            ...reported.filter((g) => !seenKeys.has(liveGameDedupKey(g))),
          ].slice(0, maxRows);

          const grouped = {};
          merged.forEach((game) => {
            if (!grouped[game.venue_id]) {
              grouped[game.venue_id] = [];
            }
            grouped[game.venue_id].push(game);
          });

          return res.status(200).json({
            success: true,
            venues: grouped,
            games: merged,
            total: merged.length,
            commander_live_count: cmdGames.length,
            commander_home_games_count: cmdHomeGames.length,
          });
        }

        return res.status(400).json({ success: false, error: 'venue_id or active=true is required' });
      }

      if (req.method === 'DELETE') {
        // Require JWT for deletes — use authenticated user ID, not query param
        const token = req.headers.authorization?.replace('Bearer ', '');
        if (!token) return res.status(401).json({ success: false, error: 'Auth required for deleting games' });
        const { user: authUser, error: authErr } = await getServerUserWithFallback(req, getSupabase());
    const authData = { user: authUser };
        const delUser = authData?.user;
        if (authErr || !delUser) return res.status(401).json({ success: false, error: 'Invalid token' });

        const game_id = safeQ(req.query.game_id);

        if (!game_id) {
          return res.status(400).json({ success: false, error: 'game_id is required' });
        }

        const { data, error } = await getSupabase()
          .from('live_games')
          .delete()
          .eq('id', game_id)
          .eq('user_id', delUser.id)
          .select();

        if (error) {
          console.warn('Error deleting live game:', error);
          return res.status(500).json({ success: false, error: 'Internal server error' });
        }

        if (!data || data.length === 0) {
          return res.status(404).json({ success: false, error: 'Game not found or not owned by user' });
        }

        return res.status(200).json({ success: true, deleted: data[0] });
      }

      return res.status(405).json({ success: false, error: `Method ${req.method} not allowed` });
    } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      console.warn('Live games API error:', err);
      return res.status(500).json({ success: false, error: 'Internal server error' });
    }

  } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
