/**
 * /api/poker/tournament-going: "I'm Going" for one dated tournament.
 *
 * GET  ?tournaments=<uuid>,<uuid>  which of them the signed-in player is going
 *                                  to, and which accepted friends are.
 * POST { tournament, going }       says so, or takes it back.
 *
 * Only accepted friends are ever named, and a player either side has blocked is
 * not. Nothing says how many strangers are going. Identity comes from the sign-in.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { blockedCounterparts } from '../../../src/lib/home-games/playerBlocks.server.mjs';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { addDaysToIsoDate, isoDateInTimeZone } from '../../../src/lib/poker-near-me/pnmToday.mjs';

export const config = { api: { bodyParser: { sizeLimit: '2kb' } } };
export const MAX_TOURNAMENTS = 60;
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export function parseTournamentIds(value) {
  const ids = [...new Set(String(Array.isArray(value) ? value[0] : value || '').split(',').map((id) => id.trim().toLowerCase()).filter(Boolean))];
  return ids.length && ids.length <= MAX_TOURNAMENTS && ids.every((id) => UUID.test(id)) ? ids : null;
}

let client = null;
function serviceClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!client && key) {
    client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co', key, { auth: { persistSession: false } });
  }
  return client;
}

async function rowsOf(query) {
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

/** Accepted friends of the player, without anyone either of them has blocked. */
export async function visibleFriends(db, userId, candidates) {
  const ids = [...new Set(candidates)].filter((id) => id !== userId);
  const friends = new Set();
  for (let i = 0; i < ids.length; i += 100) {
    // in-list: at most 100 account ids per request
    const batch = ids.slice(i, i + 100);
    const [asked, accepted] = await Promise.all([
      rowsOf(db.from('friendships').select('friend_id').eq('status', 'accepted').eq('user_id', userId).in('friend_id', batch)),
      rowsOf(db.from('friendships').select('user_id').eq('status', 'accepted').eq('friend_id', userId).in('user_id', batch)),
    ]);
    asked.forEach((row) => friends.add(row.friend_id));
    accepted.forEach((row) => friends.add(row.user_id));
  }
  const blocked = await blockedCounterparts(db, userId, [...friends]);
  return [...friends].filter((id) => !blocked.has(String(id))).slice(0, 100);
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Authorization, Cookie');
  if (!['GET', 'POST'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, req.method === 'GET' ? LIMITS.read : LIMITS.write)) return undefined;
  const db = serviceClient();
  if (!db) return res.status(503).json({ success: false, error: 'Not Available Right Now' });
  try {
    const { user, error: authError } = await getServerUserWithFallback(req, db);
    if (authError || !user?.id) return res.status(401).json({ success: false, error: 'Sign In To Say You Are Going' });

    if (req.method === 'POST') {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const [id] = parseTournamentIds(typeof body.tournament === 'string' ? body.tournament : '') || [];
      if (!id || body.tournament.includes(',') || typeof body.going !== 'boolean') return res.status(400).json({ success: false, error: 'Invalid request' });
      if (body.going) {
        const [event] = await rowsOf(db.from('venue_daily_tournaments').select('id, event_date, is_active, is_suppressed').eq('id', id).limit(1));
        // A day's grace: it can still be yesterday where the room is.
        const oldest = addDaysToIsoDate(isoDateInTimeZone(new Date()), -1);
        if (!event || !event.is_active || event.is_suppressed || !(String(event.event_date) >= oldest)) {
          return res.status(404).json({ success: false, error: 'That Tournament Is Not Listed Any More' });
        }
        const { error } = await db.from('pnm_tournament_going')
          .upsert({ user_id: user.id, tournament_id: id }, { onConflict: 'user_id,tournament_id', ignoreDuplicates: true });
        if (error) throw error;
      } else {
        const { error } = await db.from('pnm_tournament_going').delete().eq('user_id', user.id).eq('tournament_id', id);
        if (error) throw error;
      }
      return res.status(200).json({ success: true, tournament: id, going: body.going });
    }

    const ids = parseTournamentIds(req.query.tournaments);
    if (!ids) return res.status(400).json({ success: false, error: 'Invalid tournaments' });
    // in-list: bounded at MAX_TOURNAMENTS (60) tournament ids
    const going = await rowsOf(db.from('pnm_tournament_going').select('user_id, tournament_id').in('tournament_id', ids).limit(1000));
    const friendIds = await visibleFriends(db, user.id, going.map((row) => row.user_id));
    const profiles = friendIds.length
      ? await rowsOf(db.from('profiles').select('id, username, display_name').in('id', friendIds.slice(0, 100)))
      : [];
    const names = new Map(profiles.map((row) => [row.id, row.display_name || row.username]).filter(([, name]) => name));
    const friends = {};
    for (const row of going) {
      if (names.has(row.user_id)) (friends[row.tournament_id] ||= []).push(names.get(row.user_id));
    }
    return res.status(200).json({
      success: true,
      going: going.filter((row) => row.user_id === user.id).map((row) => row.tournament_id),
      friends,
    });
  } catch (error) {
    try { reportApiError(error, req); } catch { /* reporting is best effort */ }
    return res.status(500).json({ success: false, error: 'Not Saved. Please Try Again.' });
  }
}
