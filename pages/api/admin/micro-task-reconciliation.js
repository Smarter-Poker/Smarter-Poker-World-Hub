/**
 * GET/POST /api/admin/micro-task-reconciliation
 * Monthly ledger totals per partner, matched against a statement the owner enters.
 * POST stores the partner's reported total. It never changes the ledger.
 */
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { readAllOrNull } from '../../../src/lib/offerwall/ownerOpsRead.mjs';
import { buildMonthlyReconciliation, chicagoMonth, parseStatementInput } from '../../../src/lib/offerwall/monthlyReconciliation.mjs';

const LEDGER_OWNER_SELECT = 'id,provider,transaction_id,reference_id,kind,status,payout_usd,diamonds,unrecovered_diamonds,awarded_consolation:raw_payload->>awardedConsolation,created_at';
const STATEMENT_OWNER_SELECT = 'id,provider,month,reported_revenue_usd,reported_diamonds,reported_reversals_usd,notes,entered_by,entered_at';

async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, req.method === 'POST' ? LIMITS.write : LIMITS.read)) return;

  let supabase;
  try {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('admin/micro-task-reconciliation'));
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }

  if (req.method === 'POST') {
    const parsed = parseStatementInput(req.body && typeof req.body === 'object' ? req.body : {});
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const enteredBy = req.adminSecondFactor?.userId || null;
    const { data, error } = await supabase
      .from('offerwall_partner_statements')
      .upsert({
        provider: parsed.provider,
        month: parsed.month,
        reported_revenue_usd: parsed.reported_revenue_usd,
        reported_diamonds: parsed.reported_diamonds,
        reported_reversals_usd: parsed.reported_reversals_usd,
        notes: parsed.notes,
        entered_by: enteredBy,
        entered_at: new Date().toISOString(),
      }, { onConflict: 'provider,month' })
      .select(STATEMENT_OWNER_SELECT)
      .maybeSingle();
    if (error) throw error;
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(200).json({ saved: data });
  }

  const month = String(req.query?.month || chicagoMonth(Date.now()));
  const [ledgerRows, statements] = await Promise.all([
    readAllOrNull(() => supabase.from('offerwall_ledger').select(LEDGER_OWNER_SELECT).order('created_at').order('id')),
    readAllOrNull(() => supabase.from('offerwall_partner_statements').select(STATEMENT_OWNER_SELECT).order('month').order('provider')),
  ]);
  res.setHeader('Cache-Control', 'private, no-store');
  if (ledgerRows === null) {
    return res.status(503).json({ error: 'The Payment Ledger Could Not Be Read', report: null });
  }
  const report = buildMonthlyReconciliation({
    ledgerRows,
    statements: statements === null ? [] : statements,
    month,
  });
  return res.status(200).json({
    ...report,
    statementsReadable: statements !== null,
  });
}

export default withAdminSecondFactor(handler);
