/**
 * GET/POST /api/cron/micro-task-sync
 *
 * Daily full offer sync. Open Claw fires at 09:07 and 10:07 UTC; this
 * handler runs the catalog refresh only when America/Chicago hour is 4,
 * unless force=1 is sent with the cron secret (manual first run).
 */
import { validateCronAuth } from '../../../src/utils/cron-auth';
import { withCronHealth } from '../../../src/lib/cronHealth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { isChicagoDailySyncWindow } from '../../../src/lib/offerwall/engine/chicagoSchedule.mjs';
import { runMicroTaskSync } from '../../../src/lib/offerwall/engine/sync.mjs';
import { recordCanaryAlerts, recordProviderSyncAlerts, recordSyncStoppedAlert } from '../../../src/lib/offerwall/engine/syncAlerts.mjs';
import { enabledProviders } from '../../../src/lib/offerwall/providers.mjs';
import { runLivePostbackCanary } from '../../../src/lib/offerwall/postbackCanary.mjs';
import { checkLedgerReadable } from '../../../src/lib/offerwall/ledgerReadAlert.mjs';

export const config = { maxDuration: 60 };

async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  let authorized = false;
  try {
    authorized = validateCronAuth(req);
  } catch (error) {
    return res.status(500).json({ success: false, error: error?.message || 'CRON_SECRET not configured' });
  }
  if (!authorized) return res.status(401).json({ success: false, error: 'Unauthorized' });

  const force = String(req.query?.force || '') === '1';
  if (!force && !isChicagoDailySyncWindow()) {
    return res.status(200).json({
      success: true,
      skipped: true,
      reason: 'outside_chicago_4am_window',
    });
  }

  let supabase;
  try {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('cron/micro-task-sync'));
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }

  try {
    await checkLedgerReadable(supabase);
  } catch (error) {
    console.error('[micro-task-sync] the ledger check did not finish:', error?.message || error);
  }

  try {
    const canary = await runLivePostbackCanary(enabledProviders(process.env), process.env);
    let alertsRecorded = true;
    try {
      await recordCanaryAlerts(canary.results);
    } catch (error) {
      // The result is still stored with the sync and shown to operators.
      alertsRecorded = false;
      console.error('[micro-task-sync] postback check alerts were not recorded:', error?.message || error);
    }
    const result = await runMicroTaskSync({ supabase, env: process.env, canary });
    try {
      await recordProviderSyncAlerts(result.providers);
    } catch (error) {
      // Offers were kept, so the sync still succeeded; the lost alert is said.
      alertsRecorded = false;
      console.error('[micro-task-sync] provider alerts were not recorded:', error?.message || error);
    }
    return res.status(200).json({ success: true, ...result, alertsRecorded });
  } catch (error) {
    try {
      await recordSyncStoppedAlert(error?.message || 'sync_failed');
    } catch (alertError) {
      // Cron health still records the failure.
      console.error('[micro-task-sync] the stopped-sync alert was not recorded:', alertError?.message || alertError);
    }
    return res.status(500).json({
      success: false,
      error: error?.message || 'micro_task_sync_failed',
    });
  }
}

export default withCronHealth('micro-task-sync', handler);
