import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { postgresEnv } from './helpers/postgres-scratch.mjs';

const root = resolve(import.meta.dirname, '..');
function tool(name) {
  return [process.env.PNM_POSTGRES_BIN && join(process.env.PNM_POSTGRES_BIN, name), process.env.PG17_BINDIR && join(process.env.PG17_BINDIR, name),
    join('/opt/homebrew/opt/postgresql@17/bin', name), join('/usr/lib/postgresql/17/bin', name)]
    .filter(Boolean).find(existsSync);
}
async function portNumber() {
  const server = net.createServer();
  await new Promise((done, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', done); });
  const port = server.address().port;
  await new Promise((done, reject) => server.close(error => error ? reject(error) : done()));
  return port;
}

test('rotating hosts require dated evidence on insert, replay and reactivation', async () => {
  const port = await portNumber();
  const scratch = mkdtempSync(join(tmpdir(), 'pnm-host-'));
  const data = join(scratch, 'db');
  const args = ['-X','-h','127.0.0.1','-p',String(port),'-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1','-Atq'];
  const sql = input => execFileSync(tool('psql'),args,{encoding:'utf8',input,stdio:['pipe','pipe','pipe']}).trim();
  let started = false;
  try {
    execFileSync(tool('initdb'),['-D',data,'-U','postgres','-A','trust','--no-locale','--encoding=UTF8'],{stdio:'ignore'});
    execFileSync(tool('pg_ctl'),['-D',data,'-l',join(scratch,'log'),'-o',`-F -p ${port} -c listen_addresses=127.0.0.1 -c unix_socket_directories=''`,'-w','start'],{stdio:'ignore',env:postgresEnv()});
    started = true;
    sql(`
      create role anon; create role authenticated; create schema smarter_private;
      create table public.venue_daily_tournaments (
        id serial, start_time text default '6:00PM', venue_id integer, event_date date, source_url text, scrape_source text,
        human_verified boolean, is_recurring boolean default false, is_active boolean default true, is_suppressed boolean default false,
        data_quality text default 'scraped_verified');
      insert into venue_daily_tournaments(venue_id,event_date,source_url) values
        (2803,current_date,'https://www.pokeratlas.com/poker-room/old/tournaments'),
        (2804,null,'https://rcgpoker.com'),(998,null,null);
    `);
    sql('begin;'+readFileSync(join(root,'supabase/migrations/20261229070600_pnm_rotating_schedule_guard.sql'),'utf8')+'commit;');
    const listed = () => sql('select id from venue_daily_tournaments where is_active order by id');
    assert.equal(listed(),'3');
    sql(`update venue_daily_tournaments set is_active=true;
      insert into venue_daily_tournaments(venue_id,event_date,source_url,scrape_source,human_verified) values
        (3479,'1970-01-01',null,null,false),
        (3480,current_date,'https://rcgpoker.com/','website',false),
        (2803,current_date,'https://www.pokeratlas.com/poker-tournament/windy-city-poker-crete?topid=5-'||to_char(current_date,'YYYY-MM-DD'),'pokeratlas',false),
        (2804,null,null,null,true),
        (3480,current_date,null,'pokeratlas',false);
      update venue_daily_tournaments set is_active=true, event_date=current_date,
        data_quality='scraped_verified',scrape_source='website',venue_id=3480,source_url='https://rcgpoker.com/' where id=2;
      insert into venue_daily_tournaments(venue_id,event_date,source_url,scrape_source,is_recurring) values
        (2803,'2027-01-12','https://windycity.poker/calendar/g-28-abc_202701130000','website',false),
        (2803,'2027-01-11','https://windycity.poker/calendar/g-28-abc_202701130000','website',false),
        (3479,current_date,'https://www.chicagocharitablegames.com/events/host-17/','website',false),
        (3480,current_date,'https://rcgpoker.com/','website',true),
        (2804,current_date,'https://rcgpoker.com/','website',false),
        (3480,current_date,'https://rcgpoker.com.example.com/','website',false),
        (2803,current_date,'https://www.pokeratlas.com/poker-tournament/windy-city-poker-crete?topid=5-1999-12-31','pokeratlas',false);`);
    assert.equal(listed().split('\n').join(','),'2,3,5,6,7,9,11');
    assert.equal(sql("select count(*) from venue_daily_tournaments where data_quality='stale' and not is_active"),'8');
  } finally {
    if (started) execFileSync(tool('pg_ctl'),['-D',data,'-m','fast','-w','stop'],{stdio:'ignore',env:postgresEnv()});
    rmSync(scratch,{recursive:true,force:true});
  }
});
