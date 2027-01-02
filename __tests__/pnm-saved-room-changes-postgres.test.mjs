/** A saved room tells the player when it changes, run on a real PostgreSQL 17 with the real functions. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, rmSync, existsSync } from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { VENUE_REPORT_FIELDS } from '../src/lib/poker-near-me/venueReports.mjs';
import { makeScratchDir, postgresEnv } from './helpers/postgres-scratch.mjs';

const dir = path.resolve(import.meta.dirname, '../supabase/migrations');
const named = (ending) => readFileSync(path.join(dir, readdirSync(dir).filter((file) => file.endsWith(ending)).sort().at(-1)), 'utf8');
const base = named('_pnm_follow_alerts.sql');
const piece = (name, from = base) => { const at = from.indexOf(`create or replace function public.${name}(`); return from.slice(at, from.indexOf('$$;', at) + 3); };

test('saving a room is asking: new events, a bigger guarantee and new hours reach the player once', { timeout: 120000 }, async () => {
  const bin = [process.env.PNM_POSTGRES_BIN, '/opt/homebrew/opt/postgresql@17/bin', '/usr/lib/postgresql/17/bin'].filter(Boolean).find((at) => existsSync(path.join(at, 'initdb')));
  assert.ok(bin, 'PG17 binaries required, not skipped');
  const scratch = makeScratchDir('pnm-saved-room-');
  const data = path.join(scratch, 'data');
  const server = net.createServer();
  await new Promise((done, failed) => { server.once('error', failed); server.listen(0, '127.0.0.1', done); });
  const { port } = server.address();
  await new Promise((done) => server.close(done));
  let db; let started = false;
  try {
    execFileSync(path.join(bin, 'initdb'), ['-D', data, '-A', 'trust', '-U', 'postgres', '--no-locale', '-E', 'UTF8'], { stdio: 'pipe' });
    execFileSync(path.join(bin, 'pg_ctl'), ['-D', data, '-l', path.join(scratch, 'log'), '-o', `-F -h 127.0.0.1 -k '' -p ${port}`, '-w', 'start'], { stdio: 'pipe', env: postgresEnv() });
    started = true;
    db = new pg.Client({ host: '127.0.0.1', port, user: 'postgres', database: 'postgres' });
    await db.connect();
    // The functions turn their own errors into warnings, so a warning is a failure here.
    const warnings = [];
    db.on('notice', (notice) => { if (notice.severity === 'WARNING') warnings.push(notice.message); });
    await db.query(`create role anon; create role authenticated; create schema smarter_private;
      create table poker_venues(id integer primary key, name text, hours text, is_active boolean default true, is_suppressed boolean);
      create table venue_daily_tournaments(id uuid primary key default gen_random_uuid(), venue_id integer, tournament_name text, event_date date, start_time text, buy_in integer, guaranteed integer,
        is_active boolean default true, is_suppressed boolean, created_at timestamptz default clock_timestamp(),
        unique(venue_id, event_date, start_time, buy_in)); -- the real table allows one row for a start, so a collector writes over it
      create table pnm_follow_alerts(user_id uuid, target_kind text, target_id bigint);
      create table poker_near_me_favorites(user_id uuid, venue_id text);
      create table pnm_follow_alert_deliveries(user_id uuid, alert_key text, notification_id uuid, primary key(user_id, alert_key));
      create table notification_preferences(user_id uuid, mute_all boolean);
      create table user_notification_preferences(user_id uuid, venue_alerts boolean);
      create table pnm_venue_reports(field text constraint pnm_venue_reports_field_known check (field in ('time','other')));
      create table notifications(id uuid primary key default gen_random_uuid(), user_id uuid, type text, title text, message text, data jsonb, link text, action_url text);`);
    for (const name of ['pnm_follow_alert_allowed', 'pnm_follow_alert_send', 'pnm_follow_alert_money']) await db.query(piece(name));
    await db.query(piece('pnm_follow_alerts_on_tournaments', named('_pnm_follow_alerts_per_recipient.sql')));
    await db.query('create trigger on_add after insert on venue_daily_tournaments referencing new table as added for each statement execute function pnm_follow_alerts_on_tournaments()');
    await db.query(named('_a_saved_room_says_when_it_changes.sql'));
    await db.query(named('_a_bigger_guarantee_is_read_where_it_is_written.sql'));

    const [saver, follower, off, stranger] = [0, 1, 2, 3].map(() => randomUUID());
    await db.query("insert into poker_venues(id,name,hours) values (7,'Test Room','24/7'),(8,'Other Room','Daily 10am-4am')");
    await db.query("insert into poker_near_me_favorites values ($1,'7'),($2,'7'),($3,'8'),($3,'sp-not-a-room')", [saver, off, stranger]);
    await db.query("insert into pnm_follow_alerts values ($1,'venue',7),($2,'venue',7)", [follower, saver]);
    await db.query('insert into user_notification_preferences values ($1,false)', [off]);
    const got = async (user) => (await db.query('select title, message from notifications where user_id=$1', [user])).rows;
    const add = (guarantee) => db.query(`insert into venue_daily_tournaments(venue_id,tournament_name,event_date,start_time,buy_in,guaranteed) values (7,'Nightly',current_date+2,'7:00 PM',150,$1)
      on conflict (venue_id, event_date, start_time, buy_in) do update set guaranteed = excluded.guaranteed`, [guarantee]);

    await add(5000);
    assert.deepEqual((await got(saver)).map((row) => row.title), ['New Schedule At Test Room'], 'saved and followed: told once, not twice');
    assert.equal((await got(follower)).length, 1);
    await add(5500);
    assert.equal((await got(saver)).length, 1, 'a tenth more is not news');
    await add(9000);
    assert.match((await got(saver)).at(-1).message, /^\$9,000, Up From \$5,500\. .* At 7:00 PM\.$/);
    await add(9000);
    assert.equal((await got(saver)).filter((row) => /Bigger/.test(row.title)).length, 1, 'the same raise is never sent twice');

    await db.query("update poker_venues set hours='Open 24 Hours' where id=7");
    assert.equal((await got(saver)).filter((row) => /Hours/.test(row.title)).length, 0, 'the same hours in other words');
    await db.query("update poker_venues set hours='Daily 10am-4am' where id=7");
    assert.equal((await got(saver)).at(-1).message, 'Now Listed As Daily 10am-4am. Call Before A Long Drive.');
    await db.query("update poker_venues set hours='' where id=7");
    await db.query("update poker_venues set hours='Daily 11am-4am' where id=7");
    assert.equal((await got(saver)).filter((row) => /Hours/.test(row.title)).length, 1, 'once a day');

    assert.deepEqual(await got(off), [], 'Venue Alerts off means off');
    assert.deepEqual(await got(stranger), [], 'another room is another room');
    for (const { id } of VENUE_REPORT_FIELDS) await db.query('insert into pnm_venue_reports values ($1)', [id]);
    assert.deepEqual(warnings, []);
    await assert.rejects(async () => { await db.query('set role authenticated'); try { await db.query('select * from smarter_private.pnm_room_watchers(7)'); } finally { await db.query('reset role'); } });
  } finally {
    await db?.end().catch(() => {});
    if (started) execFileSync(path.join(bin, 'pg_ctl'), ['-D', data, '-m', 'immediate', '-w', 'stop'], { stdio: 'pipe', env: postgresEnv() });
    rmSync(scratch, { recursive: true, force: true });
  }
});
