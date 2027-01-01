// LAW (Dan, 2026-12-31): a host earns 500 Diamonds once, for a real first game.
// Real PostgreSQL. The tables and the Mint here hold only what the function reads.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import net from 'node:net';
import { join, resolve } from 'node:path';
import { after, before, beforeEach, describe, test } from 'node:test';
import { scratchRoot, postgresEnv } from './helpers/postgres-scratch.mjs';

const FILE = join(resolve(import.meta.dirname, '..'), 'supabase/migrations/20270101042000_a_host_is_paid_once_for_a_real_first_game.sql');
const LOCKS = FILE.replace('20270101042000_a_host_is_paid_once_for_a_real_first_game', '20270101044500_a_host_reward_run_stops_on_a_lock');
const tool = (name) => [process.env.PG17_BINDIR && join(process.env.PG17_BINDIR, name), join('/opt/homebrew/opt/postgresql@17/bin', name), join('/usr/lib/postgresql/17/bin', name)].filter(Boolean).find(existsSync);
let dir, port, env; let n = 0;
const next = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const run = (args, input) => execFileSync(tool('psql'), ['-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-h', '127.0.0.1', '-p', String(port), '-U', 'postgres', ...args], { env, input, encoding: 'utf8', stdio: 'pipe' }).trim();
const sql = (input) => run([], input);
const pay = () => Number(sql('SELECT hg_pay_first_game_rewards()'));
const paid = (u) => sql(`SELECT coalesce(sum(amount),0)||':'||(SELECT count(*) FROM notifications WHERE user_id='${u}') FROM diamond_transactions WHERE user_id='${u}'`);
function person({ phone = true, test: marked = false, banned = false } = {}) {
  const u = next(); sql(`INSERT INTO auth.users VALUES('${u}',null,${banned ? "now()+interval '1 day'" : 'null'}); INSERT INTO profiles VALUES('${u}',${phone},0,${marked})`); return u;
}
function game(host, { players = 4, phone = true, checked = true, response = 'yes', status = 'completed', day = "GREATEST(current_date-1, DATE '2026-12-31')", fixture = false, self = false, flaked = false, testers = false } = {}) {
  const g = next(), e = next();
  sql(`INSERT INTO commander_home_groups VALUES('${g}','America/Chicago',${fixture}); INSERT INTO commander_home_games VALUES('${e}','${g}','${host}','${status}',${day},'00:01',null)`);
  const seats = Array.from({ length: players }, () => person({ phone, test: testers })); if (self) seats.push(host);
  for (const u of seats) sql(`INSERT INTO commander_home_rsvps VALUES('${e}','${u}','${response}',${checked ? 'now()' : 'null'},${flaked})`);
  return e;
}

// Kept inside a describe: a bare hook runs around every other file's tests in the shared run.
describe('first game reward', () => {
  before(async () => {
    assert.ok(tool('initdb'), 'PostgreSQL 17 is required');
    dir = mkdtempSync(join(scratchRoot(), 'hg-reward-')); env = postgresEnv();
    port = await new Promise((done, reject) => { const s = net.createServer(); s.once('error', reject); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => done(p)); }); });
    execFileSync(tool('initdb'), ['-D', join(dir, 'data'), '-U', 'postgres', '-A', 'trust', '--no-locale', '-E', 'UTF8'], { env, stdio: 'pipe' });
    execFileSync(tool('pg_ctl'), ['-D', join(dir, 'data'), '-w', '-o', `-F -p ${port} -h 127.0.0.1 -k ${dir}`, '-l', join(dir, 'log'), 'start'], { env, stdio: 'pipe' });
    sql(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE SCHEMA auth; CREATE SCHEMA smarter_private;
      CREATE TABLE auth.users(id uuid PRIMARY KEY, deleted_at timestamptz, banned_until timestamptz);
      CREATE TABLE profiles(id uuid PRIMARY KEY, phone_verified boolean, diamonds int, marked boolean);
      CREATE TABLE commander_home_groups(id uuid PRIMARY KEY, timezone text, fixture boolean);
      CREATE TABLE commander_home_games(id uuid PRIMARY KEY, group_id uuid, host_id uuid, status text, scheduled_date date, start_time time, timezone text);
      CREATE TABLE commander_home_rsvps(game_id uuid, user_id uuid, response text, checked_in_at timestamptz, flaked boolean);
      CREATE TABLE diamond_transactions(user_id uuid, amount int, reference_id text UNIQUE);
      CREATE TABLE notifications(user_id uuid, type text, title text, message text, link text, action_url text, data jsonb, metadata jsonb);
      CREATE TABLE refused(id uuid); CREATE TABLE locked(id uuid);
      CREATE FUNCTION smarter_private.hg_is_fixture_group(p uuid) RETURNS boolean LANGUAGE sql AS 'SELECT fixture FROM public.commander_home_groups WHERE id=p';
      CREATE FUNCTION fn_ca_is_fixture_account(p uuid) RETURNS boolean LANGUAGE sql AS 'SELECT marked FROM public.profiles WHERE id=p';
      CREATE FUNCTION fn_ca_mint(p_asset text,p_destination text,p_target_id uuid,p_amount numeric,p_reason text,p_op_id text,p_class text DEFAULT 'admin') RETURNS jsonb LANGUAGE plpgsql AS $$ BEGIN
        IF EXISTS(SELECT 1 FROM public.refused WHERE id=p_target_id) THEN RETURN '{"ok":false,"reason":"frozen"}'; END IF;
      IF EXISTS(SELECT 1 FROM public.locked WHERE id=p_target_id) THEN RAISE EXCEPTION USING ERRCODE='55P03'; END IF;
        IF p_asset<>'diamonds' OR p_destination<>'player' OR p_class<>'promotional' OR length(p_reason)<10 THEN RAISE EXCEPTION 'wrong mint call'; END IF;
        INSERT INTO public.diamond_transactions VALUES(p_target_id,p_amount,p_op_id); RETURN '{"ok":true,"replayed":false}'; END $$;`);
    run(['-f', FILE]); run(['-f', LOCKS]);
  }, { timeout: 120000 });
  after(() => { try { execFileSync(tool('pg_ctl'), ['-D', join(dir, 'data'), '-m', 'immediate', 'stop'], { env, stdio: 'pipe' }); } finally { rmSync(dir, { recursive: true, force: true }); } });
  beforeEach(() => sql('TRUNCATE auth.users,profiles,commander_home_groups,commander_home_games,commander_home_rsvps,diamond_transactions,notifications,refused,locked'));

  test('a real first game pays exactly 500 once and tells the host, however many games follow', () => {
    const host = person(); game(host); game(host, { players: 8 });
    assert.equal(pay(), 1); assert.equal(paid(host), '500:1');
    game(host); assert.equal(pay(), 0); assert.equal(paid(host), '500:1');
  });

  test('nothing is paid for a game that is not real', () => {
    const wrong = [{ players: 3 }, { players: 3, self: true }, { phone: false }, { checked: false }, { response: 'maybe' }, { flaked: true }, { status: 'cancelled' }, { status: 'in_progress' },
      { day: 'current_date+3' }, { day: "DATE '2026-12-30'" }, { fixture: true }, { testers: true }];
    for (const over of wrong) game(person(), over);
    for (const who of [{ phone: false }, { test: true }, { banned: true }]) game(person(who));
    assert.equal(pay(), 0); assert.equal(sql('SELECT count(*) FROM diamond_transactions'), '0'); assert.equal(sql('SELECT count(*) FROM notifications'), '0');
  });

  test('a host who cannot be paid is not told he was, does not stop the next, and is paid later', () => {
    const stuck = person(), fine = person(); game(stuck); game(fine); sql(`INSERT INTO refused VALUES('${stuck}')`);
    assert.equal(pay(), 1); assert.equal(paid(stuck), '0:0'); assert.equal(paid(fine), '500:1');
    sql('TRUNCATE refused'); assert.equal(pay(), 1); assert.equal(paid(stuck), '500:1');
  });

  test('the payment and the notice are one step', () => {
    const host = person(); game(host); sql('ALTER TABLE notifications ADD CONSTRAINT no CHECK(false)');
    try { assert.equal(pay(), 0); assert.equal(paid(host), '0:0'); } finally { sql('ALTER TABLE notifications DROP CONSTRAINT no'); }
    assert.equal(pay(), 1); assert.equal(paid(host), '500:1');
  });

  test('a lock stops the run, pays nobody by half, and the next run pays everyone', () => {
    const fine = person(), held = person(); game(fine); game(held); sql(`INSERT INTO locked VALUES('${held}')`);
    assert.throws(pay, /55P03|lock/i); assert.equal(paid(fine), '0:0'); assert.equal(paid(held), '0:0');
    sql('TRUNCATE locked'); assert.equal(pay(), 2); assert.equal(paid(fine), '500:1'); assert.equal(paid(held), '500:1');
  });

  test('only the server may call it', () => {
    for (const role of ['anon', 'authenticated']) assert.throws(() => sql(`SET ROLE ${role}; SELECT hg_pay_first_game_rewards()`), /permission denied/);
  });
});
