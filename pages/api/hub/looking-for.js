/**
 * POST /api/hub/looking-for - a player chose to say what they could not find.
 *
 * Stores the words and the day. No account, address or device is read or kept,
 * and emails, links and long numbers are removed first.
 */
import { applyRateLimit } from '../../../src/lib/apiRateLimit.js';
import { getServiceSupabase } from '../../../src/lib/apiSupabase.js';
import { isProductionRuntime } from '../../../src/lib/isProductionRuntime.mjs';
import { cleanLookingFor } from '../../../src/lib/hub/lookingFor.mjs';

export const config = { api: { bodyParser: { sizeLimit: '4kb' } } };

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).end();
  }
  if (!applyRateLimit(req, res, { max: 60, windowMs: 60000, scope: 'hub-looking-for' })) return;
  const words = cleanLookingFor(req.body?.words);
  if (!words) return res.status(400).end();
  // Tests and previews share the live database key. Only the live site records.
  if (!isProductionRuntime(process.env)) return res.status(204).end();
  try {
    const { error } = await getServiceSupabase().rpc('record_hub_looking_for', { p_words: words });
    return res.status(error ? 503 : 204).end();
  } catch {
    return res.status(503).end();
  }
}
