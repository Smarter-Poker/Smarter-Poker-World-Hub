import { getServiceSupabase } from '../../../src/lib/apiSupabase.js';
import { applyRateLimit } from '../../../src/lib/apiRateLimit.js';
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { PLAYERS_ONLY_SINCE, navigationReport, newPlayerProgress } from '../../../src/lib/admin/hubNavigation.mjs';

const PAGE = 1000;

async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Authorization, Cookie');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).end();
  }
  if (!applyRateLimit(req, res, { max: 15, windowMs: 60000, scope: 'hub-navigation-report' })) return;
  const days = Number(req.query?.days);
  if (![7, 30].includes(days)) return res.status(400).json({ error: 'Invalid Filter' });
  try {
    const db = getServiceSupabase();
    const since = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
    const rows = [];
    // The database returns at most 1,000 rows at a time.
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await db.from('hub_navigation_daily').select('kind,target,source,total')
        .gt('day', since).gte('day', PLAYERS_ONLY_SINCE).order('day').order('kind').order('target').order('source').range(from, from + PAGE - 1);
      if (error || !Array.isArray(data)) throw new Error('Report Unavailable');
      rows.push(...data);
      if (data.length < PAGE) break;
    }
    const notes = await db.from('hub_looking_for').select('day,words').gt('day', since).order('id', { ascending: false }).limit(100);
    if (notes.error) throw notes.error;
    // The rest of the report still stands if this one read fails.
    const progress = await db.rpc('hub_new_player_progress', { p_days: days });
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date());
    const newPlayers = !progress.error && Array.isArray(progress.data) ? newPlayerProgress(progress.data, today) : null;
    return res.status(200).json({ ...navigationReport(rows), notes: notes.data, newPlayers, countedSince: PLAYERS_ONLY_SINCE });
  } catch {
    return res.status(503).json({ error: 'Report Unavailable' });
  }
}

export default withAdminSecondFactor(handler);
