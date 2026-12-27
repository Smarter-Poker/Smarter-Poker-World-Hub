// A MEMBER WHO COMES BACK PAYS $20 AND IS OWED WHAT EVERY $20 OWES (2026-12-25).
//
// The real webhook, signed bodies and a real PostgreSQL with production's
// function bodies. Until this day the first $20 month of a returning member
// left no paid term, no chips and no cosmetic, and its Diamonds depended on
// the day of the month. The same subscription then goes through the three
// things that used to fail on every delivery or never end: a partial refund
// followed by a cancellation, and a chargeback that is won.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { Readable } from 'node:stream';
import Stripe from 'stripe';
import { paidCharge, vipLine } from './vip-payment-fixtures.mjs';
import { loadWebhook, transport } from './vip-accelerated-cycle.mjs';
import { newestDefinition } from './vip-renewal-rulings.mjs';

const user = '88888888-8888-4888-8888-888888888888';
const sub = 'sub_Return';
const customer = 'cus_Return';
const hash = 'd'.repeat(64);
const invoiceId = 'in_Return0';
const chargeId = 'ch_Return0';

export async function verifyVipReturningMember({ admin, worker, read, club }) {
  await admin.query(`
    CREATE TABLE IF NOT EXISTS public.diamond_purchases(id uuid PRIMARY KEY, stripe_payment_intent_id text);
    ALTER TABLE public.vip_lifetime_purchases ADD COLUMN IF NOT EXISTS id uuid,
      ADD COLUMN IF NOT EXISTS stripe_payment_intent_id text;
    ${newestDefinition(read, 'public', 'fn_sp_vip_promo_payment_reversed')}
    UPDATE public.union_wallets SET promo_wallet = 1000;
    DELETE FROM public.test_dump_flags;
  `);
  const secret = 'whsec_' + randomBytes(24).toString('hex');
  const previous = process.env, realFetch = globalThis.fetch;
  process.env = { NODE_ENV: 'test', STRIPE_SECRET_KEY: 'sk_test_fixture',
    STRIPE_WEBHOOK_SECRET: secret, SUPABASE_SERVICE_ROLE_KEY: 'fixture',
    NEXT_PUBLIC_SUPABASE_URL: 'https://vip-fixture.invalid' };
  // The operational inbox: firing rows by id, closed by resolves_event_ids.
  const inbox = [];
  const record = (events) => events.map((event) => {
    for (const id of event.payload?.resolves_event_ids || []) inbox[id - 1].status = 'resolved';
    const same = inbox.findIndex((row) => row.event_key === event.event_key);
    if (same >= 0) return same + 1;
    inbox.push({ ...event });
    return inbox.length;
  });
  const open = () => inbox.filter((row) => row.status === 'firing').map((row) => row.alertname);
  globalThis.fetch = async (url, options = {}) => {
    const address = new URL(url);
    assert.equal(address.hostname, 'vip-fixture.invalid');
    if (options.method === 'POST') {
      return { ok: true, json: async () => record(JSON.parse(options.body).p_events) };
    }
    const wanted = (key) => address.searchParams.get(key)?.replace(/^eq\./, '');
    const rows = inbox.map((row, i) => ({ ...row, id: i + 1 })).filter((row) => row.status === 'firing'
      && row.alertname === wanted('alertname')
      && [...address.searchParams].every(([key, value]) => !key.startsWith('payload->>')
        || String(row.payload?.[key.slice(10)]) === value.replace(/^eq\./, '')));
    return { ok: true, json: async () => rows.map(({ id }) => ({ id })) };
  };
  try {
    const start = Math.floor(Date.now() / 1000) - 3600, end = start + 31 * 86400;
    await admin.query('INSERT INTO profiles(id,stripe_customer_id,is_vip,vip_tier,vip_expires_at) VALUES ($1,$2,false,NULL,NULL)', [user, customer]);
    await admin.query('INSERT INTO club_members(user_id,club_id) VALUES ($1,$2)', [user, club]);
    await admin.query(`INSERT INTO vip_subscriptions(user_id,stripe_subscription_id,stripe_customer_id,tier,status,price_usd,
      current_period_start,current_period_end,cancel_at_period_end,canceled_at)
      VALUES ($1,'sub_ReturnOld',$2,'monthly','canceled',20,now()-interval '90 days',now()-interval '60 days',false,now()-interval '60 days')`, [user, customer]);
    const claimed = await worker.query('SELECT claim_vip_subscription_checkout($1,$2,$3,300) AS result', [user, 'checkout-return', hash]);
    assert.equal(claimed.rows[0].result.claimed, true, 'a lapsed member may buy again');
    const metadata = { type: 'subscription', vip_tier: 'monthly', user_id: user,
      checkout_request_id: 'checkout-return', checkout_intent_hash: hash };
    const session = { id: 'cs_test_Return', livemode: false, subscription: sub, customer, metadata,
      mode: 'subscription', status: 'complete', payment_status: 'paid', currency: 'usd', amount_total: 2000, invoice: invoiceId };
    await admin.query("UPDATE vip_subscription_checkout_claims SET state='open', session_id=$1 WHERE user_id=$2", [session.id, user]);
    const subscription = { id: sub, customer, metadata, livemode: false, status: 'active', latest_invoice: invoiceId,
      current_period_start: start, current_period_end: end, cancel_at_period_end: false, canceled_at: null, pause_collection: null,
      items: { data: [{ id: 'si_return', quantity: 1, price: { ...vipLine(sub).data[0].price, type: 'recurring', billing_scheme: 'per_unit',
        recurring: { interval: 'month', interval_count: 1, usage_type: 'licensed' } } }] } };
    const charge = { ...paidCharge(invoiceId, 2000, customer), id: chargeId, payment_intent: 'pi_Return0',
      payment_method_details: { type: 'card', card: { fingerprint: 'return-card' } } };
    const invoice = () => ({ id: invoiceId, subscription: sub, customer, livemode: false, currency: 'usd', status: 'paid', paid: true,
      billing_reason: 'subscription_create', collection_method: 'charge_automatically', period_start: start, period_end: start,
      amount_due: 2000, amount_paid: 2000, lines: vipLine(sub, 2000, start, end), status_transitions: { paid_at: start + 5 },
      payment_intent: 'pi_Return0', charge: structuredClone(charge) });
    let dispute = null;
    const emails = [], alerts = { push: (events) => record(events) };
    const stripe = {
      webhooks: new Stripe(process.env.STRIPE_SECRET_KEY).webhooks,
      checkout: { sessions: { list: async (query) => ({ data: query.payment_intent ? [] : [session], has_more: false }) } },
      subscriptions: { retrieve: async () => structuredClone(subscription) },
      customers: { retrieve: async (id) => ({ id, livemode: false }) },
      invoices: { retrieve: async () => invoice() },
      charges: { retrieve: async (id) => ({ ...structuredClone(charge), id, invoice: { ...invoice(), charge: id } }) },
      disputes: { retrieve: async () => structuredClone(dispute) },
      refunds: { list: async () => ({ data: [], has_more: false }) },
    };
    const handler = loadWebhook(transport(admin, worker), stripe, emails, alerts);
    let delivery = 0;
    const deliver = async (type, object, expected = 200) => {
      const payload = JSON.stringify({ id: 'evt_Return' + (++delivery), type, livemode: false, data: { object } });
      const req = Readable.from([Buffer.from(payload)]);
      req.method = 'POST';
      req.headers = { 'stripe-signature': stripe.webhooks.generateTestHeaderString({ payload, secret }) };
      const res = { status(code) { this.code = code; return this; }, json(body) { this.body = body; }, setHeader() {} };
      await handler(req, res);
      assert.equal(res.code, expected, type + ' ' + JSON.stringify(res.body));
    };
    const one = async (query, args = [user]) => (await admin.query(query, args)).rows[0];
    const wallet = () => one(`SELECT (SELECT coalesce(sum(amount),0)::int FROM chip_ledger WHERE to_entity_id=$1) AS chips,
      (SELECT coalesce(sum(amount),0)::int FROM diamond_transactions WHERE user_id=$1) AS diamonds,
      (SELECT count(*)::int FROM vip_paid_invoice_terms WHERE user_id=$1) AS terms`);
    const paid = { chips: 20, diamonds: 500, terms: 1 };

    // ── Every event of the purchase, each more than once. ────────────────
    for (let i = 0; i < 2; i++) {
      await deliver('customer.subscription.created', subscription);
      await deliver('checkout.session.completed', session);
      await deliver('invoice.payment_succeeded', { id: invoiceId, currency: 'usd', amount_paid: 2000,
        parent: { subscription_details: { subscription: sub, metadata } } });
    }
    assert.deepEqual(await wallet(), paid, 'a $20 first month earns what a $20 renewal earns, once');
    const term = await one('SELECT stripe_invoice_id, kind, charge_id FROM vip_paid_invoice_terms WHERE user_id=$1');
    assert.deepEqual(term, { stripe_invoice_id: invoiceId, kind: 'renewal', charge_id: chargeId },
      'the paid month is on the ledger the cosmetic and the loyalty count read');
    assert.equal(await one('SELECT 1 FROM vip_signup_promo_awards WHERE user_id=$1'), undefined, 'and it is not a $1 signup');
    const notice = await one("SELECT title, message FROM notifications WHERE user_id=$1 AND type='vip_renewal_reward'");
    assert.equal(notice.title, 'VIP Started: +20 Promo Chips & +500 Diamonds');

    // ── Support gives $5 back, then the member cancels in Stripe. ────────
    charge.amount_refunded = 500;
    await deliver('customer.subscription.updated', { ...subscription, cancel_at_period_end: true });
    subscription.cancel_at_period_end = true;
    await deliver('customer.subscription.updated', subscription);
    const ledger = () => one('SELECT status, cancel_at_period_end FROM vip_subscriptions WHERE user_id=$1');
    assert.deepEqual(await ledger(), { status: 'active', cancel_at_period_end: true }, 'the cancellation is recorded');
    assert.equal((await one('SELECT is_vip FROM profiles WHERE id=$1')).is_vip, true, 'the paid month is not taken away');
    assert.deepEqual(await wallet(), paid, 'and nothing more is paid');
    charge.amount_refunded = 0;

    // ── A chargeback opens, takes the money, and is won. ─────────────────
    const hold = () => one(`SELECT (SELECT reversed_at IS NOT NULL FROM vip_renewal_promo_awards WHERE user_id=$1) AS held,
      (SELECT count(*)::int FROM financial_alerts WHERE source='vip_promo_reversal' AND NOT resolved AND context->>'user_id'=$1::text) AS alerts`);
    dispute = { id: 'dp_Return', livemode: false, charge: chargeId, payment_intent: 'pi_Return0', amount: 2000, currency: 'usd',
      reason: 'fraudulent', status: 'needs_response', evidence_details: { due_by: end } };
    charge.disputed = true;
    await deliver('charge.dispute.created', dispute);
    await deliver('charge.dispute.funds_withdrawn', dispute);
    assert.deepEqual(await hold(), { held: true, alerts: 1 });
    assert.deepEqual(open().sort(), ['StripeChargeDisputeCreated', 'StripeChargeDisputeUpdated'], 'an open dispute asks for a person');
    dispute.status = 'won';
    await deliver('charge.dispute.closed', dispute);
    assert.deepEqual(await hold(), { held: true, alerts: 1 }, 'won, but the money is not back yet');
    assert.deepEqual(open(), ['StripeVipDisputeReview']);
    await deliver('charge.dispute.funds_reinstated', dispute);
    assert.deepEqual(await hold(), { held: false, alerts: 0 }, 'the money is back and the hold ends');
    assert.deepEqual(open(), [], 'nothing about the dispute stays open');
    await deliver('charge.dispute.funds_withdrawn', dispute);
    assert.deepEqual(await hold(), { held: false, alerts: 0 }, 'a late delivery does not hold it again');

    // ── A refund never comes back, whatever a dispute says. ──────────────
    const reverse = (event) => worker.query('SELECT fn_sp_vip_promo_payment_reversed($1,$2,$3,$4)', [invoiceId, sub, event, chargeId]);
    for (const event of ['charge.dispute.created', 'charge.refunded', 'charge.dispute.funds_withdrawn',
      'charge.dispute.closed:won', 'charge.dispute.funds_reinstated']) await reverse(event);
    assert.deepEqual(await hold(), { held: true, alerts: 1 }, 'a refunded payment stays reversed after a win');
  } finally {
    process.env = previous;
    globalThis.fetch = realFetch;
  }
}
