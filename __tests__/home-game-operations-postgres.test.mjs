// Home Games operations signals on PostgreSQL 17 (2026-12-17):
//  * 20261217161320 - one source of truth for a group's time zone (refuse, never rewrite);
//  * 20261217152903 - internal operational alerts with no new schedule, hourly
//    seat-claim failures, the listing view counter, the player journey, support
//    diagnostics, the daily digest figures and the staff figures.
// The functions the migration replaces are built from the repository text of
// the migrations that created them, and their md5 must equal production's
// (the migration's own pre-flight checks it), so this proves the real upgrade.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import net from 'node:net';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { scratchRoot, postgresEnv } from './helpers/postgres-scratch.mjs';

const root = resolve(import.meta.dirname, '..');
const migrations = join(root, 'supabase/migrations');
const fnText = (file, name) => {
  const s = readFileSync(join(migrations, file), 'utf8');
  const i = s.indexOf(`CREATE FUNCTION public.${name}()`);
  return s.slice(i, s.indexOf('\n$$;', i) + 4);
};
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
const owner = '11111111-1111-4111-8111-111111111111';
const player = '22222222-2222-4222-8222-222222222222';
const stranger = '33333333-3333-4333-8333-333333333333';
const group = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

test('Home Game time zone source, operational alerts, journey, diagnostics and digest figures on PostgreSQL 17', async () => {
  const base = process.env.HOME_GAMES_OWNER_POSTGRES_ROOT || scratchRoot();
  assert.ok(base && existsSync(base) && tool('initdb') && tool('pg_ctl') && tool('psql'), 'Required PostgreSQL tools/root must exist; no skipped proof');
  const scratch = mkdtempSync(join(base, 'run-')); const data = join(scratch, 'data');
  const port = await portNumber(); let started = false;
  const args = ['-h','127.0.0.1','-p',String(port),'-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1','-Atq'];
  const query = sql => execFileSync(tool('psql'), [...args,'-c',sql], { encoding:'utf8', stdio:['ignore','pipe','pipe'] }).trim();
  const apply = file => execFileSync(tool('psql'), [...args,'-f',join(migrations,file)], { encoding:'utf8', stdio:['ignore','pipe','pipe'] });
  const caller = (id, sql) => query(`SET ROLE authenticated; SET request.jwt.claim.sub='${id}'; ${sql}`);
  const service = sql => query(`SET ROLE service_role; ${sql}`);
  try {
    execFileSync(tool('initdb'), ['-D',data,'-U','postgres','-A','trust','--no-locale','--encoding=UTF8'], {stdio:'ignore'});
    execFileSync(tool('pg_ctl'), ['-D',data,'-l',join(scratch,'postgres.log'),'-o',`-F -p ${port} -c listen_addresses=127.0.0.1 -c unix_socket_directories=''`,'-w','start'], {stdio:'ignore',env:postgresEnv()}); started=true;
    query(`CREATE ROLE authenticated NOLOGIN; CREATE ROLE anon NOLOGIN; CREATE ROLE service_role NOLOGIN;
      CREATE SCHEMA auth; CREATE SCHEMA smarter_private; CREATE SCHEMA extensions;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      CREATE TABLE commander_home_groups(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),name text,owner_id uuid,is_active boolean DEFAULT true,
        city text,state text,created_at timestamptz NOT NULL DEFAULT now(),last_activity_at timestamptz NOT NULL DEFAULT now(),
        timezone text NOT NULL DEFAULT 'America/New_York');
      CREATE FUNCTION public.fn_validate_home_group_timezone() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public','pg_temp' AS $f$
      BEGIN
        IF NEW.timezone IS NULL OR NEW.timezone = '' THEN NEW.timezone := 'America/New_York';
        ELSIF NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = NEW.timezone) THEN RAISE EXCEPTION 'INVALID_TIMEZONE';
        END IF; RETURN NEW; END; $f$;
      CREATE TRIGGER trg_validate_home_group_timezone BEFORE INSERT OR UPDATE OF timezone ON commander_home_groups
        FOR EACH ROW EXECUTE FUNCTION fn_validate_home_group_timezone();
      CREATE TABLE commander_home_members(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),group_id uuid,user_id uuid,status text,role text DEFAULT 'member',
        banned_at timestamptz,is_roster_only boolean NOT NULL DEFAULT false,joined_at timestamptz,created_at timestamptz NOT NULL DEFAULT now());
      CREATE TABLE commander_home_games(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),group_id uuid,host_id uuid,status text,
        scheduled_date date,start_time time,timezone text);
      CREATE TABLE commander_home_game_tables(id uuid,game_id uuid,status text);
      CREATE TABLE commander_home_seat_reservations(id uuid DEFAULT gen_random_uuid(),seat_event_id uuid,user_id uuid,status text,
        claimed_at timestamptz DEFAULT now(),seated_at timestamptz);
      CREATE TABLE commander_home_rsvps(game_id uuid,user_id uuid,response text,responded_at timestamptz DEFAULT now(),checked_in_at timestamptz);
      CREATE TABLE hg_invitations(created_at timestamptz,redeemed boolean);
      CREATE TABLE commander_home_content_reports(status text);
      CREATE TABLE profiles(id uuid,phone_verified boolean);
      CREATE TABLE hg_claim_failures(day date NOT NULL,category text NOT NULL,attempts bigint NOT NULL DEFAULT 1,PRIMARY KEY(day,category));
      CREATE TABLE hg_help(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),member_id uuid NOT NULL REFERENCES commander_home_members(id),
        topic text NOT NULL CHECK(topic IN ('Joining','Invitations','Seat Reservation','Push Alerts','Streaming','Membership Dispute','Listing Accuracy','Host Conduct')),
        created_at timestamptz NOT NULL DEFAULT now(),resolved_at timestamptz,resolved_by uuid);
      CREATE UNIQUE INDEX hg_help_open ON hg_help(member_id,topic) WHERE resolved_at IS NULL;
      CREATE TABLE notifications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid,type text,data jsonb,created_at timestamptz DEFAULT now());
      CREATE TABLE hg_alert_log(notification_id uuid PRIMARY KEY,group_id uuid,kind text,audience text,created_at timestamptz DEFAULT now());
      CREATE TABLE push_outbox(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),recipient_user_id uuid,related_entity_id uuid,status text,event text,created_at timestamptz DEFAULT now());
      CREATE TABLE hg_alert_emails(notification_id uuid PRIMARY KEY,status text,created_at timestamptz DEFAULT now(),sent_at timestamptz);
      CREATE TABLE operational_alert_events(id bigserial PRIMARY KEY,source text,event_key text,alertname text,status text,severity text,
        payload jsonb,delivery_count bigint NOT NULL DEFAULT 1,investigation_status text NOT NULL DEFAULT 'new',UNIQUE(source,event_key));
      CREATE FUNCTION public.fn_record_operational_alert(p_source text,p_event_key text,p_alertname text,p_status text,p_severity text,p_payload jsonb)
        RETURNS bigint LANGUAGE sql AS $$INSERT INTO public.operational_alert_events(source,event_key,alertname,status,severity,payload)
        VALUES(p_source,p_event_key,p_alertname,p_status,p_severity,p_payload)
        ON CONFLICT(source,event_key) DO UPDATE SET delivery_count=operational_alert_events.delivery_count+1 RETURNING id$$;
      CREATE FUNCTION public.fn_ca_owner_page_kind(p_source text,p_alertname text,p_severity text) RETURNS text LANGUAGE sql IMMUTABLE
        AS $$SELECT CASE WHEN p_source='alertmanager' AND p_alertname='EngineDown' THEN 'dealing' END$$;
      ${fnText('20261217002000_home_game_planner.sql','hg_plan_ops')}
      ${fnText('20261217021201_home_game_desk_api.sql','hg_desk_ops')}
      ${fnText('20261217031303_home_game_quality.sql','hg_read_quality')}
      REVOKE ALL ON FUNCTION hg_plan_ops(),hg_desk_ops(),hg_read_quality() FROM PUBLIC;
      GRANT EXECUTE ON FUNCTION hg_plan_ops(),hg_desk_ops(),hg_read_quality() TO service_role;`);
    for (const [name, hash] of [['hg_desk_ops','21dd6b92c879a44ad0588795ddbcc4b8'],['hg_plan_ops','a65d854b9486aa50b0560ebdce3540b7'],['hg_read_quality','99efedbacdf06d6cd6351dd54eacfc84']]) {
      assert.equal(query(`SELECT md5(pg_get_functiondef('public.${name}()'::regprocedure))`), hash, `${name} is the production definition`);
    }

    // ---- Time zone: the old trigger rewrote a missing zone to New York. ----
    query(`INSERT INTO commander_home_groups(id,name,owner_id,timezone) VALUES ('${crypto.randomUUID()}','Old',NULL,NULL)`);
    assert.equal(query("SELECT timezone FROM commander_home_groups WHERE name='Old'"),'America/New_York','the defect: a missing zone became Eastern');
    query("DELETE FROM commander_home_groups");
    apply('20261217161320_home_game_group_timezone_source.sql');
    query(`INSERT INTO commander_home_groups(id,name,owner_id) VALUES ('${group}','Friday','${owner}')`);
    assert.equal(query(`SELECT timezone FROM commander_home_groups WHERE id='${group}'`),'America/Chicago','an omitted zone gets the one default');
    for (const zone of ['NULL',"''","'   '","'Mars/Base'"]) {
      assert.throws(()=>query(`INSERT INTO commander_home_groups(name,owner_id,timezone) VALUES ('Bad','${owner}',${zone})`),/INVALID_TIMEZONE|timezone_present|not-null/,`zone ${zone} is refused`);
      assert.throws(()=>query(`UPDATE commander_home_groups SET timezone=${zone} WHERE id='${group}'`),/INVALID_TIMEZONE|timezone_present|not-null/);
    }
    query(`UPDATE commander_home_groups SET timezone='UTC' WHERE id='${group}'; UPDATE commander_home_groups SET timezone='America/Chicago' WHERE id='${group}'`);

    apply('20261217152902_home_game_operations_signals_schema.sql');
    apply('20261217152903_home_game_operations_signals.sql');
    apply('20261217152904_home_game_operations_signals_trigger.sql');
    query(`INSERT INTO commander_home_members(id,group_id,user_id,status,role,joined_at) VALUES
        (gen_random_uuid(),'${group}','${owner}','approved','owner',now()),(gen_random_uuid(),'${group}','${player}','approved','member',now());`);

    // ---- Hourly seat claim failures and the operational alerts ----
    const fail = (category, times=1) => query(Array.from({length:times},()=>`INSERT INTO hg_claim_failures(day,category) VALUES(current_date,'${category}')
       ON CONFLICT(day,category) DO UPDATE SET attempts=hg_claim_failures.attempts+1;`).join(''));
    const watch = (force=true) => JSON.parse(service(`SELECT hg_ops_watch(${force})`));
    assert.throws(()=>caller(owner,'SELECT hg_ops_watch(true)'),/permission denied/);
    assert.deepEqual(watch(), {ran:true,HomeGamesSeatClaimFailures:'clear',HomeGamesPushFailureRate:'clear',HomeGamesStuckGame:'clear'});
    assert.equal(watch(false).ran,false,'at most once every five minutes without force');
    fail('conflict',14);
    assert.equal(JSON.parse(service('SELECT hg_read_quality()')).claimFailuresHour,14);
    assert.equal(watch().HomeGamesSeatClaimFailures,'clear');
    fail('rejected');
    assert.equal(watch().HomeGamesSeatClaimFailures,'firing');
    assert.equal(watch().HomeGamesSeatClaimFailures,'firing');
    const episodes = () => query("SELECT string_agg(alertname||'|'||status||'|'||delivery_count,',' ORDER BY id) FROM operational_alert_events");
    assert.equal(episodes(),'HomeGamesSeatClaimFailures|firing|2','a continuing condition refreshes one episode');
    assert.equal(query("SELECT payload->>'target_task_id' FROM operational_alert_events LIMIT 1"),'01a09b86-5ba8-7290-8657-1041f13dd3ca');
    assert.equal(query("SELECT count(*) FROM operational_alert_events WHERE public.fn_ca_owner_page_kind(source,alertname,severity) IS NOT NULL"),'0','never an owner page');
    query('DELETE FROM hg_claim_failures_hourly');
    assert.equal(watch().HomeGamesSeatClaimFailures,'resolved');
    assert.equal(watch().HomeGamesSeatClaimFailures,'clear');
    assert.equal(query("SELECT (payload->>'resolves')::bigint=(SELECT min(id) FROM operational_alert_events) FROM operational_alert_events WHERE status='resolved'"),'t');
    fail('internal',3);
    assert.equal(watch().HomeGamesSeatClaimFailures,'firing');
    assert.equal(query("SELECT string_agg(status,',' ORDER BY id) FROM operational_alert_events"),'resolved,resolved,firing','a recurrence is a new episode; the cleared one is resolved');
    // Push failure rate for Home Game alerts only.
    query(`INSERT INTO push_outbox(status,event) SELECT CASE WHEN i<=5 THEN 'failed' ELSE 'sent' END,'home_game_reminder' FROM generate_series(1,20) i;
      INSERT INTO push_outbox(status,event) SELECT 'failed','new_message' FROM generate_series(1,50);`);
    assert.equal(watch().HomeGamesPushFailureRate,'firing');
    query("UPDATE push_outbox SET status='sent' WHERE event='home_game_reminder' AND status='failed' AND ctid IN (SELECT ctid FROM push_outbox WHERE event='home_game_reminder' AND status='failed' LIMIT 1)");
    assert.equal(watch().HomeGamesPushFailureRate,'resolved','4 of 20 is under the line');
    // Stuck games.
    const startAgo = (h) => `(now() AT TIME ZONE 'America/Chicago' - interval '${h} hours')`;
    query(`INSERT INTO commander_home_games(group_id,host_id,status,scheduled_date,start_time) VALUES
      ('${group}','${owner}','in_progress',${startAgo(17)}::date,${startAgo(17)}::time),
      ('${group}','${owner}','scheduled',${startAgo(5)}::date,${startAgo(5)}::time)`);
    assert.equal(watch().HomeGamesStuckGame,'clear');
    query(`INSERT INTO commander_home_games(group_id,host_id,status,scheduled_date,start_time,timezone) VALUES
      ('${group}','${owner}','in_progress',(now() AT TIME ZONE 'UTC' - interval '19 hours')::date,(now() AT TIME ZONE 'UTC' - interval '19 hours')::time,'UTC')`);
    const stuck = watch();
    assert.equal(stuck.HomeGamesStuckGame,'firing','in progress 19 hours past start (game zone honoured)');
    assert.equal(query("SELECT payload->>'count' FROM operational_alert_events WHERE alertname='HomeGamesStuckGame'"),'1');

    // ---- Listing views: one counter per group per day, no viewer ----
    assert.throws(()=>caller(stranger,`SELECT hg_count_listing_view('${group}')`),/permission denied/);
    service(`SELECT hg_count_listing_view('${group}'); SELECT hg_count_listing_view('${group}'); SELECT hg_count_listing_view(gen_random_uuid());`);
    assert.equal(query('SELECT string_agg(views::text,\',\') FROM hg_listing_views'),'2');
    assert.deepEqual(query("SELECT string_agg(column_name,',' ORDER BY ordinal_position) FROM information_schema.columns WHERE table_name='hg_listing_views'"),'group_id,day,views');

    // ---- Player journey ----
    const second = crypto.randomUUID(), g1 = crypto.randomUUID(), g2 = crypto.randomUUID();
    query(`INSERT INTO commander_home_members(group_id,user_id,status,created_at) VALUES ('${group}','${stranger}','pending',now()),
        ('${group}',NULL,'approved',now()),('${group}','${second}','declined',now()-interval '90 days');
      INSERT INTO commander_home_members(group_id,user_id,status,is_roster_only) VALUES ('${group}','${crypto.randomUUID()}','approved',true);
      INSERT INTO commander_home_rsvps(game_id,user_id,response,checked_in_at) VALUES ('${g1}','${player}','yes',now()-interval '3 days'),
        ('${g2}','${player}','yes',now()),('${g1}','${stranger}','maybe',NULL),('${g1}','${second}','yes',NULL);
      UPDATE commander_home_rsvps SET responded_at=now()-interval '60 days' WHERE user_id='${second}';
      INSERT INTO commander_home_seat_reservations(seat_event_id,user_id,status) VALUES ('${g1}','${player}','seated'),('${g2}','${player}','reserved');`);
    assert.throws(()=>caller(owner,'SELECT hg_journey_ops(30)'),/permission denied/);
    assert.deepEqual(JSON.parse(service('SELECT hg_journey_ops(30)')),
      {days:30,listingViews:2,joinRequests:2,approvals:1,firstRsvp:1,firstSeatLock:1,firstCheckIn:1,returnedForSecond:1});
    assert.equal(JSON.parse(service('SELECT hg_journey_ops(0)')).days,1);
    assert.equal(JSON.parse(service('SELECT hg_journey_ops(99999)')).days,365);

    // ---- Support diagnostics ----
    const diag = (who, topic, payload) => JSON.parse(caller(who, `SELECT hg_help_diagnostics('${group}','${topic}','${JSON.stringify(payload).replaceAll("'","''")}')`));
    const sample = { pushPermission:'denied', pushSubscribed:false, browser:'Safari', browserVersion:'17.4', appVersion:'8e2d3fe',
      online:true, timeZone:'America/Chicago', extra:'drop me', email:'x@y.z',
      errors:['Fetch failed https://smarter.poker/api/x?token=abc','Call 708-555-1212 now','user dan@example.com bad',
        'id 11111111-1111-4111-8111-111111111111','jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig','sixth is dropped'] };
    assert.throws(()=>diag(stranger,'Push Alerts',sample),/MEMBERS_ONLY/);
    assert.throws(()=>caller(player,`SELECT hg_help_diagnostics('${group}','Push Alerts','[]')`),/INVALID_REQUEST/);
    assert.throws(()=>diag(player,'Push Alerts',{errors:['x'.repeat(9000)]}),/INVALID_REQUEST/);
    assert.throws(()=>diag(player,'Not A Topic',sample),/check constraint/);
    assert.deepEqual(diag(player,'Push Alerts',sample),{ok:true});
    const stored = JSON.parse(query("SELECT diagnostics FROM hg_help WHERE topic='Push Alerts'"));
    assert.deepEqual(Object.keys(stored).sort(),['appVersion','browser','browserVersion','errors','online','pushPermission','pushSubscribed','timeZone']);
    assert.equal(stored.errors.length,5);
    assert.doesNotMatch(JSON.stringify(stored),/smarter\.poker|token=|708-555|dan@example|11111111-1111|eyJhbGci/);
    assert.deepEqual(diag(player,'Push Alerts',{...sample,browser:'<script>'}),{ok:true});
    assert.equal(query("SELECT count(*)||'/'||(diagnostics ? 'browser')::text FROM hg_help WHERE topic='Push Alerts' GROUP BY diagnostics"),'1/false','attaches to the open report, never a second row');
    assert.throws(()=>query("UPDATE hg_help SET diagnostics='[1]'"),/hg_help_diagnostics_bounded/);
    for (let i = 0; i < 7; i++) query(`INSERT INTO hg_help(member_id,topic,resolved_at) SELECT id,'Joining',now() FROM commander_home_members WHERE user_id='${player}'`);
    assert.throws(()=>diag(player,'Streaming',sample),/LIMIT_REACHED/,'the same daily limit as the desk');

    // ---- Staff figures and the daily digest figures ----
    query(`INSERT INTO hg_alert_emails VALUES (gen_random_uuid(),'sent',now(),now()),(gen_random_uuid(),'failed',now(),NULL)`);
    const ops = JSON.parse(service('SELECT hg_desk_ops()'));
    assert.equal(ops.emailSent,1); assert.equal(ops.emailFailed,1); assert.equal(ops.opsAlerts,2);
    assert.equal(ops.cases[0].diagnostics.browser,undefined);
    assert.equal(ops.cases[0].diagnostics.pushPermission,'denied');
    assert.equal(ops.claimFailuresHour,undefined,'quality figures stay in hg_read_quality');
    assert.throws(()=>caller(owner,`SELECT hg_daily_summary(current_date)`),/permission denied/);
    const day = JSON.parse(service(`SELECT hg_daily_summary((now() AT TIME ZONE 'America/Chicago')::date)`));
    assert.equal(day.newGroups,1); assert.equal(day.openSupport,1); assert.equal(day.emailsSent,1);
    assert.equal(day.failedAlerts,1); assert.equal(day.openOpsAlerts,2);
    assert.deepEqual(Object.keys(day).sort(),['alertsCreated','cappedPushes','day','emailsSent','failedAlerts','gamesRun','newGroups','newSupport','openOpsAlerts','openSupport','seatsFilled']);
  } finally { if(started)execFileSync(tool('pg_ctl'),['-D',data,'-m','fast','-w','stop'],{stdio:'ignore'});rmSync(scratch,{recursive:true}); }
});
