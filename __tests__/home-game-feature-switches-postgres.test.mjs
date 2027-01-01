// Home Games feature switches and the daily expiry sweep on PostgreSQL 17,
// installed from the exact migration files against production's own
// definitions of hg_smart_fill and hg_ops_watch.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import net from 'node:net';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { scratchRoot, postgresEnv } from './helpers/postgres-scratch.mjs';

const root = resolve(import.meta.dirname, '..');
const preimages = join(root, '__tests__/fixtures/home-game-feature-switch-preimages.sql');
const schema = join(root, 'supabase/migrations/20261218015901_home_game_feature_switches_schema.sql');
const migration = join(root, 'supabase/migrations/20261218020023_home_game_feature_switches.sql');
const admin = '33333333-3333-4333-8333-333333333333';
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

test('feature switches pause Fill My Game sends and the sweep removes only expired rows on PostgreSQL 17', async () => {
  const base = process.env.HOME_GAMES_OWNER_POSTGRES_ROOT || scratchRoot();
  assert.ok(base && existsSync(base) && tool('initdb') && tool('pg_ctl') && tool('psql'), 'Required PostgreSQL tools/root must exist; no skipped proof');
  const scratch = mkdtempSync(join(base, 'run-')); const data = join(scratch, 'data');
  const port = await portNumber(); let started = false;
  const args = ['-h','127.0.0.1','-p',String(port),'-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1','-Atq'];
  const query = (sql) => execFileSync(tool('psql'), [...args,'-c',sql], { encoding:'utf8', stdio:['ignore','pipe','pipe'] }).trim();
  const fails = (sql) => { try { query(sql); return null; } catch (e) { return String(e.stderr || e.message); } };
  try {
    execFileSync(tool('initdb'), ['-D',data,'-U','postgres','-A','trust','--no-locale','--encoding=UTF8'], {stdio:'ignore'});
    execFileSync(tool('pg_ctl'), ['-D',data,'-l',join(scratch,'postgres.log'),'-o',`-F -p ${port} -c listen_addresses=127.0.0.1 -c unix_socket_directories=''`,'-w','start'], {stdio:'ignore',env:postgresEnv()}); started=true;
    // The search_path production's definitions were read under, so they print identically.
    query(`ALTER DATABASE postgres SET search_path = "$user", public, extensions; ALTER DATABASE postgres SET check_function_bodies = off;`);
    query(`CREATE ROLE authenticated NOLOGIN; CREATE ROLE anon NOLOGIN; CREATE ROLE service_role NOLOGIN;
      CREATE SCHEMA auth; CREATE SCHEMA extensions; CREATE SCHEMA smarter_private;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      CREATE TABLE public.notifications(id uuid PRIMARY KEY);
      -- The row types hg_smart_fill declares; a send stops at the group lookup.
      CREATE TABLE public.commander_home_groups(id uuid PRIMARY KEY, is_active boolean, timezone text);
      CREATE TABLE public.commander_home_games(id uuid PRIMARY KEY, group_id uuid, status text, scheduled_date date, start_time time, timezone text);
      -- What hg_ops_watch reads, so the migration's own probe of it runs here too.
      CREATE TABLE public.push_outbox(created_at timestamptz, status text, event text);
      CREATE FUNCTION smarter_private.hg_ops_signal(alert text, firing boolean, evidence jsonb) RETURNS text LANGUAGE sql AS $$ SELECT 'clear' $$;
      CREATE TABLE public.hg_match_choices(member_id uuid);
      CREATE TABLE public.hg_alert_keys(k text);
      CREATE TABLE public.hg_ops_watch_state(id boolean PRIMARY KEY DEFAULT true CHECK(id), last_run timestamptz NOT NULL);
      INSERT INTO public.hg_ops_watch_state VALUES(true,'-infinity');
      CREATE TABLE public.hg_alert_emails(notification_id uuid PRIMARY KEY, status text, created_at timestamptz);
      CREATE TABLE public.hg_alert_fatigue(user_id uuid, day date, created_at timestamptz);
      CREATE TABLE public.hg_claim_failures_hourly(hour timestamptz, category text, attempts bigint);
      CREATE TABLE public.hg_trust_events(id bigint, kind text, at timestamptz);
      CREATE TABLE public.hg_setup_drafts(owner uuid PRIMARY KEY, updated_at timestamptz);
      CREATE TABLE public.hg_invitations(id uuid PRIMARY KEY, expires_at timestamptz);
      CREATE TABLE public.hg_seat_queue(id uuid PRIMARY KEY, game_id uuid, state text);
      CREATE TABLE public.hg_message_receipts(outbox_id uuid, issued timestamptz);
      CREATE TABLE public.hg_listing_views(group_id uuid, day date, views bigint);`);
    execFileSync(tool('psql'), [...args,'-f',preimages], { stdio:['ignore','pipe','pipe'] });
    assert.equal(query(`SELECT md5(pg_get_functiondef('public.hg_smart_fill(uuid,text,jsonb)'::regprocedure))`), '6c44103a799cdbfed2284e9190c245f1', 'the fixture is production\'s body');
    for (const file of [schema, migration]) execFileSync(tool('psql'), [...args,'-f',file], { stdio:['ignore','pipe','pipe'] });

    // Every switch starts on; a missing row also reads as on.
    assert.equal(query(`SELECT count(*) FROM public.hg_feature_switches WHERE enabled`), '4');
    assert.equal(query(`SELECT smarter_private.hg_feature_on('no_such_switch')`), 't');

    // Signed-in browsers may read the switches but never change them or call the setter.
    assert.equal(query(`SET ROLE authenticated; SELECT count(*) FILTER (WHERE enabled) FROM public.hg_feature_switches`), '4');
    assert.match(fails(`SET ROLE authenticated; SELECT reason, updated_by FROM public.hg_feature_switches`) || '', /permission denied/, 'who paused a feature and why stay with staff');
    assert.match(fails(`SET ROLE anon; SELECT key FROM public.hg_feature_switches`) || '', /permission denied/, 'nothing is granted to anon');
    assert.match(fails(`SET ROLE authenticated; UPDATE public.hg_feature_switches SET enabled=false`) || '', /permission denied/);
    assert.match(fails(`SET ROLE authenticated; SELECT public.hg_set_feature_switch('fill_my_game',false,'x',gen_random_uuid())`) || '', /permission denied/);
    assert.match(fails(`SET ROLE authenticated; SELECT smarter_private.hg_feature_on('fill_my_game')`) || '', /permission denied/);

    // A pause needs a reason; an unknown key is refused.
    assert.match(fails(`SELECT public.hg_set_feature_switch('fill_my_game',false,'  ','${admin}')`) || '', /REASON_REQUIRED/);
    assert.match(fails(`SELECT public.hg_set_feature_switch('no_such_switch',true,null,'${admin}')`) || '', /UNKNOWN_SWITCH/);

    // Fill My Game on: a send passes the switch and reaches the group lookup.
    const onError = fails(`SELECT public.hg_smart_fill(gen_random_uuid(),'send','{}'::jsonb)`) || '';
    assert.match(onError, /Group unavailable/, 'with the switch on, a send runs on to the group check');
    // Paused: a send is refused before anything is read; other actions still pass the switch.
    query(`SELECT public.hg_set_feature_switch('fill_my_game',false,'Duplicate invites reported','${admin}')`);
    assert.equal(query(`SELECT reason||'|'||updated_by FROM public.hg_feature_switches WHERE key='fill_my_game'`), `Duplicate invites reported|${admin}`);
    assert.match(fails(`SELECT public.hg_smart_fill(gen_random_uuid(),'send','{}'::jsonb)`) || '', /FEATURE_PAUSED/);
    assert.match(fails(`SELECT public.hg_smart_fill(gen_random_uuid(),'preview','{}'::jsonb)`) || '', /Group unavailable/, 'a preview is not paused');
    query(`SELECT public.hg_set_feature_switch('fill_my_game',true,null,'${admin}')`);
    assert.doesNotMatch(fails(`SELECT public.hg_smart_fill(gen_random_uuid(),'send','{}'::jsonb)`) || '', /FEATURE_PAUSED/);

    // The sweep: only rows past their window go, at most once a day.
    query(`INSERT INTO public.hg_alert_emails VALUES
        (gen_random_uuid(),'sent',now()-interval '31 days'),(gen_random_uuid(),'sent',now()-interval '29 days'),(gen_random_uuid(),'pending',now()-interval '40 days');
      INSERT INTO public.hg_alert_fatigue VALUES (gen_random_uuid(),current_date-15,now()),(gen_random_uuid(),current_date-13,now());
      INSERT INTO public.hg_claim_failures_hourly VALUES (now()-interval '46 days','x',1),(now()-interval '44 days','x',1);
      INSERT INTO public.hg_trust_events VALUES (1,'join',now()-interval '3 days'),(2,'join',now()-interval '1 day');
      INSERT INTO public.hg_setup_drafts VALUES (gen_random_uuid(),now()-interval '91 days'),(gen_random_uuid(),now()-interval '89 days');
      INSERT INTO public.hg_listing_views VALUES (gen_random_uuid(),current_date-401,1),(gen_random_uuid(),current_date-399,1);
      INSERT INTO public.hg_invitations VALUES (gen_random_uuid(),now()-interval '2 days'),(gen_random_uuid(),now()+interval '2 days');
      INSERT INTO public.commander_home_games(id,scheduled_date) VALUES ('aaaaaaaa-0000-4000-8000-000000000001',current_date-31),('aaaaaaaa-0000-4000-8000-000000000002',current_date-29);
      INSERT INTO public.hg_seat_queue VALUES
        (gen_random_uuid(),'aaaaaaaa-0000-4000-8000-000000000001','expired'),
        (gen_random_uuid(),'aaaaaaaa-0000-4000-8000-000000000001','claimed'),
        (gen_random_uuid(),'aaaaaaaa-0000-4000-8000-000000000002','declined');
      INSERT INTO public.hg_message_receipts VALUES (gen_random_uuid(),now()-interval '31 days'),(gen_random_uuid(),now()-interval '29 days');`);
    const first = JSON.parse(query(`SELECT smarter_private.hg_expire_old_rows()`));
    assert.deepEqual(first, { ran: true, alert_emails: 1, fatigue: 1, claim_failures: 1, trust_events: 1, setup_drafts: 1, listing_views: 1, invitations: 1, seat_offers: 1, message_receipts: 1 });
    assert.equal(query(`SELECT count(*) FROM public.hg_seat_queue WHERE state='claimed'`), '1', 'a claimed place is attendance history and stays');
    assert.equal(query(`SELECT count(*) FROM public.hg_alert_emails WHERE status='pending'`), '1', 'a pending email is never swept');
    assert.deepEqual(JSON.parse(query(`SELECT smarter_private.hg_expire_old_rows()`)), { ran: false }, 'once a day');
    for (const t of ['hg_alert_emails','hg_alert_fatigue','hg_claim_failures_hourly','hg_trust_events','hg_setup_drafts','hg_listing_views','hg_invitations','hg_seat_queue','hg_message_receipts'])
      assert.ok(Number(query(`SELECT count(*) FROM public.${t}`)) >= 1, `${t} keeps its recent rows`);
    // hg_ops_watch now calls the sweep after its five-minute gate.
    assert.match(query(`SELECT pg_get_functiondef('public.hg_ops_watch(boolean)'::regprocedure)`), /END IF;\n PERFORM smarter_private\.hg_expire_old_rows\(\);/);
  } finally {
    if (started) execFileSync(tool('pg_ctl'), ['-D',data,'-m','fast','-w','stop'], {stdio:'ignore'});
    rmSync(scratch, { recursive: true, force: true });
  }
});

test('imported games protect privacy and ownership through refresh, review and claim', async () => {
  const base = process.env.HOME_GAMES_OWNER_POSTGRES_ROOT || scratchRoot();
  assert.ok(base && existsSync(base) && tool('initdb') && tool('pg_ctl') && tool('psql'), 'Required PostgreSQL tools/root must exist; no skipped proof');
  const scratch = mkdtempSync(join(base, 'run-')); const data = join(scratch, 'data');
  const port = await portNumber(); let started = false;
  const args = ['-h','127.0.0.1','-p',String(port),'-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1','-Atq'];
  const query = (sql) => execFileSync(tool('psql'), [...args,'-c',sql], { encoding:'utf8', stdio:['ignore','pipe','pipe'] }).trim();
  const fails = (sql) => { try { query(sql); return null; } catch (e) { return String(e.stderr || e.message); } };
  try {
    execFileSync(tool('initdb'), ['-D',data,'-U','postgres','-A','trust','--no-locale','--encoding=UTF8'], {stdio:'ignore'});
    execFileSync(tool('pg_ctl'), ['-D',data,'-l',join(scratch,'postgres.log'),'-o',`-F -p ${port} -c listen_addresses=127.0.0.1 -c unix_socket_directories=''`,'-w','start'], {stdio:'ignore',env:postgresEnv()}); started=true;

    query(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE TABLE public.bug_report_routing(id boolean);
      CREATE TABLE public.commander_home_groups(id uuid PRIMARY KEY,owner_id uuid);
      CREATE SCHEMA auth;
      CREATE TABLE auth.users(id uuid,email text);`);
    const source = file => readFileSync(join(root,'supabase/migrations',file),'utf8');
    const original = source('20261226202555_one_block_covers_everything_and_reports_reach_staff.sql');
    query(original.slice(original.indexOf('CREATE FUNCTION public.fn_tell_staff_about_report()'), original.indexOf('END $fn$;',original.indexOf('CREATE FUNCTION public.fn_tell_staff_about_report()'))+10));
    query(source('20261230175335_pnm_game_request_routing.sql'));
    query(source('20261230175814_pnm_game_discovery.sql'));
    query(source('20261230180500_pnm_game_history_metrics.sql'));
    query(source('20261230180334_pnm_game_metro_search.sql'));
    const status = "SELECT public.pnm_game_search_budget(NULL,NULL,NULL,NULL)";
    for (const role of ['anon','authenticated']) {
      assert.match(fails('SET ROLE '+role+'; '+status), /permission denied/);
    }
    const reserve = (request, metro) => "SET ROLE service_role; SELECT public.pnm_game_search_budget(" +
      request + ",gen_random_uuid(),'" + metro + "','home')->>'status'";
    assert.equal(query(reserve("'" + admin + "'", 'austin')), 'reserved');
    assert.equal(query(reserve("'" + admin + "'", 'dallas')), 'duplicate');
    assert.equal(query(reserve('gen_random_uuid()', 'austin')), 'recent');
    assert.deepEqual(JSON.parse(query(status)).coverage, {});
    query("SET ROLE service_role; UPDATE public.pnm_game_search_runs SET result_count=0 WHERE id='" + admin + "'");
    assert.ok(JSON.parse(query(status)).coverage.austin);
    query("INSERT INTO public.pnm_game_search_runs SELECT gen_random_uuid(),gen_random_uuid(),'test','league',now(),NULL,true FROM generate_series(1,24)");
    assert.equal(query(reserve('gen_random_uuid()', 'houston')), 'exhausted');
    assert.equal(JSON.parse(query(status)).today, 25);
    // A game a person read carries its organizer, and a private host never carries a number.
    query(source('20270101103000_public_games_found_by_a_person.sql'));
    const contact = (fields) => `BEGIN; SET LOCAL ROLE service_role;
      INSERT INTO public.pnm_game_sources(id,url,format,city,state,country,timezone,permission,created_by,read_by) VALUES('${admin}','https://example.org/found','html','Joliet','IL','US','America/Chicago','Public page read by a person','${admin}','person');
      INSERT INTO public.pnm_game_imports(id,source_id,fingerprint,name,city,state,country,frequency,expires_at) VALUES('${admin}','${admin}',repeat('b',64),'League At Pub, Friday 7:00 PM','Joliet','IL','US','weekly',now()+interval '30 days');
      INSERT INTO public.pnm_game_contacts(listing_id,organizer,kind,phone,email,contact_url,proof_url,checked_on) VALUES('${admin}','League',${fields},'https://example.org/found','2027-01-01');
      SELECT read_by||':'||phone FROM public.pnm_game_sources JOIN public.pnm_game_imports i ON i.source_id=pnm_game_sources.id JOIN public.pnm_game_contacts ON listing_id=i.id; ROLLBACK;`;
    assert.match(query(contact("'bar','+18155550142','info@example.org',NULL")), /^person:\+18155550142$/m);
    for (const bad of ["'home_group','+18155550142',NULL,NULL", "'home_group',NULL,'me@example.org',NULL", "'bar',NULL,NULL,NULL", "'bar','815-555-0142',NULL,NULL", "'bar',NULL,NULL,'http://example.org'"]) {
      assert.match(fails(contact(bad)), /violates check constraint/, bad);
    }
    assert.equal(query("SELECT column_default FROM information_schema.columns WHERE table_name='pnm_game_sources' AND column_name='read_by'"), "'collector'::text");
    for(const role of ['anon','authenticated']){
      for(const table of ['pnm_game_contacts','pnm_game_requests','pnm_game_imports','pnm_game_sources','pnm_game_search_runs','pnm_game_history']){
        assert.match(fails('SET ROLE '+role+'; SELECT * FROM public.'+table), /permission denied/);
      }
    }
    query(`BEGIN;
insert into auth.users values(gen_random_uuid(),'sample@probe.smarter.poker');
DO $$
DECLARE s uuid; lid uuid; req uuid; a uuid; g uuid:=gen_random_uuid(); batch jsonb;
BEGIN
select id into a from auth.users;
insert into public.pnm_game_sources(url,format,city,state,country,timezone,permission,created_by)
values('https://example.org/events','json','Amarillo','TX','US','America/Chicago','Isolated regression fixture',a) returning id into s;
batch:=jsonb_build_array(jsonb_build_object('name','Amarillo NLH Home Game','fingerprint',repeat('a',64),'stakes','$1/$2','frequency','weekly','game_type','NLH'));
perform public.pnm_game_ingest(s,batch,0,clock_timestamp());
select id into strict lid from public.pnm_game_imports where status='review';
begin
insert into public.pnm_game_requests(listing_id,reporter_id,action,reason) values(lid,a,'report','Private review');
raise division_by_zero;
exception when raise_exception then if SQLERRM <> 'Listing unavailable' then raise; end if; end;
update public.pnm_game_imports set status='published',reviewed_by=a where id=lid;
perform public.pnm_game_ingest(s,batch,0,clock_timestamp());
if (select count(*) from public.pnm_game_imports where status='published')<>1 then raise exception 'duplicate'; end if;
insert into public.pnm_game_requests(listing_id,reporter_id,action,reason) values(lid,a,'claim','Evidence for review') returning id into req;
begin
perform public.pnm_game_resolve(req,a,'claim',g);
raise division_by_zero;
exception when raise_exception then if SQLERRM <> 'Claim requires verified group ownership' then raise; end if; end;
batch:=jsonb_set(batch,'{0,stakes}','"$2/$4"');
perform public.pnm_game_ingest(s,batch,0,clock_timestamp());
if (select status from public.pnm_game_imports where id=lid)<>'review' then raise exception 'changed data'; end if;
update public.pnm_game_imports set status='published',reviewed_by=a where id=lid;
insert into public.commander_home_groups values(g,a);
perform public.pnm_game_resolve(req,a,'claim',g);
perform public.pnm_game_ingest(s,batch,0,clock_timestamp());
if (select status from public.pnm_game_imports where id=lid)<>'claimed' then raise exception 'claim lost'; end if;
if (select count(*) from public.pnm_game_history where listing_id=lid)<>5 then raise exception 'missing or duplicated history'; end if;
if (public.pnm_game_metrics()#>>'{totals,claimed}')::int<>1 then raise exception 'missing claim'; end if;
END $$;
ROLLBACK;
`);
    // Why importServer.mjs sends recurring games without a date, checks an
    // empty batch and offers a renewal: this is what the installed function does.
    query(`BEGIN;
insert into auth.users values(gen_random_uuid(),'weekly@probe.smarter.poker');
DO $$
DECLARE s uuid; lid uuid; a uuid; undated jsonb; dated jsonb;
BEGIN
select id into a from auth.users;
insert into public.pnm_game_sources(url,format,city,state,country,timezone,permission,created_by)
values('https://example.org/weekly','json','Amarillo','TX','US','America/Chicago','Isolated regression fixture',a) returning id into s;
undated:=jsonb_build_array(jsonb_build_object('name','Amarillo NLH Home Game','fingerprint',repeat('b',64),'frequency','weekly','game_type','NLH'));
perform public.pnm_game_ingest(s,undated,0,clock_timestamp());
update public.pnm_game_imports set status='published',reviewed_by=a where source_id=s returning id into lid;
perform public.pnm_game_ingest(s,undated,0,clock_timestamp());
if (select status from public.pnm_game_imports where id=lid)<>'published' then raise exception 'undated weekly game returned to review'; end if;
dated:=jsonb_set(undated,'{0,starts_at}',to_jsonb(now()+interval '3 days'));
perform public.pnm_game_ingest(s,dated,0,clock_timestamp());
if (select status from public.pnm_game_imports where id=lid)<>'review' then raise exception 'a moving date no longer returns to review'; end if;
if (select expires_at from public.pnm_game_imports where id=lid)>now()+interval '4 days' then raise exception 'a dated game outlives its date'; end if;
perform public.pnm_game_ingest(s,undated,0,clock_timestamp());
perform public.pnm_game_ingest(s,'[]',0,clock_timestamp());
if (select expires_at from public.pnm_game_imports where id=lid)>clock_timestamp() then raise exception 'an empty batch no longer expires a source'; end if;
perform public.pnm_game_ingest(s,undated,0,clock_timestamp());
if (select expires_at from public.pnm_game_imports where id=lid)>clock_timestamp() then raise exception 'an unchanged ad revived itself'; end if;
update public.pnm_game_imports set status='review',reviewed_by=null,reviewed_at=null,starts_at=null,expires_at=now()+interval '30 days' where id=lid;
if public.pnm_game_ingest(s,undated,0,clock_timestamp())<>1 then raise exception 'a renewed listing is not seen again'; end if;
END $$;
ROLLBACK;
`);
  } finally {
    if (started) execFileSync(tool('pg_ctl'), ['-D',data,'-m','fast','-w','stop'], {stdio:'ignore'});
    rmSync(scratch, { recursive: true, force: true });
  }
});
