import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  applyVipPromoAward,
  extractVipWebhookFailureDiagnostics,
  hasCapturedVipPayment,
  recordVipPromoReversal,
  settlePaidVipInvoiceById,
  vipPromoAwardFor,
} from '../src/lib/store/vipPromoAwards.mjs';
import { VIP_INTRO_OFFER } from '../src/lib/store/vipIntroOffer.mjs';
import { VIP_MONTHLY_VERSION } from '../src/lib/store/vipSignupPromo.mjs';

const USER_ID = '673857f4-2c74-4b8f-9239-5174ed065db1';
const SUB_ID = 'sub_1UpqFoQMAlYoh8I4WmZ17HZN';
const CUS_ID = 'cus_VrZO2aZez01XpX';
const INV_SIGNUP = 'in_1UpqFoQMAlYoh8I4E0M6VhL6';
const INV_RENEWAL = 'in_1UpqFoQMAlYoh8I4RENEWAL1';
const PI_SIGNUP = 'pi_3UpqFoQMAlYoh8I41Sk1vsVP';
const PI_RENEWAL = 'pi_3UpqFoQMAlYoh8I4RENEWAL1';

const PERIOD_START = Math.floor(Date.UTC(2026, 11, 23, 14, 10, 56) / 1000);
const PERIOD_END = Math.floor(Date.UTC(2027, 0, 23, 14, 10, 56) / 1000);
const PAID_AT = PERIOD_START + 41;

const PAYMENT_METHODS = [
  { label: 'card', pmType: 'card', chargeId: 'ch_3UpqFoQMAlYoh8I41Card001', prefix: 'ch_' },
  { label: 'link', pmType: 'link', chargeId: 'ch_3UpqFoQMAlYoh8I41Link001', prefix: 'ch_' },
  { label: 'cashapp', pmType: 'cashapp', chargeId: 'py_3UpqFoQMAlYoh8I41VU2Jegi', prefix: 'py_' },
];

function makeSubscription({ tier = 'monthly', intro = true, invoiceId = INV_SIGNUP } = {}) {
  const unitAmount = tier === 'yearly' ? 20000 : 2000;
  const interval = tier === 'yearly' ? 'year' : 'month';
  return {
    id: SUB_ID,
    livemode: false,
    status: 'active',
    customer: CUS_ID,
    latest_invoice: invoiceId,
    current_period_start: PERIOD_START,
    current_period_end: PERIOD_END,
    metadata: {
      user_id: USER_ID,
      type: 'subscription',
      vip_tier: tier,
      vip_terms_version: VIP_MONTHLY_VERSION,
      ...(intro ? { vip_intro_offer: VIP_INTRO_OFFER.metadataValue } : {}),
    },
    items: {
      data: [{
        quantity: 1,
        price: {
          id: `price_${tier}`,
          currency: 'usd',
          unit_amount: unitAmount,
          recurring: { interval, interval_count: 1 },
        },
      }],
    },
  };
}

function makeInvoice({
  kind = 'signup',
  tier = 'monthly',
  chargeId,
  pmType,
  refunded = false,
  amountRefunded = 0,
  disputed = false,
} = {}) {
  const isSignup = kind === 'signup';
  const invoiceId = isSignup ? INV_SIGNUP : INV_RENEWAL;
  const piId = isSignup ? PI_SIGNUP : PI_RENEWAL;
  const unitAmount = tier === 'yearly' ? 20000 : 2000;
  const amountPaid = isSignup ? 100 : unitAmount;
  const interval = tier === 'yearly' ? 'year' : 'month';
  return {
    id: invoiceId,
    livemode: false,
    status: 'paid',
    paid: true,
    paid_out_of_band: false,
    currency: 'usd',
    customer: CUS_ID,
    subscription: SUB_ID,
    payment_intent: piId,
    amount_paid: amountPaid,
    billing_reason: isSignup ? 'subscription_create' : 'subscription_cycle',
    status_transitions: { paid_at: PAID_AT },
    subscription_details: {
      metadata: {
        user_id: USER_ID,
        type: 'subscription',
        vip_tier: tier,
        vip_terms_version: VIP_MONTHLY_VERSION,
      },
    },
    lines: {
      has_more: false,
      data: [{
        type: 'subscription',
        proration: false,
        quantity: 1,
        subscription: SUB_ID,
        amount: unitAmount,
        period: { start: PERIOD_START, end: PERIOD_END },
        price: {
          id: `price_${tier}`,
          currency: 'usd',
          unit_amount: unitAmount,
          recurring: { interval, interval_count: 1 },
        },
      }],
    },
    charge: {
      id: chargeId,
      livemode: false,
      status: 'succeeded',
      paid: true,
      captured: true,
      currency: 'usd',
      customer: CUS_ID,
      invoice: invoiceId,
      payment_intent: piId,
      amount: amountPaid,
      amount_captured: amountPaid,
      refunded,
      amount_refunded: amountRefunded,
      disputed,
      payment_method_details: { type: pmType },
    },
  };
}

test('payment-method matrix: card (ch_), link (ch_), and cashapp (py_) all settle signup and renewal awards', async () => {
  for (const pm of PAYMENT_METHODS) {
    // 1) $1 Intro Signup
    const signupSub = makeSubscription({ tier: 'monthly', intro: true, invoiceId: INV_SIGNUP });
    const signupInv = makeInvoice({ kind: 'signup', tier: 'monthly', chargeId: pm.chargeId, pmType: pm.pmType });
    assert.equal(hasCapturedVipPayment(signupSub, signupInv), true, `${pm.label} signup capture`);

    const signupOutcome = { projected: true, userId: USER_ID, subscription: signupSub, tier: 'monthly', status: 'active' };
    const signupAward = vipPromoAwardFor(signupOutcome, signupInv);
    assert.equal(signupAward?.kind, 'signup', `${pm.label} signup kind`);
    assert.equal(signupAward?.rpc, 'fn_sp_settle_vip_paid_invoice');
    assert.equal(signupAward?.args?.p_charge_id, pm.chargeId);

    const signupDb = {
      rpc: async (name, args) => {
        assert.equal(name, 'fn_sp_settle_vip_paid_invoice');
        assert.equal(args.p_charge_id, pm.chargeId);
        return {
          data: { success: true, status: 'qualified', diamonds_status: 'granted', diamonds: 500, chips_status: 'granted', chips: 25 },
          error: null,
        };
      },
    };
    const signupRes = await applyVipPromoAward(signupDb, signupOutcome, signupInv);
    assert.equal(signupRes.kind, 'signup');
    assert.equal(signupRes.result.chips, 25);
    assert.equal(signupRes.result.diamonds, 500);

    // 2) Monthly & Yearly Renewals (subscription_cycle)
    for (const tier of ['monthly', 'yearly']) {
      const renewalSub = makeSubscription({ tier, intro: false, invoiceId: INV_RENEWAL });
      const renewalInv = makeInvoice({ kind: 'renewal', tier, chargeId: pm.chargeId, pmType: pm.pmType });
      assert.equal(hasCapturedVipPayment(renewalSub, renewalInv), true, `${pm.label} ${tier} renewal capture`);

      const renewalOutcome = { projected: true, userId: USER_ID, subscription: renewalSub, tier, status: 'active' };
      const renewalAward = vipPromoAwardFor(renewalOutcome, renewalInv);
      assert.equal(renewalAward?.kind, 'renewal', `${pm.label} ${tier} renewal kind`);
      assert.equal(renewalAward?.args?.p_charge_id, pm.chargeId);

      const renewalDb = {
        rpc: async (name, args) => {
          assert.equal(name, 'fn_sp_settle_vip_paid_invoice');
          assert.equal(args.p_kind, 'renewal');
          assert.equal(args.p_charge_id, pm.chargeId);
          return { data: { success: true, status: 'awarded', amount: 20, diamonds: 500 }, error: null };
        },
      };
      const renewalRes = await applyVipPromoAward(renewalDb, renewalOutcome, renewalInv);
      assert.equal(renewalRes.kind, 'renewal');
      assert.equal(renewalRes.result.amount, 20);
      assert.equal(renewalRes.result.diamonds, 500);
    }
  }
});

test('Cash App Pay (py_) refunds and disputes correlate and reverse cleanly via recordVipPromoReversal', async () => {
  const pyChargeId = 'py_3UpqFoQMAlYoh8I41VU2Jegi';
  const refundedInv = makeInvoice({
    kind: 'signup',
    tier: 'monthly',
    chargeId: pyChargeId,
    pmType: 'cashapp',
    refunded: true,
    amountRefunded: 100,
  });
  const rpcCalls = [];
  const db = {
    rpc: async (name, args) => {
      rpcCalls.push({ name, args });
      return { data: true, error: null };
    },
  };
  const stripe = {
    charges: {
      retrieve: async (id) => ({
        ...refundedInv.charge,
        id,
        invoice: { ...refundedInv, charge: pyChargeId },
      }),
    },
    disputes: {
      retrieve: async (id) => ({
        id,
        livemode: false,
        charge: pyChargeId,
        payment_intent: PI_SIGNUP,
        status: 'needs_response',
      }),
    },
  };

  const refundResult = await recordVipPromoReversal(db, stripe, pyChargeId, 'charge.refunded');
  assert.ok(refundResult);
  assert.equal(rpcCalls[0].name, 'fn_sp_vip_promo_payment_reversed');
  assert.equal(rpcCalls[0].args.p_charge_id, pyChargeId);
  assert.equal(rpcCalls[0].args.p_stripe_invoice_id, INV_SIGNUP);

  const disputeResult = await recordVipPromoReversal(db, stripe, pyChargeId, 'charge.dispute.created', 'dp_py123');
  assert.ok(disputeResult);
  assert.equal(rpcCalls[1].args.p_charge_id, pyChargeId);
  assert.equal(rpcCalls[1].args.p_event, 'charge.dispute.created');
});

test('extractVipWebhookFailureDiagnostics captures sanitized py_/cashapp/rpc diagnostics with zero PII', () => {
  const pyInv = makeInvoice({
    kind: 'signup',
    tier: 'monthly',
    chargeId: 'py_3UpqFoQMAlYoh8I41VU2Jegi',
    pmType: 'cashapp',
  });
  const diag = extractVipWebhookFailureDiagnostics({
    error: new Error('[vip-promo] fn_sp_settle_vip_paid_invoice is not finished: invalid_request, chips n/a, diamonds n/a'),
    event: { id: 'evt_123', type: 'customer.subscription.updated', data: { object: {} } },
    verifiedPayment: { invoice: pyInv },
  });
  assert.deepEqual(diag, {
    event_type: 'customer.subscription.updated',
    charge_id_prefix: 'py_',
    payment_method_type: 'cashapp',
    rpc_name: 'fn_sp_settle_vip_paid_invoice',
    failure_code: 'invalid_request',
  });
  assert.doesNotMatch(JSON.stringify(diag), /py_3UpqFo|chasesimpson|673857f4/);

  const lockDiag = extractVipWebhookFailureDiagnostics({
    error: Object.assign(new Error('canceling statement due to lock timeout'), { code: '55P03' }),
    event: { id: 'evt_456', type: 'invoice.payment_succeeded', data: { object: { charge: { id: 'ch_secret123', payment_method_details: { type: 'card' } } } } },
  });
  assert.equal(lockDiag.failure_code, 'sqlstate_55P03');
  assert.equal(lockDiag.charge_id_prefix, 'ch_');
  assert.equal(lockDiag.payment_method_type, 'card');
  assert.doesNotMatch(JSON.stringify(lockDiag), /ch_secret123/);
});

test('settlePaidVipInvoiceById settles Cash App Pay (py_) signup/renewal, resolves alerts, and fails closed on invalid/reversed invoices', async () => {
  const pySub = makeSubscription({ tier: 'monthly', intro: true, invoiceId: INV_SIGNUP });
  const pyInv = makeInvoice({
    kind: 'signup',
    tier: 'monthly',
    chargeId: 'py_3UpqFoQMAlYoh8I41VU2Jegi',
    pmType: 'cashapp',
  });
  const resolvedInvoices = [];
  const db = {
    from: (table) => {
      assert.equal(table, 'vip_subscriptions');
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: {
                user_id: USER_ID,
                stripe_subscription_id: SUB_ID,
                stripe_customer_id: CUS_ID,
                status: 'active',
                tier: 'monthly',
                current_period_start: new Date(PERIOD_START * 1000).toISOString(),
                current_period_end: new Date(PERIOD_END * 1000).toISOString(),
              },
              error: null,
            }),
          }),
        }),
      };
    },
    rpc: async () => ({
      data: { success: true, status: 'qualified', diamonds_status: 'granted', diamonds: 500, chips_status: 'granted', chips: 25 },
      error: null,
    }),
  };
  const stripe = {
    invoices: { retrieve: async () => pyInv },
    subscriptions: { retrieve: async () => pySub },
  };

  // Invalid invoice format fails closed
  const bad = await settlePaidVipInvoiceById({ supabase: db, stripe, invoiceId: 'bad_id' });
  assert.deepEqual(bad, { ok: false, kind: null, status: 'invalid_invoice_id', diamonds: 0, chips: 0, alertsResolved: 0 });

  // Valid py_ Cash App Pay signup settles and resolves open alerts
  const ok = await settlePaidVipInvoiceById({
    supabase: db,
    stripe,
    invoiceId: INV_SIGNUP,
    resolveAlerts: async ({ invoiceId }) => {
      resolvedInvoices.push(invoiceId);
      return [{ id: 1 }];
    },
  });
  assert.deepEqual(ok, { ok: true, kind: 'signup', status: 'qualified', diamonds: 500, chips: 25, alertsResolved: 1 });
  assert.deepEqual(resolvedInvoices, [INV_SIGNUP]);

  // Refunded invoice fails closed
  const refundedStripe = {
    invoices: {
      retrieve: async () => makeInvoice({
        kind: 'signup',
        tier: 'monthly',
        chargeId: 'py_3UpqFoQMAlYoh8I41VU2Jegi',
        pmType: 'cashapp',
        refunded: true,
        amountRefunded: 100,
      }),
    },
    subscriptions: { retrieve: async () => pySub },
  };
  const reversed = await settlePaidVipInvoiceById({ supabase: db, stripe: refundedStripe, invoiceId: INV_SIGNUP });
  assert.equal(reversed.ok, false);
  assert.equal(reversed.status, 'payment_reversed');
});

test('source contracts: webhook diagnostics, admin settle MFA+audit, and verify-otp auto-release are wired', () => {
  const stripeSrc = readFileSync(new URL('../pages/api/store/webhooks/stripe.js', import.meta.url), 'utf8');
  assert.match(stripeSrc, /extractVipWebhookFailureDiagnostics/);
  assert.match(stripeSrc, /alertPaidVipFailure\(event,\s*'claim',\s*null,\s*claimErr\)/);
  assert.match(stripeSrc, /alertPaidVipFailure\(event,\s*stage,\s*verifiedPayment,\s*error\)/);

  const adminSettleSrc = readFileSync(new URL('../pages/api/admin/vip-settle-invoice.js', import.meta.url), 'utf8');
  assert.match(adminSettleSrc, /withAdminSecondFactor\(handler,\s*\{\s*secondFactor:\s*'all'\s*\}\)/);
  assert.match(adminSettleSrc, /req\.adminSecondFactor\?\.kind !== 'mfa'/);
  assert.match(adminSettleSrc, /action:\s*'vip\.settle_invoice'/);
  assert.match(adminSettleSrc, /settlePaidVipInvoiceById/);

  const verifyOtpSrc = readFileSync(new URL('../pages/api/sms/verify-otp.js', import.meta.url), 'utf8');
  assert.match(verifyOtpSrc, /requestVipSignupChips/);
  const vipSignupPromoSrc = readFileSync(new URL('../src/lib/store/vipSignupPromo.mjs', import.meta.url), 'utf8');
  assert.match(vipSignupPromoSrc, /fn_sp_vip_signup_promo_claim_chips/);
});
