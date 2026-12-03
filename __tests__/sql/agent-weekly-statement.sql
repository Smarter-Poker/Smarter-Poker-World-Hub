\set ON_ERROR_STOP on
-- Weekly statement for every agent (migrations 20261203005628 and 20261203005629): reconciliation
-- with the Monday invoice, who may read it, the data and maintenance gates,
-- and idempotent Monday delivery into the invoice conversation.
DO $$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF;
END $$;
CREATE SCHEMA extensions;
CREATE SCHEMA smarter_private;
CREATE SCHEMA cron;
CREATE TABLE cron.job(jobid bigserial PRIMARY KEY,jobname text UNIQUE,schedule text,command text);
CREATE FUNCTION cron.schedule(n text,s text,c text) RETURNS bigint LANGUAGE sql AS $$
 INSERT INTO cron.job(jobname,schedule,command) VALUES(n,s,c) ON CONFLICT(jobname) DO UPDATE SET schedule=excluded.schedule,command=excluded.command RETURNING jobid $$;
CREATE TABLE accounting_invoice_deliveries(invoice_id uuid,recipient_id uuid,message_id uuid);
CREATE TABLE messenger_hidden_messages(user_id uuid,message_id uuid);
CREATE FUNCTION fn_messenger_message_visible_to(uuid,uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
CREATE TABLE profiles(id uuid PRIMARY KEY,display_name text,username text);
CREATE TABLE unions(id uuid PRIMARY KEY,name text);
CREATE TABLE clubs(id uuid PRIMARY KEY,name text,union_id uuid,owner_id uuid);
CREATE TABLE union_clubs(union_id uuid,club_id uuid);
CREATE TABLE agents(id uuid PRIMARY KEY,user_id uuid,club_id uuid,parent_agent_id uuid,status text,role text,credit_limit numeric,credit_used numeric,
 commission_rate numeric DEFAULT 0,created_at timestamptz DEFAULT now());
CREATE TABLE club_members(club_id uuid,user_id uuid,is_active boolean,membership_lifecycle_status text,status text,role text);
CREATE TABLE credit_invoices(id uuid PRIMARY KEY,agent_id uuid,period_start timestamptz,period_end timestamptz,debt_owed numeric,amount_paid numeric,amount_remaining numeric,status text,due_date timestamptz,created_at timestamptz DEFAULT now(),paid_at timestamptz,void_reason text);
CREATE TABLE settlement_invoices(id uuid PRIMARY KEY,club_id uuid,invoice_number text,invoice_type text,net_amount numeric,status text,due_at timestamptz,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now(),breakdown jsonb,source_credit_invoice_id uuid,adjusts_invoice_id uuid,
 from_entity_type text,from_entity_id text,to_entity_type text,to_entity_id text,transferred_at timestamptz);
CREATE TABLE weekly_accounting_payout_pauses(run_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),period_start timestamptz,period_end timestamptz,phase text,expires_at timestamptz);
CREATE TABLE social_conversations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),last_message_at timestamptz,last_message_preview text,updated_at timestamptz,scope_key text UNIQUE);
CREATE TABLE social_messages(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),conversation_id uuid,sender_id uuid,content text NOT NULL,message_type text DEFAULT 'text',media_metadata jsonb,created_at timestamptz DEFAULT now());
CREATE TABLE social_pages(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),linked_entity_type text,linked_entity_id text);
CREATE TABLE notifications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL,type text NOT NULL,title text NOT NULL,message text,data jsonb,read boolean DEFAULT false,action_url text,metadata jsonb);
CREATE TABLE smarter_private.weekly_agent_statements(period_start timestamptz,period_end timestamptz,club_id uuid,agent_user_id uuid,message_id uuid,statement jsonb);
CREATE TABLE smarter_private.weekly_agent_statement_runs(period_end timestamptz PRIMARY KEY,summaries integer,delivered_at timestamptz);
-- One private conversation per club and person, as the invoice delivery uses.
CREATE FUNCTION smarter_private.private_accounting_conversation(p_scope uuid,p_kind text,p_issuer uuid,p_sender uuid,p_person uuid,p_name text,p_page uuid)
RETURNS uuid LANGUAGE plpgsql AS $$ DECLARE v uuid; BEGIN
 IF p_person='00000000-0000-4000-8000-0000000000bb'::uuid THEN RAISE EXCEPTION 'Conversation unavailable'; END IF;
 INSERT INTO social_conversations(scope_key) VALUES(p_scope::text||':'||p_kind||':'||p_issuer::text||':'||p_person::text)
 ON CONFLICT(scope_key) DO UPDATE SET scope_key=excluded.scope_key RETURNING id INTO v; RETURN v; END $$;
CREATE FUNCTION fn_caller_is_engine() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT coalesce(current_setting('test.service',true),'false')='true' $$;
-- Union owner of record is user ...09.
CREATE FUNCTION fn_is_union_overseer(u uuid,p uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT u='00000000-0000-4000-8000-000000000099'::uuid AND p='00000000-0000-4000-8000-000000000009'::uuid $$;
CREATE FUNCTION public.fn_union_week_start(p_at timestamp with time zone DEFAULT now()) RETURNS timestamp with time zone LANGUAGE sql IMMUTABLE SET search_path TO 'public', 'extensions'
AS $function$ SELECT date_trunc('week', (p_at AT TIME ZONE 'America/Los_Angeles')) AT TIME ZONE 'America/Los_Angeles'; $function$;
CREATE FUNCTION public.fn_union_prev_week_start(p_at timestamp with time zone DEFAULT now()) RETURNS timestamp with time zone LANGUAGE sql IMMUTABLE SET search_path TO 'public', 'extensions'
AS $function$ SELECT (date_trunc('week', (p_at AT TIME ZONE 'America/Los_Angeles')) - interval '7 days') AT TIME ZONE 'America/Los_Angeles'; $function$;
\ir ../../supabase/migrations/20261117190700_accounting_received_payments.sql
\ir ../../supabase/migrations/20261202232200_invoice_outstanding_reader_and_one_tap_mark_paid.sql
\ir ../../supabase/migrations/20261203005628_agent_weekly_statement_ledger.sql
\ir ../../supabase/migrations/20261203005629_agent_weekly_statement_card_and_monday_delivery.sql
\ir ../../supabase/migrations/20261203013843_agent_weekly_statement_ledger_grants.sql

-- People: 01 club owner, 02 agent on credit, 03 upline agent (prepaid),
-- 04 stranger, 06 player, 07 sub agent of 02, 08 player of 07, 09 union
-- owner, 0a idle agent, 0c club admin, bb agent whose delivery fails.
INSERT INTO profiles VALUES
 ('00000000-0000-4000-8000-000000000001','Kingfish','kingfish'),('00000000-0000-4000-8000-000000000002','Twin','twin'),
 ('00000000-0000-4000-8000-000000000003','Parent','parent'),('00000000-0000-4000-8000-000000000004','Stranger','stranger'),
 ('00000000-0000-4000-8000-000000000006','Pat','pat'),('00000000-0000-4000-8000-000000000007','Sub','sub'),
 ('00000000-0000-4000-8000-000000000008','Leaf','leaf'),('00000000-0000-4000-8000-000000000009','Union Boss','boss'),
 ('00000000-0000-4000-8000-00000000000a','Idle','idle'),('00000000-0000-4000-8000-00000000000c','Admin','admin'),
 ('00000000-0000-4000-8000-0000000000bb','Broken','broken');
INSERT INTO unions VALUES('00000000-0000-4000-8000-000000000099','Midway Union');
INSERT INTO clubs VALUES('00000000-0000-4000-8000-000000000010','Kings Club','00000000-0000-4000-8000-000000000099','00000000-0000-4000-8000-000000000001');
INSERT INTO union_clubs VALUES('00000000-0000-4000-8000-000000000099','00000000-0000-4000-8000-000000000010');
INSERT INTO social_pages(linked_entity_type,linked_entity_id) VALUES('club','00000000-0000-4000-8000-000000000010');
INSERT INTO club_members VALUES('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000001',true,'active','active','owner'),
 ('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-00000000000c',true,'active','active','admin');
INSERT INTO agents(id,user_id,club_id,parent_agent_id,status,role,credit_limit,credit_used,commission_rate) VALUES
 ('00000000-0000-4000-8000-000000000020','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000021','active','agent',1000,500,0.40),
 ('00000000-0000-4000-8000-000000000021','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000010',null,'active','super_agent',0,0,0.50),
 ('00000000-0000-4000-8000-000000000022','00000000-0000-4000-8000-000000000007','00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000020','active','agent',0,0,0.30),
 ('00000000-0000-4000-8000-000000000023','00000000-0000-4000-8000-00000000000a','00000000-0000-4000-8000-000000000010',null,'active','agent',0,0,0.30),
 ('00000000-0000-4000-8000-000000000024','00000000-0000-4000-8000-0000000000bb','00000000-0000-4000-8000-000000000010',null,'active','agent',0,0,0.30);
-- Twin's Monday credit bill for the week of Nov 23 (and a void one that must be ignored).
INSERT INTO credit_invoices(id,agent_id,period_start,period_end,debt_owed,amount_paid,amount_remaining,status,due_date,created_at) VALUES
 ('00000000-0000-4000-8000-000000000030','00000000-0000-4000-8000-000000000020','2026-11-23T08:00Z','2026-11-30T08:00Z',1000,0,1000,'pending','2026-12-02T08:00Z','2026-11-30T10:00Z'),
 ('00000000-0000-4000-8000-000000000031','00000000-0000-4000-8000-000000000020','2026-11-23T08:00Z','2026-11-30T08:00Z',300,0,300,'void','2026-12-02T08:00Z','2026-11-30T10:30Z');
INSERT INTO settlement_invoices(id,club_id,invoice_number,invoice_type,net_amount,status,due_at,breakdown,source_credit_invoice_id,from_entity_type,from_entity_id,to_entity_type,to_entity_id,transferred_at) VALUES
 ('00000000-0000-4000-8000-000000000043','00000000-0000-4000-8000-000000000010','CA-54','transaction_receipt',1000,'generated','2026-12-02T08:00Z','{"kind":"credit_invoice"}','00000000-0000-4000-8000-000000000030','agent','00000000-0000-4000-8000-000000000002','club','00000000-0000-4000-8000-000000000010',null),
 ('00000000-0000-4000-8000-000000000044','00000000-0000-4000-8000-000000000010','CA-55','transaction_receipt',300,'generated','2026-12-02T08:00Z','{"kind":"credit_invoice"}','00000000-0000-4000-8000-000000000031','agent','00000000-0000-4000-8000-000000000002','club','00000000-0000-4000-8000-000000000010',null),
 -- Monday commission receipts paid into Parent's wallet by the club (two parts).
 ('00000000-0000-4000-8000-000000000045','00000000-0000-4000-8000-000000000010','CA-70','club_to_agent',100,'paid',null,'{"category":"commission","period_start":"2026-11-23T08:00:00Z"}',null,'club','00000000-0000-4000-8000-000000000010','agent','00000000-0000-4000-8000-000000000003','2026-11-30T10:05Z'),
 ('00000000-0000-4000-8000-000000000046','00000000-0000-4000-8000-000000000010','CA-71','club_to_agent',20.50,'paid',null,'{"category":"commission","period_start":"2026-11-23T08:00:00Z"}',null,'club','00000000-0000-4000-8000-000000000010','agent','00000000-0000-4000-8000-000000000003','2026-11-30T10:06Z'),
 -- Same category, other week: must not count.
 ('00000000-0000-4000-8000-000000000047','00000000-0000-4000-8000-000000000010','CA-60','club_to_agent',999,'paid',null,'{"category":"commission","period_start":"2026-11-16T08:00:00Z"}',null,'club','00000000-0000-4000-8000-000000000010','agent','00000000-0000-4000-8000-000000000003','2026-11-23T10:05Z'),
 -- Twin paid player rakeback to Pat.
 ('00000000-0000-4000-8000-000000000048','00000000-0000-4000-8000-000000000010','CA-72','agent_to_player',12,'paid',null,'{"category":"rakeback","period_start":"2026-11-23T08:00:00Z"}',null,'agent','00000000-0000-4000-8000-000000000002','player','00000000-0000-4000-8000-000000000006','2026-11-30T10:07Z');

-- The certified weekly agent book the Monday run stored.
INSERT INTO smarter_private.weekly_agent_statements(period_start,period_end,club_id,agent_user_id,statement) VALUES
 ('2026-11-23T08:00Z','2026-11-30T08:00Z','00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000002','{
  "period_start":"2026-11-23T08:00:00Z","period_end":"2026-11-30T08:00:00Z",
  "totals":{"fees":330,"people":4,"agent_net":-12,"poker_net":-400,"player_rakeback":22},
  "people":[
   {"user_id":"00000000-0000-4000-8000-000000000002","name":"twin","role":"agent","path":["00000000-0000-4000-8000-000000000002"],"fees":30,"cash_fee_entries":10,"tournament_fee_entries":0,"player_rakeback":0,
    "agent_commission":0,"own_play_commission":0,"downline_commission":0,"agent_gross":0,"sent_to_agents":0,"sent_to_players":12,"agent_net":-12},
   {"user_id":"00000000-0000-4000-8000-000000000006","name":"pat","role":"player","path":["00000000-0000-4000-8000-000000000002","00000000-0000-4000-8000-000000000006"],"fees":200,"cash_fee_entries":80,"tournament_fee_entries":2,"player_rakeback":12},
   {"user_id":"00000000-0000-4000-8000-000000000007","name":"sub","role":"agent","path":["00000000-0000-4000-8000-000000000002","00000000-0000-4000-8000-000000000007"],"fees":40,"cash_fee_entries":15,"tournament_fee_entries":0,"player_rakeback":0},
   {"user_id":"00000000-0000-4000-8000-000000000008","name":"leaf","role":"player","path":["00000000-0000-4000-8000-000000000002","00000000-0000-4000-8000-000000000007","00000000-0000-4000-8000-000000000008"],"fees":60,"cash_fee_entries":20,"tournament_fee_entries":1,"player_rakeback":10}]}'),
 ('2026-11-23T08:00Z','2026-11-30T08:00Z','00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000003','{
  "period_start":"2026-11-23T08:00:00Z","period_end":"2026-11-30T08:00:00Z",
  "totals":{"fees":330,"people":5,"agent_net":120.50,"poker_net":-400,"player_rakeback":22},
  "people":[
   {"user_id":"00000000-0000-4000-8000-000000000003","name":"parent","role":"super_agent","path":["00000000-0000-4000-8000-000000000003"],"fees":0,"cash_fee_entries":0,"tournament_fee_entries":0,"player_rakeback":0,
    "agent_commission":120.50,"own_play_commission":0,"downline_commission":120.50,"agent_gross":120.50,"sent_to_agents":0,"sent_to_players":0,"agent_net":120.50},
   {"user_id":"00000000-0000-4000-8000-000000000002","name":"twin","role":"agent","path":["00000000-0000-4000-8000-000000000003","00000000-0000-4000-8000-000000000002"],"fees":30,"player_rakeback":0},
   {"user_id":"00000000-0000-4000-8000-000000000006","name":"pat","role":"player","path":["00000000-0000-4000-8000-000000000003","00000000-0000-4000-8000-000000000002","00000000-0000-4000-8000-000000000006"],"fees":200,"player_rakeback":12},
   {"user_id":"00000000-0000-4000-8000-000000000007","name":"sub","role":"agent","path":["00000000-0000-4000-8000-000000000003","00000000-0000-4000-8000-000000000002","00000000-0000-4000-8000-000000000007"],"fees":40,"player_rakeback":0},
   {"user_id":"00000000-0000-4000-8000-000000000008","name":"leaf","role":"player","path":["00000000-0000-4000-8000-000000000003","00000000-0000-4000-8000-000000000002","00000000-0000-4000-8000-000000000007","00000000-0000-4000-8000-000000000008"],"fees":60,"player_rakeback":10}]}'),
 ('2026-11-23T08:00Z','2026-11-30T08:00Z','00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000001','{
  "period_start":"2026-11-23T08:00:00Z","period_end":"2026-11-30T08:00:00Z","totals":{"fees":5,"player_rakeback":0},
  "people":[{"user_id":"00000000-0000-4000-8000-000000000001","name":"kingfish","role":"owner","path":["00000000-0000-4000-8000-000000000001"],"fees":5,"agent_gross":0,"sent_to_players":0}]}'),
 ('2026-11-23T08:00Z','2026-11-30T08:00Z','00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-00000000000a','{
  "period_start":"2026-11-23T08:00:00Z","period_end":"2026-11-30T08:00:00Z","totals":{"fees":0,"player_rakeback":0},
  "people":[{"user_id":"00000000-0000-4000-8000-00000000000a","name":"idle","role":"agent","path":["00000000-0000-4000-8000-00000000000a"],"fees":0,"agent_gross":0,"sent_to_players":0}]}'),
 ('2026-11-23T08:00Z','2026-11-30T08:00Z','00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-0000000000bb','{
  "period_start":"2026-11-23T08:00:00Z","period_end":"2026-11-30T08:00:00Z","totals":{"fees":9,"player_rakeback":0},
  "people":[{"user_id":"00000000-0000-4000-8000-0000000000bb","name":"broken","role":"agent","path":["00000000-0000-4000-8000-0000000000bb"],"fees":9,"agent_gross":0,"sent_to_players":0}]}');
SELECT set_config('test.service','true',false);

DO $$ DECLARE r jsonb; s jsonb; bill jsonb; n int;
 club uuid:='00000000-0000-4000-8000-000000000010'; kingfish uuid:='00000000-0000-4000-8000-000000000001';
 twin uuid:='00000000-0000-4000-8000-000000000002'; parent uuid:='00000000-0000-4000-8000-000000000003';
 stranger uuid:='00000000-0000-4000-8000-000000000004'; sub uuid:='00000000-0000-4000-8000-000000000007';
 boss uuid:='00000000-0000-4000-8000-000000000009'; admin uuid:='00000000-0000-4000-8000-00000000000c';
 wk timestamptz:='2026-11-25T18:00Z'; mon_open timestamptz:='2026-11-30T12:15Z';
BEGIN
 -- Maintenance window gate: 4 to 6 AM Chicago, before 6:15, after noon, and other days never run.
 FOREACH s IN ARRAY ARRAY['"2026-11-30T10:30:00Z"','"2026-11-30T11:15:00Z"','"2026-11-30T12:05:00Z"','"2026-11-30T19:00:00Z"','"2026-12-01T12:15:00Z"']::jsonb[] LOOP
  r:=fn_deliver_agent_weekly_statements((s#>>'{}')::timestamptz);
  IF r->>'skipped'<>'outside_window' THEN RAISE EXCEPTION 'Window gate let % through: %',s,r; END IF;
 END LOOP;
 IF EXISTS(SELECT FROM agent_weekly_statement_runs) OR EXISTS(SELECT FROM social_messages) THEN RAISE EXCEPTION 'Gated attempt left rows'; END IF;
 IF NOT fn_agent_statement_window_open('2026-07-06T11:15Z') OR fn_agent_statement_window_open('2026-07-06T18:15Z') THEN RAISE EXCEPTION 'CDT window wrong'; END IF;

 -- Data presence gate: the Monday run has not stored the week's statements yet.
 r:=fn_deliver_agent_weekly_statements(mon_open);
 IF r->>'skipped'<>'statements_not_ready' OR EXISTS(SELECT FROM social_messages) THEN RAISE EXCEPTION 'Data gate let through: %',r; END IF;
 r:=fn_agent_weekly_statements_preview(wk);
 IF (r->'gate'->>'statements_ready')::boolean OR (r->>'period_end')::timestamptz<>'2026-11-30T08:00Z' THEN RAISE EXCEPTION 'Preview gate wrong %',r->'gate'; END IF;
 INSERT INTO smarter_private.weekly_agent_statement_runs VALUES('2026-11-30T08:00Z',5,'2026-11-30T10:10Z');
 -- An open payout pause also holds delivery; a stale one does not.
 INSERT INTO weekly_accounting_payout_pauses(period_start,period_end,phase,expires_at) VALUES('2026-11-23T08:00Z','2026-11-30T08:00Z','paying','2026-11-30T12:30Z');
 r:=fn_deliver_agent_weekly_statements(mon_open);
 IF r->>'skipped'<>'payout_paused' THEN RAISE EXCEPTION 'Pause gate let through: %',r; END IF;
 IF (SELECT attempts FROM agent_weekly_statement_runs)<>2 THEN RAISE EXCEPTION 'Attempts not counted'; END IF;

 -- Reader reconciles with the Monday invoice, read from stored amounts.
 s:=fn_agent_weekly_statement(kingfish,twin,club,wk);
 bill:=fn_messenger_invoice_row(twin,'00000000-0000-4000-8000-000000000043');
 IF (s->>'available')::boolean IS NOT TRUE OR (s->'week'->>'period_start')::timestamptz<>'2026-11-23T08:00Z' THEN RAISE EXCEPTION 'Week wrong %',s->'week'; END IF;
 IF s->'bottom_line'->>'direction'<>'agent_owes_club' OR (s->'bottom_line'->>'amount')::numeric<>(bill->>'owed')::numeric OR (s->'bottom_line'->>'amount')::numeric<>1000
 OR s->'bottom_line'->>'number'<>'CA-54' OR s->'bottom_line'->>'invoice_id'<>'00000000-0000-4000-8000-000000000043' OR s->'bottom_line'->>'status'<>bill->>'status'
 THEN RAISE EXCEPTION 'Bottom line does not match the invoice %',s->'bottom_line'; END IF;
 IF fn_agent_statement_headline(s)<>'You Owe Kings Club 1,000.00' THEN RAISE EXCEPTION 'Headline wrong %',fn_agent_statement_headline(s); END IF;
 IF jsonb_array_length(s->'lines')<>3 OR s->'lines'->0->>'kind'<>'self' OR s->'lines'->0->>'name'<>'Twin'
 OR s->'lines'->1->>'name'<>'pat' OR (s->'lines'->1->>'rake')::numeric<>200 OR (s->'lines'->1->>'rakeback')::numeric<>12 OR (s->'lines'->1->>'hands')::numeric<>80
 OR s->'lines'->2->>'kind'<>'sub_agent' OR (s->'lines'->2->>'people')::int<>2 OR (s->'lines'->2->>'rake')::numeric<>100 OR (s->'lines'->2->>'rakeback')::numeric<>10
 THEN RAISE EXCEPTION 'Lines wrong %',s->'lines'; END IF;
 IF (s->'totals'->>'total_rake')::numeric<>330 OR (s->'totals'->>'players_rakeback_paid')::numeric<>12 OR (s->'totals'->>'net_kept')::numeric<>-12
 OR (s->'totals'->>'rate')::numeric<>0.40 OR (s->'reconciliation'->>'player_receipts_match')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'Totals wrong %',s->'totals'; END IF;
 s:=fn_agent_weekly_statement(parent,parent,club,wk);
 IF s->'bottom_line'->>'direction'<>'club_owes_agent' OR (s->'bottom_line'->>'amount')::numeric<>120.50 OR s->'bottom_line'->>'number'<>'CA-70'
 OR s->'bottom_line'->'numbers'<>'["CA-70","CA-71"]' OR (s->'reconciliation'->>'wallet_receipts_match')::boolean IS NOT TRUE
 OR (s->'totals'->>'rakeback_earned')::numeric<>120.50 THEN RAISE EXCEPTION 'Receipt bottom line wrong %',s; END IF;
 IF fn_agent_statement_headline(s)<>'Kings Club Owes You 120.50' THEN RAISE EXCEPTION 'Owed headline wrong'; END IF;
 -- An agents.id is accepted for the agent.
 IF fn_agent_weekly_statement(twin,'00000000-0000-4000-8000-000000000020',club,wk)->'agent'->>'user_id'<>twin::text THEN RAISE EXCEPTION 'Agent id not resolved'; END IF;
 -- Past week with no stored book: not ready, nothing invented.
 s:=fn_agent_weekly_statement(twin,twin,club,'2026-11-18T18:00Z');
 IF (s->>'available')::boolean OR s->>'status'<>'not_ready' OR s ? 'bottom_line' THEN RAISE EXCEPTION 'Missing week invented %',s; END IF;

 -- Who may read: the agent, upline, owner, admin, union owner. Nobody else.
 PERFORM fn_agent_weekly_statement(twin,twin,club,wk);
 PERFORM fn_agent_weekly_statement(parent,twin,club,wk);
 PERFORM fn_agent_weekly_statement(admin,twin,club,wk);
 PERFORM fn_agent_weekly_statement(boss,twin,club,wk);
 PERFORM fn_agent_weekly_statement(twin,sub,club,wk);
 BEGIN PERFORM fn_agent_weekly_statement(stranger,twin,club,wk); RAISE EXCEPTION 'Stranger read'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM fn_agent_weekly_statement(sub,twin,club,wk); RAISE EXCEPTION 'Downline read upline'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM fn_agent_weekly_statement(twin,parent,club,wk); RAISE EXCEPTION 'Agent read upline'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM fn_agent_weekly_statement(stranger,twin,club,'2026-11-18T18:00Z'); RAISE EXCEPTION 'Stranger probed week'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;

 -- Preview is read-only and says what would go out.
 UPDATE weekly_accounting_payout_pauses SET phase='released';
 r:=fn_agent_weekly_statements_preview(wk);
 IF (r->>'would_send')::int<>3 OR jsonb_array_length(r->'statements')<>5 OR (r->'gate'->>'statements_ready')::boolean IS NOT TRUE
 OR (SELECT count(*) FROM jsonb_array_elements(r->'statements') x WHERE x->>'skip_reason'='club_owner')<>1
 OR (SELECT count(*) FROM jsonb_array_elements(r->'statements') x WHERE x->>'skip_reason'='no_activity')<>1 THEN RAISE EXCEPTION 'Preview wrong %',r; END IF;
 IF EXISTS(SELECT FROM social_messages) OR EXISTS(SELECT FROM notifications) OR EXISTS(SELECT FROM agent_weekly_statement_deliveries) THEN RAISE EXCEPTION 'Preview wrote'; END IF;

 -- Delivery: one card and one notification per agent, owner and idle skipped,
 -- one failing agent does not block the others.
 r:=fn_deliver_agent_weekly_statements(mon_open);
 IF (r->>'sent')::int<>2 OR (r->>'skipped')::int<>2 OR (r->>'failed')::int<>1 OR r->'errors'->0->>'agent_user_id'<>'00000000-0000-4000-8000-0000000000bb' THEN RAISE EXCEPTION 'Delivery result wrong %',r; END IF;
 IF (SELECT count(*) FROM social_messages)<>2 OR (SELECT count(*) FROM notifications)<>2 OR (SELECT count(*) FROM agent_weekly_statement_deliveries)<>2 THEN RAISE EXCEPTION 'Delivery rows wrong'; END IF;
 IF EXISTS(SELECT FROM social_messages WHERE sender_id<>kingfish OR media_metadata->>'kind'<>'agent_weekly_statement' OR message_type<>'text') THEN RAISE EXCEPTION 'Card metadata wrong'; END IF;
 IF NOT EXISTS(SELECT FROM social_messages m JOIN social_conversations c ON c.id=m.conversation_id
  WHERE c.scope_key=club::text||':club:'||club::text||':'||twin::text AND m.media_metadata->>'headline'='You Owe Kings Club 1,000.00'
   AND m.content LIKE '%Invoice CA-54%' AND m.content LIKE '%Week Of Nov 23 To Nov 29, 2026%' AND position('—' in m.content)=0)
 THEN RAISE EXCEPTION 'Card not in the invoice conversation: %',(SELECT jsonb_agg(to_jsonb(m)) FROM social_messages m); END IF;
 IF NOT EXISTS(SELECT FROM notifications n JOIN agent_weekly_statement_deliveries d ON d.notification_id=n.id AND d.agent_user_id=n.user_id
  WHERE n.user_id=parent AND n.type='agent_weekly_statement' AND n.read=false AND n.title='Weekly Statement · Kings Club'
   AND n.action_url='/hub/messenger?conversation='||d.conversation_id::text) THEN RAISE EXCEPTION 'Notification wrong'; END IF;
 IF (SELECT bottom_line->>'number' FROM agent_weekly_statement_deliveries WHERE agent_user_id=twin)<>'CA-54' THEN RAISE EXCEPTION 'Ledger bottom line wrong'; END IF;
 IF (fn_agent_weekly_statement(twin,twin,club,wk)->>'delivered_at') IS NULL THEN RAISE EXCEPTION 'Delivered time missing'; END IF;
 IF (SELECT completed_at FROM agent_weekly_statement_runs) IS NOT NULL THEN RAISE EXCEPTION 'Run completed despite a failure'; END IF;

 -- Hourly retries are idempotent; the failed agent is retried and succeeds.
 r:=fn_deliver_agent_weekly_statements('2026-11-30T13:15Z');
 IF (r->>'sent')::int<>0 OR (r->>'already_sent')::int<>2 OR (r->>'failed')::int<>1 THEN RAISE EXCEPTION 'Retry not idempotent %',r; END IF;
 ALTER FUNCTION smarter_private.private_accounting_conversation(uuid,text,uuid,uuid,uuid,text,uuid) RENAME TO private_accounting_conversation_broken;
 CREATE FUNCTION smarter_private.private_accounting_conversation(p_scope uuid,p_kind text,p_issuer uuid,p_sender uuid,p_person uuid,p_name text,p_page uuid)
 RETURNS uuid LANGUAGE plpgsql AS $f$ DECLARE v uuid; BEGIN
  INSERT INTO social_conversations(scope_key) VALUES(p_scope::text||':'||p_kind||':'||p_issuer::text||':'||p_person::text)
  ON CONFLICT(scope_key) DO UPDATE SET scope_key=excluded.scope_key RETURNING id INTO v; RETURN v; END $f$;
 r:=fn_deliver_agent_weekly_statements('2026-11-30T14:15Z');
 IF (r->>'sent')::int<>1 OR (r->>'already_sent')::int<>2 OR (r->>'failed')::int<>0 THEN RAISE EXCEPTION 'Failed agent not retried %',r; END IF;
 r:=fn_deliver_agent_weekly_statements('2026-11-30T15:15Z');
 IF (r->>'sent')::int<>0 OR (r->>'already_sent')::int<>3 THEN RAISE EXCEPTION 'Third attempt sent again %',r; END IF;
 SELECT count(*) INTO n FROM social_messages;
 IF n<>3 OR (SELECT count(*) FROM notifications)<>3 OR (SELECT count(*) FROM agent_weekly_statement_deliveries)<>3 THEN RAISE EXCEPTION 'Duplicate cards % ',n; END IF;
 IF (SELECT completed_at FROM agent_weekly_statement_runs) IS NULL OR (SELECT attempts FROM agent_weekly_statement_runs)<>6 THEN RAISE EXCEPTION 'Run log wrong'; END IF;
 IF (fn_agent_weekly_statements_preview(wk)->>'would_send')::int<>0 THEN RAISE EXCEPTION 'Preview still would send'; END IF;
 -- Nothing financial moved.
 IF EXISTS(SELECT FROM accounting_received_payments) OR (SELECT status FROM credit_invoices WHERE id='00000000-0000-4000-8000-000000000030')<>'pending'
 OR EXISTS(SELECT FROM agents WHERE credit_used NOT IN(0,500)) THEN RAISE EXCEPTION 'Money moved'; END IF;
 IF (SELECT schedule FROM cron.job WHERE jobname='agent-weekly-statements')<>'15 11-18 * * 1' THEN RAISE EXCEPTION 'Schedule wrong'; END IF;
END $$;
DO $$ BEGIN
 PERFORM set_config('test.service','false',true);
 BEGIN PERFORM fn_agent_weekly_statement('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000010','2026-11-25T18:00Z'); RAISE EXCEPTION 'Non-engine read'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM fn_deliver_agent_weekly_statements('2026-12-07T12:15Z'); RAISE EXCEPTION 'Non-engine delivery'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM fn_agent_weekly_statements_preview(null); RAISE EXCEPTION 'Non-engine preview'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT 'Agent weekly statement reconciliation, authorization, gates and idempotent delivery tests passed' result;
