/**
 * GET /api/admin/micro-task-books-export
 * CSV books export for PIQ Training Inc. ?period=month&month=YYYY-MM
 * or ?period=year&year=YYYY. Optional ?provider=.
 */
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { LEDGER_OWNER_SELECT, readAllOrNull } from '../../../src/lib/offerwall/ownerOpsRead.mjs';
import { chicagoMonth } from '../../../src/lib/offerwall/monthlyReconciliation.mjs';
import { booksExportCsv, booksExportFilename, buildBooksExport } from '../../../src/lib/offerwall/booksExport.mjs';

async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.read)) return;

  let supabase;
  try {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('admin/micro-task-books-export'));
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }

  const period = String(req.query?.period || 'month') === 'year' ? 'year' : 'month';
  const month = String(req.query?.month || chicagoMonth(Date.now()));
  const year = String(req.query?.year || chicagoMonth(Date.now()).slice(0, 4));
  const provider = req.query?.provider ? String(req.query.provider) : null;
  const ledgerRows = await readAllOrNull(() => supabase.from('offerwall_ledger').select(LEDGER_OWNER_SELECT).order('created_at').order('id'));
  if (ledgerRows === null) {
    return res.status(503).json({ error: 'The Payment Ledger Could Not Be Read' });
  }
  const report = buildBooksExport({ ledgerRows, period, month, year, provider });
  if (report.error) return res.status(400).json({ error: report.error });

  if (String(req.query?.format || '') === 'json') {
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(200).json(report);
  }
  const csv = booksExportCsv(report);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${booksExportFilename(report)}"`);
  return res.status(200).send(csv);
}

export default withAdminSecondFactor(handler);
