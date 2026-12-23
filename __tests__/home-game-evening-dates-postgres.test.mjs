// "Today" in a Home Game is today where the game is played. The database runs
// in UTC, so CURRENT_DATE is already tomorrow from 6 PM Central. This runs
// production's own function bodies (schema snapshot plus the October address
// repair) on PostgreSQL 17 with the server clock pinned to that evening, shows
// the defect, applies the migration and shows it gone. It also proves the
// Audience count, the co-host live alert and clearing a starting stack.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import net from 'node:net';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { scratchRoot, postgresEnv } from './helpers/postgres-scratch.mjs';

const root = resolve(import.meta.dirname, '..');
const dir = join(root, 'supabase/migrations');
const file = (end) => join(dir, readdirSync(dir).find((f) => f.endsWith(end)));
const snapshot = readFileSync(join(dir, 'ZZZZ_snapshot_home_games_schema.sql'), 'utf8');
function live(name) {
  const at = snapshot.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  assert.ok(at >= 0, `${name} is in the snapshot`);
  const open = snapshot.indexOf('AS $function$', at) + 'AS $function$'.length;
  return `${snapshot.slice(at, snapshot.indexOf('$function$', open) + '$function$'.length)};`;
}
const tool = (name) => [process.env.PG17_BINDIR && join(process.env.PG17_BINDIR, name),
  join('/opt/homebrew/opt/postgresql@17/bin', name), join('/usr/lib/postgresql/17/bin', name)].filter(Boolean).find(existsSync);
const faketime = [process.env.FAKETIME_LIB, '/usr/lib/x86_64-linux-gnu/faketime/libfaketime.so.1',
  '/usr/lib/aarch64-linux-gnu/faketime/libfaketime.so.1', '/usr/local/lib/faketime/libfaketime.so.1'].filter(Boolean).find(existsSync);
async function freePort() {
  const server = net.createServer();
  await new Promise((done, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', done); });
  const { port } = server.address();
  await new Promise((done) => server.close(done));
  return port;
}
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const HOST = id(1), COHOST = id(2), ANA = id(3), STRANGER = id(4), GROUP = id(101);
const READERS = ['rpc_hg_create_tournament', 'rpc_hg_update_tournament', 'rpc_hg_list_tournaments', 'rpc_hg_list_public_tournaments', 'get_user_home_games_calendar'];

const SCHEMA = `
CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE SCHEMA auth; CREATE SCHEMA extensions; CREATE SCHEMA smarter_private;
GRANT USAGE ON SCHEMA auth, public, extensions TO anon, authenticated, service_role;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
CREATE TABLE public.profiles(id uuid PRIMARY KEY, display_name text, avatar_url text);
CREATE TABLE public.social_pages(slug text, linked_entity_type text, linked_entity_id text);
CREATE TABLE public.commander_home_groups(id uuid PRIMARY KEY, name text, owner_id uuid, is_private boolean DEFAULT false, is_active boolean DEFAULT true, timezone text NOT NULL DEFAULT 'America/Chicago');
CREATE TABLE public.commander_home_members(group_id uuid, user_id uuid, role text DEFAULT 'member', status text DEFAULT 'approved');
CREATE TABLE public.commander_home_group_follows(group_id uuid, user_id uuid);
CREATE TABLE public.commander_home_games(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), group_id uuid, host_id uuid, title text, description text, format text, game_type text,
 stakes text, buyin_min int, buyin_max int, starting_stack int, structure text, scheduled_date date, start_time time, end_time time, max_players int, status text DEFAULT 'scheduled',
 address text, address_visible_to text, neighborhood text, notes_for_attendees text, cover_photo_url text, timezone text, rsvp_yes int DEFAULT 0, rsvp_maybe int DEFAULT 0, waitlist_count int DEFAULT 0,
 cancelled_at timestamptz, cancellation_reason text, created_at timestamptz DEFAULT now(), updated_at timestamptz,
 CONSTRAINT commander_home_games_address_visible_to_check CHECK (address_visible_to IS NULL OR address_visible_to = ANY (ARRAY['all'::text,'rsvp'::text,'approved'::text])));
CREATE TABLE public.commander_home_rsvps(game_id uuid, user_id uuid, response text, checked_in_at timestamptz);
CREATE TABLE public.commander_home_audit_log(group_id uuid, actor_id uuid, target_type text, target_id uuid, action text, metadata jsonb);
CREATE TABLE public.poker_near_me_favorites(user_id uuid, venue_id text, created_at timestamptz DEFAULT now());
CREATE TABLE public.sent(sender uuid);
CREATE FUNCTION smarter_private.hg_deliver_alert(g uuid,event_id uuid,kind text,audience text,title_ text,body_ text,operation_ text,target_user uuid,target_table uuid,sender_ uuid)
 RETURNS jsonb LANGUAGE sql AS $$INSERT INTO public.sent VALUES(sender_) RETURNING '{"success":true}'::jsonb$$;
CREATE FUNCTION public.hg_live_alert(p_group_id uuid,p_session_id uuid) RETURNS jsonb LANGUAGE sql AS $$SELECT '{}'::jsonb$$;
${live('fn_home_is_group_staff')}
-- As installed by Club Arena migration 20261211034150 (newer than the snapshot).
CREATE FUNCTION public.fn_home_caller_is_group_staff(p_group_id uuid) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER
 SET search_path TO 'public','pg_temp' AS $$BEGIN RETURN public.fn_home_is_group_staff(auth.uid(), p_group_id); END$$;
${live('fn_hg_validate_game_scheduled_date')}
${READERS.map(live).join('\n')}
${READERS.map((n) => `REVOKE ALL ON FUNCTION public.${n} FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.${n} TO authenticated, service_role;`).join('\n')}
CREATE TRIGGER validate_date BEFORE INSERT ON public.commander_home_games FOR EACH ROW EXECUTE FUNCTION public.fn_hg_validate_game_scheduled_date();
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO authenticated, service_role;
INSERT INTO public.profiles VALUES('${HOST}','Host'),('${COHOST}','Co Host'),('${ANA}','Ana'),('${STRANGER}','Stranger');
INSERT INTO public.commander_home_groups(id,name,owner_id) VALUES('${GROUP}','Friday Game','${HOST}');
INSERT INTO public.commander_home_members VALUES('${GROUP}','${HOST}','owner','approved'),('${GROUP}','${COHOST}','admin','approved'),('${GROUP}','${ANA}','member','approved');
INSERT INTO public.poker_near_me_favorites VALUES('${ANA}','${GROUP}'),('${STRANGER}','${GROUP}'),('${ANA}','some-other-venue');`;

// Two evenings when UTC is already tomorrow (standard and daylight time), and
// an afternoon when it is not. `tonight` is the date on the wall in Chicago.
for (const [clock, tonight, evening] of [
  ['2027-01-09 03:00:00', '2027-01-08', true],
  ['2027-07-10 02:30:00', '2027-07-09', true],
  ['2027-01-08 20:00:00', '2027-01-08', false],
]) test(`tonight's Home Game stays tonight at ${clock} UTC`, { timeout: 120000 }, async (t) => {
  assert.ok(tool('initdb'), 'PostgreSQL 17 is required');
  assert.ok(faketime, 'libfaketime is required to pin the server clock (apt install libfaketime, or set FAKETIME_LIB)');
  const scratch = mkdtempSync(join(scratchRoot(), 'hg-evening-'));
  const port = await freePort();
  const env = postgresEnv();
  const data = join(scratch, 'data');
  t.after(() => {
    try { execFileSync(tool('pg_ctl'), ['-D', data, '-m', 'immediate', 'stop'], { env, stdio: 'pipe' }); } finally { rmSync(scratch, { recursive: true, force: true }); }
  });
  execFileSync(tool('initdb'), ['-D', data, '-U', 'postgres', '-A', 'trust', '--no-locale', '-E', 'UTF8'], { env, stdio: 'pipe' });
  execFileSync(tool('pg_ctl'), ['-D', data, '-w', '-l', join(scratch, 'log'), '-o', `-F -p ${port} -c listen_addresses=127.0.0.1 -c unix_socket_directories='' -c timezone=UTC`, 'start'],
    { env: { ...env, TZ: 'UTC', LD_PRELOAD: faketime, FAKETIME: `@${clock}` }, stdio: 'ignore' });
  const psql = (input) => execFileSync(tool('psql'), ['-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-h', '127.0.0.1', '-p', String(port), '-U', 'postgres'], { env, input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
  const as = (user, sql, role = 'authenticated') => psql(`BEGIN; SELECT set_config('request.jwt.claim.sub','${user}',true) \\g /dev/null
SET LOCAL ROLE ${role}; ${sql}; COMMIT;`);
  const refused = (fn, message) => assert.throws(fn, (e) => { assert.match(String(e.stderr), message); return true; });
  const create = (date, name = 'Tonight') => as(HOST, `SELECT public.rpc_hg_create_tournament('${GROUP}','${name}',60,20000,'standard','${date}','21:00')`);
  const cash = (date) => as(HOST, `INSERT INTO public.commander_home_games(group_id,host_id,title,format,scheduled_date,start_time) VALUES('${GROUP}','${HOST}','Cash','cash','${date}','21:00')`);
  const names = (user, sql) => JSON.parse(as(user, `SELECT ${sql}`)).map((x) => x.name).sort();
  psql(SCHEMA);
  psql(readFileSync(file('20261010180000_home_games_address_visibility_contract.sql'), 'utf8'));

  if (evening) {
    refused(() => create(tonight), /PAST_DATE/);
    refused(() => cash(tonight), /PAST_SCHEDULED_DATE/);
  }

  psql(readFileSync(file('_home_game_evening_dates_savers_live_sender.sql'), 'utf8'));

  const game = create(tonight);
  cash(tonight);
  const yesterday = psql(`SELECT '${tonight}'::date - 1`);
  refused(() => create(yesterday), /PAST_DATE/);
  refused(() => cash(yesterday), /PAST_SCHEDULED_DATE/);
  const listPublic = `public.rpc_hg_list_public_tournaments('${GROUP}')`;
  const listStaff = `public.rpc_hg_list_tournaments('${GROUP}')`;
  assert.deepEqual(names(ANA, listPublic), ['Tonight']);
  assert.deepEqual(names(HOST, listStaff), ['Tonight']);
  // The wall clock is sent as a wall clock: no zone is claimed for it.
  assert.equal(JSON.parse(as(ANA, `SELECT ${listPublic}`))[0].scheduled_at_iso, `${tonight}T21:00:00`);
  assert.equal(as(ANA, `SELECT count(*) FROM public.get_user_home_games_calendar('${ANA}')`), '2');

  // Editing tonight's game works, and zero clears the starting stack.
  as(HOST, `SELECT public.rpc_hg_update_tournament('${game}', p_scheduled_date => '${tonight}', p_starting_stack => 0, p_description => '')`);
  assert.equal(psql(`SELECT coalesce(starting_stack::text,'none')||coalesce(description,'none') FROM public.commander_home_games WHERE id='${game}'`), 'nonenone');
  as(HOST, `SELECT public.rpc_hg_update_tournament('${game}', p_starting_stack => 5000)`);
  as(HOST, `SELECT public.rpc_hg_update_tournament('${game}', p_name => 'Tonight')`);
  assert.equal(psql(`SELECT starting_stack FROM public.commander_home_games WHERE id='${game}'`), '5000');

  // Confirmed and running tournaments stay visible; a running one stays after midnight.
  psql(`UPDATE public.commander_home_games SET status='confirmed' WHERE id='${game}'`);
  assert.deepEqual(names(ANA, listPublic), ['Tonight']);
  psql(`UPDATE public.commander_home_games SET status='in_progress', scheduled_date='${yesterday}' WHERE id='${game}'`);
  assert.deepEqual(names(ANA, listPublic), ['Tonight']);
  assert.deepEqual(names(HOST, listStaff), ['Tonight']);
  assert.equal(as(ANA, `SELECT count(*) FROM public.get_user_home_games_calendar('${ANA}')`), '2');
  psql(`UPDATE public.commander_home_games SET status='completed' WHERE id='${game}'`);
  assert.deepEqual(names(ANA, listPublic), []);

  // Another zone has its own today.
  psql(`UPDATE public.commander_home_groups SET timezone='Pacific/Auckland'`);
  refused(() => create(tonight), /PAST_DATE/);

  // Audience: everyone is counted, only known players are named, staff only.
  const savers = JSON.parse(as(COHOST, `SELECT public.hg_group_savers('${GROUP}')`));
  assert.equal(savers.total, 2);
  assert.deepEqual(savers.savers.map((s) => s.display_name), ['Ana']);
  refused(() => as(ANA, `SELECT public.hg_group_savers('${GROUP}')`), /NOT_GROUP_STAFF/);
  refused(() => as(ANA, `SELECT public.hg_group_savers('${GROUP}')`, 'anon'), /permission denied/);

  // The person streaming is the sender; the older two-argument call still works.
  as(HOST, `SELECT public.hg_live_alert('${GROUP}','${id(301)}','${COHOST}')`, 'service_role');
  as(HOST, `SELECT public.hg_live_alert('${GROUP}','${id(302)}')`, 'service_role');
  assert.equal(psql(`SELECT string_agg(sender::text,',' ORDER BY sender) FROM public.sent`), `${HOST},${COHOST}`);
  refused(() => as(HOST, `SELECT public.hg_live_alert('${GROUP}','${id(303)}','${ANA}')`, 'service_role'), /NOT_GROUP_STAFF/);
  refused(() => as(HOST, `SELECT public.hg_live_alert('${GROUP}','${id(304)}','${HOST}')`), /permission denied/);
});
