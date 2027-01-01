import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import ts from 'typescript';

import { classifyMessage, createPromoLimit } from '../promoCampaigns/promoLimit.mjs';
import {
    VIP_ABANDONED_CHECKOUT_STAGE,
    isAbandonedVipIntroCheckoutSession,
    sendVipAbandonedCheckoutRecoveryNudge,
    vipAbandonedCheckoutCopy,
    vipAbandonedCheckoutKey,
} from '../promoCampaigns/vipAbandonedCheckoutNudge.mjs';
import {
    VIP_FOLLOWUP_AFTER_MS,
    VIP_FOLLOWUP_STAGE,
    VIP_FOLLOWUP_UNTIL_MS,
    runVipSignupFollowupNudges,
    vipFollowupCopy,
    vipFollowupEmail,
    vipFollowupKey,
} from '../promoCampaigns/vipSignupNudge.mjs';
import {
    VIP_NOTICE_TYPES,
    VIP_PAYMENT_FAILED_DM_TEXT,
    buildVipIntroConfirmationNotice,
    buildVipPaymentFailedNotice,
    createVipPaymentFailedPushSender,
    deliverVipLifecycleNotice,
    sendVipPaymentFailedMessengerDm,
} from '../store/vipLifecycleNotices.mjs';
import {
    VIP_SERVER_REFUSAL_EVENT,
    classifyVipServerRefusalStage,
    recordServerVipCheckoutRefusal,
} from '../store/vipServerRefusalTelemetry.mjs';
import {
    readInitialInvoicePaymentInstrument,
    vipDiscountedAdmissionDecision,
    VIP_DISCOUNTED_ADMISSION_DENIALS,
} from '../store/vipDiscountedAdmission.mjs';
import { VIP_INTRO_OFFER } from '../store/vipIntroOffer.mjs';
import { VIP_MONTHLY_VERSION } from '../store/vipSignupPromo.mjs';
import { VIP_SIGNUP_ENTRIES, readVipSignupEntry } from '../store/vipMenuOffer.mjs';
import { VIP_NAVIGATION_ENTRIES, readVipNavigationEntry, vipSignInHref } from '../store/vipNavigation.mjs';
import { subscriptionCheckoutOfferConfirmation } from '../store/verifiedCheckoutUrl.mjs';
import { SECTION_DEFS, buildHtml, buildText, sectionRows } from '../dailyDigest/render.mjs';
import { loadJsx, createElement, renderToStaticMarkup } from '../../../__tests__/helpers/render-jsx.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const PLAYER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_PLAYER_ID = '22222222-2222-4222-8222-222222222222';
const OWNER_ID = '99999999-9999-4999-8999-999999999999';
const SUPPORT_ID = '7f5b582a-b07e-40c6-81cc-35fbfd74b885';
const KINGS_CLUB_ID = 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4';

function compileApiRoute(relPath, customImports) {
    const absPath = path.join(ROOT, relPath);
    const reqFromRoute = createRequire(absPath);
    const source = fs.readFileSync(absPath, 'utf8');
    const { outputText } = ts.transpileModule(source, {
        compilerOptions: {
            module: ts.ModuleKind.CommonJS,
            target: ts.ScriptTarget.ES2022,
            esModuleInterop: true,
        },
    });
    const exportsObj = {};
    const moduleObj = { exports: exportsObj };
    const loader = (specifier) => {
        const hit = customImports(specifier);
        if (hit !== undefined) return hit;
        return reqFromRoute(specifier);
    };
    vm.compileFunction(outputText, ['require', 'exports', 'module'])(loader, exportsObj, moduleObj);
    return moduleObj.exports.default || exportsObj.default;
}

// ═══════════════════════════════════════════════════════════════════════════
// ITEM 1: Abandoned / Declined $1 VIP Checkout Recovery Nudge
// ═══════════════════════════════════════════════════════════════════════════

test('Item 1: vip-checkout-abandoned is registered in promoLimit as timed once-per-player stage', () => {
    assert.deepEqual(classifyMessage(vipAbandonedCheckoutKey(PLAYER_ID)), {
        kind: 'timed',
        stage: VIP_ABANDONED_CHECKOUT_STAGE,
    });
    const copy = vipAbandonedCheckoutCopy();
    assert.doesNotMatch(`${copy.title}\n${copy.body}\n${copy.message}`, /\u2014/);
    assert.match(copy.message, /No Charge Was Made Earlier\./);
    assert.match(copy.message, /Apple Pay, Google Pay, Cash App Pay, Link Or Another Card/);
    assert.match(copy.message, /entry=vip_checkout_recovery&next=%2Fhub%2Fmessenger/);
    assert.equal(copy.pushUrl, '/hub/vip-membership/monthly?entry=vip_checkout_recovery');
    assert.ok(copy.title.length <= 120 && copy.body.length <= 500);
});

test('Item 1: isAbandonedVipIntroCheckoutSession matches only unpaid non-Commander $1 intro subscription sessions', () => {
    const validSession = {
        id: 'cs_live_abandoned_1',
        mode: 'subscription',
        payment_status: 'unpaid',
        metadata: {
            type: 'subscription',
            user_id: PLAYER_ID,
            vip_intro_offer: VIP_INTRO_OFFER.metadataValue,
        },
    };
    assert.equal(isAbandonedVipIntroCheckoutSession(validSession), true);
    assert.equal(isAbandonedVipIntroCheckoutSession({ ...validSession, payment_status: 'paid' }), false);
    assert.equal(isAbandonedVipIntroCheckoutSession({ ...validSession, mode: 'payment' }), false);
    assert.equal(
        isAbandonedVipIntroCheckoutSession({
            ...validSession,
            metadata: { ...validSession.metadata, venue_id: 'venue-123' },
        }),
        false
    );
    assert.equal(
        isAbandonedVipIntroCheckoutSession({
            ...validSession,
            metadata: { ...validSession.metadata, vip_intro_offer: undefined },
        }),
        false
    );
    assert.equal(
        isAbandonedVipIntroCheckoutSession({
            ...validSession,
            metadata: { ...validSession.metadata, user_id: 'not-a-uuid' },
        }),
        false
    );
});

test('Item 1: sendVipAbandonedCheckoutRecoveryNudge sends DM + Push once ever, skips ineligible/horses/opt-outs, falls back to Support, and fails open', async () => {
    function buildRecoveryWorld({
        eligible = true,
        clubStatus = 'sent',
        muteAll = false,
        email = 'player@gmail.com',
        isHorse = false,
    } = {}) {
        const claimed = new Set();
        const events = { clubDm: [], supportDm: [], bell: [], claims: [], finishes: [] };
        const supabase = {
            auth: {
                admin: {
                    getUserById: async (uid) => ({
                        data: { user: { id: uid, email } },
                        error: null,
                    }),
                },
            },
            from(table) {
                const q = {
                    select: () => q,
                    eq: () => q,
                    in: () => q,
                    gte: () => q,
                    or: () => q,
                    limit: () => q,
                    maybeSingle: async () => {
                        if (table === 'profiles') {
                            return {
                                data: { id: PLAYER_ID, username: 'CardPlayer', email, is_horse: isHorse, status: 'active' },
                                error: null,
                            };
                        }
                        if (table === 'clubs') {
                            return { data: { owner_id: OWNER_ID }, error: null };
                        }
                        return { data: null, error: null };
                    },
                    insert: async (row) => {
                        if (table === 'social_messages') events.supportDm.push(row);
                        return { error: null };
                    },
                    then: (resolve) => {
                        if (table === 'notification_preferences') {
                            return Promise.resolve({
                                data: muteAll ? [{ user_id: PLAYER_ID, mute_all: true }] : [],
                                error: null,
                            }).then(resolve);
                        }
                        return Promise.resolve({ data: [], error: null }).then(resolve);
                    },
                };
                return q;
            },
            async rpc(name, args) {
                if (name === 'fn_promo_message_claim') {
                    events.claims.push(args);
                    if (claimed.has(args.p_key)) {
                        return { data: { ok: false, reason: 'already_sent' }, error: null };
                    }
                    claimed.add(args.p_key);
                    return { data: { ok: true, id: 'claim-row-1' }, error: null };
                }
                if (name === 'fn_promo_message_finish') {
                    events.finishes.push(args);
                    return { data: null, error: null };
                }
                if (name === 'fn_send_club_welcome_text') {
                    events.clubDm.push(args);
                    return { data: { status: clubStatus }, error: null };
                }
                if (name === 'fn_get_or_create_conversation') {
                    return { data: { conversation_id: 'conv-support-1' }, error: null };
                }
                return { data: null, error: null };
            },
        };

        const run = (sessionId = 'cs_expired_1') =>
            sendVipAbandonedCheckoutRecoveryNudge(supabase, {
                userId: PLAYER_ID,
                sessionId,
                resolveOffer: async () => (eligible ? { eligible: true } : { eligible: false, reason: 'already_subscribed' }),
                notifyFn: async (_sb, payload) => {
                    events.bell.push(payload);
                    return { ok: true };
                },
                now: () => new Date('2027-01-01T07:30:00Z'), // 1:30 AM Central: timed pierces night!
            });
        return { events, run };
    }

    // 1. Kings Club member gets owner DM + push/bell even at 1:30 AM, and NEVER a second time
    const w1 = buildRecoveryWorld();
    const first = await w1.run('cs_exp_a');
    assert.equal(first.sent, true);
    assert.equal(first.messaged, true);
    assert.equal(first.notified, true);
    assert.equal(w1.events.clubDm.length, 1);
    assert.equal(w1.events.clubDm[0].p_kind, VIP_ABANDONED_CHECKOUT_STAGE);
    assert.equal(w1.events.bell.length, 1);
    assert.equal(w1.events.bell[0].tag, `vip-checkout-abandoned:${PLAYER_ID}`);
    assert.equal(w1.events.bell[0].url, '/hub/vip-membership/monthly?entry=vip_checkout_recovery');
    assert.equal(w1.events.finishes[0].p_result, 'sent');

    const second = await w1.run('cs_exp_b');
    assert.equal(second.sent, false);
    assert.equal(second.duplicate, true);
    assert.equal(w1.events.clubDm.length, 1, 'strictly at most once per player');
    assert.equal(w1.events.bell.length, 1, 'strictly at most once per player');

    // 2. Non-Kings-Club player falls back to Smarter.Poker Support conversation
    const wSupport = buildRecoveryWorld({ clubStatus: 'cancelled' });
    const supportRes = await wSupport.run();
    assert.equal(supportRes.sent, true);
    assert.equal(wSupport.events.supportDm.length, 1);
    assert.equal(wSupport.events.supportDm[0].sender_id, SUPPORT_ID);
    assert.deepEqual(wSupport.events.supportDm[0].media_metadata, {
        welcome_kind: VIP_ABANDONED_CHECKOUT_STAGE,
    });

    // 3. Player who already subscribed in another tab is skipped cleanly without claiming
    const wSubscribed = buildRecoveryWorld({ eligible: false });
    const subRes = await wSubscribed.run();
    assert.equal(subRes.sent, false);
    assert.equal(subRes.reason, 'already_subscribed');
    assert.equal(wSubscribed.events.claims.length, 0);

    // 4. Horse / synthetic account is skipped cleanly
    const wHorse = buildRecoveryWorld({ isHorse: true });
    assert.equal((await wHorse.run()).reason, 'not_real_human');
    assert.equal(wHorse.events.claims.length, 0);

    // 5. Muted player is blocked cleanly
    const wMuted = buildRecoveryWorld({ muteAll: true });
    const mutedRes = await wMuted.run();
    assert.equal(mutedRes.sent, false);
    assert.equal(mutedRes.blocked, true);
    assert.equal(wMuted.events.bell.length, 0);

    // 6. Broken DB fails open without throwing
    const brokenRes = await sendVipAbandonedCheckoutRecoveryNudge(
        {
            auth: { admin: { getUserById: async () => { throw new Error('auth down'); } } },
            from: () => { throw new Error('db down'); },
        },
        { userId: PLAYER_ID }
    );
    assert.equal(brokenRes.sent, false);
});

test('Item 1: handleCheckoutExpired in webhooks/stripe.js triggers recovery nudge AFTER claim deletion & incomplete subscription cancel, and fail-opens on nudge errors', async () => {
    const order = [];
    const stripe = {
        webhooks: { constructEvent: (rawBody) => JSON.parse(rawBody.toString('utf8')) },
        subscriptions: {
            retrieve: async () => ({
                id: 'sub_inc_1',
                status: 'incomplete',
                latest_invoice: 'in_inc_1',
                metadata: { type: 'subscription', vip_tier: 'monthly', user_id: PLAYER_ID },
            }),
            cancel: async (subId) => {
                order.push(`cancel_sub:${subId}`);
                return { id: subId, status: 'canceled' };
            },
        },
        invoices: {
            retrieve: async () => ({
                id: 'in_inc_1',
                paid: false,
                status: 'open',
                payment_intent: { id: 'pi_1', status: 'requires_payment_method' },
            }),
        },
    };
    const db = {
        from(table) {
            assert.equal(table, 'vip_subscription_checkout_claims');
            const q = {
                delete: () => q,
                eq: () => q,
                in: () => {
                    order.push('delete_claim');
                    return Promise.resolve({ error: null });
                },
            };
            return q;
        },
        async rpc(name) {
            if (name === 'claim_stripe_webhook_event') return { data: { claimed: true }, error: null };
            if (name === 'complete_stripe_webhook_event') return { data: null, error: null };
            return { data: null, error: null };
        },
    };

    let nudgeThrows = false;
    const prevEnv = {
        STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
        STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET,
        NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
        SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    };
    process.env.STRIPE_SECRET_KEY = 'sk_test_wh';
    process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_wh';
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://fixture.supabase.invalid';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'fixture_svc';

    try {
        const handler = compileApiRoute('pages/api/store/webhooks/stripe.js', (spec) => {
            if (spec === 'stripe') return class { constructor() { return stripe; } };
            if (spec.endsWith('/supabaseServerClient')) return { createClient: () => db };
            if (spec.endsWith('/apiErrorHandler')) return { reportApiError() {} };
            if (spec.endsWith('/vipGiftStripe')) {
                return { settleVipGift: async () => false, reverseVipGift: async () => false, expireVipGift: async () => false };
            }
            if (spec.endsWith('/meta/capiServer.mjs') || spec.endsWith('/meta/conversionsApi.mjs')) {
                return {
                    sendMetaPurchase: async () => {},
                    claimMetaConversionReceipt: async () => false,
                    lookupAndMatchLeadId: async () => null,
                    markMetaConversionReceiptSent: async () => {},
                };
            }
            if (spec.endsWith('/operationalAlerts.mjs')) {
                return { alertEventKey: () => 'key', recordOperationalAlerts: async () => {} };
            }
            if (spec.endsWith('/stripeRuntimeMode')) {
                return { inspectStripeRuntime: () => ({ ready: true }), stripeEventModeAllowed: () => true };
            }
            if (spec.endsWith('/vipAbandonedCheckoutNudge.mjs')) {
                return {
                    isAbandonedVipIntroCheckoutSession,
                    sendVipAbandonedCheckoutRecoveryNudge: async (_sb, { userId, sessionId }) => {
                        order.push(`nudge:${userId}:${sessionId}`);
                        if (nudgeThrows) throw new Error('simulated nudge explosion');
                        return { sent: true };
                    },
                };
            }
            return undefined;
        });

        const fire = async (eventId) => {
            const buf = Buffer.from(
                JSON.stringify({
                    id: eventId,
                    type: 'checkout.session.expired',
                    data: {
                        object: {
                            id: 'cs_exp_intro_99',
                            mode: 'subscription',
                            payment_status: 'unpaid',
                            subscription: 'sub_inc_1',
                            metadata: {
                                type: 'subscription',
                                vip_tier: 'monthly',
                                user_id: PLAYER_ID,
                                vip_intro_offer: VIP_INTRO_OFFER.metadataValue,
                            },
                        },
                    },
                }),
                'utf8'
            );
            const listeners = {};
            const req = {
                method: 'POST',
                headers: { 'stripe-signature': 't=1,v1=sig' },
                on(ev, fn) {
                    listeners[ev] = fn;
                    if (ev === 'end') {
                        queueMicrotask(() => {
                            listeners.data?.(buf);
                            listeners.end?.();
                        });
                    }
                },
                off() {},
            };
            const res = {
                status(code) { this.code = code; return this; },
                json(body) { this.body = body; return this; },
                setHeader() {},
            };
            await handler(req, res);
            return res;
        };

        const okRes = await fire('evt_exp_intro_1');
        assert.equal(okRes.code, 200);
        assert.deepEqual(order, [
            'delete_claim',
            'cancel_sub:sub_inc_1',
            `nudge:${PLAYER_ID}:cs_exp_intro_99`,
        ]);

        // Even if the nudge throws unexpectedly, webhook still returns 200!
        order.length = 0;
        nudgeThrows = true;
        const failOpenRes = await fire('evt_exp_intro_2');
        assert.equal(failOpenRes.code, 200);
        assert.equal(order.length, 3);
    } finally {
        for (const [k, v] of Object.entries(prevEnv)) {
            if (v === undefined) delete process.env[k];
            else process.env[k] = v;
        }
    }
});

// ═══════════════════════════════════════════════════════════════════════════
// ITEM 2: Mobile Push + Messenger DM on Failed $20 Renewal Notices
// ═══════════════════════════════════════════════════════════════════════════

test('Item 2: failed $20 renewal notice delivers Email + Mobile Push + Messenger DM once per unpaid invoice, never on duplicate retries, and fails open', async () => {
    assert.doesNotMatch(VIP_PAYMENT_FAILED_DM_TEXT, /\u2014/);
    assert.match(VIP_PAYMENT_FAILED_DM_TEXT, /Your VIP Renewal Did Not Go Through\./);
    assert.match(VIP_PAYMENT_FAILED_DM_TEXT, /25 Promo Chips And 500 Diamonds/);
    assert.match(VIP_PAYMENT_FAILED_DM_TEXT, /https:\/\/smarter\.poker\/hub\/vip-membership\/manage/);

    const failedNotice = buildVipPaymentFailedNotice({
        subscription: { id: 'sub_ren_1', customer: 'cus_ren_1', livemode: false, latest_invoice: 'in_ren_1' },
        invoice: {
            id: 'in_ren_1',
            subscription: 'sub_ren_1',
            customer: 'cus_ren_1',
            livemode: false,
            currency: 'usd',
            status: 'open',
            paid: false,
            billing_reason: 'subscription_cycle',
            amount_due: 2000,
            next_payment_attempt: 1_805_000_000,
        },
        status: 'past_due',
    });
    assert.equal(failedNotice.type, VIP_NOTICE_TYPES.paymentFailed);

    const rows = new Map();
    const updates = [];
    const supabase = {
        from(table) {
            if (table === 'profiles') {
                return {
                    select: () => ({
                        eq: () => ({
                            maybeSingle: async () => ({ data: { email: 'vip@example.com' }, error: null }),
                        }),
                    }),
                };
            }
            return {
                select: () => ({
                    eq: () => ({
                        eq: () => ({
                            in: (_col, keys) => ({
                                limit: async () => ({
                                    data: [...rows.values()]
                                        .filter((r) => keys.includes(r.data.dedupe_key))
                                        .map(({ id }) => ({ id })),
                                    error: null,
                                }),
                            }),
                        }),
                    }),
                }),
                insert: (row) => ({
                    select: () => ({
                        maybeSingle: async () => {
                            if (rows.has(row.id)) {
                                return {
                                    data: null,
                                    error: { code: '23505', message: 'duplicate key notifications_pkey' },
                                };
                            }
                            rows.set(row.id, row);
                            return { data: { id: row.id }, error: null };
                        },
                    }),
                }),
                update: (patch) => ({
                    eq: async (_col, id) => {
                        updates.push({ id, patch });
                        return { error: null };
                    },
                }),
            };
        },
    };

    let emailCalls = 0;
    let pushCalls = 0;
    let dmCalls = 0;
    const enqueuedPayloads = [];
    const defaultPushAdapter = createVipPaymentFailedPushSender(async (_sb, payload) => {
        enqueuedPayloads.push(payload);
        return { sent: true, outboxId: 'outbox-1' };
    });

    const deliver = () =>
        deliverVipLifecycleNotice({
            supabase,
            userId: PLAYER_ID,
            notice: failedNotice,
            sendEmail: async () => {
                emailCalls += 1;
                return { ok: true, id: 'em-1' };
            },
            sendPush: async (ctx) => {
                pushCalls += 1;
                return defaultPushAdapter(ctx);
            },
            sendMessengerDm: async ({ userId, content }) => {
                dmCalls += 1;
                assert.equal(userId, PLAYER_ID);
                assert.equal(content, VIP_PAYMENT_FAILED_DM_TEXT);
                return { ok: true, sender: 'kings_club_owner' };
            },
        });

    const first = await deliver();
    assert.equal(first, 'sent');
    assert.deepEqual([emailCalls, pushCalls, dmCalls], [1, 1, 1]);
    assert.equal(enqueuedPayloads.length, 1);
    assert.equal(enqueuedPayloads[0].event, VIP_NOTICE_TYPES.paymentFailed);
    assert.equal(enqueuedPayloads[0].url, '/hub/vip-membership/manage');
    assert.equal(enqueuedPayloads[0].tag, `${VIP_NOTICE_TYPES.paymentFailed}:${PLAYER_ID}`);
    const insertedRow = [...rows.values()][0];
    assert.equal(insertedRow.data._push, 'inline', '_push: inline prevents DB mirror double-push');
    assert.equal(updates[0].patch.data.email, 'sent');
    assert.equal(updates[0].patch.data.push, 'sent');
    assert.equal(updates[0].patch.data.messenger, 'sent');

    // Duplicate retry NEVER re-sends email, push, or Messenger DM
    const second = await deliver();
    assert.equal(second, 'duplicate');
    assert.deepEqual([emailCalls, pushCalls, dmCalls], [1, 1, 1]);

    // Push + Messenger DM exceptions are fail-open and preserve 'sent' return value
    const failedNotice2 = buildVipPaymentFailedNotice({
        subscription: { id: 'sub_ren_1', customer: 'cus_ren_1', livemode: false, latest_invoice: 'in_ren_2' },
        invoice: {
            id: 'in_ren_2',
            subscription: 'sub_ren_1',
            customer: 'cus_ren_1',
            livemode: false,
            currency: 'usd',
            status: 'open',
            paid: false,
            billing_reason: 'subscription_cycle',
            amount_due: 2000,
            next_payment_attempt: null,
        },
        status: 'unpaid',
    });
    const threwStatus = await deliverVipLifecycleNotice({
        supabase,
        userId: PLAYER_ID,
        notice: failedNotice2,
        sendEmail: async () => ({ ok: true }),
        sendPush: async () => { throw new Error('push down'); },
        sendMessengerDm: async () => { throw new Error('messenger down'); },
    });
    assert.equal(threwStatus, 'sent');
    assert.match(updates[1].patch.data.push, /^failed:push down/);
    assert.match(updates[1].patch.data.messenger, /^failed:messenger down/);

    // Intro confirmation notice never triggers failed-payment push or DM
    let introPushCalled = false;
    const introNotice = buildVipIntroConfirmationNotice({
        award: { success: true, status: 'qualified', diamonds_status: 'granted', diamonds: 500, chips_status: 'granted', chips: 25 },
        subscription: {
            id: 'sub_ren_1',
            customer: 'cus_ren_1',
            status: 'active',
            cancel_at_period_end: false,
            current_period_end: 1_805_000_000,
            metadata: { vip_intro_offer: VIP_INTRO_OFFER.metadataValue },
            items: { data: [{ price: { unit_amount: 2000, currency: 'usd', recurring: { interval: 'month' } } }] },
        },
        invoice: {
            id: 'in_intro_1',
            subscription: 'sub_ren_1',
            paid: true,
            billing_reason: 'subscription_create',
            amount_paid: 100,
        },
        tier: 'monthly',
        status: 'active',
    });
    assert.equal(
        await deliverVipLifecycleNotice({
            supabase,
            userId: PLAYER_ID,
            notice: introNotice,
            sendEmail: async () => ({ ok: true }),
            sendPush: async () => { introPushCalled = true; return { ok: true }; },
        }),
        'sent'
    );
    assert.equal(introPushCalled, false);
});

test('Item 2: sendVipPaymentFailedMessengerDm routes through Kings Club owner first and falls back to Support', async () => {
    const sentMessages = [];
    let clubStatus = 'sent';
    const sb = {
        from(table) {
            const q = {
                select: () => q,
                eq: () => q,
                or: () => q,
                limit: () => q,
                maybeSingle: async () => ({
                    data: table === 'clubs' ? { owner_id: OWNER_ID } : null,
                    error: null,
                }),
                insert: async (row) => {
                    sentMessages.push(row);
                    return { error: null };
                },
                then: (resolve) => Promise.resolve({ data: [], error: null }).then(resolve),
            };
            return q;
        },
        async rpc(name, args) {
            if (name === 'fn_send_club_welcome_text') {
                assert.equal(args.p_club, KINGS_CLUB_ID);
                assert.equal(args.p_kind, VIP_NOTICE_TYPES.paymentFailed);
                return { data: { status: clubStatus }, error: null };
            }
            if (name === 'fn_get_or_create_conversation') {
                return { data: { conversation_id: 'conv-ren-support' }, error: null };
            }
            return { data: null, error: null };
        },
    };

    const clubDm = await sendVipPaymentFailedMessengerDm({ supabase: sb, userId: PLAYER_ID });
    assert.deepEqual(clubDm, { ok: true, sender: 'kings_club_owner' });

    clubStatus = 'cancelled';
    const supportDm = await sendVipPaymentFailedMessengerDm({ supabase: sb, userId: PLAYER_ID });
    assert.deepEqual(supportDm, { ok: true, sender: 'support' });
    assert.equal(sentMessages.length, 1);
    assert.equal(sentMessages[0].sender_id, SUPPORT_ID);
    assert.deepEqual(sentMessages[0].media_metadata, { welcome_kind: VIP_NOTICE_TYPES.paymentFailed });
});

// ═══════════════════════════════════════════════════════════════════════════
// ITEM 3 & ITEM 6: Server-Side VIP Checkout Refusal Telemetry & Express Wallets Law
// ═══════════════════════════════════════════════════════════════════════════

test('Item 3: analytics-events allowlists store_checkout_server_refused and classifyVipServerRefusalStage separates prompts vs refusals', () => {
    const intake = read('pages/api/store/analytics-events.js');
    assert.match(intake, /'store_checkout_server_refused'/);
    assert.match(intake, /'stage'/);

    for (const promptCode of [
        'VIP_INTRO_CHANGE_PAYMENT',
        'BANKROLL_CHALLENGE_VIP_CONFIRMATION_REQUIRED',
        'SUBSCRIPTION_CHECKOUT_EXISTS',
        'VIP_INTRO_OFFER_AVAILABLE',
    ]) {
        assert.equal(classifyVipServerRefusalStage(promptCode), 'prompt', promptCode);
    }
    for (const refusalCode of [
        'ACTIVE_SUBSCRIPTION_EXISTS',
        'OFFER_CONFIRMATION_MISMATCH',
        'EMAIL_NOT_VERIFIED',
        'RATE_LIMITED',
        'VIP_INTRO_CHECKOUT_LIMIT',
        'VIP_ELIGIBILITY_UNAVAILABLE',
        'SUBSCRIPTIONS_NOT_CONFIGURED',
        'PAYMENTS_NOT_CONFIGURED',
        'CHECKOUT_ERROR',
    ]) {
        assert.equal(classifyVipServerRefusalStage(refusalCode), 'refusal', refusalCode);
    }
});

test('Item 3: recordServerVipCheckoutRefusal writes privacy-safe telemetry ONLY on production and create-checkout-session captures HTTP >= 400 subscription refusals', async () => {
    const upserted = [];
    const mockSb = {
        from(table) {
            assert.equal(table, 'marketplace_funnel_events');
            return {
                upsert: async (row, opts) => {
                    upserted.push({ row, opts });
                    return { error: null };
                },
            };
        },
    };

    // Outside production: zero writes
    for (const env of [{}, { VERCEL_ENV: 'preview' }, { CI: 'true', NODE_ENV: 'production' }]) {
        const res = await recordServerVipCheckoutRefusal(mockSb, {
            userId: PLAYER_ID,
            status: 409,
            code: 'ACTIVE_SUBSCRIPTION_EXISTS',
            env,
        });
        assert.equal(res.recorded, false);
    }
    assert.equal(upserted.length, 0);

    // Production: writes privacy-safe UUID event_id & hashed session_id, zero raw userId or PII
    const prodRes = await recordServerVipCheckoutRefusal(mockSb, {
        userId: PLAYER_ID,
        req: {
            headers: {
                referer: 'https://smarter.poker/hub/vip-membership/monthly?entry=vip_checkout_recovery&email=secret@example.com',
                'x-checkout-request-id': 'vip-monthly-req-telemetry01',
            },
        },
        status: 409,
        code: 'VIP_INTRO_CHANGE_PAYMENT',
        env: { VERCEL_ENV: 'production' },
    });
    assert.equal(prodRes.recorded, true);
    assert.equal(upserted.length, 1);
    const { row } = upserted[0];
    assert.equal(row.event_name, VIP_SERVER_REFUSAL_EVENT);
    assert.equal(row.route, 'vip');
    assert.deepEqual(row.properties, {
        type: 'subscription',
        reason: 'VIP_INTRO_CHANGE_PAYMENT',
        stage: 'prompt',
        status: 409,
        entry: 'vip_checkout_recovery',
    });
    assert.doesNotMatch(JSON.stringify(row), new RegExp(PLAYER_ID));
    assert.doesNotMatch(JSON.stringify(row), /secret@example\.com/);

    // Execute real create-checkout-session.js handler on production when EMAIL_NOT_VERIFIED / ACTIVE_SUBSCRIPTION_EXISTS fires
    const routeTelemetry = [];
    const routeDb = {
        auth: {
            admin: {
                getUserById: async (uid) => ({
                    data: { user: { id: uid, email: 'p@example.com', email_confirmed_at: '2026-12-01T00:00:00Z' } },
                    error: null,
                }),
            },
        },
        from(table) {
            if (table === 'marketplace_funnel_events') {
                return {
                    upsert: async (receipt) => {
                        routeTelemetry.push(receipt);
                        return { error: null };
                    },
                };
            }
            if (table === 'profiles') {
                return {
                    select: () => ({
                        eq: () => ({
                            maybeSingle: async () => ({
                                data: {
                                    id: PLAYER_ID,
                                    stripe_customer_id: 'cus_prod_1',
                                    email: 'p@example.com',
                                    username: 'p1',
                                    is_vip: true,
                                    vip_tier: 'monthly',
                                    diamonds: 500,
                                },
                                error: null,
                            }),
                        }),
                    }),
                };
            }
            if (table === 'vip_subscriptions') {
                const q = {
                    select: () => q,
                    eq: () => q,
                    in: () => Promise.resolve({ data: [{ stripe_subscription_id: 'sub_live_1', status: 'active' }], error: null }),
                };
                return q;
            }
            throw new Error(`Unexpected table ${table}`);
        },
    };

    const prevEnv = {
        VERCEL_ENV: process.env.VERCEL_ENV,
        NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
        SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
        STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
        NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY,
        STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET,
    };
    process.env.VERCEL_ENV = 'production';
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://fixture.supabase.invalid';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'fixture_svc';
    process.env.STRIPE_SECRET_KEY = 'sk_live_fixture';
    process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY = 'pk_live_fixture';
    process.env.STRIPE_WEBHOOK_SECRET = 'whsec_live_fixture';

    try {
        const stripe = {
            coupons: {
                retrieve: async (id) => ({
                    id,
                    valid: true,
                    duration: 'once',
                    amount_off: 1900,
                    currency: 'usd',
                    percent_off: null,
                    max_redemptions: null,
                    redeem_by: null,
                }),
            },
        };
        const checkoutHandler = compileApiRoute('pages/api/store/create-checkout-session.js', (spec) => {
            if (spec === 'stripe') return class { constructor() { return stripe; } };
            if (spec.endsWith('/supabaseServerClient')) return { createClient: () => routeDb };
            if (spec.endsWith('/serverAuth')) {
                return {
                    getServerUserWithFallback: async () => ({
                        user: { id: PLAYER_ID, email: 'p@example.com', email_confirmed_at: '2026-12-01T00:00:00Z' },
                        error: null,
                    }),
                };
            }
            if (spec.endsWith('/emailVerifiedGate')) {
                return { requireEmailVerifiedFor: async () => ({ ok: true }) };
            }
            if (spec.endsWith('/vipIntroEligibility')) {
                return {
                    resolveVipIntroOffer: async () => ({ eligible: true, reason: null }),
                    readVipRunningTermBlocksCard: async () => false,
                    consumeVipIntroCheckoutAllowance: async () => {},
                    vipIntroCheckoutBuckets: () => [],
                };
            }
            if (spec.endsWith('/apiRateLimit')) return { LIMITS: {}, applyRateLimit: () => true };
            if (spec.endsWith('/apiErrorHandler')) return { reportApiError() {} };
            if (spec.endsWith('/stripeRuntimeMode')) {
                return { inspectStripeRuntime: () => ({ ready: true }), isProductionRuntime: () => true };
            }
            return undefined;
        });

        const offerConfirmation = subscriptionCheckoutOfferConfirmation(PLAYER_ID, {
            id: 'vip-monthly',
            interval: 'month',
            price: 20,
            introCents: VIP_INTRO_OFFER.firstPeriodCents,
        });

        const res = {
            headers: {},
            setHeader(k, v) { this.headers[k] = v; },
            status(code) { this.code = code; return this; },
            json(payload) { this.body = payload; return this; },
        };
        await checkoutHandler(
            {
                method: 'POST',
                headers: {
                    authorization: 'Bearer tok',
                    referer: 'https://smarter.poker/hub/vip-membership/monthly?entry=vip_nudge_48h_message',
                    'x-checkout-request-id': 'vip-monthly-req-active01',
                    'x-vip-terms': VIP_MONTHLY_VERSION,
                },
                body: {
                    type: 'subscription',
                    items: [{ plan: 'vip-monthly' }],
                    offerConfirmation,
                },
            },
            res
        );

        assert.equal(res.code, 409);
        assert.equal(res.body.error.code, 'ACTIVE_SUBSCRIPTION_EXISTS');
        assert.equal(routeTelemetry.length, 1);
        assert.deepEqual(routeTelemetry[0].properties, {
            type: 'subscription',
            reason: 'ACTIVE_SUBSCRIPTION_EXISTS',
            stage: 'refusal',
            status: 409,
            entry: 'vip_nudge_48h_message',
        });
    } finally {
        for (const [k, v] of Object.entries(prevEnv)) {
            if (v === undefined) delete process.env[k];
            else process.env[k] = v;
        }
    }
});

test('Item 6 LAW: subscription Checkout NEVER restricts payment_method_types to card, keeping Express Wallets open, and vipDiscountedAdmission admits card/wallet/Link/CashApp/ACH once per instrument', async () => {
    const checkoutSrc = read('pages/api/store/create-checkout-session.js');
    // Subscription mode must omit payment_method_types so Stripe Dynamic Payment Methods
    // serves Apple Pay, Google Pay, Cash App Pay, Link, and Cards.
    assert.match(
        checkoutSrc,
        /\.\.\.\(type !== 'subscription' \? \{ payment_method_types: \['card'\] \} : \{\}\)/
    );
    assert.doesNotMatch(
        checkoutSrc,
        /mode:\s*'subscription'[\s\S]{0,200}payment_method_types:\s*\['card'\]/
    );

    // Verify vipDiscountedAdmission handles card (incl. Apple Pay / Google Pay token fingerprint),
    // Link (hashed email), Cash App Pay (buyer_id), and US Bank Account (fingerprint)
    const ledger = new Map();
    const supabase = {
        from(table) {
            assert.equal(table, 'vip_intro_card_fingerprints');
            return {
                upsert: async (row) => {
                    if (!ledger.has(row.fingerprint)) ledger.set(row.fingerprint, row);
                    return { error: null };
                },
                select: () => ({
                    eq: (_col, val) => ({
                        maybeSingle: async () => ({ data: ledger.get(val) || null, error: null }),
                    }),
                }),
            };
        },
    };

    const mkSub = (id) => ({
        id,
        status: 'active',
        metadata: { vip_intro_offer: VIP_INTRO_OFFER.metadataValue },
    });
    const mkCtx = (subId, chargeId) => ({
        kind: 'initial',
        invoice: {
            id: `in_${chargeId}`,
            subscription: subId,
            billing_reason: 'subscription_create',
            paid: true,
            status: 'paid',
            amount_paid: 100,
            charge: chargeId,
        },
    });

    const charges = {
        ch_apple_pay: {
            id: 'ch_apple_pay',
            payment_method_details: {
                type: 'card',
                card: { fingerprint: 'fp_wallet_apple_1', funding: 'credit', wallet: { type: 'apple_pay' } },
            },
        },
        ch_link: {
            id: 'ch_link',
            payment_method: 'pm_link_1',
            payment_method_details: { type: 'link' },
        },
        ch_cashapp: {
            id: 'ch_cashapp',
            payment_method_details: { type: 'cashapp', cashapp: { buyer_id: '$CashtagBuyer1' } },
        },
        ch_bank: {
            id: 'ch_bank',
            payment_method_details: { type: 'us_bank_account', us_bank_account: { fingerprint: 'fp_ach_1' } },
        },
        ch_prepaid: {
            id: 'ch_prepaid',
            payment_method_details: { type: 'card', card: { fingerprint: 'fp_prepaid_1', funding: 'prepaid' } },
        },
    };
    const stripe = {
        charges: { retrieve: async (id) => charges[id] },
        paymentMethods: {
            retrieve: async (id) => ({ id, link: { email: 'WalletBuyer@Example.com' } }),
        },
    };

    for (const [subId, chargeId, expectedType] of [
        ['sub_w1', 'ch_apple_pay', 'card'],
        ['sub_w2', 'ch_link', 'link'],
        ['sub_w3', 'ch_cashapp', 'cashapp'],
        ['sub_w4', 'ch_bank', 'us_bank_account'],
    ]) {
        const inst = await readInitialInvoicePaymentInstrument(stripe, mkCtx(subId, chargeId).invoice);
        assert.equal(inst.type, expectedType);
        assert.ok(inst.key, `${expectedType} must produce a stable instrument key`);

        const admitted = await vipDiscountedAdmissionDecision({
            supabase,
            stripe,
            subscription: mkSub(subId),
            userId: PLAYER_ID,
            paymentContext: mkCtx(subId, chargeId),
        });
        assert.deepEqual(admitted, { admit: true }, `${expectedType} first account admitted`);

        // Second account reusing the same wallet/Link/CashApp/bank instrument is denied
        const reused = await vipDiscountedAdmissionDecision({
            supabase,
            stripe,
            subscription: mkSub(`${subId}_dup`),
            userId: OTHER_PLAYER_ID,
            paymentContext: mkCtx(`${subId}_dup`, chargeId),
        });
        assert.deepEqual(reused, {
            admit: false,
            reason: VIP_DISCOUNTED_ADMISSION_DENIALS.cardReused,
        });
    }

    // Prepaid card is denied
    const prepaidDecision = await vipDiscountedAdmissionDecision({
        supabase,
        stripe,
        subscription: mkSub('sub_prepaid'),
        userId: PLAYER_ID,
        paymentContext: mkCtx('sub_prepaid', 'ch_prepaid'),
    });
    assert.equal(prepaidDecision.admit, false);
    assert.equal(prepaidDecision.blockedFunding, 'prepaid');
});

// ═══════════════════════════════════════════════════════════════════════════
// ITEM 4: 48-to-72-Hour Follow-Up $1 VIP Reminder, VipOfferCard & Entry Attribution
// ═══════════════════════════════════════════════════════════════════════════

test('Item 4: vip-signup-48h enforces promo send hours, 1/day limit, 48-72h window, skips converted subscribers, and carries zero em dashes', async () => {
    assert.deepEqual(classifyMessage(vipFollowupKey(PLAYER_ID)), {
        kind: 'promo',
        stage: VIP_FOLLOWUP_STAGE,
    });
    assert.equal(VIP_FOLLOWUP_AFTER_MS, 48 * 3_600_000);
    assert.equal(VIP_FOLLOWUP_UNTIL_MS, 72 * 3_600_000);

    const copy = vipFollowupCopy('Daniel');
    const mail = vipFollowupEmail('Daniel');
    for (const text of [copy.title, copy.body, copy.message, mail.subject, mail.text, mail.html]) {
        assert.doesNotMatch(text, /\u2014/);
    }
    assert.match(copy.message, /entry=vip_nudge_48h_message&next=%2Fhub%2Fmessenger/);
    assert.match(mail.html, /entry=vip_nudge_48h_email/);
    assert.match(mail.html, /vip-pass-hero\.jpg/);

    // 2:00 PM Central (20:00 UTC) vs 2:00 AM Central (08:00 UTC)
    const DAY_NOW = Date.parse('2027-01-02T20:00:00Z');
    const NIGHT_NOW = Date.parse('2027-01-02T08:00:00Z');

    function followupWorld({
        joinedHoursAgo = 50,
        lastSeenMinsAgo = 45,
        offer = { eligible: true },
        now = DAY_NOW,
        marketingEnabled = undefined,
    } = {}) {
        const notices = [];
        const sent = { dm: [], bell: [], email: [] };
        const joinedIso = new Date(now - joinedHoursAgo * 3_600_000).toISOString();
        const lastSeenIso = lastSeenMinsAgo === null ? null : new Date(now - lastSeenMinsAgo * 60_000).toISOString();

        const sb = {
            auth: {
                admin: {
                    getUserById: async () => ({
                        data: { user: { id: PLAYER_ID, email: 'member48@gmail.com' } },
                        error: null,
                    }),
                },
            },
            from(table) {
                const rowsByTable = {
                    club_members: [
                        {
                            club_id: KINGS_CLUB_ID,
                            user_id: PLAYER_ID,
                            joined_at: joinedIso,
                            role: 'player',
                            is_active: true,
                            status: 'active',
                        },
                    ],
                    profiles: [
                        {
                            id: PLAYER_ID,
                            username: 'RiverKing',
                            email: 'member48@gmail.com',
                            is_horse: false,
                            last_seen: lastSeenIso,
                        },
                    ],
                    clubs: [{ id: KINGS_CLUB_ID, owner_id: OWNER_ID }],
                    low_chip_notices: notices,
                    notification_preferences:
                        marketingEnabled === undefined
                            ? []
                            : [{ user_id: PLAYER_ID, marketing_enabled: marketingEnabled, mute_all: false }],
                    email_preferences: [],
                    newsletter_subscribers: [],
                    responsible_gaming_limits: [],
                };
                let found = [...(rowsByTable[table] || [])];
                const q = {};
                for (const fn of ['select', 'order', 'limit', 'range', 'not', 'or']) q[fn] = () => q;
                q.eq = (c, v) => { found = found.filter((r) => !(c in r) || r[c] === v); return q; };
                q.in = (c, v) => { found = found.filter((r) => !(c in r) || v.includes(r[c])); return q; };
                q.gte = (c, v) => { found = found.filter((r) => !(c in r) || r[c] >= v); return q; };
                q.lte = (c, v) => { found = found.filter((r) => !(c in r) || r[c] <= v); return q; };
                q.then = (ok) => ok({ data: found, error: null });
                return q;
            },
            async rpc(name, args) {
                if (name === 'fn_send_club_welcome_text') {
                    sent.dm.push(args);
                    return { data: { status: 'sent' }, error: null };
                }
                if (name === 'fn_promo_message_claim') {
                    assert.equal(args.p_limited, true, '48h reminder must obey 1 promo/day limit');
                    assert.equal(args.p_stage, VIP_FOLLOWUP_STAGE);
                    if (args.p_channel === 'push') {
                        notices.push({ user_id: args.p_user, stage: args.p_stage });
                    }
                    return { data: { ok: true, id: 'claim-48h' }, error: null };
                }
                return { data: null, error: null };
            },
        };
        const notify = async (_sb, payload) => {
            sent.bell.push(payload);
            return { ok: true };
        };
        const gate = createPromoLimit(sb, {
            now: () => new Date(now),
            sendEmail: async (m) => {
                sent.email.push(m);
                return { ok: true, id: 'mail-48h' };
            },
            notify,
        });
        const run = () =>
            runVipSignupFollowupNudges(sb, {
                push: gate.push,
                sendEmail: gate.sendEmail,
                notify,
                resolveOffer: async () => offer,
                now,
            });
        return { sent, run };
    }

    // Offline eligible member at 50h during daytime gets DM + Push + Email once ever
    const eligibleOffline = followupWorld({ joinedHoursAgo: 50, lastSeenMinsAgo: 45 });
    const tally = await eligibleOffline.run();
    assert.deepEqual([tally.told, tally.messaged, tally.emailed, tally.failed], [1, 1, 1, 0]);
    assert.equal(eligibleOffline.sent.dm[0].p_kind, VIP_FOLLOWUP_STAGE);
    assert.equal(eligibleOffline.sent.bell[0].url, '/hub/vip-membership/monthly?entry=vip_nudge_48h_push');
    assert.match(eligibleOffline.sent.email[0].html, /entry=vip_nudge_48h_email/);
    await eligibleOffline.run();
    assert.equal(eligibleOffline.sent.bell.length, 1, 'never sent twice');

    // Online member at 50h gets DM + Push, no email
    const eligibleOnline = followupWorld({ joinedHoursAgo: 50, lastSeenMinsAgo: 1 });
    await eligibleOnline.run();
    assert.deepEqual(
        [eligibleOnline.sent.dm.length, eligibleOnline.sent.bell.length, eligibleOnline.sent.email.length],
        [1, 1, 0]
    );

    // Window boundaries: 47h and 73h get nothing
    for (const hours of [47, 73]) {
        const outOfWindow = followupWorld({ joinedHoursAgo: hours });
        await outOfWindow.run();
        assert.equal(outOfWindow.sent.bell.length, 0, `${hours}h outside 48-72h window`);
    }

    // Already subscribed player gets nothing
    const converted = followupWorld({ offer: { eligible: false, reason: 'already_subscribed' } });
    const convertedTally = await converted.run();
    assert.equal(convertedTally.notOffered, 1);
    assert.equal(converted.sent.bell.length, 0);

    // Nighttime holds completely (0 sends)
    const night = followupWorld({ now: NIGHT_NOW });
    await night.run();
    assert.equal(night.sent.bell.length, 0);

    // Marketing opted-out player is blocked on 'promo' rule
    const optedOut = followupWorld({ marketingEnabled: false });
    const optedOutTally = await optedOut.run();
    assert.equal(optedOutTally.blocked, 1);
    assert.equal(optedOut.sent.bell.length, 0);

    // dispatch-scheduled.js wires followup into offerVipToNewMembers
    const dispatchSrc = read('pages/api/messenger/dispatch-scheduled.js');
    assert.match(dispatchSrc, /const followup = await runVipSignupFollowupNudges\(sb, tools\);/);
    assert.match(dispatchSrc, /return \{ joined, followup, everyone \};/);
});

test('Item 4: VipOfferCard renders for 20m, 48h, and checkout_abandoned messages with exact entry attribution, and vipMenuOffer/vipNavigation preserve all 4 new entries', async () => {
    const mod = await loadJsx('src/components/messenger/VipOfferCard.jsx');
    const VipOfferCard = mod.default;
    const { isVipOfferMessage, VIP_OFFER_URL, vipOfferHref } = mod;

    // VIP_OFFER_URL export stays unchanged
    assert.equal(
        VIP_OFFER_URL,
        'https://smarter.poker/hub/vip-membership/monthly?entry=vip_nudge_message&next=%2Fhub%2Fmessenger'
    );

    const msg20m = { media_metadata: { welcome_kind: 'vip_signup_20m' } };
    const msg48h = { media_metadata: { welcome_kind: 'vip_signup_48h' } };
    const msgRecovery = { media_metadata: { welcome_kind: 'vip_checkout_abandoned' } };

    for (const msg of [msg20m, msg48h, msgRecovery]) {
        assert.equal(isVipOfferMessage(msg), true);
        assert.equal(isVipOfferMessage({ ...msg, is_deleted: true }), false);
    }
    assert.equal(isVipOfferMessage({ media_metadata: { welcome_kind: 'vip_payment_failed' } }), false);

    assert.equal(vipOfferHref(undefined), VIP_OFFER_URL);
    assert.equal(vipOfferHref(msg20m), VIP_OFFER_URL);
    assert.equal(
        vipOfferHref(msg48h),
        'https://smarter.poker/hub/vip-membership/monthly?entry=vip_nudge_48h_message&next=%2Fhub%2Fmessenger'
    );
    assert.equal(
        vipOfferHref(msgRecovery),
        'https://smarter.poker/hub/vip-membership/monthly?entry=vip_checkout_recovery&next=%2Fhub%2Fmessenger'
    );

    const html48h = renderToStaticMarkup(createElement(VipOfferCard, { message: msg48h }));
    assert.match(html48h, /entry=vip_nudge_48h_message&amp;next=%2Fhub%2Fmessenger/);
    const htmlRec = renderToStaticMarkup(createElement(VipOfferCard, { message: msgRecovery }));
    assert.match(htmlRec, /entry=vip_checkout_recovery&amp;next=%2Fhub%2Fmessenger/);

    for (const entry of [
        'vip_nudge_48h_message',
        'vip_nudge_48h_push',
        'vip_nudge_48h_email',
        'vip_checkout_recovery',
    ]) {
        assert.ok(VIP_SIGNUP_ENTRIES.includes(entry), `VIP_SIGNUP_ENTRIES includes ${entry}`);
        assert.ok(VIP_NAVIGATION_ENTRIES.includes(entry), `VIP_NAVIGATION_ENTRIES includes ${entry}`);
        assert.equal(readVipSignupEntry(entry), entry);
        assert.equal(readVipNavigationEntry(entry), entry);
        const signInUrl = new URL(
            vipSignInHref('vip-monthly', '/hub/vip-membership/monthly', {
                entry,
                next: '/hub/messenger',
            }),
            'https://smarter.poker'
        );
        assert.equal(
            signInUrl.searchParams.get('redirect'),
            `/hub/vip-membership/monthly?entry=${entry}&next=%2Fhub%2Fmessenger`
        );
    }
});

// ═══════════════════════════════════════════════════════════════════════════
// ITEM 5: Daily Digest $1 VIP Conversion Funnel & Channel/Wallet Breakdown
// ═══════════════════════════════════════════════════════════════════════════

test('Item 5: Daily Digest renders $1 VIP funnel rows and channel/payment breakdowns when present, n/a and no empty breakdown rows when absent, and NEVER mentions declined cards or failed payments', () => {
    const salesSection = SECTION_DEFS.find((s) => s.title === 'Sales And VIP');
    assert.ok(salesSection);

    // 1. Historical snapshot without vip_funnel: rows show n/a, breakdowns are omitted
    const legacyDigest = {
        day: '2026-12-15',
        day_label: 'Tuesday, Dec 15',
        metrics: {
            window: { start: '2026-12-15T06:00:00Z', end: '2026-12-16T06:00:00Z' },
            sales: { revenue_usd: 20, vip_new: { count: 1, usd: 1 } },
        },
        attention: [],
        generated_at: '2026-12-16T12:00:00Z',
    };
    const legacyRows = Object.fromEntries(sectionRows(salesSection, legacyDigest).map((r) => [r.label, r.value]));
    assert.equal(legacyRows['$1 VIP Offer Seen'], 'n/a');
    assert.equal(legacyRows['$1 VIP Checkouts Started'], 'n/a');
    assert.equal(legacyRows['$1 VIP Stripe Sessions Opened'], 'n/a');
    assert.equal(legacyRows['$1 VIP Seen-To-Paid Rate'], 'n/a');

    const legacyHtml = buildHtml(legacyDigest);
    const legacyText = buildText(legacyDigest);
    assert.ok(!legacyHtml.includes('$1 VIP Checkouts By Entry Channel'));
    assert.ok(!legacyHtml.includes('$1 VIP Signups By Payment Method'));
    assert.ok(!legacyText.includes('$1 VIP Checkouts By Entry Channel'));
    assert.ok(!legacyText.includes('$1 VIP Signups By Payment Method'));

    // 2. Populated vip_funnel snapshot: renders counts, rate, entry channels, and payment methods
    const liveDigest = {
        ...legacyDigest,
        day: '2027-01-01',
        day_label: 'Friday, Jan 1',
        metrics: {
            ...legacyDigest.metrics,
            vip_funnel: {
                offer_seen: 120,
                checkout_started: 36,
                sessions_created: 30,
                seen_to_paid_rate: 0.15,
                by_entry: { wh_menu: 14, vip_nudge_message: 12, vip_checkout_recovery: 6, vip_nudge_48h_message: 4 },
                payment_instruments: { apple_pay: 9, card: 5, link: 3, cashapp: 1 },
            },
        },
    };
    const liveRows = Object.fromEntries(sectionRows(salesSection, liveDigest).map((r) => [r.label, r.value]));
    assert.equal(liveRows['$1 VIP Offer Seen'], '120');
    assert.equal(liveRows['$1 VIP Checkouts Started'], '36');
    assert.equal(liveRows['$1 VIP Stripe Sessions Opened'], '30');
    assert.equal(liveRows['$1 VIP Seen-To-Paid Rate'], '15%');

    for (const out of [buildHtml(liveDigest, { email: true }), buildHtml(liveDigest, { email: false }), buildText(liveDigest)]) {
        assert.match(out, /\$1 VIP Offer Seen/);
        assert.match(out, /\$1 VIP Checkouts Started/);
        assert.match(out, /\$1 VIP Stripe Sessions Opened/);
        assert.match(out, /\$1 VIP Seen-To-Paid Rate/);
        assert.match(out, /\$1 VIP Checkouts By Entry Channel/);
        assert.match(out, /wh menu 14, vip nudge message 12, vip checkout recovery 6, vip nudge 48h message 4/);
        assert.match(out, /\$1 VIP Signups By Payment Method/);
        assert.match(out, /apple pay 9, card 5, link 3, cashapp 1/);
        assert.doesNotMatch(out, /declined card|payment failed|past-due/i);
        assert.doesNotMatch(out, /\u2014/);
    }
});
