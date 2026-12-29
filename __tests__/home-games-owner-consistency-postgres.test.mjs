import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import net from 'node:net';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { scratchRoot, postgresEnv } from './helpers/postgres-scratch.mjs';

const root = resolve(import.meta.dirname, '..');
const migration = join(root, 'supabase/migrations/20261010190000_home_games_owner_consistency_context.sql');
// This definition's exact catalog hash was independently read from the installed
// database at 18:57:01Z. The migration refuses any historical/current drift.
const snapshot = readFileSync(join(root, 'supabase/migrations/ZZZZ_snapshot_home_games_schema.sql'), 'utf8');
const original = snapshot.match(/CREATE OR REPLACE FUNCTION public\.verify_home_group_owner_consistency\(\)[\s\S]*?\$function\$[\s\S]*?\$function\$/)[0] + ';';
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
test('pending public membership preserves authoritative owner integrity on PostgreSQL 17', async () => {
  const base = scratchRoot('HOME_GAMES_OWNER_POSTGRES_ROOT');
  assert.ok(base && existsSync(base) && tool('initdb') && tool('pg_ctl') && tool('psql'), 'Required PostgreSQL tools/root must exist; no skipped proof');
  assert.match(execFileSync(tool('postgres'), ['--version'], { encoding: 'utf8' }), /\b17\./);
  const scratch = mkdtempSync(join(base, 'run-')); const data = join(scratch, 'data');
  const port = await portNumber(); let started = false;
  const args = ['-h','127.0.0.1','-p',String(port),'-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1','-v','VERBOSITY=verbose','-Atq'];
  const query = sql => execFileSync(tool('psql'), [...args,'-c',sql], { encoding:'utf8', stdio:['ignore','pipe','pipe'] }).trim();
  const apply = () => execFileSync(tool('psql'), [...args,'--single-transaction','-f',migration], { encoding:'utf8', stdio:['ignore','pipe','pipe'] });
  const caller = (id, sql) => query(`SET ROLE authenticated; SET request.jwt.claim.sub='${id}'; ${sql}`);
  const joinPending = () => caller(pending, `BEGIN; INSERT INTO commander_home_members VALUES ('${group}','${pending}','pending','member'); COMMIT;`);
  const unchanged = () => query(`SELECT jsonb_build_object('acl',p.proacl,'owner',p.proowner,'binding',(SELECT pg_get_triggerdef(oid) FROM pg_trigger WHERE tgfoid=p.oid),'policies',(SELECT jsonb_agg(to_jsonb(q) ORDER BY polname) FROM pg_policy q WHERE polrelid IN ('commander_home_groups'::regclass,'commander_home_members'::regclass)),'rls',(SELECT jsonb_agg(jsonb_build_object('name',relname,'rls',relrowsecurity,'force',relforcerowsecurity) ORDER BY relname) FROM pg_class WHERE oid IN ('commander_home_groups'::regclass,'commander_home_members'::regclass))) FROM pg_proc p WHERE p.oid='verify_home_group_owner_consistency()'::regprocedure;`);
  try {
    execFileSync(tool('initdb'), ['-D',data,'-U','postgres','-A','trust','--no-locale','--encoding=UTF8'], {stdio:'ignore'});
    execFileSync(tool('pg_ctl'), ['-D',data,'-l',join(scratch,'postgres.log'),'-o',`-F -p ${port} -c listen_addresses=127.0.0.1 -c unix_socket_directories=''`,'-w','start'], {stdio:'ignore',env:postgresEnv()}); started=true;
    query(`CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN; CREATE ROLE anon NOLOGIN;
      CREATE SCHEMA auth; CREATE SCHEMA extensions;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      GRANT USAGE ON SCHEMA auth TO authenticated; GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated;
      CREATE TABLE commander_home_groups(id uuid PRIMARY KEY,owner_id uuid,is_private boolean);
      CREATE TABLE commander_home_members(group_id uuid,user_id uuid,status text,role text,PRIMARY KEY(group_id,user_id));
      CREATE FUNCTION fn_home_is_group_staff(p_user uuid,p_group uuid) RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=public,extensions AS $$SELECT EXISTS(SELECT 1 FROM public.commander_home_groups WHERE id=p_group AND owner_id=p_user) OR EXISTS(SELECT 1 FROM public.commander_home_members WHERE group_id=p_group AND user_id=p_user AND status='approved' AND role IN ('owner','admin'))$$;
      ALTER TABLE commander_home_groups ENABLE ROW LEVEL SECURITY; ALTER TABLE commander_home_members ENABLE ROW LEVEL SECURITY;
      ALTER TABLE commander_home_groups FORCE ROW LEVEL SECURITY; ALTER TABLE commander_home_members FORCE ROW LEVEL SECURITY;
      CREATE POLICY home_groups_select ON commander_home_groups FOR SELECT USING (NOT is_private OR owner_id=auth.uid() OR id IN(SELECT group_id FROM commander_home_members WHERE user_id=auth.uid() AND status='approved'));
      CREATE POLICY home_members_host_sees_group ON commander_home_members FOR SELECT USING (user_id=auth.uid() OR fn_home_is_group_staff(auth.uid(),group_id));
      CREATE POLICY home_members_insert ON commander_home_members FOR INSERT WITH CHECK(user_id=auth.uid() OR fn_home_is_group_staff(auth.uid(),group_id));
      CREATE POLICY home_members_update ON commander_home_members FOR UPDATE USING(user_id=auth.uid() OR fn_home_is_group_staff(auth.uid(),group_id)) WITH CHECK(user_id=auth.uid() OR fn_home_is_group_staff(auth.uid(),group_id));
      CREATE POLICY home_members_delete ON commander_home_members FOR DELETE USING(user_id=auth.uid() OR fn_home_is_group_staff(auth.uid(),group_id));
      GRANT SELECT ON commander_home_groups TO authenticated; GRANT SELECT,INSERT,UPDATE,DELETE ON commander_home_members TO authenticated;
      INSERT INTO commander_home_groups VALUES ('${group}','${owner}',false);
      INSERT INTO commander_home_members VALUES ('${group}','${owner}','approved','owner');
      ${original}
      REVOKE ALL ON FUNCTION verify_home_group_owner_consistency() FROM PUBLIC; GRANT EXECUTE ON FUNCTION verify_home_group_owner_consistency() TO service_role;
      CREATE CONSTRAINT TRIGGER trg_verify_home_group_owner_consistency AFTER INSERT OR DELETE OR UPDATE ON commander_home_members DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION verify_home_group_owner_consistency();`);
    assert.equal(query("SELECT md5(pg_get_functiondef('verify_home_group_owner_consistency()'::regprocedure));"),'36996fe4ad8517a9cc096c17ef3e66f4','exact installed preimage');
    assert.equal(caller(pending,`SELECT count(*) FROM commander_home_groups;`),'1');
    assert.equal(caller(pending,`SELECT count(*) FROM commander_home_members WHERE role='owner';`),'0');
    assert.throws(joinPending,/23514: Home group .* has no owner-member row/,'real deferred original failure at COMMIT');
    assert.equal(query(`SELECT count(*) FROM commander_home_members WHERE user_id='${pending}';`),'0','failed join rolled back');
    const preimage=unchanged();
    for (const [change,restore] of [
      ['ALTER FUNCTION verify_home_group_owner_consistency() SET search_path=public;', 'ALTER FUNCTION verify_home_group_owner_consistency() SET search_path=public,pg_temp;'],
      ['GRANT EXECUTE ON FUNCTION verify_home_group_owner_consistency() TO authenticated;', 'REVOKE EXECUTE ON FUNCTION verify_home_group_owner_consistency() FROM authenticated;'],
      ['ALTER TABLE commander_home_members DISABLE TRIGGER trg_verify_home_group_owner_consistency;', 'ALTER TABLE commander_home_members ENABLE TRIGGER trg_verify_home_group_owner_consistency;'],
    ]) { query(change); assert.throws(apply,/contract drifted|binding drifted/); query(restore); }
    apply(); assert.equal(unchanged(),preimage,'ACL, owner, deferred trigger and RLS unchanged');
    assert.equal(query("SELECT prosecdef AND proconfig=ARRAY['search_path=public, extensions'] FROM pg_proc WHERE oid='verify_home_group_owner_consistency()'::regprocedure;"),'t');
    joinPending();
    assert.equal(query(`SELECT status FROM commander_home_members WHERE user_id='${pending}';`),'pending');
    assert.equal(caller(pending,`SELECT count(*) FROM commander_home_members WHERE role='owner';`),'0','pending caller still cannot enumerate owner');
    assert.equal(caller(stranger,`UPDATE commander_home_members SET status='banned' WHERE user_id='${owner}' RETURNING user_id;`),'');
    assert.throws(()=>caller(stranger,`INSERT INTO commander_home_members VALUES('${group}','44444444-4444-4444-8444-444444444444','approved','member');`),/row-level security/);
    assert.throws(()=>query(`BEGIN; DELETE FROM commander_home_members WHERE role='owner'; COMMIT;`),/23514: Home group .* has no owner-member row/);
    assert.throws(()=>query(`BEGIN; UPDATE commander_home_members SET user_id='${stranger}' WHERE role='owner'; COMMIT;`),/23514: Home group .* has mismatched ownership/);
    // Implicit pg_temp resolution must not replace either authoritative table.
    caller(pending,`BEGIN; CREATE TEMP TABLE commander_home_groups(id uuid,owner_id uuid); CREATE TEMP TABLE commander_home_members(group_id uuid,user_id uuid,role text); UPDATE public.commander_home_members SET status='pending' WHERE user_id='${pending}'; COMMIT;`);
    assert.equal(query(`SELECT user_id FROM commander_home_members WHERE role='owner';`),owner);
    assert.throws(apply,/catalog contract drifted/,'postimage refuses migration replay');
    // Keep the same ownership and RLS protections in force for the member dashboard.
    const nightFile = join(root,'supabase/migrations/20261216211400_home_game_night_community.sql');
    const legacy = name => 'CREATE OR REPLACE FUNCTION public.' + name + '(' +
      snapshot.split('CREATE OR REPLACE FUNCTION public.' + name + '(')[1].split('$function$').slice(0,2).join('$function$') + '$function$;';
    query(`
      ALTER TABLE commander_home_members ADD id uuid DEFAULT gen_random_uuid(), ADD joined_at timestamptz DEFAULT now();
      ALTER TABLE commander_home_groups ADD is_active boolean DEFAULT true, ADD created_at timestamptz DEFAULT now(),
        ADD last_activity_at timestamptz, ADD visibility_override_until timestamptz, ADD updated_at timestamptz, ADD name text;
      CREATE TABLE commander_home_polls(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),group_id uuid,created_by uuid,question text,options jsonb,
         is_closed boolean DEFAULT false,closes_at timestamptz,poll_type text,created_at timestamptz DEFAULT now());
      CREATE TABLE commander_home_poll_votes(poll_id uuid,user_id uuid,option_ids text[],updated_at timestamptz,PRIMARY KEY(poll_id,user_id));
      CREATE TABLE commander_home_posts(id uuid DEFAULT gen_random_uuid(),group_id uuid,author_id uuid,content text,post_type text,visible_to text,
         image_urls text[],video_url text,is_pinned boolean,is_hidden boolean,is_published boolean,likes_count int,created_at timestamptz DEFAULT now());
      CREATE TABLE commander_home_post_likes(post_id uuid,user_id uuid);
      CREATE TABLE commander_home_post_comments(id uuid,post_id uuid,author_id uuid,content text,is_hidden boolean,created_at timestamptz);
      CREATE TABLE commander_home_games(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),group_id uuid,status text,scheduled_date date DEFAULT current_date,
         title text,game_type text,stakes text,start_time time,timezone text,food_drinks text,special_rules text,min_players int,allow_guests boolean,guest_limit int);
      CREATE TABLE commander_home_game_tables(id uuid,game_id uuid,status text,started_at timestamptz);
      CREATE TABLE commander_home_rsvps(user_id uuid,game_id uuid,checked_in_at timestamptz);
      CREATE TABLE commander_home_seat_reservations(user_id uuid,table_id uuid,is_guest boolean,status text,show_to_followers boolean);
      CREATE TABLE friendships(user_id uuid,friend_id uuid,status text);
      CREATE TABLE social_pages(id uuid,linked_entity_type text,linked_entity_id text,is_public boolean);
      CREATE TABLE social_page_followers(page_id uuid,user_id uuid,status text);
      CREATE TABLE commander_home_audit_log(group_id uuid,actor_id uuid,target_type text,target_id uuid,action text,metadata jsonb);
      CREATE TABLE home_host_text_permissions(member_id uuid);
      CREATE FUNCTION fn_hg_caller_display_name(uuid) RETURNS text LANGUAGE sql AS $$SELECT 'Player'::text$$;
      CREATE FUNCTION fn_try_consume_home_rate_limit(uuid,text,int,int) RETURNS boolean LANGUAGE sql AS $$SELECT true$$;
      ${['create_home_group_poll','vote_home_group_poll','create_home_group_post','transfer_home_group_ownership'].map(legacy).join('\n')}`);
    execFileSync(tool('psql'),[...args,'-f',nightFile],{stdio:'pipe'});
    query("ALTER TABLE commander_home_groups ADD timezone text DEFAULT 'America/Los_Angeles'");
    const clockFile=join(root,'supabase/migrations/20261216213500_home_game_night_room_clock.sql');
    execFileSync(tool('psql'),[...args,'-f',clockFile],{stdio:'pipe'});
    assert.throws(()=>execFileSync(tool('psql'),[...args,'-f',clockFile],{stdio:'pipe'}),/community read or write drift/);
    const viewerFile = join(root,'supabase/migrations/20261216223000_home_game_directory_viewer.sql');
    execFileSync(tool('psql'),[...args,'-f',viewerFile],{stdio:'pipe'});
    assert.throws(()=>execFileSync(tool('psql'),[...args,'-f',viewerFile],{stdio:'pipe'}),/directory drift/);
    const night = (who, action='read', payload={})=>JSON.parse(caller(who,`SELECT hg_night('${group}','${action}','${JSON.stringify(payload)}')`)||'null');
    const directory = who=>JSON.parse(caller(who,`SELECT hg_night_directory(ARRAY['${group}']::uuid[])`));
    assert.throws(()=>query(`SET ROLE anon; SELECT hg_night('${group}')`),/permission denied/);
    assert.equal(night(pending),null);
    assert.equal(directory(pending)[group].member,false);
    assert.throws(()=>query("SET ROLE anon; SELECT hg_night_directory('{}')"),/permission denied/);
    assert.throws(()=>night(stranger,'post',{body:'No'}),/MEMBERS_ONLY/);
    query(`UPDATE commander_home_members SET status='approved' WHERE user_id='${pending}'`);
    assert.equal(night(pending).people.length,2);
    assert(!JSON.stringify(night(pending)).includes(owner));
    query(`INSERT INTO commander_home_games(group_id,status,scheduled_date) VALUES ('${group}','scheduled',current_date+1)`);
    assert.equal(night(pending).upcoming[0].timezone,'America/Los_Angeles');
    query("UPDATE commander_home_games SET timezone='America/New_York'");
    assert.equal(night(pending).upcoming[0].timezone,'America/New_York');
    const poll={body:'When?',options:['Friday','Saturday']};
    assert.throws(()=>night(pending,'poll',poll),/INVALID_POLL/);
    assert.throws(()=>night(owner,'poll',{...poll,options:['Fri','fri']}),/INVALID_POLL/);
    const id=night(owner,'poll',poll).poll_id;
    night(owner,'poll',poll);
    assert.equal(night(owner).polls.length,1);
    assert.throws(()=>night(pending,'vote',{id,choice:'99'}),/INVALID_CHOICE/);
    night(pending,'vote',{id,choice:'1'});
    night(pending,'vote',{id,choice:'2'});
    assert.deepEqual(night(pending).polls[0].options.map(o=>o.votes),[0,1]);
    night(owner,'close',{id});
    assert.throws(()=>night(pending,'vote',{id,choice:'1'}),/POLL_CLOSED/);
    const post={body:'I can bring food'};
    night(pending,'post',post);night(pending,'post',post);
    assert.equal(night(owner).posts.length,1);
    assert.throws(()=>night(pending,'pin',{id:night(owner).posts[0].id,on:true}),/STAFF_ONLY/);
    query(`INSERT INTO commander_home_games(group_id,status) VALUES('${group}','in_progress');
      INSERT INTO commander_home_game_tables SELECT '${group}',id,'running',now() FROM commander_home_games;
      INSERT INTO commander_home_seat_reservations VALUES ('${pending}','${group}',false,'seated',false);
      INSERT INTO friendships VALUES ('${owner}','${pending}','accepted'),('${stranger}','${pending}','accepted');`);
    assert.deepEqual(directory(owner)[group],{live:true,friends:1,member:true});
    assert.equal(directory(pending)[group].member,true);
    assert.equal(directory(stranger)[group].member,false);
    assert.equal(directory(stranger)[group].friends,0);
    query(`UPDATE commander_home_groups SET is_private=true; UPDATE commander_home_members SET role='admin' WHERE user_id='${pending}'`);
    assert.deepEqual(directory(stranger),{});
    assert.throws(()=>night(owner,'post',{body:'Private',photo:'https://example.org/photo'}),/INVALID_IMAGE/);
    const handoff={id:pending,confirm:pending};
    assert.throws(()=>night(owner,'transfer',handoff),/CONFIRM_AFTER_GAME/);
    query("UPDATE commander_home_games SET status='completed'; INSERT INTO home_host_text_permissions SELECT id FROM commander_home_members");
    assert.throws(()=>night(owner,'transfer',{id:pending}),/CONFIRM_AFTER_GAME/);
    assert.equal(night(owner,'transfer',handoff).success,true);
    assert.equal(night(pending).owner,true);
    assert.equal(night(owner).owner,false);
    query(`ALTER TABLE social_pages ADD owner_id uuid, ADD metadata jsonb, ADD updated_at timestamptz, ADD slug text, ADD is_verified boolean;
      INSERT INTO social_pages(id,linked_entity_type,linked_entity_id,is_public,owner_id,metadata)
      VALUES(gen_random_uuid(),'home_group','${group}',false,'${pending}','{"other":true}');`);
    const installListing=()=>execFileSync(tool('psql'),[...args,'-f',join(root,'supabase/migrations/20261217001501_home_game_listing.sql')],{stdio:'pipe'});
    const listing=(who,changes=null)=>JSON.parse(caller(who,`SELECT hg_listing('${group}',${changes ? "'"+JSON.stringify(changes)+"'" : 'NULL'})`));
    assert.throws(()=>listing(pending),/does not exist/);
    installListing();
    assert.throws(installListing,/precondition/);
    assert.throws(()=>listing(owner),/OWNER_REQUIRED/);
    assert.throws(()=>query(`SET ROLE anon; SELECT hg_listing('${group}')`),/permission denied/);
    assert.equal(listing(pending).private,true);
    const request={revision:'initial',listed:true,accepting:true,amenities:['food','dealer','food']};
    assert.throws(()=>listing(pending,request),/PRIVATE_GROUP/);
    query("UPDATE commander_home_groups SET is_private=false");
    assert.throws(()=>listing(pending,{...request,amenities:['secret']}),/INVALID_AMENITY/);
    const published=listing(pending,request);
    assert.deepEqual(published.amenities,['dealer','food']);
    assert.equal(published.listed,true);
    assert.equal(published.accepting,true);
    assert.equal(query("SELECT metadata->>'other' FROM social_pages"),'true');
    assert.throws(()=>listing(pending,request),/LISTING_CHANGED/);
    const paused=listing(pending,{...request,listed:false,revision:published.revision});
    query("UPDATE social_pages SET is_public=true");
    assert.equal(listing(pending).listed,false,'unrelated group sync cannot publish a paused listing');
    assert.deepEqual(directory(stranger),{});
    const resumed=listing(pending,{...request,revision:paused.revision});
    assert.equal(resumed.listed,true);
    const atmosphere={...request,revision:resumed.revision,amenities:['pets','tvs','byob','dealer_choice','competitive','shuffler','experienced','social','mixed']};
    assert.throws(()=>listing(pending,atmosphere),/INVALID_AMENITY/);
    const installAtmosphere=()=>execFileSync(tool('psql'),[...args,'-f',join(root,'supabase/migrations/20261217020520_home_game_atmosphere.sql')],{stdio:'pipe'});
    installAtmosphere();
    assert.throws(installAtmosphere,/hg_listing changed/);
    assert.throws(()=>listing(pending,{...atmosphere,amenities:['invite']}),/CONFLICTING_INVITE/);
    assert.throws(()=>listing(owner,atmosphere),/OWNER_REQUIRED/);
    assert.throws(()=>listing(pending,{...atmosphere,amenities:['address']}),/INVALID_AMENITY/);
    const result=listing(pending,atmosphere);
    assert.deepEqual(result.amenities,[...atmosphere.amenities].sort());
    const invite=listing(pending,{...atmosphere,revision:result.revision,accepting:false,amenities:['invite']});
    assert.deepEqual(invite.amenities,['invite']);
    assert.equal(invite.accepting,false);
    const specific={revision:invite.revision,listed:true,accepting:false,amenities:['pets_present','multiple_tvs','casual','invite_only']};
    assert.throws(()=>listing(pending,specific),/INVALID_AMENITY/);
    const installSpecific=()=>execFileSync(tool('psql'),[...args,'-f',join(root,'supabase/migrations/20261217031201_home_game_expectations.sql')],{stdio:'pipe'});
    installSpecific();
    assert.throws(installSpecific,/hg_listing changed/);
    assert.throws(()=>listing(owner,specific),/OWNER_REQUIRED/);
    assert.throws(()=>listing(pending,{...specific,accepting:true}),/CONFLICTING_INVITE/);
    assert.throws(()=>listing(pending,{...specific,amenities:['invite','invite_only']}),/INVITE_MODE_CONFLICT/);
    assert.deepEqual(listing(pending,specific).amenities,[...specific.amenities].sort());

    assert.equal(query('SELECT count(*) FROM home_host_text_permissions'),'0');
    query(`ALTER TABLE commander_home_groups ADD auto_generate_games boolean DEFAULT true;
      ALTER TABLE commander_home_games ADD rsvps_closed boolean DEFAULT false, ADD updated_at timestamptz;
      CREATE TABLE hg_invitations(group_id uuid,revoked boolean,redeemed boolean,expires_at timestamptz);
      INSERT INTO hg_invitations VALUES ('${group}',false,false,now()+interval '1 hour'),
        ('${group}',false,true,now()+interval '1 hour'),(gen_random_uuid(),false,false,now()+interval '1 hour');
      INSERT INTO commander_home_games(group_id,status,scheduled_date) VALUES ('${group}','scheduled',current_date+3);`);
    execFileSync(tool('psql'),[...args,'-f',join(root,'supabase/migrations/20261229025100_home_game_emergency_pause.sql')],{stdio:'pipe'});
    execFileSync(tool('psql'),[...args,'-f',join(root,'supabase/migrations/20261229032301_home_game_pause_authority_proof.sql')],{stdio:'pipe'});
    const current=listing(pending);
    const pause=(actor,rev)=>JSON.parse(caller(actor,`SELECT hg_pause_home_discovery('${group}','${rev}')`));
    assert.throws(()=>pause(owner,current.revision),/OWNER_REQUIRED/);
    assert.throws(()=>pause(pending,'old'),/LISTING_CHANGED/);
    assert.equal(query("SELECT count(*) FROM hg_invitations WHERE revoked"),'0');
    const emergencyResult=pause(pending,current.revision);
    assert.equal(emergencyResult.listed,false);
    assert.equal(emergencyResult.accepting,false);
    assert.equal(emergencyResult.revoked,1);
    assert.ok(emergencyResult.closed>=1);
    assert.equal(query("SELECT count(*) FROM commander_home_games WHERE status='scheduled' AND NOT rsvps_closed"),'0');
    assert.equal(query("SELECT count(*) FROM commander_home_games WHERE status='completed' AND rsvps_closed"),'0');
    assert.equal(query("SELECT count(*) FROM hg_invitations WHERE revoked"),'1');
    assert.equal(query("SELECT count(*) FROM commander_home_audit_log WHERE action='group.emergency_pause'"),'1');
    assert.throws(()=>pause(pending,current.revision),/LISTING_CHANGED/);
  } finally { if(started)execFileSync(tool('pg_ctl'),['-D',data,'-m','fast','-w','stop'],{stdio:'ignore'});rmSync(scratch,{recursive:true}); }
});
