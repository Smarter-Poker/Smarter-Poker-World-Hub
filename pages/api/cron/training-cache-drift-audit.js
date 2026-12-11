/**
 * Authenticated Training Cache Drift Audit endpoint.
 *
 * - Default mode (GET/POST): runs public.fn_training_cache_run_drift_audit().
 *   When healthy (0 findings), emits an explicit `resolved` heartbeat for any
 *   still-open OpenClawOperationalAlert on this job so incidents clear
 *   immediately instead of lingering until the next scheduled cycle.
 * - Read-only verify-clear mode (`?mode=verify-clear` or header
 *   `x-audit-mode: verify-clear`, same CRON_SECRET Bearer auth): reads the
 *   latest public.training_cache_audit_runs row without mutating the cache
 *   and emits the `resolved` heartbeat if healthy.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { handleTrainingCacheDriftAudit } from '../../../src/lib/training/driftAuditCron.mjs';

export const config = { maxDuration: 30 };

function getSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required');
  }
  return createClient(url, key);
}

export default async function handler(req, res) {
  return handleTrainingCacheDriftAudit(req, res, {
    cronSecret: process.env.CRON_SECRET,
    getSupabase,
  });
}
