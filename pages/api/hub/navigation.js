/**
 * POST /api/hub/navigation - adds one to a daily total.
 *
 * Stores a fixed feature name, what happened and where it was tapped. No
 * account, address, device or typed words are read or kept, and a name that is
 * not in the shared directory is refused.
 */
import { applyRateLimit } from '../../../src/lib/apiRateLimit.js';
import { getServiceSupabase } from '../../../src/lib/apiSupabase.js';
import { isProductionRuntime } from '../../../src/lib/isProductionRuntime.mjs';
import { validCount } from '../../../src/lib/hub/navigationCounts.mjs';

export const config = { api: { bodyParser: { sizeLimit: '1kb' } } };

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).end();
  }
  if (!applyRateLimit(req, res, { max: 600, windowMs: 60000, scope: 'hub-navigation', sampled: true })) return;
  const { kind, target, source } = req.body && typeof req.body === 'object' ? req.body : {};
  if (!validCount(kind, target, source)) return res.status(400).end();
  // Tests and previews share the live database key. Only the live site counts.
  if (!isProductionRuntime(process.env)) return res.status(204).end();
  try {
    const { error } = await getServiceSupabase().rpc('record_hub_navigation', {
      p_kind: kind, p_target: target, p_source: source,
    });
    return res.status(error ? 503 : 204).end();
  } catch {
    return res.status(503).end();
  }
}
