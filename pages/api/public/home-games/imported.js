import { getServiceSupabase } from '../../../../src/lib/apiSupabase';
import { getServerUserWithFallback } from '../../../../src/lib/serverAuth';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import {
  countGap,
  isPersonsBrowser,
  countTap,
  goToGame,
  isId,
  mySettings,
  myTownAlert,
  nightCalendar,
  publicFilters,
  publicImports,
  requestInput,
  savedGames,
  saveGames,
  saveSettings,
  townAlert,
  visitGame,
  voteOnGame,
} from '../../../../src/lib/home-games/importServer.mjs';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  const fail = (code, error) => res.status(code).json({ success: false, error });
  try {
    if (!applyRateLimit(req, res, req.method === 'GET' ? LIMITS.read : LIMITS.write)) return;
    if (req.method === 'GET' && req.query.calendar !== undefined) {
      const file = isId(req.query.calendar) && await nightCalendar(getServiceSupabase(), req.query.calendar);
      if (!file) return fail(404, 'This Game Has No Confirmed Next Date');
      res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
      res.setHeader('Content-Disposition', 'inline; filename="poker-night.ics"');
      return res.status(200).send(file);
    }
    if (req.method === 'GET' && req.query.saved !== '1') {
      const filters = publicFilters(req.query);
      if (!filters) return fail(400, 'Check Search Filters');
      const db = getServiceSupabase();
      const found = await publicImports(db, filters);
      if (isPersonsBrowser(req.headers['user-agent'])) await countGap(db, filters, found.total).catch(() => null);
      return res.status(200).json({ success: true, ...found });
    }
    if (!['GET', 'POST'].includes(req.method)) return fail(405, 'Method Not Allowed');
    const { action } = req.body || {};
    // A count with no name on it. Everything below needs an account.
    if (req.method === 'POST' && action === 'tap') {
      return await countTap(getServiceSupabase(), req.body) ? res.status(200).json({ success: true }) : fail(400, 'Unknown Tap');
    }
    if (!/^Bearer /i.test(req.headers.authorization || '')) return fail(401, 'Sign In');
    const db = getServiceSupabase();
    const auth = await getServerUserWithFallback(req, db);
    if (auth?.unavailable) return fail(503, 'Try Again Later');
    if (!auth?.user?.id) return fail(401, 'Sign In');
    const user = auth.user.id;
    if (req.method === 'GET') return res.status(200).json({ success: true, ...(await savedGames(db, user)), alert: await myTownAlert(db, user).catch(() => null), ...(await mySettings(db, user).catch(() => null)) });
    if (['vote', 'save', 'unsave', 'visit', 'alert', 'unalert', 'going', 'notgoing', 'settings'].includes(action)) {
      const { id, vote, tables, prize, again, city, state, weekly, new_games: newGames, remind, ask_after } = req.body;
      const done = action === 'vote' ? await voteOnGame(db, { id, vote, user })
        : action === 'visit' ? await visitGame(db, { id, tables, prize, again, user })
        : action.endsWith('alert') ? await townAlert(db, { on: action === 'alert', city, state, weekly, newGames, user })
        : action.endsWith('going') ? await goToGame(db, { id, on: action === 'going', user })
        : action === 'settings' ? await saveSettings(db, { remind, ask_after, user })
        : await saveGames(db, { ids: req.body.ids, on: action === 'save', user });
      if (done.missing) return fail(404, 'Listing Unavailable');
      return done.error ? fail(400, done.error) : res.status(200).json({ success: true, ...done });
    }
    const row = requestInput(req.body, auth.user.id);
    if (!row) return fail(400, 'Provide 10 To 500 Characters');
    const result = await publicImports(db, { id: row.listing_id, limit: 1, offset: 0 });
    if (!result.listings.length) return fail(404, 'Listing Unavailable');
    const { error } = await db.from('pnm_game_requests').insert(row);
    if (error?.code === '23505') return fail(409, 'Request Already Pending. Original Note Kept.');
    if (error) throw error;
    return res.status(200).json({ success: true });
  } catch (error) {
    console.warn('[discovery]', error?.code || 'Unavailable');
    return fail(503, 'Home Games Unavailable');
  }
}
