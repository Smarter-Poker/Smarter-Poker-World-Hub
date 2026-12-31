/**
 * POST /api/internal/commander-billing - Club Commander's door to Stripe.
 *
 * This project holds the platform's Stripe account; Club Commander does not.
 * Commander asks here with a relay ticket signed by SUPABASE_JWT_SECRET over
 * the purpose and the exact body (src/lib/relayTicket.js), the same way it
 * sends email through /api/internal/commander-email. Nothing here trusts the
 * browser: Commander checks the staff member's role before it asks.
 *
 * Body: { payload: '<json>' } where the JSON is one of
 *   { action: 'checkout', venue_id, tier, email?, customer_id?, first_month?,
 *     success_url?, cancel_url? }   (our own hosts only)
 *       -> { ok, url, id }   a Stripe Checkout page for the plan
 *   { action: 'session', session_id }
 *       -> { ok, session }   what happened to a Checkout Session
 *   { action: 'portal', customer_id }
 *       -> { ok, url }       Stripe's billing page (card, invoices, cancel)
 *   { action: 'catalog' }
 *       -> { ok, prices }    makes sure the three plans exist, returns ids
 * Prices live in src/lib/commanderBilling.mjs.
 */
import { verifyRelayTicket, RELAY_PURPOSE_BILLING } from '../../../src/lib/relayTicket.js';
import {
    COMMANDER_PLANS, getStripe, ensurePlanPrice, ensureFirstMonthCoupon,
    createCommanderCheckout, readCommanderCheckout, createCommanderPortal,
    createMemberPlanCheckout, readMemberPlanCheckout,
} from '../../../src/lib/commanderBilling.mjs';

export const config = { maxDuration: 30 };

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        return res.status(405).json({ ok: false, error: 'Method not allowed' });
    }
    const secret = process.env.SUPABASE_JWT_SECRET;
    if (!secret) return res.status(503).json({ ok: false, error: 'Relay secret is not configured' });
    const payload = typeof req.body?.payload === 'string' ? req.body.payload : '';
    const ticket = verifyRelayTicket(req.headers['x-relay-ticket'], secret, RELAY_PURPOSE_BILLING, payload);
    if (!payload || !ticket.ok) return res.status(401).json({ ok: false, error: 'Unauthorized' });

    let msg;
    try { msg = JSON.parse(payload); } catch { return res.status(400).json({ ok: false, error: 'Bad Payload' }); }
    const stripe = await getStripe();
    if (!stripe) return res.status(503).json({ ok: false, error: 'Payments Are Not Configured' });

    try {
        switch (msg?.action) {
            case 'checkout': {
                const out = await createCommanderCheckout(stripe, {
                    venueId: msg.venue_id, tier: msg.tier, email: msg.email, customerId: msg.customer_id, firstMonth: msg.first_month !== false,
                    successUrl: msg.success_url, cancelUrl: msg.cancel_url,
                });
                if (out.error) return res.status(400).json({ ok: false, error: out.error });
                return res.status(200).json({ ok: true, url: out.url, id: out.id });
            }
            case 'session': {
                const out = await readCommanderCheckout(stripe, msg.session_id);
                if (out.error) return res.status(400).json({ ok: false, error: out.error });
                return res.status(200).json({ ok: true, session: out });
            }
            case 'portal': {
                const out = await createCommanderPortal(stripe, msg.customer_id);
                if (out.error) return res.status(400).json({ ok: false, error: out.error });
                return res.status(200).json({ ok: true, url: out.url });
            }
            case 'catalog': {
                const prices = {};
                for (const tier of Object.keys(COMMANDER_PLANS)) {
                    prices[tier] = { price: await ensurePlanPrice(stripe, tier), first_month_coupon: await ensureFirstMonthCoupon(stripe, tier) };
                }
                return res.status(200).json({ ok: true, prices });
            }
            case 'member_plan_checkout': {
                const out = await createMemberPlanCheckout(stripe, {
                    venueId: msg.venue_id,
                    venueName: msg.venue_name,
                    memberId: msg.member_id,
                    planId: msg.plan_id,
                    planName: msg.plan_name,
                    amountCents: msg.amount_cents,
                    promoCode: msg.promo_code,
                    applyCredit: msg.apply_credit === true,
                    operationId: msg.operation_id,
                    email: msg.email,
                    successUrl: msg.success_url,
                    cancelUrl: msg.cancel_url,
                });
                if (out.error) return res.status(400).json({ ok: false, error: out.error });
                return res.status(200).json({ ok: true, url: out.url, id: out.id });
            }
            case 'member_plan_session': {
                const out = await readMemberPlanCheckout(stripe, msg.session_id);
                if (out.error) return res.status(400).json({ ok: false, error: out.error });
                return res.status(200).json({ ok: true, session: out });
            }
            default:
                return res.status(400).json({ ok: false, error: 'Unknown Action' });
        }
    } catch (err) {
        console.warn('[commander-billing]', msg?.action, err?.type || '', String(err?.message || err).slice(0, 300));
        return res.status(502).json({ ok: false, error: 'Stripe Refused The Request' });
    }
}
