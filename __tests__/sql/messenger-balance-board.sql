\set ON_ERROR_STOP on
-- Union Balance Board and Paid History (migration 20261203005106).
DO $$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF;
END $$;
CREATE SCHEMA extensions;
CREATE TABLE accounting_invoice_deliveries(invoice_id uuid,recipient_id uuid,message_id uuid);
CREATE TABLE messenger_hidden_messages(user_id uuid,message_id uuid);
CREATE FUNCTION fn_messenger_message_visible_to(uuid,uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
CREATE TABLE profiles(id uuid PRIMARY KEY,display_name text,username text);
CREATE TABLE unions(id uuid PRIMARY KEY,name text);
CREATE TABLE clubs(id uuid PRIMARY KEY,name text,union_id uuid);
CREATE TABLE union_clubs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),union_id uuid,club_id uuid);
CREATE TABLE agents(id uuid PRIMARY KEY,user_id uuid,club_id uuid,parent_agent_id uuid,status text,role text,credit_limit numeric,credit_used numeric);
CREATE TABLE club_members(club_id uuid,user_id uuid,is_active boolean,membership_lifecycle_status text,status text,role text);
CREATE TABLE credit_invoices(id uuid PRIMARY KEY,agent_id uuid,period_start timestamptz,period_end timestamptz,debt_owed numeric,amount_paid numeric,amount_remaining numeric,status text,due_date timestamptz,created_at timestamptz DEFAULT now(),paid_at timestamptz,void_reason text);
CREATE TABLE settlement_invoices(id uuid PRIMARY KEY,club_id uuid,invoice_number text,invoice_type text,net_amount numeric,status text,due_at timestamptz,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now(),breakdown jsonb,source_credit_invoice_id uuid,adjusts_invoice_id uuid);
CREATE FUNCTION fn_caller_is_engine() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT coalesce(current_setting('test.service',true),'false')='true' $$;
-- Union owner of record is user ...01.
CREATE FUNCTION fn_is_union_overseer(u uuid,p uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT u='00000000-0000-4000-8000-000000000099'::uuid AND p='00000000-0000-4000-8000-000000000001'::uuid $$;
\ir ../../supabase/migrations/20261117190700_accounting_received_payments.sql
\ir ../../supabase/migrations/20261202232200_invoice_outstanding_reader_and_one_tap_mark_paid.sql
\ir ../../supabase/migrations/20261203005106_union_balance_board_and_paid_history.sql

-- People: 01 union owner (also owns club A and the union's own club row),
-- 02 agent in the union club, 04 stranger, 05 owner of club B, 06 nameless.
INSERT INTO profiles VALUES
 ('00000000-0000-4000-8000-000000000001','Kingfish','kingfish'),('00000000-0000-4000-8000-000000000002','Twin','twin'),
 ('00000000-0000-4000-8000-000000000004','Stranger','stranger'),('00000000-0000-4000-8000-000000000005',null,'savage'),
 ('00000000-0000-4000-8000-000000000006','  ',' ');
INSERT INTO unions VALUES('00000000-0000-4000-8000-000000000099','Midway Union');
INSERT INTO clubs VALUES('00000000-0000-4000-8000-000000000099','Midway Union',null),
 ('00000000-0000-4000-8000-000000000010','Kings Club','00000000-0000-4000-8000-000000000099'),
 ('00000000-0000-4000-8000-000000000011','Club Savage','00000000-0000-4000-8000-000000000099'),
 ('00000000-0000-4000-8000-000000000012','Deep Stack Society','00000000-0000-4000-8000-000000000099');
INSERT INTO union_clubs(union_id,club_id) VALUES('00000000-0000-4000-8000-000000000099','00000000-0000-4000-8000-000000000010'),
 ('00000000-0000-4000-8000-000000000099','00000000-0000-4000-8000-000000000011'),('00000000-0000-4000-8000-000000000099','00000000-0000-4000-8000-000000000012');
INSERT INTO club_members VALUES('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000001',true,'active','active','owner'),
 ('00000000-0000-4000-8000-000000000099','00000000-0000-4000-8000-000000000001',true,'active','active','owner'),
 ('00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000005',true,'active','active','owner');
INSERT INTO agents VALUES('00000000-0000-4000-8000-000000000020','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000099',null,'active','agent',1000,500);
INSERT INTO credit_invoices(id,agent_id,period_start,period_end,debt_owed,amount_paid,amount_remaining,status,due_date) VALUES
 ('00000000-0000-4000-8000-000000000030','00000000-0000-4000-8000-000000000020','2026-11-23T08:00Z','2026-11-30T08:00Z',75.25,0,75.25,'pending',now()+interval '3 days');
INSERT INTO settlement_invoices(id,club_id,invoice_number,invoice_type,net_amount,status,due_at,breakdown,source_credit_invoice_id,adjusts_invoice_id) VALUES
 -- Club A owes the union this week (2230.60 less a 30 credit note).
 ('00000000-0000-4000-8000-000000000040','00000000-0000-4000-8000-000000000010','MIDWAY-56','union_weekly_squareup',2230.60,'generated',now()+interval '2 days',
  '{"union_id":"00000000-0000-4000-8000-000000000099","direction":"club owes union","period_start":"2026-11-23T08:00:00Z","period_end":"2026-11-30T08:00:00Z"}',null,null),
 ('00000000-0000-4000-8000-000000000045','00000000-0000-4000-8000-000000000010','MIDWAY-56-CN','union_weekly_credit_note',30,'generated',null,'{}',null,'00000000-0000-4000-8000-000000000040'),
 -- Club A's older week, partly paid by two receipts and a legacy breakdown payment, now overdue.
 ('00000000-0000-4000-8000-000000000046','00000000-0000-4000-8000-000000000010','MIDWAY-50','union_weekly_squareup',1000,'generated',now()-interval '10 days 2 hours',
  '{"union_id":"00000000-0000-4000-8000-000000000099","direction":"club owes union","period_start":"2026-11-09T08:00:00Z","period_end":"2026-11-16T08:00:00Z","paid_total":50,
    "payments":[{"amount":50,"at":"2026-10-01T15:00:00Z","note":"Cash"},{"amount":5,"at":"2026-10-01T16:00:00Z","by":"00000000-0000-4000-8000-000000000001","reversal":true}]}',null,null),
 -- The union owes club B.
 ('00000000-0000-4000-8000-000000000041','00000000-0000-4000-8000-000000000011','MIDWAY-54','union_weekly_squareup',-500,'generated',now()+interval '2 days',
  '{"union_id":"00000000-0000-4000-8000-000000000099","direction":"union owes club","period_start":"2026-11-23T08:00:00Z","period_end":"2026-11-30T08:00:00Z"}',null,null),
 -- Square week for club B, nothing owed.
 ('00000000-0000-4000-8000-000000000042','00000000-0000-4000-8000-000000000011','MIDWAY-53','union_weekly_squareup',0,'generated',now()-interval '5 days',
  '{"union_id":"00000000-0000-4000-8000-000000000099","direction":"square","period_start":"2026-11-16T08:00:00Z","period_end":"2026-11-23T08:00:00Z"}',null,null),
 -- Agent wallet top-up bill inside the union's own club row.
 ('00000000-0000-4000-8000-000000000043','00000000-0000-4000-8000-000000000099','CA-58','transaction_receipt',75.25,'generated',now()+interval '3 days','{"kind":"credit_invoice"}','00000000-0000-4000-8000-000000000030',null),
 -- A different union's invoice must never appear.
 ('00000000-0000-4000-8000-000000000047','00000000-0000-4000-8000-000000000010','OTHER-1','union_weekly_squareup',999,'generated',now()-interval '1 day',
  '{"union_id":"00000000-0000-4000-8000-000000000098","direction":"club owes union"}',null,null);
INSERT INTO accounting_received_payments(operation_id,invoice_id,actor_id,amount,reference,received_at,result) VALUES
 ('00000000-0000-4000-8000-000000000081','00000000-0000-4000-8000-000000000046','00000000-0000-4000-8000-000000000001',200,'Zelle 1',now()-interval '20 days','{}'),
 ('00000000-0000-4000-8000-000000000082','00000000-0000-4000-8000-000000000046','00000000-0000-4000-8000-000000000006',100,'Zelle 2',now()-interval '3 days','{}'),
 ('00000000-0000-4000-8000-000000000083','00000000-0000-4000-8000-000000000041','00000000-0000-4000-8000-000000000005',25,'Venmo',now()-interval '1 day','{}');
SELECT set_config('test.service','true',false);

CREATE TABLE snapshot AS SELECT 'x'::text AS t,''::text AS h LIMIT 0;
CREATE FUNCTION state_hash() RETURNS text LANGUAGE sql AS $$
 SELECT md5(string_agg(x,'|' ORDER BY x)) FROM (
  SELECT 'si'||md5(coalesce(string_agg(to_jsonb(s)::text,',' ORDER BY s.id),'')) x FROM settlement_invoices s
  UNION ALL SELECT 'ci'||md5(coalesce(string_agg(to_jsonb(c)::text,',' ORDER BY c.id),'')) FROM credit_invoices c
  UNION ALL SELECT 'rp'||md5(coalesce(string_agg(to_jsonb(r)::text,',' ORDER BY r.operation_id),'')) FROM accounting_received_payments r
  UNION ALL SELECT 'ag'||md5(coalesce(string_agg(to_jsonb(a)::text,',' ORDER BY a.id),'')) FROM agents a) q $$;

DO $$ DECLARE b jsonb; o jsonb; h jsonb; c jsonb; seen text[]:='{}'; page jsonb; cur jsonb; before text; n int:=0;
 kingfish uuid:='00000000-0000-4000-8000-000000000001'; stranger uuid:='00000000-0000-4000-8000-000000000004'; savage uuid:='00000000-0000-4000-8000-000000000005';
 union_ws uuid:='00000000-0000-4000-8000-000000000099'; club_a uuid:='00000000-0000-4000-8000-000000000010'; club_b uuid:='00000000-0000-4000-8000-000000000011';
 club_c uuid:='00000000-0000-4000-8000-000000000012';
BEGIN
 before:=state_hash();
 -- Board totals equal the outstanding reader to the cent.
 o:=fn_messenger_outstanding_invoices(kingfish,union_ws);
 b:=fn_union_balance_board(kingfish,union_ws);
 IF (b->'totals'->>'owed_to_union')::numeric<>(o->'totals'->>'owed_to_club')::numeric
 OR (b->'totals'->>'union_owes')::numeric<>(o->'totals'->>'club_owes')::numeric
 OR (b->'totals'->>'reconciled')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'Board totals differ from outstanding % vs %',b->'totals',o->'totals'; END IF;
 -- 2200.60 + (1000-50-200-100=650) + 75.25 owed to the union; 475 owed by it.
 IF (b->'totals'->>'owed_to_union')::numeric<>2925.85 OR (b->'totals'->>'union_owes')::numeric<>475 OR (b->'totals'->>'net')::numeric<>2450.85
 THEN RAISE EXCEPTION 'Board arithmetic wrong %',b->'totals'; END IF;
 IF (SELECT sum((x->>'owes_union')::numeric) FROM jsonb_array_elements(b->'clubs') x)<>(o->'totals'->>'owed_to_club')::numeric
 OR (SELECT sum((x->>'union_owes')::numeric) FROM jsonb_array_elements(b->'clubs') x)<>(o->'totals'->>'club_owes')::numeric
 OR (b->'totals'->>'open_count')::int<>jsonb_array_length(o->'owed_to_club')+jsonb_array_length(o->'club_owes')
 THEN RAISE EXCEPTION 'Per club rows do not add up to outstanding %',b; END IF;
 -- Club A.
 SELECT x INTO c FROM jsonb_array_elements(b->'clubs') x WHERE x->>'club_id'=club_a::text;
 IF c->>'club_name'<>'Kings Club' OR (c->>'owes_union')::numeric<>2850.60 OR (c->>'net')::numeric<>2850.60 OR c->>'direction'<>'owes_union'
 OR (c->>'open_count')::int<>2 OR (c->>'overdue_count')::int<>1 OR (c->>'days_overdue')::int<>10
 OR (c->>'oldest_week_end')::timestamptz<>'2026-11-16T08:00:00Z' OR (c->>'paid_last_14_days')::numeric<>100
 OR c->'last_payment'->>'by_name'<>'Unnamed Member' OR (c->'last_payment'->>'amount')::numeric<>100 OR c->'last_payment'->>'invoice_number'<>'MIDWAY-50'
 THEN RAISE EXCEPTION 'Club A row wrong %',c; END IF;
 -- Club B: the union owes it.
 SELECT x INTO c FROM jsonb_array_elements(b->'clubs') x WHERE x->>'club_id'=club_b::text;
 IF (c->>'union_owes')::numeric<>475 OR (c->>'net')::numeric<>-475 OR c->>'direction'<>'owed_by_union' OR (c->>'days_overdue')::int<>0
 OR c->'last_payment'->>'by_name'<>'savage' OR (c->>'paid_last_14_days')::numeric<>25 THEN RAISE EXCEPTION 'Club B row wrong %',c; END IF;
 -- Club C owes nothing and is still listed as settled.
 SELECT x INTO c FROM jsonb_array_elements(b->'clubs') x WHERE x->>'club_id'=club_c::text;
 IF c IS NULL OR c->>'direction'<>'settled' OR (c->>'open_count')::int<>0 OR (c->>'net')::numeric<>0 OR c->'last_payment'<>'null'::jsonb
 THEN RAISE EXCEPTION 'Settled club missing %',c; END IF;
 IF b->'clubs'->-1->>'club_id'<>club_c::text THEN RAISE EXCEPTION 'Settled clubs belong at the bottom %',b->'clubs'; END IF;
 -- The union's own club row carries its agent wallet bill.
 SELECT x INTO c FROM jsonb_array_elements(b->'clubs') x WHERE x->>'club_id'=union_ws::text;
 IF (c->>'is_union_club')::boolean IS NOT TRUE OR (c->>'owes_union')::numeric<>75.25 THEN RAISE EXCEPTION 'Union club row wrong %',c; END IF;
 IF jsonb_array_length(b->'clubs')<>4 OR b->>'union' IS NULL OR b->'union'->>'name'<>'Midway Union' THEN RAISE EXCEPTION 'Club list wrong %',b; END IF;

 -- Authorization: club owners and strangers cannot read the union board.
 BEGIN PERFORM fn_union_balance_board(savage,union_ws); RAISE EXCEPTION 'Club owner read the union board'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM fn_union_balance_board(stranger,union_ws); RAISE EXCEPTION 'Stranger read the union board'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM fn_union_balance_board(kingfish,club_a); RAISE EXCEPTION 'Club workspace read as a union'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM fn_union_balance_board(kingfish,null); RAISE EXCEPTION 'Null union accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;

 -- Paid history: union workspace sees every receipt on its weekly settlements, newest first.
 h:=fn_messenger_paid_history(kingfish,union_ws,25,null,null);
 IF (h->>'total_count')::int<>4 OR jsonb_array_length(h->'rows')<>4 OR h->'next_cursor'<>'null'::jsonb THEN RAISE EXCEPTION 'Union history wrong %',h; END IF;
 IF h->'rows'->0->>'by_name'<>'savage' OR h->'rows'->0->>'payer_name'<>'Midway Union' OR h->'rows'->0->>'payee_name'<>'Club Savage' OR h->'rows'->0->>'number'<>'MIDWAY-54'
 OR h->'rows'->0->>'reference'<>'Venmo' OR (h->'rows'->0->>'amount')::numeric<>25 THEN RAISE EXCEPTION 'Newest receipt wrong %',h->'rows'->0; END IF;
 IF h->'rows'->1->>'by_name'<>'Unnamed Member' OR h->'rows'->2->>'by_name'<>'Kingfish'
 OR h->'rows'->3->>'by_name'<>'Club Arena System' OR h->'rows'->3->>'reference'<>'Cash' OR h->'rows'->3->>'payer_name'<>'Kings Club'
 THEN RAISE EXCEPTION 'Receipt names wrong %',h->'rows'; END IF;
 IF EXISTS(SELECT FROM jsonb_array_elements(h->'rows') r WHERE r->>'number'='OTHER-1' OR r->>'by_name' ~ '^[0-9a-f-]{36}$' OR coalesce(btrim(r->>'by_name'),'')='')
 THEN RAISE EXCEPTION 'History leaked or blank %',h; END IF;
 -- Pagination: two per page walks every receipt once, in order.
 LOOP
  page:=fn_messenger_paid_history(kingfish,union_ws,2,(cur->>'before_at')::timestamptz,cur->>'before_key');
  n:=n+1;
  FOR c IN SELECT x FROM jsonb_array_elements(page->'rows') x LOOP
   IF c->>'key'=ANY(seen) THEN RAISE EXCEPTION 'Page repeated a receipt %',c; END IF;
   seen:=seen||(c->>'key');
  END LOOP;
  cur:=page->'next_cursor';
  EXIT WHEN cur='null'::jsonb OR cur IS NULL OR n>5;
 END LOOP;
 IF n<>2 OR cardinality(seen)<>4 OR seen<>ARRAY(SELECT r->>'key' FROM jsonb_array_elements(h->'rows') r) THEN RAISE EXCEPTION 'Pagination wrong % pages %',n,seen; END IF;
 BEGIN PERFORM fn_messenger_paid_history(kingfish,union_ws,0,null,null); RAISE EXCEPTION 'Zero page accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM fn_messenger_paid_history(kingfish,union_ws,101,null,null); RAISE EXCEPTION 'Huge page accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM fn_messenger_paid_history(kingfish,union_ws,5,now(),null); RAISE EXCEPTION 'Half cursor accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 -- Same authority as the outstanding reader.
 h:=fn_messenger_paid_history(savage,club_b,25,null,null);
 IF (h->>'total_count')::int<>1 OR h->'rows'->0->>'number'<>'MIDWAY-54' THEN RAISE EXCEPTION 'Club B history wrong %',h; END IF;
 h:=fn_messenger_paid_history(stranger,club_a,25,null,null);
 IF (h->>'total_count')::int<>0 OR jsonb_array_length(h->'rows')<>0 THEN RAISE EXCEPTION 'Stranger saw history %',h; END IF;
 h:=fn_messenger_paid_history(stranger,union_ws,25,null,null);
 IF (h->>'total_count')::int<>0 THEN RAISE EXCEPTION 'Stranger saw union history %',h; END IF;
 h:=fn_messenger_paid_history(savage,union_ws,25,null,null);
 IF (h->>'total_count')::int<>0 THEN RAISE EXCEPTION 'Club owner saw union history %',h; END IF;

 -- No writes.
 IF state_hash()<>before THEN RAISE EXCEPTION 'A reader changed data'; END IF;
 IF EXISTS(SELECT FROM pg_proc WHERE proname IN('fn_union_balance_board','fn_messenger_paid_history','fn_messenger_workspace_receipts') AND provolatile<>'s')
 THEN RAISE EXCEPTION 'Readers must be STABLE'; END IF;

 -- A Mark as Paid (local fixture only) shows up on the board and in history at once.
 PERFORM fn_accounting_mark_invoices_paid(kingfish,jsonb_build_array(jsonb_build_object('invoice_id','00000000-0000-4000-8000-000000000046','operation_id',gen_random_uuid(),'expected_remaining',650)));
 b:=fn_union_balance_board(kingfish,union_ws); o:=fn_messenger_outstanding_invoices(kingfish,union_ws);
 SELECT x INTO c FROM jsonb_array_elements(b->'clubs') x WHERE x->>'club_id'=club_a::text;
 IF (c->>'owes_union')::numeric<>2200.60 OR (c->>'open_count')::int<>1 OR (c->>'days_overdue')::int<>0 OR c->'last_payment'->>'by_name'<>'Kingfish'
 OR (c->>'paid_last_14_days')::numeric<>750 OR (b->'totals'->>'owed_to_union')::numeric<>(o->'totals'->>'owed_to_club')::numeric
 THEN RAISE EXCEPTION 'Board did not follow Mark as Paid %',c; END IF;
 h:=fn_messenger_paid_history(kingfish,union_ws,1,null,null);
 IF h->'rows'->0->>'by_name'<>'Kingfish' OR h->'rows'->0->>'reference'<>'Marked Paid In Messenger' OR (h->>'total_count')::int<>5 OR h->'next_cursor' IS NULL
 THEN RAISE EXCEPTION 'History did not follow Mark as Paid %',h; END IF;
END $$;
DO $$ BEGIN
 BEGIN PERFORM set_config('test.service','false',true); PERFORM fn_union_balance_board('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000099'); RAISE EXCEPTION 'Non-engine board read'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM set_config('test.service','false',true); PERFORM fn_messenger_paid_history('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000099',25,null,null); RAISE EXCEPTION 'Non-engine history read'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT 'Union balance board, paid history, authorization and no-write tests passed' result;
