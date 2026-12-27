/**
 * GET /api/admin/micro-task-fraud-queue
 * Owner review queue of Micro Task credits held for fraud review, plus the
 * latest recorded decisions.
 */
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { FRAUD_ACTION } from '../../../src/lib/offerwall/fraudPolicy.mjs';

async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.read)) return;

  let supabase;
  try {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('admin/micro-task-fraud-queue'));
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }

  const [holds, decisions] = await Promise.all([
    supabase
      .from('offerwall_ledger')
      .select('id, user_id, provider, transaction_id, diamonds, payout_usd, status, fraud_flags, raw_payload, created_at, release_at')
      .eq('status', 'held')
      .order('created_at', { ascending: false })
      .limit(200),
    supabase
      .from('abuse_logs')
      .select('id, user_id, severity, fingerprint, ip_address, details, resolved, created_at')
      .eq('action', FRAUD_ACTION.MICRO_TASK)
      .order('created_at', { ascending: false })
      .limit(200),
  ]);
  if (holds.error || decisions.error) {
    return res.status(500).json({ ok: false, error: 'Fraud Queue Could Not Be Read' });
  }

  const queue = (holds.data || []).filter((row) => String(row?.raw_payload?.fraudHold || '') === 'true');
  res.setHeader('Cache-Control', 'private, no-store');
  return res.status(200).json({
    ok: true,
    holds: queue,
    decisions: decisions.data || [],
  });
}

export default withAdminSecondFactor(handler);
