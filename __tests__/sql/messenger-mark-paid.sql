\set ON_ERROR_STOP on
-- Outstanding invoices reader and one-tap Mark as Paid (migration 20261202232200).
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
CREATE TABLE agents(id uuid PRIMARY KEY,user_id uuid,club_id uuid,parent_agent_id uuid,status text,role text,credit_limit numeric,credit_used numeric);
CREATE TABLE club_members(club_id uuid,user_id uuid,is_active boolean,membership_lifecycle_status text,status text,role text);
CREATE TABLE credit_invoices(id uuid PRIMARY KEY,agent_id uuid,period_start timestamptz,period_end timestamptz,debt_owed numeric,amount_paid numeric,amount_remaining numeric,status text,due_date timestamptz,created_at timestamptz DEFAULT now(),paid_at timestamptz,void_reason text);
CREATE TABLE settlement_invoices(id uuid PRIMARY KEY,club_id uuid,invoice_number text,invoice_type text,net_amount numeric,status text,due_at timestamptz,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now(),breakdown jsonb,source_credit_invoice_id uuid,adjusts_invoice_id uuid);
CREATE FUNCTION fn_caller_is_engine() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT coalesce(current_setting('test.service',true),'false')='true' $$;
-- Union owner of record is user ...01.
CREATE FUNCTION fn_is_union_overseer(u uuid,p uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT u='00000000-0000-4000-8000-000000000099'::uuid AND p='00000000-0000-4000-8000-000000000001'::uuid $$;
CREATE FUNCTION test_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF (to_jsonb(OLD)-ARRAY['status','updated_at']) IS DISTINCT FROM (to_jsonb(NEW)-ARRAY['status','updated_at']) THEN RAISE EXCEPTION 'Issued original changed'; END IF;
 RETURN NEW; END $$;
CREATE TRIGGER immutable BEFORE UPDATE ON settlement_invoices FOR EACH ROW EXECUTE FUNCTION test_immutable();
\ir ../../supabase/migrations/20261117190700_accounting_received_payments.sql
\ir ../../supabase/migrations/20261202232200_invoice_outstanding_reader_and_one_tap_mark_paid.sql
\ir ../../supabase/migrations/20261203162500_messenger_payment_requires_receiving_side.sql
\ir ../../supabase/migrations/20261203204411_messenger_weekly_invoice_arithmetic.sql
\ir ../../supabase/migrations/20261203204856_messenger_collectible_invoice_inputs.sql

-- People: 01 union owner (also owns club A), 02 agent, 03 parent agent,
-- 04 stranger, 05 owner of club B.
INSERT INTO profiles VALUES
 ('00000000-0000-4000-8000-000000000001','Kingfish','kingfish'),('00000000-0000-4000-8000-000000000002','Twin','twin'),
 ('00000000-0000-4000-8000-000000000003','Parent','parent'),('00000000-0000-4000-8000-000000000004','Stranger','stranger'),
 ('00000000-0000-4000-8000-000000000005',null,'savage');
INSERT INTO unions VALUES('00000000-0000-4000-8000-000000000099','Midway Union');
INSERT INTO clubs VALUES('00000000-0000-4000-8000-000000000099','Midway Union',null),
 ('00000000-0000-4000-8000-000000000010','Kings Club','00000000-0000-4000-8000-000000000099'),
 ('00000000-0000-4000-8000-000000000011','Club Savage','00000000-0000-4000-8000-000000000099');
INSERT INTO club_members VALUES('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000001',true,'active','active','owner'),
 ('00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000005',true,'active','active','owner');
INSERT INTO agents VALUES
 ('00000000-0000-4000-8000-000000000020','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000021','active','agent',1000,500),
 ('00000000-0000-4000-8000-000000000021','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000010',null,'active','super_agent',2000,100);
-- Keep the open squareups unpaid and the collectible credit bill overdue on any run date.
INSERT INTO credit_invoices(id,agent_id,period_start,period_end,debt_owed,amount_paid,amount_remaining,status,due_date) VALUES
 ('00000000-0000-4000-8000-000000000030','00000000-0000-4000-8000-000000000020','2026-11-23T08:00Z','2026-11-30T08:00Z',2500,0,2500,'pending',now() - interval '1 day'),
 ('00000000-0000-4000-8000-000000000031','00000000-0000-4000-8000-000000000020','2026-11-16T08:00Z','2026-11-23T08:00Z',300,0,300,'void','2026-11-25T08:00Z');
INSERT INTO settlement_invoices(id,club_id,invoice_number,invoice_type,net_amount,status,due_at,breakdown,source_credit_invoice_id,adjusts_invoice_id) VALUES
 -- Club A owes the union, with ECO components and a credit note of 30.
 ('00000000-0000-4000-8000-000000000040','00000000-0000-4000-8000-000000000010','MIDWAY-56','union_weekly_squareup',2230.60,'generated',now() + interval '1 day',
  '{"union_id":"00000000-0000-4000-8000-000000000099","union_name":"Midway Union","club_name":"Kings Club","direction":"club owes union","period_start":"2026-11-23T08:00:00Z","period_end":"2026-11-30T08:00:00Z","presettled":0,
    "eco_components":[{"base":18000,"rate":0.10,"amount":-1800,"activity":"cash"},{"base":4306,"rate":0.10,"amount":-430.60,"activity":"tournament"},{"base":0,"rate":0.10,"amount":0,"activity":"spin"}]}',null,null),
 ('00000000-0000-4000-8000-000000000045','00000000-0000-4000-8000-000000000010','MIDWAY-56-CN','union_weekly_credit_note',30,'generated',null,'{}',null,'00000000-0000-4000-8000-000000000040'),
 -- The union owes club B.
 ('00000000-0000-4000-8000-000000000041','00000000-0000-4000-8000-000000000011','MIDWAY-54','union_weekly_squareup',-500,'generated',now() + interval '1 day',
  '{"union_id":"00000000-0000-4000-8000-000000000099","union_name":"Midway Union","club_name":"Club Savage","direction":"union owes club","period_start":"2026-11-23T08:00:00Z","period_end":"2026-11-30T08:00:00Z"}',null,null),
 -- Square: nothing owed.
 ('00000000-0000-4000-8000-000000000042','00000000-0000-4000-8000-000000000011','MIDWAY-53','union_weekly_squareup',0,'generated','2026-11-28T01:25Z',
  '{"union_id":"00000000-0000-4000-8000-000000000099","direction":"square","period_start":"2026-11-16T08:00:00Z","period_end":"2026-11-23T08:00:00Z"}',null,null),
 -- Agent wallet top-up bill, and a voided one.
 ('00000000-0000-4000-8000-000000000043','00000000-0000-4000-8000-000000000010','CA-58','transaction_receipt',2500,'generated',now() - interval '1 day','{"kind":"credit_invoice"}','00000000-0000-4000-8000-000000000030',null),
 ('00000000-0000-4000-8000-000000000044','00000000-0000-4000-8000-000000000010','CA-40','transaction_receipt',300,'generated','2026-11-25T08:00Z','{"kind":"credit_invoice"}','00000000-0000-4000-8000-000000000031',null);
SELECT set_config('test.service','true',false);

DO $$ DECLARE r jsonb; row jsonb;
 kingfish uuid:='00000000-0000-4000-8000-000000000001'; twin uuid:='00000000-0000-4000-8000-000000000002';
 parent uuid:='00000000-0000-4000-8000-000000000003'; stranger uuid:='00000000-0000-4000-8000-000000000004'; savage uuid:='00000000-0000-4000-8000-000000000005';
 union_ws uuid:='00000000-0000-4000-8000-000000000099'; club_a uuid:='00000000-0000-4000-8000-000000000010'; club_b uuid:='00000000-0000-4000-8000-000000000011';
 sq uuid:='00000000-0000-4000-8000-000000000040'; owes_b uuid:='00000000-0000-4000-8000-000000000041'; bill uuid:='00000000-0000-4000-8000-000000000043';
 op1 uuid:=gen_random_uuid(); op2 uuid:=gen_random_uuid();
BEGIN
 -- Readable rows.
 row:=fn_messenger_invoice_row(kingfish,sq);
 IF row->>'payer_name'<>'Kings Club' OR row->>'payee_name'<>'Midway Union' OR row->>'title'<>'Weekly Union Settlement' THEN RAISE EXCEPTION 'Squareup direction wrong %',row; END IF;
 IF (row->>'owed')::numeric<>2200.60 OR (row->>'remaining')::numeric<>2200.60 OR row->>'status'<>'unpaid' THEN RAISE EXCEPTION 'Squareup balance wrong %',row; END IF;
 IF row->'details'->0->>'label'<>'Cash ECO: 10% Of 18,000.00' OR (row->'details'->0->>'amount')::numeric<>1800 THEN RAISE EXCEPTION 'ECO detail wrong %',row->'details'; END IF;
 IF jsonb_array_length(row->'details')<>3 OR row->'details'->2->>'label'<>'Credit Note MIDWAY-56-CN' OR (row->'details'->2->>'amount')::numeric<>-30 THEN RAISE EXCEPTION 'Credit note detail wrong %',row->'details'; END IF;
 IF (row->>'can_mark_paid')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'Union owner cannot mark'; END IF;
 IF (fn_messenger_invoice_row(savage,sq)->>'can_mark_paid')::boolean THEN RAISE EXCEPTION 'Other club could mark'; END IF;
 row:=fn_messenger_invoice_row(savage,owes_b);
 IF row->>'payer_name'<>'Midway Union' OR row->>'payee_name'<>'Club Savage' OR (row->>'can_mark_paid')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'Receiving club cannot confirm union payment %',row; END IF;
 IF (fn_messenger_invoice_row('00000000-0000-4000-8000-000000000042',kingfish)) IS NOT NULL THEN RAISE EXCEPTION 'Unknown invoice returned a row'; END IF;
 row:=fn_messenger_invoice_row(kingfish,'00000000-0000-4000-8000-000000000042');
 IF (row->>'nothing_owed')::boolean IS NOT TRUE OR (row->>'can_mark_paid')::boolean THEN RAISE EXCEPTION 'Square invoice markable %',row; END IF;
 row:=fn_messenger_invoice_row(parent,bill);
 IF row->>'payer_name'<>'Twin' OR row->>'payee_name'<>'Kings Club' OR row->>'title'<>'Agent Wallet Top-Up' OR row->>'status'<>'overdue' OR (row->>'can_mark_paid')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'Credit bill row wrong %',row; END IF;
 IF (fn_messenger_invoice_row(twin,bill)->>'can_mark_paid')::boolean THEN RAISE EXCEPTION 'Payer could mark own bill paid'; END IF;
 IF fn_messenger_invoice_row(kingfish,'00000000-0000-4000-8000-000000000044')->>'status'<>'cancelled' THEN RAISE EXCEPTION 'Void bill not cancelled'; END IF;
 -- Status reader carries the row; recipients without authority still see it.
 INSERT INTO accounting_invoice_deliveries VALUES(bill,twin,gen_random_uuid());
 r:=fn_messenger_invoice_payment_status(twin,bill);
 IF r->'invoice'->>'number'<>'CA-58' OR (r->'invoice'->>'can_mark_paid')::boolean THEN RAISE EXCEPTION 'Status row wrong %',r; END IF;
 BEGIN PERFORM fn_messenger_invoice_payment_status(stranger,bill); RAISE EXCEPTION 'Stranger saw status'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;

 -- Outstanding lists per workspace.
 r:=fn_messenger_outstanding_invoices(kingfish,union_ws);
 IF (r->'club'->>'is_union')::boolean IS NOT TRUE OR jsonb_array_length(r->'owed_to_club')<>1 OR r->'owed_to_club'->0->>'number'<>'MIDWAY-56'
 OR jsonb_array_length(r->'club_owes')<>1 OR r->'club_owes'->0->>'number'<>'MIDWAY-54' OR (r->'totals'->>'owed_to_club')::numeric<>2200.60
 THEN RAISE EXCEPTION 'Union workspace wrong %',r; END IF;
 r:=fn_messenger_outstanding_invoices(kingfish,club_a);
 IF jsonb_array_length(r->'owed_to_club')<>1 OR r->'owed_to_club'->0->>'number'<>'CA-58' OR jsonb_array_length(r->'club_owes')<>1 OR r->'club_owes'->0->>'number'<>'MIDWAY-56'
 THEN RAISE EXCEPTION 'Club A workspace wrong %',r; END IF;
 r:=fn_messenger_outstanding_invoices(savage,club_b);
 IF jsonb_array_length(r->'owed_to_club')<>1 OR r->'owed_to_club'->0->>'number'<>'MIDWAY-54' OR jsonb_array_length(r->'club_owes')<>0 THEN RAISE EXCEPTION 'Club B workspace wrong %',r; END IF;
 r:=fn_messenger_outstanding_invoices(parent,club_a);
 IF jsonb_array_length(r->'owed_to_club')<>1 OR jsonb_array_length(r->'club_owes')<>0 THEN RAISE EXCEPTION 'Parent agent scope wrong %',r; END IF;
 r:=fn_messenger_outstanding_invoices(stranger,club_a);
 IF jsonb_array_length(r->'owed_to_club')+jsonb_array_length(r->'club_owes')<>0 THEN RAISE EXCEPTION 'Stranger saw invoices'; END IF;
 r:=fn_messenger_outstanding_invoices(twin,club_a);
 IF jsonb_array_length(r->'owed_to_club')+jsonb_array_length(r->'club_owes')<>0 THEN RAISE EXCEPTION 'Payer agent saw manager list'; END IF;

 -- A paying union can read its bill but cannot acknowledge its own payment.
 IF (fn_messenger_invoice_row(kingfish,owes_b)->>'can_mark_paid')::boolean THEN RAISE EXCEPTION 'Paying union can confirm'; END IF;
 BEGIN PERFORM fn_accounting_mark_invoices_paid(kingfish,jsonb_build_array(jsonb_build_object('invoice_id',owes_b,'operation_id',op1,'expected_remaining',500))); RAISE EXCEPTION 'Paying union marked paid'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 -- A club management role cannot turn the agent's personal debt into a receivable.
 INSERT INTO club_members VALUES(club_a,twin,true,'active','active','admin');
 IF (fn_messenger_invoice_row(twin,bill)->>'can_mark_paid')::boolean THEN RAISE EXCEPTION 'Debtor admin can confirm'; END IF;
 -- Mark as Paid: validation, authority, stale, idempotent retry.
 BEGIN PERFORM fn_accounting_mark_invoices_paid(kingfish,'[]'); RAISE EXCEPTION 'Empty batch accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM fn_accounting_mark_invoices_paid(kingfish,jsonb_build_array(jsonb_build_object('invoice_id',sq,'operation_id',op1,'expected_remaining','2200.60'))); RAISE EXCEPTION 'String amount accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM fn_accounting_mark_invoices_paid(kingfish,jsonb_build_array(jsonb_build_object('invoice_id',sq,'operation_id',op1,'expected_remaining',2200.601))); RAISE EXCEPTION 'Fraction accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM fn_accounting_mark_invoices_paid(kingfish,jsonb_build_array(jsonb_build_object('invoice_id','nope','operation_id',op1,'expected_remaining',1))); RAISE EXCEPTION 'Bad id accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM fn_accounting_mark_invoices_paid(savage,jsonb_build_array(jsonb_build_object('invoice_id',sq,'operation_id',op1,'expected_remaining',2200.60))); RAISE EXCEPTION 'Other club marked'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM fn_accounting_mark_invoices_paid(twin,jsonb_build_array(jsonb_build_object('invoice_id',bill,'operation_id',op1,'expected_remaining',2500))); RAISE EXCEPTION 'Payer marked own bill'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM fn_accounting_mark_invoices_paid(kingfish,jsonb_build_array(jsonb_build_object('invoice_id',sq,'operation_id',op1,'expected_remaining',2230.60))); RAISE EXCEPTION 'Stale balance accepted'; EXCEPTION WHEN serialization_failure THEN NULL; END;
 IF (SELECT count(*) FROM accounting_received_payments)<>0 THEN RAISE EXCEPTION 'Refused marks left receipts'; END IF;
 r:=fn_accounting_mark_invoices_paid(kingfish,jsonb_build_array(
  jsonb_build_object('invoice_id',sq,'operation_id',op1,'expected_remaining',2200.60),
  jsonb_build_object('invoice_id',bill,'operation_id',op2,'expected_remaining',2500)));
 IF jsonb_array_length(r->'payments')<>2 OR EXISTS(SELECT FROM jsonb_array_elements(r->'payments') p WHERE p->>'status'<>'paid' OR (p->>'chips_transferred')::boolean) THEN RAISE EXCEPTION 'Mark paid result wrong %',r; END IF;
 r:=fn_accounting_mark_invoices_paid(kingfish,jsonb_build_array(jsonb_build_object('invoice_id',sq,'operation_id',op1,'expected_remaining',2200.60)));
 IF r->'payments'->0->>'duplicate'<>'true' OR (SELECT count(*) FROM accounting_received_payments)<>2 THEN RAISE EXCEPTION 'Retry recorded twice'; END IF;
 IF EXISTS(SELECT FROM agents WHERE credit_limit NOT IN(1000,2000) OR credit_used NOT IN(500,100)) THEN RAISE EXCEPTION 'Chips or credit moved'; END IF;
 row:=fn_messenger_invoice_row(kingfish,sq);
 IF row->>'status'<>'paid' OR (row->>'remaining')::numeric<>0 OR (row->>'can_mark_paid')::boolean OR row->'receipts'->0->>'by_name'<>'Kingfish'
 OR row->'receipts'->0->>'reference'<>'Marked Paid In Messenger' OR row->>'paid_at' IS NULL THEN RAISE EXCEPTION 'Paid row wrong %',row; END IF;
 r:=fn_messenger_outstanding_invoices(kingfish,union_ws);
 IF jsonb_array_length(r->'owed_to_club')<>0 OR jsonb_array_length(r->'recently_paid')<>1 THEN RAISE EXCEPTION 'Paid invoice still outstanding %',r; END IF;
 IF (SELECT status FROM credit_invoices WHERE id='00000000-0000-4000-8000-000000000030')<>'paid' THEN RAISE EXCEPTION 'Credit bill status not updated'; END IF;
 -- Receiving club confirms the union's payment.
 r:=fn_accounting_mark_invoices_paid(savage,jsonb_build_array(jsonb_build_object('invoice_id',owes_b,'operation_id',gen_random_uuid(),'expected_remaining',500)));
 IF fn_messenger_invoice_row(savage,owes_b)->'receipts'->0->>'by_name'<>'savage' THEN RAISE EXCEPTION 'Receipt name fallback wrong'; END IF;
END $$;
DO $$ BEGIN
 BEGIN PERFORM set_config('test.service','false',true); PERFORM fn_messenger_outstanding_invoices('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000099'); RAISE EXCEPTION 'Non-engine read'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT 'Invoice rows, outstanding lists, receiver authority and one-tap Mark as Paid tests passed' result;


-- Issue new fixture documents with immutable producer snapshots. Older invoice
-- rows stay byte-for-byte compatible with all preexisting reader assertions.
DO $$ DECLARE
 club_id uuid:='00000000-0000-4000-8000-000000000010'; receiver uuid:='00000000-0000-4000-8000-000000000001';
 old_doc uuid:='00000000-0000-4000-8000-000000000040'; squareup uuid:=gen_random_uuid(); credit uuid:=gen_random_uuid(); bill uuid:=gen_random_uuid();
 results jsonb:='{"version":1,"sign_convention":"positive_club_owes_union","total_net_loss":500,"rakeback_credit":100,"eco_charge":40,"weekly_net_due_to_union":440}';
 collection jsonb:='{"version":1,"basis":"player_result_plus_rakeback","player_win_loss":-500,"rakeback_credit":100,"net_before_advances":400,"prior_advance_to_union":400,"net_after_advances":0}';
 snapshot jsonb:='{"version":1,"credit_line":1000,"agent_wallet_before_rakeback":750}';
 displayed jsonb;
BEGIN
 IF fn_messenger_invoice_row(receiver,old_doc) ? 'calculation' THEN RAISE EXCEPTION 'Legacy calculation changed'; END IF;
 INSERT INTO settlement_invoices(id,club_id,invoice_number,invoice_type,net_amount,status,breakdown)
 VALUES(squareup,club_id,'ARITH-1','union_weekly_squareup',0,'generated',jsonb_build_object('direction','square',
   'union_id','00000000-0000-4000-8000-000000000099','weekly_collection',collection||jsonb_build_object('private_reference','do not disclose'),'weekly_player_results',results,
   'private_bank_ledger_ids',jsonb_build_array('private-ledger')));
 displayed:=fn_messenger_invoice_row(receiver,squareup);
 IF displayed->'calculation' IS DISTINCT FROM jsonb_build_object('weekly_collection',collection,'weekly_player_results',results,'issued_amount',0)
 OR displayed->>'purpose' IS DISTINCT FROM 'Weekly Player Result After Club Rakeback' OR displayed->'details' IS DISTINCT FROM '[]'::jsonb
 OR displayed->>'nothing_owed' IS DISTINCT FROM 'true' OR displayed->>'can_mark_paid' IS DISTINCT FROM 'false'
 THEN RAISE EXCEPTION 'Square invoice breakdown or authority changed %',displayed; END IF;
 INSERT INTO credit_invoices(id,agent_id,debt_owed,amount_paid,amount_remaining,status)
 VALUES(bill,'00000000-0000-4000-8000-000000000020',250,50,200,'partial');
 INSERT INTO settlement_invoices(id,club_id,invoice_number,invoice_type,net_amount,status,source_credit_invoice_id,breakdown)
 VALUES(credit,club_id,'ARITH-2','transaction_receipt',250,'generated',bill,jsonb_build_object('weekly_credit_basis',snapshot));
 displayed:=fn_messenger_invoice_row(receiver,credit);
 IF displayed->'calculation' IS DISTINCT FROM jsonb_build_object('weekly_credit_basis',snapshot,'issued_amount',250)
 OR (displayed->>'remaining')::numeric IS DISTINCT FROM 200 THEN RAISE EXCEPTION 'Wrong credit arithmetic %',displayed; END IF;
END $$;
