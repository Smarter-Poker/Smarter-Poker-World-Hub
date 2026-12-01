import { createHash } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import net from 'node:net';
import pg from 'pg';
import { scratchRoot, postgresEnv } from './helpers/postgres-scratch.mjs';
const root = new URL('../', import.meta.url);
const migration = readFileSync(new URL('supabase/migrations/20261017002000_vip_friend_gifts.sql', root), 'utf8');
const fixture = `
CREATE EXTENSION pgcrypto; CREATE SCHEMA extensions;
CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE TABLE profiles(id uuid PRIMARY KEY,is_vip boolean DEFAULT false,vip_tier text,tier text,vip_expires_at timestamptz,
 diamonds integer DEFAULT 100000,diamond_balance integer DEFAULT 100000,diamond_multiplier numeric DEFAULT 2,updated_at timestamptz DEFAULT now());
CREATE TABLE friendships(user_id uuid,friend_id uuid,status text);
CREATE TABLE ca_money_rpc_registry(proname text PRIMARY KEY,status text,notes text);
CREATE TABLE notifications(id uuid DEFAULT gen_random_uuid(),user_id uuid,actor_id uuid,type text,title text,message text,link text,action_url text,data jsonb);
CREATE TABLE vip_subscriptions(user_id uuid,status text,stripe_subscription_id text);
CREATE TABLE vip_subscription_checkout_claims(user_id uuid,state text,expires_at timestamptz);
CREATE TABLE diamond_transactions(id uuid DEFAULT gen_random_uuid(),user_id uuid,amount integer,transaction_type text,type text,
 description text,balance_after integer,reference_id text,metadata jsonb,counterparty text,issuance_class text,UNIQUE(user_id,reference_id));
CREATE TABLE diamond_purchase_lots(id uuid DEFAULT gen_random_uuid(),user_id uuid,issued bigint,consumed bigint DEFAULT 0,refunded bigint DEFAULT 0,
 arena_reserved bigint DEFAULT 0,frozen_at timestamptz,created_at timestamptz DEFAULT now());
CREATE TABLE diamond_debts(id uuid DEFAULT gen_random_uuid(),user_id uuid,purchase_id uuid,amount bigint,reason text,
 created_at timestamptz DEFAULT now(),settled_at timestamptz,settled_by text);
CREATE TABLE ca_payout_freeze(scope text,cleared_at timestamptz);
-- Isolated configuration only: negative gift spends/refunds do not issue earnings.
CREATE FUNCTION fn_ca_diamond_rule_mode(text) RETURNS text LANGUAGE sql AS $$ SELECT 'observe'::text $$;
CREATE FUNCTION fn_ca_diamond_incident(text,text,uuid,bigint,text,jsonb) RETURNS void LANGUAGE sql AS $$ SELECT $$;
`;
const ids = ['10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000003'];

test('VIP gift transactions: real PostgreSQL wallet, friendship, payments, redemption, reversals and concurrency', async () => {
  const bin = process.env.PG17_BINDIR || ['/opt/homebrew/opt/postgresql@17/bin','/usr/lib/postgresql/17/bin'].find(p => existsSync(join(p,'initdb')));
  assert.ok(bin, 'PostgreSQL 17 is required; do not skip financial qualification');
  assert.match(execFileSync(join(bin,'postgres'),['--version'],{encoding:'utf8'}), /PostgreSQL\) 17\./);
  const base = scratchRoot('VIP_GIFT_POSTGRES_ROOT', 'MARKETPLACE_POSTGRES_ROOT');
  assert.ok(base && existsSync(base), 'A writable PostgreSQL scratch directory is required');
  const dir=mkdtempSync(join(base,'vip-gifts-')); const data=join(dir,'db');
  const server=net.createServer(); await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve)); const port=server.address().port;
  await new Promise(resolve=>server.close(resolve));
  const opts={host:'127.0.0.1',port,user:'postgres',database:'postgres'};
  const client=new pg.Client(opts); let started=false;
  async function rpc(name,args,connection=client) {
    const {rows}=await connection.query(`select public.${name}(${args.map((_,i)=>'$'+(i+1)).join(',')}) result`,args);
    return rows[0].result;
  }
  const send=(request,plan='monthly',method='diamonds',recipient=ids[1],amount={monthly:1999,yearly:19999,lifetime:49900}[plan],connection=client)=>
    rpc('send_vip_gift_atomic',[ids[0],recipient,request,plan,method,amount],connection);
  try {
    execFileSync(join(bin,'initdb'),['-D',data,'-U','postgres','--no-locale','--encoding=UTF8','--wal-segsize=1'],{stdio:'ignore'});
    execFileSync(join(bin,'pg_ctl'),['-D',data,'-l',join(dir,'pg.log'),'-o',`-F -p ${port} -k '' -c listen_addresses=127.0.0.1 -c timezone=UTC`,'-w','start'],{stdio:'ignore',env:postgresEnv()}); started=true;
    await client.connect(); await client.query(fixture);
    await client.query(readFileSync(new URL('__tests__/fixtures/vip-gift-wallet.sql',root),'utf8'));
    await assert.rejects(send('before-migration'),/does not exist/);
    await client.query(migration);
    await assert.rejects(client.query(migration),/already exists/); await client.query('ROLLBACK');
    await client.query('insert into profiles(id) select unnest($1::uuid[])',[ids]);
    assert.equal((await send('no-friend')).error,'friends_required');
    await client.query("insert into friendships values($1,$2,'pending')",[ids[1],ids[0]]);
    assert.equal((await send('pending-friend')).error,'friends_required');
    await client.query("update friendships set status='accepted'");
    assert.equal((await send('self-gift','monthly','diamonds',ids[0])).error,'invalid_offer');
    assert.equal((await send('price-tamper','monthly','diamonds',ids[1],1)).error,'invalid_offer');
    const second=new pg.Client(opts); await second.connect();
    let pair;
    try { pair=await Promise.all([send('same-request'),send('same-request','monthly','diamonds',ids[1],1999,second)]); }
    finally { await second.end(); }
    assert.ok(pair.every(r=>r.success)); assert.equal(pair.filter(r=>r.duplicate).length,1);
    const gift=pair[0].gift;
    assert.equal((await client.query('select diamonds from profiles where id=$1',[ids[0]])).rows[0].diamonds,98001);
    assert.equal((await client.query('select count(*)::integer n from diamond_transactions')).rows[0].n,1);
    assert.equal((await client.query('select count(*)::integer n from notifications')).rows[0].n,1);
    assert.equal((await send('same-request','yearly')).error,'request_conflict');
    assert.equal((await rpc('redeem_vip_gift_atomic',[ids[2],gift.id])).error,'gift_not_found');
    await assert.rejects(rpc('redeem_vip_gift_atomic',[ids[1],gift.id]),/column reference "tier" is ambiguous/);
    assert.equal((await client.query('select status from vip_gifts where id=$1',[gift.id])).rows[0].status,'available');
    await client.query(readFileSync(new URL('supabase/migrations/20261017003200_vip_gift_redemption_binding.sql',root),'utf8'));
    const redeemed=await rpc('redeem_vip_gift_atomic',[ids[1],gift.id]); assert.equal(redeemed.tier,'monthly');
    const expiry=Date.parse(redeemed.expiresAt); assert.ok(expiry>Date.now()+29.99*86400000 && expiry<Date.now()+30.01*86400000, JSON.stringify(redeemed));
    assert.equal((await rpc('redeem_vip_gift_atomic',[ids[1],gift.id])).duplicate,true);
    assert.equal((await rpc('return_vip_gift_atomic',[ids[0],gift.id])).error,'gift_not_returnable');
    const refundable=(await send('return-diamond')).gift;
    assert.equal((await rpc('return_vip_gift_atomic',[ids[2],refundable.id])).error,'gift_not_found');
    assert.equal((await rpc('return_vip_gift_atomic',[ids[1],refundable.id])).success,true);
    assert.equal((await rpc('return_vip_gift_atomic',[ids[0],refundable.id])).duplicate,true);
    assert.equal((await client.query('select diamonds from profiles where id=$1',[ids[0]])).rows[0].diamonds,98001,'2x earnings multiplier must never multiply a return');
    await client.query('update profiles set diamonds=1 where id=$1',[ids[0]]);
    assert.equal((await send('insufficient')).error,'insufficient_diamonds');
    assert.equal((await client.query("select count(*)::int n from vip_gifts where request_id='insufficient'")).rows[0].n,0);
    await client.query('update profiles set diamonds=100000 where id=$1',[ids[0]]);
    const yearly=(await send('year-extension','yearly')).gift;
    const prior=(await client.query('select vip_expires_at from profiles where id=$1',[ids[1]])).rows[0].vip_expires_at;
    const yearResult=await rpc('redeem_vip_gift_atomic',[ids[1],yearly.id]);
    assert.equal(yearResult.tier,'yearly'); assert.equal(Date.parse(yearResult.expiresAt)-prior.getTime(),365*86400000);
    const raceGift=(await send('redeem-return-race')).gift;
    const racing=new pg.Client(opts);await racing.connect();
    let raced;
    try { raced=await Promise.all([rpc('redeem_vip_gift_atomic',[ids[1],raceGift.id]),rpc('return_vip_gift_atomic',[ids[0],raceGift.id],racing)]); }
    finally { await racing.end(); }
    assert.equal(raced.filter(r=>r.success).length,1,'a gift cannot be both redeemed and refunded');
    const card=(await send('card-lifetime','lifetime','card')).gift;
    assert.equal((await rpc('redeem_vip_gift_atomic',[ids[1],card.id])).error,'gift_not_available');
    assert.equal((await rpc('settle_vip_gift_atomic',[card.id,'cs_gift','pi_gift',1])).error,'settlement_conflict');
    assert.equal((await rpc('settle_vip_gift_atomic',[card.id,'cs_gift','pi_gift',49900])).success,true);
    assert.equal((await rpc('settle_vip_gift_atomic',[card.id,'cs_gift','pi_gift',49900])).duplicate,true);
    await client.query("insert into vip_subscriptions values($1,'active','sub_card')",[ids[1]]);
    assert.equal((await rpc('redeem_vip_gift_atomic',[ids[1],card.id])).error,'manage_card_subscription_first');
    await client.query('delete from vip_subscriptions');
    await client.query("insert into vip_subscription_checkout_claims values($1,'admitting',now()+interval '1 hour')",[ids[1]]);
    assert.equal((await rpc('redeem_vip_gift_atomic',[ids[1],card.id])).error,'manage_card_subscription_first');
    await client.query('delete from vip_subscription_checkout_claims');
    assert.equal((await rpc('redeem_vip_gift_atomic',[ids[1],card.id])).tier,'lifetime');
    assert.equal((await client.query('select vip_expires_at from profiles where id=$1',[ids[1]])).rows[0].vip_expires_at,null);
    assert.equal((await send('already-lifetime')).error,'recipient_already_lifetime');
    // Partial refunds preserve the term. Dispute withdrawal restores prior term.
    await rpc('reverse_vip_gift_atomic',[card.id,100,null,null]);
    assert.equal((await client.query('select vip_tier from profiles where id=$1',[ids[1]])).rows[0].vip_tier,'lifetime');
    await rpc('reverse_vip_gift_atomic',[card.id,100,'open','dp_gift']);
    assert.equal((await client.query('select vip_tier from profiles where id=$1',[ids[1]])).rows[0].vip_tier,'yearly');
    await rpc('reverse_vip_gift_atomic',[card.id,100,'won','dp_gift']);
    assert.equal((await client.query('select vip_tier from profiles where id=$1',[ids[1]])).rows[0].vip_tier,'lifetime');
    await rpc('reverse_vip_gift_atomic',[card.id,100,'open','dp_gift']);
    assert.equal((await client.query('select vip_tier from profiles where id=$1',[ids[1]])).rows[0].vip_tier,'lifetime','late dispute-created cannot reopen a won dispute');
    // Later independent VIP writer clears provenance; an old refund must not undo it.
    await client.query("update profiles set vip_tier='yearly',vip_expires_at=now()+interval '400 days' where id=$1",[ids[1]]);
    await rpc('reverse_vip_gift_atomic',[card.id,49900,null,null]);
    assert.equal((await client.query('select vip_tier from profiles where id=$1',[ids[1]])).rows[0].vip_tier,'yearly');
    const early=(await send('refund-before-paid','monthly','card')).gift;
    await rpc('reverse_vip_gift_atomic',[early.id,1999,null,null]);
    await rpc('settle_vip_gift_atomic',[early.id,'cs_early','pi_early',1999]);
    assert.equal((await client.query('select status from vip_gifts where id=$1',[early.id])).rows[0].status,'refunded');
    const returning=(await send('card-return','monthly','card')).gift;
    await rpc('settle_vip_gift_atomic',[returning.id,'cs_return','pi_return',1999]);
    assert.equal((await rpc('prepare_vip_gift_card_return',[ids[0],returning.id])).paymentIntent,'pi_return');
    assert.equal((await rpc('redeem_vip_gift_atomic',[ids[1],returning.id])).error,'gift_not_available');
    await rpc('reverse_vip_gift_atomic',[returning.id,1999,null,null]);
    // Replay is historical even after friendship disappears.
    await client.query('delete from friendships'); assert.equal((await send('same-request')).duplicate,true);
    assert.equal((await send('removed-friend')).error,'friends_required');
    await client.query('grant select,update on profiles to authenticated');
    await client.query('set role authenticated');
    await assert.rejects(client.query('update profiles set vip_gift_id=$1 where id=$2',[gift.id,ids[1]]),/service-managed/);
    await assert.rejects(client.query('select * from vip_gifts'),/permission denied/);
    await assert.rejects(send('forged-service'),/permission denied/); await client.query('reset role');
    // Qualify the live pricing transition against real historical paid records.
    await client.query(`CREATE TABLE diamond_packages(package_key text,price_usd numeric);
      CREATE TABLE merchandise_items(id text,price_usd numeric,price_diamonds integer);
      CREATE TABLE merchandise_item_variants(id text,price_usd numeric,price_diamonds integer);
      CREATE TABLE vip_lifetime_purchases(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid,
       price_usd numeric NOT NULL,status text DEFAULT 'pending',stripe_checkout_session_id text,
       stripe_payment_intent_id text,completed_at timestamptz,previous_is_vip boolean,
       previous_vip_tier text,previous_vip_expires_at timestamptz,refunded_amount_cents integer DEFAULT 0,
       dispute_id text,dispute_status text,reversal_reason text,entitlement_acquired_at timestamptz,
       reversed_at timestamptz,updated_at timestamptz,
       CONSTRAINT vip_lifetime_purchases_refunded_amount_check CHECK(refunded_amount_cents BETWEEN 0 AND 49900));
      ALTER TABLE profiles ADD COLUMN vip_lifetime_card_purchase_id uuid;
      INSERT INTO diamond_packages VALUES('legacy',9.99);
      INSERT INTO merchandise_items VALUES('shirt',29.99,2999);
      INSERT INTO merchandise_item_variants VALUES('size',31.99,3199),('inherit',NULL,NULL);`);
    await client.query(readFileSync(new URL('supabase/migrations/20261102011118_marketplace_whole_dollar_prices.sql',root),'utf8'));
    assert.equal((await send('same-request','monthly','diamonds',ids[1],1999)).duplicate,true,'historical replay retains old amount');
    await client.query("insert into friendships values($1,$2,'accepted')",[ids[0],ids[1]]);
    assert.equal((await send('new-old-price','monthly','card',ids[1],1999)).error,'invalid_offer');
    for(const [plan,amount] of [['monthly',2000],['yearly',20000],['lifetime',50000]]) {
      const result=await send('whole-dollar-'+plan,plan,'card',ids[1],amount);
      assert.equal(result.success,true,JSON.stringify(result));
      assert.equal(result.gift.amount,amount);
    }
    assert.equal(Number((await client.query('select price_usd from diamond_packages')).rows[0].price_usd),10);
    await client.query("insert into merchandise_items values('boundary',30.01,3001)");
    assert.equal(Number((await client.query("select price_usd from merchandise_items where id='boundary'")).rows[0].price_usd),31);
    assert.equal((await client.query("select price_diamonds from merchandise_items where id='boundary'")).rows[0].price_diamonds,3100);
    assert.equal((await client.query("select price_usd from merchandise_item_variants where id='inherit'")).rows[0].price_usd,null);
    for(const dollars of [499,500]) {
      const {rows:[purchase]}=await client.query("insert into vip_lifetime_purchases(user_id,price_usd) values($1,$2) returning id",[ids[2],dollars]);
      const settled=await rpc('settle_vip_lifetime_card_purchase_atomic',[purchase.id,'cs_'+dollars,'pi_'+dollars]);
      assert.equal(settled.success,true,JSON.stringify(settled));
      assert.equal((await rpc('settle_vip_lifetime_card_purchase_atomic',[purchase.id,'cs_'+dollars,'pi_'+dollars])).duplicate,true);
      assert.equal((await rpc('reconcile_vip_lifetime_card_reversal_atomic',[purchase.id,dollars===499?50000:49900,0,'refund',null,null])).error,'price_mismatch');
      const reversed=await rpc('reconcile_vip_lifetime_card_reversal_atomic',[purchase.id,dollars*100,dollars*100,'refund',null,null]);
      assert.equal(reversed.success,true,JSON.stringify(reversed));
      assert.equal(reversed.full_reversal,true);
    }
    const {rows:[security]}=await client.query("select bool_and(p.prosecdef AND p.proconfig @> ARRAY['search_path=public, extensions']) ok from pg_proc p where p.proname in ('send_vip_gift_atomic','settle_vip_gift_atomic','redeem_vip_gift_atomic','return_vip_gift_atomic','reverse_vip_gift_atomic')");
    assert.equal(security.ok,true);
    // The pinned lineage also predates an already-merged signup audit fix.
    // Execute that exact read-only audit transition instead of waiving history.
    await client.query(`CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid);
      CREATE TABLE wallets(user_id uuid,wallet_type text);
      CREATE UNIQUE INDEX wallets_user_id_wallet_type_key ON wallets(user_id,wallet_type);
      CREATE TABLE user_diamonds(id uuid); CREATE TABLE signup_errors(id uuid);
      CREATE TABLE probe_heartbeats(id uuid); CREATE VIEW signup_health_view AS SELECT 1 ok;
      CREATE SEQUENCE profiles_player_number_seq;
      CREATE FUNCTION handle_new_user() RETURNS trigger LANGUAGE plpgsql AS $audit$ BEGIN
      /* INSERT INTO public.signup_errors ${'fixture '.repeat(150)} */ RETURN NEW; END $audit$;
      CREATE FUNCTION initialize_user_diamonds() RETURNS trigger LANGUAGE plpgsql AS $audit$ BEGIN
      /* ${'fixture '.repeat(20)} */ RETURN NEW; END $audit$;
      CREATE FUNCTION handle_new_user_v2_create_wallet() RETURNS trigger LANGUAGE plpgsql AS $audit$ BEGIN
      /* ${'fixture '.repeat(20)} */ RETURN NEW; END $audit$;`);
    const auditNames=['on_auth_user_created','on_auth_user_created_diamonds','on_auth_user_created_wallet',
      'on_auth_user_email_confirmed_referral','on_auth_user_inserted_confirmed_referral'];
    for(const name of [...auditNames,'unrelated_extra']) await client.query(`CREATE TRIGGER ${name} AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION handle_new_user()`);
    await client.query(readFileSync(new URL('supabase/migrations/20261031191337_signup_audit_checks_auth_triggers_by_name.sql',root),'utf8'));
    const audit=async name=>(await client.query('SELECT signup_audit_check($1) ok',[name])).rows[0].ok;
    for(const name of ['three_triggers_on_auth_users','auth_users_triggers_present','handle_new_user_function_exists_nonempty',
      'handle_new_user_logs_to_signup_errors','wallet_trigger_function_exists','diamonds_trigger_function_exists',
      'profiles_table_exists','wallets_table_exists','user_diamonds_table_exists','signup_errors_table_exists',
      'probe_heartbeats_table_exists','signup_health_view_exists','player_number_sequence_exists','wallets_unique_index_exists']) assert.equal(await audit(name),true,name);
    assert.equal(await audit('unknown-check'),false);
    await client.query('ALTER TABLE auth.users DISABLE TRIGGER on_auth_user_created');
    assert.equal(await audit('three_triggers_on_auth_users'),false);
    await client.query('ALTER TABLE auth.users ENABLE TRIGGER on_auth_user_created');
    await client.query('DROP TRIGGER on_auth_user_created ON auth.users');
    assert.equal(await audit('auth_users_triggers_present'),false);
    await client.query('SET ROLE authenticated');
    await assert.rejects(client.query("SELECT signup_audit_check('profiles_table_exists')"),/permission denied/);
    await client.query('RESET ROLE');
    console.log('Marketplace PostgreSQL qualification passed: '+JSON.stringify([
      'supabase/migrations/20261031191337_signup_audit_checks_auth_triggers_by_name.sql',
      'supabase/migrations/20261102011118_marketplace_whole_dollar_prices.sql',
    ].map(path=>({path,sha256:createHash('sha256').update(readFileSync(new URL(path,root))).digest('hex'),postgresMajor:17}))));
  } finally {
    await client.end().catch(()=>{});
    if(started) execFileSync(join(bin,'pg_ctl'),['-D',data,'-m','immediate','-w','stop'],{stdio:'ignore'});
    rmSync(dir,{recursive:true,force:true});
  }
});
