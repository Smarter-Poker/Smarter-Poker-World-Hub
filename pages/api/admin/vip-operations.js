import Stripe from 'stripe';
import { auditOperatorAction } from '../../../src/lib/horses/operatorAudit.js';
import { vipSummaryCsv } from '../../../src/lib/admin/vipOperationsReview.mjs';
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { getServiceSupabase } from '../../../src/lib/apiSupabase.js';
import { applyRateLimit } from '../../../src/lib/apiRateLimit.js';
import { loadVipOperations, validVipLookup } from '../../../src/lib/admin/vipOperations.mjs';
import { inspectStripeRuntime } from '../../../src/lib/store/stripeRuntimeMode.js';

async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Authorization, Cookie');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).end();
  }
  if (req.adminSecondFactor?.kind !== 'mfa' || !req.adminSecondFactor.userId)
    return res.status(403).json({ error: 'Admin Verification Required' });
  if (!applyRateLimit(req, res, { max: 10, windowMs: 60000, scope: 'vip-operations' })) return;
  const query = req.body?.query;
  const format = req.body?.format ?? 'report';
  if (!validVipLookup(query) || !['report', 'csv'].includes(format) || (format === 'csv' && query)) return res.status(400).json({ error: 'Invalid Search' });
  const runtime = inspectStripeRuntime(process.env, { requirePublishable: false });
  if (!runtime.ready) return res.status(503).json({ error: 'Billing Unavailable' });
  try {
    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
      apiVersion: '2023-10-16', timeout: 8000, maxNetworkRetries: 0, telemetry: false
    });
    const db = getServiceSupabase();
    const report = await loadVipOperations({ db, stripe, query });
    report.mode = runtime.keyMode;
    // Reauthorize exports server-side. No search strings, player references,
    // financial records or raw provider objects belong in the operator log.
    if (format === 'csv' || query.trim()) {
      const audit = await auditOperatorAction({ db, user: { id: req.adminSecondFactor.userId } }, req, {
        action: format === 'csv' ? 'vip.export_summary' : 'vip.lookup',
        targetType: 'vip_operations',
        details: { mode: report.mode, partial: report.capped, matched: Boolean(report.results) },
      });
      if (!audit?.ok) return res.status(503).json({ error: 'Access Log Unavailable', code: 'audit_unavailable' });
    }
    if (format === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="vip-summary.csv"');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.status(200).send(vipSummaryCsv(report));
    }
    return res.status(200).json(report);
  } catch {
    return res.status(502).json({ error: 'Unable To Verify VIP Records' });
  }
}

export default withAdminSecondFactor(handler, { secondFactor: 'all' });
