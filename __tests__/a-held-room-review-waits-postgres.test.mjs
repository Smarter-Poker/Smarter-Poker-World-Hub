/**
 * Real PostgreSQL proof of the 2027-01-01 migrations for room reviews and "Was This Right?".
 * A review nobody could check used to be published unread, and a review that was taken down
 * still counted in the room's public score.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { postgresEnv } from './helpers/postgres-scratch.mjs';

const folder = resolve(import.meta.dirname, '../supabase/migrations');
const migration = (name) => readFileSync(join(folder, readdirSync(folder).find((file) => file.endsWith(`_${name}.sql`))), 'utf8');
/** As installed on 2027-01-01 (pg_get_functiondef); the migration pins it. */
const INSTALLED = `CREATE OR REPLACE FUNCTION public.recalculate_venue_trust_score(p_venue_id text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_avg   numeric;
  v_count integer;
  v_vid   integer;
BEGIN
  -- Reject if the caller passed a non-integer string (defensive)
  BEGIN
    v_vid := p_venue_id::integer;
  EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN
    RAISE EXCEPTION 'INVALID_VENUE_ID'
          USING HINT = 'p_venue_id must parse as integer';
  END;

  SELECT AVG(rating)::numeric(3,2), COUNT(*)
    INTO v_avg, v_count
    FROM public.venue_reviews
   WHERE venue_id = v_vid;

  -- Only update if there are reviews (preserve old trust_score for zero-review venues)
  IF v_count > 0 THEN
    UPDATE public.poker_venues
       SET trust_score = v_avg
     WHERE id = v_vid;
  END IF;
END;
$function$;
`;
const tool = (name) => [process.env.PNM_POSTGRES_BIN, process.env.PG17_BINDIR, '/opt/homebrew/opt/postgresql@17/bin', '/usr/lib/postgresql/17/bin']
  .filter(Boolean).map((dir) => join(dir, name)).find(existsSync);

test('a held review tells the owner once and moves no score until a person publishes it', async () => {
  const server = net.createServer();
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address();
  await new Promise((done) => server.close(done));
  const scratch = mkdtempSync(join(tmpdir(), 'pnm-review-'));
  const data = join(scratch, 'db');
  const sql = (input) => execFileSync(tool('psql'), ['-X', '-h', '127.0.0.1', '-p', String(port), '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-Atq'],
    { encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'pipe'] }).trim();
  let started = false;
  try {
    execFileSync(tool('initdb'), ['-D', data, '-U', 'postgres', '-A', 'trust', '--no-locale', '--encoding=UTF8'], { stdio: 'ignore' });
    execFileSync(tool('pg_ctl'), ['-D', data, '-l', join(scratch, 'log'), '-o', `-F -p ${port} -c listen_addresses=127.0.0.1 -c unix_socket_directories=''`, '-w', 'start'], { stdio: 'ignore', env: postgresEnv() });
    started = true;
    sql(`
      create role anon; create role authenticated; create role service_role bypassrls; create schema auth;
      create table auth.users(id uuid primary key);
      create table poker_venues(id int primary key, name text, trust_score numeric default 4.0);
      create table venue_reviews(id uuid primary key default gen_random_uuid(), venue_id int, user_id uuid, rating int, review_text text, reviewer_name text, is_flagged boolean, flag_reason text);
      create table bug_report_routing(id boolean primary key, conversation_id uuid, sender_user_id uuid, recipient_user_id uuid);
      create table social_messages(conversation_id uuid, sender_id uuid, content text, message_type text, media_metadata jsonb);
      create table push_outbox(recipient_user_id uuid, title text, body text, url text, event text, tag text, status text, related_entity_id uuid);
      insert into bug_report_routing values (true, gen_random_uuid(), gen_random_uuid(), gen_random_uuid());
      insert into poker_venues(id,name) values (1,'Lodge'),(2,'Aria');
      insert into auth.users values ('00000000-0000-4000-8000-000000000001');
    `);
    sql(INSTALLED);
    sql(migration('a_held_review_waits_for_a_person_and_moves_no_score'));
    sql(migration('players_say_whether_a_listing_is_right'));
    const score = () => { sql("select recalculate_venue_trust_score('1')"); return Number(sql('select trust_score from poker_venues where id=1')); };
    const review = (rating, held) => sql(`insert into venue_reviews(venue_id,rating,review_text,reviewer_name,is_flagged) values (1,${rating},'Words','Ann',${held}) returning id`);

    const held = review(1, true);
    assert.equal(score(), 4, 'a review nobody has read moves nothing');
    assert.match(sql('select content from social_messages'), /Room Review Waiting[\s\S]*Room: Lodge[\s\S]*1 Out Of 5[\s\S]*tab=reviews/);
    assert.equal(sql('select count(*) from push_outbox'), '1');

    sql(`update venue_reviews set is_flagged=false where id='${held}'`);
    assert.equal(score(), 1, 'published, it counts');
    sql(`update venue_reviews set is_flagged=true where id='${held}'`);
    assert.equal(score(), 4, 'taken down, its score goes with it');
    assert.equal(sql('select count(*) from social_messages'), '1', 'changing it is not a new notice');

    review(5, false);
    assert.equal(score(), 5);
    assert.equal(sql('select count(*) from social_messages'), '1', 'an ordinary review says nothing');
    sql('delete from bug_report_routing');
    review(2, true);
    assert.equal(sql('select count(*) from venue_reviews'), '3', 'the review is kept when the notice cannot be sent');

    const answer = (right) => sql(`set role service_role; insert into pnm_room_confirmations(venue_id,user_id,is_right) values (1,'00000000-0000-4000-8000-000000000001',${right})
      on conflict (venue_id,user_id,answered_on) do update set is_right=excluded.is_right`);
    answer(true); answer(false);
    assert.equal(sql('select count(*)||is_right::text from pnm_room_confirmations group by is_right'), '1false', 'one answer a day, the last one');
    for (const role of ['anon', 'authenticated']) assert.throws(() => sql(`set role ${role}; select * from pnm_room_confirmations`), /permission denied/);
    // A room says it runs tournaments only while it lists some.
    sql(`create schema smarter_private; create schema cron;
      create table cron.job(jobid bigint, jobname text, active boolean, command text);
      insert into cron.job values (3,'pnm-locations-refresh',true,'SELECT public.fn_refresh_active_poker_locations();');
      create function cron.alter_job(job_id bigint, command text) returns void language sql as $$ update cron.job j set command = alter_job.command where jobid = job_id $$;
      alter table poker_venues add column has_tournaments boolean, add column is_active boolean default true, add column is_suppressed boolean default false,
        add column canonical_venue_id int, add column commander_enabled boolean, add column is_claimed boolean, add column venue_type text default 'casino';
      create table venue_daily_tournaments(venue_id int, event_date date, is_active boolean default true, is_suppressed boolean);
      create table venue_tournament_schedules(venue_id int, is_recurring boolean, updated_at timestamptz default now());
      insert into poker_venues(id,name,has_tournaments,is_claimed,commander_enabled) values (11,'Empty',true,null,null),(12,'Listed',null,null,null),(13,'Read badly today',true,null,null),
        (14,'Owner says',true,true,null),(15,'Commander',true,null,true),(16,'Weekly on its site',false,null,null);
      insert into venue_daily_tournaments values (11,current_date-60,false,null),(12,current_date+3,true,null),(13,current_date-2,false,null);
      insert into venue_tournament_schedules values (16,true,now()),(11,true,now()-interval '200 days');`);
    sql(migration('a_room_says_tournaments_only_while_some_are_listed'));
    assert.equal(sql("select string_agg(id||coalesce(has_tournaments::text,'null'), ' ' order by id) from poker_venues where id > 10"), '11false 12true 13true 14true 15true 16true');
    assert.match(sql('select command from cron.job'), /fn_refresh_active_poker_locations\(\);.*pnm_sync_room_tournament_flag\(\);/);
    assert.equal(sql('select smarter_private.pnm_sync_room_tournament_flag()'), '0', 'nothing to change the second time');

    sql('delete from auth.users');
    assert.equal(sql('select count(*) from pnm_room_confirmations'), '0');
  } finally {
    if (started) try { execFileSync(tool('pg_ctl'), ['-D', data, '-m', 'immediate', 'stop'], { stdio: 'ignore' }); } catch { /* gone */ }
    rmSync(scratch, { recursive: true, force: true });
  }
});
