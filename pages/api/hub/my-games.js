/** GET /api/hub/my-games - the signed-in player's seat, club, live tables and next free buy. */
import { applyRateLimit } from '../../../src/lib/apiRateLimit.js';
import { getServiceSupabase } from '../../../src/lib/apiSupabase.js';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth.js';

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
    // Only somebody in a club with nothing going on can be owed a first game, and it
    // is an extra: the rest of the answer never waits for it to be readable.
    if (data.club && !data.seat && !data.entered) {
      const first = await Promise.resolve(db.rpc('hub_first_game', { p_user_id: session.user.id })).catch(() => null);
      if (first?.data) data.firstGame = first.data;
    }
    return res.status(200).json(data);
  } catch {
    return res.status(503).end();
  }
}
