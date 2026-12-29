import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import net from 'node:net';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { scratchRoot, postgresEnv } from './helpers/postgres-scratch.mjs';

const root = resolve(import.meta.dirname, '..');
const projection = join(root, 'supabase/migrations/20261216182801_home_game_follower_board.sql');
const migration = join(root, 'supabase/migrations/20261216182800_home_game_event_seats.sql');
// This definition's exact catalog hash was independently read from the installed
// database in production. The migration refuses any historical/current drift.
const snapshot = readFileSync(join(root, 'supabase/migrations/ZZZZ_snapshot_home_games_schema.sql'), 'utf8');
const original = snapshot.match(/CREATE OR REPLACE FUNCTION public\.rpc_hg_list_tables_and_reservations\(p_game_id uuid\)[\s\S]*?\$function\$[\s\S]*?\$function\$/)[0] + ';';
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
test('event seat uniqueness, visibility and follower admission on PostgreSQL 17', async () => {
  const base = process.env.HOME_GAMES_OWNER_POSTGRES_ROOT || scratchRoot();
  assert.ok(base && existsSync(base) && tool('initdb') && tool('pg_ctl') && tool('psql'), 'Required PostgreSQL tools/root must exist; no skipped proof');
  assert.match(execFileSync(tool('postgres'), ['--version'], { encoding: 'utf8' }), /\b17\./);
  const scratch = mkdtempSync(join(base, 'run-')); const data = join(scratch, 'data');
  const port = await portNumber(); let started = false;
  const args = ['-h','127.0.0.1','-p',String(port),'-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1','-v','VERBOSITY=verbose','-Atq'];
  const query = sql => execFileSync(tool('psql'), [...args,'-c',sql], { encoding:'utf8', stdio:['ignore','pipe','pipe'] }).trim();
  const apply = (file = projection) => execFileSync(tool('psql'), [...args,'-f',file], { encoding:'utf8', stdio:['ignore','pipe','pipe'] });
  const caller = (id, sql) => query(`SET ROLE authenticated; SET request.jwt.claim.sub='${id}'; ${sql}`);
  try {
    execFileSync(tool('initdb'), ['-D',data,'-U','postgres','-A','trust','--no-locale','--encoding=UTF8'], {stdio:'ignore'});
    execFileSync(tool('pg_ctl'), ['-D',data,'-l',join(scratch,'postgres.log'),'-o',`-F -p ${port} -c max_connections=125 -c listen_addresses=127.0.0.1 -c unix_socket_directories=''`,'-w','start'], {stdio:'ignore',env:postgresEnv()}); started=true;
    const event = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const seat = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    query(`CREATE ROLE authenticated NOLOGIN; CREATE ROLE anon NOLOGIN;
      CREATE SCHEMA auth; CREATE SCHEMA realtime; CREATE SCHEMA extensions;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      CREATE FUNCTION realtime.send(jsonb,text,text,boolean) RETURNS void LANGUAGE sql AS $$SELECT 1$$;
      CREATE FUNCTION fn_hg_caller_display_name(uuid) RETURNS text LANGUAGE sql AS $$SELECT 'Dan Bekavac'::text$$;
      CREATE TABLE commander_home_members(group_id uuid,user_id uuid,status text);
      CREATE TABLE commander_home_groups(id uuid,owner_id uuid,is_private boolean,is_active boolean);
      CREATE TABLE commander_home_games(id uuid,group_id uuid,status text,title text,scheduled_date date,start_time time,allow_guests boolean,guest_limit int);
      CREATE TABLE social_pages(id int,linked_entity_id text,linked_entity_type text,is_public boolean);
      CREATE TABLE social_page_followers(page_id int,user_id uuid,status text);
      CREATE TABLE commander_home_game_tables(id int,game_id uuid,table_number int,max_seats int,status text);
      CREATE TABLE commander_home_seat_reservations(id uuid DEFAULT gen_random_uuid(),table_id int,user_id uuid,
        seat_number int,status text,is_guest boolean DEFAULT false);
      CREATE UNIQUE INDEX seat_lock ON commander_home_seat_reservations(table_id,seat_number) WHERE status IN ('seated','reserved');
      INSERT INTO commander_home_groups VALUES ('${group}','${owner}',false,true);
      INSERT INTO commander_home_games VALUES ('${event}','${group}','scheduled','Friday',current_date,'19:00',false,0);
      INSERT INTO social_pages VALUES(1,'${group}','home_group',true);
      INSERT INTO social_page_followers VALUES(1,'${pending}','pending');
      INSERT INTO commander_home_game_tables VALUES(1,'${event}',1,9,'open_for_rsvp'),(2,'${event}',2,9,'open_for_rsvp');
      ${original}`);
    apply(migration);
    apply();
    const read = id => caller(id,`select hg_board('${group}')`);
    assert.equal(read(pending),'');
    assert.equal(read(stranger),'');
    query(`UPDATE social_page_followers SET status='approved';
      INSERT INTO commander_home_seat_reservations(id,table_id,user_id,seat_number,status) VALUES('${seat}',1,'${owner}',5,'reserved')`);
    const first = id => JSON.parse(read(id)).events[0].tables[0].seats[0];
    assert.equal(first(owner).name,'Dan Bekavac');
    assert.equal(first(pending).name,null);
    assert.equal(first(pending).mine,null);
    assert.throws(()=>caller(pending,`SELECT hg_set_seat_visibility('${seat}',true)`),/NOT_YOUR_RESERVATION/);
    caller(owner,`SELECT hg_set_seat_visibility('${seat}',true)`);
    assert.equal(first(pending).name,'Dan Bekavac');
    assert.equal(first(pending).seat,5);
    for (const [table,user] of [[1,stranger],[2,owner]]) {
      assert.throws(()=>query(`INSERT INTO commander_home_seat_reservations(table_id,user_id,seat_number,status) VALUES(${table},'${user}',5,'reserved')`),/23505/);
    }
    query("UPDATE commander_home_seat_reservations SET status='released'");
    assert.equal(first(pending),undefined);
    // Rehearse three full tables in the same transaction as the projection
    // and leave the remainder of the fixture unchanged.
    const packed = JSON.parse(query(`BEGIN;
      UPDATE commander_home_game_tables SET max_seats=10;
      INSERT INTO commander_home_game_tables VALUES(3,'${event}',3,10,'open_for_rsvp');
      INSERT INTO commander_home_seat_reservations(table_id,user_id,seat_number,status)
        SELECT 1+n/10,gen_random_uuid(),1+n%10,CASE WHEN n%2=0 THEN 'reserved' ELSE 'seated' END
        FROM generate_series(0,29) AS player(n);
      SET LOCAL ROLE authenticated;
      SET LOCAL request.jwt.claim.sub='${pending}';
      SELECT hg_board('${group}');
      ROLLBACK;`));
    assert.deepEqual(packed.events[0].tables.map(t=>[t.number,t.capacity,t.seats.length]),[[1,10,10],[2,10,10],[3,10,10]]);
    for (const table of packed.events[0].tables) {
      assert.equal(new Set(table.seats.map(s=>s.seat)).size,10);
      assert.ok(table.seats.every(s=>s.name===null && s.mine===null && s.shared===null));
    }
    assert.equal(first(pending),undefined);
    query("UPDATE commander_home_games SET status='cancelled'");
    assert.deepEqual(JSON.parse(read(pending)).events,[]);
    query("UPDATE commander_home_groups SET is_private=true");
    assert.equal(read(pending),'');
    assert.throws(apply,/pre-flight failed/);
    query(`ALTER TABLE commander_home_games ADD COLUMN format text, ADD COLUMN max_players int,
      ADD COLUMN game_type text, ADD COLUMN stakes text, ADD COLUMN host_id uuid, ADD COLUMN buyin_min int, ADD COLUMN buyin_max int;
      ALTER TABLE commander_home_game_tables ADD COLUMN format text, ADD COLUMN game_type text,
      ADD COLUMN stakes text, ADD COLUMN created_by uuid, ADD COLUMN buyin_min int, ADD COLUMN buyin_max int, ADD COLUMN is_default boolean;`);
    apply(join(root,'supabase/migrations/20261216183730_home_game_first_cash_table.sql'));
    query(`INSERT INTO commander_home_games(id,group_id,status,format,max_players)
      VALUES ('${seat}','${group}','scheduled','cash',6),('${owner}','${group}','scheduled','tournament',9);
      UPDATE commander_home_games SET status='confirmed' WHERE id='${seat}';`);
    assert.equal(query("SELECT max_seats FROM commander_home_game_tables WHERE is_default"), '6');
    query(`CREATE TABLE commander_home_rsvps(game_id uuid,user_id uuid,response text,seat_number int);
      CREATE TABLE commander_home_seats(reservation_id uuid);
      ALTER TABLE commander_home_seat_reservations ADD COLUMN claimed_by_user_id uuid, ADD COLUMN released_at timestamptz;
      UPDATE commander_home_game_tables SET id=3 WHERE is_default;`);
    apply(join(root,'supabase/migrations/20261216184330_home_game_seat_rsvp_consistency.sql'));
    const reserve=`INSERT INTO commander_home_seat_reservations(table_id,user_id,seat_number,status) VALUES(3,'${owner}',5,'reserved')`;
    assert.throws(()=>query(reserve),/WAITLISTED_CANNOT_SELF_SEAT/);
    query(`BEGIN; ${reserve}; INSERT INTO commander_home_rsvps VALUES('${seat}','${owner}','yes',5); COMMIT;`);
    assert.equal(query("SELECT count(*) FROM commander_home_seat_reservations WHERE status='reserved'"),'1');
    query("UPDATE commander_home_rsvps SET response='no'");
    assert.equal(query("SELECT count(*) FROM commander_home_seat_reservations WHERE status='reserved'"),'0');
    assert.equal(query("SELECT count(*) FROM commander_home_rsvps WHERE seat_number IS NOT NULL"),'0');

    // The schema snapshot predates two unrelated production edits. Recreate their
    // preimages from the patched definitions, verified by the migration's MD5s.
    const patch = join(root,'supabase/migrations/20261216192900_home_game_seat_rsvp_timestamps.sql');
    const src = readFileSync(patch,'utf8');
    const rpc = (source, name) => source.slice(source.indexOf('CREATE OR REPLACE FUNCTION public.rpc_hg_'+name+'(')).split('$function$').slice(0,2).join('$function$')+'$function$;';
    query(`ALTER TABLE commander_home_rsvps ADD COLUMN updated_at timestamptz DEFAULT now();
      ALTER TABLE commander_home_seat_reservations ADD COLUMN member_id uuid, ADD COLUMN created_at timestamptz DEFAULT now(), ADD COLUMN updated_at timestamptz;
      ALTER TABLE commander_home_seats ADD COLUMN seat_number int, ADD COLUMN updated_at timestamptz;
      CREATE FUNCTION fn_touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN NEW.updated_at:=now(); RETURN NEW; END$$;
      CREATE FUNCTION guard_stamp() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN
        IF NEW.updated_at IS DISTINCT FROM OLD.updated_at THEN RAISE EXCEPTION 'SYSTEM_ONLY_FIELD'; END IF;
        RETURN NEW;
      END$$;
      CREATE TRIGGER trg_enforce_home_rsvp_field_permissions BEFORE UPDATE ON commander_home_rsvps FOR EACH ROW EXECUTE FUNCTION guard_stamp();
      ${rpc(snapshot,'release_seat')}
      ${rpc(snapshot,'claim_seat')}
      ${rpc(src,'change_seat').replace('SET seat_number = v_updated.seat_number','SET seat_number = v_updated.seat_number,\n           updated_at  = now()')}
      ${rpc(src,'host_claim_for_member').replace('responded_at = now();','responded_at = now(), updated_at = now();')}
      BEGIN; ${reserve}; UPDATE commander_home_rsvps SET response='yes',seat_number=5; COMMIT;`);
    const active = query("SELECT id FROM commander_home_seat_reservations WHERE status='reserved'");
    const release = `SELECT rpc_hg_release_seat('${active}')`;
    assert.throws(()=>caller(owner,release),/SYSTEM_ONLY_FIELD/);
    apply(patch);
    assert.throws(()=>caller(stranger,release),/NOT_YOUR_RESERVATION/);
    assert.throws(()=>query("UPDATE commander_home_rsvps SET updated_at='2000-01-01'"),/SYSTEM_ONLY_FIELD/);
    caller(owner,`SELECT rpc_hg_change_seat('${active}',4)`);
    assert.equal(query("SELECT seat_number FROM commander_home_rsvps"),'4');
    query(`UPDATE commander_home_seat_reservations SET status='seated' WHERE id='${active}';
      INSERT INTO commander_home_seats(reservation_id,seat_number) VALUES('${active}',4)`);
    caller(owner,release);
    assert.equal(query("SELECT count(*) FROM commander_home_seats"),'0');
    assert.equal(query("SELECT response FROM commander_home_rsvps WHERE seat_number IS NULL"),'no');
    assert.equal(query("SELECT status FROM commander_home_seat_reservations WHERE id='"+active+"'"),'released');
    // A membership, even with push notifications enabled, grants no phone access.
    query(`CREATE SCHEMA smarter_private;
      ALTER TABLE commander_home_members ADD COLUMN id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        ADD COLUMN notifications_enabled boolean DEFAULT true, ADD COLUMN notify_announcements boolean DEFAULT true;
      CREATE TABLE profiles(id uuid PRIMARY KEY,display_name text,phone text,phone_verified boolean);
      CREATE TABLE notification_preferences(user_id uuid,mute_all boolean,sms_enabled boolean);
      CREATE TABLE user_notification_preferences(user_id uuid,home_game_announcements boolean);
      CREATE TABLE newsletter_subscribers(email text,is_active boolean,unsubscribed_at timestamptz);
      INSERT INTO profiles VALUES ('${pending}','Test Player','+12025550127',true);
      INSERT INTO commander_home_members(group_id,user_id,status,id) VALUES ('${group}','${pending}','pending','${seat}');`);
    apply(join(root,'supabase/migrations/20261216201500_home_game_personal_text_permissions.sql'));
    apply(join(root,'supabase/migrations/20261216201501_home_game_personal_text_access.sql'));
    query('CREATE ROLE service_role NOLOGIN BYPASSRLS; GRANT ALL ON public.home_host_text_permissions TO service_role');
    apply(join(root,'supabase/migrations/20261216202500_home_game_text_deny_service.sql'));
    assert.throws(()=>query('SET ROLE service_role; SELECT * FROM home_host_text_permissions'),/permission denied/);
    const sms = (who, action, args='')=>JSON.parse(caller(who,`SELECT hg_personal_text('${group}','${action}'${args})`));
    const number = () => sms(owner,'number',`,'${seat}'`);
    assert.throws(()=>query("SET ROLE anon; SELECT hg_personal_text(null,'roster')"),/permission denied/);
    assert.throws(()=>sms(pending,'status'),/TEXT_NOT_AVAILABLE/);
    assert.throws(()=>sms(stranger,'roster'),/OWNER_REQUIRED/);
    assert.throws(()=>number(),/TEXT_NOT_AVAILABLE/);
    query("UPDATE commander_home_members SET status='approved'");
    const consent=()=>sms(pending,'grant',`,null,'${sms(pending,'status').binding}'`);
    const before=sms(pending,'status');
    assert.equal(before.enabled,false);
    assert.equal(before.suffix,'0127');
    assert.equal(consent().enabled,true);
    assert.deepEqual(sms(owner,'roster'),[{id:seat,name:'Test Player'}]);
    assert.equal(number().phone,'+12025550127');
    assert.throws(()=>sms(stranger,'number',`,'${seat}'`),/OWNER_REQUIRED/);
    query("UPDATE profiles SET phone='+12025550128'");
    assert.throws(number,/TEXT_NOT_AVAILABLE/);
    assert.throws(()=>sms(pending,'grant',`,null,'${before.binding}'`),/CHECK_TEXT_SETTINGS/);
    consent();
    query("UPDATE profiles SET phone_verified=false");
    assert.throws(number,/TEXT_NOT_AVAILABLE/);
    query("UPDATE profiles SET phone_verified=true; INSERT INTO newsletter_subscribers VALUES ('sms:+12025550128',false,now())");
    assert.throws(number,/TEXT_NOT_AVAILABLE/);
    query(`DELETE FROM newsletter_subscribers; INSERT INTO notification_preferences VALUES ('${pending}',false,false)`);
    assert.throws(number,/TEXT_NOT_AVAILABLE/);
    query("DELETE FROM notification_preferences; UPDATE commander_home_members SET status='removed'");
    assert.throws(number,/TEXT_NOT_AVAILABLE/);
    query("UPDATE commander_home_members SET status='approved'");
    assert.equal(sms(pending,'status').enabled,false);
    consent();
    query(`UPDATE commander_home_groups SET owner_id='${stranger}' WHERE id='${group}'`);
    assert.deepEqual(sms(stranger,'roster'),[]);
    assert.throws(number,/OWNER_REQUIRED/);
    consent();
    assert.equal(sms(pending,'revoke').enabled,false);
    assert.deepEqual(sms(stranger,'roster'),[]);

    // Exercise the deployed RPCs, trigger order and independent PG connections.
    const sqlFile = name => readFileSync(join(root,'supabase/migrations/'+name+'.sql'),'utf8');
    const definition = (src, name) => {
      const index = src.indexOf('CREATE OR REPLACE FUNCTION public.'+name+'(');
      assert.ok(index>=0,name);
      return src.slice(index).split('$function$').slice(0,2).join('$function$')+'$function$;';
    };
    query(`UPDATE commander_home_groups SET owner_id='${owner}';
      CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$SELECT current_user::text$$;
      ALTER TABLE profiles ADD COLUMN avatar_url text;
      ALTER TABLE commander_home_groups ADD PRIMARY KEY(id), ADD COLUMN timezone text DEFAULT 'Pacific/Honolulu';
      ALTER TABLE commander_home_games ADD PRIMARY KEY(id), ADD COLUMN timezone text DEFAULT 'America/Chicago',
        ADD COLUMN cancelled_at timestamptz, ADD COLUMN rsvps_closed boolean DEFAULT false, ADD COLUMN rsvp_closes_at timestamptz;
      ALTER TABLE commander_home_game_tables ALTER COLUMN id TYPE uuid USING md5(id::text)::uuid,
        ALTER COLUMN id SET DEFAULT gen_random_uuid(), ADD COLUMN name text;
      ALTER TABLE commander_home_seat_reservations ALTER COLUMN table_id TYPE uuid USING md5(table_id::text)::uuid,
        ADD COLUMN claimed_at timestamptz DEFAULT now();
      ALTER TABLE commander_home_rsvps ADD COLUMN id uuid DEFAULT gen_random_uuid(), ADD COLUMN bringing_guests int DEFAULT 0, ADD COLUMN guest_names text[],
        ADD COLUMN is_confirmed boolean DEFAULT false, ADD COLUMN responded_at timestamptz DEFAULT now(),
        ADD COLUMN checked_in_at timestamptz, ADD COLUMN checked_in_by uuid, ADD UNIQUE(game_id,user_id);
      CREATE FUNCTION fn_home_is_group_staff(uuid,uuid) RETURNS boolean LANGUAGE sql AS $$SELECT false$$;
      ${definition(snapshot,'promote_home_game_waitlist')}
      ${definition(snapshot,'rpc_hg_create_table')}
      ${definition(sqlFile('20260906221000_home_games_membership_and_rsvp_gate'),'fn_hg_enforce_rsvp_capacity')}
      ${definition(sqlFile('20260420192620_phase41_bughunt_deadline_trigger_exempt_materialization'),'fn_enforce_seat_reservation_deadline')}
      CREATE TRIGGER trg_hg_enforce_rsvp_capacity BEFORE INSERT OR UPDATE OF response,bringing_guests ON commander_home_rsvps
        FOR EACH ROW EXECUTE FUNCTION fn_hg_enforce_rsvp_capacity();
      CREATE TRIGGER trg_enforce_seat_reservation_deadline BEFORE INSERT OR UPDATE ON commander_home_seat_reservations
        FOR EACH ROW EXECUTE FUNCTION fn_enforce_seat_reservation_deadline();
      INSERT INTO profiles(id) SELECT gen_random_uuid() FROM generate_series(1,105);
      INSERT INTO commander_home_members(group_id,user_id,status) SELECT '${group}',id,'approved' FROM profiles WHERE id<>'${pending}';
      INSERT INTO profiles(id) VALUES('${owner}'),('${stranger}');
      UPDATE commander_home_games SET scheduled_date=current_date+2,start_time='19:00',max_players=2 WHERE id='${seat}';
      UPDATE commander_home_game_tables SET max_seats=2 WHERE is_default;`);
    apply(join(root,'supabase/migrations/20261216211200_home_game_seat_queue.sql'));
    apply(join(root,'supabase/migrations/20261216211201_home_game_lineup_projection.sql'));
    apply(join(root,'supabase/migrations/20261216212400_home_game_seat_timezone.sql'));
    const alertBase=sqlFile('20261216213000_home_game_alerts');
    const alerts=alertBase.slice(alertBase.indexOf('CREATE FUNCTION smarter_private.hg_event_alert()'),alertBase.indexOf('REVOKE ALL ON FUNCTION smarter_private.hg_event_alert()'));
    query(`ALTER TABLE commander_home_seat_reservations ADD PRIMARY KEY(id), ADD COLUMN guest_name text, ADD COLUMN seated_at timestamptz;
      ALTER TABLE commander_home_seats ADD COLUMN user_id uuid, ADD COLUMN game_id uuid, ADD COLUMN table_id uuid,
        ADD COLUMN status text, ADD COLUMN seated_at timestamptz, ADD COLUMN player_name text, ADD COLUMN away_since timestamptz;
      ALTER TABLE commander_home_members ADD COLUMN role text DEFAULT 'member', ADD COLUMN display_name text, ADD COLUMN is_roster_only boolean DEFAULT false, ADD COLUMN banned_at timestamptz;
      CREATE TABLE delivered(kind text,recipient uuid);
      CREATE FUNCTION smarter_private.hg_deliver_alert(g uuid,e uuid,k text,a text,t text,b text,o text,
       recipient uuid DEFAULT NULL,tbl uuid DEFAULT NULL,sender uuid DEFAULT NULL,push boolean DEFAULT true,expiry timestamptz DEFAULT NULL)
       RETURNS jsonb LANGUAGE plpgsql AS $$BEGIN INSERT INTO delivered VALUES(k,recipient); RETURN '{}'::jsonb; END$$;
      ${alerts}
      CREATE TRIGGER hg_reservation_alert AFTER INSERT OR UPDATE OF status,seat_number,table_id,late_until ON commander_home_seat_reservations
        FOR EACH ROW EXECUTE FUNCTION smarter_private.hg_event_alert();`);
    apply(join(root,'supabase/migrations/20261217000600_home_game_command_mode.sql'));
    apply(join(root,'supabase/migrations/20261217000601_home_game_ticket_board.sql'));
    query(`CREATE TABLE friendships(user_id uuid,friend_id uuid,status text);
      ALTER TABLE commander_home_groups ADD COLUMN name text, ADD COLUMN club_code text;
      ALTER TABLE commander_home_games ADD COLUMN end_time time;`);
    apply(join(root,'supabase/migrations/20261217021100_home_game_physical_layout.sql'));
    apply(join(root,'supabase/migrations/20261217021101_home_game_my_nights.sql'));
    apply(join(root,'supabase/migrations/20261217031100_home_game_floor.sql'));
    // 2026-12-17: hg_my_nights also lists the viewer's own open invitations.
    query(`CREATE TABLE IF NOT EXISTS hg_invitations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),group_id uuid,creator uuid,digest bytea,
      expires_at timestamptz,revoked boolean DEFAULT false,created_at timestamptz DEFAULT now(),redeemed boolean DEFAULT false)`);
    apply(join(root,'supabase/migrations/20261217183437_home_game_my_invitations.sql'));
    const players=query("SELECT DISTINCT user_id FROM commander_home_members WHERE status='approved' AND user_id IS NOT NULL ORDER BY user_id").split('\n');
    const table=query("SELECT id FROM commander_home_game_tables WHERE is_default");
    const lock = n => `SELECT rpc_hg_claim_seat('${table}',${n},false)`;
    const action = (player,kind,input={}) => JSON.parse(caller(player,
      `SELECT hg_lineup_action('${seat}','${kind}','${JSON.stringify(input)}')`));
    // Reconstruct the exact historical DB state only inside this isolated PG17 cluster.
    const {receipts}=JSON.parse(readFileSync(join(root,'supabase/history/home-game-offer-installations.json'),'utf8'));
    assert.deepEqual(receipts.map(r=>[r.installedVersion,r.sha256]),[
      ['20261229130805','39baacff9fe9c9d07066d7647c7065a74009b38acb5c2657dab164a5688a8ee2'],
      ['20261229131034','090349c04706ce79568598c15e6b56fb2904b3e278148181a08dc9e1e0ecba37']
    ]);
    for(const {statement,sha256} of receipts) {
      assert.equal(createHash('sha256').update(statement).digest('hex'),sha256);
      query(statement);
    }
    const privacyMigration=join(root,'supabase/migrations/20261229134100_home_game_offer_guest_privacy.sql');
    apply(privacyMigration);
    assert.throws(()=>apply(privacyMigration),/pre-flight failed: hg_waitlist_offer changed/);
    const offerCard = (player,kind='read',input={}) => JSON.parse(caller(player,
      `SELECT hg_waitlist_offer('${seat}','${kind}','${JSON.stringify(input)}')`));
    const game = player => JSON.parse(read(player)).events.find(g=>g.id===seat);
    // Explicit event timezone wins. Null or empty events use the room zone
    // for the published start, check-in deadline, ETA and automated expiry.
    const localStart = zone => Number(query(`SELECT extract(epoch FROM ((scheduled_date+start_time) AT TIME ZONE '${zone}'))::bigint FROM commander_home_games WHERE id='${seat}'`))*1000;
    assert.equal(Date.parse(game(owner).starts),localStart('America/Chicago'));
    query(`UPDATE commander_home_games SET timezone=NULL WHERE id='${seat}'`);
    assert.equal(Date.parse(game(owner).starts),localStart('Pacific/Honolulu'));
    assert.throws(()=>action(stranger,'wait'),/GAME_UNAVAILABLE/);
    assert.throws(()=>action(players[0],'rules'),/HOST_ONLY/);
    assert.throws(()=>caller(players[0],"SELECT hg_due_offers()"),/permission denied/);
    assert.throws(()=>caller(players[0],"SELECT * FROM hg_seat_queue"),/permission denied/);
    // Hold the starting gate until pg_locks independently confirms all
    // 100 sessions have reached it. A slow process launch cannot serialize this race.
    const gate=execFile(tool('psql'),args);
    await new Promise((resolve,reject)=>{
      gate.once('error',reject);
      gate.stdout.once('data',resolve);
      gate.stdin.write("SELECT pg_advisory_lock(6181); SELECT 'ready';\n");
    });
    const contenders = Promise.all(players.slice(0,100).map(player=>new Promise(resolve=>{
      execFile(tool('psql'),[...args,'-c',`SET ROLE authenticated; SET request.jwt.claim.sub='${player}'; SELECT pg_advisory_xact_lock_shared(6181); ${lock(1)}`],
        (error,stdout,stderr)=>resolve({error,stdout,stderr,player}));
    })));
    try {
      query(`DO $$ DECLARE deadline timestamptz:=clock_timestamp()+interval '20 seconds'; BEGIN
        WHILE (SELECT count(*) FROM pg_locks WHERE locktype='advisory' AND objid=6181 AND NOT granted)<100 LOOP
          IF clock_timestamp()>deadline THEN RAISE EXCEPTION '100 clients did not reach the starting gate'; END IF;
          PERFORM pg_sleep(0.02);
        END LOOP;
      END $$`);
    } finally {gate.stdin.end();}
    const race=await contenders;
    const winners = race.filter(r=>!r.error);
    assert.equal(winners.length,1,race.find(r=>r.error)?.stderr);
    assert.equal(race.filter(r=>r.error && r.stderr.includes('SEAT_TAKEN')).length,99);
    const winner=winners[0].player;
    caller(players[100],lock(2));
    const [a,b,c]=players.slice(101);
    const layout={table,shape:'round',dealer:1,accessible:[2]};
    assert.throws(()=>action(a,'layout',layout),/HOST_ONLY/);
    assert.throws(()=>action(owner,'layout',{...layout,accessible:[3]}),/INVALID_LAYOUT/);
    assert.throws(()=>action(owner,'layout',{...layout,rotation:45}),/INVALID_LAYOUT/);
    action(owner,'layout',{...layout,rotation:90});
    assert.deepEqual(game(a).tables[0].layout,{shape:'round',dealer:1,rotation:90,accessible:[2]});
    action(a,'placement',{friends:true,accessible:true});
    assert.deepEqual(JSON.parse(read(a)).placement,{friends:true,accessible:true});
    assert.equal(JSON.parse(read(b)).placement,null);
    const dashboard=(uid,compact=false)=>JSON.parse(caller(uid,`SELECT hg_my_nights(${compact})`));
    const nights=(uid,compact)=>dashboard(uid,compact).events;
    query(`INSERT INTO commander_home_members(group_id,user_id,status,id) VALUES('${group}','${stranger}','pending',gen_random_uuid())`);
    assert.equal(dashboard(stranger).rooms[0].pending,true);
    assert.equal(dashboard(stranger,true).rooms,null);
    assert.deepEqual(dashboard(stranger).invitations,[]);
    assert.equal(dashboard(winner).rooms[0].pending,false);
    assert.deepEqual(nights(stranger),[]);
    assert.throws(()=>query('SET ROLE anon; SELECT hg_my_nights()'),/permission denied/);
    assert.deepEqual(nights(a,true),[]);
    assert.equal(nights(winner,true)[0].spot.seat,1);
    query(`INSERT INTO friendships VALUES('${players[100]}','${winner}','accepted')`);
    assert.equal(nights(winner)[0].friends,1);
    assert.equal(game(winner).tables[0].seats[1].friend,true);
    assert.equal(nights(winner)[0].open,0);
    action(a,'preferred',{seat:1});
    action(a,'wait');action(b,'wait');action(b,'wait');
    action(b,'interest',{enabled:true});action(b,'interest',{enabled:true});
    assert.equal(game(a).myQueue.position,1);
    assert.equal(game(b).myQueue.position,2);
    assert.equal(game(owner).interested,1);
    assert.equal(game(c).queue,null);
    caller(winner,`SELECT rpc_hg_release_seat('${winners[0].stdout.trim()}')`);
    assert.equal(game(a).myQueue.state,'offered');
    assert.equal(game(a).myQueue.seat,1);
    assert.throws(()=>caller(c,lock(1)),/SEAT_OFFER_REQUIRED/);
    assert.throws(()=>action(b,'accept',{offer:game(a).myQueue.offer}),/OFFER_UNAVAILABLE/);
    const oldOffer=game(a).myQueue.offer;
    assert.throws(()=>offerCard(stranger),/GAME_UNAVAILABLE/);
    assert.throws(()=>offerCard(a,'offer'),/HOST_ONLY/);
    assert.equal(offerCard(a).can_manage,false);
    query(`UPDATE commander_home_members SET role='admin' WHERE user_id='${c}'`);
    assert.equal(offerCard(c).can_manage,true);
    query(`UPDATE commander_home_members SET banned_at=now() WHERE user_id='${c}'`);
    assert.throws(()=>offerCard(c),/GAME_UNAVAILABLE/);
    query(`UPDATE commander_home_members SET role='member',banned_at=NULL WHERE user_id='${c}'`);
    assert.deepEqual(offerCard(a).confirmed,[]);
    assert.deepEqual(offerCard(a).waitlist,[]);
    assert.deepEqual(offerCard(a).offers.map(o=>o.id),[oldOffer]);
    assert.deepEqual(offerCard(owner,'offer').offers.map(o=>o.status),['pending','waiting']);
    assert.equal(offerCard(owner,'offer',{user_id:b}).ok,false);
    assert.throws(()=>offerCard(b,'claim',{offer_id:oldOffer}),/OFFER_UNAVAILABLE/);
    assert.equal(offerCard(a,'decline',{offer_id:oldOffer}).ok,true);
    assert.equal(game(b).myQueue.state,'offered');
    assert.throws(()=>offerCard(a,'claim',{offer_id:oldOffer}),/OFFER_UNAVAILABLE/);
    action(a,'wait');
    offerCard(b,'decline',{offer_id:game(b).myQueue.offer});
    action(b,'wait');
    const renewed=game(a).myQueue.offer;
    assert.notEqual(renewed,oldOffer);
    query("UPDATE hg_seat_queue SET offered_until=now()-interval '1 second' WHERE state='offered'");
    assert.equal(offerCard(a,'claim',{offer_id:renewed}).error,'OFFER_EXPIRED');
    assert.equal(game(a).response,'no');
    const offer=game(b).myQueue.offer;
    assert.ok(offer);
    assert.equal(offerCard(b,'claim',{offer_id:offer}).ok,true);
    assert.ok(offerCard(owner).confirmed.some(row=>row.user_id===b));
    query(`UPDATE commander_home_rsvps SET guest_names=ARRAY['Withdrawn'] WHERE game_id='${seat}' AND user_id='${b}'`);
    assert.deepEqual(offerCard(owner).confirmed.find(row=>row.user_id===b).guest_names,[]);
    assert.throws(()=>offerCard(b,'claim',{offer_id:offer}),/OFFER_UNAVAILABLE/);
    assert.throws(()=>action(b,'accept',{offer}),/OFFER_UNAVAILABLE/);
    const reservation=game(b).tables[0].seats.find(s=>s.mine).mine;
    action(owner,'rules',{minutes:5,arrival:10,paused:false});
    assert.throws(()=>action(c,'checkin',{reservation}),/RESERVATION_INACTIVE/);
    action(b,'late',{reservation});
    assert.equal(Date.parse(game(b).tables[0].seats.find(s=>s.mine).late),localStart('Pacific/Honolulu')+25*60000);
    action(b,'checkin',{reservation});
    assert.ok(game(b).tables[0].seats.find(s=>s.mine).arrival);
    action(c,'wait');
    action(owner,'open',{number:2,capacity:4});
    assert.equal(game(c).myQueue.state,'offered');
    assert.throws(()=>action(owner,'open',{number:2,capacity:4}),/TABLE_CHANGED/);
    const second=game(owner).tables[1];
    action(owner,'move',{reservation,table:second.id,seat:4});
    assert.equal(game(b).tables[1].seats[0].seat,4);
    action(owner,'release',{reservation});
    assert.equal(game(b).response,'no');
    action(c,'decline',{offer:game(c).myQueue.offer});
    action(owner,'rules',{minutes:3,arrival:5,paused:true});
    action(c,'wait');
    assert.equal(game(c).myQueue.state,'waiting');
    // Seat two at the first table is occupied. A friend who wants
    // seat four should instead receive adjacent seat one when eligible.
    query(`INSERT INTO friendships VALUES('${c}','${players[100]}','accepted')`);
    action(c,'preferred',{seat:4});
    action(c,'placement',{friends:true});
    action(owner,'promote');
    assert.equal(game(c).myQueue.table,1);
    assert.equal(game(c).myQueue.seat,1);
    action(c,'decline',{offer:game(c).myQueue.offer});
    action(owner,'rules',{minutes:3,arrival:5,paused:true});
    action(c,'wait');
    action(owner,'layout',{...layout,table:second.id,shape:'rectangle',accessible:[3]});
    action(c,'placement',{accessible:true});
    action(owner,'promote');
    assert.equal(game(c).myQueue.seat,3);
    assert.equal(nights(c,true)[0].queue,'offered');
    assert.equal(game(c).myQueue.state,'offered');
    query("UPDATE hg_seat_queue SET offered_until=now()-interval '1 second' WHERE state='offered'");
    assert.equal(JSON.parse(query('SET ROLE service_role; SELECT hg_due_offers()')).ok,true);
    assert.equal(game(c).myQueue.state,'expired');
    // A UTC runner can already be on the next day while Honolulu is
    // still before dinner. Anchor both sides to the actual venue clock.
    const setLocalStart = minutes => query(`UPDATE commander_home_games
      SET scheduled_date=fixture.local_time::date,start_time=fixture.local_time::time
      FROM (SELECT (now()+make_interval(mins=>${minutes})) AT TIME ZONE 'Pacific/Honolulu' AS local_time) fixture
      WHERE id='${seat}'`);
    query("UPDATE commander_home_seat_reservations SET claimed_at=now()-interval '1 hour' WHERE status='reserved'");
    setLocalStart(30);
    assert.equal(JSON.parse(query('SET ROLE service_role; SELECT hg_due_offers()')).ok,true);
    assert.equal(game(players[100]).response,'yes');
    setLocalStart(-120);
    assert.ok(localStart('Pacific/Honolulu') + 5 * 60_000 < Date.now(), 'Arrival deadline must already have elapsed');
    assert.equal(JSON.parse(query('SET ROLE service_role; SELECT hg_due_offers()')).ok,true);
    assert.equal(game(players[100]).response,'no');
    assert.equal(game(players[100]).tables[0].seats.length,0);
    // New ticket actions operate through the same authenticated API, under
    // genuine table, uniqueness, alert and RSVP triggers.
    query(`UPDATE commander_home_games SET scheduled_date=current_date+1,start_time='19:00',allow_guests=true,guest_limit=1 WHERE id='${seat}';
      UPDATE commander_home_groups SET is_private=false;
      UPDATE commander_home_members SET status='pending' WHERE user_id='${pending}';`);
    const [m1,m2,m3,m4,m5]=players.filter(id=>![pending,winner,a,b,c,players[100]].includes(id)).slice(0,5);
    const mineOf = who => game(who).tables.flatMap(t=>t.seats).find(s=>s.mine);
    const policy=(allocation,paused,rolling=false,transfers=true)=>action(owner,'cmd_policy',{allocation,paused,rolling,transfers});
    assert.throws(()=>action(m1,'cmd_policy',{allocation:'approval'}),/HOST_ONLY/);
    policy('fifo',false);
    const one=caller(m1,lock(1)), two=caller(m2,lock(2));
    assert.throws(()=>action(m3,'cmd_eta',{reservation:one,minutes:10}),/RESERVATION_INACTIVE/);
    action(m1,'cmd_eta',{reservation:one,minutes:10});
    action(m1,'cmd_access',{reservation:one,enabled:true});
    assert.ok(mineOf(m1).ticket.eta);
    assert.ok(mineOf(m1).ticket.access);
    assert.equal(game(m2).tables[0].seats[0].ticket,null);
    assert.equal(game(pending).tables[0].seats[0].ticket,null);
    policy('fifo',false,false,false);
    assert.throws(()=>action(m1,'cmd_swap',{reservation:one,table,seat:2}),/SWAP_CHANGED/);
    policy('fifo',false);
    action(m1,'cmd_swap',{reservation:one,table,seat:2});
    const swap=game(m2).exchange.id;
    assert.equal(game(m3).exchange,null);
    assert.equal(game(m2).exchange.incoming,true);
    assert.throws(()=>action(m1,'cmd_accept_swap',{swap}),/SWAP_CHANGED/);
    assert.throws(()=>action(m3,'cmd_accept_swap',{swap}),/SWAP_CHANGED/);
    query('TRUNCATE delivered');
    action(m2,'cmd_accept_swap',{swap});
    assert.equal(query("SELECT count(*) FROM delivered WHERE kind='available'"),'0');
    assert.equal(mineOf(m1).seat,2);
    assert.equal(mineOf(m2).seat,1);
    assert.equal(mineOf(m1).mine,one);
    assert.equal(mineOf(m2).mine,two);
    assert.throws(()=>action(m2,'cmd_accept_swap',{swap}),/SWAP_CHANGED/);
    assert.equal(action(owner,'cmd_challenge',{minutes:30}).changed,2);
    assert.equal(action(owner,'cmd_challenge',{minutes:30}).changed,0);
    action(m1,'cmd_confirm',{reservation:one});
    query("UPDATE public.hg_ticket SET confirm_by=now()-interval '1 minute' WHERE requested IS NOT NULL");
    assert.throws(()=>action(m2,'cmd_confirm',{reservation:two}),/CONFIRMATION_CLOSED/);
    assert.equal(JSON.parse(query('SET ROLE service_role; SELECT hg_due_offers()')).ok,true);
    assert.equal(mineOf(m2),undefined);
    assert.ok(mineOf(m1).ticket.confirmed);
    policy('approval',false);
    assert.throws(()=>caller(m3,lock(1)),/SEAT_OFFER_REQUIRED/);
    action(m3,'wait');
    assert.equal(game(m3).myQueue.state,'waiting');
    const queued=game(owner).queue[0];
    assert.throws(()=>action(m3,'cmd_approve',{queue:queued.id,joined:queued.joined}),/HOST_ONLY/);
    action(owner,'cmd_approve',{queue:queued.id,joined:queued.joined});
    assert.equal(game(m3).myQueue.state,'offered');
    action(m3,'accept',{offer:game(m3).myQueue.offer});
    assert.ok(mineOf(m3));
    policy('draw',true);
    action(m4,'wait'); action(m5,'wait');
    const drawFirst=query("SELECT user_id FROM hg_seat_queue WHERE state='waiting' ORDER BY md5(id::text||game_id::text) LIMIT 1");
    assert.equal(game(m4).myQueue.state,'waiting');
    action(owner,'promote');
    assert.equal(game(drawFirst).myQueue.state,'offered');
    action(m4,'leave'); action(m5,'leave');
    // Priority is deterministic, using completed local games with an
    // actual check-in. The second table has only one open seat here.
    query(`UPDATE commander_home_game_tables SET max_seats=1 WHERE id='${second.id}';
      UPDATE commander_home_games SET status='completed' WHERE id='${event}';
      INSERT INTO commander_home_rsvps(game_id,user_id,response,checked_in_at) VALUES('${event}','${m4}','yes',now())`);
    policy('early',false);
    action(m5,'wait');
    assert.equal(game(m5).myQueue.state,'waiting');
    action(m4,'wait');
    assert.equal(game(m4).myQueue.state,'offered');
    action(m5,'leave'); action(m4,'leave');
    policy('regular',true);
    action(m5,'wait'); action(m4,'wait'); action(owner,'promote');
    assert.equal(game(m4).myQueue.state,'offered');
    action(m5,'leave'); action(m4,'leave');
    policy('rotate',true);
    action(m4,'wait'); action(m5,'wait'); action(owner,'promote');
    assert.equal(game(m5).myQueue.state,'offered');
    action(m4,'leave'); action(m5,'leave');
    query(`UPDATE commander_home_game_tables SET max_seats=4 WHERE id='${second.id}'`);
    policy('fifo',false,true);
    const roster=query(`INSERT INTO commander_home_members(group_id,user_id,status,is_roster_only,display_name) VALUES('${group}',NULL,'approved',true,'Walk In') RETURNING id`);
    assert.throws(()=>action(m1,'cmd_walkin',{member:roster,table:second.id,seat:1}),/HOST_ONLY/);
    action(owner,'cmd_walkin',{member:roster,table:second.id,seat:1});
    assert.equal(game(m1).tables[1].seats[0].name,'Guest');
    // An independent walk-in is not the host's personal plus-one.
    action(owner,'yes'); action(owner,'no');
    assert.equal(game(m1).tables[1].seats[0].name,'Guest');
    assert.throws(()=>query(`INSERT INTO commander_home_seat_reservations(table_id,member_id,guest_name,is_guest,claimed_by_user_id,seat_number,status)
      VALUES('${second.id}','${roster}','Walk In',false,'${owner}',2,'reserved')`),/hg_one_roster_seat_per_event/);
    assert.equal(game(owner).tables[1].seats[0].ticket.guestName,'Walk In');
    assert.throws(()=>action(owner,'cmd_walkin',{member:roster,table:second.id,seat:2}),/PLAYER_UNAVAILABLE/);
    query(`UPDATE commander_home_game_tables SET status='running' WHERE id='${table}';
      UPDATE commander_home_game_tables SET max_seats=1 WHERE id='${second.id}';
      INSERT INTO commander_home_seats(reservation_id,game_id,table_id,seat_number,status,user_id)
       SELECT id,seat_event_id,table_id,seat_number,'seated',user_id FROM commander_home_seat_reservations WHERE table_id='${table}' AND status='reserved';
      UPDATE commander_home_seat_reservations SET status='seated' WHERE table_id='${table}' AND status='reserved';`);
    action(m1,'cmd_break',{reservation:one});
    assert.ok(mineOf(m1).away);
    action(m1,'cmd_return',{reservation:one});
    assert.equal(mineOf(m1).away,null);
    action(m1,'cmd_relief',{reservation:one});
    action(m4,'wait');
    assert.equal(game(m4).myQueue.state,'waiting');
    assert.ok(mineOf(m1).ticket.relief);
    action(owner,'release',{reservation:one});
    const held=game(m4).myQueue;
    assert.equal(held.state,'offered');
    assert.equal(held.seat,2);
    assert.throws(()=>action(owner,'cmd_admit',{offer:held.offer}),/OFFER_UNAVAILABLE/);
    assert.equal(offerCard(m4,'claim',{offer_id:held.offer}).ready,true);
    assert.equal(offerCard(m4).offers[0].status,'ready');
    assert.ok(game(m4).myQueue.ready);
    assert.equal(mineOf(m4),undefined);
    assert.throws(()=>action(m4,'cmd_admit',{offer:held.offer}),/HOST_ONLY/);
    action(owner,'cmd_admit',{offer:held.offer});
    assert.equal(mineOf(m4).status,'seated');
    assert.equal(nights(m4)[0].playing,2);
    action(m4,'cmd_break',{reservation:mineOf(m4).mine});
    assert.equal(nights(m4)[0].playing,1);
    action(m4,'cmd_return',{reservation:mineOf(m4).mine});
    assert.equal(nights(m4)[0].playing,2);
    assert.equal(query(`SELECT count(*) FROM commander_home_seats WHERE user_id='${m4}' AND status='seated'`),'1');
    assert.throws(()=>action(owner,'cmd_admit',{offer:held.offer}),/OFFER_UNAVAILABLE/);
    const extra='dddddddd-aaaa-4111-8111-111111111111';
    query(`INSERT INTO commander_home_games(id,group_id,status,scheduled_date,start_time,max_players,host_id,format)
        VALUES('${extra}','${group}','scheduled',current_date+5,'20:00',5,'${owner}','cash')`);
    const extraId=query(`SELECT id FROM commander_home_game_tables WHERE game_id='${extra}'`);
    const floor=(id,op,args={})=>JSON.parse(caller(id,`SELECT hg_lineup_action('${extra}','${op}','${JSON.stringify(args)}')`));
    const scene=id=>JSON.parse(read(id)).events.find(e=>e.id===extra);
    floor(m1,'yes');floor(m2,'yes');
    const members=scene(owner).unassigned.map(s=>s.member);
    assert.equal(members.length,2);
    assert.equal(scene(m1).unassigned,null);
    assert.throws(()=>floor(m1,'draw_seats',{members}),/HOST_ONLY/);
    assert.throws(()=>floor(owner,'draw_seats',{members:members.slice(1)}),/SEAT_CHANGED/);
    assert.equal(scene(owner).tables[0].seats.length,0);
    assert.equal(floor(owner,'draw_seats',{members}).assigned,2);
    assert.equal(scene(owner).tables[0].seats.length,2);
    assert.equal(scene(owner).unassigned.length,0);
    assert.throws(()=>floor(owner,'draw_seats',{members}),/SEAT_CHANGED/);
    const current=scene(m1).tables[0].seats.find(s=>s.mine);
    floor(m1,'cmd_eta',{reservation:current.mine,minutes:15});
    assert.equal(scene(m2).tables[0].seats.find(s=>s.seat===current.seat).onWay,true);
    floor(m3,'yes');
    const member=scene(owner).unassigned[0].member;
    query(`UPDATE commander_home_game_tables SET status='running' WHERE id='${extraId}'`);
    const free=[1,2,3,4,5].filter(n=>!scene(m3).tables[0].seats.some(s=>s.seat===n));
    assert.throws(()=>floor(m1,'seat_player',{member,table:extraId,seat:free[0]}),/HOST_ONLY/);
    floor(owner,'seat_player',{member,table:extraId,seat:free[0]});
    const reserved=scene(m3).tables[0].seats.find(s=>s.mine);
    assert.equal(reserved.status,'seated');
    assert.ok(reserved.arrival);
    assert.throws(()=>floor(owner,'seat_player',{member,table:extraId,seat:free[1]}),/SEAT_CHANGED/);
    assert.throws(()=>floor(m1,'move',{reservation:reserved.mine,table:extraId,seat:free[1]}),/HOST_ONLY/);
    floor(owner,'move',{reservation:reserved.mine,table:extraId,seat:free[1]});
    assert.equal(scene(m3).tables[0].seats.find(s=>s.mine).seat,free[1]);
    assert.equal(query(`SELECT seat_number FROM commander_home_seats WHERE reservation_id='${reserved.mine}'`),String(free[1]));
    assert.equal(query(`SELECT seat_number FROM commander_home_rsvps WHERE game_id='${extra}' AND user_id='${m3}'`),String(free[1]));
    assert.equal(nights(m3,true)[0].host_id,owner);
    assert.equal(nights(m3).find(e=>e.id===extra).coming,3);
    query("ALTER TABLE commander_home_members ADD COLUMN joined_at timestamptz DEFAULT now()");
    apply(join(root,'supabase/migrations/20261217031110_home_game_private_album.sql'));
    const album=(user,op='list',args={},gid=group)=>JSON.parse(query(
      `SET ROLE service_role; SELECT hg_album('${gid}','${user}','${op}','${JSON.stringify(args)}')`));
    assert.throws(()=>caller(m1,`SELECT hg_album('${group}','${owner}','list')`),/permission denied/);
    assert.throws(()=>caller(m1,'SELECT * FROM hg_album_items'),/permission denied/);
    assert.throws(()=>album(stranger),/MEMBERS_ONLY/);
    const shot={album:'Night',caption:'Felt',consent:true,id:seat,jpeg:'/9j/2Q=='};
    assert.throws(()=>album(m1,'upload',{...shot,consent:false}),/INVALID_UPLOAD/);
    assert.throws(()=>album(m1,'upload',{...shot,jpeg:'PHN2Zz4='}),/check constraint/);
    album(m1,'upload',shot);album(m1,'upload',shot);
    assert.equal(album(m2).photos.length,1);
    assert.equal(album(m2).photos[0].jpeg,undefined);
    assert.equal(album(m2).photos[0].remove,false);
    assert.equal(album(m2,'read',{id:seat}).jpeg,shot.jpeg);
    assert.throws(()=>album(m2,'read',{id:seat},extra),/MEMBERS_ONLY/);
    assert.throws(()=>album(m2,'remove',{id:seat}),/ITEM_UNAVAILABLE/);
    assert.equal(album(m2).anniversaries.length,0);
    album(m1,'anniversary',{enabled:true});
    assert.match(album(m2).anniversaries[0].date,/^\d{2}-\d{2}$/);
    query(`UPDATE commander_home_members SET status='banned' WHERE user_id='${m1}' AND group_id='${group}'`);
    assert.throws(()=>album(m1,'read',{id:seat}),/MEMBERS_ONLY/);
    assert.throws(()=>album(m2,'read',{id:seat}),/ITEM_UNAVAILABLE/);
    query(`UPDATE commander_home_members SET status='approved' WHERE user_id='${m1}' AND group_id='${group}'`);
    assert.equal(album(m1).share,false);
    query(`UPDATE commander_home_groups SET is_active=false WHERE id='${group}'`);
    assert.throws(()=>album(m2,'read',{id:seat}),/MEMBERS_ONLY/);
    query(`UPDATE commander_home_groups SET is_active=true WHERE id='${group}'`);
    album(m1,'remove',{id:seat});
    assert.equal(album(m2).photos.length,0);
    // Fifty independent groups, each with twenty distinct physical seats.
    // Each client writes through both authenticated claim and projection.
    query(`INSERT INTO commander_home_groups(id,owner_id,is_private,is_active,name)
       SELECT md5('room'||n)::uuid,'${owner}',true,true,'Pilot '||n FROM generate_series(1,50) n;
       INSERT INTO commander_home_members(group_id,user_id,status,id)
       SELECT g.id,m.user_id,'approved',gen_random_uuid() FROM commander_home_groups g CROSS JOIN
        (SELECT user_id FROM commander_home_members WHERE group_id='${group}' AND user_id IS NOT NULL AND status='approved' ORDER BY user_id LIMIT 20) m
         WHERE g.name LIKE 'Pilot %';
       INSERT INTO commander_home_games(id,group_id,status,scheduled_date,start_time,max_players,host_id,format)
       SELECT id,id,'scheduled',current_date+1,'20:00',20,owner_id,'cash' FROM commander_home_groups WHERE name LIKE 'Pilot %';
       INSERT INTO commander_home_game_tables(game_id,table_number,max_seats,status,format)
       SELECT id,n,10,'open_for_rsvp','cash' FROM commander_home_groups CROSS JOIN generate_series(1,2) n WHERE name LIKE 'Pilot %';`);
    const ids=query("SELECT DISTINCT user_id FROM commander_home_members WHERE group_id=md5('room1')::uuid ORDER BY user_id").split('\n');
    const rooms=query("SELECT game_id,id FROM commander_home_game_tables WHERE max_seats=10 AND game_id IN (SELECT id FROM commander_home_groups WHERE name LIKE 'Pilot %') ORDER BY game_id,table_number").split('\n');
    assert.equal(rooms.length,100);
    assert.equal(ids.length,20);
    await Promise.all(Array.from({length:50},(_,i)=>new Promise((resolve,reject)=>{
      const [gid]=rooms[i*2].split('|');
      const calls=ids.map((uid,k)=>`SET request.jwt.claim.sub='${uid}'; SELECT rpc_hg_claim_seat('${rooms[i*2+Math.floor(k/10)].split('|')[1]}',${1+k%10},false);`).join('');
      execFile(tool('psql'),[...args,'-c',`SET ROLE authenticated;${calls} SELECT hg_board('${gid}');`],(err,out)=>{
        if(err) return reject(err);
        resolve(JSON.parse(out.trim().split('\n').at(-1)).events[0].tables.reduce((count,t)=>count+t.seats.length,0));
      });
    }))).then(counts=>assert.ok(counts.every(n=>n===20)));
    assert.equal(query("SELECT count(*) FROM commander_home_rsvps WHERE response='yes' AND game_id IN (SELECT id FROM commander_home_groups WHERE name LIKE 'Pilot %')"),'1000');
  } finally { if(started)execFileSync(tool('pg_ctl'),['-D',data,'-m','fast','-w','stop'],{stdio:'ignore'});rmSync(scratch,{recursive:true}); }
});

test('club dashboard and public social link use the home game lineup', () => {
  const dashboard = readFileSync('src/components/social/ClubPageDashboard.jsx', 'utf8');
  assert.ok(dashboard.includes("const homeGroup = page.page_type === 'home_game' || page.linked_entity_type === 'home_group'"));
  assert.match(dashboard, /homeGroup && page\.linked_entity_id && userId && \(\s*<HomeGameLineup groupId=\{page\.linked_entity_id\} userId=\{userId\}/);
  assert.ok(dashboard.includes('/hub/social-pages/${encodeURIComponent(page.slug || page.id)}'));
  assert.ok(readFileSync('pages/hub/social-pages/[pageId].js', 'utf8').includes('/hub/home-games/${encodeURIComponent(data.slug)}'));
  assert.ok(readFileSync('pages/hub/home-games/[slug].js', 'utf8').includes('<HomeGameLineup'));
});


test('seat commands remain connected to the authenticated ticket and host controls', () => {
  const lineup=readFileSync(join(root,'src/components/home-games/HomeGameLineup.jsx'),'utf8');
  const controls=readFileSync(join(root,'src/components/home-games/GameNightControls.jsx'),'utf8');
  const sql=readFileSync(join(root,'supabase/migrations/20261217000600_home_game_command_mode.sql'),'utf8');
  assert.match(lineup,/enabled && <fieldset disabled=\{busy\}[^]*?host && <HostTools[^]*?<PlayerTicket/);
  assert.match(lineup,/window\.addEventListener\('offline',offline\)/);
  assert.match(lineup,/window\.removeEventListener\('offline',offline\)/);
  assert.match(lineup,/supabase\.rpc\('hg_lineup_action',\{p_game:game.id,p_action:action,p_input:input\}\)/);
  for(const cmd of ['eta','access','swap','accept_swap','decline_swap','confirm','break','return','relief','clear_relief','admit','approve','challenge','policy','walkin']) {
    assert.ok((lineup+controls).includes("'cmd_"+cmd+"'"),cmd+' client action');
    assert.ok(sql.includes("'"+cmd+"'"),cmd+' database transition');
  }
  for(const mode of ['fifo','approval','draw','regular','early','rotate']) {
    assert.match(controls,new RegExp('\\n  '+mode+': '));
    assert.ok(sql.includes("'"+mode+"'"));
  }
  assert.ok(controls.includes('&mode=tv'));
});

test('member album enforces session ownership and strips original photo metadata',async()=>{
  const {createRequire}=await import('node:module');
  const require=createRequire(join(root,'package.json'));
  const ts=require('typescript');
  const sharp=require('sharp');
  const {serviceRoleKeyDoubleFor}=await import('./helpers/service-role-key-double.mjs');
  const validation=await import('../src/lib/security/uploadValidation.mjs');
  const code=ts.transpileModule(readFileSync(join(root,'pages/api/home-games/album.js'),'utf8'),{
    compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}
  }).outputText;
  let allowed=true;
  const calls=[];
  const rpc=async(name,input)=>{
    assert.equal(name,'hg_album');
    calls.push(input);
    return allowed ? {data:{ok:true}} : {error:{message:'MEMBERS_ONLY'}};
  };
  const mocks={
    '../../../src/lib/serverAuth':{getServerUserWithFallback:async()=>({user:{id:pending}})},
    '../../../src/lib/supabaseServerClient':{createClient:()=>({rpc})},
    '../../../src/lib/server/serviceRoleKey':serviceRoleKeyDoubleFor(()=>({})),
    '../../../src/lib/apiRateLimit':{applyRateLimit:()=>true,LIMITS:{}},
    '../../../src/lib/home-games/memberPrivacy.mjs':await import('../src/lib/home-games/memberPrivacy.mjs'),
    '../../../src/lib/security/uploadValidation.mjs':validation,sharp
  };
  const api={};
  new Function('require','exports',code)(key=>mocks[key],api);
  const request=async(body,headers={authorization:'Bearer fixture'})=>{
    const res={setHeader(k,v){this[k]=v;},status(n){this.code=n;return this;},json(data){this.data=data;}};
    await api.default({method:'POST',body:{group,actor:owner,...body},headers},res);
    assert.equal(res['Cache-Control'],'private, no-store');
    return res.code;
  };
  assert.equal(await request({action:'list'},{}),401);
  const input=await sharp({create:{width:1400,height:700,channels:3,background:'#125092'}})
    .withExif({IFD0:{ImageDescription:'Private Marker'}}).jpeg().toBuffer();
  assert.ok((await sharp(input).metadata()).exif);
  const upload={action:'upload',id:owner,album:'Test',caption:'Felt',consent:true,image:input.toString('base64')};
  assert.equal(await request({...upload,consent:false}),400);
  assert.equal(await request({...upload,caption:'123 Main Street'}),400);
  assert.equal(await request({...upload,album:'41.7638,-87.7192'}),400);
  assert.equal(calls.length,0);
  assert.equal(await request({...upload,image:'data:image/svg+xml;base64,PHN2Zz4='}),422);
  assert.equal(await request(upload),200);
  const saved=calls.at(-1);
  assert.equal(saved.p_actor,pending);
  assert.equal(saved.p_action,'upload');
  assert.equal(saved.p_data.image,undefined);
  const metadata=await sharp(Buffer.from(saved.p_data.jpeg,'base64')).metadata();
  assert.equal(metadata.exif,undefined);
  assert.equal(metadata.width,960);
  assert.equal(metadata.format,'jpeg');
  allowed=false;
  assert.equal(await request(upload),403);
  assert.equal(calls.at(-1).p_action,'inspect');
  assert.equal(await request({action:'read',id:owner}),403);
});
