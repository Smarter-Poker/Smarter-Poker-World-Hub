/** A room's weekly numbers: totals, right weeks, and only for somebody allowed to see them. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { postgresEnv } from './helpers/postgres-scratch.mjs';

const root = resolve(import.meta.dirname, '..');
const tool = (name) => [process.env.PNM_POSTGRES_BIN, process.env.PG17_BINDIR, '/opt/homebrew/opt/postgresql@17/bin', '/usr/lib/postgresql/17/bin']
  .filter(Boolean).map((dir) => join(dir, name)).find(existsSync);
const named = (slug) => readFileSync(join(root, 'supabase/migrations', readdirSync(join(root, 'supabase/migrations')).find((file) => file.endsWith(`_${slug}.sql`))), 'utf8');

test('a manager sees two weeks of totals, and nobody else sees any', async () => {
  const server = net.createServer();
  await new Promise((done, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', done); });
  const { port } = server.address();
  await new Promise((done) => server.close(done));
  const scratch = mkdtempSync(join(tmpdir(), 'pnm-week-'));
  const data = join(scratch, 'db');
  const sql = (input) => execFileSync(tool('psql'), ['-X', '-h', '127.0.0.1', '-p', String(port), '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-Atq'], { encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'pipe'] }).trim();
  let started = false;
  try {
    execFileSync(tool('initdb'), ['-D', data, '-U', 'postgres', '-A', 'trust', '--no-locale', '--encoding=UTF8'], { stdio: 'ignore' });
    execFileSync(tool('pg_ctl'), ['-D', data, '-l', join(scratch, 'log'), '-o', `-F -p ${port} -c listen_addresses=127.0.0.1 -c unix_socket_directories=''`, '-w', 'start'], { stdio: 'ignore', env: postgresEnv() });
    started = true;
    sql(`create role anon; create role authenticated; create schema auth; grant usage on schema auth, public to anon, authenticated;
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      create table managers(id uuid, venue int);
      create function pnm_contribution_permissions(p_actor uuid, p_venue integer) returns jsonb language sql stable security definer as $$
        select jsonb_build_object('can_view_analytics', exists(select from managers where id = p_actor and venue = p_venue)) $$;
      create table pnm_venue_views(venue_id int, day date, views int);
      create table poker_near_me_favorites(venue_id text, created_at timestamptz);
      create table venue_checkins(venue_id int, created_at timestamptz);
      create table live_games(venue_id int, created_at timestamptz);
      create table venue_reviews(venue_id int, is_flagged boolean, created_at timestamptz);
      insert into managers values ('00000000-0000-0000-0000-000000000001', 7);
      insert into pnm_venue_views select 7, (now() at time zone 'America/Chicago')::date - n, 10 from generate_series(0, 20) n;
      insert into pnm_venue_views values (8, (now() at time zone 'America/Chicago')::date, 999);
      insert into poker_near_me_favorites values ('7', now()), ('7', now() - interval '9 days'), ('7', now() - interval '40 days');
      insert into venue_checkins values (7, now()), (7, now());
      insert into venue_reviews values (7, true, now()), (7, null, now());`);
    sql(named('a_room_sees_its_own_week'));
    const as = (role, id, venue) => sql(`set role ${role}; select set_config('request.jwt.claim.sub', '${id}', false); select pnm_room_week(${venue});`).split('\n').pop();
    const week = JSON.parse(as('authenticated', '00000000-0000-0000-0000-000000000001', 7));
    assert.deepEqual([week.views, week.saves, week.checkins, week.reports, week.reviews], [[70, 70], [1, 1], [2, 0], [0, 0], [1, 0]]);
    for (const [role, id, venue] of [['authenticated', '00000000-0000-0000-0000-000000000002', 7], ['authenticated', '00000000-0000-0000-0000-000000000001', 8], ['authenticated', '', 7], ['anon', '00000000-0000-0000-0000-000000000001', 7]]) {
      assert.throws(() => as(role, id, venue), /not allowed|permission denied/);
    }
  } finally {
    if (started) execFileSync(tool('pg_ctl'), ['-D', data, '-m', 'fast', '-w', 'stop'], { stdio: 'ignore', env: postgresEnv() });
    rmSync(scratch, { recursive: true, force: true });
  }
});
