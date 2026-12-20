CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE SCHEMA smarter_private;
CREATE TABLE profiles(id uuid primary key,username text,phone_verified boolean,created_at timestamptz,last_seen timestamptz,total_hands_played int);
CREATE VIEW smarter_private.sp_real_humans AS SELECT * FROM profiles;
CREATE TABLE arena_login_welcomes(user_id uuid,arena_welcome_due timestamptz,arena_welcome_result text,arena_welcome_message uuid);
CREATE TABLE smarter_private.kings_phone_offer_deliveries(user_id uuid,status text,reason text,decided_at timestamptz,message_id uuid);
CREATE TABLE ca_mint_ledger(op_id text,holder_id uuid,holder_type text,asset text,action text,amount numeric,reason text,created_at timestamptz);
CREATE TABLE wheel_spins(user_id uuid,created_at timestamptz,is_welcome boolean,is_fixture boolean,prize_value_chips numeric);
CREATE TABLE player_stats(user_id uuid,hands_played int);
CREATE TABLE social_messages(id uuid,sender_id uuid,conversation_id uuid,created_at timestamptz,read_at timestamptz,media_metadata jsonb,content text,is_deleted boolean);
CREATE TABLE social_conversation_participants(conversation_id uuid,user_id uuid,last_read_at timestamptz);
-- METRICS MIGRATION
DO $case$
DECLARE
  person uuid:=gen_random_uuid(); actor uuid:=gen_random_uuid(); thread uuid:=gen_random_uuid();
  msg uuid:=gen_random_uuid(); body jsonb;
BEGIN
  INSERT INTO profiles VALUES(person,'Alpha',true,now()-interval '9 days',now(),0);
  INSERT INTO player_stats VALUES(person,10);
  INSERT INTO social_conversation_participants VALUES(thread,person,now()),(thread,actor,null);
  INSERT INTO social_messages VALUES(msg,actor,thread,now(),null,'{"kind":"kings_phone_offer"}','https://smarter.poker/hub/verify-phone?choice=phone',false);
  INSERT INTO smarter_private.kings_phone_offer_deliveries VALUES(person,'sent',null,now(),msg);
  INSERT INTO ca_mint_ledger VALUES('signup:'||person,person,'player','diamonds','mint',500,'Phone verification: 500 Diamonds',now());
  INSERT INTO wheel_spins VALUES(person,now(),true,false,6),(person,now(),true,true,99),(person,now(),false,false,15);
  ASSERT NOT record_arena_onboarding_click(actor,msg,'verify');
  ASSERT NOT record_arena_onboarding_click(person,msg,'spin');
  ASSERT NOT record_arena_onboarding_click(person,msg,'other');
  ASSERT record_arena_onboarding_click(person,msg,'verify');
  ASSERT record_arena_onboarding_click(person,msg,'verify');
  ASSERT (SELECT count(*) FROM public.arena_onboarding_clicks)=1;
  body:=arena_onboarding_report(7,null);
  ASSERT body#>>'{players,0,name}' IS NULL;
  ASSERT body#>>'{players,0,messages,0,clicks,verify}' IS NOT NULL;
  ASSERT body#>>'{players,0,messages,0,opened}'='true';
  ASSERT body#>>'{players,0,played}'='true' AND body#>>'{players,0,diamonds}'='500' AND body#>>'{players,0,chips}'='6';
  CREATE TABLE arena_onboarding_preferences(user_id uuid,reminders_enabled boolean);
  CREATE TABLE arena_onboarding_deliveries(user_id uuid,kind text,variant text,created_at timestamptz,due_at timestamptz,status text,reason text,message_id uuid,decided_at timestamptz);
  INSERT INTO arena_onboarding_preferences VALUES(person,false);
  INSERT INTO arena_onboarding_deliveries VALUES(person,'kings_phone_offer','B',now(),now(),'sent',null,msg,now());
  body:=arena_onboarding_report(30,'alpha')->'players'->0;
  ASSERT body->>'disabled'='true' AND body->>'name'='Alpha';
  ASSERT jsonb_array_length(body->'messages')=1 AND body#>>'{messages,0,variant}'='B';
  ASSERT arena_onboarding_report(30,'other')->'players'='[]'::jsonb;
  ASSERT NOT has_function_privilege('authenticated','public.record_arena_onboarding_click(uuid,uuid,text)','execute');
  ASSERT NOT has_function_privilege('anon','public.arena_onboarding_report(integer,text)','execute');
END $case$;
