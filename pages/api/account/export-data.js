/**
 * GET /api/account/export-data
 * CCPA/state-law portable export of the signed-in player's own rows.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { buildPlayerDataExport } from '../../../src/lib/account/playerDataExport.mjs';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.read)) return;

  let supabase;
  try {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('account/export-data'));
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }

  const { user } = await getServerUserWithFallback(req, supabase);
  if (!user) return res.status(401).json({ error: 'Invalid token' });

  try {
    const payload = await buildPlayerDataExport(supabase, user);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Disposition', 'attachment; filename="smarter-poker-data-export.json"');
    return res.status(200).json(payload);
  } catch (error) {
    return res.status(500).json({ error: 'Your Data Could Not Be Exported. Please Try Again.' });
  }
}
