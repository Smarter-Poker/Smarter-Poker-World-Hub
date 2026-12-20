// Read only. Run with provider-injected configuration. No player queries,
// checkout creation, webhook edits, secret output or environment-file reads.
import Stripe from 'stripe';
import runtime from '../src/lib/store/stripeRuntimeMode.js';
import { WEBHOOK_URL, missingEvents } from '../pages/api/store/webhooks/stripe-ensure.js';
import { VIP_INTRO_OFFER, readVipIntroOfferSwitch, vipIntroCouponMismatch } from '../src/lib/store/vipIntroOffer.mjs';
import { VIP_COMEBACK_OFFER, readVipComebackOfferSwitch, vipComebackCouponMismatch } from '../src/lib/store/vipComebackOffer.mjs';
import { vipStripePriceMismatch } from '../src/lib/store/vipStripePrice.mjs';

export async function verifyVipBilling(env, stripe) {
  const config = runtime.inspectStripeRuntime(env, { requireWebhook: true });
  if (!config.ready || readVipIntroOfferSwitch(env) !== 'on') return { ready: false, reason: 'configuration' };
  const live = config.keyMode === 'live';
  const url = live ? WEBHOOK_URL : env.VIP_TEST_WEBHOOK_URL;
  if (!live && (!url || !/^https:\/\//.test(url) || new URL(url).hostname === new URL(WEBHOOK_URL).hostname))
    return { ready: false, reason: 'test_endpoint' };
  const list = await stripe.webhookEndpoints.list({ limit: 100 });
  const matches = list.data.filter(endpoint => endpoint.url === url && endpoint.status === 'enabled');
  if (list.has_more !== false || matches.length !== 1 || matches[0].livemode !== live)
    return { ready: false, reason: 'webhook_identity' };
  const missing = missingEvents(matches[0].enabled_events);
  if (missing.length) return { ready: false, reason: 'missing_events', missing };

  const prices = {};
  for (const [tier, interval, unitAmount] of [['monthly','month',2000], ['yearly','year',20000]]) {
    const id = env['STRIPE_VIP_' + tier.toUpperCase() + '_PRICE_ID'];
    if (!id) { prices[tier] = 'inline'; continue; }
    const price = await stripe.prices.retrieve(id);
    if (price.id !== id || price.livemode !== live || vipStripePriceMismatch(price, { tier, interval, unitAmount }))
      return { ready: false, reason: tier + '_price' };
    prices[tier] = 'verified';
  }
  const intro = await stripe.coupons.retrieve(VIP_INTRO_OFFER.couponId);
  if (intro.livemode !== live || vipIntroCouponMismatch(intro)) return { ready: false, reason: 'intro_coupon' };
  let comeback = readVipComebackOfferSwitch(env);
  if (comeback === 'unknown') return { ready: false, reason: 'comeback_switch' };
  if (comeback === 'on') {
    try {
      const coupon = await stripe.coupons.retrieve(VIP_COMEBACK_OFFER.couponId);
      if (coupon.livemode !== live || vipComebackCouponMismatch(coupon))
        return { ready: false, reason: 'comeback_coupon' };
      comeback = 'verified';
    } catch (error) {
      // Only checkout can provision this on first use. Report the gap.
      if (error.code !== 'resource_missing' || error.statusCode !== 404) throw error;
      comeback = 'unprovisioned';
    }
  }
  return { ready: true, mode: config.keyMode, prices, comeback };
}

if (import.meta.main) {
  try {
    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, { maxNetworkRetries: 0, timeout: 10000, telemetry: false });
    const result = await verifyVipBilling(process.env, stripe);
    console.log(JSON.stringify(result));
    if (!result.ready) process.exitCode = 1;
  } catch {
    console.error('VIP provider verification unavailable');
    process.exitCode = 1;
  }
}
