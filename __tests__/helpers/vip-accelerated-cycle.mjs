// Accelerated Stripe lifecycle. Local signed HTTP bodies, no external calls.
// Reuse the settlement suite's PG17 cluster. Only remote boundaries and the
// unrelated wallet rails use stand-ins. Claims, projection and settlement are SQL.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { Readable } from 'node:stream';
import { compileFunction } from 'node:vm';
import Stripe from 'stripe';
import ts from 'typescript';
import { paidCharge, vipLine } from './vip-payment-fixtures.mjs';
import { checkCurrentVipRewards } from '../../src/lib/store/checkCurrentVipRewards.mjs';
import { readVipMemberHistory } from '../../src/lib/store/vipMemberHistory.mjs';

const user = '55555555-5555-4555-8555-555555555555';
const sub = 'sub_Cycle';
const customer = 'cus_Cycle';
const hash = 'b'.repeat(64);
const intro = 'in_Cycle0';
const iso = n => new Date(n * 1000).toISOString();
const identifier = name => {
  assert.match(name, /^[a-z_][a-z0-9_]*$/);
  return '"' + name + '"';
};

// Small PostgREST transport for the isolated test database. Never connect to a
// configured database. Use the service connection for every business RPC.
export function transport(admin, worker) {
  return {
    async rpc(name, args) {
      const params = Object.keys(args).map((k, i) => identifier(k) + ' => $' + (i + 1));
      const query = 'SELECT public.' + identifier(name) + '(' + params.join(',') + ') AS result';
      const { rows } = await worker.query(query, Object.values(args));
      return { data: rows[0].result === '' ? null : rows[0].result };
    },
    from(table) {
      const filters = [], args = [];
      const bind = value => { args.push(value); return '$' + args.length; };
      const name = identifier(table);
      let statement = 'SELECT * FROM ' + name;
      let order = '', limit = '', single = false;
      return {
        select() { return this; },
        abortSignal() { return this; },
        eq(k, v) {
          const path = /^([a-z_]+)->>([a-z_]+)$/.exec(k);
          filters.push((path ? identifier(path[1]) + "->>'" + path[2] + "'" : identifier(k)) + '=' + bind(v));
          return this;
        },
        like(k, v) { filters.push(identifier(k) + ' LIKE ' + bind(v)); return this; },
        is(k, v) { assert.equal(v, null); filters.push(identifier(k) + ' IS NULL'); return this; },
        in(k, values) {
          const key = k === 'data->>dedupe_key' ? "data->>'dedupe_key'" : identifier(k);
          filters.push(key + '=ANY(' + bind(values) + ')');
          return this;
        },
        order(k) { order = ' ORDER BY ' + identifier(k) + ' DESC'; return this; },
        limit(n) { limit = ' LIMIT ' + Number(n); return this; },
        maybeSingle() { single = true; return this; },
        single() { return this.maybeSingle(); },
        delete() { statement = 'DELETE FROM ' + name; return this; },
        insert(row) {
          statement = 'INSERT INTO ' + name + '(' + Object.keys(row).map(identifier) +
            ') VALUES (' + Object.values(row).map(bind) + ')';
          return this;
        },
        upsert(row, options) {
          assert.equal(options.ignoreDuplicates, true);
          this.insert(row);
          statement += ' ON CONFLICT (' + identifier(options.onConflict) + ') DO NOTHING';
          return this;
        },
        update(row) {
          statement = 'UPDATE ' + name + ' SET ' +
            Object.entries(row).map(([key, v]) => identifier(key) + '=' + bind(v)).join(',');
          return this;
        },
        then(resolve, reject) {
          const where = filters.length ? ' WHERE ' + filters.join(' AND ') : '';
          const returning = statement.startsWith('SELECT') ? '' : ' RETURNING *';
          return admin.query(statement + where + order + limit + returning, args).then(({ rows }) => {
            if (single) assert.ok(rows.length <= 1);
            return { data: JSON.parse(JSON.stringify(single ? rows[0] || null : rows)) };
          }).then(resolve, reject);
        },
      };
    },
  };
}

async function install(admin, read, club) {
  const signup = read('20261218023611_vip_card_signup_open_to_every_member_never_subscribed.sql');
  const mutex = read('20260906213000_marketplace_phase7_vip_acquisition_mutex.sql');
  const events = read('20260830100000_card_commerce_settlement_hardening.sql');
  const routine = (file, name) => {
    const start = file.search(new RegExp('CREATE (OR REPLACE )?FUNCTION public[.]' + name + '[(]', 'i'));
    assert.ok(start >= 0, name);
    return file.slice(start).match(/^[\s\S]*?AS (\$[a-z_]*\$)[\s\S]*?\1;/i)[0];
  };
  await admin.query(events.slice(events.indexOf('CREATE TABLE'), events.indexOf('CREATE UNIQUE INDEX')));
  const kept = read(readdirSync(new URL('../../supabase/migrations/', import.meta.url))
    .find((name) => /^\d{14}_a_failed_stripe_event_keeps_its_row\.sql$/.test(name)));
  await admin.query(kept.slice(kept.indexOf('ALTER TABLE public.stripe_webhook_events'),
    kept.indexOf('DO $post$')));
  const named = read(readdirSync(new URL('../../supabase/migrations/', import.meta.url))
    .find((name) => /^\d{14}_a_failed_stripe_event_names_its_invoice\.sql$/.test(name)));
  await admin.query(named.slice(named.indexOf('ALTER TABLE public.stripe_webhook_events'),
    named.indexOf('DO $post$')));
  await admin.query(`
    ALTER TABLE profiles ADD COLUMN email text DEFAULT 'member@example.invalid',
      ADD COLUMN vip_lifetime_card_purchase_id uuid, ADD COLUMN lifetime_vip_since timestamptz;
    CREATE TABLE vip_lifetime_purchases(user_id uuid,status text,completed_at timestamptz,entitlement_acquired_at timestamptz);
    ALTER TABLE vip_subscriptions ADD COLUMN created_at timestamptz DEFAULT now();
    ALTER TABLE vip_subscription_checkout_claims ADD PRIMARY KEY(user_id),
      ADD COLUMN session_id text, ADD COLUMN session_url text, ADD COLUMN expires_at timestamptz, ADD COLUMN updated_at timestamptz;
    CREATE TABLE commander_subscriptions(id uuid,stripe_subscription_id text);
    CREATE TABLE vip_intro_card_fingerprints(fingerprint text PRIMARY KEY,first_user_id uuid,first_subscription_id text);
    CREATE TABLE notifications(id uuid PRIMARY KEY,user_id uuid,type text,title text,message text,link text,data jsonb);
    CREATE TABLE vip_feature_usage_monthly(user_id uuid,month text);
    CREATE TABLE vip_plan_switches(user_id uuid,created_at timestamptz);
    ALTER TABLE vip_signup_promo_awards ADD COLUMN diamonds int DEFAULT 500;
    -- 25 since 2026-12-31 (20261231174500); the whole new body runs in vip-renewal-rulings.mjs.
    ALTER TABLE vip_renewal_promo_awards ALTER COLUMN chips SET DEFAULT 25;
    DO $pay$ BEGIN
      EXECUTE replace(pg_get_functiondef('public.fn_sp_vip_renewal_promo_award(uuid,text,text,integer,timestamptz)'::regprocedure),
        'v_amount constant numeric := 20', 'v_amount constant numeric := 25');
    END $pay$;
    ${routine(signup, 'vip_running_term_blocks_card_checkout')}
    ${routine(signup, 'claim_vip_subscription_checkout')}
    ${routine(signup, 'admit_vip_subscription_checkout')}
    ${routine(mutex, 'finalize_vip_subscription_admission')}
    GRANT EXECUTE ON FUNCTION public.apply_vip_subscription_projection TO service_role;
    INSERT INTO profiles(id,stripe_customer_id,is_vip,vip_tier,vip_expires_at)
      VALUES ('${user}','${customer}',false,NULL,NULL);
    INSERT INTO club_members(user_id,club_id) VALUES ('${user}','${club}');
    CREATE OR REPLACE FUNCTION fn_ca_mint(text,text,uuid,integer,text,text,text) RETURNS jsonb LANGUAGE sql AS $$
      INSERT INTO diamond_transactions(user_id,amount,reference_id,transaction_type) VALUES ($3,$4,$6,'mint');
      UPDATE profiles SET diamonds=diamonds+$4,diamond_balance=diamond_balance+$4 WHERE id=$3;
      SELECT jsonb_build_object('ok',true,'op_id',$6)
    $$;
    CREATE OR REPLACE FUNCTION fn_ca_signup_bonus(uuid) RETURNS jsonb LANGUAGE sql AS $$
      INSERT INTO chip_ledger(correlation_id,to_entity_id,to_type,amount,category,status)
        VALUES ($1,$1,'player_wallet',25,'promo','posted');
      SELECT jsonb_build_object('success',true,'amount',25,'op_id',$1)
    $$;
    CREATE OR REPLACE FUNCTION fn_promo_disburse(text,uuid,text,uuid,numeric,text,uuid,uuid) RETURNS jsonb LANGUAGE sql AS $$
      INSERT INTO disbursements VALUES ($8,$4,$5);
      INSERT INTO chip_ledger(correlation_id,to_entity_id,to_type,amount,category,status)
        VALUES ($8,$4,'player_wallet',$5,'promo','posted');
      SELECT jsonb_build_object('success',true,'transaction_id',$8)
    $$;
  `);
}

export function loadWebhook(db, stripe, emails, alerts) {
  const file = new URL('../../pages/api/store/webhooks/stripe.js', import.meta.url);
  const require = createRequire(file);
  const imports = specifier => {
    if (specifier === 'stripe') return class { constructor() { return stripe; } };
    if (specifier.endsWith('/supabaseServerClient')) return { createClient: () => db };
    if (specifier.endsWith('/apiErrorHandler')) return { reportApiError() {} };
    if (specifier.endsWith('/transactionalEmail.mjs')) return { sendTransactionalEmail: async message => {
      emails.push(message);
      return { ok: true, success: true };
    } };
    if (specifier.endsWith('/operationalAlerts.mjs')) return {
      ...require(specifier), recordOperationalAlerts: async entries => { alerts.push(entries); return []; },
    };
    if (specifier.endsWith('/capiServer.mjs')) return { claimMetaConversionReceipt: async () => ({ duplicate: true }) };
    if (specifier.endsWith('/vipGiftStripe')) return {
      settleVipGift: async () => false, reverseVipGift: async () => false, expireVipGift: async () => false };
    if (/\/(relayTicket.js|conversionsApi.mjs|printfulFulfillment)$/.test(specifier)) return {};
    return require(specifier);
  };
  const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  const exports = {};
  compileFunction(outputText, ['require', 'exports'])(imports, exports);
  return exports.default;
}

export async function verifyVipCycles({ admin, worker, replay, read, club }) {
  await install(admin, read, club);
  const secret = 'whsec_' + randomBytes(24).toString('hex');
  const previous = process.env;
  process.env = { NODE_ENV: 'test', STRIPE_SECRET_KEY: 'sk_test_fixture',
    STRIPE_WEBHOOK_SECRET: secret, SUPABASE_SERVICE_ROLE_KEY: 'fixture',
    NEXT_PUBLIC_SUPABASE_URL: 'https://vip-fixture.invalid' };
  try {
    const claim = (client, request) => client.query(
      'SELECT claim_vip_subscription_checkout($1,$2,$3,300) AS result', [user, request, hash]);
    const requests = ['checkout-one', 'checkout-two'];
    const claims = await Promise.all([claim(worker, requests[0]), claim(replay, requests[1])]);
    const winners = claims.map(c => c.rows[0].result.claimed);
    assert.equal(winners.filter(Boolean).length, 1, 'simultaneous independent checkout requests');
    const metadata = { type: 'subscription', vip_tier: 'monthly', user_id: user,
      checkout_request_id: requests[winners.indexOf(true)], checkout_intent_hash: hash,
      vip_intro_offer: 'first_month_1usd' };
    const session = { id: 'cs_test_Signup', livemode: false, subscription: sub, customer, metadata,
      mode: 'subscription', status: 'complete', payment_status: 'paid', currency: 'usd', amount_total: 100, invoice: intro };
    await admin.query("UPDATE vip_subscription_checkout_claims SET state='open', session_id=$1 WHERE user_id=$2", [session.id,user]);
    const item = { id: 'si_monthly', quantity: 1, price: {
      ...vipLine(sub).data[0].price, type: 'recurring', billing_scheme: 'per_unit',
      recurring: { interval: 'month', interval_count: 1, usage_type: 'licensed' },
    } };
    const subscription = { id: sub, customer, metadata, livemode: false, status: 'active',
      items: { data: [item] }, cancel_at_period_end: false, canceled_at: null };
    const invoices = new Map(), emails = [], alerts = [];
    const db = transport(admin, worker);
    const stripe = {
      webhooks: new Stripe(process.env.STRIPE_SECRET_KEY).webhooks,
      checkout: { sessions: { list: async () => ({ data: [session], has_more: false }) } },
      subscriptions: { retrieve: async key => { assert.equal(key, sub); return structuredClone(subscription); } },
      customers: { retrieve: async key => { assert.equal(key, customer); return { id: key, livemode: false }; } },
      invoices: { retrieve: async key => structuredClone(invoices.get(key)) },
      charges: { retrieve: async key => { assert.equal(key, 'ch_Cycle0'); return invoices.get(intro).charge; } },
    };
    const handler = loadWebhook(db, stripe, emails, alerts);
    const deliver = async (type, object, suffix, expected = 200) => {
      const payload = JSON.stringify({ id: 'evt_Cycle' + suffix, type, livemode: false, data: { object } });
      const req = Readable.from([Buffer.from(payload)]);
      req.method = 'POST';
      req.headers = { 'stripe-signature': stripe.webhooks.generateTestHeaderString({ payload, secret }) };
      const res = { status(code) { this.code = code; return this; }, json(body) { this.body = body; }, setHeader() {} };
      await handler(req, res);
      assert.equal(res.code, expected, type + ' ' + suffix + ' ' + JSON.stringify(res.body));
      return res.body;
    };
    const balance = async () => (await admin.query(`
      SELECT (SELECT coalesce(sum(amount),0)::int FROM chip_ledger WHERE to_entity_id=$1) AS chips,
        (SELECT coalesce(sum(amount),0)::int FROM diamond_transactions WHERE user_id=$1) AS diamonds,
        (SELECT count(*)::int FROM vip_paid_invoice_terms WHERE user_id=$1) AS terms
    `, [user])).rows[0];
    // Month-end, leap day and US DST transition. Use provider bounds, never +30 days.
    const times = ['2028-01-31','2028-02-29','2028-03-31','2028-04-30'].map(day => Date.parse(day + 'T23:30:00Z') / 1000);
    const paid = 'invoice.payment_succeeded';
    const eventInvoice = row => ({ id: row.id, currency: 'usd', amount_paid: row.amount_paid,
      parent: { subscription_details: { subscription: sub, metadata } } });
    for (let i = 0; i < 3; i++) {
      const id = 'in_Cycle' + i, start = times[i], end = times[i + 1], amount = i ? 2000 : 100;
      const invoice = { id, subscription: sub, customer, livemode: false, currency: 'usd', paid: true,
        billing_reason: i ? 'subscription_cycle' : 'subscription_create',
        period_start: times[Math.max(i - 1, 0)], period_end: start, status: 'paid', amount_paid: amount, amount_due: amount,
        lines: vipLine(sub, 2000, start, end), status_transitions: { paid_at: start + (i === 1 ? 28800 : 3600) },
        payment_intent: 'pi_Cycle' + i, charge: { ...paidCharge(id, amount, customer),
          id: 'ch_Cycle' + i, payment_intent: 'pi_Cycle' + i,
          payment_method_details: { type: 'card', card: { fingerprint: 'cycle-card', wallet: { type: 'apple_pay' } } },
        },
      };
      Object.assign(subscription, { current_period_start: start, current_period_end: end, latest_invoice: id });
      invoices.set(id, invoice);
      if (!i) {
        await deliver('checkout.session.completed', session, 'Checkout');
        // A signed paid session must stand on its own if the invoice notification is lost.
        assert.deepEqual(await balance(), { chips: 25, diamonds: 500, terms: 1 });
        assert.equal(emails.length, 1);
      }
      if (i === 1) {
        invoices.set(id, { ...invoice, status: 'open', paid: false, amount_paid: 0, charge: null, payment_intent: null });
        await deliver('customer.subscription.updated', subscription, 'Open');
        const prior = await admin.query('SELECT vip_expires_at FROM profiles WHERE id=$1', [user]);
        assert.equal(prior.rows[0].vip_expires_at.toISOString(), iso(start));
        subscription.status = 'past_due';
        await deliver('invoice.payment_failed', eventInvoice(invoices.get(id)), 'Failed');
        assert.deepEqual(await balance(), { chips: 25, diamonds: 500, terms: 1 });
        subscription.status = 'active';
        invoices.set(id, invoice);
        // The payment succeeded but the wallet write is temporarily unavailable.
        await admin.query("INSERT INTO ca_payout_freeze(scope) VALUES ('diamond_issuance')");
        await deliver(paid, eventInvoice(invoice), i, 500);
        assert.equal(alerts.length, 1);
        assert.equal((await balance()).chips, 25);
        await admin.query("DELETE FROM ca_payout_freeze WHERE scope='diamond_issuance'");
        // Explicit member recovery can complete the interrupted credit before the webhook retries.
        const restored = await checkCurrentVipRewards(db, stripe, user, (start + 28860) * 1000);
        assert.equal(restored.status, 'verified');
        assert.deepEqual(await balance(), { chips: 50, diamonds: 1000, terms: 2 });
      }
      if (i === 2) {
        // Move the prior isolated posting to its provider date. The PostgreSQL test
        // runs in seconds, while the real daily issuance cap must remain in force.
        await admin.query("UPDATE diamond_transactions SET created_at=to_timestamp($2) WHERE user_id=$1 AND transaction_type='vip_stipend'",
          [user, invoices.get('in_Cycle1').status_transitions.paid_at]);
        // The signed subscription update arrived before payment notification.
        // Member recovery and later webhook must converge on the same invoice.
        await deliver('customer.subscription.updated', { ...subscription, latest_invoice: intro }, 'Stale');
        assert.deepEqual(await balance(), { chips: 50, diamonds: 1000, terms: 2 });
        // No invoice event yet. An interrupted secondary signal must also
        // notify operations, release its claim and retry the identical event.
        await admin.query("INSERT INTO ca_payout_freeze(scope) VALUES ('diamond_issuance')");
        await deliver('customer.subscription.updated', subscription, 'Projected', 500);
        assert.equal(alerts.length, 2);
        assert.equal(alerts[1][0].payload.invoice_id, id);
        assert.equal((await balance()).diamonds, 1000);
        assert.equal(emails.length, 3);
        await admin.query("DELETE FROM ca_payout_freeze WHERE scope='diamond_issuance'");
        await deliver('customer.subscription.updated', subscription, 'Projected');
        assert.deepEqual(await balance(), { chips: 75, diamonds: 1500, terms: 3 });
        assert.equal(emails.length, 4);
        const result = await checkCurrentVipRewards(db, stripe, user, (start + 3660) * 1000);
        assert.deepEqual(result, { kind: 'renewal', status: 'verified', chips: 25, diamonds: 500 });
      }
      await deliver(paid, eventInvoice(invoice), i);
      assert.equal((await deliver(paid, eventInvoice(invoice), i)).duplicate, true);
      await deliver(paid, eventInvoice(invoice), i + 'Replay');
      if (i > 0) await deliver(paid, eventInvoice(invoices.get(intro)), i + 'Late');
      const profile = (await admin.query('SELECT is_vip,vip_expires_at FROM profiles WHERE id=$1', [user])).rows[0];
      assert.equal(profile.is_vip, true);
      assert.equal(profile.vip_expires_at.toISOString(), iso(end));
      assert.deepEqual(await balance(), { chips: 25 + i * 25, diamonds: 500 * (i + 1), terms: i + 1 });
      const result = await checkCurrentVipRewards(db, stripe, user, (start + 3660) * 1000);
      assert.deepEqual(result, { kind: i ? 'renewal' : 'signup', status: 'verified', chips: 25, diamonds: 500 });
    }
    const history = await readVipMemberHistory(db, user, new Date(iso(times[3])));
    assert.deepEqual(history.events.filter(e => e.kind === 'Renewal').map(e => e.chips), [25, 25]);
    assert.equal(history.events.filter(e => e.kind === 'Signup').length, 1);
    assert.equal((await admin.query("SELECT count(*)::int AS n FROM notifications WHERE user_id=$1 AND type='vip_renewal_reward'", [user])).rows[0].n, 2);
    assert.equal(emails.length, 4, 'signup, failed attempt and two renewals');
    assert.deepEqual(await balance(), { chips: 75, diamonds: 1500, terms: 3 });
  } finally {
    process.env = previous;
  }
}
