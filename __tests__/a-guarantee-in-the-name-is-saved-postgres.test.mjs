/**
 * Real PostgreSQL proof of a_guarantee_in_the_name_is_saved. Names are from the live schedule.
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
const migration = readFileSync(join(folder, readdirSync(folder).find((file) => file.endsWith('_a_guarantee_in_the_name_is_saved.sql'))), 'utf8');
const tool = (name) => [process.env.PNM_POSTGRES_BIN, process.env.PG17_BINDIR, '/opt/homebrew/opt/postgresql@17/bin', '/usr/lib/postgresql/17/bin']
  .filter(Boolean).map((dir) => join(dir, name)).find(existsSync);

test('the prize guarantee in a name is saved, and nothing else is taken for one', async () => {
  const server = net.createServer();
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address();
  await new Promise((done) => server.close(done));
  const scratch = mkdtempSync(join(tmpdir(), 'pnm-gtd-'));
  const data = join(scratch, 'db');
  const sql = (input) => execFileSync(tool('psql'), ['-X', '-h', '127.0.0.1', '-p', String(port), '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-Atq'],
    { encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'pipe'] }).trim();
  let started = false;
  try {
    execFileSync(tool('initdb'), ['-D', data, '-U', 'postgres', '-A', 'trust', '--no-locale', '--encoding=UTF8'], { stdio: 'ignore' });
    execFileSync(tool('pg_ctl'), ['-D', data, '-l', join(scratch, 'log'), '-o', `-F -p ${port} -c listen_addresses=127.0.0.1 -c unix_socket_directories=''`, '-w', 'start'], { stdio: 'ignore', env: postgresEnv() });
    started = true;
    sql(`create role anon; create role authenticated; create role service_role;
      create table venue_daily_tournaments(id serial primary key, tournament_name text, buy_in int, guaranteed int);
      insert into venue_daily_tournaments(tournament_name,buy_in,guaranteed) values
        ('$1K Gtd. NLH',60,60), ('5 000gtd Black Chip Bounty',200,null), ('$5,000 GTD Friday',100,7000);`);
    sql(migration);
    assert.equal(sql('select string_agg(guaranteed::text, $$,$$ order by id) from venue_daily_tournaments'), '1000,5000,7000', 'the rows already there are put right, and a read figure stays');
    const saved = (name, buyIn, read = 'null') => sql(`insert into venue_daily_tournaments(tournament_name,buy_in,guaranteed) values ($n$${name}$n$,${buyIn},${read}) returning coalesce(guaranteed::text,'none')`);
    for (const [name, buyIn, expected] of [
      ['10 000gtd NLH', 200, '10000'],
      ['$20,000 NLH GTD Super Saturday', 150, '20000'],
      ['$60 Morning Mayhem $500 GTD', 60, '500'],
      ['$100 Midday $2K GTD Re-Entry', 100, '2000'],
      ['$2K GTD $60 Roe Re-Entry Add On', 60, '2000'],
      ['2000 Guarantee Freeroll', 30, '2000'],
      ['$240 NLH $3,500 1st Place GTD', 240, 'none'],
      ['$60 NLH Daily Bankroll Builder No GTD', 60, 'none'],
      ['Satellite To Any $400 MSPT Event 3 Seats Guaranteed', 100, 'none'],
      ['Week #6 WSOP Qualifier Series - TWO $12,500 Packages GTD! (Day 1F)', 150, 'none'],
      ['$60 Satellite 1-6 Into $250K GTD', 60, 'none'],
      ['Progressive GTD Friday Unchained NLH', 100, 'none'],
      ['Omaha Big O At Least 1 Seat GTD To Choctaw $2,500', 200, 'none'],
      ['000 GTD: Main $100 NL Holdem', 100, 'none'],
      ['No Limit Holdem', 100, 'none'],
    ]) assert.equal(saved(name, buyIn), expected, name);
    assert.equal(saved('$5,000 GTD Friday', 100, 6000), '6000', 'a collector that read the page is believed');
    assert.equal(sql("update venue_daily_tournaments set guaranteed = 60 where tournament_name = '$1K Gtd. NLH' returning guaranteed"), '1000', 'the next collection cannot put the buy-in back');
  } finally {
    if (started) execFileSync(tool('pg_ctl'), ['-D', data, '-m', 'immediate', '-w', 'stop'], { stdio: 'ignore' });
    rmSync(scratch, { recursive: true, force: true });
  }
});
