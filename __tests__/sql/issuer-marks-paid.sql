\set ON_ERROR_STOP on
-- Only the account that issued an invoice may mark it paid (migration 20261231170133), and the weekly
-- documents carry every number. Starts from the weekly statement world, then installs the exact
-- production bodies the migration pins, then the migration itself.
\ir agent-weekly-statement.sql
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
CREATE TABLE smarter_private.union_promo_statement_credits(invoice_id uuid,carry numeric);
CREATE TABLE smarter_private.union_promo_revisions(original_id uuid,replacement_id uuid);
\ir issuer-marks-paid-installed.sql
\ir ../../supabase/migrations/20261231170133_only_the_issuer_marks_an_invoice_paid_and_every_number_is_sh.sql

SELECT set_config('test.service','true',false);
DO $$ DECLARE row jsonb; b jsonb; sub jsonb; r jsonb;
 club uuid:='00000000-0000-4000-8000-000000000010'; union_id uuid:='00000000-0000-4000-8000-000000000099';
 club_owner uuid:='00000000-0000-4000-8000-000000000001'; club_admin uuid:='00000000-0000-4000-8000-00000000000c';
 union_owner uuid:='00000000-0000-4000-8000-000000000009'; billed uuid:='00000000-0000-4000-8000-000000000002';
 upline uuid:='00000000-0000-4000-8000-000000000003'; bill uuid:='00000000-0000-4000-8000-000000000043';
 union_pays uuid:=gen_random_uuid(); club_pays uuid:=gen_random_uuid(); who uuid; inv uuid; refused int:=0; end_at timestamptz:='2026-11-30T08:00Z';
BEGIN
 INSERT INTO settlement_invoices(id,club_id,invoice_number,invoice_type,net_amount,status,breakdown) VALUES
 (union_pays,club,'M-1','union_weekly_squareup',500,'generated',jsonb_build_object('union_id',union_id,'direction','union owes club')),
 (club_pays,club,'M-2','union_weekly_squareup',300,'generated',jsonb_build_object('union_id',union_id,'direction','club owes union',
   'rake_generated',1000,'union_fee_kept',100,'eco_components',jsonb_build_array(jsonb_build_object('activity','cash','rate',0.1,'base',50,'amount',-5,'terms_id','private')),
   'weekly_collection',jsonb_build_object('version',1,'promo_cash',1,'promo_event',2,'promo_fees',3,'promo_fingerprint','private'),
   'weekly_player_results',jsonb_build_object('version',1,'cash_net_loss',70,'tournament_net_loss',30,'total_net_loss',100)));

 -- A club never marks the union's invoice paid, whichever side owes the money.
 FOREACH inv IN ARRAY ARRAY[union_pays,club_pays] LOOP
  FOREACH who IN ARRAY ARRAY[club_owner,club_admin,billed,upline] LOOP
   IF (fn_messenger_invoice_row(who,inv)->>'can_mark_paid')::boolean THEN RAISE EXCEPTION 'Club side offered Mark Paid %',who; END IF;
   BEGIN PERFORM fn_accounting_mark_invoices_paid(who,jsonb_build_array(jsonb_build_object('invoice_id',inv,'operation_id',gen_random_uuid(),'expected_remaining',CASE WHEN inv=union_pays THEN 500 ELSE 300 END)));
    RAISE EXCEPTION 'Club side marked paid %',who; EXCEPTION WHEN insufficient_privilege THEN refused:=refused+1; END;
   PERFORM set_config('test.uid',who::text,true);
   IF (ca_union_statement_payment_actions(inv)->>'receive')::boolean THEN RAISE EXCEPTION 'Club Arena offered the action'; END IF;
   BEGIN PERFORM ca_union_set_statement_paid(inv,true); RAISE EXCEPTION 'Club Arena door marked paid'; EXCEPTION WHEN insufficient_privilege THEN refused:=refused+1; END;
  END LOOP;
 END LOOP;
 -- The billed agent and their upline never mark the club's bill paid. Making the
 -- billed agent a club admin does not change that.
 INSERT INTO club_members VALUES(club,billed,true,'active','active','admin');
 FOREACH who IN ARRAY ARRAY[billed,upline,union_owner] LOOP
  IF (fn_messenger_invoice_row(who,bill)->>'can_mark_paid')::boolean THEN RAISE EXCEPTION 'Non-issuer offered the bill %',who; END IF;
  BEGIN PERFORM fn_accounting_mark_invoices_paid(who,jsonb_build_array(jsonb_build_object('invoice_id',bill,'operation_id',gen_random_uuid(),'expected_remaining',1000)));
   RAISE EXCEPTION 'Non-issuer marked the bill %',who; EXCEPTION WHEN insufficient_privilege THEN refused:=refused+1; END;
 END LOOP;
 IF refused<>19 OR (SELECT count(*) FROM accounting_received_payments)<>0 THEN RAISE EXCEPTION 'Refusals % left a receipt',refused; END IF;

 -- The issuers can.
 IF (fn_messenger_invoice_row(union_owner,union_pays)->>'can_mark_paid')::boolean IS NOT TRUE OR (fn_messenger_invoice_row(club_admin,bill)->>'can_mark_paid')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'Issuer refused'; END IF;
 IF fn_messenger_invoice_row(club_owner,union_pays)->>'issuer_name'<>'Midway Union' OR fn_messenger_invoice_row(billed,bill)->>'issuer_name'<>'Kings Club' THEN RAISE EXCEPTION 'Issuer name wrong'; END IF;
 PERFORM set_config('test.uid',union_owner::text,true);
 IF (ca_union_statement_payment_actions(union_pays)->>'receive')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'Union not offered its own invoice'; END IF;
 IF (ca_union_set_statement_paid(union_pays,true)->>'fully_settled')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'Union could not mark its invoice'; END IF;
 PERFORM fn_accounting_mark_invoices_paid(union_owner,jsonb_build_array(jsonb_build_object('invoice_id',club_pays,'operation_id',gen_random_uuid(),'expected_remaining',300)));
 PERFORM fn_accounting_mark_invoices_paid(club_admin,jsonb_build_array(jsonb_build_object('invoice_id',bill,'operation_id',gen_random_uuid(),'expected_remaining',1000)));
 IF (SELECT count(*) FROM settlement_invoices WHERE id IN(union_pays,club_pays,bill) AND status='paid')<>3 THEN RAISE EXCEPTION 'Issuer mark did not settle'; END IF;

 -- Every stored number reaches the club, and no private reference does.
 row:=fn_messenger_invoice_row(club_owner,club_pays)->'calculation';
 IF row#>>'{weekly_player_results,cash_net_loss}'<>'70' OR row#>>'{weekly_player_results,tournament_net_loss}'<>'30' OR row#>>'{weekly_rake,rake_generated}'<>'1000'
  OR row#>>'{weekly_rake,union_fee_kept}'<>'100' OR row#>>'{eco_components,0,base}'<>'50' OR row#>>'{weekly_collection,promo_event}'<>'2' OR row::text LIKE '%private%' THEN RAISE EXCEPTION 'Breakdown wrong %',row; END IF;

 -- The upline's statement names every person inside a sub agent's branch.
 b:=fn_agent_weekly_statement_build(upline,club,end_at);
 SELECT l INTO sub FROM jsonb_array_elements(b->'lines') l WHERE l->>'user_id'=billed::text;
 IF sub->>'kind'<>'sub_agent' OR jsonb_array_length(sub->'members')<>4 OR (SELECT sum((m->>'rake')::numeric) FROM jsonb_array_elements(sub->'members') m)<>(sub->>'rake')::numeric
  OR (SELECT sum((l->>'rake')::numeric) FROM jsonb_array_elements(b->'lines') l)<>(b#>>'{totals,total_rake}')::numeric OR b#>>'{totals,win_loss}'<>'-400' THEN RAISE EXCEPTION 'Downline detail wrong %',b; END IF;
END $$;

-- A quiet week still sends a statement; the club owner still gets none from their own club.
DO $$ DECLARE r jsonb; idle uuid:='00000000-0000-4000-8000-00000000000a'; body text; BEGIN
 PERFORM set_config('test.service','true',true);
 DELETE FROM agent_weekly_statement_deliveries; DELETE FROM weekly_accounting_payout_pauses;
 INSERT INTO smarter_private.weekly_agent_statements(period_start,period_end,club_id,agent_user_id,statement)
 SELECT '2026-11-23T08:00Z','2026-11-30T08:00Z','00000000-0000-4000-8000-000000000010',idle,jsonb_build_object('period_start','2026-11-23T08:00:00Z','totals',jsonb_build_object('fees',0,'player_rakeback',0),
  'people',jsonb_build_array(jsonb_build_object('user_id',idle,'name','idle','role','agent','path',jsonb_build_array(idle),'fees',0,'agent_gross',0,'sent_to_players',0,'agent_net',0,'agent_commission',0)))
 WHERE NOT EXISTS(SELECT FROM smarter_private.weekly_agent_statements WHERE agent_user_id=idle AND period_end='2026-11-30T08:00Z');
 r:=fn_deliver_agent_weekly_statements('2026-11-30T14:15Z');
 SELECT m.content INTO body FROM agent_weekly_statement_deliveries d JOIN social_messages m ON m.id=d.message_id WHERE d.agent_user_id=idle;
 IF body IS NULL OR body NOT LIKE '%Nothing Owed This Week%' THEN RAISE EXCEPTION 'Idle agent received nothing % %',r,body; END IF;
 IF EXISTS(SELECT FROM agent_weekly_statement_deliveries WHERE agent_user_id='00000000-0000-4000-8000-000000000001') THEN RAISE EXCEPTION 'Club owner billed themself'; END IF;
END $$;
SELECT 'Issuer-only payment, full breakdown and every-agent delivery passed' result;
