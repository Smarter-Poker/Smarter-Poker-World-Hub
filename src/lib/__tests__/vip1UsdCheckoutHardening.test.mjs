import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import ts from 'typescript';

import {
  cancelOrphanedIncompleteVipSubscription,
  extractOpenSessionIdentities,
  healUserExpiredVipClaimAndIncompleteSubscriptions,
  inspectIncompleteVipSubscription,
  sweepExpiredVipClaimsAndIncompleteSubscriptions,
} from '../store/vipIncompleteSubscriptionRecovery.mjs';
import {
  createCodedCheckoutError,
  extractStoreCheckoutError,
  normalizeVipCheckoutErrorCode,
  resolveCheckoutFailureReason,
} from '../store/vipCheckoutError.mjs';
import { readVipIntroEligibility } from '../store/vipIntroEligibility.js';
import { readVipNavigationEntry, vipSignInHref } from '../store/vipNavigation.mjs';
import { safeHubReturnPath } from '../store/phoneWelcomeOfferTerms.mjs';
import {
  normalizeVerifiedCheckoutSession,
  subscriptionCheckoutOfferConfirmation,
} from '../store/verifiedCheckoutUrl.mjs';
import { VIP_MONTHLY_VERSION } from '../store/vipSignupPromo.mjs';
import { VIP_INTRO_OFFER } from '../store/vipIntroOffer.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const USER_ID = '11111111-1111-4111-8111-111111111111';
const CUSTOMER_ID = 'cus_VrSNNMOSStRG8M';

// ═══════════════════════════════════════════════════════════════════════════
// 1. vipIncompleteSubscriptionRecovery.mjs
// ═══════════════════════════════════════════════════════════════════════════

test('inspectIncompleteVipSubscription auto-cancels orphaned unpaid non-processing incomplete subscription when no Checkout Session is open', async () => {
  const canceledCalls = [];
  const stripe = {
    invoices: {
      retrieve: async (id, opts) => {
        assert.equal(id, 'in_declined_1');
        assert.deepEqual(opts, { expand: ['payment_intent'] });
        return {
          id: 'in_declined_1',
          paid: false,
          status: 'open',
          payment_intent: { id: 'pi_declined_1', status: 'requires_payment_method' },
        };
      },
    },
    subscriptions: {
      cancel: async (subId, params, opts) => {
        canceledCalls.push({ subId, params, opts });
        return { id: subId, status: 'canceled' };
      },
    },
  };

  const result = await inspectIncompleteVipSubscription({
    stripe,
    subscription: {
      id: 'sub_declined_1',
      status: 'incomplete',
      latest_invoice: 'in_declined_1',
      metadata: { checkout_request_id: 'vip-monthly-req-old01' },
    },
    openSessionSubscriptionIds: new Set(),
    openSessionRequestIds: new Set(),
  });

  assert.equal(result.action, 'cancel');
  assert.equal(result.canceled, true);
  assert.equal(canceledCalls.length, 1);
  assert.deepEqual(canceledCalls[0], {
    subId: 'sub_declined_1',
    params: { invoice_now: false, prorate: false },
    opts: { idempotencyKey: 'commerce:vip-incomplete-cleanup:sub_declined_1' },
  });
});

test('inspectIncompleteVipSubscription defers to open_session without canceling when an open Checkout Session still owns the subscription', async () => {
  let cancelCalled = false;
  const stripe = {
    invoices: {
      retrieve: async () => ({
        id: 'in_open_1',
        paid: false,
        status: 'open',
        payment_intent: { id: 'pi_open_1', status: 'requires_payment_method' },
      }),
    },
    subscriptions: {
      cancel: async () => {
        cancelCalled = true;
      },
    },
  };

  const bySubId = await inspectIncompleteVipSubscription({
    stripe,
    subscription: {
      id: 'sub_open_1',
      status: 'incomplete',
      latest_invoice: 'in_open_1',
    },
    openSessionSubscriptionIds: new Set(['sub_open_1']),
  });
  assert.equal(bySubId.action, 'open_session');
  assert.equal(cancelCalled, false);

  const { openSessionSubscriptionIds, openSessionRequestIds } = extractOpenSessionIdentities(
    [
      {
        id: 'cs_live_open_1',
        status: 'open',
        payment_status: 'unpaid',
        mode: 'subscription',
        subscription: null,
        metadata: {
          type: 'subscription',
          user_id: USER_ID,
          checkout_request_id: 'vip-monthly-req-live01',
        },
      },
    ],
    { userId: USER_ID }
  );
  const byReqId = await inspectIncompleteVipSubscription({
    stripe,
    subscription: {
      id: 'sub_open_2',
      status: 'incomplete',
      latest_invoice: 'in_open_1',
      metadata: { checkout_request_id: 'vip-monthly-req-live01' },
    },
    openSessionSubscriptionIds,
    openSessionRequestIds,
  });
  assert.equal(byReqId.action, 'open_session');
  assert.equal(cancelCalled, false);
});

test('inspectIncompleteVipSubscription blocks and NEVER cancels when invoice is paid or payment_intent is processing/requires_capture (ACH in flight)', async () => {
  let cancelCalled = false;
  const mkStripe = (invoiceObj) => ({
    invoices: { retrieve: async () => invoiceObj },
    subscriptions: {
      cancel: async () => {
        cancelCalled = true;
      },
    },
  });

  for (const invoiceObj of [
    { id: 'in_paid', paid: true, status: 'paid', payment_intent: { id: 'pi_1', status: 'succeeded' } },
    { id: 'in_paid2', paid: false, status: 'paid', payment_intent: null },
    { id: 'in_ach', paid: false, status: 'open', payment_intent: { id: 'pi_ach', status: 'processing' } },
    { id: 'in_cap', paid: false, status: 'open', payment_intent: { id: 'pi_cap', status: 'requires_capture' } },
  ]) {
    const res = await inspectIncompleteVipSubscription({
      stripe: mkStripe(invoiceObj),
      subscription: { id: 'sub_inflight', status: 'incomplete', latest_invoice: invoiceObj.id },
      openSessionSubscriptionIds: new Set(['sub_inflight']),
    });
    assert.equal(res.action, 'block', invoiceObj.id);
    assert.equal(cancelCalled, false, invoiceObj.id);
  }
});

test('inspectIncompleteVipSubscription fails closed with unknown when invoice cannot be verified', async () => {
  const failingStripe = {
    invoices: {
      retrieve: async () => {
        throw new Error('Stripe API timeout');
      },
    },
    subscriptions: { cancel: async () => {} },
  };
  const errOutcome = await inspectIncompleteVipSubscription({
    stripe: failingStripe,
    subscription: { id: 'sub_unreadable', status: 'incomplete', latest_invoice: 'in_err' },
    openSessionSubscriptionIds: new Set(),
  });
  assert.equal(errOutcome.action, 'unknown');

  const missingInvoiceOutcome = await inspectIncompleteVipSubscription({
    stripe: failingStripe,
    subscription: { id: 'sub_no_inv', status: 'incomplete', latest_invoice: null },
    openSessionSubscriptionIds: new Set(),
  });
  assert.equal(missingInvoiceOutcome.action, 'unknown');

  // Idempotent resource_missing during cancel when subscription already canceled
  const alreadyCanceled = await cancelOrphanedIncompleteVipSubscription(
    {
      subscriptions: {
        cancel: async () => {
          const e = new Error('No such subscription');
          e.code = 'resource_missing';
          throw e;
        },
        retrieve: async (id) => ({ id, status: 'canceled' }),
      },
    },
    'sub_race_done'
  );
  assert.equal(alreadyCanceled.status, 'canceled');
});

test('sweepExpiredVipClaimsAndIncompleteSubscriptions cancels orphaned incomplete subscriptions, deletes expired open/initializing claims, and protects admitting/open-session/paid claims', async () => {
  const nowMs = Date.parse('2027-01-01T04:00:00Z');
  const pastIso = '2027-01-01T02:00:00Z';
  const futureIso = '2027-01-01T05:00:00Z';

  const claims = [
    // 1. Expired open claim with orphaned incomplete sub (@timo1984 case) -> cancel sub & delete claim
    { user_id: 'u-timo', request_id: 'req-timo', state: 'open', session_id: 'cs_expired_timo', expires_at: pastIso },
    // 2. Expired initializing claim with null customer & null session -> delete claim
    { user_id: 'u-init', request_id: 'req-init', state: 'initializing', session_id: null, expires_at: pastIso },
    // 3. Admitting claim (even with old expires_at) -> MUST NEVER be queried or deleted
    { user_id: 'u-admit', request_id: 'req-admit', state: 'admitting', session_id: 'cs_admit', expires_at: pastIso },
    // 4. Expired claim whose Stripe session is actually PAID -> MUST NOT be deleted
    { user_id: 'u-paid', request_id: 'req-paid', state: 'open', session_id: 'cs_paid_late', expires_at: pastIso },
    // 5. Expired claim whose Stripe session is still OPEN -> MUST NOT be deleted
    { user_id: 'u-still-open', request_id: 'req-open', state: 'open', session_id: 'cs_still_open', expires_at: pastIso },
    // 6. Unexpired claim -> MUST NOT be touched
    { user_id: 'u-fresh', request_id: 'req-fresh', state: 'open', session_id: 'cs_fresh', expires_at: futureIso },
  ];

  const profiles = [
    { id: 'u-timo', stripe_customer_id: CUSTOMER_ID },
    { id: 'u-init', stripe_customer_id: null },
    { id: 'u-paid', stripe_customer_id: 'cus_paid' },
    { id: 'u-still-open', stripe_customer_id: 'cus_still_open' },
  ];

  const events = [];
  const supabase = {
    from(table) {
      if (table === 'vip_subscription_checkout_claims') {
        const f = { states: null, ltIso: null, userId: null, reqId: null, mode: 'select' };
        const q = {
          select() { return q; },
          in(col, vals) { if (col === 'state') f.states = vals; return q; },
          lt(col, val) { if (col === 'expires_at') f.ltIso = val; return q; },
          eq(col, val) {
            if (col === 'user_id') f.userId = val;
            if (col === 'request_id') f.reqId = val;
            return q;
          },
          order() { return q; },
          limit(n) {
            const matched = claims
              .filter((c) => (!f.states || f.states.includes(c.state)) && (!f.ltIso || c.expires_at < f.ltIso))
              .slice(0, n);
            return Promise.resolve({ data: matched, error: null });
          },
          delete() { f.mode = 'delete'; return q; },
          then(resolve, reject) {
            if (f.mode === 'delete') {
              assert.deepEqual(f.states, ['open', 'initializing'], 'delete must strictly guard state IN (open, initializing)');
              const idx = claims.findIndex(
                (c) => c.user_id === f.userId && c.request_id === f.reqId && f.states.includes(c.state)
              );
              let deleted = [];
              if (idx >= 0) {
                events.push(`delete:${claims[idx].user_id}`);
                deleted = [claims.splice(idx, 1)[0]];
              }
              return Promise.resolve({ data: deleted, error: null }).then(resolve, reject);
            }
            return Promise.resolve({ data: [], error: null }).then(resolve, reject);
          },
        };
        return q;
      }
      if (table === 'profiles') {
        return {
          select: () => ({
            in: (_col, ids) =>
              Promise.resolve({ data: profiles.filter((p) => ids.includes(p.id)), error: null }),
          }),
        };
      }
      throw new Error(`Unexpected table ${table}`);
    },
  };

  const stripe = {
    checkout: {
      sessions: {
        list: async ({ customer }) => ({
          has_more: false,
          data:
            customer === 'cus_still_open'
              ? [{ id: 'cs_still_open', status: 'open', payment_status: 'unpaid', mode: 'subscription' }]
              : [],
        }),
        retrieve: async (sessionId) => {
          if (sessionId === 'cs_expired_timo') return { id: sessionId, status: 'expired', payment_status: 'unpaid' };
          if (sessionId === 'cs_paid_late') return { id: sessionId, status: 'complete', payment_status: 'paid' };
          if (sessionId === 'cs_still_open') return { id: sessionId, status: 'open', payment_status: 'unpaid' };
          return { id: sessionId, status: 'expired', payment_status: 'unpaid' };
        },
      },
    },
    subscriptions: {
      list: async ({ customer }) => ({
        has_more: false,
        data:
          customer === CUSTOMER_ID
            ? [
                {
                  id: 'sub_timo_orphan',
                  status: 'incomplete',
                  latest_invoice: 'in_timo_unpaid',
                  metadata: { vip_tier: 'monthly', type: 'subscription' },
                },
              ]
            : [],
      }),
      cancel: async (subId) => {
        events.push(`cancel:${subId}`);
        return { id: subId, status: 'canceled' };
      },
    },
    invoices: {
      retrieve: async () => ({
        id: 'in_timo_unpaid',
        paid: false,
        status: 'open',
        payment_intent: { id: 'pi_timo_declined', status: 'requires_payment_method' },
      }),
    },
  };

  const summary = await sweepExpiredVipClaimsAndIncompleteSubscriptions({
    stripe,
    supabase,
    limit: 15,
    now: new Date(nowMs),
  });

  assert.equal(summary.canceledSubscriptions, 1);
  assert.equal(summary.deletedClaims, 2);
  // Cancel happens BEFORE delete for u-timo!
  assert.deepEqual(events, ['cancel:sub_timo_orphan', 'delete:u-timo', 'delete:u-init']);
  // Admitting, paid, still-open, and fresh claims all remain untouched
  assert.deepEqual(
    claims.map((c) => c.user_id).sort(),
    ['u-admit', 'u-fresh', 'u-paid', 'u-still-open']
  );
});

// ═══════════════════════════════════════════════════════════════════════════
// 2. Real Route Execution: create-checkout-session.js
//    - Orphaned incomplete cleanup (@timo1984 23h lockout fix)
//    - One-tap cross-tab same-intent open-session auto-resume (zero quota burn)
//    - 60-to-65m expired state='open' claim grace dead-zone inline release
// ═══════════════════════════════════════════════════════════════════════════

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

function buildCreateCheckoutHarness({
  stripeSubscriptions = [],
  stripeOpenSessions = [],
  retrievedSessionsById = {},
  claimRow = null,
  localVipSubRows = [],
} = {}) {
  const state = {
    claim: claimRow ? { ...claimRow } : null,
    canceledSubs: [],
    createdSessions: [],
    rateLimitHits: [],
    openSessionsListCalls: 0,
  };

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
    subscriptions: {
      list: async () => ({ data: stripeSubscriptions, has_more: false }),
      cancel: async (subId, params, opts) => {
        state.canceledSubs.push({ subId, params, opts });
        return { id: subId, status: 'canceled' };
      },
    },
    invoices: {
      retrieve: async (invId) => {
        if (invId === 'in_processing') {
          return { id: invId, paid: false, status: 'open', payment_intent: { id: 'pi_p', status: 'processing' } };
        }
        return {
          id: invId,
          paid: false,
          status: 'open',
          payment_intent: { id: 'pi_declined', status: 'requires_payment_method' },
        };
      },
    },
    paymentMethods: {
      list: async () => ({ data: [] }),
    },
    checkout: {
      sessions: {
        list: async () => {
          state.openSessionsListCalls += 1;
          return { data: stripeOpenSessions, has_more: false };
        },
        retrieve: async (id) => {
          if (retrievedSessionsById[id]) return retrievedSessionsById[id];
          throw Object.assign(new Error('No such checkout.session'), { code: 'resource_missing' });
        },
        create: async (config, opts) => {
          const id = `cs_test_created${state.createdSessions.length + 1}`;
          const created = {
            id,
            status: 'open',
            payment_status: 'unpaid',
            url: `https://checkout.stripe.com/c/pay/${id}`,
            expires_at: config.expires_at,
            metadata: config.metadata,
          };
          state.createdSessions.push({ config, opts, session: created });
          return created;
        },
      },
    },
  };

  const db = {
    auth: {
      admin: {
        getUserById: async (uid) => ({
          data: { user: { id: uid, email: 'timo@example.com', email_confirmed_at: '2026-12-01T00:00:00Z' } },
          error: null,
        }),
      },
    },
    from(table) {
      if (table === 'profiles') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: USER_ID,
                  stripe_customer_id: CUSTOMER_ID,
                  email: 'timo@example.com',
                  username: 'timo1984',
                  is_vip: false,
                  vip_tier: null,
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
          _inStatuses: null,
          select() { return q; },
          eq() { return q; },
          not() { return q; },
          in(_col, vals) { q._inStatuses = vals; return Promise.resolve({ data: localVipSubRows, error: null }); },
          limit() { return Promise.resolve({ data: localVipSubRows, error: null }); },
        };
        return q;
      }
      if (table === 'ca_bankroll_challenge_entries') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
            }),
          }),
        };
      }
      if (table === 'rate_limit_buckets') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
            }),
          }),
        };
      }
      if (table === 'vip_subscription_checkout_claims') {
        const f = { mode: 'select', stateEq: null, sessionIdEq: null, sessionNull: false };
        const q = {
          select() {
            if (f.mode === 'delete') {
              if (
                state.claim &&
                (!f.stateEq || state.claim.state === f.stateEq) &&
                (!f.sessionIdEq || state.claim.session_id === f.sessionIdEq) &&
                (!f.sessionNull || state.claim.session_id === null)
              ) {
                const old = state.claim;
                state.claim = null;
                return Promise.resolve({ data: [old], error: null });
              }
              return Promise.resolve({ data: [], error: null });
            }
            return q;
          },
          delete() { f.mode = 'delete'; return q; },
          eq(col, val) {
            if (col === 'state') f.stateEq = val;
            if (col === 'session_id') f.sessionIdEq = val;
            return q;
          },
          is(col, val) {
            if (col === 'session_id' && val === null) f.sessionNull = true;
            return q;
          },
          lte() { return q; },
          maybeSingle: async () => ({ data: state.claim ? { ...state.claim } : null, error: null }),
        };
        return q;
      }
      throw new Error(`Unexpected DB table: ${table}`);
    },
    async rpc(name, args) {
      if (name === 'vip_running_term_blocks_card_checkout') {
        return { data: false, error: null };
      }
      if (name === 'claim_vip_subscription_checkout') {
        if (state.claim) {
          if (state.claim.request_id === args.p_request_id && state.claim.intent_hash === args.p_intent_hash) {
            return {
              data: {
                claimed: false,
                state: state.claim.state,
                session_id: state.claim.session_id,
                session_url: state.claim.session_url,
              },
              error: null,
            };
          }
          return { data: { claimed: false, state: 'conflict' }, error: null };
        }
        state.claim = {
          user_id: args.p_user_id,
          request_id: args.p_request_id,
          intent_hash: args.p_intent_hash,
          state: 'initializing',
          session_id: null,
          session_url: null,
        };
        return { data: { claimed: true, state: 'initializing' }, error: null };
      }
      if (name === 'complete_vip_subscription_checkout') {
        state.claim = {
          ...(state.claim || {}),
          user_id: args.p_user_id,
          request_id: args.p_request_id,
          state: 'open',
          session_id: args.p_session_id,
          session_url: args.p_session_url,
          expires_at: args.p_expires_at,
        };
        return { data: true, error: null };
      }
      if (name === 'release_vip_subscription_checkout') {
        if (state.claim?.request_id === args.p_request_id && state.claim.state !== 'admitting') {
          state.claim = null;
        }
        return { data: true, error: null };
      }
      if (name === 'check_rate_limit_strict') {
        state.rateLimitHits.push(args.p_key);
        return { data: true, error: null };
      }
      throw new Error(`Unexpected RPC: ${name}`);
    },
  };

  const prevEnv = {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
    NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY,
    VERCEL_ENV: process.env.VERCEL_ENV,
  };
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://fixture.supabase.invalid';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'fixture_service_role';
  process.env.STRIPE_SECRET_KEY = 'sk_test_fixture_key';
  process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY = 'pk_test_fixture_key';
  process.env.VERCEL_ENV = 'preview';

  const handler = compileApiRoute('pages/api/store/create-checkout-session.js', (spec) => {
    if (spec === 'stripe') return class { constructor() { return stripe; } };
    if (spec.endsWith('/supabaseServerClient')) return { createClient: () => db };
    if (spec.endsWith('/serverAuth')) {
      return {
        getServerUserWithFallback: async () => ({
          user: { id: USER_ID, email: 'timo@example.com', email_confirmed_at: '2026-12-01T00:00:00Z' },
          error: null,
        }),
      };
    }
    if (spec.endsWith('/apiRateLimit')) return { LIMITS: {}, applyRateLimit: () => true };
    if (spec.endsWith('/apiErrorHandler')) return { reportApiError() {} };
    if (spec.endsWith('/stripeRuntimeMode')) {
      return { inspectStripeRuntime: () => ({ ready: true }), isProductionRuntime: () => false };
    }
    return undefined;
  });

  const restoreEnv = () => {
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  };

  const offerConfirmation = subscriptionCheckoutOfferConfirmation(USER_ID, {
    id: 'vip-monthly',
    interval: 'month',
    price: 20,
    introCents: VIP_INTRO_OFFER.firstPeriodCents,
  });

  const callRoute = async ({ requestId = 'vip-monthly-req-00001', headers = {}, bodyOverrides = {} } = {}) => {
    const res = {
      headers: {},
      setHeader(k, v) { this.headers[k] = v; },
      status(code) { this.code = code; return this; },
      json(payload) { this.body = payload; return this; },
    };
    await handler(
      {
        method: 'POST',
        headers: {
          authorization: 'Bearer fixture_token',
          'x-checkout-request-id': requestId,
          'x-vip-terms': VIP_MONTHLY_VERSION,
          'x-vip-allow-same-intent-resume': '1',
          ...headers,
        },
        body: {
          type: 'subscription',
          items: [{ plan: 'vip-monthly' }],
          offerConfirmation,
          ...bodyOverrides,
        },
      },
      res
    );
    return res;
  };

  return { state, offerConfirmation, callRoute, restoreEnv };
}

test('create-checkout-session auto-cancels orphaned unpaid incomplete subscription (@timo1984 23h lockout fix) and reuses openSessions list once', async () => {
  const h = buildCreateCheckoutHarness({
    localVipSubRows: [{ stripe_subscription_id: 'sub_orphan_timo', status: 'incomplete' }],
    stripeSubscriptions: [
      {
        id: 'sub_orphan_timo',
        status: 'incomplete',
        latest_invoice: 'in_declined_timo',
        metadata: { type: 'subscription', vip_tier: 'monthly', user_id: USER_ID },
      },
    ],
    stripeOpenSessions: [],
  });
  try {
    const res = await h.callRoute({ requestId: 'vip-monthly-timo-retry01' });
    assert.equal(res.code, 200);
    assert.equal(res.body.success, true);
    assert.equal(h.state.canceledSubs.length, 1);
    assert.equal(h.state.canceledSubs[0].subId, 'sub_orphan_timo');
    assert.equal(h.state.openSessionsListCalls, 1, 'open Checkout Sessions must only be listed once per request');
    assert.equal(h.state.createdSessions.length, 1);
  } finally {
    h.restoreEnv();
  }
});

test('create-checkout-session still blocks incomplete subscription when ACH payment_intent is processing', async () => {
  const h = buildCreateCheckoutHarness({
    stripeSubscriptions: [
      {
        id: 'sub_ach_inflight',
        status: 'incomplete',
        latest_invoice: 'in_processing',
        metadata: { type: 'subscription', vip_tier: 'monthly', user_id: USER_ID },
      },
    ],
  });
  try {
    const res = await h.callRoute({ requestId: 'vip-monthly-ach-attempt1' });
    assert.equal(res.code, 409);
    assert.equal(res.body.error.code, 'ACTIVE_SUBSCRIPTION_EXISTS');
    assert.equal(h.state.canceledSubs.length, 0);
    assert.equal(h.state.createdSessions.length, 0);
  } finally {
    h.restoreEnv();
  }
});

test('create-checkout-session performs 1-round-trip cross-tab same-intent open-session resume without canceling incomplete sub or burning 5/24h quota', async () => {
  // First create a normal session to obtain the exact server intent hash
  const bootstrap = buildCreateCheckoutHarness();
  let exactIntentHash;
  let openSessionUrl;
  let openSessionId;
  try {
    const first = await bootstrap.callRoute({ requestId: 'vip-monthly-tab1-request' });
    assert.equal(first.code, 200);
    exactIntentHash = bootstrap.state.claim.intent_hash;
    openSessionId = first.body.data.session_id;
    openSessionUrl = first.body.data.url;
  } finally {
    bootstrap.restoreEnv();
  }

  // Now simulate Tab 2 (e.g. Messenger target="_blank") with a DIFFERENT checkoutRequestId,
  // while Tab 1's Checkout Session is still open AND has a declined-attempt incomplete subscription!
  const tab2 = buildCreateCheckoutHarness({
    stripeSubscriptions: [
      {
        id: 'sub_tab1_attempt',
        status: 'incomplete',
        latest_invoice: 'in_tab1_declined',
        metadata: {
          type: 'subscription',
          vip_tier: 'monthly',
          user_id: USER_ID,
          checkout_request_id: 'vip-monthly-tab1-request',
          checkout_intent_hash: exactIntentHash,
        },
      },
    ],
    stripeOpenSessions: [
      {
        id: openSessionId,
        status: 'open',
        payment_status: 'unpaid',
        mode: 'subscription',
        subscription: 'sub_tab1_attempt',
        url: openSessionUrl,
        expires_at: Math.floor(Date.now() / 1000) + 1800,
        metadata: {
          type: 'subscription',
          vip_tier: 'monthly',
          user_id: USER_ID,
          checkout_request_id: 'vip-monthly-tab1-request',
          checkout_intent_hash: exactIntentHash,
          vip_terms_version: VIP_MONTHLY_VERSION,
        },
      },
    ],
    claimRow: {
      user_id: USER_ID,
      request_id: 'vip-monthly-tab1-request',
      intent_hash: exactIntentHash,
      state: 'open',
      session_id: openSessionId,
      session_url: openSessionUrl,
    },
  });

  try {
    const newTabRequestId = 'vip-monthly-tab2-messenger';
    const res = await tab2.callRoute({ requestId: newTabRequestId });
    assert.equal(res.code, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.duplicate, true);
    assert.equal(res.body.resumed, true);
    assert.equal(res.body.data.session_id, openSessionId);
    assert.equal(res.body.data.request_id, newTabRequestId);
    assert.equal(res.body.data.url, openSessionUrl);

    // Passes strict client-side request/session/offer binding!
    const verifiedClientSession = normalizeVerifiedCheckoutSession(
      res.body,
      newTabRequestId,
      tab2.offerConfirmation
    );
    assert.ok(verifiedClientSession, 'normalizeVerifiedCheckoutSession must accept resumed cross-tab response');
    assert.equal(verifiedClientSession.sessionId, openSessionId);
    assert.equal(verifiedClientSession.url, openSessionUrl);

    // Incomplete subscription owned by open session is NOT canceled, no new session created, ZERO quota burned,
    // and mutex retains original session request_id for webhook admission!
    assert.equal(tab2.state.canceledSubs.length, 0);
    assert.equal(tab2.state.createdSessions.length, 0);
    assert.equal(tab2.state.rateLimitHits.length, 0, 'resuming an open session must NEVER increment 5/24h intro quota');
    assert.equal(tab2.state.claim.request_id, 'vip-monthly-tab1-request');
    assert.equal(tab2.state.claim.session_id, openSessionId);
  } finally {
    tab2.restoreEnv();
  }
});

test('create-checkout-session releases 60-to-65m expired state=open claim dead zone inline and starts fresh checkout immediately', async () => {
  const h = buildCreateCheckoutHarness({
    stripeOpenSessions: [],
    retrievedSessionsById: {
      cs_test_dead61m: {
        id: 'cs_test_dead61m',
        status: 'expired',
        payment_status: 'unpaid',
        mode: 'subscription',
      },
    },
    claimRow: {
      user_id: USER_ID,
      request_id: 'vip-monthly-61m-old-req',
      intent_hash: 'f'.repeat(64),
      state: 'open',
      session_id: 'cs_test_dead61m',
      session_url: 'https://checkout.stripe.com/c/pay/cs_test_dead61m',
    },
  });

  try {
    const res = await h.callRoute({ requestId: 'vip-monthly-61m-fresh-req' });
    assert.equal(res.code, 200);
    assert.equal(res.body.success, true);
    assert.equal(h.state.createdSessions.length, 1);
    assert.equal(h.state.claim.request_id, 'vip-monthly-61m-fresh-req');
    assert.equal(h.state.claim.session_id, res.body.data.session_id);
  } finally {
    h.restoreEnv();
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// 3. handleCheckoutExpired in pages/api/store/webhooks/stripe.js
// ═══════════════════════════════════════════════════════════════════════════

test('handleCheckoutExpired releases open/initializing subscription claims (never admitting) and cancels unpaid incomplete Stripe subscriptions', async () => {
  const deletedFilters = [];
  const canceledSubs = [];
  let subToReturn = {
    id: 'sub_expired_webhook',
    status: 'incomplete',
    latest_invoice: 'in_expired_unpaid',
    metadata: { type: 'subscription', vip_tier: 'monthly', user_id: USER_ID },
  };
  let invoiceToReturn = {
    id: 'in_expired_unpaid',
    paid: false,
    status: 'open',
    payment_intent: { id: 'pi_exp', status: 'requires_payment_method' },
  };

  const stripe = {
    webhooks: {
      constructEvent: (rawBody) => JSON.parse(rawBody.toString('utf8')),
    },
    subscriptions: {
      retrieve: async () => subToReturn,
      cancel: async (subId, params, opts) => {
        canceledSubs.push({ subId, params, opts });
        return { id: subId, status: 'canceled' };
      },
    },
    invoices: {
      retrieve: async () => invoiceToReturn,
    },
  };

  const db = {
    from(table) {
      assert.equal(table, 'vip_subscription_checkout_claims');
      const f = {};
      const q = {
        delete() { return q; },
        eq(col, val) { f[col] = val; return q; },
        in(col, vals) {
          f[col] = vals;
          deletedFilters.push({ ...f });
          return Promise.resolve({ error: null });
        },
      };
      return q;
    },
    async rpc(name) {
      if (name === 'claim_stripe_webhook_event') return { data: { claimed: true }, error: null };
      if (name === 'complete_stripe_webhook_event') return { data: null, error: null };
      if (name === 'fail_stripe_webhook_event') return { data: null, error: null };
      throw new Error(`Unexpected webhook RPC: ${name}`);
    },
  };

  const prevSecret = process.env.STRIPE_SECRET_KEY;
  const prevWhSecret = process.env.STRIPE_WEBHOOK_SECRET;
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevSvc = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.STRIPE_SECRET_KEY = 'sk_test_webhook';
  process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_secret';
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://fixture.supabase.invalid';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'fixture_svc';

  try {
    const webhookHandler = compileApiRoute('pages/api/store/webhooks/stripe.js', (spec) => {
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
        return {
          inspectStripeRuntime: () => ({ ready: true }),
          stripeEventModeAllowed: () => true,
        };
      }
      return undefined;
    });

    const invokeExpiredEvent = async (eventObj) => {
      const payloadBuf = Buffer.from(JSON.stringify(eventObj), 'utf8');
      const listeners = {};
      const req = {
        method: 'POST',
        headers: { 'stripe-signature': 't=1,v1=sig' },
        on(ev, fn) {
          listeners[ev] = fn;
          if (ev === 'end') {
            queueMicrotask(() => {
              listeners.data?.(payloadBuf);
              listeners.end?.();
            });
          }
          return req;
        },
        off() { return req; },
      };
      const res = {
        setHeader() {},
        status(code) { this.code = code; return this; },
        json(body) { this.body = body; return this; },
      };
      await webhookHandler(req, res);
      return res;
    };

    const res1 = await invokeExpiredEvent({
      id: 'evt_expired_vip_001',
      type: 'checkout.session.expired',
      data: {
        object: {
          id: 'cs_expired_vip_001',
          mode: 'subscription',
          status: 'expired',
          payment_status: 'unpaid',
          subscription: 'sub_expired_webhook',
          metadata: { type: 'subscription', vip_tier: 'monthly', user_id: USER_ID },
        },
      },
    });
    assert.equal(res1.code, 200);
    assert.equal(deletedFilters.length, 1);
    assert.deepEqual(deletedFilters[0], {
      session_id: 'cs_expired_vip_001',
      state: ['open', 'initializing'],
    });
    assert.equal(canceledSubs.length, 1);
    assert.equal(canceledSubs[0].subId, 'sub_expired_webhook');

    // Paid or processing incomplete subscription on expired session is NEVER canceled
    invoiceToReturn = {
      id: 'in_expired_ach',
      paid: false,
      status: 'open',
      payment_intent: { id: 'pi_ach', status: 'processing' },
    };
    const res2 = await invokeExpiredEvent({
      id: 'evt_expired_vip_002',
      type: 'checkout.session.expired',
      data: {
        object: {
          id: 'cs_expired_vip_002',
          mode: 'subscription',
          status: 'expired',
          payment_status: 'unpaid',
          subscription: 'sub_expired_webhook',
          metadata: { type: 'subscription', vip_tier: 'monthly', user_id: USER_ID },
        },
      },
    });
    assert.equal(res2.code, 200);
    assert.equal(canceledSubs.length, 1, 'processing ACH incomplete sub must never be canceled');
  } finally {
    if (prevSecret === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = prevSecret;
    if (prevWhSecret === undefined) delete process.env.STRIPE_WEBHOOK_SECRET;
    else process.env.STRIPE_WEBHOOK_SECRET = prevWhSecret;
    if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
    if (prevSvc === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevSvc;
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// 4. readVipIntroEligibility & vip-membership-status / vip-lapse wiring
// ═══════════════════════════════════════════════════════════════════════════

test('readVipIntroEligibility ignores never-paid incomplete and incomplete_expired rows while counting active, canceled, past_due, trialing, and legacy statusless mock rows', async () => {
  const mkDb = (rows) => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          not: () => ({
            not: () => ({
              limit: async () => ({ data: rows, error: null }),
            }),
          }),
        }),
      }),
    }),
  });

  assert.equal(await readVipIntroEligibility(mkDb([]), USER_ID), true);
  assert.equal(
    await readVipIntroEligibility(
      mkDb([
        { stripe_subscription_id: 'sub_inc_1', status: 'incomplete' },
        { stripe_subscription_id: 'sub_incexp_2', status: 'incomplete_expired' },
      ]),
      USER_ID
    ),
    true,
    'never-paid incomplete / incomplete_expired rows must not forfeit $1 intro eligibility'
  );

  for (const usedStatus of ['active', 'canceled', 'past_due', 'trialing', 'unpaid', 'paused']) {
    assert.equal(
      await readVipIntroEligibility(
        mkDb([
          { stripe_subscription_id: 'sub_inc_1', status: 'incomplete' },
          { stripe_subscription_id: `sub_${usedStatus}`, status: usedStatus },
        ]),
        USER_ID
      ),
      false,
      `historical/live status ${usedStatus} must mark intro offer used`
    );
  }

  // Legacy mock rows without status property remain treated as historical subscriptions
  assert.equal(
    await readVipIntroEligibility(mkDb([{ stripe_subscription_id: 'sub_legacy_mock' }]), USER_ID),
    false
  );
});

test('LAW: vip-membership-status and cron/vip-lapse wire opportunistic heal, 90s sweep, and protect $1 menu offer against unpaid incomplete rows', () => {
  const statusSrc = read('pages/api/store/vip-membership-status.js');
  const lapseSrc = read('pages/api/cron/vip-lapse.js');

  assert.match(statusSrc, /healUserExpiredVipClaimAndIncompleteSubscriptions\(/);
  assert.match(statusSrc, /p_key:\s*'sweep:vip_expired_claims_90s'/);
  assert.match(statusSrc, /p_limit:\s*1,\s*p_window_seconds:\s*90/);
  assert.match(statusSrc, /sweepExpiredVipClaimsAndIncompleteSubscriptions\(/);
  assert.match(
    statusSrc,
    /rawSettlingCardStatus === 'incomplete' && !incompleteHasPaymentInFlight\s*\?\s*null\s*:\s*rawSettlingCardStatus/
  );

  assert.match(lapseSrc, /sweepExpiredVipClaimsAndIncompleteSubscriptions\(/);
  assert.match(lapseSrc, /sweptVipClaims/);
});

// ═══════════════════════════════════════════════════════════════════════════
// 5. vipCheckoutError.mjs — Error shape normalization & zero 'unknown' codes
// ═══════════════════════════════════════════════════════════════════════════

test('vipCheckoutError normalizes emailVerifiedGate (403), apiRateLimit (429), nested store errors, and client preflight errors with zero unknown blind spots', () => {
  // emailVerifiedGate flat 403 payload
  const emailErr = extractStoreCheckoutError(
    { status: 403 },
    {
      success: false,
      error: 'Email verification required',
      code: 'email_not_verified',
      message: 'Please verify your email address to complete this action.',
    }
  );
  assert.equal(emailErr.code, 'EMAIL_NOT_VERIFIED');
  assert.equal(emailErr.message, 'Please verify your email address to complete this action.');
  assert.equal(resolveCheckoutFailureReason(emailErr), 'EMAIL_NOT_VERIFIED');

  // apiRateLimit flat 429 payload (no code field)
  const rateErr = extractStoreCheckoutError(
    { status: 429 },
    {
      success: false,
      error: 'Too many requests',
      message: 'Rate limit exceeded. Please try again later.',
      retryAfter: 42,
    }
  );
  assert.equal(rateErr.code, 'RATE_LIMITED');
  assert.equal(rateErr.message, 'Rate limit exceeded. Please try again later.');
  assert.equal(resolveCheckoutFailureReason(rateErr), 'RATE_LIMITED');

  // Nested create-checkout-session error shape
  const nestedErr = extractStoreCheckoutError(
    { status: 409 },
    {
      success: false,
      error: {
        code: 'ACTIVE_SUBSCRIPTION_EXISTS',
        message: 'You already have an active VIP subscription.',
      },
    }
  );
  assert.equal(nestedErr.code, 'ACTIVE_SUBSCRIPTION_EXISTS');
  assert.equal(nestedErr.message, 'You already have an active VIP subscription.');

  // Client preflight & network errors never resolve to 'unknown'
  for (const code of [
    'AUTH_ACCOUNT_CHANGED',
    'CHECKOUT_SESSION_BIND_FAILED',
    'CHECKOUT_NAVIGATION_BLOCKED',
    'COMMERCE_REQUEST_TIMEOUT',
    'NETWORK_REQUEST_FAILED',
  ]) {
    const coded = createCodedCheckoutError(code, 'Client preflight guard');
    assert.equal(coded.code, code);
    assert.equal(resolveCheckoutFailureReason(coded), code);
  }

  assert.equal(
    resolveCheckoutFailureReason(new TypeError('Failed to fetch')),
    'NETWORK_REQUEST_FAILED'
  );
  assert.equal(resolveCheckoutFailureReason(new Error('Something unexpected')), 'CLIENT_CHECKOUT_ERROR');
  assert.notEqual(resolveCheckoutFailureReason({}), 'unknown');
  assert.equal(normalizeVipCheckoutErrorCode('email_not_verified', 403), 'EMAIL_NOT_VERIFIED');
});

// ═══════════════════════════════════════════════════════════════════════════
// 6. vipSignInHref, VipOfferCard, CheckoutStatusPanel & diamond-store UX laws
// ═══════════════════════════════════════════════════════════════════════════

test('vipSignInHref preserves backward compatibility with 1-2 args and preserves validated entry and next across sign-in while rejecting unsafe redirects', () => {
  // Exact 1-arg and 2-arg backward compatibility
  assert.equal(
    vipSignInHref('vip-monthly'),
    `/auth/login?redirect=${encodeURIComponent('/hub/vip-membership?plan=vip-monthly')}`
  );
  assert.equal(
    vipSignInHref('vip-monthly', '/hub/vip-membership/monthly'),
    `/auth/login?redirect=${encodeURIComponent('/hub/vip-membership/monthly')}`
  );

  // Preserves validated entry + next on detail route
  const messengerLogin = new URL(
    vipSignInHref('vip-monthly', '/hub/vip-membership/monthly', {
      entry: 'vip_nudge_message',
      next: '/hub/messenger',
    }),
    'https://smarter.poker'
  );
  assert.equal(
    messengerLogin.searchParams.get('redirect'),
    '/hub/vip-membership/monthly?entry=vip_nudge_message&next=%2Fhub%2Fmessenger'
  );

  // Preserves validated entry + next on picker route
  const pickerLogin = new URL(
    vipSignInHref('vip-yearly', null, {
      entry: 'ca_menu',
      next: '/hub/club-arena/clubs/demo/lobby',
    }),
    'https://smarter.poker'
  );
  assert.equal(
    pickerLogin.searchParams.get('redirect'),
    '/hub/vip-membership?plan=vip-yearly&entry=ca_menu&next=%2Fhub%2Fclub-arena%2Fclubs%2Fdemo%2Flobby'
  );

  // Rejects external / unsafe next URLs and invalid entry tags
  for (const unsafeNext of [
    'https://attacker.example/phish',
    '//attacker.example/phish',
    'javascript:alert(1)',
    '/auth/login',
    '/hub/verify-phone?next=/hub',
    '/hub/../admin',
  ]) {
    const cleaned = new URL(
      vipSignInHref('vip-monthly', '/hub/vip-membership/monthly', {
        entry: 'injected_bad_entry',
        next: unsafeNext,
      }),
      'https://smarter.poker'
    );
    assert.equal(cleaned.searchParams.get('redirect'), '/hub/vip-membership/monthly', unsafeNext);
  }
  assert.equal(readVipNavigationEntry('vip_nudge_message'), 'vip_nudge_message');
  assert.equal(readVipNavigationEntry('wh_menu'), 'wh_menu');
  assert.equal(readVipNavigationEntry('untrusted'), null);
});

test('LAW: VipOfferCard return path, CheckoutStatusPanel declined-card & 25-chip guidance, and diamond-store $20 flash + inline email verify guards are wired', () => {
  const offerCard = read('src/components/messenger/VipOfferCard.jsx');
  const statusPanel = read('src/components/diamond-store/CheckoutStatusPanel.jsx');
  const storePage = read('pages/hub/diamond-store.js');

  // Item 10: Messenger VipOfferCard carries &next=%2Fhub%2Fmessenger and passes safeHubReturnPath
  assert.match(
    offerCard,
    /VIP_OFFER_URL = `\$\{SITE\}\/hub\/vip-membership\/monthly\?entry=vip_nudge_message&next=%2Fhub%2Fmessenger`/
  );
  assert.equal(safeHubReturnPath('/hub/messenger'), '/hub/messenger');

  // Item 6-UX & Item 11: CheckoutStatusPanel declined-card guidance & post-payment 25-chip phone/club status
  assert.match(
    statusPanel,
    /If Your Bank Declined The Card Check, You Can Try Again Anytime With Apple Pay, Google Pay, Cash App Pay, Or Another Card\./
  );
  assert.match(statusPanel, /Waiting On Phone Verification \(\+25 Ready\)/);
  assert.match(statusPanel, /Waiting On Club Join \(\+25 Ready\)/);
  assert.match(statusPanel, /Verify Phone To Claim 25 Chips/);

  // Item 5, 7, 8: diamond-store inline email verification on /hub/vip-membership (!vipProduct) + $20 flash guard + VIP_INTRO_OFFER_AVAILABLE friendly toast
  assert.match(storePage, /const selectedMonthlyIntroPending =\s*vipIntroHydrating && selectedVIPPlan\?\.interval === 'month' && !selectedVIPPlan\?\.oneTime/);
  assert.match(storePage, /selectedMonthlyIntroPending\s*\?\s*'Checking Your VIP Offer\.\.\.'/);
  assert.match(storePage, /error\?\.code === 'EMAIL_NOT_VERIFIED' \|\| error\?\.code === 'VIP_INTRO_VERIFY_CONTACT'/);
  assert.match(storePage, /Verify Your Email Below To Unlock Your \$1 First Month Of VIP\./);
  assert.match(storePage, /error\?\.code === 'VIP_INTRO_OFFER_AVAILABLE'/);
  assert.match(storePage, /Your \$1 First-Month Offer Is Ready! Tap Join VIP For \$1 To Continue\./);
  assert.match(storePage, /'X-VIP-Allow-Same-Intent-Resume': '1'/);
});
