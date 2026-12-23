// Alert 463199 (2026-12-23): a member paid the $1 first month with something
// other than a card. Stripe names such a payment py_..., the settlement took
// only ch_..., and the member got VIP without the 500 Diamonds and 25 chips.
// This runs the real migration on PostgreSQL over the real installed bodies of
// both functions; only the tables and the reward functions are stand-ins.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { makeScratchDir, postgresEnv } from './helpers/postgres-scratch.mjs';

const dir = new URL('../supabase/migrations/', import.meta.url);
const read = (name) => readFileSync(new URL(name, dir), 'utf8');
const FIX = '20261223141507_vip_payments_made_without_a_card_settle.sql';
const body = (file, name) => {
  const sql = read(file);
  const from = sql.slice(sql.lastIndexOf(`CREATE OR REPLACE FUNCTION public.${name}(`));
  return from.match(/^[\s\S]*?AS (\$[a-z_]*\$)[\s\S]*?\1;?/)[0].replace(/;?$/, ';');
};

const STAND_IN = `
CREATE SCHEMA smarter_private;
CREATE TABLE public.profiles(id uuid PRIMARY KEY);
CREATE TABLE public.vip_subscriptions(user_id uuid, stripe_subscription_id text, stripe_customer_id text,
  status text, current_period_start timestamptz, current_period_end timestamptz);
CREATE TABLE public.vip_signup_promo_awards(user_id uuid, stripe_invoice_id text, stripe_subscription_id text,
  paid_at timestamptz, reversed_at timestamptz, updated_at timestamptz);
CREATE TABLE public.vip_renewal_promo_awards(LIKE public.vip_signup_promo_awards);
CREATE TABLE public.vip_paid_invoice_terms(stripe_invoice_id text PRIMARY KEY, stripe_subscription_id text,
  user_id uuid, kind text, period_start timestamptz, period_end timestamptz, paid_at timestamptz,
  charge_id text, payment_intent_id text);
CREATE TABLE public.financial_alerts(severity text, source text, message text, context jsonb,
  resolved boolean DEFAULT false, resolved_at timestamptz, resolution text);
CREATE FUNCTION public.fn_caller_is_engine() RETURNS boolean LANGUAGE sql AS 'SELECT true';
CREATE FUNCTION smarter_private.vip_resolve_paid_invoice_alert(text) RETURNS void LANGUAGE sql AS 'SELECT NULL::void';
CREATE FUNCTION public.fn_sp_vip_signup_promo_award(u uuid, s text, i text, c integer, p timestamptz)
RETURNS jsonb LANGUAGE plpgsql AS $f$ BEGIN
  INSERT INTO public.vip_signup_promo_awards VALUES (u, i, s, p);
  RETURN '{"success":true,"status":"qualified","diamonds_status":"granted","chips_status":"granted"}';
END $f$;
CREATE FUNCTION public.fn_sp_vip_renewal_promo_award(uuid, text, text, integer, timestamptz)
RETURNS jsonb LANGUAGE sql AS $f$ SELECT '{}'::jsonb $f$;
INSERT INTO public.profiles VALUES ('11111111-1111-4111-8111-111111111111');
INSERT INTO public.vip_subscriptions VALUES ('11111111-1111-4111-8111-111111111111', 'sub_1', 'cus_1', 'active',
  '2026-12-23 14:10:56+00', '2027-01-23 14:10:56+00');`;

test('a VIP payment made without a card settles once and can be reversed', (t) => {
  const bin = [process.env.PHASE6_POSTGRES_BIN, process.env.PG17_BINDIR, '/usr/lib/postgresql/17/bin',
    '/opt/homebrew/opt/postgresql@17/bin'].find((c) => c && existsSync(join(c, 'initdb')));
  if (!bin) {
    if (process.env.CI === 'true') assert.fail('PostgreSQL 17 binaries are required');
    t.skip('Requires local PostgreSQL binaries');
    return;
  }
  const scratch = makeScratchDir('vip-py-');
  const data = join(scratch, 'data');
  const run = (tool, args, input) => execFileSync(join(bin, tool), args,
    { encoding: 'utf8', env: postgresEnv(), input, stdio: ['pipe', 'pipe', 'pipe'] });
  const sql = (text) => run('psql', ['-h', scratch, '-U', 'postgres', '-d', 'postgres', '-X', '-q', '-A', '-t',
    '-v', 'ON_ERROR_STOP=1'], text).trim();
  let started = false;
  try {
    run('initdb', ['-D', data, '-U', 'postgres', '-A', 'trust', '--no-locale', '--encoding=UTF8']);
    execFileSync(join(bin, 'pg_ctl'), ['-D', data, '-l', join(scratch, 'log'), '-w', '-o',
      `-c listen_addresses='' -c unix_socket_directories='${scratch}'`, 'start'], { env: postgresEnv(), stdio: 'ignore' });
    started = true;
    sql(STAND_IN);
    sql(body('20261221151226_vip_settlement_lock_order_and_alert_resolution.sql', 'fn_sp_settle_vip_paid_invoice'));
    sql(body('20261221203010_money_commerce_promo_iap_lock_and_subxact_hardening.sql', 'fn_sp_vip_promo_payment_reversed'));

    const settle = (charge) => sql(`SELECT public.fn_sp_settle_vip_paid_invoice(
      '11111111-1111-4111-8111-111111111111', 'sub_1', 'in_1', 100, '2026-12-23 14:11:30+00', 'signup', 'cus_1',
      '${charge}', 'pi_1', '2026-12-23 14:10:56+00', '2027-01-23 14:10:56+00', 'usd') ->> 'status';`);
    const reverse = (charge) => sql(`SELECT public.fn_sp_vip_promo_payment_reversed(
      'in_1', 'sub_1', 'charge.refunded', '${charge}');`);
    assert.throws(() => settle('py_1'), /Invalid VIP invoice identity/, 'the old rule no longer reproduces alert 463199');
    assert.throws(() => reverse('py_1'), /Invalid VIP reversal/);

    // The pins are the bodies production runs; any other body is refused.
    sql(read(FIX));
    assert.throws(() => sql(read(FIX)), /changed since it was read/);

    for (const bad of ['', 'pm_1', 'py_', 'xpy_1', 'py_1;', 'ch_']) {
      assert.throws(() => settle(bad), /Invalid VIP invoice identity/, bad);
      assert.throws(() => reverse(bad), /Invalid VIP reversal/, bad);
    }
    assert.equal(settle('py_1'), 'qualified');
    assert.equal(sql('SELECT charge_id FROM public.vip_paid_invoice_terms;'), 'py_1');
    assert.throws(() => settle('ch_1'), /does not match the recorded payment/);
    assert.throws(() => reverse('py_2'), /Reversal conflicts/);
    assert.equal(reverse('py_1'), 't');
    assert.equal(sql('SELECT count(*) FROM public.vip_signup_promo_awards WHERE reversed_at IS NOT NULL;'), '1');

    sql('TRUNCATE public.vip_signup_promo_awards, public.vip_paid_invoice_terms;');
    assert.equal(settle('ch_1'), 'qualified', 'a card payment still settles');
  } finally {
    if (started) run('pg_ctl', ['-D', data, '-m', 'immediate', '-w', 'stop']);
    rmSync(scratch, { recursive: true, force: true });
  }
});

test('no later migration goes back to card payments only', () => {
  for (const name of readdirSync(dir).filter((f) => /^\d{14}_.*\.sql$/.test(f) && f > FIX)) {
    const text = read(name).replace(/--[^\n]*/g, '');
    if (!/FUNCTION public\.(fn_sp_settle_vip_paid_invoice|fn_sp_vip_promo_payment_reversed)\(/i.test(text)) continue;
    assert.doesNotMatch(text, /p_charge_id,\s*''\)\s*!~\s*'\^ch_/, name);
  }
});
