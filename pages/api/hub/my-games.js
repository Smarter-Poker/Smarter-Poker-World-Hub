/** GET /api/hub/my-games - the signed-in player's seat, club, cash games and next event. */
import { applyRateLimit } from '../../../src/lib/apiRateLimit.js';
import { getServiceSupabase } from '../../../src/lib/apiSupabase.js';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth.js';
import { areaPoint, pokerTonight } from '../../../src/lib/home-games/importServer.mjs';
import { requestOrigin } from '../../../src/lib/poker-near-me/intentPagesServer.mjs';
import { roomTournamentTonight } from '../../../src/lib/poker-near-me/tonightNearTown.mjs';
import { cleanCityName, cleanRegion } from '../../../src/lib/growth/cityWelcome.mjs';

const KINGS = 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4';

// Only verified active memberships reach these service-role queries. A game can
// have multiple tables. The player count is the club lobby's own "Playing Now"
// function, so the Hub and the lobby cannot disagree: until 2026-12-30 this
// counted cash seats only and read 52 while the lobby read 161.
async function clubActivity(db, id) {
  const unions = await db.from('union_clubs').select('union_id').eq('club_id', id);
  if (unions.error || !unions.data) return {};
  const scope = ['club_id.eq.' + id, ...unions.data.map(row => 'union_id.eq.' + row.union_id)].join(',');
  const [cash, playing, event] = await Promise.all([
    db.from('cash_games')
      .select('id,tables!tables_cluster_id_fkey(lifecycle)')
      .eq('enabled', true).eq('state', 'live').or(scope)
      .not('tables.is_deleted', 'is', true),
    db.rpc('get_club_players_playing', { p_club_key: id }),
    db.from('tournaments').select('id,start_time').or(scope)
      .in('status', ['REGISTERING', 'ANNOUNCED']).eq('tournament_type', 'MTT')
      .or('is_private.is.null,is_private.eq.false').or('is_vip_only.is.null,is_vip_only.eq.false')
      .gt('start_time', new Date().toISOString()).order('start_time').order('id').limit(1),
  ]);
  const result = {};
  if (!cash.error && cash.data) {
    result.cashGames = cash.data.filter(game => game.tables.some(table => table.lifecycle !== 'closed')).length;
  }
  if (!playing.error && Number.isSafeInteger(playing.data)) result.players = playing.data;
  const next = event.data?.[0];
  if (!event.error && next) result.nextEvent = { id: next.id, startsAt: next.start_time };
  return result;
}

/**
 * Poker tonight, a card room's tournament or else a bar's game, near the area the player's device shared, or else their own saved town.
 * With neither, whether to ask for the town: never after an answer or a skip, and never when
 * either could not be read. An extra: without it the answer stands. The area is used and dropped.
 */
async function nearby(db, user, area, origin) {
  const tonight = async place => {
    const [room, bar] = await Promise.all([roomTournamentTonight(db, { ...place, origin }).catch(() => null), pokerTonight(db, place).catch(() => null)]);
    return room || bar ? { pokerTonight: room || bar } : {};
  };
  if (area) return tonight(area);
  const { data, error } = await db.from('profiles').select('city,state').eq('id', user).maybeSingle();
  if (error || !data) return {};
  if (data.city?.trim()) return data.state ? tonight({ city: cleanCityName(data.city), state: cleanRegion(data.state) }) : {};
  const answer = await db.from('growth_city_welcome').select('saved_at,skipped_at').eq('user_id', user).maybeSingle();
  return answer.error || answer.data?.saved_at || answer.data?.skipped_at ? {} : { askTown: true };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Authorization, Cookie');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).end();
  }
  if (!applyRateLimit(req, res, { max: 600, windowMs: 60000, scope: 'hub-my-games' })) return;
  try {
    const db = getServiceSupabase();
    const session = await getServerUserWithFallback(req, db);
    if (session.error || !session.user?.id || session.user.role !== 'authenticated') {
      return res.status(session.status === 503 ? 503 : 401).end();
    }
    // The account always comes from the verified session, never from the request.
    const { data, error } = await db.rpc('hub_my_games', { p_user_id: session.user.id });
    if (error || !data || typeof data !== 'object') return res.status(503).end();
    // Keep the club list and its default in sync. A club the player left
    // cannot be selected by a stale shortcut or supplied through the URL.
    const clubs = data.clubs ?? [];
    const kings = clubs.find(club => club.id === KINGS);
    if (kings) {
      data.club = { id: kings.id, name: kings.name };
      data.clubs = [kings, ...clubs.filter(club => club !== kings)];
    }
    const shown = clubs.filter(club => club.id === data.club?.id ||
      club.id === req.query?.left || club.id === req.query?.right);
    const near = nearby(db, session.user.id, areaPoint(req.headers?.['x-hub-near']), requestOrigin(req)).catch(() => ({}));
    const activity = Promise.all(shown.map(async ({ id }) =>
      [id, await clubActivity(db, id).catch(() => ({}))]));
    // The older RPC's open seats and Free Buy belong to the last-played club.
    delete data.freeBuy;
    delete data.tables;
    delete data.seats;
    // Only somebody in a club with nothing going on can be owed a first game, and it
    // is an extra: the rest of the answer never waits for it to be readable.
    if (data.club && !data.seat && !data.entered) {
      const first = await Promise.resolve(db.rpc('hub_first_game', { p_user_id: session.user.id })).catch(() => null);
      if (first?.data) data.firstGame = first.data;
    }
    // With nothing else to show there, a player who has really used something is asked
    // to review it. The Hub asks only when it can show the box, so a day the player
    // never saw is not counted as one of the three.
    if (req.query?.review === '1' && data.club && !data.seat && !data.entered && !data.firstGame && !(Number(data.requests?.toMe) > 0)) {
      const invite = await Promise.resolve(db.rpc('fn_product_review_invite', { p_user: session.user.id })).catch(() => null);
      if (typeof invite?.data === 'string') data.reviewInvite = invite.data;
    }
    data.live = Object.fromEntries(await activity);
    Object.assign(data, await near);
    return res.status(200).json(data);
  } catch {
    return res.status(503).end();
  }
}
