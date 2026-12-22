// A signed-in account may insert its own membership, RSVP and group rows
// directly. This proves on PostgreSQL 17, against production's own guard
// functions (read from the schema snapshot), that a direct insert cannot
// approve itself into a group that requires approval or arrive with host-only
// fields set, and that the apps' own paths still work.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import net from 'node:net';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { scratchRoot, postgresEnv } from './helpers/postgres-scratch.mjs';

const root = resolve(import.meta.dirname, '..');
const migrations = join(root, 'supabase/migrations');
const migration = join(migrations, readdirSync(migrations).find((f) => f.endsWith('_home_game_direct_write_guard.sql')));
const snapshot = readFileSync(join(migrations, 'ZZZZ_snapshot_home_games_schema.sql'), 'utf8');
const selfInsert = readFileSync(join(migrations, '20260420204209_phase41_bughunt_members_self_insert_token_redeem_guc.sql'), 'utf8');
function live(name, source = snapshot) {
  const at = source.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  assert.ok(at >= 0, `${name} is in its source`);
  const open = source.indexOf('AS $function$', at) + 'AS $function$'.length;
  return `${source.slice(at, source.indexOf('$function$', open) + '$function$'.length)};`;
}
const tool = (name) => [process.env.PG17_BINDIR && join(process.env.PG17_BINDIR, name),
  join('/opt/homebrew/opt/postgresql@17/bin', name), join('/usr/lib/postgresql/17/bin', name)].filter(Boolean).find(existsSync);
async function freePort() {
  const server = net.createServer();
  await new Promise((done, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', done); });
  const { port } = server.address();
  await new Promise((done) => server.close(done));
  return port;
}
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const HOST = id(1), ANA = id(2), BEN = id(3), CAL = id(4);
const ASK = id(101), OPEN = id(102), GAME = id(201);

const SCHEMA = `
CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE SCHEMA auth; GRANT USAGE ON SCHEMA auth, public TO anon, authenticated, service_role;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.role',true),'')$$;
CREATE TABLE public.commander_home_groups(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text, owner_id uuid, is_private boolean DEFAULT true,
 requires_approval boolean DEFAULT true, is_active boolean DEFAULT true, invite_code text, club_code text, member_count int DEFAULT 1,
 games_hosted int DEFAULT 0, vouch_count int DEFAULT 0, promoted_to_club_id uuid, promotion_requested_at timestamptz, promotion_approved_at timestamptz,
 visibility_override_until timestamptz, inactivity_warning_sent_at timestamptz, inactivity_hidden_sent_at timestamptz);
CREATE TABLE public.commander_home_members(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), group_id uuid, user_id uuid, role text DEFAULT 'member',
 status text DEFAULT 'pending' CHECK (status IN ('pending','approved','declined','banned')), can_host boolean DEFAULT false, is_regular boolean DEFAULT false,
 is_roster_only boolean DEFAULT false, flake_strikes int DEFAULT 0, games_attended int DEFAULT 0, games_hosted int DEFAULT 0, last_attended timestamptz,
 last_strike_at timestamptz, probation_until timestamptz, banned_at timestamptz, banned_by uuid, ban_reason text, invited_by uuid, added_by_user_id uuid,
 host_private_note text, joined_at timestamptz, created_at timestamptz DEFAULT now(), UNIQUE(group_id,user_id));
CREATE TABLE public.commander_home_games(id uuid PRIMARY KEY, group_id uuid, host_id uuid);
CREATE TABLE public.commander_home_rsvps(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), game_id uuid, user_id uuid, response text,
 is_confirmed boolean DEFAULT false, checked_in_at timestamptz, checked_in_by uuid, flaked boolean DEFAULT false, final_result_note text,
 reminder_6h_sent_at timestamptz, reminder_1h_sent_at timestamptz, review_prompt_sent_at timestamptz);
CREATE TABLE public.commander_home_join_attempts(user_id uuid, group_id uuid, succeeded boolean, attempted_at timestamptz DEFAULT now());
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated, service_role;
${live('fn_home_is_group_staff')}
-- As installed by Club Arena migration 20261211034150 (newer than the snapshot).
CREATE FUNCTION public.fn_home_caller_is_group_staff(p_group_id uuid) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER
 SET search_path TO 'public','pg_temp' AS $$DECLARE v_caller uuid := (SELECT auth.uid());
BEGIN IF v_caller IS NULL OR p_group_id IS NULL THEN RETURN false; END IF; RETURN public.fn_home_is_group_staff(v_caller, p_group_id); END$$;
${live('fn_enforce_home_members_self_insert', selfInsert)}
${live('join_home_group')}
CREATE TRIGGER trg_enforce_home_members_self_insert BEFORE INSERT ON public.commander_home_members FOR EACH ROW EXECUTE FUNCTION public.fn_enforce_home_members_self_insert();
INSERT INTO public.commander_home_groups(id,name,owner_id,is_private,requires_approval) VALUES
 ('${ASK}','Approval Required','${HOST}',false,true),('${OPEN}','Open','${HOST}',false,false);
INSERT INTO public.commander_home_games VALUES('${GAME}','${ASK}','${HOST}');`;

test('a direct insert cannot approve itself or set host-only fields; the apps\' paths still work', { timeout: 120000 }, async (t) => {
  assert.ok(tool('initdb'), 'PostgreSQL 17 is required');
  const dir = mkdtempSync(join(scratchRoot(), 'hg-direct-write-'));
  const port = await freePort();
  const env = postgresEnv();
  execFileSync(tool('initdb'), ['-D', join(dir, 'data'), '-U', 'postgres', '-A', 'trust', '--no-locale', '-E', 'UTF8'], { env, stdio: 'pipe' });
  execFileSync(tool('pg_ctl'), ['-D', join(dir, 'data'), '-w', '-o', `-p ${port} -h 127.0.0.1 -k ${dir}`, '-l', join(dir, 'log'), 'start'], { env, stdio: 'pipe' });
  t.after(() => {
    execFileSync(tool('pg_ctl'), ['-D', join(dir, 'data'), '-m', 'immediate', 'stop'], { env, stdio: 'pipe' });
    rmSync(dir, { recursive: true, force: true });
  });
  const psql = (input) => execFileSync(tool('psql'), ['-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-h', '127.0.0.1', '-p', String(port), '-U', 'postgres'], { env, input, encoding: 'utf8' }).trim();
  const as = (user, sql, role = 'authenticated') => psql(`BEGIN; SELECT set_config('request.jwt.claim.sub','${user}',true), set_config('request.jwt.claim.role','${role}',true) \\g /dev/null
SET LOCAL ROLE ${role}; ${sql}; COMMIT;`);
  const member = (group, user) => JSON.parse(psql(`SELECT to_jsonb(m) FROM public.commander_home_members m WHERE group_id='${group}' AND user_id='${user}'`) || 'null');
  const forged = (group, user) => as(user, `INSERT INTO public.commander_home_members(group_id,user_id,status,role,can_host,is_regular,games_attended,host_private_note)
    VALUES('${group}','${user}','approved','admin',true,true,500,'trusted')`);
  psql(SCHEMA);

  // The defect, on production's functions as they were.
  forged(ASK, CAL);
  assert.equal(member(ASK, CAL).status, 'approved', 'without the guard a player approves themselves');
  assert.equal(member(ASK, CAL).can_host, true);
  psql(`DELETE FROM public.commander_home_members`);

  psql(readFileSync(migration, 'utf8'));

  forged(ASK, ANA);
  const row = member(ASK, ANA);
  assert.deepEqual([row.status, row.role, row.can_host, row.is_regular, row.games_attended, row.host_private_note, row.joined_at],
    ['pending', 'member', false, false, 0, null, null]);

  // An open group still admits at once, without the forged extras.
  forged(OPEN, ANA);
  assert.deepEqual([member(OPEN, ANA).status, member(OPEN, ANA).can_host], ['approved', false]);

  // The product's own join path is unchanged on both kinds of group.
  as(BEN, `SELECT public.join_home_group('${ASK}','${BEN}')`);
  as(BEN, `SELECT public.join_home_group('${OPEN}','${BEN}')`);
  assert.deepEqual([member(ASK, BEN).status, member(OPEN, BEN).status], ['pending', 'approved']);

  // The host and the server may still set these fields.
  as(HOST, `INSERT INTO public.commander_home_members(group_id,user_id,status,can_host) VALUES('${ASK}','${CAL}','approved',true)`);
  assert.deepEqual([member(ASK, CAL).status, member(ASK, CAL).can_host], ['approved', true]);
  as(HOST, `INSERT INTO public.commander_home_members(group_id,user_id,status,can_host) VALUES('${OPEN}','${CAL}','approved',true)`, 'service_role');
  assert.equal(member(OPEN, CAL).can_host, true);

  const rsvp = (user, role) => { as(user, `INSERT INTO public.commander_home_rsvps(game_id,user_id,response,is_confirmed,checked_in_at,reminder_6h_sent_at) VALUES('${GAME}','${user}','yes',true,now(),now())`, role);
    return JSON.parse(psql(`SELECT to_jsonb(r) FROM public.commander_home_rsvps r WHERE user_id='${user}'`)); };
  const player = rsvp(ANA);
  assert.deepEqual([player.response, player.is_confirmed, player.checked_in_at, player.reminder_6h_sent_at], ['yes', false, null, null]);
  assert.equal(rsvp(HOST).is_confirmed, true);
  assert.equal(rsvp(BEN, 'service_role').is_confirmed, true);

  as(ANA, `INSERT INTO public.commander_home_groups(name,owner_id,vouch_count,games_hosted,member_count,promotion_approved_at) VALUES('Forged','${ANA}',99,400,250,now())`);
  assert.equal(psql(`SELECT vouch_count||'/'||games_hosted||'/'||member_count||'/'||(promotion_approved_at IS NULL) FROM public.commander_home_groups WHERE name='Forged'`), '0/0/1/true');
});
