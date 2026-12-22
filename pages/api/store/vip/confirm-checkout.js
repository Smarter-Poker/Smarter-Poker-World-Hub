import Stripe from 'stripe';
import { exactVipSession } from '../../../../src/lib/store/vipCheckoutRecovery.mjs';
import { isPlatformFreezeVipDeferral } from '../../../../src/lib/store/vipPromoAwards.mjs';
import { getServerUserWithFallback } from '../../../../src/lib/serverAuth';
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';
import { confirmVerifiedVipCheckoutSession } from '../webhooks/stripe';
const { inspectStripeRuntime } = require('../../../../src/lib/store/stripeRuntimeMode');

const CHECKOUT_SESSION_ID_RE = /^cs_(?:test|live)_[A-Za-z0-9]{6,255}$/;

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error('VIP checkout confirmation database is not configured');
    _supabase = createClient(url, key);
  }
  return _supabase;
}

const stripe = process.env.STRIPE_SECRET_KEY
  ? new Stripe(process.env.STRIPE_SECRET_KEY, {
      apiVersion: '2023-10-16',
      timeout: 15000,
      maxNetworkRetries: 2,
      telemetry: false,
    })
  : null;

export default async function handler(req, res) {
  try {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('Vary', 'Authorization');

    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }
    if (!applyRateLimit(req, res, LIMITS.write)) return;
    if (!/^Bearer \S+$/i.test(req.headers.authorization || '')) {
      return res.status(401).json({ success: false, error: 'Sign in to confirm this VIP checkout' });
    }

    const { user, error: authError } = await getServerUserWithFallback(req, getSupabase());
    if (authError || !user?.id) {
      return res.status(401).json({ success: false, error: 'Sign in to confirm this VIP checkout' });
    }

    const rawSessionId = typeof req.body?.sessionId === 'string'
      ? req.body.sessionId.trim()
      : typeof req.query?.session_id === 'string'
        ? req.query.session_id.trim()
        : '';
    if (!CHECKOUT_SESSION_ID_RE.test(rawSessionId)) {
      return res.status(400).json({ success: false, error: 'Invalid checkout reference' });
    }

    const stripeRuntime = inspectStripeRuntime(process.env, { requirePublishable: false });
    if (!stripe || !stripeRuntime.ready) {
      return res.status(503).json({ success: false, error: 'VIP checkout confirmation is temporarily unavailable' });
    }

    const session = await stripe.checkout.sessions.retrieve(rawSessionId);
    if (!session || session.id !== rawSessionId || session.metadata?.user_id !== user.id) {
      return res.status(404).json({ success: false, error: 'Checkout reference not found' });
    }
    if (session.mode !== 'subscription' || session.metadata?.type !== 'subscription') {
      return res.status(400).json({
        success: false,
        reason: 'not_vip_subscription_session',
        error: 'Checkout session is not a VIP subscription purchase',
      });
    }
    if (!exactVipSession(session, rawSessionId, user.id, stripeRuntime.keyMode)) {
      return res.status(404).json({ success: false, error: 'Checkout reference not found' });
    }

    const result = await confirmVerifiedVipCheckoutSession({
      sessionId: rawSessionId,
      userId: user.id,
      prefetchedSession: session,
    });
    if (!result?.found) {
      return res.status(404).json({ success: false, error: 'Checkout reference not found' });
    }
    if (!result.confirmed) {
      return res.status(202).json({
        success: true,
        accountId: user.id,
        reason: result.status === 'pending' ? 'payment_not_settled' : 'projection_pending',
        ...result,
      });
    }

    return res.status(200).json({
      success: true,
      accountId: user.id,
      ...result,
    });
  } catch (err) {
    if (isPlatformFreezeVipDeferral(err)) {
      res.setHeader('Retry-After', '120');
      return res.status(503).json({
        success: false,
        deferred: true,
        status: 'frozen',
        error: 'VIP reward issuance is temporarily paused for scheduled maintenance. Your payment is recorded and will activate automatically.',
      });
    }
    try {
      reportApiError(err, req);
    } catch (_reportErr) {
      console.warn('[vip-confirm-checkout] telemetry report error:', _reportErr?.message || _reportErr);
    }
    console.warn('[vip-confirm-checkout] failed:', err?.message || err);
    return res.status(500).json({
      success: false,
      error: 'Could not confirm VIP checkout right now. Automatic confirmation will continue.',
    });
  }
}
