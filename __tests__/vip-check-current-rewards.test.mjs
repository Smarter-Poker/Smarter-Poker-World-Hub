import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compileFunction } from 'node:vm';
import ts from 'typescript';
import { paymentTest, paidCharge, vipItem, vipLine } from './helpers/vip-payment-fixtures.mjs';
import { checkCurrentVipRewards } from '../src/lib/store/checkCurrentVipRewards.mjs';
import { setPrivateCommerceResponse } from '../src/lib/store/privateCommerceResponse.js';

const user = 'member';
const start = 1800000000, end = start + 2592000;
const iso = s => new Date(s * 1000).toISOString();
function fixture() {
  const sub = {
    id: 'sub_exact', status: 'active', customer: 'cus_exact', livemode: false,
    latest_invoice: 'in_latest', current_period_start: start, current_period_end: end,
    items: { data: [vipItem()] }, metadata: { user_id: user, type: 'subscription', vip_tier: 'monthly' },
  };
  const invoice = {
    id: sub.latest_invoice, status: 'paid', paid: true, amount_paid: 2000, currency: 'usd',
    customer: sub.customer, subscription: sub.id, billing_reason: 'subscription_cycle',
    status_transitions: { paid_at: start }, payment_intent: 'pi_exact', livemode: false,
    lines: vipLine(sub.id), charge: paidCharge(sub.latest_invoice, 2000),
  };
  const charges = { id: invoice.payment_intent, invoice: invoice.id, livemode: false, latest_charge: invoice.charge };
  const stripe = {
    subscriptions: { retrieve: async id => { assert.equal(id, sub.id); return sub; } },
    invoices: { retrieve: async id => { assert.equal(id, invoice.id); return invoice; } },
    paymentIntents: { retrieve: async id => { assert.equal(id, charges.id); return charges; } },
  };
  const account = { stripe_customer_id: sub.customer, is_vip: true, vip_expires_at: iso(end) };
  const card = { user_id: user, stripe_subscription_id: sub.id, stripe_customer_id: sub.customer,
    status: 'active', tier: 'monthly', current_period_start: iso(start), current_period_end: iso(end) };
  const rows = {
    profiles: [{ ...account, id: user }], vip_subscriptions: [card],
    vip_renewal_promo_awards: [{ ...card, stripe_invoice_id: invoice.id, amount_paid_cents: 2000,
      status: 'awarded', reversed_at: null, diamonds: 500, chips: 20, op_id: 'posted', stipend_reference_id: 'vip_renewal_in_latest' }],
    chip_ledger: [{ correlation_id: 'posted', to_entity_id: user, to_type: 'player_wallet', amount: 20, status: 'posted', category: 'promo' }],
    diamond_transactions: [{ user_id: user, reference_id: 'vip_renewal_in_latest', transaction_type: 'vip_stipend', amount: 500 }],
  };
  const calls = [];
  const db = {
    from(table) {
      let data = rows[table];
      return {
        select() { return this; }, like() { return this; },
        eq(key, value) { data = data.filter(r => r[key] === value); return this; },
        in(key, values) { data = data.filter(r => values.includes(r[key])); return this; },
        limit(n) { return { data: data.slice(0, n) }; },
        maybeSingle() { return { data: data[0] || null }; },
      };
    },
    async rpc(name, args) {
      assert.equal(name, 'fn_sp_settle_vip_paid_invoice');
      assert.equal(args.p_user_id, user);
      assert.equal(args.p_stripe_invoice_id, 'in_latest');
      assert.equal(args.p_period_end, iso(end));
      calls.push(args);
      return { data: { success: true, status: 'already_awarded', amount: 20, diamonds: 500 } };
    },
  };
  return { db, rows, card, invoice, charges, sub, calls, check: () => checkCurrentVipRewards(db, stripe, user, start * 1000) };
}

paymentTest('only the exact active account, current period and captured invoice may reach settlement', async () => {
  for (const change of [
    f => f.rows.vip_subscriptions.push(f.card),
    f => { f.rows.profiles[0].stripe_customer_id = 'cus_other'; },
    f => { f.rows.profiles[0].vip_expires_at = iso(start); },
    f => { f.card.status = 'past_due'; }, f => { f.sub.metadata.user_id = 'other'; },
    f => { f.sub.current_period_start--; }, f => { f.invoice.lines.data[0].period.end--; },
    f => { f.invoice.customer = 'cus_other'; }, f => { f.invoice.charge.amount_captured--; },
    f => { f.invoice.livemode = true; }, f => { f.invoice.paid = false; },
    f => { f.invoice.charge.disputed = true; }, f => { f.invoice.charge.amount_refunded = 1; },
  ]) {
    const f = fixture();
    change(f);
    const result = await f.check();
    assert.notEqual(result.status, 'verified', String(change));
    assert.equal(f.calls.length, 0, String(change));
  }
});

paymentTest('expanded intent recovery uses the same invoice and both posted receipts across retries', async () => {
  const f = fixture();
  f.invoice.charge = null;
  const verified = { status: 'verified', kind: 'renewal', chips: 20, diamonds: 500 };
  assert.deepEqual(await f.check(), verified);
  assert.deepEqual(await f.check(), verified);
  assert.deepEqual(f.calls[0], f.calls[1]);
  f.charges.invoice = 'in_other';
  await assert.rejects(f.check(), /intent/);
  assert.equal(f.calls.length, 2);
});

paymentTest('a paid response cannot certify missing, duplicate, reversed or wrong-owner postings', async () => {
  const f = fixture();
  f.rows.chip_ledger[0].to_entity_id = 'other';
  assert.deepEqual(await f.check(), { status: 'pending', kind: 'renewal', chips: 0, diamonds: 500 });
  f.rows.diamond_transactions.push(f.rows.diamond_transactions[0]);
  assert.equal((await f.check()).diamonds, 0);
  f.rows.vip_renewal_promo_awards[0].reversed_at = iso(start + 1);
  assert.equal((await f.check()).status, 'reversed');
  f.rows.vip_renewal_promo_awards = [];
  assert.equal((await f.check()).status, 'pending');
  f.db.rpc = async () => ({ error: { code: 'timeout' } });
  await assert.rejects(f.check(), /timeout/);
});

paymentTest('private POST binds the caller, enforces durable limits and never returns a provider error', async () => {
  const file = new URL('../pages/api/store/check-vip-rewards.js', import.meta.url);
  const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  let revoked = false, limited = false, offline = false, attempts = 0;
  const db = {};
  const dependencies = {
    stripe: class Stripe {},
    apiSupabase: { getServiceSupabase: () => db },
    serverAuth: { getServerUserWithFallback: async () => revoked ? { error: 'revoked' } : { user: { id: user } } },
    privateCommerceResponse: { setPrivateCommerceResponse },
    stripeRuntimeMode: { inspectStripeRuntime: () => ({ ready: true }) },
    apiRateLimit: { LIMITS: {}, applyRateLimit: () => true, applyDurableRateLimit: async (_, res, opts) => {
      assert.equal(opts.key, 'store:check-vip-rewards:' + user);
      if (limited) res.status(429).json({});
      return !limited;
    } },
    checkCurrentVipRewards: { checkCurrentVipRewards: async (client, stripe, account) => {
      assert.equal(client, db);
      assert.equal(account, user);
      attempts++;
      if (offline) throw Error('ch_private');
      return { status: 'pending' };
    } },
  };
  const exports = {};
  compileFunction(outputText, ['require', 'exports'])(key => dependencies[key.split('/').pop().split('.')[0]], exports);
  const body = { action: 'check_current_rewards', accountId: user };
  async function request(overrides, expected) {
    const headers = {};
    const res = { setHeader(k, v) { headers[k] = v; }, status(code) { this.code = code; return this; }, json(value) { this.data = value; } };
    await exports.default({ method: 'POST', headers: { authorization: 'Bearer test' }, body, ...overrides }, res);
    assert.equal(res.code, expected);
    assert.match(headers['Cache-Control'], /no-store/);
    assert.doesNotMatch(JSON.stringify(res.data), /ch_private/);
    return res.data;
  }
  await request({ method: 'GET' }, 405);
  await request({ headers: {} }, 401);
  revoked = true;
  await request({}, 401);
  revoked = false;
  await request({ body: { ...body, accountId: 'other' } }, 400);
  await request({ body: { ...body, invoice: 'in_other' } }, 400);
  limited = true;
  await request({}, 429);
  assert.equal(attempts, 0);
  limited = false;
  offline = true;
  await request({}, 503);
  offline = false;
  assert.equal((await request({}, 200)).accountId, user);
  assert.equal(attempts, 2);
});
