// Home Games round three on PostgreSQL 17 (2026-12-18): new-group and join
// switches, verified hosts, the address-view record, ratings, safety pages,
// underage flags, ownership hand-over, data exports, the sweep additions and
// the release check's group leaving the operations figures. The exact Club
// Arena files are installed over production's own table definitions and the
// production bodies they edit (fixtures read with pg_dump and
// pg_get_functiondef), with function bodies checked, so each file's own
// probes and md5 pins run here as they will in production.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import net from 'node:net';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { summarizeAddressViews } from '../src/lib/home-games/addressViews.mjs';
import { exportRoster, transferCandidates } from '../src/lib/home-games/hostTools.mjs';
import { reputationSummary } from '../src/lib/home-games/reputation.mjs';
import { scratchRoot, postgresEnv } from './helpers/postgres-scratch.mjs';

const root = resolve(import.meta.dirname, '..');
const fx = (f) => join(root, '__tests__/fixtures', f);
const mig = (f) => join(root, 'supabase/migrations', f);
const FILES = [fx('home-game-round3-prelude.sql'), mig('20261218015901_home_game_feature_switches_schema.sql'),
  fx('home-game-round3-switch-functions.sql'), mig('20261218041000_home_game_round3_schema.sql'), mig('20261218041100_home_game_round3.sql'), mig('20261218041200_home_game_group_gates_attach.sql')];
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
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [H, C, P, S, O, F, V, A, Q, R] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(id);
const [G1, G2, GF, LG, VG] = [101, 102, 103, 104, 105].map(id);
const [GM, GC, GO, GX, GY] = [201, 202, 203, 204, 205].map(id);

test('Home Games round three holds on PostgreSQL 17', async () => {
  const base = process.env.HOME_GAMES_OWNER_POSTGRES_ROOT || scratchRoot();
  assert.ok(base && existsSync(base) && tool('initdb') && tool('pg_ctl') && tool('psql'), 'Required PostgreSQL tools/root must exist; no skipped proof');
  const scratch = mkdtempSync(join(base, 'run-')); const data = join(scratch, 'data');
  const port = await portNumber(); let started = false;
  const args = ['-h','127.0.0.1','-p',String(port),'-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1','-Atq'];
  const query = (sql) => execFileSync(tool('psql'), [...args,'-c',sql], { encoding:'utf8', stdio:['ignore','pipe','pipe'] }).trim();
  const file = (f) => execFileSync(tool('psql'), [...args,'-f',f], { encoding:'utf8', stdio:['ignore','pipe','pipe'] });
  const fails = (sql) => { try { query(sql); return null; } catch (e) { return String(e.stderr || e.message); } };
  const as = (uid, role = 'authenticated') => `SELECT set_config('request.jwt.claim.sub','${uid}',false), set_config('request.jwt.claim.role','${role}',false) \\gset\n`;
  const call = (uid, sql, role) => query(`SELECT set_config('request.jwt.claim.sub','${uid}',false), set_config('request.jwt.claim.role','${role || 'authenticated'}',false); ${sql}`).split('\n').pop();
  const refuses = (uid, sql, code, role) => assert.match(fails(`SELECT set_config('request.jwt.claim.sub','${uid}',false), set_config('request.jwt.claim.role','${role || 'authenticated'}',false); ${sql}`) || 'no refusal', new RegExp(code), sql);
  const json = (uid, sql, role) => JSON.parse(call(uid, sql, role));
  try {
    execFileSync(tool('initdb'), ['-D',data,'-U','postgres','-A','trust','--no-locale','--encoding=UTF8'], {stdio:'ignore'});
    execFileSync(tool('pg_ctl'), ['-D',data,'-l',join(scratch,'postgres.log'),'-o',`-F -p ${port} -c listen_addresses=127.0.0.1 -c unix_socket_directories=''`,'-w','start'], {stdio:'ignore',env:postgresEnv()}); started = true;
    query(`CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN;
      CREATE SCHEMA auth; CREATE SCHEMA extensions; CREATE SCHEMA smarter_private;
      CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, raw_app_meta_data jsonb DEFAULT '{}', email_confirmed_at timestamptz, deleted_at timestamptz, banned_until timestamptz);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.role',true),'')$$;`);
    for (const f of FILES) file(f); // the files' own pre-flights, probes and md5 pins run here
    // Production's join trigger (the fixture tables carry no triggers).
    query(`CREATE TRIGGER a_hg_join_guard BEFORE INSERT OR UPDATE ON public.commander_home_members FOR EACH ROW EXECUTE FUNCTION smarter_private.hg_join_guard()`);

    // People and groups.
    query(`INSERT INTO auth.users(id,email,email_confirmed_at,raw_app_meta_data) VALUES
      ('${H}','h@example.org',now(),'{}'),('${C}','c@example.org',now(),'{}'),('${P}','p@example.org',now(),'{}'),
      ('${S}','s@example.org',now(),'{}'),('${O}','o@example.org',now(),'{}'),('${V}','v@example.org',now(),'{}'),
      ('${A}','a@example.org',now(),'{}'),('${F}','home-games-host@probe.smarter.poker',now(),'{"home_games_qualification_fixture":true}'),
      ('${Q}','someone@probe.smarter.poker',now(),'{}'),('${R}','r@gmail.com',now(),'{}');
      INSERT INTO public.profiles(id,username,phone_verified) VALUES ('${H}','Host',false),('${C}','CoHost',false),('${P}','Player',false),
       ('${S}','Stranger',false),('${O}','Other',false),('${V}','Verified',true),('${A}','Flagged',false),('${F}','Fixture',false),('${Q}','Probe',false),('${R}','Real',false);
      INSERT INTO public.hg_terms_acceptance(user_id,kind,version) VALUES ('${H}','host',1),('${O}','host',1),('${V}','host',1),('${F}','host',1),
       ('${P}','player_age',1),('${C}','player_age',1),('${S}','player_age',1),('${A}','player_age',1);
      INSERT INTO public.commander_home_groups(id,name,owner_id,is_private,is_active,timezone,settings,last_activity_at) VALUES
       ('${G1}','Group One','${H}',true,true,'America/Chicago','{}',now()),('${G2}','Group Two','${O}',true,true,'America/Chicago','{}',now()),
       ('${GF}','Home Games QA Table','${F}',true,true,'America/Chicago','{"qualification_fixture":true}',now());
      INSERT INTO public.commander_home_members(group_id,user_id,role,status,joined_at) VALUES
       ('${G1}','${H}','owner','approved',now()-interval '90 days'),('${G1}','${C}','admin','approved',now()-interval '60 days'),
       ('${G1}','${P}','member','approved',now()-interval '30 days'),('${G2}','${O}','owner','approved',now()),('${GF}','${F}','owner','approved',now());`);

    // 1. A paused new_groups refuses a new group; resuming lets it through.
    query(`SELECT public.hg_set_feature_switch('new_groups', false, 'test pause', '${H}')`);
    assert.match(fails(`INSERT INTO public.commander_home_groups(name,owner_id,is_private) VALUES ('Paused','${H}',true)`) || '', /FEATURE_PAUSED/);
    query(`SELECT public.hg_set_feature_switch('new_groups', true, null, '${H}')`);

    // 2. Public needs a verified phone; private and legacy public groups are untouched.
    assert.match(fails(`INSERT INTO public.commander_home_groups(name,owner_id,is_private) VALUES ('Public','${H}',false)`) || '', /HOST_VERIFICATION_REQUIRED/);
    assert.match(fails(`UPDATE public.commander_home_groups SET is_private=false WHERE id='${G1}'`) || '', /HOST_VERIFICATION_REQUIRED/);
    query(`INSERT INTO public.commander_home_groups(id,name,owner_id,is_private,is_active,last_activity_at) VALUES ('${VG}','Verified Game','${V}',false,true,now())`);
    query(`ALTER TABLE public.commander_home_groups DISABLE TRIGGER a_hg_group_gates;
      INSERT INTO public.commander_home_groups(id,name,owner_id,is_private,is_active,last_activity_at) VALUES ('${LG}','Legacy Public','${H}',false,true,now());
      ALTER TABLE public.commander_home_groups ENABLE TRIGGER a_hg_group_gates;
      UPDATE public.commander_home_groups SET name='Legacy Public Renamed' WHERE id='${LG}';
      INSERT INTO public.social_pages(name,page_type,owner_id,linked_entity_type,linked_entity_id,is_public,slug) VALUES
       ('Legacy','home_game','${H}','home_group','${LG}',true,'legacy'),('Verified','home_game','${V}','home_group','${VG}',true,'verified');`);
    refuses(H, `SELECT public.hg_listing('${LG}', '{"revision":"initial","listed":true,"accepting":false,"amenities":[]}')`, 'HOST_VERIFICATION_REQUIRED');
    const dir = json(S, `SELECT public.hg_night_directory(ARRAY['${LG}','${VG}']::uuid[])`);
    assert.equal(dir[LG].host_verified, false); assert.equal(dir[VG].host_verified, true);
    assert.deepEqual(json(S, `SELECT public.hg_hosts_verified(ARRAY['${LG}','${VG}','${G1}']::uuid[])`), { [LG]: false, [VG]: true });

    // 3. A paused joins refuses a join request.
    query(`SELECT public.hg_set_feature_switch('joins', false, 'test pause', '${H}')`);
    refuses(S, `INSERT INTO public.commander_home_members(group_id,user_id,role,status) VALUES ('${G1}','${S}','member','pending')`, 'FEATURE_PAUSED');
    query(`SELECT public.hg_set_feature_switch('joins', true, null, '${H}')`);
    call(S, `INSERT INTO public.commander_home_members(group_id,user_id,role,status) VALUES ('${G1}','${S}','member','pending')`);

    // 4. Underage flags hold joins until review; a confirmed flag holds them for good.
    call(A, `INSERT INTO public.commander_home_members(group_id,user_id,role,status) VALUES ('${G1}','${A}','member','pending')`);
    refuses(S, `SELECT public.hg_flag_underage('${G1}','${A}','looked young')`, 'NOT_ALLOWED');
    const flag = json(H, `SELECT public.hg_flag_underage('${G1}','${A}','looked young')`);
    assert.equal(json(C, `SELECT public.hg_flag_underage('${G1}','${A}','again')`).id, flag.id, 'one open flag per player and group');
    assert.equal(query(`SELECT count(*) FROM public.operational_alert_events WHERE source='home-games-safety' AND alertname='HomeGameAgeFlag' AND status='firing'`), '1');
    refuses(A, `INSERT INTO public.commander_home_members(group_id,user_id,role,status) VALUES ('${G2}','${A}','member','pending')`, 'AGE_REVIEW_PENDING');
    query(`SELECT public.hg_review_age_flag('${flag.id}','cleared','${O}')`);
    assert.equal(query(`SELECT count(*) FROM public.operational_alert_events WHERE source='home-games-safety' AND alertname='HomeGameAgeFlag' AND status='firing'`), '0', 'the review resolves the page');
    call(A, `INSERT INTO public.commander_home_members(group_id,user_id,role,status) VALUES ('${G2}','${A}','member','pending')`);
    const flag2 = json(H, `SELECT public.hg_flag_underage('${G1}','${A}',null)`);
    query(`SELECT public.hg_review_age_flag('${flag2.id}','confirmed','${O}')`);
    query(`INSERT INTO public.commander_home_groups(id,name,owner_id,is_private,is_active) VALUES ('${id(106)}','Group Three','${O}',true,true)`);
    refuses(A, `INSERT INTO public.commander_home_members(group_id,user_id,role,status) VALUES ('${id(106)}','${A}','member','pending')`, 'UNDERAGE_ACCOUNT');
    assert.match(fails(`SELECT public.hg_review_age_flag('${flag2.id}','cleared','${O}')`) || '', /FLAG_UNAVAILABLE/);

    // Games: one today, one finished yesterday, one finished ten days ago.
    query(`INSERT INTO public.commander_home_games(id,group_id,host_id,scheduled_date,start_time,status,timezone) VALUES
      ('${GM}','${G1}','${H}',(now() AT TIME ZONE 'America/Chicago')::date,'23:00','scheduled','America/Chicago'),
      ('${GC}','${G1}','${H}',(now() AT TIME ZONE 'America/Chicago')::date-1,'19:00','completed','America/Chicago'),
      ('${GO}','${G1}','${H}',(now() AT TIME ZONE 'America/Chicago')::date-10,'19:00','completed','America/Chicago');
      INSERT INTO public.commander_home_rsvps(game_id,user_id,response,checked_in_at) VALUES ('${GC}','${P}','yes',now()-interval '1 day'),('${GO}','${P}','yes',now()-interval '10 days');
      INSERT INTO public.commander_home_game_tables(id,game_id,table_number) VALUES ('${id(301)}','${GC}',1);
      INSERT INTO public.commander_home_seat_reservations(table_id,seat_event_id,seat_number,user_id,claimed_by_user_id,status) VALUES ('${id(301)}','${GC}',5,'${P}','${P}','no_show');`);

    // 5. Safety: members on game day page staff at once; staff resolve it.
    refuses(S, `SELECT public.hg_safety_alert('${GM}','unsafe','x')`, 'MEMBERS_ONLY');
    refuses(P, `SELECT public.hg_safety_alert('${GO}','unsafe','x')`, 'NOT_GAME_DAY');
    refuses(P, `SELECT public.hg_safety_alert('${GM}','fire','x')`, 'INVALID_REPORT');
    const alert = json(P, `SELECT public.hg_safety_alert('${GM}','unsafe','Someone is threatening players')`);
    assert.equal(query(`SELECT severity||'/'||status FROM public.operational_alert_events WHERE source='home-games-safety' AND event_key='safety:${alert.id}'`), 'critical/firing');
    query(`SELECT public.hg_resolve_safety_alert('${alert.id}','${O}')`);
    assert.equal(query(`SELECT status FROM public.operational_alert_events WHERE source='home-games-safety' AND event_key='safety:${alert.id}'`), 'resolved');
    for (let i = 0; i < 4; i += 1) call(P, `SELECT public.hg_safety_alert('${GM}','other',null)`);
    refuses(P, `SELECT public.hg_safety_alert('${GM}','other',null)`, 'RATE_LIMITED');

    // 6. Ratings between the host and players who attended, within seven days.
    call(H, `SELECT public.hg_rate('${GC}','${P}',true)`);
    call(P, `SELECT public.hg_rate('${GC}','${H}',true)`);
    refuses(H, `SELECT public.hg_rate('${GC}','${S}',false)`, 'RATING_NOT_ALLOWED');
    refuses(C, `SELECT public.hg_rate('${GC}','${P}',false)`, 'RATING_NOT_ALLOWED');
    refuses(H, `SELECT public.hg_rate('${GO}','${P}',true)`, 'RATING_CLOSED');
    refuses(H, `SELECT public.hg_rate('${GM}','${P}',true)`, 'RATING_CLOSED');
    assert.deepEqual(json(H, `SELECT public.hg_reputation('${P}')`), { up: 1, down: 0, games: 2, no_shows: 1 });
    assert.equal(json(P, `SELECT public.hg_reputation('${P}')`).up, 1, 'a player sees their own record');
    refuses(S, `SELECT public.hg_reputation('${P}')`, 'NOT_ALLOWED');

    // 7. Address views: an admitted reader of the arrival details is recorded once a day.
    query(`INSERT INTO public.hg_plans(game_id,location_name,address,directions,audience,hours) VALUES ('${GM}','House','1 Main St','Side door','members',0)`);
    assert.equal(json(P, `SELECT public.hg_planner('${G1}','${GM}')`).arrival.address, '1 Main St');
    json(P, `SELECT public.hg_planner('${G1}','${GM}')`);
    const log = json(C, `SELECT public.hg_address_view_log('${GM}')`);
    assert.equal(log.length, 1); assert.equal(log[0].viewer, P); assert.equal(log[0].source, 'planner');
    refuses(P, `SELECT public.hg_address_view_log('${GM}')`, 'NOT_ALLOWED');
    query(`SELECT public.hg_note_address_view('${GM}','${S}','route')`);
    assert.equal(json(O, `SELECT public.hg_address_view_log('${GM}')`, 'service_role').length, 2, 'staff read it with the service role');

    // 8. Exports: the player's own data; the host's roster without contact details.
    const mine = json(P, `SELECT public.hg_my_data_export()`);
    assert.ok(mine.memberships.length >= 1 && mine.rsvps.length === 2 && mine.seats.length === 1 && mine.ratingsGiven.length === 1);
    assert.ok(!JSON.stringify(mine).includes('host_private_note'));
    const roster = json(H, `SELECT public.hg_host_roster_export('${G1}')`);
    assert.ok(roster.members.some((m) => m.name === 'Player' && m.gamesAttended === 2 && m.noShows === 1));
    assert.ok(!/phone|email/i.test(JSON.stringify(roster)), 'no contact details in a roster export');
    refuses(P, `SELECT public.hg_host_roster_export('${G1}')`, 'NOT_ALLOWED');

    // The screens' own readers understand what the database really returns
    // (2026-12-18: the address log and the roster export were both read under
    // other names, so one said nobody had looked and the other saved no rows).
    assert.deepEqual(summarizeAddressViews(json(C, `SELECT public.hg_address_view_log('${GM}')`), new Set([P])).map((r) => [r.key, r.approved]).sort(), [[P, true], [S, false]].sort());
    const csv = await exportRoster({ rpc: async () => ({ data: roster, error: null }) }, G1);
    assert.match(csv, /^name,|,name,/); assert.equal(csv.trim().split('\r\n').length, roster.members.length + 1);
    assert.deepEqual(reputationSummary(json(H, `SELECT public.hg_reputation('${P}')`)), { up: 1, down: 0, noShows: 1, games: 2 });
    const rosterRows = JSON.parse(query(`SELECT jsonb_agg(m) FROM public.commander_home_members m WHERE group_id='${G1}'`));
    assert.deepEqual(transferCandidates(rosterRows, H).map((m) => m.user_id), [C], 'the choices offered are the ones the database accepts');

    // 9. Hand-over: only to an approved co-host; staff may do it too.
    refuses(P, `SELECT public.hg_transfer_group('${G1}','${C}')`, 'OWNER_REQUIRED');
    refuses(H, `SELECT public.hg_transfer_group('${G1}','${P}')`, 'TARGET_NOT_COHOST');
    call(H, `SELECT public.hg_transfer_group('${G1}','${C}')`);
    assert.equal(query(`SELECT owner_id FROM public.commander_home_groups WHERE id='${G1}'`), C);
    assert.equal(query(`SELECT string_agg(user_id||':'||role, ',' ORDER BY role) FROM public.commander_home_members WHERE group_id='${G1}' AND role IN ('owner','admin')`), `${H}:admin,${C}:owner`);
    call(O, `SELECT public.hg_transfer_group('${G1}','${H}')`, 'service_role');
    assert.equal(query(`SELECT owner_id FROM public.commander_home_groups WHERE id='${G1}'`), H);

    // 10. A departing owner's group passes to the longest-standing co-host, with its open game.
    query(`SELECT smarter_private.hg_account_leaves('${H}', false)`);
    assert.equal(query(`SELECT owner_id||'/'||is_active FROM public.commander_home_groups WHERE id='${G1}'`), `${C}/true`);
    assert.equal(query(`SELECT host_id||'/'||status FROM public.commander_home_games WHERE id='${GM}'`), `${C}/scheduled`);
    query(`SELECT smarter_private.hg_account_leaves('${O}', false)`);
    assert.equal(query(`SELECT is_active FROM public.commander_home_groups WHERE id='${G2}'`), 'f', 'no co-host: the group closes as before');

    // 11. The release check's group leaves the figures and its old test games go.
    query(`INSERT INTO public.commander_home_games(id,group_id,host_id,scheduled_date,start_time,status,cancelled_at) VALUES
       ('${GX}','${GF}','${F}',current_date-4,'20:00','cancelled',now()-interval '4 days'),('${GY}','${GF}','${F}',current_date,'20:00','cancelled',now()-interval '1 day');
      INSERT INTO public.notifications(id,user_id,type,title) VALUES ('${id(401)}','${F}','home_game','old'),('${id(402)}','${F}','home_game','new');
      INSERT INTO public.hg_alert_log(notification_id,group_id,kind,audience,created_at) VALUES ('${id(401)}','${GF}','cancelled','members',now()-interval '4 days'),('${id(402)}','${GF}','cancelled','members',now());
      INSERT INTO public.hg_address_views(game_id,viewer,day,source,viewed_at) VALUES ('${GC}','${P}',current_date-401,'planner',now()-interval '401 days');`);
    query(`INSERT INTO public.hg_ops_watch_state(id,last_run) VALUES (true, now()) ON CONFLICT (id) DO UPDATE SET last_expiry = NULL`);
    const swept = JSON.parse(query(`SELECT smarter_private.hg_expire_old_rows()`));
    assert.equal(swept.fixture_games, 1); assert.equal(swept.fixture_notices, 1); assert.equal(swept.address_views, 1);
    assert.equal(query(`SELECT count(*) FROM public.commander_home_games WHERE group_id='${GF}'`), '1', 'a recent test game stays');
    const real = query(`SELECT count(*) FROM public.commander_home_groups g WHERE g.is_active AND coalesce(g.settings->>'qualification_fixture', '') <> 'true'`);
    assert.equal(String(JSON.parse(query(`SELECT public.hg_plan_ops()`)).games), real, 'the fixture group is not a game in the figures');
    const today = JSON.parse(query(`SELECT public.hg_daily_summary(current_date)`));
    assert.ok(!(today.alertsCreated >= 1), 'fixture alerts are not counted');
    query(`UPDATE public.commander_home_groups SET settings='{"qualification_fixture":true}' WHERE id='${VG}'`);
    assert.equal(query(`SELECT smarter_private.hg_is_fixture_group('${VG}')`), 'f', 'only a service-marked fixture owner hides a group');

    // 12. Probe mailboxes never receive Home Games or rakeback email.
    assert.equal(query(`SELECT smarter_private.weekly_rakeback_email_destination('${Q}',NULL,'player') IS NULL`), 't');
    assert.equal(query(`SELECT smarter_private.weekly_rakeback_email_destination('${R}',NULL,'player')`), 'r@gmail.com');

    // Browsers hold nothing on the new tables, and anon executes nothing new.
    for (const t of ['hg_address_views','hg_game_feedback','hg_safety_alerts','hg_age_flags'])
      assert.equal(query(`SELECT has_table_privilege('authenticated','public.${t}','SELECT') OR has_table_privilege('anon','public.${t}','SELECT')`), 'f', t);
    assert.equal(query(`SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('public','smarter_private') AND p.prosecdef AND p.proname = ANY (ARRAY['hg_hosts_verified','hg_address_view_log','hg_note_address_view','hg_rate','hg_reputation','hg_safety_alert','hg_resolve_safety_alert','hg_flag_underage','hg_review_age_flag','hg_transfer_group','hg_my_data_export','hg_host_roster_export','hg_log_address_view','hg_move_ownership','hg_pass_groups_on','hg_resolve_page','hg_attended','hg_host_verified','hg_is_fixture_group','hg_group_gates','hg_listing','hg_night_directory','hg_account_leaves','hg_planner','hg_trust_limit','hg_plan_ops','hg_desk_ops','hg_journey_ops','hg_daily_summary','hg_expire_old_rows','hg_join_guard']) AND has_function_privilege('anon', p.oid, 'EXECUTE')`), '0');
    for (const f of ['hg_note_address_view(uuid,uuid,text)','hg_resolve_safety_alert(uuid,uuid)','hg_review_age_flag(uuid,text,uuid)'])
      assert.equal(query(`SELECT has_function_privilege('authenticated','public.${f}','EXECUTE')`), 'f', `${f} is staff only`);
  } finally {
    if (started) execFileSync(tool('pg_ctl'), ['-D',data,'-m','fast','-w','stop'], {stdio:'ignore'});
    rmSync(scratch, { recursive: true, force: true });
  }
});
