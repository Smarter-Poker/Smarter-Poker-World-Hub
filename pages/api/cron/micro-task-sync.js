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
import { recordOperationalAlerts, alertEventKey } from '../../../src/lib/operationalAlerts.mjs';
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
    const result = await runMicroTaskSync({ supabase, env: process.env });
    const failed = (result.providers || []).filter((item) => item.ok === false);
    if (failed.length) {
      try {
        await recordOperationalAlerts(failed.map((item) => ({
          source: 'micro-task-engine',
          event_key: alertEventKey({ provider: item.id, day: new Date().toISOString().slice(0, 10) }),
          alertname: 'MicroTaskProviderSyncFailed',
          status: 'firing',
          severity: 'warning',
          payload: {
            provider: item.id,
            error: item.error,
            keptLastGood: true,
          },
        })));
      } catch (_) {
        // Catalog keep-last-good is the primary safeguard.
      }
    }
    return res.status(200).json({ success: true, ...result });
  } catch (error) {
    try {
      await recordOperationalAlerts([{
        source: 'micro-task-engine',
        event_key: alertEventKey({ job: 'micro-task-sync', day: new Date().toISOString().slice(0, 10) }),
        alertname: 'MicroTaskSyncFailed',
        status: 'firing',
        severity: 'error',
        payload: { error: error?.message || 'sync_failed' },
      }]);
    } catch (_) {
      // Cron health still records the failure.
    }
    return res.status(500).json({
      success: false,
      error: error?.message || 'micro_task_sync_failed',
    });
  }
}

export default withCronHealth('micro-task-sync', handler);
