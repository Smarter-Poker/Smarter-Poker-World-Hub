\set ON_ERROR_STOP on
-- Undo, payment reports, test identities, quiet weeks and the owner's week (migrations 20261231193028 and 20261231194028).
\ir issuer-marks-paid.sql
CREATE TABLE auth.users(id uuid PRIMARY KEY,email text);
CREATE OR REPLACE FUNCTION public.ca_is_reserved_certification_identity(p_user_id uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT FROM auth.users au WHERE au.id=p_user_id AND au.email ~* '^(ca-customization-cert-postdeploy-|club-create-cert-).*\.invalid$') $$;
CREATE TABLE IF NOT EXISTS social_message_reads(message_id uuid,user_id uuid,read_at timestamptz,PRIMARY KEY(message_id,user_id));
ALTER TABLE unions ADD COLUMN IF NOT EXISTS owner_id uuid;
\ir invoice-payment-undone-installed.sql
\ir ../../supabase/migrations/20261231193028_invoice_payment_corrections_and_reports_schema.sql
\ir ../../supabase/migrations/20261231194028_an_invoice_payment_can_be_undone_reported_and_checked.sql
\ir ../../supabase/migrations/20261231195900_payment_reports_are_read_only_to_the_server_role.sql

SELECT set_config('test.service','true',false);
DO $$ DECLARE r jsonb; x jsonb; rec uuid; op uuid; opb uuid; n int; refused int:=0; who uuid; rep uuid:=gen_random_uuid();
 club uuid:='00000000-0000-4000-8000-000000000010'; union_id uuid:='00000000-0000-4000-8000-000000000099';
 club_owner uuid:='00000000-0000-4000-8000-000000000001'; union_owner uuid:='00000000-0000-4000-8000-000000000009';
 billed uuid:='00000000-0000-4000-8000-000000000002'; upline uuid:='00000000-0000-4000-8000-000000000003';
 inv uuid:=gen_random_uuid(); bill uuid:=gen_random_uuid(); ci uuid:=gen_random_uuid(); ag uuid; test_admin uuid:='00000000-0000-4000-8000-0000000000ee';
BEGIN
 UPDATE unions SET owner_id=union_owner WHERE id=union_id;
 INSERT INTO settlement_invoices(id,club_id,invoice_number,invoice_type,net_amount,status,breakdown) VALUES
 (inv,club,'U-1','union_weekly_squareup',300,'generated',jsonb_build_object('union_id',union_id,'direction','club owes union'));
 SELECT id INTO ag FROM agents WHERE user_id=billed AND club_id=club LIMIT 1;
 INSERT INTO credit_invoices(id,agent_id,period_start,period_end,debt_owed,amount_paid,amount_remaining,status,due_date) VALUES(ci,ag,'2026-01-05','2026-01-12',80,0,80,'pending',now()+interval '1 day');
 INSERT INTO settlement_invoices(id,club_id,invoice_number,invoice_type,net_amount,status,source_credit_invoice_id,breakdown) VALUES(bill,club,'C-1','transaction_receipt',80,'generated',ci,'{}');

 -- The billed side reports; nothing moves; the issuer is told once; the report blocks a second one.
 IF NOT (fn_messenger_invoice_row(club_owner,inv)->>'can_report_payment')::boolean THEN RAISE EXCEPTION 'Billed club cannot report'; END IF;
 IF (fn_messenger_invoice_row(union_owner,inv)->>'can_report_payment')::boolean THEN RAISE EXCEPTION 'Issuer offered a report'; END IF;
 r:=fn_accounting_report_payment(club_owner,inv,rep,300,'Wire 77'); r:=fn_accounting_report_payment(club_owner,inv,rep,300,'Wire 77');
 IF NOT (r->>'duplicate')::boolean THEN RAISE EXCEPTION 'Retry reported twice'; END IF;
 x:=fn_messenger_invoice_row(union_owner,inv);
 IF x->>'status'<>'unpaid' OR (x->>'remaining')::numeric<>300 OR x->'payment_report'->>'note'<>'Wire 77' THEN RAISE EXCEPTION 'Report changed a balance or is hidden %',x; END IF;
 SELECT count(*) INTO n FROM notifications WHERE type='invoice_payment_reported' AND user_id=union_owner; IF n<>1 THEN RAISE EXCEPTION 'Issuer told % times',n; END IF;
 BEGIN PERFORM fn_accounting_report_payment(club_owner,inv,gen_random_uuid(),10,NULL); RAISE EXCEPTION 'Second open report'; EXCEPTION WHEN SQLSTATE 'PT409' THEN refused:=refused+1; END;
 FOREACH who IN ARRAY ARRAY[union_owner,upline] LOOP
  BEGIN PERFORM fn_accounting_report_payment(who,inv,gen_random_uuid(),10,NULL); RAISE EXCEPTION 'Wrong side reported'; EXCEPTION WHEN insufficient_privilege THEN refused:=refused+1; END; END LOOP;
 BEGIN PERFORM fn_accounting_answer_payment_report(club_owner,inv,rep); RAISE EXCEPTION 'Billed side answered itself'; EXCEPTION WHEN insufficient_privilege THEN refused:=refused+1; END;
 PERFORM fn_accounting_answer_payment_report(union_owner,inv,rep);
 IF fn_messenger_invoice_row(club_owner,inv)->'payment_report'<>'null'::jsonb OR NOT EXISTS(SELECT FROM notifications WHERE type='invoice_payment_not_received' AND user_id=club_owner) THEN RAISE EXCEPTION 'Not received was not answered'; END IF;
 PERFORM fn_accounting_report_payment(club_owner,inv,gen_random_uuid(),300,NULL);
 BEGIN PERFORM fn_accounting_report_payment(billed,bill,gen_random_uuid(),81,NULL); RAISE EXCEPTION 'Reported more than owed'; EXCEPTION WHEN SQLSTATE '22023' THEN refused:=refused+1; END;
 PERFORM fn_accounting_report_payment(billed,bill,gen_random_uuid(),80,NULL);

 -- Mark paid, undo, mark paid again: the second payment is real, not a silent repeat.
 op:=gen_random_uuid(); PERFORM fn_accounting_mark_invoices_paid(union_owner,jsonb_build_array(jsonb_build_object('invoice_id',inv,'operation_id',op,'expected_remaining',300)));
 x:=fn_messenger_invoice_row(union_owner,inv); rec:=(x->'receipts'->0->>'receipt_id')::uuid;
 IF x->>'status'<>'paid' OR rec<>op OR NOT (x->'receipts'->0->>'can_correct')::boolean OR x->'payment_report'<>'null'::jsonb THEN RAISE EXCEPTION 'Paid row wrong %',x; END IF;
 IF (fn_messenger_invoice_row(club_owner,inv)->'receipts'->0->>'can_correct')::boolean THEN RAISE EXCEPTION 'Billed side offered a correction'; END IF;
 FOREACH who IN ARRAY ARRAY[club_owner,billed,upline] LOOP
  BEGIN PERFORM fn_accounting_correct_received_payment(who,inv,rec,gen_random_uuid(),300,0,0,'no'); RAISE EXCEPTION 'Wrong side corrected'; EXCEPTION WHEN insufficient_privilege THEN refused:=refused+1; END; END LOOP;
 BEGIN PERFORM fn_accounting_correct_received_payment(union_owner,inv,rec,gen_random_uuid(),299,0,0,'stale'); RAISE EXCEPTION 'Stale correction'; EXCEPTION WHEN SQLSTATE 'PT409' THEN refused:=refused+1; END;
 BEGIN PERFORM fn_accounting_correct_received_payment(union_owner,inv,rec,gen_random_uuid(),300,0,301,'over'); RAISE EXCEPTION 'Over correction'; EXCEPTION WHEN SQLSTATE '22023' THEN refused:=refused+1; END;
 opb:=gen_random_uuid(); r:=fn_accounting_correct_received_payment(union_owner,inv,rec,opb,300,0,0,'Wrong invoice');
 IF NOT (fn_accounting_correct_received_payment(union_owner,inv,rec,opb,300,0,0,'Wrong invoice')->>'duplicate')::boolean THEN RAISE EXCEPTION 'Undo ran twice'; END IF;
 x:=fn_messenger_invoice_row(union_owner,inv);
 IF x->>'status'<>'unpaid' OR (x->>'remaining')::numeric<>300 OR (x->'receipts'->0->>'amount')::numeric<>0 OR (x->'receipts'->0->>'original_amount')::numeric<>300
  OR x->'receipts'->0->'corrections'->0->>'reason'<>'Wrong invoice' OR jsonb_array_length(x->'receipts')<>1 THEN RAISE EXCEPTION 'Undo wrong %',x; END IF;
 IF (SELECT status FROM settlement_invoices WHERE id=inv)<>'generated' OR NOT EXISTS(SELECT FROM notifications WHERE type='invoice_payment_corrected' AND user_id=club_owner) THEN RAISE EXCEPTION 'Undo left it paid or silent'; END IF;
 op:=gen_random_uuid(); r:=fn_accounting_mark_invoices_paid(union_owner,jsonb_build_array(jsonb_build_object('invoice_id',inv,'operation_id',op,'expected_remaining',300)));
 PERFORM fn_accounting_mark_invoices_paid(union_owner,jsonb_build_array(jsonb_build_object('invoice_id',inv,'operation_id',op,'expected_remaining',300)));
 x:=fn_messenger_invoice_row(union_owner,inv); IF x->>'status'<>'paid' OR jsonb_array_length(x->'receipts')<>2 OR (x->>'paid')::numeric<>300 THEN RAISE EXCEPTION 'Second payment did nothing %',x; END IF;
 -- A partial correction, through Club Arena's own reader too.
 PERFORM fn_accounting_correct_received_payment(union_owner,inv,op,gen_random_uuid(),300,0,120.50,'Only part came');
 x:=fn_messenger_invoice_row(union_owner,inv); IF x->>'status' NOT IN('partial','overdue') OR (x->>'remaining')::numeric<>179.50 THEN RAISE EXCEPTION 'Partial wrong %',x; END IF;
 PERFORM set_config('test.uid',union_owner::text,true); IF NOT (ca_union_statement_payment_actions(inv)->>'receive')::boolean THEN RAISE EXCEPTION 'Club Arena cannot finish the payment'; END IF;
 PERFORM ca_union_set_statement_paid(inv,true); IF (SELECT status FROM settlement_invoices WHERE id=inv)<>'paid' THEN RAISE EXCEPTION 'Club Arena left it open'; END IF;

 -- A club's agent bill follows the same path and its own balance row.
 op:=gen_random_uuid(); PERFORM fn_accounting_mark_invoices_paid(club_owner,jsonb_build_array(jsonb_build_object('invoice_id',bill,'operation_id',op,'expected_remaining',80)));
 BEGIN PERFORM fn_accounting_correct_received_payment(billed,bill,op,gen_random_uuid(),80,0,0,'mine'); RAISE EXCEPTION 'Billed agent corrected'; EXCEPTION WHEN insufficient_privilege THEN refused:=refused+1; END;
 PERFORM fn_accounting_correct_received_payment(club_owner,bill,op,gen_random_uuid(),80,0,0,'Did not arrive');
 IF NOT EXISTS(SELECT FROM credit_invoices WHERE id=ci AND status='pending' AND amount_paid=0 AND amount_remaining=80 AND paid_at IS NULL) THEN RAISE EXCEPTION 'Credit bill not reopened'; END IF;

 -- A test identity lent an admin seat, in the club and over the union, decides nothing.
 INSERT INTO profiles(id,display_name,username) VALUES(test_admin,'PostDeploy1','PostDeploy1'); INSERT INTO auth.users VALUES(test_admin,'ca-customization-cert-postdeploy-1@example.invalid');
 INSERT INTO club_members(club_id,user_id,is_active,membership_lifecycle_status,status,role) VALUES(club,test_admin,true,'active','active','admin');
 IF fn_accounting_issuer_authority(test_admin,bill) OR fn_accounting_payer_authority(test_admin,inv) THEN RAISE EXCEPTION 'Test identity holds money authority'; END IF;
 UPDATE clubs SET owner_id=test_admin WHERE id=club; IF NOT fn_accounting_issuer_authority(test_admin,bill) THEN RAISE EXCEPTION 'A test club cannot test itself'; END IF; UPDATE clubs SET owner_id=club_owner WHERE id=club;

 IF (SELECT sum(amount) FROM accounting_received_payments)<>(SELECT sum(amount) FROM smarter_private.invoice_receipts) THEN RAISE EXCEPTION 'Ledger and view disagree'; END IF;
 BEGIN INSERT INTO accounting_received_payments(operation_id,invoice_id,actor_id,amount,reference,received_at,result) VALUES(gen_random_uuid(),inv,union_owner,-5,'x',now(),'{}'); RAISE EXCEPTION 'Bare negative receipt'; EXCEPTION WHEN check_violation THEN refused:=refused+1; END;
 IF refused<>12 THEN RAISE EXCEPTION 'Expected 12 refusals, got %',refused; END IF;

 -- The owner's week: this club's invoice for the week that just closed, and what its agents owe it.
 INSERT INTO settlement_invoices(id,club_id,invoice_number,invoice_type,net_amount,status,breakdown) VALUES
 (gen_random_uuid(),club,'U-0','union_weekly_squareup',10,'paid',jsonb_build_object('union_id',union_id,'direction','club owes union','period_end',fn_union_prev_week_start(now()),'rake_generated',55,'weekly_collection',jsonb_build_object('version',1,'player_win_loss',9))),
 (gen_random_uuid(),club,'U-2','union_weekly_squareup',20,'generated',jsonb_build_object('union_id',union_id,'direction','club owes union','period_start',fn_union_prev_week_start(now()),'period_end',fn_union_week_start(now()),'weekly_collection',jsonb_build_object('version',1)));
 SELECT c INTO x FROM jsonb_array_elements(fn_union_balance_board(union_owner,union_id)->'clubs') c WHERE c->>'club_id'=club::text;
 IF x->'week_invoice'->>'number'<>'U-2' OR (x->'week_invoice'->>'remaining')::numeric<>20 OR (x->'week_invoice'->>'delivered')::boolean OR (x->'agent_bills'->>'open_count')::int<1 OR (x->'agent_bills'->>'open_amount')::numeric<80 THEN RAISE EXCEPTION 'Owner week wrong %',x; END IF;
 IF (fn_messenger_invoice_row(union_owner,(x->'week_invoice'->>'invoice_id')::uuid)->'previous'->>'rake_generated')::numeric<>55 THEN RAISE EXCEPTION 'Week before missing'; END IF;

 r:=fn_messenger_paid_history(union_owner,union_id,25);
 IF NOT EXISTS(SELECT FROM jsonb_array_elements(r->'rows') z WHERE (z->>'amount')::numeric=0 AND (z->>'original_amount')::numeric=300 AND z->>'receipt_id' IS NOT NULL) THEN RAISE EXCEPTION 'History hides the undone payment %',r; END IF;
END $$;

-- A quiet week: delivered, already read, no alert. A busy week still alerts.
DO $$ DECLARE idle uuid:='00000000-0000-4000-8000-00000000000a'; d agent_weekly_statement_deliveries; b jsonb; r jsonb; BEGIN
 DELETE FROM agent_weekly_statement_deliveries; DELETE FROM notifications WHERE type='agent_weekly_statement';
 r:=fn_deliver_agent_weekly_statements('2026-11-30T14:15Z');
 SELECT * INTO d FROM agent_weekly_statement_deliveries WHERE agent_user_id=idle;
 IF d.message_id IS NULL OR d.notification_id IS NOT NULL OR NOT EXISTS(SELECT FROM social_message_reads WHERE message_id=d.message_id AND user_id=idle) THEN RAISE EXCEPTION 'Quiet week alerted % %',r,d; END IF;
 IF (r->>'sent_quietly')::int<1 OR NOT EXISTS(SELECT FROM agent_weekly_statement_deliveries WHERE notification_id IS NOT NULL) THEN RAISE EXCEPTION 'Busy week went quiet %',r; END IF;
 INSERT INTO smarter_private.weekly_agent_statements(period_start,period_end,club_id,agent_user_id,statement) VALUES('2026-11-16T08:00Z','2026-11-23T08:00Z','00000000-0000-4000-8000-000000000010',idle,
  jsonb_build_object('totals',jsonb_build_object('fees',12.5,'poker_net',-4),'people',jsonb_build_array(jsonb_build_object('user_id',idle,'agent_commission',2,'agent_net',1))));
 b:=fn_agent_weekly_statement_build(idle,'00000000-0000-4000-8000-000000000010','2026-11-30T08:00Z');
 IF (b->'previous'->>'total_rake')::numeric<>12.5 OR (b->'previous'->>'rakeback_earned')::numeric<>2 THEN RAISE EXCEPTION 'Week before missing %',b->'previous'; END IF;
END $$;
SELECT 'Undo, reports, test identities and quiet weeks passed' result;
