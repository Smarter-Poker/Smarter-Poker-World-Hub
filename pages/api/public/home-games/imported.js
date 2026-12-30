import { getServiceSupabase } from '../../../../src/lib/apiSupabase';
import { getServerUserWithFallback } from '../../../../src/lib/serverAuth';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import {
  publicFilters,
  publicImports,
  requestInput,
} from '../../../../src/lib/home-games/importServer.mjs';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  const fail = (code, error) => res.status(code).json({ success: false, error });
  try {
    if (!applyRateLimit(req, res, req.method === 'GET' ? LIMITS.read : LIMITS.write)) return;
    if (req.method === 'GET') {
      const filters = publicFilters(req.query);
      if (!filters) return fail(400, 'Check Search Filters');
      return res
        .status(200)
        .json({ success: true, ...(await publicImports(getServiceSupabase(), filters)) });
    }
    if (req.method !== 'POST') return fail(405, 'Method Not Allowed');
    if (!/^Bearer /i.test(req.headers.authorization || '')) return fail(401, 'Sign In');
    const db = getServiceSupabase();
    const auth = await getServerUserWithFallback(req, db);
    if (auth?.unavailable) return fail(503, 'Try Again Later');
    if (!auth?.user?.id) return fail(401, 'Sign In');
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
