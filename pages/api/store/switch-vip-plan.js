import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
/**
 * SWITCH VIP PLAN — monthly <-> yearly, prorated.
 * POST /api/store/switch-vip-plan   body: { plan: 'monthly' | 'yearly' }
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * WHY THIS EXISTS
 * ═══════════════════════════════════════════════════════════════════════════
 * The VIP FAQ has promised a prorated credit on upgrade for as long as the
 * page has existed, and there was no route behind it: issue #771 item 6 found
 * that `stripe.subscriptions.update` appeared exactly once in this repo, in
 * cancel-vip.js, and `proration_behavior` appeared nowhere at all. Switching
 * was manual — meaning it did not happen, and a member who wanted to upgrade
 * had to cancel and re-subscribe, losing their remaining paid time.
 *
 * Dan 2026-08-27 ruled: "BUILD IN THIS FUNCTIONALITY."
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * HOW THE PRORATION WORKS, AND WHY IT IS `create_prorations`
 * ═══════════════════════════════════════════════════════════════════════════
 * A monthly/yearly interval change can reset the billing anchor and
 * immediately collect the new price after credits. Keep proration, reject
 * incomplete payment, and never override a concurrent cancellation.
 * Only an explicit, same-tier resume may remove a scheduled cancellation.
 *
 * WHAT THIS ROUTE DOES NOT DO
 * ═══════════════════════════════════════════════════════════════════════════
 * It does not write `profiles.is_vip`, `vip_tier` or `vip_expires_at`, and it
 * does not touch the local `vip_subscriptions` tier. THE WEBHOOK OWNS THAT.
 * `customer.subscription.updated` already fires on a plan change and already
 * writes all of it (pages/api/store/webhooks/stripe.js). Writing it here as
 * well would create a second writer racing the first — the exact defect shape
 * this estate has paid for repeatedly. This route changes Stripe and lets the
 * webhook change us.
 *
 * The only local write is an audit row, which is not authoritative state.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import Stripe from 'stripe';
import { verifiedRenewalInvoices } from '../../../src/lib/store/vipMemberBilling.mjs';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { vipStripePriceMismatch } from '../../../src/lib/store/vipStripePrice.mjs';
import {
    VIP_INTRO_PLAN_SWITCH_LOCKED_MESSAGE,
    isVipIntroSubscription,
    vipFullPriceRenewalDecision,
} from '../../../src/lib/store/vipIntroOffer.mjs';
import { isVipComebackSubscription } from '../../../src/lib/store/vipComebackOffer.mjs';
const {
    inspectStripeRuntime,
    isProductionRuntime,
} = require('../../../src/lib/store/stripeRuntimeMode');

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!url || !key) throw new Error('VIP plan switching database is not configured');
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

const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;
const SWITCHABLE_SUBSCRIPTION_STATUSES = new Set(['active', 'trialing']);

/**
 * Kept in step with VIP_SUBSCRIPTION_PLANS in create-checkout-session.js.
 * Same amounts, same env vars, same reasoning: the price is resolved SERVER
 * SIDE from a plan key, never read from the request body, so a client can ask
 * to switch plans but can never name a price.
 */
const VIP_PLANS = {
    monthly: {
        tier: 'monthly',
        envVar: 'STRIPE_VIP_MONTHLY_PRICE_ID',
        unitAmount: 2000,
        interval: 'month',
        label: 'Smarter.Poker VIP - Monthly',
    },
    yearly: {
        tier: 'yearly',
        envVar: 'STRIPE_VIP_YEARLY_PRICE_ID',
        unitAmount: 20000,
        interval: 'year',
        label: 'Smarter.Poker VIP - Yearly',
    },
};

function stripeObjectId(value) {
    if (typeof value === 'string') return value;
    return typeof value?.id === 'string' ? value.id : null;
}

/**
 * Verify the complete provider-owned recurring offer before trusting it for
 * either an idempotent replay or a completed plan switch. Subscription
 * metadata establishes VIP/user authority; the customer id establishes
 * billing ownership; and the item/Price shape establishes exactly what the
 * member is paying for.
 */
function validateLiveVipSubscription(subscription, {
    expectedCancelAtPeriodEnd = null,
    expectedCustomerId,
    expectedPriceId = null,
    expectedSubscriptionId,
    expectedTier = null,
    requireActivePrice = false,
    userId,
}) {
    if (stripeObjectId(subscription) !== expectedSubscriptionId) {
        return { valid: false, reason: 'wrong_subscription' };
    }
    if (!SWITCHABLE_SUBSCRIPTION_STATUSES.has(String(subscription?.status || '').toLowerCase())) {
        return { valid: false, reason: 'wrong_status' };
    }
    if (stripeObjectId(subscription?.customer) !== expectedCustomerId) {
        return { valid: false, reason: 'wrong_customer' };
    }

    const metadata = subscription?.metadata || {};
    const tier = String(metadata.vip_tier || '').trim().toLowerCase();
    if (metadata.type !== 'subscription'
        || String(metadata.user_id || '').trim() !== userId
        || String(metadata.venue_id || '').trim()
        || !VIP_PLANS[tier]
        || (expectedTier && tier !== expectedTier)) {
        return { valid: false, reason: 'wrong_authority' };
    }

    const items = Array.isArray(subscription?.items?.data) ? subscription.items.data : [];
    if (items.length !== 1) return { valid: false, reason: 'wrong_item_count' };
    const item = items[0];
    const price = item?.price;
    const plan = VIP_PLANS[tier];
    const priceTier = String(price?.metadata?.sp_vip_tier || '').trim().toLowerCase();
    if (!item?.id
        || Number(item.quantity) !== 1
        || !price
        || !stripeObjectId(price)
        || typeof price.active !== 'boolean'
        || (requireActivePrice && price.active !== true)
        || price.type !== 'recurring'
        || String(price.currency || '').toLowerCase() !== 'usd'
        || price.billing_scheme !== 'per_unit'
        || price.transform_quantity != null
        || !Number.isSafeInteger(Number(price.unit_amount))
        || Number(price.unit_amount) !== plan.unitAmount
        || price.recurring?.interval !== plan.interval
        || Number(price.recurring?.interval_count) !== 1
        || price.recurring?.usage_type !== 'licensed'
        || !stripeObjectId(price.product)
        || (priceTier && priceTier !== tier)
        || (expectedPriceId && stripeObjectId(price) !== expectedPriceId)) {
        return { valid: false, reason: 'wrong_offer' };
    }
    if (typeof subscription.cancel_at_period_end !== 'boolean') {
        return { valid: false, reason: 'wrong_cancellation_state' };
    }
    if (expectedCancelAtPeriodEnd !== null
        && (subscription.cancel_at_period_end !== expectedCancelAtPeriodEnd
            || (!expectedCancelAtPeriodEnd && subscription.cancel_at != null))) {
        return { valid: false, reason: 'cancellation_not_confirmed' };
    }

    return { valid: true, item, plan, tier };
}

function sendReconciliationPending(res) {
    return res.status(503).json({
        success: false,
        retryable: true,
        reconciliationPending: true,
        code: 'VIP_PLAN_SWITCH_RECONCILIATION_PENDING',
        error: 'Your Billing Plan Update Could Not Be Confirmed. Retry This Same Request Before Starting Another Change.',
    });
}

export default async function handler(req, res) {
    let providerMutationAttempted = false;
    try {
        res.setHeader('Cache-Control', 'private, no-store, max-age=0');
        res.setHeader('Vary', 'Authorization');
        if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
            if (!applyRateLimit(req, res, LIMITS.write)) return;
        }
        if (req.method !== 'POST') {
            return res.status(405).json({ success: false, error: 'Method not allowed' });
        }

        // ── Auth: identity comes from the JWT, never the body ──
        const token = req.headers.authorization?.replace('Bearer ', '');
        if (!token) return res.status(401).json({ success: false, error: 'Auth required' });
        const { user, error: authErr } = await getServerUserWithFallback(req, getSupabase());
        if (authErr || !user) return res.status(401).json({ success: false, error: 'Invalid token' });
        const userId = user.id;

        const clientKey = req.headers['x-idempotency-key'];
        if (typeof clientKey !== 'string' || !IDEMPOTENCY_KEY_PATTERN.test(clientKey.trim())) {
            return res.status(400).json({ success: false, error: 'A valid X-Idempotency-Key header is required' });
        }
        const normalizedClientKey = clientKey.trim();

        const body = req.body || {};
        if (JSON.stringify(body).length > 512) {
            return res.status(413).json({ success: false, error: 'Request body too large' });
        }
        const resume = body.resume === true;
        const unknownFields = Object.keys(body).filter((key) => key !== 'plan' && !(key === 'resume' && resume));
        if (unknownFields.length) {
            return res.status(400).json({ success: false, error: `Unknown fields: ${unknownFields.join(', ')}` });
        }
        const requested = String(body.plan || '').toLowerCase();
        const target = VIP_PLANS[requested];
        if (!Object.hasOwn(VIP_PLANS, requested)) {
            return res.status(400).json({
                success: false,
                error: 'Choose either the monthly or the yearly plan',
            });
        }

        const stripeRuntime = inspectStripeRuntime(process.env, {
            requirePublishable: false,
            requireWebhook: isProductionRuntime(process.env),
        });
        if (!stripe || !stripeRuntime.ready) {
            // Never claim a plan changed while billing is untouched.
            console.warn('[switch-vip-plan] Stripe runtime is unavailable for subscription mutation');
            return res.status(503).json({
                success: false,
                error: 'Payment system unavailable. Please try again later or contact support.',
            });
        }

        // ── 1. The member's live subscription ──
        const { data: sub, error: subErr } = await getSupabase()
            .from('vip_subscriptions')
            .select('stripe_subscription_id, status, tier')
            .eq('user_id', userId)
            .in('status', ['active', 'trialing'])
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();

        if (subErr) {
            console.warn('[switch-vip-plan] vip_subscriptions read failed:', subErr.message);
            return res.status(500).json({ success: false, error: 'Could not read your subscription' });
        }
        if (!sub || !sub.stripe_subscription_id) {
            return res.status(404).json({
                success: false,
                error: 'No active VIP subscription to switch. Start a subscription first.',
            });
        }
        // A diamond-bought VIP has no Stripe subscription to reprice — the
        // placeholder id ('diamond_<uid>_<ts>') is not a Stripe object, and
        // handing it to the API would 404 in a way that reads as our bug.
        if (String(sub.stripe_subscription_id).startsWith('diamond_')) {
            return res.status(400).json({
                success: false,
                error: 'Your VIP was bought with diamonds, so there is no billing plan to switch. It runs to its end date.',
            });
        }
        // ── 2. Establish the authoritative billing owner. The local ledger
        //       identifies the subscription, but it does not prove that the
        //       Stripe customer on that object belongs to this account.
        const { data: profile, error: profileError } = await getSupabase()
            .from('profiles')
            .select('stripe_customer_id')
            .eq('id', userId)
            .maybeSingle();
        if (profileError || !profile?.stripe_customer_id) {
            if (profileError) {
                console.warn('[switch-vip-plan] profile ownership read failed:', profileError.message);
            }
            return res.status(503).json({
                success: false,
                retryable: true,
                code: 'VIP_SUBSCRIPTION_OWNERSHIP_UNAVAILABLE',
                error: 'Your Billing Ownership Could Not Be Verified. Please Try Again.',
            });
        }

        // ── 3. Read and validate Stripe before any tier/idempotency decision.
        //       A stale local tier can neither suppress a needed switch nor
        //       turn a malformed provider object into a successful replay.
        let live;
        try {
            live = await stripe.subscriptions.retrieve(sub.stripe_subscription_id);
        } catch (retrieveError) {
            console.warn('[switch-vip-plan] subscription read failed:', retrieveError?.message || retrieveError);
            return res.status(503).json({
                success: false,
                retryable: true,
                code: 'VIP_SUBSCRIPTION_VERIFICATION_UNAVAILABLE',
                error: 'Your Live Billing Plan Could Not Be Verified. Please Try Again.',
            });
        }
        const liveValidation = validateLiveVipSubscription(live, {
            expectedCustomerId: profile.stripe_customer_id,
            expectedSubscriptionId: sub.stripe_subscription_id,
            userId,
        });
        if (!liveValidation.valid) {
            console.warn(
                '[switch-vip-plan] live subscription failed verification:',
                sub.stripe_subscription_id,
                liveValidation.reason
            );
            const ownershipMismatch = liveValidation.reason === 'wrong_customer';
            return res.status(409).json({
                success: false,
                code: ownershipMismatch
                    ? 'VIP_SUBSCRIPTION_OWNERSHIP_MISMATCH'
                    : 'VIP_SUBSCRIPTION_CONTRACT_MISMATCH',
                error: ownershipMismatch
                    ? 'This Billing Subscription Does Not Belong To Your Account.'
                    : 'Your Live VIP Subscription Does Not Match A Supported Billing Plan.',
            });
        }
        const { item, tier: currentTier } = liveValidation;
        const currentInterval = item.price?.recurring?.interval;
        const expectedEnd = req.headers['x-vip-period-end'];
        if ((expectedEnd && Date.parse(expectedEnd) !== live.current_period_end * 1000)
            || (live.cancel_at && !live.cancel_at_period_end)
            || (live.cancel_at_period_end && !resume)
            || (resume && currentTier !== target.tier)) {
            return res.status(409).json({
                success: false,
                code: 'VIP_BILLING_STATE_CHANGED',
                error: 'Your Billing Details Changed. Refresh Membership Before Confirming Again.',
            });
        }
        if (currentInterval === target.interval
            && currentTier === target.tier
            && live.cancel_at_period_end === false) {
            return res.status(200).json({
                success: true,
                idempotent: true,
                tier: target.tier,
                status: live.status,
                nextInvoiceTotalCents: null,
                nextInvoiceDate: null,
                message: `You Are Already On The ${target.tier === 'yearly' ? 'Yearly' : 'Monthly'} Plan.`,
            });
        }

        if (resume) {
            // No price swap, proration, or discount reset on a same-tier resume.
            providerMutationAttempted = true;
            const resumed = await stripe.subscriptions.update(sub.stripe_subscription_id, {
                cancel_at_period_end: false,
            }, { idempotencyKey: `vip-resume:${userId}:${normalizedClientKey}` });
            const verified = validateLiveVipSubscription(resumed, {
                expectedCancelAtPeriodEnd: false,
                expectedCustomerId: profile.stripe_customer_id,
                expectedSubscriptionId: sub.stripe_subscription_id,
                expectedTier: currentTier,
                expectedPriceId: item.price.id,
                userId,
            });
            if (!verified.valid || resumed.current_period_end !== live.current_period_end) {
                return sendReconciliationPending(res);
            }
            return res.status(200).json({
                success: true, tier: currentTier, status: resumed.status,
                message: 'Automatic Renewal Has Been Restored On Your Current Plan.',
            });
        }

        // ── 3b. A subscription opened on the $1 first month may not change
        //        plan until Stripe shows one full-price invoice paid. The
        //        one-time coupon is gone after the first invoice, so a
        //        proration would credit "unused time" at the $20 price for a
        //        month that cost $1 (see vipIntroOffer.mjs). Read from Stripe,
        //        never inferred; an unreadable history is unknown, not open.
        //        A comeback-price subscription ($10 first month) is the same
        //        case and follows the same rule.
        if (isVipIntroSubscription(live) || isVipComebackSubscription(live)) {
            let paidInvoices = null;
            try {
                paidInvoices = await stripe.invoices.list({
                    subscription: sub.stripe_subscription_id,
                    status: 'paid',
                    limit: 100,
                    expand: ['data.charge', 'data.payment_intent.latest_charge'],
                });
                paidInvoices = verifiedRenewalInvoices(paidInvoices, profile.stripe_customer_id);
            } catch (invoiceError) {
                console.warn('[switch-vip-plan] invoice history read failed:', invoiceError?.message || invoiceError);
                paidInvoices = null;
            }
            const switchDecision = vipFullPriceRenewalDecision(live, paidInvoices);
            if (switchDecision === 'locked') {
                return res.status(409).json({
                    success: false,
                    code: 'VIP_INTRO_PLAN_SWITCH_LOCKED',
                    error: VIP_INTRO_PLAN_SWITCH_LOCKED_MESSAGE,
                });
            }
            if (switchDecision !== 'open') {
                return res.status(503).json({
                    success: false,
                    retryable: true,
                    code: 'VIP_SUBSCRIPTION_VERIFICATION_UNAVAILABLE',
                    error: 'Your Billing History Could Not Be Verified. Please Try Again.',
                });
            }
        }

        // ── 4. The new price: a managed price object if one is configured,
        //       otherwise an inline one built from server constants. Same
        //       fallback create-checkout-session.js uses, and for the same
        //       reason: neither VIP price id has ever been set in any
        //       environment, and refusing the switch over a missing env var
        //       would reproduce the outage that fallback was written to end.
        const configuredPriceId = process.env[target.envVar];
        if (configuredPriceId) {
            let configuredPrice;
            try {
                configuredPrice = await stripe.prices.retrieve(configuredPriceId);
            } catch (priceError) {
                console.warn('[switch-vip-plan] configured price could not be read:', priceError?.message || priceError);
                return res.status(503).json({
                    success: false,
                    error: 'The Selected VIP Billing Plan Is Not Available Right Now.',
                });
            }
            const priceMismatch = vipStripePriceMismatch(configuredPrice, target);
            if (priceMismatch) {
                console.warn('[switch-vip-plan] configured price failed verification:', priceMismatch);
                return res.status(503).json({
                    success: false,
                    error: 'The Selected VIP Billing Plan Is Not Available Right Now.',
                });
            }
        }
        const productId = stripeObjectId(item.price?.product);
        const priceField = configuredPriceId
            ? { price: configuredPriceId }
            : {
                price_data: {
                    currency: 'usd',
                    product: productId,
                    unit_amount: target.unitAmount,
                    recurring: { interval: target.interval },
                },
            };

        // ── 5. Switch, prorated. A provider timeout after request dispatch is
        //       ambiguous: the same idempotency key is the only safe retry.
        let updated;
        providerMutationAttempted = true;
        try {
            updated = await stripe.subscriptions.update(sub.stripe_subscription_id, {
                items: [{ id: item.id, ...priceField }],
                proration_behavior: 'create_prorations',
                payment_behavior: 'error_if_incomplete',
                metadata: {
                    ...(live.metadata || {}),
                    type: 'subscription',
                    user_id: userId,
                    vip_tier: target.tier,
                    plan_switched_from: currentTier,
                    plan_switch_request_id: normalizedClientKey,
                },
            }, { idempotencyKey: `vip-switch:${userId}:${normalizedClientKey}` });
        } catch (updateError) {
            try { reportApiError(updateError, req); } catch (_reportError) { /* provider result remains ambiguous */ }
            if (updateError?.statusCode === 402) {
                return res.status(402).json({
                    success: false,
                    code: 'VIP_SWITCH_PAYMENT_REQUIRED',
                    error: 'Your Payment Was Not Completed. Update Your Card Before Trying Again.',
                });
            }
            console.warn('[switch-vip-plan] update result is ambiguous:', updateError?.message || updateError);
            return sendReconciliationPending(res);
        }

        const updatedValidation = validateLiveVipSubscription(updated, {
            expectedCancelAtPeriodEnd: false,
            expectedCustomerId: profile.stripe_customer_id,
            expectedPriceId: configuredPriceId || null,
            expectedSubscriptionId: sub.stripe_subscription_id,
            expectedTier: target.tier,
            requireActivePrice: true,
            userId,
        });
        if (!updatedValidation.valid) {
            console.warn(
                '[switch-vip-plan] updated subscription failed verification:',
                sub.stripe_subscription_id,
                updatedValidation.reason
            );
            return sendReconciliationPending(res);
        }

        // ── 6. Tell the member what actually happens, in their terms ──
        //       The upcoming invoice is the truth about the credit. If it
        //       cannot be read the switch has still happened, so this must
        //       never fail the request.
        let nextInvoiceTotalCents = null;
        let nextInvoiceDate = null;
        try {
            const upcoming = await stripe.invoices.createPreview({
                customer: profile.stripe_customer_id,
                subscription: sub.stripe_subscription_id,
            });
            if (stripeObjectId(upcoming?.customer) !== profile.stripe_customer_id
                || stripeObjectId(upcoming?.subscription) !== sub.stripe_subscription_id
                || upcoming.currency !== 'usd') throw new Error('Mismatched Invoice Preview');
            nextInvoiceTotalCents = Number.isSafeInteger(upcoming.amount_due) ? upcoming.amount_due : null;
            nextInvoiceDate = upcoming?.next_payment_attempt
                ? new Date(upcoming.next_payment_attempt * 1000).toISOString()
                : null;
        } catch (invErr) {
            nextInvoiceTotalCents = null;
            nextInvoiceDate = null;
            console.warn('[switch-vip-plan] upcoming invoice unreadable:', invErr?.message || invErr);
        }

        // ── 7. Audit only. The WEBHOOK owns is_vip / vip_tier /
        //       vip_expires_at and the vip_subscriptions tier — see the header.
        try {
            const { error: auditError } = await getSupabase().from('vip_plan_switches').insert({
                user_id: userId,
                stripe_subscription_id: sub.stripe_subscription_id,
                from_tier: currentTier,
                to_tier: target.tier,
                proration_behavior: 'create_prorations',
                next_invoice_total_cents: nextInvoiceTotalCents,
            });
            if (auditError) {
                console.warn('[switch-vip-plan] audit insert failed:', auditError.message);
            }
        } catch (auditErr) {
            // An audit row is not worth failing a completed billing change.
            const auditFailure = auditErr?.message || auditErr;
            console.warn('[switch-vip-plan] audit insert failed:', auditFailure);
        }

        return res.status(200).json({
            success: true,
            tier: target.tier,
            status: updated?.status || live.status,
            currentPeriodEnd: Number.isSafeInteger(updated.current_period_end)
                ? new Date(updated.current_period_end * 1000).toISOString() : null,
            nextInvoiceTotalCents,
            nextInvoiceDate,
            message:
                target.tier === 'yearly'
                    ? 'Your Plan Is Now Yearly. Check Billing History For The Charge And Any Credits.'
                    : 'Your Plan Is Now Monthly. Check Billing History For The Charge And Any Credits.',
        });
    } catch (err) {
        try {
            reportApiError(err, req);
        } catch (_e) {
            const reportFailure = _e?.message || _e;
            console.warn('[App] Handled exception:', reportFailure);
        }
        console.warn('[switch-vip-plan] error:', err?.message || err);
        if (!res.headersSent) {
            if (providerMutationAttempted) return sendReconciliationPending(res);
            return res.status(500).json({
                success: false,
                retryable: true,
                error: 'Your Billing Plan Could Not Be Switched. Please Try Again.',
            });
        }
    }
}
