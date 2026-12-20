import Stripe from 'stripe';
import { getServiceSupabase } from '../../../src/lib/apiSupabase.js';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { applyRateLimit, applyDurableRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { setPrivateCommerceResponse } from '../../../src/lib/store/privateCommerceResponse';
import { inspectStripeRuntime } from '../../../src/lib/store/stripeRuntimeMode';
import { checkCurrentVipRewards } from '../../../src/lib/store/checkCurrentVipRewards.mjs';

// Manage only. No billing identifiers or wallet amounts are accepted from the member.
export default async function handler(req, res) {
  setPrivateCommerceResponse(res);
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.write)) return;
  if (!/^Bearer \S+$/i.test(req.headers.authorization || '')) {
    return res.status(401).json({ success: false, error: 'Sign in to verify VIP rewards' });
  }
  try {
    const db = getServiceSupabase();
    const { user, error } = await getServerUserWithFallback(req, db);
    if (error || !user?.id) return res.status(401).json({ success: false, error: 'Sign in again' });
    if (req.body?.action !== 'check_current_rewards' || req.body.accountId !== user.id ||
        Object.keys(req.body).length !== 2) {
      return res.status(400).json({ success: false, error: 'Check the current account and try again' });
    }
    if (!await applyDurableRateLimit(db, res, {
      key: 'store:check-vip-rewards:' + user.id, max: 6, windowSeconds: 60,
    })) return;
    if (!inspectStripeRuntime(process.env, { requirePublishable: false, requireWebhook: true }).ready) {
      return res.status(503).json({ success: false, error: 'Verification unavailable' });
    }
    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
      apiVersion: '2023-10-16', timeout: 4000, maxNetworkRetries: 0, telemetry: false,
    });
    const result = await checkCurrentVipRewards(db, stripe, user.id);
    return res.status(200).json({ success: true, accountId: user.id, ...result });
  } catch {
    // A database timeout may follow a committed award. The same invoice can be checked again.
    return res.status(503).json({ success: false, error: 'Unable to confirm VIP rewards. Do not pay again.' });
  }
}
