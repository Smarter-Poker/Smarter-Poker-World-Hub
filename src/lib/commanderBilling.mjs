/**
 * CLUB COMMANDER BILLING - the Stripe side, run by this project because it
 * holds the platform's Stripe account. Commander asks through
 * /api/internal/commander-billing with a relay ticket (src/lib/relayTicket.js);
 * Stripe's answers about Commander subscriptions come back through the store
 * webhook, which hands them to Commander (forwardCommanderBillingEvent).
 *
 * Prices live in commanderPlans.mjs. The opening $1 months are a coupon worth
 * (price - $1) on each of the plan's first introMonths invoices: one for
 * Charity and Club, three for Home Game (owner decision, 2026-12-30).
 *
 * Every Stripe object is found by a stable key before it is created, so
 * ensuring the catalog twice never makes a second product, price or coupon.
 * A price change is a NEW lookup key (the amount is part of it); Stripe
 * prices are immutable and an old subscriber keeps the price they signed up at.
 */
import { COMMANDER_PLANS, FIRST_MONTH_CENTS } from './commanderPlans.mjs';

export { COMMANDER_PLANS, FIRST_MONTH_CENTS };
export const COMMANDER_APP = 'club_commander';
export const COMMANDER_MEMBER_PLAN_APP = 'club_commander_member_plan';
const COMMANDER_ORIGIN = 'https://commander.smarter.poker';

export function priceLookupKey(tier) {
    const plan = COMMANDER_PLANS[tier];
    return plan ? `commander_${tier}_monthly_${plan.cents}` : null;
}

export function firstMonthCouponId(tier) {
    const plan = COMMANDER_PLANS[tier];
    if (!plan) return null;
    const span = plan.introMonths > 1 ? `${plan.introMonths}-months` : 'month';
    return `commander-first-${span}-${tier.replace(/_/g, '-')}-${plan.cents - FIRST_MONTH_CENTS}`;
}

let _stripe = null;
/** The Stripe client, loaded on first use. null when no key is configured. */
export async function getStripe(env = process.env) {
    if (!env.STRIPE_SECRET_KEY) return null;
    if (!_stripe) {
        const { default: Stripe } = await import('stripe');
        _stripe = new Stripe(env.STRIPE_SECRET_KEY, { apiVersion: '2023-10-16', timeout: 15000, maxNetworkRetries: 2, telemetry: false });
    }
    return _stripe;
}

/** The plan's monthly price, created on first use. Returns the Stripe price id. */
export async function ensurePlanPrice(stripe, tier) {
    const plan = COMMANDER_PLANS[tier];
    if (!plan) throw new Error(`unknown plan ${tier}`);
    const lookupKey = priceLookupKey(tier);
    const found = await stripe.prices.list({ lookup_keys: [lookupKey], active: true, limit: 1 });
    if (found.data[0]) return found.data[0].id;

    const productId = `commander_${tier}`;
    let product = null;
    try {
        product = await stripe.products.retrieve(productId);
    } catch (err) {
        if (err?.statusCode !== 404 && err?.code !== 'resource_missing') throw err;
    }
    if (!product) {
        product = await stripe.products.create({
            id: productId,
            name: `Club Commander - ${plan.name}`,
            metadata: { app: COMMANDER_APP, tier },
        }, { idempotencyKey: `commander-product-${tier}` });
    } else if (!product.active) {
        await stripe.products.update(productId, { active: true });
    }
    const price = await stripe.prices.create({
        product: productId,
        currency: 'usd',
        unit_amount: plan.cents,
        recurring: { interval: 'month' },
        lookup_key: lookupKey,
        nickname: `${plan.name} $${plan.cents / 100}/month`,
        metadata: { app: COMMANDER_APP, tier },
    }, { idempotencyKey: `commander-price-${lookupKey}` });
    return price.id;
}

/** The coupon that makes the plan's opening months $1 each. Returns its id. */
export async function ensureFirstMonthCoupon(stripe, tier) {
    const plan = COMMANDER_PLANS[tier];
    const id = firstMonthCouponId(tier);
    try {
        const c = await stripe.coupons.retrieve(id);
        if (c && c.valid !== false) return c.id;
    } catch (err) {
        if (err?.statusCode !== 404 && err?.code !== 'resource_missing') throw err;
    }
    const c = await stripe.coupons.create({
        id,
        name: plan.introMonths > 1 ? `First ${plan.introMonths} Months $1` : 'First Month $1',
        amount_off: plan.cents - FIRST_MONTH_CENTS,
        currency: 'usd',
        ...(plan.introMonths > 1 ? { duration: 'repeating', duration_in_months: plan.introMonths } : { duration: 'once' }),
        metadata: { app: COMMANDER_APP, tier },
    });
    return c.id;
}

/** A billing portal set up for Commander (update card, invoices, cancel at period end). */
export async function ensurePortalConfiguration(stripe) {
    const list = await stripe.billingPortal.configurations.list({ active: true, limit: 100 });
    const mine = list.data.find((c) => c.metadata?.app === COMMANDER_APP);
    if (mine) return mine.id;
    const conf = await stripe.billingPortal.configurations.create({
        business_profile: { headline: 'Club Commander Billing' },
        features: {
            payment_method_update: { enabled: true },
            invoice_history: { enabled: true },
            subscription_cancel: { enabled: true, mode: 'at_period_end' },
        },
        default_return_url: `${COMMANDER_ORIGIN}/commander/settings?billing=1`,
        metadata: { app: COMMANDER_APP },
    });
    return conf.id;
}

const ID = {
    customer: /^cus_[A-Za-z0-9]{6,64}$/,
    session: /^cs_(live|test)_[A-Za-z0-9]{10,200}$/,
    uuid: /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
};
const ALLOWED_RETURN_HOSTS = new Set(['smarter.poker', 'commander.smarter.poker']);

function sanitizeReturnUrl(raw, { requireSessionPlaceholder = false } = {}) {
    const text = typeof raw === 'string' ? raw.trim() : '';
    if (!text || text.length > 1024) return null;
    if (requireSessionPlaceholder && !text.includes('{CHECKOUT_SESSION_ID}')) return null;
    const probe = text.replace(/\{CHECKOUT_SESSION_ID\}/g, 'cs_test_placeholder');
    try {
        const parsed = new URL(probe);
        if (parsed.protocol !== 'https:') return null;
        if (!ALLOWED_RETURN_HOSTS.has(parsed.hostname)) return null;
        if (parsed.username || parsed.password) return null;
        return text;
    } catch {
        return null;
    }
}

/**
 * Start a Stripe Checkout for one room's plan.
 * @param {{venueId:number, tier:string, email?:string, customerId?:string, firstMonth?:boolean, successUrl?:string, cancelUrl?:string}} input
 */
export async function createCommanderCheckout(stripe, input) {
    const tier = String(input?.tier || '');
    const venueId = Number(input?.venueId);
    if (!COMMANDER_PLANS[tier]) return { error: 'Unknown Plan' };
    if (!Number.isInteger(venueId) || venueId <= 0) return { error: 'Room Required' };
    const price = await ensurePlanPrice(stripe, tier);
    const meta = { app: COMMANDER_APP, venue_id: String(venueId), tier };
    const params = {
        mode: 'subscription',
        line_items: [{ price, quantity: 1 }],
        client_reference_id: String(venueId),
        metadata: meta,
        subscription_data: { metadata: meta },
        // A new home game host goes back to the listing they came to make.
        success_url: sanitizeReturnUrl(input.successUrl) || `${COMMANDER_ORIGIN}/commander/settings?billing=1&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: sanitizeReturnUrl(input.cancelUrl) || `${COMMANDER_ORIGIN}/commander/settings?billing=canceled`,
        billing_address_collection: 'auto',
    };
    if (input.firstMonth !== false) params.discounts = [{ coupon: await ensureFirstMonthCoupon(stripe, tier) }];
    if (input.customerId && ID.customer.test(input.customerId)) params.customer = input.customerId;
    else if (input.email && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(input.email)) params.customer_email = String(input.email).trim();
    const session = await stripe.checkout.sessions.create(params);
    return { url: session.url, id: session.id };
}

/** What happened to a Checkout Session, in the shape Commander stores. */
export async function readCommanderCheckout(stripe, sessionId) {
    if (!ID.session.test(String(sessionId || ''))) return { error: 'Bad Session' };
    const s = await stripe.checkout.sessions.retrieve(sessionId, { expand: ['subscription'] });
    if (s?.metadata?.app !== COMMANDER_APP) return { error: 'Not A Commander Session' };
    const sub = s.subscription && typeof s.subscription === 'object' ? s.subscription : null;
    return {
        venue_id: Number(s.metadata.venue_id),
        tier: s.metadata.tier,
        session_status: s.status,
        payment_status: s.payment_status,
        customer_id: typeof s.customer === 'string' ? s.customer : s.customer?.id || null,
        email: s.customer_details?.email || s.customer_email || null,
        subscription: sub ? summarizeSubscription(sub) : null,
    };
}

export function summarizeSubscription(sub) {
    const item = sub?.items?.data?.[0];
    const periodEnd = sub?.current_period_end || item?.current_period_end || null;
    return {
        id: sub.id,
        status: sub.status,
        tier: sub.metadata?.tier || null,
        venue_id: sub.metadata?.venue_id ? Number(sub.metadata.venue_id) : null,
        customer_id: typeof sub.customer === 'string' ? sub.customer : sub.customer?.id || null,
        cents: item?.price?.unit_amount ?? null,
        current_period_end: periodEnd ? new Date(periodEnd * 1000).toISOString() : null,
        cancel_at_period_end: sub.cancel_at_period_end === true,
        canceled_at: sub.canceled_at ? new Date(sub.canceled_at * 1000).toISOString() : null,
    };
}

export async function createCommanderPortal(stripe, customerId) {
    if (!ID.customer.test(String(customerId || ''))) return { error: 'No Billing Account Yet' };
    const configuration = await ensurePortalConfiguration(stripe);
    const portal = await stripe.billingPortal.sessions.create({
        customer: customerId,
        configuration,
        return_url: `${COMMANDER_ORIGIN}/commander/settings?billing=1`,
    });
    return { url: portal.url };
}

/**
 * Start a one-time Stripe Checkout Session for a player's club membership
 * renewal or prorated upgrade, priced by Commander's authoritative quote RPC.
 */
export async function createMemberPlanCheckout(stripe, input) {
    const venueId = Number(input?.venueId);
    const memberId = String(input?.memberId || '').trim();
    const planId = String(input?.planId || '').trim();
    const operationId = String(input?.operationId || '').trim();
    const planName = String(input?.planName || '').trim().slice(0, 120);
    const venueName = String(input?.venueName || '').trim().slice(0, 120);
    const amountCents = Number(input?.amountCents);
    const promoCode = typeof input?.promoCode === 'string' ? input.promoCode.trim().slice(0, 40) : '';
    const applyCredit = input?.applyCredit === true;

    if (!Number.isInteger(venueId) || venueId <= 0) return { error: 'Room Required' };
    if (!ID.uuid.test(memberId)) return { error: 'Member Required' };
    if (!ID.uuid.test(planId)) return { error: 'Plan Required' };
    if (!ID.uuid.test(operationId)) return { error: 'Operation Required' };
    if (!planName) return { error: 'Plan Name Required' };
    if (!Number.isInteger(amountCents) || amountCents < 50 || amountCents > 5_000_000) {
        return { error: 'Invalid Checkout Amount' };
    }

    const defaultSuccess = `${COMMANDER_ORIGIN}/commander/rewards/${venueId}?checkout_session_id={CHECKOUT_SESSION_ID}`;
    const defaultCancel = `${COMMANDER_ORIGIN}/commander/rewards/${venueId}?checkout=canceled`;
    const successUrl = input?.successUrl
        ? sanitizeReturnUrl(input.successUrl, { requireSessionPlaceholder: true })
        : defaultSuccess;
    const cancelUrl = input?.cancelUrl
        ? sanitizeReturnUrl(input.cancelUrl, { requireSessionPlaceholder: false })
        : defaultCancel;
    if (!successUrl || !cancelUrl) return { error: 'Invalid Return URL' };

    const meta = {
        app: COMMANDER_MEMBER_PLAN_APP,
        venue_id: String(venueId),
        member_id: memberId,
        plan_id: planId,
        plan_name: planName,
        amount_cents: String(amountCents),
        promo_code: promoCode,
        apply_credit: applyCredit ? 'true' : 'false',
        operation_id: operationId,
    };

    const params = {
        mode: 'payment',
        line_items: [{
            quantity: 1,
            price_data: {
                currency: 'usd',
                unit_amount: amountCents,
                product_data: {
                    name: venueName ? `${venueName} - ${planName}` : planName,
                    metadata: {
                        app: COMMANDER_MEMBER_PLAN_APP,
                        venue_id: String(venueId),
                        plan_id: planId,
                    },
                },
            },
        }],
        client_reference_id: `${venueId}:${memberId}`,
        metadata: meta,
        payment_intent_data: { metadata: meta },
        success_url: successUrl,
        cancel_url: cancelUrl,
        billing_address_collection: 'auto',
    };
    if (input?.email && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(String(input.email).trim())) {
        params.customer_email = String(input.email).trim();
    }
    const session = await stripe.checkout.sessions.create(params, {
        idempotencyKey: `commander-member-plan-${operationId}`,
    });
    return { url: session.url, id: session.id };
}

/** Read a player membership Checkout Session and verify its Commander metadata. */
export async function readMemberPlanCheckout(stripe, sessionId) {
    if (!ID.session.test(String(sessionId || ''))) return { error: 'Bad Session' };
    const s = await stripe.checkout.sessions.retrieve(sessionId);
    if (s?.metadata?.app !== COMMANDER_MEMBER_PLAN_APP) return { error: 'Not A Member Plan Session' };
    return {
        id: s.id,
        venue_id: Number(s.metadata.venue_id),
        member_id: s.metadata.member_id || null,
        plan_id: s.metadata.plan_id || null,
        plan_name: s.metadata.plan_name || null,
        amount_cents: Number(s.metadata.amount_cents),
        amount_total_cents: s.amount_total ?? null,
        currency: s.currency || 'usd',
        promo_code: s.metadata.promo_code || null,
        apply_credit: s.metadata.apply_credit === 'true',
        operation_id: s.metadata.operation_id || null,
        session_status: s.status,
        payment_status: s.payment_status,
        payment_intent_id: typeof s.payment_intent === 'string' ? s.payment_intent : s.payment_intent?.id || null,
        email: s.customer_details?.email || s.customer_email || null,
    };
}

/**
 * Is this Stripe event about a Club Commander subscription? Returns the
 * metadata that says so, or null. Checkout sessions and subscriptions carry it
 * directly; invoices carry it on their subscription's details.
 */
export function commanderEventMetadata(event) {
    const o = event?.data?.object;
    if (!o || typeof o !== 'object') return null;
    const candidates = [
        o.metadata,
        o.subscription_details?.metadata,
        o.parent?.subscription_details?.metadata,
        o.lines?.data?.[0]?.metadata,
    ];
    for (const m of candidates) {
        if (m && (m.app === COMMANDER_APP || m.app === COMMANDER_MEMBER_PLAN_APP)) return m;
    }
    return null;
}

/**
 * A refund or dispute of a Commander payment, or null. Stripe does not copy a
 * subscription's metadata onto its charges, so these events looked like store
 * events and failed on every delivery. The charge's own invoice says whose
 * subscription was paid; a member plan carries its metadata on the charge.
 * The returned event is the same event with that answer attached.
 */
export async function commanderReversalEvent(stripe, event) {
    const type = String(event?.type || '');
    if (type !== 'charge.refunded' && !type.startsWith('charge.dispute.')) return null;
    const object = event?.data?.object;
    const chargeId = type === 'charge.refunded'
        ? object?.id
        : (typeof object?.charge === 'string' ? object.charge : object?.charge?.id);
    if (!chargeId) return null;
    const charge = await stripe.charges.retrieve(chargeId, { expand: ['invoice'] });
    if (charge?.id !== chargeId) throw new Error('Stripe returned a different charge');
    const invoice = charge.invoice && typeof charge.invoice === 'object' ? charge.invoice : null;
    const metadata = [charge.metadata, invoice?.subscription_details?.metadata,
        invoice?.lines?.data?.[0]?.metadata]
        .find((m) => m && (m.app === COMMANDER_APP || m.app === COMMANDER_MEMBER_PLAN_APP));
    if (!metadata) return null;
    const idOf = (v) => (typeof v === 'string' ? v : v?.id || null);
    return {
        ...event,
        commander: {
            metadata,
            reversal: {
                kind: type === 'charge.refunded' ? 'refund' : 'dispute',
                charge_id: charge.id,
                payment_intent_id: idOf(charge.payment_intent),
                invoice_id: idOf(charge.invoice),
                subscription_id: idOf(invoice?.subscription),
                customer_id: idOf(charge.customer),
                currency: charge.currency || null,
                amount_cents: charge.amount ?? null,
                amount_refunded_cents: charge.amount_refunded ?? null,
                dispute_id: type === 'charge.refunded' ? null : object.id || null,
                dispute_status: type === 'charge.refunded' ? null : object.status || null,
            },
        },
    };
}

/** The part of an event Commander needs, never the whole object. */
export function commanderEventSummary(event) {
    const o = event.data.object;
    const meta = event.commander?.metadata || commanderEventMetadata(event) || {};
    const base = {
        event_id: event.id,
        type: event.type,
        app: meta.app || COMMANDER_APP,
        venue_id: meta.venue_id ? Number(meta.venue_id) : null,
        tier: meta.tier || null,
    };
    if (meta.app === COMMANDER_MEMBER_PLAN_APP) {
        base.member_plan = {
            member_id: meta.member_id || null,
            plan_id: meta.plan_id || null,
            plan_name: meta.plan_name || null,
            amount_cents: meta.amount_cents ? Number(meta.amount_cents) : null,
            promo_code: meta.promo_code || null,
            apply_credit: meta.apply_credit === 'true',
            operation_id: meta.operation_id || null,
        };
    }
    if (event.commander?.reversal) return { ...base, reversal: event.commander.reversal };
    const idOf = (v) => (typeof v === 'string' ? v : v?.id || null);
    if (o.object === 'subscription') return { ...base, subscription: summarizeSubscription(o) };
    if (o.object === 'invoice') {
        return {
            ...base,
            invoice: {
                id: o.id,
                subscription_id: idOf(o.subscription)
                    || idOf(o.parent?.subscription_details?.subscription)
                    || idOf(o.subscription_details?.subscription),
                customer_id: idOf(o.customer),
                amount_paid_cents: o.amount_paid ?? null,
                status: o.status || null,
                paid_at: o.status_transitions?.paid_at ? new Date(o.status_transitions.paid_at * 1000).toISOString() : null,
                next_attempt: o.next_payment_attempt ? new Date(o.next_payment_attempt * 1000).toISOString() : null,
            },
        };
    }
    if (o.object === 'checkout.session') {
        return {
            ...base,
            session: {
                id: o.id,
                status: o.status,
                payment_status: o.payment_status,
                amount_total_cents: o.amount_total ?? null,
                currency: o.currency || null,
                customer_id: idOf(o.customer),
                subscription_id: idOf(o.subscription),
                payment_intent_id: idOf(o.payment_intent),
                email: o.customer_details?.email || null,
            },
        };
    }
    return base;
}

const DEFAULT_EVENT_URL = `${COMMANDER_ORIGIN}/api/internal/billing-event`;

/**
 * Hand a Commander billing event to Commander. Throws when Commander does not
 * confirm, so the webhook answers 5xx and Stripe delivers the event again.
 */
export async function forwardCommanderBillingEvent(event, { env = process.env, fetchImpl = fetch, mint } = {}) {
    if (!env.SUPABASE_JWT_SECRET) throw new Error('commander billing relay: SUPABASE_JWT_SECRET not configured');
    const payload = JSON.stringify(commanderEventSummary(event));
    const res = await fetchImpl(env.COMMANDER_BILLING_EVENT_URL || DEFAULT_EVENT_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-relay-ticket': mint(env.SUPABASE_JWT_SECRET, payload) },
        body: JSON.stringify({ payload }),
        signal: AbortSignal.timeout(15000),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || body?.ok !== true) {
        throw new Error(`commander billing relay: ${res.status} ${String(body?.error || '').slice(0, 160)}`);
    }
    return body;
}
