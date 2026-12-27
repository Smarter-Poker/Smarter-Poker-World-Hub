import Stripe from 'stripe';
import { auditOperatorAction } from '../../../src/lib/horses/operatorAudit.js';
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { getServiceSupabase } from '../../../src/lib/apiSupabase.js';
import { applyRateLimit } from '../../../src/lib/apiRateLimit.js';
import { inspectStripeRuntime } from '../../../src/lib/store/stripeRuntimeMode.js';
import { settlePaidVipInvoiceById } from '../../../src/lib/store/vipPromoAwards.mjs';

const INVOICE_ID_RE = /^in_[A-Za-z0-9]+$/;

async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Authorization, Cookie');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).end();
  }
  if (req.adminSecondFactor?.kind !== 'mfa' || !req.adminSecondFactor.userId) {
    return res.status(403).json({ error: 'Admin Verification Required' });
  }
  if (!applyRateLimit(req, res, { max: 10, windowMs: 60000, scope: 'vip-settle-invoice' })) return;

  const invoiceId = typeof req.body?.invoice_id === 'string' ? req.body.invoice_id.trim() : '';
  if (!INVOICE_ID_RE.test(invoiceId)) {
    return res.status(400).json({ error: 'Invalid Invoice ID' });
  }
  const runtime = inspectStripeRuntime(process.env, { requirePublishable: false });
  if (!runtime.ready) return res.status(503).json({ error: 'Billing Unavailable' });

  try {
    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
      apiVersion: '2023-10-16',
      timeout: 10000,
      maxNetworkRetries: 0,
      telemetry: false,
    });
    const db = getServiceSupabase();
    const result = await settlePaidVipInvoiceById({ supabase: db, stripe, invoiceId });
    const audit = await auditOperatorAction({ db, user: { id: req.adminSecondFactor.userId } }, req, {
      action: 'vip.settle_invoice',
      targetType: 'vip_operations',
      details: {
        mode: runtime.keyMode,
        ok: result.ok,
        kind: result.kind,
        status: result.status,
      },
    });
    if (!audit?.ok) {
      return res.status(503).json({ error: 'Access Log Unavailable', code: 'audit_unavailable' });
    }
    return res.status(result.ok ? 200 : 409).json({
      success: result.ok,
      kind: result.kind,
      status: result.status,
      diamonds: result.diamonds,
      chips: result.chips,
      alertsResolved: result.alertsResolved,
    });
  } catch (err) {
    return res.status(502).json({
      success: false,
      error: err?.vipFreezeDeferred
        ? 'Settlement Deferred During Platform Freeze'
        : 'Unable To Settle VIP Invoice',
    });
  }
}

export default withAdminSecondFactor(handler, { secondFactor: 'all' });
