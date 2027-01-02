/** /api/admin/venue-photos - the owner sees each waiting room photo and decides. */
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { getServiceSupabase } from '../../../src/lib/apiSupabase';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { decidePhoto, waitingPhotos } from '../../../src/lib/poker-near-me/venuePhotos.mjs';

async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  const fail = (code, error) => res.status(code).json({ success: false, error });
  if (req.method !== 'GET' && req.method !== 'POST') return fail(405, 'Method Not Allowed');
  if (!applyRateLimit(req, res, req.method === 'GET' ? LIMITS.read : LIMITS.write)) return undefined;
  try {
    const db = getServiceSupabase();
    if (req.method === 'GET') return res.status(200).json({ success: true, photos: await waitingPhotos(db) });
    const done = await decidePhoto(db, { id: req.body?.id, decision: req.body?.decision, url: req.body?.url, game: req.body?.game === true }, req.adminSecondFactor?.userId);
    return done.error ? fail(done.code, done.error) : res.status(200).json({ success: true });
  } catch (error) {
    console.error('[admin/venue-photos]', error?.code || error?.message);
    return fail(503, 'Photos Could Not Be Read Or Saved. Refresh And Check.');
  }
}
export default withAdminSecondFactor(handler);
