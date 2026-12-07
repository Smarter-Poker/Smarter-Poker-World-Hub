/**
 * Club Commander billing through this project's Stripe account.
 * Prices are the owner's (2026-12-07): $49 / $199 / $299 a month, first month $1.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
    COMMANDER_PLANS, FIRST_MONTH_CENTS, priceLookupKey, firstMonthCouponId, ensurePlanPrice, ensureFirstMonthCoupon,
    createCommanderCheckout, readCommanderCheckout, commanderEventMetadata, commanderEventSummary, forwardCommanderBillingEvent,
} from '../src/lib/commanderBilling.mjs';
import { mintRelayTicket, verifyRelayTicket, RELAY_PURPOSE_BILLING, RELAY_PURPOSE_BILLING_EVENT } from '../src/lib/relayTicket.js';
import handler from '../pages/api/internal/commander-billing.js';

function fakeStripe() {
    const calls = [];
    const store = { prices: [], products: {}, coupons: {} };
    const missing = () => Object.assign(new Error('No such'), { statusCode: 404, code: 'resource_missing' });
    return {
        calls, store,
        prices: {
            list: async ({ lookup_keys }) => ({ data: store.prices.filter((p) => lookup_keys.includes(p.lookup_key)) }),
            create: async (p) => { calls.push(['price', p]); const price = { id: `price_${store.prices.length + 1}`, ...p }; store.prices.push(price); return price; },
        },
        products: {
            retrieve: async (id) => { if (!store.products[id]) throw missing(); return store.products[id]; },
            create: async (p) => { calls.push(['product', p]); store.products[p.id] = { ...p, active: true }; return store.products[p.id]; },
            update: async () => ({}),
        },
        coupons: {
            retrieve: async (id) => { if (!store.coupons[id]) throw missing(); return store.coupons[id]; },
            create: async (c) => { calls.push(['coupon', c]); store.coupons[c.id] = { ...c, valid: true }; return store.coupons[c.id]; },
        },
        checkout: { sessions: {
            create: async (p) => { calls.push(['session', p]); return { id: 'cs_test_abcdefghijk', url: 'https://checkout.stripe.com/c/pay/cs_test_abcdefghijk' }; },
            retrieve: async () => ({
                metadata: { app: 'club_commander', venue_id: '42', tier: 'club' }, status: 'complete', payment_status: 'paid', customer: 'cus_ABC123',
                customer_details: { email: 'o@r.co' },
                subscription: { id: 'sub_1', status: 'active', metadata: { tier: 'club', venue_id: '42' }, customer: 'cus_ABC123', items: { data: [{ price: { unit_amount: 29900 } }] }, current_period_end: 1800000000, cancel_at_period_end: false },
            }),
        } },
    };
}

test('the owner prices: $49 / $199 / $299 a month and a $1 first month', () => {
    assert.deepEqual(Object.fromEntries(Object.entries(COMMANDER_PLANS).map(([k, v]) => [k, v.cents])), { home_game: 4900, charity: 19900, club: 29900 });
    assert.equal(FIRST_MONTH_CENTS, 100);
    assert.equal(priceLookupKey('club'), 'commander_club_monthly_29900');
    assert.equal(firstMonthCouponId('home_game'), 'commander-first-month-home-game-4800');
});

test('the catalog is created once and found after that', async () => {
    const s = fakeStripe();
    const a = await ensurePlanPrice(s, 'charity');
    const b = await ensurePlanPrice(s, 'charity');
    assert.equal(a, b);
    assert.equal(s.calls.filter(([k]) => k === 'price').length, 1);
    const price = s.calls.find(([k]) => k === 'price')[1];
    assert.equal(price.unit_amount, 19900);
    assert.deepEqual(price.recurring, { interval: 'month' });
    await ensureFirstMonthCoupon(s, 'charity');
    await ensureFirstMonthCoupon(s, 'charity');
    const coupons = s.calls.filter(([k]) => k === 'coupon');
    assert.equal(coupons.length, 1);
    assert.equal(coupons[0][1].amount_off, 19800);
    assert.equal(coupons[0][1].duration, 'once');
});

test('checkout: subscription mode, the $1 coupon, room tagged on session and subscription', async () => {
    const s = fakeStripe();
    const out = await createCommanderCheckout(s, { venueId: 42, tier: 'home_game', email: 'owner@room.com' });
    assert.equal(out.url.startsWith('https://checkout.stripe.com/'), true);
    const p = s.calls.find(([k]) => k === 'session')[1];
    assert.equal(p.mode, 'subscription');
    assert.deepEqual(p.discounts, [{ coupon: 'commander-first-month-home-game-4800' }]);
    assert.deepEqual(p.metadata, { app: 'club_commander', venue_id: '42', tier: 'home_game' });
    assert.deepEqual(p.subscription_data.metadata, p.metadata);
    assert.equal(p.customer_email, 'owner@room.com');
    assert.match(p.success_url, /^https:\/\/commander\.smarter\.poker\/commander\/settings\/billing\?session_id=\{CHECKOUT_SESSION_ID\}$/);
    const again = fakeStripe();
    await createCommanderCheckout(again, { venueId: 42, tier: 'club', customerId: 'cus_ABC123', firstMonth: false });
    const q = again.calls.find(([k]) => k === 'session')[1];
    assert.equal(q.discounts, undefined);
    assert.equal(q.customer, 'cus_ABC123');
    assert.equal((await createCommanderCheckout(s, { venueId: 42, tier: 'gold' })).error, 'Unknown Plan');
    assert.equal((await createCommanderCheckout(s, { venueId: 'x', tier: 'club' })).error, 'Room Required');
});

test('reading a finished checkout gives Commander what it stores', async () => {
    const out = await readCommanderCheckout(fakeStripe(), 'cs_test_abcdefghijk');
    assert.equal(out.venue_id, 42);
    assert.equal(out.subscription.status, 'active');
    assert.equal(out.subscription.cents, 29900);
    assert.equal((await readCommanderCheckout(fakeStripe(), 'nope')).error, 'Bad Session');
});

test('only Commander events are recognised, including invoices', () => {
    assert.equal(commanderEventMetadata({ data: { object: { metadata: { app: 'club_commander' } } } }).app, 'club_commander');
    assert.equal(commanderEventMetadata({ data: { object: { object: 'invoice', subscription_details: { metadata: { app: 'club_commander', venue_id: '7' } } } } }).venue_id, '7');
    assert.equal(commanderEventMetadata({ data: { object: { metadata: { tier: 'vip_monthly' } } } }), null);
    assert.equal(commanderEventMetadata({ data: { object: { metadata: {} } } }), null);
    const sum = commanderEventSummary({ id: 'evt_1', type: 'invoice.payment_failed', data: { object: { object: 'invoice', id: 'in_1', subscription: 'sub_1', customer: 'cus_ABC123', amount_paid: 0, status: 'open', subscription_details: { metadata: { app: 'club_commander', venue_id: '7', tier: 'club' } } } } });
    assert.deepEqual([sum.venue_id, sum.tier, sum.invoice.subscription_id], [7, 'club', 'sub_1']);
});

test('the hand-over is signed and a refusal throws so Stripe retries', async () => {
    let seen;
    const ok = await forwardCommanderBillingEvent({ id: 'evt_1', type: 'customer.subscription.updated', data: { object: { object: 'subscription', id: 'sub_1', status: 'active', metadata: { app: 'club_commander', venue_id: '7', tier: 'club' }, items: { data: [] } } } }, {
        env: { SUPABASE_JWT_SECRET: 's' },
        mint: (secret, payload) => mintRelayTicket(secret, RELAY_PURPOSE_BILLING_EVENT, payload),
        fetchImpl: async (url, init) => { seen = { url, init }; return { ok: true, status: 200, json: async () => ({ ok: true }) }; },
    });
    assert.equal(ok.ok, true);
    assert.equal(seen.url, 'https://commander.smarter.poker/api/internal/billing-event');
    const body = JSON.parse(seen.init.body);
    assert.equal(verifyRelayTicket(seen.init.headers['x-relay-ticket'], 's', RELAY_PURPOSE_BILLING_EVENT, body.payload).ok, true);
    await assert.rejects(forwardCommanderBillingEvent({ id: 'evt_2', type: 'x', data: { object: { metadata: { app: 'club_commander' } } } }, {
        env: { SUPABASE_JWT_SECRET: 's' }, mint: () => 'x', fetchImpl: async () => ({ ok: false, status: 500, json: async () => ({ ok: false }) }),
    }));
});

test('the billing route refuses anything unsigned or signed for another purpose', async () => {
    process.env.SUPABASE_JWT_SECRET = 'unit';
    const payload = JSON.stringify({ action: 'catalog' });
    for (const t of [undefined, 'garbage', mintRelayTicket('unit', 'commander-email', payload)]) {
        const res = { statusCode: 0, body: null, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
        await handler({ method: 'POST', headers: t ? { 'x-relay-ticket': t } : {}, body: { payload } }, res);
        assert.equal(res.statusCode, 401);
    }
    assert.ok(mintRelayTicket('unit', RELAY_PURPOSE_BILLING, payload));
});

test('the store webhook hands Commander events over before any store handler', () => {
    const src = fs.readFileSync(new URL('../pages/api/store/webhooks/stripe.js', import.meta.url), 'utf8');
    const hand = src.indexOf('if (commanderEventMetadata(event)) {');
    const sw = src.indexOf('} else switch (event.type) {');
    assert.ok(hand > 0 && sw > hand);
    assert.ok(src.indexOf('eventClaimAcquired = claim?.claimed === true;') < hand, 'claimed before hand-over');
});
