// Disposable PostgreSQL 17 with the Home Games seat schema, built the same way
// as __tests__/home-game-event-seats-postgres.test.mjs: the production
// preimages from the schema snapshot, then every seat migration in order.
//
// WHY a helper (2026-12-17). The seat suite builds its schema inline, between
// assertions, so a second suite could only copy 200 lines. This replays the
// same DDL (and none of that suite's fixture rows) so reliability suites can
// exercise the installed functions without weakening or forking that suite.
// It differs in one deliberate way: `realtime.send` RECORDS every broadcast
// into public.test_realtime_log instead of discarding it, so a test can prove
// which actions reach other screens.
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import net from 'node:net';
import { join, resolve } from 'node:path';
import { scratchRoot, postgresEnv } from './postgres-scratch.mjs';

export const root = resolve(import.meta.dirname, '..', '..');
const migrations = name => join(root, 'supabase/migrations', name + '.sql');
const sqlFile = name => readFileSync(migrations(name), 'utf8');
export const snapshot = readFileSync(migrations('ZZZZ_snapshot_home_games_schema'), 'utf8');

export function tool(name) {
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

function definition(src, name) {
  const index = src.indexOf('CREATE OR REPLACE FUNCTION public.' + name + '(');
  if (index < 0) throw new Error('definition not found: ' + name);
  return src.slice(index).split('$function$').slice(0, 2).join('$function$') + '$function$;';
}

/** Starts a server, builds the seat schema and returns query helpers. */
export async function startSeatDatabase({ maxConnections = 125 } = {}) {
  const base = scratchRoot('HOME_GAMES_OWNER_POSTGRES_ROOT');
  if (!base || !existsSync(base) || !tool('initdb') || !tool('pg_ctl') || !tool('psql')) {
    throw new Error('Required PostgreSQL tools/root must exist; no skipped proof');
  }
  if (!/\b17\./.test(execFileSync(tool('postgres'), ['--version'], { encoding: 'utf8' }))) throw new Error('PostgreSQL 17 required');
  const scratch = mkdtempSync(join(base, 'run-'));
  const data = join(scratch, 'data');
  const port = await portNumber();
  const args = ['-h', '127.0.0.1', '-p', String(port), '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose', '-Atq'];
  const query = sql => execFileSync(tool('psql'), [...args, '-c', sql], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 << 20 }).trim();
  const apply = file => execFileSync(tool('psql'), [...args, '-f', file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const caller = (id, sql) => query(`SET ROLE authenticated; SET request.jwt.claim.sub='${id}'; ${sql}`);
  /** Asynchronous psql: resolves {error, stdout, stderr}. Used for real parallel sessions. */
  const session = sql => new Promise(done => {
    execFile(tool('psql'), [...args, '-c', sql], { maxBuffer: 64 << 20 }, (error, stdout, stderr) => done({ error, stdout, stderr }));
  });
  let started = false;
  const stop = () => {
    try { if (started) execFileSync(tool('pg_ctl'), ['-D', data, '-m', 'fast', '-w', 'stop'], { stdio: 'ignore' }); }
    finally { rmSync(scratch, { recursive: true, force: true }); }
  };
  try {
    execFileSync(tool('initdb'), ['-D', data, '-U', 'postgres', '-A', 'trust', '--no-locale', '--encoding=UTF8'], { stdio: 'ignore' });
    execFileSync(tool('pg_ctl'), ['-D', data, '-l', join(scratch, 'postgres.log'), '-o',
      `-F -p ${port} -c max_connections=${maxConnections} -c listen_addresses=127.0.0.1 -c unix_socket_directories=''`, '-w', 'start'],
    { stdio: 'ignore', env: postgresEnv() });
    started = true;
    buildSchema({ query, apply });
  } catch (error) {
    stop();
    throw error;
  }
  return { query, apply, caller, session, stop, args, sqlFile, definition, snapshot, root };
}

function buildSchema({ query, apply }) {
  const original = snapshot.match(/CREATE OR REPLACE FUNCTION public\.rpc_hg_list_tables_and_reservations\(p_game_id uuid\)[\s\S]*?\$function\$[\s\S]*?\$function\$/)[0] + ';';
  query(`CREATE ROLE authenticated NOLOGIN; CREATE ROLE anon NOLOGIN;
    CREATE SCHEMA auth; CREATE SCHEMA realtime; CREATE SCHEMA extensions;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    -- Recording broadcast: one row per realtime.send call, with its transaction.
    CREATE TABLE public.test_realtime_log(id bigserial PRIMARY KEY,payload jsonb,event text,topic text,private boolean,
      txid bigint DEFAULT txid_current(),actor uuid DEFAULT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid);
    CREATE FUNCTION realtime.send(p jsonb,e text,t text,priv boolean) RETURNS void LANGUAGE sql SECURITY DEFINER
      AS $$INSERT INTO public.test_realtime_log(payload,event,topic,private) VALUES(p,e,t,priv)$$;
    GRANT USAGE ON SCHEMA realtime TO authenticated, anon;
    CREATE FUNCTION fn_hg_caller_display_name(uuid) RETURNS text LANGUAGE sql AS $$SELECT 'Player '||left($1::text,4)$$;
    CREATE TABLE commander_home_members(group_id uuid,user_id uuid,status text);
    CREATE TABLE commander_home_groups(id uuid,owner_id uuid,is_private boolean,is_active boolean);
    CREATE TABLE commander_home_games(id uuid,group_id uuid,status text,title text,scheduled_date date,start_time time,allow_guests boolean,guest_limit int);
    CREATE TABLE social_pages(id int,linked_entity_id text,linked_entity_type text,is_public boolean);
    CREATE TABLE social_page_followers(page_id int,user_id uuid,status text);
    CREATE TABLE commander_home_game_tables(id int,game_id uuid,table_number int,max_seats int,status text);
    CREATE TABLE commander_home_seat_reservations(id uuid DEFAULT gen_random_uuid(),table_id int,user_id uuid,
      seat_number int,status text,is_guest boolean DEFAULT false);
    CREATE UNIQUE INDEX seat_lock ON commander_home_seat_reservations(table_id,seat_number) WHERE status IN ('seated','reserved');
    ${original}`);
  apply(migrations('20261216182800_home_game_event_seats'));
  apply(migrations('20261216182801_home_game_follower_board'));
  query(`ALTER TABLE commander_home_games ADD COLUMN format text, ADD COLUMN max_players int,
    ADD COLUMN game_type text, ADD COLUMN stakes text, ADD COLUMN host_id uuid, ADD COLUMN buyin_min int, ADD COLUMN buyin_max int;
    ALTER TABLE commander_home_game_tables ADD COLUMN format text, ADD COLUMN game_type text,
    ADD COLUMN stakes text, ADD COLUMN created_by uuid, ADD COLUMN buyin_min int, ADD COLUMN buyin_max int, ADD COLUMN is_default boolean;`);
  apply(migrations('20261216183730_home_game_first_cash_table'));
  query(`CREATE TABLE commander_home_rsvps(game_id uuid,user_id uuid,response text,seat_number int);
    CREATE TABLE commander_home_seats(reservation_id uuid);
    ALTER TABLE commander_home_seat_reservations ADD COLUMN claimed_by_user_id uuid, ADD COLUMN released_at timestamptz;`);
  apply(migrations('20261216184330_home_game_seat_rsvp_consistency'));
  const patch = migrations('20261216192900_home_game_seat_rsvp_timestamps');
  const src = readFileSync(patch, 'utf8');
  const rpc = (source, name) => source.slice(source.indexOf('CREATE OR REPLACE FUNCTION public.rpc_hg_' + name + '(')).split('$function$').slice(0, 2).join('$function$') + '$function$;';
  query(`ALTER TABLE commander_home_rsvps ADD COLUMN updated_at timestamptz DEFAULT now();
    ALTER TABLE commander_home_seat_reservations ADD COLUMN member_id uuid, ADD COLUMN created_at timestamptz DEFAULT now(), ADD COLUMN updated_at timestamptz;
    ALTER TABLE commander_home_seats ADD COLUMN seat_number int, ADD COLUMN updated_at timestamptz;
    CREATE FUNCTION fn_touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN NEW.updated_at:=now(); RETURN NEW; END$$;
    CREATE FUNCTION guard_stamp() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN
      IF NEW.updated_at IS DISTINCT FROM OLD.updated_at THEN RAISE EXCEPTION 'SYSTEM_ONLY_FIELD'; END IF;
      RETURN NEW;
    END$$;
    CREATE TRIGGER trg_enforce_home_rsvp_field_permissions BEFORE UPDATE ON commander_home_rsvps FOR EACH ROW EXECUTE FUNCTION guard_stamp();
    ${rpc(snapshot, 'release_seat')}
    ${rpc(snapshot, 'claim_seat')}
    ${rpc(src, 'change_seat').replace('SET seat_number = v_updated.seat_number', 'SET seat_number = v_updated.seat_number,\n           updated_at  = now()')}
    ${rpc(src, 'host_claim_for_member').replace('responded_at = now();', 'responded_at = now(), updated_at = now();')}`);
  apply(patch);
  query(`CREATE SCHEMA smarter_private;
    ALTER TABLE commander_home_members ADD COLUMN id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      ADD COLUMN notifications_enabled boolean DEFAULT true, ADD COLUMN notify_announcements boolean DEFAULT true;
    CREATE TABLE profiles(id uuid PRIMARY KEY,display_name text,phone text,phone_verified boolean);
    CREATE TABLE notification_preferences(user_id uuid,mute_all boolean,sms_enabled boolean);
    CREATE TABLE user_notification_preferences(user_id uuid,home_game_announcements boolean);
    CREATE TABLE newsletter_subscribers(email text,is_active boolean,unsubscribed_at timestamptz);`);
  apply(migrations('20261216201500_home_game_personal_text_permissions'));
  apply(migrations('20261216201501_home_game_personal_text_access'));
  query('CREATE ROLE service_role NOLOGIN BYPASSRLS; GRANT ALL ON public.home_host_text_permissions TO service_role');
  apply(migrations('20261216202500_home_game_text_deny_service'));
  query(`CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$SELECT current_user::text$$;
    ALTER TABLE profiles ADD COLUMN avatar_url text;
    ALTER TABLE commander_home_groups ADD PRIMARY KEY(id), ADD COLUMN timezone text DEFAULT 'America/New_York';
    ALTER TABLE commander_home_games ADD PRIMARY KEY(id), ADD COLUMN timezone text,
      ADD COLUMN cancelled_at timestamptz, ADD COLUMN rsvps_closed boolean DEFAULT false, ADD COLUMN rsvp_closes_at timestamptz;
    ALTER TABLE commander_home_game_tables ALTER COLUMN id TYPE uuid USING md5(id::text)::uuid,
      ALTER COLUMN id SET DEFAULT gen_random_uuid(), ADD COLUMN name text;
    ALTER TABLE commander_home_seat_reservations ALTER COLUMN table_id TYPE uuid USING md5(table_id::text)::uuid,
      ADD COLUMN claimed_at timestamptz DEFAULT now();
    ALTER TABLE commander_home_rsvps ADD COLUMN id uuid DEFAULT gen_random_uuid(), ADD COLUMN bringing_guests int DEFAULT 0,
      ADD COLUMN is_confirmed boolean DEFAULT false, ADD COLUMN responded_at timestamptz DEFAULT now(),
      ADD COLUMN checked_in_at timestamptz, ADD COLUMN checked_in_by uuid, ADD UNIQUE(game_id,user_id);
    CREATE FUNCTION fn_home_is_group_staff(uuid,uuid) RETURNS boolean LANGUAGE sql AS $$SELECT false$$;
    ${definition(snapshot, 'promote_home_game_waitlist')}
    ${definition(snapshot, 'rpc_hg_create_table')}
    ${definition(sqlFile('20260906221000_home_games_membership_and_rsvp_gate'), 'fn_hg_enforce_rsvp_capacity')}
    ${definition(sqlFile('20260420192620_phase41_bughunt_deadline_trigger_exempt_materialization'), 'fn_enforce_seat_reservation_deadline')}
    CREATE TRIGGER trg_hg_enforce_rsvp_capacity BEFORE INSERT OR UPDATE OF response,bringing_guests ON commander_home_rsvps
      FOR EACH ROW EXECUTE FUNCTION fn_hg_enforce_rsvp_capacity();
    CREATE TRIGGER trg_enforce_seat_reservation_deadline BEFORE INSERT OR UPDATE ON commander_home_seat_reservations
      FOR EACH ROW EXECUTE FUNCTION fn_enforce_seat_reservation_deadline();`);
  apply(migrations('20261216211200_home_game_seat_queue'));
  apply(migrations('20261216211201_home_game_lineup_projection'));
  apply(migrations('20261216212400_home_game_seat_timezone'));
  const alertBase = sqlFile('20261216213000_home_game_alerts');
  const alerts = alertBase.slice(alertBase.indexOf('CREATE FUNCTION smarter_private.hg_event_alert()'), alertBase.indexOf('REVOKE ALL ON FUNCTION smarter_private.hg_event_alert()'));
  query(`ALTER TABLE commander_home_seat_reservations ADD PRIMARY KEY(id), ADD COLUMN guest_name text, ADD COLUMN seated_at timestamptz;
    ALTER TABLE commander_home_seats ADD COLUMN user_id uuid, ADD COLUMN game_id uuid, ADD COLUMN table_id uuid,
      ADD COLUMN status text, ADD COLUMN seated_at timestamptz, ADD COLUMN player_name text, ADD COLUMN away_since timestamptz;
    ALTER TABLE commander_home_members ADD COLUMN display_name text, ADD COLUMN is_roster_only boolean DEFAULT false, ADD COLUMN banned_at timestamptz;
    CREATE TABLE delivered(kind text,recipient uuid);
    CREATE FUNCTION smarter_private.hg_deliver_alert(g uuid,e uuid,k text,a text,t text,b text,o text,
     recipient uuid DEFAULT NULL,tbl uuid DEFAULT NULL,sender uuid DEFAULT NULL,push boolean DEFAULT true,expiry timestamptz DEFAULT NULL)
     RETURNS jsonb LANGUAGE plpgsql AS $$BEGIN INSERT INTO delivered VALUES(k,recipient); RETURN '{}'::jsonb; END$$;
    ${alerts}
    CREATE TRIGGER hg_reservation_alert AFTER INSERT OR UPDATE OF status,seat_number,table_id,late_until ON commander_home_seat_reservations
      FOR EACH ROW EXECUTE FUNCTION smarter_private.hg_event_alert();`);
  apply(migrations('20261217000600_home_game_command_mode'));
  apply(migrations('20261217000601_home_game_ticket_board'));
  query(`CREATE TABLE friendships(user_id uuid,friend_id uuid,status text);
    ALTER TABLE commander_home_groups ADD COLUMN name text, ADD COLUMN club_code text;
    ALTER TABLE commander_home_games ADD COLUMN end_time time;`);
  apply(migrations('20261217021100_home_game_physical_layout'));
  apply(migrations('20261217021101_home_game_my_nights'));
  apply(migrations('20261217031100_home_game_floor'));
  query(`ALTER TABLE commander_home_members ADD COLUMN role text DEFAULT 'member',ADD COLUMN joined_at timestamptz DEFAULT now();
    -- Production unique indexes the snapshot predates (read 2026-12-17).
    CREATE UNIQUE INDEX commander_home_seat_reservations_user_table_active ON commander_home_seat_reservations(table_id,user_id)
      WHERE status IN ('reserved','seated') AND user_id IS NOT NULL AND is_guest = false;
    CREATE UNIQUE INDEX commander_home_seat_reservations_one_guest_per_user_per_table ON commander_home_seat_reservations(table_id,claimed_by_user_id)
      WHERE is_guest = true AND status IN ('reserved','seated');
    -- Production grants (read 2026-12-17): signed-in callers only.
    REVOKE ALL ON FUNCTION public.rpc_hg_claim_seat(uuid,integer,boolean) FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION public.rpc_hg_claim_seat(uuid,integer,boolean) TO authenticated, service_role;
    REVOKE ALL ON FUNCTION public.hg_lineup_action(uuid,text,jsonb) FROM PUBLIC, anon, service_role;
    GRANT EXECUTE ON FUNCTION public.hg_lineup_action(uuid,text,jsonb) TO authenticated;`);
}

/** Adds the game desk (hg_game_desk) on top of the seat schema, stubbing only its unrelated planner/night prerequisites. */
export function addGameDesk({ query, apply }) {
  query(`ALTER TABLE commander_home_members ADD COLUMN last_attended timestamptz, ADD COLUMN games_attended int DEFAULT 0;
    ALTER TABLE commander_home_games ADD COLUMN min_players int DEFAULT 2;
    ALTER TABLE commander_home_groups ADD COLUMN created_at timestamptz DEFAULT now(), ADD COLUMN city text, ADD COLUMN state text;
    CREATE TABLE IF NOT EXISTS hg_alert_log(notification_id uuid,created_at timestamptz);
    CREATE TABLE IF NOT EXISTS notifications(id uuid,user_id uuid);
    CREATE TABLE IF NOT EXISTS push_outbox(id uuid,related_entity_id uuid,recipient_user_id uuid,created_at timestamptz,status text);
    ALTER TABLE commander_home_game_tables ADD COLUMN started_at timestamptz, ADD COLUMN ended_at timestamptz;
    CREATE FUNCTION hg_night(uuid,text,jsonb) RETURNS jsonb LANGUAGE sql AS $$ SELECT jsonb_build_object('success',$2='post') $$;
    CREATE FUNCTION hg_plan_ops() RETURNS jsonb LANGUAGE sql AS $$ SELECT '{}'::jsonb $$;`);
  apply(migrations('20261217021200_home_game_desk'));
  apply(migrations('20261217021201_home_game_desk_api'));
}

/** Adds the host break clock and night lifecycle (hg_continuity, hg_lifecycle) and the production rpc_hg_start_table. Requires addGameDesk. */
export function addNightControls({ query, apply }) {
  query(`CREATE TABLE IF NOT EXISTS hg_plans(game_id uuid);
    CREATE TABLE IF NOT EXISTS commander_home_audit_log(group_id uuid,actor_id uuid,target_type text,target_id uuid,action text,metadata jsonb);
    ${definition(snapshot, 'rpc_hg_start_table')}
    REVOKE ALL ON FUNCTION public.rpc_hg_start_table(uuid) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION public.rpc_hg_start_table(uuid) TO authenticated;`);
  apply(migrations('20261217031302_home_game_continuity'));
}

/**
 * Adds the remaining production senders on topic hg-board-<group>: the album
 * triggers (their migration) and hg_access_change, created from the trust
 * migration's own text because its other prerequisites are out of scope here.
 * The board-signal migration verifies every one against its production md5.
 */
export function addBoardSenders({ query, apply }) {
  apply(migrations('20261217031110_home_game_private_album'));
  const trust = sqlFile('20261217031301_home_game_trust');
  const start = trust.indexOf('CREATE FUNCTION public.hg_access_change()');
  const end = trust.indexOf('CREATE FUNCTION public.hg_filled()');
  query(`CREATE TABLE IF NOT EXISTS hg_member_changes(group_id uuid,member_id uuid,state text,at timestamptz DEFAULT now());
    ${trust.slice(start, end)}`);
}
