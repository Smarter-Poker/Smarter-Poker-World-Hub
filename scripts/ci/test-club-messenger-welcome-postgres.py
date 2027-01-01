#!/usr/bin/env python3
"""Real transaction/privilege qualification. Never connects to production."""
import os, json, subprocess, tempfile, shutil, socket
from pathlib import Path
root=Path(__file__).resolve().parents[2]
pg=Path(os.environ.get('PG_BIN','/opt/homebrew/opt/postgresql@17/bin'))
cluster=Path(tempfile.mkdtemp(prefix='club-messenger-'))
with socket.socket() as listener:
 listener.bind(('127.0.0.1',0));port=str(listener.getsockname()[1])
env={k:v for k,v in os.environ.items() if not k.startswith('PG')}
def call(args,sql=None):
 return subprocess.run([str(a) for a in args],input=sql,text=True,capture_output=True,env=env,timeout=60)
cmd=[pg/'psql','-X','-qAt','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p',port,'-U','postgres','-d','postgres']
def sql(value):return call(cmd,value)
def ok(value):
 r=sql(value);assert r.returncode==0,r.stderr;return r.stdout.strip()
def refused(value,reason):
 r=sql(value);assert r.returncode!=0 and reason in r.stderr,r.stderr
try:
 r=call([pg/'initdb','-D',cluster/'data','-U','postgres','--auth-local=trust','--auth-host=trust','--no-locale','--encoding=UTF8']);assert r.returncode==0,r.stderr
 with (cluster/'data/postgresql.conf').open('a') as f:f.write(f"\nlisten_addresses='127.0.0.1'\nunix_socket_directories=''\nport={port}\nshared_buffers='16MB'\n")
 r=call([pg/'pg_ctl','-D',cluster/'data','-l',cluster/'server.log','-w','start']);assert r.returncode==0,r.stderr+(cluster/'server.log').read_text()
 # Test the real phone award writer with no production money or accounts.
 ok("CREATE DATABASE phone_mint;")
 def mint_sql(q):
  return '\\connect phone_mint\n'+q
 previous=(root/'supabase/migrations/20260923173305_source_matches_the_live_fn_ca_mint.sql').read_text()
 start=previous.index('CREATE OR REPLACE FUNCTION public.fn_ca_mint(')
 previous=previous[start:previous.index('$function$',previous.index('AS $function$',start)+14)+10]
 previous=previous.replace('IF v_24h > v_roll THEN','IF v_24h > v_roll AND NOT public.fn_ca_launch_opening_authorized(p_op_id,v_asset,v_dest,p_target_id,p_amount) THEN')
 setup=(root/'scripts/ci/fixtures/phone-mint-supply.sql').read_text()
 ok(mint_sql(setup.replace('-- MINT PREIMAGE',previous+';')))
 target=next((root/'supabase/migrations').glob('*_phone_diamond_mint_supply_snapshot.sql')).read_text()
 # Count full scans in the current transaction. The rolling limit is stubbed
 # above to isolate the stamp from legitimate independent register reads.
 measure='''BEGIN;
 SET LOCAL ROLE service_role;
 SELECT phone_mint_fixture('signup:fixture')->>'supply_after';
 RESET ROLE;
 SELECT seq_scan FROM pg_stat_xact_user_tables WHERE relname='ca_mint_ledger';
 ROLLBACK;'''
 assert ok(mint_sql(measure))=='760\n1', 'pre-fix Mint must scan the register'
 refused(mint_sql("UPDATE smarter_private.diamond_supply_parts SET net=0 WHERE writer_pid=0;"+target),'projection missing')
 ok(mint_sql("UPDATE smarter_private.diamond_supply_parts SET net=300 WHERE writer_pid=0;"+target))
 refused(mint_sql(target),'Mint definition changed')
 refused(mint_sql("SET ROLE authenticated; SELECT phone_mint_fixture('bad');"),'permission denied')
 assert ok(mint_sql(measure))=='760\n0', 'Mint still scans the whole ledger'
 assert ok(mint_sql("SELECT diamonds FROM profiles; SELECT count(*) FROM ca_op_claims;"))=='10\n0'
 assert ok(mint_sql('''SET ROLE service_role;
 SELECT phone_mint_fixture('signup:fixture')->>'supply_after';
 SELECT phone_mint_fixture('signup:fixture')->>'replayed';
 RESET ROLE;
 SELECT diamonds FROM profiles;
 SELECT count(*) FROM ca_mint_ledger m JOIN diamond_transactions t ON m.diamond_tx_id=t.id
 WHERE m.op_id=t.reference_id AND m.amount=t.amount AND m.amount=500 AND t.balance_after=510;
 SELECT sum(net)=fn_ca_mint_supply('diamonds') FROM smarter_private.diamond_supply_parts;
 '''))=='760\ntrue\n510\n1\nt'
 # Exercise audited failed-verification recovery against the real Mint.
 fixtures=root/'scripts/ci/fixtures'
 queue=next((root/'supabase/migrations').glob('*_arena_onboarding_queue.sql')).read_text()
 paid=next((root/'supabase/migrations').glob('*_my_arena_rewards.sql')).read_text()
 binding=next((root/'supabase/migrations').glob('*_arena_onboarding_messages.sql')).read_text()
 contracts=queue+paid[paid.index('CREATE FUNCTION smarter_private.arena_phone_paid'):paid.index('CREATE FUNCTION smarter_private.arena_message_locale')]
 contracts+=binding[binding.index('CREATE FUNCTION smarter_private.enqueue_arena_message'):binding.index('CREATE OR REPLACE FUNCTION smarter_private.send_kings_phone_offer')]
 ok(mint_sql((fixtures/'failed-phone-receipt.sql').read_text().replace('-- QUEUE AND PHONE CONTRACTS',contracts)))
 settle=next((root/'supabase/migrations').glob('*_settle_failed_phone_reward.sql')).read_text()
 ok(mint_sql(settle))
 pay="SELECT fn_settle_failed_phone_reward(true)->>'committed';"
 admit="SET ROLE service_role; "+pay+" RESET ROLE;"
 for role in ('anon','authenticated'):
  refused(mint_sql('SET ROLE '+role+'; '+pay),'permission denied')
 refused(mint_sql(pay),'Verified service only')
 for change,error in [
  ("UPDATE arena_onboarding_deliveries SET reason='unknown'",'changed failed receipt'),
  ("UPDATE profiles SET phone='+12025550124'",'balance changed'),
  ("UPDATE profiles SET diamonds=200",'balance changed'),
  ("INSERT INTO diamond_transactions(user_id,transaction_type) SELECT user_id,'signup_bonus' FROM arena_phone_bindings",'ambiguous Diamond'),
  ("INSERT INTO ca_op_claims(op_id,fn_name) SELECT 'signup:'||user_id,'fn_ca_mint' FROM arena_phone_bindings",'ambiguous Diamond'),
  ("INSERT INTO ca_payout_freeze(scope) VALUES('diamond_issuance')",'did not reconcile')]:
  refused(mint_sql('BEGIN; '+change+'; '+admit),error)
 check="""SELECT diamonds FROM profiles WHERE username='tom5274';
 SELECT count(*) FROM financial_alerts WHERE resolved;
 SELECT count(*) FROM ca_mint_ledger WHERE op_id LIKE 'signup:bbbb%';
 SELECT status FROM arena_onboarding_deliveries WHERE kind='arena_phone_reward';"""
 preview="SET ROLE service_role; SELECT fn_settle_failed_phone_reward()->>'committed'; RESET ROLE;"
 assert ok(mint_sql(preview+check))=='false\n100\n0\n0\nfailed'
 assert ok(mint_sql('BEGIN; '+admit+check+' ROLLBACK; '+check))=='true\n600\n1\n1\npending\n100\n0\n0\nfailed'
 refused(mint_sql('BEGIN; '+admit+admit),'Existing settlement')
 print('Phone settlement privileges, changed receipt, legacy, unresolved claim, freeze, rollback, credit and duplicate passed')
 ok(mint_sql("DELETE FROM smarter_private.diamond_supply_parts WHERE writer_pid=0;"))
 assert ok(mint_sql(measure.replace('signup:fixture','fallback')))=='1260\n1'
 rollback=target.split('-- ROLLBACK as a new migration')[1].splitlines()[1:]
 ok(mint_sql('\n'.join(line.removeprefix('-- ') for line in rollback)))
 ok('DROP DATABASE phone_mint; DROP ROLE anon,authenticated,service_role;')
 print('Phone Mint old scan, drift, grants, snapshot, rollback, replay and fallback passed')
 # Qualify the measurement contract with legacy and current receipt shapes.
 fixture=(root/'scripts/ci/fixtures/arena-measurement.sql').read_text()
 clicks=next((root/'supabase/migrations').glob('*_arena_onboarding_clicks.sql')).read_text()
 report=next((root/'supabase/migrations').glob('*_arena_onboarding_metrics.sql')).read_text()
 ok("CREATE DATABASE arena_measurement;")
 ok("\\connect arena_measurement\n"+fixture.replace('-- METRICS MIGRATION',clicks+report))
 ok("DROP DATABASE arena_measurement; DROP ROLE anon,authenticated,service_role;")
 ok((root/'scripts/ci/fixtures/club-messenger-welcome.sql').read_text())
 migration=(root/'supabase/migrations/20261016033645_club_messenger_welcome_and_verified_relationships.sql').read_text()
 ok(migration)
 assert ok('SELECT count(*) FROM club_messenger_admissions;')=='0','Historical member backfill'
 ok((root/'scripts/ci/fixtures/club-messenger-welcome-cases.sql').read_text())
 refused("SET ROLE authenticated; SELECT * FROM club_messenger_welcome_templates;",'permission denied')
 refused("SET ROLE authenticated; SELECT fn_messenger_club_relationships('00000000-0000-4000-8000-000000000001',ARRAY[]::uuid[]);",'permission denied')
 refused("SET ROLE authenticated; SELECT fn_deliver_club_messenger_welcome();",'permission denied')
 refused("SET request.jwt.claim.sub='00000000-0000-4000-8000-000000000007'; SET ROLE authenticated; SELECT fn_save_club_welcome_message('00000000-0000-4000-8000-000000000100','Forged',true,0,gen_random_uuid());",'Active Club Staff')
 refused("SET request.jwt.claim.sub='00000000-0000-4000-8000-000000000002'; SET ROLE authenticated; SELECT fn_save_club_welcome_message('00000000-0000-4000-8000-000000000100','Stale',true,0,gen_random_uuid());",'Changed In Another Window')
 refused(migration,'already installed')
 ok("CREATE TABLE ca_declared_money_triggers(table_name text,trigger_name text,note text,PRIMARY KEY(table_name,trigger_name)); ALTER TABLE social_conversations ADD COLUMN group_name text; ALTER TABLE social_messages ADD COLUMN is_deleted boolean DEFAULT false;")
 sequence=(root/'supabase/migrations/20261019161708_club_messenger_welcome_sequence_and_staff_notice_groups.sql').read_text()
 ok(sequence)
 ok((root/'scripts/ci/fixtures/club-messenger-welcome-sequence-cases.sql').read_text())
 refused("SET ROLE authenticated; SELECT fn_dispatch_club_owner_welcomes(1);",'permission denied')
 refused("SET ROLE authenticated; SELECT * FROM club_messenger_owner_followups;",'permission denied')
 refused(sequence,'already installed')
 # The platform welcome uses a separate login clock, never club admission.
 fixtures=root/'scripts/ci/fixtures'
 ok('CREATE SCHEMA smarter_private;')
 ok((fixtures/'arena-login-before.sql').read_text())
 ok((fixtures/'arena-login-setup.sql').read_text())
 login=next((root/'supabase/migrations').glob('*_arena_login_messages.sql')).read_text()
 # Every domain the reminder refuses is one the award refuses too. The award's list may be longer.
 import re
 listed=set(re.findall(r"'([a-z0-9.-]+)'",(root/'src/lib/disposableEmailDomains.js').read_text().split('new Set([')[1].split(']))')[0]))
 reminder=set(re.findall(r"'([a-z0-9-]+(?:\.[a-z0-9-]+)+)'",login[login.index("'guerrillamail.com'"):login.index("'greensloth.com'")+16]))
 assert len(reminder)>50 and reminder<=listed, ('Phone reminder and award disposable domains drifted', reminder-listed)
 ok(next((root/'supabase/migrations').glob('*_arena_login_welcome_queue.sql')).read_text())
 refused('SET ROLE authenticated; SELECT * FROM public.arena_login_welcomes;','permission denied')
 ok(login)
 refused(login,'dependencies changed')
 refused('SET ROLE authenticated; SELECT fn_messenger_dispatch_scheduled(1);','permission denied')
 ok((fixtures/'arena-login-messages.sql').read_text())
 ok((fixtures/'arena-onboarding-setup.sql').read_text())
 for name in ('arena_onboarding_queue','my_arena_rewards','arena_onboarding_messages'):
  onboarding=next((root/'supabase/migrations').glob('*_'+name+'.sql')).read_text()
  ok(onboarding)
 refused(onboarding,'dependencies changed')
 refused('SET ROLE authenticated; SELECT * FROM public.arena_onboarding_deliveries;','permission denied')
 refused('SET ROLE authenticated; SELECT fn_prepare_phone_diamond_receipt(gen_random_uuid());','permission denied')
 refused('SET ROLE anon; SELECT fn_my_arena_rewards();','permission denied')
 ok((fixtures/'arena-onboarding-cases.sql').read_text())
 # Verify the real OTP handler that starts a phone receipt as well as the SQL consumer.
 r=call(['node','--experimental-vm-modules','--test',root/'__tests__/second-factor-phone-change-needs-the-current-factor.test.mjs'])
 assert r.returncode==0,r.stdout+r.stderr
 # Leave a real service transaction open while a second worker claims rows.
 actor=ok("SELECT gen_random_uuid()")
 ok(f"""INSERT INTO profiles(id,username) VALUES('{actor}','Concurrent');
 INSERT INTO auth.users(id,email,last_sign_in_at) VALUES('{actor}','anonymous@player.invalid',now()-interval '11 minutes');""")
 first=subprocess.Popen(cmd,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,env=env)
 dispatch="SET ROLE service_role; SELECT fn_messenger_dispatch_scheduled(10)->'arena_welcomes'->>'sent';"
 try:
  first.stdin.write('BEGIN; '+dispatch+'\n');first.stdin.flush()
  assert first.stdout.readline().strip()=='1','First worker failed'
  assert ok('SET statement_timeout=2000; '+dispatch)=='0','Second worker raced'
  out,err=first.communicate('COMMIT;\n',timeout=10)
  assert first.returncode==0,err
 finally:
  if first.poll() is None: first.kill();first.wait()
 assert ok("SELECT count(*) FROM social_messages WHERE media_metadata->>'kind'='arena_support_welcome'")=='1'
 print('Arena login message PostgreSQL cases passed')
 print(json.dumps({'passed':True,'cases':['no-historical-blast','five-role-settings','own-template-cas-and-replay','final-assignment-at-commit','pending-sends-nothing','owner-fallback','duplicate-update-no-resend','assignment-introduction','rejoin-new-admission','disabled-no-retroactive-send','rollback-no-message','blocked-no-bypass','authoritative-upline-labels','cross-club-isolation','direct-table-and-private-rpc-denied','player-cannot-configure','replay-refused','two-owner-slots','owner-slot-owner-only','first-agent-then-ten-minute-owner','early-dispatch-refused','delayed-send-exact-once','delayed-block-respected','five-promotion-roles-enrolled','demotion-removes-access','player-cannot-forge-participant','no-persisted-sequence-fixture']}))
finally:
 if (cluster/'data/postmaster.pid').exists():
  r=call([pg/'pg_ctl','-D',cluster/'data','-m','fast','-w','stop']);assert r.returncode==0,r.stderr
 shutil.rmtree(cluster)
