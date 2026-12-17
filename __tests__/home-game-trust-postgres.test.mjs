// Home Games trust, safety and legal rules on a real PostgreSQL 17.
// Proves migration 20261217183046_home_game_trust_safety.sql against a schema
// carrying the production foreign keys and the production guard functions
// (__tests__/fixtures/home-game-trust-production-guards.sql).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import net from 'node:net';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { scratchRoot, postgresEnv } from './helpers/postgres-scratch.mjs';
import { listingTextProblem } from '../src/lib/home-games/listingText.mjs';

const root = resolve(import.meta.dirname, '..');
const schema = join(root, 'supabase/migrations/20261217171640_home_game_trust_safety_schema.sql');
const migration = join(root, 'supabase/migrations/20261217183046_home_game_trust_safety.sql');
const triggers = join(root, 'supabase/migrations/20261217183114_home_game_trust_safety_triggers.sql');
// The two blocking triggers ship as a later migration, installed once the
// screens that record acceptance are live; until then the same statements live
// here so the rules are proven now.
// Account deletion ships through Club Arena in two files (functions at merge,
// triggers and foreign keys in the daily window). These are the same bytes; they
// stay fixtures here because the second names a live table beside trigger DDL.
const deletion = ['20261217211527_home_game_account_deletion.sql',
  '20261217211736_home_game_account_deletion_attaches_in_the_daily_window.sql'].map(f => join(root, '__tests__/fixtures', f));
const enforcement = join(root, '__tests__/fixtures/home-game-terms-enforcement.sql');
const guards = join(root, '__tests__/fixtures/home-game-trust-production-guards.sql');

const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const HOST = id(1), PLAYER = id(2), OTHER = id(3), HOST2 = id(4), GUEST = id(5), LATE = id(6), ADMIN = id(7);
const G1 = id(101), G2 = id(102), PRIVATE = id(103);

function tool(name) {
  return [process.env.PG17_BINDIR && join(process.env.PG17_BINDIR, name),
    join('/opt/homebrew/opt/postgresql@17/bin', name), join('/usr/lib/postgresql/17/bin', name)]
    .filter(Boolean).find(existsSync);
}
async function portNumber() {
  const server = net.createServer();
  await new Promise((done, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', done); });
  const port = server.address().port;
  await new Promise((done, reject) => server.close(error => (error ? reject(error) : done())));
  return port;
}

const SCHEMA = `
CREATE ROLE authenticated NOLOGIN; CREATE ROLE anon NOLOGIN; CREATE ROLE service_role NOLOGIN;
CREATE SCHEMA auth; CREATE SCHEMA smarter_private; CREATE SCHEMA realtime;
GRANT USAGE ON SCHEMA auth, public TO authenticated, service_role;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.role',true),'')$$;
CREATE FUNCTION realtime.send(jsonb,text,text,boolean) RETURNS void LANGUAGE sql AS $$SELECT$$;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
CREATE TABLE public.profiles(id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE, status text DEFAULT 'active', display_name text);
CREATE TABLE public.social_pages(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  linked_entity_type text, linked_entity_id text, slug text);
CREATE TABLE public.notifications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, type text, title text, message text, link text, data jsonb, read boolean);
CREATE FUNCTION public.fn_emit_home_notification(uuid,text,text,text,text,jsonb,text) RETURNS void LANGUAGE sql
  AS $$INSERT INTO public.notifications(user_id,type,title,message,link,data,read) VALUES($1,$2,$3,$4,$5,$6,false)$$;
CREATE TABLE public.commander_home_groups(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, description text, tagline text,
  owner_id uuid NOT NULL, is_private boolean DEFAULT true, is_active boolean DEFAULT true, invite_code text, club_code text,
  settings jsonb DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now(),
  member_count int DEFAULT 1, games_hosted int DEFAULT 0, share_click_count int NOT NULL DEFAULT 0,
  CONSTRAINT fk_commander_home_groups_owner_id_profiles FOREIGN KEY(owner_id) REFERENCES public.profiles(id) ON DELETE RESTRICT);
CREATE TABLE public.commander_home_members(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.commander_home_groups(id) ON DELETE CASCADE,
  user_id uuid CONSTRAINT fk_commander_home_members_user_id_profiles REFERENCES public.profiles(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member', status text NOT NULL DEFAULT 'pending', joined_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
  invited_by uuid, added_by_user_id uuid CONSTRAINT commander_home_members_added_by_user_id_fkey REFERENCES auth.users(id),
  host_private_note text, display_name text, is_roster_only boolean NOT NULL DEFAULT false, banned_at timestamptz,
  can_host boolean DEFAULT false, is_regular boolean DEFAULT false, flake_strikes integer NOT NULL DEFAULT 0, probation_until timestamptz,
  games_attended integer DEFAULT 0, games_hosted integer DEFAULT 0, last_attended timestamptz, pending_nudge_sent_at timestamptz,
  notifications_enabled boolean DEFAULT true, notify_announcements boolean DEFAULT true, notify_new_games boolean DEFAULT true,
  notify_game_reminders boolean DEFAULT true, notify_rsvp_updates boolean DEFAULT true);
CREATE UNIQUE INDEX commander_home_members_group_user ON public.commander_home_members(group_id,user_id) WHERE user_id IS NOT NULL;
CREATE TABLE public.commander_home_games(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.commander_home_groups(id) ON DELETE CASCADE,
  host_id uuid NOT NULL CONSTRAINT fk_commander_home_games_host_id_profiles REFERENCES public.profiles(id) ON DELETE RESTRICT,
  title text, status text NOT NULL DEFAULT 'scheduled', scheduled_date date NOT NULL DEFAULT current_date + 3, start_time time NOT NULL DEFAULT '19:00',
  address text, location_notes text, notes_for_attendees text, cancelled_at timestamptz,
  cancelled_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL, cancellation_reason text,
  rsvp_yes int DEFAULT 0, rsvp_maybe int DEFAULT 0, rsvp_no int DEFAULT 0, waitlist_count int DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.commander_home_rsvps(game_id uuid NOT NULL REFERENCES public.commander_home_games(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE, response text, UNIQUE(game_id,user_id));
CREATE TABLE public.commander_home_game_tables(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES public.commander_home_games(id) ON DELETE CASCADE,
  created_by uuid CONSTRAINT commander_home_game_tables_created_by_fkey REFERENCES auth.users(id), status text);
CREATE TABLE public.commander_home_seat_reservations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  table_id uuid NOT NULL REFERENCES public.commander_home_game_tables(id) ON DELETE CASCADE,
  user_id uuid CONSTRAINT commander_home_seat_reservations_user_id_fkey REFERENCES auth.users(id),
  claimed_by_user_id uuid CONSTRAINT commander_home_seat_reservations_claimed_by_user_id_fkey REFERENCES auth.users(id),
  member_id uuid REFERENCES public.commander_home_members(id) ON DELETE CASCADE,
  seat_number int, status text DEFAULT 'reserved', is_guest boolean DEFAULT false, guest_name text);
CREATE TABLE public.hg_seat_queue(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), game_id uuid NOT NULL REFERENCES public.commander_home_games(id) ON DELETE CASCADE,
  user_id uuid NOT NULL, state text NOT NULL DEFAULT 'waiting', offer_id uuid,
  FOREIGN KEY(game_id,user_id) REFERENCES public.commander_home_rsvps(game_id,user_id) ON DELETE CASCADE);
CREATE TABLE public.hg_plans(game_id uuid PRIMARY KEY REFERENCES public.commander_home_games(id) ON DELETE CASCADE,
  location_name text, address text, directions text, audience text NOT NULL DEFAULT 'members', hours int NOT NULL DEFAULT 2,
  allowed uuid[] NOT NULL DEFAULT '{}', helper uuid, updated_at timestamptz DEFAULT now());
CREATE TABLE public.hg_invitations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), group_id uuid NOT NULL REFERENCES public.commander_home_groups(id) ON DELETE CASCADE,
  creator uuid NOT NULL, digest bytea NOT NULL DEFAULT gen_random_bytes(8), expires_at timestamptz NOT NULL DEFAULT now() + interval '1 day',
  revoked boolean NOT NULL DEFAULT false, redeemed boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.commander_home_invite_tokens(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.commander_home_groups(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE, token text NOT NULL, is_active boolean NOT NULL DEFAULT true);
CREATE TABLE public.commander_home_announcement_receipts(sender uuid NOT NULL, group_id uuid NOT NULL REFERENCES public.commander_home_groups(id) ON DELETE CASCADE,
  request_key text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.hg_seat_preferences(group_id uuid NOT NULL, user_id uuid NOT NULL, preferred int);
CREATE TABLE public.hg_second_table(game_id uuid NOT NULL, user_id uuid NOT NULL);
CREATE TABLE public.hg_album_items(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), group_id uuid NOT NULL REFERENCES public.commander_home_groups(id) ON DELETE CASCADE,
  author uuid NOT NULL REFERENCES public.commander_home_members(id) ON DELETE CASCADE, uploader uuid NOT NULL, caption text NOT NULL DEFAULT '');
CREATE TABLE public.hg_help(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), member_id uuid NOT NULL REFERENCES public.commander_home_members(id) ON DELETE CASCADE,
  topic text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), resolved_at timestamptz, resolved_by uuid);
CREATE TABLE public.hg_private_attendance(game_id uuid REFERENCES public.commander_home_games(id) ON DELETE CASCADE,
  member_id uuid REFERENCES public.commander_home_members(id) ON DELETE CASCADE, changed_by uuid);
CREATE TABLE public.hg_roster_info(member_id uuid PRIMARY KEY REFERENCES public.commander_home_members(id) ON DELETE CASCADE, note text NOT NULL DEFAULT '',
  claimant uuid REFERENCES public.commander_home_members(id) ON DELETE SET NULL, linked_to uuid REFERENCES public.commander_home_members(id) ON DELETE SET NULL);
CREATE TABLE public.commander_home_group_share_log(group_id uuid REFERENCES public.commander_home_groups(id) ON DELETE CASCADE, caller_uid uuid);
CREATE TABLE public.commander_home_group_view_log(group_id uuid REFERENCES public.commander_home_groups(id) ON DELETE CASCADE, caller_uid uuid);
CREATE TABLE public.commander_home_audit_log(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), group_id uuid REFERENCES public.commander_home_groups(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL, target_type text NOT NULL, target_id uuid, action text);
CREATE TABLE public.commander_home_game_photos(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), game_id uuid NOT NULL REFERENCES public.commander_home_games(id) ON DELETE CASCADE,
  uploader_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE);
CREATE TABLE public.commander_home_join_attempts(user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE, group_id uuid REFERENCES public.commander_home_groups(id) ON DELETE CASCADE);
CREATE FUNCTION public.fn_home_is_group_staff(p_user uuid, p_group uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS(SELECT 1 FROM public.commander_home_members WHERE group_id=p_group AND user_id=p_user AND role IN ('owner','admin') AND status='approved')$$;
`;

const TRIGGERS = `
CREATE TRIGGER home_group_owner_trigger AFTER INSERT ON public.commander_home_groups FOR EACH ROW EXECUTE FUNCTION auto_add_group_owner();
CREATE TRIGGER trg_enforce_home_group_field_permissions BEFORE UPDATE ON public.commander_home_groups FOR EACH ROW EXECUTE FUNCTION fn_enforce_home_group_field_permissions();
CREATE TRIGGER trg_protect_home_group_owner_id BEFORE UPDATE OF owner_id ON public.commander_home_groups FOR EACH ROW EXECUTE FUNCTION protect_home_group_owner_id();
CREATE TRIGGER trg_enforce_home_members_self_insert BEFORE INSERT ON public.commander_home_members FOR EACH ROW EXECUTE FUNCTION fn_enforce_home_members_self_insert();
CREATE TRIGGER trg_enforce_home_member_field_permissions BEFORE UPDATE ON public.commander_home_members FOR EACH ROW EXECUTE FUNCTION fn_enforce_home_member_field_permissions();
CREATE TRIGGER trg_enforce_home_members_delete BEFORE DELETE ON public.commander_home_members FOR EACH ROW EXECUTE FUNCTION fn_enforce_home_members_delete();
CREATE TRIGGER trg_block_home_member_ban_evasion BEFORE DELETE ON public.commander_home_members FOR EACH ROW EXECUTE FUNCTION fn_block_home_member_ban_evasion();
CREATE TRIGGER trg_protect_home_group_owner_membership_del BEFORE DELETE ON public.commander_home_members FOR EACH ROW EXECUTE FUNCTION protect_home_group_owner_membership();
CREATE TRIGGER trg_protect_home_group_owner_membership_upd BEFORE UPDATE OF role, status ON public.commander_home_members FOR EACH ROW EXECUTE FUNCTION protect_home_group_owner_membership();
CREATE CONSTRAINT TRIGGER trg_verify_home_group_owner_consistency AFTER INSERT OR DELETE OR UPDATE ON public.commander_home_members
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION verify_home_group_owner_consistency();
CREATE TRIGGER trg_enforce_home_game_delete BEFORE DELETE ON public.commander_home_games FOR EACH ROW EXECUTE FUNCTION fn_enforce_home_game_delete();
CREATE TRIGGER trg_enforce_home_game_insert_and_cancel_meta BEFORE INSERT OR UPDATE ON public.commander_home_games FOR EACH ROW EXECUTE FUNCTION fn_enforce_home_game_insert_and_cancel_meta();
CREATE TRIGGER trg_enforce_home_game_lifecycle_transitions BEFORE UPDATE ON public.commander_home_games FOR EACH ROW EXECUTE FUNCTION fn_enforce_home_game_lifecycle_transitions();
CREATE TRIGGER trg_home_games_protect_identity BEFORE UPDATE ON public.commander_home_games FOR EACH ROW EXECUTE FUNCTION fn_home_protect_identity_fields('host_id', 'group_id');
CREATE TRIGGER trg_notify_home_game_cancelled AFTER UPDATE OF status ON public.commander_home_games FOR EACH ROW EXECUTE FUNCTION fn_notify_home_game_cancelled();
CREATE TRIGGER trg_enforce_seat_reservation_immutability BEFORE UPDATE ON public.commander_home_seat_reservations FOR EACH ROW EXECUTE FUNCTION fn_enforce_seat_reservation_immutability();
`;

test('Home Games trust, safety and leaving cleanly on PostgreSQL 17', async () => {
  const base = process.env.HOME_GAMES_OWNER_POSTGRES_ROOT || scratchRoot();
  assert.ok(base && existsSync(base) && tool('initdb') && tool('pg_ctl') && tool('psql'), 'Required PostgreSQL tools/root must exist; no skipped proof');
  assert.match(execFileSync(tool('postgres'), ['--version'], { encoding: 'utf8' }), /\b17\./);
  const scratch = mkdtempSync(join(base, 'run-')); const data = join(scratch, 'data');
  const port = await portNumber(); let started = false;
  const args = ['-h', '127.0.0.1', '-p', String(port), '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose', '-Atq'];
  const query = sql => execFileSync(tool('psql'), [...args, '-c', sql], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const apply = file => execFileSync(tool('psql'), [...args, '-f', file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  // As the signed-in user through the database role PostgREST uses.
  const as = (who, sql) => query(`SET ROLE authenticated; SET request.jwt.claim.sub='${who}'; ${sql}`);
  // A trigger-visible identity while writing tables directly (Commander's user-scoped writes).
  const claim = (who, sql) => query(`SET request.jwt.claim.sub='${who}'; ${sql}`);
  const json = text => JSON.parse(text);
  const count = sql => Number(query(`SELECT count(*) FROM ${sql}`));
  try {
    execFileSync(tool('initdb'), ['-D', data, '-U', 'postgres', '-A', 'trust', '--no-locale', '--encoding=UTF8'], { stdio: 'ignore' });
    execFileSync(tool('pg_ctl'), ['-D', data, '-l', join(scratch, 'postgres.log'), '-o', `-F -p ${port} -c listen_addresses=127.0.0.1 -c unix_socket_directories=''`, '-w', 'start'], { stdio: 'ignore', env: postgresEnv() }); started = true;
    query('CREATE EXTENSION pgcrypto;' + SCHEMA);
    apply(guards);
    query(TRIGGERS);
    query(`INSERT INTO auth.users VALUES ${[HOST, PLAYER, OTHER, HOST2, GUEST, LATE, ADMIN].map(u => `('${u}')`).join(',')};
      INSERT INTO public.profiles(id) SELECT id FROM auth.users;`);

    // Before the migration: a profile that owns a group cannot be deleted at all.
    query(`INSERT INTO commander_home_groups(id,name,owner_id) VALUES('${id(999)}','Blocked','${LATE}')`);
    assert.throws(() => query(`DELETE FROM auth.users WHERE id='${LATE}'`), /violates foreign key constraint/);
    query(`DELETE FROM commander_home_groups WHERE id='${id(999)}'`);

    apply(schema);
    apply(migration);
    apply(triggers);
    deletion.forEach(f => apply(f));
    // Installed in production only after the screens that record acceptance are live.
    apply(enforcement);

    // ── 1. Terms ──
    assert.throws(() => query(`SET ROLE authenticated; SELECT hg_accept_terms('host',1)`), /AUTH_REQUIRED/);
    assert.throws(() => as(HOST, `SELECT hg_accept_terms('dealer',1)`), /TERMS_KIND_UNKNOWN/);
    assert.throws(() => as(HOST, `SELECT hg_accept_terms('host',2)`), /TERMS_VERSION_STALE/);
    const first = json(as(HOST, `SELECT hg_accept_terms('host',1)`));
    assert.deepEqual([first.accepted, first.kind, first.version], [true, 'host', 1]);
    assert.equal(json(as(HOST, `SELECT hg_accept_terms('host',1)`)).acceptedAt, first.acceptedAt, 'acceptance is idempotent');
    assert.throws(() => as(HOST, `INSERT INTO hg_terms_acceptance(user_id,kind,version) VALUES('${HOST}','player_age',1)`), /permission denied/);
    assert.equal(as(PLAYER, 'SELECT count(*) FROM hg_terms_acceptance'), '0', 'another user reads none of the rows');
    assert.equal(as(HOST, 'SELECT count(*) FROM hg_terms_acceptance'), '1');
    assert.throws(() => query(`SET ROLE anon; SELECT hg_accept_terms('host',1)`), /permission denied/);

    // Host terms are checked on the owner column, whoever inserts the row.
    assert.throws(() => query(`INSERT INTO commander_home_groups(id,name,owner_id) VALUES('${id(150)}','No Terms','${HOST2}')`), /HOST_TERMS_REQUIRED/);
    assert.throws(() => claim(HOST, `INSERT INTO commander_home_groups(id,name,owner_id) VALUES('${id(150)}','Proxy','${HOST2}')`), /HOST_TERMS_REQUIRED/,
      'a caller who accepted cannot create a group owned by someone who has not');
    query(`INSERT INTO commander_home_groups(id,name,owner_id,is_private,description) VALUES
      ('${G1}','Friday Night','${HOST}',false,'Friendly game, no rake, bring snacks, fee-free, rakeback chat and a drake on the wall')`);
    as(HOST2, `SELECT hg_accept_terms('host',1)`);
    query(`INSERT INTO commander_home_groups(id,name,owner_id,is_private) VALUES('${G2}','Second Home','${HOST2}',false),('${PRIVATE}','Locked Room','${HOST2}',true)`);
    assert.equal(count(`commander_home_members WHERE role='owner'`), 3);

    // ── 3. Listing text ──
    for (const bad of ['Weekly Rake Game', 'Rake taken from every pot', 'Small 5% of pot to the house', 'House cut applies',
      'Seat fee 20 dollars', 'Time charge every hour', 'Table fee', 'Hosting fee covers pizza', 'We take juice', 'Vig is low', 'A per-hand fee applies']) {
      assert.throws(() => query(`UPDATE commander_home_groups SET description=$q$${bad}$q$ WHERE id='${G1}'`), /LISTING_TEXT_NOT_ALLOWED/, bad);
    }
    assert.throws(() => query(`INSERT INTO commander_home_groups(name,owner_id) VALUES('Raked Pots Club','${HOST}')`), /LISTING_TEXT_NOT_ALLOWED/);
    query(`UPDATE commander_home_groups SET tagline='Rake-free and zero seat fees. Drake fans welcome.' WHERE id='${G1}'`);
    const corpus = ['no rake here', 'Rake taken', 'rakeback', 'drake', 'bring snacks', 'fee-free', '10% of the pot', 'percent of pot',
      'house edge', 'juicebox', 'vigilant', 'rake-free', 'without a rake', 'never any house fee', 'seat rental', 'cover charge',
      'hosting charges', 'RAKES', 'table fees apply', 'host fee', 'per hand charge', 'time collection'];
    for (const text of corpus) {
      const sql = query(`SELECT coalesce(smarter_private.hg_listing_text_problem($q$${text}$q$),'')`);
      assert.equal(sql, listingTextProblem(text) || '', `JavaScript and SQL agree on: ${text}`);
    }

    // ── 2. Age and join limits ──
    const requestSeat = (who, group) => claim(who, `INSERT INTO commander_home_members(group_id,user_id) VALUES('${group}','${who}')`);
    assert.throws(() => requestSeat(PLAYER, G1), /AGE_CONFIRMATION_REQUIRED/);
    claim(HOST, `INSERT INTO commander_home_members(group_id,display_name,is_roster_only,status) VALUES('${G1}','Uncle Ray',true,'approved')`);
    query(`INSERT INTO commander_home_members(group_id,user_id,status,added_by_user_id) VALUES('${G1}','${GUEST}','approved','${HOST}')`);
    as(PLAYER, `SELECT hg_accept_terms('player_age',1)`);
    requestSeat(PLAYER, G1);
    assert.equal(query(`SELECT status FROM commander_home_members WHERE group_id='${G1}' AND user_id='${PLAYER}'`), 'pending');
    claim(HOST, `UPDATE commander_home_members SET status='approved' WHERE group_id='${G1}' AND user_id='${PLAYER}'`);
    for (let n = 0; n < 9; n += 1) {
      query(`INSERT INTO commander_home_groups(id,name,owner_id,is_private) VALUES('${id(200 + n)}','Room ${n}','${HOST2}',false)`);
      requestSeat(PLAYER, id(200 + n));
    }
    query(`INSERT INTO commander_home_groups(id,name,owner_id,is_private) VALUES('${id(250)}','Room Eleven','${HOST2}',false)`);
    assert.throws(() => requestSeat(PLAYER, id(250)), /RATE_LIMITED[\s\S]*join/, 'the eleventh request in a day is refused');
    assert.equal(count(`public.hg_trust_events WHERE kind='join' AND actor='${PLAYER}'`), 10);
    query(`UPDATE public.hg_trust_events SET at=at-interval '25 hours' WHERE actor='${PLAYER}'`);
    requestSeat(PLAYER, id(250));
    assert.equal(count(`public.hg_trust_events WHERE kind='join' AND actor='${PLAYER}'`), 1, 'old events are pruned');

    // ── 4. Reports ──
    const report = (who, group, target = 'listing', topic = 'rake', note = 'null') =>
      json(as(who, `SELECT hg_report_group('${group}','${target}','${topic}',${note})`));
    const filed = report(OTHER, G1, 'listing', 'rake', `'Asks for twenty a seat'`);
    assert.equal(filed.duplicate, false, 'a signed-in non-member can report a public listing');
    assert.equal(report(OTHER, G1).id, filed.id);
    assert.equal(report(OTHER, G1).duplicate, true);
    assert.throws(() => report(OTHER, PRIVATE), /REPORT_UNAVAILABLE/);
    assert.throws(() => report(HOST, G1), /OWN_GROUP/);
    assert.throws(() => report(OTHER, G2, 'listing', 'rake', `'${'x'.repeat(501)}'`), /INVALID_REPORT/);
    assert.throws(() => report(OTHER, G2, 'listing', 'weather'), /INVALID_REPORT/);
    report(PLAYER, G1, 'host', 'safety');
    for (let n = 0; n < 4; n += 1) report(OTHER, id(200 + n));
    assert.throws(() => report(OTHER, id(204)), /RATE_LIMITED[\s\S]*report/);
    assert.throws(() => as(OTHER, 'SELECT hg_report_ops()'), /permission denied/);
    const ops = json(query('SET ROLE service_role; SELECT hg_report_ops()'));
    assert.equal(ops.listingReportsOpen, 6);
    assert.equal(ops.listingReports[0].note, 'Asks for twenty a seat');
    assert.equal(ops.listingReports[0].groupName, 'Friday Night');
    assert.equal(query(`SET ROLE service_role; SELECT hg_close_report('${filed.id}','${ADMIN}')`), 't');
    assert.equal(query(`SET ROLE service_role; SELECT hg_close_report('${filed.id}','${ADMIN}')`), 'f');
    assert.equal(json(query('SET ROLE service_role; SELECT hg_report_ops()')).listingReportsOpen, 5);

    // ── 5. Invitation and announcement limits ──
    query(`INSERT INTO hg_invitations(group_id,creator,expires_at) VALUES('${G1}','${HOST}',now()-interval '1 hour')`);
    query(`INSERT INTO hg_invitations(group_id,creator) VALUES('${G1}','${HOST}')`);
    assert.equal(count(`hg_invitations WHERE expires_at<=now()`), 0, 'creating a link removes expired links');
    for (let n = 0; n < 48; n += 1) query(`INSERT INTO hg_invitations(group_id,creator) VALUES('${G1}','${HOST}')`);
    assert.throws(() => query(`INSERT INTO hg_invitations(group_id,creator) VALUES('${G1}','${HOST}')`), /RATE_LIMITED[\s\S]*invitation/);
    query(`INSERT INTO hg_invitations(group_id,creator,expires_at) VALUES('${G2}','${HOST2}',now()+interval '1 second')`);
    query(`SELECT pg_sleep(1.2); UPDATE hg_invitations SET redeemed=true WHERE id=(SELECT id FROM hg_invitations WHERE group_id='${G1}' LIMIT 1)`);
    assert.equal(count(`hg_invitations WHERE group_id='${G2}'`), 1, 'redeeming a link only clears expired links of its own group');
    query(`INSERT INTO hg_invitations(group_id,creator,expires_at) VALUES('${G1}','${HOST2}',now()-interval '1 minute')`);
    query(`UPDATE hg_invitations SET redeemed=true WHERE id=(SELECT id FROM hg_invitations WHERE group_id='${G1}' AND NOT redeemed AND expires_at>now() LIMIT 1)`);
    assert.equal(count(`hg_invitations WHERE group_id='${G1}' AND expires_at<=now()`), 0, 'redeeming a link removes expired links');
    for (let n = 0; n < 20; n += 1) query(`INSERT INTO commander_home_announcement_receipts(sender,group_id,request_key) VALUES('${HOST}','${G1}','k${n}')`);
    assert.throws(() => query(`INSERT INTO commander_home_announcement_receipts(sender,group_id,request_key) VALUES('${GUEST}','${G1}','k21')`),
      /RATE_LIMITED[\s\S]*announcement/, 'the limit is per group, whichever staff member sends');
    query(`INSERT INTO commander_home_announcement_receipts(sender,group_id,request_key) VALUES('${HOST2}','${G2}','k1')`);

    // ── 7. A night ending drops its private details ──
    const night = id(301), ended = id(302);
    query(`INSERT INTO commander_home_games(id,group_id,host_id,title,address,location_notes,notes_for_attendees) VALUES
        ('${night}','${G1}','${HOST}','Cash Night','12 Elm St','Gate 4421','Park on the left'),
        ('${ended}','${G1}','${HOST}','Last Week','9 Oak Ave','Side door',null);
      INSERT INTO hg_plans(game_id,address,directions,allowed) VALUES('${ended}','9 Oak Ave','Gate 77',ARRAY['${PLAYER}'::uuid]);
      INSERT INTO commander_home_rsvps VALUES('${ended}','${PLAYER}','waitlist'),('${night}','${PLAYER}','yes'),('${night}','${GUEST}','waitlist');
      INSERT INTO hg_seat_queue(game_id,user_id,state,offer_id) VALUES('${ended}','${PLAYER}','offered',gen_random_uuid()),('${night}','${GUEST}','waiting',null);
      UPDATE commander_home_games SET status='in_progress' WHERE id='${ended}';
      UPDATE commander_home_games SET status='completed' WHERE id='${ended}';`);
    assert.equal(query(`SELECT concat_ws('|',address,location_notes,notes_for_attendees) FROM commander_home_games WHERE id='${ended}'`), '');
    assert.equal(count(`hg_plans WHERE game_id='${ended}'`), 0);
    assert.equal(count(`hg_seat_queue WHERE game_id='${ended}'`), 0);
    assert.equal(query(`SELECT address FROM commander_home_games WHERE id='${night}'`), '12 Elm St', 'an upcoming night keeps its address');

    // ── 6a. Closing a group ──
    query(`INSERT INTO hg_plans(game_id,address) VALUES('${night}','12 Elm St');
      INSERT INTO commander_home_invite_tokens(group_id,created_by,token) VALUES('${G1}','${HOST}','abc');
      INSERT INTO commander_home_members(group_id,user_id,status) VALUES('${G1}','${OTHER}','pending');
      INSERT INTO commander_home_game_photos(game_id,uploader_id) VALUES('${ended}','${PLAYER}');`);
    const playerAuthor = query(`SELECT id FROM commander_home_members WHERE group_id='${G1}' AND user_id='${PLAYER}'`);
    query(`INSERT INTO hg_album_items(group_id,author,uploader,caption) VALUES('${G1}','${playerAuthor}','${PLAYER}','Final table')`);
    assert.throws(() => claim(PLAYER, `UPDATE commander_home_groups SET is_active=false WHERE id='${G1}'`), /OWNER_ONLY_FIELD|42501/,
      'production field guard still applies before closing');
    claim(HOST, `UPDATE commander_home_groups SET is_active=false WHERE id='${G1}'`);
    assert.equal(query(`SELECT status||'|'||coalesce(address,'') FROM commander_home_games WHERE id='${night}'`), 'cancelled|');
    assert.equal(count(`notifications WHERE type='home_game_cancelled' AND user_id='${PLAYER}'`), 1, 'players are told once');
    assert.equal(count(`commander_home_members WHERE group_id='${G1}' AND status='pending'`), 0);
    assert.equal(count(`hg_plans p JOIN commander_home_games e ON e.id=p.game_id WHERE e.group_id='${G1}'`), 0);
    assert.equal(count(`hg_invitations WHERE group_id='${G1}' AND NOT revoked AND NOT redeemed`), 0);
    assert.equal(count(`commander_home_invite_tokens WHERE group_id='${G1}' AND is_active`), 0);
    assert.equal(count(`commander_home_game_photos WHERE game_id='${ended}'`), 1, 'photos are kept');
    assert.equal(count(`hg_album_items WHERE group_id='${G1}'`), 1);
    assert.equal(query(`SELECT status FROM commander_home_games WHERE id='${ended}'`), 'completed', 'history is kept');

    // ── 6b. Deleting a host who is also a member elsewhere ──
    const g2Night = id(401), g2Past = id(402), g2Table = id(403);
    query(`INSERT INTO commander_home_groups(id,name,owner_id,is_private) VALUES('${id(160)}','Host Room','${HOST}',false);
      INSERT INTO commander_home_games(id,group_id,host_id,title,address) VALUES('${id(161)}','${id(160)}','${HOST}','Hosted','1 Main St');
      INSERT INTO commander_home_rsvps VALUES('${id(161)}','${PLAYER}','yes');
      INSERT INTO commander_home_members(group_id,user_id,status,invited_by,host_private_note) VALUES('${G2}','${HOST}','approved','${HOST2}','Always late, plays loose');
      INSERT INTO commander_home_members(group_id,user_id,status,invited_by,added_by_user_id) VALUES('${G2}','${PLAYER}','approved','${HOST}','${HOST}');
      INSERT INTO commander_home_games(id,group_id,host_id,title,address) VALUES('${g2Night}','${G2}','${HOST2}','Thursday','7 Pine'),('${g2Past}','${G2}','${HOST2}','Past',null);
      INSERT INTO commander_home_games(group_id,host_id,title) VALUES('${G2}','${HOST}','Guest Hosted');
      INSERT INTO commander_home_rsvps VALUES('${g2Night}','${HOST}','yes'),('${g2Past}','${HOST}','yes');
      INSERT INTO commander_home_game_tables(id,game_id,created_by,status) VALUES('${g2Table}','${g2Night}','${HOST}','open_for_rsvp');
      INSERT INTO commander_home_seat_reservations(table_id,user_id,claimed_by_user_id,seat_number,member_id)
        SELECT '${g2Table}','${HOST}','${HOST}',3,id FROM commander_home_members WHERE group_id='${G2}' AND user_id='${HOST}';
      INSERT INTO commander_home_seat_reservations(table_id,user_id,claimed_by_user_id,seat_number) VALUES('${g2Table}','${PLAYER}','${HOST}',4);
      INSERT INTO hg_private_attendance SELECT '${g2Past}',id,'${HOST}' FROM commander_home_members WHERE group_id='${G2}' AND user_id='${HOST}';
      INSERT INTO hg_roster_info(member_id,note) SELECT id,'Brings the chips' FROM commander_home_members WHERE group_id='${G2}' AND user_id='${HOST}';
      INSERT INTO commander_home_game_photos(game_id,uploader_id) VALUES('${g2Past}','${HOST}');
      INSERT INTO hg_album_items(group_id,author,uploader,caption) SELECT '${G2}',id,'${HOST}','Selfie' FROM commander_home_members WHERE group_id='${G2}' AND user_id='${HOST}';
      INSERT INTO hg_album_items(group_id,author,uploader,caption) SELECT '${G2}',id,'${HOST}','Uploaded for a friend' FROM commander_home_members WHERE group_id='${G2}' AND user_id='${PLAYER}';
      INSERT INTO hg_seat_preferences VALUES('${G2}','${HOST}',3);
      INSERT INTO hg_second_table VALUES('${g2Night}','${HOST}');
      INSERT INTO hg_plans(game_id,address,helper,allowed) VALUES('${g2Night}','7 Pine','${HOST}',ARRAY['${HOST}'::uuid,'${PLAYER}'::uuid]);
      INSERT INTO hg_help(member_id,topic,resolved_by) SELECT id,'other','${HOST}' FROM commander_home_members WHERE group_id='${G2}' AND user_id='${PLAYER}';
      INSERT INTO commander_home_group_view_log VALUES('${G2}','${HOST}');
      INSERT INTO commander_home_group_share_log VALUES('${G2}','${HOST}');
      INSERT INTO commander_home_audit_log(group_id,actor_id,target_type,target_id,action) VALUES('${G2}','${HOST}','member','${HOST}','approved');
      INSERT INTO commander_home_join_attempts VALUES('${HOST}','${G2}');`);
    report(HOST, G2, 'host', 'other');
    query(`DELETE FROM auth.users WHERE id='${HOST}'`);
    const leftovers = query(`SELECT string_agg(format('%I.%I.%I', table_schema, table_name, column_name), ', ')
      FROM information_schema.columns c WHERE table_schema IN ('public','smarter_private','auth') AND udt_name IN ('uuid','_uuid')
      AND EXISTS (SELECT 1 FROM information_schema.tables t WHERE t.table_schema=c.table_schema AND t.table_name=c.table_name AND t.table_type='BASE TABLE')
      AND (xpath('/row/n/text()', query_to_xml(format('SELECT count(*) AS n FROM %I.%I WHERE %s',
        table_schema, table_name, CASE WHEN udt_name='uuid' THEN quote_ident(column_name)||'=''${HOST}''' ELSE '''${HOST}''=ANY('||quote_ident(column_name)||')' END),
        false, true, '')))[1]::text::int > 0`);
    assert.equal(leftovers, '', `no Home Games row still names the deleted account: ${leftovers}`);
    assert.equal(count(`commander_home_members WHERE host_private_note LIKE 'Always late%'`), 0, 'host notes about the account are gone');
    assert.equal(count(`hg_roster_info WHERE note='Brings the chips'`), 0);
    assert.equal(query(`SELECT is_active||'|'||coalesce(owner_id::text,'none') FROM commander_home_groups WHERE id='${id(160)}'`), 'false|none');
    assert.equal(query(`SELECT status FROM commander_home_games WHERE id='${id(161)}'`), 'cancelled');
    assert.equal(query(`SELECT status FROM commander_home_games WHERE title='Guest Hosted'`), 'cancelled', 'nights the person hosted in other groups are cancelled');
    assert.equal(count(`notifications WHERE type='home_game_cancelled' AND user_id='${PLAYER}'`), 2);
    assert.equal(count(`commander_home_seat_reservations WHERE user_id='${PLAYER}'`), 1, 'other players keep their seats');
    assert.equal(query(`SELECT allowed::text FROM hg_plans WHERE game_id='${g2Night}'`), `{${PLAYER}}`);
    assert.equal(count(`commander_home_members WHERE group_id='${G2}' AND role='owner' AND user_id='${HOST2}'`), 1, 'the other group is untouched');
    assert.throws(() => query(`UPDATE commander_home_groups SET is_active=true WHERE id='${id(160)}'`), /hg_owned_or_closed/, 'an ownerless group cannot reopen');

    // Closing (not deleting) an account ends what the person runs.
    as(GUEST, `SELECT hg_accept_terms('host',1)`);
    query(`INSERT INTO commander_home_groups(id,name,owner_id) VALUES('${id(170)}','Guest Room','${GUEST}');
      INSERT INTO commander_home_games(id,group_id,host_id) VALUES('${id(171)}','${id(170)}','${GUEST}');
      UPDATE profiles SET status='deleted' WHERE id='${GUEST}';`);
    assert.equal(query(`SELECT is_active FROM commander_home_groups WHERE id='${id(170)}'`), 'f');
    assert.equal(query(`SELECT status FROM commander_home_games WHERE id='${id(171)}'`), 'cancelled');
  } finally {
    if (started) execFileSync(tool('pg_ctl'), ['-D', data, '-m', 'immediate', 'stop'], { stdio: 'ignore' });
    rmSync(scratch, { recursive: true, force: true });
  }
});
