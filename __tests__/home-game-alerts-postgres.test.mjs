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
// PINNED CLOCKS (2026-12-18). This scenario derives game times, quiet hours,
// local days and the fatigue summary's 30-minute quiet period from the
// server's now(). Run only at the wall-clock time CI happened to start, it
// passed for 23 hours a day and failed between about 00:00 and 00:30 UTC
// ("You Have 1 More Home Game Update" for 2): the capped alert in the UTC
// group had fallen on the previous UTC day, and hg_fatigue_summaries only
// summarized capped alerts of the current local day, so an alert capped in the
// last half hour before a group's midnight was never summarized at all. The
// same hole at Chicago midnight was hidden by a clamp and an if() that skipped
// the summary assertions. Both are gone. The server now runs under
// libfaketime at fixed instants that sit just past each midnight the scenario
// crosses, plus an ordinary afternoon and the real clock, so a time-of-day
// regression fails on every run instead of once a day by chance.
const CLOCKS = [
  '2026-12-18 00:22:00', // the failing CI run: UTC midnight 22 minutes ago (group "Far Away" is UTC)
  '2026-12-18 06:10:00', // America/Chicago midnight 10 minutes ago, standard time
  '2026-07-18 05:10:00', // America/Chicago midnight 10 minutes ago, daylight time
  '2026-12-18 23:40:00', // the quiet-hours window spans UTC midnight
  '2026-12-18 15:00:00', // an ordinary afternoon
  null,                  // the real clock
];
function fakeTimeLibrary() {
  return [process.env.FAKETIME_LIB, '/usr/lib/x86_64-linux-gnu/faketime/libfaketime.so.1',
    '/usr/lib/aarch64-linux-gnu/faketime/libfaketime.so.1', '/usr/local/lib/faketime/libfaketime.so.1']
    .filter(Boolean).find(existsSync);
}
for (const clock of CLOCKS) test(`Home Game automatic alerts, consent, audiences, replay and delivery reports on PostgreSQL 17 (${clock ? clock + ' UTC' : 'real clock'})`, () => scenario(clock));

async function scenario(clock) {
  const base = process.env.HOME_GAMES_OWNER_POSTGRES_ROOT || scratchRoot();
  assert.ok(base && existsSync(base) && tool('initdb') && tool('pg_ctl') && tool('psql'), 'Required PostgreSQL tools/root must exist; no skipped proof');
  assert.ok(!clock || fakeTimeLibrary(), 'libfaketime is required to pin the server clock (apt install libfaketime, or set FAKETIME_LIB); no skipped proof');
  assert.match(execFileSync(tool('postgres'), ['--version'], { encoding: 'utf8' }), /\b17\./);
  const scratch = mkdtempSync(join(base, 'run-')); const data = join(scratch, 'data');
  const port = await portNumber(); let started = false;
  const args = ['-h','127.0.0.1','-p',String(port),'-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1','-v','VERBOSITY=verbose','-Atq'];
  const query = sql => execFileSync(tool('psql'), [...args,'-c',sql], { encoding:'utf8', stdio:['ignore','pipe','pipe'] }).trim();
  const apply = (file = migration) => execFileSync(tool('psql'), [...args,'-f',file], { encoding:'utf8', stdio:['ignore','pipe','pipe'] });
  const caller = (id, sql) => query(`SET ROLE authenticated; SET request.jwt.claim.sub='${id}'; ${sql}`);
  try {
    execFileSync(tool('initdb'), ['-D',data,'-U','postgres','-A','trust','--no-locale','--encoding=UTF8'], {stdio:'ignore'});
    execFileSync(tool('pg_ctl'), ['-D',data,'-l',join(scratch,'postgres.log'),'-o',`-F -p ${port} -c listen_addresses=127.0.0.1 -c unix_socket_directories=''`,'-w','start'], {stdio:'ignore',env:clock
      ? postgresEnv({...process.env, TZ:'UTC', LD_PRELOAD:fakeTimeLibrary(), FAKETIME:'@'+clock}) : postgresEnv()}); started=true;
    if (clock) assert.ok(Math.abs(Number(query('SELECT extract(epoch FROM now())'))-Date.parse(clock.replace(' ','T')+'Z')/1000)<600,
      `the server clock is pinned to ${clock} UTC`);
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
    query(`ALTER TABLE commander_home_groups ADD COLUMN club_code text DEFAULT 'game';
      ALTER TABLE commander_home_games ADD COLUMN max_players int, ADD COLUMN rsvp_closes_at timestamptz, ADD COLUMN rsvps_closed boolean;
      ALTER TABLE commander_home_rsvps ADD COLUMN bringing_guests integer, ADD COLUMN checked_in_at timestamptz;
      ALTER TABLE commander_home_members ADD COLUMN id uuid PRIMARY KEY DEFAULT gen_random_uuid(), ADD COLUMN display_name text,
        ADD COLUMN is_roster_only boolean DEFAULT false, ADD COLUMN games_attended integer DEFAULT 0, ADD COLUMN is_regular boolean,
        ADD COLUMN last_attended timestamptz, ADD COLUMN added_by_user_id uuid, ADD COLUMN joined_at timestamptz;
      ALTER TABLE commander_home_seat_reservations ADD COLUMN arrival_at timestamptz, ADD COLUMN seated_at timestamptz, ADD COLUMN member_id uuid;
      CREATE FUNCTION public.fn_hg_caller_display_name(uuid) RETURNS text LANGUAGE sql AS $$SELECT $1::text$$;
      CREATE TABLE push_subscriptions(user_id uuid,is_active boolean,last_receipt_at timestamptz);
      CREATE TABLE hg_game_seat_rules(game_id uuid,paused boolean);`);
    apply(join(root,'supabase/migrations/20261217001000_home_game_roster.sql'));
    query(`ALTER TABLE commander_home_games ADD COLUMN game_type text, ADD COLUMN stakes text, ADD COLUMN format text;
      ALTER TABLE commander_home_rsvps ADD COLUMN flaked boolean, ADD COLUMN responded_at timestamptz DEFAULT now();
      CREATE TABLE notification_preferences(user_id uuid, mute_all boolean,push_enabled boolean);`);
    apply(join(root,'supabase/migrations/20261217021000_home_game_smart_fill.sql'));
    const command=readFileSync(join(root,'supabase/migrations/20261217000600_home_game_command_mode.sql'),'utf8');
    query(`ALTER TABLE commander_home_games ADD COLUMN address text, ADD COLUMN location_notes text, ADD COLUMN min_players int;
      ALTER TABLE commander_home_rsvps ADD COLUMN seat_number int;
      ALTER TABLE hg_game_seat_rules ADD COLUMN arrival_minutes int;
      ALTER TABLE commander_home_seat_reservations ADD COLUMN claimed_at timestamptz, ADD COLUMN is_guest boolean DEFAULT false;
      ALTER TABLE push_subscriptions ADD COLUMN id uuid DEFAULT gen_random_uuid(), ADD COLUMN transport text DEFAULT 'webpush';
      ALTER TABLE push_outbox ADD COLUMN event text;
      CREATE TABLE hg_seat_preferences(group_id uuid,user_id uuid,preferred int);
      CREATE TABLE hg_exchange(game_id uuid,state text);
      CREATE TABLE hg_decisions(game_id uuid,confirmed_at timestamptz,lead_minutes int DEFAULT 180,changed_at timestamptz DEFAULT now());
      CREATE TABLE hg_ticket(reservation uuid,requested timestamptz,confirmed timestamptz,confirm_by timestamptz);
      CREATE TABLE hg_second_table(game_id uuid,user_id uuid);
      CREATE TABLE friendships(user_id uuid,friend_id uuid,status text);
      ${command.slice(command.indexOf('CREATE OR REPLACE FUNCTION public.hg_due_offers()'),command.indexOf('CREATE OR REPLACE FUNCTION public.hg_lineup_action('))}`);
    apply(join(root,'supabase/migrations/20261217031000_home_game_match_actions.sql'));
    apply(join(root,'supabase/migrations/20261217041000_home_game_alert_categories.sql'));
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
    const roster=(who,action,data={})=>JSON.parse(caller(who,`SELECT hg_roster('${group}','${action}','${JSON.stringify(data)}')`));
    assert.throws(()=>roster(pending,'list'),/Staff only/);
    assert.throws(()=>roster(stranger,'mine'),/Join first/);
    assert.throws(()=>caller(owner,'SELECT * FROM hg_roster_info'),/permission denied/);
    const people=[{name:'Dan B'},{name:'dan   b'}];
    assert.throws(()=>roster(pending,'import',{people}),/Staff only/);
    assert.deepEqual(roster(owner,'import',{people}),{added:1,skipped:1});
    assert.equal(roster(owner,'import',{people}).added,0);
    const guest=roster(owner,'list').people.find(m=>m.guest);
    const member=roster(owner,'list').people.find(m=>m.name===pending);
    const id=guest.id;
    assert.throws(()=>roster(pending,'edit',{id}),/Staff only/);
    roster(owner,'edit',{id,note:'Internal',tags:['Dealer','dealer'],regular:true});
    const prior=roster(owner,'invite',{id});
    roster(owner,'revoke',{id});
    assert.throws(()=>roster(pending,'claim',prior),/Claim unavailable/);
    const fresh=roster(owner,'invite',{id});
    assert.throws(()=>roster(stranger,'claim',fresh),/Join first/);
    const mine=roster(pending,'claim',fresh);
    assert.equal(mine.pending,true);
    assert.equal(mine.note,undefined);
    assert.throws(()=>roster(another,'claim',fresh),/Claim unavailable/);
    assert.throws(()=>roster(owner,'approve',{id,claimant:guest.id}),/Claim unavailable/);
    query(`UPDATE commander_home_games SET status='completed';
      INSERT INTO commander_home_seat_reservations(table_id,member_id,status,seat_event_id,seated_at)
      VALUES ('${second}','${id}','released','${event}',now());
      INSERT INTO commander_home_games(id,group_id,host_id,status,scheduled_date)
      VALUES ('${second}','${group}','${owner}','scheduled',current_date);
      INSERT INTO commander_home_game_tables VALUES ('${event}','${second}',1,8,'open_for_rsvp');
      INSERT INTO commander_home_rsvps VALUES ('${second}','${pending}','maybe');`);
    roster(owner,'approve',{id,claimant:member.id});
    assert.equal(roster(pending,'mine').linked,1);
    const merged=roster(owner,'list').people.find(m=>m.id===member.id);
    assert.equal(merged.games,1);
    assert.equal(merged.regular,true);
    assert.equal(merged.note,'Internal');
    assert.deepEqual(merged.tags,['dealer']);
    assert.throws(()=>roster(owner,'approve',{id,claimant:member.id}),/unavailable/);
    const any={days:[0,1,2,3,4,5,6],today:true,standby:true};
    assert.throws(()=>roster(pending,'availability',{...any,days:[7]}),/Invalid days/);
    assert.equal(roster(pending,'availability',any).today,true);
    assert.equal(roster(owner,'coverage').standby,1);
    controls(pending,'player',{muted:[],zone:'UTC',frequency:'all'});
    const params=(audience)=>({audience,tag:'dealer',game:second,message:'Seats open',push:true,request:crypto.randomUUID()});
    for (const audience of ['tag','regulars','last','maybe','standby']) {
      const payload=params(audience);
      assert.throws(()=>roster(pending,'send',payload),/Staff only/);
      const before=count('announcement');
      assert.equal(roster(owner,'send',payload).total,1);
      assert.equal(roster(owner,'send',payload).total,1);
      assert.equal(count('announcement'),before+1);
      assert.throws(()=>roster(owner,'send',{...payload,message:'Changed'}),/request conflict/);
    }
    assert.equal(query("SELECT count(*) FROM notifications WHERE data::text LIKE '%dealer%'"),'0');
    const allowed=()=>JSON.parse(query(`SET ROLE service_role;
      SELECT hg_alert_dispatch(ARRAY(SELECT id FROM notifications WHERE data->>'audience'='standby'))`));
    assert.equal(Object.keys(allowed()).length,1);
    query(`INSERT INTO hg_seat_queue VALUES ('${second}','${another}','waiting');`);
    assert.equal(roster(owner,'send',params('standby')).total,0);
    assert.equal(Object.keys(allowed()).length,0);
    query("UPDATE hg_seat_queue SET state='expired'");
    roster(pending,'availability',{...any,standby:false});
    assert.equal(Object.keys(allowed()).length,0);
    assert.equal(roster(owner,'send',params('standby')).total,0);
    roster(pending,'availability',any);
    query(`UPDATE commander_home_members SET status='declined' WHERE user_id='${pending}';
      UPDATE commander_home_members SET status='approved' WHERE user_id='${pending}'`);
    assert.equal(roster(pending,'mine').standby,false);
    assert.deepEqual(roster(pending,'mine').days,[]);
    roster(pending,'availability',any);
    query(`UPDATE commander_home_game_tables SET max_seats=1 WHERE id='${event}';
      INSERT INTO commander_home_seat_reservations(table_id,user_id,seat_number,status,seat_event_id)
        VALUES ('${event}','${another}',1,'reserved','${second}');`);
    assert.equal(roster(owner,'send',params('standby')).total,0,'no invitations while full');
    const before=count('available');
    query(`UPDATE commander_home_seat_reservations SET status='released' WHERE seat_event_id='${second}'`);
    assert.equal(count('available'),before+1,'standby members receive the automatic seat release once');
    assert.equal(Object.keys(allowed()).length,1);
    const smart=(who,action,data={})=>JSON.parse(caller(who,`SELECT hg_smart_fill('${group}','${action}','${JSON.stringify(data)}')`));
    const profile=smart(pending,'profile');
    const options={invites:true,short_notice:true,earliest:'18:00',latest:'02:00',games:['NLHE'],formats:['cash'],stakes:['1/2'],
      vote:profile.dates[3],miles:10,max_miles:20};
    const save=extra=>smart(pending,'save',{...any,standby:false,preferences:{...options,...extra}});
    assert.equal(profile.dates.length,14);
    assert.throws(()=>smart(stranger,'mine'),/Membership required/);
    assert.throws(()=>smart(pending,'best'),/Staff only/);
    assert.throws(()=>smart(pending,'review',{member:member.id,event:second,state:'excused'}),/Staff only/);
    assert.throws(()=>caller(owner,'SELECT * FROM hg_match_choices'),/permission denied/);
    assert.throws(()=>save({max_miles:-1}),/check constraint/);
    assert.equal(save({}).preferences.vote,profile.dates[3]);
    assert.deepEqual(smart(pending,'profile').preferences.games,['nlhe']);
    assert.equal(smart(owner,'best',{time:'00:30'}).dates[0].votes,1);
    assert.equal(smart(owner,'best',{time:'05:00'}).dates[0].available,0);
    assert.equal(smart(owner,'best',{time:'19:00',game:'PLO'}).dates[0].available,0);
    assert.throws(()=>save({vacation:profile.dates[4]}),/Invalid preferences/);
    const night=crypto.randomUUID(), table=crypto.randomUUID();
    query(`INSERT INTO commander_home_games(id,group_id,host_id,status,scheduled_date,start_time,game_type,format,stakes)
      VALUES ('${night}','${group}','${owner}','scheduled','${profile.dates[3]}','20:00','nlhe','cash','1/2');
      INSERT INTO commander_home_game_tables VALUES ('${table}','${night}',1,8,'open_for_rsvp');
      INSERT INTO push_subscriptions VALUES ('${pending}',true,now());`);
    const ask={game:night,push:true,limit:4,message:'Open seats'};
    const matched=()=>smart(owner,'preview',ask);
    assert.throws(()=>smart(pending,'preview',ask),/Staff only/);
    assert.equal(matched().players.length,1);
    for (const mismatch of [{games:['plo']},{formats:['tournament']},{stakes:['2/5']},{max_miles:2},
        {invites:false,vote:null},{vacation:profile.dates[4],vote:null}]) {
      save(mismatch); assert.equal(matched().players.length,0);
    }
    save({});
    const previous=crypto.randomUUID();
    query(`INSERT INTO commander_home_games(id,group_id,host_id,status,scheduled_date,start_time,timezone)
      VALUES('${previous}','${group}','${owner}','completed',current_date+1,'20:00','UTC');
      INSERT INTO commander_home_rsvps(game_id,user_id,response) VALUES('${previous}','${pending}','yes');`);
    const back={...ask,audience:'return'};
    assert.equal(smart(owner,'preview',back).eligible,0);
    query(`UPDATE commander_home_rsvps SET checked_in_at=now() WHERE game_id='${previous}'`);
    assert.equal(smart(owner,'preview',back).eligible,1);
    const beforeSend=matched();
    assert.throws(()=>smart(owner,'send',{...back,request:crypto.randomUUID(),revision:beforeSend.revision}),/Preview changed/);
    assert.equal(beforeSend.devices,1);
    const confirmation={...ask,revision:beforeSend.revision,request:crypto.randomUUID()};
    assert.throws(()=>smart(owner,'send',{...confirmation,message:'Edited'}),/Preview changed/);
    controls(pending,'player',{muted:[],frequency:'off',zone:'UTC'});
    assert.equal(matched().devices,0);
    assert.throws(()=>smart(owner,'send',confirmation),/Preview changed/);
    controls(pending,'player',{muted:[],frequency:'all',zone:'UTC'});
    assert.equal(smart(owner,'send',confirmation).total,1);
    assert.equal(smart(owner,'send',confirmation).total,1);
    assert.equal(smart(owner,'preview',back).eligible,0);
    assert.equal(matched().players.length,0,'new request cannot duplicate a recent invitation');
    const eligibleNow=()=>JSON.parse(query(`SET ROLE service_role;
       SELECT hg_alert_dispatch(ARRAY(SELECT id FROM notifications WHERE data->>'audience'='smart'))`));
    assert.equal(Object.keys(eligibleNow()).length,1);
    save({vacation:profile.dates[5],vote:null});
    assert.equal(Object.keys(eligibleNow()).length,0,'vacation stops queued invitations');
    assert.equal(smart(owner,'health').alerts,1);
    smart(owner,'deadline',{minutes:10080});
    query(`INSERT INTO commander_home_rsvps(game_id,user_id,response) VALUES ('${night}','${pending}','yes');
      SET request.jwt.claim.sub='${pending}'; UPDATE commander_home_rsvps SET response='no' WHERE game_id='${night}'`);
    const state=()=>smart(pending,'mine').history.find(row=>row.event===night).state;
    assert.equal(state(),'late');
    smart(owner,'deadline',{minutes:null});
    assert.equal(state(),'late','deadline is captured at cancellation');
    smart(owner,'review',{member:member.id,event:night,state:'excused'});
    assert.equal(state(),'excused');
    query(`UPDATE commander_home_rsvps SET flaked=true WHERE game_id='${night}'`);
    assert.equal(query(`SELECT flaked FROM commander_home_rsvps WHERE game_id='${night}'`),'f');
    query(`UPDATE commander_home_games SET status='completed' WHERE id='${night}'`);
    smart(owner,'review',{member:member.id,event:night,state:'present'});
    assert.equal(state(),'present');
    const repeatGame=crypto.randomUUID();
    query(`INSERT INTO commander_home_games(id,group_id,host_id,status,scheduled_date,start_time,game_type,format,stakes)
      VALUES ('${repeatGame}','${group}','${owner}','scheduled','${profile.dates[4]}','20:00','nlhe','cash','1/2');
      INSERT INTO commander_home_game_tables VALUES(gen_random_uuid(),'${repeatGame}',1,9,'open_for_rsvp');
      UPDATE commander_home_rsvps SET checked_in_at=now() WHERE game_id='${night}' AND user_id='${pending}';`);
    save({});
    const inviteBack={...back,game:repeatGame};
    const retryBack={...inviteBack,revision:smart(owner,'preview',inviteBack).revision,request:crypto.randomUUID()};
    assert.equal(smart(owner,'send',retryBack).total,1);
    assert.equal(smart(owner,'send',retryBack).total,1);
    const returning=()=>JSON.parse(query(`SET ROLE service_role;SELECT hg_alert_dispatch(ARRAY(SELECT id FROM notifications WHERE data->>'audience'='return'))`));
    assert.equal(Object.keys(returning()).length,1);
    query(`UPDATE commander_home_rsvps SET checked_in_at=NULL WHERE game_id='${night}' AND user_id='${pending}'`);
    assert.equal(Object.keys(returning()).length,0);
    const addon=(who,action,data={})=>JSON.parse(caller(who,`SELECT hg_match_control('${group}','${action}','${JSON.stringify(data)}')`));
    const opt=(who,topics)=>addon(who,'settings',{topics});
    assert.deepEqual(addon(pending,'read').topics,[]);
    assert.throws(()=>opt(stranger,['confirmed']),/Unavailable/);
    assert.throws(()=>addon(pending,'members'),/Unavailable/);
    assert.throws(()=>caller(owner,'SELECT * FROM hg_match_settings'),/permission denied/);
    const g=crypto.randomUUID(),t=crypto.randomUUID(),arg={game:g};
    const total=(purpose)=>+query(`SELECT count(*) FROM notifications WHERE data->>'purpose'='${purpose}' AND data->>'game_id'='${g}'`);
    const eligible=(purpose)=>Object.values(JSON.parse(query(`SET ROLE service_role; SELECT hg_alert_dispatch(ARRAY(
       SELECT id FROM notifications WHERE data->>'purpose'='${purpose}' AND data->>'game_id'='${g}'))`)));
    query(`INSERT INTO commander_home_games(id,group_id,host_id,status,scheduled_date,start_time,timezone,game_type,format)
        VALUES ('${g}','${group}','${owner}','scheduled',(now() AT TIME ZONE 'UTC'+interval '1 hour')::date,
        (now() AT TIME ZONE 'UTC'+interval '1 hour')::time,'UTC','nlhe','cash');
      INSERT INTO commander_home_game_tables VALUES ('${t}','${g}',1,8,'open_for_rsvp');
      INSERT INTO hg_decisions(game_id) VALUES('${g}');
      INSERT INTO hg_seat_preferences VALUES ('${group}','${pending}',4);
      INSERT INTO friendships VALUES ('${pending}','${another}','accepted');
      INSERT INTO hg_second_table VALUES ('${g}','${another}');`);
    opt(owner,['deadline']);
    const prefs=['preferred','friend','location','confirmed','reconfirm'];
    save({vacation:null,vote:null,earliest:null,latest:null,stakes:[],games:[],formats:[],short_notice:true});
    opt(pending,prefs);
    opt(another,['friend']);
    controls(pending,'player',{muted:[],frequency:'all',zone:'UTC'});
    query('SELECT hg_due_offers(); SELECT hg_due_offers();');
    assert.equal(total('deadline'),1);
    query(`UPDATE hg_decisions SET confirmed_at=now() WHERE game_id='${g}'; UPDATE hg_decisions SET confirmed_at=now() WHERE game_id='${g}';`);
    assert.equal(total('confirmed'),1);
    assert.equal(eligible('deadline').length,0,'suppress queued host alert after game confirmed');
    assert.equal(eligible('confirmed')[0].intent,'confirmed');
    opt(pending,[]);
    assert.equal(eligible('confirmed').length,0,'consent rechecked before delivery');
    opt(pending,prefs);
    query(`INSERT INTO commander_home_rsvps(game_id,user_id,response) VALUES('${g}','${another}','yes');
       INSERT INTO commander_home_seat_reservations(table_id,user_id,seat_event_id,seat_number,status) VALUES('${t}','${another}','${g}',4,'reserved');
       UPDATE commander_home_seat_reservations SET status='released' WHERE seat_event_id='${g}'`);
    assert.equal(total('friend'),1);
    assert.equal(total('preferred'),1);
    assert.ok(smart(another,'mine').history.some(p=>p.event===g && p.reserved));
    assert.equal(eligible('preferred')[0].intent,'preferred');
    assert.ok(addon(pending,'pass',arg).ok);
    assert.equal(eligible('preferred').length,0);
    assert.throws(()=>addon(pending,'confirm',arg),/Recheck/);
    query(`INSERT INTO commander_home_rsvps(game_id,user_id,response) VALUES('${g}','${pending}','yes');
       UPDATE commander_home_games SET address='Secret Address' WHERE id='${g}';
       INSERT INTO notifications(user_id,type,title,message,data,read) VALUES('${pending}','home_game_reminder','Test','Soon',
          '{"game_id":"${g}","alert_kind":"2h"}',false)`);
    assert.equal(total('reconfirm'),1);
    assert.equal(total('location'),1);
    const expectedNotices={
      confirmed:['Game Is On','The Host Confirmed Your Game. Open For Details.','changed'],
      deadline:['Decision Time','Review The Minimum And The Lineup In Game Night Mode.','changed'],
      location:['Game Location Updated','Review The New Details Before You Travel.','changed'],
      preferred:['Your Preferred Seat Opened','Check Availability Before Reserving.','available'],
      friend:['A Friend Is Playing','View Your Game Lineup.','rsvp'],
      reconfirm:['Still Playing?','Reconfirm Your RSVP Or Tell The Host If You Are Late.','2h'],
    };
    for (const [purpose,expected] of Object.entries(expectedNotices)) {
      const actual=JSON.parse(query(`SELECT jsonb_build_array(n.title,n.message,n.data->>'alert_kind',l.kind)
        FROM notifications n JOIN hg_alert_log l ON l.notification_id=n.id
        WHERE n.data->>'purpose'='${purpose}' AND n.data->>'game_id'='${g}' LIMIT 1`));
      assert.deepEqual(actual,[...expected,expected[2]],purpose);
    }
    assert.ok(controls(owner,'report').some(row=>row.kind==='changed' && row.audience==='confirmed'));
    controls(pending,'player',{muted:['changed','available','rsvp','2h'],frequency:'all',zone:'UTC'});
    assert.equal(eligible('confirmed').length,0,'schedule category mute suppresses the queued confirmation');
    assert.equal(eligible('location').length,0);
    assert.equal(eligible('reconfirm').length,0);
    controls(pending,'player',{muted:[],frequency:'all',zone:'UTC'});
    assert.equal(query("SELECT count(*) FROM notifications WHERE message LIKE '%Secret Address%'"),'0');
    assert.ok(addon(pending,'confirm',arg).ok);
    assert.equal(eligible('reconfirm').length,0);
    assert.ok(addon(owner,'insights',arg).people.some(p=>p.second));
    assert.ok(addon(owner,'insights',arg).people.some(p=>p.reconfirmed));
    const box=crypto.randomUUID();
    const device=query(`SELECT id FROM push_subscriptions WHERE user_id='${pending}' AND is_active LIMIT 1`);
    const mint=`SELECT hg_mint_receipt('${box}','${device}',repeat('a',64))`;
    const record=(hash,stage)=>JSON.parse(query(`SET ROLE service_role;SELECT hg_record_receipt('${box}',repeat('${hash}',64),'${stage}')`));
    assert.throws(()=>caller(owner,mint),/permission denied/);
    assert.throws(()=>caller(pending,'SELECT * FROM hg_message_receipts'),/permission denied/);
    query(`INSERT INTO push_outbox(id,recipient_user_id,related_entity_id,status,event)
      SELECT '${box}',user_id,id,'processing','new_message' FROM notifications WHERE data->>'purpose'='location' LIMIT 1`);
    assert.equal(query('SET ROLE service_role;'+mint),'f');
    query(`UPDATE push_outbox SET event='home_game_reminder' WHERE id='${box}'`);
    assert.equal(query('SET ROLE service_role;'+mint),'t');
    assert.equal(record('b','displayed').result,'not_found');
    assert.equal(record('a','received').result,'recorded');
    assert.equal(record('a','displayed').result,'recorded');
    assert.equal(record('a','received').result,'duplicate');
    assert.equal(query('SET ROLE service_role;'+mint),'f');
    query(`UPDATE push_outbox SET status='sent' WHERE id='${box}'`);
    assert.ok(addon(owner,'members').members.some(p=>p.received===1 && p.displayed===1 && p.accepted>=1));
    assert.throws(()=>addon(pending,'ack',arg),/Unavailable/);
    query(`UPDATE commander_home_games SET status='cancelled' WHERE id='${g}'`);
    assert.ok(addon(pending,'ack',arg).ok);
    assert.ok(addon(owner,'insights',arg).people.some(p=>p.acknowledged));
    query(`UPDATE commander_home_members SET status='declined' WHERE user_id='${pending}'`);
    assert.equal(query("SELECT count(*) FROM hg_match_choices"),'0');

    // ---- 20261217183142: fatigue cap, one summary, urgent email fallback ----
    query(`ALTER TABLE notifications ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
      ALTER TABLE push_outbox ADD COLUMN failure_reason text;
      ALTER TABLE push_subscriptions ADD COLUMN failure_count int NOT NULL DEFAULT 0, ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
      CREATE TABLE email_destinations(user_id uuid PRIMARY KEY, email text);
      CREATE FUNCTION smarter_private.weekly_rakeback_email_destination(p_user uuid,p_club uuid,p_kind text) RETURNS text
        LANGUAGE sql STABLE AS $$SELECT email FROM public.email_destinations WHERE user_id=p_user$$;`);
    // Stand-in for the trust lane's limiter (20261217183046): records each take, refuses past 20 per group.
    query(`CREATE TABLE trust_takes(kind text,actor uuid,scope uuid);
      CREATE FUNCTION smarter_private.hg_trust_take(p_kind text,p_actor uuid,p_scope uuid DEFAULT NULL) RETURNS void LANGUAGE plpgsql AS $$
      BEGIN
        IF (SELECT count(*) FROM public.trust_takes WHERE kind=p_kind AND scope IS NOT DISTINCT FROM p_scope)>=20 THEN RAISE EXCEPTION 'RATE_LIMITED'; END IF;
        INSERT INTO public.trust_takes VALUES(p_kind,p_actor,p_scope);
      END $$;`);
    assert.equal(query("SELECT md5(pg_get_functiondef('smarter_private.hg_deliver_alert(uuid,uuid,text,text,text,text,text,uuid,uuid,uuid,boolean,timestamptz)'::regprocedure))"),
      '28d588a82eb1e0fa30f8c4a4e1a9de39', 'the local chain builds the production delivery function the migration replaces');
    assert.equal(query("SELECT md5(pg_get_functiondef('smarter_private.hg_filter_alert(notifications)'::regprocedure))"),
      '7ebc6868e9e01b4a2ffb996bbcb7de3c', 'the local chain builds the production filter the migration replaces');
    apply(join(root,'supabase/migrations/20261217183142_home_game_alert_fatigue_and_email.sql'));
    // 20261218032546 (a fixture here: production installs it from Club Arena's
    // merged-migration applier, byte for byte): a capped alert stays pending
    // until a summary covers it, so local midnight cannot drop it.
    assert.equal(query("SELECT md5(pg_get_functiondef('public.hg_fatigue_summaries()'::regprocedure))"),
      '27f61e7d43b362494fcf860110ccf23e','the local chain builds the production summary function the next migration replaces');
    apply(join(root,'__tests__/fixtures/20261218032546_home_game_fatigue_summary_crosses_midnight.sql'));
    assert.equal(query("SELECT md5(pg_get_functiondef('public.hg_fatigue_summaries()'::regprocedure))"),
      'b6084e8b619474acbd947a1bc18c44e0','the post-image the migration declares as its live proof');
    const takeRequest=crypto.randomUUID();
    query(`UPDATE commander_home_members SET status='approved' WHERE user_id='${pending}'`);
    // Real old-generation notice pending when the new producer goes live.
    const moved=crypto.randomUUID();
    opt(pending,['confirmed']);
    controls(pending,'player',{muted:[],frequency:'all',zone:'UTC'});
    query(`INSERT INTO commander_home_games(id,group_id,host_id,status,scheduled_date,start_time,timezone)
      VALUES ('${moved}','${group}','${owner}','scheduled',current_date+2,'20:00','UTC');
      INSERT INTO hg_decisions(game_id,confirmed_at) VALUES('${moved}',now());`);
    const notices=`SELECT id FROM notifications WHERE data->>'purpose'='confirmed' AND data->>'game_id'='${moved}'`;
    const ready=()=>Object.keys(JSON.parse(query(`SET ROLE service_role; SELECT hg_alert_dispatch(ARRAY(${notices}))`)));
    const legacyNotice=query(notices);
    assert.ok(legacyNotice);
    query(`UPDATE commander_home_games SET status='scheduled' WHERE id='${g}'`);
    apply(join(root,'supabase/migrations/20261221122017_home_game_confirmation_epoch.sql'));
    apply(join(root,'supabase/migrations/20261221123546_home_game_alert_room_clock.sql'));
    assert.deepEqual(ready(),[legacyNotice],'a still-current legacy confirmation survives the upgrade');
    // This fixture has no hg_lifecycle, so reproduce its reset directly.
    for(let i=1;i<=2;i++){
      query(`UPDATE hg_decisions SET confirmed_at=NULL WHERE game_id='${moved}'`);
      assert.deepEqual(ready(),[],'rescheduling invalidates pending confirmation');
      query(`UPDATE hg_decisions SET confirmed_at=now() WHERE game_id='${moved}';
             UPDATE hg_decisions SET confirmed_at=coalesce(confirmed_at,now()) WHERE game_id='${moved}'`);
      assert.equal(+query(`SELECT count(*) FROM (${notices}) n`),i+1,'one confirmation per transition, none for retry');
      const current=query(`${notices} AND data->>'confirmation_epoch'=(SELECT extract(epoch FROM confirmed_at)::text FROM hg_decisions WHERE game_id='${moved}')`);
      assert.ok(current);
      assert.deepEqual(ready(),[current],'only the latest confirmation can dispatch');
    }
    // Same local time, changed instant. Keep the legacy receipt and
    // suppress a superseded reminder even if both windows overlap.
    opt(owner,['deadline']);
    query(`UPDATE hg_decisions SET confirmed_at=NULL WHERE game_id='${g}'; SELECT smarter_private.hg_match_due();`);
    assert.equal(total('deadline'),1,'no duplicate after migration');
    for (const [zone,expected] of [['Etc/GMT+1',2],['Etc/GMT+2',3],['Etc/GMT+2',3]]) {
      query(`UPDATE commander_home_games SET timezone='${zone}' WHERE id='${g}'; SELECT smarter_private.hg_match_due();`);
      assert.equal(total('deadline'),expected,'one reminder per start time');
    }
    const latestDeadline=query(`SELECT id FROM notifications WHERE data->>'purpose'='deadline' AND data->>'game_id'='${g}' AND data ? 'decision_epoch' ORDER BY created_at DESC LIMIT 1`);
    assert.ok(latestDeadline);
    const dispatch=query(`SET ROLE service_role; SELECT hg_alert_dispatch(ARRAY(
       SELECT id FROM notifications WHERE data->>'purpose'='deadline' AND data->>'game_id'='${g}' AND data ? 'decision_epoch'))`);
    assert.deepEqual(Object.keys(JSON.parse(dispatch)),[latestDeadline],'only the current tagged deadline is eligible');
    query(`UPDATE commander_home_groups SET timezone='Pacific/Kiritimati' WHERE id='${group}';
      UPDATE commander_home_games SET timezone=NULL WHERE id='${g}'`);
    assert.equal(query(`SELECT smarter_private.hg_match_eligible('${g}','${owner}','deadline')`),'f','room date applies when event zone is absent');
    query(`UPDATE commander_home_groups SET timezone='UTC' WHERE id='${group}'`);
    assert.equal(query(`SELECT smarter_private.hg_match_eligible('${g}','${owner}','deadline')`),'t','same wall time in the new room zone is eligible');
    const takeSend=()=>caller(owner,`SELECT hg_target_announcement('${group}','${second}','unanswered',null,'Seats Open',true,'${takeRequest}')`);
    const takesBefore=Number(query("SELECT count(*) FROM trust_takes WHERE kind='announcement'"));
    const sentOnce=takeSend();
    assert.equal(takeSend(),sentOnce,'a replay returns the first result');
    assert.equal(query(`SELECT count(*)||'/'||max(scope::text)||'/'||max(actor::text) FROM trust_takes WHERE kind='announcement'`),
      `${takesBefore+1}/${group}/${owner}`,'one take per announcement, scoped to the group, never on replay');
    query(`INSERT INTO trust_takes SELECT 'announcement','${owner}','${group}' FROM generate_series(1,25)`);
    assert.throws(()=>caller(owner,`SELECT hg_target_announcement('${group}','${second}','unanswered',null,'More',true,'${crypto.randomUUID()}')`),/RATE_LIMITED/);
    assert.equal(query(`SELECT count(*) FROM hg_alert_keys WHERE operation LIKE 'send:%' AND result IS NULL`),'0','a refused announcement leaves no key behind');
    const [p1,p2,p3,p4,boss]=[1,2,3,4,5].map(()=>crypto.randomUUID());
    const g2=crypto.randomUUID(), g3=crypto.randomUUID(), night2=crypto.randomUUID();
    query(`INSERT INTO auth.users VALUES ('${p1}'),('${p2}'),('${p3}'),('${p4}'),('${boss}');
      INSERT INTO commander_home_groups(id,name,owner_id,is_active,timezone) VALUES
        ('${g2}','Tuesday Club','${boss}',true,'America/Chicago'),('${g3}','Far Away','${boss}',true,'UTC');
      INSERT INTO commander_home_members(group_id,user_id,status,role) VALUES ('${g2}','${boss}','approved','owner'),
        ('${g2}','${p1}','approved','member'),('${g2}','${p2}','approved','member'),('${g2}','${p3}','approved','member'),
        ('${g2}','${p4}','approved','member'),('${g3}','${p1}','approved','member');
      INSERT INTO commander_home_games(id,group_id,host_id,status,title,scheduled_date,start_time,timezone,address,location_notes)
        VALUES ('${night2}','${g2}','${boss}','scheduled','Tuesday',current_date+3,'19:00','America/Chicago','12 Secret Street','Gate code 4321');
      INSERT INTO email_destinations VALUES ('${p1}','p1@player.test'),('${p2}','p2@player.test'),('${p3}','p3@player.test');
      DELETE FROM notifications WHERE type='home_game_new' AND data->>'game_id'='${night2}';`);
    const shout=(who,grp=g2)=>query(`INSERT INTO notifications(user_id,type,title,message,data,read)
      VALUES('${who}','home_group_announcement','News','Bring Snacks','{"group_id":"${grp}"}',false) RETURNING id`);
    const urgent=(who,purpose)=>query(`INSERT INTO notifications(user_id,type,title,message,data,read)
      VALUES('${who}','home_game_reminder','Schedule Changed','Check The Time',
       '${JSON.stringify({group_id:g2,game_id:night2,alert_kind:'changed',...(purpose?{purpose}:{})})}',false) RETURNING id`);
    const flag=(id)=>query(`SELECT coalesce(data->>'_push','push')||'/'||coalesce(data->>'hg_capped','-') FROM notifications WHERE id='${id}'`);
    const firstSix=[1,2,3,4,5,6].map(()=>shout(p1));
    assert.deepEqual(firstSix.map(flag),Array(6).fill('push/-'),'six non-urgent pushes a day go out');
    const seventh=shout(p1);
    assert.equal(flag(seventh),'in_app_only/true','the seventh stays in the bell only');
    assert.equal(query(`SELECT count(*) FROM notifications WHERE user_id='${p1}'`),'7','capped alerts are still in the bell');
    assert.equal(flag(shout(p1,g3)),'in_app_only/true','the cap counts every group');
    const change=urgent(p1);
    assert.equal(flag(change),'push/-','urgent alerts are never capped');
    const dispatchable=(ids)=>Object.keys(JSON.parse(query(`SET ROLE service_role; SELECT hg_alert_dispatch(ARRAY['${ids.join("','")}']::uuid[])`)));
    assert.deepEqual(dispatchable([firstSix[0],seventh]),[firstSix[0]],'dispatch keeps the insert-time decision');
    assert.equal(flag(shout(p2)),'push/-','the cap is per player');
    assert.equal(query('SELECT hg_fatigue_summaries()'),'0','no summary while capped alerts are still arriving');
    // Quiet for 31 minutes. Under the pinned clocks just past midnight this
    // puts one or both capped alerts on the previous local day of their group:
    // they are still summarized, once.
    query(`UPDATE notifications SET created_at=now()-interval '31 minutes' WHERE user_id='${p1}' AND data->>'hg_capped'='true'`);
    assert.equal(query('SELECT hg_fatigue_summaries()'),'1','capped alerts are summarized whatever local day they fell on');
    assert.equal(query('SELECT hg_fatigue_summaries()'),'0','at most one summary a day');
    assert.equal(query(`SELECT title FROM notifications WHERE user_id='${p1}' AND type='home_game_digest'`),'You Have 2 More Home Game Updates');
    assert.equal(query(`SELECT data->>'day' FROM notifications WHERE user_id='${p1}' AND type='home_game_digest'`),
      query(`SELECT (now() AT TIME ZONE 'UTC')::date`),'dated on the day it is sent, in the zone of the latest capped alert (Far Away, UTC)');
    assert.throws(()=>caller(p1,'SELECT hg_fatigue_summaries()'),/permission denied/);
    // The local day of the alert's group: yesterday's pushes do not count today.
    query(`UPDATE notifications SET created_at=created_at-interval '1 day' WHERE user_id='${p1}' AND type<>'home_game_digest'`);
    assert.equal(flag(shout(p1)),'push/-','a new local day starts a new allowance');
    // Email fallback.
    const age=(id)=>query(`UPDATE hg_alert_log SET created_at=now()-interval '2 minutes' WHERE notification_id='${id}'`);
    const claim=()=>{ const out=query('SET ROLE service_role; SELECT coalesce(json_agg(c),\'[]\') FROM hg_claim_alert_emails() c'); return JSON.parse(out); };
    assert.throws(()=>caller(p1,'SELECT * FROM hg_claim_alert_emails()'),/permission denied/);
    // Pin the alert's age instead of trusting the run to reach here within a minute.
    query(`UPDATE hg_alert_log SET created_at=now()-interval '30 seconds' WHERE notification_id='${change}'`);
    assert.deepEqual(claim(),[],'an urgent alert younger than a minute waits for its push');
    age(change);
    const announcement=shout(p3); age(announcement);
    const mail=claim();
    assert.equal(mail.length,1,'only the urgent alert of a player with no device is emailed');
    assert.equal(mail[0].notification_id,change);
    assert.equal(mail[0].address,'p1@player.test');
    assert.equal(mail[0].subject,'Tuesday Club: Schedule Changed');
    assert.match(mail[0].body,new RegExp(`https://smarter\\.poker/hub/commander/home-games/${g2}\\?lineupEvent=${night2}#lineup`));
    // Random ids are removed first: a v4 UUID contains "-4321-" about once in a few
    // hundred runs, which failed this line with nothing leaked (2026-12-21).
    const mailText=JSON.stringify(mail).replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi,'<id>');
    assert.doesNotMatch(mailText,/Secret|4321|Gate|Bring Snacks/i,'no address, gate code or host text in an email');
    assert.deepEqual(claim(),[],'one email per notification while it is being sent');
    const finish=(id,c,provider)=>query(`SET ROLE service_role; SELECT hg_finish_alert_email('${id}','${c}',${provider?`'${provider}'`:'null'},'resend_500')`);
    assert.equal(finish(change,crypto.randomUUID(),'re_x'),'f','a stale claim cannot finish');
    assert.equal(finish(change,mail[0].claim,'re_1'),'t');
    assert.equal(finish(change,mail[0].claim,'re_1'),'f');
    assert.equal(query(`SELECT status||'/'||provider_id FROM hg_alert_emails WHERE notification_id='${change}'`),'sent/re_1');
    // 20261217183659: the host's delivery report counts the email, so a player
    // reached by email is not shown as unconfirmed. The migration edits the
    // installed function in place and refuses a drifted definition.
    apply(join(root,'supabase/migrations/20261217183659_home_game_delivery_report_emails.sql'));
    const hostOf=query(`SELECT owner_id FROM commander_home_groups WHERE id='${g2}'`);
    const reportRows=JSON.parse(caller(hostOf,`SELECT hg_alert_control('${g2}','report',null)`));
    assert.equal(reportRows.reduce((t,r)=>t+Number(r.emailed),0),1,'one emailed update in the report');
    assert.equal(reportRows.reduce((t,r)=>t+Number(r.email_failed),0),0);
    assert.deepEqual(claim(),[],'a sent alert is never emailed again');
    // Working device: no email. Every device failing recently: email.
    query(`INSERT INTO push_subscriptions(user_id,is_active,last_receipt_at) VALUES ('${p2}',true,now())`);
    const p2alert=urgent(p2); age(p2alert);
    assert.deepEqual(claim(),[],'a working push device means no email');
    query(`UPDATE push_subscriptions SET failure_count=2,updated_at=now() WHERE user_id='${p2}'`);
    const retry=claim();
    assert.equal(retry.length,1,'every device failing in the last day means email');
    assert.equal(finish(p2alert,retry[0].claim,null),'t','a provider failure is recorded and retried later');
    assert.equal(query(`SELECT status||'/'||reason FROM hg_alert_emails WHERE notification_id='${p2alert}'`),'sending/resend_500');
    // Consent is rechecked when the email is about to go: a mute after the alert stops it.
    const p3alert=urgent(p3); age(p3alert);
    query(`INSERT INTO hg_alert_settings VALUES ('${g2}','${p3}',false,ARRAY['changed'],'all',NULL,NULL,'UTC')`);
    const p4alert=urgent(p4); age(p4alert);
    assert.deepEqual(claim(),[],'muted and address-less players get no email');
    assert.equal(query(`SELECT string_agg(reason,',' ORDER BY reason) FROM hg_alert_emails WHERE notification_id IN ('${p3alert}','${p4alert}')`),
      'alert_preferences,no_eligible_verified_destination');
    // A push the provider accepted means no email even without a working device now.
    const accepted=urgent(p1); age(accepted);
    query(`INSERT INTO push_outbox(recipient_user_id,related_entity_id,status,event) VALUES ('${p1}','${accepted}','sent','home_game_reminder')`);
    assert.deepEqual(claim(),[]);
    assert.equal(query(`SELECT count(*) FROM hg_alert_emails WHERE notification_id='${accepted}'`),'0');
  } finally { if(started)execFileSync(tool('pg_ctl'),['-D',data,'-m','fast','-w','stop'],{stdio:'ignore'});rmSync(scratch,{recursive:true}); }
}
