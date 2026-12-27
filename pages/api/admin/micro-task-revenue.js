/**
 * GET /api/admin/micro-task-revenue
 * Per partner and per offer: revenue, Diamonds, holds, reversals, margin,
 * and profit per active player. Optional ?month=YYYY-MM.
 */
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { readAllOrNull } from '../../../src/lib/offerwall/ownerOpsRead.mjs';

const LEDGER_OWNER_SELECT = 'id,provider,transaction_id,reference_id,kind,status,payout_usd,diamonds,unrecovered_diamonds,awarded_consolation:raw_payload->>awardedConsolation,raw_payload,user_id,created_at';
const ACTIVITY_OWNER_SELECT = 'id,user_id,provider,offer_id,title,event,diamonds,transaction_id,created_at';
import { buildOwnerRevenueDashboard } from '../../../src/lib/offerwall/ownerRevenueDashboard.mjs';
import { monthBounds } from '../../../src/lib/offerwall/monthlyReconciliation.mjs';

async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.read)) return;

  let supabase;
  try {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('admin/micro-task-revenue'));
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }

  const month = req.query?.month ? String(req.query.month) : null;
  if (month && !monthBounds(month)) {
    return res.status(400).json({ error: 'month must be YYYY-MM' });
  }

  const [ledgerRows, activityRows, offers] = await Promise.all([
    readAllOrNull(() => supabase.from('offerwall_ledger').select(LEDGER_OWNER_SELECT).order('created_at').order('id')),
    readAllOrNull(() => supabase.from('offerwall_user_activity').select(ACTIVITY_OWNER_SELECT).order('created_at').order('id')),
    readAllOrNull(() => supabase.from('micro_task_offers').select('id,provider,offer_id,title').order('id')),
  ]);
  res.setHeader('Cache-Control', 'private, no-store');
  if (ledgerRows === null || activityRows === null) {
    return res.status(503).json({ error: 'Revenue Could Not Be Read', dashboard: null });
  }
  return res.status(200).json(buildOwnerRevenueDashboard({
    ledgerRows,
    activityRows,
    offers: offers || [],
    month,
    now: Date.now(),
  }));
}

export default withAdminSecondFactor(handler);
