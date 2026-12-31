/**
 * Real PostgreSQL proof of supabase/migrations/20261231101700_pnm_tournament_reminders.sql:
 * the reminder is sent once, on the room's own clock, before the right moment,
 * and never for an event that is over, cancelled or muted.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { postgresEnv } from './helpers/postgres-scratch.mjs';

const root = resolve(import.meta.dirname, '..');
const migration = readFileSync(join(root, 'supabase/migrations/20261231101700_pnm_tournament_reminders.sql'), 'utf8');
const wording = readFileSync(join(root, 'supabase/migrations/20261231103000_pnm_reminder_says_the_price_once.sql'), 'utf8');
const follow = readFileSync(join(root, 'supabase/migrations/20261201152725_pnm_follow_alerts.sql'), 'utf8');
const delivery = follow.slice(follow.indexOf('create or replace function public.pnm_follow_alert_allowed('),
  follow.indexOf('create or replace function public.pnm_follow_alert_money('));
const tool = (name) => [process.env.PNM_POSTGRES_BIN, process.env.PG17_BINDIR, '/opt/homebrew/opt/postgresql@17/bin', '/usr/lib/postgresql/17/bin']
  .filter(Boolean).map((dir) => join(dir, name)).find(existsSync);

async function freePort() {
  const server = net.createServer();
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address();
  await new Promise((done) => server.close(done));
  return port;
}

test('tournament reminders go out once, on the room clock, and never late or muted', async () => {
  const port = await freePort();
  const scratch = mkdtempSync(join(tmpdir(), 'pnm-reminder-'));
  const data = join(scratch, 'db');
  const sql = (input) => execFileSync(tool('psql'), ['-X', '-h', '127.0.0.1', '-p', String(port), '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-Atq'],
    { encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'pipe'] }).trim();
  let started = false;
  try {
    execFileSync(tool('initdb'), ['-D', data, '-U', 'postgres', '-A', 'trust', '--no-locale', '--encoding=UTF8'], { stdio: 'ignore' });
    execFileSync(tool('pg_ctl'), ['-D', data, '-l', join(scratch, 'log'), '-o', `-F -p ${port} -c listen_addresses=127.0.0.1 -c unix_socket_directories=''`, '-w', 'start'], { stdio: 'ignore', env: postgresEnv() });
    started = true;
    sql(`
      create role anon; create role authenticated; create role service_role;
      create schema smarter_private; create schema cron; create schema auth;
      create table auth.users(id uuid primary key);
      create table cron.job(jobid bigint primary key, jobname text, schedule text, command text, active boolean default true);
      insert into cron.job values (7,'pnm-tournament-digests','* * * * *','select smarter_private.pnm_queue_tournament_digests();');
      create function cron.alter_job(job_id bigint, command text) returns void language sql as $$
        update cron.job j set command = alter_job.command where jobid = job_id $$;
      create table notification_preferences(user_id uuid, mute_all boolean);
      create table user_notification_preferences(user_id uuid, venue_alerts boolean);
      create table pnm_follow_alert_deliveries(user_id uuid, alert_key text, notification_id uuid,
        delivered_at timestamptz default now(), primary key(user_id, alert_key));
      create table notifications(id uuid primary key default gen_random_uuid(), user_id uuid, type text, title text,
        message text, data jsonb, link text, action_url text);
      ${delivery}
      create table poker_venues(id int primary key, name text, timezone text, is_active boolean default true, is_suppressed boolean default false);
      create table venue_daily_tournaments(id uuid primary key default gen_random_uuid(), venue_id int, tournament_name text,
        buy_in int, event_date date, start_time text, late_registration text, timezone text, is_active boolean default true, is_suppressed boolean);
      insert into poker_venues values (1,'Caesars Palace','America/Los_Angeles',true),(2,'Lodge','America/Chicago',true),(3,'Shut','America/Chicago',false);
      insert into auth.users values ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');
      insert into user_notification_preferences values ('00000000-0000-4000-8000-000000000002', false);
    `);
    sql(migration);
    sql(wording);

    const due = (start, late, zone = 'America/Los_Angeles') => sql(
      `set timezone='UTC'; select starts_at||'|'||coalesce(closes_at::text,'-')||'|'||due_at from smarter_private.pnm_tournament_reminder_due('2027-01-05','${start}',${late ? `'${late}'` : 'null'},'${zone}') where due_at is not null`);
    assert.equal(due('2:00PM', 'Until 4:10 PM'), '2027-01-05 22:00:00+00|2027-01-06 00:10:00+00|2027-01-05 23:40:00+00');
    assert.equal(due('9:00 PM', 'Until 12:15 AM'), '2027-01-06 05:00:00+00|2027-01-06 08:15:00+00|2027-01-06 07:45:00+00', 'after midnight');
    assert.equal(due('2:00PM', 'Until Level 8'), '2027-01-05 22:00:00+00|-|2027-01-05 21:00:00+00');
    assert.equal(due('2:00PM', null, 'America/Chicago'), '2027-01-05 20:00:00+00|-|2027-01-05 19:00:00+00', 'the room clock, not one zone for all');
    assert.equal(due('2:00PM', 'Until 1:00 PM'), '2027-01-05 22:00:00+00|-|2027-01-05 21:00:00+00', 'a 23-hour cut-off is not one');
    assert.equal(due('TBD', 'Until 4:10 PM'), '');
    assert.equal(due('2:00PM', null, 'Nowhere'), '');

    const event = (venue, late, extra = '') => sql(`insert into venue_daily_tournaments(venue_id,tournament_name,buy_in,event_date,start_time,late_registration${extra ? ',is_active' : ''})
      values (${venue},'No Limit Hold''em',160,'2027-01-05','2:00PM',${late ? `'${late}'` : 'null'}${extra}) returning id`);
    const [p1, p2] = ['1', '2'].map((n) => `00000000-0000-4000-8000-00000000000${n}`);
    const ask = (user, id) => sql(`insert into pnm_tournament_reminders(user_id,tournament_id) values ('${user}','${id}')`);
    const run = (at) => Number(sql(`select smarter_private.pnm_queue_tournament_reminders('${at}')`));
    const left = () => Number(sql('select count(*) from pnm_tournament_reminders'));

    const main = event(1, 'Until 4:10 PM');
    ask(p1, main); ask(p2, main);
    assert.equal(run('2027-01-05 23:39:00+00'), 0); assert.equal(left(), 2);
    assert.equal(run('2027-01-05 23:40:00+00'), 1, 'the player who muted room alerts is not sent one');
    assert.equal(left(), 0);
    assert.equal(sql('select title||\'|\'||message||\'|\'||link from notifications'),
      "Late Registration Closes Soon|$160 No Limit Hold'em At Caesars Palace. Late Registration Closes At 4:10 PM. Confirm With The Room.|/hub/venues/1");
    ask(p1, main);
    assert.equal(run('2027-01-05 23:41:00+00'), 0, 'the same event is never sent twice');

    const plain = event(2, null); ask(p1, plain);
    assert.equal(run('2027-01-05 19:00:00+00'), 1);
    assert.match(sql("select message from notifications where title='Tournament Starts Soon'"), /At Lodge\. Starts At 2:00 PM\. Confirm With The Room\.$/);

    const named = event(2, null);
    sql(`update venue_daily_tournaments set tournament_name='$50 Friday Freezeout', buy_in=50 where id='${named}'`); ask(p1, named);
    assert.equal(run('2027-01-05 19:00:00+00'), 1);
    assert.equal(sql("select message like '$50 Friday Freezeout At Lodge.%' from notifications where message like '%Freezeout%'"), 't', 'the price is said once');

    for (const [id, at] of [[event(1, 'Until 4:10 PM'), '2027-01-06 00:10:00+00'], [event(1, 'Until 4:10 PM', ',false'), '2027-01-05 23:45:00+00'], [event(3, null), '2027-01-05 19:05:00+00']]) {
      ask(p1, id);
      assert.equal(run(at), 0, 'past, cancelled or unlisted'); assert.equal(left(), 0, 'and it is cleared');
    }
    assert.throws(() => sql(`set role authenticated; select * from pnm_tournament_reminders`), /permission denied/);
  } finally {
    if (started) execFileSync(tool('pg_ctl'), ['-D', data, '-m', 'immediate', 'stop'], { stdio: 'ignore' });
    rmSync(scratch, { recursive: true, force: true });
  }
});
