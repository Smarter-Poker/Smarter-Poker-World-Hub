// AN OFFER REWARD REACHES THE PLAYER (2026-12-23). fn_offerwall_settle changed
// the balance before it wrote the journal row, and production's diamond guard
// (DR6) refuses that order on a player account, so no Earn Diamonds reward was
// ever paid. Production's own guard and settlement function run here: the
// installed body is refused first, then the migration is applied.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import net from 'node:net';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { scratchRoot, postgresEnv } from './helpers/postgres-scratch.mjs';

const root = resolve(import.meta.dirname, '..');
const read = (path) => readFileSync(join(root, path), 'utf8');
const migrations = join(root, 'supabase/migrations');
const migration = readFileSync(join(migrations, readdirSync(migrations)
  .find((f) => f.endsWith('_offerwall_settle_journals_before_the_balance.sql'))), 'utf8');
const tool = (name) => [process.env.PG17_BINDIR && join(process.env.PG17_BINDIR, name),
  join('/opt/homebrew/opt/postgresql@17/bin', name), join('/usr/lib/postgresql/17/bin', name)].filter(Boolean).find(existsSync);
async function freePort() {
  const server = net.createServer();
  await new Promise((done, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', done); });
  const { port } = server.address();
  await new Promise((done) => server.close(done));
  return port;
}
const ANA = '00000000-0000-4000-8000-000000000001';

const SCHEMA = `
CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN;
CREATE TABLE public.profiles(id uuid PRIMARY KEY, diamonds bigint, diamond_balance bigint, updated_at timestamptz);
CREATE TABLE public.diamond_transactions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, amount bigint NOT NULL,
 type text NOT NULL, transaction_type text, description text, balance_after bigint, reference_id text UNIQUE, metadata jsonb, created_at timestamptz DEFAULT now());
CREATE TABLE public.offerwall_ledger(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), provider text NOT NULL, transaction_id text NOT NULL, reference_id text,
 user_id uuid, kind text NOT NULL, status text NOT NULL, payout_usd numeric NOT NULL DEFAULT 0, diamonds integer NOT NULL DEFAULT 0,
 unrecovered_diamonds integer NOT NULL DEFAULT 0, fraud_flags jsonb NOT NULL DEFAULT '[]', raw_payload jsonb NOT NULL DEFAULT '{}',
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(provider, transaction_id, kind));
CREATE TABLE public.offerwall_user_activity(user_id uuid, provider text, offer_id text, event text, transaction_id text, diamonds integer, title text);
CREATE TABLE public.ca_diamond_balance_audit(user_id uuid, old_diamonds bigint, new_diamonds bigint, delta bigint, is_cert boolean, db_role text,
 app_name text, journaled boolean, writer text, money_path text);
CREATE TABLE public.ca_ledger_write_failures(user_id uuid, delta numeric, sqlstate text, message text);
CREATE FUNCTION public.fn_ca_is_cert_account(uuid) RETURNS boolean LANGUAGE sql AS 'SELECT false';
CREATE FUNCTION public.fn_ca_is_fixture_account(uuid) RETURNS boolean LANGUAGE sql AS 'SELECT false';
CREATE FUNCTION public.fn_ca_diamond_rule_mode(text) RETURNS text LANGUAGE sql AS $$SELECT 'refuse'$$;
CREATE FUNCTION public.fn_ca_diamond_incident(text, text, uuid, numeric, text, jsonb) RETURNS void LANGUAGE sql AS '';
${read('__tests__/fixtures/diamond-balance-guard.live-20261223.sql')}
${read('__tests__/fixtures/offerwall-settle.live-20261223.sql')}
CREATE TRIGGER zz_ca_audit_diamond_change AFTER INSERT OR UPDATE OF diamonds ON public.profiles
 FOR EACH ROW EXECUTE FUNCTION public.fn_ca_audit_diamond_change();
INSERT INTO public.diamond_transactions(user_id, amount, type, reference_id, created_at) VALUES('${ANA}', 100, 'seed', 'seed', now() - interval '1 day');
ALTER TABLE public.profiles DISABLE TRIGGER USER;
INSERT INTO public.profiles VALUES('${ANA}', 100, 100);
ALTER TABLE public.profiles ENABLE TRIGGER USER;`;

test('an offer reward, screen-out and reversal reach a player account through the diamond guard', { timeout: 120000 }, async (t) => {
  assert.ok(tool('initdb'), 'PostgreSQL 17 is required');
  const dir = mkdtempSync(join(scratchRoot(), 'offerwall-'));
  const port = await freePort();
  const env = postgresEnv();
  execFileSync(tool('initdb'), ['-D', join(dir, 'data'), '-U', 'postgres', '-A', 'trust', '--no-locale', '-E', 'UTF8'], { env, stdio: 'pipe' });
  execFileSync(tool('pg_ctl'), ['-D', join(dir, 'data'), '-w', '-o', `-p ${port} -h 127.0.0.1 -k ${dir}`, '-l', join(dir, 'log'), 'start'], { env, stdio: 'pipe' });
  t.after(() => {
    execFileSync(tool('pg_ctl'), ['-D', join(dir, 'data'), '-m', 'immediate', 'stop'], { env, stdio: 'pipe' });
    rmSync(dir, { recursive: true, force: true });
  });
  const psql = (input) => execFileSync(tool('psql'), ['-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-h', '127.0.0.1', '-p', String(port), '-U', 'postgres'],
    { env, input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
  const settle = (tx, kind, diamonds, { ref = tx, cap = 5000, raw = {} } = {}) => JSON.parse(psql(
    `SELECT public.fn_offerwall_settle('offerwallgg','${tx}','${ref}','${ANA}','${kind}',${diamonds},0.1,${cap},'[]','${JSON.stringify(raw)}');`));
  const balance = () => Number(psql(`SELECT diamonds FROM public.profiles WHERE id='${ANA}'`));
  const journal = () => Number(psql(`SELECT sum(amount) FROM public.diamond_transactions WHERE user_id='${ANA}'`));
  psql(SCHEMA);

  // The bodies under test are the ones production runs.
  assert.equal(psql(`SELECT md5(pg_get_functiondef('public.fn_ca_audit_diamond_change()'::regprocedure))`), '110b59c2fe7da5d6836c4a8b9b38d095');
  assert.throws(() => settle('a', 'credit', 10), /DR6: profiles\.diamonds may only change through a sanctioned money path \(writer fn_offerwall_settle, delta 10\)/);
  assert.equal(psql('SELECT count(*) FROM public.offerwall_ledger'), '0', 'the refused reward left no trace');

  psql(migration);
  assert.throws(() => psql(migration), /changed since it was read/, 'a second install is refused');

  // The provider retries the transaction that was refused: it pays once.
  assert.deepEqual(settle('a', 'credit', 10), { ok: true, status: 'credited', diamonds: 10 });
  assert.equal(settle('a', 'credit', 10).status, 'duplicate');
  assert.equal(balance(), 110);
  assert.equal(settle('cap', 'credit', 50, { cap: 15 }).diamonds, 5);
  assert.equal(settle('over', 'credit', 50, { cap: 15 }).status, 'daily_cap');
  assert.equal(settle('s', 'screenout', 0, { raw: { listedDiamonds: 41 } }).diamonds, 20);
  assert.equal(balance(), 135);
  assert.equal(settle('r', 'reversal', 0, { ref: 'a' }).diamonds, -10);
  assert.equal(balance(), 125);
  assert.equal(journal(), balance(), 'every balance change has its journal row');
  assert.equal(psql(`SELECT count(*) FILTER (WHERE journaled) || '/' || count(*) FROM public.ca_diamond_balance_audit`), '4/4');
  assert.equal(psql('SELECT count(*) FROM public.ca_ledger_write_failures'), '0');
  assert.equal(psql(`SELECT has_function_privilege('authenticated', 'public.fn_offerwall_settle(text,text,text,uuid,text,integer,numeric,integer,jsonb,jsonb)', 'EXECUTE')`), 'f');

  // The guard still refuses a writer that does not journal.
  assert.throws(() => psql(`SELECT pg_sleep(2.1); UPDATE public.profiles SET diamonds = diamonds + 1 WHERE id='${ANA}';`), /DR6/);
});
