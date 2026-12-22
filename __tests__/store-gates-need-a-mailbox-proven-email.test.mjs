/**
 * Review finding F2.1, consumers (2026-12-08). Supabase Auth's
 * `email_confirmed_at` is not proof of the mailbox for an account made by
 * /api/reddit/start-signup (confirmed with no mail sent; marked
 * app_metadata.email_ownership = 'unproven'). The store, gift, intro-price
 * and social-reward gates exist to prove the address, so such an account
 * passes them only after the mailed link set profiles.email_verified.
 * These cases execute the real handlers and the real gate.
 * Run: node --experimental-vm-modules --test __tests__/store-gates-need-a-mailbox-proven-email.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRouteContext, loadModule, response, fakeSupabase } from './helpers/api-route-vm.mjs';

const ROOT = process.env.API_ROUTE_VM_ROOT ? resolve(process.env.API_ROUTE_VM_ROOT) + '/' : fileURLToPath(new URL('../', import.meta.url));
const requireFromRoot = createRequire(ROOT);
const gate = requireFromRoot('./src/lib/emailVerifiedGate.js');

const USER = '22222222-2222-4222-8222-222222222222';
const CONFIRMED = '2026-12-01T00:00:00Z';
const ordinary = { id: USER, email: 'player@example.com', email_confirmed_at: CONFIRMED, app_metadata: { provider: 'email' } };
const redditUnproven = { ...ordinary, app_metadata: { signup_route: 'reddit_start', email_ownership: 'unproven' } };
const localJwt = { id: USER, email: 'player@example.com', role: 'authenticated', aud: 'authenticated' };

function world(authUser, { emailVerified = false, failures = {} } = {}) {
    return fakeSupabase({
        failures,
        authUsers: { [USER]: authUser },
        tables: { profiles: [{ id: USER, email_verified: emailVerified, created_at: '2026-01-01T00:00:00Z' }] },
    });
}

async function vipGifts(db, user) {
    const context = createRouteContext({
        process: { env: { SUPABASE_SERVICE_ROLE_KEY: 'unit-test', NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.invalid' } },
        Date,
        require(name) {
            if (name.endsWith('emailVerifiedGate')) return gate;
            return { inspectStripeRuntime: () => ({ ready: false }), isProductionRuntime: () => true };
        },
    });
    const route = await loadModule('pages/api/store/vip-gifts.js', {
        vipGiftStripe: { settleVipGift: async () => ({}) },
        vipPromoAwards: { resolvePaidStripeCheckoutAlerts: async () => {} },
        stripe: { default: function Stripe() { throw new Error('Stripe must not be reached'); } },
        supabaseServerClient: { createClient: () => db },
        serverAuth: { getServerUserWithFallback: async () => ({ user, error: null }) },
        apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {} } },
        diamondStoreData: { VIP_MEMBERSHIP: { monthly: { price: 19.99 } } },
        privateCommerceResponse: { setPrivateCommerceResponse: () => {} },
        vipGiftContract: { vipGiftOffer: () => null, sameGiftOffer: () => false, safeGiftCheckout: () => false, UUID: /^[0-9a-f-]{36}$/, giftErrorCopy: {} },
        vipPurchaseGuards: { classifyStripeCheckoutSessionForVip() {}, classifyStripeSubscriptionForVip() {}, STRIPE_VIP_AUTHORITY: {}, BLOCKING_RECURRING_VIP_STATUSES: [] },
    }, context);
    const res = response();
    res.end = function () { this.headersSent = true; return this; };
    await route.namespace.default({ method: 'POST', headers: { authorization: 'Bearer local-test-token' }, body: { action: 'redeem', giftId: 'not-a-uuid' }, query: {} }, res);
    return res;
}

const passedGate = res => assert.ok(res.body?.code !== 'email_not_verified' && res.statusCode !== 503 && res.statusCode !== 401,
    `expected the gate to pass, got ${res.statusCode} ${JSON.stringify(res.body)}`);

test('legitimate: an ordinary confirmed-email account passes the gift gate', async () => {
    passedGate(await vipGifts(world(ordinary), ordinary));
});

test('legitimate: the fast local-JWT user is checked against its auth record and passes', async () => {
    passedGate(await vipGifts(world(ordinary), localJwt));
});

test('legitimate: a Reddit-route account that proved its mailbox by the mailed link passes', async () => {
    passedGate(await vipGifts(world(redditUnproven, { emailVerified: true }), redditUnproven));
});

test('restricted: a Reddit-route account nobody proved is refused before any gift work', async () => {
    const db = world(redditUnproven);
    const res = await vipGifts(db, redditUnproven);
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.code, 'email_not_verified');
    assert.equal(db.calls.rpc.length, 0);
    assert.equal(db.calls.writes.length, 0);
});

test('restricted: the local-JWT shape of an unproven account is refused too', async () => {
    const res = await vipGifts(world(redditUnproven), localJwt);
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.code, 'email_not_verified');
});

test('restricted: an unreadable profile is "could not tell", never allowed', async () => {
    const res = await vipGifts(world(redditUnproven, { failures: { profiles: 'timeout' } }), redditUnproven);
    assert.equal(res.statusCode, 503);
    assert.equal(res.body.code, 'email_verification_unavailable');
});

test('restricted: an unreadable auth record for a local-JWT user is refused', async () => {
    const res = await vipGifts(world(ordinary, { failures: { 'auth.admin': 'down' } }), localJwt);
    assert.ok([401, 503].includes(res.statusCode));
    assert.notEqual(res.body?.success, true);
});

// ── The $1 first VIP month reads the same proof (vipIntroEligibility) ─────
async function introContact(db, user) {
    const mod = await import(new URL('src/lib/store/vipIntroEligibility.js', 'file://' + ROOT).href);
    return mod.readVipIntroContactVerified(db, user);
}

test('legitimate: the intro price sees an ordinary confirmed account as verified', async () => {
    assert.equal(await introContact(world(ordinary), ordinary), true);
});

test('restricted: the intro price does not treat an unproven Reddit-route address as verified', async () => {
    assert.equal(await introContact(world(redditUnproven), redditUnproven), false);
    assert.equal(await introContact(world(redditUnproven, { emailVerified: true }), redditUnproven), true);
    assert.equal(await introContact(world(redditUnproven, { failures: { profiles: 'timeout' } }), redditUnproven), null);
});

// ── Social rewards (rewards/claim) ─────────────────────────────────────────
async function claim(db) {
    const awards = [];
    const context = createRouteContext({ process: { env: { SUPABASE_SERVICE_ROLE_KEY: 'unit-test', NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.invalid' } }, Date, Intl });
    const route = await loadModule('pages/api/rewards/claim.js', {
        supabaseServerClient: { createClient: () => db },
        apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {} } },
        apiErrorHandler: { reportApiError() {} },
        awardGuard: { safeAward: async (_client, args) => { awards.push(args); return { ok: true, data: { success: true, awarded: 5 } }; } },
        eggVerifiers: { createEggContext: () => ({}), verifyEgg: async () => ({ verified: false }) },
        diamondRewards: {
            CATALOG_VERSION: 'test', REWARD_TIMEZONE: 'America/Chicago', AGE_GATED_CATEGORIES: ['social'],
            getReward: key => (key === 'share_post' ? { category: 'social', label: 'Share' } : null),
            getEasterEgg: () => null,
        },
    }, context);
    const res = response();
    await route.namespace.default({ method: 'POST', headers: { authorization: 'Bearer local-test-token' }, body: { actionKey: 'share_post' } }, res);
    return { res, awards };
}

// 2026-12-10 (route audit WH-D2): this door no longer pays a social action at
// all. It checked no proof that the share, post or comment happened, so it
// now pays only what it verifies itself (an easter egg); social rewards are
// earned in their own routes. The mailbox rule above therefore has no social
// payment left to guard here, and both accounts get the same refusal.
// See __tests__/rewards-claim-pays-only-what-it-verifies.test.mjs.
test('restricted: the central claim door pays no social reward to any account', async () => {
    const ordinaryClaim = await claim(world(ordinary));
    assert.equal(ordinaryClaim.res.statusCode, 200);
    assert.equal(ordinaryClaim.awards.length, 0);
    assert.equal(ordinaryClaim.res.body.reason, 'not_eligible');
    for (const db of [world(redditUnproven), world(redditUnproven, { emailVerified: true })]) {
        const { res, awards } = await claim(db);
        assert.equal(awards.length, 0);
        assert.equal(res.body.reason, 'not_eligible');
    }
});
