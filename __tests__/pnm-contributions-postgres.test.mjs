import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, rmSync, existsSync } from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { execFileSync, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { planMigrationTransactions } from '../scripts/lib/sql-transaction-control.js';
import { makeScratchDir, postgresEnv } from './helpers/postgres-scratch.mjs';

const root = path.resolve(import.meta.dirname, '..');
const fixture = JSON.parse(readFileSync(path.join(import.meta.dirname,'fixtures/pnm-contributions-installed-schema.json'),'utf8'));
const migrationPath = path.join(root,'supabase/migrations/20261011060000_pnm_venue_contributions.sql');
const migration = readFileSync(migrationPath,'utf8');
const conflictMigrationPath = path.join(root,'supabase/migrations/20261011063000_pnm_contribution_conflict_codes.sql');
const conflictMigration = readFileSync(conflictMigrationPath,'utf8');
const q = (x) => '"'+x.replaceAll('"','""')+'"';

// Real PG17, real roles/RLS, installed predecessor definitions and preserved
// ownership trigger. No mocked RPCs and no production data/credentials.
test('PNM contribution transaction, role, replay, CAS and ownership regression', { timeout:120000 }, async (t) => {
  assert.equal(planMigrationTransactions([{ name:path.basename(migrationPath),sql:migration }]).useOuterTransaction,true,
    'maintained installer must atomically commit migration SQL and its ledger receipt');
  const bin = [process.env.PNM_POSTGRES_BIN,'/opt/homebrew/opt/postgresql@17/bin','/usr/lib/postgresql/17/bin']
    .filter(Boolean).find((x)=>existsSync(path.join(x,'initdb')));
  assert.ok(bin,'PostgreSQL 17 binaries are mandatory; no skipped qualification');
  assert.match(execFileSync(path.join(bin,'postgres'),['--version']).toString(),/PostgreSQL\) 17\./);
  const dir=makeScratchDir('pnm-contributions-pg17-');
  const data=path.join(dir,'data');
  const server=net.createServer();
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const port=server.address().port; await new Promise((resolve)=>server.close(resolve));
  const conn={host:'127.0.0.1',port,user:'postgres',database:'postgres'};
  let started=false; const clients=[];
  const client=async()=>{const c=new pg.Client(conn);await c.connect();clients.push(c);return c;};
  let db;
  const actor=randomUUID(), staff=randomUUID(), stranger=randomUUID(), limited=randomUUID();
  const invoke=async(role,user,name,args,c=db)=>{
    await c.query('BEGIN');
    try {
      await c.query(`SET LOCAL ROLE ${q(role)}`);
      await c.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[user||'']);
      const result=(await c.query(`SELECT public.${q(name)}(${args.map((_,i)=>'$'+(i+1)).join(',')}) AS result`,args)).rows[0].result;
      await c.query('COMMIT'); return result;
    } catch(e) {await c.query('ROLLBACK');throw e;}
  };
  const denied=(code)=>e=>e.code===code;
  try {
    execFileSync(path.join(bin,'initdb'),['-D',data,'-A','trust','-U','postgres','--no-locale','-E','UTF8'],{stdio:'pipe'});
    execFileSync(path.join(bin,'pg_ctl'),['-D',data,'-l',path.join(dir,'postgres.log'),'-o',`-F -h 127.0.0.1 -k '' -p ${port}`,'-w','start'],{stdio:'pipe',env:postgresEnv()}); started=true;
    db=await client();
    await db.query(`CREATE SCHEMA auth;CREATE SCHEMA extensions;CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role BYPASSRLS;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      GRANT USAGE ON SCHEMA auth,public TO anon,authenticated,service_role;
      GRANT EXECUTE ON FUNCTION auth.uid() TO anon,authenticated,service_role;
      CREATE TABLE public.profiles(id uuid PRIMARY KEY,role text);
      CREATE TABLE public.commander_venue_photos(venue_id integer,url text,is_cover_photo boolean);
      CREATE TABLE public.venue_location_integrity_log(venue_id integer,actor_id uuid,reason text,integrity_status text,integrity_reason text,before_record jsonb,after_record jsonb);`);
    const names=[...new Set(fixture.columns.map(x=>x.table_name))];
    for(const seq of new Set(fixture.columns.map(x=>x.column_default?.match(/nextval\('([^']+)'::regclass\)/)?.[1]).filter(Boolean)))
      await db.query(`CREATE SEQUENCE public.${q(seq)}`);
    for(const name of names) {
      const columns=fixture.columns.filter(x=>x.table_name===name).map(x=>
        `${q(x.column_name)} ${x.data_type==='ARRAY'?'text[]':x.data_type}${x.column_default?' DEFAULT '+x.column_default:''}${x.is_nullable==='NO'?' NOT NULL':''}`);
      await db.query(`CREATE TABLE public.${q(name)}(${columns.join(',')});ALTER TABLE public.${q(name)} ENABLE ROW LEVEL SECURITY`);
    }
    for(const constraint of [...fixture.constraints].sort((a,b)=>Number(a.definition.startsWith('FOREIGN KEY'))-Number(b.definition.startsWith('FOREIGN KEY')))) {
      // Unrelated cross-product FKs are outside this finite fixture. Actual
      // directly relevant profile/table FKs, checks and PKs are preserved.
      if(constraint.definition.startsWith('FOREIGN KEY')&&!names.some(x=>constraint.definition.includes(`REFERENCES ${x}(`))&&!constraint.definition.includes('REFERENCES profiles('))continue;
      await db.query(`ALTER TABLE public.${q(constraint.relname)} ADD CONSTRAINT ${q(constraint.conname)} ${constraint.definition}`);
    }
    for(const p of fixture.policies) {
      const roles=p.roles.replace(/[{}]/g,'').split(',').map(q).join(',');
      await db.query(`CREATE POLICY ${q(p.policyname)} ON public.${q(p.tablename)} FOR ${p.cmd} TO ${roles}${p.qual?' USING ('+p.qual+')':''}${p.with_check?' WITH CHECK ('+p.with_check+')':''}`);
    }
    for(const g of fixture.grants)await db.query(`GRANT ${g.privilege_type} ON public.${q(g.table_name)} TO ${q(g.grantee)}`);
    await db.query('GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA public TO service_role,authenticated');
    for(const f of fixture.functions)await db.query(f.definition);
    for(const trigger of fixture.triggers)await db.query(trigger.function_definition+';'+trigger.definition);
    await db.query('GRANT EXECUTE ON FUNCTION public.approve_venue_claim(uuid,uuid,text) TO authenticated,service_role');
    await db.query('INSERT INTO public.profiles(id,role) VALUES($1,\'user\'),($2,\'admin\'),($3,\'user\'),($4,\'user\')',[actor,staff,stranger,limited]);
    await db.query("INSERT INTO public.poker_venues(id,name,city,state) VALUES(1,'Qualification Venue','Austin','TX'),(2,'Other Venue','Austin','TX')");
    await db.query("INSERT INTO venue_managers(venue_id,user_id,role,is_active) VALUES(2,$1,'staff',true)",[limited]);
    await db.query('BEGIN;SET LOCAL ROLE anon');
    assert.equal(Number((await db.query('SELECT count(*) FROM venue_managers')).rows[0].count),1,'original installed unrestricted policy reproduces manager identity disclosure');
    await db.query('ROLLBACK');
    await db.query('BEGIN');
    try {
      await db.query(migration);
      await db.query('COMMIT');
    } catch(error) {
      await db.query('ROLLBACK');
      throw error;
    }
    const definitionsSql = "SELECT proname,pg_get_functiondef(oid) AS definition,proacl::text AS acl,proowner,proconfig,prosecdef FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname LIKE 'pnm_%' ORDER BY proname";
    const beforeFunctions=(await db.query(definitionsSql)).rows;
    assert.equal(planMigrationTransactions([{name:path.basename(conflictMigrationPath),sql:conflictMigration}]).useOuterTransaction,true);
    await db.query('BEGIN');
    try {await db.query(conflictMigration);await db.query('COMMIT');}
    catch(error) {await db.query('ROLLBACK');throw error;}
    const afterFunctions=(await db.query(definitionsSql)).rows;
    assert.deepEqual(afterFunctions,beforeFunctions.map(f=>({...f,definition:f.definition.replaceAll("ERRCODE='40001'","ERRCODE='PT409'")})),
      'full installed definitions, signatures, ACLs, owners and security modes differ only in eight business error codes');
    assert.equal((beforeFunctions.map(f=>f.definition).join('').match(/ERRCODE='40001'/g)||[]).length,8);
    assert.ok(afterFunctions.every(f=>!f.definition.includes("ERRCODE='40001'")),'no explicit business serialization retry traps remain');
    const source='https://venue.example.invalid/poker';
    const claimPayload={role:'owner',contact_name:'Owned Fixture',contact_email:'fixture@example.invalid',source_url:source,notes:'Evidence supplied by the venue.'};
    let claim,approved,schedule;
    await t.test('anonymous/staff RPC/helper boundaries and no private cross-user read',async()=>{
      await assert.rejects(invoke('anon',null,'pnm_submit_venue_claim',[randomUUID(),1,claimPayload]),denied('42501'));
      await assert.rejects(invoke('authenticated',actor,'pnm_review_venue_claim',[randomUUID(),staff,randomUUID(),{}]),denied('42501'));
      await assert.rejects(invoke('authenticated',actor,'pnm_contribution_permissions',[stranger,1]),denied('42501'));
      await assert.rejects(invoke('authenticated',staff,'approve_venue_claim',[randomUUID(),staff,'reason']),denied('42501'));
      assert.equal((await invoke('authenticated',actor,'pnm_venue_contribution_access',[1])).permissions.can_edit_games,false);
      await db.query('BEGIN;SET LOCAL ROLE anon');
      assert.equal(Number((await db.query('SELECT count(*) FROM venue_managers')).rows[0].count),0,'new policy withholds manager rows from strangers');
      await db.query('ROLLBACK');
    });
    await t.test('claim stores pending truth; identical/concurrent requests reuse durable result',async()=>{
      const id=randomUUID(); claim=await invoke('authenticated',actor,'pnm_submit_venue_claim',[id,1,claimPayload]);
      assert.equal(claim.status,'under_review');assert.equal(claim.claim.verification_code,undefined);
      assert.equal((await invoke('authenticated',actor,'pnm_venue_contribution_access',[1])).permissions.can_edit_games,false);
      assert.deepEqual(await invoke('authenticated',actor,'pnm_submit_venue_claim',[id,1,claimPayload]),claim);
      await assert.rejects(invoke('authenticated',actor,'pnm_submit_venue_claim',[id,1,{...claimPayload,notes:'changed'}]),denied('PT409'));
      const a=await client(),b=await client();const concurrent=randomUUID();
      const results=await Promise.all([invoke('authenticated',actor,'pnm_submit_venue_claim',[concurrent,1,claimPayload],a),invoke('authenticated',actor,'pnm_submit_venue_claim',[concurrent,1,claimPayload],b)]);
      assert.deepEqual(results[0],results[1]);assert.equal(results[0].claim.id,claim.claim.id);
      assert.equal(Number((await db.query('SELECT count(*) FROM venue_claims')).rows[0].count),1);
      assert.equal((await invoke('authenticated',stranger,'pnm_venue_contribution_access',[1])).claim,null);
      assert.equal(await invoke('authenticated',stranger,'pnm_contribution_operation',[id]),null);
      assert.deepEqual(await invoke('authenticated',actor,'pnm_contribution_operation',[id]),claim);
      await db.query('BEGIN;SET LOCAL ROLE authenticated');
      await db.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[stranger]);
      assert.equal(Number((await db.query('SELECT count(*) FROM venue_claims')).rows[0].count),0);
      await db.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[actor]);
      assert.equal(Number((await db.query('SELECT count(*) FROM venue_claims')).rows[0].count),1);
      await db.query('ROLLBACK');
    });
    await t.test('independent service review atomically provisions actual social/Commander owner',async()=>{
      const payload={action:'approve',expected_updated_at:claim.claim.updated_at,source_url:source,reason:'Independent venue authority verified.'};
      await assert.rejects(invoke('service_role',staff,'pnm_review_venue_claim',[randomUUID(),actor,claim.claim.id,payload]),denied('42501'));
      approved=await invoke('service_role',null,'pnm_review_venue_claim',[randomUUID(),staff,claim.claim.id,payload]);
      assert.equal(approved.status,'approved');
      const v=(await db.query('SELECT is_claimed,claimed_by,commander_enabled FROM poker_venues WHERE id=1')).rows[0];
      assert.deepEqual(v,{is_claimed:true,claimed_by:actor,commander_enabled:true});
      assert.equal((await db.query("SELECT owner_id FROM social_pages WHERE linked_entity_type='venue' AND linked_entity_id='1'")).rows[0].owner_id,actor);
      assert.equal((await invoke('authenticated',actor,'pnm_venue_contribution_access',[1])).permissions.can_edit_games,true);
    });
    await t.test('schedule validation, missing target, direct-write denial and overnight data',async()=>{
      await assert.rejects(invoke('authenticated',stranger,'pnm_mutate_venue_schedule',[randomUUID(),1,{action:'create',day_of_week:'monday',game_name:'NLH',source_url:source}]),denied('42501'));
      await assert.rejects(invoke('authenticated',actor,'pnm_mutate_venue_schedule',[randomUUID(),1,{action:'create',day_of_week:'monday',game_name:'NLH',start_time:'24:99',source_url:source}]),denied('22023'));
      await assert.rejects(invoke('authenticated',actor,'pnm_mutate_venue_schedule',[randomUUID(),1,{action:'delete',id:999,expected_updated_at:new Date().toISOString(),source_url:source}]),denied('P0002'));
      await db.query('BEGIN;SET LOCAL ROLE authenticated');
      await assert.rejects(db.query("UPDATE venue_game_schedules SET game_name='tampered'"),denied('42501'));await db.query('ROLLBACK');
      schedule=(await invoke('authenticated',actor,'pnm_mutate_venue_schedule',[randomUUID(),1,{action:'create',day_of_week:'monday',game_name:'NLH',start_time:'23:30',end_time:'02:00',source_url:source}])).schedule;
      assert.equal(schedule.start_time,'23:30');assert.equal(schedule.end_time,'02:00');
      const a=await client(),b=await client();const payload={action:'update',id:schedule.id,expected_updated_at:schedule.updated_at,day_of_week:'tuesday',game_name:'PLO',source_url:source};
      const results=await Promise.allSettled([invoke('authenticated',actor,'pnm_mutate_venue_schedule',[randomUUID(),1,payload],a),invoke('authenticated',actor,'pnm_mutate_venue_schedule',[randomUUID(),1,payload],b)]);
      assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
      assert.equal(results.find(x=>x.status==='rejected').reason.code,'PT409');
      const current=(await db.query('SELECT to_jsonb(s) AS row FROM venue_game_schedules s WHERE id=$1',[schedule.id])).rows[0].row;
      await invoke('authenticated',actor,'pnm_mutate_venue_schedule',[randomUUID(),1,{action:'delete',id:current.id,expected_updated_at:current.updated_at,source_url:source}]);
      await db.query('BEGIN;SET LOCAL ROLE anon');
      assert.equal(Number((await db.query('SELECT count(*) FROM venue_game_schedules WHERE id=$1',[schedule.id])).rows[0].count),0,'soft-deleted schedule must be withheld through direct public RLS too');await db.query('ROLLBACK');
    });
    await t.test('invalid details/source and all-or-nothing info patch cannot bypass API validation',async()=>{
      await assert.rejects(invoke('authenticated',stranger,'pnm_submit_venue_claim',[randomUUID(),2,{...claimPayload,role:'Owner'}]),denied('22023'));
      await assert.rejects(invoke('authenticated',stranger,'pnm_submit_venue_claim',[randomUUID(),2,{...claimPayload,source_url:'https://user:password@example.invalid/'}]),denied('22023'));
      const revision=(await db.query('SELECT location_integrity_revision::text FROM poker_venues WHERE id=1')).rows[0].location_integrity_revision;
      await assert.rejects(invoke('authenticated',actor,'pnm_mutate_venue_info',[randomUUID(),1,{changes:{phone:'not saved',zip_code:'unsupported'},expected_revision:revision,source_url:source}]),denied('22023'));
      assert.equal((await db.query('SELECT phone FROM poker_venues WHERE id=1')).rows[0].phone,null);
      await assert.rejects(invoke('authenticated',actor,'pnm_mutate_venue_info',[randomUUID(),1,{changes:{website:'javascript:alert(1)'},expected_revision:revision,source_url:source}]),denied('22023'));
    });
    await t.test('correction is pending until real atomic details/location/closure/schedule application',async()=>{
      const create=async(category,proposal)=>{
        const revision=(await db.query('SELECT location_integrity_revision::text FROM poker_venues WHERE id=1')).rows[0].location_integrity_revision;
        return (await invoke('authenticated',stranger,'pnm_submit_venue_correction',[randomUUID(),1,{category,proposal,source_url:source,notes:'Player supplied an evidence link.',expected_revision:revision}])).correction;
      };
      const apply=async(correction,extra={})=>invoke('service_role',null,'pnm_review_venue_correction',[randomUUID(),staff,correction.id,{action:'apply',expected_updated_at:correction.updated_at,source_url:source,reason:'Source independently checked and verified.',...extra}]);
      const details=await create('details',{phone:'512-555-0100',about:'Confirmed venue information.'});
      assert.equal((await db.query('SELECT phone FROM poker_venues WHERE id=1')).rows[0].phone,null);
      assert.equal((await apply(details)).status,'applied');
      assert.equal((await db.query('SELECT phone FROM poker_venues WHERE id=1')).rows[0].phone,'512-555-0100');
      const location=await create('location',{address:'Source address',city:'Austin',state:'TX',latitude:30.2,longitude:-97.7});
      await assert.rejects(apply(location),denied('22023'));
      await apply(location,{resolved_location:{...location.proposal,integrity_status:'verified',integrity_reason:'state_polygon_verified'}});
      assert.equal(Number((await db.query('SELECT latitude FROM poker_venues WHERE id=1')).rows[0].latitude),30.2);
      assert.equal(Number((await db.query('SELECT count(*) FROM venue_location_integrity_log')).rows[0].count),1);
      await apply(await create('closure',{is_active:false}));assert.equal((await db.query('SELECT is_active FROM poker_venues WHERE id=1')).rows[0].is_active,false);
      await apply(await create('schedule',{action:'create',day_of_week:'friday',game_name:'Mixed',start_time:'18:00'}));
      assert.equal(Number((await db.query("SELECT count(*) FROM venue_game_schedules WHERE game_name='Mixed'")).rows[0].count),1);
      const stale=await create('details',{phone:'stale'});
      await db.query('UPDATE poker_venues SET location_integrity_revision=clock_timestamp() WHERE id=1');
      await assert.rejects(apply(stale),denied('PT409'));
      const rejected=await invoke('service_role',null,'pnm_review_venue_correction',[randomUUID(),staff,stale.id,{action:'reject',expected_updated_at:stale.updated_at,source_url:source,reason:'Source information no longer matches current venue.'}]);
      assert.equal(rejected.status,'rejected');
    });
    await t.test('permission denial wins over historical claims; role review cannot steal owner',async()=>{
      await db.query("INSERT INTO venue_managers(venue_id,user_id,role,can_edit_games,is_active) VALUES(1,$1,'staff',false,true)",[limited]);
      await db.query("INSERT INTO page_claims(page_type,page_id,user_id,role,contact_name,contact_email,status) VALUES('venue','1',$1,'staff','Limited','limited@example.invalid','approved')",[limited]);
      assert.equal((await invoke('authenticated',limited,'pnm_venue_contribution_access',[1])).permissions.can_edit_games,false);
      const c=(await invoke('authenticated',limited,'pnm_submit_venue_claim',[randomUUID(),1,{...claimPayload,role:'staff'}])).claim;
      await invoke('service_role',null,'pnm_review_venue_claim',[randomUUID(),staff,c.id,{action:'approve',expected_updated_at:c.updated_at,source_url:source,reason:'Verified delegated floor staff permission.'}]);
      assert.equal((await db.query('SELECT claimed_by FROM poker_venues WHERE id=1')).rows[0].claimed_by,actor);
      assert.equal((await invoke('authenticated',limited,'pnm_venue_contribution_access',[1])).permissions.can_edit_games,true);
    });
    await t.test('immutable audit failure rolls target/receipt back; successful receipt survives lost acknowledgment',async()=>{
      const revision=(await db.query('SELECT location_integrity_revision::text FROM poker_venues WHERE id=1')).rows[0].location_integrity_revision;
      const payload={changes:{phone:'512-555-0199'},expected_revision:revision,source_url:source,notes:'Confirmed contact change.'};const id=randomUUID();
      await db.query("CREATE FUNCTION reject_test_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected audit failure'; END $$;CREATE TRIGGER reject_test_audit BEFORE INSERT ON pnm_contribution_audit FOR EACH ROW EXECUTE FUNCTION reject_test_audit()");
      await assert.rejects(invoke('authenticated',actor,'pnm_mutate_venue_info',[id,1,payload]),/injected audit failure/);
      assert.equal((await db.query('SELECT phone FROM poker_venues WHERE id=1')).rows[0].phone,'512-555-0100');
      assert.equal(await invoke('authenticated',actor,'pnm_contribution_operation',[id]),null);
      await db.query('DROP TRIGGER reject_test_audit ON pnm_contribution_audit;DROP FUNCTION reject_test_audit()');
      await invoke('authenticated',actor,'pnm_mutate_venue_info',[id,1,payload]); // discard original acknowledgment intentionally
      const recovered=await invoke('authenticated',actor,'pnm_contribution_operation',[id]);
      assert.equal(recovered.venue.phone,'512-555-0199');
      assert.deepEqual(await invoke('authenticated',actor,'pnm_mutate_venue_info',[id,1,payload]),recovered);
      await db.query('BEGIN;SET LOCAL ROLE service_role');
      await assert.rejects(db.query('TRUNCATE pnm_contribution_audit'),denied('42501'));await db.query('ROLLBACK');
      await db.query('BEGIN;SET LOCAL ROLE service_role');
      await assert.rejects(db.query('DELETE FROM pnm_contribution_operations'),denied('42501'));await db.query('ROLLBACK');
    });
    await t.test('preserved trigger consumer failure never falsely approves an owner',async()=>{
      const c=(await invoke('authenticated',stranger,'pnm_submit_venue_claim',[randomUUID(),2,claimPayload])).claim;
      const id=randomUUID();
      await db.query('ALTER TABLE commander_venue_photos RENAME TO fixture_unavailable_photos');
      try {
        await assert.rejects(invoke('service_role',null,'pnm_review_venue_claim',[id,staff,c.id,{action:'approve',expected_updated_at:c.updated_at,source_url:source,reason:'Independently verified owner before wiring failure.'}]),/ownership consumers were not provisioned/);
      } finally {await db.query('ALTER TABLE fixture_unavailable_photos RENAME TO commander_venue_photos');}
      assert.equal((await db.query('SELECT status FROM venue_claims WHERE id=$1',[c.id])).rows[0].status,'under_review');
      assert.equal((await db.query('SELECT is_claimed FROM poker_venues WHERE id=2')).rows[0].is_claimed,false);
      assert.equal(Number((await db.query('SELECT count(*) FROM pnm_contribution_operations WHERE request_id=$1',[id])).rows[0].count),0);
    });
    await t.test('organizer proof, owner grant and Commander reservation are bound and replay-safe',async()=>{
      await db.query(`
        CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz DEFAULT now(),deleted_at timestamptz,banned_until timestamptz);
        ALTER TABLE profiles ADD COLUMN status text DEFAULT 'active';
        ALTER TABLE poker_venues ADD COLUMN IF NOT EXISTS is_sandbox boolean;
        CREATE TABLE commander_staff(venue_id integer,user_id uuid,linked_user_id uuid,role text,is_active boolean);
        CREATE TABLE commander_subscriptions(venue_id integer,owner_id uuid,features jsonb);
        CREATE TABLE commander_home_groups(id uuid,owner_id uuid,is_active boolean,name text,city text,state text,default_game_type text,default_stakes text,frequency text);
        CREATE TABLE growth_social_leads(id uuid,city text,state text,vertical text,status text,matched_venue_slug text,author_handle text,matched_venue_name text,extracted_email text,captured_lead_id uuid);
        CREATE TABLE growth_captured_leads(id uuid,email text,organization_name text,vertical text,city text,state text,postal_code text,preferred_game text,table_count integer,converted_user_id uuid,converted_at timestamptz,roster_quarantined_at timestamptz,triage_status text);
        ALTER TABLE growth_social_leads ADD COLUMN normalized_handle text, ADD COLUMN extracted_website text;
        ALTER TABLE growth_captured_leads ADD COLUMN phone_e164 text, ADD COLUMN tool_config jsonb;
        CREATE TABLE growth_suppressions(suppression_type text,normalized_value text);
        CREATE TABLE newsletter_subscribers(email text,is_active boolean);
        CREATE TABLE commander_sms_opt_outs(phone_digits10 text,opted_out boolean);
        CREATE TABLE pnm_game_sources(id uuid,enabled boolean);
        CREATE TABLE pnm_game_imports(id uuid,source_id uuid,name text,city text,state text,country text,game_type text,stakes text,frequency text,status text,expires_at timestamptz);
        CREATE TABLE pnm_game_requests(listing_id uuid,reporter_id uuid,action text,reason text);
        INSERT INTO poker_venues(id,name,city,state,venue_type,is_active) VALUES(3,'Club Example','Austin','TX','poker_club',true);
      `);
      await db.query("INSERT INTO auth.users(id,email) VALUES ($1,'owner@example.invalid'),($2,'staff@example.invalid'),($3,'other@example.invalid')",[actor,staff,stranger]);
      await db.query(readFileSync(path.join(root,'supabase/migrations/20261230193509_organizer_invitations.sql'),'utf8'));
      await db.query(readFileSync(path.join(root,'supabase/migrations/20261230194015_organizer_invitation_access.sql'),'utf8'));
      await db.query(readFileSync(path.join(root,'supabase/migrations/20261230194500_organizer_business_contacts.sql'),'utf8'));
      await db.query("UPDATE poker_venues SET website='http://club.test' WHERE id=3");
      const contacts=(input,role='service_role')=>invoke(role,null,'organizer_contacts',['venue','3',input]);
      for(const role of ['anon','authenticated']) await assert.rejects(contacts({action:'read'},role),denied('42501'));
      const reservation=await contacts({action:'reserve'});
      assert.equal(reservation.website,'https://club.test');
      await assert.rejects(contacts({action:'reserve'}),denied('PT429'));
      const obs={type:'email',value:'info@club.test',sourceUrl:'https://club.test/'};
      const save={...reservation,action:'save',contacts:[obs,obs,{...obs,type:'phone',value:'+15125550199'}]};
      await assert.rejects(contacts({...save,contacts:[{...obs,sourceUrl:'https://outside.test/'}]}),denied('22023'));
      await db.query("INSERT INTO commander_sms_opt_outs VALUES('5125550199',true)");
      assert.equal((await contacts(save)).contacts.length,1);
      await assert.rejects(contacts(save),denied('PT409'));
      await db.query("INSERT INTO growth_suppressions VALUES('email','info@club.test')");
      assert.deepEqual((await contacts({action:'read'})).contacts,[]);
      await db.query("UPDATE poker_venues SET website='https://other.test' WHERE id=3");
      assert.equal((await contacts({action:'read'})).checkedAt,null);
      await db.query("UPDATE poker_venues SET website=NULL WHERE id=3");
      assert.ok((await contacts({action:'read'})).blocked);
      const call=(op,args,c=db)=>invoke('service_role',null,'organizer_invite_'+op,args,c);
      const issue={action:'issue',id:'3',email:'owner@example.invalid',kind:'venue',verified:true,evidence:'Designated owner independently verified',hash:'a'.repeat(64),requestId:randomUUID()};
      const details={confirmed:true,name:'Fixture Owner',phone:'+1 555 010 1000'};
      for(const role of ['anon','authenticated']){
        await assert.rejects(invoke(role,staff,'organizer_invite_staff',[staff,issue]),denied('42501'));
        await assert.rejects(invoke(role,actor,'organizer_invite_setup',[randomUUID(),actor]),denied('42501'));
      }
      await assert.rejects(call('staff',[actor,issue]),denied('42501'));
      const issued=await call('staff',[staff,issue]);
      assert.deepEqual(await call('staff',[staff,issue]),issued);
      const list=await call('staff',[staff,{action:'list',kind:'venue',q:'3'}]);
      assert.equal(list.rows[0].invitation.id,issued.id);
      assert.ok(!JSON.stringify(list).includes(issue.hash));
      await assert.rejects(call('staff',[staff,{...issue,requestId:randomUUID(),hash:'b'.repeat(64)}]),denied('23505'));
      const id=issued.id;
      assert.equal(await call('redeem',[id,stranger,issue.hash,details]),null);
      assert.equal(await call('redeem',[id,actor,null,details]),null);
      assert.equal(await call('redeem',[id,actor,'c'.repeat(64),details]),null);
      assert.equal((await call('redeem',[id,actor,issue.hash,null])).status,'pending');
      await assert.rejects(call('redeem',[id,actor,issue.hash,{...details,confirmed:false}]),denied('22023'));
      const other=await client();
      const both=await Promise.all([db,other].map(c=>call('redeem',[id,actor,issue.hash,details],c)));
      assert.equal(both[0].status,'accepted');assert.deepEqual(both[0],both[1]);
      assert.equal((await call('redeem',[id,actor,null,null])).status,'accepted');
      assert.equal((await db.query("SELECT count(*) n FROM venue_managers WHERE venue_id=3 AND is_active")).rows[0].n,'1');
      assert.equal((await db.query("SELECT owner_id FROM social_pages WHERE linked_entity_id='3'")).rows[0].owner_id,actor);
      await assert.rejects(call('staff',[staff,{action:'revoke',id}]),denied('PT409'));
      assert.equal(await call('setup',[id,stranger]),null);
      const started=await Promise.all([db,other].map(c=>call('begin',[id,actor],c)));
      assert.equal(started.filter(Boolean).length,1);
      assert.equal(started.find(Boolean).venueId,3);
      assert.equal(await call('finish',[id,actor,3]),false);
      await db.query('INSERT INTO commander_staff VALUES(3,$1,$1,\'owner\',true)',[actor]);
      await db.query("INSERT INTO commander_subscriptions VALUES(3,$1,'{}')",[actor]);
      assert.equal(await call('finish',[id,actor,3]),true);
      assert.equal((await call('setup',[id,actor])).completedVenueId,3);
      assert.equal(await call('begin',[id,actor]),null);
      assert.equal(await call('finish',[id,actor,null]),false);
      const lead=randomUUID();
      await db.query("INSERT INTO growth_captured_leads(id,email,organization_name,vertical) VALUES ($1,'owner@example.invalid','League','charities')",[lead]);
      const leadIssue={...issue,id:lead,kind:'lead',hash:'d'.repeat(64),requestId:randomUUID()};
      const old=await call('staff',[staff,leadIssue]);
      await call('staff',[staff,{action:'revoke',id:old.id}]);
      assert.equal(await call('redeem',[old.id,actor,leadIssue.hash,details]),null);
      const fresh=await call('staff',[staff,{...leadIssue,hash:'e'.repeat(64),requestId:randomUUID()}]);
      await db.query("UPDATE organizer_invitations SET expires_at=now()-interval '1 second' WHERE id=$1",[fresh.id]);
      assert.equal(await call('redeem',[fresh.id,actor,'e'.repeat(64),details]),null);
      const retry=await call('staff',[staff,{...leadIssue,hash:'f'.repeat(64),requestId:randomUUID()}]);
      assert.equal((await call('redeem',[retry.id,actor,'f'.repeat(64),details])).status,'accepted');
      assert.equal((await call('begin',[retry.id,actor])).tier,'charity');
      assert.equal(await call('finish',[retry.id,actor,null]),true);
      assert.equal((await call('begin',[retry.id,actor])).tier,'charity');
      await db.query("INSERT INTO poker_venues(id,name,city,state,venue_type,is_active,is_suppressed,is_claimed,claimed_by) VALUES(5,'Charity','Austin','TX','charity',true,false,true,$1)",[actor]);
      await db.query("INSERT INTO commander_staff VALUES(5,$1,$1,'owner',true)",[actor]);
      await db.query("INSERT INTO commander_subscriptions VALUES(5,$1,jsonb_build_object('organizer_invite_id',$2::text))",[actor,retry.id]);
      assert.equal(await call('finish',[retry.id,actor,5]),true);
      await db.query("UPDATE commander_subscriptions SET features='{}' WHERE venue_id=5");
      assert.equal((await call('setup',[retry.id,actor])).completedVenueId,5);
      const group=randomUUID(), ad=randomUUID(), sourceId=randomUUID(), social=randomUUID();
      await db.query("INSERT INTO commander_home_groups VALUES ($1,$2,true,'Private Group','Austin','TX','PLO','1/2','weekly')",[group,actor]);
      await db.query("INSERT INTO growth_social_leads(id,vertical,status,author_handle) VALUES ($1,'poker_clubs','found','club'),(gen_random_uuid(),'online_players','found','player')",[social]);
      await db.query("INSERT INTO pnm_game_sources VALUES ($1,true)",[sourceId]);
      await db.query("INSERT INTO pnm_game_imports VALUES ($1,$2,'Unclaimed','Austin','TX','US','NLH','1/2','weekly','published',now()+interval '2 days')",[ad,sourceId]);
      const {staffOperation,organizerOperation}=await import('../src/lib/poker-near-me/organizerInviteServer.mjs');
      const rpc={rpc:async(name,args)=>({data:await invoke('service_role',null,name,Object.values(args))})};
      for(const [kind,key] of [['import',ad],['social',social],['group',group]]){
        const page=await staffOperation(rpc,staff,'GET',{kind,q:key});
        assert.equal(page.body.rows[0].id,key);
        const action={...issue,kind,id:key,requestId:randomUUID(),code:randomUUID().replaceAll('-','').repeat(2)};
        assert.equal((await staffOperation(rpc,staff,'POST',{...action,email:'info@club.test'})).status,409);
        const response=await staffOperation(rpc,staff,'POST',action);
        assert.equal(response.status,200);
        const link=new URL(response.body.link);
        const request={id:link.searchParams.get('organizer'),proof:link.hash.slice(7),action:'accept',...details};
        assert.equal((await organizerOperation(rpc,stranger,request)).status,403);
        if(kind==='social'){
          await db.query("UPDATE growth_social_leads SET status='suppressed' WHERE id=$1",[key]);
          await assert.rejects(organizerOperation(rpc,actor,request),denied('PT409'));
          continue;
        }
        const accepted=await organizerOperation(rpc,actor,request);
        assert.equal(accepted.status,200); assert.equal(accepted.body.status,'accepted');
        assert.equal(accepted.body.nextUrl,'https://commander.smarter.poker/commander/register?organizer='+request.id);
        assert.ok(!JSON.stringify(accepted.body).includes(request.proof));
        if(kind==='group'){
          assert.equal((await call('begin',[request.id,actor])).tier,'home_game');
          await db.query("INSERT INTO poker_venues(id,name,city,state,venue_type,is_active,is_suppressed,home_group_id,is_claimed,claimed_by) VALUES(4,'Private','Austin','TX','home_game',true,true,$1,true,$2)",[group,actor]);
          await db.query("INSERT INTO commander_staff VALUES(4,$1,$1,'owner',true)",[actor]);
          await db.query("INSERT INTO commander_subscriptions VALUES(4,$1,jsonb_build_object('organizer_invite_id',$2::text))",[actor,request.id]);
          assert.equal(await call('finish',[request.id,actor,4]),true);
          await db.query("UPDATE commander_home_groups SET owner_id=$1 WHERE id=$2",[stranger,group]);
          assert.equal(await call('setup',[request.id,actor]),null);
        }else{
          assert.equal((await db.query("SELECT count(*) n FROM pnm_game_requests WHERE listing_id=$1 AND reporter_id=$2",[ad,actor])).rows[0].n,'1');
          await db.query("UPDATE pnm_game_sources SET enabled=false");
          assert.equal(await call('setup',[request.id,actor]),null);
        }
      }
    });
    await t.test('an invitation survives directory refreshes, previews before sign-in, and the daily check leaves nothing behind',async()=>{
      await db.query(`CREATE TABLE commander_tournaments(venue_id integer,status text,created_at timestamptz DEFAULT now(),scheduled_start timestamptz,ended_at timestamptz);
        CREATE TABLE commander_games(venue_id integer,status text,created_at timestamptz DEFAULT now(),started_at timestamptz);
        CREATE TABLE commander_home_games(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),group_id uuid,status text,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now());
        CREATE TABLE commander_home_rsvps(game_id uuid,checked_in_at timestamptz);`);
      await db.query(readFileSync(path.join(root,'supabase/migrations/20261231011500_organizer_invitation_journey.sql'),'utf8'));
      const rpc=(name,args,role='service_role')=>invoke(role,null,name,args);
      for(const role of ['anon','authenticated']){
        await assert.rejects(rpc('organizer_invite_preview',[randomUUID(),'a'.repeat(64)],role),denied('42501'));
        await assert.rejects(rpc('organizer_invite_canary',[staff,actor],role),denied('42501'));
        await assert.rejects(rpc('organizer_invite_funnel',['2026-12-31'],role),denied('42501'));
      }
      const probe=randomUUID();
      await db.query("INSERT INTO profiles(id,role,status) VALUES($1,'user','active')",[probe]);
      await db.query("INSERT INTO auth.users(id,email) VALUES($1,'claims@probe.smarter.poker')",[probe]);
      await db.query("INSERT INTO poker_venues(id,name,city,state,venue_type,is_active,website,poker_tables) VALUES(60,'Journey Club','Joliet','IL','poker_club',true,'https://journey.test',4),(61,'Second Club','Elgin','IL','poker_club',true,'https://second.test',2)");
      const issue=(id,hash)=>({action:'issue',id,email:'claims@probe.smarter.poker',kind:'venue',verified:true,evidence:'Published on the venue website',hash,requestId:randomUUID()});
      const details={confirmed:true,name:'Fixture Owner',phone:'+1 555 010 1000'};
      const a=await rpc('organizer_invite_staff',[staff,issue('60','a'.repeat(64))]);
      const seen=await rpc('organizer_invite_preview',[a.id,'a'.repeat(64)]);
      assert.equal(seen.listing.name,'Journey Club'); assert.equal(seen.email,'claims@probe.smarter.poker');
      assert.equal(await rpc('organizer_invite_preview',[a.id,'b'.repeat(64)]),null);
      assert.equal(await rpc('organizer_invite_preview',[a.id,null]),null);
      // The nightly directory refresh changes tables and stakes. The link still works.
      await db.query("UPDATE poker_venues SET poker_tables=9,stakes_cash=ARRAY['1/3'] WHERE id=60");
      assert.equal((await rpc('organizer_invite_redeem',[a.id,probe,'a'.repeat(64),details])).status,'accepted');
      assert.equal(await rpc('organizer_invite_preview',[a.id,'a'.repeat(64)]),null,'a used proof shows nothing');
      // A different business at that listing still refuses it.
      const b=await rpc('organizer_invite_staff',[staff,issue('61','c'.repeat(64))]);
      await db.query("UPDATE poker_venues SET name='Another Business' WHERE id=61");
      await assert.rejects(rpc('organizer_invite_redeem',[b.id,probe,'c'.repeat(64),details]),denied('PT409'));
      const day=(await db.query("SELECT (now() AT TIME ZONE 'America/Chicago')::date::text d")).rows[0].d;
      let funnel=await rpc('organizer_invite_funnel',[day]);
      const base={claimed:funnel.claimed,invited:funnel.invited};
      assert.ok(base.claimed>=1&&base.invited>base.claimed); assert.equal(funnel.scheduled,0); assert.equal(funnel.played,0);
      await db.query("INSERT INTO commander_tournaments(venue_id,status) VALUES(60,'registration')");
      funnel=await rpc('organizer_invite_funnel',[day]); assert.equal(funnel.scheduled,1); assert.equal(funnel.played,0);
      await db.query("UPDATE commander_tournaments SET status='completed',ended_at=now() WHERE venue_id=60");
      assert.equal((await rpc('organizer_invite_funnel',[day])).playedTotal,1);
      assert.equal((await rpc('organizer_invite_funnel',['2020-01-01'])).invited,0);
      // The daily check.
      const count=async()=>(await db.query(`SELECT (SELECT count(*) FROM organizer_invitations)||'/'||(SELECT count(*) FROM venue_claims)||'/'||(SELECT count(*) FROM venue_managers)||'/'||(SELECT count(*) FROM pnm_contribution_audit)||'/'||(SELECT count(*) FROM poker_venues WHERE is_claimed) n`)).rows[0].n;
      await assert.rejects(rpc('organizer_invite_canary',[staff,actor]),denied('22023'),'only a probe account may run it');
      await db.query("INSERT INTO poker_venues(id,name,city,state,venue_type,is_active) VALUES(62,'Unclaimed Club','Aurora','IL','poker_club',true)");
      const before=await count();
      assert.deepEqual(await rpc('organizer_invite_canary',[staff,probe]),{ok:true});
      assert.equal(await count(),before);
      await db.query('ALTER TABLE commander_venue_photos RENAME TO fixture_unavailable_photos');
      const broken=await rpc('organizer_invite_canary',[staff,probe]);
      await db.query('ALTER TABLE fixture_unavailable_photos RENAME TO commander_venue_photos');
      assert.equal(broken.ok,false); assert.equal(broken.step,'accept'); assert.equal(await count(),before);
    });
    await t.test('revoke removes only claim-derived grant; independent permission and evidence remain',async()=>{
      await db.query("INSERT INTO venue_managers(venue_id,user_id,role,can_edit_games,can_edit_info,is_active) VALUES(1,$1,'staff',false,true,true)",[actor]);
      const current=(await db.query('SELECT updated_at::text FROM venue_claims WHERE id=$1',[claim.claim.id])).rows[0].updated_at;
      await invoke('service_role',null,'pnm_review_venue_claim',[randomUUID(),staff,claim.claim.id,{action:'revoke',expected_updated_at:current,source_url:source,reason:'Independent evidence no longer verifies authority.'}]);
      const access=await invoke('authenticated',actor,'pnm_venue_contribution_access',[1]);assert.equal(access.permissions.can_edit_games,false);assert.equal(access.permissions.can_edit_info,true);
      assert.equal((await db.query('SELECT is_claimed FROM poker_venues WHERE id=1')).rows[0].is_claimed,false);
      assert.equal((await db.query("SELECT owner_id FROM social_pages WHERE linked_entity_id='1'")).rows[0].owner_id,null);
      assert.equal(Number((await db.query('SELECT count(*) FROM pnm_contribution_operations')).rows[0].count),Number((await db.query('SELECT count(*) FROM pnm_contribution_audit')).rows[0].count));
      await db.query('DELETE FROM venue_managers;DELETE FROM venue_verification_log;DELETE FROM venue_claims;DELETE FROM page_claims;DELETE FROM venue_game_schedules;DELETE FROM pnm_venue_corrections;DELETE FROM social_pages;DELETE FROM poker_venues;DELETE FROM profiles');
      assert.ok(Number((await db.query('SELECT count(*) FROM pnm_contribution_audit')).rows[0].count)>0,'immutable evidence survives fixture identity cleanup');
    });
  } finally {
    await Promise.all(clients.map(c=>c.end()));
    if(started){const result=spawnSync(path.join(bin,'pg_ctl'),['-D',data,'-m','fast','-w','stop'],{encoding:'utf8'});assert.equal(result.status,0,'retain cluster if safe shutdown fails');}
    rmSync(dir,{recursive:true});
  }
});
