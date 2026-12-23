// Home Games saved searches and their alerts on PostgreSQL 17, installed from
// the exact migration files on top of production's own alert gate
// (smarter_private.hg_filter_alert at md5 b2af59b5..., the body
// 20261221123546_home_game_alert_room_clock installed and production held on
// 2026-12-22).
//
// Covers: the limit of eight, owner-only access, the one-time device import,
// coarse location storage and deletion, the claim (bounded, skip-locked,
// stamped), the baseline, one alert, no repeat, the 12 hour limit, the
// player's New Home Games preference, the six-a-day cap in both directions,
// the staff switch, members never alerted, and account deletion. The alert is
// followed to the phone: the notifications insert, the installed mirror into
// push_outbox, the installed hg_alert_dispatch, and the dispatcher's own gate.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import net from 'node:net';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { scratchRoot, postgresEnv } from './helpers/postgres-scratch.mjs';
import { gateDecision } from '../src/lib/push/push-gate.js';
import { homeGamePushActions } from '../src/lib/push/push-actions.mjs';
import { searchUsesLocation, alertBlocker, validSavedValue, sameSavedValue } from '../src/lib/home-games/savedSearchMatch.mjs';

const root = resolve(import.meta.dirname, '..');
const migrations = join(root, 'supabase/migrations');
const named = (suffix) => join(migrations, readdirSync(migrations).find((f) => f.endsWith(suffix)));
const schema = named('_home_game_saved_searches_schema.sql');
const functions = named('_home_game_saved_search_alerts.sql');
const checkedKey = named('_home_game_saved_search_checked.sql');
const largeFirstCheck = named('_home_game_saved_search_large_first_check.sql');
const switchSchema = join(migrations, '20261218015901_home_game_feature_switches_schema.sql');
const gateSource = readFileSync(join(migrations, '20261221123546_home_game_alert_room_clock.sql'), 'utf8');
const installedGate = gateSource.slice(gateSource.indexOf('CREATE OR REPLACE FUNCTION smarter_private.hg_filter_alert(n notifications)'),
  gateSource.indexOf('END $function$;') + 'END $function$;'.length);
const INSTALLED_GATE_MD5 = 'b2af59b5230054171f3d42932785611f';

// The path from the bell to the phone, as installed.
const mirrorSource = readFileSync(join(root, '__tests__/fixtures/notification-push-mirror-installed.sql'), 'utf8');
const actionsSource = readFileSync(join(migrations, '20261217031000_home_game_match_actions.sql'), 'utf8');
const dispatchStart = actionsSource.indexOf('CREATE OR REPLACE FUNCTION public.hg_alert_dispatch(p_ids uuid[])');
const installedDispatch = actionsSource.slice(dispatchStart, actionsSource.indexOf('END $function$;', dispatchStart) + 'END $function$;'.length);

const ann = '11111111-1111-4111-8111-111111111111';
const bob = '22222222-2222-4222-8222-222222222222';
const host = '33333333-3333-4333-8333-333333333333';
const g1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const g2 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
const g3 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3';
const hidden = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4';
const mine = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5';
const value = (over = {}) => ({ search: '', sortBy: 'default', prefs: {},
  filters: { radius: 'Any', gameType: 'all', format: 'all', selectedState: 'IL' }, ...over });
const lit = (v) => `'${JSON.stringify(v).replaceAll("'", "''")}'::jsonb`;

function tool(name) {
  return [process.env.PG17_BINDIR && join(process.env.PG17_BINDIR, name),
    join('/opt/homebrew/opt/postgresql@17/bin', name), join('/usr/lib/postgresql/17/bin', name)].filter(Boolean).find(existsSync);
}
async function portNumber() {
  const server = net.createServer();
  await new Promise((done, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', done); });
  const port = server.address().port;
  await new Promise((done) => server.close(done));
  return port;
}

test('saved searches live on the account and alert once, within every limit, on PostgreSQL 17', async () => {
  const base = process.env.HOME_GAMES_OWNER_POSTGRES_ROOT || scratchRoot();
  assert.ok(base && existsSync(base) && tool('initdb') && tool('pg_ctl') && tool('psql'), 'Required PostgreSQL tools/root must exist; no skipped proof');
  assert.match(execFileSync(tool('postgres'), ['--version'], { encoding: 'utf8' }), /\b17\./);
  const scratch = mkdtempSync(join(base, 'run-')); const data = join(scratch, 'data');
  const port = await portNumber(); let started = false;
  const args = ['-h', '127.0.0.1', '-p', String(port), '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-Atq'];
  const query = (sql) => execFileSync(tool('psql'), [...args, '-c', sql], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const fails = (sql) => { try { query(sql); return null; } catch (e) { return String(e.stderr || e.message); } };
  const apply = (file) => execFileSync(tool('psql'), [...args, '-f', file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const as = (id, sql) => query(`SET ROLE authenticated; SET request.jwt.claim.sub='${id}'; ${sql}`);
  const asFails = (id, sql) => fails(`SET ROLE authenticated; SET request.jwt.claim.sub='${id}'; ${sql}`);
  const service = (sql) => query(`SET ROLE service_role; ${sql}`);
  const list = (id) => JSON.parse(as(id, 'SELECT public.hg_my_saved_searches()'));
  const save = (id, name, v = value(), seen = []) => JSON.parse(as(id,
    `SELECT public.hg_save_search('${name}', ${lit(v)}, ARRAY[${seen.map((s) => `'${s}'`).join(',')}]::text[])`));
  const due = () => query(`UPDATE hg_saved_searches SET checked_at = now() - interval '31 minutes' WHERE alerts`);
  const claim = (limit = 20) => service(`SELECT coalesce(json_agg(c), '[]') FROM public.hg_claim_saved_search_alerts(${limit}) c`);
  const finish = (c, fresh, more) => JSON.parse(service(
    `SELECT public.hg_finish_saved_search_alert('${c.search_id}', '${c.claim_id}', ${lit(fresh)}${more === undefined ? '' : `, ${more}`})`));
  const sweep = (fresh, more) => { due(); const [c] = JSON.parse(claim()); assert.ok(c, 'a due search is claimed'); return finish(c, fresh, more); };
  const alerts = (id) => JSON.parse(query(`SELECT coalesce(json_agg(json_build_object('title', title, 'message', message, 'link', link, 'data', data) ORDER BY created_at, id), '[]')
    FROM notifications WHERE user_id='${id}' AND data->>'alert_kind'='saved_search'`));
  try {
    execFileSync(tool('initdb'), ['-D', data, '-U', 'postgres', '-A', 'trust', '--no-locale', '--encoding=UTF8'], { stdio: 'ignore' });
    execFileSync(tool('pg_ctl'), ['-D', data, '-l', join(scratch, 'postgres.log'), '-o', `-F -p ${port} -c listen_addresses=127.0.0.1 -c unix_socket_directories=''`, '-w', 'start'], { stdio: 'ignore', env: postgresEnv() }); started = true;
    // The search_path production's definitions were read under, so they print identically.
    query(`ALTER DATABASE postgres SET search_path = "$user", public, extensions; ALTER DATABASE postgres SET check_function_bodies = off;`);
    query(`CREATE ROLE authenticated NOLOGIN; CREATE ROLE anon NOLOGIN; CREATE ROLE service_role NOLOGIN;
      CREATE SCHEMA auth; CREATE SCHEMA extensions; CREATE SCHEMA smarter_private;
      GRANT USAGE ON SCHEMA smarter_private TO authenticated, anon, service_role;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      CREATE TABLE auth.users(id uuid PRIMARY KEY);
      INSERT INTO auth.users VALUES ('${ann}'),('${bob}'),('${host}');
      CREATE TABLE commander_home_groups(id uuid PRIMARY KEY, name text, owner_id uuid, is_active boolean, is_private boolean, timezone text NOT NULL);
      CREATE TABLE commander_home_games(id uuid PRIMARY KEY, group_id uuid, host_id uuid, status text, scheduled_date date, start_time time, timezone text);
      CREATE TABLE commander_home_members(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), group_id uuid, user_id uuid, status text, role text,
        banned_at timestamptz, notifications_enabled boolean, notify_new_games boolean, notify_game_reminders boolean,
        notify_rsvp_updates boolean, notify_announcements boolean);
      CREATE TABLE commander_home_group_follows(group_id uuid, user_id uuid, notify_new_games boolean, notify_announcements boolean);
      CREATE TABLE commander_home_rsvps(game_id uuid, user_id uuid, response text);
      CREATE TABLE social_pages(linked_entity_id text, linked_entity_type text, slug text, is_public boolean);
      CREATE TABLE user_notification_preferences(user_id uuid PRIMARY KEY, home_game_new_game_posted boolean, home_game_cancellations boolean,
        home_game_reminders boolean, home_game_announcements boolean, live_notifications boolean,
        home_game_rsvp_confirmations boolean, home_game_host_requests boolean);
      CREATE TABLE notifications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, type text, title text, message text,
        link text, data jsonb, read boolean, created_at timestamptz NOT NULL DEFAULT now());
      CREATE TABLE hg_alert_settings(group_id uuid, user_id uuid, host boolean, muted text[] DEFAULT '{}', frequency text,
        quiet_start time, quiet_end time, zone text);
      CREATE TABLE hg_alert_log(notification_id uuid PRIMARY KEY REFERENCES notifications(id) ON DELETE CASCADE, group_id uuid NOT NULL,
        kind text NOT NULL, audience text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
      CREATE TABLE hg_seat_queue(game_id uuid, user_id uuid, state text, offered_until timestamptz);
      CREATE TABLE hg_match_replies(game_id uuid, member_id uuid, reply text);
      CREATE TABLE hg_decisions(game_id uuid, confirmed_at timestamptz, lead_minutes int);
      CREATE TABLE hg_ops_watch_state(id boolean PRIMARY KEY DEFAULT true);
      -- As installed (20261217183142, 20261218020023, 20261216213000).
      CREATE FUNCTION smarter_private.hg_alert_urgent(kind text,purpose text) RETURNS boolean
      LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
       SELECT coalesce(kind IN ('cancelled','reserved','promoted')
         OR (kind='changed' AND coalesce(purpose,'') IN ('','location','confirmed')),false)
      $$;
      CREATE FUNCTION smarter_private.hg_match_eligible(e uuid, u uuid, topic text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true $$;
      CREATE FUNCTION smarter_private.hg_gate_alert() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
      SET search_path=public,extensions AS $$
      DECLARE filtered public.notifications%ROWTYPE;
      BEGIN
       filtered:=smarter_private.hg_filter_alert(NEW);
       IF filtered.id IS NULL THEN RETURN NULL; END IF;
       RETURN filtered;
      END $$;
      CREATE FUNCTION smarter_private.hg_log_alert() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
      SET search_path=public,extensions AS $$
      BEGIN
       INSERT INTO public.hg_alert_log(notification_id,group_id,kind,audience)
       VALUES(NEW.id,(NEW.data->>'group_id')::uuid,NEW.data->>'alert_kind',coalesce(NEW.data->>'audience','automatic'));
       RETURN NEW;
      END $$;`);
    apply(switchSchema);
    // Round three's two keys (20261218041000), so the list is production's six.
    query(`ALTER TABLE public.hg_feature_switches DROP CONSTRAINT hg_feature_switches_key_check;
      ALTER TABLE public.hg_feature_switches ADD CONSTRAINT hg_feature_switches_key_check
        CHECK (key IN ('fill_my_game','open_seats_nearby','stream_the_room','alert_email_fallback','new_groups','joins'));
      INSERT INTO public.hg_feature_switches (key) VALUES ('new_groups'), ('joins');
      CREATE FUNCTION smarter_private.hg_feature_on(p_key text) RETURNS boolean
      LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog, public AS $$
       SELECT coalesce((SELECT s.enabled FROM public.hg_feature_switches s WHERE s.key = p_key), true)
      $$;
      REVOKE ALL ON FUNCTION smarter_private.hg_feature_on(text) FROM PUBLIC, anon, authenticated;`);
    query(installedGate);
    query(`CREATE TRIGGER hg_home_alert_gate BEFORE INSERT ON public.notifications FOR EACH ROW
       WHEN (NEW.type IN ('home_game_new','home_game_new_followed','home_game_cancelled','home_game_rsvp','home_game_rsvp_confirmed',
         'home_game_waitlist_promoted','home_group_announcement','home_group_announcement_followed','home_game_reminder',
         'home_game_seat','home_game_live','home_game_table','home_game_late'))
       EXECUTE FUNCTION smarter_private.hg_gate_alert();
      CREATE TRIGGER hg_home_alert_log AFTER INSERT ON public.notifications FOR EACH ROW
       WHEN (NEW.type IN ('home_game_new','home_game_new_followed','home_game_cancelled','home_game_rsvp','home_game_rsvp_confirmed',
         'home_game_waitlist_promoted','home_group_announcement','home_group_announcement_followed','home_game_reminder',
         'home_game_seat','home_game_live','home_game_table','home_game_late') AND NEW.data ? 'alert_kind' AND NEW.data ? 'group_id')
       EXECUTE FUNCTION smarter_private.hg_log_alert();`);
    query(`ALTER TABLE notifications ADD COLUMN action_url text, ADD COLUMN actor_id uuid;
      CREATE TABLE push_outbox(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), recipient_user_id uuid, title text, body text, url text, event text, tag text,
        status text, failure_reason text, related_entity_id uuid, accounting_notification_id uuid, created_at timestamptz NOT NULL DEFAULT now());
      CREATE TABLE accounting_invoice_deliveries(invoice_id uuid, recipient_id uuid, delivery_mode text, message_id uuid, notification_id uuid);
      CREATE TABLE settlement_invoices(id uuid, invoice_number text, net_amount numeric, invoice_type text);
      CREATE TABLE social_messages(id uuid, conversation_id uuid, message_type text, media_metadata jsonb);
      CREATE TABLE social_conversation_participants(conversation_id uuid, user_id uuid);`);
    // Audience helpers of host invitations: not on this path, but PL/pgSQL resolves their names.
    query(`CREATE FUNCTION smarter_private.hg_repeat_member(e uuid,u uuid) RETURNS boolean LANGUAGE sql AS 'SELECT false';
      CREATE FUNCTION smarter_private.hg_seat_invite(e uuid,u uuid) RETURNS boolean LANGUAGE sql AS 'SELECT false';
      CREATE FUNCTION smarter_private.hg_fill_candidate(e uuid,u uuid,f boolean) RETURNS boolean LANGUAGE sql AS 'SELECT false';`);
    query(mirrorSource);
    query(installedDispatch);
    query(`REVOKE ALL ON FUNCTION public.hg_alert_dispatch(uuid[]) FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.hg_alert_dispatch(uuid[]) TO service_role;
      CREATE TRIGGER trg_mirror_notification_to_push_outbox AFTER INSERT ON public.notifications FOR EACH ROW EXECUTE FUNCTION public.fn_mirror_notification_to_push_outbox();`);
    const gateMd5 = `SELECT md5(pg_get_functiondef('smarter_private.hg_filter_alert(public.notifications)'::regprocedure))`;
    assert.equal(query(gateMd5), INSTALLED_GATE_MD5, 'the scratch gate is production\'s installed body');

    // The functions file refuses to run before its schema, and the schema
    // refuses a switch key list that is not production's six.
    assert.match((() => { try { apply(functions); return ''; } catch (e) { return String(e.stderr); } })(), /apply \d+_home_game_saved_searches_schema first/);
    query(`INSERT INTO commander_home_groups VALUES
      ('${g1}','Friday Game','${host}',true,false,'America/Chicago'),('${g2}','Sunday Game','${host}',true,false,'America/Chicago'),
      ('${g3}','Member Game','${host}',true,false,'America/Chicago'),('${hidden}','Private Game','${host}',true,true,'America/Chicago'),
      ('${mine}','Ann Hosts','${ann}',true,false,'America/Chicago');
      INSERT INTO social_pages VALUES ('${g1}','home_group','friday-game',true),('${g2}','home_group','sunday-game',true),
        ('${g3}','home_group','member-game',true),('${hidden}','home_group','private-game',true),('${mine}','home_group','ann-hosts',true);
      INSERT INTO commander_home_members(group_id,user_id,status,role) VALUES ('${g3}','${ann}','approved','member'),('${g1}','${bob}','approved','member');`);
    apply(schema);
    apply(functions);
    apply(checkedKey);
    apply(largeFirstCheck);
    const post = query(gateMd5);
    assert.notEqual(post, INSTALLED_GATE_MD5);
    assert.ok(readFileSync(functions, 'utf8').includes(`-- @live-proof: md5(pg_get_functiondef('smarter_private.hg_filter_alert(public.notifications)'::regprocedure)) = '${post}'`),
      `the functions file declares the gate's post-image ${post}`);
    // A second install is refused, not repeated.
    assert.match((() => { try { apply(schema); return ''; } catch (e) { return String(e.stderr); } })(), /already exists/);
    assert.match((() => { try { apply(functions); return ''; } catch (e) { return String(e.stderr); } })(), /already exists/);
    assert.equal(query(`SELECT count(*) FROM hg_saved_searches`), '0', 'the migration\'s probes left nothing behind');
    assert.equal(query(`SELECT enabled FROM hg_feature_switches WHERE key='saved_search_alerts'`), 't');

    // ---- access ---------------------------------------------------------
    assert.match(fails(`SET ROLE authenticated; SELECT * FROM public.hg_saved_searches`) || '', /permission denied/);
    assert.match(fails(`SET ROLE service_role; SELECT * FROM public.hg_saved_searches`) || '', /permission denied/);
    assert.match(fails(`SET ROLE anon; SELECT public.hg_my_saved_searches()`) || '', /permission denied/);
    assert.match(asFails(ann, `SELECT * FROM public.hg_claim_saved_search_alerts(5)`) || '', /permission denied/);
    assert.match(asFails(ann, `SELECT public.hg_finish_saved_search_alert(gen_random_uuid(), gen_random_uuid(), '[]')`) || '', /permission denied/);
    assert.match(asFails(ann, `SELECT smarter_private.hg_pushes_today('${ann}','UTC')`) || '', /permission denied/);
    assert.match(fails(`SET ROLE authenticated; SELECT public.hg_my_saved_searches()`) || '', /AUTH_REQUIRED/);

    // ---- save, validate, limit of eight ----------------------------------
    assert.deepEqual(list(ann), { limit: 8, alertsPaused: false, searches: [] });
    for (const bad of [{ ...value(), prefs: { day: 3 } }, { ...value(), filters: { radius: 'Any' } }, { search: 'x' }, [], 'text',
      { ...value(), search: 'x'.repeat(201) }])
      assert.match(asFails(ann, `SELECT public.hg_save_search('Bad', ${lit(bad)}, '{}')`) || '', /INVALID_SAVED_SEARCH/, JSON.stringify(bad).slice(0, 60));
    assert.match(asFails(ann, `SELECT public.hg_save_search('   ', ${lit(value())}, '{}')`) || '', /INVALID_SAVED_SEARCH/);
    assert.match(asFails(ann, `SELECT public.hg_save_search('${'n'.repeat(41)}', ${lit(value())}, '{}')`) || '', /INVALID_SAVED_SEARCH/);
    for (let i = 1; i <= 8; i += 1) save(ann, 'Search ' + i, value(), ['a:1']);
    assert.equal(list(ann).searches.length, 8);
    assert.match(asFails(ann, `SELECT public.hg_save_search('Search 9', ${lit(value())}, '{}')`) || '', /SAVED_SEARCH_LIMIT/);
    // The same name updates in place, even at the limit; names are trimmed.
    const updated = save(ann, '  Search 3 ', value({ search: 'Joliet' }), ['b:2']);
    assert.equal(updated.searches.length, 8);
    assert.equal(updated.searches[0].name, 'Search 3');
    assert.equal(updated.searches[0].value.search, 'Joliet');
    assert.deepEqual(updated.searches[0].seen, ['b:2']);
    // Eight simultaneous saves from an account with room for one: exactly one lands.
    const first = list(ann).searches.at(-1);
    as(ann, `SELECT public.hg_remove_saved_search('${first.id}')`);
    const racers = await Promise.all(Array.from({ length: 8 }, (_, i) => new Promise((done) => {
      const child = spawn(tool('psql'), [...args, '-c', `SET ROLE authenticated; SET request.jwt.claim.sub='${ann}'; SELECT public.hg_save_search('Race ${i}', ${lit(value())}, '{}')`], { stdio: 'ignore' });
      child.on('close', (code) => done(code));
    })));
    assert.equal(racers.filter((code) => code === 0).length, 1, 'one of eight racing saves fits the last place');
    assert.equal(list(ann).searches.length, 8);

    // ---- owner only ------------------------------------------------------
    const target = list(ann).searches.find((s) => s.name === 'Search 3');
    assert.deepEqual(list(bob).searches, []);
    assert.equal(JSON.parse(as(bob, `SELECT public.hg_remove_saved_search('${target.id}')`)).searches.length, 0);
    assert.equal(list(ann).searches.length, 8, 'another account cannot remove it');
    assert.match(asFails(bob, `SELECT public.hg_mark_saved_search_seen('${target.id}', '{x}')`) || '', /SAVED_SEARCH_NOT_FOUND/);
    assert.match(asFails(bob, `SELECT public.hg_set_saved_search_alerts('${target.id}', true)`) || '', /SAVED_SEARCH_NOT_FOUND/);

    // ---- mark seen merges, newest first ----------------------------------
    assert.deepEqual(JSON.parse(as(ann, `SELECT public.hg_mark_saved_search_seen('${target.id}', '{c:3,b:2}')`)).searches.find((s) => s.id === target.id).seen, ['c:3', 'b:2']);
    assert.match(asFails(ann, `SELECT public.hg_mark_saved_search_seen('${target.id}', ARRAY(SELECT 'f'||i FROM generate_series(1,501) i))`) || '', /INVALID_SAVED_SEARCH/);

    // ---- one-time device import ------------------------------------------
    query(`DELETE FROM hg_saved_searches WHERE user_id='${ann}' AND name LIKE 'Race%'`);
    query(`DELETE FROM hg_saved_searches WHERE user_id='${ann}' AND name IN ('Search 1','Search 2')`);
    const before = list(ann).searches.length; // room for 8 - before
    const imported = JSON.parse(as(ann, `SELECT public.hg_import_saved_searches(${lit([
      { name: 'Search 3', value: value({ search: 'Overwritten?' }), events: ['z:9'] }, // already on the account: kept as is
      { name: 'From Device', value: value(), events: ['d:1', 'd:2'] },
      { name: 'Unreadable', value: { search: 1 }, events: [] },
      { name: 'Second From Device', value: value({ filters: { radius: 25, gameType: 'all', format: 'all', selectedState: 'all' } }), events: [] },
      { name: 'Third From Device', value: value(), events: [] },
      { name: 'Fourth From Device', value: value(), events: [] },
    ])})`));
    assert.equal(imported.imported, 8 - before, 'the import stops at the limit');
    assert.equal(imported.searches.length, 8);
    assert.equal(imported.searches.find((s) => s.name === 'Search 3').value.search, 'Joliet', 'a name on the account wins');
    assert.deepEqual(imported.searches.find((s) => s.name === 'From Device').seen, ['d:1', 'd:2']);
    assert.ok(!imported.searches.some((s) => s.name === 'Unreadable'));
    assert.ok(imported.searches.every((s) => s.alerts === false && s.hasLocation === false), 'an import never opts in and never stores a point');
    assert.equal(JSON.parse(as(ann, `SELECT public.hg_import_saved_searches('[]')`)).imported, 0);
    assert.match(asFails(ann, `SELECT public.hg_import_saved_searches(${lit(Array.from({ length: 9 }, () => ({})))})`) || '', /INVALID_SAVED_SEARCH/);

    // ---- the SQL and JavaScript rules agree --------------------------------
    for (const v of [value(), value({ filters: { radius: 25, gameType: 'all', format: 'all', selectedState: 'all' } }),
      value({ filters: { radius: '50', gameType: 'all', format: 'all', selectedState: 'IL' } }),
      value({ filters: { radius: '', gameType: 'all', format: 'all', selectedState: 'all' } }),
      value({ prefs: { friends: true } }), value({ prefs: { now: true, open: true } }), value({ prefs: { friends: false, open: true } })]) {
      assert.equal(query(`SELECT smarter_private.hg_saved_search_needs_point(${lit(v)})`), searchUsesLocation(v) ? 't' : 'f', JSON.stringify(v.filters));
      assert.equal(query(`SELECT smarter_private.hg_saved_search_personal(${lit(v)})`), alertBlocker(v, { lat: 1, lng: 1 }) === 'personal' ? 't' : 'f', JSON.stringify(v.prefs));
      assert.equal(query(`SELECT smarter_private.hg_saved_search_value_ok(${lit(v)})`), validSavedValue(v) ? 't' : 'f');
    }

    // ---- coarse location: stored only on opt-in for a radius, then deleted -
    query(`DELETE FROM hg_saved_searches WHERE user_id='${ann}'`);
    const state = save(ann, 'Illinois Games').searches[0];
    const radius = save(ann, 'Near Me', value({ filters: { radius: 25, gameType: 'all', format: 'all', selectedState: 'all' } })).searches[0];
    const personal = save(ann, 'With Friends', value({ prefs: { friends: true } })).searches[0];
    const point = (id) => query(`SELECT coalesce(near_lat::text,'')||'|'||coalesce(near_lng::text,'')||'|'||CASE WHEN alerts THEN 't' ELSE 'f' END FROM hg_saved_searches WHERE id='${id}'`);
    assert.equal(point(radius.id), '||f', 'a saved search stores no location');
    assert.match(asFails(ann, `SELECT public.hg_set_saved_search_alerts('${radius.id}', true)`) || '', /LOCATION_REQUIRED/);
    assert.match(asFails(ann, `SELECT public.hg_set_saved_search_alerts('${radius.id}', true, 91, 0)`) || '', /LOCATION_REQUIRED/);
    assert.match(asFails(ann, `SELECT public.hg_set_saved_search_alerts('${personal.id}', true)`) || '', /SAVED_SEARCH_ALERT_UNAVAILABLE/);
    const on = JSON.parse(as(ann, `SELECT public.hg_set_saved_search_alerts('${radius.id}', true, 41.878113, -87.629799)`));
    assert.equal(point(radius.id), '41.88|-87.63|t', 'two decimals only');
    const shown = on.searches.find((s) => s.id === radius.id);
    assert.deepEqual([shown.alerts, shown.hasLocation], [true, true]);
    assert.ok(!JSON.stringify(on).includes('41.8') && !JSON.stringify(on).includes('87.6'), 'the point never returns to the browser');
    // A state search is alerted without location, and a point sent anyway is not kept.
    as(ann, `SELECT public.hg_set_saved_search_alerts('${state.id}', true, 41.878113, -87.629799)`);
    assert.equal(point(state.id), '||t');
    // The column cannot hold anything finer, and a point cannot exist without alerts.
    assert.equal(query(`UPDATE hg_saved_searches SET near_lat=41.123456, near_lng=-87.987654 WHERE id='${radius.id}' RETURNING near_lat||'|'||near_lng`), '41.12|-87.99');
    assert.match(fails(`UPDATE hg_saved_searches SET alerts=false WHERE id='${radius.id}'`) || '', /hg_saved_searches_point_needs_alerts/);
    assert.match(fails(`UPDATE hg_saved_searches SET near_lng=NULL WHERE id='${radius.id}'`) || '', /hg_saved_searches_point_is_whole/);
    // Changing the search to one without a radius deletes the point and keeps the alert.
    save(ann, 'Near Me', value());
    assert.equal(point(radius.id), '||t');
    // Changing it to a radius search with no point stored turns the alert off.
    save(ann, 'Near Me', value({ filters: { radius: 50, gameType: 'all', format: 'all', selectedState: 'all' } }));
    assert.equal(point(radius.id), '||f');
    as(ann, `SELECT public.hg_set_saved_search_alerts('${radius.id}', true, 41.878113, -87.629799)`);
    assert.equal(point(radius.id), '41.88|-87.63|t');
    // Adding a personal filter turns the alert off and deletes the point.
    save(ann, 'Near Me', value({ prefs: { now: true }, filters: { radius: 50, gameType: 'all', format: 'all', selectedState: 'all' } }));
    assert.equal(point(radius.id), '||f');
    save(ann, 'Near Me', value({ filters: { radius: 50, gameType: 'all', format: 'all', selectedState: 'all' } }));
    as(ann, `SELECT public.hg_set_saved_search_alerts('${radius.id}', true, 41.878113, -87.629799)`);
    as(ann, `SELECT public.hg_set_saved_search_alerts('${radius.id}', false)`);
    assert.equal(point(radius.id), '||f', 'turning alerts off deletes the point');
    as(ann, `SELECT public.hg_set_saved_search_alerts('${radius.id}', true, 41.878113, -87.629799)`);
    as(ann, `SELECT public.hg_remove_saved_search('${radius.id}')`);
    assert.equal(query(`SELECT count(*) FROM hg_saved_searches WHERE id='${radius.id}'`), '0', 'removing the search removes the point with it');
    as(ann, `SELECT public.hg_remove_saved_search('${personal.id}')`);

    // ---- the claim: only alerts on, only when due, bounded, never shared ---
    query(`DELETE FROM notifications`);
    const fresh1 = [{ group: g1, fp: `${g1}:2027-01-08:19:00:00:true` }];
    assert.equal(JSON.parse(claim()).length, 1, 'a search that was just opted in is due at once');
    assert.equal(JSON.parse(claim()).length, 0, 'the claim itself stamps the check: it is not due again');
    as(ann, `SELECT public.hg_set_saved_search_alerts('${state.id}', false)`);
    due();
    assert.equal(JSON.parse(claim()).length, 0, 'alerts off: never claimed');
    as(ann, `SELECT public.hg_set_saved_search_alerts('${state.id}', true)`);
    for (let i = 0; i < 5; i += 1) { const made = save(bob, 'Bob ' + i).searches.find((x) => x.name === 'Bob ' + i); as(bob, `SELECT public.hg_set_saved_search_alerts('${made.id}', true)`); }
    assert.equal(JSON.parse(claim(2)).length, 2, 'the claim is bounded');
    assert.equal(JSON.parse(claim(999)).length, 4, 'the rest, capped at fifty');
    // Skip locked: a run that holds two searches does not stop another run taking the others.
    query(`UPDATE hg_saved_searches SET checked_at = NULL WHERE alerts`);
    const holder = spawn(tool('psql'), [...args, '-c', `BEGIN; SET LOCAL ROLE service_role; SELECT count(*) FROM public.hg_claim_saved_search_alerts(2); SELECT pg_sleep(4); COMMIT;`], { stdio: 'ignore' });
    const held = new Promise((done) => holder.on('close', done));
    for (let i = 0; i < 40 && query(`SELECT count(*) FROM pg_locks l JOIN pg_class c ON c.oid=l.relation WHERE c.relname='hg_saved_searches' AND l.mode='RowExclusiveLock'`) === '0'; i += 1)
      await new Promise((done) => setTimeout(done, 100));
    const others = JSON.parse(claim());
    assert.equal(others.length, 4, 'the overlapping run takes only the searches the first run does not hold');
    assert.equal(await held, 0);
    assert.equal(query(`SELECT count(DISTINCT claim) FROM hg_saved_searches WHERE alerts`), '6', 'every search is held by exactly one claim');
    query(`DELETE FROM hg_saved_searches WHERE user_id='${bob}'`);

    // ---- baseline, one alert, no repeat ------------------------------------
    query(`UPDATE hg_saved_searches SET checked_at = NULL, claim = NULL WHERE id='${state.id}'`);
    const isChecked = () => JSON.parse(query(`SELECT smarter_private.hg_saved_search_list('${ann}')`)).searches.find((s) => s.id === state.id).checked;
    assert.equal(isChecked(), false, 'no sweep has finished a check yet');
    // More already matched than one check carries: the silent first check goes on.
    const earlier = [{ group: g1, fp: `${g1}:earlier` }];
    assert.equal(sweep(earlier, true).reason, 'baseline');
    assert.equal(isChecked(), false, 'games are still left to mark');
    assert.equal(alerts(ann).length, 0);
    // It always ends: at the 500 marks a search keeps, or when nothing new was marked.
    query(`UPDATE hg_saved_searches SET seen = ARRAY(SELECT 'm' || i FROM generate_series(1, 499) i) WHERE id='${state.id}'`);
    sweep(earlier, true);
    assert.equal(isChecked(), true, 'a full list of marks ends it');
    query(`UPDATE hg_saved_searches SET seen = ARRAY['${g1}:earlier'], baselined = false WHERE id='${state.id}'`);
    sweep(earlier, true);
    assert.equal(isChecked(), true, 'a check that marked nothing ends it');
    query(`UPDATE hg_saved_searches SET seen = '{}', baselined = false WHERE id='${state.id}'`);
    assert.deepEqual(sweep(fresh1), { ok: true, alerted: false, matches: 1, reason: 'baseline' });
    assert.equal(isChecked(), true, 'the player can see the server checked it');
    assert.equal(alerts(ann).length, 0, 'turning alerts on never announces what already matched');
    const fresh2 = [{ group: g2, fp: `${g2}:2027-01-10:18:00:00:true` }];
    const sent = sweep([...fresh1, ...fresh2]);
    assert.equal(sent.alerted, true);
    assert.equal(sent.matches, 1, 'the baselined game is not new');
    const [alert] = alerts(ann);
    assert.equal(alert.title, 'New Match For Your Saved Search');
    assert.equal(alert.message, '"Illinois Games" Has 1 New Game With An Open Seat.');
    assert.equal(alert.link, '/hub/home-games/sunday-game', 'one game links to its public page');
    assert.deepEqual(Object.keys(alert.data).sort(), ['alert_kind', 'count', 'groups', 'saved_search']);
    assert.ok(!('group_id' in alert.data) && !('game_id' in alert.data), 'no group_id or game_id: the membership rules never see it');
    assert.equal(query(`SELECT count(*) FROM hg_alert_log`), '0', 'nothing enters a host\'s delivery log');

    // ---- to the phone -------------------------------------------------------
    // The mirror queues exactly one push for it, and the dispatcher's own check
    // (hg_alert_dispatch, then the preference gate) lets it through.
    const queued = (id) => JSON.parse(query(`SELECT coalesce(json_agg(o ORDER BY o.created_at), '[]') FROM push_outbox o WHERE o.related_entity_id='${id}'`));
    const dispatch = (...ids) => JSON.parse(service(`SELECT public.hg_alert_dispatch(ARRAY[${ids.map((id) => `'${id}'`).join(',')}]::uuid[])`));
    const pushes = queued(sent.notification);
    assert.equal(pushes.length, 1, 'one alert, one push');
    const [push] = pushes;
    assert.deepEqual([push.recipient_user_id, push.event, push.status, push.title, push.body, push.url],
      [ann, 'home_game_new', 'pending', alert.title, alert.message, '/hub/home-games/sunday-game']);
    assert.deepEqual(dispatch(sent.notification), { [sent.notification]: { expires: null, intent: 'saved_search' } });
    const dispatcher = readFileSync(join(root, 'pages/api/cron/push-dispatch.js'), 'utf8');
    const homeEvents = new RegExp(dispatcher.match(/r\.related_entity_id &&\s*\/(\^\(home_game_.*\$)\/\.test\(r\.event\)/)[1]);
    assert.match(push.event, homeEvents, 'the dispatcher asks the database about it');
    const at = (iso) => ({ now: new Date(iso) });
    assert.equal(gateDecision({ prefs: { push_type_prefs: {} }, legacy: null }, push.event, at('2026-12-23T18:00:00Z')).allowed, true, 'at noon Central');
    assert.equal(gateDecision({ prefs: { push_type_prefs: {} }, legacy: null }, push.event, at('2026-12-23T08:00:00Z')).reason, 'quiet_hours', 'at 2 AM Central it waits in the bell');
    assert.equal(gateDecision({ prefs: null, legacy: { home_game_new_game_posted: false } }, push.event, at('2026-12-23T18:00:00Z')).allowed, false, 'the New Home Games preference stops the phone too');
    assert.equal(homeGamePushActions({ ...push, homeIntent: 'saved_search' }), null, 'no RSVP button for a game the player has not opened');
    // An opt-out after the alert was queued stops the push that is still waiting.
    query(`UPDATE hg_saved_searches SET alerts=false WHERE id='${state.id}'`);
    assert.deepEqual(dispatch(sent.notification), {}, 'turned off: not pushed');
    query(`UPDATE hg_saved_searches SET alerts=true WHERE id='${state.id}'`);
    query(`UPDATE commander_home_groups SET is_private=true WHERE id='${g2}'`);
    assert.deepEqual(dispatch(sent.notification), {}, 'no longer public: not pushed');
    query(`UPDATE commander_home_groups SET is_private=false WHERE id='${g2}'`);
    // What PostgreSQL returns for a saved value is still the search the page holds.
    assert.equal(sameSavedValue(list(ann).searches.find((s) => s.id === state.id).value, value()), true);

    // A retried or late finish with the same claim is refused.
    due(); const [again] = JSON.parse(claim());
    assert.equal(finish(again, [...fresh1, ...fresh2]).matches, 0, 'the next run finds nothing new');
    assert.deepEqual(finish(again, [{ group: g1, fp: 'brand:new' }]), { ok: false, reason: 'claim_lost' });
    assert.equal(alerts(ann).length, 1);

    // ---- 12 hours: held, then announced once -------------------------------
    const fresh3 = [{ group: g1, fp: `${g1}:2027-01-15:19:00:00:true` }, { group: g2, fp: `${g2}:2027-01-17:18:00:00:true` }];
    assert.deepEqual(sweep(fresh3), { ok: true, alerted: false, matches: 2, reason: 'recently_alerted' });
    assert.equal(alerts(ann).length, 1);
    query(`UPDATE hg_saved_searches SET alerted_at = now() - interval '12 hours 1 minute' WHERE id='${state.id}'`);
    assert.equal(sweep(fresh3).alerted, true);
    const second = alerts(ann)[1];
    assert.equal(second.message, '"Illinois Games" Has 2 New Games With Open Seats.');
    assert.equal(second.link, '/hub/home-games?saved=' + state.id, 'several games link to the search');
    assert.deepEqual(second.data.groups, [g1, g2]);
    query(`UPDATE hg_saved_searches SET alerted_at = now() - interval '13 hours' WHERE id='${state.id}'`);
    assert.equal(sweep(fresh3).matches, 0, 'never announced twice');

    // ---- what is never announced -------------------------------------------
    const never = [{ group: g3, fp: 'member:1' }, { group: hidden, fp: 'private:1' }, { group: mine, fp: 'own:1' },
      { group: 'not-a-uuid', fp: 'bad:1' }, { group: g1 }, { group: '99999999-9999-4999-8999-999999999999', fp: 'gone:1' }];
    assert.equal(sweep(never).matches, 0, 'a group the player is in, owns, or that is not listed is never announced');
    // Marked seen on the screen: not announced either.
    as(ann, `SELECT public.hg_mark_saved_search_seen('${state.id}', '{screen:1}')`);
    assert.equal(sweep([{ group: g1, fp: 'screen:1' }]).matches, 0);
    assert.equal(alerts(ann).length, 2);

    // ---- the player's New Home Games preference ----------------------------
    query(`INSERT INTO user_notification_preferences(user_id, home_game_new_game_posted) VALUES ('${ann}', false)`);
    const fresh4 = [{ group: g1, fp: 'pref:1' }];
    assert.deepEqual(sweep(fresh4), { ok: true, alerted: false, matches: 1, reason: 'not_permitted' });
    assert.equal(alerts(ann).length, 2, 'the preference is honored');
    query(`UPDATE user_notification_preferences SET home_game_new_game_posted = true WHERE user_id='${ann}'`);
    assert.equal(sweep(fresh4).alerted, true, 'held while the preference was off, announced once it is on');
    assert.equal(alerts(ann).length, 3);

    // ---- the staff switch --------------------------------------------------
    query(`UPDATE hg_feature_switches SET enabled=false WHERE key='saved_search_alerts'`);
    due();
    assert.equal(JSON.parse(claim()).length, 0, 'paused: nothing is claimed');
    assert.equal(list(ann).alertsPaused, true);
    assert.equal(save(ann, 'Saved While Paused').searches.length, 2, 'saving still works');
    // A push for an alert created before the pause is refused at dispatch.
    assert.equal(query(`SELECT (smarter_private.hg_filter_alert(n)).id IS NULL FROM notifications n WHERE n.user_id='${ann}' AND n.data->>'alert_kind'='saved_search' LIMIT 1`), 't');
    query(`UPDATE hg_feature_switches SET enabled=true WHERE key='saved_search_alerts'`);
    assert.equal(list(ann).alertsPaused, false);

    // ---- the six-a-day cap, in both directions ------------------------------
    query(`DELETE FROM notifications; UPDATE hg_saved_searches SET alerted_at = NULL WHERE id='${state.id}'`);
    query(`INSERT INTO commander_home_members(group_id,user_id,status,role) VALUES ('${mine}','${bob}','approved','member')`);
    const groupAlert = (who, gid, kind = 'table') => query(`INSERT INTO notifications(user_id,type,title,message,link,data,read)
      VALUES('${who}','home_game_table','T','M','/x',jsonb_build_object('group_id','${gid}','alert_kind','${kind}'),false)`);
    // (a) A saved search alert counts toward a member's later group alerts.
    for (let i = 0; i < 5; i += 1) groupAlert(ann, g3);
    assert.equal(query(`SELECT smarter_private.hg_pushes_today('${ann}','America/Chicago')`), '5');
    assert.equal(sweep([{ group: g1, fp: 'cap:1' }]).alerted, true);
    assert.equal(alerts(ann).at(-1).data._push, undefined, 'the sixth push of the day is still a push');
    assert.equal(query(`SELECT smarter_private.hg_pushes_today('${ann}','America/Chicago')`), '6', 'and it counts');
    groupAlert(ann, g3);
    assert.equal(query(`SELECT data->>'_push'||'|'||(data->>'hg_capped') FROM notifications WHERE user_id='${ann}' ORDER BY created_at DESC, id DESC LIMIT 1`),
      'in_app_only|true', 'a group alert after it is kept in the bell');
    // (b) A saved search alert respects a cap group alerts already reached.
    query(`UPDATE hg_saved_searches SET alerted_at = NULL WHERE id='${state.id}'`);
    assert.equal(sweep([{ group: g1, fp: 'cap:2' }]).alerted, true);
    assert.deepEqual([alerts(ann).at(-1).data._push, alerts(ann).at(-1).data.hg_capped], ['in_app_only', true], 'capped: in the bell, not pushed');
    assert.equal(query(`SELECT count(*) FROM push_outbox o JOIN notifications n ON n.id=o.related_entity_id WHERE n.data->>'hg_capped'='true'`), '0', 'and never queued for the phone');
    // Urgent group alerts are never counted, and yesterday's pushes do not count today.
    query(`DELETE FROM notifications`);
    for (let i = 0; i < 7; i += 1) groupAlert(ann, g3, 'cancelled');
    assert.equal(query(`SELECT smarter_private.hg_pushes_today('${ann}','America/Chicago')`), '0');
    query(`UPDATE hg_saved_searches SET alerted_at = NULL WHERE id='${state.id}'`);
    assert.equal(sweep([{ group: g1, fp: 'cap:3' }]).alerted, true);
    query(`UPDATE notifications SET created_at = created_at - interval '2 days'`);
    assert.equal(query(`SELECT smarter_private.hg_pushes_today('${ann}','America/Chicago')`), '0');
    // The dispatch-time recheck never flips a decision made at insert.
    assert.equal(query(`SELECT (smarter_private.hg_filter_alert(n)).data ? '_push' FROM notifications n WHERE n.data->>'fp' IS NULL AND n.data->>'alert_kind'='saved_search' LIMIT 1`), 'f');
    // The group path is otherwise unchanged: a non-member's group alert is still dropped.
    groupAlert(ann, g1);
    assert.equal(query(`SELECT count(*) FROM notifications WHERE user_id='${ann}' AND data->>'group_id'='${g1}'`), '0');

    // ---- account deletion ---------------------------------------------------
    assert.equal(query(`SELECT string_agg(a.attname, ',' ORDER BY a.attname) FROM pg_attribute a
      WHERE a.attrelid='public.hg_saved_searches'::regclass AND a.atttypid='uuid'::regtype AND NOT a.attisdropped AND a.attnum > 0`), 'claim,id,user_id',
      'the only account column is user_id');
    assert.equal(query(`SELECT confdeltype FROM pg_constraint WHERE conrelid='public.hg_saved_searches'::regclass AND contype='f'`), 'c', 'ON DELETE CASCADE');
    assert.ok(Number(query(`SELECT count(*) FROM hg_saved_searches WHERE user_id='${ann}'`)) > 0);
    query(`DELETE FROM auth.users WHERE id='${ann}'`);
    assert.equal(query(`SELECT count(*) FROM hg_saved_searches WHERE user_id='${ann}'`), '0', 'deleting the account deletes its searches');
  } finally {
    if (started) { try { execFileSync(tool('pg_ctl'), ['-D', data, '-m', 'immediate', 'stop'], { stdio: 'ignore' }); } catch { /* already stopped */ } }
    rmSync(scratch, { recursive: true, force: true });
  }
});
