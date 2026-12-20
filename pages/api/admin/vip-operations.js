import Stripe from 'stripe';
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
  if (!validVipLookup(query)) return res.status(400).json({ error: 'Invalid Search' });
  const runtime = inspectStripeRuntime(process.env, { requirePublishable: false });
  if (!runtime.ready) return res.status(503).json({ error: 'Billing Unavailable' });
  try {
    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
      apiVersion: '2023-10-16', timeout: 8000, maxNetworkRetries: 0, telemetry: false
    });
    const report = await loadVipOperations({ db: getServiceSupabase(), stripe, query });
    return res.status(200).json({ ...report, mode: runtime.keyMode });
  } catch {
    return res.status(502).json({ error: 'Unable To Verify VIP Records' });
  }
}

export default withAdminSecondFactor(handler, { secondFactor: 'all' });
