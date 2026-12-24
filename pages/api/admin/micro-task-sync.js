/**
 * POST /api/admin/micro-task-sync
 * 1-click operator trigger to sync the Micro Task catalog immediately and
 * clear the in-process offer feed cache.
 */
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { runMicroTaskSync } from '../../../src/lib/offerwall/engine/sync.mjs';
import { clearOfferFeedCache } from '../../../src/lib/offerwall/feed/aggregate.mjs';
import { clearBaseCatalogCache } from '../../../src/lib/offerwall/feedIntelligence.mjs';

async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.write)) return;

  let supabase;
  try {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('admin/micro-task-sync'));
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }

  try {
    const result = await runMicroTaskSync({
      supabase,
      env: process.env,
    });
    clearOfferFeedCache();
    clearBaseCatalogCache();
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(200).json({
      ok: Boolean(result?.ok),
      beforeGate: result?.beforeGate ?? 0,
      afterGate: result?.afterGate ?? 0,
      expired: result?.expired ?? 0,
      dropped: result?.dropped ?? 0,
      providers: result?.providers || [],
      anomalies: result?.anomalies || [],
      syncedAt: new Date().toISOString(),
    });
  } catch (error) {
    return res.status(500).json({
      error: error?.message || 'Catalog Sync Failed',
    });
  }
}

export default withAdminSecondFactor(handler);
