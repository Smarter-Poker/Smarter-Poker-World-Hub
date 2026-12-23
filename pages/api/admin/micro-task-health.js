/**
 * GET /api/admin/micro-task-health
 * Provider health, last sync, and catalog counts for operators.
 */
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { MICRO_TASK_PROVIDERS, providerEnabled } from '../../../src/lib/offerwall/engine/registry.mjs';

async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  let supabase;
  try {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('admin/micro-task-health'));
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }

  const [{ data: providers }, { data: logs }, { data: offers }] = await Promise.all([
    supabase.from('micro_task_providers').select('*').order('id'),
    supabase.from('micro_task_sync_log').select('*').order('started_at', { ascending: false }).limit(10),
    supabase.from('micro_task_offers').select('id,provider,status,featured,payout_diamonds'),
  ]);

  const offerRows = Array.isArray(offers) ? offers : [];
  const registry = MICRO_TASK_PROVIDERS.map((provider) => {
    const live = (providers || []).find((row) => row.id === provider.id) || null;
    return {
      id: provider.id,
      name: provider.name,
      adapter: provider.adapter,
      credentialEnv: provider.credentialEnv,
      postbackSecretEnv: provider.postbackSecretEnv,
      currencyRate: provider.currencyRate,
      enabled: providerEnabled(provider, process.env),
      health: live?.health || (providerEnabled(provider, process.env) ? 'unknown' : 'disabled'),
      lastSyncAt: live?.last_sync_at || null,
      lastError: live?.last_error || null,
      lastRawCount: live?.last_raw_count ?? 0,
      lastGatedCount: live?.last_gated_count ?? 0,
      keptLastGood: Boolean(live?.kept_last_good),
    };
  });

  const counts = {
    total: offerRows.length,
    featured: offerRows.filter((row) => row.featured || row.status === 'featured').length,
    probation: offerRows.filter((row) => row.status === 'probation').length,
    hidden: offerRows.filter((row) => row.status === 'hidden').length,
    expired: offerRows.filter((row) => row.status === 'expired').length,
    live: offerRows.filter((row) => row.status === 'live' || row.status === 'featured').length,
  };

  res.setHeader('Cache-Control', 'private, no-store');
  return res.status(200).json({
    providers: registry,
    counts,
    lastSync: Array.isArray(logs) && logs[0] ? logs[0] : null,
    recentSyncs: Array.isArray(logs) ? logs : [],
    currencyLabel: 'Diamonds',
  });
}

export default withAdminSecondFactor(handler);
