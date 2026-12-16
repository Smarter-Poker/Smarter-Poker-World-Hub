import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import net from 'node:net';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { scratchRoot, postgresEnv } from './helpers/postgres-scratch.mjs';

const root = resolve(import.meta.dirname, '..');
const migration=join(root,'supabase/migrations/20261216213000_home_game_alerts.sql');
const snapshot=readFileSync(join(root,'supabase/migrations/ZZZZ_snapshot_home_games_schema.sql'),'utf8');
// The installed version uses plain hyphens in place of the original snapshot punctuation.
const legacy = name => snapshot.replaceAll('\u2014','-').split('CREATE OR REPLACE FUNCTION public.'+name+'(')[1].split('$function$').slice(0,2).join('$function$')+'$function$;';
const owner = '11111111-1111-4111-8111-111111111111';
const pending = '22222222-2222-4222-8222-222222222222';
const stranger = '33333333-3333-4333-8333-333333333333';
const group = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
function tool(name) {
  return [process.env.PG17_BINDIR && join(process.env.PG17_BINDIR, name),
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
test('Home Game automatic alerts, consent, audiences, replay and delivery reports on PostgreSQL 17', async () => {
  const base = process.env.HOME_GAMES_OWNER_POSTGRES_ROOT || scratchRoot();
  assert.ok(base && existsSync(base) && tool('initdb') && tool('pg_ctl') && tool('psql'), 'Required PostgreSQL tools/root must exist; no skipped proof');
  assert.match(execFileSync(tool('postgres'), ['--version'], { encoding: 'utf8' }), /\b17\./);
  const scratch = mkdtempSync(join(base, 'run-')); const data = join(scratch, 'data');
  const port = await portNumber(); let started = false;
  const args = ['-h','127.0.0.1','-p',String(port),'-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1','-v','VERBOSITY=verbose','-Atq'];
  const query = sql => execFileSync(tool('psql'), [...args,'-c',sql], { encoding:'utf8', stdio:['ignore','pipe','pipe'] }).trim();
  const apply = (file = migration) => execFileSync(tool('psql'), [...args,'-f',file], { encoding:'utf8', stdio:['ignore','pipe','pipe'] });
  const caller = (id, sql) => query(`SET ROLE authenticated; SET request.jwt.claim.sub='${id}'; ${sql}`);
  try {
    execFileSync(tool('initdb'), ['-D',data,'-U','postgres','-A','trust','--no-locale','--encoding=UTF8'], {stdio:'ignore'});
    execFileSync(tool('pg_ctl'), ['-D',data,'-l',join(scratch,'postgres.log'),'-o',`-F -p ${port} -c listen_addresses=127.0.0.1 -c unix_socket_directories=''`,'-w','start'], {stdio:'ignore',env:postgresEnv()}); started=true;
    const event = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const seat = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    const second='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    const another='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    query(`CREATE ROLE authenticated NOLOGIN; CREATE ROLE anon NOLOGIN; CREATE ROLE service_role NOLOGIN;
      CREATE SCHEMA auth; CREATE SCHEMA extensions; CREATE SCHEMA smarter_private;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      CREATE FUNCTION public.fn_try_consume_home_rate_limit(uuid,text,int,int) RETURNS boolean LANGUAGE sql AS $$SELECT true$$;
      CREATE TABLE auth.users(id uuid PRIMARY KEY);
      INSERT INTO auth.users VALUES ('${owner}'),('${pending}'),('${stranger}'),('${another}');
      CREATE TABLE commander_home_groups(id uuid PRIMARY KEY,name text,owner_id uuid,is_active boolean,timezone text);
      CREATE TABLE commander_home_games(id uuid PRIMARY KEY,group_id uuid,host_id uuid,status text,title text,scheduled_date date,
        start_time time,timezone text,cancellation_reason text);
      CREATE TABLE commander_home_members(group_id uuid,user_id uuid,status text,role text,banned_at timestamptz,
        notifications_enabled boolean,notify_new_games boolean,notify_game_reminders boolean,notify_rsvp_updates boolean,notify_announcements boolean);
      CREATE TABLE commander_home_group_follows(group_id uuid,user_id uuid,notify_new_games boolean,notify_announcements boolean);
      CREATE TABLE commander_home_rsvps(game_id uuid,user_id uuid,response text);
      CREATE TABLE social_pages(linked_entity_id text,linked_entity_type text,slug text);
      CREATE TABLE commander_home_game_tables(id uuid,game_id uuid,table_number int,max_seats int,status text);
      CREATE TABLE commander_home_seat_reservations(id uuid DEFAULT gen_random_uuid(),table_id uuid,user_id uuid,
        seat_number int,status text,seat_event_id uuid,late_until timestamptz);
      CREATE TABLE user_notification_preferences(user_id uuid,home_game_new_game_posted boolean,home_game_cancellations boolean,
        home_game_reminders boolean,home_game_announcements boolean,live_notifications boolean,home_game_rsvp_confirmations boolean,home_game_host_requests boolean);
      CREATE TABLE notifications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid,type text,title text,message text,link text,data jsonb,read boolean);
      CREATE FUNCTION public.fn_emit_home_notification(uuid,text,text,text,text,jsonb,text)
        RETURNS void LANGUAGE sql AS $$INSERT INTO notifications(user_id,type,title,message,link,data,read)
        VALUES($1,$2,$3,$4,$5,$6,false)$$;
      CREATE TABLE push_outbox(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),recipient_user_id uuid,related_entity_id uuid,status text,created_at timestamptz DEFAULT now());
      CREATE TABLE hg_seat_queue(game_id uuid,user_id uuid,state text,offer_id uuid,offered_until timestamptz);
      INSERT INTO commander_home_groups VALUES('${group}','Friday','${owner}',true,'America/Chicago');
      INSERT INTO social_pages VALUES('${group}','home_group','private-friday');
      INSERT INTO commander_home_members VALUES('${group}','${owner}','approved','owner'),('${group}','${pending}','approved','member'),
        ('${group}','${another}','approved','member'),('${group}','${stranger}','pending','member');
      INSERT INTO user_notification_preferences(user_id,home_game_new_game_posted) VALUES('${another}',false);
      ${['fn_send_home_game_reminders','fn_notify_home_game_created','fn_notify_home_game_cancelled']
        .map(name=>'CREATE OR REPLACE FUNCTION public.'+name+'('+legacy(name)).join('\n')}
      CREATE TRIGGER trg_notify_home_game_created AFTER INSERT ON commander_home_games FOR EACH ROW EXECUTE FUNCTION fn_notify_home_game_created();
      CREATE TRIGGER trg_notify_home_game_cancelled AFTER UPDATE OF status ON commander_home_games FOR EACH ROW EXECUTE FUNCTION fn_notify_home_game_cancelled();`);
    apply();
    const controls=(who,mode,options)=>JSON.parse(caller(who,`SELECT hg_alert_control('${group}','${mode}',${options?"'"+JSON.stringify(options)+"'":'null'})`));
    const count=(kind,who=pending)=>Number(query(`SELECT count(*) FROM notifications WHERE data->>'alert_kind'='${kind}' AND user_id='${who}'`));
    const send=(audience,table='null',request=crypto.randomUUID(),text='Bring Snacks')=>`SELECT hg_target_announcement('${group}','${event}','${audience}',${table},'${text}',true,'${request}')`;
    const session=crypto.randomUUID();
    const live=`SELECT hg_live_alert('${group}','${session}')`;
    assert.throws(()=>caller(pending,live),/permission denied/);
    assert.throws(()=>controls(pending,'report'),/unavailable/);
    assert.throws(()=>controls(stranger,'player'),/unavailable/);
    assert.throws(()=>controls(pending,'host',{muted:[]}),/unavailable/);
    assert.throws(()=>controls(pending,'player',{muted:[],zone:'Unknown/Zone',frequency:'all'}),/Invalid alert/);
    assert.equal(controls(pending,'player').muted.includes('stream'),true);
    controls(pending,'player',{muted:[],zone:'UTC',frequency:'all'});
    assert.equal(JSON.parse(query('SET ROLE service_role;'+live)).total,1);
    assert.equal(JSON.parse(query('SET ROLE service_role;'+live)).total,1);
    assert.equal(count('stream'),1);
    assert.equal(count('stream',another),0);
    query(`INSERT INTO commander_home_games
     SELECT '${event}','${group}','${owner}','scheduled','Friday',dt::date,dt::time,'America/Chicago','Gate code'
      FROM (SELECT (now()+interval '23 hours 57 minutes') AT TIME ZONE 'America/Chicago' dt) a;
     INSERT INTO commander_home_rsvps VALUES ('${event}','${pending}','yes');
     INSERT INTO commander_home_game_tables VALUES ('${seat}','${event}',1,1,'open_for_rsvp');`);
    assert.equal(count('new'),1);
    assert.equal(count('new',another),0);
    const pushEligible=(kind)=>JSON.parse(query(`SET ROLE service_role;
      SELECT hg_alert_dispatch(ARRAY(SELECT id FROM notifications WHERE data->>'alert_kind'='${kind}'))`));
    query('GRANT SELECT ON notifications TO service_role');
    assert.equal(Object.keys(pushEligible('new')).length,1);
    assert.throws(()=>caller(pending,"SELECT hg_alert_dispatch(ARRAY[]::uuid[])"),/permission denied/);
    const times=query("SELECT to_char(now() AT TIME ZONE 'UTC'-interval '30 minutes','HH24:MI'),to_char(now() AT TIME ZONE 'UTC'+interval '30 minutes','HH24:MI')").split('|');
    controls(pending,'player',{muted:[],zone:'UTC',frequency:'all',start:times[0],end:times[1]});
    assert.equal(Object.keys(pushEligible('new')).length,0,'quiet hours are enforced again before dispatch');
    controls(pending,'player',{muted:[],zone:'UTC',frequency:'essential'});
    assert.equal(Object.keys(pushEligible('new')).length,0);
    controls(pending,'player',{muted:[],zone:'UTC',frequency:'all'});
    query(`UPDATE commander_home_members SET notifications_enabled=false WHERE user_id='${pending}'`);
    assert.equal(Object.keys(pushEligible('new')).length,0,'group opt-out applies to a delayed push');
    query(`UPDATE commander_home_members SET notifications_enabled=true WHERE user_id='${pending}'`);
    assert.equal(query("SELECT link FROM notifications WHERE type='home_game_new'"),'/hub/home-games/private-friday?lineupEvent='+event+'#lineup');
    assert.equal(controls(owner,'events')[0].openTables[0].id,seat);
    query('SELECT fn_send_home_game_reminders(); SELECT fn_send_home_game_reminders()');
    assert.equal(count('24h'),1);
    query(`UPDATE commander_home_games SET scheduled_date=dt::date,start_time=dt::time
       FROM (SELECT (now()+interval '1 hour 57 minutes') AT TIME ZONE 'America/Chicago' dt) a;
      SELECT fn_send_home_game_reminders();`);
    assert.equal(count('2h'),1);
    assert.equal(count('changed'),1);
    assert.throws(()=>caller(pending,send('unanswered')),/Only group staff/);
    assert.throws(()=>caller(owner,send('table',"'"+second+"'")),/unavailable/);
    assert.equal(JSON.parse(caller(owner,send('unanswered'))).total,1);
    const request=crypto.randomUUID();
    const result=caller(owner,send('confirmed','null',request));
    assert.equal(JSON.parse(result).total,1);
    assert.equal(caller(owner,send('confirmed','null',request)),result);
    assert.throws(()=>caller(owner,send('confirmed','null',request,'Different')),/conflict/);
    assert.equal(count('announcement'),1);
    query(`INSERT INTO commander_home_seat_reservations(table_id,user_id,seat_number,status,seat_event_id)
      VALUES ('${seat}','${pending}',1,'reserved','${event}');`);
    assert.equal(count('reserved'),1);
    assert.equal(JSON.parse(caller(owner,send('table',"'"+seat+"'"))).total,1);
    assert.equal(JSON.parse(caller(owner,send('seated'))).total,0);
    query("UPDATE commander_home_seat_reservations SET status='seated',late_until=now()+interval '20 minutes'");
    assert.equal(count('late',owner),1);
    assert.equal(JSON.parse(caller(owner,send('seated'))).total,1);
    query(`INSERT INTO hg_seat_queue VALUES('${event}','${another}','waiting',NULL,NULL)`);
    assert.equal(JSON.parse(caller(owner,send('waiting'))).total,1);
    query("UPDATE hg_seat_queue SET state='offered',offer_id=gen_random_uuid(),offered_until=now()+interval '10 minutes'; UPDATE hg_seat_queue SET state=state");
    assert.equal(count('promoted',another),1);
    assert.equal(Object.keys(pushEligible('promoted')).length,1);
    query("UPDATE hg_seat_queue SET state='expired'");
    assert.equal(Object.keys(pushEligible('promoted')).length,0);
    query(`INSERT INTO commander_home_rsvps VALUES ('${event}','${another}','yes');
      UPDATE commander_home_seat_reservations SET status='released'`);
    assert.equal(count('available',another),1);
    assert.equal(count('available'),0);
    query(`INSERT INTO commander_home_game_tables VALUES ('${second}','${event}',2,8,'open_for_rsvp');
      UPDATE commander_home_game_tables SET status='running'; UPDATE commander_home_games SET status='in_progress';`);
    assert.equal(count('started'),1);
    assert.equal(count('table'),1);
    controls(owner,'host',{muted:['ended']});
    assert.equal(query("BEGIN; UPDATE commander_home_games SET status='completed'; SELECT count(*) FROM notifications WHERE data->>'alert_kind'='ended'; ROLLBACK"),'0');
    controls(owner,'host',{muted:[]});
    query("UPDATE commander_home_games SET status='in_progress'; UPDATE commander_home_games SET status='completed'");
    assert.equal(count('ended'),1);
    controls(pending,'player',{muted:[],zone:'UTC',frequency:'off'});
    query("UPDATE commander_home_games SET status='cancelled'");
    assert.equal(count('cancelled'),1);
    assert.equal(query("SELECT data->>'_push' FROM notifications WHERE type='home_game_cancelled'"),'in_app_only');
    assert.equal(query("SELECT count(*) FROM notifications WHERE message LIKE '%Gate code%'"),'0');
    query(`INSERT INTO push_outbox(recipient_user_id,related_entity_id,status) SELECT user_id,id,'sent' FROM notifications WHERE type='home_game_new'`);
    assert.equal(controls(owner,'report').find(x=>x.kind==='new').accepted,1);
    assert.equal(count('announcement',stranger),0);
  } finally { if(started)execFileSync(tool('pg_ctl'),['-D',data,'-m','fast','-w','stop'],{stdio:'ignore'});rmSync(scratch,{recursive:true}); }
});
