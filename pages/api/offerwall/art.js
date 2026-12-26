/**
 * GET /api/offerwall/art?id=<provider>:<offer id>
 *
 * The app picture stored for one Micro Task (src/lib/offerwall/appArt.mjs). An
 * image tag cannot send a sign-in, and nothing here belongs to a player.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { applyRateLimit } from '../../../src/lib/apiRateLimit';
import { fetchAppImage, storedAppImage } from '../../../src/lib/offerwall/appArt.mjs';

function noPicture(res, status = 404) {
  res.setHeader('Cache-Control', status === 404 ? 'public, max-age=300, s-maxage=3600' : 'no-store');
  return res.status(status).end();
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, { max: 600, windowMs: 60_000, scope: 'offerwall-art' })) return;

  let supabase;
  try {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('offerwall/art'));
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }

  let stored;
  try {
    stored = await storedAppImage(supabase, Array.isArray(req.query?.id) ? req.query.id[0] : req.query?.id);
  } catch (error) {
    console.error('[offerwall/art] picture address not read', error?.message || error);
    return noPicture(res, 503);
  }
  if (!stored) return noPicture(res);

  try {
    const { type, body } = await fetchAppImage(stored);
    res.setHeader('Content-Type', type);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800');
    return res.status(200).send(body);
  } catch {
    return noPicture(res);
  }
}
