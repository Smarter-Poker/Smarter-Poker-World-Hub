// THE $20 RENEWAL, END TO END, BEFORE THE FIRST REAL ONE (2026-12-22).
//
// Production held 21 monthly subscriptions sold on the $1 first month and not
// one row in vip_renewal_promo_awards: the renewal path had never run. The
// first renewals fall due 2027-01-11. This drives the real webhook
// (pages/api/store/webhooks/stripe.js) with signed bodies against a real
// PostgreSQL holding the function bodies PRODUCTION RUNS (pinned below by
// md5), through every state Dan ruled on:
//
//   1. Each $20 charge awards 25 promo chips from the Midway Union promo fund
//      and 500 Diamonds, once per invoice, on any number of replays.
//   2. A failed renewal charge does not cancel the subscription, takes VIP
//      away until the charge is paid, and gives it back when it is.
//   3. A member whose charge has not been tried yet keeps VIP (the hour
//      Stripe waits between the period boundary and the charge).
//   4. A paid member is never left without the chips: a short fund or a
//      member with no club is paid by the daily retry once it can be.
//
// Only Stripe, email and the chip cashier are stand-ins. The cashier stand-in
// keeps the production refusal ("Insufficient Promo Balance") and its one
// payment per op id, so the award function is exercised against both.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { Readable } from 'node:stream';
import Stripe from 'stripe';
import { paidCharge, vipLine } from './vip-payment-fixtures.mjs';
import { loadWebhook, transport } from './vip-accelerated-cycle.mjs';
import { redriveOwedVipRenewalChips } from '../../src/lib/store/vipRenewalChipRedrive.mjs';
import { VIP_RENEWAL_COLLECTION_HOLD_SECONDS } from '../../src/lib/store/vipRenewalCollectionHold.mjs';

// md5(prosrc) read from production (kuklfnapbkmacvwxktbh) on 2026-12-22. A
// migration that changes one of these bodies must re-run this proof against
// the new body and move the pin with it: the proof is only worth what it ran.
export const PRODUCTION_BODIES_20261222 = Object.freeze({
  fn_sp_settle_vip_paid_invoice: '65c53ce4caee860122383fc06f570c57',
  // 2026-12-31: 25 promo chips, not 20 (Dan). Re-run against this body.
  // 2026-12-26: a recorded paid month is judged by its own receipt, and paying it
  // ends what its failure opened. The proof was re-run against this body, with a
  // cancelled member who is still owed added below.
  fn_sp_vip_renewal_promo_award: '0b982ec6b241936a981fa86122283406',
  // 2026-12-26: a refund ends the owed-chips alert.
  fn_sp_vip_promo_payment_reversed: '22181a456d7ce77f8f8b053fe3fbf2bb',
  expire_lapsed_vip: '44cc8a65ffcd8f331d91ba8e2861d4ce',
  apply_vip_subscription_projection: '780a0e9070a4afdd98a273a7798d783c',
});

const user = '77777777-7777-4777-8777-777777777777';
const sub = 'sub_Ruling';
const customer = 'cus_Ruling';
const union = 'fade0000-0000-0000-0000-000000000001';
const hash = 'c'.repeat(64);
const iso = (seconds) => new Date(seconds * 1000).toISOString();
const DAY = 86400;

const MIGRATIONS = new URL('../../supabase/migrations/', import.meta.url);
const live = (text) => text.split('\n').filter((line) => !/^\s*--/.test(line)).join('\n');

// The NEWEST migration that defines the function, never a fixed file: a later
// migration that redefines it is what this proof installs next time, and the
// pin above then fails until the proof has been re-run against that body.
export function newestDefinition(read, schema, name) {
  const define = new RegExp('^CREATE (OR REPLACE )?FUNCTION ' + schema + '[.]' + name + '[(]', 'm');
  const files = readdirSync(MIGRATIONS).filter((file) => /^\d{14}_.*\.sql$/.test(file)).sort().reverse();
  for (const file of files) {
    const text = read(file);
    const start = text.search(define);
    if (start < 0) continue;
    return text.slice(start).match(/^[\s\S]*?AS (\$[a-z_]*\$)[\s\S]*?\1;/i)[0];
  }
  assert.fail('no migration defines ' + schema + '.' + name);
}

// apply_vip_subscription_projection is rewritten in place by migrations
// (EXECUTE replace(pg_get_functiondef(...))), so it has no single definition
// to install. The suite builds it the way production did; a newer migration
// that names it on a live line must extend that build and re-run this proof.
const PROJECTION_LAST_TOUCHED = '20261220162300_vip_paid_invoice_terms.sql';

async function installProductionBodies(admin, read) {
  const touching = readdirSync(MIGRATIONS).filter((file) => /^\d{14}_.*\.sql$/.test(file)).sort()
    .filter((file) => live(read(file)).includes('apply_vip_subscription_projection'));
  assert.equal(touching.at(-1), PROJECTION_LAST_TOUCHED,
    'a newer migration names apply_vip_subscription_projection: re-run the renewal proof against it');
  await admin.query(`
    CREATE TABLE IF NOT EXISTS public.union_wallets(union_id uuid PRIMARY KEY, promo_wallet numeric NOT NULL);
    INSERT INTO public.union_wallets VALUES ('${union}', 1000) ON CONFLICT (union_id) DO UPDATE SET promo_wallet = 1000;
    INSERT INTO public.union_clubs(club_id, union_id)
      SELECT c.club_id, '${union}' FROM (SELECT DISTINCT club_id FROM public.club_members) c
       WHERE NOT EXISTS (SELECT 1 FROM public.union_clubs u WHERE u.club_id = c.club_id AND u.union_id = '${union}');
    -- The cashier stand-in: production's refusal shape, production's one
    -- payment per op id, and the promo leg from the union fund.
    CREATE OR REPLACE FUNCTION public.fn_promo_disburse(text,uuid,text,uuid,numeric,text,uuid,uuid)
    RETURNS jsonb LANGUAGE plpgsql AS $cashier$
    DECLARE v_avail numeric;
    BEGIN
      IF EXISTS (SELECT 1 FROM public.disbursements d WHERE d.op = $8) THEN
        RETURN jsonb_build_object('success', true, 'replayed', true, 'transaction_id', $8, 'amount', $5);
      END IF;
      SELECT w.promo_wallet INTO v_avail FROM public.union_wallets w WHERE w.union_id = $2 FOR UPDATE;
      IF v_avail IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'Union Wallet Not Found');
      END IF;
      IF v_avail < $5 THEN
        RETURN jsonb_build_object('success', false, 'error', 'Insufficient Promo Balance',
                                  'available', v_avail, 'requested', $5);
      END IF;
      UPDATE public.union_wallets SET promo_wallet = promo_wallet - $5 WHERE union_id = $2;
      INSERT INTO public.disbursements VALUES ($8, $4, $5);
      INSERT INTO public.chip_ledger(correlation_id,from_type,from_entity_id,to_type,to_entity_id,amount,category,status,club_id)
        VALUES ($8,'union_wallet',$2,'player_wallet',$4,$5,'promo','posted',$7);
      RETURN jsonb_build_object('success', true, 'replayed', false, 'transaction_id', $8, 'amount', $5);
    END $cashier$;
    CREATE OR REPLACE FUNCTION public.fn_raise_notification(uuid,text,text,text,text,jsonb)
    RETURNS void LANGUAGE sql AS $notify$
      INSERT INTO public.notifications(id,user_id,type,title,message,link,data)
        VALUES (gen_random_uuid(),$1,$2,$3,$4,$5,$6)
    $notify$;
    -- The chip dumping rule and its review belong to Club Arena. The stand-in
    -- answers from a flag; the confirmation tables carry the columns read here.
    CREATE TABLE IF NOT EXISTS public.test_dump_flags(user_id uuid PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS public.ca_promo_integrity_cases(id uuid PRIMARY KEY, source_user_id uuid, recipient_id uuid);
    CREATE TABLE IF NOT EXISTS public.ca_chip_dump_confirmations(case_id uuid PRIMARY KEY, confirmed_by uuid);
    CREATE OR REPLACE FUNCTION smarter_private.bankroll_challenge_has_chip_dumping(uuid) RETURNS boolean LANGUAGE sql AS $flag$
      SELECT EXISTS (SELECT 1 FROM public.test_dump_flags t WHERE t.user_id = $1) $flag$;
    -- 20261231174500: a receipt row can only say 25 (Dan, 2026-12-31).
    ALTER TABLE public.vip_renewal_promo_awards ALTER COLUMN chips SET DEFAULT 25;
    ${newestDefinition(read, 'smarter_private', 'vip_resolve_paid_invoice_alert')}
    ${newestDefinition(read, 'public', 'fn_sp_settle_vip_paid_invoice')}
    ${newestDefinition(read, 'public', 'fn_sp_vip_renewal_promo_award')}
    ${newestDefinition(read, 'public', 'fn_sp_vip_promo_payment_reversed')}
    ${newestDefinition(read, 'public', 'expire_lapsed_vip')}
    GRANT EXECUTE ON FUNCTION public.expire_lapsed_vip() TO service_role;
  `);
  const { rows } = await admin.query(
    `SELECT p.proname, md5(p.prosrc) AS body FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname = ANY($1)`, [Object.keys(PRODUCTION_BODIES_20261222)]);
  assert.deepEqual(Object.fromEntries(rows.map((row) => [row.proname, row.body]).sort()),
    Object.fromEntries(Object.entries(PRODUCTION_BODIES_20261222).sort()),
    'the proof must run the function bodies production runs: re-run it and move the pin with the migration');
}

export async function verifyVipRenewalRulings({ admin, worker, read, club }) {
  await installProductionBodies(admin, read);
  const secret = 'whsec_' + randomBytes(24).toString('hex');
  const previous = process.env;
  process.env = { NODE_ENV: 'test', STRIPE_SECRET_KEY: 'sk_test_fixture',
    STRIPE_WEBHOOK_SECRET: secret, SUPABASE_SERVICE_ROLE_KEY: 'fixture',
    NEXT_PUBLIC_SUPABASE_URL: 'https://vip-fixture.invalid' };
  try {
    // The first renewal boundary was ten minutes ago: Stripe has moved the
    // subscription to the next month and has not tried the card yet.
    const now = Math.floor(Date.now() / 1000);
    const starts = [now - 600 - 31 * DAY, now - 600, now - 600 + 31 * DAY, now - 600 + 59 * DAY, now - 600 + 90 * DAY];
    const hold = starts[1] + VIP_RENEWAL_COLLECTION_HOLD_SECONDS;

    await admin.query(`
      INSERT INTO profiles(id,stripe_customer_id,is_vip,vip_tier,vip_expires_at) VALUES ($1,$2,false,NULL,NULL);
    `, [user, customer]);
    await admin.query('INSERT INTO club_members(user_id,club_id) VALUES ($1,$2)', [user, club]);
    const claimed = await worker.query(
      'SELECT claim_vip_subscription_checkout($1,$2,$3,300) AS result', [user, 'checkout-ruling', hash]);
    assert.equal(claimed.rows[0].result.claimed, true);
    const metadata = { type: 'subscription', vip_tier: 'monthly', user_id: user,
      checkout_request_id: 'checkout-ruling', checkout_intent_hash: hash, vip_intro_offer: 'first_month_1usd' };
    const session = { id: 'cs_test_Ruling', livemode: false, subscription: sub, customer, metadata,
      mode: 'subscription', status: 'complete', payment_status: 'paid', currency: 'usd', amount_total: 100,
      invoice: 'in_Ruling0' };
    await admin.query("UPDATE vip_subscription_checkout_claims SET state='open', session_id=$1 WHERE user_id=$2",
      [session.id, user]);
    const item = { id: 'si_ruling', quantity: 1, price: {
      ...vipLine(sub).data[0].price, type: 'recurring', billing_scheme: 'per_unit',
      recurring: { interval: 'month', interval_count: 1, usage_type: 'licensed' },
    } };
    const subscription = { id: sub, customer, metadata, livemode: false, status: 'active',
      items: { data: [item] }, cancel_at_period_end: false, canceled_at: null, pause_collection: null };
    const invoices = new Map(), emails = [], alerts = [];
    const db = transport(admin, worker);
    const stripe = {
      webhooks: new Stripe(process.env.STRIPE_SECRET_KEY).webhooks,
      checkout: { sessions: { list: async () => ({ data: [session], has_more: false }) } },
      subscriptions: { retrieve: async (key) => { assert.equal(key, sub); return structuredClone(subscription); } },
      customers: { retrieve: async (key) => { assert.equal(key, customer); return { id: key, livemode: false }; } },
      invoices: { retrieve: async (key) => structuredClone(invoices.get(key)) },
      charges: { retrieve: async (key) => { assert.equal(key, 'ch_Ruling0'); return invoices.get('in_Ruling0').charge; } },
    };
    const handler = loadWebhook(db, stripe, emails, alerts);
    let delivery = 0;
    const deliver = async (type, object, expected = 200, eventId = 'evt_Ruling' + (++delivery)) => {
      const payload = JSON.stringify({ id: eventId, type, livemode: false, data: { object } });
      const req = Readable.from([Buffer.from(payload)]);
      req.method = 'POST';
      req.headers = { 'stripe-signature': stripe.webhooks.generateTestHeaderString({ payload, secret }) };
      const res = { status(code) { this.code = code; return this; }, json(body) { this.body = body; }, setHeader() {} };
      await handler(req, res);
      assert.equal(res.code, expected, type + ' ' + eventId + ' ' + JSON.stringify(res.body));
      return { ...res.body, eventId };
    };
    const one = async (query, args = [user]) => (await admin.query(query, args)).rows[0];
    const wallet = async () => (await one(`
      SELECT (SELECT coalesce(sum(amount),0)::int FROM chip_ledger WHERE to_entity_id=$1) AS chips,
        (SELECT coalesce(sum(amount),0)::int FROM diamond_transactions WHERE user_id=$1) AS diamonds`));
    const fund = async () => Number((await one('SELECT promo_wallet FROM union_wallets WHERE union_id=$1', [union])).promo_wallet);
    const access = async () => {
      const row = await one('SELECT is_vip, vip_tier, vip_expires_at FROM profiles WHERE id=$1');
      // The rule every gate applies (serverFeatureGate, fn_wheel_is_vip, the header).
      const live = row.is_vip === true && (row.vip_tier === 'lifetime'
        || (row.vip_expires_at !== null && row.vip_expires_at.getTime() > Date.now()));
      return { live, tier: row.vip_tier, until: row.vip_expires_at?.toISOString() ?? null };
    };
    const ledger = async () => {
      const row = await one('SELECT status, canceled_at, current_period_start, current_period_end FROM vip_subscriptions WHERE user_id=$1');
      return { status: row.status, canceled: row.canceled_at !== null,
        start: row.current_period_start.toISOString(), end: row.current_period_end.toISOString() };
    };
    const lapseCron = async () => Number((await worker.query('SELECT expire_lapsed_vip() AS n')).rows[0].n);
    const award = (id) => one(
      'SELECT status, chips::int, diamonds::int, last_error, reversed_at FROM vip_renewal_promo_awards WHERE stripe_invoice_id=$1', [id]);
    const openAlerts = async (id) => Number((await one(
      "SELECT count(*)::int AS n FROM financial_alerts WHERE source='vip_renewal_promo_chips' AND NOT resolved AND context->>'stripe_invoice_id'=$1", [id])).n);
    const eventInvoice = (row) => ({ id: row.id, currency: 'usd', amount_paid: row.amount_paid,
      parent: { subscription_details: { subscription: sub, metadata } } });
    const invoiceFor = (index, state) => {
      const id = 'in_Ruling' + index, amount = index ? 2000 : 100;
      const base = { id, subscription: sub, customer, livemode: false, currency: 'usd',
        billing_reason: index ? 'subscription_cycle' : 'subscription_create', collection_method: 'charge_automatically',
        period_start: starts[Math.max(index - 1, 0)], period_end: starts[index], amount_due: amount,
        lines: vipLine(sub, 2000, starts[index], starts[index + 1]) };
      if (state === 'draft') return { ...base, status: 'draft', paid: false, amount_paid: 0,
        attempt_count: 0, attempted: false, charge: null, payment_intent: null,
        next_payment_attempt: starts[index] + 3600, status_transitions: { paid_at: null } };
      if (state === 'failed') return { ...base, status: 'open', paid: false, amount_paid: 0,
        attempt_count: 1, attempted: true, charge: null, payment_intent: null,
        next_payment_attempt: starts[index] + 3 * DAY, status_transitions: { paid_at: null } };
      return { ...base, status: 'paid', paid: true, amount_paid: amount, attempt_count: 1, attempted: true,
        status_transitions: { paid_at: starts[index] + 4200 }, payment_intent: 'pi_Ruling' + index,
        charge: { ...paidCharge(id, amount, customer), id: 'ch_Ruling' + index, payment_intent: 'pi_Ruling' + index,
          payment_method_details: { type: 'card', card: { fingerprint: 'ruling-card' } } } };
    };
    const enter = (index, state, status = 'active') => {
      Object.assign(subscription, { status, current_period_start: starts[index],
        current_period_end: starts[index + 1], latest_invoice: 'in_Ruling' + index });
      invoices.set('in_Ruling' + index, invoiceFor(index, state));
      return invoices.get('in_Ruling' + index);
    };
    // The live diamond catalog allows one stipend a day; a real month passes
    // between renewals, so move the earlier posting to its own day.
    const aMonthPasses = () => admin.query(
      "UPDATE diamond_transactions SET created_at = now() - interval '31 days' WHERE user_id=$1 AND transaction_type='vip_stipend'", [user]);

    // ── The $1 signup: 25 chips, 500 Diamonds, one month of VIP. ─────────
    const intro = enter(0, 'paid');
    await deliver('checkout.session.completed', session);
    await deliver('invoice.payment_succeeded', eventInvoice(intro));
    assert.deepEqual(await wallet(), { chips: 25, diamonds: 500 });
    assert.deepEqual(await access(), { live: false, tier: 'monthly', until: iso(starts[1]) },
      'the fixture is ten minutes past the end of the $1 month');

    // ── Stripe rolls the subscription over and has NOT tried the card. ───
    enter(1, 'draft');
    await deliver('customer.subscription.updated', subscription);
    assert.deepEqual(await access(), { live: true, tier: 'monthly', until: iso(hold) },
      'a member whose renewal charge has not been tried keeps VIP');
    assert.deepEqual(await ledger(), { status: 'active', canceled: false, start: iso(starts[0]), end: iso(hold) });
    assert.equal(await lapseCron(), 0, 'the hourly lapse cron leaves a held member alone');
    await deliver('customer.subscription.updated', subscription);
    assert.deepEqual(await access(), { live: true, tier: 'monthly', until: iso(hold) }, 'a repeat does not move the hold');
    assert.deepEqual(await wallet(), { chips: 25, diamonds: 500 }, 'a hold pays nothing');
    assert.equal(await award('in_Ruling1'), undefined);

    // ── The charge FAILS. Not cancelled, no VIP, nothing paid. ───────────
    const failed = enter(1, 'failed', 'past_due');
    await deliver('invoice.payment_failed', eventInvoice(failed));
    assert.deepEqual(await access(), { live: false, tier: null, until: null }, 'a failed renewal has no VIP');
    assert.deepEqual(await ledger(), { status: 'past_due', canceled: false, start: iso(starts[1]), end: iso(starts[2]) },
      'a failed renewal is not a cancellation');
    assert.deepEqual(await wallet(), { chips: 25, diamonds: 500 });
    const failedNotices = () => one("SELECT count(*)::int AS n FROM notifications WHERE user_id=$1 AND type='vip_payment_failed'");
    assert.equal((await failedNotices()).n, 1, 'the member is told once that the charge failed');
    // Stripe tries again and fails again; the subscription update arrives too.
    invoices.set('in_Ruling1', { ...failed, attempt_count: 2 });
    await deliver('invoice.payment_failed', eventInvoice(failed));
    await deliver('customer.subscription.updated', subscription);
    assert.deepEqual(await access(), { live: false, tier: null, until: null });
    assert.equal((await failedNotices()).n, 1);
    assert.equal(await lapseCron(), 0);
    // Retries exhausted with the account set to mark the subscription unpaid.
    subscription.status = 'unpaid';
    await deliver('customer.subscription.updated', subscription);
    assert.deepEqual(await access(), { live: false, tier: null, until: null });
    assert.equal((await ledger()).status, 'unpaid');
    assert.equal((await ledger()).canceled, false);
    assert.equal(await award('in_Ruling1'), undefined, 'an unpaid invoice earns nothing');

    // ── The charge is PAID. VIP returns, 25 chips and 500 Diamonds, once. ─
    const fundBefore = await fund();
    const paid1 = enter(1, 'paid');
    const first = await deliver('invoice.payment_succeeded', eventInvoice(paid1));
    assert.deepEqual(await access(), { live: true, tier: 'monthly', until: iso(starts[2]) }, 'VIP returns when the charge is paid');
    assert.deepEqual(await ledger(), { status: 'active', canceled: false, start: iso(starts[1]), end: iso(starts[2]) });
    assert.deepEqual(await wallet(), { chips: 50, diamonds: 1000 });
    assert.equal(await fund(), fundBefore - 25, 'the 25 chips come out of the Midway Union promo fund');
    assert.deepEqual(await one(`SELECT from_type, from_entity_id::text AS source, to_type, category, amount::int
        FROM chip_ledger WHERE to_entity_id=$1 AND from_type IS NOT NULL ORDER BY created_at DESC NULLS FIRST LIMIT 1`),
      { from_type: 'union_wallet', source: union, to_type: 'player_wallet', category: 'promo', amount: 25 },
      'promo chips only');
    assert.deepEqual(await award('in_Ruling1'), { status: 'awarded', chips: 25, diamonds: 500, last_error: null, reversed_at: null });
    // Stripe redelivers the same event, a new event for the same invoice,
    // the late subscription update and the old $1 invoice. Nothing pays twice.
    assert.equal((await deliver('invoice.payment_succeeded', eventInvoice(paid1), 200, first.eventId)).duplicate, true);
    await deliver('invoice.payment_succeeded', eventInvoice(paid1));
    await deliver('customer.subscription.updated', subscription);
    await deliver('invoice.payment_succeeded', eventInvoice(intro));
    const direct = await worker.query(
      'SELECT fn_sp_vip_renewal_promo_award($1,$2,$3,2000,$4) AS result', [user, sub, 'in_Ruling1', iso(starts[1] + 4200)]);
    assert.equal(direct.rows[0].result.status, 'already_awarded');
    assert.deepEqual(await wallet(), { chips: 50, diamonds: 1000 }, 'one award per invoice on any number of replays');
    assert.equal(await fund(), fundBefore - 25);
    assert.equal((await one('SELECT count(*)::int AS n FROM vip_renewal_promo_awards WHERE user_id=$1')).n, 1);
    assert.deepEqual(await access(), { live: true, tier: 'monthly', until: iso(starts[2]) });

    // ── The next renewal is paid while the promo fund is SHORT. ──────────
    await aMonthPasses();
    await admin.query('UPDATE union_wallets SET promo_wallet = 5 WHERE union_id=$1', [union]);
    const paid2 = enter(2, 'paid');
    const short = await deliver('invoice.payment_succeeded', eventInvoice(paid2), 500);
    assert.deepEqual(await access(), { live: true, tier: 'monthly', until: iso(starts[3]) }, 'the member paid: VIP is on');
    assert.deepEqual(await wallet(), { chips: 50, diamonds: 1500 }, 'the Diamonds are paid, the chips are owed');
    const owed = await award('in_Ruling2');
    assert.equal(owed.status, 'failed');
    assert.match(owed.last_error, /^disburse_refused: Insufficient Promo Balance$/);
    assert.equal(await openAlerts('in_Ruling2'), 1, 'a short fund raises one critical alert');
    assert.equal(alerts.length, 1, 'and pages operations');
    const receipt = (id) => one('SELECT processing_status AS state, attempt_count AS attempts, last_error_code AS code, locked_at FROM stripe_webhook_events WHERE event_id=$1', [id]);
    assert.deepEqual(await receipt(short.eventId), { state: 'retrying', attempts: 1, code: 'handler:Error', locked_at: null },
      'the failed delivery is kept and stays open for the next one');
    // Stripe retries while the fund is still short: still owed, nothing doubled.
    await deliver('invoice.payment_succeeded', eventInvoice(paid2), 500, short.eventId);
    assert.deepEqual(await wallet(), { chips: 50, diamonds: 1500 });
    assert.equal(await openAlerts('in_Ruling2'), 1);
    assert.equal(await fund(), 5, 'a short fund is never overdrawn');
    const twice = await receipt(short.eventId);
    assert.deepEqual([twice.state, twice.attempts], ['failed', 2], 'the second failure is what the critical page reads');
    const stillShort = await redriveOwedVipRenewalChips(db);
    assert.deepEqual({ owed: stillShort.owed, paid: stillShort.paid, stillOwed: stillShort.stillOwed }, { owed: 1, paid: 0, stillOwed: 1 });
    // The fund is topped up. The daily retry pays it without Stripe.
    await admin.query('UPDATE union_wallets SET promo_wallet = 1000 WHERE union_id=$1', [union]);
    const healed = await redriveOwedVipRenewalChips(db);
    assert.deepEqual({ owed: healed.owed, paid: healed.paid, stillOwed: healed.stillOwed, failed: healed.failed },
      { owed: 1, paid: 1, stillOwed: 0, failed: 0 });
    assert.deepEqual(await wallet(), { chips: 75, diamonds: 1500 }, 'the owed chips are paid once the fund can cover them');
    assert.equal(await fund(), 975);
    assert.equal(await openAlerts('in_Ruling2'), 0, 'and the alert closes itself');
    assert.equal((await award('in_Ruling2')).status, 'awarded');
    // Stripe may have stopped sending the event by then: the payment ends its page.
    assert.equal((await receipt(short.eventId)).state, 'done', 'which ends the page');
    assert.equal((await deliver('invoice.payment_succeeded', eventInvoice(paid2), 200, short.eventId)).duplicate, true);
    const undone = await worker.query("SELECT fail_stripe_webhook_event($1,'late') AS result", [short.eventId]);
    assert.equal(undone.rows[0].result.recorded, false, 'a completed receipt is never made a failure again');
    assert.deepEqual(await redriveOwedVipRenewalChips(db), { owed: 0, paid: 0, stillOwed: 0, failed: 0, truncated: false, reasons: {} });
    assert.deepEqual(await wallet(), { chips: 75, diamonds: 1500 });
    assert.equal(await fund(), 975);

    // ── A renewal paid while a chip dumping case stands. ─────────────────
    await aMonthPasses();
    await admin.query('INSERT INTO test_dump_flags VALUES ($1)', [user]);
    const paid3 = enter(3, 'paid');
    await deliver('invoice.payment_succeeded', eventInvoice(paid3));
    assert.deepEqual(await wallet(), { chips: 75, diamonds: 2000 }, 'the Diamonds are paid, the chips are refused');
    assert.equal((await award('in_Ruling3')).status, 'chip_dumping_disqualified');
    const said = await one("SELECT message FROM financial_alerts WHERE source='vip_renewal_promo_chips' AND NOT resolved AND context->>'stripe_invoice_id'=$1", ['in_Ruling3']);
    assert.equal(said.message, 'A paid VIP month did not receive its 25 promo chips (the 500 Diamonds were paid).');
    // The daily retry asks the rule again and is refused while the case stands.
    assert.deepEqual((await redriveOwedVipRenewalChips(db)).reasons, { chip_dumping_disqualified: 1 });
    assert.deepEqual(await wallet(), { chips: 75, diamonds: 2000 });
    assert.equal(await openAlerts('in_Ruling3'), 1);
    // A person confirms the dump: the chips stay refused and the alert ends.
    const dump = '99999999-9999-4999-8999-999999999999';
    await admin.query('INSERT INTO ca_promo_integrity_cases VALUES ($1,$2,NULL)', [dump, user]);
    await admin.query('INSERT INTO ca_chip_dump_confirmations VALUES ($1,NULL)', [dump]);
    assert.equal((await redriveOwedVipRenewalChips(db)).stillOwed, 1);
    assert.equal(await openAlerts('in_Ruling3'), 0, 'a confirmed dump is answered');
    assert.deepEqual(await wallet(), { chips: 75, diamonds: 2000 });
    // The case is released instead: the next retry goes on to the club check.
    await admin.query('DELETE FROM ca_chip_dump_confirmations; DELETE FROM ca_promo_integrity_cases; DELETE FROM test_dump_flags');

    // ── The same renewal while the member is in NO Midway Union club. ────
    await admin.query('DELETE FROM club_members WHERE user_id=$1', [user]);
    assert.deepEqual((await redriveOwedVipRenewalChips(db)).reasons, { no_union_club: 1 });
    assert.deepEqual(await wallet(), { chips: 75, diamonds: 2000 });
    assert.equal((await award('in_Ruling3')).status, 'no_union_club');
    assert.equal(await openAlerts('in_Ruling3'), 1);
    assert.equal((await redriveOwedVipRenewalChips(db)).stillOwed, 1);
    // The member cancels while the chips are owed. The month was paid for, so
    // its own receipt decides; a month nobody recorded still needs the subscription.
    await admin.query("UPDATE vip_subscriptions SET status='canceled' WHERE user_id=$1", [user]);
    assert.deepEqual((await redriveOwedVipRenewalChips(db)).reasons, { no_union_club: 1 });
    const unrecorded = await worker.query('SELECT fn_sp_vip_renewal_promo_award($1,$2,$3,2000,$4) AS result',
      [user, sub, 'in_RulingNever', iso(starts[3] + 4200)]);
    assert.equal(unrecorded.rows[0].result.status, 'subscription_mismatch');
    const elsewhere = await worker.query('SELECT fn_sp_vip_renewal_promo_award($1,$2,$3,1999,$4) AS result',
      [user, sub, 'in_Ruling3', iso(starts[3] + 4200)]);
    assert.equal(elsewhere.rows[0].result.status, 'subscription_mismatch', 'the receipt has to match to the cent');
    // A refund instead would end the owed-chips alert; a dispute can be won.
    for (const [event, left] of [['charge.dispute.created', 1], ['charge.refunded', 0]]) {
      await admin.query('BEGIN');
      await admin.query("SET LOCAL ROLE service_role");
      await admin.query('SELECT fn_sp_vip_promo_payment_reversed($1,$2,$3,$4)', ['in_Ruling3', sub, event, 'ch_Ruling3']);
      await admin.query('RESET ROLE');
      const open = await openAlerts('in_Ruling3');
      await admin.query('ROLLBACK');
      assert.equal(open, left, event);
    }
    await admin.query('INSERT INTO club_members(user_id,club_id) VALUES ($1,$2)', [user, club]);
    assert.equal((await redriveOwedVipRenewalChips(db)).paid, 1, 'the chips follow once the member has a club');
    assert.deepEqual(await wallet(), { chips: 100, diamonds: 2000 });
    assert.equal(await openAlerts('in_Ruling3'), 0);
    assert.equal(await fund(), 950);
    await admin.query("UPDATE vip_subscriptions SET status='active' WHERE user_id=$1", [user]);
    assert.deepEqual(await access(), { live: true, tier: 'monthly', until: iso(starts[4]) });

    // ── A hold that is never followed by a charge runs out by itself. ────
    // (The card was never tried and Stripe sent nothing more.) The ledger is
    // put back to a term that ended two hours ago, exactly what a hold leaves.
    await admin.query(`UPDATE vip_subscriptions SET current_period_end = now() - interval '1 second' WHERE user_id=$1`, [user]);
    await admin.query(`UPDATE profiles SET vip_expires_at = now() - interval '1 second' WHERE id=$1`, [user]);
    assert.equal(await lapseCron(), 1, 'an expired hold lapses like any other expired term');
    assert.equal((await access()).live, false);
  } finally {
    process.env = previous;
  }
}
