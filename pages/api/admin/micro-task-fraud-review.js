/**
 * POST /api/admin/micro-task-fraud-review
 * Release or reject one fraud-held Micro Task credit. Release pays through
 * fn_offerwall_review_fraud_hold, which credits once. Reject never takes
 * Diamonds that were not paid, and never invents a partner reversal.
 */
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';

async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.write)) return;

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const ledgerId = String(body.ledgerId || body.id || '').trim();
  const action = String(body.action || '').trim().toLowerCase();
  if (!ledgerId || !['release', 'reject'].includes(action)) {
    return res.status(400).json({ ok: false, error: 'ledgerId and a valid action are required' });
  }

  let supabase;
  try {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('admin/micro-task-fraud-review'));
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }

  const { data, error } = await supabase.rpc('fn_offerwall_review_fraud_hold', {
    p_ledger_id: ledgerId,
    p_action: action,
  });
  if (error || !data?.ok) {
    return res.status(500).json({ ok: false, error: error?.message || data?.status || 'Review Failed' });
  }

  res.setHeader('Cache-Control', 'private, no-store');
  return res.status(200).json(data);
}

export default withAdminSecondFactor(handler);
