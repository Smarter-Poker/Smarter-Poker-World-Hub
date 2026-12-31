// Real, isolated PG17. Source the five pinned functions from the previous
// production migration and this migration's rollback. Only the unrelated
// payment rails and authentication hook use isolated stand-ins.
import test from 'node:test';
import { verifyVipCycles } from './helpers/vip-accelerated-cycle.mjs';
import { verifyVipRenewalRulings } from './helpers/vip-renewal-rulings.mjs';
import { verifyVipReturningMember } from './helpers/vip-returning-member.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { postgresEnv } from './helpers/postgres-scratch.mjs';

const migrations = new URL('../supabase/migrations/', import.meta.url);
const read = (file) => readFileSync(new URL(file, migrations), 'utf8');
const file = readdirSync(migrations).find((name) => /^\d{14}_settle_vip_renewal_stipend\.sql$/.test(name));
const fields = readdirSync(migrations).find((name) => /^\d{14}_vip_paid_receipt_fields\.sql$/.test(name));
const [base, undo] = read(fields).split(/^-- ROLLBACK:.*\n/m);
const [functions, reverse] = read(file).split(/^-- ROLLBACK:.*\n/m);
const terms = readdirSync(migrations).find((name) => /^\d{14}_vip_paid_invoice_terms\.sql$/.test(name));
const [installTerms, undoTerms] = read(terms).split(/^-- ROLLBACK:.*\n/m);
const readback = readdirSync(migrations).find((name) => /^\d{14}_vip_paid_terms_readback\.sql$/.test(name));
const [installRead, undoRead] = read(readback).split(/^-- ROLLBACK:.*\n/m);
const invoiceConstraint = readdirSync(migrations).find(name => name.endsWith('_vip_invoice_stipend_constraint.sql'));
const [installConstraint, undoConstraint] = read(invoiceConstraint).split(/^-- ROLLBACK:.*\n/m);
const invoiceStipend = readdirSync(migrations).find(name => name.endsWith('_vip_invoice_stipend.sql'));
const [installInvoice, undoInvoice] = read(invoiceStipend).split(/^-- ROLLBACK:.*\n/m);
const oldProjection = read('20261127171926_vip_failed_renewal_revokes_card_vip.sql');
const projectionStart = oldProjection.indexOf('CREATE OR REPLACE FUNCTION public.apply_vip_subscription_projection');
const projection = oldProjection.slice(projectionStart).match(/^[\s\S]*?AS (\$[a-z_]*\$)[\s\S]*?\1;/i)[0];
const install = base + functions;
const rollback = (reverse + undo).replace(/^-- ?/gm, '');
const oldAwards = rollback.slice(rollback.indexOf('CREATE OR REPLACE FUNCTION'), rollback.indexOf('DO $stipend$'));
const previous = read('20261212030623_academy_no_diamond_multiplier.sql');
const stipend = previous.slice(previous.indexOf('CREATE OR REPLACE FUNCTION'), previous.indexOf('$function$;') + '$function$;'.length);
const fixture = `
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE SCHEMA smarter_private;
CREATE SCHEMA extensions;
CREATE TABLE public.vip_subscriptions(user_id uuid, stripe_subscription_id text, tier text, status text, price_usd numeric);
CREATE TABLE public.vip_subscription_checkout_claims(user_id uuid,request_id text,intent_hash text,state text);
ALTER TABLE public.vip_subscriptions ADD COLUMN id uuid default gen_random_uuid(),
  ADD COLUMN current_period_start timestamptz, ADD COLUMN current_period_end timestamptz,
  ADD COLUMN stripe_customer_id text, ADD COLUMN cancel_at_period_end boolean, ADD COLUMN canceled_at timestamptz,
  ADD COLUMN updated_at timestamptz, ADD CONSTRAINT vip_sub_unique UNIQUE(stripe_subscription_id);
CREATE TABLE public.profiles(id uuid primary key, stripe_customer_id text, diamonds integer default 0, diamond_balance integer default 0, diamond_multiplier numeric default 2, is_vip boolean default true, vip_tier text default 'monthly', vip_expires_at timestamptz default now()+'1 month',updated_at timestamptz);
CREATE TABLE public.vip_renewal_promo_awards(stripe_invoice_id text primary key, user_id uuid, stripe_subscription_id text, amount_paid_cents integer, paid_at timestamptz, chips numeric default 20, status text default 'pending', op_id uuid unique, club_id uuid, transaction_id uuid, last_error text, awarded_at timestamptz, updated_at timestamptz);
CREATE TABLE public.vip_signup_promo_awards(stripe_invoice_id text unique, user_id uuid primary key, stripe_subscription_id text, amount_paid_cents integer,paid_at timestamptz,diamonds_status text default 'pending',diamonds_detail jsonb,chips_status text default 'pending',chips_detail jsonb,updated_at timestamptz);
CREATE TABLE public.club_members(user_id uuid, club_id uuid,role text default 'member',is_active boolean,status text,membership_lifecycle_status text,joined_at timestamptz,created_at timestamptz);
CREATE TABLE public.clubs(id uuid,name text);
CREATE TABLE public.union_clubs(club_id uuid,union_id uuid);
CREATE TABLE public.financial_alerts(source text,severity text,message text,context jsonb,resolved boolean default false,resolution text,resolved_at timestamptz);
CREATE TABLE public.ca_payout_freeze(scope text,cleared_at timestamptz);
CREATE TABLE public.diamond_reward_catalog(action_key text,active boolean,diamonds integer,max_per_day integer,counts_toward_daily_cap boolean,lifetime boolean,category text);
INSERT INTO public.diamond_reward_catalog VALUES ('vip_stipend',true,500,1,false,false,'vip'),('other',true,100,NULL,false,false,'other');
CREATE TABLE public.diamond_transactions(user_id uuid,amount integer,transaction_type text,type text, description text,balance_after int,reference_id text unique,metadata jsonb,created_at timestamptz,counterparty text, issuance_class text);
CREATE TABLE public.disbursements(op uuid primary key,uid uuid,amount numeric);
CREATE FUNCTION public.fn_promo_disburse(text,uuid,text,uuid,numeric,text,uuid,uuid) RETURNS jsonb LANGUAGE sql AS $$INSERT INTO public.disbursements VALUES ($8,$4,$5);SELECT jsonb_build_object('success',true,'transaction_id',$8)$$;
CREATE FUNCTION public.fn_caller_is_engine() RETURNS boolean LANGUAGE sql AS $$ SELECT current_setting('role')='service_role' $$;
CREATE FUNCTION public.fn_platform_frozen() RETURNS boolean LANGUAGE sql AS $$ SELECT EXISTS(SELECT FROM ca_payout_freeze where scope='platform') $$;
CREATE FUNCTION public.fn_entry_purchases_frozen() RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
CREATE FUNCTION smarter_private.bankroll_challenge_has_chip_dumping(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
CREATE FUNCTION smarter_private.daily_v1_uses_program(uuid,date) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
CREATE TABLE smarter_private.daily_v1_days(user_id uuid,lane text,reward_date date,diamonds integer);
CREATE TABLE smarter_private.daily_v1_answers(user_id uuid,reward_date date,owner text);
CREATE FUNCTION public.fn_ca_mint(text,text,uuid,integer,text,text,text) RETURNS jsonb LANGUAGE sql AS $$ INSERT INTO diamond_transactions(user_id,amount,reference_id) VALUES ($3,$4,$6);SELECT jsonb_build_object('ok',true) $$;

CREATE TABLE public.sp_signup_welcome_back_awards(user_id uuid primary key,status text,amount numeric,op_id uuid,transaction_id uuid,club_id uuid,union_id uuid,awarded_at timestamptz);
CREATE TABLE public.chip_ledger(id uuid default gen_random_uuid(),from_type text,to_type text,to_entity_id uuid,from_entity_id uuid,category text,status text,amount numeric,created_at timestamptz,correlation_id uuid,club_id uuid);
CREATE FUNCTION public.fn_club_membership_lock(uuid) RETURNS void LANGUAGE sql AS $$ SELECT pg_advisory_xact_lock(hashtextextended('membership:'||$1::text,0)) $$;
${oldAwards}
${projection}
${stipend}
CREATE OR REPLACE FUNCTION smarter_private.vip_signup_promo_note_chips(p_user_id uuid, p_result jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
  UPDATE public.vip_signup_promo_awards a
     SET chips_status = CASE WHEN COALESCE((p_result ->> 'success')::boolean, false)
                             THEN 'granted'
                             ELSE COALESCE(NULLIF(p_result ->> 'status', ''), 'refused') END,
         chips_detail = p_result,
         updated_at = clock_timestamp()
   WHERE a.user_id = p_user_id
     AND a.chips_status <> 'granted';
  -- PAID_SIGNUP_CHIPS_ALERT_CLOSES_20261218: the alert closes itself once the chips land.
  IF COALESCE((p_result ->> 'success')::boolean, false) THEN
    UPDATE public.financial_alerts f
       SET resolved = true, resolved_at = clock_timestamp(), resolution = 'The 25 promo chips were paid.'
     WHERE f.source = 'vip_signup_promo_chips' AND NOT f.resolved
       AND f.context ->> 'user_id' = p_user_id::text;
  END IF;
  -- PAID_SIGNUP_CHIPS_ALERT_20261217: a paid signup whose chips did not land is a
  -- critical financial alert (one open alert per player), never a silent row.
  IF NOT COALESCE((p_result ->> 'success')::boolean, false)
     -- Not failures: an engine break (Stripe sends the event again), a step the player
     -- is already asked to take, and the owner's own denial.
     AND COALESCE(p_result ->> 'status', '') NOT IN
         ('frozen', 'phone_not_verified', 'waiting_for_club_join', 'review_denied')
     AND EXISTS (SELECT 1 FROM public.vip_signup_promo_awards a
                  WHERE a.user_id = p_user_id AND a.chips_status <> 'granted')
     AND NOT EXISTS (SELECT 1 FROM public.financial_alerts f
                      WHERE f.source = 'vip_signup_promo_chips' AND NOT f.resolved
                        AND f.context ->> 'user_id' = p_user_id::text) THEN
    INSERT INTO public.financial_alerts (severity, source, message, context)
    VALUES ('critical', 'vip_signup_promo_chips',
            'A player paid the 1 USD VIP signup and their 25 promo chips were not paid.',
            jsonb_build_object('user_id', p_user_id, 'result', p_result));
  END IF;
END;
$function$
;
CREATE FUNCTION public.fn_ca_signup_bonus(uuid) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('success',false,'status','waiting_for_club_join','amount',0)
$$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public, smarter_private FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_sp_vip_signup_promo_award(uuid,text,text,integer,timestamptz),
  public.fn_sp_vip_renewal_promo_award(uuid,text,text,integer,timestamptz),
  public.fn_sp_vip_signup_promo_claim_chips(uuid), public.award_diamonds_v2(uuid,text,text,text,jsonb) TO service_role;
`;

test('VIP settlement serializes replays, preserves past chips, and verifies one fixed stipend', async (t) => {
  const bin = [process.env.PG_BINDIR, process.env.PG17_BINDIR, '/opt/homebrew/opt/postgresql@17/bin',
    '/usr/local/opt/postgresql@17/bin', '/usr/lib/postgresql/17/bin'].find((path) => path && existsSync(join(path, 'initdb')));
  assert.ok(bin && process.getuid?.() !== 0, 'PostgreSQL 17 initdb needs an installed, non-root server');
  const dir = mkdtempSync(join(tmpdir(), 'vp-'));
  const { Client } = createRequire(import.meta.url)('pg');
  const clients = [];
  const invoke = (command, args) => execFileSync(join(bin, command), args, { stdio: 'pipe', env: postgresEnv() });
  const data = join(dir, 'data');
  let running = false;
  try {
    invoke('initdb', ['-D', data, '-U', 'postgres', '--no-locale', '--encoding=UTF8', '-A', 'trust']);
    invoke('pg_ctl', ['-D', data, '-w', '-o', `-h '' -k '${dir}'`, '-l', join(dir, 'log'), 'start']);
    running = true;
    for (let i = 0; i < 3; i++) {
      const client = new Client({ host: dir, port: 5432, user: 'postgres', database: 'postgres' });
      await client.connect();
      clients.push(client);
    }
    const [admin, worker, replay] = clients;
    const sql = async (query, conn = admin) => (await conn.query(query)).rows[0]?.value;
    await admin.query(fixture);
    const user = '11111111-1111-4111-8111-111111111111';
    const club = '22222222-2222-4222-8222-222222222222';
    const union = 'fade0000-0000-0000-0000-000000000001';
    await admin.query(`
      INSERT INTO profiles (id) VALUES ('${user}');
      INSERT INTO vip_subscriptions VALUES ('${user}', 'sub_exact', 'monthly', 'active', 20);
      INSERT INTO clubs VALUES ('${club}', 'Member');
      INSERT INTO club_members(user_id,club_id) VALUES ('${user}', '${club}');
      INSERT INTO union_clubs VALUES ('${club}', '${union}');
    `);
    await worker.query('SET ROLE service_role');
    await replay.query('SET ROLE service_role');
    const signup = `SELECT fn_sp_vip_signup_promo_award('${user}','sub_exact','in_signup',100,'2027-01-31 23:30:00+00') AS value`;
    const renewal = `SELECT fn_sp_vip_renewal_promo_award('${user}','sub_exact','in_renew',2000,'2027-03-01 00:30:00+00') AS value`;
    const count = (table) => sql(`SELECT count(*)::int AS value FROM ${table}`);
    // Reproduce the multiplier drift, then roll back all setup payments.
    await worker.query('BEGIN');
    const issue = (action, ref) => sql(`SELECT award_diamonds_v2('${user}','${action}','${ref}') AS value`, worker);
    assert.equal((await issue('vip_stipend', 'before')).awarded, 1000);
    await worker.query('ROLLBACK');
    await admin.query(install);
    await admin.query(rollback);
    await admin.query(install);
    await admin.query(installTerms);
    for (const role of ['anon','authenticated','service_role']) {
      await replay.query(`SET ROLE ${role}`);
      await assert.rejects(replay.query('SELECT * FROM public.vip_paid_invoice_terms'), { code: '42501' });
      await assert.rejects(replay.query('DELETE FROM public.vip_paid_invoice_terms'), { code: '42501' });
    }
    await admin.query(installRead);
    await admin.query(undoRead.replace(/^-- ?/gm, ''));
    await assert.rejects(replay.query('SELECT * FROM public.vip_paid_invoice_terms'), { code: '42501' });
    await admin.query(undoTerms.replace(/^-- ?/gm, ''));
    await admin.query(installTerms);
    await admin.query(installRead);
    await admin.query(installConstraint);
    await admin.query(installInvoice);
    await admin.query(undoInvoice.replace(/^-- ?/gm, ''));
    await admin.query(undoConstraint.replace(/^-- ?/gm, ''));
    await admin.query(installConstraint);
    await admin.query(installInvoice);
    for (const role of ['anon','authenticated','service_role']) {
      await replay.query(`SET ROLE ${role}`);
      if (role !== 'service_role') {
        await assert.rejects(replay.query('SELECT * FROM public.vip_paid_invoice_terms'), { code: '42501' });
      }
      for (const mutation of ['DELETE FROM', 'TRUNCATE', 'UPDATE']) {
        const suffix = mutation === 'UPDATE' ? ' SET paid_at = now()' : '';
        await assert.rejects(replay.query(`${mutation} public.vip_paid_invoice_terms${suffix}`), { code: '42501' });
      }
      await assert.rejects(replay.query('INSERT INTO public.vip_paid_invoice_terms DEFAULT VALUES'), { code: '42501' });
    }
    await admin.query("UPDATE vip_subscriptions SET current_period_start='2027-01-31 23:30:00+00', current_period_end='2027-02-28 23:30:00+00',stripe_customer_id='cus_exact'");
    const settle = (kind, id, cents, paid, start, end) => `SELECT fn_sp_settle_vip_paid_invoice(
      '${user}', 'sub_exact','in_${id}',${cents},'${paid}','${kind}','cus_exact','ch_${id}','pi_${id}','${start}','${end}','usd') AS value`;
    const start = '2027-01-31 23:30:00+00';
    const renew = '2027-02-28 23:30:00+00';
    const end = '2027-03-31 23:30:00+00';
    const paidSignup = settle('signup', 'signup', 100, start, start, renew);
    const paidRenewal = settle('renewal', 'renew', 2000, '2027-03-01 00:30:00+00', renew, end);
    await replay.query('SET ROLE authenticated');
    await assert.rejects(sql(paidSignup, replay), { code: '42501' });
    await assert.rejects(sql(paidRenewal, replay), { code: '42501' });
    await assert.rejects(sql(signup, replay), { code: '42501' });
    await assert.rejects(sql(renewal, replay), { code: '42501' });
    await replay.query('SET ROLE service_role');
    assert.equal((await sql(signup.replace(',100,', ',99,'), worker)).status, 'invalid_request');
    assert.equal((await sql(renewal.replace(',2000,', ',1999,'), worker)).status, 'subscription_mismatch');
    assert.equal(await count('diamond_transactions'), 0);
    await assert.rejects(sql(paidSignup.replace('usd','cad'), worker), /identity/);
    await assert.rejects(sql(paidSignup.replace('cus_exact','cus_other'), worker), /owner changed/);
    await assert.rejects(sql(paidSignup.replace('02-28','02-27'), worker), /period or owner/);
    const [one, two] = await Promise.all([sql(paidSignup, worker), sql(paidSignup, replay)]);
    await assert.rejects(sql(paidSignup.replace('ch_signup','ch_replaced'), worker), /recorded payment/);
    await assert.rejects(sql(settle('renewal','overlap',2000,start,start,renew), worker), /conflicts with signup/);
    await assert.rejects(sql(settle('renewal','late',2000,renew,start,renew), worker), /identity/);
    assert.equal(one.diamonds, 500);
    assert.equal(two.chips_status, 'waiting_for_club_join');
    assert.equal(await count('diamond_transactions'), 1);
    const welcome = `INSERT INTO sp_signup_welcome_back_awards
      VALUES ('${user}','awarded',25,md5('kingfish-signup-bonus:${user}')::uuid,NULL,'${club}','${union}','2027-02-01')`;
    await admin.query(welcome);
    assert.equal((await sql(signup, worker)).chips, 25, 'direct club grant settled the waiting receipt');
    const project = (from, until, state = 'active') => sql(`SELECT apply_vip_subscription_projection(
      '${user}','sub_exact','cus_exact','checkout',repeat('a',64),'monthly','${state}',20,
      '${from}','${until}',false,NULL) AS value`);
    await admin.query(`UPDATE profiles SET vip_expires_at='2032-01-01',vip_tier='yearly' WHERE id='${user}'`);
    assert.equal((await project(renew, end)).state, 'projected');
    assert.equal((await project(start, renew, 'past_due')).state, 'stale_period');
    await admin.query(`INSERT INTO vip_subscription_checkout_claims VALUES ('${user}','checkout',repeat('a',64),'admitting')`);
    assert.equal((await project(start, renew)).state, 'stale_period', 'even an exact admitting claim cannot regress a projected period');
    await admin.query('DELETE FROM vip_subscription_checkout_claims');
    assert.equal(await sql("SELECT vip_tier AS value FROM profiles"), 'yearly');
    await assert.rejects(sql(paidSignup, worker), /period or owner/);
    await assert.rejects(sql(paidRenewal.replace('ch_renew','ch_signup'), worker), /unique/);
    await assert.rejects(sql(paidRenewal.replace('pi_renew','pi_signup'), worker), /unique/);
    assert.equal(await count('disbursements'), 0, 'payment conflicts roll back grants atomically');
    await admin.query("INSERT INTO ca_payout_freeze(scope) VALUES ('diamond_issuance')");
    assert.match((await sql(paidRenewal, worker)).status, /^stipend_error:/);
    assert.equal(await count('disbursements'), 0);
    assert.equal(await count('financial_alerts'), 1);
    await admin.query('DELETE FROM ca_payout_freeze');
    const answers = await Promise.all([sql(paidRenewal, worker), sql(paidRenewal, replay)]);
    await assert.rejects(sql(paidRenewal.replaceAll('_renew', '_other'), worker), /unique/);
    await assert.rejects(sql(renewal.replace('in_renew','in_other'), worker), /unique/);
    assert.equal(await count('public.vip_paid_invoice_terms'), 2);
    assert.equal(await sql('SELECT count(*)::int AS value FROM public.vip_paid_invoice_terms',worker), 2);
    assert.deepEqual(answers.map((r) => r.status).sort(), ['already_awarded', 'awarded']);
    // The December 20 function is installed here; the 25 of 2026-12-31 is proven in vip-renewal-rulings.mjs.
    for (const r of answers) { assert.equal(r.amount, 20); assert.equal(r.diamonds, 500); }
    assert.equal(await count('disbursements'), 1);
    assert.equal(await count('diamond_transactions'), 2);
    assert.equal(await count('financial_alerts WHERE NOT resolved'), 0);
    const key = 'vip_renewal_in_renew';
    await assert.rejects(admin.query("UPDATE vip_renewal_promo_awards SET stipend_reference_id='vip_renewal_in_other'"), { code: '23514' });
    assert.equal(await sql('SELECT stipend_reference_id AS value FROM vip_renewal_promo_awards'), key);
    assert.equal((await issue('vip_stipend', key)).awarded, 0);
    assert.equal((await issue('other', 'unrelated')).awarded, 200, 'other actions retain their multiplier');
    assert.equal((await sql(renewal.replace('03-01', '03-02'), worker)).status, 'invoice_mismatch');
    const reverse = (invoice, conn, charge = invoice.replace('in_', 'ch_')) => sql(`SELECT fn_sp_vip_promo_payment_reversed(
      '${invoice}','sub_exact','charge.refunded','${charge}') AS value`, conn);
    await assert.rejects(reverse('in_signup', worker, 'ch_other'), /Reversal conflicts/);
    assert.equal(await count('financial_alerts WHERE NOT resolved'), 0);
    await Promise.all([reverse('in_signup', worker), reverse('in_signup', replay)]);
    assert.equal(await count('financial_alerts WHERE NOT resolved'), 1);
    assert.equal((await sql(signup, worker)).status, 'payment_reversed');
    assert.equal((await sql(`SELECT fn_sp_vip_signup_promo_claim_chips('${user}') AS value`, worker)).status, 'payment_reversed');
    assert.equal(await sql(`SELECT smarter_private.vip_signup_promo_qualified('${user}') AS value`), false);
    await reverse('in_renew', worker);
    assert.equal((await sql(renewal, worker)).status, 'payment_reversed');
    assert.equal(await count('disbursements'), 1);
    // A historical welcome grant is proven by its original posted leg,
    // and never replayed just because the paid signup arrived later.
    const prior = '33333333-3333-4333-8333-333333333333';
    await admin.query(`
      INSERT INTO profiles(id) VALUES ('${prior}');
      INSERT INTO vip_subscriptions VALUES ('${prior}', 'sub_prior', 'monthly', 'active', 20);
      UPDATE vip_subscriptions SET current_period_start='${start}',current_period_end='${renew}' WHERE user_id='${prior}';
      ${welcome.replaceAll(user, prior).replace('2027-02-01', '2026-11-05')};
      INSERT INTO chip_ledger (from_type,to_type,from_entity_id,to_entity_id,club_id,category,status,amount,created_at)
        VALUES ('union_wallet','player_wallet','${union}','${prior}','${club}','promo','posted',25,'2026-11-05');
    `);
    const historical = await sql(signup.replace(user, prior).replace('sub_exact', 'sub_prior').replace('in_signup', 'in_prior'), worker);
    assert.equal(historical.chips, 25);
    assert.equal(await count('disbursements'), 1);
    // Exercise the exact historical settlement with isolated input and mint
    // journal. No live identifiers or provider calls in this database.
    const settlement = read(readdirSync(migrations).find(name => name.endsWith('_vip_prelaunch_receipts.sql')));
    await admin.query(`
      CREATE SCHEMA auth;
      CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$ SELECT current_setting('role') $$;
      ALTER TABLE public.financial_alerts ADD COLUMN id bigint GENERATED ALWAYS AS IDENTITY;
      ALTER TABLE public.profiles ADD COLUMN username text;
      CREATE VIEW public.ca_mint_ledger AS SELECT user_id holder_id, reference_id op_id, amount,
        'diamonds' AS asset, 'mint' AS action FROM public.diamond_transactions;
      CREATE OR REPLACE FUNCTION public.fn_ca_mint(text,text,uuid,integer,text,text,text)
      RETURNS jsonb LANGUAGE sql AS $$
        INSERT INTO diamond_transactions(user_id,amount,reference_id) VALUES ($3,$4,$6);
        UPDATE profiles SET diamonds=diamonds+$4 WHERE id=$3;
        SELECT jsonb_build_object('ok',true)
      $$;`);
    await admin.query(settlement);
    const cases = ['Slimmons','BLACKBET'].map((username,i) => ({
      username, uid:'44444444-4444-4444-8444-44444444444'+i, customer:'cus_test'+i, sub:'sub_test'+i,
      invoice:'in_test'+i, cents:100, category:i?'promo_send':'promo',
      start:i?'2026-12-15T01:24:11Z':'2026-12-11T21:30:37Z',
      paid_at:i?'2026-12-15T01:24:15Z':'2026-12-11T21:30:41Z',
      chip_at:i?'2026-12-15T01:28:26.527113Z':'2026-11-05T03:23:18.6983Z',
    }));
    for (const row of cases) {
      await admin.query("INSERT INTO profiles(id,username,stripe_customer_id,vip_expires_at) VALUES ($1,$2,$3,now()+'40 days')",
        [row.uid,row.username,row.customer]);
      await admin.query("INSERT INTO vip_subscriptions(user_id,stripe_subscription_id,tier,status,price_usd,stripe_customer_id,current_period_start,current_period_end) VALUES ($1,$2,'monthly','active',20,$3,$4,now()+'30 days')",
        [row.uid,row.sub,row.customer,row.start]);
      await admin.query("INSERT INTO chip_ledger(to_type,to_entity_id,amount,category,status,created_at) VALUES ('player_wallet',$1,25,$2,'posted',$3)",
        [row.uid,row.category,row.chip_at]);
    }
    const run = async (client, rows, commit) => (await client.query(
      'SELECT public.fn_sp_vip_prelaunch_receipts($1::jsonb,$2) AS result', [JSON.stringify(rows),commit])).rows[0].result;
    await replay.query('SET ROLE authenticated');
    await assert.rejects(run(replay,cases,true), { code: '42501' });
    await assert.rejects(run(worker,[cases[0],{ ...cases[1], cents:0 }],true));
    const probe = await run(worker,cases,false);
    assert.equal(probe.committed,false);
    assert.equal(probe.verified.length,2);
    const scoped = "profiles WHERE username IS NOT NULL AND diamonds = 500";
    assert.equal(await count(scoped),0);
    const chipCount = await count('chip_ledger');
    const result = await run(worker,cases,true);
    assert.deepEqual(result.verified,probe.verified);
    assert.equal(result.committed,true);
    await assert.rejects(run(worker,cases,true));
    assert.equal(await count(scoped),2);
    assert.equal(await count('chip_ledger'),chipCount);
    assert.equal(await count("financial_alerts WHERE source='vip_intro_bundle_extension' AND resolved"),2);
    await t.test('annual renewal shares a posted calendar stipend without minting again', async () => {
      const annual = '66666666-6666-4666-8666-666666666666';
      const annualKey = 'vip_stipend_' + annual + '_2027-02';
      await admin.query(`
        INSERT INTO profiles(id,stripe_customer_id,vip_tier) VALUES ('${annual}','cus_annual','yearly');
        INSERT INTO vip_subscriptions(user_id,stripe_subscription_id,tier,status,price_usd,
          stripe_customer_id,current_period_start,current_period_end)
        VALUES ('${annual}','sub_annual','yearly','active',200,'cus_annual','${renew}','2028-02-28 23:30:00+00');
        INSERT INTO club_members(user_id,club_id) VALUES ('${annual}','${club}');
      `);
      assert.equal((await sql(`SELECT award_diamonds_v2('${annual}','vip_stipend','${annualKey}') AS value`, worker)).awarded, 500);
      const yearly = settle('renewal','annual',20000,'2027-03-01 00:30:00+00',renew,'2028-02-28 23:30:00+00')
        .replace(user, annual).replaceAll('_exact','_annual');
      assert.equal((await sql(yearly, worker)).status, 'awarded');
      assert.equal((await sql(yearly, worker)).status, 'already_awarded');
      assert.equal(await count(`diamond_transactions WHERE user_id='${annual}'`), 1);
      assert.equal(await sql(`SELECT stipend_reference_id AS value FROM vip_renewal_promo_awards WHERE user_id='${annual}'`), annualKey);
    });
    await t.test('signed checkout, two month-end renewals, interrupted settlement and member recovery', () =>
      verifyVipCycles({ admin, worker, replay, read, club }));
    await t.test('the $20 renewal on production bodies: hold, failed charge, recovery, replay, short fund, no club', () =>
      verifyVipRenewalRulings({ admin, worker, read, club }));
    await t.test('a returning member: a $20 first month, a partial refund, a cancellation, and a chargeback that is won', () =>
      verifyVipReturningMember({ admin, worker, read, club }));
  } finally {
    await Promise.all(clients.map((c) => c.end()));
    if (running) invoke('pg_ctl', ['-D', data, '-w', '-m', 'fast', 'stop']);
    rmSync(dir, { recursive: true, force: true });
  }
});
