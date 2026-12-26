/**
 * A real PostgreSQL with the offerwall tables, the live Diamond guard and the
 * installed history of fn_offerwall_settle, for tests that prove payouts.
 */
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import net from 'node:net';
import { join, resolve } from 'node:path';
import { makeScratchDir, postgresEnv } from './postgres-scratch.mjs';

const ROOT = resolve(import.meta.dirname, '..', '..');
const MIGRATIONS = join(ROOT, 'supabase', 'migrations');
export const readMigration = (name) => readFileSync(join(MIGRATIONS, name), 'utf8');
export const HOLD_SCHEMA_MIGRATION = '20261225183830_offerwall_postback_inbox_and_held_large_rewards.sql';
export const HOLD_MIGRATION = '20261225183831_offerwall_settle_holds_large_rewards.sql';
export const ONCE_MIGRATION = '20261226101800_offerwall_pays_a_transaction_once_and_its_ledger_is_server_only.sql';
/** md5 of pg_get_functiondef(fn_offerwall_settle) in production, read 2026-12-25. */
export const LIVE_SETTLE_MD5 = 'e8e018d4a396e23addeeb7f427490446';

/** public.fn_ca_audit_diamond_change exactly as production runs it. */
export const LIVE_DIAMOND_GUARD_SQL = `
CREATE OR REPLACE FUNCTION public.fn_ca_audit_diamond_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $function$
DECLARE
  v_old bigint; v_new bigint := COALESCE(NEW.diamonds, 0); v_delta bigint;
  v_stack text; v_writer text; v_path text; v_journaled boolean := false;
  v_cert boolean; v_fixture boolean; v_sanctioned boolean; v_refuse boolean := false;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.diamonds IS NOT DISTINCT FROM OLD.diamonds THEN RETURN NEW; END IF;
    v_old := COALESCE(OLD.diamonds, 0);
  ELSE
    IF v_new = 0 THEN RETURN NEW; END IF;
    v_old := 0;
  END IF;
  v_delta := v_new - v_old;

  BEGIN
    GET DIAGNOSTICS v_stack = PG_CONTEXT;
    SELECT (regexp_match(t.ln, 'function (?:public\\.)?([A-Za-z0-9_]+)\\('))[1] INTO v_writer
      FROM regexp_split_to_table(COALESCE(v_stack, ''), E'\\n') WITH ORDINALITY AS t(ln, ord)
     WHERE t.ln ~ 'function (?:public\\.)?[A-Za-z0-9_]+\\('
       AND (regexp_match(t.ln, 'function (?:public\\.)?([A-Za-z0-9_]+)\\('))[1] <> 'fn_ca_audit_diamond_change'
     ORDER BY t.ord LIMIT 1;

    v_path := NULLIF(btrim(COALESCE(current_setting('app.money_path', true), '')), '');
    v_journaled := EXISTS (SELECT 1 FROM public.diamond_transactions dt
                            WHERE dt.user_id = NEW.id AND dt.created_at >= now() - interval '2 seconds');
    v_cert    := public.fn_ca_is_cert_account(NEW.id);
    v_fixture := public.fn_ca_is_fixture_account(NEW.id);

    -- DR6. Every writer here journals in the same transaction; most of them AFTER the balance
    -- write, which is why v_journaled is false at trigger time for a correct credit (2026-09-07
    -- review D4-D6). Gate by name, and by prefix for the daily-challenge family whose body name
    -- has drifted twice.
    v_sanctioned :=
         COALESCE(v_writer, '') IN ('add_diamonds_to_balance', 'deduct_diamonds', 'fn_ca_mint', 'fn_ca_burn',
                                    'send_wallet_diamond_transfer', 'send_stream_gift', 'handle_new_user',
                                    'fn_ca_diamond_born_with_balance', 'award_diamonds_v2',
                                    'fn_purchase_time_banks_v2', 'reconcile_diamond_purchase_refund',
                                    'fn_diamond_purchase_refund', 'fn_ca_journal_profile_deletion')
      OR COALESCE(v_writer, '') LIKE 'claim_daily_challenge%'
      OR COALESCE(v_path, '') IN ('add_diamonds_to_balance', 'deduct_diamonds', 'fn_ca_mint', 'fn_ca_burn',
                                  'send_wallet_diamond_transfer', 'send_stream_gift',
                                  'claim_daily_challenge', 'claim_daily_challenges');

    INSERT INTO public.ca_diamond_balance_audit
      (user_id, old_diamonds, new_diamonds, delta, is_cert, db_role, app_name, journaled, writer, money_path)
    VALUES (NEW.id, v_old, v_new, v_delta, v_cert, current_user,
            COALESCE(current_setting('application_name', true), ''), v_journaled, v_writer, v_path);

    IF v_delta <> 0 AND NOT v_journaled AND NOT v_sanctioned THEN
      -- DR6 (DIAMOND-RULINGS 17): once flipped, an unsanctioned balance write on a player
      -- account is refused; fixtures are never refused, only filed at info.
      v_refuse := NOT v_fixture
                  AND public.fn_ca_diamond_rule_mode('DR6:balance_changed_without_journal') = 'refuse';
      PERFORM public.fn_ca_diamond_incident(
        CASE WHEN v_fixture THEN 'DR6:fixture_harness_unjournaled' ELSE 'DR6:balance_changed_without_journal' END,
        CASE WHEN v_fixture THEN 'info' ELSE 'warning' END,
        NEW.id, v_delta, COALESCE(v_writer, v_path, '(no function frame)'),
        jsonb_build_object('money_path', v_path, 'is_cert', v_cert, 'is_fixture', v_fixture, 'tg_op', TG_OP,
                           'writer', v_writer, 'old_diamonds', v_old, 'new_diamonds', v_new,
                           'db_role', current_user,
                           'app_name', COALESCE(current_setting('application_name', true), ''),
                           'journaled_at_trigger_time', v_journaled, 'sanctioned_money_path', v_sanctioned));
    END IF;
  EXCEPTION WHEN OTHERS THEN
    BEGIN
      INSERT INTO public.ca_ledger_write_failures (user_id, delta, sqlstate, message)
      VALUES (NEW.id, v_delta, SQLSTATE, 'diamond audit insert failed: ' || SQLERRM);
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
  END;
  IF v_refuse THEN
    RAISE EXCEPTION 'DR6: profiles.diamonds may only change through a sanctioned money path (writer %, delta %)',
      COALESCE(v_writer, v_path, '(no function frame)'), v_delta
      USING ERRCODE = 'P0406', HINT = 'Use add_diamonds_to_balance, deduct_diamonds, fn_ca_mint or fn_ca_burn.';
  END IF;
  RETURN NEW;
END;
$function$;
`;


function pgTool(name) {
  return [
    process.env.PG17_BINDIR,
    '/opt/homebrew/opt/postgresql@17/bin',
    '/usr/lib/postgresql/17/bin',
    '/usr/lib/postgresql/16/bin',
  ].filter(Boolean).map((dir) => join(dir, name)).find((path) => existsSync(path)) || null;
}

export const POSTGRES_READY = Boolean(pgTool('initdb') && pgTool('pg_ctl') && pgTool('psql'));

async function freePort() {
  const server = net.createServer();
  await new Promise((done, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', done);
  });
  const { port } = server.address();
  await new Promise((done) => server.close(done));
  return port;
}

const SCHEMA_SQL = `
  CREATE EXTENSION IF NOT EXISTS pgcrypto;
  CREATE SCHEMA IF NOT EXISTS extensions;
  CREATE ROLE anon NOLOGIN;
  CREATE ROLE authenticated NOLOGIN;
  CREATE ROLE service_role NOLOGIN;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
  CREATE TABLE public.profiles(id uuid PRIMARY KEY, diamonds bigint, diamond_balance bigint, updated_at timestamptz);
  CREATE TABLE public.diamond_transactions(
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, amount bigint NOT NULL,
    type text NOT NULL, transaction_type text, description text, balance_after bigint,
    reference_id text UNIQUE, metadata jsonb, created_at timestamptz DEFAULT now());
  CREATE TABLE public.offerwall_ledger(
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), provider text NOT NULL, transaction_id text NOT NULL,
    reference_id text, user_id uuid, kind text NOT NULL, status text NOT NULL,
    payout_usd numeric(12,6) NOT NULL DEFAULT 0, diamonds integer NOT NULL DEFAULT 0,
    unrecovered_diamonds integer NOT NULL DEFAULT 0, fraud_flags jsonb NOT NULL DEFAULT '[]',
    raw_payload jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(provider, transaction_id, kind));
  CREATE TABLE public.offerwall_user_activity(
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, provider text NOT NULL,
    offer_id text NOT NULL, event text NOT NULL, transaction_id text, diamonds integer NOT NULL DEFAULT 0,
    title text, repeatable boolean NOT NULL DEFAULT false, category text, duration_seconds integer,
    claimed_minutes numeric(8,2), listed_diamonds integer, created_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE public.micro_task_offers(
    id text PRIMARY KEY, provider text NOT NULL, offer_id text NOT NULL,
    payout_diamonds integer NOT NULL DEFAULT 0, updated_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE public.ca_diamond_balance_audit(
    user_id uuid, old_diamonds bigint, new_diamonds bigint, delta bigint, is_cert boolean, db_role text,
    app_name text, journaled boolean, writer text, money_path text);
  CREATE TABLE public.ca_ledger_write_failures(user_id uuid, delta numeric, sqlstate text, message text);
  CREATE FUNCTION public.fn_ca_is_cert_account(uuid) RETURNS boolean LANGUAGE sql AS 'SELECT false';
  CREATE FUNCTION public.fn_ca_is_fixture_account(uuid) RETURNS boolean LANGUAGE sql AS 'SELECT false';
  CREATE FUNCTION public.fn_ca_diamond_rule_mode(text) RETURNS text LANGUAGE sql AS $$SELECT 'refuse'$$;
  CREATE FUNCTION public.fn_ca_diamond_incident(text, text, uuid, numeric, text, jsonb) RETURNS void LANGUAGE sql AS '';
`;

/** Starts the server, installs the schema and settle as production has it, and stops with the test. */
export async function startOfferwallPostgres(t) {
  const dir = makeScratchDir('offerwall-pg-');
  const port = await freePort();
  const env = postgresEnv();
  const quiet = { env, stdio: 'pipe' };
  execFileSync(pgTool('initdb'), ['-D', join(dir, 'data'), '-U', 'postgres', '-A', 'trust', '--no-locale', '-E', 'UTF8'], quiet);
  execFileSync(pgTool('pg_ctl'), ['-D', join(dir, 'data'), '-w', '-o', `-p ${port} -h 127.0.0.1 -c unix_socket_directories=''`, '-l', join(dir, 'pg.log'), 'start'], quiet);
  t.after(() => {
    try {
      execFileSync(pgTool('pg_ctl'), ['-D', join(dir, 'data'), '-m', 'immediate', 'stop'], quiet);
    } catch { /* already stopped */ }
    rmSync(dir, { recursive: true, force: true });
  });
  const args = ['-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-h', '127.0.0.1', '-p', String(port), '-U', 'postgres', '-d', 'postgres'];
  const sql = (input) => execFileSync(pgTool('psql'), args, { env, input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
  /** The same call in its own session, for two at once. */
  const session = (input) => new Promise((done, reject) => {
    const child = spawn(pgTool('psql'), args, { env, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.on('data', (chunk) => { out += chunk; });
    child.stderr.on('data', (chunk) => { err += chunk; });
    child.on('close', (code) => (code === 0 ? done(out.trim()) : reject(new Error(err))));
    child.stdin.end(input);
  });

  const first = readMigration('20261223012501_offerwall_screenout_consolation.sql');
  const start = first.indexOf('CREATE OR REPLACE FUNCTION public.fn_offerwall_settle');
  sql(`${SCHEMA_SQL}
    ${LIVE_DIAMOND_GUARD_SQL}
    ${first.slice(start, first.indexOf('$fn$;', start) + 5)}
    CREATE TRIGGER zz_ca_audit_diamond_change AFTER INSERT OR UPDATE OF diamonds ON public.profiles
      FOR EACH ROW EXECUTE FUNCTION public.fn_ca_audit_diamond_change();`);
  sql(readMigration('20261223143501_offerwall_settle_journal_first_uncap_and_screenout_lookup.sql'));
  sql(readMigration('20261224200749_offerwall_settle_names_a_payout_below_one_diamond.sql'));
  assert.equal(
    sql(`SELECT md5(pg_get_functiondef('public.fn_offerwall_settle(text,text,text,uuid,text,integer,numeric,integer,jsonb,jsonb)'::regprocedure))`),
    LIVE_SETTLE_MD5,
    'the rebuilt history is the function production runs',
  );
  return { sql, session, port };
}
