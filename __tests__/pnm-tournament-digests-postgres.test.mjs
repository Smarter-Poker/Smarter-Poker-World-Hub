import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { postgresEnv } from './helpers/postgres-scratch.mjs';

const root = resolve(import.meta.dirname, '..');
const migration = join(root, 'supabase/migrations/20261228070240_pnm_tournament_digests.sql');
const baseline = readFileSync(join(root, 'supabase/migrations/20261201152725_pnm_follow_alerts.sql'), 'utf8');
const delivery = baseline.slice(baseline.indexOf('create or replace function public.pnm_follow_alert_allowed('),
  baseline.indexOf('create or replace function public.pnm_follow_alert_money('));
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

test('automatic nearby tournament digests respect explicit consent, local starts, distance, replay and opt-out on PG17', async () => {
  const port = await portNumber();
  const scratch = mkdtempSync(join(tmpdir(), 'pnm-digest-'));
  const data = join(scratch, 'db');
  const args = ['-X','-h','127.0.0.1','-p',String(port),'-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1','-Atq'];
  const sql = input => execFileSync(tool('psql'),args,{encoding:'utf8',input,stdio:['pipe','pipe','pipe']}).trim();
  let started = false;
  try {
    execFileSync(tool('initdb'),['-D',data,'-U','postgres','-A','trust','--no-locale','--encoding=UTF8'],{stdio:'ignore'});
    execFileSync(tool('pg_ctl'),['-D',data,'-l',join(scratch,'log'),'-o',`-F -p ${port} -c listen_addresses=127.0.0.1 -c unix_socket_directories=''`,'-w','start'],{stdio:'ignore',env:postgresEnv()});
    started = true;
    sql(`
      create role anon; create role authenticated; create role service_role;
      create schema smarter_private; create schema cron;
      create table cron.job(jobname text primary key, schedule text, command text, active boolean default true);
      create function cron.schedule(text,text,text) returns void language sql as $$
        insert into cron.job values($1,$2,$3,true) $$;
      create table notification_preferences(user_id uuid,mute_all boolean,push_enabled boolean,
        quiet_hours_start smallint,quiet_hours_end smallint,quiet_hours_tz text);
      create table user_notification_preferences(user_id uuid,venue_alerts boolean);
      create table push_subscriptions(user_id uuid,is_active boolean);
      create table pnm_follow_alert_deliveries(user_id uuid,alert_key text,notification_id uuid,
        delivered_at timestamptz default now(),primary key(user_id,alert_key));
      create table notifications(id uuid primary key default gen_random_uuid(),user_id uuid,
        type text,title text,message text,data jsonb,link text,action_url text);
      create table push_outbox(recipient_user_id uuid,related_entity_id uuid,status text,event text,failure_reason text);
      create function mirror() returns trigger language plpgsql as $$begin
        insert into push_outbox values(new.user_id,new.id,'pending',new.type,null); return new; end$$;
      create trigger mirror after insert on notifications for each row execute function mirror();
      ${delivery}
      create table poker_venues(id int,name text,timezone text,is_active boolean default true,
        is_suppressed boolean default false,is_sandbox boolean,canonical_venue_id int,venue_type text default 'casino',
        source text,data_quality text,latitude numeric,longitude numeric);
      create table venue_daily_tournaments(id uuid default gen_random_uuid(),venue_id int,tournament_name text,
        buy_in int,guaranteed int,game_type text,day_of_week text,event_date date,is_recurring boolean,start_time text,timezone text,
        is_active boolean default true,is_suppressed boolean,pnm_reader_static_servable boolean default true,
        data_quality text default 'scraped_verified',last_scraped timestamptz,scrape_timestamp timestamptz,flags jsonb);
      create table tournament_alert_preferences(user_id uuid primary key default gen_random_uuid(),
        notify_via_push boolean default true,preferred_formats text[],min_buyin numeric,max_buyin numeric,venues_filter text[]);
      alter table tournament_alert_preferences enable row level security;
      insert into tournament_alert_preferences(preferred_formats,min_buyin,max_buyin) values('{NLH}',50,100);
      insert into push_subscriptions select user_id,true from tournament_alert_preferences;
      insert into poker_venues(id,name,timezone,latitude,longitude) values
        (1,'Local','America/Chicago',41.71,-87.75),(2,'Outside','America/Chicago',41.86,-87.75),
        (3,'Missing','America/Chicago',null,null),(4,'Alias','America/Chicago',41.71,-87.75),
        (5,'Invalid time zone','Unknown',41.71,-87.75),(6,'Suppressed','America/Chicago',41.71,-87.75);
      update poker_venues set canonical_venue_id=1 where id=4;
      update poker_venues set is_suppressed=true where id=6;
      create table fixture as select date_trunc('minute',now()+interval '8 hours') as instant;
      insert into venue_daily_tournaments(venue_id,tournament_name,buy_in,game_type,event_date,start_time)
        select id,name,75,'NLH',(instant at time zone 'America/Chicago')::date,
          to_char(instant at time zone 'America/Chicago','FMHH12:MIAM') from poker_venues,fixture;
      insert into venue_daily_tournaments(venue_id,tournament_name,buy_in,game_type,event_date,start_time,is_recurring,last_scraped)
        select 1,kind,buyin,game,case when recurring then null else event_date+offset_days end,
          coalesce(bad,start_time),recurring,now()-interval '31 days'
        from venue_daily_tournaments cross join (values
          ('Costly',101,'NLH',0,false,null),('Cheap',49,'NLH',0,false,null),
          ('Wrong game',75,'PLO',0,false,null),('Stale',75,'NLH',0,true,null),
          ('Past',75,'NLH',-1,false,null),('Future',75,'NLH',1,false,null),
          ('Malformed',75,'NLH',0,false,'25:00'),('Local',75,'NLH',0,false,null)
        ) as vals(kind,buyin,game,offset_days,recurring,bad) where venue_id=1;
      update venue_daily_tournaments set day_of_week='Daily' where is_recurring;
    `);
    sql(readFileSync(migration,'utf8'));
    sql(readFileSync(join(root,'supabase/migrations/20261229053030_pnm_digest_delivery_options.sql'),'utf8'));
    sql(readFileSync(join(root,'supabase/migrations/20270101200407_the_daily_message_leads_with_the_biggest_guarantee.sql'),'utf8'));
    sql(readFileSync(join(root,'supabase/migrations/20270102102750_the_weekly_message_comes_thursday_afternoon.sql'),'utf8'));
    assert.equal(sql("select digest_frequency || ':' || digest_paused::text from tournament_alert_preferences"),'earliest:false');
    assert.throws(()=>sql("update tournament_alert_preferences set digest_frequency='hourly'"),/pnm_valid_digest_delivery/);
    const tick = "select smarter_private.pnm_queue_tournament_digests(now()+interval '2 minutes')";
    assert.equal(sql(tick),'0');
    assert.throws(()=>sql('update tournament_alert_preferences set enabled=true'),/pnm_valid_alert_filters/);
    const arm = "update tournament_alert_preferences set enabled=true,distance_mi=10,center_lat=41.71,center_lng=-87.75";
    sql("insert into notification_preferences select user_id,false,true,0,0,'UTC' from tournament_alert_preferences");
    sql(arm);
    const stamp = sql('select push_after from tournament_alert_preferences');
    sql(arm);
    assert.equal(sql('select push_after from tournament_alert_preferences'),stamp);
    assert.equal(sql(sql('select command from cron.job')),'0');
    sql("update tournament_alert_preferences set days=array[(select to_char((instant at time zone 'America/Chicago')+interval '1 day','Dy') from fixture)]");
    assert.equal(sql(tick),'0');
    sql("update tournament_alert_preferences set days='{}',venues_filter='{2}'");
    assert.equal(sql(tick),'0');
    sql("update tournament_alert_preferences set venues_filter='{1}';update notification_preferences set mute_all=true");
    assert.equal(sql(tick),'0');
    sql("update notification_preferences set mute_all=false;update push_subscriptions set is_active=false");
    assert.equal(sql(tick),'0');
    sql(`update tournament_alert_preferences set venues_filter='{}';update push_subscriptions set is_active=true;
      update notification_preferences set quiet_hours_start=extract(hour from (now()+interval '2 minutes') at time zone 'UTC'),
        quiet_hours_end=extract(hour from (now()+interval '2 hours') at time zone 'UTC')`);
    assert.equal(sql(tick),'0');
    sql('update notification_preferences set quiet_hours_start=0, quiet_hours_end=0');
    assert.equal(sql(`begin; alter table notifications disable trigger mirror; ${tick}; rollback;`),'0');
    assert.equal(sql(tick),'1');
    assert.equal(sql(tick),'0');
    assert.equal(sql(`select count(*) from notifications,fixture where data->>'total'='1'
      and (data->>'starts_at')::timestamptz=instant and type='pnm_follow_update'
      and link='/hub/venues/1?pnm_digest='||(data->>'pnm_digest_id')`),'1');
    assert.equal(sql(`begin; update tournament_alert_preferences set distance_mi=9;
      select status from push_outbox; rollback`),'skipped');
    for (const edit of ["digest_paused=true", "snoozed_until=now()+interval '24 hours'", "digest_frequency='weekly'"]) {
      assert.equal(sql(`begin; update tournament_alert_preferences set ${edit}; select status from push_outbox; rollback`),'skipped');
    }
    sql('update tournament_alert_preferences set enabled=false');
    assert.equal(sql('select center_lat is null and center_lng is null and push_after is null from tournament_alert_preferences'),'t');
    assert.equal(sql("select status from push_outbox"),'skipped');
    sql(arm);
    assert.equal(sql(tick),'0');
    // Fixed UTC boundaries independent of the runner clock. The only regular
    // event is in five days, so a weekly digest must pick it up without
    // relaxing the 24-hour interval or the account's suppression rules.
    sql(`delete from pnm_follow_alert_deliveries;
      delete from venue_daily_tournaments;
      insert into venue_daily_tournaments(venue_id,tournament_name,buy_in,game_type,event_date,start_time,timezone,flags)
      values (1,'Future Weekly',75,'NLH','2099-01-06','12:30','UTC','[]'),
        (1,'Cancelled',75,'NLH','2099-01-01','12:30','UTC','["cancelled"]');
      update tournament_alert_preferences set digest_frequency='weekly',digest_paused=true;`);
    const check = (when) => sql("select smarter_private.pnm_queue_tournament_digests('2099-01-" + when + "+00')");
    assert.equal(check('01 08:00'),'0');
    sql("update tournament_alert_preferences set digest_paused=false,snoozed_until='2099-01-01 07:00:00Z'");
    assert.equal(check('01 06:59'),'0');
    assert.equal(check('01 07:59'),'0');
    sql("update notification_preferences set quiet_hours_tz='Invalid'");
    assert.equal(check('01 08:00'),'0');
    sql("update notification_preferences set quiet_hours_tz='UTC',quiet_hours_start=21,quiet_hours_end=9");
    assert.equal(check('01 08:00'),'0');
    sql("update tournament_alert_preferences set digest_frequency='daily'");
    assert.equal(check('01 09:00'),'0');
    sql("update tournament_alert_preferences set digest_frequency='weekly'");
    // 2099-01-01 is a Thursday. The weekly message waits for that afternoon.
    for (const early of ['01 09:00','01 14:59','02 16:00']) assert.equal(check(early),'0');
    assert.equal(check('01 15:00'),'1');
    assert.equal(sql("select count(*) from notifications where data->>'digest_frequency'='weekly' and data->>'total'='1' and message like '%Future Weekly%'"),'1');
    assert.equal(sql('select digest_horizon_hours from pnm_follow_alert_deliveries'),'168');
    sql(`delete from notifications;
      update pnm_follow_alert_deliveries set delivered_at='2099-01-01 09:00:00Z';
      update tournament_alert_preferences set digest_frequency='earliest'`);
    assert.equal(check('06 09:00'),'0');
    sql("delete from pnm_follow_alert_deliveries;update notification_preferences set quiet_hours_start=0,quiet_hours_end=0");
    sql("update tournament_alert_preferences set digest_frequency='daily'");
    assert.equal(check('06 07:59'),'0');
    sql("update tournament_alert_preferences set digest_frequency='earliest'");
    assert.equal(check('06 07:59'),'1');
    // Daily leads with the biggest guarantee; earliest still leads with the first start.
    sql(`insert into venue_daily_tournaments(venue_id,tournament_name,buy_in,guaranteed,game_type,event_date,start_time,timezone,flags)
      values (1,'Small Morning',75,null,'NLH','2099-02-01','13:00','UTC','[]'),(1,'Big Night',75,10000,'NLH','2099-02-01','19:00','UTC','[]')`);
    const lead = (frequency) => {
      sql(`delete from notifications; delete from pnm_follow_alert_deliveries; update tournament_alert_preferences set digest_frequency='${frequency}'`);
      assert.equal(sql("select smarter_private.pnm_queue_tournament_digests('2099-02-01 09:00+00')"),'1');
      return sql("select title || ' | ' || message from notifications");
    };
    assert.match(lead('daily'),/^Biggest Of 2 Nearby Tournaments .*Big Night · \$10,000 GTD$/);
    assert.match(lead('earliest'),/^2 Nearby Tournaments .*Small Morning$/);
    sql("update tournament_alert_preferences set digest_paused=true,snoozed_until=null; update tournament_alert_preferences set enabled=false");
    assert.equal(sql('select not digest_paused and snoozed_until is null and center_lat is null from tournament_alert_preferences'),'t');
  } finally {
    if (started) execFileSync(tool('pg_ctl'),['-D',data,'-m','fast','-w','stop'],{stdio:'ignore',env:postgresEnv()});
    rmSync(scratch,{recursive:true,force:true});
  }
});
