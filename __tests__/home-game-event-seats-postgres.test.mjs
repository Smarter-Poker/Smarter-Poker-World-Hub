import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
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
    execFileSync(tool('pg_ctl'), ['-D',data,'-l',join(scratch,'postgres.log'),'-o',`-F -p ${port} -c listen_addresses=127.0.0.1 -c unix_socket_directories=''`,'-w','start'], {stdio:'ignore',env:postgresEnv()}); started=true;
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
  } finally { if(started)execFileSync(tool('pg_ctl'),['-D',data,'-m','fast','-w','stop'],{stdio:'ignore'});rmSync(scratch,{recursive:true}); }
});

test('club dashboard and public social link use the home game lineup', () => {
  const dashboard = readFileSync('src/components/social/ClubPageDashboard.jsx', 'utf8');
  assert.match(dashboard, /page\.page_type === 'home_game' && page\.linked_entity_id && userId && \(\s*<HomeGameLineup groupId=\{page\.linked_entity_id\} userId=\{userId\}/);
  assert.ok(dashboard.includes('/hub/social-pages/${encodeURIComponent(page.slug || page.id)}'));
  assert.ok(readFileSync('pages/hub/social-pages/[pageId].js', 'utf8').includes('/hub/home-games/${data.slug}'));
  assert.ok(readFileSync('pages/hub/home-games/[slug].js', 'utf8').includes('<HomeGameLineup'));
});
