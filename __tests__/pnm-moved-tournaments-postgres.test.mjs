/**
 * Real PostgreSQL proof of the migration a_tournament_that_moves_keeps_its_players.
 * A room that changed a time or price got a new row, and every reminder on the old one was
 * dropped without a word. A player's plans now move with the tournament and the player is told.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { postgresEnv } from './helpers/postgres-scratch.mjs';

const root = resolve(import.meta.dirname, '..');
const migration = readFileSync(join(root, 'supabase/migrations/20261231101700_pnm_tournament_reminders.sql'), 'utf8');
const wording = readFileSync(join(root, 'supabase/migrations/20261231103000_pnm_reminder_says_the_price_once.sql'), 'utf8');
const going = readFileSync(join(root, 'supabase/migrations/20270101050349_friends_see_who_is_going_to_a_tournament.sql'), 'utf8');
const installed = (suffix) => readFileSync(join(root, 'supabase/migrations', readdirSync(join(root, 'supabase/migrations')).find((file) => file.endsWith(suffix))), 'utf8');
const moves = ['_a_plan_can_be_hidden_answered_or_unlisted.sql', '_a_tournament_that_moves_keeps_its_players.sql'].map(installed).join('\n');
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

test('a moved, repriced or removed tournament tells its players and keeps their plans', async () => {
  const port = await freePort();
  const scratch = mkdtempSync(join(tmpdir(), 'pnm-moved-'));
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
        buy_in int, event_date date, start_time text, late_registration text, timezone text, is_active boolean default true, is_suppressed boolean, created_at timestamptz default '2027-01-01');
      insert into poker_venues values (1,'Caesars Palace','America/Los_Angeles',true),(2,'Lodge','America/Chicago',true),(3,'Shut','America/Chicago',false);
      insert into auth.users values ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');
      insert into user_notification_preferences values ('00000000-0000-4000-8000-000000000002', false);
    `);
    sql(migration);
    sql(wording);

    sql(going); sql(moves);
    assert.match(sql('select command from cron.job'), /digests\(\);.*moved_tournaments\(\);.*reminders\(\);/);
    const [p1, p2] = ['1', '2'].map((n) => `00000000-0000-4000-8000-00000000000${n}`);
    const event = (start, price, name = `No Limit Hold''em ${start} $${price} Buy In`, made = '2027-01-01') => sql(`insert into venue_daily_tournaments(venue_id,tournament_name,buy_in,event_date,start_time,created_at)
      values (2,'${name}',${price},'2027-01-05','${start}','${made}') returning id`);
    const retire = (id) => sql(`update venue_daily_tournaments set is_active=false where id='${id}'`);
    const ask = (user, id, where = 'reminders') => sql(`insert into pnm_tournament_${where}(user_id,tournament_id,created_at) values ('${user}','${id}','2027-01-02')`);
    const run = (at = '2027-01-03 12:00:00+00') => Number(sql(`select smarter_private.pnm_follow_moved_tournaments('${at}')`));
    const on = (where, user = p1) => sql(`select string_agg(tournament_id::text, ',') from pnm_tournament_${where} where user_id='${user}'`);
    const said = () => sql("select title||'|'||message||'|'||link from notifications order by ctid desc limit 1");
    const clear = () => sql('delete from pnm_tournament_reminders; delete from pnm_tournament_going; delete from notifications; delete from venue_daily_tournaments;');

    // A new time.
    const six = event('6:00PM', 200); ask(p1, six); ask(p1, six, 'going'); ask(p2, six);
    sql(`update pnm_tournament_going set only_me=true`);
    assert.equal(run(), 0, 'nothing changed');
    const seven = event('7:00 PM', 200, undefined, '2027-01-03'); retire(six);
    assert.equal(run(), 1, 'told once, and not the player who muted room alerts');
    assert.equal(said(), `A Tournament Changed Its Time|No Limit Hold'em At Lodge On Tue, Jan 5. It Now Starts At 7:00 PM, Not 6:00 PM. Your Plans Moved With It.|/hub/poker-near-me/tournament/${seven}`);
    assert.deepEqual([on('reminders'), on('going'), on('reminders', p2)], [seven, seven, seven]);
    assert.equal(sql('select only_me from pnm_tournament_going'), 't', 'Just Me stays Just Me');
    assert.equal(run(), 0);
    assert.equal(Number(sql(`select smarter_private.pnm_queue_tournament_reminders('2027-01-06 00:00:00+00')`)), 1, 'and the reminder follows the new time');
    assert.match(said(), /^Tournament Starts Soon\|\$200 No Limit Hold'em At Lodge\. Starts At 7:00 PM\. Confirm With The Room\.\|\/hub\/poker-near-me\/tournament\//);

    // A new price, and a duplicate under another label.
    clear(); const cheap = event('6:00PM', 200, 'Nightly'); ask(p1, cheap);
    const dear = event('6:00PM', 250, 'Nightly', '2027-01-03'); retire(cheap);
    assert.equal(run(), 1); assert.match(said(), /Changed Its Price\|.*The Buy-In Is Now \$250, Not \$200\./);
    const twin = event('6:00 PM', 250, 'Nightly NLH'); retire(dear);
    assert.equal(run(), 0, 'the same tournament under another label is not news'); assert.equal(on('reminders'), twin);

    // Another tournament that was already listed that day is not the new time of this one.
    clear(); const early = event('10:00AM', 50); event('6:00PM', 50); ask(p1, early); retire(early);
    assert.equal(run('2027-01-03 12:00:00+00'), 0, 'an hour to come back');
    assert.equal(run('2027-01-03 12:59:00+00'), 0);
    sql(`update venue_daily_tournaments set is_active=true where id='${early}'`); assert.equal(run('2027-01-03 13:05:00+00'), 0);
    assert.equal(sql('select count(*) from pnm_tournament_reminders where unlisted_since is null'), '1', 'back on the schedule');
    retire(early); run('2027-01-03 14:00:00+00');
    assert.equal(run('2027-01-03 15:00:00+00'), 1);
    assert.equal(said(), "A Tournament Is No Longer Listed|No Limit Hold'em At Lodge On Tue, Jan 5 At 10:00 AM Is Off The Schedule. Call The Room Before You Go.|/hub/venues/2");
    assert.equal(on('reminders'), '');

    // Taken down just before the reminder: say so now, not an hour later.
    clear(); const late = event('2:00PM', 80); ask(p1, late); retire(late);
    assert.equal(run('2027-01-05 19:00:00+00'), 1); assert.match(said(), /No Longer Listed/);

    // A tournament that started is finished, not removed.
    clear(); const done = event('2:00PM', 80); ask(p1, done, 'going'); retire(done);
    assert.equal(run('2027-01-05 20:30:00+00'), 0); assert.equal(on('going'), done, 'kept to ask how it went');
    run('2027-02-10 00:00:00+00'); assert.equal(on('going'), '', 'and gone after a month');
    sql(`set role service_role; select count(*) from pnm_tournament_going; update pnm_tournament_going set only_me=true`);
    assert.throws(() => sql(`set role authenticated; select * from pnm_tournament_reminders`), /permission denied/);
  } finally {
    if (started) execFileSync(tool('pg_ctl'), ['-D', data, '-m', 'immediate', 'stop'], { stdio: 'ignore' });
    rmSync(scratch, { recursive: true, force: true });
  }
});
