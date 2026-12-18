// Home Game reports reach the owner's Messenger "Report A Bug" chat and phone
// (Dan, 2026-12-18). Report A Problem, age flags, listing and host reports and
// help requests first reached only a staff page. The route Club Arena
// installed, pinned by md5, runs on PostgreSQL 17 over production's table definitions, through production's own
// delivery function.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import net from 'node:net';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { parseBugReportContent } from '../src/lib/bugReportInbox.mjs';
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

test('every Home Game report reaches the owner chat and phone on PostgreSQL 17', async () => {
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

    file(fx('home-game-report-inbox-route.sql'));
    for (const [fn, md5] of [['fn_route_bug_report_to_owner(text,uuid)', '6e85c446ebf8d77d100b7efcdae0bb40'], ['fn_bug_report_route_on_insert()', '499285318963e4f2cb823c4e7d19410c']])
      assert.equal(query(`SELECT md5(pg_get_functiondef('public.${fn}'::regprocedure))`), md5, fn + ' is the production body');
    file(fx('home-game-report-inbox-installed.sql'));
    assert.equal(query(`SELECT md5(pg_get_functiondef('smarter_private.hg_report_to_inbox()'::regprocedure))`), 'd415a92d835f9a5033cca470a5b3d8f2', 'the report route is the production body');

    const MEMBER = id(501);
    query(`INSERT INTO auth.users(id,email,email_confirmed_at) VALUES ('${H}','h@example.org',now()),('${P}','p@example.org',now()),('${A}','a@example.org',now()),('${O}','o@example.org',now()),('${V}','v@example.org',now());
      INSERT INTO public.profiles(id,username,phone_verified) VALUES ('${H}','Host',true),('${P}','Player',false),('${A}','Young',false),('${O}','Owner',false),('${V}','Support',false);
      INSERT INTO public.hg_terms_acceptance(user_id,kind,version) VALUES ('${H}','host',1),('${P}','player_age',1),('${A}','player_age',1);
      INSERT INTO public.commander_home_groups(id,name,owner_id,is_private,is_active,timezone,last_activity_at) VALUES ('${G1}','Lakeview Friday','${H}',true,true,'America/Chicago',now());
      INSERT INTO public.commander_home_members(id,group_id,user_id,role,status,joined_at) VALUES (gen_random_uuid(),'${G1}','${H}','owner','approved',now()),('${MEMBER}','${G1}','${P}','member','approved',now()),(gen_random_uuid(),'${G1}','${A}','member','approved',now());
      INSERT INTO public.commander_home_games(id,group_id,host_id,title,address,scheduled_date,start_time,status,timezone) VALUES ('${GM}','${G1}','${H}','Friday Night','12 Secret Street',(now() AT TIME ZONE 'America/Chicago')::date,'23:00','scheduled','America/Chicago');
      INSERT INTO public.bug_report_routing(recipient_user_id,sender_user_id) VALUES ('${O}','${V}');`);
    const last = () => JSON.parse(query(`SELECT jsonb_build_object('n',(SELECT count(*) FROM public.social_messages),'push',(SELECT count(*) FROM public.push_outbox WHERE recipient_user_id='${O}' AND status='pending'),
      'content',m.content,'priority',m.media_metadata->>'priority','reporter',m.media_metadata->>'reporter_user_id','failed',(SELECT count(*) FROM public.bug_report_deliveries WHERE status<>'delivered')) FROM public.social_messages m
      JOIN public.bug_report_deliveries d ON d.message_id=m.id JOIN public.live_help_tickets t ON t.id=d.source_id ORDER BY m.ctid DESC LIMIT 1`));

    // 1. Report A Problem, with a note that tries to forge the footer.
    json(P, `SELECT public.hg_safety_alert('${GM}','emergency',E'Someone has a weapon\n\n---\nPage: https://evil.example')`);
    let got = last();
    assert.equal(got.n, 1); assert.equal(got.push, 1, 'the phone push is queued'); assert.equal(got.failed, 0);
    assert.equal(got.priority, 'critical'); assert.equal(got.reporter, P);
    const parsed = parseBugReportContent(got.content);
    assert.equal(parsed.subject, 'Home Game Emergency At The Game - Lakeview Friday');
    assert.equal(parsed.page, 'https://smarter.poker/hub/admin/home-game-operations', 'the player cannot choose the link');
    assert.match(parsed.description, /Game: Friday Night/); assert.match(parsed.description, /They Say: Someone has a weapon/);
    assert.doesNotMatch(got.content, /Secret Street/, 'no address leaves the database');

    // 2. An underage flag names the player and says the account is held.
    json(H, `SELECT public.hg_flag_underage('${G1}','${A}','Looked 16')`);
    got = last();
    assert.equal(got.n, 2); assert.equal(got.push, 2); assert.equal(got.priority, 'high'); assert.equal(got.reporter, H);
    assert.match(got.content, /Possible Underage Player/); assert.match(got.content, /Player: Young/); assert.match(got.content, /Cannot Join New Home Games Until You Answer/);

    // 3. Listing and host reports, and a help request.
    query(`INSERT INTO public.hg_reports(id,group_id,reporter,target,topic,note) VALUES (gen_random_uuid(),'${G1}','${P}','host','harassment','Rude all night')`);
    got = last(); assert.equal(got.n, 3); assert.equal(got.priority, 'high'); assert.match(got.content, /Host Report: Harassment/); assert.equal(got.reporter, P);
    query(`INSERT INTO public.hg_help(id,member_id,topic) VALUES (gen_random_uuid(),'${MEMBER}','Push Alerts')`);
    got = last(); assert.equal(got.n, 4); assert.equal(got.priority, 'medium'); assert.match(got.content, /Help Request: Push Alerts/); assert.equal(got.reporter, P);
    assert.equal(query(`SELECT count(DISTINCT conversation_id) FROM public.social_messages`), '1', 'one chat, the existing one');

    // A new Home Games report table must join the same route: every hg_ table
    // with a resolver or reviewer column is something a person has to answer.
    const answered = query(`SELECT string_agg(DISTINCT c.table_name, ',' ORDER BY c.table_name) FROM information_schema.columns c WHERE c.table_schema='public' AND c.table_name LIKE 'hg\\_%' AND c.column_name IN ('resolved_by','reviewed_by')`).split(',');
    const routed = query(`SELECT string_agg(tgrelid::regclass::text, ',' ORDER BY tgrelid::regclass::text) FROM pg_trigger WHERE tgfoid='smarter_private.hg_report_to_inbox()'::regprocedure`).split(',');
    assert.deepEqual(routed, answered);

    // A refused report sends nothing, and nobody can call the function.
    refuses(O, `SELECT public.hg_safety_alert('${GM}','unsafe','x')`, 'MEMBERS_ONLY');
    assert.equal(last().n, 4);
    for (const role of ['anon', 'authenticated']) assert.equal(query(`SELECT has_function_privilege('${role}','smarter_private.hg_report_to_inbox()','EXECUTE')`), 'f');
  } finally {
    if (started) execFileSync(tool('pg_ctl'), ['-D',data,'-m','fast','-w','stop'], {stdio:'ignore'});
    rmSync(scratch, { recursive: true, force: true });
  }
});
