/** GET /api/hub/switches - the Hub features an operator has turned off. Public, no account data. */
import { applyRateLimit } from '../../../src/lib/apiRateLimit.js';
import { getServiceSupabase } from '../../../src/lib/apiSupabase.js';
import { switchedOff } from '../../../src/lib/hub/switches.mjs';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).end();
  }
  if (!applyRateLimit(req, res, { max: 600, windowMs: 60000, scope: 'hub-switches' })) return;
  try {
    const { data, error } = await getServiceSupabase().from('hub_feature_switches').select('feature,enabled');
    if (error) throw error;
    // Browsers ask again on every load; the edge answers for 15 seconds.
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=15, stale-while-revalidate=30');
    return res.status(200).json({ off: switchedOff(data) });
  } catch (error) {
    // Unreadable means on, on every page that asks. An error status here would
    // log a failure on each of them. The live check raises it from `unread`.
    console.error('[hub-switches] unreadable:', error?.message || error);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ off: [], unread: true });
  }
}
